// grunge-hit's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The faces the style offers, each at the one weight it is drawn in. All are Google Fonts under the SIL Open Font License. */
export const FONTS = {
  'Big Shoulders Stencil': 900,
  'Black Ops One': 400,
  'Rubik Dirt': 400,
} as const;
export type FontName = keyof typeof FONTS;
export const FONT_NAMES = Object.keys(FONTS) as FontName[];

/**
 * How a screen arrives: a burst of ink drops with paint stripes scraping behind it, a comic starburst behind it, a
 * rubber stamp slammed down with its rough border, or a slam out of a blur with chips flying (and then it shatters).
 */
export const HITS = ['splatter', 'starburst', 'stamp', 'shatter'] as const;
/** How the key word (a marked word) stands out besides being bigger and heavier: in the key colour, or not. */
export const KEYS = ['colour', 'none'] as const;

export type Options = {
  /** The face: a heavy condensed stencil, a squared military stencil, or a worn grunge sans. */
  font: FontName;
  /** Capitals instead of the lyric as written. */
  caps: boolean;
  /**
   * The words' size, px, in a region 960 wide and 540 tall or taller; a region narrower or lower than that scales it
   * down, a bigger one up, so a short word fills about the same share of any region. A long word makes it smaller.
   */
  size: number;
  /** How a screen arrives (and, for shatter, how it leaves). */
  hit: (typeof HITS)[number];
  /** How worn the print is: a rough edge, scuffs where the letters' tops and feet rub off, a few scratches, 0 (clean) to 1 (worn hard); every letter still reads. */
  texture: number;
  /** A new colour for the letters on every screen, from the style's own palette; off (the default), every word takes colour.word and the burst's ink the key colour, deepened. */
  colourPerWord: boolean;
  /** The key word in the key colour ('colour') or in its screen's own ('none'). */
  key: (typeof KEYS)[number];
  /** Seconds added to how long a screen stays when the song leaves a gap after it. */
  hold: number;
  /** Colours; empty takes the video's colours, else the style's own (a light cream word, a red key word). */
  colour: { word: string; key: string };
};

export const DEFAULTS: Options = {
  font: 'Big Shoulders Stencil',
  caps: true,
  size: 430,
  hit: 'splatter',
  texture: 0.5,
  colourPerWord: false,
  key: 'colour',
  hold: 0,
  colour: { word: '', key: '' },
};

/**
 * The defaults with a score's options over them, one level deep (`colour` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back
 * to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
