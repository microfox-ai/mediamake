// decode's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** How a letter changes before it lands: other glyphs on a step, a slot machine's roll, or a reel that spins and stops. */
export const SCRAMBLES = ['glyphs', 'roll', 'reels'] as const;
/** Which glyphs a scrambling letter shows: ones like itself, neutral symbols, or blocks. */
export const GLYPH_SETS = ['match', 'symbols', 'blocks'] as const;
/** Where the front that lands the letters starts: the left, the right, the middle, or letters in a scattered order. */
export const WAVES = ['left', 'right', 'centre', 'random'] as const;
/** Whether the front crosses the line as it starts, or each word decodes as it is sung. */
export const FOLLOWS = ['line', 'words'] as const;
/** What a line does before it leaves: scramble again, or just go. */
export const EXITS = ['scramble', 'cut'] as const;
export const ALIGNS = ['left', 'center'] as const;

export type Options = {
  /** The letters' size, px. A long line or a small region makes them smaller, never bigger. */
  size: number;
  /** A Google font, by its family name. A monospaced one keeps the line from shifting as glyphs change. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** Letter spacing, in ems. */
  tracking: number;
  /** Capital letters. */
  caps: boolean;
  /** Left-aligned stacked rows, or each row centred. */
  align: 'left' | 'center';
  /** How a letter changes before it lands. */
  scramble: 'glyphs' | 'roll' | 'reels';
  /** Which glyphs it shows on the way (a roll or a reel slides through them too). */
  glyphs: 'match' | 'symbols' | 'blocks';
  /** Where the front starts. */
  wave: 'left' | 'right' | 'centre' | 'random';
  /** Speed of the decode: 2 is twice as quick, 0.5 half as quick. */
  speed: number;
  /** `line`: the front crosses the line when it starts. `words`: each word decodes as it is sung (needs word times). */
  follow: 'line' | 'words';
  /** What a line does before it leaves, when no next line decodes over it. */
  exit: 'scramble' | 'cut';
  /** The colour of letters that are changing; empty takes the video's accent, else the style's own. */
  scrambleColour: string;
  /** Seconds added to the least time a line stands whole before it leaves. */
  hold: number;
  /** Seconds the decode starts before the line is sung. */
  lead: number;
};

export const DEFAULTS: Options = {
  size: 96,
  font: 'JetBrains Mono',
  weight: 700,
  tracking: 0,
  caps: false,
  align: 'center',
  scramble: 'glyphs',
  glyphs: 'match',
  wave: 'left',
  speed: 1,
  follow: 'line',
  exit: 'scramble',
  scrambleColour: '',
  hold: 0,
  lead: 0.25,
};

/**
 * The defaults with a score's options over them. It only merges: a value of the wrong kind, an unknown choice or one
 * out of range is checked in plan.ts, which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
