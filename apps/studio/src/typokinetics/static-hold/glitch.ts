// static-hold's glitch: what the noise on a line looks like at one moment, worked out from the frame number and a
// seed taken from the line (so every render of a frame is the same, in any order). Pure; index.tsx draws what it says.
//
// The line itself never moves or goes away: the noise is made of copies of its own text that are clipped, shifted,
// stretched or coloured, so it lives on the letters only and the plain line is always drawn whole beneath it (except
// for the `eaten` glitch, which hides small cells of a row's ends and draws their letters back as shifted fragments).
// There are no SVG filters. All positions are px in the line's block (its top left is 0, 0).
import { rng } from '../random.ts';
import type { Glitch } from './options.ts';

/** A rectangle in px within the block. */
export type Rect = { x: number; y: number; w: number; h: number };
/** A band across the whole block (y0 to y1) that shows a copy of the text shifted by dx, dy (and turned over sideways when `flip`). */
export type Shift = { y0: number; y1: number; dx: number; dy: number; flip?: boolean };
/** A thin band that shows a copy of the text in a colour, stretched sideways by `k` about the share `ox` of the block's width. */
export type Streak = { y0: number; y1: number; c: number; k: number; ox: number; dx: number };
/** A whole copy of the text beside the line: shifted by dx, dy, drawn with this opacity in the colour `c` (-1 is the text's own). */
export type Ghost = { dx: number; dy: number; a: number; c: number };
/** Pieces of the text shown shifted by dx: `rects` are where they are taken from (in the unshifted text). */
export type Smear = { dx: number; rects: Rect[] };
/** Parts of the text shown in the noise colour `c`, taken from where they are. */
export type Noise = { c: number; rects: Rect[] };

export type Frame = {
  /** Px the red copy sits left of the line and the cyan copy right of it (and how far both sit down); null for none. */
  fringe: { dx: number; dy: number } | null;
  shifts: Shift[];
  streaks: Streak[];
  ghosts: Ghost[];
  /** Cells of the row ends that the line itself does not show (eaten). */
  holes: Rect[];
  smears: Smear[];
  /** Solid cells in the text's own colour, loose fragments at the line's ends. */
  bits: Rect[];
  noise: Noise[];
  /** The block's scale and nudge (a burst's pulse); 1 and 0 when still. */
  scale: number;
  jolt: { dx: number; dy: number };
};

/** What a line's noise is worked out from. Times are song seconds. */
export type Spec = {
  seed: number;
  size: number;
  /** The block: its width and its height. */
  w: number;
  h: number;
  /** The rows of the block: where each starts (px from the block's left and top) and how wide it is. */
  rows: { x: number; y: number; w: number }[];
  fps: number;
  glitch: Glitch;
  intensity: number;
  ends: 'right' | 'both';
  /** Song seconds at which a burst starts, how long it lasts and how hard it hits. */
  bursts: number[];
  burstLen: number;
  burstStrength: number;
};

/** The colours of the noise: the magenta and the blue of tape tears, then the colours a corrupted block flashes through. */
export const TEAR_COLOURS = ['#ff2bd6', '#3a6bff'];
export const NOISE_COLOURS = ['#35ff3f', '#ff2bd6', '#3a6bff', '#ffffff'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const imul = Math.imul;

/** A fresh seeded random for one purpose at one moment. */
const at = (seed: number, a: number, b = 0) => rng((seed ^ imul(a + 1, 2654435761) ^ imul(b + 1, 40503)) >>> 0);

/** How strong a burst is at song time t, 1 as it starts to 0 as it ends; 0 outside bursts. */
export const burstAt = (s: Pick<Spec, 'bursts' | 'burstLen'>, t: number): number => {
  for (const b of s.bursts) if (t >= b && t < b + s.burstLen) return 1 - 0.45 * ((t - b) / s.burstLen);
  return 0;
};

/** A short event in a window of `window` seconds that happens with chance `p`: its progress 0..1 and a random for its details, or null. */
const event = (s: Spec, t: number, window: number, p: number, minF: number, maxF: number, salt: number) => {
  const k = Math.floor(t / window);
  const rw = at(s.seed, k, salt);
  if (rw() >= clamp(p)) return null;
  const len = (minF + Math.floor(rw() * (maxF - minF + 1))) / s.fps;
  const start = k * window + rw() * Math.max(0, window - len);
  if (t < start || t >= start + len) return null;
  return { progress: (t - start) / len, r: at(s.seed, k, salt + 100) };
};

const band = (r: () => number, s: Spec, minShare: number, maxShare: number) => {
  const thick = s.h * (minShare + (maxShare - minShare) * r());
  const y0 = -0.05 * s.h + r() * (s.h * 1.05 - thick);
  return { y0, y1: y0 + thick };
};

const still = (): Frame => ({ fringe: null, shifts: [], streaks: [], ghosts: [], holes: [], smears: [], bits: [], noise: [], scale: 1, jolt: { dx: 0, dy: 0 } });

/** Joins neighbouring cells of one row into runs. `cells` are column and row numbers; `size` and `ox` give px. */
const runs = (cells: { c: number; j: number }[], cs: number, ox: number, oy: number): Rect[] => {
  const sorted = [...cells].sort((a, b) => a.j - b.j || a.c - b.c);
  const out: Rect[] = [];
  for (const cell of sorted) {
    const last = out[out.length - 1];
    const x = ox + cell.c * cs;
    const y = oy + cell.j * cs;
    if (last && last.y === y && Math.abs(last.x + last.w - x) < 1e-6) last.w += cs;
    else out.push({ x, y, w: cs, h: cs });
  }
  return out;
};

/** Rectangles of one row joined where they touch (same top, one ends where the next starts). */
const join = (list: Rect[]): Rect[] => {
  const sorted = [...list].sort((p, q) => p.y - q.y || p.x - q.x);
  const out: Rect[] = [];
  for (const q of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - q.y) < 1e-6 && Math.abs(last.x + last.w - q.x) < 1e-3) last.w += q.w;
    else out.push({ ...q });
  }
  return out;
};

/** The ends of each row eaten into fragments: some cells near the end are hidden, and their letters come back as smears shifted along. */
const eat = (s: Spec, r: () => number, a: number, fr: Frame) => {
  const cs = s.size * 0.07;
  const top = s.size * 0.08;
  const nj = Math.ceil((s.size * 0.9) / cs);
  const zoneFrac = clamp(0.1 + 0.07 * a, 0.08, 0.3);
  const pmax = clamp(0.42 * a, 0, 0.8);
  // two ways the letters of an eaten cell are carried: far along the row's end, or a little back
  const carry = [(0.12 + 0.5 * r()) * s.size, -(0.04 + 0.22 * r()) * s.size];
  const sides = s.ends === 'both' ? [1, -1] : [1];
  const holes: Rect[] = [];
  const bits: Rect[] = [];
  // smear sources by side and way
  const from: Rect[][] = [[], [], [], []];
  for (const row of s.rows) {
    const zw = Math.max(cs * 3, row.w * zoneFrac);
    const inner = Math.ceil(zw / cs);
    sides.forEach((side, si) => {
      // columns counted from the row's end outward: negative inside the row, 0 and 1 beyond it
      for (let c = -inner; c < 2; c++) {
        const u = clamp((c + inner + 1) / (inner + 1));
        const outside = c >= 0;
        const x = side === 1 ? row.x + row.w + c * cs : row.x - (c + 1) * cs;
        for (let j = 0; j < nj; j++) {
          const cell = { x, y: row.y + top + j * cs, w: cs, h: cs };
          const eaten = !outside && r() < pmax * Math.pow(u, 1.5);
          const roll = r();
          const way = r() < 0.65 ? 0 : 1;
          const wide = cs * (1 + Math.floor(r() * 3));
          if (eaten) {
            holes.push(cell);
            // where the letters of an eaten cell went: along the row, or lost
            if (roll < 0.55) from[si * 2 + way].push({ ...cell, x: x - carry[way] * side });
            else if (roll < 0.75) bits.push({ ...cell, w: wide });
          } else if (outside && roll < 0.12 * Math.min(2, a)) {
            bits.push({ ...cell, w: wide });
          } else if (!outside && roll < 0.05 * a * u) {
            bits.push(cell);
          }
        }
      }
    });
  }
  fr.holes = join(holes);
  fr.bits = join(bits);
  fr.smears = from
    .map((rects, i) => ({ dx: carry[i % 2] * sides[Math.floor(i / 2)], rects: join(rects) }))
    .filter(m => m.rects.length && Number.isFinite(m.dx));
};

/** The noise of a burst: coloured pieces of the text in a scatter of cells, a pulse and a nudge. */
const burst = (s: Spec, r: () => number, env: number, fr: Frame) => {
  const strength = clamp(s.burstStrength, 0, 3);
  const cs = Math.max(6, s.size * 0.11);
  const nx = Math.ceil(s.w / cs);
  const ny = Math.ceil(s.h / cs);
  const q = clamp(0.16 * strength * env, 0, 0.55);
  const per: { c: number; j: number }[][] = NOISE_COLOURS.map(() => []);
  for (let j = 0; j < ny; j++) {
    let rowOn = r() < 0.7;
    for (let c = 0; c < nx; c++) {
      // cells come in streaks along a row: a run keeps going until it ends
      if (r() < 0.25) rowOn = r() < 0.7;
      if (rowOn && r() < q * 2) per[Math.floor(r() * NOISE_COLOURS.length)].push({ c, j });
    }
  }
  fr.noise = per.map((cells, c) => ({ c, rects: runs(cells, cs, 0, 0) })).filter(n => n.rects.length);
  fr.scale = 1 + 0.045 * clamp(strength, 0, 2) * env;
  fr.jolt = { dx: (r() - 0.5) * s.size * 0.04 * env, dy: (r() - 0.5) * s.size * 0.02 * env };
};

/** The noise of the line at song time t. */
export const frameAt = (s: Spec, t: number): Frame => {
  const fr = still();
  const k = Math.max(0, s.intensity);
  const env = burstAt(s, t);
  const a = k * (1 + 2.2 * clamp(s.burstStrength, 0, 3) * env);
  if (a <= 0 && env <= 0) return fr;
  const f = Math.round(t * s.fps);
  // a pattern of noise is held for two frames
  const r = at(s.seed, Math.floor(f / 2), 1);
  const amp = Math.min(2.2, a);

  if (s.glitch === 'vhs') {
    fr.fringe = { dx: s.size * 0.016 * a, dy: 0 };
    const n = a > 0 ? Math.min(12, Math.floor(r() * (3 + 5 * a)) + 2) : 0;
    for (let i = 0; i < n; i++) {
      const thick = s.size * (0.03 + 0.1 * r());
      const y0 = -0.1 * s.size + r() * (s.h + 0.2 * s.size);
      fr.streaks.push({ y0, y1: y0 + thick, c: r() < 0.65 ? 0 : 1, k: 2 + r() * 8, ox: r(), dx: (r() - 0.5) * s.size * 0.4 });
    }
    if (r() < 0.3 * Math.min(1.5, a)) {
      const b = band(r, s, 0.08, 0.23);
      fr.shifts.push({ ...b, dx: (r() < 0.5 ? -1 : 1) * s.size * (0.04 + 0.12 * r()) * amp, dy: 0, flip: a > 1.4 && r() < 0.35 });
    }
    // a heavy tear tears more than one band
    if (a > 1.4 && r() < 0.5) {
      const b = band(r, s, 0.06, 0.18);
      fr.shifts.push({ ...b, dx: (r() < 0.5 ? -1 : 1) * s.size * (0.1 + 0.2 * r()), dy: 0, flip: r() < 0.5 });
    }
    const g = event(s, t, 0.55, 0.4 * a, 2, 4, 1);
    if (g) fr.ghosts.push({ dx: (g.r() < 0.5 ? -1 : 1) * s.w * (0.12 + 0.45 * g.r()), dy: (g.r() - 0.5) * s.size * 0.05, a: 0.55, c: -1 });
  } else if (s.glitch === 'ghost') {
    fr.fringe = { dx: s.size * 0.008 * a, dy: 0 };
    const n = a > 0 ? Math.floor(r() * (1 + 1.5 * a)) : 0;
    for (let i = 0; i < n; i++) {
      const thick = s.size * (0.012 + 0.03 * r());
      const y0 = r() * s.h;
      fr.streaks.push({ y0, y1: y0 + thick, c: r() < 0.65 ? 0 : 1, k: 1.5 + r() * 3, ox: r(), dx: (r() - 0.5) * s.size * 0.2 });
    }
    if (r() < 0.15 * a) {
      const b = band(r, s, 0.1, 0.25);
      fr.shifts.push({ ...b, dx: (r() < 0.5 ? -1 : 1) * s.size * (0.05 + 0.1 * r()) * amp, dy: 0 });
    }
    const g = event(s, t, 0.4, 0.8 * a, 2, 5, 2);
    if (g) {
      const side = g.r() < 0.5 ? -1 : 1;
      fr.ghosts.push({ dx: side * s.w * (0.1 + 0.4 * g.r()), dy: (g.r() - 0.5) * s.size * 0.06, a: 0.6, c: -1 });
      if (g.r() < 0.5) fr.ghosts.push({ dx: -side * s.w * (0.05 + 0.25 * g.r()), dy: (g.r() - 0.5) * s.size * 0.04, a: 0.35, c: 0 });
    }
  } else if (s.glitch === 'fringe') {
    fr.fringe = { dx: s.size * 0.03 * a * (0.8 + 0.4 * r()), dy: (r() - 0.5) * s.size * 0.006 * a };
    const g = event(s, t, 0.9, 0.7 * a, 2, 3, 3);
    if (g) {
      // a few bands knocked sideways, and the lower half doubled
      const n = 2 + Math.floor(g.r() * 2);
      for (let i = 0; i < n; i++) {
        const b = band(g.r, s, 0.1, 0.25);
        fr.shifts.push({ ...b, dx: (g.r() < 0.5 ? -1 : 1) * s.size * (0.05 + 0.08 * g.r()) * amp, dy: 0 });
      }
      fr.shifts.push({ y0: s.h * 0.55, y1: s.h * 1.1, dx: s.size * 0.04 * amp, dy: s.size * 0.06 * amp });
    }
  } else {
    // eaten: the ends crawl; a hint of fringe keeps the cut cells from looking clean
    if (a > 0) eat(s, r, a, fr);
  }

  if (env > 0) {
    burst(s, at(s.seed, Math.floor(f / 2), 5), env, fr);
    // a burst pulls the colours apart whatever the glitch
    fr.fringe = { dx: Math.max(fr.fringe?.dx ?? 0, s.size * 0.03 * clamp(s.burstStrength, 0, 2) * env), dy: 0 };
  }
  return fr;
};

/** Whether a frame is the plain line: nothing but the line itself. */
export const isClean = (fr: Frame): boolean =>
  !fr.fringe && !fr.shifts.length && !fr.streaks.length && !fr.ghosts.length && !fr.holes.length && !fr.smears.length && !fr.bits.length && !fr.noise.length && fr.scale === 1 && fr.jolt.dx === 0 && fr.jolt.dy === 0;
