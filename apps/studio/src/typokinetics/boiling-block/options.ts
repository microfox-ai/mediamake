// boiling-block's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How the letters are drawn: their edges, and any second layer of the letters (a shadow, outlines). */
export const TEXTURES = ['marker', 'cut paper', 'torn', 'ink smear', 'sketch'] as const;
export type Texture = (typeof TEXTURES)[number];
export const LAYOUTS = ['fill', 'line'] as const;
export const ALIGNS = ['centre', 'left'] as const;
export const ENTERS = ['scramble', 'cut'] as const;
export const EXITS = ['cut', 'scribble'] as const;

/** The font each texture draws with when `font` is 'auto'. */
export const TEXTURE_FONTS: Record<Texture, string> = {
  marker: 'Permanent Marker',
  'cut paper': 'Anton',
  torn: 'Anton',
  'ink smear': 'Anton',
  sketch: 'Anton',
};

export type Options = {
  /** The largest type, px, for a region 960 wide or more; a smaller region scales it down. */
  size: number;
  /** A Google font by its family name, or 'auto' for the texture's own (Permanent Marker, or Anton). */
  font: string;
  /** 'fill': the line stacked into rows that fill the region (a short line is one big row); 'line': one small line. */
  layout: string;
  /** The rows centred, or set flush left. */
  align: string;
  /** Every row of a stack stretched to the width of the widest, so the block is a solid column. */
  fit: boolean;
  /** The words in capitals. */
  allCaps: boolean;
  /** The letters' texture: marker, cut paper, torn, ink smear or sketch (a fill with boiling outlines over it). */
  texture: string;
  /** The boil: frames a drawing is held (2 is on twos, 3 on threes), how far the outlines move, and how much the block skews. */
  boil: { rate: number; strength: number; skew: number };
  /** How a line comes in: a scrambled drawing for a moment, or a plain cut. */
  enter: string;
  /** How a line leaves when no line replaces it: a cut, or scribbled over first. */
  exit: string;
  /** The least seconds a line stays after it is sung (a longer line stays longer, to be read). */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 240,
  font: 'auto',
  layout: 'fill',
  align: 'centre',
  fit: true,
  allCaps: true,
  texture: 'marker',
  boil: { rate: 3, strength: 1, skew: 1 },
  enter: 'scramble',
  exit: 'cut',
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`boil` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is handled in plan.ts (`trusted`), which falls back
 * to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
