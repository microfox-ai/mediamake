// particle-form's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const SHAPES = ['dot', 'spark', 'shard'] as const;
export type Shape = (typeof SHAPES)[number];
export const COUNTS = ['light', 'medium', 'heavy'] as const;
export type Count = (typeof COUNTS)[number];
export const DIRECTIONS = ['in', 'up', 'down', 'left', 'right', 'scatter'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const EXITS = ['become', 'break', 'fade'] as const;
export type Exit = (typeof EXITS)[number];

export type Options = {
  /** The words' size as a share of the region's shorter side; a long unit gets smaller, a lone held word bigger. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  particles: {
    /** What a particle is: a round `dot`, a short `spark` streak along its path, or a thin turning `shard`. */
    shape: Shape;
    /** How many particles make a word: `light`, `medium` or `heavy` (about 14, 28 or 56 a letter). */
    count: Count;
    /** The particles' colour while they fly; empty takes the video's accent colour, else the style's pale blue. */
    colour: string;
    /** How big a particle is, 1 as designed. */
    scale: number;
  };
  /**
   * The way the particles travel: `right`, `left`, `up`, `down` (in from one side, away to the other), `in` (in from all
   * round and back out), or `scatter` (from anywhere in the region and back to anywhere).
   */
  direction: Direction;
  /**
   * How a word leaves: `become` (its particles fly on and become the next word, when the next comes soon; else it
   * breaks), `break` (it breaks into particles that blow away), `fade` (it fades; only the entrance is particles).
   */
  exit: Exit;
  /** Seconds the particles take to gather into a word, at most; a fast song shortens it. */
  gather: number;
  /** A soft glow round the held word, in the particles' colour. */
  halo: boolean;
  /** A few specks drift round the held word. */
  specks: boolean;
  /** A bright point crosses a word that holds long enough: the letters near it scatter and form again. */
  sweep: boolean;
  /** Seconds a line's last word stays after the line ends, before it breaks (when no word comes sooner). */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 0.15,
  font: 'Montserrat',
  weight: 800,
  caps: true,
  particles: { shape: 'dot', count: 'medium', colour: '', scale: 1 },
  direction: 'right',
  exit: 'become',
  gather: 0.33,
  halo: true,
  specks: true,
  sweep: false,
  hold: 0.3,
};

/**
 * The defaults with a score's options over them, one level deep (`particles` merges field by field). It only merges:
 * a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which falls back
 * to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
