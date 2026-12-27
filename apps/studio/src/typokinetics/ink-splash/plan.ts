// ink-splash's plan: which words share a unit, where they rest, when a brush paints each word on (a mask whose leading
// edge is ragged, with bristle streaks running ahead of it), the broad stroke it leaves under them, the ink the stroke
// flings out past its start or its end (heavy lobed blots with a fan of fine drops, and a spray of specks the same
// way), and how the unit leaves (a ragged stroke wipes it off, or a cut). Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx
// only draws `piecesAt`, `spatterAt` and `headsAt` for the current frame.
//
// Every shape (the edge's teeth, the bristles, the blots and specks) is made here from a seed taken from the text, and
// everything drawn is a closed form of the song time and the plan: the same frame draws the same picture at any fps,
// whatever frame came before.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { BRUSH_NAMES, DEFAULTS, INKS, WIPES, type Options } from './options.ts';

/** A unit's first word is painted from this long before it is sung, s. */
export const LEAD = 0.03;
/**
 * Inside a unit, the brush may paint a later word up to this long before it is sung (so the unit stands whole), s: with
 * LEAD, a word is never readable more than 0.4 s before it is sung.
 */
export const AHEAD = 0.36;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.6;
/** A unit never spans more than this from its first word's paint to its last word's singing, s (each word is still painted at most 0.4 s before it is sung). */
export const EARLY = 0.8;
/** The least time a unit stands whole (every word painted, nothing wiping it), s. */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 4;
/** The longest the brush takes over one word, s, where the song leaves time. */
export const SWEEP = 0.2;
/**
 * A word counts as brushed when the edge is inside it (the mask covering 3 to 97 % of it) on this many drawn frames;
 * the brush takes at least that long over a word (and 0.1 s at higher frame rates) unless the reading bars leave less.
 */
export const BRUSHED = 3;
export const BRUSHED_LEAST = 0.1;
/** The shortest sweep a word gets when the bars allow it, s, at this frame length. */
export const leastOf = (frame: number) => Math.max(BRUSHED * frame, BRUSHED_LEAST) + 1e-4;
/** Across a word the edge's base runs from this share of its width to this one, so every sweep frame shows part of it. */
export const EDGE_RUN = [0.04, 0.9] as const;
/** Every word is painted whole within this long of being sung, s. */
export const READ_BY = 0.2;
/** A ragged stroke wipes a unit off over this long where the song leaves a gap, s. */
export const WIPE = 0.22;
/** At a handover with time to spare, the stroke wipes the old unit off over at most this long, ending as the next comes, s. */
export const WIPE_DIRECT = 0.15;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a unit holds its last word's sung length past being whole when its line has ended, s. */
const SUSTAIN = 1;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side (its font size). */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** At most this many key-colour changes in any second. */
export const KEY_CHANGES = 3;
/** The edge's teeth reach this far each way, in letter heights (the font size). */
export const ROUGH = 0.2;
/** The edge leans: its foot runs this far ahead of its head, per letter height. */
export const SLANT = 0.18;
/** The bristle streaks run at most this far ahead of the edge, in letter heights. */
export const BRISTLE = 0.45;
/**
 * A word's real ink round its font-size box, in sizes: the brush faces' ascenders, descenders and swashes, and the
 * keyline (measured on Kaushan Script and Knewave over the demo song's words: top 0.03, foot 1.23, left -0.11, right
 * +0.30 past the advance; the keyline adds 0.035). No ink of the stroke's lands in it.
 */
export const INK_BOX = { left: -0.16, right: 0.36, top: -0.09, foot: 1.32 } as const;
/** How much of a word's box its letters cover (keyline included), by face: an upper estimate, for the ink's area. */
export const WORD_FILL: Record<string, number> = { kaushan: 0.4, knewave: 0.6, mansalva: 0.45 };
/**
 * One or two large splashes a unit: radius range in sizes (at splash 1), the lobes of its body (round bulges, a few of
 * them fingers thrown the stroke's way) and the fine drops flung out past it in a fan.
 */
export const SPLASH = { r: [0.2, 0.4], arms: [2, 4], drops: [4, 8], fan: 0.5 } as const;
/** Small blots a unit at splash 1 (seeded between the two counts), their radius range in sizes. */
export const BLOTS = { count: [1, 4], r: [0.04, 0.11] } as const;
/** Specks a unit at splash 1 (seeded between the two counts), their radius range in sizes, and their reach. */
export const SPECKS = { count: [12, 36], r: [0.006, 0.026] } as const;
/** The ink reaches at most this far from the words, as a share of the region's shorter side. */
export const REACH_SHARE = 0.42;
/** The spatter's area is at most this share of the unit's words' ink, and a splash's at most this of its largest word's. */
export const SPOT_SHARE = 0.55;
export const SPLASH_SHARE = 0.7;
/** Specks keep this far clear of every word's ink box, blots this far, in sizes. */
export const SPECK_CLEAR = 0.05;
export const BLOT_CLEAR = 0.03;
/**
 * The stroke under the words: a broad swipe of a loaded brush. Its thickness range and how far past the words' ends it
 * runs, in sizes. index.tsx draws it dry: streaked along its length and breaking up toward its tail.
 */
export const SWASH = { thick: [0.2, 0.3], before: 0.12, after: 0.3, gap: 0.04 } as const;
/** The type: at most this share of the region's shorter side, its widest row at most this share of the region's width. */
export const SIZE_CEIL = 0.46;
export const WIDTH_SHARE = 0.84;
/** A unit on screen less than this long (s) keeps all its ink under INK_MOST of the region's area. */
export const FAST_UNIT = 0.36;
export const INK_MOST = 0.055;
/** A unit's rows take at most this share of the region's height (the rest is the stroke's and the ink's). */
const HEIGHT_SHARE = 0.62;
/** Function words a unit inside a line does not end on where the bars leave a choice. */
const FUNCTION_WORDS = new Set(['in', 'of', 'for', 'a', 'an', 'the', 'to', 'and', 'at', 'on', 'with', 'by', 'is', 'as', 'or', 'my', 'i', 'but', 'from', 'into', 'that', 'than']);
/** A blot or speck grows in over this many frames as the stroke passes, then holds still. */
export const LAND_FRAMES = 2;
/** The words' edge (a keyline round the letters), in sizes. */
export const KEYLINE = 0.035;
/** The key colour when the video gives none. */
export const KEY = '#e8432a';
/** The inks: the words' and spatter's colour and the edge they carry. `plain` takes the video's word colour. */
export const INK_COLOURS: Record<(typeof INKS)[number], { fill: string; edge: string }> = {
  plain: { fill: '#f3ede2', edge: '#15110d' },
  sumi: { fill: '#16130f', edge: '#efe8da' },
  gold: { fill: '#e9b640', edge: '#1a1206' },
};
/** Rows of a unit sit this many times the size apart. */
const PITCH = 1.12;
/** The room between words of a row, in sizes. */
const GAP = 0.3;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    brush: pick(BRUSH_NAMES, o.brush, d.brush),
    ink: pick(INKS, o.ink, d.ink),
    splash: within(o.splash, 0.3, 1, d.splash),
    wipe: pick(WIPES, o.wipe, d.wipe),
    rough: within(o.rough, 0, 1, d.rough),
  };
};

// ---------------------------------------------------------------- colours

const rgbOf = (s: string): [number, number, number] | null => {
  const v = s.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return [0, 1, 2].map(i => parseInt(h[i] + h[i], 16) / 255) as [number, number, number];
    if (h.length === 6 || h.length === 8) return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
    return null;
  }
  m = /^rgba?\(([^)]*)\)$/.exec(v);
  if (m) {
    const n = m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number);
    return n.length === 3 && n.every(Number.isFinite) ? (n.map(x => clamp(x / 255)) as [number, number, number]) : null;
  }
  return null;
};
/** A colour's relative luminance (WCAG), or null when it can't be read. */
export const luminance = (s: string): number | null => {
  const c = rgbOf(s);
  if (!c) return null;
  const lin = c.map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
};
/** Two colours' contrast ratio (WCAG, 1 to 21); 1 when either can't be read. */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/** The edge a fill carries: dark round a light fill, light round a dark one. */
export const edgeFor = (fill: string) => ((luminance(fill) ?? 1) > 0.18 ? '#15110d' : '#f3ede2');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The colours drawn: the ink (words and spatter) and its edge, the key colour and its edge. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string }) => {
  const fill = o.ink === 'plain' && colours?.word && rgbOf(colours.word) ? colours.word : INK_COLOURS[o.ink].fill;
  const edge = o.ink === 'plain' ? edgeFor(fill) : INK_COLOURS[o.ink].edge;
  let key = colours?.hero && rgbOf(colours.hero) ? colours.hero : KEY;
  if (same(key, fill) || contrast(key, fill) < 1.3) key = same(fill, INK_COLOURS.gold.fill) ? KEY : INK_COLOURS.gold.fill;
  return { fill, edge, key, keyEdge: edgeFor(key) };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- words

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
export const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const own = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
  if (own.length === texts.length && own.length && bare(own.map(w => w.text).join('')) === bare(texts.join('')))
    return own.map((w, i) => ({ text: texts[i], start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const step = (end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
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

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/**
 * The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out
 * (the next line of any part, from `all`, so a part keeps the words the whole score keeps).
 */
export const streamOf = (lines: LyricLine[], all: LyricLine[] = []): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const others = all.filter(l => l.text?.trim() && Number.isFinite(l.start));
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const marks = marksOf(line, words.map(w => w.text));
    const after = others.filter(l => l.start > line.start + 1e-6 && l.id !== line.id).map(l => timedWords(l)[0]?.start ?? l.start);
    const cut = Math.min(timed[li + 1]?.[0]?.start ?? Infinity, ...after);
    let pushed = 0;
    words.forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, key: marks[k] });
        pushed++;
      }
    });
    if (pushed) out[out.length - 1].last = true;
  });
  return out;
};

// ---------------------------------------------------------------- units and their sweeps

/** 0.25 s rounded up to whole frames: a stretch of time t holds at least floor(t · fps) drawn frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * When the brush paints each word of the unit S[i..j] that starts at `start`, with the next thing at `limit`. Each word
 * has its own stroke, from when it is sung (less LEAD) but never before the word before it starts, over SWEEP at most,
 * and is done READ_BY after it is sung (a frame early, so a drawn frame shows it whole in time); strokes of one unit may
 * overlap, as a brush runs on. Every stroke lasts `leastOf(frame)` at least (3 drawn frames at 24 and 30 fps) where that
 * leaves the unit whole 0.25 s before `limit`: the strokes shorten to it first, then later words are painted ahead of
 * their singing (at most AHEAD, so never readable more than 0.4 s early). Only where even that cannot leave 0.25 s whole
 * do strokes drop under it, to 2 frames and then 1. `flick` (tests only) gives every stroke that length. Gives each
 * word's start `a` and length `d`, and the unit's whole time.
 */
export const sweepOf = (S: Sung[], i: number, j: number, start: number, limit: number, frame: number, flick?: number) => {
  const aim = aimOf(frame);
  const least = leastOf(frame);
  const tryWith = (ahead: number, D: number, floor: number) => {
    const a: number[] = [];
    const d: number[] = [];
    for (let k = i; k <= j; k++) {
      const ak = k === i ? start : Math.max(a[a.length - 1], S[k].start - LEAD - ahead);
      const cap = S[k].start + READ_BY - frame;
      a.push(ak);
      d.push(clamp(Math.min(D, cap - ak), floor, Math.max(floor, D)));
    }
    return { a, d, whole: Math.max(...a.map((x, k) => x + d[k])) };
  };
  if (flick) return tryWith(0, flick, flick);
  const aheads = [0, 0.05, 0.1, 0.17, 0.25, AHEAD];
  const lengths = [SWEEP, 0.16, 0.13, least].filter(x => x >= least - 1e-9);
  let best: { a: number[]; d: number[]; whole: number } | null = null;
  for (const ahead of aheads)
    for (const D of [...new Set(lengths)]) {
      const got = tryWith(ahead, D, least);
      if (!best || got.whole < best.whole - 1e-9) best = got;
      if (limit - got.whole >= aim - 1e-9) return got;
    }
  for (const D of [2 * frame, frame]) {
    const got = tryWith(AHEAD, D, D);
    if (got.whole < best!.whole - 1e-9) best = got;
    if (limit - got.whole >= aim - 1e-9) return got;
  }
  return best!;
};

/** A word ends a sentence or a phrase: a unit inside a line is best cut after it. */
const endsPhrase = (text: string) => /[,.;:!?…"”'’)\]—–-]$/.test(text.trim());
const isFunctionWord = (text: string) => FUNCTION_WORDS.has(bare(text));

/**
 * The units: runs of words painted together, inside a line: a unit crosses a line break only where a line's words
 * could not otherwise stand whole 0.25 s (lines of one fast word). A word stands alone when, from its paint to
 * the next unit's, there is room for its strokes and 0.25 s whole; otherwise it joins the words beside it until the
 * unit has that room. Of the ways to cut a line that meet this, it takes the one that leaves the most words alone, then
 * the one whose shared units are smallest and whose words get their 3-frame strokes, and where that leaves a choice it
 * cuts after punctuation and never after a
 * function word ("in", "of", "the" …). A unit never takes a word sung 0.5 s or more after the word before it, one sung
 * more than 0.4 s after the unit starts, nor a fifth word.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    // after a word the unit before has done with (painted by READ_BY and whole 0.25 s), this unit may start early, up
    // to MARGIN before its first word (the plan moves it there only where its strokes need it)
    const early = i > 0 ? Math.max(S[i].start - MARGIN, S[i - 1].start + READ_BY + aim) : startOf(i);
    const sw = [startOf(i), Math.min(startOf(i), early)].map(st => sweepOf(S, i, j, st, next, frame)).reduce((a, b) => (b.whole < a.whole - 1e-9 && b.d.every(d => d >= leastOf(frame) - 1e-6) ? b : a));
    const whole = next - sw.whole;
    // a word whose stroke is a flick (under 3 frames) costs more than sharing a unit
    const flicks = sw.d.filter(d => d < leastOf(frame) - 1e-6).length;
    const size = j - i + 1;
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const inside = !S[j].last;
    // after punctuation first ("cape on," ends a phrase), never after a bare function word ("Quincy in")
    const end = !inside ? 0 : endsPhrase(S[j].text) ? -1.5 : isFunctionWord(S[j].text) ? 6 : 0;
    return 1e5 * Math.max(0, aim - whole) + (size > 1 ? size + 0.1 * (size - 1) : 0) + (size >= 4 ? 6 : 0) + end + 2.5 * flicks + 1000 * breaks;
  };
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    from[j] = j - 1;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && (S[i + 1].start - S[i].start >= APART - 1e-9 || S[j - 1].start - startOf(i) > EARLY + 1e-9)) break;
      const cost = best[i] + costOf(i, j - 1);
      if (cost < best[j] - 1e-9) {
        best[j] = cost;
        from[j] = i;
      }
    }
  }
  const units: [number, number][] = [];
  for (let j = n; j > 0; j = from[j]) units.unshift([from[j], j - 1]);
  return units;
};

// ---------------------------------------------------------------- the plan's types

export type Box = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };
/** A piece of a word as laid out (a long word that cannot fit breaks into pieces of whole letters). */
export type Piece = { text: string; x: number; y: number; w: number; size: number };
/** A bristle of the brush head: where across the letters it runs (0 top, 1 foot), how thick and how far ahead. */
export type Bristle = { at: number; thick: number; reach: number };
export type UnitWord = {
  text: string;
  sung: number;
  key: boolean;
  /** The brush starts over it at `a` and has passed it at `a + d`. */
  a: number;
  d: number;
  pieces: Piece[];
  /** The edge's teeth (-1 to 1, top to foot) and the bristles running ahead of it. */
  teeth: number[];
  bristles: Bristle[];
};
/** A blot or a speck of ink: where it lands, its outline (a blot) and the drops trailing it, and when it lands. */
export type Spot = { kind: 'blot' | 'speck'; x: number; y: number; r: number; outline: Pt[]; drops: { x: number; y: number; r: number }[]; at: number };
export type Unit = {
  id: string;
  lineIds: string[];
  /** The brush starts, every word is painted (whole), the wipe starts, it is gone. */
  start: number;
  whole: number;
  exit: number;
  gone: number;
  /** A cut, or a ragged stroke that wipes it off from left to right. */
  leave: 'cut' | 'wipe';
  words: UnitWord[];
  size: number;
  block: Box;
  /** Its marked words show the key colour (at most 3 changes a second). */
  keyColour: boolean;
  spots: Spot[];
  /** The wipe's teeth. */
  teeth: number[];
  /** The stroke the brush leaves beside the words (null where the region has no room for it). */
  swash: Swash | null;
};
/**
 * The stroke under (or over) the words: a ragged band that tapers to a dry tail, sampled at `xs` with its top and foot
 * edges; the brush draws it from left to right from `from` to `to`.
 */
export type Swash = { xs: number[]; top: number[]; foot: number[]; from: number; to: number };
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; dropped: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string };
type Laid = { rows: Tok[][]; width: number; height: number };

const rowWidth = (row: Tok[], size: number, measure: Measure) => row.reduce((s, t) => s + measure(t.text, size), 0) + size * GAP * (row.length - 1);
const shapeOf = (rows: Tok[][], size: number, measure: Measure): Laid => ({
  rows,
  width: Math.max(...rows.map(r => rowWidth(r, size, measure))),
  height: rows.length * size + (rows.length - 1) * size * (PITCH - 1),
});

/** The words in 1 to 3 rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, measure: Measure): { laid: Laid; fit: number } => {
  let best: { laid: Laid; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, measure);
    const fit = Math.min(room.w / Math.max(1e-6, laid.width), room.h / Math.max(1e-6, laid.height));
    // rows that fit as they are beat rows that would have to shrink, however few those are: a line set at its
    // neighbour's size is never made a hair smaller again for the sake of one row
    if (!best || (fit >= 1 && best.fit < 1) || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.15 : 1)) best = { laid, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

/**
 * Pieces of one word that are neighbours on a row, one piece again: a word is broken only where it goes on to the next
 * row, never into two runs side by side with a word's gap between them.
 */
const joinRows = (rows: Tok[][]): Tok[][] =>
  rows.map(row =>
    row.reduce<Tok[]>((out, t) => {
      const last = out[out.length - 1];
      if (last && last.word === t.word) out[out.length - 1] = { ...last, text: last.text + t.text };
      else out.push(t);
      return out;
    }, []),
  );

/** Long words broken into pieces of whole letters that fit `width` at `size`. */
const breakLong = (toks: Tok[], size: number, width: number, measure: Measure): Tok[] =>
  toks.flatMap(t => {
    if (measure(t.text, size) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && measure(chunk + c, size) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

// ---------------------------------------------------------------- the ink's shapes

/** An edge's teeth: an uneven wander, with deep bristle notches and points every few. */
const teethOf = (r: () => number, n = 14): number[] =>
  Array.from({ length: n }, () => {
    const tooth = r();
    return tooth < 0.22 ? -1 + 0.25 * r() : tooth > 0.8 ? 1 - 0.3 * r() : (r() - 0.5) * 1.1;
  });

/** A blot's outline: a rounded lump whose radius wanders, about (0, 0). */
const blotOutline = (r: () => number, rad: number): Pt[] => {
  const n = 12;
  const radii = Array.from({ length: n }, () => rad * (0.72 + 0.42 * r()));
  // smoothed once so the lump stays round, not spiky
  const smooth = radii.map((v, k) => (radii[(k + n - 1) % n] + 2 * v + radii[(k + 1) % n]) / 4);
  return smooth.map((v, k) => ({ x: Math.cos((k / n) * Math.PI * 2) * v * 1.12, y: Math.sin((k / n) * Math.PI * 2) * v * 0.9 }));
};

/**
 * A splash's outline about (0, 0): a heavy lump of ink with round lobes, a few of them longer fingers thrown the
 * stroke's way (`lean` radians, within about 50° of it). A lobe is a smooth bulge of the radius (never a point between
 * two shoulders: that reads as a star), and the whole outline is smoothed once more, so every end is round.
 */
const splashOutline = (r: () => number, rad: number, lean: number): Pt[] => {
  const n = 48;
  const turn = Math.PI * 2;
  // the body: a round lump, flattened a little, its radius wandering slowly
  const ph = [r() * turn, r() * turn];
  const radii = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * turn;
    return rad * (0.8 + 0.1 * Math.sin(2 * a + ph[0]) + 0.07 * Math.sin(3 * a + ph[1]) + 0.06 * (r() - 0.5));
  });
  const bulge = (at: number, long: number, wide: number) => {
    for (let k = 0; k < n; k++) {
      let d = Math.abs((k / n) * turn - at) % turn;
      if (d > Math.PI) d = turn - d;
      radii[k] += long * Math.exp(-((d / wide) ** 2));
    }
  };
  // fingers the stroke's way, each a narrower, longer bulge with a round end
  const arms = SPLASH.arms[0] + Math.floor(r() * (SPLASH.arms[1] - SPLASH.arms[0] + 1));
  for (let k = 0; k < arms; k++) bulge((((lean + (r() - 0.5) * 1.7) % turn) + turn) % turn, rad * (0.35 + 0.55 * r()), 0.2 + 0.14 * r());
  // and one or two blunt bulges anywhere, so the lump is not a disc behind its fingers
  for (let k = 0; k < 1 + Math.floor(2 * r()); k++) bulge(r() * turn, rad * (0.12 + 0.2 * r()), 0.4 + 0.3 * r());
  const smooth = radii.map((v, k) => (radii[(k + n - 1) % n] + 2 * v + radii[(k + 1) % n]) / 4);
  return smooth.map((v, k) => ({ x: Math.cos((k / n) * turn) * v, y: Math.sin((k / n) * turn) * v * 0.92 }));
};

/** A polygon's area (shoelace). */
export const polygonArea = (pts: Pt[]): number => {
  let a = 0;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    const q = pts[(k + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
};

const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const overlapArea = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const insideBox = (b: Box, safe: Box) => b.x >= safe.x && b.y >= safe.y && b.x + b.w <= safe.x + safe.w && b.y + b.h <= safe.y + safe.h;

/** The box round a spot (its drops included), at full size. */
export const spotBox = (s: { x: number; y: number; r: number; outline: Pt[]; drops: { x: number; y: number; r: number }[] }, scale = 1): Box => {
  const xs: number[] = [];
  const ys: number[] = [];
  if (s.outline.length)
    for (const p of s.outline) {
      xs.push(s.x + p.x * scale);
      ys.push(s.y + p.y * scale);
    }
  else {
    xs.push(s.x - s.r * scale, s.x + s.r * scale);
    ys.push(s.y - s.r * scale, s.y + s.r * scale);
  }
  for (const d of s.drops) {
    xs.push(s.x + (d.x - s.x) * scale - d.r * scale, s.x + (d.x - s.x) * scale + d.r * scale);
    ys.push(s.y + (d.y - s.y) * scale - d.r * scale, s.y + (d.y - s.y) * scale + d.r * scale);
  }
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** A word piece's real ink box: its letters' ascenders, descenders, swashes and keyline round its font-size box. */
export const inkBoxOf = (pc: { x: number; y: number; w: number; size: number }): Box => ({
  x: pc.x + INK_BOX.left * pc.size,
  y: pc.y + INK_BOX.top * pc.size,
  w: pc.w + (INK_BOX.right - INK_BOX.left) * pc.size,
  h: (INK_BOX.foot - INK_BOX.top) * pc.size,
});
const grow = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

/** The area of a spot's ink (its outline or disc, and its drops), at `scale`. */
export const spotArea = (s: Pick<Spot, 'r' | 'outline' | 'drops'>, scale = 1): number =>
  ((s.outline.length ? polygonArea(s.outline) : Math.PI * s.r * s.r) + s.drops.reduce((a, d) => a + Math.PI * d.r * d.r, 0)) * scale * scale;

/**
 * A unit's ink at `size` before it is laid out, px²: its words (box times the face's fill), its stroke (as long as the
 * words and its thickest, at most) and its spatter (at most SPOT_SHARE of the words').
 */
const inkEstimate = (texts: string[], size: number, measure: Measure, brush: string): number => {
  const width = texts.reduce((a, t) => a + measure(t, size), 0);
  const words = width * size * (WORD_FILL[brush] ?? 0.5);
  return words * (1 + SPOT_SHARE) + (width + (SWASH.before + 1.3 * SWASH.after) * size) * SWASH.thick[1] * size;
};

/** The area of a unit's words' ink when whole (box times the face's fill: an upper estimate). */
export const wordsArea = (u: Unit, brush: string): number => u.words.reduce((a, w) => a + w.pieces.reduce((b, pc) => b + pc.w * pc.size, 0), 0) * (WORD_FILL[brush] ?? 0.5);

/**
 * The stroke the brush leaves beside a unit: a ragged band under its last row, below the letters' real ink (their
 * descenders), from a little before the words to past their end, thick at the start and tapering to a dry tail, rising
 * a little to the right. Where the region has no room under the words it runs over them; with no room at all, none.
 * The brush draws it from the unit's start until its words are whole.
 */
const swashOf = (u: Unit, safe: Box, seed: number): Swash | null => {
  const r = rng(seed ^ 0x5a17);
  const { size, block } = u;
  const pcs = u.words.flatMap(w => w.pieces);
  const th = size * lerp(SWASH.thick[0], SWASH.thick[1], r());
  const x0 = Math.max(safe.x + 2, block.x - SWASH.before * size);
  const x1 = Math.min(safe.x + safe.w - 2, block.x + block.w + SWASH.after * size * (0.7 + 0.6 * r()));
  if (x1 - x0 < size) return null;
  const rise = -(0.02 + 0.05 * r()) * (x1 - x0);
  const n = 40;
  const xs: number[] = [];
  const mid: number[] = [];
  const half: number[] = [];
  const wob = Array.from({ length: n + 1 }, () => r() - 0.5);
  const ph = r() * Math.PI * 2;
  for (let k = 0; k <= n; k++) {
    const q = k / n;
    xs.push(lerp(x0, x1, q));
    mid.push(rise * q + 0.18 * th * Math.sin(ph + q * Math.PI * 1.6));
    // blunt where the brush lands, tapering to a dry tail
    const body = q < 0.06 ? 0.55 + 0.45 * (q / 0.06) : 1 - 0.88 * ((q - 0.06) / 0.94) ** 1.5;
    half.push((th / 2) * body * (1 + 0.22 * wob[k]));
  }
  const top = (dy: number) => mid.map((m, k) => m + dy - half[k] * (1 + 0.25 * Math.abs(wob[(k + 3) % (n + 1)])));
  const foot = (dy: number) => mid.map((m, k) => m + dy + half[k] * (1 + 0.25 * Math.abs(wob[(k + 7) % (n + 1)])));
  // under the last row, clear of its letters' real ink
  const lastY = Math.max(...pcs.map(p => p.y));
  const under = lastY + INK_BOX.foot * size + SWASH.gap * size - Math.min(...top(0));
  if (Math.max(...foot(under)) <= safe.y + safe.h - 2) return { xs, top: top(under), foot: foot(under), from: u.start, to: Math.max(u.start + 1e-6, u.whole) };
  const firstY = Math.min(...pcs.map(p => p.y));
  const over = firstY + INK_BOX.top * size - SWASH.gap * size - Math.max(...foot(0));
  if (Math.min(...top(over)) >= safe.y + 2) return { xs, top: top(over), foot: foot(over), from: u.start, to: Math.max(u.start + 1e-6, u.whole) };
  return null;
};

/** The stroke's outline, cut to the stretch from x `left` to x `right`; null when nothing of it is in there. */
export const swashPoly = (sw: Swash, left: number, right: number): Pt[] | null => {
  const { xs, top, foot } = sw;
  const at = (arr: number[], x: number) => {
    const k = clamp(Math.floor(((x - xs[0]) / (xs[xs.length - 1] - xs[0])) * (xs.length - 1)), 0, xs.length - 2);
    return lerp(arr[k], arr[k + 1], clamp((x - xs[k]) / (xs[k + 1] - xs[k])));
  };
  const a = Math.max(left, xs[0]);
  const b = Math.min(right, xs[xs.length - 1]);
  if (b - a < 0.5) return null;
  const inner = xs.map((x, k) => k).filter(k => xs[k] > a && xs[k] < b);
  return [
    { x: a, y: at(top, a) },
    ...inner.map(k => ({ x: xs[k], y: top[k] })),
    { x: b, y: at(top, b) },
    { x: b, y: at(foot, b) },
    ...inner.reverse().map(k => ({ x: xs[k], y: foot[k] })),
    { x: a, y: at(foot, a) },
  ];
};

/**
 * The ink the stroke flings round a unit, different on every unit (its seed): one or two large splashes with arms and
 * drops trailing the stroke's way, a few small blots, and specks that reach out across the region (at most
 * REACH_SHARE of its shorter side from the words), most of them to one side the unit picks. None lands on a word's real
 * ink box (so none between its letters or in a counter); the spatter together is at most SPOT_SHARE of the words' ink
 * and a splash at most SPLASH_SHARE of the unit's largest word, so the words stay the largest, brightest thing. Each
 * lands as the brush passes its place (the word nearest it, at its share across that word).
 */
const spotsOf = (u: Unit, o: Options, safe: Box, short: number, seed: number): Spot[] => {
  const r = rng(seed);
  const { block, size } = u;
  const pieces = u.words.flatMap((w, k) => w.pieces.map(pc => ({ pc, k })));
  const inks = pieces.map(({ pc }) => inkBoxOf(pc));
  const fill = WORD_FILL[o.brush] ?? 0.5;
  const wordInk = pieces.map(({ pc }) => pc.w * pc.size * fill);
  const budget = SPOT_SHARE * wordInk.reduce((a, b) => a + b, 0);
  // a splash leaves room in the budget for the rest of the spatter
  const splashMost = Math.min(SPLASH_SHARE * Math.max(...wordInk), 0.6 * budget);
  const reach = REACH_SHARE * short;
  const cx = block.x + block.w / 2;
  const cy = block.y + block.h / 2;
  // the side the stroke flings most of its ink to: out past its start (the left, where the loaded brush lands) or past
  // its end (the right, where it is flicked off), a little up or down; and how wide that fan is
  const side = (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 1.5;
  const fan = 0.8 + 0.9 * r();
  const spots: Spot[] = [];
  let used = 0;
  const landOf = (x: number, y: number) => {
    let bestK = 0;
    let bestD = Infinity;
    pieces.forEach(({ pc }, n) => {
      const dx = Math.max(pc.x - x, 0, x - pc.x - pc.w);
      const dy = Math.max(pc.y - y, 0, y - pc.y - pc.size);
      const dd = dx * dx + 4 * dy * dy;
      if (dd < bestD) {
        bestD = dd;
        bestK = n;
      }
    });
    const { pc, k } = pieces[bestK];
    const w = u.words[k];
    return clamp(w.a + w.d * clamp((x - pc.x) / Math.max(1, pc.w)), u.start, Math.max(u.start, u.whole));
  };
  // a point out from the words' block along `ang`, `out` past its edge (the block's half-extents taken as an ellipse)
  const outFrom = (ang: number, out: number) => ({
    x: cx + Math.cos(ang) * (block.w / 2 + out),
    y: cy + Math.sin(ang) * (block.h / 2 + out * 0.85),
  });
  const fits = (spot: Spot, clear: number) => {
    const box = spotBox(spot);
    if (!insideBox(box, safe)) return false;
    // its body and each drop on their own (the drops trail out; the box round them all is far bigger than the ink)
    const parts = [spotBox({ ...spot, drops: [] }), ...spot.drops.map(d => ({ x: d.x - d.r, y: d.y - d.r, w: 2 * d.r, h: 2 * d.r }))];
    if (parts.some(q => inks.some(b => meets(q, grow(b, clear))))) return false;
    // within reach of the words: the spot's centre no further than REACH_SHARE of the region's shorter side
    const dx = Math.max(block.x - spot.x, 0, spot.x - block.x - block.w);
    const dy = Math.max(block.y - spot.y, 0, spot.y - block.y - block.h);
    if (Math.hypot(dx, dy) > reach) return false;
    if (spots.some(q => q.kind !== 'speck' && meets(spotBox(q), box))) return false;
    return true;
  };
  const place = (spot: Spot, clear: number) => {
    const area = spotArea(spot);
    if (used + area > budget || !fits(spot, clear)) return false;
    used += area;
    spot.at = landOf(spot.x, spot.y);
    spots.push(spot);
    return true;
  };
  const k = o.splash;
  // one or two large splashes
  const splashes = k >= 0.5 && r() < 0.6 ? 2 : 1;
  for (let b = 0; b < splashes; b++)
    for (let attempt = 0; attempt < 32; attempt++) {
      let rad = size * lerp(SPLASH.r[0], SPLASH.r[1], r()) * (0.55 + 0.45 * k) * (attempt > 16 ? 0.4 : attempt > 8 ? 0.7 : 1);
      // the ink is thrown outward, away from the words: the splash's fingers and its drops fly on the way it came
      const ang = side + (r() - 0.5) * fan + (b ? Math.PI * (0.6 + 0.8 * r()) : 0);
      const lean = ang + (r() - 0.5) * 0.5;
      let outline = splashOutline(r, rad, lean);
      const a0 = polygonArea(outline);
      if (a0 > splashMost) {
        const f = Math.sqrt(splashMost / a0);
        rad *= f;
        outline = outline.map(q => ({ x: q.x * f, y: q.y * f }));
      }
      const at = outFrom(ang, rad * 1.8 + size * (0.05 + 0.35 * r()));
      // a fan of fine drops flung past it: the further a drop flies, the finer it is
      const drops = Array.from({ length: SPLASH.drops[0] + Math.floor(r() * (SPLASH.drops[1] - SPLASH.drops[0] + 1)) }, () => {
        const da = lean + (r() - 0.5) * 2 * SPLASH.fan;
        const far = r();
        const dist = rad * (1.5 + 2.1 * far);
        return { x: at.x + Math.cos(da) * dist, y: at.y + Math.sin(da) * dist, r: rad * (0.13 - 0.09 * far) * (0.7 + 0.6 * r()) };
      });
      if (place({ kind: 'blot', x: at.x, y: at.y, r: rad, outline, drops, at: 0 }, BLOT_CLEAR * size)) break;
    }
  // where none found room, a smaller one is tried round the words, every 15°, so every unit has its splash
  for (let a = 0; a < 24 && !spots.length; a++)
    for (const scale of [0.6, 0.4, 0.25]) {
      const rad = size * SPLASH.r[0] * scale * 1.5;
      const ang = side + (a * Math.PI) / 12;
      const at = outFrom(ang, rad * 1.8 + size * 0.06);
      const outline = splashOutline(r, rad, ang);
      const drops = [0, 1].map(d => ({ x: at.x + Math.cos(ang) * rad * (1.6 + 0.6 * d), y: at.y + Math.sin(ang) * rad * (1.6 + 0.6 * d), r: rad * (0.14 - 0.05 * d) }));
      if (place({ kind: 'blot', x: at.x, y: at.y, r: rad, outline, drops, at: 0 }, BLOT_CLEAR * size)) break;
    }
  // small blots
  const blots = Math.round(k * lerp(BLOTS.count[0], BLOTS.count[1], r()));
  for (let b = 0; b < blots; b++)
    for (let attempt = 0; attempt < 14; attempt++) {
      const rad = size * lerp(BLOTS.r[0], BLOTS.r[1], r() ** 1.5);
      const ang = side + (r() - 0.5) * fan * 1.6;
      const at = outFrom(ang, rad + size * 0.05 + (reach * 0.5) * r() ** 1.6);
      const drops = Array.from({ length: 1 + Math.floor(3 * r()) }, () => {
        const da = ang + (r() - 0.5) * 1.1;
        const dist = rad * (1.35 + 1.5 * r());
        return { x: at.x + Math.cos(da) * dist, y: at.y + Math.sin(da) * dist, r: rad * (0.14 + 0.24 * r()) };
      });
      if (place({ kind: 'blot', x: at.x, y: at.y, r: rad, outline: blotOutline(r, rad), drops, at: 0 }, BLOT_CLEAR * size)) break;
    }
  // specks, out across the region
  const specks = Math.round(k * lerp(SPECKS.count[0], SPECKS.count[1], r()));
  for (let b = 0; b < specks; b++)
    for (let attempt = 0; attempt < 10; attempt++) {
      const rad = size * lerp(SPECKS.r[0], SPECKS.r[1], r() ** 2);
      const ang = r() < 0.88 ? side + (r() - 0.5) * fan * 1.5 : r() * Math.PI * 2;
      const at = outFrom(ang, size * 0.1 + reach * r() ** 1.7);
      if (place({ kind: 'speck', x: at.x, y: at.y, r: rad, outline: [], drops: [], at: 0 }, SPECK_CLEAR * size)) break;
    }
  return spots;
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short units only where they come too fast to be read one by one (`unitsOf`).
 * Every unit is centred in the region, one size a line (fitting its longest unit, never under the floor, at most 1.25
 * times its neighbour line's). The brush paints each word as it is sung (`sweepOf`), and the ink it flings lands round
 * the words as it passes. A unit holds still until the next unit's brush starts: where there is time beyond its reading
 * time a ragged stroke wipes it off just before (else a cut); where the song leaves a gap, after its reading time (and
 * while its line is still sung) the stroke wipes it off. Before another part's line (manifest.lyrics) it is gone 0.2 s
 * and a frame early: its wipe gives way first, then its hold. A line with no text is left out; word times are not
 * needed. An option of the wrong kind falls back to its default.
 *
 * `cut` (for tests only) plans the song cut into the given units instead of the units `unitsOf` picks; `flick` (tests
 * only) gives every word's stroke that length.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][], flick?: number): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const safe: Box = { x: region.x + 1, y: region.y + 1, w: Math.max(1, region.width - 2), h: Math.max(1, region.height - 2) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, SIZE_CEIL * short);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };
  const S = streamOf(lines, all);
  const stopOf = (j: number) => Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
  const ranges = cut ?? unitsOf(S, frame);
  // a unit its part's bound leaves no room for, even started 0.2 s early, joins the unit before it when that is near
  // enough (its words then come with that unit, painted at most 0.4 s before they are sung), rather than being dropped
  if (!cut)
    for (let u = ranges.length - 1; u > 0; u--) {
      const [i, j] = ranges[u];
      const [pi] = ranges[u - 1];
      if (stopOf(j) > S[i].start - MARGIN + 3 * frame) continue;
      // its words can still be painted (at most 0.4 s before they are sung) a frame before the bound
      if (!S[i - 1].last && S[j].start - LEAD - AHEAD < stopOf(j) - frame && S[i].start - S[i - 1].start < APART) ranges.splice(u - 1, 2, [pi, j]);
    }
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  let dropped = 0;
  // a unit that its part's bound leaves too little room starts earlier, up to 0.2 s before its first word, so it still
  // shows for 2 frames and its 0.25 s whole where it can (the bound wins over the whole time)
  const starts = ranges.map(([i, j]) => {
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    return Math.max(0, Math.min(startOf(i), Math.max(S[i].start - MARGIN, stop - 2 * frame - aim)));
  });
  // never before the unit before has had 2 frames of its own
  for (let u = 1; u < starts.length; u++) starts[u] = Math.max(starts[u], Math.min(startOf(ranges[u][0]), starts[u - 1] + 2 * frame));
  // a unit whose strokes would be flicks (under 3 frames) starts a little earlier where the unit before has whole time
  // to spare past its 0.25 s, never more than 0.2 s before its first word is sung
  const least = leastOf(frame);
  const stopAt = (u: number) => stopOf(ranges[u][1]);
  if (!flick)
    for (let u = 1; u < ranges.length; u++) {
      const [i, j] = ranges[u];
      const limit = Math.min(starts[u + 1] ?? Infinity, stopAt(u));
      const ok = (start: number) => {
        const sw = sweepOf(S, i, j, start, limit, frame);
        return sw.d.every(d => d >= least - 1e-6) && limit - sw.whole >= aim - 1e-9;
      };
      if (ok(starts[u])) continue;
      const [pi, pj] = ranges[u - 1];
      const before = sweepOf(S, pi, pj, starts[u - 1], starts[u], frame).whole;
      const earliest = Math.max(before + aim, S[i].start - MARGIN, starts[u - 1] + 2 * frame);
      for (let c = starts[u] - frame; c >= earliest - 1e-9; c -= frame)
        if (ok(c)) {
          starts[u] = c;
          break;
        }
    }

  // 1. when each unit is painted, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  ranges.forEach(([i, j], u) => {
    const start = starts[u];
    const next = ranges[u + 1] ? starts[u + 1] : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) {
      dropped += j - i + 1;
      return;
    }
    const limit = Math.min(next, stop);
    const sw = sweepOf(S, i, j, start, limit, frame, flick);
    // a sweep that would run past the limit is squeezed into it (2 frames a word at least)
    let whole = sw.whole;
    if (whole > limit - frame) {
      const room = Math.max(0, limit - frame - start);
      const k = room / Math.max(1e-6, whole - start);
      sw.a = sw.a.map(a => start + (a - start) * k);
      sw.d = sw.d.map(d => d * k);
      whole = start + room;
    }
    const n = j - i + 1;
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd);
    let exit: number;
    let gone: number;
    let leave: Unit['leave'] = 'wipe';
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // a direct handover: the old unit is off before the new brush starts. Where a line ends and there is time to
      // spare past its reading time and its line's end, a short stroke wipes it; inside a line, or with no time, a cut
      const spare = next - Math.max(whole + read(n), lineEnd);
      const len = o.wipe === 'stroke' && S[j].last ? Math.min(WIPE_DIRECT, spare) : 0;
      if (len >= 3 * frame - 1e-9) {
        exit = next - len;
        gone = next;
      } else {
        leave = 'cut';
        exit = gone = next;
      }
    } else {
      // on its own: its reading time, then the wipe; before a bound the wipe gives way first, then the hold, but it
      // stays whole 0.25 s (at the song's end its reading time) unless the song itself ends
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = o.wipe === 'stroke' ? clamp(stop - whole - want, 0, WIPE) : 0;
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), stop, songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, stop, songEnd));
      if (gone - exit < 3 * frame - 1e-9) {
        leave = 'cut';
        gone = exit;
      }
    }
    const seed = hash(`${S[i].line.id}:${i}|${S.slice(i, j + 1).map(w => w.text).join(' ')}`);
    const rw = rng(seed);
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole,
      exit,
      gone,
      leave,
      words: S.slice(i, j + 1).map((w, k) => ({
        text: w.text,
        sung: w.start,
        key: w.key,
        a: sw.a[k],
        d: sw.d[k],
        pieces: [],
        teeth: teethOf(rw),
        bristles: Array.from({ length: 5 }, (_, b) => ({ at: (b + 0.15 + 0.7 * rw()) / 5, thick: 0.035 + 0.05 * rw(), reach: 0.2 + (BRISTLE - 0.2) * rw() })),
      })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      keyColour: false,
      spots: [],
      teeth: teethOf(rw),
      swash: null,
    });
  });

  // 2. one size a line: the biggest that fits its longest unit, not over the base, never under the floor; neighbour
  // lines' sizes kept within 1.25 of each other (only ever made smaller to do it)
  const room = { w: box.w * WIDTH_SHARE, h: box.h * HEIGHT_SHARE };
  const regionArea = region.width * region.height;
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text }));
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const mine = units.filter(un => lineOf(un) === id);
    const fits = mine.map(un => arrange(toksOf(un), base, room, measure).fit);
    let size = base * Math.min(1, ...fits);
    // a unit that comes and goes within FAST_UNIT keeps all its ink (words, stroke, spatter) under INK_MOST of the
    // region, so its cut is not a flash: units that fast may come more than 3 times a second
    for (const un of mine) {
      if (un.gone - un.start >= FAST_UNIT) continue;
      const ink = inkEstimate(un.words.map(w => w.text), size, measure, o.brush);
      if (ink > INK_MOST * regionArea) size *= Math.sqrt((INK_MOST * regionArea) / ink);
    }
    sizes.set(id, Math.max(floor, size));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 3. where each unit's words rest: centred, in 1 to 3 rows; a word too long even at the floor breaks into pieces
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  for (const unit of units) {
    let size = sizes.get(lineOf(unit))!;
    let toks = toksOf(unit);
    let { laid, fit } = arrange(toks, size, room, measure);
    if (fit < 1 - 1e-9) {
      // only a word too long even at the floor is broken (into pieces that fit there); any other shortfall, a measure
      // that is a hair wider at this size among them, is taken up by the size below
      toks = breakLong(toks, floor, room.w, measure);
      ({ laid, fit } = arrange(toks, size, room, measure));
      if (toks.length > 3) {
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowWidth([...last, t], size, measure) <= room.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, measure);
        fit = Math.min(room.w / laid.width, room.h / laid.height);
      }
      laid = shapeOf(joinRows(laid.rows), size, measure);
      fit = Math.min(room.w / laid.width, room.h / laid.height);
      if (fit < 1) {
        size *= fit;
        laid = shapeOf(laid.rows, size, measure);
      }
    }
    unit.size = size;
    // a little above the middle: the stroke runs under the words
    let y = clamp(cy - laid.height / 2 - 0.2 * size, box.y, Math.max(box.y, box.y + box.h - laid.height));
    const pieces: Piece[][] = unit.words.map(() => []);
    for (const row of laid.rows) {
      let x = cx - rowWidth(row, size, measure) / 2;
      for (const t of row) {
        const w = measure(t.text, size);
        pieces[t.word].push({ text: t.text, x, y, w, size });
        x += w + size * GAP;
      }
      y += size * PITCH;
    }
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const flat = pieces.flat();
    const x0 = Math.min(...flat.map(p => p.x));
    const y0 = Math.min(...flat.map(p => p.y));
    const x1 = Math.max(...flat.map(p => p.x + p.w));
    const y1 = Math.max(...flat.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // 4. the key colour is an emphasis, not a rhythm: a unit keeps it only while the colour changes at most 3 times in
  // any second (a change: the key colour coming on with a unit, or going off with it)
  const changes: number[] = [];
  const fits = (extra: number[]) => {
    const sorted = [...changes, ...extra].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < sorted.length; a++) {
      while (b < sorted.length && sorted[b] < sorted[a] + 1 - 1e-9) b++;
      if (b - a > KEY_CHANGES) return false;
    }
    return true;
  };
  for (const unit of units) {
    if (!unit.words.some(w => w.key)) continue;
    const extra = [unit.start, unit.gone];
    if (fits(extra)) {
      unit.keyColour = true;
      changes.push(...extra);
    }
  }

  // 5. the stroke each unit's brush leaves beside its words, and the ink it flings, made from its own words
  for (const unit of units) {
    const seed = hash(`${unit.id}|spots|${unit.words.map(w => w.text).join(' ')}`);
    unit.swash = swashOf(unit, safe, seed);
    unit.spots = spotsOf(unit, o, safe, short, seed);
  }
  return { units, o, region, frame, dropped };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** How far the brush has painted a word at t: 0 not begun, 1 done (read at the frame's end, so its first frame shows ink). */
export const revealOf = (p: StylePlan, w: UnitWord, t: number): number =>
  t < w.a - 1e-9 ? 0 : t >= w.a + w.d - 1e-9 ? 1 : clamp((t - w.a + p.frame) / (w.d + p.frame));

/** The edge's x at height y over a piece whose edge base is at `baseX` (letter height h, piece top y0). */
const edgeX = (teeth: number[], baseX: number, y: number, y0: number, h: number, amp = ROUGH * h) => {
  const f = clamp((y - (y0 - 0.4 * h)) / (1.8 * h)) * (teeth.length - 1);
  const k = Math.min(teeth.length - 2, Math.floor(f));
  const tooth = lerp(teeth[k], teeth[k + 1], f - k);
  return baseX + SLANT * (y - (y0 + h / 2)) + amp * tooth;
};
/** A word's edge base at reveal r: across the word from EDGE_RUN[0] to EDGE_RUN[1] of its width, so every frame of
 * the sweep shows part of it painted and part not; its teeth no deeper than the word is wide. */
const sweepEdge = (pc: Piece, r: number) => ({ baseX: pc.x + pc.w * lerp(EDGE_RUN[0], EDGE_RUN[1], r), amp: ROUGH * Math.min(pc.size, 1.2 * pc.w) });
/** How far the edge reaches each way of its base, in letter heights. */
const REACH = SLANT * 0.9 + ROUGH;
/** The heights the edge is drawn at, over a piece: from 0.4 of a letter above it to 0.4 below. */
const edgeYs = (teeth: number[], y0: number, h: number) => teeth.map((_, k) => y0 - 0.4 * h + (k / (teeth.length - 1)) * 1.8 * h);

/** Where the wipe's edge base is at t (null before it starts), across the unit's block. */
export const wipeBaseOf = (p: StylePlan, u: Unit, t: number): number | null => {
  if (u.leave !== 'wipe' || t < u.exit - 1e-9) return null;
  const q = clamp((t - u.exit + p.frame) / (u.gone - u.exit + p.frame));
  const m = REACH * u.size;
  return lerp(u.block.x - m, u.block.x + u.block.w + m, q);
};

/** A piece of a word drawn at a moment, in frame px, with the polygon that clips it (null: drawn whole). */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; h: number; size: number; role: 'word' | 'key'; reveal: number; wiping: boolean; clip: Pt[] | null };

/** The units drawn at t (a unit is drawn from its brush's start until it is gone). */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.start - 1e-9 && t < u.gone - 1e-9);

/** Every piece of every word drawn at song time t: painted on by its brush, wiped off by the stroke. */
export const piecesAt = (p: StylePlan, t: number): Drawn[] =>
  unitsAt(p, t).flatMap(u => {
    const wipe = wipeBaseOf(p, u, t);
    return u.words.flatMap((w, k) => {
      const r = revealOf(p, w, t);
      if (r <= 0) return [];
      return w.pieces.flatMap(pc => {
        const h = pc.size;
        const ys = edgeYs(w.teeth, pc.y, h);
        let clip: Pt[] | null = null;
        if (wipe !== null) {
          if (wipe - REACH * u.size >= pc.x + pc.w) return [];
          const yw = edgeYs(u.teeth, pc.y, h);
          clip = [...yw.map(y => ({ x: edgeX(u.teeth, wipe, y, pc.y, h), y })), { x: pc.x + pc.w + 0.6 * h, y: pc.y + 1.4 * h }, { x: pc.x + pc.w + 0.6 * h, y: pc.y - 0.4 * h }];
        } else if (r < 1) {
          const { baseX, amp } = sweepEdge(pc, r);
          clip = [{ x: pc.x - 0.6 * h, y: pc.y - 0.4 * h }, ...ys.map(y => ({ x: edgeX(w.teeth, baseX, y, pc.y, h, amp), y })), { x: pc.x - 0.6 * h, y: pc.y + 1.4 * h }];
        }
        return [{ unit: u.id, word: k, text: pc.text, x: pc.x, y: pc.y, w: pc.w, h: pc.size, size: pc.size, role: w.key && u.keyColour ? 'key' : 'word', reveal: r, wiping: wipe !== null, clip } as Drawn];
      });
    });
  });

/**
 * What the style draws at song time t, in frame pixels: one box a piece of a word that shows (any of it painted and not
 * yet wiped); [] when nothing shows. The ink round the words is not text and has no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => piecesAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));

/** A spot of ink as drawn at a moment: its size (it grows in over LAND_FRAMES, then holds), in frame px. */
export type DrawnSpot = Spot & { unit: string; scale: number };

/** The blots and specks drawn at t: each from when the brush passes its place until the wipe passes it (or the cut). */
export const spatterAt = (p: StylePlan, t: number): DrawnSpot[] =>
  unitsAt(p, t).flatMap(u => {
    const wipe = wipeBaseOf(p, u, t);
    return u.spots.flatMap(s => {
      if (t < s.at - 1e-9) return [];
      const b = spotBox(s);
      if (wipe !== null && wipe - REACH * u.size >= b.x + b.w) return [];
      const scale = lerp(0.55, 1, clamp((t - s.at + p.frame) / (LAND_FRAMES * p.frame)));
      return [{ ...s, unit: u.id, scale }];
    });
  });

/** The stroke beside a unit as drawn at t: as far as the brush has drawn it, less what the wipe has taken. */
export type DrawnSwash = { unit: string; pts: Pt[] };

/** The strokes drawn at t: each drawn on from its unit's start until its words are whole, wiped off with them. */
export const swashesAt = (p: StylePlan, t: number): DrawnSwash[] =>
  unitsAt(p, t).flatMap(u => {
    const sw = u.swash;
    if (!sw) return [];
    // read at the frame's end, as the words are, so its first frame shows ink
    const q = t >= sw.to - 1e-9 ? 1 : clamp((t - sw.from + p.frame) / (sw.to - sw.from + p.frame));
    const wipe = wipeBaseOf(p, u, t);
    const left = wipe === null ? -Infinity : wipe;
    const right = lerp(sw.xs[0], sw.xs[sw.xs.length - 1], q);
    const pts = swashPoly(sw, left, right);
    return pts ? [{ unit: u.id, pts }] : [];
  });

/**
 * The ink of each unit drawn at t, as an area in px²: its words (each piece's box times the face's fill, times how much
 * of it shows), its stroke and its spatter. Used to keep what appears or goes at once under a tenth of the region.
 */
export const inkAt = (p: StylePlan, t: number, shown: (d: Drawn) => number): Map<string, number> => {
  const out = new Map<string, number>();
  const add = (id: string, v: number) => out.set(id, (out.get(id) ?? 0) + v);
  const fill = WORD_FILL[p.o.brush] ?? 0.5;
  for (const d of piecesAt(p, t)) add(d.unit, d.w * d.h * fill * shown(d));
  for (const sw of swashesAt(p, t)) add(sw.unit, polygonArea(sw.pts));
  for (const s of spatterAt(p, t)) add(s.unit, spotArea(s, s.scale));
  return out;
};

/** A bristle streak of the brush head, in frame px: a tapering sliver running ahead of the edge. */
export type Head = { unit: string; word: number; pts: Pt[] };

/** The bristle streaks of every word the brush is over at t (only while it paints the word). */
export const headsAt = (p: StylePlan, t: number): Head[] => {
  const out: Head[] = [];
  const r0 = p.region;
  const keep = (pt: Pt): Pt => ({ x: clamp(pt.x, r0.x + 1, r0.x + r0.width - 1), y: clamp(pt.y, r0.y + 1, r0.y + r0.height - 1) });
  for (const u of unitsAt(p, t)) {
    if (wipeBaseOf(p, u, t) !== null) continue;
    u.words.forEach((w, k) => {
      const r = revealOf(p, w, t);
      if (r <= 0 || r >= 1) return;
      for (const pc of w.pieces) {
        const h = pc.size;
        const { baseX, amp } = sweepEdge(pc, r);
        for (const b of w.bristles) {
          const y = pc.y + b.at * h;
          const x0 = Math.max(pc.x - 0.1 * h, edgeX(w.teeth, baseX, y, pc.y, h, amp) - 0.08 * h);
          // the streak thins as the brush runs dry over the word, and never reaches past the word's end (nor into the
          // next word, GAP away)
          const reach = Math.min(b.reach * h * (1 - 0.4 * r), pc.x + pc.w + 0.1 * h - x0);
          if (reach <= 0.02 * h) continue;
          const th = b.thick * h;
          const x1 = x0 + reach;
          out.push({
            unit: u.id,
            word: k,
            pts: [
              { x: x0, y: y - th / 2 },
              { x: x1 - 0.35 * reach, y: y - th * 0.35 },
              { x: x1, y },
              { x: x1 - 0.35 * reach, y: y + th * 0.35 },
              { x: x0, y: y + th / 2 },
            ].map(keep),
          });
        }
      }
    });
  }
  return out;
};

/** The box round a list of points. */
export const boxOfPts = (pts: Pt[]): Box => {
  const xs = pts.map(q => q.x);
  const ys = pts.map(q => q.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** A unit is whole at t: every word painted, at rest, nothing wiping it. */
export const isWhole = (p: StylePlan, u: Unit, t: number): boolean =>
  t >= u.start - 1e-9 && t < u.gone - 1e-9 && wipeBaseOf(p, u, t) === null && u.words.every(w => revealOf(p, w, t) >= 1);

/** The picture the style wants: black ink (sumi) is painted on a light picture; the other inks take the picture as it is. */
export const pictureOf = (_lines: LyricLine[], options: unknown): ((t: number) => PictureWant) => {
  const ink = trusted(options).ink;
  return () => (ink === 'sumi' ? 'light' : null);
};
