// hero-lockup's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a lockup's hero word is picked: the line's marked word first, or always the longest word. */
export const PICKS = ['marks', 'longest'] as const;
/**
 * What one lockup holds: a phrase (1 to 5 words round one hero); `apart`, the hero alone and the small words between
 * heroes on cards of their own; or `word`, a word a card (the hero huge, the others tiny).
 */
export const SPLITS = ['phrase', 'apart', 'word'] as const;
/** Where the small words sit: tucked above-left and below-right of the hero, beside it, or in centred rows above and below. */
export const PLACES = ['tuck', 'beside', 'stack'] as const;
/** How one lockup gives way to the next: a sideways whip with a direction blur, a colour shape that covers and uncovers, or a cut. */
export const HANDOVERS = ['whip', 'wipe', 'cut'] as const;

export type Pick = (typeof PICKS)[number];
export type Split = (typeof SPLITS)[number];
export type Place = (typeof PLACES)[number];
export type Handover = (typeof HANDOVERS)[number];

export type Face = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** The italic of the font. */
  italic: boolean;
};

export type Options = {
  /** The hero word's face, its colour and glow. */
  hero: Face & {
    /** The hero's colour; empty takes the video's hero colour, else the style's own. */
    colour: string;
    /** A soft glow round the hero in its colour. */
    glow: boolean;
  };
  /** The small words' face, their size beside the hero and how strongly they show. */
  filler: Face & {
    /** The small words' size as a share of the hero's (never below 0.25, and never below a size that reads). */
    ratio: number;
    /** How strongly the small words show, 0.4 to 1. */
    opacity: number;
  };
  /** The hero's largest size, as a share of the region's shorter side. A long hero word is made smaller to fit. */
  size: number;
  /** Capital letters. */
  caps: boolean;
  /** How the hero is picked: `marks` (the marked word, else the longest) or `longest`. */
  pick: Pick;
  /** `phrase` (1 to 5 words a lockup), `apart` (the hero alone, the small words on their own cards) or `word` (a word a card). */
  split: Split;
  /** Where the small words sit: `tuck`, `beside` or `stack`. */
  place: Place;
  /** `whip`, `wipe` or `cut`. */
  handover: Handover;
  /** Seconds the handover pass takes (it takes the old lockup off and brings the new one in the same move). */
  pass: number;
  /** How much a lockup grows while it holds, as a share of its size (0 is still). */
  push: number;
  /** The wipe's colour shape; empty takes the video's accent colour, else the hero's colour. */
  shape: string;
  /** Seconds added to the least time a lockup holds when no lockup comes after it. */
  hold: number;
};

export const DEFAULTS: Options = {
  hero: { font: 'Lilita One', weight: 400, italic: false, colour: '', glow: false },
  filler: { font: 'Barlow Condensed', weight: 600, italic: false, ratio: 0.32, opacity: 1 },
  size: 0.36,
  caps: true,
  pick: 'marks',
  split: 'phrase',
  place: 'tuck',
  handover: 'whip',
  pass: 0.16,
  push: 0.04,
  shape: '',
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`hero` and `filler` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
