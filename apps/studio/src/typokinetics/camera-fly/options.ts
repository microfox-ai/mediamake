// camera-fly's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * The camera's path through the space: `tumble`, phrases on planes folded at angles to each other like the faces of
 * boxes, the camera swinging round from face to face; `corridor`, phrases on the walls, ceiling and floor of a corridor,
 * the camera flying along it and turning from wall to wall; `drift`, phrases on planes that face the same way, the
 * camera gliding and pushing in from one to the next.
 */
export const PATHS = ['tumble', 'corridor', 'drift'] as const;
/** How the planes sit in the space: `joined`, edge to edge (box faces, one wall); `apart`, floating with room between, at freer angles. */
export const LAYOUTS = ['joined', 'apart'] as const;
/** How a phrase's words come: already on their plane (the camera's arrival brings them), or sliding in along it as sung. */
export const ENTRANCES = ['none', 'slide'] as const;

export type Path = (typeof PATHS)[number];
export type Layout = (typeof LAYOUTS)[number];
export type Entrance = (typeof ENTRANCES)[number];

export type Options = {
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** The largest a phrase's row gets at rest, as a share of the region's shorter side (a long phrase is smaller so that it fits). */
  size: number;
  /** `joined` or `apart`. */
  layout: Layout;
  camera: {
    /** `tumble`, `corridor` or `drift`. */
    path: Path;
    /** The longest the camera takes from one phrase to the next, seconds (less where the singing is quicker). */
    travel: number;
    /** How much the camera keeps drifting (pushing in, turning a little) while a phrase is read, 0 to 1. */
    drift: number;
  };
  /** How strongly the phrases left behind show, 0.15 to 0.7. */
  earlier: number;
  /** How many phrases left behind are drawn at most, 0 to 3. */
  keep: number;
  /** `none` or `slide`. */
  words: Entrance;
  /** The colour of a marked word when the video gives no accent colour. */
  accent: string;
};

export const DEFAULTS: Options = {
  font: 'Archivo Black',
  weight: 400,
  caps: true,
  size: 0.26,
  layout: 'joined',
  camera: { path: 'tumble', travel: 0.6, drift: 1 },
  earlier: 0.4,
  keep: 3,
  words: 'none',
  accent: '#ff3b30',
};

/**
 * The defaults with a score's options over them, one level deep (`camera` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
