// breathing-rows' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Rows = 'line' | 'word';
export type BreathMode = 'fan' | 'block';
export type Scroll = 'drift' | 'off' | 'wide';

export type Options = {
  /** The biggest a row's letters get in a region 960 × 1080, px (it scales with the region). Rows are fitted to the width up to it. */
  size: number;
  /** A Google font with a weight axis from thin to black, by its family name. */
  font: string;
  /** Capital letters. */
  caps: boolean;
  /** `line`: the line's words in stacked rows. `word`: one word at a time, repeated as a fan of rows. */
  rows: Rows;
  /** The hairline and the heavy end of the breath (font weights). */
  weight: { thin: number; bold: number };
  breath: {
    /** Seconds one breath takes (wide, narrow, wide again) when it is not on the beat. */
    period: number;
    /** How far a row narrows, a share of its fitted width (0.45: down to 55%). */
    depth: number;
    /** `fan`: rows breathe one after another (a fan), wide rows hairline and narrow rows heavy, words in a row trading width. `block`: the whole block breathes together, light and narrow to bold and wide. */
    mode: BreathMode;
    /** Breathe on the song's beats when they come about 0.7 s apart or closer. */
    onBeat: boolean;
  };
  /** How the rows slide sideways in the room their breath leaves: `drift` a little, `wide` all the way across, `off` centred. */
  scroll: Scroll;
  /** Seconds added to the time a line stays whole after it is sung. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 300,
  font: 'Archivo',
  caps: true,
  rows: 'line',
  weight: { thin: 250, bold: 900 },
  breath: { period: 1.6, depth: 0.4, mode: 'fan', onBeat: true },
  scroll: 'drift',
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`weight` and `breath` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
