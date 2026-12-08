// outline-fill's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The fonts the style offers: a heavy italic grotesque (the default) and one upright heavy grotesque. */
export const FONTS = ['Barlow', 'Archivo'] as const;
/** How each font is drawn: Barlow in its black italic, Archivo in its black upright. */
export const FONT_STYLE: Record<(typeof FONTS)[number], { weight: number; italic: boolean }> = {
  Barlow: { weight: 900, italic: true },
  Archivo: { weight: 900, italic: false },
};

export type Options = {
  /** 'Barlow' (black italic) or 'Archivo' (black upright). */
  font: string;
  /** Every word fills to solid as it is sung (true); false: words stay hollow and only a marked word fills. */
  fill: boolean;
  /** The outline's width as a share of the letters' size (kept between 0.02 and 0.1, and never under 2 px). */
  stroke: number;
  /** The words' size as a share of the region's shorter side. A long word or a small region makes them smaller. */
  size: number;
  /** Words in capitals. */
  caps: boolean;
  /** The marked word's colour; empty for the video's hero colour (or the style's own lime). */
  colour: string;
  /** Seconds added to the time the last words of a line stay, when the song leaves room. */
  hold: number;
};

export const DEFAULTS: Options = {
  font: 'Barlow',
  fill: true,
  stroke: 0.045,
  size: 0.17,
  caps: true,
  colour: '',
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * font or one out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
