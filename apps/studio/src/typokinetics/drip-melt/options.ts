// drip-melt's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const COLOURS = ['molten', 'blood', 'frost', 'plain'] as const;
export const SMEARS = ['off', 'enter', 'exit', 'both'] as const;

/** The one face: heavy rounded capitals (Rubik Black), whose flat-bottomed stems are wide enough to drip from. */
export const FACE = { family: 'Rubik', weight: 900 };

export type Options = {
  /** How many drips hang from a screen of words at once, 1 to 6 (fewer where its bottom row has fewer letters to drip from). */
  drips: number;
  /** How fast the drips lengthen, 0.5 to 2 times the default. */
  speed: number;
  /** The letters' material: molten orange and yellow, deep red, white with a blue glow, or the video's own word colour. */
  colour: (typeof COLOURS)[number];
  /** The vertical drag: off; streaks pull up into the letters as they arrive; the words are dragged down off the region when their time is up; or both. */
  smear: (typeof SMEARS)[number];
  /** The words' size, px, for a region of 960 × 1080 (it scales with the region); long words and small regions make them smaller. */
  size: number;
  /** Seconds a screen stays after its reading time when the song leaves room. */
  hold: number;
};

export const DEFAULTS: Options = {
  drips: 3,
  speed: 1,
  colour: 'molten',
  smear: 'off',
  size: 200,
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`trusted`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
