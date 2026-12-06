// spotlight-stack's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How the sung row is singled out: it swells, the others blur, or it fills solid and stretches tall. */
export const SPOTLIGHTS = ['scale', 'focus', 'fill'] as const;
/** What the rows hold: the line's words, or its hero (or last) word repeated. */
export const ROWS = ['words', 'repeat'] as const;
export const ALIGNS = ['left', 'centre', 'right'] as const;
/** A pattern over the solid letters, made in code: none, fine grain or fine stripes. */
export const TEXTURES = ['none', 'grain', 'stripes'] as const;

export type Options = {
  /** The most a row's size may be, px, in a region 960 wide or more; a smaller region or more rows make it smaller. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Capital letters. */
  caps: boolean;
  /** 'scale' (the sung row swells), 'focus' (the others blur) or 'fill' (the others are outlines, the sung row fills and stretches tall). */
  spotlight: string;
  /** 'words': a row a word (or a few neighbouring words for a long line); 'repeat': the line's hero or last word repeated, for a hook. */
  rows: string;
  /** 'left', 'centre' or 'right'. */
  align: string;
  /** A pattern clipped to the letters, off by default: 'none', 'grain' or 'stripes'. */
  texture: string;
  /** How many times larger the sung row is than the others (scale; focus uses a third of the swell). */
  grow: number;
  /** How many times taller the sung row is stretched (fill). */
  stretch: number;
  /** The blur of the quiet rows, px at 1080 (focus). */
  blur: number;
  /** How strongly the quiet rows show, 0.2 to 1. */
  quiet: number;
  /** The most rows a stack has: a longer line puts neighbouring words in a row. */
  maxRows: number;
  /** A hero word's row grows a little more and takes the hero colour. */
  hero: boolean;
  /** The hero word's colour when the video gives none (the video's hero colour wins). */
  heroColour: string;
  /** Seconds the spotlight takes to pass from one row to the next. */
  shift: number;
  /** One word repeated: how many rows. */
  repeat: { count: number };
  /** Seconds a stack stays after its line is sung, unless the next line comes first. */
  hold: number;
  /** Seconds the stack takes to fade away after that. */
  fadeOut: number;
};

export const DEFAULTS: Options = {
  size: 190,
  font: 'Anton',
  weight: 400,
  caps: true,
  spotlight: 'scale',
  rows: 'words',
  align: 'left',
  texture: 'none',
  grow: 1.6,
  stretch: 2.2,
  blur: 2.5,
  quiet: 0.6,
  maxRows: 6,
  hero: true,
  heroColour: '#ffc83d',
  shift: 0.11,
  repeat: { count: 5 },
  hold: 0.6,
  fadeOut: 0.3,
};

/**
 * The defaults with a score's options over them, one level deep (`repeat` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
