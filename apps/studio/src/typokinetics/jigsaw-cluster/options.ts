// jigsaw-cluster's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const ENTERS = ['smear', 'pop', 'slam'] as const;
export const HANDOVERS = ['flash', 'fade', 'whip', 'circle'] as const;
export const HEROES = ['colour', 'outline', 'face'] as const;
export const CASES = ['all', 'hero', 'none'] as const;
export const DIRS = ['down', 'up'] as const;

export type Options = {
  /** The biggest a word may be, px. A long line or a small region makes the whole block smaller, never bigger. */
  size: number;
  /** The words' Google font, by its family name. */
  font: string;
  /** The words' weight. */
  weight: number;
  /** The hero words' Google font; empty for the words' font (a `face` hero then uses Abril Fatface). */
  heroFont: string;
  /** The hero font's weight. */
  heroWeight: number;
  /** Capitals: on every word, only on hero words, or none (the words as written). */
  caps: (typeof CASES)[number];
  /** About how many times taller the biggest word is than the smallest, 1.5 to 5. */
  contrast: number;
  /** How each word comes in at its place: a short smear from the side, a pop down from a bigger size, or a slam. */
  enter: (typeof ENTERS)[number];
  /** How a block clears as the next one starts: a flash of its words in the accent colour, a fade, a whip aside, a closing circle. */
  handover: (typeof HANDOVERS)[number];
  /** How hero words differ, besides size: their colour, outlined letters, or the hero face. */
  hero: (typeof HEROES)[number];
  /** Sideways words: `on`, `often` the share of lines that get one (0 to 1), `most` 1 or 2 a block, `dir` reading down or up. */
  rotate: { on: boolean; often: number; most: number; dir: (typeof DIRS)[number] };
  /** The block's turn: `most` degrees at most as it builds, `step` degrees more in one small step once it is whole. */
  tilt: { most: number; step: number };
  /** A soft glow round the letters, 0 to 1. */
  glow: number;
  /** A thin rule beside each sideways word. */
  rule: boolean;
  /** Seconds a block stays after its line is sung, unless the next line comes first. */
  hold: number;
  /** A word lands on a beat this many seconds from its sung time when the song has beats; 0 for never. */
  snap: number;
  /** Colours that replace the video's (empty: the video's). */
  colour: { word: string; hero: string; accent: string };
  /** Any text; another one gives other arrangements. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 220,
  font: 'Lilita One',
  weight: 400,
  heroFont: '',
  heroWeight: 400,
  caps: 'all',
  contrast: 3,
  enter: 'smear',
  handover: 'flash',
  hero: 'colour',
  rotate: { on: true, often: 0.5, most: 1, dir: 'down' },
  tilt: { most: 4, step: 1.5 },
  glow: 0,
  rule: false,
  hold: 0.6,
  snap: 0.1,
  colour: { word: '', hero: '', accent: '' },
  seed: '',
};

/** The second face a `face` hero gets when no hero font is named. */
export const FACE_HERO = 'Abril Fatface';

/**
 * The defaults with a score's options over them, one level deep (`rotate`, `tilt` and `colour` merge field by field).
 * It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`),
 * which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
