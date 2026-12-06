// word-wall's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** What the wall re-forms for: each sung word (fast words share a wall), or each whole line. */
export const PER = ['word', 'line'] as const;
/** How the repeats look: dim solid, outlined, alternating both, or nearly solid. */
export const ECHOES = ['mix', 'dim', 'outline', 'solid'] as const;
/** Which way the repeat rows scroll: alternating row by row, all left, all right, or each its own (from the text). */
export const DIRECTIONS = ['alternate', 'left', 'right', 'mixed'] as const;

export type Options = {
  /** The largest row size, px, for a region 960 wide or more; a smaller region scales it down. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** Rows in a wall, top to bottom (3 to 12). */
  rows: number;
  /** 'word': the wall re-forms for each sung word; 'line': once for each line. */
  per: string;
  /** The shortest time a wall stands, seconds: words sung faster than this share one wall, so a chant is no strobe. */
  shortest: number;
  /** How the repeats look: 'mix' (dim and outlined rows by turns), 'dim', 'outline' or 'solid'. */
  echo: string;
  /** Repeat colour; empty for the words' colour. */
  echoColour: string;
  /** The sung word's own colour when the video gives none (the video's hero colour wins). */
  heroColour: string;
  /** How fast the repeat rows scroll: row heights a second. */
  speed: number;
  /** Which way the repeat rows scroll: 'alternate', 'left', 'right' or 'mixed'. */
  direction: string;
  /** A flipped copy of the sung word under the readable rows. */
  mirror: boolean;
  /** Some repeat rows cut in half along a slice. */
  slices: boolean;
  /** The sung word big on top of a full wall of its repeats, instead of the line's rows in the wall. */
  onTop: boolean;
  /** Repeat rows get smaller away from the readable rows. */
  ladder: boolean;
  /** Repeat rows blur as they slide in. */
  blur: boolean;
  /** Slant of the letters, degrees (0 upright); 'alternate' rows of repeats slant by turns when `alternateSlant`. */
  slant: number;
  /** Repeat rows slant and stand upright by turns. */
  alternateSlant: boolean;
  /** How the wall leaves: rows slice away to a line, or fade. */
  exit: { slice: boolean; seconds: number };
  /** The least seconds the last wall of a line stays still once all of it is sung (longer lines stay longer). */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 200,
  font: 'League Spartan',
  weight: 800,
  caps: true,
  rows: 5,
  per: 'word',
  shortest: 0.45,
  echo: 'mix',
  echoColour: '',
  heroColour: '#ff3b3b',
  speed: 0.9,
  direction: 'alternate',
  mirror: true,
  slices: true,
  onTop: false,
  ladder: false,
  blur: false,
  slant: 0,
  alternateSlant: false,
  exit: { slice: true, seconds: 0.3 },
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`exit` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is handled in plan.ts (trusted), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
