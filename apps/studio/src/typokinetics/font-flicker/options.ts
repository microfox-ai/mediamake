// font-flicker's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The faces the style can draw, each a Google Font under the SIL Open Font License at the one weight it is drawn in. */
export const FACES = {
  thin: { family: 'Inter', weight: 200 },
  black: { family: 'Archivo Black', weight: 400 },
  serif: { family: 'DM Serif Display', weight: 400 },
  condensed: { family: 'Oswald', weight: 700 },
  display: { family: 'Bungee', weight: 400 },
} as const;
export type Face = keyof typeof FACES;

/** The font sets a score may pick: which faces the letters flick between. */
export const SETS = {
  mixed: ['thin', 'black', 'serif', 'condensed', 'display'],
  'thin-black': ['thin', 'black'],
  heavy: ['black', 'condensed', 'display'],
} as const satisfies Record<string, readonly Face[]>;
export type SetName = keyof typeof SETS;
export const SET_NAMES = Object.keys(SETS) as SetName[];

export const FLICKS = ['letter', 'word'] as const;
export const RATES = ['beats', 'slow', 'still', 'fast'] as const;

export type Options = {
  /** Which faces the letters flick between. */
  faces: SetName;
  /** A swap changes a letter or two on its own, or the whole word at once. */
  flick: (typeof FLICKS)[number];
  /**
   * How often the faces swap while a word holds: on the beats (at most 3 changes a second), every other beat, never
   * (only the entrance flicks), or fast, which flickers (up to 8 changes a second).
   */
  rate: (typeof RATES)[number];
  /** Ransom letters: the word swaps between one clean black face and cut-out letters, each on its own paper scrap. */
  ransom: boolean;
  /** On a marked word, one letter becomes a drawn symbol for a moment on a beat, then is the letter again. */
  symbol: boolean;
  /** Capitals instead of the lyric as written. */
  caps: boolean;
  /** The letters' size, px, in a region 960 wide and 1080 tall; a smaller region scales it, a long word makes it smaller. */
  size: number;
  /** Seconds added to how long a line's last word stays when the song leaves a gap after it. */
  hold: number;
  /** Colours; empty takes the video's colours, else the style's own (white letters, a hot pink marked word). */
  colour: { word: string; key: string };
};

export const DEFAULTS: Options = {
  faces: 'mixed',
  flick: 'letter',
  rate: 'beats',
  ransom: false,
  symbol: false,
  caps: true,
  size: 200,
  hold: 0,
  colour: { word: '', key: '' },
};

/**
 * The defaults with a score's options over them, one level deep (`colour` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back
 * to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
