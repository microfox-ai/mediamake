// doodle-punch's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The doodle sets: white marker doodles (arrows, crowns, crosses, slashes, bolts, stars), line flowers and tendrils that bloom, or pastel stickers that float in. */
export const DOODLE_SETS = ['punch', 'bloom', 'stickers'] as const;
export type DoodleSet = (typeof DOODLE_SETS)[number];
/** Where the words sit: in the middle, or turned a little and stepping along a diagonal from word to word. */
export const LAYOUTS = ['centred', 'diagonal'] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Options = {
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller or larger region scales it, a long word makes it smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** `upper` for capitals, or `as written`. */
  case: string;
  /** `centred`, or `diagonal`. */
  layout: string;
  /** Which doodles: `punch`, `bloom` or `stickers`. */
  doodles: string;
  /** About how many doodles a word gets, 2 to 4 (a hero word's circle is one of them). */
  count: number;
  /** The doodles' colour; empty gives white for punch, the words' colour for bloom, pastels for stickers. */
  doodleColour: string;
  /** The hero words' colour; empty takes the video's hero colour, or the style's red. */
  hero: string;
  /** The other words' colour; empty takes the video's word colour, or white. */
  colour: string;
  /** Seconds a doodle takes to draw on, from the moment its word lands. */
  draw: number;
  /** The doodles' hand-drawn wobble while they hold. */
  boil: {
    /** A new wobble every this many frames. */
    every: number;
    /** How far they wobble: 1 as the reference, 0 for still lines. */
    strength: number;
  };
  /** The word and its doodles drift slightly together, like a sticker sliding. */
  drift: boolean;
  /** A scribble streak sweeps across where one line hands over to the next. */
  streak: boolean;
  /** A word lands on a beat when one is within about 0.08 s of its time. */
  beat: boolean;
  /** Seconds the last word of a line stays after the line is sung, unless the next line comes first. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 190,
  font: 'Anton',
  weight: 400,
  case: 'upper',
  layout: 'centred',
  doodles: 'punch',
  count: 3,
  doodleColour: '',
  hero: '',
  colour: '',
  draw: 0.2,
  boil: { every: 3, strength: 1 },
  drift: false,
  streak: true,
  beat: true,
  hold: 0.5,
};

/**
 * The defaults with a score's options over them, one level deep (`boil` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
