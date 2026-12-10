// behind-subject's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Where the style is drawn: behind the picture's cut-out subject (the subject overlaps the giant word), or in front of it. */
export const DEPTHS = ['behind', 'in front'] as const;
/**
 * Where the small words sit round the subject: `side` (above and below the giant word, on the free side of the subject),
 * `split` (the words before the giant word on the other side of the subject, those after it on the free side) or `stack`
 * (centred above and below the part of the giant word the subject leaves clear), or `edge` (one word across the subject: the
 * other words in one small row at the bottom of the free side, at the smallest size that reads).
 */
export const PLACES = ['side', 'split', 'stack', 'edge'] as const;
/**
 * How the giant word comes in: `slide` (from the region's edge on the free side, turning a little as it comes), `tower`
 * (it rises from the bottom turned on its side, reading upward, and turns flat as it settles), `fade`, `blur` (it sharpens
 * out of a sideways streak) or `cut`.
 */
export const ENTERS = ['slide', 'tower', 'fade', 'blur', 'cut'] as const;
/** How a block leaves when nothing comes straight after it: it slides off on the free side, or it is cut. */
export const EXITS = ['slide', 'cut'] as const;

export type Depth = (typeof DEPTHS)[number];
export type Place = (typeof PLACES)[number];
export type Enter = (typeof ENTERS)[number];
export type Exit = (typeof EXITS)[number];

export type Options = {
  /** `behind` the subject (the video draws the subject over the words) or `in front` of it. */
  depth: Depth;
  /**
   * Where the subject is, as a box in fractions of the frame, `x0, y0, x1, y1` (the central third by default), or `none`
   * (no box to dodge: the giant word centred, small rows round it, the look for in front). The style cannot see the picture:
   * the giant word is set to cross this box and the small words to stay out of it.
   */
  subject: string;
  /** The largest share of the giant word's width the subject's box may cover (0 to 0.33). */
  cover: number;
  /** The giant word: its face, its colour, its largest size (a share of the region's shorter side). */
  giant: { font: string; weight: number; colour: string; size: number };
  /** The small words: their face and their size beside the giant word's (never below a size that reads). */
  small: { font: string; weight: number; ratio: number };
  /** Capital letters. */
  caps: boolean;
  /** `side`, `split`, `stack` or `edge`. */
  place: Place;
  /** `slide`, `tower`, `fade`, `blur` or `cut`. */
  enter: Enter;
  /** Seconds the giant word's entrance takes (shorter when the song is fast). */
  time: number;
  /** `slide` or `cut`. */
  exit: Exit;
  /** How far a block drifts up while it holds, as a share of the region's height (0 is still). */
  drift: number;
  /** A faint, even larger copy of the key word behind everything: whether it shows, its size beside the giant word's, its strength. */
  ghost: { show: boolean; size: number; strength: number };
  /** Seconds added to how long a block holds when nothing comes after it. */
  hold: number;
};

export const DEFAULTS: Options = {
  depth: 'behind',
  subject: '0.333, 0, 0.667, 1',
  cover: 0.3,
  giant: { font: 'Anton', weight: 400, colour: '', size: 0.45 },
  small: { font: 'Barlow Condensed', weight: 600, ratio: 0.26 },
  caps: true,
  place: 'side',
  enter: 'slide',
  time: 0.35,
  exit: 'slide',
  drift: 0.015,
  ghost: { show: false, size: 1.6, strength: 0.12 },
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`giant`, `small` and `ghost` merge field by field). It
 * only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
