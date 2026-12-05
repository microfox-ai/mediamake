// stack: the line in tall condensed capitals, a word or two a row, every row stretched to the same width so the
// block is a solid column; a thin frame draws itself round it. Each word drops into its row as it is sung.
import { enterDur, piece, type Composition, type Piece, wordAt } from './pieces.ts';

/** Rows sit this many times their own size apart. */
const PITCH = 1.04;

export const stack: Composition = ctx => {
  const texts = ctx.words.map(w => w.text.toUpperCase());
  const m = (t: string, s: number) => ctx.measure('bold', t, s);
  // rows of whole words, no longer than the longest word or 9 letters
  const most = Math.max(9, ...texts.map(t => [...t].length));
  const rows: number[][] = [];
  for (let i = 0; i < texts.length; i++) {
    const last = rows[rows.length - 1];
    if (last && [...[...last, i].map(k => texts[k]).join(' ')].length <= most) last.push(i);
    else rows.push([i]);
  }
  const pad = Math.min(ctx.box.width, ctx.box.height) * 0.05;
  const inner = { x: ctx.box.x + pad, y: ctx.box.y + pad, width: ctx.box.width - 2 * pad, height: ctx.box.height - 2 * pad };
  // each row's size fills the width, up to 2.2 × the largest type
  const width = inner.width * 0.92;
  let sizes = rows.map(r => Math.min(width / Math.max(1e-6, m(r.map(k => texts[k]).join(' '), 1)), ctx.max * 2.2));
  const tall = sizes.reduce((a, b) => a + b * PITCH, 0);
  if (tall > inner.height) sizes = sizes.map(s => (s * inner.height) / tall);
  const total = sizes.reduce((a, b) => a + b * PITCH, 0);
  let y = inner.y + (inner.height - total) / 2;
  const pieces: Piece[] = [];
  let left = Infinity;
  let right = -Infinity;
  rows.forEach((row, r) => {
    const size = sizes[r];
    const cy = y + (size * PITCH) / 2;
    y += size * PITCH;
    const space = m(' ', size) * 0.6;
    const widths = row.map(i => m(texts[i], size));
    const rowW = widths.reduce((a, b) => a + b, 0) + space * (row.length - 1);
    let x = inner.x + (inner.width - rowW) / 2;
    left = Math.min(left, x);
    right = Math.max(right, x + rowW);
    row.forEach((i, k) => {
      const w = widths[k];
      pieces.push(piece({ text: texts[i], font: 'bold', size, w, x: x + w / 2, y: cy, at: wordAt(ctx, i), dur: enterDur(ctx, 0.22), from: { dx: 0, dy: -0.35 * size, scale: 1, rot: 0 } }));
      x += w + space;
    });
  });
  const lw = Math.max(1.5, (sizes[0] ?? 10) * 0.035);
  const top = inner.y + (inner.height - total) / 2;
  const fp = Math.min(pad * 0.8, (sizes[0] ?? 10) * 0.25);
  return {
    pieces,
    deco: [{ kind: 'frame', x: left - fp, y: top - fp, w: right - left + 2 * fp, h: total + 2 * fp, width: lw, at: ctx.from, dur: enterDur(ctx, 0.4) }],
  };
};
