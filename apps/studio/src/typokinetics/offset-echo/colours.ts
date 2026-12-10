// offset-echo's colours: the front word, the key word, the dark keyline round every layer, and the copies behind.
// Pure, so it is tested in node. Every copy colour is kept clearly apart from the word in front of it (a contrast of
// 3 or more against the word's colour, 3.3 or more against the key word's) and from the key colour itself (so no copy reads as a key
// word), by darkening it toward the keyline (or lightening it, for a dark word).

/** The style's own colours, used when neither the options nor the video give one. */
export const OWN = { word: '#fbf1e4', key: '#ffd23f', ink: '#1c1736', trail: '#5b8cff' };
/** The rainbow copies, nearest the word first (cycled when there are more copies). */
export const RAINBOW = ['#2f9e44', '#e8a400', '#e8412c', '#2b6fd8', '#9a3fd0', '#e0337a', '#16a3a3', '#ec6a12'];
/** The least contrast between the word in front and any copy behind it, and between the key word and any copy. */
export const MIN_CONTRAST = 3;
export const MIN_KEY_CONTRAST = 3.3;
/** The least colour difference (CIE76 ΔE) between a copy and the key colour. */
export const MIN_KEY_DISTANCE = 30;

type RGB = [number, number, number];

/** A colour as red, green, blue (0-255), from #rgb, #rrggbb or rgb()/rgba(); null for anything else. */
export const parse = (c: string): RGB | null => {
  const s = c.trim().toLowerCase();
  let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(s);
  if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*[\d.]+\s*)?\)$/.exec(s);
  if (m) {
    const v = [m[1], m[2], m[3]].map(Number);
    if (v.every(x => Number.isFinite(x) && x >= 0 && x <= 255)) return v as RGB;
  }
  return null;
};
export const isColour = (c: unknown): c is string => typeof c === 'string' && parse(c) !== null;
const hex = (c: RGB) => `#${c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const lin = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
/** The relative luminance of a colour (WCAG). */
export const luminance = (c: string): number => {
  const [r, g, b] = parse(c) ?? [0, 0, 0];
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** The contrast ratio of two colours (WCAG), 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const lab = (c: string): RGB => {
  const [r, g, b] = (parse(c) ?? [0, 0, 0]).map(lin);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
/** How different two colours look (CIE76 ΔE): under about 25 they read as the same colour. */
export const distance = (a: string, b: string): number => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const mix = (a: string, b: string, k: number) => {
  const [p, q] = [parse(a) ?? [0, 0, 0], parse(b) ?? [0, 0, 0]];
  return hex([0, 1, 2].map(i => p[i] + (q[i] - p[i]) * k) as RGB);
};

/** A copy colour moved toward `toward` until it stands apart from every front colour and from the key colour. */
export const apart = (copy: string, fronts: string[], key: string | null, toward: string): string => {
  for (let k = 0; k <= 1.0001; k += 0.02) {
    const c = mix(copy, toward, Math.min(1, k));
    if (fronts.every(f => contrast(c, f) >= MIN_CONTRAST) && (!key || (distance(c, key) >= MIN_KEY_DISTANCE && contrast(c, key) >= MIN_KEY_CONTRAST))) return c;
  }
  return toward;
};

export type Palette = { word: string; key: string; ink: string; copies: string[]; alphas: number[] };

/**
 * The colours drawn, from the options (`colour.*`, '' for none), then the video's (word, hero, accent), then the
 * style's own. The key colour is never the word's own; the keyline is dark under a light word and light under a dark
 * one; the copies are the rainbow set or one trail colour that gets fainter with each copy, each kept apart from the
 * word, the key word and the key colour.
 */
export const paletteOf = (
  o: { copies: number; colours: 'rainbow' | 'trail'; key: 'colour' | 'none'; colour: { word: string; key: string; ink: string; trail: string } },
  video?: { word?: string; hero?: string; accent?: string },
): Palette => {
  const pickOf = (...cs: (string | undefined)[]) => cs.find(c => c && isColour(c))!;
  const word = pickOf(o.colour.word, video?.word, OWN.word);
  let key = pickOf(o.colour.key, video?.hero, OWN.key);
  if (distance(key, word) < MIN_KEY_DISTANCE) key = distance(OWN.key, word) >= MIN_KEY_DISTANCE ? OWN.key : '#ff7a3d';
  const light = luminance(word) > 0.3;
  const ink = pickOf(o.colour.ink, light ? OWN.ink : '#f6f1e8');
  const toward = light ? ink : '#ffffff';
  const fronts = o.key === 'colour' ? [word, key] : [word];
  const keyed = o.key === 'colour' ? key : null;
  const n = Math.max(1, Math.round(o.copies));
  const trail = pickOf(o.colour.trail, video?.accent, OWN.trail);
  const copies = Array.from({ length: n }, (_, k) => apart(o.colours === 'trail' ? trail : RAINBOW[k % RAINBOW.length], fronts, keyed, toward));
  // the trail gets fainter away from the word; the rainbow stays solid
  const alphas = copies.map((_, k) => (o.colours === 'trail' ? 0.9 - (0.65 * k) / Math.max(1, n - 1 || 1) : 1));
  return { word, key, ink, copies, alphas };
};
