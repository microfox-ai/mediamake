// torn-paper's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a strip hands one phrase over to the next. */
export const PASSES = ['through', 'tear'] as const;
/** Which way the strips travel across the region. */
export const DIRECTIONS = ['down', 'up', 'alternate'] as const;
/** When a phrase's key row is repeated above and below it as faint rows. */
export const REPEATS = ['off', 'sparing', 'always'] as const;
/** When the later rows of a phrase come in. */
export const JUMPS = ['off', 'rows'] as const;

export type Options = {
  /** The words' size, as a part of the region's shorter side; a long phrase or a small region makes them smaller. */
  size: number;
  /** A Google font, by its family name: a condensed heavy face. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** The words' colour; empty takes the video's word colour (else white). */
  ink: string;
  /** The torn strips. */
  strip: {
    /** `through`: one strip crosses the region, covering the old phrase and leaving the new one behind it. `tear`: a scrap comes to rest over the phrase and rips apart to show the new one. */
    pass: 'through' | 'tear';
    /** The paper colour. */
    paper: string;
    /** A second strip colour, every other strip; empty for paper only. */
    second: string;
    /** Up to this many seconds a strip takes to cross the region (a tear takes about half as long again). */
    seconds: number;
    /** The way the strips travel. */
    direction: 'down' | 'up' | 'alternate';
    /** A few specks of grain on the strips. */
    grain: boolean;
  };
  /** Marked words: a colour of their own, a bigger row, a ring drawn round the first of a line. */
  hero: {
    /** The hero colour when the video gives none. */
    colour: string;
    /** How many times bigger the row with the marked word (or the phrase's key row) is. */
    size: number;
    /** A ring drawn round the first marked word of a line. */
    ring: boolean;
  };
  /** The key row repeated above and below the phrase as faint rows. */
  repeat: 'off' | 'sparing' | 'always';
  /** A faint copy of the key row behind it that drifts apart while the phrase holds. */
  ghost: boolean;
  /** `rows`: a phrase's later rows land as they are sung (on a beat when one is near); `off`: the whole phrase comes with its strip. */
  jump: 'off' | 'rows';
  /** Seconds added to the time a phrase stays to be read. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 0.14,
  font: 'Anton',
  weight: 400,
  ink: '',
  strip: { pass: 'through', paper: '#ebe6da', second: '', seconds: 0.3, direction: 'alternate', grain: true },
  hero: { colour: '#e3242b', size: 1.35, ring: true },
  repeat: 'sparing',
  ghost: true,
  jump: 'rows',
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`strip` and `hero` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`checked`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
