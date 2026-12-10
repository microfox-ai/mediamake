// soft-fade's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The colour of each line: a quiet tint of the word colour, a deep colour of its own, or the word colour for all. */
export const TINTS = ['quiet', 'deep', 'one'] as const;
/** What a phrase does while it holds: a slow breathing glow, a slow dim-and-brighten pulse, or nothing. */
export const SUSTAINS = ['glow', 'pulse', 'none'] as const;
/** One small line in the middle of the region, or credits that take turns between two places. */
export const LAYOUTS = ['centre', 'credits'] as const;

export type Options = {
  /** The words' size, as a share of the region's shorter side. A long phrase loses letter-spacing first, then wraps, then gets smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** Letter-spacing, as a share of the size (0.25 = a quarter of the size between letters). */
  tracking: number;
  /** The colour of each line: `quiet` a pale tint of the word colour, `deep` a colour of its own, `one` the word colour. */
  tint: (typeof TINTS)[number];
  /** The end words of a line (its marked words, when it has marks) turn a second colour as they are sung. */
  turn: { on: boolean; colour: string };
  /** Letters drift a little apart as a word fades up, then rest. */
  drift: boolean;
  /** What a phrase does while it holds. */
  sustain: (typeof SUSTAINS)[number];
  /** Where the phrases sit. */
  layout: (typeof LAYOUTS)[number];
  /** Seconds a word takes to fade up at the most, and a phrase to fade away (its letters dropping unevenly). */
  fade: { in: number; out: number };
  /** Seconds a phrase stays after its reading time, before it fades, unless the next one comes first. */
  hold: number;
  /** How much bigger a marked word is drawn (1 = the same size). */
  heroScale: number;
};

export const DEFAULTS: Options = {
  size: 0.06,
  font: 'Montserrat',
  weight: 500,
  caps: true,
  tracking: 0.25,
  tint: 'quiet',
  turn: { on: true, colour: '' },
  drift: true,
  sustain: 'glow',
  layout: 'centre',
  fade: { in: 0.45, out: 0.6 },
  hold: 0,
  heroScale: 1.15,
};

/**
 * The defaults with a score's options over them, one level deep (`turn` and `fade` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to
 * the default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
