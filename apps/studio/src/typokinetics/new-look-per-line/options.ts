// new-look-per-line's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The compositions a line can be given, in the order the card lists them. */
export const COMPOSITIONS = ['centred', 'stack', 'swoosh', 'tiled', 'ring', 'scatter', 'giant', 'letters'] as const;
export type CompositionName = (typeof COMPOSITIONS)[number];

export type Options = {
  /** The largest type, px, for a region 960 wide or more; a smaller region scales it down. The giant word is bigger. */
  size: number;
  /** The compositions to draw from: 'all', or their names with commas ('ring, tiled, giant'). */
  compositions: string;
  /** One composition for every line ('swoosh' …); 'any' lets each line pick its own. */
  only: string;
  /** What the pick looks at: the line's length, whether it repeats an earlier line, its section. */
  choose: { length: boolean; repeats: boolean; sections: boolean };
  /** The two faces, Google fonts by family name: a round sans and a tall condensed one. */
  font: { round: string; bold: string };
  /** Flip the picture light and dark between lines, the type's colour flipping with it. */
  flip: boolean;
  /** The type's colour on a light picture. */
  ink: string;
  /** The least seconds a line stays whole and still once landed (dwellOf in plan.ts makes it longer for longer lines). */
  hold: number;
};

export const DEFAULTS: Options = {
  size: 150,
  compositions: 'all',
  only: 'any',
  choose: { length: true, repeats: true, sections: true },
  font: { round: 'Poppins', bold: 'Anton' },
  flip: false,
  ink: '#111111',
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep (`choose` and `font` merge field by field). It only
 * merges: a value of the wrong kind, an unknown composition or one out of range is handled in plan.ts, which falls
 * back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
