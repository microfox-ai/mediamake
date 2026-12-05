// glitch-cut's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a word or line comes together, and how it goes: the four glitch kinds the plan can draw. */
export const GLITCH_KINDS = ['sliver', 'slice', 'blocks', 'bars'] as const;
export type GlitchKind = (typeof GLITCH_KINDS)[number];
/** How it leaves: the same four as the way in (squash is sliver run backwards, debris is blocks), or a plain cut. */
export const EXIT_KINDS = ['squash', 'slice', 'debris', 'bars', 'cut'] as const;
export type ExitKind = (typeof EXIT_KINDS)[number];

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
  /** What shows at once: one `word` a screen, or the whole `line` (wrapped into rows). */
  show: 'word' | 'line';
  /** Stretches the letters taller (above 1) or squashes them (below 1). */
  stretch: number;
  /** The way in: `glitch` is the kind, `time` the seconds it takes. */
  enter: { glitch: GlitchKind; time: number };
  /** The way out, after the word is sung: `glitch` is the kind, `time` the seconds it takes. */
  exit: { glitch: ExitKind; time: number };
  /** How far the red and cyan copies split from the word, as a share of the size (0 for none). */
  rgb: number;
  /** How much the clean word shakes while it holds, 0 for none, 1 as the reference. */
  jitter: number;
  /** How much longer and stronger the glitch of a hero word (a `<b>` mark in the line) is; 1 for the same as any word. */
  hero: number;
  /** A colour for each word: `none` is the video's word colour, `cycle` takes the colours of `palette` in turn. */
  tint: 'none' | 'cycle';
  /** The colours `tint: cycle` goes through. */
  palette: string[];
  /** Soft glow around the letters, 0 to 1. */
  glow: number;
  /** Fine horizontal scan lines over the letters. */
  scanlines: boolean;
  /** An outlined copy of the word behind it, offset. */
  echo: boolean;
  /** Seconds the glitch is held back from the start of a word (for a song whose times run early). */
  lead: number;
  /** A text that changes every pattern of glitches without changing the look. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 128,
  font: 'Montserrat',
  weight: 800,
  tracking: 0.01,
  caps: true,
  show: 'word',
  stretch: 1,
  enter: { glitch: 'sliver', time: 0.22 },
  exit: { glitch: 'squash', time: 0.3 },
  rgb: 0.45,
  jitter: 1,
  hero: 1.6,
  tint: 'none',
  palette: ['#ffffff', '#ffd400', '#ff2a3a', '#19e6ff', '#6dff5a', '#ff4fd8'],
  glow: 0,
  scanlines: false,
  echo: false,
  lead: 0,
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`enter` and `exit` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to
 * the default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
