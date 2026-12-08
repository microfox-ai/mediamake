// glass-lens's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * The piece of glass: a round lens, a soft blob whose outline slowly changes, or a big glass capital cut from the
 * block's own first letter.
 */
export type Shape = 'lens' | 'blob' | 'letter';

export type Options = {
  /** 'lens', 'blob' or 'letter'. */
  shape: Shape;
  /**
   * How hard the glass bends what lies under it, 0 to 1: 0 is flat glass (nothing bent, only the rim and the light),
   * 1 magnifies the middle twice and presses the rim hard.
   */
  strength: number;
  /** A red and blue fringe on the edges of the letters inside the glass. */
  fringe: boolean;
  /** Inside the glass, the picture magnified behind the bent words (when the video gives the style its picture). */
  picture: boolean;
  glass: {
    /** The glass's radius, as a multiple of the type's size. */
    size: number;
    /** How fast the glass glides, in region widths a second. */
    speed: number;
  };
  /** The biggest the words may be, as a part of the region's shorter side. A long line or a small region makes them smaller. */
  size: number;
  /** Words in capitals. */
  allCaps: boolean;
  /** Seconds a block stays after its line when nothing comes next. */
  hold: number;
};

export const DEFAULTS: Options = {
  shape: 'lens',
  strength: 0.75,
  fringe: true,
  picture: false,
  glass: { size: 1.2, speed: 0.8 },
  size: 0.1,
  allCaps: true,
  hold: 0.8,
};

/**
 * The defaults with a score's options over them, one level deep (`glass` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`settle`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
