// giant: the line's hero word (its <b> mark, else its longest word) set huge in condensed capitals, as wide as the
// region, its letters rising into place one after another; the rest of the line sits small above and below it,
// lined up with its left edge.
import { enterDur, piece, type Composition, type Piece, wordAt, wrap } from './pieces.ts';

const SMALL = 0.22;
const PITCH = 1.12;

export const giant: Composition = ctx => {
  const { box } = ctx;
  const texts = ctx.words.map(w => w.text.toUpperCase());
  const m = (t: string, s: number) => ctx.measure('bold', t, s);
  const hero = Math.max(0, Math.min(texts.length - 1, ctx.hero));
  const letters = [...(texts[hero] ?? '')];
  const heroW = (s: number) => letters.reduce((a, ch) => a + m(ch, s), 0);
  const before = texts.slice(0, hero);
  const after = texts.slice(hero + 1);
  let g = Math.min((box.width * 0.96) / Math.max(1e-6, heroW(1)), box.height * 0.62, ctx.max * 3.4);
  const layout = (G: number) => {
    const S = Math.max(G * SMALL, Math.min(ctx.max * 0.4, G * 0.5));
    const up = before.length ? wrap(before, box.width, S, m) : [];
    const down = after.length ? wrap(after, box.width, S, m) : [];
    const widest = Math.max(0, ...[...up.map(r => r.map(k => before[k])), ...down.map(r => r.map(k => after[k]))].map(r => m(r.join(' '), S)));
    const gap = 0.12 * G;
    const height = G * 0.98 + (up.length + down.length) * S * PITCH + (up.length ? gap : 0) + (down.length ? gap : 0);
    return { S, up, down, gap, height, widest };
  };
  let l = layout(g);
  while ((l.height > box.height || l.widest > box.width || heroW(g) > box.width) && g > 1) {
    g *= 0.93;
    l = layout(g);
  }
  const { S, up, down, gap, height } = l;
  const W = heroW(g);
  const left = box.x + (box.width - Math.max(W, l.widest)) / 2;
  let y = box.y + (box.height - height) / 2;
  const pieces: Piece[] = [];
  const smallRows = (rows: number[][], words: string[], offset: number) =>
    rows.forEach(row => {
      const cy = y + (S * PITCH) / 2;
      y += S * PITCH;
      let x = left;
      row.forEach(k => {
        const w = m(words[k], S);
        pieces.push(piece({ text: words[k], font: 'bold', size: S, w, x: x + w / 2, y: cy, at: wordAt(ctx, offset + k), dur: enterDur(ctx, 0.18), from: { dx: -0.4 * S, dy: 0, scale: 1, rot: 0 } }));
        x += w + m(' ', S) * 0.6;
      });
    });
  smallRows(up, before, 0);
  if (up.length) y += gap;
  // the hero, a letter at a time, rising
  const cy = y + (g * 0.98) / 2;
  let x = left;
  letters.forEach((ch, c) => {
    const w = m(ch, g);
    pieces.push(piece({ text: ch, font: 'bold', size: g, w, x: x + w / 2, y: cy, at: wordAt(ctx, hero) + c * 0.03, dur: enterDur(ctx, 0.26), from: { dx: 0, dy: 0.35 * g, scale: 1, rot: 0 } }));
    x += w;
  });
  y += g * 0.98;
  if (down.length) y += gap;
  smallRows(down, after, hero + 1);
  return { pieces, deco: [] };
};
