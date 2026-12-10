// What every composition of new-look-per-line gives back: pieces of the line's text, each placed in frame pixels
// with how it enters and how it moves while it holds, and line decoration (a stroke, a frame, a drop line) that is
// not text. Pure, with no JSX: the compositions, the plan and the tests share it.
import type { Region, TextBox } from '../types.ts';

/** The style's two faces: a round geometric sans for the lighter compositions, a tall condensed one for the loud ones. */
export type FontKey = 'round' | 'bold';

/** A word of the line and when it is sung (song seconds). */
export type Word = { text: string; start: number; end: number };

/**
 * A piece of the line's text (a word, a letter, or the whole line as an echo copy), at rest centred on (x, y) and
 * turned `rot` degrees. It enters from `at` over `dur` seconds, from its rest moved by `from.dx`/`from.dy`, scaled by
 * `from.scale` and turned by `from.rot` more. At rest it shows at opacity `dim` (1 for the line itself, less for echoes).
 * While it holds it may sway (a slow float) or spin about a centre (a ring of text).
 */
export type Piece = {
  text: string;
  font: FontKey;
  size: number;
  /** Its width at `size`, measured. */
  w: number;
  x: number;
  y: number;
  rot: number;
  at: number;
  dur: number;
  from: { dx: number; dy: number; scale: number; rot: number };
  dim: number;
  sway?: { ax: number; ay: number; period: number; phase: number };
  spin?: { cx: number; cy: number; speed: number };
};

/** Line decoration, never text: a stroke along a path, a frame round the words, or a drop line above a falling letter. */
export type Deco =
  | { kind: 'path'; points: [number, number][]; width: number; at: number; dur: number }
  | { kind: 'frame'; x: number; y: number; w: number; h: number; width: number; at: number; dur: number }
  | { kind: 'drop'; piece: number; len: number; width: number; top: number };

export type Layout = { pieces: Piece[]; deco: Deco[] };

export type Rect = { x: number; y: number; width: number; height: number };

/** What a composition is given for one line. */
export type Ctx = {
  /** The line's text as sung, and its words with their times. */
  text: string;
  words: Word[];
  /** The index of the hero word: the line's <b> mark, else its longest word. */
  hero: number;
  /** Where the pieces rest: the region less its edge. */
  box: Rect;
  /** When the line's screen shows. */
  from: number;
  to: number;
  /** The largest type for this region, px. */
  max: number;
  measure: (font: FontKey, text: string, size: number) => number;
  /** Seeded from the line's text: the same line gives the same numbers. */
  rand: () => number;
};

export type Composition = (ctx: Ctx) => Layout;

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Seconds an entrance takes: `base`, shorter on a short line so it has landed well before the line goes. */
export const enterDur = (ctx: Ctx, base: number) => Math.min(base, Math.max(0.06, 0.3 * (ctx.to - ctx.from)));

/** When a word starts its entrance: as it is sung, but never so late that it would not be read before the screen goes. */
export const wordAt = (ctx: Ctx, i: number) => {
  const w = ctx.words[i];
  return Math.max(ctx.from, Math.min(w ? w.start : ctx.from, ctx.to - 0.4));
};

/** A piece with no entrance move, no sway and no spin; `extra` sets the rest. */
export const piece = (p: Pick<Piece, 'text' | 'font' | 'size' | 'w' | 'x' | 'y' | 'at' | 'dur'> & Partial<Piece>): Piece => ({
  rot: 0,
  from: { dx: 0, dy: 0, scale: 1, rot: 0 },
  dim: 1,
  ...p,
});

/** The upright box around a w × h rectangle centred on (x, y), turned `rot` degrees. */
export const turnedBox = (x: number, y: number, w: number, h: number, rot: number): Omit<TextBox, 'text'> => {
  const a = (rot * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const bw = w * c + h * s;
  const bh = w * s + h * c;
  return { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
};

export const inside = (b: Omit<TextBox, 'text'>, r: Region | Rect, e = 0.5) =>
  b.x >= r.x - e && b.y >= r.y - e && b.x + b.w <= r.x + r.width + e && b.y + b.h <= r.y + r.height + e;

/** The words in rows no wider than `width`, each row as full as it can be: the word indices of each row. */
export const wrap = (texts: string[], width: number, size: number, measure: (t: string, s: number) => number): number[][] => {
  const rows: number[][] = [];
  for (let i = 0; i < texts.length; i++) {
    const last = rows[rows.length - 1];
    if (last && measure([...last, i].map(k => texts[k]).join(' '), size) <= width) last.push(i);
    else rows.push([i]);
  }
  return rows;
};

/**
 * The words wrapped in rows that fit `box` at the largest size up to `max` (rows `pitch` × size apart), wrapped
 * again at each size so the rows stay full.
 */
export const fitRows = (texts: string[], box: Rect, max: number, pitch: number, measure: (t: string, s: number) => number) => {
  let size = max;
  let rows = wrap(texts, box.width, size, measure);
  const widest = () => Math.max(...rows.map(r => measure(r.map(k => texts[k]).join(' '), size)));
  while ((rows.length * size * pitch > box.height || widest() > box.width) && size > 2) {
    size *= 0.93;
    rows = wrap(texts, box.width, size, measure);
  }
  size *= Math.min(1, box.width / widest(), box.height / (rows.length * size * pitch));
  return { size, rows };
};

/**
 * One piece a word, the words in rows of `rows`, each row centred in `box` horizontally, the rows centred vertically
 * `pitch` × size apart. Each word enters as it is sung.
 */
export const wordPieces = (
  ctx: Ctx,
  texts: string[],
  rows: number[][],
  size: number,
  pitch: number,
  font: FontKey,
  enter: (i: number, x: number, y: number) => Partial<Piece>,
  box: Rect = ctx.box,
): Piece[] => {
  const space = ctx.measure(font, ' ', size);
  const top = box.y + (box.height - rows.length * size * pitch) / 2 + (size * pitch) / 2;
  return rows.flatMap((row, r) => {
    const widths = row.map(i => ctx.measure(font, texts[i], size));
    const total = widths.reduce((a, b) => a + b, 0) + space * (row.length - 1);
    let x = box.x + (box.width - total) / 2;
    return row.map((i, k) => {
      const w = widths[k];
      const cx = x + w / 2;
      x += w + space;
      const y = top + r * size * pitch;
      return piece({ text: texts[i], font, size, w, x: cx, y, at: wordAt(ctx, i), dur: enterDur(ctx, 0.2), ...enter(i, cx, y) });
    });
  });
};

/** The rect shrunk by `d` on every side. */
export const shrink = (r: Rect, dx: number, dy = dx): Rect => ({ x: r.x + dx, y: r.y + dy, width: Math.max(1, r.width - 2 * dx), height: Math.max(1, r.height - 2 * dy) });

/** Whether two upright boxes overlap (with `pad` around the first). */
export const hits = (a: Omit<TextBox, 'text'>, b: Omit<TextBox, 'text'>, pad = 0) =>
  a.x - pad < b.x + b.w && b.x < a.x + a.w + pad && a.y - pad < b.y + b.h && b.y < a.y + a.h + pad;
