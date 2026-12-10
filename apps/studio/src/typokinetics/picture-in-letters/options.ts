// picture-in-letters' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Which rows are windows onto the picture: every row but the hero, every row, every other row, or none (all solid). */
export type Windows = 'all-but-hero' | 'all' | 'alternate' | 'none';
/** What the picture inside the letters does: a slow drift, a slow push in, a new piece of it about three times a second, or the piece behind the letters. */
export type Inside = 'pan' | 'zoom' | 'still' | 'cycle';
/** A box of the picture, as parts of the frame (0 to 1), the picture lying as the video's cover lays it. */
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** How a row set leaves when there is room: a circle opens from its middle onto the full picture, or it is cut. */
export type Exit = 'circle' | 'cut';

export const WINDOWS: readonly Windows[] = ['all-but-hero', 'all', 'alternate', 'none'];
export const INSIDES: readonly Inside[] = ['pan', 'zoom', 'still', 'cycle'];
export const EXITS: readonly Exit[] = ['circle', 'cut'];

export type Options = {
  /** A Google font, by its family name: a heavy, narrow face keeps the windows wide. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Words in capitals. */
  caps: boolean;
  /** Which rows are windows: 'all-but-hero', 'all', 'alternate' or 'none'. */
  windows: Windows;
  /**
   * The picture inside the letters. `move`: 'pan', 'zoom' or 'cycle' fit the `from` box of the picture over the row
   * set's own box (as cover), so the piece reads across the stack as one image, and move it slowly; 'still' shows the
   * piece of the picture that lies behind the letters, frame for frame. `from`: the box of the picture they show
   * (parts of the frame; the whole frame by default).
   */
  inside: { move: Inside; from: Box };
  /** The deep tone under the picture inside every window letter; empty takes the hero colour, held to about 0.3 lightness. */
  floor: string;
  /** The picture inside the letters in black and white. */
  mono: boolean;
  /** The letters land solid, and the picture fades into them just after. */
  reveal: boolean;
  /** How a row set leaves when the song leaves room: 'circle' or 'cut'. */
  exit: Exit;
  /** The most words a row takes (1 to 3); rows are fitted to the region's width. */
  perRow: number;
  /** The picture behind while rows are up: its brightness and saturation (1 = as it is). */
  dim: { brightness: number; saturate: number };
  /** The fixed lift of the picture inside the letters (brightness, 1 = as it is), and the thin light outline round each letter (a part of its size, 0 = none). */
  lift: number;
  outline: number;
  /** The hero row's colour; empty takes the video's accent colour, else its hero colour, else a warm red. */
  colour: string;
  /** Seconds a row set stays after its last word when nothing comes next. */
  hold: number;
};

export const DEFAULTS: Options = {
  font: 'Anton',
  weight: 400,
  caps: true,
  windows: 'all-but-hero',
  inside: { move: 'pan', from: { x0: 0, y0: 0, x1: 1, y1: 1 } },
  floor: '',
  mono: false,
  reveal: false,
  exit: 'circle',
  perRow: 2,
  dim: { brightness: 0.32, saturate: 0.55 },
  lift: 1.2,
  outline: 0.018,
  colour: '',
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`dim` and `inside` merge field by field; an
 * `inside.from` given replaces the box, and timing.ts fills a side it leaves out from the default). It only merges: a value
 * of the wrong kind, an unknown choice or one out of range is checked in timing.ts (`trusted`), which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
