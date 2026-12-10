// word-tunnel's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const WALLS = ['four', 'floor-ceiling'] as const;
export type Walls = (typeof WALLS)[number];

export type Options = {
  /** Rows of words on each wall, from the region's edge to the window (fewer where the region is too small for them). */
  rows: number;
  /** How deep the tunnel looks, 0.3 to 0.8: the window at its end is (1 - depth) of the region's size, never too small
   * to hold the words to read. */
  depth: number;
  /** How fast the rows drift toward the viewer, in rows a second, 0 to 1: 0 holds them still. */
  creep: number;
  /** `four` walls round the window, or only a `floor-ceiling` (a funnel above and below, for a tall or narrow region). */
  walls: Walls;
};

export const DEFAULTS: Options = {
  rows: 5,
  depth: 0.6,
  creep: 0,
  walls: 'four',
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`trusted`), which falls back to the default's behaviour and never
 * throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
