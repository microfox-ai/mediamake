// _template's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Options = {
  /** The words' size, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Seconds a line takes to fade in from its start, and to fade out. */
  fade: { in: number; out: number };
  /** Seconds a line stays after it is sung, unless the next line comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 84,
  font: 'Inter',
  weight: 700,
  fade: { in: 0.25, out: 0.35 },
  hold: 0.5,
};

/**
 * The defaults with a score's options over them, one level deep (`fade` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
