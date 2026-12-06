// text-ring's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * The shape the phrases wrap round: `cylinder`, a drum lying on its side, each phrase a row round it, rolling up to bring
 * the next row to the front; `ring`, one band round an upright axis, the phrases one after another along it, turning
 * sideways; `sphere`, a ball, a phrase in one or two rows bulging with its curve; `helix`, a ring that climbs, each phrase
 * a little lower round it; `square`, a flat square path, the phrase on its top side, the others running round its corners.
 */
export const PATHS = ['cylinder', 'ring', 'sphere', 'helix', 'square'] as const;
/** Which way it turns: `forward`, the next phrase comes from below (cylinder) or from the right; `back`, the other way. */
export const DIRECTIONS = ['forward', 'back'] as const;

export type Path = (typeof PATHS)[number];
export type Direction = (typeof DIRECTIONS)[number];

export type Options = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** The largest the front phrase's letters get, as a share of the region's shorter side (a long phrase is smaller so that it fits). */
  size: number;
  /** `cylinder`, `ring`, `sphere`, `helix` or `square`. */
  path: Path;
  /** How far the shape leans toward the viewer, degrees (0 seen square on). */
  tilt: number;
  /** How fast the shape keeps turning while a phrase is read, degrees a second (at most 24° each side of facing, the drum less). */
  speed: number;
  /** The longest a turn to the next phrase takes, seconds (less where the singing is quicker, down to 2 frames). */
  turn: number;
  /** How strongly the phrases already sung show beside the front one, 0 (hidden) to 0.6. */
  others: number;
  /** `forward` or `back`. */
  direction: Direction;
  /** Seconds the last phrase before a gap stays after it is sung. */
  hold: number;
};

export const DEFAULTS: Options = {
  font: 'Oswald',
  weight: 700,
  caps: true,
  size: 0.14,
  path: 'cylinder',
  tilt: 14,
  speed: 20,
  turn: 0.4,
  others: 0.3,
  direction: 'forward',
  hold: 0.6,
};

/**
 * The defaults with a score's options over them, one level deep. It only merges: a value of the wrong kind, an unknown
 * choice or one out of range is checked in plan.ts (`resolve`), which falls back to the default's behaviour and never
 * throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
