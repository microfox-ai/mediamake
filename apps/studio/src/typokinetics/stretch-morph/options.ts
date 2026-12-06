// stretch-morph's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Which way the letters stretch into bands: `horizontal` gives flat bands across, `vertical` tall columns. */
export const AXES = ['horizontal', 'vertical'] as const;
export type Axis = (typeof AXES)[number];

/** How the colours change on every word: `ink` takes two ink colours in turn, `picture` asks the video to flip the picture light and dark (dark ink on the light one), `off` keeps one colour. */
export const SWAPS = ['ink', 'picture', 'off'] as const;
export type Swap = (typeof SWAPS)[number];

export type Options = {
  /** A Google font, by its family name: a condensed heavy one suits the look. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** How much of the region's width a word fills at rest, 0.3 to 1. */
  fill: number;
  /** How much taller than the font the letters stand at rest (1 for the font as it is). */
  tall: number;
  /** Which way the letters stretch into bands between words. */
  axis: Axis;
  morph: {
    /** Seconds a word takes to unstretch from bands into the word, at most (a fast line gets less). */
    in: number;
    /** Seconds a word takes to stretch away into bands, at most (a fast line gets less, or none). */
    out: number;
    /** How far the letters stretch at the most, 1 as the reference. */
    stretch: number;
  };
  /** Copies of the word that trail its stretch (the slit-scan smear), 0 for none. */
  echoes: number;
  /** Thin upright slices the word breaks into as it stretches, each smearing sideways its own way; 0 for none. */
  slices: number;
  /** How the colours change on every word. */
  swap: Swap;
  /** The first ink; empty for the video's word colour (white with none). */
  inkA: string;
  /** The second ink, taken on every other word. */
  inkB: string;
  /** The ink on the light picture when `swap` is `picture`. */
  darkInk: string;
  /** The colour every other trailing copy takes under a light ink, so their rims stack into bands (under a dark ink they take the first ink). */
  shade: string;
  /** Seconds a word stays whole when no next word comes to replace it. */
  hold: number;
  /** The shortest time a word stays whole, seconds: faster words join with their neighbours until they can be read. */
  join: number;
  /** Words arrive on a beat that is within 0.08 s of their time. */
  beats: boolean;
};

export const DEFAULTS: Options = {
  font: 'Anton',
  weight: 400,
  caps: true,
  fill: 0.92,
  tall: 1.35,
  axis: 'horizontal',
  morph: { in: 0.3, out: 0.16, stretch: 1 },
  echoes: 5,
  slices: 0,
  swap: 'ink',
  inkA: '',
  inkB: '#d4ff3a',
  darkInk: '#101010',
  shade: '#000000',
  hold: 0.9,
  join: 0.25,
  beats: true,
};

/**
 * The defaults with a score's options over them, one level deep (`morph` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
