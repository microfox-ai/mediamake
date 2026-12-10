// chant-glow's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Options = {
  /** The words' size, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. Mukta covers Latin and Devanagari. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Row pitch as a multiple of the size (Devanagari's marks above and below need room). */
  leading: number;
  /** A word's opacity before it is sung (and after the screen eases back), 0 to 1. */
  rest: number;
  /** Seconds a word takes to light from `rest` to full as it is sung. */
  fade: number;
  /**
   * When a screen (a line) shows. `lead`: seconds it stands at rest before its first word. `hold`: seconds it stays
   * after its line ends, unless the next line comes first. `fadeIn`, `fadeOut`: seconds it takes to come up to rest
   * and to go, when it comes out of or goes into a gap. `swap`: seconds the old line takes to go and the new one to
   * come when one line replaces another; a line that is the same as the one before takes over with a cut, unseen.
   */
  screen: { lead: number; hold: number; fadeIn: number; fadeOut: number; swap: number };
  /** After its last word, the lit screen stays lit `after` seconds, then eases back to rest over `time` seconds. */
  dim: { after: number; time: number };
  /** The warm glow on a lit word (`lit`), the swell as it is sung (`swell`), both 0 to 1, and its radius, px. */
  glow: { lit: number; swell: number; radius: number };
  /**
   * The dust a word condenses from as it is sung. `on`: whether there is any. `sweep`: seconds it takes to sweep
   * across a word, left to right. `settle`: seconds a grain takes to fall into its letter. `haze`: how far the heat
   * haze pushes the grains, px (0 for none), and `blur` its sideways blur, px. `grain`: grain spacing in the letters,
   * px (0: from the size; smaller is more dust). `stray`: the share of grains that drift off after, 0 to 1.
   */
  dust: { on: boolean; sweep: number; settle: number; haze: number; blur: number; grain: number; stray: number };
  /** The words' colour, the glow's, and the dust's warm sparks. */
  colour: { word: string; glow: string; spark: string };
  /** The dark shadow under the words, for a bright picture: its drop and blur, px, and opacity, 0 to 1. */
  shadow: { y: number; blur: number; opacity: number };
};

export const DEFAULTS: Options = {
  size: 92,
  font: 'Mukta',
  weight: 700,
  leading: 1.3,
  rest: 0.5,
  fade: 0.3,
  screen: { lead: 0.6, hold: 2, fadeIn: 0.4, fadeOut: 0.5, swap: 0.25 },
  dim: { after: 1.4, time: 0.4 },
  glow: { lit: 0.45, swell: 0.45, radius: 9 },
  dust: { on: true, sweep: 0.22, settle: 0.3, haze: 24, blur: 3.4, grain: 0, stray: 0.2 },
  colour: { word: '#FFF2DE', glow: '#FF8A2A', spark: '#FFE3B8' },
  shadow: { y: 3, blur: 5, opacity: 0.6 },
};

/**
 * The defaults with a score's options over them, one level deep (`screen`, `dim`, `glow`, `dust`, `colour` and
 * `shadow` merge field by field). It only merges: a value of the wrong kind is checked in plan.ts, which falls back to
 * the default's behaviour (likeDefaults) and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
