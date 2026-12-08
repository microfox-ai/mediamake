// panel-grid's plan: which sung words ride which panel, how the region splits into panels for each block of words, when
// each panel slides in and when the block leaves. Worked out once from the lines; pure, with no JSX, so it is tested in
// node with a stand-in measure. index.tsx only draws `drawAt(plan, t)`.
//
// A panel is a coloured window of the picture: the artwork in place under a two-colour wash (a duotone between a dark and
// a light shade of one palette colour), or the flat colour when there is no artwork. Its tag (one to three words of the
// line, in sung order) sits small in a corner of it. A line's marked word is the title: it gets a full-width band of its
// own and lands big in the key colour as it is sung.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox, TypeColours } from '../types.ts';
import { DEFAULTS, PALETTES, TAG_FONTS, WASHES, type Options } from './options.ts';

// ---------------------------------------------------------------- the numbers

/** A panel starts to slide in this long before its first word is sung, s. */
export const LEAD = 0.08;
/** A panel's slide in takes this long (whole frames, at least 2), s; its tag shows from the frame it lands. */
export const ENTER = 0.1;
/** A block's panels slide out over this long (into a gap, or pushed out by the next block), s. */
export const EXIT = 0.16;
/** Every word stands whole (its panel at rest, its tag shown) at least this long on the drawn frames, s. */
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
/** A tag takes at most this many words (more only where the panel cap leaves no other way). */
export const MOST_WORDS = 3;
export const HARD_WORDS = 6;
/** At most this many panels arrive in any one second (on the drawn frames). */
export const ARRIVAL_CAP = 3;
/** At most this many handovers (the next block's panel pushing the old block out) start in any one second. */
export const PASS_CAP = 2;
/** At most this many titles arrive in the key colour in any one second. */
export const KEY_CAP = 3;
/** A block stays at least this long after its last word is whole when no block comes, s (the hold option adds to it). */
export const LAST_READ = 1;
/** Nothing stays longer than this after its block is sung, s (the hold option adds to it). */
export const CLEAR = 1.5;
/** A gap shorter than this between a block's end and the next block is bridged: the next block pushes it out, s. */
export const BRIDGE = 0.6;
/** In a score: a block has gone this long (and a frame) before the next line of another part starts, s. */
export const PART_MARGIN = 0.2;
/** A title that lands after its panel settles from this scale over SETTLE frames (only where it is still readable in time). */
export const SETTLE_SCALE = 1.12;
export const SETTLE_FRAMES = 2;
/** A title lands this long before it is sung, s. */
export const TITLE_LEAD = 0.06;
/** No word is drawn smaller than this share of the region's shorter side (unless a word cannot fit its panel otherwise). */
export const FLOOR = 0.045;
/** Nor under this share of the biggest word beside it: the title is at most 1/0.26 times the tags. */
export const QUARTER = 0.26;
/** A tag's rows sit this many sizes apart; its letters are spaced this many ems. */
export const PITCH = 1.18;
export const TRACK = 0.06;
/** Rows: a block takes at least this many row heights of the region (a short block leaves the picture free beside it). */
export const MIN_ROWS = 2.6;
/** A title band is this many tag rows high. */
export const TITLE_ROW = 1;
/** Contrast every tag keeps against its panel (both ends of the wash) and the title against its band. */
export const CONTRAST = 4.5;

// ---------------------------------------------------------------- colours

/** One panel colour: the wash runs from `dark` (where the picture is dark) to `light` (where it is light); `ink` is its tags' colour. */
export type Swatch = { dark: string; light: string; ink: string };
export type Palette = { colours: Swatch[]; band: Swatch; key: string };

const INK_DARK = '#0b0b0f';
const INK_LIGHT = '#ffffff';

/**
 * The named palettes. Every swatch's ink keeps a contrast of 4.5 or more against both ends of its wash (so against any
 * colour of it: `dark` is at or under `light` in every channel, and the wash keeps between them). The band is the title's,
 * near black, so the key colour stands on it.
 */
export const PALETTE: Record<(typeof PALETTES)[number], Palette> = {
  bebop: {
    colours: [
      { dark: '#06143c', light: '#2a5ad8', ink: INK_LIGHT }, // blue
      { dark: '#3c0404', light: '#d2201a', ink: INK_LIGHT }, // red
      { dark: '#a07e00', light: '#ffd84a', ink: INK_DARK }, // yellow
      { dark: '#1e0638', light: '#8a34dc', ink: INK_LIGHT }, // purple
      { dark: '#c86a00', light: '#ffae48', ink: INK_DARK }, // orange
      { dark: '#138c94', light: '#6ef2ee', ink: INK_DARK }, // teal
    ],
    band: { dark: '#060608', light: '#26262c', ink: INK_LIGHT },
    key: '#ffd23f',
  },
  signal: {
    colours: [
      { dark: '#420000', light: '#d81208', ink: INK_LIGHT }, // red
      { dark: '#8e8a84', light: '#f4f1ea', ink: INK_DARK }, // off-white
      { dark: '#101012', light: '#3a3a40', ink: INK_LIGHT }, // grey
    ],
    band: { dark: '#050506', light: '#141418', ink: INK_LIGHT },
    key: '#ff3b30',
  },
};

const hex = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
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
/** The flat colour of a panel with no artwork: most of the way to the colour a dark picture takes in the wash. */
export const flatOf = (s: Swatch, wash: Options['wash'] = 'negative') => mix(s.dark, s.light, wash === 'negative' ? 0.8 : 0.35);
/** The ink's least contrast against the swatch's wash. */
export const inkContrast = (s: Swatch) => Math.min(contrast(s.ink, s.dark), contrast(s.ink, s.light));

/**
 * A swatch made from a video's colour: a light colour keeps a dark ink and a darker shade under it (still light enough for
 * the dark ink); a dark one keeps a white ink, made darker where it must be, with a deep shade under it. Null for a colour
 * that is not hex.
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
  return { dark: mix(light, '#000000', 0.7), light, ink: INK_LIGHT };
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
    wash: inList(WASHES, o.wash, d.wash),
    tag: { font: inList(TAG_FONTS, o.tag.font, d.tag.font), size: within(o.tag.size, FLOOR, 0.12, d.tag.size) },
    title: { scale: within(o.title.scale, 1.5, 1 / QUARTER, d.title.scale) },
    gap: within(o.gap, 0, 0.08, d.gap),
    videoColours: o.videoColours,
    hold: within(o.hold, 0, 5, d.hold),
  };
};

/** The palette drawn: the named one, its first colour from the video's accent and its key from the video's hero colour when asked and readable. */
export const paletteOf = (o: Options, colours?: Partial<TypeColours>): Palette => {
  const base = PALETTE[o.palette];
  if (!o.videoColours || !colours) return base;
  const accent = colours.accent ? swatchOf(colours.accent) : null;
  const usable = accent && inkContrast(accent) >= CONTRAST ? accent : null;
  const hero = colours.hero && luminance(colours.hero) !== null && Math.min(contrast(colours.hero, base.band.dark), contrast(colours.hero, base.band.light)) >= CONTRAST ? colours.hero : null;
  return { colours: usable ? [usable, ...base.colours.slice(1)] : base.colours, band: base.band, key: hero ?? base.key };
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

/** A sung word in the song's order, with its line. */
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
    // one title a line: its first run of marked words (a later mark is set as a tag)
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
  // overlapping lines: every word keeps its place in the order it is sung
  return out.sort((a, b) => a.start - b.start || a.order - b.order);
};

// ---------------------------------------------------------------- panels and their times

/** A panel's words and times: drawn after `from`, at rest with its tag from `land`; its title lands at `titleAt` and is whole from `titleWhole`. */
export type Timed = {
  id: string;
  words: Word[];
  from: number;
  land: number;
  /** The title's words (first and last index in `words`), or null for a tag panel. */
  title: [number, number] | null;
  titleAt: number;
  titleWhole: number;
  /** Every word of it is whole from here. */
  ready: number;
};

/** The frame steps the plan works in at a frame rate: the slide in, the least time between arrivals, and the least whole time. */
export const stepsOf = (fps: number) => {
  const frame = 1 / fps;
  const enterF = Math.max(2, Math.ceil(ENTER * fps - 1e-6));
  const wholeF = Math.ceil(WHOLE * fps - 1e-6);
  // arrivals at least a third of a second apart (so never 4 in a second), and far enough for a panel to stand whole 0.25 s
  // before the next comes: the old one is still at rest on the frame the next one starts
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
 * The panels and their times, from the words alone. A panel slides in from LEAD before its first word, lands (its tag
 * shows) ENTER later, and arrives at least a third of a second after the panel before it (so at most 3 arrive in any
 * second). Words are dealt to panels in sung order: a word starts a new panel when that panel would land no more than
 * 0.12 s after the word is sung; else it joins the panel before (at most 3 words), and it must join where a new panel
 * would land over 0.2 s late. A word sung 0.5 s or more after the one before, or one that would be drawn over 0.4 s
 * before it is sung, never joins. The first word of a line starts a new panel unless that panel would be over 0.2 s
 * late. With beats, a new panel lands on the nearest beat from 0.15 s before its word to 0.12 s after it. A panel's marked
 * words are its title (a line's first run of marked words): they land as the first of them is sung.
 */
export const timeline = (words: Word[], fps: number, beats: number[]): Timed[] => {
  const { frame, enter, gap } = stepsOf(fps);
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  const out: Timed[] = [];
  let cur: { words: Word[]; from: number } | null = null;
  const down = (t: number) => Math.floor(t * fps + 1e-6) / fps;
  const fromFor = (w: Word, prevFrom: number) => Math.max(0, up(Math.max(w.start - LEAD, prevFrom + gap)));
  /**
   * When a panel for word w comes in after one that came at prevFrom: LEAD before w, or as soon as the gap allows. When
   * the next word starts a line, the panel comes earlier where it can (its first frame never over 0.2 s before w), so
   * the line can still start a panel of its own in time. With beats it lands on the nearest beat from 0.15 s before w to
   * 0.12 s after it, within the same bound.
   */
  const fromOf = (w: Word, prevFrom: number, next?: Word) => {
    let from = fromFor(w, prevFrom);
    const limit = next?.first ? down(next.start + LATE - enter - gap) : Infinity;
    if (from > limit + 1e-9) from = Math.max(limit, up(Math.max(prevFrom + gap, w.start - LATE - frame, 0)));
    const lo = Math.max(prevFrom + gap, w.start - BEAT_EARLY - enter, w.start - LATE - frame, 0);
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
    const land = c.from + enter;
    const a = c.words.findIndex(w => w.marked);
    let title: [number, number] | null = null;
    let titleAt = land;
    let titleWhole = land;
    if (a >= 0) {
      let b = a;
      for (let k = a; k < c.words.length; k++) if (c.words[k].marked) b = k;
      title = [a, b];
      const sung = c.words[a].start;
      titleAt = Math.max(land, up(sung - TITLE_LEAD));
      const settle = titleAt > land + 1e-9 && titleAt + SETTLE_FRAMES * frame <= sung + LATE + 1e-9 ? SETTLE_FRAMES * frame : 0;
      titleWhole = titleAt + settle;
    }
    out.push({ id: `${c.words[0].lineId}:${out.length}`, words: c.words, from: c.from, land, title, titleAt, titleWhole, ready: Math.max(land, titleWhole) });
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
    let join = w.first ? late > LATE + 1e-9 && joinable(HARD_WORDS) : (late > SOFT_LATE + 1e-9 && joinable(MOST_WORDS)) || (late > LATE + 1e-9 && joinable(HARD_WORDS));
    // look one step ahead: a line's last word joins the panel before it when a panel of its own would leave the next
    // line's first word no panel of its own in time
    if (!join && !w.first && next?.first && joinable(MOST_WORDS)) {
      const lateNext = (from: number) => fromFor(next, from) + enter - next.start;
      if (lateNext(own) > LATE + 1e-9 && lateNext(c.from) <= LATE + 1e-9) join = true;
    }
    if (join) c.words.push(w);
    else {
      close(c);
      cur = { words: [w], from: fromOf(w, c.from, next) };
    }
  });
  if (cur) close(cur);
  return out;
};

// ---------------------------------------------------------------- blocks

export type Side = 'left' | 'right' | 'top' | 'bottom' | 'wipe';
/** A row of a tag or a title, placed at rest in frame pixels (its top-left; its box is `size` high). */
export type TextRow = { text: string; x: number; y: number; w: number };
export type Panel = {
  id: string;
  unit: Timed;
  /** At rest, frame pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
  swatch: Swatch;
  /** The side it slides in from (and out to, into a gap); a panel with no free side opens like a wipe from its left. */
  side: Side;
  tags: TextRow[];
  /** The title: its rows, size, whether it takes the key colour, and the scale it settles from (kept inside its band). */
  title: { rows: TextRow[]; size: number; key: boolean; grow: number } | null;
};
export type Block = {
  id: string;
  panels: Panel[];
  tagSize: number;
  from: number;
  /** It starts to leave at `exitAt`, over `exitFor` seconds, and has gone at `gone`. */
  exitAt: number;
  exitFor: number;
  gone: number;
  /** pushed out by the next block (all its panels together, the way the next block's first panel travels), or leaving into a gap. */
  exit: 'push' | 'leave';
  push: { x: number; y: number };
};
export type StylePlan = { blocks: Block[]; o: Options; region: Region; frame: number; palette: Palette };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => clamp(Math.min(region.width, region.height) * 0.02, 2, 24);

/** A tag's words in rows no wider than `width` (a row never mixes two lines). */
const wrap = (words: Word[], width: number, size: number, measure: Measure): string[][] => {
  const rows: Word[][] = [];
  for (const w of words) {
    const row = rows[rows.length - 1];
    if (row && row[row.length - 1].lineIx === w.lineIx && measure([...row, w].map(x => x.text).join(' '), size) <= width) row.push(w);
    else rows.push([w]);
  }
  return rows.map(r => r.map(x => x.text));
};

type Rect = { x: number; y: number; w: number; h: number };

/**
 * The grid of one block: its panels in sung order, top to bottom and left to right. A title panel is a band across the
 * whole width; tag panels share rows, two to a row (three when `panels` is 5 or more), a lone one a seeded width from
 * half to the whole row against the left or the right. The rows take their share of the region (a short block leaves the
 * picture free above or below it), at a seeded height.
 */
const gridOf = (units: Timed[], box: Rect, gap: number, perRow: number, r: () => number): Rect[] => {
  const rows: number[][] = [];
  let run: number[] = [];
  const flush = () => {
    if (!run.length) return;
    const count = Math.ceil(run.length / perRow);
    const sizes = Array.from({ length: count }, (_, i) => Math.floor(run.length / count) + (i < run.length % count ? 1 : 0));
    // the larger rows first or last, by the seed
    if (r() < 0.5) sizes.reverse();
    let at = 0;
    for (const s of sizes) {
      rows.push(run.slice(at, at + s));
      at += s;
    }
    run = [];
  };
  units.forEach((u, i) => {
    if (u.title) {
      flush();
      rows.push([i]);
    } else run.push(i);
  });
  flush();
  const weights = rows.map(row => (units[row[0]].title ? TITLE_ROW : 0.85 + 0.3 * r()));
  const sum = weights.reduce((a, b) => a + b, 0);
  const free = box.h - gap * (rows.length - 1);
  const unit = free / Math.max(sum, MIN_ROWS);
  const height = unit * sum + gap * (rows.length - 1);
  const align = r();
  let y = box.y + (align < 0.34 ? 0 : align < 0.67 ? (box.h - height) / 2 : box.h - height);
  const out: Rect[] = new Array(units.length);
  rows.forEach((row, ri) => {
    const h = unit * weights[ri];
    if (row.length === 1) {
      const full = units[row[0]].title || rows.length === 1 ? 1 : 0.55 + 0.45 * r();
      const w = box.w * Math.min(1, full > 0.93 ? 1 : full);
      out[row[0]] = { x: r() < 0.5 ? box.x : box.x + box.w - w, y, w, h };
    } else {
      const shares = row.map(() => 0.75 + 0.5 * r());
      const total = shares.reduce((a, b) => a + b, 0);
      const free = box.w - gap * (row.length - 1);
      let x = box.x;
      row.forEach((i, k) => {
        const w = (free * shares[k]) / total;
        out[i] = { x, y, w, h };
        x += w + gap;
      });
    }
    y += h + gap;
  });
  return out;
};

/**
 * The plan. The song's words are dealt to panels (`timeline`); the panels are grouped into blocks: a line starts a new
 * block (a long line splits into blocks of about `panels` panels, as even as they can be), unless the block before could
 * not then stand whole 0.25 s, or a third handover would start within a second: then the line's panels join the block
 * before. Each block's grid is laid out from its panels (`gridOf`); each panel slides in from a side it has free (never
 * across a panel of its block) and its tag shows as it lands. The next block pushes the old one out (every panel of it
 * together, the way the new panel travels); in a gap a block leaves after its reading time (1 s after its last word is
 * whole, at least to its line's end, the hold added; at most 1.5 s after), each panel back out the way it came. In a
 * score it has gone 0.2 s and a frame before the next line of another part. A line with no text is left out; word times
 * are not needed. An option of the wrong kind falls back to its default.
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
}: PlanInput<Options> & { measureTitle?: Measure; colours?: Partial<TypeColours> }): StylePlan => {
  const o = trusted(options);
  const titleMeasure = measureTitle ?? measure;
  const { frame, wholeF } = stepsOf(fps);
  const palette = paletteOf(o, colours);
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const words = wordsOf(lines);
  const units = timeline(words, fps, beatsOf(manifest.beats?.list));
  const P = o.panels;
  const hardMax = P + 3;
  const minWhole = (wholeF - 1) * frame;

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a block has gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => typeof l.text === 'string' && l.text.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const lineStart = new Map(lines.map(l => [l.id, l.start]));
  const boundOf = (lineId: string) => {
    const start = lineStart.get(lineId) ?? -Infinity;
    const next = all.find(l => l.start > start + 1e-6 && l.id !== lineId);
    return next && !own.has(next.id) ? next.start - PART_MARGIN - frame : Infinity;
  };

  /** When a group of panels leaves when nothing comes: its reading time after its last word is whole, at least to its line's end, the hold added; at most CLEAR after. */
  const naturalEnd = (us: Timed[]) => {
    const ws = us.flatMap(u => u.words);
    const lastWord = ws[ws.length - 1];
    const sung = Math.max(...ws.map(w => w.end), lastWord.last ? lastWord.lineEnd : 0);
    const ready = Math.max(...us.map(u => u.ready));
    const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
    return up(Math.min(Math.max(sung, ready + LAST_READ) + o.hold, Math.max(sung, ready + WHOLE) + CLEAR + o.hold));
  };

  // ---- blocks: a line a block where the singing allows
  const groups: { units: Timed[]; cap: number }[] = [];
  const passes: number[] = [];
  /** A line's panels split into blocks as even as they can be: the sizes, larger first. */
  const sizesFor = (q: number) => {
    let n = 0;
    while (q + n < units.length && units[q + n].words[0].lineIx === units[q].words[0].lineIx) n++;
    if (n <= P) return [P];
    const k = Math.ceil(n / P);
    return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  };
  let sizes: number[] = [];
  units.forEach((u, q) => {
    const cur = groups[groups.length - 1];
    if (!cur) {
      sizes = sizesFor(q);
      groups.push({ units: [u], cap: sizes.shift()! });
      return;
    }
    const newLine = u.words[0].lineIx !== units[q - 1].words[0].lineIx;
    if (newLine) sizes = sizesFor(q);
    let start = newLine || cur.units.length >= cur.cap;
    const away = u.from >= naturalEnd(cur.units) + EXIT + BRIDGE - 1e-9;
    if (start && !away && cur.units.length < hardMax) {
      const ready = Math.max(...cur.units.map(x => x.ready));
      const fu = Math.round(u.from * fps);
      if (u.from - ready < minWhole - 1e-9 || passes.filter(p => p > fu - fps).length >= PASS_CAP) start = false;
    }
    if (start) {
      if (!away) passes.push(Math.round(u.from * fps));
      groups.push({ units: [u], cap: sizes.shift() ?? P });
    } else cur.units.push(u);
  });

  // ---- each block laid out
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region);
  const box: Rect = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const gap = o.gap * short;
  const perRow = P >= 5 ? 3 : 2;
  const blocks: Block[] = groups.map((g, gi) => {
    const seedText = g.units.map(u => u.words.map(w => w.text).join(' ')).join('|');
    const r = rng(hash(`${g.units[0].id}|${seedText}`));
    const rects = gridOf(g.units, box, gap, perRow, r);
    // the tags' size: one for the block, the option's, smaller only where a tag cannot fit its panel (under the floor only then)
    const tagBase = Math.max(FLOOR * short, o.tag.size * short);
    const fitsAt = (size: number) =>
      g.units.every((u, i) => {
        const pad = 0.55 * size;
        const rect = rects[i];
        const parts = u.title ? [u.words.slice(0, u.title[0]), u.words.slice(u.title[1] + 1)] : [u.words];
        const rowsOf = parts.map(p => (p.length ? wrap(p, rect.w - 2 * pad, size, measure) : []));
        const widest = Math.max(0, ...rowsOf.flat().map(row => measure(row.join(' '), size)));
        const height = rowsOf.reduce((a, rows) => a + rows.length * size * PITCH, 0) + (u.title ? size : 0);
        return widest <= rect.w - 2 * pad + 1e-6 && height <= rect.h - 2 * pad + 1e-6;
      });
    let tagSize = tagBase;
    for (let i = 0; i < 200 && !fitsAt(tagSize) && tagSize > 2; i++) tagSize *= 0.94;
    const pad = 0.55 * tagSize;
    const vertical: 'top' | 'bottom' = r() < 0.5 ? 'top' : 'bottom';
    const horizontal: 'left' | 'right' = r() < 0.7 ? 'left' : 'right';
    // colours: the palette in a seeded order, no two panels in a row alike; titles on the band
    const order = palette.colours.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let next = 0;
    const rowsTop = Math.min(...rects.map(x => x.y));
    const rowsBottom = Math.max(...rects.map(x => x.y + x.h));
    const panels: Panel[] = g.units.map((u, i) => {
      const rect = rects[i];
      const swatch = u.title ? palette.band : palette.colours[order[next++ % order.length]];
      // a side it has free: the box's left or right edge, or the top of the first row or the bottom of the last
      const free: Side[] = [];
      if (rect.x <= box.x + 0.5) free.push('left');
      if (rect.x + rect.w >= box.x + box.w - 0.5) free.push('right');
      if (!free.length) {
        if (rect.y <= rowsTop + 0.5) free.push('top');
        if (rect.y + rect.h >= rowsBottom - 0.5) free.push('bottom');
      }
      const side: Side = free.length ? free[Math.floor(r() * free.length)] : 'wipe';
      const place = (ws: Word[], where: 'top' | 'bottom', align: 'left' | 'right'): TextRow[] => {
        if (!ws.length) return [];
        const rows = wrap(ws, rect.w - 2 * pad, tagSize, measure);
        const top = where === 'top' ? rect.y + pad : rect.y + rect.h - pad - rows.length * tagSize * PITCH + (PITCH - 1) * tagSize;
        return rows.map((row, k) => {
          const text = row.join(' ');
          const w = measure(text, tagSize);
          return { text, x: align === 'left' ? rect.x + pad : rect.x + rect.w - pad - w, y: top + k * tagSize * PITCH, w };
        });
      };
      if (!u.title) return { id: u.id, unit: u, ...rect, swatch, side, tags: place(u.words, vertical, horizontal), title: null };
      // a title band: the words before the title top left, the words after it bottom right, the title big between them
      const before = place(u.words.slice(0, u.title[0]), 'top', 'left');
      const after = place(u.words.slice(u.title[1] + 1), 'bottom', 'right');
      const tagsH = (rows: TextRow[]) => (rows.length ? rows.length * tagSize * PITCH + 0.35 * tagSize : 0);
      const roomTop = rect.y + pad + tagsH(before);
      const roomH = rect.h - 2 * pad - tagsH(before) - tagsH(after);
      const roomW = rect.w - 2 * pad;
      const texts = u.words.slice(u.title[0], u.title[1] + 1).map(w => w.text);
      const cap = o.title.scale * tagSize;
      // one row, or two when that is plainly bigger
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
      size = Math.max(size, 1);
      const height = size * (rows.length + (rows.length - 1) * 0.04);
      const y0 = roomTop + Math.max(0, (roomH - height) / 2);
      const titleRows = rows.map((text, k) => ({ text, x: rect.x + pad, y: y0 + k * size * 1.04, w: titleMeasure(text, size) }));
      const widest = Math.max(...titleRows.map(x => x.w));
      const grow = Math.min(SETTLE_SCALE, 1 + (1.8 * pad) / Math.max(1, widest), 1 + (1.8 * pad) / Math.max(1, height));
      return { id: u.id, unit: u, ...rect, swatch, side, tags: [...before, ...after], title: { rows: titleRows, size, key: true, grow } };
    });
    return { id: `b${gi}:${g.units[0].id}`, panels, tagSize, from: g.units[0].from, exitAt: Infinity, exitFor: EXIT, gone: Infinity, exit: 'leave', push: { x: 0, y: 0 } };
  });

  // ---- when each block leaves
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  blocks.forEach((b, i) => {
    const us = b.panels.map(p => p.unit);
    const natural = naturalEnd(us);
    const ready = Math.max(...us.map(u => u.ready));
    const lastWord = us[us.length - 1].words[us[us.length - 1].words.length - 1];
    const bound = boundOf(lastWord.lineId);
    const next = blocks[i + 1];
    let exitAt: number;
    let exitFor = EXIT;
    if (next && next.from <= natural + EXIT + BRIDGE + 1e-9 && next.from + EXIT <= bound + 1e-9) {
      exitAt = next.from;
      b.exit = 'push';
      // the old block travels the way the new block's first panel does, far enough for all of it to leave the region
      const lead = next.panels[0];
      const dir = lead.side === 'left' ? { x: 1, y: 0 } : lead.side === 'right' ? { x: -1, y: 0 } : lead.side === 'top' ? { x: 0, y: 1 } : lead.side === 'bottom' ? { x: 0, y: -1 } : { x: -1, y: 0 };
      const reach = Math.max(
        ...b.panels.map(p =>
          dir.x > 0 ? region.x + region.width - p.x : dir.x < 0 ? p.x + p.w - region.x : dir.y > 0 ? region.y + region.height - p.y : p.y + p.h - region.y,
        ),
      );
      b.push = { x: dir.x * reach, y: dir.y * reach };
    } else {
      exitAt = Math.min(natural, next ? next.from - exitFor : Infinity);
      b.exit = 'leave';
    }
    // before another part's line, and before the song's end: shorter, never before its last word has stood whole 0.25 s
    const limit = Math.min(bound, songEnd);
    if (exitAt + exitFor > limit + 1e-9) {
      b.exit = 'leave';
      exitAt = Math.max(up(limit - exitFor), bound < songEnd ? ready + minWhole : -Infinity);
      if (exitAt + exitFor > limit + 1e-9) exitFor = Math.max(2 * frame, limit - exitAt);
      if (exitAt + exitFor > songEnd + 1e-9) {
        exitAt = Math.max(b.from + frame, songEnd - exitFor);
        exitFor = Math.max(frame, songEnd - exitAt);
      }
    }
    b.exitAt = exitAt;
    b.exitFor = exitFor;
    b.gone = exitAt + exitFor;
  });
  const kept = blocks.filter(b => b.gone > b.from + frame / 2);
  return keyCapped({ blocks: kept, o, region, frame, palette });
};

/**
 * The key colour kept to KEY_CAP titles arriving in any second, read on the drawn frames: titles in the order they land,
 * each keeping the key colour only while fewer than KEY_CAP kept ones landed in the second before it; the rest are drawn
 * in their band's ink (still big).
 */
export const keyCapped = (p: StylePlan): StylePlan => {
  const fps = Math.round(1 / p.frame);
  const titles = p.blocks.flatMap(b => b.panels.filter(x => x.title)).sort((a, b) => a.unit.titleAt - b.unit.titleAt);
  const kept: number[] = [];
  for (const panel of titles) {
    const f = Math.round(panel.unit.titleAt * fps);
    while (kept.length && kept[0] <= f - fps) kept.shift();
    const key = kept.length < KEY_CAP;
    if (key) kept.push(f);
    panel.title = { ...panel.title!, key };
  }
  return p;
};

// ---------------------------------------------------------------- drawing at a moment

const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k: number) => clamp(k) ** 2;

/** How far a panel must travel from its rest to have left the region by a side, px. */
const travelOf = (p: Rect, side: Side, region: Region): { x: number; y: number } =>
  side === 'left'
    ? { x: -(p.x + p.w - region.x), y: 0 }
    : side === 'right'
      ? { x: region.x + region.width - p.x, y: 0 }
      : side === 'top'
        ? { x: 0, y: -(p.y + p.h - region.y) }
        : side === 'bottom'
          ? { x: 0, y: region.y + region.height - p.y }
          : { x: 0, y: 0 };

/** A panel at a moment: its offset from rest, how much of it a wipe shows (0 to 1, from its left), its words' opacity, its title's scale. */
export type PanelPose = { panel: Panel; block: Block; dx: number; dy: number; open: number; opacity: number; title: { opacity: number; scale: number } | null };

/** The share of a move after which a box (inside the region at rest) would touch the region's edge, moving by (mx, my). */
const edgeShare = (b: { x: number; y: number; w: number; h: number }, mx: number, my: number, region: Region) => {
  const shares: number[] = [];
  if (mx > 0) shares.push((region.x + region.width - (b.x + b.w)) / mx);
  if (mx < 0) shares.push((b.x - region.x) / -mx);
  if (my > 0) shares.push((region.y + region.height - (b.y + b.h)) / my);
  if (my < 0) shares.push((b.y - region.y) / -my);
  return shares.length ? Math.max(0, Math.min(...shares)) : Infinity;
};

/** Every panel that shows at song time t, with its pose. */
export const drawAt = (p: StylePlan, t: number): PanelPose[] => {
  const out: PanelPose[] = [];
  const { region } = p;
  for (const b of p.blocks) {
    if (t <= b.from || t >= b.gone) continue;
    const leaving = t > b.exitAt ? easeIn((t - b.exitAt) / b.exitFor) : 0;
    for (const panel of b.panels) {
      const u = panel.unit;
      if (t <= u.from) continue;
      const k = (t - u.from) / (u.land - u.from);
      const into = travelOf(panel, panel.side, region);
      const arriving = 1 - easeOut(k);
      // leaving: pushed with the whole block, or back out its own side (a wipe closes toward its left)
      const out2 = b.exit === 'push' ? b.push : travelOf(panel, panel.side, region);
      const dx = into.x * arriving + out2.x * leaving;
      const dy = into.y * arriving + out2.y * leaving;
      let open = panel.side === 'wipe' ? easeOut(k) : 1;
      if (panel.side === 'wipe' && b.exit === 'leave') open = Math.min(open, 1 - leaving);
      // the words show from the frame the panel lands, and are gone before any of them would cross the region's edge
      const shownAt = t >= u.land - 1e-9;
      const fade = (box: { x: number; y: number; w: number; h: number }) => {
        if (!shownAt) return 0;
        if (leaving <= 0) return 1;
        if (panel.side === 'wipe' && b.exit === 'leave') {
          const at = (box.x + box.w - panel.x) / panel.w;
          return open >= at ? 1 : 0;
        }
        const share = edgeShare(box, out2.x, out2.y, region);
        return share === Infinity ? 1 : clamp(1 - leaving / Math.max(1e-6, share));
      };
      const tagBoxes = panel.tags.map(r => ({ x: r.x, y: r.y, w: r.w, h: b.tagSize }));
      const opacity = tagBoxes.length ? Math.min(...tagBoxes.map(fade)) : shownAt ? 1 : 0;
      let title: PanelPose['title'] = null;
      if (panel.title && t >= u.titleAt - 1e-9) {
        const settle = u.titleWhole - u.titleAt;
        const kk = settle > 0 ? clamp((t - u.titleAt) / settle) : 1;
        const scale = 1 + (panel.title.grow - 1) * (1 - easeOut(kk));
        const titleBoxes = panel.title.rows.map(r => scaled({ x: r.x, y: r.y, w: r.w, h: panel.title!.size }, panel.title!, scale));
        title = { opacity: Math.min(...titleBoxes.map(fade)), scale };
      }
      out.push({ panel, block: b, dx, dy, open, opacity, title });
    }
  }
  return out;
};

/** A title row's box with the title's settle scale applied about the title's middle. */
const scaled = (box: { x: number; y: number; w: number; h: number }, title: { rows: TextRow[]; size: number }, scale: number) => {
  if (scale === 1) return box;
  const x0 = Math.min(...title.rows.map(r => r.x));
  const x1 = Math.max(...title.rows.map(r => r.x + r.w));
  const y0 = title.rows[0].y;
  const y1 = title.rows[title.rows.length - 1].y + title.size;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  return { x: mx + (box.x - mx) * scale, y: my + (box.y - my) * scale, w: box.w * scale, h: box.h * scale };
};

/**
 * What the style draws at song time t, in frame pixels: one box a row of a tag or of a title that shows (its panel's move
 * and the title's settle applied), before any shadow; [] when nothing shows. Panels are graphics and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  drawAt(p, t).flatMap(pose => {
    const out: TextBox[] = [];
    if (pose.opacity > 0) for (const r of pose.panel.tags) out.push({ x: r.x + pose.dx, y: r.y + pose.dy, w: r.w, h: pose.block.tagSize, text: r.text });
    if (pose.title && pose.title.opacity > 0)
      for (const r of pose.panel.title!.rows) {
        const b = scaled({ x: r.x, y: r.y, w: r.w, h: pose.panel.title!.size }, pose.panel.title!, pose.title.scale);
        out.push({ ...b, x: b.x + pose.dx, y: b.y + pose.dy, text: r.text });
      }
    return out;
  });
