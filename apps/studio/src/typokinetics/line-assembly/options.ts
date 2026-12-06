// line-assembly's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const FONTS = ['square', 'round'] as const;
export const FROMS = ['edges', 'guides'] as const;
export const EXITS = ['reverse', 'cut', 'rebuild'] as const;

export type Options = {
  /** The letters' height (capitals), px, in a region 960 px wide; a long phrase or a small region makes them smaller. */
  size: number;
  /** The strokes' weight, as a share of the letters' height (0.06 a hairline of single upright strokes, 0.16 bold, 0.24 heavy). */
  weight: number;
  /** square: bars with square ends that meet in sharp corners; round: round ends and joins. */
  font: (typeof FONTS)[number];
  /** edges: the strokes shoot in from the region's edges and snap into place; guides: thin construction lines appear and the strokes are drawn along them. */
  from: (typeof FROMS)[number];
  /** reverse: the strokes fly back out (or are undrawn); cut: the words are gone at once; rebuild: the strokes travel to become the next words. */
  exit: (typeof EXITS)[number];
  /** The longest a word's strokes take to fly in, s (shorter on fast singing). */
  flight: number;
  /** The longest the strokes take to fly out when the words leave on their own, s (at a handover the old strokes fade and move away in at most 0.13 s). */
  out: number;
  /** Seconds more the words stay whole after they have been read, when the song leaves room. */
  hold: number;
  /** A small arrow tip that flits beside the last letter while the words hold. */
  tip: boolean;
  /** The strokes' colours while they fly (a, b; empty: the video's accent and hero colours, else the style's red and orange) and the settled words' colour (empty: the video's word colour, else white). */
  colour: { a: string; b: string; word: string };
  /** The Google font for words the stroke letters cannot spell (accents, other scripts); the system's font draws scripts it lacks. */
  fallback: string;
};

export const DEFAULTS: Options = {
  size: 140,
  weight: 0.16,
  font: 'square',
  from: 'edges',
  exit: 'reverse',
  flight: 0.34,
  out: 0.3,
  hold: 0,
  tip: true,
  colour: { a: '', b: '', word: '' },
  fallback: 'Jost',
};

/**
 * The defaults with a score's options over them, one level deep (`colour` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
