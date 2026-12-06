// glyph-morph's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Which letter is the giant one: the first letter of the unit's `key` word (a marked word, else its longest), or of its `first` word. */
export const PICKS = ['key', 'first'] as const;
/** How often the giant letter changes: a new one for each short `unit` of words, or one a caption `line`. */
export const GIANTS = ['unit', 'line'] as const;
/** The shapes the letter morphs through while it holds. */
export const MORPHS = ['mixed', 'erode', 'pixel', 'contour', 'treatments', 'slices'] as const;
/** How the letter grows in and dissolves: by `bars`, by `dots`, or `auto` (the morph set's own; `mixed` takes turns). */
export const ENTERS = ['auto', 'bars', 'dots'] as const;
/** The giant letters' colours, a new one each letter (`video` takes the video's accent colour). */
export const PALETTES = ['orange', 'poster', 'spectrum', 'cream', 'pink', 'video'] as const;
/** Where the caption sits in the region. */
export const PLACES = ['bottom', 'top'] as const;

export type Options = {
  /** The giant letter's Google font, by its family name. */
  font: string;
  /** The giant letter's weight. */
  weight: number;
  /** The giant letter in capitals. */
  caps: boolean;
  pick: (typeof PICKS)[number];
  giant: (typeof GIANTS)[number];
  morph: (typeof MORPHS)[number];
  enter: (typeof ENTERS)[number];
  palette: (typeof PALETTES)[number];
  caption: {
    /** The caption: the lyric's words, small and fixed beside the giant letter. Off, the lyric cannot be read from this style. */
    on: boolean;
    place: (typeof PLACES)[number];
    /** The caption's size, a share of the region's shorter side. */
    size: number;
    /** The caption's Google font and weight. */
    font: string;
    weight: number;
  };
  /** Seconds the last caption of a stretch of singing stays after it is sung, before it and its letter dissolve. */
  hold: number;
};

export const DEFAULTS: Options = {
  font: 'Archivo Black',
  weight: 400,
  caps: true,
  pick: 'key',
  giant: 'unit',
  morph: 'mixed',
  enter: 'auto',
  palette: 'orange',
  caption: { on: true, place: 'bottom', size: 0.06, font: 'Inter', weight: 600 },
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`caption` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
