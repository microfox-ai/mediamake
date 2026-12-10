// offset-echo's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The looks: a chunky slab face, letters in a zigzag with a long trail, or a script face. */
export const VARIANTS = ['slab', 'zigzag', 'script'] as const;
export type Variant = (typeof VARIANTS)[number];
/** Each look's Google font and weight. */
export const FACES: Record<Variant, { font: string; weight: number }> = {
  slab: { font: 'Alfa Slab One', weight: 400 },
  zigzag: { font: 'Unbounded', weight: 800 },
  script: { font: 'Pacifico', weight: 400 },
};
/** Where the copies fan out to, from the word. */
export const DIRECTIONS = ['down-right', 'down-left', 'up-right', 'up-left', 'down', 'up', 'right', 'left'] as const;
export type Direction = (typeof DIRECTIONS)[number];
/** The copies' colours: a set of rainbow colours, or one colour that gets fainter with each copy. */
export const COPY_COLOURS = ['rainbow', 'trail'] as const;
export const KEYS = ['colour', 'none'] as const;

export type Options = {
  /** The look: 'slab' (chunky slab capitals), 'zigzag' (letters stepping up and down), 'script' (a script face). */
  variant: Variant;
  /** The words' least size, px, in a region 960 wide and 1080 tall (a smaller region scales it); a unit with room grows past it (`fill`), a long word makes it smaller. */
  size: number;
  /** How wide a unit grows: its words up to this share of the region's width (and 0.4 of its height); 0 keeps every unit at `size`. */
  fill: number;
  /** Capitals instead of the lyric as written. */
  caps: boolean;
  /** How many offset copies stand behind the word. */
  copies: number;
  /** Where the copies fan out to. */
  direction: Direction;
  /** The gap from one copy to the next, as a share of the size. */
  step: number;
  /** The copies' colours. */
  colours: (typeof COPY_COLOURS)[number];
  /** Seconds the copies take to fan out behind a word that has just popped in; how far they sway while it holds (a share of the fan). */
  fan: { time: number; sway: number };
  /** How a marked word stands out: in the key colour, or not at all. */
  key: (typeof KEYS)[number];
  /** Seconds added to how long a word stays when the song leaves a gap after it. */
  hold: number;
  /** Colours; empty takes the video's (word, hero, accent), else the style's own. */
  colour: { word: string; key: string; ink: string; trail: string };
};

export const DEFAULTS: Options = {
  variant: 'slab',
  size: 160,
  fill: 0.7,
  caps: true,
  copies: 4,
  direction: 'down-right',
  step: 0.09,
  colours: 'rainbow',
  fan: { time: 0.3, sway: 0.08 },
  key: 'colour',
  hold: 0,
  colour: { word: '', key: '', ink: '', trail: '' },
};

/**
 * The defaults with a score's options over them, one level deep (`fan` and `colour` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
