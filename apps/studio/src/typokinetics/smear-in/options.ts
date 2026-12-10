// smear-in's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Which side a word slams in from: `alternate` takes the sides in turn. */
export const DIRECTIONS = ['right', 'left', 'alternate'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export type Options = {
  /** The words' size, px. A long word or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** Capital letters. */
  caps: boolean;
  /** Leans the letters over, in degrees (0 for upright). */
  slant: number;
  /** What shows at once: one `word` a screen, or the whole `line` (wrapped into rows). */
  show: 'word' | 'line';
  smear: {
    /** The side a word comes in from; it leaves the other way. */
    direction: Direction;
    /** How long the smear is, 1 as the reference (a share of the size). */
    length: number;
    /** Frames the smear takes to sharpen into the word (a short word gets less). */
    frames: number;
    /** Frames the last word of a line takes to smear away (a word followed by another is cut by it). */
    exitFrames: number;
    /** Copies of the word that make the smear. */
    copies: number;
  };
  glow: {
    /** The glow around the letters. */
    colour: string;
    /** How strong it is, 0 for none, 1 as the reference. */
    strength: number;
  };
  /** Thin light streaks through the word. */
  rays: boolean;
  /** A soft white bar flashes across the word as it arrives. */
  bar: boolean;
  /** How much the word wobbles while it holds, 0 for none, 1 as the reference. */
  wobble: number;
  /** Seconds a word stays sharp when no next word comes to replace it. */
  hold: number;
  /** The shortest time a word stays sharp after its smear-in, seconds: faster words join with their neighbours until they can be read. */
  join: number;
  /** How much longer, harder and brighter a hero word (a `<b>` mark in the line) smears; 1 for the same as any word. */
  hero: number;
  /** A hero word's colour when the video gives none. */
  heroColour: string;
  /** Words arrive on a beat that is within 0.08 s of their time. */
  beats: boolean;
};

export const DEFAULTS: Options = {
  size: 180,
  font: 'Anton',
  weight: 400,
  tracking: 0.03,
  caps: true,
  slant: 0,
  show: 'word',
  smear: { direction: 'right', length: 1, frames: 5, exitFrames: 3, copies: 8 },
  glow: { colour: '#9b4dff', strength: 1 },
  rays: true,
  bar: false,
  wobble: 1,
  hold: 0.9,
  join: 0.25,
  hero: 1.6,
  heroColour: '#ffd75e',
  beats: true,
};

/**
 * The defaults with a score's options over them, one level deep (`smear` and `glow` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back
 * to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
