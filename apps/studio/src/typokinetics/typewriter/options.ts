// typewriter's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The letters' face: a plain sans, or a typewriter-like mono where every letter takes the same width. */
export const FACES = ['sans', 'mono'] as const;
/** Where a page's rows sit: each row centred, or the rows left-aligned as a block in the middle. */
export const ALIGNS = ['centre', 'left'] as const;
/** The cursor: a thin bar, a block the size of a letter, or a low underscore. */
export const CURSORS = ['bar', 'block', 'underscore'] as const;
/** How a page goes when the song leaves room: typed away from the end, a quick glitch, or a cut. */
export const EXITS = ['backspace', 'glitch', 'cut'] as const;
/** The words' colour: the video's word colour for every page, or the pages taking turns in white, blue and green. */
export const TINTS = ['word', 'cycle'] as const;

export type Options = {
  /** 'sans' or 'mono'. */
  face: string;
  /** The letters' size as a part of the region's shorter side (at least 0.045). A long line or a small region makes them smaller. */
  size: number;
  /** Capital letters. */
  caps: boolean;
  /** 'centre' or 'left'. */
  align: string;
  /** 'bar', 'block' or 'underscore'. */
  cursor: string;
  /** Letters a second the typing likes to go at. The song's word times win: a word is always typed by the time it is sung. */
  speed: number;
  /** The most lines one page takes: a line that comes too soon to replace the one before types on the row below. */
  stack: number;
  /** Seconds added to the time a page stays to be read. */
  hold: number;
  /** 'backspace', 'glitch' or 'cut': how a page goes when the song leaves room (else it is cut as the next one starts). */
  exit: string;
  /** Where the song leaves a gap after a line has been read, its last word is typed away and typed again. */
  retype: boolean;
  /** Marked lines as a big stack. */
  punch: {
    /** A short marked line with room stands as a big stack of its words, each arriving out of a blur. */
    on: boolean;
    /** The stack's size as a part of the region's shorter side. */
    size: number;
  };
  /** A glow round the letters in their own colour, 0 (none) to 1. */
  glow: number;
  /** 'word' or 'cycle'. */
  tint: string;
  /** The marked word's colour in a stack, when the video gives no hero colour of its own. */
  key: string;
};

export const DEFAULTS: Options = {
  face: 'sans',
  size: 0.05,
  caps: false,
  align: 'centre',
  cursor: 'bar',
  speed: 16,
  stack: 3,
  hold: 0,
  exit: 'backspace',
  retype: false,
  punch: { on: true, size: 0.14 },
  glow: 0.5,
  tint: 'word',
  key: '#ffcf3a',
};

/**
 * The defaults with a score's options over them, one level deep (`punch` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
