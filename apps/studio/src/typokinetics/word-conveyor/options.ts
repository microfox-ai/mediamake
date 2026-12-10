// word-conveyor's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** What one step of the list is: a `word` (or 2 or 3 sung close together), or a whole `line` (a long one in phrases). */
export const UNITS = ['word', 'line'] as const;
/** Which way the list rolls: `up` (the words to come wait below), or `down` (they wait above). */
export const DIRECTIONS = ['up', 'down'] as const;
/** What marks the focus line: a small `arrow` beside it, or `none`. */
export const MARKERS = ['arrow', 'none'] as const;

export type Options = {
  /** The words' size in a region 960 × 1080, px; a smaller region scales it down, a long word shrinks to fit. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** What one step of the list is. */
  unit: (typeof UNITS)[number];
  /** Which way the list rolls. */
  direction: (typeof DIRECTIONS)[number];
  /** What marks the focus line. */
  marker: (typeof MARKERS)[number];
  context: {
    /** Rows shown before the focus line (words already sung). */
    before: number;
    /** Rows shown after it (words to come: from the same line and the next only). */
    after: number;
    /** How blurred the rows around the focus are, 1 as the reference, 0 for sharp. */
    blur: number;
    /** How far each row away from the focus is turned, degrees a step (the fan). */
    tilt: number;
    /** The rows' grey. */
    colour: string;
    /** How strong the rows next to the focus are, 0 to 1 (rows further out fade more). */
    strength: number;
  };
  /** Seconds one step of the list takes, at most: a faster song makes it shorter. */
  roll: number;
  /** Seconds the last step of a stretch of singing stays after it is sung and read, before the list rolls away. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 130,
  font: 'Poppins',
  weight: 600,
  unit: 'word',
  direction: 'up',
  marker: 'arrow',
  context: { before: 2, after: 3, blur: 1, tilt: 5, colour: '#9a9a9a', strength: 0.6 },
  roll: 0.22,
  hold: 0.5,
};

/**
 * The defaults with a score's options over them, one level deep (`context` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
