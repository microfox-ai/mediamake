// letter-scatter's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Scatter = 'grid' | 'orbit' | 'tumble' | 'flip';
export type Align = 'left' | 'centre' | 'stair';

export type Options = {
  /** The biggest the letters get, px, in a region 960 px wide (it scales with the region); a long line gets smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /**
   * How the line breaks up: `grid`, its letters out on a loose grid over the region; `orbit`, on a ring that turns
   * slowly round the middle; `tumble`, close by, each letter spun about half a turn; `flip`, the whole block turns
   * edge-on and back as one, the next line on its other side.
   */
  scatter: Scatter;
  /** How far the letters go from their rows, 0 to 1: 1 is the whole region, a little is letters just slipping out of line. */
  spread: number;
  /** How the rows sit: flush left, centred, or each row stepped to the right of the one above (a diagonal). */
  rows: Align;
  /** Seconds the letters take to fly from the scatter into their rows (and the old ones out). */
  flight: number;
  /** Land the line on the beat nearest its start, when the song has beats. */
  beatLock: boolean;
  /** Thin lines joining each letter to the next while they are scattered. */
  hairlines: boolean;
  /** The letters snap into tidy rows; off, they never do: they stay scattered in reading order, joined by the hairlines. */
  assemble: boolean;
  /** Seconds added to the time a line stays whole after it is sung. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 220,
  font: 'Oswald',
  weight: 500,
  caps: true,
  scatter: 'grid',
  spread: 1,
  rows: 'left',
  flight: 0.22,
  beatLock: true,
  hairlines: true,
  assemble: true,
  hold: 0,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is checked in plan.ts (`trusted`), which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
