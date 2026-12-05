// swoosh: the line rides a wave across the region, letter by letter, each letter turned to the curve, a thin
// swoosh drawn under it. Each word slides in along the wave as it is sung. A long line takes several waves, one
// above the other.
import { clamp, enterDur, piece, type Composition, type Deco, type Piece, wordAt } from './pieces.ts';

/** Space added between letters on the curve, × the size, so turned letters do not touch. */
const TRACK = 0.07;
/** A word gap on the curve, × a space: turned letters need more room between words to read as words. */
const GAP = 1.8;
/** The wave's length, × the region's width, and its steepest slope (amplitude × 2π / length). */
const WAVE = 1.15;
const STEEP = 0.7;
const SAMPLES = 160;

type Wave = { pts: [number, number][]; len: number[] };

const waveOf = (x0: number, x1: number, cy: number, amp: number, lambda: number, phase: number): Wave => {
  const pts: [number, number][] = [];
  const len: number[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const x = x0 + ((x1 - x0) * i) / SAMPLES;
    const y = cy + amp * Math.sin((2 * Math.PI * (x - x0)) / lambda + phase);
    if (i) {
      const [px, py] = pts[i - 1];
      len.push(len[i - 1] + Math.hypot(x - px, y - py));
    } else len.push(0);
    pts.push([x, y]);
  }
  return { pts, len };
};

/** The point at arc length s along the wave, and the curve's angle there, degrees. */
const along = (w: Wave, s: number) => {
  const total = w.len[w.len.length - 1];
  const at = clamp(s, 0, total);
  let i = 1;
  while (i < w.len.length - 1 && w.len[i] < at) i++;
  const [ax, ay] = w.pts[i - 1];
  const [bx, by] = w.pts[i];
  const k = (at - w.len[i - 1]) / Math.max(1e-6, w.len[i] - w.len[i - 1]);
  return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, angle: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI };
};

/** The words split into `k` rows of about the same number of letters, in order. */
const split = (texts: string[], k: number): number[][] => {
  const total = texts.reduce((a, t) => a + [...t].length + 1, 0);
  const rows: number[][] = [[]];
  let run = 0;
  texts.forEach((t, i) => {
    if (rows[rows.length - 1].length && run >= (total * rows.length) / k && rows.length < k) rows.push([]);
    rows[rows.length - 1].push(i);
    run += [...t].length + 1;
  });
  return rows;
};

export const swoosh: Composition = ctx => {
  const { box } = ctx;
  const texts = ctx.words.map(w => w.text);
  const m = (t: string, s: number) => ctx.measure('round', t, s);
  const lambda = box.width * WAVE;
  const advance = (text: string, size: number) => [...text].reduce((a, ch) => a + m(ch, size) + TRACK * size, 0);
  const rowLen = (row: number[], size: number) => row.reduce((a, i, n) => a + advance(texts[i], size) + (n ? m(' ', size) * GAP + TRACK * size : 0), 0);
  // the fewest waves that hold the line at a good size, each wave as big as its band allows
  let best: { k: number; size: number; rows: number[][] } | null = null;
  for (let k = 1; k <= Math.max(1, texts.length); k++) {
    const rows = split(texts, k).filter(r => r.length);
    const band = box.height / rows.length;
    let size = Math.min(ctx.max * 0.7, band / 1.7);
    const fits = (s: number) => {
      const amp = clamp(band / 2 - 0.8 * s, 0, (STEEP * lambda) / (2 * Math.PI));
      const w = waveOf(box.x + 0.6 * s, box.x + box.width - 0.6 * s, 0, amp, lambda, 0);
      const len = w.len[w.len.length - 1];
      return rows.every(r => rowLen(r, s) <= len * 0.94);
    };
    while (!fits(size) && size > 1) size *= 0.94;
    if (!best || size > best.size * 1.15) best = { k, size, rows };
    if (size >= ctx.max * 0.32) break;
  }
  const { size, rows } = best!;
  const band = box.height / rows.length;
  const amp = clamp(band / 2 - 0.8 * size, 0, (STEEP * lambda) / (2 * Math.PI));
  const pieces: Piece[] = [];
  const deco: Deco[] = [];
  rows.forEach((row, r) => {
    const phase = ctx.rand() * Math.PI * 2;
    const cy = box.y + band * (r + 0.5);
    const wave = waveOf(box.x + 0.6 * size, box.x + box.width - 0.6 * size, cy, amp, lambda, phase);
    const len = wave.len[wave.len.length - 1];
    let s = (len - rowLen(row, size)) / 2;
    row.forEach((i, n) => {
      if (n) s += m(' ', size) * GAP + TRACK * size;
      const at = wordAt(ctx, i);
      [...texts[i]].forEach((ch, c) => {
        const w = m(ch, size);
        const p = along(wave, s + w / 2 + (TRACK * size) / 2);
        s += w + TRACK * size;
        const a = (p.angle * Math.PI) / 180;
        const d = 2.2 * size;
        pieces.push(
          piece({ text: ch, font: 'round', size, w, x: p.x, y: p.y, rot: p.angle, at: at + c * 0.012, dur: enterDur(ctx, 0.3), from: { dx: -Math.cos(a) * d, dy: -Math.sin(a) * d, scale: 1, rot: 0 } }),
        );
      });
    });
    // the swoosh: the wave again, a little under the letters
    const off = 0.68 * size;
    const pts = wave.pts.map(([x, y], i, all): [number, number] => {
      const [nx, ny] = all[Math.min(all.length - 1, i + 1)];
      const [px, py] = all[Math.max(0, i - 1)];
      const a = Math.atan2(ny - py, nx - px);
      return [x - Math.sin(a) * off, y + Math.cos(a) * off];
    });
    deco.push({ kind: 'path', points: pts.filter((_, i) => i % 4 === 0 || i === pts.length - 1), width: Math.max(1.5, size * 0.07), at: wordAt(ctx, row[0]), dur: enterDur(ctx, 0.45) });
  });
  return { pieces, deco };
};
