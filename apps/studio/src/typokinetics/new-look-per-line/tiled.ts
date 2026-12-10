// tiled: the line repeated as a wallpaper, brick-wise, in dim copies; one copy near the middle is lit and builds word
// by word as it is sung. The copies ripple in out from it and the whole wall drifts slowly sideways. A line too long
// to tile is set once, centred.
import { centred } from './centred.ts';
import { enterDur, piece, type Composition, type Piece, wordAt } from './pieces.ts';

/** How much the echo copies show, against 1 for the lit copy. */
const ECHO = 0.28;

export const tiled: Composition = ctx => {
  const { box } = ctx;
  const text = ctx.words.map(w => w.text).join(' ');
  const m = (t: string, s: number) => ctx.measure('round', t, s);
  const unit = m(text, 1);
  let s = Math.min(ctx.max * 0.62, (box.width * 0.85) / Math.max(1e-6, unit * 1.3));
  const grid = (size: number) => {
    const drift = 0.12 * size;
    const cellW = m(text, size) * 1.25 + size * 0.6;
    const cellH = size * 1.55;
    const cols = Math.floor((box.width - 2 * drift) / cellW);
    // every other row is pushed along by half a cell, or by what room there is
    const brick = Math.max(0, Math.min(0.5 * cellW, box.width - 2 * drift - cols * cellW));
    const rows = Math.floor(box.height / cellH);
    return { drift, cellW, cellH, cols, rows, brick };
  };
  // a wall of at least two columns and three rows, as long as the type stays a fair size; else one column will do
  let g = grid(s);
  while ((g.rows < 3 || g.cols < 2) && s > ctx.max * 0.2) {
    s *= 0.94;
    g = grid(s);
  }
  if (g.cols < 2) {
    s = Math.min(ctx.max * 0.62, (box.width * 0.85) / Math.max(1e-6, unit * 1.3));
    g = grid(s);
    while ((g.rows < 3 || g.cols < 1) && s > 1) {
      s *= 0.92;
      g = grid(s);
    }
  }
  // too long to repeat (or the region too small): set it once
  if (ctx.words.length > 5 || s < ctx.max * 0.12 || g.cols < 1) return centred(ctx);
  const { drift, cellW, cellH, cols, rows, brick } = g;
  const x0 = box.x + (box.width - cols * cellW - brick) / 2;
  const y0 = box.y + (box.height - rows * cellH) / 2;
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ x: x0 + (c + 0.5) * cellW + (r % 2 ? brick : 0), y: y0 + (r + 0.5) * cellH });
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dist = (p: { x: number; y: number }) => Math.hypot(p.x - cx, (p.y - cy) * 1.5);
  const main = cells.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const sway = { ax: drift, ay: 0, period: 4.5, phase: 0 };
  const pieces: Piece[] = [];
  // the lit copy, a word at a time
  const space = m(' ', s);
  const widths = ctx.words.map(w => m(w.text, s));
  let x = main.x - (widths.reduce((a, b) => a + b, 0) + space * (widths.length - 1)) / 2;
  ctx.words.forEach((w, i) => {
    pieces.push(piece({ text: w.text, font: 'round', size: s, w: widths[i], x: x + widths[i] / 2, y: main.y, at: wordAt(ctx, i), dur: enterDur(ctx, 0.16), from: { dx: 0, dy: 0, scale: 0.7, rot: 0 }, sway }));
    x += widths[i] + space;
  });
  // the echoes ripple out from it
  const spread = Math.min(0.6, 0.3 * (ctx.to - ctx.from));
  const far = Math.max(1, ...cells.map(c => Math.hypot(c.x - main.x, c.y - main.y)));
  const w = m(text, s);
  for (const c of cells) {
    if (c === main) continue;
    const at = Math.min(ctx.to - 0.4, wordAt(ctx, 0) + 0.05 + (spread * Math.hypot(c.x - main.x, c.y - main.y)) / far);
    pieces.push(piece({ text, font: 'round', size: s, w, x: c.x, y: c.y, at: Math.max(ctx.from, at), dur: enterDur(ctx, 0.15), from: { dx: 0, dy: 0, scale: 0.7, rot: 0 }, dim: ECHO, sway }));
  }
  return { pieces, deco: [] };
};
