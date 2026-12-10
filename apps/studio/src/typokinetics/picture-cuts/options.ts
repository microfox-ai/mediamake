// picture-cuts' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const CASES = ['lower', 'upper', 'as-written'] as const;
export const PLACES = ['centre', 'low'] as const;
export const ENTERS = ['pop', 'fade'] as const;
export const LOOKS = ['mixed', 'mono', 'warm'] as const;

export type Options = {
  /** The words' size as a share of the region's shorter side. A long word makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** `lower` case, `upper` case, or `as-written`. */
  case: (typeof CASES)[number];
  /** The words' colour; empty for the video's word colour (white without one). */
  colour: string;
  /** Where a word sits in the region: `centre`, or `low` (in its lower part). */
  place: (typeof PLACES)[number];
  /** How a word comes in on its cut: `pop` (a small scale settle) or `fade`, over `time` seconds (2 to 4 frames). */
  enter: { kind: (typeof ENTERS)[number]; time: number };
  /** Seconds a line's last word stays after the line is sung, unless the next word comes first. */
  hold: number;
  /** A hero word (a `<b>` mark): `scale` times bigger, in `colour` (the video's accent colour wins), in capitals when `caps`. */
  hero: { scale: number; colour: string; caps: boolean };
  /**
   * What the video does to the picture on each cut: `crop` re-frames it, `zoom` pushes in through each shot, `grade`
   * gives each shot its own colour look (from `looks`), `flash` lights it for a moment at the cut (`strength`). `keep` is
   * the part of the frame that every framing keeps whole (in frame fractions, 0 to 1): the picture's subject. A re-frame
   * or a push never takes any of it out of frame; with a small box the tightest framings close in on it.
   */
  shot: {
    crop: boolean;
    zoom: boolean;
    grade: boolean;
    flash: boolean;
    strength: number;
    looks: (typeof LOOKS)[number];
    keep: { x0: number; y0: number; x1: number; y1: number };
  };
};

export const DEFAULTS: Options = {
  size: 0.12,
  font: 'Mulish',
  weight: 800,
  tracking: 0,
  case: 'lower',
  colour: '',
  place: 'centre',
  enter: { kind: 'pop', time: 0.1 },
  hold: 0.5,
  hero: { scale: 1.5, colour: '#ffd23f', caps: true },
  shot: { crop: true, zoom: false, grade: true, flash: false, strength: 0.45, looks: 'mixed', keep: { x0: 0.08, y0: 0.08, x1: 0.92, y1: 0.92 } },
};

/**
 * The defaults with a score's options over them, one level deep (`enter`, `hero` and `shot` merge field by field; a
 * `shot.keep` given replaces the box, and plan.ts fills a side it leaves out from the default). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (resolve), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
