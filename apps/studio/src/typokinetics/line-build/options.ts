// line-build's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a word comes in: a quick pop (it swells past its size and settles), a fade, or a blur that sharpens. */
export const ENTERS = ['pop', 'fade', 'blur'] as const;
/** How the line goes: a quick fade, or a cut. */
export const EXITS = ['fade', 'cut'] as const;
/** What arrives together: one word at a time as sung, or a whole row at a time. */
export const BUILDS = ['word', 'row'] as const;
/** How a line is broken into rows: wrapped only where it is too wide, or stacked in 2-3 rows of about equal width. */
export const ROWS = ['wrap', 'stack'] as const;

export type Options = {
  /** The words' size as a part of the region's shorter side. A long line or a small region makes them smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  upper: boolean;
  /** 'word' (each word comes in as it is sung) or 'row' (a row at a time, when its first word is sung). */
  build: string;
  /** 'wrap' (one row unless it is too wide) or 'stack' (2 or 3 rows of about equal width, 2 to 3 words a row, in big type). */
  rows: string;
  /** 'pop', 'fade' or 'blur'. */
  enter: string;
  /** Seconds a word takes to come in. */
  enterSeconds: number;
  /** Seconds a word may come in before it is sung (0 to 0.2). */
  lead: number;
  /** Seconds added to the time a built line stays to be read. */
  hold: number;
  /** 'fade' or 'cut': how the line clears when the next comes or the singing is over. */
  exit: string;
  /** Seconds that fade takes. */
  exitSeconds: number;
  /** Hero words: how they stand out. They are the line's marked words; a line whose words are all marked has none. */
  hero: {
    /** How many times bigger a hero word is than the others (1 for the same size). */
    size: number;
    /** Hero words take the hero colour. */
    colour: boolean;
    /** The hero colour when the video gives none (the video's hero colour wins). */
    tint: string;
    /** A glow of the hero colour round hero words, 0 (none) to 1. */
    glow: number;
    /** A second Google font for hero words (a face swap); empty for the line's own font. */
    font: string;
    /** That font's weight. */
    weight: number;
    /** That font in italic. */
    italic: boolean;
  };
  /** A soft glow round every word, in the word colour, 0 (none) to 1. */
  glow: number;
  /** A soft dark shadow under the words so they read on a light picture, 0 (none) to 1. */
  shade: number;
  /** The block swells and breathes through the hold: rows swell a little out of step. */
  bulge: {
    on: boolean;
    /** How much the rows swell, as a part of their size (0.02 to 0.08). */
    amount: number;
    /** Seconds one breath takes. */
    seconds: number;
  };
};

export const DEFAULTS: Options = {
  size: 0.07,
  font: 'Montserrat',
  weight: 700,
  upper: true,
  build: 'word',
  rows: 'wrap',
  enter: 'pop',
  enterSeconds: 0.3,
  lead: 0.1,
  hold: 0,
  exit: 'fade',
  exitSeconds: 0.1,
  hero: { size: 1.4, colour: true, tint: '#ff5a36', glow: 0.9, font: '', weight: 300, italic: true },
  glow: 0,
  shade: 0.6,
  bulge: { on: false, amount: 0.04, seconds: 2.6 },
};

/**
 * The defaults with a score's options over them, one level deep (`hero` and `bulge` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
