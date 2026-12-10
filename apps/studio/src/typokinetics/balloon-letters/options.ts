// balloon-letters's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The faces: both heavy and rounded (Fredoka at its boldest weight; Modak, whose letters are already swollen). */
export const FACES = { Fredoka: 700, Modak: 400 } as const;
export type Face = keyof typeof FACES;
export const FACE_NAMES = Object.keys(FACES) as Face[];

/** The surfaces a balloon can have: coloured gloss, chrome-like metal, or a pearly pink-lilac-aqua sheen. */
export const MATERIALS = ['gloss', 'chrome', 'pearl'] as const;
export type Material = (typeof MATERIALS)[number];

export type Options = {
  /** The face. */
  face: Face;
  /** The balloons' colour: empty takes a small palette, one colour a line; a colour makes every balloon that colour. */
  gloss: string;
  /** The surface the words start with. */
  material: Material;
  /** How strongly the letters squash and stretch, 0 to 1: the jelly of the entrance, the idle wobble and the squash on a beat. 0 is still once landed. */
  squash: number;
  /** A held word changes its surface now and then (gloss, chrome, pearl), never in its first quarter second whole. */
  swap: boolean;
};

export const DEFAULTS: Options = {
  face: 'Fredoka',
  gloss: '',
  material: 'gloss',
  squash: 0.6,
  swap: true,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`trusted`), which falls back to the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
