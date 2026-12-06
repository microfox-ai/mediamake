// bar-wipe's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The kinds of bar that wipe a line on and off. */
export const BAR_KINDS = ['slats', 'diagonal', 'frame', 'single'] as const;
export type BarKind = (typeof BAR_KINDS)[number];
export const ALIGNS = ['left', 'center'] as const;
export const EMPHASES = ['hero', 'last', 'none'] as const;

export type Options = {
  /** The words' size, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** Capital letters. */
  caps: boolean;
  /** Left-aligned stacked rows, or each row centred. */
  align: 'left' | 'center';
  /** The bar: `slats` (a field of vertical strips that sweeps across the line), `diagonal` (one slanted bar), `frame` (an opening rectangle) or `single` (a thin bar the rows slide out of). */
  bars: BarKind;
  /** How many strips the slats are (1 is one bar over the whole line). */
  slats: number;
  /** The diagonal bar's lean, in degrees (0 is straight up and down). */
  slant: number;
  /** The bar's thickness, as a multiple of its own default (1 is the default). */
  barSize: number;
  /** The bar's colour; empty takes the video's accent (else its hero colour, else white). */
  bar: string;
  /** Which word takes the bar's colour: the marked `hero` words, the `last` word of each line, or `none`. */
  emphasis: 'hero' | 'last' | 'none';
  /** Speed of the wipes: 2 is twice as quick, 0.5 half as quick. */
  speed: number;
  /** How far the next line's wipe on runs into this line's wipe off, 0 (one after the other) to 1 (together). */
  overlap: number;
  /** Seconds added to the least time a line stands whole before it wipes off. */
  hold: number;
  /** Seconds the wipe on starts before the line is sung. */
  lead: number;
};

export const DEFAULTS: Options = {
  size: 112,
  font: 'Montserrat',
  weight: 800,
  tracking: 0,
  caps: true,
  align: 'left',
  bars: 'slats',
  slats: 12,
  slant: 20,
  barSize: 1,
  bar: '',
  emphasis: 'hero',
  speed: 1,
  overlap: 0.4,
  hold: 0,
  lead: 0,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
