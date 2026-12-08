// ink-splash's plan: which words share a unit, where they rest, when a brush paints each word on (a mask whose leading
// edge is ragged, with bristle streaks running ahead of it), the ink the stroke flings round the words (blots with
// drops trailing in the stroke's direction, and specks), and how the unit leaves (a ragged stroke wipes it off, or a
// cut). Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx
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
export const APART = 0.5;
/** A unit never spans more than this from its first word's paint to its last word's singing, s. */
export const EARLY = 0.4;
/** The least time a unit stands whole (every word painted, nothing wiping it), s. */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 4;
/** The longest the brush takes over one word, s; fast singing shortens it to 2 frames. */
export const SWEEP = 0.16;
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
export const ROUGH = 0.14;
/** The edge leans: its foot runs this far ahead of its head, per letter height. */
export const SLANT = 0.18;
/** The bristle streaks run at most this far ahead of the edge, in letter heights. */
export const BRISTLE = 0.34;
/** Blots a unit at splash 1 (the count scales with splash), their radius range in sizes, how far they land from the words. */
export const BLOTS = { most: 8, r: [0.07, 0.22], from: [0.06, 0.56] } as const;
/** Specks a unit at splash 1, their radius range in sizes, how far out they land (in sizes from the words' box). */
export const SPECKS = { most: 30, r: [0.008, 0.026], reach: 0.9 } as const;
/** A blot covers at most this share of any word's box, and never its middle band (the letters' body). */
export const BLOT_SHARE = 0.03;
/** The band of a word's box a blot never enters: all but this share at its top and at its foot. */
export const BAND = 0.18;
/** Specks keep this far clear of every word's box, in sizes (so none sits in a letter's counter). */
export const SPECK_CLEAR = 0.05;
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
    splash: within(o.splash, 0, 1, d.splash),
    wipe: pick(WIPES, o.wipe, d.wipe),
    size: within(o.size, 16, 500, d.size),
    hold: within(o.hold, 0, 5, d.hold),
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
 * When the brush paints each word of the unit S[i..j] that starts at `start`, with the next thing at `limit`: each
 * word from when it is sung (less LEAD) and never before the word before it is done, over SWEEP at most and done
 * READ_BY after it is sung (a frame early, so a drawn frame shows it whole in time), at least 2 frames for a lone word
 * and 1 a word in a shared unit (the brush runs on from word to word). Where that leaves the unit whole under 0.25 s before `limit`, the
 * sweeps shorten first (to those floors), then later words are
 * painted ahead of their singing (at most AHEAD). Gives each word's start `a` and length `d`, and the unit's whole time.
 */
export const sweepOf = (S: Sung[], i: number, j: number, start: number, limit: number, frame: number) => {
  const aim = aimOf(frame);
  const lengths = [...new Set([SWEEP, 0.12, 0.09, 3 * frame, 2 * frame, frame].filter(x => x >= frame - 1e-9 && x <= SWEEP + 1e-9))].sort((x, y) => y - x);
  const aheads = [0, 0.05, 0.1, 0.17, 0.25, AHEAD];
  let best: { a: number[]; d: number[]; whole: number } | null = null;
  for (const ahead of aheads)
    for (const D of lengths) {
      const a: number[] = [];
      const d: number[] = [];
      let b = start;
      for (let k = i; k <= j; k++) {
        const ak = k === i ? start : Math.max(b, S[k].start - LEAD - ahead);
        // a lone word's sweep shows on 2 frames at least; in a shared unit each word takes a frame at least, so the
        // brush is still seen on 2 frames or more as it runs on from word to word
        const least = k === i && j === i ? 2 * frame : frame;
        const dk = clamp(Math.min(D, S[k].start + READ_BY - frame - ak), least, Math.max(least, D));
        a.push(ak);
        d.push(dk);
        b = ak + dk;
      }
      const whole = b;
      if (!best || limit - whole > limit - best.whole + 1e-9) best = { a, d, whole };
      if (limit - whole >= aim - 1e-9) return { a, d, whole };
    }
  return best!;
};

/**
 * The units: runs of words painted together. A word stands alone when, from its paint to the next unit's, there is
 * room for its sweep and 0.25 s whole; otherwise it joins the words beside it until the unit has that room. Of the ways
 * to cut the song that meet this, it takes the one that leaves the most words alone, then the one whose shared units
 * are smallest; it crosses a line break only where a unit would otherwise not stand whole 0.25 s. A unit never takes a
 * word sung 0.5 s or more after the word before it, one sung more than 0.4 s after the unit starts, nor a fifth word.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const whole = next - sweepOf(S, i, j, startOf(i), next, frame).whole;
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    return 1e5 * Math.max(0, aim - whole) + (size > 1 ? size + 0.1 * (size - 1) : 0) + (size >= 4 ? 6 : 0) + 100 * breaks;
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
};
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
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.15 : 1)) best = { laid, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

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

/** An edge's teeth: mostly small wander, and every few a deep bristle tooth ahead or behind. */
const teethOf = (r: () => number, n = 22): number[] =>
  Array.from({ length: n }, () => {
    const tooth = r();
    return tooth < 0.18 ? -1 + 0.2 * r() : tooth > 0.86 ? 1 - 0.2 * r() : (r() - 0.5) * 0.9;
  });

/** A blot's outline: a rounded lump whose radius wanders, about (0, 0). */
const blotOutline = (r: () => number, rad: number): Pt[] => {
  const n = 12;
  const radii = Array.from({ length: n }, () => rad * (0.72 + 0.42 * r()));
  // smoothed once so the lump stays round, not spiky
  const smooth = radii.map((v, k) => (radii[(k + n - 1) % n] + 2 * v + radii[(k + 1) % n]) / 4);
  return smooth.map((v, k) => ({ x: Math.cos((k / n) * Math.PI * 2) * v * 1.12, y: Math.sin((k / n) * Math.PI * 2) * v * 0.9 }));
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

/** A word piece's middle band: the letters' body, which no blot enters. */
export const bandOf = (pc: { x: number; y: number; w: number; size: number }): Box => ({ x: pc.x, y: pc.y + BAND * pc.size, w: pc.w, h: pc.size * (1 - 2 * BAND) });

/**
 * The ink the stroke flings round a unit: blots (rounded lumps with 1 to 3 drops trailing to the right, the stroke's
 * way) above and below the rows and beyond their ends, and fine specks further out. None is under a word's body; a blot
 * covers at most BLOT_SHARE of a word's box, a speck stays SPECK_CLEAR clear of every word. Each lands as the brush
 * passes its place (the word nearest it, at its share across that word).
 */
const spotsOf = (u: Unit, o: Options, safe: Box, seed: number): Spot[] => {
  const r = rng(seed);
  const { block, size } = u;
  const pieces = u.words.flatMap((w, k) => w.pieces.map(pc => ({ pc, k })));
  const boxes = pieces.map(({ pc }) => ({ x: pc.x, y: pc.y, w: pc.w, h: pc.size }));
  const covered = boxes.map(() => 0);
  const spots: Spot[] = [];
  const landOf = (x: number, y: number) => {
    // the piece nearest the spot: it lands as the brush passes its share across that piece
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
    return w.a + w.d * clamp((x - pc.x) / Math.max(1, pc.w));
  };
  const nBlots = Math.round(BLOTS.most * o.splash);
  for (let b = 0; b < nBlots; b++)
    for (let attempt = 0; attempt < 14; attempt++) {
      const { pc } = pieces[Math.floor(r() * pieces.length)];
      const rad = size * lerp(BLOTS.r[0], BLOTS.r[1], r() ** 1.5);
      const gap = size * lerp(BLOTS.from[0], BLOTS.from[1], r() ** 1.3);
      const side = r();
      let x: number;
      let y: number;
      if (side < 0.42) {
        x = pc.x + r() * pc.w;
        y = pc.y - gap - rad * 0.9;
      } else if (side < 0.84) {
        x = pc.x + r() * pc.w;
        y = pc.y + pc.size + gap + rad * 0.9;
      } else {
        x = side < 0.92 ? block.x - gap - rad : block.x + block.w + gap + rad;
        y = block.y + r() * block.h;
      }
      const outline = blotOutline(r, rad);
      const drops = Array.from({ length: 1 + Math.floor(3 * r()) }, () => {
        const ang = (r() - 0.5) * 1.1;
        const dist = rad * (1.35 + 1.5 * r());
        return { x: x + Math.cos(ang) * dist, y: y + Math.sin(ang) * dist, r: rad * (0.14 + 0.24 * r()) };
      });
      const spot = { kind: 'blot' as const, x, y, r: rad, outline, drops, at: 0 };
      const box = spotBox(spot);
      if (!insideBox(box, safe)) continue;
      if (pieces.some(({ pc: q }) => meets(box, bandOf(q)))) continue;
      const adds = boxes.map(bx => overlapArea(box, bx));
      if (adds.some((v, n) => covered[n] + v > BLOT_SHARE * boxes[n].w * boxes[n].h)) continue;
      adds.forEach((v, n) => (covered[n] += v));
      spot.at = landOf(x, y);
      spots.push(spot);
      break;
    }
  const nSpecks = Math.round(SPECKS.most * o.splash);
  const clear = SPECK_CLEAR * size;
  for (let s = 0; s < nSpecks; s++)
    for (let attempt = 0; attempt < 10; attempt++) {
      const ang = r() * Math.PI * 2;
      const reach = (0.15 + SPECKS.reach * r() ** 0.8) * size;
      const cx = block.x + block.w / 2;
      const cy = block.y + block.h / 2;
      const x = cx + Math.cos(ang) * (block.w / 2 + reach);
      const y = cy + Math.sin(ang) * (block.h / 2 + reach * 0.8);
      const rad = size * lerp(SPECKS.r[0], SPECKS.r[1], r() ** 2);
      const spot: Spot = { kind: 'speck', x, y, r: rad, outline: [], drops: [], at: 0 };
      const box = spotBox(spot);
      if (!insideBox(box, safe)) continue;
      if (boxes.some(bx => meets(box, { x: bx.x - clear, y: bx.y - clear, w: bx.w + 2 * clear, h: bx.h + 2 * clear }))) continue;
      spot.at = landOf(x, y);
      spots.push(spot);
      break;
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
 * `cut` (for tests only) plans the song cut into the given units instead of the units `unitsOf` picks.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const safe: Box = { x: region.x + 1, y: region.y + 1, w: Math.max(1, region.width - 2), h: Math.max(1, region.height - 2) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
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
      if (S[j].start - LEAD - AHEAD < stopOf(j) - frame && S[i].start - S[i - 1].start < APART) ranges.splice(u - 1, 2, [pi, j]);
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
    const sw = sweepOf(S, i, j, start, limit, frame);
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
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd) + o.hold;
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
        bristles: Array.from({ length: 7 }, (_, b) => ({ at: (b + 0.2 + 0.6 * rw()) / 7, thick: 0.025 + 0.05 * rw(), reach: 0.15 + (BRISTLE - 0.15) * rw() })),
      })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      keyColour: false,
      spots: [],
      teeth: teethOf(rw),
    });
  });

  // 2. one size a line: the biggest that fits its longest unit, not over the base, never under the floor; neighbour
  // lines' sizes kept within 1.25 of each other (only ever made smaller to do it)
  const room = { w: box.w, h: box.h };
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text }));
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fits = units.filter(un => lineOf(un) === id).map(un => arrange(toksOf(un), base, room, measure).fit);
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fits)));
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
      toks = breakLong(toks, size, room.w, measure);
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
      if (fit < 1) {
        size *= fit;
        laid = shapeOf(laid.rows, size, measure);
      }
    }
    unit.size = size;
    let y = clamp(cy - laid.height / 2, box.y, Math.max(box.y, box.y + box.h - laid.height));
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

  // 5. the ink each unit's stroke flings, made from its own words
  for (const unit of units) unit.spots = spotsOf(unit, o, safe, hash(`${unit.id}|spots|${unit.words.map(w => w.text).join(' ')}`));
  return { units, o, region, frame, dropped };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** How far the brush has painted a word at t: 0 not begun, 1 done (read at the frame's end, so its first frame shows ink). */
export const revealOf = (p: StylePlan, w: UnitWord, t: number): number =>
  t < w.a - 1e-9 ? 0 : t >= w.a + w.d - 1e-9 ? 1 : clamp((t - w.a + p.frame) / (w.d + p.frame));

/** The edge's x at height y over a piece whose edge base is at `baseX` (letter height h, piece top y0). */
const edgeX = (teeth: number[], baseX: number, y: number, y0: number, h: number) => {
  const f = clamp((y - (y0 - 0.4 * h)) / (1.8 * h)) * (teeth.length - 1);
  const k = Math.min(teeth.length - 2, Math.floor(f));
  const tooth = lerp(teeth[k], teeth[k + 1], f - k);
  return baseX + SLANT * (y - (y0 + h / 2)) + ROUGH * h * tooth;
};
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
          const m = REACH * h;
          const baseX = pc.x - m + r * (pc.w + 2 * m);
          clip = [{ x: pc.x - 0.6 * h, y: pc.y - 0.4 * h }, ...ys.map(y => ({ x: edgeX(w.teeth, baseX, y, pc.y, h), y })), { x: pc.x - 0.6 * h, y: pc.y + 1.4 * h }];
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
        const m = REACH * h;
        const baseX = pc.x - m + r * (pc.w + 2 * m);
        for (const b of w.bristles) {
          const y = pc.y + b.at * h;
          const x0 = edgeX(w.teeth, baseX, y, pc.y, h) - 0.08 * h;
          // the streak thins as the brush runs dry over the word, and never reaches past the word's end
          const reach = Math.min(b.reach * h * (1 - 0.4 * r), pc.x + pc.w + 0.25 * h - x0);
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
