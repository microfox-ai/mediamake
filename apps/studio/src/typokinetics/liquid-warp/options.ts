// liquid-warp's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How the liquid moves the letters: a ripple both ways, long sideways smears, or a ripple with coloured edges. */
export type Look = 'ripple' | 'smear' | 'fringe';
/** When a ripple passes through a block: in the gaps between sung words, or on the song's beats. */
export type WarpOn = 'between' | 'beat';

export type Options = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Words in capitals. */
  allCaps: boolean;
  /** The largest the words get, as a part of the region's shorter side; a long line or a small region makes them smaller. */
  size: number;
  /** 'ripple', 'smear' or 'fringe'. */
  look: Look;
  /** A rippling mirror image of the block under it, like letters over water. */
  reflection: boolean;
  /**
   * The ripples that pass through a block while it holds: `on` when they come ('between' words, or on the 'beat'),
   * `strength` how far they push the letters (0 none, 1 as far as the blobs of a handover), `rest` the seconds the
   * block stays still and readable before and after each ripple.
   */
  warp: { on: WarpOn; strength: number; rest: number };
  /** The liquid's grain: `scale` is the size of its waves as a part of the letters' height; `flow` how fast it runs, letter heights a second. */
  ripple: { scale: number; flow: number };
  /** Seconds the blocks take to pool into blobs and come out again at a handover (split between the two blocks). */
  handover: number;
  /** Seconds a block takes to wobble in from blobs, and to dissolve into blobs, when no block is next to it. */
  enter: number;
  exit: number;
  /** Seconds a block stays after it is sung when nothing comes next. */
  hold: number;
  /** The two edge colours of the 'fringe' look, inner and outer. */
  edge: { inner: string; outer: string };
};

export const DEFAULTS: Options = {
  font: 'Fraunces',
  weight: 900,
  allCaps: true,
  size: 0.26,
  look: 'ripple',
  reflection: false,
  warp: { on: 'between', strength: 0.7, rest: 0.4 },
  ripple: { scale: 0.35, flow: 0.6 },
  handover: 0.3,
  enter: 0.3,
  exit: 0.35,
  hold: 0.6,
  edge: { inner: '#ffd23a', outer: '#2fd36b' },
};

/**
 * The defaults with a score's options over them, one level deep (`warp`, `ripple` and `edge` merge field by field).
 * It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls
 * back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
