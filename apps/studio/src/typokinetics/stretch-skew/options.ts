// stretch-skew's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** What a hit does to the rows: 'mix' gives each row its own (a stretch, a squash or a shear) and now and then swaps or flips. */
export const MOVES = ['mix', 'stretch', 'shear', 'tilt', 'flip', 'swap', 'slice'] as const;
/** What hits are timed to: the song's beats (a steady step where the song has none), or a steady step. */
export const TIMINGS = ['beat', 'loop'] as const;
/** How a stack arrives: its rows pop in at different scales, or are simply there (and the first pull follows). */
export const ENTERS = ['pop', 'present'] as const;
/** How a stack leaves when nothing replaces it: it shrinks away, or is cut. */
export const EXITS = ['shrink', 'cut'] as const;
/** How the next stack replaces this one: a hard cut, or this one squashes flat as the next pops in. */
export const HANDOVERS = ['cut', 'squash'] as const;

export type Options = {
  /** The largest a row gets, px, in a region 960 wide; a smaller region scales it down. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** Rows in the stack, 2 to 8; 0 chooses by the line's word count (2 to 4, more for a long line). */
  rows: number;
  /** The share of the width a row fills at rest (the rest is room to stretch and shear into). */
  fill: number;
  /** What a hit does: 'mix', 'stretch', 'shear', 'tilt', 'flip', 'swap' or 'slice'. */
  moves: string;
  /** How far a pull goes, 1 for the usual; below 1 gentler, above 1 harder. */
  strength: number;
  /** 'beat': hits land on the song's beats (a steady step with none); 'loop': a steady step from the line's start. */
  on: string;
  /** With 'beat', a hit on every this-many-th beat (never closer than `step`). */
  beats: number;
  /** Seconds between hits (the least between two), and the step of a steady loop. */
  step: number;
  /** Seconds a hit takes, out and back. */
  hit: number;
  /** 'pop' or 'present'. */
  enter: string;
  /** 'shrink' or 'cut'. */
  exit: string;
  /** 'cut' or 'squash'. */
  handover: string;
  /** The least seconds a line stays once it is sung, before it leaves (a longer line stays longer). */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 300,
  font: 'Anton',
  weight: 400,
  caps: true,
  rows: 0,
  fill: 0.82,
  moves: 'mix',
  strength: 1,
  on: 'beat',
  beats: 1,
  step: 0.4,
  hit: 0.28,
  enter: 'pop',
  exit: 'shrink',
  handover: 'cut',
  hold: 0.5,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is handled in plan.ts (trusted), which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
