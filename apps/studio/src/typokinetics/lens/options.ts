// lens's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The lens's outline: a magnifying glass (a ring with a handle), a ring alone, or a pill around the word. */
export const LENSES = ['magnifier', 'ring', 'pill'] as const;

export type Options = {
  /** The most the field's words may be, px, in a region 960 wide and tall or more; a smaller region or more words make them smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** The lens's outline: 'magnifier', 'ring' or 'pill'. */
  lens: string;
  /** The colour of the plain glow, '' for the words' own colour. The key word keeps the key colour. */
  glow: string;
  /** The key (marked) word's glow when the video gives no hero colour. */
  key: string;
  /** The sung words collect in a small line at the top of the region. */
  line: boolean;
  /** How strongly the words not yet sung show, 0.15 to 0.5. */
  faint: number;
  /** How strongly a sung word shows once the lens has moved on, 0.45 to 0.85. */
  sung: number;
  /** Seconds a field stays after its line is sung, unless the next line comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 96,
  font: 'Montserrat',
  weight: 600,
  lens: 'magnifier',
  glow: '',
  key: '#3dffb4',
  line: true,
  faint: 0.3,
  sung: 0.66,
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an
 * unknown choice or one out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
