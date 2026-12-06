// shape-wipe's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The shapes that sweep a line on and off. */
export const SHAPES = ['blob', 'circles', 'brush', 'clouds', 'rays', 'scratch'] as const;
export type ShapeKind = (typeof SHAPES)[number];
/** Where a blob grows from. */
export const ORIGINS = ['centre', 'corner'] as const;
/** When a wipe also eases the picture to a new palette (a hue step, a little more saturation). */
export const SWAPS = ['lines', 'sections', 'marked', 'off'] as const;
/** When a wipe also turns the picture light or dark (a hard change, under the shape's full cover). */
export const TONES = ['sections', 'lines', 'never'] as const;

export type Options = {
  /** The shape: `blob` (grows and opens into a ring), `circles` (discs roll in and part), `brush` (thick strokes sweep across), `clouds` (lumpy banks close and part), `rays` (wedges open from a point), `scratch` (four slashes). */
  shape: (typeof SHAPES)[number];
  /** The shape's colour; empty takes the video's accent colour, else the look's own coral. */
  colour: string;
  /**
   * A thin rim round the shape; empty is a warm yellow, 'none' for no rim. Where the shape's colour would vanish on the
   * picture it passes over (a white shape on a light picture, a black one on a dark), it gets a rim that shows on it
   * whatever this says.
   */
  rim: string;
  /** Where a blob grows from: the middle of the region or one of its corners. */
  origin: (typeof ORIGINS)[number];
  /** The longest a wipe takes, s (a fast line gets a shorter one). */
  wipe: number;
  /** Circles only: one disc stays behind a short line as the shape's last pose, the words sitting on it. */
  rest: boolean;
  /**
   * The palette under the shape: when a wipe eases the picture to a new palette (`when`), the least seconds between two
   * (`gap`), and when a wipe also turns the picture light or dark (`tone`: where a section starts, with every palette,
   * or never). `tone: true` reads as 'sections' and `false` as 'never'.
   */
  swap: { when: (typeof SWAPS)[number]; gap: number; tone: (typeof TONES)[number] };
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
  wipe: 0.6,
  rest: false,
  swap: { when: 'lines', gap: 1, tone: 'sections' },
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
