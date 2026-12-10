// echo-stack's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Options = {
  /** The word's size, px, in a region 960 wide and 1080 tall; a smaller or larger region scales it, a wide word makes it smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** How far the letters lean, degrees (0 is upright). */
  slant: number;
  /** Capitals, or the lyric as it is written. */
  case: 'upper' | 'as written';
  /** The copies of the word. */
  echo: {
    /** Rows of copies above and below, a giant ghost behind, or both. */
    mode: 'rows' | 'ghost' | 'both';
    /** How many rows above and how many below (fewer when the region has no room for them). */
    rows: number;
    /** Copies drawn as outlines, or as dimmed solid letters. */
    style: 'outline' | 'dimmed';
    /** What the copies do while the word holds: move apart up and down, slide sideways, or stay. */
    drift: 'vertical' | 'sideways' | 'none';
    /** How strong the copies are, 0 to 1 (the word is always the clearest thing). */
    strength: number;
  };
  /** How a word leaves: a hard cut, or a horizontal smear. */
  exit: 'cut' | 'smear';
  /** The word arrives as an outline and fills in solid. */
  fill: boolean;
  /** Words sung faster than about 0.3 s apart share a screen, and a short function word rides with the next word. */
  together: boolean;
  /** A word marked as the key word (a <b> in the line's html) is drawn in the hero colour. */
  hero: boolean;
  /** Seconds the last word of a line stays after it is sung, unless the next word comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 210,
  font: 'Archivo Black',
  weight: 400,
  slant: 8,
  case: 'upper',
  echo: { mode: 'rows', rows: 2, style: 'outline', drift: 'vertical', strength: 0.6 },
  exit: 'cut',
  fill: false,
  together: true,
  hero: true,
  hold: 0.4,
};

/**
 * The defaults with a score's options over them, one level deep (`echo` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (resolve), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
