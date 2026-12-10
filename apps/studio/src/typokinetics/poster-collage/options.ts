// poster-collage's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

/**
 * The layout sets: which arrangements a line can get. `mixed` (giant condensed capitals, serif heroes, bands of paper,
 * narrow columns), `giant` (capitals only, huge and cropped), `editorial` (a serif italic hero over condensed capitals,
 * narrow columns of words) or `cards` (a phrase set calmly on a paper card beside a piece of the picture).
 */
export const LAYOUT_SETS = ['mixed', 'giant', 'editorial', 'cards'] as const;
/** The palette families: each is an ordered list of swatches the sections take in turn. */
export const PALETTES = ['poster', 'editorial', 'mono', 'swiss'] as const;
/** When the swatch changes: at each new section (or stanza, after a pause), or at every new layout. */
export const SWAPS = ['section', 'line'] as const;
/** How one layout gives way to the next: a mix by the words, a hard cut, a push or a zoom through the hero word. */
export const HANDOVERS = ['mixed', 'cut', 'push', 'zoom'] as const;

export type LayoutSet = (typeof LAYOUT_SETS)[number];
export type Palette = (typeof PALETTES)[number];
export type Swap = (typeof SWAPS)[number];
export type Handover = (typeof HANDOVERS)[number];

export type Options = {
  /** The layout set: `mixed`, `giant`, `editorial` or `cards`. */
  layouts: LayoutSet;
  /** The palette family: `poster` (yellow, red, cream), `editorial` (white, black, pink), `mono` (red on dark), `swiss` (black and white). */
  palette: Palette;
  /**
   * Swatches pinned to section labels, as text: `chorus: pink, verse: cream`. A swatch is named by its own name (any
   * family's: yellow, red, cream, white, black, pink, ember, chalk). Sections not named take the family's in turn.
   */
  sections: string;
  /** When the swatch changes: `section` or `line`. */
  swap: Swap;
  /** Narrow columns of the neighbouring lines' words, small and faint, drifting up beside the main words. */
  columns: boolean;
  /**
   * Cut-out pieces of the artwork. `show`: whether there are any (with no artwork they are pieces of halftone paper).
   * `from`: the part of the picture the crops are taken from, as a box in fractions of the frame, `x0, y0, x1, y1`
   * (the whole frame by default); a caller who knows where the subject is narrows it to the subject.
   */
  pieces: { show: boolean; from: string };
  /** `mixed`, `cut`, `push` or `zoom`. */
  handover: Handover;
  /** All type sizes, as a share of the style's own (0.5 to 1.5). */
  size: number;
  /** Seconds a layout stays after its last word is sung, unless the next layout comes first. */
  hold: number;
  /** Words over the picture take the video's word colour (and its accent for the key word) when it gives them. */
  videoColours: boolean;
  /** The three faces: a heavy condensed one, a serif drawn in its italic, and a monospaced one for small captions. */
  fonts: { display: string; serif: string; caption: string };
};

export const DEFAULTS: Options = {
  layouts: 'mixed',
  palette: 'poster',
  sections: '',
  swap: 'section',
  columns: true,
  pieces: { show: true, from: '0, 0, 1, 1' },
  handover: 'mixed',
  size: 1,
  hold: 0.6,
  videoColours: true,
  fonts: { display: 'Anton', serif: 'Playfair Display', caption: 'Space Mono' },
};

/**
 * The defaults with a score's options over them, one level deep (`fonts` merges field by field). It only merges: a
 * value of the wrong kind, an unknown choice or one out of range is checked in plan.ts, which falls back to the
 * default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
