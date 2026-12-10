// static-hold's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The four glitches that live on the letters: VHS tears, a ghost copy jumping sideways, colour fringing, line ends eaten into fragments. */
export const GLITCHES = ['vhs', 'ghost', 'fringe', 'eaten'] as const;
export type Glitch = (typeof GLITCHES)[number];

export type Options = {
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller or larger region scales it, a long line makes it smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Italic letters (the font needs an italic). */
  italic: boolean;
  /** Letter spacing, in ems. */
  tracking: number;
  /** `upper` for capitals, or `as written`. */
  case: string;
  /** How many rows a line is cut into (a stack of short rows, as wide as each other); 0 wraps it only where the region is full. */
  rows: number;
  /** Which glitch lives on the letters: `vhs`, `ghost`, `fringe` or `eaten`. */
  glitch: string;
  /** How strong it is: 1 as the reference clips, 0 for none, 2 for a heavy one. The words stay readable up to about 2. */
  intensity: number;
  /** The letters' colour; empty takes the video's word colour, or white. */
  colour: string;
  /** For `eaten`: which ends of each row are eaten, `right` or `both`. */
  ends: string;
  /** A burst of heavier glitch now and then. */
  burst: {
    /** Whether there are bursts. */
    on: boolean;
    /** One burst every this many beats (with no beats in the song, one every about this many half-seconds). */
    every: number;
    /** Seconds a burst lasts. */
    length: number;
    /** How hard it hits: 1 as the reference. */
    strength: number;
  };
  /** Seconds a line stays after it is sung, unless the next one comes first. */
  hold: number;
  /** A text that changes every pattern of noise without changing the look. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 150,
  font: 'Pixelify Sans',
  weight: 600,
  italic: false,
  tracking: 0.02,
  case: 'upper',
  rows: 0,
  glitch: 'vhs',
  intensity: 1,
  colour: '',
  ends: 'right',
  burst: { on: false, every: 4, length: 0.22, strength: 1 },
  hold: 0.4,
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`burst` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
