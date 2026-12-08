// text-storm's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Options = {
  /** The most storm fragments standing at once, 8 to 100 (the storm builds up to it over a section). */
  density: number;
  /** How many tones the storm takes: 1 the plain colour at a few strengths, 2 adds a red, 3 adds a red and a blue. */
  colours: number;
  /** How many fragments a burst may add, and how many it may swap to another tone, 1 to 6. */
  burst: number;
};

export const DEFAULTS: Options = {
  density: 64,
  colours: 2,
  burst: 3,
};

/** The bounds of each option; a value outside them (or of the wrong kind) draws the default look. */
export const BOUNDS = { density: [8, 100], colours: [1, 3], burst: [1, 6] } as const;

/** The faces: the reading copy in Inter Black, the storm in Inter Medium. */
export const FACE = { family: 'Inter', read: 900, storm: 500 } as const;

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind or one out
 * of range is checked in plan.ts (`trusted`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
