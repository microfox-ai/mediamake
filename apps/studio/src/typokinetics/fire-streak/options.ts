// fire-streak's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const EFFECTS = ['flame', 'burn', 'streak', 'shadow'] as const;
export const COLOURS = ['fire', 'blue', 'white'] as const;

/** The one face: tall condensed heavy capitals. */
export const FACE = { family: 'Anton', weight: 400 };

export type Options = {
  /** What the fire does round the word: tongues of flame rise from its top edges, a burn eats it in and out, streaks fan out from it, or a long shadow fans down from it. */
  effect: (typeof EFFECTS)[number];
  /** The fire's colours, hot core to deep edge: fire (yellow, orange, red), blue flame, or white heat. */
  colours: (typeof COLOURS)[number];
  /** How tall the flames and how high their sparks, how long the streaks and the shadow, how wide the burn's edge, 0.4 to 1.8 times the default. */
  strength: number;
  /** The words' size, px, for a region of 960 × 1080 (it scales with the region); long words and small regions make them smaller. */
  size: number;
  /** Seconds a word stays after its reading time when the song leaves room. */
  hold: number;
};

export const DEFAULTS: Options = {
  effect: 'flame',
  colours: 'fire',
  strength: 1,
  size: 480,
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`trusted`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
