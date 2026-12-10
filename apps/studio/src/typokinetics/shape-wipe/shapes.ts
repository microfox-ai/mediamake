// shape-wipe's shapes: where the shape of a pass is at a moment, as SVG paths to draw and as a test of whether a point
// lies under it. Every shape is empty at the pass's start and end, covers the whole region at its middle (where the
// words and the palette swap), grows over the old words before that and opens off the new ones after. The geometry is
// our own: a few seeded numbers a pass (random.ts), the same on every frame and every render. Pure, with no JSX.
import { hash, rng } from '../random.ts';
import type { ShapeKind } from './options.ts';

export type Field = { x0: number; y0: number; x1: number; y1: number };
/** A disc a short line rests on (circles only): where the shape's last pose sits, under the words. */
export type Rest = { x: number; y: number; r: number };
/** A shape at a moment: what is drawn over the words (`over`), what lies under them (`under`, the resting disc), and the test. */
export type ShapeNow = { over: string[]; under: string[]; covers: (x: number, y: number) => boolean };
export type Shape = { at: (p: number) => ShapeNow };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Speeds up into the middle of the pass, where the shape covers everything... */
const easeIn = (u: number) => clamp(u) * clamp(u);
/** ...and slows a little as it opens off the new words (gently, so the opening is seen). */
const easeOut = (u: number) => 1 - Math.pow(1 - clamp(u), 1.4);
/** Where in its pass a shape covers the whole region: it grows over the old words before, and opens off the new ones after (the longer part). */
export const MID = 0.4;
/** How far a piece that starts `delay` late (0..0.4) is through its cover (p < MID) and its opening (p > MID). */
const phases = (p: number, delayIn: number, delayOut: number) => {
  const u = clamp(p / MID);
  const v = clamp((p - MID) / (1 - MID));
  return { q1: easeIn((u - delayIn) / (1 - delayIn)), q2: p <= MID ? 0 : easeOut(v / (1 - delayOut)) };
};
const f = (n: number) => +n.toFixed(1);
const poly = (pts: [number, number][]) => (pts.length < 3 ? '' : `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`);
/** A smooth closed curve through points (quadratic curves through the midpoints). */
const smooth = (pts: [number, number][]) => {
  const n = pts.length;
  if (n < 3) return '';
  const mid = (i: number): [number, number] => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(0);
  let d = `M${f(m0[0])} ${f(m0[1])}`;
  for (let i = 1; i <= n; i++) {
    const [cx, cy] = pts[i % n];
    const m = mid(i);
    d += `Q${f(cx)} ${f(cy)} ${f(m[0])} ${f(m[1])}`;
  }
  return `${d}Z`;
};
const circle = (x: number, y: number, r: number) =>
  r <= 0.5 ? '' : `M${f(x - r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x - r)} ${f(y)}Z`;

/** A wobble from -1 to 1 along a coordinate: a few sines of seeded phase and speed. */
const wobbleOf = (r: () => number, waves: number[]) => {
  const ph = waves.map(() => r() * Math.PI * 2);
  const amp = waves.map(() => 0.6 + 0.4 * r());
  const sum = amp.reduce((a, b) => a + b, 0);
  return (x: number, drift = 0) => waves.reduce((acc, k, i) => acc + amp[i] * Math.sin(k * x + ph[i] + drift * (i + 1)), 0) / sum;
};

/** A blob that grows from the middle (or a corner) to swallow the region, then opens into a ring from the same point. */
const blob = (field: Field, r: () => number, corner: boolean): Shape => {
  const corners: [number, number][] = [[field.x0, field.y0], [field.x1, field.y0], [field.x1, field.y1], [field.x0, field.y1]];
  const [ox, oy] = corner ? corners[Math.floor(r() * 4) % 4] : [(field.x0 + field.x1) / 2, (field.y0 + field.y1) / 2];
  const rmax = Math.max(...corners.map(([x, y]) => Math.hypot(x - ox, y - oy)));
  const A = 0.14;
  const R = (rmax * 1.03) / (1 - A);
  const outer = wobbleOf(r, [2, 3, 5]);
  const inner = wobbleOf(r, [2, 3, 4]);
  const N = 72;
  const ring = (rad: (th: number) => number) =>
    Array.from({ length: N }, (_, i): [number, number] => {
      const th = (i / N) * Math.PI * 2;
      const d = rad(th);
      return [ox + d * Math.cos(th), oy + d * Math.sin(th)];
    });
  return {
    at: p => {
      const { q1, q2 } = phases(p, 0, 0);
      const drift = p * 2.2;
      const ro = (th: number) => R * (p <= MID ? q1 : 1 + 0.4 * q2) * (1 + A * outer(th, drift));
      const ri = (th: number) => (p <= MID ? 0 : R * q2 * (1 + A * inner(th, -drift)));
      const over = p <= 0 || p >= 1 ? [] : [smooth(ring(ro)) + (p > MID && q2 > 0.002 ? smooth(ring(ri).reverse()) : '')];
      return {
        over,
        under: [],
        covers: (x, y) => {
          if (p <= 0 || p >= 1) return false;
          const d = Math.hypot(x - ox, y - oy);
          const th = Math.atan2(y - oy, x - ox);
          return d < ro(th) && !(d < ri(th));
        },
      };
    },
  };
};

/** A few discs that roll in from the sides and grow until they meet over the region, then part again. */
const circles = (field: Field, r: () => number, rest: Rest | null): Shape => {
  const W = field.x1 - field.x0;
  const H = field.y1 - field.y0;
  const cols = Math.max(1, Math.round((W / H) * 1.6));
  const rows = Math.max(1, Math.round((H / W) * 1.6));
  const cw = W / cols;
  const ch = H / rows;
  const fx = (field.x0 + field.x1) / 2;
  const fy = (field.y0 + field.y1) / 2;
  const side = r() < 0.5 ? -1 : 1;
  const discs = Array.from({ length: cols * rows }, (_, i) => {
    const x = field.x0 + (i % cols + 0.5) * cw;
    const y = field.y0 + (Math.floor(i / cols) + 0.5) * ch;
    let dx = x - fx;
    let dy = y - fy;
    const len = Math.hypot(dx, dy);
    if (len < 1) [dx, dy] = [side * (i % 2 ? -1 : 1), 0];
    else [dx, dy] = [dx / len, dy / len];
    return { x, y, rad: Math.hypot(cw / 2, ch / 2) * 1.04, dx, dy, din: 0.3 * r(), dout: 0.3 * r() };
  });
  // the disc that comes to rest under a short line: the one nearest it
  const restAt = rest ? discs.reduce((best, d, i) => (Math.hypot(d.x - rest.x, d.y - rest.y) < Math.hypot(discs[best].x - rest.x, discs[best].y - rest.y) ? i : best), 0) : -1;
  return {
    at: p => {
      const now = discs.map((d, i) => {
        const { q1, q2 } = phases(p, d.din, d.dout);
        if (p <= MID) return { x: d.x + d.dx * (1 - q1) * d.rad * 0.9, y: d.y + d.dy * (1 - q1) * d.rad * 0.9, rad: d.rad * q1, under: false };
        if (i === restAt && rest) return { x: d.x + (rest.x - d.x) * q2, y: d.y + (rest.y - d.y) * q2, rad: d.rad + (rest.r - d.rad) * q2, under: true };
        return { x: d.x + d.dx * q2 * d.rad * 0.9, y: d.y + d.dy * q2 * d.rad * 0.9, rad: d.rad * (1 - q2), under: false };
      });
      const live = p > 0 && (p < 1 || !!rest);
      return {
        over: live ? now.filter(c => !c.under).map(c => circle(c.x, c.y, c.rad)).filter(Boolean) : [],
        under: live ? now.filter(c => c.under).map(c => circle(c.x, c.y, c.rad)) : [],
        covers: (x, y) => live && now.some(c => !c.under && Math.hypot(x - c.x, y - c.y) < c.rad),
      };
    },
  };
};

/** Thick strokes with ragged edges and bristly ends that sweep across the region one way, and their tails after them. */
const brush = (field: Field, r: () => number): Shape => {
  const W = field.x1 - field.x0;
  const H = field.y1 - field.y0;
  const K = Math.max(2, Math.min(6, Math.round(H / (Math.max(W, H) * 0.35))));
  const T = (1.5 * H) / K;
  const M = 0.16 * W;
  const dir = r() < 0.5 ? 1 : -1;
  const lean = (r() - 0.5) * 0.3;
  const strokes = Array.from({ length: K }, (_, k) => ({
    yc: field.y0 + ((k + 0.5) * H) / K,
    top: wobbleOf(r, [3, 7, 13].map(w => (w * 2 * Math.PI) / W)),
    bottom: wobbleOf(r, [3, 7, 13].map(w => (w * 2 * Math.PI) / W)),
    front: wobbleOf(r, [4, 9, 15].map(w => (w * 2 * Math.PI) / T)),
    tail: wobbleOf(r, [4, 9, 15].map(w => (w * 2 * Math.PI) / T)),
    din: 0.5 * r(),
    dout: 0.5 * r(),
  }));
  // along the sweep: 0 at the side it starts from
  const along = (x: number) => (dir > 0 ? x - field.x0 : field.x1 - x);
  const backX = (a: number) => (dir > 0 ? field.x0 + a : field.x1 - a);
  return {
    at: p => {
      const now = strokes.map(s => {
        const { q1, q2 } = phases(p, s.din, s.dout);
        const head = -M + (W + 2 * M) * q1;
        const tail = p <= MID ? -M - 0.1 * W : -M + (W + 2 * M) * q2;
        const fr = (y: number) => head + 0.07 * W * s.front(y) + lean * (y - s.yc);
        const tl = (y: number) => tail + 0.07 * W * s.tail(y) + lean * (y - s.yc);
        const hi = (a: number) => s.yc - (T / 2) * (1 + 0.12 * s.top(a));
        const lo = (a: number) => s.yc + (T / 2) * (1 + 0.12 * s.bottom(a));
        return { s, fr, tl, hi, lo, empty: head <= tail + 1 };
      });
      const live = p > 0 && p < 1;
      return {
        over: live
          ? now
              .filter(n => !n.empty)
              .map(n => {
                const a0 = n.tl(n.s.yc);
                const a1 = n.fr(n.s.yc);
                const pts: [number, number][] = [];
                for (let i = 0; i <= 16; i++) {
                  const a = a0 + ((a1 - a0) * i) / 16;
                  pts.push([backX(a), n.hi(a)]);
                }
                for (let i = 1; i < 10; i++) {
                  const y = n.hi(a1) + ((n.lo(a1) - n.hi(a1)) * i) / 10;
                  pts.push([backX(n.fr(y)), y]);
                }
                for (let i = 16; i >= 0; i--) {
                  const a = a0 + ((a1 - a0) * i) / 16;
                  pts.push([backX(a), n.lo(a)]);
                }
                for (let i = 9; i > 0; i--) {
                  const y = n.hi(a0) + ((n.lo(a0) - n.hi(a0)) * i) / 10;
                  pts.push([backX(n.tl(y)), y]);
                }
                return poly(pts);
              })
          : [],
        under: [],
        covers: (x, y) => {
          if (!live) return false;
          const a = along(x);
          return now.some(n => !n.empty && y >= n.hi(a) && y <= n.lo(a) && a >= n.tl(y) && a <= n.fr(y));
        },
      };
    },
  };
};

/** Two banks of lumpy clouds that close from the top and the bottom, rolling sideways, and part again. */
const clouds = (field: Field, r: () => number): Shape => {
  const W = field.x1 - field.x0;
  const H = field.y1 - field.y0;
  const short = Math.min(W, H);
  const nb = Math.max(4, Math.min(12, Math.round(W / (0.24 * short))));
  const step = W / nb;
  const roll = (r() < 0.5 ? -1 : 1) * step * 0.8;
  const bank = () =>
    Array.from({ length: nb + 3 }, (_, j) => ({ x: field.x0 + (j - 1) * step + step * 0.3 * (r() - 0.5), rad: step * (0.62 + 0.2 * r()) }));
  const top = bank();
  const bottom = bank();
  const hmax = step * 0.85;
  const lump = (bumps: { x: number; rad: number }[], shift: number) => (x: number) => {
    let h = 0;
    for (const b of bumps) {
      const dx = x - (b.x + shift);
      if (Math.abs(dx) < b.rad) h = Math.max(h, Math.sqrt(b.rad * b.rad - dx * dx));
    }
    return h;
  };
  const cy = (field.y0 + field.y1) / 2;
  return {
    at: p => {
      const { q1: t1, q2: t2 } = phases(p, 0, 0);
      const { q1: b1, q2: b2 } = phases(p, 0.12, 0.12);
      const far = hmax + 4;
      const yt = p <= MID ? field.y0 - far + (cy - field.y0 + far) * t1 : cy - (cy - field.y0 + far) * t2;
      const yb = p <= MID ? field.y1 + far - (field.y1 + far - cy) * b1 : cy + (field.y1 + far - cy) * b2;
      const lt = lump(top, roll * p);
      const lb = lump(bottom, -roll * p);
      const live = p > 0 && p < 1;
      const edge = (y: number, l: (x: number) => number, sign: number, cap: number) => {
        const pts: [number, number][] = [[field.x0 - step, cap]];
        const n = nb * 8;
        for (let i = 0; i <= n; i++) {
          const x = field.x0 - step + ((W + 2 * step) * i) / n;
          pts.push([x, y + sign * l(x)]);
        }
        pts.push([field.x1 + step, cap]);
        return poly(pts);
      };
      return {
        over: live ? [edge(yt, lt, 1, field.y0 - far - 10), edge(yb, lb, -1, field.y1 + far + 10)] : [],
        under: [],
        covers: (x, y) => live && (y <= yt + lt(x) || y >= yb - lb(x)),
      };
    },
  };
};

/** Wedges that open from a point outside the region until they meet, then narrow away as they sweep on. */
const rays = (field: Field, r: () => number): Shape => {
  const W = field.x1 - field.x0;
  const H = field.y1 - field.y0;
  const below = r() < 0.6;
  const ox = field.x0 + W * (0.2 + 0.6 * r());
  const oy = below ? field.y1 + 0.3 * H : field.y0 - 0.3 * H;
  const corners: [number, number][] = [[field.x0, field.y0], [field.x1, field.y0], [field.x1, field.y1], [field.x0, field.y1]];
  const angles = corners.map(([x, y]) => Math.atan2(y - oy, x - ox));
  const m = 0.04;
  const a0 = Math.min(...angles) - m;
  const a1 = Math.max(...angles) + m;
  const N = 7;
  const S = (a1 - a0) / N;
  const turn = (r() < 0.5 ? -1 : 1) * 0.35 * S;
  const wedges = Array.from({ length: N }, (_, k) => ({ th: a0 + (k + 0.5) * S, din: 0.35 * r(), dout: 0.35 * r() }));
  const R = 4 * Math.max(W, H);
  return {
    at: p => {
      const now = wedges.map(w => {
        const { q1, q2 } = phases(p, w.din, w.dout);
        const hw = p <= MID ? (S / 2) * 1.08 * q1 : (S / 2) * 1.08 * (1 - q2);
        return { th: w.th + (p <= MID ? -turn * (1 - q1) : turn * q2), hw };
      });
      const live = p > 0 && p < 1;
      return {
        over: live
          ? now
              .filter(w => w.hw > 0.001)
              .map(w =>
                poly([
                  [ox, oy],
                  [ox + R * Math.cos(w.th - w.hw), oy + R * Math.sin(w.th - w.hw)],
                  [ox + R * Math.cos(w.th + w.hw), oy + R * Math.sin(w.th + w.hw)],
                ]),
              )
          : [],
        under: [],
        covers: (x, y) => {
          if (!live) return false;
          const a = Math.atan2(y - oy, x - ox);
          return now.some(w => Math.abs(a - w.th) <= w.hw);
        },
      };
    },
  };
};

/** Four slashes, pointed at both ends, that tear across the region and widen until they meet, then thin and tear away. */
const scratch = (field: Field, r: () => number): Shape => {
  const phi = (r() < 0.5 ? -1 : 1) * (0.6 + 0.35 * r()) + (r() < 0.5 ? 0 : Math.PI);
  const d: [number, number] = [Math.cos(phi), Math.sin(phi)];
  const n: [number, number] = [-d[1], d[0]];
  const cx = (field.x0 + field.x1) / 2;
  const cy = (field.y0 + field.y1) / 2;
  const corners: [number, number][] = [[field.x0, field.y0], [field.x1, field.y0], [field.x1, field.y1], [field.x0, field.y1]];
  const us = corners.map(([x, y]) => (x - cx) * d[0] + (y - cy) * d[1]);
  const vs = corners.map(([x, y]) => (x - cx) * n[0] + (y - cy) * n[1]);
  const umin = Math.min(...us);
  const umax = Math.max(...us);
  const vmin = Math.min(...vs);
  const vmax = Math.max(...vs);
  const L = umax - umin;
  const K = 4;
  const Sv = (vmax - vmin) / K;
  const slashes = Array.from({ length: K }, (_, k) => ({ v: vmin + (k + 0.5) * Sv, edge: wobbleOf(r, [3, 7, 12].map(w => (w * 2 * Math.PI) / L)), din: 0.4 * r(), dout: 0.4 * r() }));
  const start = umin - 0.3 * L;
  const full = 1.6 * L;
  return {
    at: p => {
      const now = slashes.map(s => {
        const { q1, q2 } = phases(p, s.din, s.dout);
        const slide = p <= MID ? 0 : 0.3 * L * q2;
        const u0 = start + slide;
        const u1 = start + full * q1 + slide;
        const width = p <= MID ? 0.35 + 0.65 * q1 : 1 - q2;
        const hw = (u: number) => {
          const taper = clamp(Math.min((u - u0) / (0.25 * L), (u1 - u) / (0.25 * L)));
          return (Sv / 2) * 1.2 * width * taper * (1 + 0.1 * s.edge(u));
        };
        return { s, u0, u1, hw };
      });
      const live = p > 0 && p < 1;
      const at = (u: number, v: number): [number, number] => [cx + u * d[0] + v * n[0], cy + u * d[1] + v * n[1]];
      return {
        over: live
          ? now
              .filter(x => x.u1 > x.u0 + 1)
              .map(x => {
                const pts: [number, number][] = [];
                for (let i = 0; i <= 18; i++) {
                  const u = x.u0 + ((x.u1 - x.u0) * i) / 18;
                  pts.push(at(u, x.s.v - x.hw(u)));
                }
                for (let i = 18; i >= 0; i--) {
                  const u = x.u0 + ((x.u1 - x.u0) * i) / 18;
                  pts.push(at(u, x.s.v + x.hw(u)));
                }
                return poly(pts);
              })
          : [],
        under: [],
        covers: (x, y) => {
          if (!live) return false;
          const u = (x - cx) * d[0] + (y - cy) * d[1];
          const v = (x - cx) * n[0] + (y - cy) * n[1];
          return now.some(s => u > s.u0 && u < s.u1 && Math.abs(v - s.s.v) < s.hw(u));
        },
      };
    },
  };
};

/** The shape of one pass over `field`: the same seed gives the same shape on every frame. */
export const shapeOf = (kind: ShapeKind, field: Field, seed: string, opts: { corner?: boolean; rest?: Rest | null } = {}): Shape => {
  const r = rng(hash(`${kind}|${seed}`));
  switch (kind) {
    case 'circles':
      return circles(field, r, opts.rest ?? null);
    case 'brush':
      return brush(field, r);
    case 'clouds':
      return clouds(field, r);
    case 'rays':
      return rays(field, r);
    case 'scratch':
      return scratch(field, r);
    default:
      return blob(field, r, !!opts.corner);
  }
};
