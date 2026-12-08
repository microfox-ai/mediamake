// panel-grid's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const PALETTES = ['bebop', 'signal'] as const;
export const TAG_FONTS = ['Space Mono', 'Archivo Narrow'] as const;
export const WASHES = ['negative', 'positive'] as const;
/** The title's face: a heavy sans, always. */
export const TITLE_FONT = 'Archivo Black';

export type Options = {
  /** The most panels a block of words holds (2 to 6). A long line splits into blocks of about this many. */
  panels: number;
  /** The panels' colours: `bebop` (blue, red, yellow, purple, orange, teal) or `signal` (red, off-white, grey). */
  palette: (typeof PALETTES)[number];
  /**
   * How the picture maps onto a panel's two shades: `negative` (its darks take the bright shade and its lights the deep
   * one, so a dark cover gives vivid panels with the lit subject as a dark silhouette) or `positive` (as it is: lights
   * bright, darks deep, for a light cover).
   */
  wash: (typeof WASHES)[number];
  /** The small label words: their face and their size as a share of the region's shorter side. */
  tag: { font: (typeof TAG_FONTS)[number]; size: number };
  /** The title (the line's marked word): at most this many times the tags' size (it is sized to its band). */
  title: { scale: number };
  /** The gutter between panels, as a share of the region's shorter side; the picture shows plain in it. */
  gap: number;
  /** Take the video's colours: its accent for the first panel colour, its hero colour for the title. */
  videoColours: boolean;
  /** Seconds a block stays after it is read, unless the next block comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  panels: 4,
  palette: 'bebop',
  wash: 'negative',
  tag: { font: 'Space Mono', size: 0.05 },
  title: { scale: 3.6 },
  gap: 0.018,
  videoColours: true,
  hold: 0.3,
};

/**
 * The defaults with a score's options over them, one level deep (`tag` and `title` merge field by field). It only merges:
 * a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
