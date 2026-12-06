// label-strips's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a small label strip is drawn. None of them is a filled panel behind words: a knockout is the type cut out of the strip. */
export const STRIPS = ['outline', 'rules', 'ticks', 'knockout'] as const;
/** The ends of a strip: rough torn ends, straight ends, or a piece of tape across one end. */
export const EDGES = ['torn', 'clean', 'tape'] as const;
/** The big word below the strips: cut out of a solid label, set in the strip colour, or none. */
export const BIGS = ['knockout', 'plain', 'off'] as const;
/** Where the strips sit: staggered with a slight tilt, stacked on the left edge, or centred. */
export const ALIGNS = ['stagger', 'left', 'center'] as const;

export type StripKind = (typeof STRIPS)[number];
export type EdgeKind = (typeof EDGES)[number];
export type BigKind = (typeof BIGS)[number];
export type AlignKind = (typeof ALIGNS)[number];

export type Options = {
  /** The strips' words, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** The big word's size as a multiple of the strips' words (it is made smaller when it does not fit). */
  bigScale: number;
  /** The strips' Google font, by its family name. */
  font: string;
  /** The strips' font weight. */
  weight: number;
  /** The big word's Google font. */
  bigFont: string;
  /** The big word's font weight. */
  bigWeight: number;
  /** Capital letters. */
  caps: boolean;
  /** How a strip is drawn: an `outline`, a `rules` line above and below, corner `ticks`, or a `knockout` (the words cut out of a solid strip). */
  strip: StripKind;
  /** A strip's ends: `torn`, `clean` or `tape` (a translucent piece of tape across one end). */
  edge: EdgeKind;
  /** The line's key word as a big label below the strips: `knockout`, `plain` (in the strip colour) or `off`. */
  big: BigKind;
  /** The strips' colour; empty takes the video's accent colour, else the style's own red. */
  colour: string;
  /** Strips take turns in the strip colour and the words' colour. */
  mix: boolean;
  /** Each line flips in place over the one before (a quick squash), its strips taking turns cut out and outlined. */
  flip: boolean;
  /** `stagger` (each strip set off a little and tilted), `left` or `center`. */
  align: AlignKind;
  /** The most a strip is tilted, in degrees. */
  tilt: number;
  /** How far a strip jitters while it holds, px (0 is still). */
  jitter: number;
  /** Speed of the slides, wipes and tears: 2 is twice as quick. */
  speed: number;
  /** Seconds added to the least time a line stands whole before it is torn away. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 76,
  bigScale: 2.4,
  font: 'Oswald',
  weight: 600,
  bigFont: 'Anton',
  bigWeight: 400,
  caps: true,
  strip: 'knockout',
  edge: 'torn',
  big: 'knockout',
  colour: '',
  mix: true,
  flip: false,
  align: 'stagger',
  tilt: 2.5,
  jitter: 1.5,
  speed: 1,
  hold: 0,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is checked in plan.ts (resolve), which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
