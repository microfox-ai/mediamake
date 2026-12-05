// ring: the line set round concentric rings, repeated to fill each one, the letters turned to the circle; the rings
// turn slowly, each the other way from the one outside it, and the inner ones fade. The first copy on the outer ring
// builds word by word as it is sung; the rest ripple in after it. A line too long to repeat runs once round the rings
// from the outside in, like a spiral, all the rings turning together.
import { enterDur, piece, type Composition, type Piece, wordAt } from './pieces.ts';

/** Space between letters round the ring, × the size. */
const TRACK = 0.08;
/** Rings sit this many sizes apart; the innermost is at least this many sizes from the centre. */
const STEP = 1.4;
const CORE = 2.4;
/** Degrees a second the outer ring turns. */
const TURN = 12;

export const ring: Composition = ctx => {
  const { box } = ctx;
  const m = (t: string, s: number) => ctx.measure('round', t, s);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const half = Math.min(box.width, box.height) / 2;
  // the letters of the line, each with its word, and a gap after the line before the next copy
  const letters: { ch: string; word: number }[] = [];
  ctx.words.forEach((w, i) => {
    if (i) letters.push({ ch: ' ', word: i });
    for (const ch of w.text) letters.push({ ch, word: i });
  });
  const adv = (ch: string, s: number) => m(ch, s) + TRACK * s;
  const lineLen = (s: number) => letters.reduce((a, l) => a + adv(l.ch, s), 0);
  const gap = (s: number) => m(' ', s) * 2.5 + 2 * TRACK * s;
  /** The rings' radii at size s: the outer one keeps its letters inside the box. */
  const radii = (s: number) => {
    const out: number[] = [];
    for (let r = half - 0.75 * s; r >= CORE * s; r -= STEP * s) out.push(r);
    return out;
  };
  const capacity = (s: number) => radii(s).reduce((a, r) => a + 2 * Math.PI * r, 0);
  // repeated copies when the line is short; one copy round the rings when it is long
  let s = Math.min(ctx.max * 0.34, half / 4.2);
  const repeat = lineLen(s) + gap(s) <= 2 * Math.PI * (radii(s)[0] ?? 0) * 0.55;
  if (!repeat) while (s > 0.5 && (radii(s).length === 0 || lineLen(s) > capacity(s) * 0.96)) s *= 0.94;
  const rings = radii(s);
  const pieces: Piece[] = [];
  const dur = enterDur(ctx, 0.18);
  const place = (ch: string, r: number, theta: number, at: number, dim: number, speed: number) => {
    if (ch === ' ') return;
    pieces.push(
      piece({
        text: ch,
        font: 'round',
        size: s,
        w: m(ch, s),
        x: cx + r * Math.sin(theta),
        y: cy - r * Math.cos(theta),
        rot: (theta * 180) / Math.PI,
        at,
        dur,
        from: { dx: 0, dy: 0, scale: 0.5, rot: 0 },
        dim,
        spin: { cx, cy, speed },
      }),
    );
  };
  if (repeat) {
    const spread = Math.min(0.7, 0.35 * (ctx.to - ctx.from));
    rings.forEach((r, k) => {
      const per = lineLen(s) + gap(s);
      const copies = Math.max(1, Math.floor((2 * Math.PI * r) / per));
      // the copies share the ring's spare room between them
      const slack = (2 * Math.PI * r - copies * lineLen(s)) / copies;
      const speed = (k % 2 ? -1 : 1) * TURN * (1 + 0.25 * k);
      const dim = Math.max(0.3, 1 - 0.2 * k);
      let arc = -lineLen(s) / 2;
      for (let c = 0; c < copies; c++) {
        for (const l of letters) {
          const a = adv(l.ch, s);
          const theta = (arc + a / 2) / r;
          arc += a;
          // the outer ring's first copy is the one sung; every other ripples in after it, ring by ring
          const at = k === 0 && c === 0 ? wordAt(ctx, l.word) : Math.min(ctx.to - 0.4, wordAt(ctx, 0) + 0.08 + (spread * (k * 3 + c)) / (rings.length * 3 + copies));
          place(l.ch, r, theta, Math.max(ctx.from, at), k === 0 && c === 0 ? 1 : dim, speed);
        }
        arc += slack;
      }
    });
  } else {
    // once round, from the top of the outer ring inwards
    let k = 0;
    let arc = 0;
    for (const l of letters) {
      const a = adv(l.ch, s);
      while (k < rings.length - 1 && arc + a > 2 * Math.PI * rings[k] * 0.97) {
        k++;
        arc = 0;
      }
      const r = rings[k] ?? CORE * s;
      place(l.ch, r, (arc + a / 2) / r, wordAt(ctx, l.word), 1, TURN * 0.6);
      arc += a;
    }
  }
  return { pieces, deco: [] };
};
