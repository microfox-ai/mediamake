// doodle-punch's doodles: each kind drawn as a few hand-made strokes in a box, and the hand-drawn wobble that
// re-draws them every few frames. Pure, with no JSX: plan.ts places the doodles, index.tsx draws their paths.
import { hash, rng } from '../random.ts';

export type Pt = [number, number];
/** One pen stroke: its points in frame px; `smooth` draws a curve through them, else straight lines with round joins. */
export type Stroke = { pts: Pt[]; smooth: boolean };
export type Box = { x: number; y: number; w: number; h: number };

/** Every doodle kind. The marker set (punch), the line-flower set (bloom), the filled stickers, and the hero's ring. */
export type Kind =
  | 'arrow'
  | 'crown'
  | 'cross'
  | 'slash'
  | 'bolt'
  | 'star'
  | 'flower'
  | 'tendril'
  | 'sprig'
  | 'asterisk'
  | 'heart'
  | 'sparkle'
  | 'blossom'
  | 'starFill'
  | 'ring';

/** Each kind's width over its height, and its size beside a word of size 1. */
export const SHAPE: Record<Exclude<Kind, 'ring'>, { aspect: number; size: number }> = {
  arrow: { aspect: 1.7, size: 1.35 },
  crown: { aspect: 1.35, size: 0.95 },
  cross: { aspect: 1, size: 0.7 },
  slash: { aspect: 3.4, size: 1.8 },
  bolt: { aspect: 0.6, size: 0.85 },
  star: { aspect: 1, size: 0.72 },
  flower: { aspect: 1, size: 0.75 },
  tendril: { aspect: 1.8, size: 1.2 },
  sprig: { aspect: 0.62, size: 0.95 },
  asterisk: { aspect: 1, size: 0.62 },
  heart: { aspect: 1.1, size: 0.65 },
  sparkle: { aspect: 0.8, size: 0.85 },
  blossom: { aspect: 1, size: 0.72 },
  starFill: { aspect: 1, size: 0.65 },
};

/** Filled kinds: drawn as solid stickers with a white edge instead of a pen line. */
export const FILLED: ReadonlySet<Kind> = new Set<Kind>(['heart', 'sparkle', 'blossom', 'starFill']);

const TAU = Math.PI * 2;
const polar = (cx: number, cy: number, r: number, a: number): Pt => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

/** A kind's strokes in a unit square (0..1 each way, y down), before any hand jitter. `r` varies the drawing. */
const unitStrokes = (kind: Exclude<Kind, 'ring' | 'arrow'>, r: () => number): Stroke[] => {
  switch (kind) {
    case 'crown': {
      const o = 0.04 * r();
      return [
        {
          smooth: false,
          pts: [
            [0.05, 0.96],
            [0.0, 0.3 + o],
            [0.26, 0.62],
            [0.5, 0.04],
            [0.74, 0.6],
            [1.0, 0.26 - o],
            [0.95, 0.94],
            [0.12, 0.98],
          ],
        },
      ];
    }
    case 'cross':
      return [
        {
          smooth: true,
          pts: [
            [0.08, 0.1],
            [0.52, 0.48 + 0.06 * (r() - 0.5)],
            [0.92, 0.9],
          ],
        },
        {
          smooth: true,
          pts: [
            [0.9, 0.08],
            [0.48 + 0.06 * (r() - 0.5), 0.52],
            [0.1, 0.94],
          ],
        },
      ];
    case 'slash':
      return [
        {
          smooth: true,
          pts: [
            [0.0, 0.62],
            [0.35, 0.5],
            [0.7, 0.38],
            [1.0, 0.22],
          ],
        },
        {
          smooth: true,
          pts: [
            [0.14, 0.98],
            [0.5, 0.82],
            [0.88, 0.62],
          ],
        },
      ];
    case 'bolt':
      return [
        {
          smooth: false,
          pts: [
            [0.68, 0.0],
            [0.16, 0.56],
            [0.6, 0.5],
            [0.3, 1.0],
          ],
        },
      ];
    case 'star': {
      const pts: Pt[] = [];
      const a0 = -Math.PI / 2 + 0.2 * (r() - 0.5);
      for (let k = 0; k <= 10; k++) pts.push(polar(0.5, 0.52, k % 2 ? 0.2 : 0.5, a0 + (k * TAU) / 10));
      pts.push(polar(0.5, 0.52, 0.26, a0 + TAU / 10));
      return [{ smooth: false, pts }];
    }
    case 'asterisk': {
      const a0 = r() * Math.PI;
      return [0, 1, 2].map(k => ({
        smooth: false,
        pts: [polar(0.5, 0.5, 0.5, a0 + (k * Math.PI) / 3), polar(0.5, 0.5, 0.5, a0 + (k * Math.PI) / 3 + Math.PI)],
      }));
    }
    case 'flower': {
      // five looped petals round a small centre ring
      const a0 = r() * TAU;
      const petals: Stroke[] = [0, 1, 2, 3, 4].map(k => {
        const a = a0 + (k * TAU) / 5;
        const at = (d: number, side: number): Pt => [0.5 + d * Math.cos(a) - side * Math.sin(a), 0.5 + d * Math.sin(a) + side * Math.cos(a)];
        return {
          smooth: true,
          pts: [at(0.12, -0.03), at(0.3, -0.13), at(0.48, -0.02), at(0.44, 0.08), at(0.26, 0.12), at(0.12, 0.03)],
        };
      });
      const centre: Pt[] = Array.from({ length: 9 }, (_, k) => polar(0.5, 0.5, 0.09, (k * TAU) / 8));
      return [{ smooth: true, pts: centre }, ...petals];
    }
    case 'tendril': {
      // a wave that ends in a curl, with a small leaf on the way
      const pts: Pt[] = [];
      for (let k = 0; k <= 6; k++) pts.push([0.02 + (0.6 * k) / 6, 0.62 + 0.14 * Math.sin((k / 6) * Math.PI * 1.6 + r() * 0.5)]);
      for (let k = 1; k <= 12; k++) {
        const u = k / 12;
        pts.push(polar(0.78, 0.48, 0.2 * (1 - 0.75 * u), Math.PI * (1.05 - 2.4 * u)));
      }
      const leaf: Pt[] = [
        [0.3, 0.66],
        [0.26, 0.86],
        [0.38, 0.96],
        [0.4, 0.78],
        [0.31, 0.66],
      ];
      return [
        { smooth: true, pts },
        { smooth: true, pts: leaf },
      ];
    }
    case 'sprig': {
      const stem: Pt[] = [
        [0.5, 1.0],
        [0.44, 0.66],
        [0.56, 0.34],
        [0.5, 0.04],
      ];
      const leaf = (x: number, y: number, side: number): Stroke => ({
        smooth: true,
        pts: [
          [x, y],
          [x + side * 0.22, y - 0.12],
          [x + side * 0.46, y - 0.08],
          [x + side * 0.26, y + 0.02],
          [x, y],
        ],
      });
      return [{ smooth: true, pts: stem }, leaf(0.46, 0.72, -1), leaf(0.53, 0.46, 1), leaf(0.52, 0.2, -1)];
    }
    case 'heart': {
      const pts: Pt[] = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU;
        const x = 16 * Math.sin(a) ** 3;
        const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        pts.push([0.5 + x / 34, 0.46 - y / 34]);
      }
      return [{ smooth: true, pts }];
    }
    case 'sparkle': {
      const pts: Pt[] = [];
      for (let k = 0; k < 8; k++) {
        const a = -Math.PI / 2 + (k * TAU) / 8;
        const rr = k % 2 ? 0.13 : 0.5;
        pts.push([0.5 + rr * Math.cos(a) * 0.8, 0.5 + rr * Math.sin(a)]);
      }
      return [{ smooth: false, pts }];
    }
    case 'blossom': {
      const pts: Pt[] = [];
      const a0 = r() * TAU;
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * TAU;
        pts.push(polar(0.5, 0.5, 0.33 + 0.17 * Math.cos(5 * (a - a0)), a));
      }
      return [{ smooth: true, pts }];
    }
    case 'starFill': {
      const pts: Pt[] = [];
      for (let k = 0; k < 10; k++) pts.push(polar(0.5, 0.53, k % 2 ? 0.21 : 0.5, -Math.PI / 2 + (k * TAU) / 10));
      return [{ smooth: false, pts }];
    }
  }
};

/** Every point moved a little at random: the unevenness of a hand. `amp` is in the points' own units. */
const shaky = (strokes: Stroke[], r: () => number, amp: number): Stroke[] =>
  strokes.map(s => ({
    ...s,
    pts: s.pts.map(([x, y]) => [x + (r() - 0.5) * 2 * amp, y + (r() - 0.5) * 2 * amp] as Pt),
  }));

/** A kind's strokes fitted to a box in frame px, a little uneven (seeded: the same seed, the same drawing). */
export const strokesIn = (kind: Exclude<Kind, 'ring' | 'arrow'>, box: Box, seed: number): Stroke[] => {
  const r = rng(seed);
  const unit = shaky(unitStrokes(kind, r), r, FILLED.has(kind) ? 0.008 : 0.025);
  return unit.map(s => ({
    ...s,
    pts: s.pts.map(([u, v]) => [box.x + u * box.w, box.y + v * box.h] as Pt),
  }));
};

/** An arrow from `tail` to `head` (frame px): a bowed shaft and an open head, a little uneven. */
export const arrowStrokes = (tail: Pt, head: Pt, seed: number): Stroke[] => {
  const r = rng(seed);
  const dx = head[0] - tail[0];
  const dy = head[1] - tail[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bow = (r() < 0.5 ? -1 : 1) * 0.22 * len;
  const cx = (tail[0] + head[0]) / 2 + nx * bow;
  const cy = (tail[1] + head[1]) / 2 + ny * bow;
  const q = (u: number): Pt => [
    (1 - u) ** 2 * tail[0] + 2 * (1 - u) * u * cx + u * u * head[0],
    (1 - u) ** 2 * tail[1] + 2 * (1 - u) * u * cy + u * u * head[1],
  ];
  const shaft: Pt[] = Array.from({ length: 9 }, (_, k) => q(k / 8)).map(([x, y], k) =>
    k === 0 || k === 8 ? [x, y] : [x + (r() - 0.5) * 0.03 * len, y + (r() - 0.5) * 0.03 * len],
  );
  const before = q(0.86);
  const bx = before[0] - head[0];
  const by = before[1] - head[1];
  const bl = Math.hypot(bx, by) || 1;
  const hl = 0.26 * len;
  const turn = (a: number): Pt => [head[0] + ((bx * Math.cos(a) - by * Math.sin(a)) / bl) * hl, head[1] + ((bx * Math.sin(a) + by * Math.cos(a)) / bl) * hl];
  return [
    { smooth: true, pts: shaft },
    {
      smooth: false,
      pts: [turn(0.5 + 0.1 * r()), head, turn(-0.5 - 0.1 * r())],
    },
  ];
};

/**
 * A hand-drawn ring round an ellipse (centre, radii, turned by `deg` about `pivot`): a little more than one turn,
 * its end overshooting outwards, as a quick circle with a marker is drawn.
 */
export const ringStroke = (cx: number, cy: number, rx: number, ry: number, deg: number, pivot: Pt, seed: number): Stroke => {
  const r = rng(seed);
  const a0 = -Math.PI * (0.55 + 0.3 * r());
  const turns = 1.12 + 0.08 * r();
  const phase = r() * TAU;
  const n = 44;
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  const pts: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const a = a0 + u * turns * TAU;
    const f = 1.02 + 0.035 * Math.sin(2 * a + phase) + 0.04 * u * u;
    const x = cx + rx * f * Math.cos(a) - pivot[0];
    const y = cy + ry * f * Math.sin(a) - pivot[1];
    pts.push([pivot[0] + x * c - y * s, pivot[1] + x * s + y * c]);
  }
  return { smooth: true, pts };
};

/** The upright box round some strokes' points. */
export const boundsOf = (strokes: Stroke[]): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of strokes)
    for (const [x, y] of s.pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
};

/** A stroke's length along its points. */
export const lengthOf = (s: Stroke): number => s.pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - s.pts[i - 1][0], p[1] - s.pts[i - 1][1]) : 0), 0);

/**
 * The boil: a stroke as it is drawn at boil step `step` (a new one every few frames), every point moved by up to
 * `amp` px, and the whole stroke nudged a little; the same step gives the same drawing on every render.
 */
export const boiled = (s: Stroke, seed: number, step: number, amp: number): Stroke => {
  if (amp <= 0) return s;
  const r = rng(hash(`${seed}|${step}`));
  const ox = (r() - 0.5) * amp;
  const oy = (r() - 0.5) * amp;
  return {
    ...s,
    pts: s.pts.map(([x, y]) => [x + ox + (r() - 0.5) * 2 * amp, y + oy + (r() - 0.5) * 2 * amp] as Pt),
  };
};

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** An SVG path through a stroke's points: a smooth curve (Catmull-Rom as cubic Béziers) or straight segments. */
export const pathOf = (s: Stroke, close = false): string => {
  const p = s.pts;
  if (!p.length) return '';
  let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
  if (!s.smooth || p.length < 3) {
    for (let i = 1; i < p.length; i++) d += `L${f1(p[i][0])} ${f1(p[i][1])}`;
    return close ? `${d}Z` : d;
  }
  const at = (i: number) => p[close ? (i + p.length) % p.length : Math.max(0, Math.min(p.length - 1, i))];
  const last = close ? p.length : p.length - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return close ? `${d}Z` : d;
};
