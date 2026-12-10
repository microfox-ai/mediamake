// bloom-pulse's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** The letters: a heavy rounded face (Rubik Black) or a heavy square one (Archivo Black). */
export type Face = 'rounded' | 'block';
/**
 * When the picture is shown as its negative: 'calm' turns it with a marked word as it lands (or a strong beat), never
 * faster than once a second, which on a song with a marked word in every line is about half the time (a turn about
 * every 1.6 s, a negative stretch beginning about every 3 s); 'beats' on the beat, up to 3 times a second (fast: it can tire the eyes); 'off' never.
 */
export type Invert = 'calm' | 'beats' | 'off';

export type Options = {
  /** 'rounded' (Rubik Black) or 'block' (Archivo Black). */
  face: Face;
  /** Words in capitals. */
  allCaps: boolean;
  /** The biggest the words may be, as a part of the region's shorter side. A long row or a small region makes them smaller. */
  size: number;
  /**
   * The glow round the letters: its outer colour, its colour close to the letters, and how far it spreads at its
   * strongest, as a part of the letters' size.
   */
  bloom: { colour: string; core: string; size: number };
  /** When the picture turns: 'calm', 'beats' or 'off'. */
  invert: Invert;
  /** At a handover the new words take the old ones' places row by row (true), or the old stack goes at once (false). */
  swap: boolean;
  /** Seconds a stack stays after its line when nothing comes next. */
  hold: number;
  /** The letters on the picture as it is (a dark one), and on the turned (light) picture. */
  ink: string;
  dark: string;
  /** A marked word's colour on a dark picture, and on the turned (light) one (the video's accent colour wins on a dark one). */
  key: string;
  keyOnLight: string;
};

export const DEFAULTS: Options = {
  face: 'rounded',
  allCaps: true,
  size: 0.3,
  bloom: { colour: '#ff3d14', core: '#ffc84a', size: 0.22 },
  invert: 'calm',
  swap: true,
  hold: 0.8,
  ink: '#f7efe2',
  dark: '#160f0c',
  key: '#ffd84a',
  keyOnLight: '#c4141c',
};

/**
 * The defaults with a score's options over them, one level deep (`bloom` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`settle`), which falls back to
 * the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
