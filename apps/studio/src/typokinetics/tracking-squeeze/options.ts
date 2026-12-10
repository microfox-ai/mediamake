// tracking-squeeze's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * The faces the style offers, each at the one weight it is drawn in, with where its baseline sits in a box one font
 * size tall (line height 1), so a giant initial and the small letters beside it share a baseline. All are Google Fonts
 * under the SIL Open Font License.
 */
export const FONTS = {
  Montserrat: { weight: 800, base: 0.86 },
  Oswald: { weight: 600, base: 0.95 },
  'Bebas Neue': { weight: 400, base: 0.8 },
} as const;
export type FontName = keyof typeof FONTS;
export const FONT_NAMES = Object.keys(FONTS) as FontName[];

/**
 * What else moves: `plain` (spaced capitals close up), `slide` (one letter, drawn in an outline, slides across the word
 * to its place and pushes the other letters aside as it passes), `echo` (the letters drawn in outline, trailed by filled
 * copies while they move, the last copy settling inside them as their fill).
 */
export const LOOKS = ['plain', 'slide', 'echo'] as const;
export type Look = (typeof LOOKS)[number];

export type Options = {
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller region scales it, a long word makes it smaller. */
  size: number;
  /** The face. */
  font: FontName;
  tracking: {
    /** The space between letters as a word arrives, in ems (a long word in a narrow region starts closer, never wider than the region). */
    start: number;
    /** The space between letters once it has landed, in ems. */
    rest: number;
  };
  /** A key word (a marked word) gets one giant gradient initial: its first letter, on the word's baseline. */
  initial: boolean;
  /** What else moves as the letters close up. */
  look: Look;
  /** Seconds added to how long a word stays when the song leaves a gap after it. */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 120,
  font: 'Montserrat',
  tracking: { start: 1.2, rest: 0.22 },
  initial: true,
  look: 'plain',
  hold: 0.2,
};

/**
 * The defaults with a score's options over them, one level deep (`tracking` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
