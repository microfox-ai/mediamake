// glitch-cut's glitch: what a word looks like at one moment of its life, worked out from the frame number and a seed
// taken from the word (so every render of a frame is the same, in any order). Pure; index.tsx draws what it says.
//
// A word is drawn as a few clipped copies of itself: bands (slices) shifted sideways, a red and a cyan copy beside the
// white one (the RGB split), a set of cells it shows through (pixel blocks, vertical bars) and a few loose flecks.
// Nothing here is an SVG filter, and a word that is not glitching is one plain copy.
import { rng } from '../random.ts';
import type { ExitKind, GlitchKind } from './options.ts';

/** A horizontal band of the word (y0 to y1, shares of its height) shifted sideways by dx px; `hide` leaves it out. */
export type Slice = { y0: number; y1: number; dx: number; hide?: boolean };
/** A rectangle in px within the word's row box. */
export type Rect = { x: number; y: number; w: number; h: number };
/** A loose square of colour: c 0 red, 1 cyan, 2 white. */
export type Fleck = Rect & { c: number };
/** A falling or rising bar of colour: c 0 green, 1 red, 2 blue; `a` its opacity. */
export type Pillar = { x: number; w: number; y0: number; y1: number; c: number; a: number };

export type Frame = {
  alpha: number;
  /** The row's scale, before the style's `stretch`. */
  sx: number;
  sy: number;
  slices: Slice[];
  /** Px the red copy sits left of the word and the cyan copy right of it; 0 for none. */
  split: number;
  /** The parts of the row that show, as rectangles; null for all of it. */
  cells: Rect[] | null;
  flecks: Fleck[];
  pillars: Pillar[];
};

/** What a word's glitch is worked out from. Times are song seconds. */
export type Spec = {
  seed: number;
  size: number;
  /** The row's box: its width and its height (the size). */
  w: number;
  h: number;
  from: number;
  to: number;
  enter: GlitchKind;
  enterTime: number;
  exit: ExitKind;
  /** When the way out starts (for `cut`, the moment of the cut). */
  exitFrom: number;
  exitTime: number;
  /** A hero word's strength, 1 for any other. */
  amp: number;
  jitter: number;
  rgb: number;
  fps: number;
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const smooth = (k: number) => clamp(k) * clamp(k) * (3 - 2 * clamp(k));

const KIND_OF_EXIT: Record<Exclude<ExitKind, 'cut'>, GlitchKind> = { squash: 'sliver', slice: 'slice', debris: 'blocks', bars: 'bars' };

/** `n` bands that cover the word's height, their edges at random. */
const bands = (r: () => number, n: number): Slice[] => {
  const cuts = Array.from({ length: n - 1 }, () => r()).sort((a, b) => a - b);
  const edges = [0, ...cuts, 1];
  return edges.slice(0, -1).map((y0, i) => ({ y0, y1: edges[i + 1], dx: 0 }));
};

/** A number from the seed and two cell numbers, the same every time. */
const cellRand = (seed: number, i: number, j: number) => rng((seed ^ Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663)) >>> 0)();

const still = (): Frame => ({ alpha: 1, sx: 1, sy: 1, slices: [], split: 0, cells: null, flecks: [], pillars: [] });

/** The word broken by `u` (0 whole, 1 all broken), as one of the four kinds. */
const broken = (s: Spec, kind: GlitchKind, pe: number, out: boolean, r: () => number): Frame => {
  const u = 1 - pe;
  const a = Math.min(2, s.amp);
  const split0 = s.size * s.rgb * 0.12;
  const fr = still();
  fr.split = split0 * (1 + 3 * u * a);
  if (kind === 'sliver') {
    // a flat line at first, then it opens out; leaving, it closes to a line and the line draws in to nothing
    fr.sy = pe < 0.2 ? 0.035 : 0.035 + 0.965 * easeOut((pe - 0.2) / 0.8);
    fr.sx = out ? (pe < 0.2 ? clamp(pe / 0.2) : 1) : 1 + 0.05 * u;
    const n = 2 + Math.floor(r() * 3 + u * 3);
    fr.slices = bands(r, n).map(b => ({ ...b, dx: (r() - 0.5) * 2 * s.size * 0.4 * u * a }));
    fr.alpha = r() < 0.2 * u ? 0.4 : 1;
  } else if (kind === 'slice') {
    const n = 4 + Math.floor(r() * 4);
    fr.slices = bands(r, n).map(b => ({ ...b, dx: (r() - 0.5) * 2 * s.size * 0.7 * Math.pow(u, 0.8) * a, hide: r() < 0.3 * u }));
    fr.alpha = 0.5 + 0.5 * pe;
  } else if (kind === 'blocks') {
    const cs = Math.max(8, s.size * 0.2);
    const nx = Math.max(1, Math.ceil(s.w / cs));
    const ny = Math.max(1, Math.ceil(s.h / cs));
    const cells: Rect[] = [];
    for (let j = 0; j < ny; j++) {
      let run = -1;
      for (let i = 0; i <= nx; i++) {
        const on = i < nx && cellRand(s.seed, i, j) < pe;
        if (on && run < 0) run = i;
        if (!on && run >= 0) {
          cells.push({ x: run * cs, y: j * cs, w: (i - run) * cs, h: cs });
          run = -1;
        }
      }
    }
    fr.cells = cells;
    fr.slices = bands(r, 2).map(b => ({ ...b, dx: (r() - 0.5) * 2 * s.size * 0.12 * u * a }));
    const count = Math.round(10 * u * a + 2);
    for (let k = 0; k < count; k++) {
      const side = s.size * (0.04 + 0.12 * r());
      const x = (-0.15 + 1.3 * r()) * s.w;
      const y = (-0.3 + 1.6 * r()) * s.h;
      // leaving, the flecks drift away from the word's middle
      const drift = out ? u * 0.4 : 0;
      fr.flecks.push({ x: x + (x - s.w / 2) * drift, y: y + (y - s.h / 2) * drift, w: side, h: side, c: Math.floor(r() * 3) });
    }
  } else {
    const nb = clamp(Math.round(s.w / (s.size * 0.5)), 5, 12);
    const cw = s.w / nb;
    const cells: Rect[] = [];
    for (let c = 0; c < nb; c++) {
      const q = clamp((pe - cellRand(s.seed, c, 7) * 0.5) / 0.5);
      if (q <= 0) continue;
      cells.push({ x: c * cw, y: 0, w: cw, h: q * s.h });
      if (q < 1) fr.pillars.push({ x: c * cw + cw * 0.05, w: cw * 0.9, y0: Math.max(-s.h * 0.6, q * s.h - s.h * 1.2), y1: q * s.h, c: c % 3, a: 0.9 * (out ? 0.7 : 1) });
    }
    fr.cells = cells;
    fr.slices = bands(r, 2).map(b => ({ ...b, dx: (r() - 0.5) * 2 * s.size * 0.06 * u * a }));
  }
  return fr;
};

/** A short spike of glitch on a word that is whole: a few bands knocked sideways and the colours pulled apart. */
const spike = (s: Spec, r: () => number, strength: number): Frame => {
  const fr = still();
  const n = 1 + Math.floor(r() * 3);
  const all = bands(r, 3 + Math.floor(r() * 2));
  const hit = new Set<number>();
  while (hit.size < Math.min(n, all.length)) hit.add(Math.floor(r() * all.length));
  fr.slices = all.map((b, i) => ({ ...b, dx: hit.has(i) ? (r() < 0.5 ? -1 : 1) * s.size * (0.04 + 0.1 * r()) * strength : 0 }));
  fr.split = s.size * s.rgb * 0.12 * (1 + 2 * strength);
  return fr;
};

/** The word at song time t. */
export const frameAt = (s: Spec, t: number): Frame => {
  const f = Math.round(t * s.fps);
  // a pattern of glitches is held for two frames
  const step = Math.floor(f / 2);
  const r = rng((s.seed + Math.imul(step, 7919)) >>> 0);
  const a = Math.min(2, s.amp);
  const inEnd = s.from + s.enterTime;
  const flick = (p: number, ease: (k: number) => number) => clamp(ease(p) + (r() - 0.5) * 0.34 * Math.sin(Math.PI * clamp(p)));

  if (t < inEnd && s.enterTime > 0) {
    const p = clamp((t - s.from) / s.enterTime);
    // a sliver stays a line for its first beat, then opens; the others come together fast and settle
    return broken(s, s.enter, flick(p, s.enter === 'sliver' ? k => clamp(k) : easeOut), false, r);
  }
  if (s.exit !== 'cut' && t >= s.exitFrom && s.exitTime > 0) {
    const p = 1 - clamp((t - s.exitFrom) / s.exitTime);
    return broken(s, KIND_OF_EXIT[s.exit] ?? 'sliver', flick(p, smooth), true, r);
  }
  // a cut: the last moments before the next word arrives knock the word about
  const cutSpan = 0.07;
  if (s.exit === 'cut' && t >= s.exitFrom - cutSpan) return spike(s, r, 1.2 * a);
  // holding clean, with small spikes now and then: one chance a window, a few frames long, never in the way in
  const window = 0.6;
  const k = Math.floor((t - inEnd) / window);
  if (s.jitter > 0 && k >= 0) {
    const rw = rng((s.seed ^ Math.imul(k + 1, 2654435761)) >>> 0);
    if (rw() < Math.min(0.95, 0.5 * s.jitter)) {
      const start = inEnd + k * window + rw() * (window - 0.12);
      const len = (2 + Math.floor(rw() * 2)) / s.fps;
      if (t >= start && t < start + len) return spike(s, r, (0.25 + 0.4 * rw()) * Math.min(3, s.jitter));
    }
  }
  return still();
};

/** Whether a frame is the plain word: one copy, nothing else. */
export const isClean = (fr: Frame): boolean => fr.slices.length === 0 && fr.split === 0 && !fr.cells && !fr.flecks.length && !fr.pillars.length && fr.alpha === 1 && fr.sx === 1 && fr.sy === 1;
