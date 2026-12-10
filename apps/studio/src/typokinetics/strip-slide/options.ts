// strip-slide's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The faces the style offers, each at the one weight it is drawn in. Both are Google Fonts under the SIL Open Font License. */
export const FONTS = {
  Anton: 400,
  Oswald: 600,
} as const;
export type FontName = keyof typeof FONTS;
export const FONT_NAMES = Object.keys(FONTS) as FontName[];

/** Which way the cuts run: across the words (strips slide left and right) or down them (strips slide up and down). */
export const DIRECTIONS = ['horizontal', 'vertical'] as const;
/** In a screen of two or more words: the key word solid and the others outlined, or every word solid. */
export const OUTLINES = ['others', 'off'] as const;
/** How a key word stands out besides being solid: in the key colour, or not. */
export const KEYS = ['colour', 'none'] as const;

export type Options = {
  /** The face: an ultra-bold condensed sans, or a lighter condensed sans. */
  font: FontName;
  /** Capitals instead of the lyric as written. */
  caps: boolean;
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller region scales it, a long word makes it smaller. */
  size: number;
  /** Which way the cuts run. */
  direction: (typeof DIRECTIONS)[number];
  /** How many strips a word of the usual size is cut into (its letter height for horizontal cuts, two letter heights of width for vertical ones). */
  strips: number;
  /** How far the strips stay apart while a word holds, in sizes (0.02 = 2 % of the size each way); 0 turns it off. */
  offset: number;
  /** The most seconds the strips take to slide together; fast singing shortens it. */
  slide: number;
  /** Solid against outline: in a screen of two or more words, the key word solid and the others outlined ('others'), or all solid ('off'). */
  outline: (typeof OUTLINES)[number];
  /** The key word in the key colour ('colour') or the words' own ('none'). */
  key: (typeof KEYS)[number];
  /** Seconds added to how long a screen stays when the song leaves a gap after it. */
  hold: number;
  /** Colours; empty takes the video's colours, else the style's own (white words, a red key word). */
  colour: { word: string; key: string };
};

export const DEFAULTS: Options = {
  font: 'Anton',
  caps: true,
  size: 260,
  direction: 'horizontal',
  strips: 4,
  offset: 0.02,
  slide: 0.22,
  outline: 'others',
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
