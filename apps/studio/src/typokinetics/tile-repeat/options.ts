// tile-repeat's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How the tiles live: the grid zooms out and back in, quarter tiles turn round, or panels warp one after another. */
export type Move = 'zoom' | 'pinwheel' | 'warp';
export const MOVES: Move[] = ['zoom', 'pinwheel', 'warp'];

export type Options = {
  /** The most tiles a side: 2 to 4. A block with a long word stays bigger (fewer tiles) so its reading tile still reads. */
  grid: number;
  /** 'zoom': one block zooms out into more and more tiles and back. 'pinwheel': the block turns into mirrored quarter tiles that spin. 'warp': panels of it skew, stretch and slice in turn. */
  move: Move;
  /** A circle or diamond window that swaps the type's two colours inside it, moving and changing shape with the tiles. */
  invert: boolean;
  /** How strongly the repeats show beside the reading tile (the reading tile is always at full strength). */
  texture: number;
  /** A Google font, by its family name: a heavy grotesque suits it best. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Words in capitals. */
  allCaps: boolean;
  /** Seconds a block stays after its line is sung when nothing comes next. */
  hold: number;
  /** The type's second colour, inside the window, when the video gives no accent colour (the video's wins). */
  alt: string;
};

export const DEFAULTS: Options = {
  grid: 3,
  move: 'zoom',
  invert: false,
  texture: 0.4,
  font: 'Inter Tight',
  weight: 800,
  allCaps: true,
  hold: 1.5,
  alt: '#ff5c8a',
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
