// letter-mosaic's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** A box of the picture, as parts of the frame (0 to 1), the picture lying as the video's cover lays it. */
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** How the box is laid over the grid: all of it inside the grid (the cells past it show the floor tint), or covering the grid (its edges cut off). */
export type Fit = 'contain' | 'cover';
export const FITS: readonly Fit[] = ['contain', 'cover'];

export type Options = {
  /** What the cells are: 'lyric' (the letters of the words being sung), or one character the whole grid is made of. */
  glyph: string;
  /** The cells' spacing, as a part of the region's shorter side (0.018 to 0.08). */
  cell: number;
  /** The fastest a cell turns while it holds, degrees a second (0 is still, at most 60). */
  swirl: number;
  /** The box of the picture the grid shows (the whole frame by default), and how it is fitted over the grid. */
  inside: { from: Box; fit: Fit };
  /** The picture behind while the grid is up: its brightness (1 = as it is). */
  dim: number;
  /** Seconds a unit stays after its line ends when nothing comes next. */
  hold: number;
};

export const DEFAULTS: Options = {
  glyph: 'lyric',
  cell: 0.028,
  swirl: 20,
  inside: { from: { x0: 0, y0: 0, x1: 1, y1: 1 }, fit: 'contain' },
  dim: 0.4,
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`inside` merges field by field; an `inside.from`
 * given replaces the box, and plan.ts fills a side it leaves out from the default). It only merges: a value of the
 * wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
