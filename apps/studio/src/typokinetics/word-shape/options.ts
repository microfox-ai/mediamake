// word-shape's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The silhouettes the repeats make; `cycle` cuts from one to the next at line breaks. */
export const SHAPES = ['cycle', 'hourglass', 'bulge', 'wave', 'ribbon', 'glyph'] as const;
export type ShapeChoice = (typeof SHAPES)[number];

export type Options = {
  /** The silhouette, or `cycle` to cut through hourglass, wave, bulge and ribbon at line breaks. */
  shape: ShapeChoice;
  rows: {
    /** The repeats' size, as a part of the region's shorter side (never under 0.045). */
    size: number;
    /** Every other row of repeats in the font's italic. */
    slant: boolean;
  };
  /** How fast the rows slide and the shape breathes and sways: 1 as designed, 0 still. */
  sway: { speed: number };
  /** The repeats' strength, 0 to 1; the block in the middle is always at full strength. */
  texture: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capitals, as the reference clips set them. */
  caps: boolean;
  /** Seconds a block stays after its line, when no next block comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  shape: 'cycle',
  rows: { size: 0.045, slant: false },
  sway: { speed: 1 },
  texture: 0.4,
  font: 'Archivo',
  weight: 900,
  caps: true,
  hold: 0.8,
};

/**
 * The defaults with a score's options over them, one level deep (`rows` and `sway` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
