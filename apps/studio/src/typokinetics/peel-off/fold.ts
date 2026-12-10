// peel-off's fold: how a flat sticker is drawn with part of it lifted, in 2D. A straight fold line crosses the
// sticker's box; the part on the near side of the line (toward the corner C the peel starts from) is off the surface,
// and in its place the folded-over flap shows: that part mirrored across the line, in the sticker's back colour. Pure,
// with no JSX, so the geometry is tested in node.

export type Pt = [number, number];
export type Box = { x: number; y: number; w: number; h: number };
/** A fold: the line { X : (X - C)·n = d }. The part with (X - C)·n < d is lifted. `n` is a unit vector into the box. */
export type Fold = { c: Pt; n: Pt; d: number };

/** The angle of a sweep's fold line off upright, degrees: the line leans so a sticker lifts top corner first. */
export const SWEEP_LEAN = 20;
/** A corner lift's fold runs across the box's diagonal, kept between these angles from flat, degrees. */
export const CORNER_MIN = 35;
export const CORNER_MAX = 62;

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export const cornersOf = (b: Box): Pt[] => [
  [b.x, b.y],
  [b.x + b.w, b.y],
  [b.x + b.w, b.y + b.h],
  [b.x, b.y + b.h],
];

/** A polygon's area (shoelace), never negative. */
export const areaOf = (poly: Pt[]): number => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};

/** The part of a polygon where (X - C)·n >= d (`keep: 'far'`) or < d (`keep: 'near'`) (Sutherland–Hodgman). */
export const clipHalf = (poly: Pt[], f: Fold, keep: 'far' | 'near'): Pt[] => {
  const side = (p: Pt) => (dot(sub(p, f.c), f.n) - f.d) * (keep === 'far' ? 1 : -1);
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const k = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
};

/** A polygon cut to a box. */
export const clipBox = (poly: Pt[], b: Box): Pt[] => {
  let p = poly;
  const sides: Fold[] = [
    { c: [b.x, b.y], n: [1, 0], d: 0 },
    { c: [b.x + b.w, b.y], n: [-1, 0], d: 0 },
    { c: [b.x, b.y], n: [0, 1], d: 0 },
    { c: [b.x, b.y + b.h], n: [0, -1], d: 0 },
  ];
  for (const s of sides) if (p.length) p = clipHalf(p, s, 'far');
  return p;
};

/** A point mirrored across the fold line. */
export const reflect = (p: Pt, f: Fold): Pt => {
  const k = 2 * (f.d - dot(sub(p, f.c), f.n));
  return [p[0] + k * f.n[0], p[1] + k * f.n[1]];
};

/** The mirror across the fold line as an SVG matrix(a b c d e f). */
export const mirrorMatrix = (f: Fold): [number, number, number, number, number, number] => {
  const [nx, ny] = f.n;
  const k = dot(f.c, f.n) + f.d;
  return [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, 2 * k * nx, 2 * k * ny];
};

/** The part of the box still on the surface, the lifted part, and the flap (the lifted part mirrored over the line). */
export const pieces = (b: Box, f: Fold): { face: Pt[]; hidden: Pt[]; flap: Pt[] } => {
  const box = cornersOf(b);
  const hidden = clipHalf(box, f, 'near');
  return { face: clipHalf(box, f, 'far'), hidden, flap: hidden.map(p => reflect(p, f)) };
};

/** The share of the box that is lifted. */
export const hiddenShare = (b: Box, f: Fold): number => (b.w * b.h > 0 ? areaOf(clipHalf(cornersOf(b), f, 'near')) / (b.w * b.h) : 0);

/**
 * A sweep across the box, for laying a sticker down and peeling it off: the fold starts at the top-left corner and leans
 * SWEEP_LEAN off upright; at p = 0 nothing is lifted, at p = 1 the whole box is.
 */
export const sweepFold = (b: Box, p: number): Fold => {
  const a = (SWEEP_LEAN * Math.PI) / 180;
  const n: Pt = [Math.cos(a), Math.sin(a)];
  const most = b.w * n[0] + b.h * n[1];
  return { c: [b.x, b.y], n, d: clamp(p) * most };
};

/** The direction a corner lift's fold moves in: from the top-right corner toward the bottom-left, across the diagonal. */
export const cornerNormal = (b: Box): Pt => {
  const deg = clamp((Math.atan2(b.h, b.w) * 180) / Math.PI, CORNER_MIN, CORNER_MAX);
  const a = (deg * Math.PI) / 180;
  return [-Math.cos(a), Math.sin(a)];
};

/** A corner lift that hides `share` of the box (0 to 1), its top-right corner folded over toward the bottom-left. */
export const cornerFold = (b: Box, share: number): Fold => {
  const n = cornerNormal(b);
  const c: Pt = [b.x + b.w, b.y];
  if (share <= 0) return { c, n, d: 0 };
  const most = Math.max(...cornersOf(b).map(p => dot(sub(p, c), n)));
  let lo = 0;
  let hi = most;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (hiddenShare(b, { c, n, d: mid }) < share) lo = mid;
    else hi = mid;
  }
  return { c, n, d: (lo + hi) / 2 };
};
