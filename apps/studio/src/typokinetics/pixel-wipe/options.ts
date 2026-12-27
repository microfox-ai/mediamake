// pixel-wipe's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The order the cells of a pass go on and off in. */
export const PATTERNS = ['random', 'sweep', 'diagonal', 'centre', 'rows'] as const;
export type Pattern = (typeof PATTERNS)[number];

/** The palettes the cells take their colours from; `video` is the video's own colours (accent, hero, word). */
export const PALETTE_NAMES = ['neon', 'sunset', 'candy', 'ocean', 'fire', 'pastel', 'arcade', 'mono', 'video'] as const;
export type PaletteName = (typeof PALETTE_NAMES)[number];

export const PALETTES: Record<Exclude<PaletteName, 'video'>, string[]> = {
  neon: ['#ff2bd6', '#00e5ff', '#b6ff00', '#7a5cff', '#fff200'],
  sunset: ['#ff5e3a', '#ff9500', '#ffcc00', '#ff2d55', '#8e2de2'],
  candy: ['#ff6fb5', '#ffd166', '#7bdff2', '#b2f7ef', '#c9a7ff'],
  ocean: ['#03045e', '#0077b6', '#00b4d8', '#48cae4', '#caf0f8'],
  fire: ['#7a0c00', '#ff1e00', '#ff6a00', '#ffb300', '#ffe14d'],
  pastel: ['#ffd6e0', '#c1f0dc', '#cde7ff', '#fff3c4', '#e3d5ff'],
  arcade: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f', '#e0f8cf'],
  mono: ['#ffffff', '#cfcfcf', '#8f8f8f', '#4a4a4a'],
};

export type Options = {
  /** The word's size, px. A long word or a small region makes it smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** Capital letters. */
  caps: boolean;
  /** The palette the cells take their colours from. */
  palette: PaletteName;
  /** A palette of the person's own: hex colours with commas between them. When it has at least one colour it is used instead of `palette`. */
  colours: string;
  /** A cell's side, as a share of the word's size. */
  cell: number;
  /** The room left between two cells, as a share of a cell (0 is a solid field). */
  gap: number;
  /** The order the cells go on and off in: scattered, a sweep from one side, a diagonal, from the centre out, or row by row. */
  pattern: Pattern;
  /** How ragged the front of a sweep, a diagonal, the centre or the rows is: 0 a clean edge, 1 well scattered. */
  ragged: number;
  /** Speed of the wipes: 2 is twice as quick, 0.5 half as quick. */
  speed: number;
  /** Seconds added to the time a word stands before the cells close over it, when no word follows it. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 220,
  font: 'Montserrat',
  weight: 800,
  tracking: 0,
  caps: true,
  palette: 'neon',
  colours: '',
  cell: 0.2,
  gap: 0.1,
  pattern: 'random',
  ragged: 0.35,
  speed: 1,
  hold: 0,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
