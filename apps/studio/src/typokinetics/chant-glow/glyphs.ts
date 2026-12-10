// Points on a word's own letters, read once from the style's own text drawn to a small offscreen canvas after its font
// has loaded (a measure of our glyphs, never of the picture). Cached by the text, font, weight, size and step, so every
// frame of a word gets the same points whichever frame is drawn first. Touches the DOM only when called.

const cache = new Map<string, { x: number; y: number }[]>();

/**
 * Points every `step` px where the word has ink, from the top-left of its box as the page draws it (a line-height-1
 * box `size` high); [] when nothing could be drawn (no DOM).
 */
export const glyphPoints = (text: string, family: string, weight: number, size: number, step: number): { x: number; y: number }[] => {
  const key = `${family}|${weight}|${size.toFixed(2)}|${step}|${text}`;
  const known = cache.get(key);
  if (known) return known;
  const out: { x: number; y: number }[] = [];
  if (typeof document === 'undefined') return out;
  const pad = Math.ceil(size * 0.4);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;
  const font = `${weight} ${size}px "${family}", sans-serif`;
  ctx.font = font;
  const m = ctx.measureText(text);
  canvas.width = Math.max(1, Math.ceil(m.width + 2 * pad));
  canvas.height = Math.max(1, Math.ceil(size + 2 * pad));
  // a new size clears the context's state
  ctx.font = font;
  ctx.textBaseline = 'alphabetic';
  const ascent = m.fontBoundingBoxAscent ?? size * 0.8;
  const descent = m.fontBoundingBoxDescent ?? size * 0.2;
  // where a line-height-1 box puts the baseline: the font's ascent and descent centred in the size
  const baseline = pad + (size - (ascent + descent)) / 2 + ascent;
  ctx.fillStyle = '#fff';
  ctx.fillText(text, pad, baseline);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let y = 0; y < canvas.height; y += step) for (let x = 0; x < canvas.width; x += step) if (data[(y * canvas.width + x) * 4 + 3] > 140) out.push({ x: x - pad, y: y - pad });
  cache.set(key, out);
  return out;
};
