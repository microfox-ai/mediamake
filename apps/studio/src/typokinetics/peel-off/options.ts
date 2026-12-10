// peel-off's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The colour of a sticker's back, seen where it is folded over. */
export type Underside = 'shade' | 'black' | 'kraft';
/** How much lifts while a phrase holds: a corner of one letter at a time, or nothing. */
export type Peel = 'corner' | 'none';

export type Options = {
  /** The letters' size, as a part of the region's shorter side. A long phrase or a small region makes them smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Words in capitals. */
  allCaps: boolean;
  /** How fast the stickers lay down, peel and peel off: 1 is the default, 0.5 half as fast. */
  speed: number;
  /** The colour of a sticker's back where it is folded over. */
  underside: Underside;
  /** How far the block lies back, degrees (0 is flat). */
  tilt: number;
  /** What lifts while a phrase holds. */
  peel: Peel;
  /** Seconds a phrase stays after it is sung when no phrase comes next. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 0.17,
  font: 'Rubik',
  weight: 800,
  allCaps: true,
  speed: 1,
  underside: 'shade',
  tilt: 28,
  peel: 'corner',
  hold: 0.5,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`settle`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
