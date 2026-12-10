// bar-wipe's geometry: where the bar is, and what part of a line's text it has uncovered, at a moment. Pure, with no
// JSX. A bar is only ever drawn while it moves; the text is shown by clipping it to where the bar has passed, so once
// a wipe is done nothing is left behind the words.
import type { BarKind } from './options.ts';

/** A row's place in frame pixels: its left, its top (the top of its line box) and its width. */
export type RowGeo = { x: number; y: number; w: number };
export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type WipeSpec = {
  kind: BarKind;
  /** The rectangle the line fills, with a little room around it (frame px). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The rectangle the bars cross to wipe this line on and off: this line's own, or the two lines' together when one pass of bars takes one off and puts the next on. */
  rin: Rect;
  rout: Rect;
  /** Slats: the share of the sweep each strip is under the bar, and how solidly the bar covers a strip as it passes. */
  band: number;
  gain: number;
  /** The text size, px. */
  size: number;
  /** The bar's thickness, px. */
  th: number;
  /** How many strips the slats are. */
  count: number;
  /** The diagonal's lean: how far a bar moves sideways for each px down. */
  lean: number;
  rows: RowGeo[];
  /** The wipe on runs from `from` to `enterEnd`; the line stands whole until `exitFrom`; the wipe off ends at `to`. */
  from: number;
  enterEnd: number;
  exitFrom: number;
  to: number;
};
/** What a row looks like in a `single` wipe: where it has slid to, and the window it shows through. */
export type RowWipe = { dy: number; clip: string; hidden: boolean };
/** What shows of a line at a moment. `clip` is a path (evenodd) the text is cut to, null for no cut; `bar` is a path of the bar. */
export type Wipe = { shown: boolean; clip: string | null; rows: RowWipe[] | null; bar: string };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Slow at each end, quick through the middle. */
export const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * clamp(p) + 2, 3) / 2);
const f = (n: number) => +n.toFixed(2);
const rect = (x0: number, y0: number, x1: number, y1: number) => `M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`;

type Pt = [number, number];
const poly = (pts: Pt[]) => (pts.length < 3 ? '' : `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`);

/** A convex polygon cut to a rectangle (Sutherland-Hodgman). */
const cut = (pts: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] => {
  const edges: { inside: (p: Pt) => boolean; cross: (a: Pt, b: Pt) => Pt }[] = [
    { inside: p => p[0] >= x0, cross: (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])] },
    { inside: p => p[0] <= x1, cross: (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])] },
    { inside: p => p[1] >= y0, cross: (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0] },
    { inside: p => p[1] <= y1, cross: (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1] },
  ];
  let out = pts;
  for (const e of edges) {
    const input = out;
    out = [];
    input.forEach((cur, i) => {
      const prev = input[(i + input.length - 1) % input.length];
      if (e.inside(cur)) {
        if (!e.inside(prev)) out.push(e.cross(prev, cur));
        out.push(cur);
      } else if (e.inside(prev)) out.push(e.cross(prev, cur));
    });
    if (!out.length) break;
  }
  return out;
};

/** Which part of its life a line is in at song time t, and how far through the wipe it is (0..1, straight in time). */
export const stageAt = (s: Pick<WipeSpec, 'from' | 'enterEnd' | 'exitFrom' | 'to'>, t: number): { mode: 'none' | 'in' | 'hold' | 'out'; p: number } => {
  if (t < s.from || t >= s.to) return { mode: 'none', p: 0 };
  if (t < s.enterEnd) return { mode: 'in', p: clamp((t - s.from) / Math.max(1e-6, s.enterEnd - s.from)) };
  if (t < s.exitFrom) return { mode: 'hold', p: 1 };
  return { mode: 'out', p: clamp((t - s.exitFrom) / Math.max(1e-6, s.to - s.exitFrom)) };
};

// A field of strips across the whole block, moving together as one front: a strip is covered by its bar as the front
// reaches it (the bar grows from the top or the bottom, full height at the middle of its turn) and the words change
// under the bar, so ahead of the front is the old state and behind it the new.
const slatsAt = (s: WipeSpec, p: number, entering: boolean): Wipe => {
  const { x0, y0, x1, y1 } = entering ? s.rin : s.rout;
  const n = s.count;
  const sw = (x1 - x0) / n;
  const H = y1 - y0;
  const bandT = n > 1 ? s.band : 1;
  const shows: string[] = [];
  const bars: string[] = [];
  for (let i = 0; i < n; i++) {
    const order = n > 1 ? i / (n - 1) : 0;
    const st = clamp((p - order * (1 - bandT)) / bandT);
    const a = x0 + i * sw - (i > 0 ? 0.5 : 0);
    const b = x0 + (i + 1) * sw + (i < n - 1 ? 0.5 : 0);
    if (entering ? st >= 0.5 : st < 0.5) shows.push(rect(a, y0, b, y1));
    const h = clamp(s.gain * (1 - Math.abs(2 * st - 1))) * H;
    if (h > 0.5) bars.push(i % 2 ? rect(x0 + i * sw, y1 - h, x0 + (i + 1) * sw, y1) : rect(x0 + i * sw, y0, x0 + (i + 1) * sw, y0 + h));
  }
  return { shown: shows.length > 0, clip: shows.join(''), rows: null, bar: bars.join('') };
};

const diagonalAt = (s: WipeSpec, p: number, entering: boolean): Wipe => {
  const { th, lean: k } = s;
  const { x0, y0, x1, y1 } = entering ? s.rin : s.rout;
  const H = y1 - y0;
  const umin = x0 + Math.min(0, H * k);
  const umax = x1 + Math.max(0, H * k);
  const uE = umin + ease(p) * (umax - umin + th);
  // the bar's front edge at a height: the line u = uE, where u = x + (y - y0) * k
  const xe = (y: number) => uE - (y - y0) * k;
  const Y0 = y0 - 2;
  const Y1 = y1 + 2;
  const far = Math.abs(H * k) + th + 4;
  const Xmin = x0 - far;
  const Xmax = x1 + far;
  const show: Pt[] = entering
    ? [[Xmin, Y0], [xe(Y0), Y0], [xe(Y1), Y1], [Xmin, Y1]]
    : [[xe(Y0), Y0], [Xmax, Y0], [Xmax, Y1], [xe(Y1), Y1]];
  const band = cut([[xe(Y0) - th, Y0], [xe(Y0), Y0], [xe(Y1), Y1], [xe(Y1) - th, Y1]], x0, y0, x1, y1);
  const clip = poly(cut(show, x0 - far, Y0, x1 + far, Y1));
  // the part of the text that shows is in view only if the line has crossed the rectangle
  const inside = entering ? uE > umin + 0.01 : uE < umax - 0.01;
  return { shown: inside, clip, rows: null, bar: poly(band) };
};

const frameAt = (s: WipeSpec, p: number, entering: boolean): Wipe => {
  const { x0, y0, x1, y1, th } = s;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const q = ease(entering ? p : 1 - p);
  const hw = q * ((x1 - x0) / 2 + th + 2);
  const hh = q * ((y1 - y0) / 2 + th + 2);
  // the frame grows from nothing and thins away as it passes the text; the same going out, run backwards
  const t = th * clamp(Math.min(q / 0.12, (1 - q) / 0.25));
  const hole = rect(cx - hw, cy - hh, cx + hw, cy + hh);
  const full = q >= 1 - 1e-6;
  const ring = q > 1e-6 && t > 0.2 ? `${rect(cx - hw - t, cy - hh - t, cx + hw + t, cy + hh + t)}${hole}` : '';
  return { shown: q > 1e-6, clip: full ? null : q <= 1e-6 ? '' : hole, rows: null, bar: ring };
};

const singleAt = (s: WipeSpec, p: number, entering: boolean): Wipe => {
  const { size, th, rows, x0, x1 } = s;
  const R = rows.length;
  const total = 1 + 0.15 * (R - 1);
  const bars: string[] = [];
  const out: RowWipe[] = rows.map((r, i) => {
    const pr = clamp(p * total - 0.15 * i);
    const grow = ease(clamp(pr / 0.3));
    const shrink = ease(clamp((pr - 0.7) / 0.3));
    const e = ease(clamp((pr - 0.15) / 0.7));
    const dy = size * 1.1 * (entering ? 1 - e : e);
    const yb = r.y + size * 1.02;
    const bx0 = r.x + r.w * shrink;
    const bx1 = r.x + r.w * grow;
    if (pr > 0 && pr < 1 && bx1 - bx0 > 0.5) bars.push(rect(bx0, yb, bx1, yb + th));
    return { dy, clip: rect(x0 - size, r.y - size * 0.25, x1 + size, yb), hidden: dy >= size * 1.02 };
  });
  return { shown: out.some(r => !r.hidden), clip: null, rows: out, bar: bars.join('') };
};

/** What shows of a line, and its bar, at song time t. */
export const wipeAt = (s: WipeSpec, t: number): Wipe => {
  const { mode, p } = stageAt(s, t);
  if (mode === 'none') return { shown: false, clip: '', rows: null, bar: '' };
  if (mode === 'hold') return { shown: true, clip: null, rows: null, bar: '' };
  const entering = mode === 'in';
  switch (s.kind) {
    case 'diagonal':
      return diagonalAt(s, p, entering);
    case 'frame':
      return frameAt(s, p, entering);
    case 'single':
      return singleAt(s, p, entering);
    default:
      return slatsAt(s, p, entering);
  }
};
