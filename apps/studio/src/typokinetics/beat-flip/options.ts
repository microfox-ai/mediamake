// beat-flip's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** When the picture turns between dark and light: on the beat (the calmest), on every word, or on the marked words. */
export type FlipOn = 'beats' | 'words' | 'hero';
/** How a word lands: always the stomp, or a move of its own a word (stomp, drop, rise, slide, grow). */
export type Entrance = 'fixed' | 'varied';
/** Which words get a stack of repeats: words that stay a while and marked words, every lone word with room, or none. */
export type Stack = 'held' | 'every' | 'off';

export type Options = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Words in capitals. */
  allCaps: boolean;
  /** The words' size as a part of the region's shorter side. A long word or a small region makes it smaller, never bigger. */
  size: number;
  /** When the picture turns: 'beats', 'words' or 'hero'. Never more than 3 turns in a second, whatever the song. */
  flip: FlipOn;
  /** 'fixed': every word stomps in. 'varied': each word its own landing, the same on every render. */
  entrance: Entrance;
  /** 'held': a word that stays a while, or a marked one, gets repeats above and below. 'every': every lone word with room. 'off': none. */
  stack: Stack;
  /** The landing: how big the word starts (scale), how blurred (a part of its size), and the longest it takes (seconds). */
  stomp: { scale: number; blur: number; time: number };
  /** Seconds a word stays after it is sung when nothing comes next. */
  hold: number;
  /** The words' colours: dark ink on a light picture, light paper on a dark one, and the marked word's accent. */
  ink: string;
  paper: string;
  accent: string;
};

export const DEFAULTS: Options = {
  font: 'Anton',
  weight: 400,
  allCaps: true,
  size: 0.24,
  flip: 'beats',
  entrance: 'fixed',
  stack: 'held',
  stomp: { scale: 1.35, blur: 0.09, time: 0.2 },
  hold: 0.6,
  ink: '#121212',
  paper: '#f4f2ec',
  accent: '#e3342b',
};

/**
 * The defaults with a score's options over them, one level deep (`stomp` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
