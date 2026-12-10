// scatter: a short line sits big in the middle, sung word by word, with small copies of it thrown all round at
// random sizes, popping in and bobbing. A longer line is scattered itself: its words keep their reading order in
// loose rows, each a little bigger or smaller, higher or lower, tipped a little.
import { fitRows, hits, inside, piece, enterDur, shrink, turnedBox, type Composition, type Piece, wordAt } from './pieces.ts';

const PITCH = 1.75;

export const scatter: Composition = ctx => {
  const { box } = ctx;
  const texts = ctx.words.map(w => w.text);
  const text = texts.join(' ');
  const m = (t: string, s: number) => ctx.measure('round', t, s);
  const pieces: Piece[] = [];
  const dur = enterDur(ctx, 0.18);
  const pop = { dx: 0, dy: 0, scale: 0.4, rot: 0 };
  const short = texts.length <= 3 && [...text].length <= 16;
  if (short) {
    const size = Math.min(ctx.max * 0.95, (box.width * 0.6) / Math.max(1e-6, m(text, 1)), box.height / 4);
    const main = fitRows(texts, shrink(box, box.width * 0.18, box.height * 0.3), size, 1.15, m);
    const top = box.y + box.height / 2 - (main.rows.length * main.size * 1.15) / 2 + (main.size * 1.15) / 2;
    const space = m(' ', main.size);
    main.rows.forEach((row, r) => {
      const ws = row.map(i => m(texts[i], main.size));
      let x = box.x + (box.width - ws.reduce((a, b) => a + b, 0) - space * (row.length - 1)) / 2;
      row.forEach((i, k) => {
        pieces.push(piece({ text: texts[i], font: 'round', size: main.size, w: ws[k], x: x + ws[k] / 2, y: top + r * main.size * 1.15, at: wordAt(ctx, i), dur, from: pop }));
        x += ws[k] + space;
      });
    });
    // echoes thrown round it, none touching another or the lit copy
    const taken = pieces.map(p => turnedBox(p.x, p.y, p.w, p.size, 0));
    const spread = Math.min(0.7, 0.35 * (ctx.to - ctx.from));
    for (let n = 0; n < 90 && pieces.length < 14 + texts.length; n++) {
      const size = main.size * (0.24 + 0.4 * ctx.rand());
      const w = m(text, size);
      const bob = 0.08 * size;
      const x = box.x + w / 2 + ctx.rand() * Math.max(0, box.width - w);
      const y = box.y + size / 2 + bob + ctx.rand() * Math.max(0, box.height - size - 2 * bob);
      const b = turnedBox(x, y, w, size, 0);
      if (!inside({ ...b, y: b.y - bob, h: b.h + 2 * bob }, box) || taken.some(t => hits(b, t, size * 0.25))) continue;
      taken.push(b);
      const at = Math.min(ctx.to - 0.4, wordAt(ctx, 0) + 0.05 + spread * ctx.rand());
      pieces.push(piece({ text, font: 'round', size, w, x, y, at: Math.max(ctx.from, at), dur, from: pop, dim: 0.35 + 0.35 * ctx.rand(), sway: { ax: 0, ay: bob, period: 2.4 + 2 * ctx.rand(), phase: ctx.rand() * 6.28 } }));
    }
    return { pieces, deco: [] };
  }
  // the line's own words scattered in loose rows
  const { size, rows } = fitRows(texts, box, ctx.max * 0.5, PITCH, m);
  const top = box.y + (box.height - rows.length * size * PITCH) / 2 + (size * PITCH) / 2;
  rows.forEach((row, r) => {
    const sizes = row.map(() => size * (0.78 + 0.22 * ctx.rand()));
    const ws = row.map((i, k) => m(texts[i], sizes[k]));
    const space = m(' ', size);
    const used = ws.reduce((a, b) => a + b, 0) + space * (row.length - 1);
    const extra = Math.max(0, box.width - used) * 0.85;
    const weights = row.map(() => 0.5 + ctx.rand());
    const sum = weights.reduce((a, b) => a + b, 0) + 1;
    let x = box.x + (box.width - used - extra) / 2 + (extra * 0.5) / sum;
    row.forEach((i, k) => {
      const rot = (ctx.rand() - 0.5) * 10;
      const cx = x + ws[k] / 2;
      const cy = top + r * size * PITCH + (ctx.rand() - 0.5) * 0.4 * size;
      pieces.push(piece({ text: texts[i], font: 'round', size: sizes[k], w: ws[k], x: cx, y: cy, rot, at: wordAt(ctx, i), dur, from: pop, sway: { ax: 0, ay: 0.05 * size, period: 2.6 + 2 * ctx.rand(), phase: ctx.rand() * 6.28 } }));
      x += ws[k] + space + (extra * weights[k]) / sum;
    });
  });
  return { pieces, deco: [] };
};
