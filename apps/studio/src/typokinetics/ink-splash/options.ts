// ink-splash's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The brush faces, by choice: each an open-licence Google font. */
export const BRUSHES = { kaushan: 'Kaushan Script', knewave: 'Knewave', mansalva: 'Mansalva' } as const;
export type Brush = keyof typeof BRUSHES;
export const BRUSH_NAMES = Object.keys(BRUSHES) as Brush[];
/** The inks: the video's word colour (plain), black ink for a light picture (sumi), or gold. */
export const INKS = ['plain', 'sumi', 'gold'] as const;
export type Ink = (typeof INKS)[number];
export const WIPES = ['stroke', 'cut'] as const;
export type Wipe = (typeof WIPES)[number];

export type Options = {
  /** The brush face the words are set in. */
  brush: Brush;
  /** The ink the words and the spatter are drawn in. */
  ink: Ink;
  /** How much ink the stroke flings round the words: 0.3 a little, 1 the most. */
  splash: number;
  /** How a unit leaves where the song leaves room: a ragged stroke wipes it off, or a cut. */
  wipe: Wipe;
  /** How rough the brush leaves the letters' edges: 0 clean, 1 the most. */
  rough: number;
};

export const DEFAULTS: Options = {
  brush: 'kaushan',
  ink: 'plain',
  splash: 0.6,
  wipe: 'stroke',
  rough: 0.5,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`trusted`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
