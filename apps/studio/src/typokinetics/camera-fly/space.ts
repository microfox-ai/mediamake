// The 3D sums of camera-fly: points, turns (unit quaternions) and the camera's projection. Pure, with no JSX.
// Every frame (a camera or a plane) has x to its right, y down and z forward (away from the camera that faces it);
// a turn q maps a frame's own coordinates to the world's.

export type V3 = [number, number, number];
/** A unit quaternion: w, x, y, z. */
export type Q = [number, number, number, number];

export const DEG = Math.PI / 180;
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const lerp3 = (a: V3, b: V3, p: number): V3 => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];

export const IDENTITY: Q = [1, 0, 0, 0];
/** A turn of `deg` degrees about the unit axis `axis`. */
export const qAxis = (axis: V3, deg: number): Q => {
  const a = (deg * DEG) / 2;
  const s = Math.sin(a);
  return [Math.cos(a), axis[0] * s, axis[1] * s, axis[2] * s];
};
/** a then b in a's own frame (b is given in the frame a makes). */
export const qMul = (a: Q, b: Q): Q => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export const qConj = (q: Q): Q => [q[0], -q[1], -q[2], -q[3]];
const qNorm = (q: Q): Q => {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
};
/** v turned by q. */
export const qRot = (q: Q, v: V3): V3 => {
  const [w, x, y, z] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
/** Part of the way from a to b, the short way round. */
export const qSlerp = (a: Q, b0: Q, p: number): Q => {
  let b = b0;
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) {
    b = [-b[0], -b[1], -b[2], -b[3]];
    d = -d;
  }
  if (d > 0.9995) return qNorm([a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, a[3] + (b[3] - a[3]) * p]);
  const th = Math.acos(d);
  const sa = Math.sin((1 - p) * th) / Math.sin(th);
  const sb = Math.sin(p * th) / Math.sin(th);
  return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb, a[3] * sa + b[3] * sb];
};
/** The angle between two turns, degrees (0 to 180). */
export const qAngle = (a: Q, b: Q): number => {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, d))) / DEG;
};
/** The smallest turn taking the unit vector f to the unit vector g. */
export const qFromTo = (f: V3, g: V3): Q => {
  const c = cross(f, g);
  const d = dot(f, g);
  if (d < -0.999999) {
    const axis = Math.abs(f[0]) < 0.9 ? cross(f, [1, 0, 0]) : cross(f, [0, 1, 0]);
    const n = len3(axis);
    return [0, axis[0] / n, axis[1] / n, axis[2] / n];
  }
  return qNorm([1 + d, c[0], c[1], c[2]]);
};

/** A camera: where it is and which way it faces (its own z is the way it looks). */
export type Camera = { pos: V3; q: Q };
/** A world point in the camera's own coordinates (z is the depth in front of it). */
export const toCamera = (cam: Camera, p: V3): V3 => qRot(qConj(cam.q), sub(p, cam.pos));

// ---- the same camera as three.js takes it. three's camera space has x to the right, y UP and z towards the viewer (it
// looks along -z): the frames above with y and z turned round, which is a half turn about x, so nothing is mirrored.

/** A point (or a direction) of the frames above in three.js's. */
export const toThree = (v: V3): V3 => [v[0], -v[1], -v[2]];

/**
 * The projection of a camera whose focal length is `F` px and whose axis meets the picture at (cx, cy) px on a canvas
 * of width × height px: a three.js projection matrix (16 numbers, a column after another), from `near` to `far` px in
 * front of it. Through it a point x, y, z of the frames above lands at cx + F x / z, cy + F y / z, as the plan works
 * it out (`project` is that sum done through the matrix, as three.js does it).
 */
export const projectionOf = (F: number, cx: number, cy: number, width: number, height: number, near: number, far: number): number[] => {
  const k = near / F;
  const [left, right, top, bottom] = [-cx * k, (width - cx) * k, cy * k, -(height - cy) * k];
  const x = (2 * near) / (right - left);
  const y = (2 * near) / (top - bottom);
  const a = (right + left) / (right - left);
  const b = (top + bottom) / (top - bottom);
  const c = -(far + near) / (far - near);
  const d = (-2 * far * near) / (far - near);
  return [x, 0, 0, 0, 0, y, 0, 0, a, b, c, -1, 0, 0, d, 0];
};

/** A 4 × 4 (a column after another) times the point v. */
export const transform = (m: number[], v: V3): V3 => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
];

/** Where a point of three.js's camera space lands on a canvas of width × height px through a projection matrix: px from its top left. */
export const project = (projection: number[], v: V3, width: number, height: number): [number, number] => {
  const m = projection;
  const w = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15];
  const ndcX = (m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12]) / w;
  const ndcY = (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13]) / w;
  return [((ndcX + 1) / 2) * width, ((1 - ndcY) / 2) * height];
};
