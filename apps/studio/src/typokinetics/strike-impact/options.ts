// strike-impact's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** Where the block of rows stands in the region. */
export const PLACES = ['middle', 'bottom', 'top'] as const;

export type Options = {
  /** The hero words' size, as a part of the region's shorter side. A wide row makes the whole screen smaller, never bigger. */
  size: number;
  /** The other words' size, as a part of the hero size. */
  small: number;
  /** Google fonts, by family name: the running words' face and the hero words'. */
  fonts: { small: string; big: string };
  /** Letter spacing of the hero words, em. */
  tracking: number;
  /** Words in capitals. */
  caps: boolean;
  /** Where the block stands in the region: 'middle', 'bottom' (it grows upward) or 'top'. */
  place: string;
  /** The widest a row may be, as a part of the region's width; a longer line wraps onto the next row. */
  width: number;
  /** The space between a row and the capitals of the row under it, as a part of the small size. */
  rowGap: number;
  /** Seconds a word comes in before it is sung, where there is room. */
  lead: number;
  /** Seconds a running word takes to fade in. */
  fade: number;
  /** The strike: how a hero word slams in and lands. */
  strike: {
    /** How many times its size a hero word starts its slam at. */
    from: number;
    /** Seconds the slam takes, from its start to the landing. */
    time: number;
    /** How far a hero word squashes as it lands, as a part of its size. */
    squash: number;
    /** Seconds a hero word takes to settle after it lands. */
    settle: number;
    /** How blurred a hero word is as it starts its slam, as a part of its size. */
    blur: number;
    /** How bright a hero word flashes as it lands, 0 to 1. */
    flash: number;
  };
  /** Seconds a screen takes to clear before a gap in the singing. */
  exit: number;
  /** Seconds a screen stays after it is sung when the next screen is further away. */
  hold: number;
  /** The white bloom round the words, 0 to 1. */
  glow: number;
  /** The soft dark shade under the words, 0 to 1: it keeps them readable on a bright picture. */
  shade: number;
  /** The running words' colour; empty for the video's own word colour (white when it gives none). */
  colour: string;
  /** The hero words' colour; empty for the running words' colour. */
  hero: string;
};

export const DEFAULTS: Options = {
  size: 0.3,
  small: 0.3,
  fonts: { small: 'Racing Sans One', big: 'Metal Mania' },
  tracking: 0.07,
  caps: true,
  place: 'middle',
  width: 0.84,
  rowGap: 0.55,
  lead: 0.3,
  fade: 0.12,
  strike: { from: 1.6, time: 0.12, squash: 0.06, settle: 0.12, blur: 0.08, flash: 1 },
  exit: 0.14,
  hold: 1,
  glow: 0.75,
  shade: 0.85,
  colour: '',
  hero: '',
};

/**
 * The defaults with a score's options over them, one level deep (`fonts` and `strike` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`checked`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
