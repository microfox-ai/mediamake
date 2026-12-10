// chrome-title's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const MATERIALS = ['chrome', 'gold', 'stone', 'ice'] as const;
export const FACES = ['sans', 'serif', 'script'] as const;
export const GLINTS = ['default', 'slow', 'off'] as const;

/** The Google font of each face, and the weight it loads. */
export const FACE_FONTS: Record<(typeof FACES)[number], { family: string; weight: number; caps: boolean }> = {
  sans: { family: 'Unbounded', weight: 800, caps: true },
  serif: { family: 'Cinzel', weight: 900, caps: true },
  script: { family: 'Kaushan Script', weight: 400, caps: false },
};
/** The script face of the small script line (`script: true`). */
export const SCRIPT_FONT = { family: 'Kaushan Script', weight: 400 };

export type Options = {
  /** What the letters are made of: chrome, gold, stone or ice. */
  material: (typeof MATERIALS)[number];
  /** The heavy face: wide heavy capitals (sans), carved Roman capitals (serif), or a heavy brush script. */
  face: (typeof FACES)[number];
  /** The words' size, px, for a region of 960 × 1080 (it scales with the region); a long word or a small region makes them smaller. */
  size: number;
  /** The light band that sweeps across a word: default, slow, or off. */
  glint: (typeof GLINTS)[number];
  /** A word held well past its reading time turns once about its upright axis (front, edge-on, front). */
  turn: boolean;
  /** The other words of a lockup run as a small script line above and below its key word. */
  script: boolean;
  /** Seconds a word stays after its reading time when the song leaves room. */
  hold: number;
  /** The key colour a marked word's light takes; empty for the video's hero colour, else a hot pink. */
  colour: { key: string };
};

export const DEFAULTS: Options = {
  material: 'chrome',
  face: 'sans',
  size: 210,
  glint: 'default',
  turn: true,
  script: false,
  hold: 0,
  colour: { key: '' },
};

/**
 * The defaults with a score's options over them, one level deep (`colour` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which falls back to
 * the default and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
