// panel-grid's plan: the grid of cells the region splits into, which sung words ride which panel, which cell each
// panel slides over and when, and when the grid leaves. Worked out once from the lines; pure, with no JSX, so it is
// tested in node with a stand-in measure. index.tsx only draws `drawAt(plan, t)`.
//
// The region is a grid of `panels` cells, kept for a run of singing (it is laid out again after a gap). Each panel is a
// coloured crop of the picture: a piece of the artwork from the picture's middle, of the cell's shape (`cropOf`; its
// centre in the middle third of the frame both ways, not tied to where the cell sits), in grey, its shadows opened by a
// tone curve (`liftOf`) and its tones mapped into one palette colour's range (`washAt`). A panel slides over
// one cell as its words are sung, its tag (one to three of the line's words) riding on it; a line's marked word is the
// title, big on a panel of its own in the biggest free cell. Cells the current block has not taken keep the earlier
// panels with their words gone, so the region stays tiled; in a gap the whole grid slides out and the picture is clear.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox, TypeColours } from '../types.ts';
import { DEFAULTS, PALETTES, TAG_FONTS, type Options } from './options.ts';

// ---------------------------------------------------------------- the numbers

/** A panel starts to slide over its cell this long before its first word is sung, s. */
export const LEAD = 0.08;
/** A panel's slide over its cell takes this long (whole frames, at least 2), s; its words ride on it and read from when it lands. */
export const ENTER = 0.1;
/** The grid's panels slide out of their cells over this long when it leaves (into a gap, before another part), s. */
export const EXIT = 0.16;
/** Every word stands whole (its panel at rest, its words shown) at least this long on the drawn frames, s. */
export const WHOLE = 0.25;
/** A word is readable within this long of being sung: its panel has landed by then, s. */
export const LATE = 0.2;
/** A new panel waits for the singing only this long (its landing), else its word joins the panel before, s. */
export const SOFT_LATE = 0.12;
/** A panel lands on a beat only from this long before its word to SOFT_LATE after it, s. */
export const BEAT_EARLY = 0.15;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A panel never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** A tag takes at most this many words (more only where the arrival cap leaves no other way). */
export const MOST_WORDS = 3;
export const HARD_WORDS = 6;
/** At most this many panels arrive in any one second (on the drawn frames). */
export const ARRIVAL_CAP = 3;
/** At most this many passes over standing words (a new block's first panel, whose landing takes the old block's words away) start in any one second. */
export const PASS_CAP = 2;
/** At most this many titles arrive in the key colour in any one second. */
export const KEY_CAP = 3;
/** The grid stays at least this long after its last word is whole when nothing comes, s (the hold option adds to it). */
export const LAST_READ = 1;
/** Nothing stays longer than this after its block is sung, s (the hold option adds to it). */
export const CLEAR = 1.5;
/** A gap shorter than this between the grid's end and the next block is bridged: the grid stays, s. */
export const BRIDGE = 0.6;
/** In a score: the grid has gone this long (and a frame) before the next line of another part starts, s. */
export const PART_MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Nor under this share of the biggest word beside it: the title is at most 1/0.26 times the tags. */
export const QUARTER = 0.26;
/** A tag's rows sit this many sizes apart; its letters are spaced this many ems. */
export const PITCH = 1.18;
export const TRACK = 0.06;
/** Contrast every word keeps against its panel: both ends of the wash, so every point between them. */
export const CONTRAST = 4.5;

// ---------------------------------------------------------------- colours

/**
 * One panel colour: the wash maps the picture's grey straight onto the line from `dark` (black) to `light` (white), each
 * channel on its own (`washAt`); `ink` is its words' colour, 4.5 or more against both ends.
 */
export type Swatch = { dark: string; light: string; ink: string };
/** The panel colours, and the title's key colour. */
export type Palette = { colours: Swatch[]; key: string };

const INK_DARK = '#0b0b0f';
const INK_LIGHT = '#ffffff';

/**
 * The named palettes. Every swatch is a range: white ink keeps both ends at or under a luminance of 0.18, dark ink keeps
 * them at or over 0.19, and `dark` is at or under `light` in every channel, so the ink holds 4.5 on every point of the
 * wash. The swatches whose both ends also hold the key colour at 4.5 are the title's cells: bebop's blue and purple
 * under a yellow key, signal's off-white under a deep red one.
 */
export const PALETTE: Record<(typeof PALETTES)[number], Palette> = {
  bebop: {
    colours: [
      { dark: '#020a26', light: '#2856d0', ink: INK_LIGHT }, // blue (title)
      { dark: '#260303', light: '#d8261c', ink: INK_LIGHT }, // red
      { dark: '#a88400', light: '#ffe27a', ink: INK_DARK }, // yellow
      { dark: '#140326', light: '#8636d8', ink: INK_LIGHT }, // purple (title)
      { dark: '#c06a00', light: '#ffc27a', ink: INK_DARK }, // orange
      { dark: '#118a92', light: '#9af6f2', ink: INK_DARK }, // teal
    ],
    key: '#ffe14a',
  },
  signal: {
    colours: [
      { dark: '#2a0000', light: '#d81208', ink: INK_LIGHT }, // red
      { dark: '#a8a39a', light: '#fffdf8', ink: INK_DARK }, // off-white (title)
      { dark: '#060607', light: '#6a6a70', ink: INK_LIGHT }, // grey
    ],
    key: '#740802',
  },
};

const hex = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typeof c === 'string' ? c.trim() : '');
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** A colour's relative luminance (WCAG), 0 to 1; null for a colour that is not #rgb or #rrggbb. */
export const luminance = (c: string): number | null => {
  const rgb = hex(c);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The contrast of two colours (WCAG), 1 to 21; 1 when either is not a hex colour. */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/** A colour mixed toward another, t from 0 (a) to 1 (b). */
export const mix = (a: string, b: string, t: number): string => {
  const x = hex(a) ?? [0, 0, 0];
  const y = hex(b) ?? [0, 0, 0];
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
/**
 * The wash's maths: the colour a point of the picture whose grey is `g` (0 black to 1 white, CSS `grayscale(1)`) takes
 * in a swatch, `dark + g × (light − dark)` in each channel. index.tsx draws exactly this with fixed blends: the grey
 * picture, multiplied by the colour `light − dark`, then added to `dark` (`plus-lighter`). Straight and rising, so every
 * tone of the picture stays a different tone of the colour.
 */
export const washAt = (s: Swatch, g: number): string => mix(s.dark, s.light, Math.max(0, Math.min(1, g)));
/** The steepest the lift's curve gets (`liftOf` at lift 1): it keeps every swatch's 0.1 to 0.9 change at 20 L* or more. */
export const LIFT_MOST = 7;
/**
 * The shadow lift: the tone curve on the wash's input, `log(1 + k·g) / log(1 + k)` with k = LIFT_MOST × lift, so 0 and 1
 * stay where they are and the dark tones open up (at the default 0.7, grey 0.02 to 0.2 spreads over 0.05 to 0.40 instead
 * of 0.02 to 0.2); lift 0 is the straight map. index.tsx draws it as a table of LIFT_STEPS points (`liftTable`).
 */
export const liftOf = (g: number, lift: number): number => {
  const x = Math.max(0, Math.min(1, g));
  const k = LIFT_MOST * Math.max(0, Math.min(1, lift));
  return k < 1e-6 ? x : Math.log1p(k * x) / Math.log1p(k);
};
export const LIFT_STEPS = 33;
/** The curve as feComponentTransfer's `tableValues` (straight between its points). */
export const liftTable = (lift: number): string =>
  Array.from({ length: LIFT_STEPS }, (_, i) => liftOf(i / (LIFT_STEPS - 1), lift).toFixed(4)).join(' ');
/** The colour the wash multiplies by: `light − dark` in each channel. */
export const spanOf = (s: Swatch): string => {
  const d = hex(s.dark) ?? [0, 0, 0];
  const l = hex(s.light) ?? [0, 0, 0];
  return toHex(l.map((v, i) => v - d[i]));
};
/** The flat colour of a panel with no artwork: the middle of its wash. */
export const flatOf = (s: Swatch) => washAt(s, 0.5);
/** A colour's least contrast against both ends of a swatch's wash. */
export const onSwatch = (c: string, s: Swatch) => Math.min(contrast(c, s.dark), contrast(c, s.light));
/** The ink's least contrast against the swatch's wash. */
export const inkContrast = (s: Swatch) => onSwatch(s.ink, s);

/**
 * A swatch made from a video's colour, a range under it: a light colour keeps a dark ink, its range from a darker shade
 * still light enough for the ink up to the colour; a dark one keeps a white ink, made dark enough for it, from black.
 * Null for a colour that is not hex.
 */
export const swatchOf = (given: string): Swatch | null => {
  const rgb = hex(given);
  if (!rgb) return null;
  const c = toHex(rgb);
  const l = luminance(c)!;
  if (l >= 0.3) {
    let dark = c;
    for (let t = 0.6; t >= 0; t -= 0.05) {
      dark = mix(c, '#000000', t);
      if ((luminance(dark) ?? 0) >= 0.2) break;
    }
    return { dark, light: c, ink: INK_DARK };
  }
  let light = c;
  for (let t = 0; t <= 1 && (luminance(light) ?? 0) > 0.17; t += 0.05) light = mix(c, '#000000', t);
  return { dark: mix(light, '#000000', 0.85), light, ink: INK_LIGHT };
};

// ---------------------------------------------------------------- options

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const inList = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    panels: Math.round(within(o.panels, 2, 6, d.panels)),
    palette: inList(PALETTES, o.palette, d.palette),
    tag: { font: inList(TAG_FONTS, o.tag.font, d.tag.font), size: within(o.tag.size, FLOOR, 0.12, d.tag.size) },
    title: { scale: within(o.title.scale, 1.5, 1 / QUARTER, d.title.scale) },
    gap: within(o.gap, 0, 0.08, d.gap),
    lift: within(o.lift, 0, 1, d.lift),
    videoColours: o.videoColours,
    hold: within(o.hold, 0, 5, d.hold),
  };
};

/**
 * The palette drawn: the named one; with `videoColours`, its first colour from the video's accent and its key from the
 * video's hero colour, each only where it holds 4.5 (the hero only when a swatch of the palette holds it at both ends).
 */
export const paletteOf = (o: Options, colours?: Partial<TypeColours>): Palette => {
  const base = PALETTE[o.palette];
  if (!o.videoColours || !colours) return base;
  const accent = colours.accent ? swatchOf(colours.accent) : null;
  const usable = accent && inkContrast(accent) >= CONTRAST ? accent : null;
  const swatches = usable ? [usable, ...base.colours.slice(1)] : base.colours;
  const hero = colours.hero && hex(colours.hero) && swatches.some(s => onSwatch(colours.hero!, s) >= CONTRAST) ? toHex(hex(colours.hero)!) : null;
  const key = hero ?? base.key;
  // the key must still have a swatch to stand on
  return { colours: swatches.some(s => onSwatch(key, s) >= CONTRAST) ? swatches : base.colours, key: swatches.some(s => onSwatch(key, s) >= CONTRAST) ? key : base.key };
};

// ---------------------------------------------------------------- words

/** Letters and digits only, lower case. */
const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when it has them, else its text spread evenly over its time. */
export const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const own = (line.words ?? []).filter(w => typeof w.text === 'string' && w.text.trim() && Number.isFinite(w.start));
  if (own.length) return own.map(w => ({ text: w.text.trim(), start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const start = Number.isFinite(line.start) ? line.start : 0;
  const end = Math.max(Number.isFinite(line.end) ? line.end : start, start + 0.3);
  const step = (end - start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: start + i * step, end: start + (i + 1) * step }));
};

/** Which of a line's words its htmlText marks with <b>; a line whose words are all marked counts as having none. */
export const marksOf = (line: LyricLine, words: string[]): boolean[] => {
  const none = words.map(() => false);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b>/i.test(html)) return none;
  const marked: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
  }
  let out: boolean[];
  if (marked.length === words.length) out = marked;
  else {
    const set = new Set<string>();
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (bare(w)) set.add(bare(w));
    out = words.map(w => set.has(bare(w)));
  }
  return out.every(Boolean) ? none : out;
};

/** A sung word in the song's order, with its line. `marked` is set on a line's first run of marked words only (its title). */
export type Word = { text: string; start: number; end: number; lineId: string; lineIx: number; first: boolean; last: boolean; lineEnd: number; marked: boolean };

/** The song's words in sung order (a line with no text is left out), each in capitals. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const shown = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => typeof l.text === 'string' && l.text.trim() && Number.isFinite(l.start))
    .sort((a, b) => a.l.start - b.l.start || a.i - b.i)
    .map(({ l }) => l);
  const out: (Word & { order: number })[] = [];
  shown.forEach((line, lineIx) => {
    const timed = timedWords(line);
    if (!timed.length) return;
    const marks = marksOf(
      line,
      timed.map(w => w.text),
    );
    const runEnd = marks.findIndex((m, k) => !m && marks.slice(0, k).some(Boolean));
    if (runEnd >= 0) for (let k = runEnd; k < marks.length; k++) marks[k] = false;
    const lineEnd = Math.max(Number.isFinite(line.end) ? line.end : line.start, ...timed.map(w => w.end));
    timed.forEach((w, k) =>
      out.push({
        text: w.text.toLocaleUpperCase(),
        start: Math.max(0, w.start),
        end: Math.max(0, w.end),
        lineId: line.id,
        lineIx,
        first: k === 0,
        last: k === timed.length - 1,
        lineEnd,
        marked: marks[k],
        order: out.length,
      }),
    );
  });
  return out.sort((a, b) => a.start - b.start || a.order - b.order);
};

// ---------------------------------------------------------------- panels and their times

/** A panel's words and times: drawn after `from` (its words riding on it), at rest and readable from `land`. */
export type Timed = {
  id: string;
  words: Word[];
  from: number;
  land: number;
  /** The title's words (first and last index in `words`: it starts the panel), or null for a tag panel. */
  title: [number, number] | null;
};

/** The frame steps the plan works in at a frame rate: the slide, the least time between arrivals, the least whole time. */
export const stepsOf = (fps: number) => {
  const frame = 1 / fps;
  const enterF = Math.max(2, Math.ceil(ENTER * fps - 1e-6));
  const wholeF = Math.ceil(WHOLE * fps - 1e-6);
  // arrivals at least a third of a second apart (so never 4 in a second), and far enough for a panel to stand whole 0.25 s
  // before the next comes
  const gapF = Math.max(Math.ceil(fps / ARRIVAL_CAP - 1e-6), enterF + wholeF - 1);
  return { frame, enterF, enter: enterF * frame, wholeF, gap: gapF * frame, gapF };
};

/** The beats' times of a manifest (`{ t }` items or plain numbers). */
const beatsOf = (list: unknown): number[] =>
  (Array.isArray(list) ? list : [])
    .map(b => (typeof b === 'number' ? b : (b as { t?: unknown } | null)?.t))
    .filter((b): b is number => typeof b === 'number' && Number.isFinite(b))
    .sort((a, b) => a - b);

/**
 * The panels and their times, from the words alone. A panel slides in from LEAD before its first word, lands ENTER
 * later, and arrives at least a third of a second after the panel before it (so at most 3 arrive in any second). Words
 * are dealt to panels in sung order: a word starts a new panel when that panel would land no more than 0.12 s after the
 * word is sung; else it joins the panel before (at most 3 words), and it must join where a new panel would land over
 * 0.2 s late. A word sung 0.5 s or more after the one before, or one that would be drawn over 0.4 s before it is sung,
 * never joins. The first word of a line, and a title's first word, start a panel unless that panel would be over 0.2 s
 * late. With beats, a new panel lands on the nearest beat from 0.15 s before its word to 0.12 s after it.
 *
 * `deadline(w)`: the latest a panel holding w may land (before another part's line, it must still stand whole and the
 * grid leave). A panel that would land later comes earlier where the 0.4 s early bound allows, or its word joins the
 * panel before.
 */
export const timeline = (words: Word[], fps: number, beats: number[], deadline: (w: Word) => number = () => Infinity): Timed[] => {
  const { frame, enter, gap } = stepsOf(fps);
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  const down = (t: number) => Math.floor(t * fps + 1e-6) / fps;
  const out: Timed[] = [];
  let cur: { words: Word[]; from: number } | null = null;
  const fromFor = (w: Word, prevFrom: number) => Math.max(0, up(Math.max(w.start - LEAD, prevFrom + gap)));
  const fromOf = (w: Word, prevFrom: number, next?: Word) => {
    let from = fromFor(w, prevFrom);
    const lowest = Math.max(prevFrom + gap, w.start - LATE - frame, 0);
    const limit = Math.min(next?.first ? down(next.start + LATE - enter - gap) : Infinity, down(deadline(w) - enter));
    if (from > limit + 1e-9) from = Math.max(limit, up(Math.max(lowest, w.start - EARLY - frame)));
    if (from > limit + 1e-9) from = fromFor(w, prevFrom);
    const lo = Math.max(lowest, w.start - BEAT_EARLY - enter);
    const hi = Math.min(w.start + SOFT_LATE - enter, limit);
    let best = Infinity;
    for (const b of beats) {
      const f = up(b - enter);
      if (f < lo - 1e-9 || f > hi + 1e-9) continue;
      if (Math.abs(f - from) < Math.abs(best - from)) best = f;
    }
    return Number.isFinite(best) ? best : from;
  };
  const close = (c: { words: Word[]; from: number }) => {
    let title: [number, number] | null = null;
    if (c.words[0].marked) {
      let b = 0;
      while (b + 1 < c.words.length && c.words[b + 1].marked) b++;
      title = [0, b];
    }
    out.push({ id: `${c.words[0].lineId}:${out.length}`, words: c.words, from: c.from, land: c.from + enter, title });
  };
  words.forEach((w, j) => {
    const next = words[j + 1];
    if (!cur) {
      cur = { words: [w], from: fromOf(w, -Infinity, next) };
      return;
    }
    const c: { words: Word[]; from: number } = cur;
    const k = c.words.length;
    const before = c.words[k - 1];
    const joinable = (most: number) => w.start - before.start < APART - 1e-9 && w.start <= c.from + frame + EARLY + 1e-9 && k < most;
    const own = fromOf(w, c.from, next);
    const late = own + enter - w.start;
    const starts = w.first || (w.marked && !before.marked);
    let join = starts ? late > LATE + 1e-9 && joinable(HARD_WORDS) : (late > SOFT_LATE + 1e-9 && joinable(MOST_WORDS)) || (late > LATE + 1e-9 && joinable(HARD_WORDS));
    // a marked word after a marked word stays with its title
    if (w.marked && before.marked && c.words[0].marked && joinable(HARD_WORDS)) join = true;
    // look one step ahead: a line's last word joins the panel before it when a panel of its own would leave the next
    // line's first word no panel of its own in time
    if (!join && !starts && next?.first && joinable(MOST_WORDS)) {
      const lateNext = (from: number) => fromFor(next, from) + enter - next.start;
      if (lateNext(own) > LATE + 1e-9 && lateNext(c.from) <= LATE + 1e-9) join = true;
    }
    // before another part's line: a panel that cannot land in time to stand whole joins the panel before
    if (!join && own + enter > deadline(w) + 1e-9 && joinable(HARD_WORDS)) join = true;
    if (join) c.words.push(w);
    else {
      close(c);
      cur = { words: [w], from: own };
    }
  });
  if (cur) close(cur);
  return out;
};

// ---------------------------------------------------------------- the grid

export type Rect = { x: number; y: number; w: number; h: number };
export type Side = 'left' | 'right' | 'top' | 'bottom';
/** A row of a tag or a title, placed at rest in frame pixels (its top-left; its box is `size` high). */
export type TextRow = { text: string; x: number; y: number; w: number };
/**
 * Where a panel's piece of the picture is (`cropOf`): its centre `cx`, `cy` as shares of the frame (each in the middle
 * third, 1/3 to 2/3) and its height `h` as a share of the frame's (CROP_LEAST to CROP_MOST).
 */
export type Framing = { cx: number; cy: number; h: number };
export type Panel = {
  id: string;
  unit: Timed;
  /** The cell it slides over (its index in the run's grid and its rect, frame pixels). */
  cell: number;
  x: number;
  y: number;
  w: number;
  h: number;
  swatch: Swatch;
  side: Side;
  framing: Framing;
  /** Its piece of the picture, frame pixels (`cropOf`). */
  crop: Rect;
  tagSize: number;
  tags: TextRow[];
  /** The title: its rows, size and whether it takes the key colour (else its swatch's ink). */
  title: { rows: TextRow[]; size: number; key: boolean } | null;
  /** When the next panel over the same cell has landed (this one is under it from then), or Infinity. */
  hidden: number;
  /** Its words show until here: the next block's first landing, or the grid's end. */
  wordsEnd: number;
};
export type Block = { id: string; panels: Panel[]; from: number };
/** A run of singing with one grid: its cells, its blocks, and when it slides out. */
export type Run = { id: string; cells: Rect[]; blocks: Block[]; from: number; exitAt: number; exitFor: number; gone: number };
export type StylePlan = { runs: Run[]; o: Options; region: Region; frame: number; palette: Palette };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => clamp(Math.min(region.width, region.height) * 0.02, 2, 24);

/**
 * The grid: the box split into `count` cells, each cut taking the biggest cell across its longer side at a seeded
 * share (0.38 to 0.62), the gutter between. The first cut keeps one cell bigger, for the title.
 */
export const gridOf = (box: Rect, count: number, gap: number, r: () => number): Rect[] => {
  let cells: Rect[] = [box];
  while (cells.length < count) {
    let i = 0;
    for (let k = 1; k < cells.length; k++) if (cells[k].w * cells[k].h > cells[i].w * cells[i].h) i = k;
    const c = cells[i];
    const big = cells.length === 1 ? 0.56 + 0.08 * r() : 0.38 + 0.24 * r();
    const share = r() < 0.5 ? big : 1 - big;
    let a: Rect;
    let b: Rect;
    if (c.w >= c.h) {
      const w = (c.w - gap) * share;
      a = { x: c.x, y: c.y, w, h: c.h };
      b = { x: c.x + w + gap, y: c.y, w: c.w - w - gap, h: c.h };
    } else {
      const h = (c.h - gap) * share;
      a = { x: c.x, y: c.y, w: c.w, h };
      b = { x: c.x, y: c.y + h + gap, w: c.w, h: c.h - h - gap };
    }
    cells = [...cells.slice(0, i), a, b, ...cells.slice(i + 1)];
  }
  return cells;
};

/** A crop's least and most height, as a share of the frame's: big pieces, so each holds some of the picture's middle. */
export const CROP_LEAST = 0.65;
export const CROP_MOST = 1;
/** The most two edge-sharing cells' crops overlap at rest (intersection over union). */
export const CROP_IOU = 0.6;
/** The seeded tries a crop takes the one nearest the picture's middle from (more while none is within CROP_IOU). */
export const CROP_TRIES = 48;
/** The frame a plan assumes when it is not given one. */
export const FRAME = { width: 1920, height: 1080 };

/**
 * The piece of the picture a panel shows, in frame pixels: a rect of the cell's shape, `f.h` of the frame high (smaller
 * where it would be wider than the frame), centred on (`f.cx`, `f.cy`) of the frame, which lie in its middle third (a
 * crop over two thirds of the frame is kept inside it, its centre still in the middle third). Where the
 * cell sits in the region plays no part: every panel is a piece of the picture's middle, so a cover that is dark at its
 * edges (and under the type region) still shows its lit part in every panel. The picture's pixels are never read.
 */
export const cropOf = (cell: Rect, f: Framing, frame: { width: number; height: number }): Rect => {
  const aspect = cell.w / Math.max(1e-6, cell.h);
  let h = frame.height * f.h;
  let w = h * aspect;
  const most = Math.min(1, frame.width / w, frame.height / h);
  w *= most;
  h *= most;
  const cx = frame.width * clamp(f.cx, 1 / 3, 2 / 3);
  const cy = frame.height * clamp(f.cy, 1 / 3, 2 / 3);
  return { x: clamp(cx - w / 2, 0, frame.width - w), y: clamp(cy - h / 2, 0, frame.height - h), w, h };
};

/** Intersection over union of two rects, 0 to 1. */
export const iouOf = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i);
};

/** The cells that share an edge with each cell (across a gutter of `gap`, with a pixel's room), by index. */
export const neighboursOf = (cells: Rect[], gap: number): number[][] =>
  cells.map((a, i) =>
    cells
      .map((b, j) => ({ b, j }))
      .filter(({ b, j }) => {
        if (j === i) return false;
        const room = gap + 1;
        const xOver = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1;
        const yOver = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
        const xTouch = Math.abs(a.x + a.w - b.x) <= room || Math.abs(b.x + b.w - a.x) <= room;
        const yTouch = Math.abs(a.y + a.h - b.y) <= room || Math.abs(b.y + b.h - a.y) <= room;
        return (xTouch && yOver) || (yTouch && xOver);
      })
      .map(({ j }) => j),
  );

/** A row's words: rows never mix two lines, and a word wider than the row is broken by letters. */
const wrap = (words: Word[], width: number, size: number, measure: Measure): string[] => {
  const rows: { line: number; text: string }[] = [];
  for (const w of words) {
    const row = rows[rows.length - 1];
    if (row && row.line === w.lineIx && measure(`${row.text} ${w.text}`, size) <= width) row.text = `${row.text} ${w.text}`;
    else if (measure(w.text, size) <= width) rows.push({ line: w.lineIx, text: w.text });
    else {
      let piece = '';
      for (const ch of [...w.text]) {
        if (piece && measure(piece + ch, size) > width) {
          rows.push({ line: w.lineIx, text: piece });
          piece = '';
        }
        piece += ch;
      }
      if (piece) rows.push({ line: w.lineIx, text: piece });
    }
  }
  return rows.map(r => r.text);
};

/**
 * The plan. The song's words are dealt to panels (`timeline`); the panels are grouped into blocks: a line starts a new
 * block (a long line splits into blocks of up to `panels` panels, as even as they can be), unless a third pass over
 * standing words would start within a second (then its panels join the block before while it has a free cell). Blocks
 * that follow each other with no gap share a run: one grid of `panels` cells. A block's panels each take a cell (a
 * title the biggest free one, washed in a colour that holds the key; a tag one it fits at its size; a cell with a colour
 * no panel beside it stands in first), in a colour no edge-sharing cell stands in, showing a piece of the picture's
 * middle that overlaps the pieces beside it by at most CROP_IOU, sliding over it
 * from a side; the earlier block's words go as the new block's first panel lands, its panels staying as plain coloured
 * panels of the picture until a new panel lands over them. In a gap the grid slides out after its reading time (1 s
 * after its last word is whole, at least to its line's end, the hold added; at most 1.5 s after); in a score it has gone
 * 0.2 s and a frame before the next line of another part, which wins over the 0.25 s whole time where both cannot hold.
 * A line with no text is left out; word times are not needed. An option of the wrong kind falls back to its default.
 *
 * `measureTitle` measures the title's face (the scene's real one; the tests use the stand-in for both).
 */
export const plan = ({
  lines,
  region,
  options,
  manifest,
  fps,
  measure,
  measureTitle,
  colours,
  frameSize,
}: PlanInput<Options> & { measureTitle?: Measure; colours?: Partial<TypeColours>; frameSize?: { width: number; height: number } }): StylePlan => {
  const FR = frameSize && frameSize.width > 0 && frameSize.height > 0 ? frameSize : FRAME;
  const o = trusted(options);
  const titleMeasure = measureTitle ?? measure;
  const { frame, wholeF } = stepsOf(fps);
  const minWhole = (wholeF - 1) * frame;
  const palette = paletteOf(o, colours);
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  const minExit = 2 * frame;

  // the next line of any part after a line (manifest.lyrics): when it is another part's, the grid has gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => typeof l.text === 'string' && l.text.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const lineStart = new Map(lines.map(l => [l.id, l.start]));
  const boundOf = (lineId: string) => {
    const start = lineStart.get(lineId) ?? -Infinity;
    const next = all.find(l => l.start > start + 1e-6 && l.id !== lineId);
    return next && !own.has(next.id) ? next.start - PART_MARGIN - frame : Infinity;
  };
  const words = wordsOf(lines);
  const units = timeline(words, fps, beatsOf(manifest.beats?.list), w => boundOf(w.lineId) - WHOLE - minExit);
  const P = o.panels;

  /** When panels leave when nothing comes: reading time after the last word is whole, at least to its line's end, the hold added; at most CLEAR after. */
  const naturalEnd = (us: Timed[]) => {
    const ws = us.flatMap(u => u.words);
    const lastWord = ws[ws.length - 1];
    const sung = Math.max(...ws.map(w => w.end), lastWord.last ? lastWord.lineEnd : 0);
    const ready = Math.max(...us.map(u => u.land));
    return up(Math.min(Math.max(sung, ready + LAST_READ) + o.hold, Math.max(sung, ready + WHOLE) + CLEAR + o.hold));
  };
  const boundOfUnits = (us: Timed[]) => Math.min(...us.flatMap(u => u.words.map(w => boundOf(w.lineId))));

  // ---- blocks and runs
  type Group = { units: Timed[]; cap: number };
  const runs: Group[][] = [];
  const passes: number[] = [];
  const sizesFor = (q: number) => {
    let n = 0;
    while (q + n < units.length && units[q + n].words[0].lineIx === units[q].words[0].lineIx) n++;
    if (n <= P) return [P];
    const k = Math.ceil(n / P);
    return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  };
  let sizes: number[] = [];
  units.forEach((u, q) => {
    const run = runs[runs.length - 1];
    const cur = run?.[run.length - 1];
    const newLine = q > 0 && u.words[0].lineIx !== units[q - 1].words[0].lineIx;
    if (!cur || newLine) sizes = sizesFor(q);
    const runUnits = run?.flatMap(g => g.units) ?? [];
    const away = !cur || u.from >= naturalEnd(cur.units) + EXIT + BRIDGE - 1e-9 || u.from + EXIT > boundOfUnits(runUnits) + 1e-9;
    if (away) {
      runs.push([{ units: [u], cap: sizes.shift() ?? P }]);
      return;
    }
    let start = newLine || cur.units.length >= cur.cap;
    const fu = Math.round(u.from * fps);
    if (start && cur.units.length < P && passes.filter(p => p > fu - fps).length >= PASS_CAP) start = false;
    if (start) {
      passes.push(fu);
      run.push({ units: [u], cap: sizes.shift() ?? P });
    } else cur.units.push(u);
  });

  // ---- each run laid out
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region);
  const box: Rect = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const gap = o.gap * short;
  const floor = FLOOR * short;
  const titleSwatches = palette.colours.filter(s => onSwatch(palette.key, s) >= CONTRAST);
  const tagSwatches = palette.colours;

  const out: Run[] = runs.map((groups, ri) => {
    const runUnits = groups.flatMap(g => g.units);
    const rr = rng(hash(`${runUnits[0].id}|${runUnits[0].words.map(w => w.text).join(' ')}|${P}`));
    const cells = gridOf(box, P, gap, rr);
    const area = (c: Rect) => c.w * c.h;
    const occupant: (Panel | null)[] = cells.map(() => null);
    // what stands in each cell at rest as panels are placed in order (a panel's neighbours when it lands)
    const resting: (Panel | null)[] = cells.map(() => null);
    const near = neighboursOf(cells, gap);
    const blocks: Block[] = groups.map((g, gi) => {
      const r = rng(hash(`${g.units[0].id}|${g.units.map(u => u.words.map(w => w.text).join(' ')).join('|')}`));
      const vertical: 'top' | 'bottom' = r() < 0.5 ? 'top' : 'bottom';
      const horizontal: 'left' | 'right' = r() < 0.7 ? 'left' : 'right';
      const used = new Set<number>();
      const titleLater = (i: number) => g.units.slice(i + 1).some(u => u.title);
      let lastSwatch: Swatch | null = null;
      const panels = g.units.map((u, i): Panel => {
        const tagWords = u.title ? u.words.slice(u.title[1] + 1) : u.words;
        /** The tag size a cell gives: the option's, smaller only to fit, never under the floor; null where it does not fit at the floor. */
        const sizeIn = (c: Rect): number | null => {
          for (let size = Math.max(floor, o.tag.size * short); ; size = Math.max(floor, size * 0.94)) {
            const pad = 0.55 * size;
            const rows = wrap(tagWords, c.w - 2 * pad, size, measure);
            const titleH = u.title ? Math.max(size, Math.min(o.title.scale * size, c.h * 0.3)) : 0;
            const fits = rows.every(t => measure(t, size) <= c.w - 2 * pad + 1e-6) && rows.length * size * PITCH + titleH <= c.h - 2 * pad + 1e-6;
            if (fits) return size;
            if (size <= floor + 1e-9) return null;
          }
        };
        const free = cells.map((_, k) => k).filter(k => !used.has(k));
        // a cell where some colour is not standing in a cell beside it (with three colours a cell can have them all round it)
        const colourFree = (k: number) => palette.colours.some(s => !near[k].some(n => resting[n]?.swatch === s));
        const biggestOf = (ks: number[]) => ks.reduce((a, k) => (area(cells[k]) > area(cells[a]) ? k : a), ks[0]);
        const biggest = biggestOf(free);
        let cell: number;
        if (u.title) cell = colourFree(biggest) || !free.some(colourFree) ? biggest : biggestOf(free.filter(colourFree));
        else {
          const pool = titleLater(i) && free.length > 1 ? free.filter(k => k !== biggest) : free;
          const scored = pool.map(k => {
            const s = sizeIn(cells[k]);
            const occ = occupant[k];
            return { k, s, score: (colourFree(k) ? 100 : 0) + (s === null ? 0 : s >= o.tag.size * short - 1e-6 ? 2 : 1) * 10 + (occ ? 0 : 3) - (occ ? occ.unit.from / 1000 : 0) + r() };
          });
          scored.sort((a, b) => b.score - a.score);
          cell = scored[0].k;
        }
        used.add(cell);
        const rect = cells[cell];
        // colour: never the colour of a panel standing in a cell that shares an edge with this one; a title on a swatch
        // that holds the key where one is free (else on a free one, in its ink), tags on any, not two alike in a row
        const taken = new Set(near[cell].map(k => resting[k]?.swatch).filter((s): s is Swatch => !!s));
        const freeOf = (list: Swatch[]) => list.filter(s => !taken.has(s));
        const firstOf = (...lists: Swatch[][]) => lists.find(l => l.length) ?? tagSwatches;
        const choices = u.title
          ? firstOf(freeOf(titleSwatches).filter(s => s !== lastSwatch), freeOf(titleSwatches), freeOf(tagSwatches).filter(s => s !== lastSwatch), freeOf(tagSwatches))
          : firstOf(freeOf(tagSwatches).filter(s => s !== lastSwatch), freeOf(tagSwatches));
        const swatch = choices[Math.floor(r() * choices.length)];
        lastSwatch = swatch;
        const sides: Side[] = ['left', 'right', 'top', 'bottom'];
        const side = sides[Math.floor(r() * 4)];
        // the piece of the picture: from its middle, the centre and size seeded, the try that overlaps the crops
        // standing in edge-sharing cells least (at most CROP_IOU)
        const cr = rng(hash(`${u.id}|${r()}|${r()}|${r()}|${r()}`));
        const others = near[cell].map(k => resting[k]?.crop).filter((c): c is Rect => !!c);
        let framing: Framing = { cx: 0.5, cy: 0.5, h: CROP_MOST };
        let crop = cropOf(rect, framing, FR);
        let best = Infinity;
        // the seeded tries, then (while none is within the bar) the corners and middles of the middle third at three sizes
        const steps = [0, 0.5, 1];
        const corners = steps.flatMap(a => steps.flatMap(b => steps.map(c => ({ cx: (1 + a) / 3, cy: (1 + b) / 3, h: CROP_LEAST + (CROP_MOST - CROP_LEAST) * c }))));
        for (let n = 0; n < CROP_TRIES + corners.length && (n < CROP_TRIES || best >= 10); n++) {
          const f: Framing = n < CROP_TRIES ? { cx: 1 / 3 + cr() / 3, cy: 1 / 3 + cr() / 3, h: CROP_LEAST + (CROP_MOST - CROP_LEAST) * cr() } : corners[n - CROP_TRIES];
          const c = cropOf(rect, f, FR);
          const over = Math.max(0, ...others.map(o => iouOf(c, o)));
          // within the overlap bar, the try nearest the picture's middle; past it, the one that overlaps least
          const score = over <= CROP_IOU ? Math.hypot(f.cx - 0.5, f.cy - 0.5) : 10 + over;
          if (score < best - 1e-9) {
            best = score;
            framing = f;
            crop = c;
          }
        }
        const tagSize = sizeIn(rect) ?? floor;
        const pad = 0.55 * tagSize;
        const place = (ws: Word[], where: 'top' | 'bottom', align: 'left' | 'right'): TextRow[] => {
          if (!ws.length) return [];
          const rows = wrap(ws, rect.w - 2 * pad, tagSize, measure);
          const top = where === 'top' ? rect.y + pad : rect.y + rect.h - pad - rows.length * tagSize * PITCH + (PITCH - 1) * tagSize;
          return rows.map((text, k) => {
            const w = measure(text, tagSize);
            return { text, x: align === 'left' ? rect.x + pad : rect.x + rect.w - pad - w, y: top + k * tagSize * PITCH, w };
          });
        };
        const base = { id: u.id, unit: u, cell, ...rect, swatch, side, framing, crop, tagSize, hidden: Infinity, wordsEnd: Infinity };
        const stand = (x: Panel): Panel => (resting[cell] = x);
        if (!u.title) return stand({ ...base, tags: place(u.words, vertical, horizontal), title: null });
        // a title panel: the title big from the top left, the words after it small at the bottom right
        const after = place(tagWords, 'bottom', 'right');
        const afterH = after.length ? after.length * tagSize * PITCH + 0.35 * tagSize : 0;
        const roomW = rect.w - 2 * pad;
        const roomH = rect.h - 2 * pad - afterH;
        const texts = u.words.slice(0, u.title[1] + 1).map(w => w.text);
        const cap = o.title.scale * tagSize;
        const sizeFor = (rows: string[]) => Math.min(cap, roomH / (rows.length + (rows.length - 1) * 0.04), ...rows.map(row => roomW / Math.max(1e-6, titleMeasure(row, 1))));
        let rows = [texts.join(' ')];
        let size = sizeFor(rows);
        if (texts.length > 1) {
          const half = Math.ceil(texts.length / 2);
          const two = [texts.slice(0, half).join(' '), texts.slice(half).join(' ')];
          if (sizeFor(two) > size * 1.2) {
            rows = two;
            size = sizeFor(two);
          }
        }
        if (size < floor) {
          // too long for its cell at the floor: broken by letters into rows at the floor
          size = floor;
          rows = wrap(
            u.words.slice(0, u.title[1] + 1),
            roomW,
            size,
            titleMeasure,
          );
        }
        const titleRows = rows.map((text, k) => ({ text, x: rect.x + pad, y: rect.y + pad + k * size * 1.04, w: titleMeasure(text, size) }));
        return stand({ ...base, tags: after, title: { rows: titleRows, size, key: true } });
      });
      // the quarter rule: no title over 1/QUARTER times the smallest tag beside it
      const least = Math.min(...panels.filter(x => x.tags.length || !x.title).map(x => x.tagSize), ...panels.map(x => x.tagSize));
      for (const x of panels)
        if (x.title && x.title.size > least / QUARTER) {
          const size = Math.max(floor, least / QUARTER);
          const pad = 0.55 * x.tagSize;
          x.title = { ...x.title, size, rows: x.title.rows.map((row, k) => ({ ...row, y: x.y + pad + k * size * 1.04, w: titleMeasure(row.text, size) })) };
        }
      // the cells' panels: the one before is under this one from its landing
      for (const x of panels) {
        const prev = occupant[x.cell];
        if (prev) prev.hidden = x.unit.land;
        occupant[x.cell] = x;
      }
      return { id: `r${ri}b${gi}:${g.units[0].id}`, panels, from: g.units[0].from };
    });
    // words: a block's go as the next block's first panel lands
    blocks.forEach((b, i) => {
      const next = blocks[i + 1];
      if (next) for (const x of b.panels) x.wordsEnd = next.panels[0].unit.land;
    });
    // when the grid leaves: after its reading time, before another part's line and the song's end (the bound wins)
    const lastBlock = blocks[blocks.length - 1];
    const lastUnits = lastBlock.panels.map(x => x.unit);
    const natural = naturalEnd(lastUnits);
    const nextRun = runs[ri + 1]?.[0]?.units[0];
    const limit = Math.min(boundOfUnits(runUnits), songEnd, nextRun ? nextRun.from : Infinity);
    let exitFor = EXIT;
    let exitAt = natural;
    if (exitAt + exitFor > limit + 1e-9) {
      // the bound wins: the grid leaves in time, faster where the last words still need their whole time
      exitAt = limit - exitFor;
      const ready = Math.max(...lastUnits.map(u => u.land));
      if (exitAt < ready + minWhole - 1e-9) {
        exitFor = Math.max(minExit, limit - (ready + minWhole));
        exitAt = limit - exitFor;
      }
      exitAt = Math.max(exitAt, runUnits[0].from + frame);
      exitFor = Math.max(frame / 2, Math.min(exitFor, limit - exitAt));
    }
    const gone = exitAt + exitFor;
    for (const x of lastBlock.panels) x.wordsEnd = gone;
    return { id: `r${ri}`, cells, blocks, from: runUnits[0].from, exitAt, exitFor, gone };
  });
  const kept = out.filter(r => r.gone > r.from + frame / 2);
  return keyCapped({ runs: kept, o, region, frame, palette });
};

/** Every panel of a plan, with its block and run. */
export const panelsOf = (p: StylePlan) => p.runs.flatMap(run => run.blocks.flatMap(b => b.panels.map(panel => ({ run, b, panel }))));

/**
 * The key colour kept to KEY_CAP titles arriving in any second, on the drawn frames (a title is first drawn as its
 * panel comes in), and only on a swatch that holds it; the rest take their swatch's ink (still big).
 */
export const keyCapped = (p: StylePlan): StylePlan => {
  const fps = Math.round(1 / p.frame);
  const titles = panelsOf(p)
    .map(x => x.panel)
    .filter(x => x.title)
    .sort((a, b) => a.unit.from - b.unit.from);
  const kept: number[] = [];
  for (const panel of titles) {
    const f = Math.floor(panel.unit.from * fps + 1e-6) + 1;
    while (kept.length && kept[0] <= f - fps) kept.shift();
    const key = kept.length < KEY_CAP && onSwatch(p.palette.key, panel.swatch) >= CONTRAST;
    if (key) kept.push(f);
    panel.title = { ...panel.title!, key };
  }
  return p;
};

// ---------------------------------------------------------------- drawing at a moment

const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k: number) => clamp(k) ** 2;
const sideVector = (s: Side) => (s === 'left' ? { x: -1, y: 0 } : s === 'right' ? { x: 1, y: 0 } : s === 'top' ? { x: 0, y: -1 } : { x: 0, y: 1 });

/** A panel at a moment: its offset inside its cell (it is clipped to the cell) and whether its words show. */
export type PanelPose = { panel: Panel; run: Run; dx: number; dy: number; words: boolean };

/** Every panel drawn at song time t, bottom to top, with its pose. */
export const drawAt = (p: StylePlan, t: number): PanelPose[] => {
  const out: PanelPose[] = [];
  for (const run of p.runs) {
    if (t <= run.from || t >= run.gone) continue;
    const leaving = t > run.exitAt + 1e-9 ? easeIn((t - run.exitAt) / run.exitFor) : 0;
    const shown = run.blocks
      .flatMap(b => b.panels)
      .filter(x => t > x.unit.from + 1e-9 && t < x.hidden - 1e-9)
      .sort((a, b) => a.unit.from - b.unit.from);
    for (const panel of shown) {
      const v = sideVector(panel.side);
      // frame times are a frame's index over fps: compared to plan times with a hair's room
      const arriving = t >= panel.unit.land - 1e-9 ? 0 : 1 - easeOut((t - panel.unit.from) / (panel.unit.land - panel.unit.from));
      const k = Math.max(arriving, leaving);
      out.push({ panel, run, dx: v.x * panel.w * k, dy: v.y * panel.h * k, words: t < panel.wordsEnd - 1e-9 });
    }
  }
  return out;
};

/** A box cut to a rect, or null where nothing of it is left. */
const cut = (b: Rect, c: Rect): Rect | null => {
  const x0 = Math.max(b.x, c.x);
  const y0 = Math.max(b.y, c.y);
  const x1 = Math.min(b.x + b.w, c.x + c.w);
  const y1 = Math.min(b.y + b.h, c.y + c.h);
  return x1 - x0 > 0.5 && y1 - y0 > 0.5 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
};

/** The rows a pose draws, in frame pixels, its slide applied, before the cut to its cell. */
export const rowsOf = (pose: PanelPose): (Rect & { text: string; title: boolean })[] => {
  const { panel, dx, dy } = pose;
  const tags = panel.tags.map(r => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: panel.tagSize, text: r.text, title: false }));
  const title = panel.title ? panel.title.rows.map(r => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: panel.title!.size, text: r.text, title: true })) : [];
  return [...title, ...tags];
};

/**
 * What the style draws at song time t, in frame pixels: one box a row of a tag or of a title that shows, its slide
 * applied and cut to its cell (a panel is clipped to its cell); [] when nothing shows. Panels are graphics and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  drawAt(p, t).flatMap(pose => {
    if (!pose.words) return [];
    const out: TextBox[] = [];
    for (const r of rowsOf(pose)) {
      const b = cut(r, pose.panel);
      if (b) out.push({ ...b, text: r.text });
    }
    return out;
  });
