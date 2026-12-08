// letter-mosaic's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** A box of the picture, as parts of the frame (0 to 1), the picture lying as the video's cover lays it. */
export type Box = { x0: number; y0: number; x1: number; y1: number };

export type Options = {
  /** What the cells are: 'lyric' (the letters of the words being sung), or one character the whole grid is made of. */
  glyph: string;
  /** The cells' spacing, as a part of the region's shorter side (0.018 to 0.08). */
  cell: number;
  /** The fastest a cell turns while it holds, degrees a second (0 is still, at most 60). */
  swirl: number;
  /** The box of the picture the grid shows (the whole frame by default), all of it laid inside the grid; the grid is drawn only over it. */
  inside: { from: Box };
};

export const DEFAULTS: Options = {
  glyph: 'lyric',
  cell: 0.028,
  swirl: 20,
  inside: { from: { x0: 0, y0: 0, x1: 1, y1: 1 } },
};

/**
 * The defaults with a score's options over them, one level deep (`inside` merges field by field; an `inside.from`
 * given replaces the box, and plan.ts fills a side it leaves out from the default). It only merges: a value of the
 * wrong kind is the default's and a number out of range takes the nearest bound, in plan.ts (`trusted`), which never
 * throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
