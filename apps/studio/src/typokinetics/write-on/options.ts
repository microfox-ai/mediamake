// write-on's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const PENS = ['ink', 'hairline', 'brush', 'neon', 'marker'] as const;
export const UNITS = ['line', 'word', 'stack'] as const;
export const EXITS = ['unwrite', 'erase', 'fade', 'flash', 'cut'] as const;
export const UNDERLINES = ['hero', 'line', 'none'] as const;
export const SUSTAINS = ['hold', 'glow', 'cycle'] as const;

export type Pen = (typeof PENS)[number];
export type Unit = (typeof UNITS)[number];
export type ExitStyle = (typeof EXITS)[number];
export type Underline = (typeof UNDERLINES)[number];
export type Sustain = (typeof SUSTAINS)[number];

export type Options = {
  /** The pen: ink (a script pen), hairline (a thin signature line), brush, neon (a tube of light), marker (a thick round line). */
  pen: Pen;
  /** A Google font by its family name; empty for the pen's own script. */
  font: string;
  /**
   * The words' size: px in a region 1600 wide and 900 high (a 1920 × 1080 frame less its margins). It grows and
   * shrinks with the region; a long line wraps onto more rows, and gets smaller only when the rows no longer fit.
   */
  size: number;
  /** What is written on a screen: a line, one word at a time, or lines piling up in a block until the singing stops. */
  unit: Unit;
  /** A bright pen tip riding the front of the writing. */
  glint: boolean;
  /** How a screen leaves: written backwards, erased from its first letter, faded, flashed in the accent colour, or cut. */
  exit: { style: ExitStyle; seconds: number };
  /** Seconds a written line stays whole before it leaves (a little more for a long line), unless the next comes first. */
  hold: number;
  /** A swash drawn under the hero word (a <b> mark), under every line, or never. */
  underline: Underline;
  /** While it holds: still, a soft glow that breathes, or its colour cycling. */
  sustain: Sustain;
  /** The whole line shows faintly before it is written over (like an unlit neon tube). */
  ghost: boolean;
  /** The line slides left a little as it is written, as if the paper moves under the pen. */
  drift: boolean;
  /** Seconds the pen takes a letter: at least `min` (fast singing), at most `max` (a long held word). */
  pace: { min: number; max: number };
};

export const DEFAULTS: Options = {
  pen: 'ink',
  font: '',
  size: 190,
  unit: 'line',
  glint: true,
  exit: { style: 'unwrite', seconds: 0.45 },
  hold: 1,
  underline: 'hero',
  sustain: 'hold',
  ghost: false,
  drift: false,
  pace: { min: 0.035, max: 0.24 },
};

/** Each pen's script, weight, and how thick the pen draws (a stroke added round the letters, as a share of the size). */
export const PEN_LOOK: Record<Pen, { font: string; weight: number; stroke: number }> = {
  ink: { font: 'Yellowtail', weight: 400, stroke: 0 },
  hairline: { font: 'Sacramento', weight: 400, stroke: 0 },
  brush: { font: 'Kaushan Script', weight: 400, stroke: 0 },
  neon: { font: 'Sacramento', weight: 400, stroke: 0.022 },
  marker: { font: 'Sacramento', weight: 400, stroke: 0.05 },
};

/**
 * The defaults with a score's options over them, one level deep (`exit` and `pace` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`checked`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
