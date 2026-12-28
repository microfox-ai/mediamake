// neon-sign's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Face = 'tube' | 'outline';
export type Enter = 'word' | 'blink' | 'trace' | 'dim';
export type Exit = 'blink' | 'dim';
export type AccentOn = 'marked' | 'every' | 'none';
export type AccentPart = 'end' | 'letter' | 'word';

export type Options = {
  /** The biggest the letters get, as a share of the region's shorter side; a long sign is smaller. */
  size: number;
  /** The tube: a single-line neon face ('tube') or the outline of a bold face ('outline'). */
  face: Face;
  /** Capitals. */
  caps: boolean;
  /**
   * How a sign lights, word by word as it is sung: each word whole with a short buzz ('word'), its letters blinking on
   * in a seeded order like a faulty sign ('blink'), a tube tracing along it, or brightening from its unlit tubes.
   */
  enter: Enter;
  /** How a sign goes off: its letters blink off, or it dims to its unlit tubes. */
  exit: Exit;
  /** How often a letter or a word buzzes (dips for a frame or two) while the sign holds: 0 never, 1 a very faulty sign. */
  flicker: number;
  /** Small sparks run along the letters' baselines while the sign holds. */
  crackle: boolean;
  /** A dim, blurred mirror copy under the sign. */
  reflection: boolean;
  /** How strong the glow is: 0 a bare tube, 2 a big bloom. */
  glow: number;
  /** How much the unlit tubes (a thin outline of pale glass) show before a word lights and after it goes off, 0 not at all. */
  ghost: number;
  /** Seconds a sign stays after its last word is sung, unless the next sign comes first. */
  hold: number;
  /** The whole sign's glow toggles between full and dim (never under 0.45) while it holds, at most 3 changes a second. */
  pulse: boolean;
  /** The sign drifts slowly sideways while it holds. */
  drift: boolean;
  /** A hot spot travels along the sign's tubes while it holds. */
  sweep: boolean;
  /** The tube's colour; empty takes the video's accent colour, else neon pink. With `cycle` each sign takes the next of a neon palette. */
  tube: { colour: string; cycle: boolean };
  /** The second tube colour: which words take it (marked words, every word, none), which part (the whole word, its end, one letter) and the colour (empty: the video's hero colour, else neon cyan). */
  accent: { on: AccentOn; part: AccentPart; colour: string };
  /** Any text; it changes the blink order, the flickers and the sparks without changing the look. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 0.26,
  face: 'tube',
  caps: false,
  enter: 'word',
  exit: 'dim',
  flicker: 0.3,
  crackle: false,
  reflection: false,
  glow: 1,
  ghost: 0.12,
  hold: 0.6,
  pulse: false,
  drift: false,
  sweep: false,
  tube: { colour: '', cycle: false },
  accent: { on: 'marked', part: 'word', colour: '' },
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`tube` and `accent` merge field by field). It only
 * merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`trusted`), which
 * falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
