// shape-wipe's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The shapes that sweep a line on and off. */
export const SHAPES = ['blob', 'circles', 'brush', 'clouds', 'rays', 'scratch'] as const;
export type ShapeKind = (typeof SHAPES)[number];
/** Where a blob grows from. */
export const ORIGINS = ['centre', 'corner'] as const;
/** When a wipe also swaps the picture's palette. */
export const SWAPS = ['lines', 'sections', 'marked', 'off'] as const;

export type Options = {
  /** The shape: `blob` (grows and opens into a ring), `circles` (discs roll in and part), `brush` (thick strokes sweep across), `clouds` (lumpy banks close and part), `rays` (wedges open from a point), `scratch` (four slashes). */
  shape: (typeof SHAPES)[number];
  /** The shape's colour; empty takes the video's accent colour, else the look's own coral. */
  colour: string;
  /** A thin rim round the shape; empty takes the video's hero colour when it differs from the shape, else a warm yellow; 'none' for no rim. */
  rim: string;
  /** Where a blob grows from: the middle of the region or one of its corners. */
  origin: (typeof ORIGINS)[number];
  /** The longest a wipe takes, s (a fast line gets a shorter one). */
  wipe: number;
  /** Circles only: one disc stays behind a short line as the shape's last pose, the words sitting on it. */
  rest: boolean;
  /** The palette swap under the shape: when it happens, the least seconds between two, and whether it may turn the picture light or dark. */
  swap: { when: (typeof SWAPS)[number]; gap: number; tone: boolean };
  /** The words' size, as a part of the region's shorter side. A long line or a small region makes them smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** The words' colour on a light picture and on a dark one (or on the resting disc). */
  ink: { light: string; dark: string };
  /** Seconds added to the least time a line stays after it is sung when no next line comes. */
  hold: number;
};

export const DEFAULTS: Options = {
  shape: 'blob',
  colour: '',
  rim: '',
  origin: 'centre',
  wipe: 0.5,
  rest: false,
  swap: { when: 'lines', gap: 1.5, tone: true },
  size: 0.1,
  font: 'Fredoka',
  weight: 600,
  caps: false,
  ink: { light: '#fff8e7', dark: '#16130f' },
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`swap` and `ink` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in timing.ts, which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
