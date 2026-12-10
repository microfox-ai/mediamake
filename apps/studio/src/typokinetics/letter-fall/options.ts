// letter-fall's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The ways a line's words can arrive. */
export const ENTERS = ['present', 'drop'] as const;
export type Enter = (typeof ENTERS)[number];

/** gravity's range: 0.5 falls in about 1.4 times the time, 2 in about 0.7 times. */
export const GRAVITY_MIN = 0.5;
export const GRAVITY_MAX = 2;
/** bounce's range: 0 lands dead, 1 is lively. */
export const BOUNCE_MIN = 0;
export const BOUNCE_MAX = 1;

export type Options = {
  /** How fast letters fall: 1 is the default (a letter falls from the line to the floor in about 0.6 s). */
  gravity: number;
  /** How lively a letter's landing is: 0 lands dead, 1 bounces high twice before it lies still. */
  bounce: number;
  /** Fallen letters collect in a heap along the bottom; off, they fall out through the floor and nothing collects. */
  pile: boolean;
  /** Instead of dropping, a line's letters are thrown toward the viewer, growing and flying out past the edges. */
  blast: boolean;
  /** How the words arrive: 'present' (each word stands in its place as it is sung) or 'drop' (its letters drop in). */
  enter: Enter;
};

export const DEFAULTS: Options = {
  gravity: 1,
  bounce: 0.35,
  pile: true,
  blast: false,
  enter: 'present',
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (resolve), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
