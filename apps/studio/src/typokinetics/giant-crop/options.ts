// giant-crop's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** What the giant layer shows of each unit: its key `word`, the word spelled a `letter` at a time (on slow units), or the whole `phrase`. */
export const UNITS = ['word', 'letter', 'phrase'] as const;
/** How the next giant word takes over: it `push`es the old one off, or cuts in with a `flash`. */
export const HANDOVERS = ['push', 'flash'] as const;
/** Which way the giant words travel along their length: `left` against the reading, as a ticker (a turned layer, reading upwards, then travels down), or `right`. */
export const DIRECTIONS = ['left', 'right'] as const;
/** Where a giant word rests: filling its band, cropped at the sides (`fill`), or smaller with one end cut off at a `corner`. */
export const PLACES = ['fill', 'corner'] as const;
/** Where the small readable copy sits: under the giant band or over it. */
export const COPY_PLACES = ['bottom', 'top'] as const;

export type Options = {
  /** What the giant layer shows of each unit. */
  unit: (typeof UNITS)[number];
  /** How the next giant word takes over. */
  handover: (typeof HANDOVERS)[number];
  /** Which way the giant words travel. */
  direction: (typeof DIRECTIONS)[number];
  /** The giant layer turned 90 degrees, reading upwards; the small copy stays upright. */
  rotation: boolean;
  /** With the flash handover, a short blink to empty before each new giant word (at most 3 changes a second). */
  strobe: boolean;
  /** Fading sliced copies of the giant word trailing behind it. */
  echo: boolean;
  /** The giant words in capitals. */
  caps: boolean;
  /** The giant layer's Google font, by its family name: a heavy condensed one suits it. */
  font: string;
  giant: {
    /** The giant letters' cap height as a share of their band's height (across a turned layer: its width); above 1 the band's edges crop them. */
    size: number;
    /** Where a giant word rests. */
    place: (typeof PLACES)[number];
    /** The giant layer's colour; empty for the video's accent colour, else the style's red. */
    colour: string;
    /** How solid the giant layer is, 0 to 1. */
    opacity: number;
  };
  copy: {
    /** The small readable copy's size as a share of the region's shorter side (never under 0.045). */
    size: number;
    /** Where the small copy sits. */
    place: (typeof COPY_PLACES)[number];
    /** Its Google font. */
    font: string;
    /** Its font's weight. */
    weight: number;
    /** Its colour; empty for the video's word colour. */
    colour: string;
  };
  /** Seconds a push takes at most (a fast song makes it shorter). */
  push: number;
  /** How fast a resting giant word drifts on, a share of its band's length a second. */
  drift: number;
  /** Seconds the last unit of a stretch of singing stays after it is sung and read. */
  hold: number;
};

export const DEFAULTS: Options = {
  unit: 'word',
  handover: 'push',
  direction: 'left',
  rotation: false,
  strobe: false,
  echo: false,
  caps: true,
  font: 'Anton',
  giant: { size: 1.05, place: 'fill', colour: '', opacity: 1 },
  copy: { size: 0.06, place: 'bottom', font: 'Inter', weight: 600, colour: '' },
  push: 0.15,
  drift: 0.05,
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`giant` and `copy` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
