// soft-reveal's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const FRONTS = ['blur', 'fade', 'mask'] as const;
export const DIRECTIONS = ['ltr', 'rtl'] as const;
export const ALIGNS = ['center', 'right'] as const;
export type Front = (typeof FRONTS)[number];

export type Options = {
  /** The words' size, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** Where the line sits in its region: centred, or against the right side. */
  align: (typeof ALIGNS)[number];
  /** What the soft front does to the letters it passes: come up from blur, fade in, or a feathered mask that uncovers them. */
  front: Front;
  /** Which way the front travels along the line: left to right, or right to left. */
  direction: (typeof DIRECTIONS)[number];
  /** The front: seconds it takes to sweep a line in and out, and how wide its soft edge is (a share of the line's width). */
  sweep: { in: number; out: number; width: number };
  /** How blurred a letter is at the front's far edge, as a share of the size (the blur front only). */
  blur: number;
  /** Seconds the line stays whole after its reading time, before it leaves. */
  hold: number;
  /** Seconds the front starts before the line is sung. */
  lead: number;
  /** Tie the front to the word times, so it travels with the voice. */
  follow: boolean;
};

export const DEFAULTS: Options = {
  size: 100,
  font: 'Barlow Condensed',
  weight: 700,
  caps: true,
  align: 'center',
  front: 'blur',
  direction: 'ltr',
  sweep: { in: 0.45, out: 0.45, width: 0.3 },
  blur: 0.28,
  hold: 0,
  lead: 0.1,
  follow: false,
};

/**
 * The defaults with a score's options over them, one level deep (`sweep` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
