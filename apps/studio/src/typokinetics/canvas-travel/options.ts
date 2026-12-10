// canvas-travel's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * Where each next line is set on the canvas: `scatter`, beside the line before in a direction picked from the lines'
 * text; `column`, below the line before, like a poster read downwards; `spiral`, turning a quarter each line.
 */
export const LAYOUTS = ['scatter', 'column', 'spiral'] as const;
/**
 * What the camera does between lines: `rotate`, lines at many angles and sizes, the camera turning, gliding and zooming
 * to each; `pan`, every line level and of one size, the camera sliding across; `zoom`, every line level, sizes far
 * apart, the camera zooming in and out between them.
 */
export const MOVES = ['rotate', 'pan', 'zoom'] as const;
/** How a line's words come in: already on the canvas (the camera's arrival is the entrance), sliding up or flipping in as sung. */
export const ENTRANCES = ['none', 'slide', 'flip'] as const;

export type Layout = (typeof LAYOUTS)[number];
export type Move = (typeof MOVES)[number];
export type Entrance = (typeof ENTRANCES)[number];

export type Options = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** The largest the line the camera rests on gets, its row size as a share of the region's shorter side. */
  size: number;
  /** `scatter`, `column` or `spiral`. */
  layout: Layout;
  camera: {
    /** `rotate`, `pan` or `zoom`. */
    move: Move;
    /** Seconds the camera takes from one line to the next (less where the song is quicker). */
    travel: number;
    /** How much the canvas keeps turning while a line is read, 0 to 1 (1 is 1.5° and 2% bigger). */
    drift: number;
  };
  /** How strongly the earlier lines show round the line being read, 0.2 to 0.6. */
  earlier: number;
  /** How many lines show at once at most (the one being read and those before it). */
  keep: number;
  /** `none`, `slide` or `flip`. */
  words: Entrance;
  /** Giant copies of the line's key word round it, some mirrored, faint and cropped by the frame. */
  repeat: boolean;
};

export const DEFAULTS: Options = {
  font: 'Inter Tight',
  weight: 700,
  caps: false,
  size: 0.3,
  layout: 'scatter',
  camera: { move: 'rotate', travel: 0.35, drift: 1 },
  earlier: 0.4,
  keep: 6,
  words: 'none',
  repeat: false,
};

/**
 * The defaults with a score's options over them, one level deep (`camera` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
