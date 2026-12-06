// picture-in-letters' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Which rows are windows onto the picture: every row but the hero, every row, every other row, or none (all solid). */
export type Windows = 'all-but-hero' | 'all' | 'alternate' | 'none';
/** What the picture inside the letters does: a slow pan of a bigger copy, a slow push in, the same piece as behind, or a new crop about three times a second. */
export type Inside = 'pan' | 'zoom' | 'still' | 'cycle';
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
  /** The picture inside the letters: 'pan', 'zoom', 'still' or 'cycle'. */
  inside: Inside;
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
  inside: 'pan',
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
 * The defaults with a score's options over them, one level deep (`dim` merges field by field). It only merges: a value
 * of the wrong kind, an unknown choice or one out of range is checked in timing.ts (`trusted`), which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
