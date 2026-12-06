// Points on a unit's own letters, read once per word from the style's own text drawn to a small offscreen canvas after
// its font has loaded (a measure of our glyphs, never of the picture). Cached by the text, font, size and place, so every
// frame of a word gets the same points whichever frame is drawn first. Touches the DOM only when called.
import type { Unit } from './plan.ts';

const cache = new Map<string, { x: number; y: number }[]>();

/** Points in frame pixels where the unit's rows have ink, about 45 a size across; [] when nothing could be drawn. */
export const glyphPoints = (u: Unit, family: string, weight: number): { x: number; y: number }[] => {
  const key = `${family}|${weight}|${u.size.toFixed(2)}|${u.rows.map(r => `${r.text}@${r.x.toFixed(1)},${r.y.toFixed(1)}`).join('/')}`;
  const known = cache.get(key);
  if (known) return known;
  const out: { x: number; y: number }[] = [];
  if (typeof document === 'undefined') return out;
  const size = u.size;
  const pad = Math.ceil(size * 0.2);
  const step = Math.max(1, Math.round(size / 45));
  for (const row of u.rows) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(row.w + 2 * pad));
    canvas.height = Math.max(1, Math.ceil(size + 2 * pad));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    // a script the font lacks falls back to the system's font, as the letters on screen do
    ctx.font = `${weight} ${size}px "${family}", sans-serif`;
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(row.text);
    const ascent = m.fontBoundingBoxAscent ?? size * 0.8;
    const descent = m.fontBoundingBoxDescent ?? size * 0.2;
    // where a line-height-1 box puts the baseline: the font's ascent and descent centred in the size
    const baseline = pad + (size - (ascent + descent)) / 2 + ascent;
    ctx.fillStyle = '#fff';
    ctx.fillText(row.text, pad, baseline);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let y = 0; y < canvas.height; y += step)
      for (let x = 0; x < canvas.width; x += step) if (data[(y * canvas.width + x) * 4 + 3] > 140) out.push({ x: row.x + x - pad, y: row.y + y - pad });
  }
  cache.set(key, out);
  return out;
};
