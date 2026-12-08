// blob-morph's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The bubbly rounded faces the style can load (Google Fonts, SIL Open Font License; LICENSES.md). */
export const FACES = ['DynaPuff', 'Fredoka'] as const;
export type Face = (typeof FACES)[number];

/** The longest a morph may take, in seconds, and the shortest the option may ask for. */
export const MORPH_MIN = 0.15;
export const MORPH_MAX = 0.7;

export type Options = {
  /** The bubbly face the words are set in: DynaPuff (puffy, hand-drawn) or Fredoka (round and even). */
  face: Face;
  /** The goo's colour as hex (#rgb or #rrggbb); empty, or anything not hex, takes the video's accent colour, else white. */
  colour: string;
  /** The longest a morph from blobs to a word takes, in seconds (0.15 to 0.7); a fast song makes it shorter. */
  morph: number;
};

export const DEFAULTS: Options = {
  face: 'DynaPuff',
  colour: '',
  morph: 0.45,
};

/**
 * The defaults with a score's options over them (one level deep; these options are all flat). It only merges: a value
 * of the wrong kind, an unknown face or a morph out of range is checked in plan.ts (`resolve`), which falls back to the
 * default and never throws. A colour that is not hex falls back to the default there too (the shelf's contract has
 * the merge keep what it is given).
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);

/** Whether a value is a hex colour (#rgb or #rrggbb), the only kind the colour option takes. */
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
