// text-ring's shapes: where a letter sits on the cylinder, ring, sphere, helix or square at a turn of the shape, as a
// 4 × 4 transform, and the outline every letter can reach, so the whole shape is sized to the region. Pure, no JSX.
// Coordinates are CSS's: x right, y down, z toward the viewer, from the stage's centre; a point at depth z is drawn
// F / (F − z) times its size (the CSS perspective F).
import type { Path } from './options.ts';

/** A 4 × 4 transform, row by row. */
export type M4 = number[];
const DEG = Math.PI / 180;

export const mul = (a: M4, b: M4): M4 => {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
};
export const translate = (x: number, y: number, z: number): M4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
/** A turn about the x axis by d degrees: the front (z) goes down (+y). */
export const rotX = (d: number): M4 => {
  const c = Math.cos(d * DEG);
  const s = Math.sin(d * DEG);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
};
/** A turn about the y axis by d degrees: the front (z) goes right (+x). */
export const rotY = (d: number): M4 => {
  const c = Math.cos(d * DEG);
  const s = Math.sin(d * DEG);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
};
/** A turn in the picture's plane by d degrees, clockwise on screen. */
export const rotZ = (d: number): M4 => {
  const c = Math.cos(d * DEG);
  const s = Math.sin(d * DEG);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
export const apply = (m: M4, x: number, y: number, z: number): [number, number, number] => [
  m[0] * x + m[1] * y + m[2] * z + m[3],
  m[4] * x + m[5] * y + m[6] * z + m[7],
  m[8] * x + m[9] * y + m[10] * z + m[11],
];
/** As CSS's matrix3d wants it: column by column. */
export const cssMatrix = (m: M4): number[] => [0, 1, 2, 3].flatMap(c => [0, 1, 2, 3].map(r => m[r * 4 + c]));

/** A point projected to the screen, from the stage's centre, with perspective F. */
export const project = (p: [number, number, number], F: number): [number, number] => {
  const g = F / Math.max(1e-6, F - p[2]);
  return [p[0] * g, p[1] * g];
};

/**
 * The shape's measures, at its own scale: `R` its radius (half the square's side), `F` the perspective, `S` the largest
 * letter, `W` the widest row a phrase may have (along the drum, or along the ring's arc), `pitch` how far the helix
 * drops in one turn, `rows` the sphere's row spacing, `tilt` its lean in degrees.
 */
export type Geometry = { path: Path; R: number; F: number; S: number; W: number; pitch: number; rows: number; tilt: number };

/** The drum's turn from one phrase to the next, degrees. */
export const STEP = 26;
/**
 * A letter is drawn while it faces within FADE_TO degrees of the viewer, fading from FACE: within FACE it reads. Toward
 * the shape's outline (seen in perspective) the letters at its side crowd into each other, so they are gone by FADE_TO.
 */
export const FACE = 58;
export const FADE_TO = 64;
/** On the square, how far round the path either side of the top's centre letters show, in sides. */
const SQUARE_REACH = 1.4;

/** The tilt as a transform of the whole shape. */
export const tiltOf = (g: Geometry): M4 => (g.path === 'cylinder' ? rotY(g.tilt) : g.path === 'square' ? rotX(-g.tilt) : rotX(g.tilt));

/**
 * Where a letter sits: `at`, its place round the shape relative to the front, in the shape's own turning measure
 * (degrees for the cylinder, ring, sphere and helix; px along the path for the square); `u` its centre along its row
 * from the row's middle (the cylinder's rows run straight along the drum); `y` its row's offset (the sphere's rows).
 * Gives its transform (before the tilt) and the angle it faces at, degrees from facing the viewer.
 */
export const poseOf = (g: Geometry, at: number, u: number, y: number): { m: M4; facing: number; corner: number } => {
  switch (g.path) {
    case 'cylinder':
      return { m: mul(rotX(at), translate(u, 0, g.R)), facing: Math.abs(at), corner: Infinity };
    case 'ring':
      return { m: mul(rotY(at), translate(0, y, g.R)), facing: Math.abs(at), corner: Infinity };
    case 'helix':
      return { m: mul(rotY(at), translate(0, y + (g.pitch * at) / 360, g.R)), facing: Math.abs(at), corner: Infinity };
    case 'sphere': {
      const lat = Math.asin(Math.max(-0.95, Math.min(0.95, y / g.R))) / DEG;
      const facing = Math.acos(Math.max(-1, Math.min(1, Math.cos(lat * DEG) * Math.cos(at * DEG)))) / DEG;
      return { m: mul(mul(rotY(at), rotX(lat)), translate(0, 0, g.R)), facing, corner: Infinity };
    }
    case 'square': {
      // the path runs clockwise round the square: the top from its centre, then down the right side, along the bottom
      // and up the left; `at` 0 is the top's centre
      const L = 2 * g.R;
      let p = at + L / 2;
      p = ((p % (4 * L)) + 4 * L) % (4 * L);
      const side = Math.floor(p / L);
      const along = p - side * L;
      const corner = Math.min(along, L - along);
      const pts: [number, number, number][] = [
        [-g.R + along, -g.R, 0],
        [g.R, -g.R + along, 90],
        [g.R - along, g.R, 180],
        [-g.R, g.R - along, 270],
      ];
      const [x, yy, r] = pts[side];
      return { m: mul(translate(x, yy, 0), rotZ(r)), facing: Math.abs(at) <= L / 2 ? 0 : 90, corner };
    }
  }
};

/** How strongly a letter at a pose shows from where it sits on the shape, 0 to 1: its back faces and the square's far side never show. */
export const visOf = (g: Geometry, at: number, facing: number, corner: number, size: number): number => {
  if (g.path === 'square') {
    const L = 2 * g.R;
    // the letters cut at the corners, and gone before the bottom side
    if (corner < 0.55 * size) return 0;
    const far = Math.abs(at) / L;
    return far <= SQUARE_REACH - 0.25 ? 1 : far >= SQUARE_REACH ? 0 : (SQUARE_REACH - far) / 0.25;
  }
  if (facing <= FACE) return 1;
  if (facing >= FADE_TO) return 0;
  const p = (FADE_TO - facing) / (FADE_TO - FACE);
  return p * p * (3 - 2 * p);
};

/**
 * The box every letter of the shape could cover, on the screen, at the shape's own scale: each place round the shape a
 * letter can show at, with the largest letter (and on the cylinder the widest row) there.
 */
export const outline = (g: Geometry): { x0: number; y0: number; x1: number; y1: number } => {
  const tilt = tiltOf(g);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (m: M4, w: number, h: number) => {
    for (const [cx, cy] of [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [-w / 2, h / 2],
      [w / 2, h / 2],
    ]) {
      const [x, y] = project(apply(m, cx, cy, 0), g.F);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  };
  // a letter is at most this wide, times its size
  const lw = 0.8 * g.S;
  if (g.path === 'cylinder') {
    for (let a = -FADE_TO; a <= FADE_TO; a += 2.5) for (const u of [-g.W / 2, g.W / 2]) add(mul(tilt, poseOf(g, a, u, 0).m), lw, g.S);
  } else if (g.path === 'square') {
    const L = 2 * g.R;
    for (let p = -SQUARE_REACH * L; p <= SQUARE_REACH * L; p += L / 40) add(mul(tilt, poseOf(g, p, 0, 0).m), lw, g.S);
  } else {
    const ys = g.path === 'sphere' ? [-g.rows / 2, g.rows / 2] : [0];
    for (let a = -FADE_TO; a <= FADE_TO; a += 2.5) for (const y of ys) add(mul(tilt, poseOf(g, a, 0, y).m), lw, g.S);
  }
  return { x0, y0, x1, y1 };
};

/** The shape at its own scale (radius 1) for a path, its lean and the widest row the cylinder may have. */
export const unitGeometry = (path: Path, tilt: number, W = 1.5): Geometry => {
  switch (path) {
    case 'cylinder':
      return { path, R: 1, F: 4.5, S: 0.36, W, pitch: 0, rows: 0, tilt };
    case 'ring':
      // a phrase takes at most 75° of the ring, so every letter faces within FACE with its drift (8° at most) and the
      // phrases either side show at its sides, turning away
      return { path, R: 1, F: 4.5, S: 0.24, W: 75 * DEG, pitch: 0, rows: 0, tilt };
    case 'helix':
      return { path, R: 1, F: 4.5, S: 0.22, W: 75 * DEG, pitch: 1.1, rows: 0, tilt };
    case 'sphere':
      return { path, R: 1, F: 4.5, S: 0.24, W: 80 * DEG, pitch: 0, rows: 0.3, tilt };
    case 'square':
      return { path, R: 1, F: 4.5, S: 0.2, W: 1.84, pitch: 0, rows: 0, tilt };
  }
};

/** A geometry with every length times k. */
export const scaled = (g: Geometry, k: number): Geometry => ({ ...g, R: g.R * k, F: g.F * k, S: g.S * k, W: g.W * k, pitch: g.pitch * k, rows: g.rows * k });
