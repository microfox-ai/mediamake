/**
 * Small geometry helpers a shot and its styles share: points, outlines and easing. No colour, no time.
 * A shot builds each part's outline with them; a style lays an outline on the canvas with `trace`
 * and then fills, strokes or clips it its own way.
 */
export type Pt = [number, number];
export type Poly = Pt[];

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
export const mix = (a: Pt, b: Pt, u: number): Pt => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];

/** 0 before `a`, 1 after `b`, eased in between: how far a move has got. */
export const smooth = (a: number, b: number, v: number): number => {
  const u = clamp((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/**
 * A fixed number in 0..1 for a pair of whole numbers: the same everywhere, on every frame. For
 * variety by index (this bump's size, that feather's tilt) without making an `rng` for it.
 */
export const noise = (a: number, b = 0): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

/** A point turned by `a` radians about the origin. */
export const rot = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];

export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 22): Poly =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt;
  });

/** A point on the curve from p0 to p2 that bends towards p1 (u from 0 to 1): a flight path, a neck. */
export const quad = (p0: Pt, p1: Pt, p2: Pt, u: number): Pt => {
  const v = 1 - u;
  return [v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0], v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1]];
};

export const bounds = (poly: Poly) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

export const centroid = (poly: Poly): Pt => {
  let x = 0, y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return [x / poly.length, y / poly.length];
};

/** An outline grown (d > 0) or shrunk (d < 0) from its centre, roughly: enough for a second outline or an inner line. */
export const inflate = (poly: Poly, d: number): Poly => {
  const c = centroid(poly);
  return poly.map(p => {
    const dx = p[0] - c[0], dy = p[1] - c[1];
    const l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / l) * d, p[1] + (dy / l) * d] as Pt;
  });
};

/** Lays a closed outline on the canvas as the current path. `curved` rounds it through its points. */
export const trace = (ctx: CanvasRenderingContext2D, poly: Poly, curved = false): void => {
  ctx.beginPath();
  if (poly.length < 2) return;
  if (!curved) {
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  } else {
    const n = poly.length;
    const mid = (i: number): Pt => mix(poly[i % n], poly[(i + 1) % n], 0.5);
    const m0 = mid(n - 1);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const m = mid(i);
      ctx.quadraticCurveTo(poly[i][0], poly[i][1], m[0], m[1]);
    }
  }
  ctx.closePath();
};
