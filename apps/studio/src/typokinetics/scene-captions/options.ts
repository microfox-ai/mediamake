// scene-captions' options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export const CASES = ['upper', 'lower', 'as-written'] as const;
export const ENTERS = ['fade', 'slide'] as const;

/** Places spread over the region (x, y as shares of its width and height): two columns, three heights, a middle. */
export const DEFAULT_PLACES = '0.28, 0.2; 0.72, 0.26; 0.6, 0.48; 0.26, 0.56; 0.74, 0.72; 0.34, 0.84';

export type Options = {
  /** The letters' size as a share of the region's shorter side (never under 0.045 of it unless the region is too small for the words). */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The words' weight. */
  weight: number;
  /** The weight of the marked word (a name in the credits: role light, name bold). */
  keyWeight: number;
  /** `upper` case (credits), `lower` case, or `as-written`. */
  case: (typeof CASES)[number];
  /** Letter spacing, in ems. */
  tracking: number;
  /** The words' colour; empty for the video's word colour (white without one). */
  colour: string;
  /** The marked word's colour when the video gives no accent colour. */
  accent: string;
  /**
   * The places a caption may sit by: points in the region, 'x, y; x, y; …' as shares of its width and height. A caption
   * sets itself on the side of its point that has room. Text that is not a list of points gives the default places.
   */
  places: string;
  /** The picture's subject, a box in shares of the frame 'x0, y0, x1, y1', that no caption covers; `none` for none. */
  subject: string;
  /** The most words in one caption; a longer line is cut into captions by the pace it is sung at. */
  words: number;
  /** How a caption comes in: `fade`, or `slide` (a small slide out from its point while it fades), over `time` seconds. */
  enter: { kind: (typeof ENTERS)[number]; time: number };
  /** Seconds a caption takes to fade out. */
  exit: number;
  /** Seconds a caption stays whole after its words are sung, unless the next caption comes first. */
  hold: number;
  /**
   * The video's camera: with `on`, the picture is re-framed a little toward each caption's place (`zoom`: how much
   * closer, about that place), eased from place to place and never cropping the subject. `region` is where the type's
   * region sits in the frame ('x0, y0, x1, y1' in shares of it), for the video's picture, which is told only the lines.
   */
  camera: { on: boolean; zoom: number; region: string };
};

export const DEFAULTS: Options = {
  size: 0.05,
  font: 'Oswald',
  weight: 400,
  keyWeight: 600,
  case: 'upper',
  tracking: 0.12,
  colour: '',
  accent: '#e8402f',
  places: DEFAULT_PLACES,
  subject: 'none',
  words: 6,
  enter: { kind: 'fade', time: 0.14 },
  exit: 0.3,
  hold: 0.6,
  camera: { on: false, zoom: 0.07, region: '0.08, 0.08, 0.92, 0.92' },
};

/**
 * The defaults with a score's options over them, one level deep (`enter` and `camera` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (resolve), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
