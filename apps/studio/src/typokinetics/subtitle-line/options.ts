// subtitle-line's options and their defaults. Pure, so the merge can be tested in node.
import { mergeOptions } from '../options.ts';

export type Options = {
  /** The words' size, px, in a region 960 wide and 1080 tall; a smaller or larger region scales it. */
  size: number;
  /** A Google font, by its family name. */
  font: string;
  /** The font's weight. */
  weight: number;
  /** `as written`, `upper` or `lower`. */
  case: string;
  /** Where the caption sits inside the region: `bottom`, `centre` or `top`. */
  position: string;
  /** Where it sits across the region: `left`, `centre` or `right`. */
  side: string;
  /** The room kept from the region's edge at the caption's side, as a share of the region (0 to 0.4). */
  margin: number;
  /** Rows a caption may take before its words get smaller to fit; a long line still wraps into more when it must. */
  rows: number;
  /** Rows a caption always takes when it has the words for them (2 makes every caption of two or more words two rows). */
  minRows: number;
  /** Whether a caption of two rows has them about as long as each other. */
  balance: boolean;
  /** The most words one caption shows; a longer line is shown in turn, a few words at a time. 0 shows the whole line. */
  words: number;
  /** `horizontal` rows or `vertical` columns read downward (Japanese letters upright, Latin on its side), the first column at the right. */
  orientation: string;
  /** A caption that is the only word of its screen is drawn this many times bigger. */
  solo: number;
  /** How a caption arrives and leaves. */
  swap: {
    /** `cut`, `fade` or `rise` (a fade with a small lift). A caption handed straight to the next always cuts. */
    mode: string;
    /** Seconds a caption takes to arrive, and to leave. */
    in: number;
    out: number;
  };
  /** Seconds a caption stays after its line has been sung, unless the next one comes first. */
  hold: number;
  /** The key word. */
  key: {
    /** `hero` (the bold words of the line), `sung` (each word as it is sung), `second row` (the whole second row) or `none`. */
    mode: string;
    /** Its colour; empty takes the video's hero colour, or yellow. */
    colour: string;
  };
  text: {
    /** The words' colour; empty takes the video's word colour, or white. */
    colour: string;
  };
  /** What keeps small type readable on any picture: a `shadow`, an `outline`, `both` or `none`. Never a box. */
  edge: {
    style: string;
    colour: string;
    /** The outline's width, as a share of the size. */
    width: number;
  };
};

export const DEFAULTS: Options = {
  size: 58,
  font: 'Inter',
  weight: 600,
  case: 'as written',
  position: 'centre',
  side: 'centre',
  margin: 0.08,
  rows: 2,
  minRows: 1,
  balance: true,
  words: 0,
  orientation: 'horizontal',
  solo: 1,
  swap: { mode: 'fade', in: 0.12, out: 0.14 },
  hold: 0.25,
  key: { mode: 'hero', colour: '' },
  text: { colour: '' },
  edge: { style: 'shadow', colour: '#000000', width: 0.07 },
};

/**
 * The defaults with a score's options over them, one level deep (`swap`, `key`, `text` and `edge` merge field by
 * field). It only merges: a value of the wrong kind, an unknown choice or one out of range is checked in plan.ts,
 * which falls back to the default's behaviour and never throws.
 */
export const optionsOf = (options: unknown): Options => mergeOptions(DEFAULTS, options);
