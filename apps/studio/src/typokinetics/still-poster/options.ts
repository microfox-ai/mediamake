// still-poster's options and their defaults, and its font pairings. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/** One face of a pairing: a Google font and how it is set. */
export type Face = { font: string; weight: number; italic: boolean; caps: boolean; tracking: number };
/** Two faces: `hero` for the line's key word (and the big words), `small` for the words fitted around it. */
export type Pairing = { hero: Face; small: Face };

const face = (font: string, weight: number, italic = false, caps = false, tracking = 0): Face => ({ font, weight, italic, caps, tracking });

/** The named font pairings. Every font here is listed in LICENSES.md. */
export const PAIRINGS = {
  /** A heavy grotesque against a serif italic: the default. */
  'grotesk-serif': { hero: face('Archivo Black', 400, false, true, -0.01), small: face('Playfair Display', 500, true) },
  /** Tall condensed capitals against a light serif italic. */
  'condensed-serif': { hero: face('Anton', 400, false, true, 0.005), small: face('Cormorant Garamond', 500, true) },
  /** One sans in two weights, tight: a Swiss poster. */
  swiss: { hero: face('Inter', 800, false, true, -0.045), small: face('Inter', 500, false, false, -0.01) },
  /** Classic serif capitals against a serif italic: a quote print. */
  classic: { hero: face('Cinzel', 600, false, true, 0.02), small: face('Cormorant Garamond', 500, true) },
  /** Condensed capitals against a brush script. */
  script: { hero: face('Anton', 400, false, true, 0.005), small: face('Kaushan Script', 400) },
  /** Rounded friendly letters in two weights. */
  rounded: { hero: face('Fredoka', 700, false, true, 0), small: face('Fredoka', 500) },
  /** Pixel capitals against a terminal font. */
  pixel: { hero: face('Silkscreen', 700, false, true, 0.02), small: face('VT323', 400, false, true, 0.02) },
} satisfies Record<string, Pairing>;
export type PairingName = keyof typeof PAIRINGS;
export const PAIRING_NAMES = Object.keys(PAIRINGS) as PairingName[];

/** The lockups the chooser picks from (layouts/*.ts). */
export const LAYOUT_NAMES = ['stack', 'tower', 'beside', 'title'] as const;
export type LayoutName = (typeof LAYOUT_NAMES)[number];

export type Options = {
  /** The largest the key word may be, px. A long line or a small region makes everything smaller, never bigger. */
  size: number;
  /** The two fonts (see PAIRINGS). */
  pairing: PairingName;
  /** `auto` picks a lockup for each line by its shape; a name asks for that lockup wherever it fits the line. */
  layout: 'auto' | LayoutName;
  /** Where the rows line up and where the poster sits in the region: `auto` lets each lockup choose. */
  align: 'auto' | 'left' | 'centre' | 'right';
  /** What the poster does while it holds: a slow breath, a short glitch now and then (rows shift), or nothing. */
  life: 'breathe' | 'glitch' | 'none';
  /** Degrees the whole poster is turned (minus is anticlockwise). Lines of more than five words are set straight. */
  tilt: number;
  /** The key word: `look` solid or outlined letters, `fill` flat or a gradient from the hero colour to the accent. */
  hero: { look: 'solid' | 'outline'; fill: 'flat' | 'gradient' };
  /** Colour of the key word: `hero` the hero colour, `none` the same as the rest, `cycle` a colour of `palette` a row. */
  tint: 'hero' | 'none' | 'cycle';
  /** Colours that replace the video's (empty: the video's). */
  colour: { word: string; hero: string };
  /** The colours `tint: cycle` goes through. */
  palette: string[];
  /** A slow glow that swells and fades around the letters, 0 to 1. */
  glow: number;
  /** The cross-fade: seconds in and out, and `blur` (0 to 1) for a blur-to-sharp way in. */
  fade: { in: number; out: number; blur: number };
  /** Seconds a poster stays after its line is sung, unless the next line comes first. */
  hold: number;
  /** Any text; another one gives other lockup choices and other glitches. */
  seed: string;
};

export const DEFAULTS: Options = {
  size: 360,
  pairing: 'grotesk-serif',
  layout: 'auto',
  align: 'auto',
  life: 'breathe',
  tilt: 0,
  hero: { look: 'solid', fill: 'flat' },
  tint: 'hero',
  colour: { word: '', hero: '' },
  palette: ['#ffffff', '#ffd23f', '#ff5d8f', '#3ec1ff', '#7cff6b'],
  glow: 0,
  fade: { in: 0.45, out: 0.45, blur: 0 },
  hold: 0.8,
  seed: '',
};

/**
 * The defaults with a score's options over them, one level deep (`hero`, `colour` and `fade` merge field by field).
 * It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts (`resolve`),
 * which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
