// icon-words' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Where an icon goes: in its word's own slot just before the word is sung ('swap'), or beside the word ('beside'). */
export const PLACES = ['swap', 'beside'] as const;

export type Options = {
  /** The words' size as a part of the region's shorter side. A long line or a small region makes them smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /**
   * The caller's own icons, over the built-in set: `{ word: iconName }` in a score, or as text `"word=icon, word=icon"`.
   * An icon name of `none` (or empty) takes a word's icon away.
   */
  icons: string;
  /** The most icons a line gets (1 to 3). */
  most: number;
  /** The icon's colour; empty for the video's hero colour (or the style's own amber). */
  colour: string;
  /** 'swap' (in the word's slot before it is sung, then the word) or 'beside' (in its own slot after the word). */
  place: string;
  /** Plain circles, triangles and squares stand in some letters of a marked word just before it is sung. */
  symbols: boolean;
  /** Seconds added to the time a built line stays to be read. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 0.1,
  font: 'Nunito',
  weight: 800,
  icons: '',
  most: 1,
  colour: '',
  place: 'swap',
  symbols: false,
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an
 * unknown choice or one out of range is checked in plan.ts, which falls back to the default's behaviour and never
 * throws (an `icons` map given as an object is read there too).
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
