// weight-wave's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Unit = 'line' | 'word';
export type WaveMode = 'sung' | 'travel' | 'swell';
export type WaveAxis = 'weight' | 'width' | 'both';
export type Enter = 'cut' | 'swell';

export type Options = {
  /** The largest the letters get, px, in a region 960 px wide (it scales with the region). The words fill the width up to it. */
  size: number;
  /** A Google font with a weight axis, by its family name. */
  font: string;
  /** Capital letters. */
  caps: boolean;
  /** `line`: the whole line at once, in stacked rows. `word`: one word at a time, each held until the next. */
  unit: Unit;
  /** The thin and the bold end of the wave (font weights). */
  weight: { thin: number; bold: number };
  wave: {
    /** `travel`: the bold crest runs through the letters at a steady speed for as long as the line shows, the word being sung a little heavier. `sung`: the crest sits on the word being sung (a karaoke-like look). `swell`: the whole line swells to bold and back. */
    mode: WaveMode;
    /** What the wave changes: the letters' `weight`, their `width` (bold wide letters, the row's width kept), or `both` (thin letters stretched wide). */
    axis: WaveAxis;
    /** How many letters the crest spans. */
    width: number;
    /** Letters a second the crest runs (travel, and in sung after the last word). */
    speed: number;
    /** Seconds between two swells, when not on the beat. */
    period: number;
    /** A crest (travel) or a swell on the song's beats, when it has them. */
    onBeat: boolean;
    /** Beats between two crests or swells. */
    beats: number;
    /** Degrees the letters lean at the crest (drawn as a skew, not a font's slant axis). */
    slant: number;
    /** How much wider a letter at the crest gets (axis width; drawn as a horizontal stretch, not a font's width axis). */
    stretch: number;
    /** How big the line is when thin, in swell (1: the same size). */
    shrink: number;
  };
  /** Stripes inside the letters: a fill of the letters themselves. */
  stripes: { on: boolean; a: string; b: string; size: number };
  /** `cut`: a line is there at once. `swell`: it swells in from thin and small. */
  enter: Enter;
  /** Seconds added to the time a line stays whole after it is sung. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 240,
  font: 'Archivo',
  caps: true,
  unit: 'line',
  weight: { thin: 300, bold: 900 },
  wave: {
    mode: 'travel',
    axis: 'weight',
    width: 3,
    speed: 9,
    period: 2.5,
    onBeat: false,
    beats: 2,
    slant: 0,
    stretch: 1.2,
    shrink: 0.8,
  },
  stripes: { on: false, a: '#ff5a1f', b: '#9b6bff', size: 0.14 },
  enter: 'cut',
  hold: 0,
};

/**
 * The defaults with a score's options over them, one level deep (`weight`, `wave` and `stripes` merge field by
 * field). It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts
 * (`trusted`), which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options =>
  mergeOptions(DEFAULTS, options);
