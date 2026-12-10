// word-pop's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The faces the style offers, each at the one weight it is drawn in. All are Google Fonts under the SIL Open Font License. */
export const FONTS = {
  Inter: 800,
  'DM Serif Display': 400,
  'Archivo Black': 400,
  Oswald: 600,
} as const;
export type FontName = keyof typeof FONTS;
export const FONT_NAMES = Object.keys(FONTS) as FontName[];

export const POSITIONS = ['centre', 'top', 'bottom'] as const;
export const ENTRANCES = ['pop', 'fade'] as const;
export const LATERS = ['light', 'pop'] as const;
export const KEYS = ['colour', 'glow', 'bigger', 'none'] as const;
export const PILLS = ['off', 'outline', 'colour'] as const;
export const EDGES = ['shadow', 'outline', 'glow'] as const;

export type Options = {
  /** The face. */
  font: FontName;
  /** Capitals instead of the lyric as written. */
  caps: boolean;
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller region scales it, a long word makes it smaller. */
  size: number;
  /** The one spot every word is anchored at, inside the region. */
  position: (typeof POSITIONS)[number];
  /** How a word arrives: a small scale pop, or a short fade. */
  entrance: (typeof ENTRANCES)[number];
  /** The pop: how far past full size it overshoots (1.15 = 15 %), and the seconds it takes to settle. */
  pop: { scale: number; time: number };
  /**
   * Words sung too close together to be read one by one share a screen: the later word pops in as it is sung, or is
   * drawn dim ahead of the voice and lights as it is sung.
   */
  later: (typeof LATERS)[number];
  /** How key words (the marked words) stand out: a colour, a glow, a bigger pop and size, or not at all. */
  key: (typeof KEYS)[number];
  /** The current word's pill: off, an outline round the word, or the word being sung in the pill's colour. Never a filled box. */
  pill: (typeof PILLS)[number];
  /** What keeps the type readable on the picture: a soft dark shadow, a thin dark outline, or a soft glow of its own colour. */
  edge: (typeof EDGES)[number];
  /** Seconds added to how long a word stays when the song leaves a gap after it. */
  hold: number;
  /** Colours; empty takes the video's colours, else the style's own (white words, a warm yellow key, a blue pill). */
  colour: { word: string; key: string; pill: string };
};

export const DEFAULTS: Options = {
  font: 'Inter',
  caps: false,
  size: 130,
  position: 'centre',
  entrance: 'pop',
  pop: { scale: 1.15, time: 0.13 },
  later: 'pop',
  key: 'colour',
  pill: 'off',
  edge: 'shadow',
  hold: 0,
  colour: { word: '', key: '', pill: '' },
};

/**
 * The defaults with a score's options over them, one level deep (`pop` and `colour` merge field by field). It
 * only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which
 * falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
