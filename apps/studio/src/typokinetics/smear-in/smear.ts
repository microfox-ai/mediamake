// How one word looks at a moment of its time: how far it is smeared, where it is, how much of it shows. Pure.

/** What a unit's smear is worked out from (all times are song seconds). */
export type Spec = {
  from: number;
  to: number;
  /** Seconds the smear takes to sharpen into the word, from `from`. */
  enterTime: number;
  /** When the word starts to smear away, and how long that takes (it ends at `to`). */
  exitFrom: number;
  exitTime: number;
  /** +1 when the word comes in from the right, -1 from the left. It leaves the other way. */
  side: 1 | -1;
  /** A number from the word's text, so every word wobbles its own way. */
  seed: number;
};

/** The word at a moment. */
export type Phase = {
  /** How smeared it is: 0 sharp, 1 at its blurriest. */
  s: number;
  /** Where the word itself sits, as a share of the slide distance (positive is to the right). */
  slide: number;
  /** Which side the smear trails toward (+1 right, -1 left). */
  trail: 1 | -1;
  /** How much of the word shows, 0 to 1. */
  alpha: number;
  /** Whether it is coming in, holding or leaving. */
  phase: 'in' | 'hold' | 'out';
  /** The small wobble while it holds, as a share of the size (x, y) and degrees. */
  wx: number;
  wy: number;
  rot: number;
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The word at song time t, or null when it is not on screen. A pure function of t: any frame can be drawn first. */
export const phaseAt = (u: Spec, t: number, wobble: number): Phase | null => {
  if (!(t >= u.from && t < u.to)) return null;
  const e = u.enterTime > 0 ? clamp((t - u.from) / u.enterTime) : 1;
  const inS = (1 - e) * (1 - e);
  const q = t >= u.exitFrom ? clamp((t - u.exitFrom) / Math.max(1e-6, u.exitTime)) : 0;
  const outS = Math.pow(q, 1.4);
  const phase = t >= u.exitFrom ? 'out' : e < 1 ? 'in' : 'hold';
  // each word's own slow wobble: two sines, never above 1.5 turns a second
  const a = (u.seed % 628) / 100;
  const b = ((u.seed >>> 9) % 628) / 100;
  const k = wobble * 0.012;
  const settle = phase === 'in' ? e : 1;
  return {
    s: phase === 'out' ? outS : inS,
    slide: phase === 'out' ? -u.side * outS : u.side * inS,
    trail: u.side,
    alpha: phase === 'out' ? Math.pow(1 - q, 1.5) : 0.25 + 0.75 * clamp(e * 2.5),
    phase,
    wx: k * Math.sin(6.28 * 1.3 * t + a) * settle,
    wy: k * 0.7 * Math.sin(6.28 * 1.1 * t + b) * settle,
    rot: wobble * 0.5 * Math.sin(6.28 * 0.9 * t + a + b) * settle,
  };
};
