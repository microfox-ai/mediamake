// colour-cycle's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How the colour moves while a line holds: hard steps through the palette, or a smooth pulse between its colours. */
export const MODES = ['steps', 'pulse'] as const;
/** What a step is timed to: the clock (a steady speed), or the song's beats (when they are about 0.6 s apart or less). */
export const STEP_ON = ['time', 'beat'] as const;
/** What picks a line's palette and its first colour: the line's own text, or its section's label. */
export const PER = ['line', 'section'] as const;
export const CASES = ['upper', 'lower', 'as written'] as const;
/** How a line arrives: it fades up, or coloured outlines offset from the letters converge into the solid word. */
export const ENTERS = ['fade', 'ghosts'] as const;
/** How a line leaves once it has been read: a cut, a fade, or the outlines splitting off again. */
export const EXITS = ['cut', 'fade', 'ghosts'] as const;
/** Which way a line slides while it fades up. */
export const SLIDES = ['left', 'up', 'none'] as const;

export type Options = {
  /** The biggest row's size, px, in a region 960 wide; rows are fitted to the width, so a long line is smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** `upper` for capitals, `lower`, or `as written`. */
  case: string;
  /** `mixed` (a palette of its own for each line), a named palette, or `video` (the video's own colours). */
  palette: string;
  /** What picks the palette: each line, or its section. */
  per: string;
  /** `steps` (hard changes) or `pulse` (a smooth blend between the palette's colours). */
  mode: string;
  /** Steps: the seconds between two colours (0 holds one colour a line; under about 0.34 a whole line flickers), and what they are timed to. */
  step: { seconds: number; on: string };
  /** Pulse: seconds for the colour to go once through the palette. */
  pulse: { seconds: number };
  /** A halo in the line's colour around the letters (in a pulse it breathes with the colour). */
  glow: { on: boolean; strength: number };
  /** How a line arrives, and the seconds it takes. */
  enter: string;
  enterTime: number;
  /** Which way it slides in, slightly, while it fades up. */
  slide: string;
  /** How a line leaves, and the seconds it takes (after it has been read; the next line cuts it short). */
  exit: string;
  exitTime: number;
  /** Seconds a line stays after it has been sung and read, unless the next line comes first. */
  hold: number;
  /** A text that changes which palette each line gets, without changing the look. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 250,
  font: 'Barlow Condensed',
  weight: 800,
  case: 'upper',
  palette: 'mixed',
  per: 'line',
  mode: 'steps',
  step: { seconds: 0.5, on: 'time' },
  pulse: { seconds: 1.2 },
  glow: { on: false, strength: 1 },
  enter: 'fade',
  enterTime: 0.18,
  slide: 'left',
  exit: 'cut',
  exitTime: 0.3,
  hold: 0.2,
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`step`, `pulse` and `glow` merge field by field). It
 * only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls
 * back to the default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
