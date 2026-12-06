// line-assembly's own letters: a geometric stroke alphabet written as data. Each glyph is a few straight segments and
// arcs on a small grid, 6 units tall (y 0 the top of a capital, 6 its baseline, y down), drawn as strokes centred on
// those lines. Lower case is drawn with the capitals. No font file is read. Pure, with no JSX.

/** A capital's height, grid units. */
export const H = 6;
/** Room under the baseline for a comma's tail, grid units. */
export const DESCENT = 1.2;

/** A segment of a glyph: a straight line, or an arc of a circle swept clockwise on screen from a0 to a1 degrees (0 right, 90 down). */
export type GlyphSeg = { kind: 'line'; x1: number; y1: number; x2: number; y2: number } | { kind: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number };
export type Glyph = { ch: string; w: number; segs: GlyphSeg[] };

// Each entry: its width on the grid and its strokes, `L x1 y1 x2 y2` a line and `A cx cy r a0 a1` an arc, `;` between.
const O = 'A 2 2 2 180 360;L 4 2 4 4;A 2 4 2 0 180;L 0 4 0 2';
const SRC: Record<string, [number, string]> = {
  A: [4, 'L 0 6 2 0;L 2 0 4 6;L 0.67 4 3.33 4'],
  B: [4, 'L 0 0 0 6;L 0 0 2.5 0;L 0 3 2.5 3;L 0 6 2.5 6;A 2.5 1.5 1.5 270 450;A 2.5 4.5 1.5 270 450'],
  C: [4, 'L 4 0 2 0;A 2 2 2 180 270;L 0 2 0 4;A 2 4 2 90 180;L 2 6 4 6'],
  D: [4, 'L 0 0 0 6;L 0 0 2 0;L 0 6 2 6;A 2 2 2 270 360;L 4 2 4 4;A 2 4 2 0 90'],
  E: [3.8, 'L 0 0 0 6;L 0 0 3.8 0;L 0 3 3 3;L 0 6 3.8 6'],
  F: [3.8, 'L 0 0 0 6;L 0 0 3.8 0;L 0 3 3 3'],
  G: [4, 'L 4 0 2 0;A 2 2 2 180 270;L 0 2 0 4;A 2 4 2 90 180;L 2 6 4 6;L 4 6 4 3.4;L 4 3.4 2.3 3.4'],
  H: [4, 'L 0 0 0 6;L 4 0 4 6;L 0 3 4 3'],
  I: [0, 'L 0 0 0 6'],
  J: [3.5, 'L 3.5 0 3.5 4.25;A 1.75 4.25 1.75 0 180'],
  K: [4, 'L 0 0 0 6;L 4 0 0 3.5;L 1.4 2.28 4 6'],
  L: [3.6, 'L 0 0 0 6;L 0 6 3.6 6'],
  M: [5, 'L 0 6 0 0;L 0 0 2.5 3.6;L 2.5 3.6 5 0;L 5 0 5 6'],
  N: [4, 'L 0 6 0 0;L 0 0 4 6;L 4 6 4 0'],
  O: [4, O],
  P: [4.2, 'L 0 6 0 0;L 0 0 2.5 0;L 0 3.4 2.5 3.4;A 2.5 1.7 1.7 270 450'],
  Q: [4, `${O};L 2.6 4.2 4 6`],
  R: [4.2, 'L 0 6 0 0;L 0 0 2.5 0;L 0 3.4 2.5 3.4;A 2.5 1.7 1.7 270 450;L 2.2 3.4 4.2 6'],
  S: [4, 'L 4 0 1.5 0;A 1.5 1.5 1.5 90 270;L 1.5 3 2.5 3;A 2.5 4.5 1.5 270 450;L 2.5 6 0 6'],
  T: [4, 'L 0 0 4 0;L 2 0 2 6'],
  U: [4, 'L 0 0 0 4;A 2 4 2 0 180;L 4 4 4 0'],
  V: [4, 'L 0 0 2 6;L 2 6 4 0'],
  W: [5.6, 'L 0 0 1.4 6;L 1.4 6 2.8 1.5;L 2.8 1.5 4.2 6;L 4.2 6 5.6 0'],
  X: [4, 'L 0 0 4 6;L 4 0 0 6'],
  Y: [4, 'L 0 0 2 3;L 4 0 2 3;L 2 3 2 6'],
  Z: [4, 'L 0 0 4 0;L 4 0 0 6;L 0 6 4 6'],
  '0': [4, `${O};L 3 1.2 1 4.8`],
  '1': [1.6, 'L 0 1.2 1.6 0;L 1.6 0 1.6 6'],
  '2': [4, 'A 2 2 2 180 360;L 4 2 0 6;L 0 6 4 6'],
  '3': [4, 'L 0 0 2.5 0;A 2.5 1.5 1.5 270 450;L 1.2 3 2.5 3;A 2.5 4.5 1.5 270 450;L 2.5 6 0 6'],
  '4': [4, 'L 3 6 3 0;L 3 0 0 4;L 0 4 4 4'],
  '5': [4, 'L 4 0 0 0;L 0 0 0 3;L 0 3 2.5 3;A 2.5 4.5 1.5 270 450;L 2.5 6 0 6'],
  '6': [3.7, 'L 3.6 0 2 0;A 2 2 2 180 270;L 0 2 0 4.15;A 1.85 4.15 1.85 0 360'],
  '7': [4, 'L 0 0 4 0;L 4 0 1.5 6'],
  '8': [4, 'A 2 1.45 1.45 0 360;A 2 4.4 1.6 0 360'],
  '9': [3.7, 'A 1.85 1.85 1.85 0 360;L 3.7 1.85 3.7 4;A 1.7 4 2 0 90;L 1.7 6 0.1 6'],
  '.': [0, 'L 0 5.95 0 6'],
  ',': [0.5, 'L 0.5 5.6 0 7'],
  '!': [0, 'L 0 0 0 4.2;L 0 5.95 0 6'],
  '?': [3.6, 'A 1.8 1.8 1.8 180 450;L 1.8 3.6 1.8 4.4;L 1.8 5.95 1.8 6'],
  "'": [0, 'L 0 0 0 1.8'],
  '"': [1.1, 'L 0 0 0 1.8;L 1.1 0 1.1 1.8'],
  '-': [2.6, 'L 0 3.4 2.6 3.4'],
  '&': [4.2, 'A 1.6 1.45 1.25 0 360;L 0.75 2.4 4.2 6;A 1.7 4.4 1.6 40 300;L 3.2 3.8 4.2 2.9'],
  ':': [0, 'L 0 2.2 0 2.25;L 0 5.95 0 6'],
  ';': [0.5, 'L 0.5 2.2 0.5 2.25;L 0.5 5.6 0 7'],
  '(': [1.2, 'L 1.2 0 0 1.5;L 0 1.5 0 4.5;L 0 4.5 1.2 6'],
  ')': [1.2, 'L 0 0 1.2 1.5;L 1.2 1.5 1.2 4.5;L 1.2 4.5 0 6'],
  '/': [2.6, 'L 2.6 0 0 6'],
};

/** Marks drawn by another glyph: curly quotes and dashes. */
const SAME: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '‐': '-', '`': "'" };

const parse = (src: string): GlyphSeg[] =>
  src.split(';').map(part => {
    const [k, ...n] = part.trim().split(/\s+/);
    const v = n.map(Number);
    return k === 'A' ? { kind: 'arc', cx: v[0], cy: v[1], r: v[2], a0: v[3], a1: v[4] } : { kind: 'line', x1: v[0], y1: v[1], x2: v[2], y2: v[3] };
  });

const GLYPHS: Record<string, Glyph> = Object.fromEntries(Object.entries(SRC).map(([ch, [w, src]]) => [ch, { ch, w, segs: parse(src) }]));

/** The glyph a character is drawn with (lower case as its capital, curly marks as straight ones), or null when the alphabet lacks it. */
export const glyphOf = (ch: string): Glyph | null => {
  const key = SAME[ch] ?? ch.toLocaleUpperCase('en');
  return key.length === 1 || key in GLYPHS ? (GLYPHS[key] ?? null) : null;
};

/** Whether every character of a word is in the alphabet (a word with one that is not is drawn with a real font). */
export const spells = (word: string): boolean => [...word].every(ch => glyphOf(ch) !== null);

/** Every character the alphabet draws. */
export const CHARACTERS = Object.keys(GLYPHS);
