// chant-glow's dust: the grains a word condenses from as it is sung, and where each one is at a moment. Pure, so it
// is tested in node; the points the grains land on are read from the style's own letters (glyphs.ts, in the page).
import { hash, rng } from '../random.ts';
import type { Options } from './options.ts';

/**
 * A grain: the point in its letter it lands on (from the word's box, top-left), where it starts from it (off to the
 * right and above or below, the comet's sweep drawn back into the letter), its size and colour, and for a stray the
 * way it drifts off after it has landed and how long it lasts.
 */
export type Grain = {
  px: number;
  py: number;
  dx: number;
  dy: number;
  r: number;
  warm: boolean;
  jitter: number;
  stray: boolean;
  vx: number;
  vy: number;
  life: number;
};
/** A grain as it is drawn: where, how big, how much of it shows, and whether it is a warm spark. */
export type Dot = { x: number; y: number; r: number; opacity: number; warm: boolean };

/** The size the dust was tuned at: the grains' offsets, speeds and radii are for this size and scale with the word's. */
const TUNED = 92;
/** Seconds the dust starts before its word is sung, so the letters have formed as it is sung. */
export const DUST_EARLY = 0.12;
/** Seconds a stray may still drift after the sweep and the settle. */
export const DUST_TAIL = 1.1;

/** Grain spacing in the letters at a size: the option, or about 26 a size across. */
export const grainStep = (dust: Options['dust'], size: number): number => (dust.grain > 0 ? dust.grain : Math.max(3, Math.round(size / 26)));

/** The grains for a word's points, the same for the same seed on every render. */
export const grainsOf = (points: readonly { x: number; y: number }[], seed: string, size: number, stray: number): Grain[] => {
  const r = rng(hash(seed));
  const k = size / TUNED;
  return points.map(({ x, y }) => ({
    px: x,
    py: y,
    dx: (14 + r() * 70) * k,
    dy: (r() - 0.5) * 2 * (18 + r() * 26) * k,
    r: Math.max(0.6, (0.9 + r() * 1.5) * Math.sqrt(k)),
    warm: r() < 0.35,
    jitter: r() * 0.05,
    stray: r() < stray,
    vx: (-30 - r() * 140) * k,
    vy: (r() - 0.65) * 130 * k,
    life: 0.4 + r() * 0.6,
  }));
};

/** Whether a word's dust can show at song time t (from just before it is sung to the strays' end). */
export const dustLive = (start: number, dust: Options['dust'], t: number): boolean =>
  dust.on && t >= start - DUST_EARLY && t < start - DUST_EARLY + dust.sweep + dust.settle + DUST_TAIL;

/**
 * Where a word's grains are at song time t, in frame pixels. Each grain sets off as the sweep reaches its point (left
 * to right across the word), falls into its letter over `settle` (eased, fading up fast and dimming as it lands), and
 * is gone there, as the letter is lit; a stray drifts off instead and fades over its life. Grains not yet set off or
 * gone are left out.
 */
export const dustAt = (grains: readonly Grain[], word: { x: number; y: number; w: number; start: number }, dust: Options['dust'], t: number): Dot[] => {
  const out: Dot[] = [];
  const t0 = word.start - DUST_EARLY;
  const settle = Math.max(0.01, dust.settle);
  for (const g of grains) {
    const tx = word.x + g.px;
    const ty = word.y + g.py;
    const tp = t0 + (g.px / Math.max(1, word.w)) * Math.max(0, dust.sweep) + g.jitter;
    const a = (t - tp) / settle;
    if (a < 0) continue;
    if (a < 1) {
      const e = 1 - Math.pow(1 - a, 3);
      const opacity = Math.min(1, a * 5) * (a > 0.7 ? 1 - ((a - 0.7) / 0.3) * 0.8 : 1);
      out.push({ x: tx + g.dx * (1 - e), y: ty + g.dy * (1 - e), r: g.r, opacity, warm: g.warm });
      continue;
    }
    if (!g.stray) continue;
    const drift = (a - 1) * settle;
    if (drift > g.life) continue;
    const k = drift / g.life;
    out.push({ x: tx + g.vx * drift, y: ty + g.vy * drift, r: g.r * (1 - 0.5 * k), opacity: 0.9 * (1 - k), warm: true });
  }
  return out;
};
