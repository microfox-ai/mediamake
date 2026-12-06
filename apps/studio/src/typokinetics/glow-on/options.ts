// glow-on's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a piece's colour is chosen: one colour per word from a small palette, one fixed colour, or the artwork's. */
export const COLOUR_MODES = ['per word', 'fixed', 'from the artwork'] as const;
export type ColourMode = (typeof COLOUR_MODES)[number];
/** The style's own palettes: bright and distinct on a dark picture. */
export const PALETTES = ['bright', 'hot', 'cool'] as const;
export type PaletteName = (typeof PALETTES)[number];
/** How a piece lights up: it fades from grey to colour, it flickers on letter by letter, or it cuts to colour. */
export const ENTERS = ['fade', 'flicker', 'cut'] as const;
export type Enter = (typeof ENTERS)[number];

export type Options = {
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller or larger region scales it, a long piece makes it smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** `upper` for capitals, `lower`, or `as written`. */
  case: string;
  /** The glow's colour. */
  colour: {
    /** `per word`, `fixed` or `from the artwork`. */
    mode: string;
    /** For `fixed`: the colour; empty takes the video's accent colour, else the palette's first. */
    fixed: string;
    /** For `per word`: `bright`, `hot` or `cool`. */
    palette: string;
  };
  /** How strong the halo is: 1 as the reference clips, 0 for none. */
  glow: number;
  /** A hero word (a bold mark in the lyrics) makes its piece bigger and brighter. */
  hero: { scale: number };
  /** How a piece lights up: `fade`, `flicker` or `cut`. */
  enter: string;
  /** A blurred entry: the piece starts out of focus (and slid sideways) and snaps sharp. */
  blur: {
    on: boolean;
    /** The blur at the start, px for a piece 100 px tall. */
    px: number;
    /** How far the piece slides in sideways, px; 0 for none. */
    slide: number;
    /** Seconds the entry takes to come into focus. */
    time: number;
    /** Also blur out while it dims to grey. */
    out: boolean;
  };
  /** Seconds the piece takes to light from grey to its colour. */
  light: number;
  /** The grey stages: `in` is seconds of dim grey before it lights, `out` seconds it takes to dim back to grey (a third of it is held grey); `level` is how bright the grey is, 0 to 1. */
  dim: { in: number; out: number; level: number };
  /** Seconds a line's last piece stays after its line is sung, unless the next line comes first. */
  hold: number;
  /** How far the glowing piece trembles, px for a piece 100 px tall, in steps of a few frames. */
  wobble: number;
  /** How far a piece may be nudged left or right of the centre, as a share of the region's width; 0 keeps them centred. */
  nudge: number;
  /** LED pixel texture: the letters are drawn as a grid of dots. */
  led: { on: boolean; cell: number };
  /** A text that changes the nudges and the flicker without changing the look. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 110,
  font: 'Barlow Condensed',
  weight: 700,
  tracking: 0.05,
  case: 'upper',
  colour: { mode: 'per word', fixed: '', palette: 'bright' },
  glow: 1,
  hero: { scale: 1.2 },
  enter: 'fade',
  blur: { on: false, px: 14, slide: 0, time: 0.15, out: false },
  light: 0.12,
  dim: { in: 0.1, out: 0.16, level: 0.4 },
  hold: 0.3,
  wobble: 1.5,
  nudge: 0,
  led: { on: false, cell: 0.05 },
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`colour`, `hero`, `blur`, `dim` and `led` merge field
 * by field). It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts,
 * which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
