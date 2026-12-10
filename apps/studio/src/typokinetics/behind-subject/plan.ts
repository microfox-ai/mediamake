// behind-subject's plan: each phrase is a block, its key word giant and set to cross the picture's subject (drawn behind
// her, she covers part of it), the other words of the phrase small, placed round the subject where she never covers
// them. The giant word slides or towers in from the region's edge, turning; small words arrive as they are sung; the
// block drifts up a little while it holds and is cut when the next block arrives (or slides off when nothing comes).
//
// The style cannot see the subject: where she is comes from one option, `subject`, a box in fractions of the frame.
// Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx draws `liveAt(plan, t)`.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, DEPTHS, ENTERS, EXITS, PLACES, type Options } from './options.ts';

/** Every block is whole (every word arrived, at rest) at least this long, when the song allows. */
export const WHOLE = 0.25;
/** How far the build may run ahead of the singing, and how far a block may stay into the next one's time. */
export const LATITUDE = 0.2;
/** A word sung this long or more after the word before it never joins its block. */
export const NEVER_JOIN = 0.5;
/** The shortest entrance: two frames at 30 fps. */
export const MIN_ENTER = 2 / 30;
/** A small word's arrival (a quick pop), at most. */
export const SMALL_IN = 0.12;
/** The slide off when nothing comes after a block. */
export const EXIT_TIME = 0.3;
/** A block with nothing after it stays at least this long from its arrival. */
const DWELL = 1;
/** Nothing stays longer than this after its last line ends. */
const AFTER_LINE = 1.5;
/** A line of up to this many words is one phrase; a longer one is cut into phrases of 1 to this many. */
const MAX_PHRASE = 5;
/** A block joined from fast phrases takes at most this many words. */
const MAX_BLOCK = 12;
/** Rows of small words sit this many times their size apart. */
const PITCH = 1.12;
/** The giant word's turn as it slides in, in degrees. */
export const SLIDE_TURN = 9;
/** Blocks start at least this far apart: never more than about 3 new blocks a second. */
export const MIN_SPAN = 0.32;
/** A block's reading time: 0.3 s and 0.12 s a word. */
export const readOf = (words: number) => 0.3 + 0.12 * words;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) && v >= a && v <= b ? v : fallback);
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeIn = (p: number) => p * p;

/** A box in fractions of the frame, `x0, y0, x1, y1`, each 0 to 1 with x0 < x1 and y0 < y1; null when it is not one. */
export const boxOf = (text: string): [number, number, number, number] | null => {
  const n = String(text)
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (n.length !== 4 || !n.every(v => Number.isFinite(v) && v >= 0 && v <= 1)) return null;
  const [x0, y0, x1, y1] = n;
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
};

/** `none`: no subject to dodge (the finished in-front look). */
export const isNone = (text: unknown) => typeof text === 'string' && text.trim().toLowerCase() === 'none';

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    ...o,
    depth: inList(DEPTHS, o.depth, d.depth),
    subject: isNone(o.subject) ? 'none' : boxOf(o.subject) ? o.subject : d.subject,
    cover: within(o.cover, 0, 0.34, d.cover),
    giant: {
      font: o.giant.font.trim() ? o.giant.font : d.giant.font,
      weight: within(o.giant.weight, 100, 900, d.giant.weight),
      colour: o.giant.colour,
      size: within(o.giant.size, 0.1, 0.7, d.giant.size),
    },
    small: {
      font: o.small.font.trim() ? o.small.font : d.small.font,
      weight: within(o.small.weight, 100, 900, d.small.weight),
      ratio: within(o.small.ratio, 0.25, 0.6, d.small.ratio),
    },
    place: inList(PLACES, o.place, d.place),
    enter: inList(ENTERS, o.enter, d.enter),
    time: within(o.time, MIN_ENTER, 1, d.time),
    exit: inList(EXITS, o.exit, d.exit),
    drift: within(o.drift, 0, 0.06, d.drift),
    ghost: {
      show: o.ghost.show,
      size: within(o.ghost.size, 1, 3, d.ghost.size),
      strength: within(o.ghost.strength, 0, 0.3, d.ghost.strength),
    },
    hold: within(o.hold, 0, 5, d.hold),
  };
};

/** Whether the style asks to be drawn behind the subject (a value of the wrong kind gives the default, behind). */
export const isBehind = (options: unknown): boolean => resolve(options).depth === 'behind';

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 8, region.height / 8);

/** The giant word's colour: the option, else the video's word colour, else white. */
export const giantColourOf = (o: Options, colours?: { word?: string }): string => o.giant.colour || colours?.word || '#ffffff';

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
/** Small connecting words: never picked as the giant word while a block has another word. */
const STOP = new Set(
  'a an the and or but nor so yet of to in on at by for from with as into onto over under up down out off i im ive id ill me my mine you youre your yours we our us he him his she her it its they them their is am are was were be been being do does did have has had will would can could shall should may might must not no yes just that this these those there here then than what when where who why how all oh ooh yeah hey la na'.split(
    ' ',
  ),
);
const isContent = (w: string) => !STOP.has(norm(w)) && [...norm(w)].length >= 3;

/** Which of a line's words its htmlText marks with <b>; a line whose words are all marked counts as having none. */
export const marksOf = (line: LyricLine, words: string[]): boolean[] => {
  const none = words.map(() => false);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b>/i.test(html)) return none;
  // word by word when the html has the line's words; else every word that matches a marked one
  const marked: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
  }
  if (marked.length === words.length) return marked.every(Boolean) ? none : marked;
  const set = new Set<string>();
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (norm(w)) set.add(norm(w));
  const out = words.map(w => set.has(norm(w)));
  return out.every(Boolean) ? none : out;
};

/**
 * A line's words cut into phrases: a line of up to five words is one; a longer one is cut into phrases of 1 to 5 words,
 * 3 or 4 by choice, after a comma or a stop rather than across one, each with a word worth making the giant word.
 */
export const phrasesOf = (words: string[]): [number, number][] => {
  const n = words.length;
  if (n <= MAX_PHRASE) return [[0, n]];
  const cost = (a: number, b: number) => {
    const len = b - a;
    let c = 1 + (len === 1 ? 0.9 : len === 2 ? 0.35 : len === 5 ? 0.3 : 0);
    let content = false;
    for (let i = a; i < b; i++) {
      if (isContent(words[i])) content = true;
      if (i < b - 1 && /[,.;:!?]$/.test(words[i])) c += 0.8;
    }
    if (!content) c += 1.5;
    if (/[,.;:!?]$/.test(words[b - 1])) c -= 0.3;
    return c;
  };
  const best = Array(n + 1).fill(Infinity);
  const from = Array(n + 1).fill(0);
  best[0] = 0;
  for (let b = 1; b <= n; b++)
    for (let len = 1; len <= MAX_PHRASE && len <= b; len++) {
      const c = best[b - len] + cost(b - len, b);
      if (c < best[b] - 1e-9) {
        best[b] = c;
        from[b] = b - len;
      }
    }
  const out: [number, number][] = [];
  for (let b = n; b > 0; b = from[b]) out.unshift([from[b], b]);
  return out;
};

/** A sung word: as shown, when it is sung, whether it is marked, and its line. */
type Word = { text: string; sung: number; end: number; mark: boolean; lineId: string; lineEnd: number };
type Phrase = { a: number; b: number; line: number };

/** The words of every line with text, lines in order of their start, each word's time no earlier than the one before. */
const wordsOf = (lines: LyricLine[], o: Options): { words: Word[]; phrases: Phrase[] } => {
  const words: Word[] = [];
  const phrases: Phrase[] = [];
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  let last = 0;
  shown.forEach((line, li) => {
    const timed = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
    const raw = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = marksOf(line, raw);
    const n = raw.length;
    const start = words.length;
    raw.forEach((w, i) => {
      const t = timed.length ? timed[i].start : line.start + (i * (line.end - line.start)) / n;
      const e = timed.length && Number.isFinite(timed[i].end) ? timed[i].end : line.start + ((i + 1) * (line.end - line.start)) / n;
      last = Math.max(last, t, 0);
      // a trailing comma or semicolon and double quotes are left off; a stop, ! and ? stay
      const clean = w.replace(/["“”]/g, '').replace(/[,;:]+$/, '') || w;
      words.push({ text: o.caps ? clean.toLocaleUpperCase() : clean, sung: last, end: Math.max(last, e), mark: marks[i], lineId: line.id, lineEnd: Math.max(line.end, last) });
    });
    for (const [a, b] of phrasesOf(raw)) phrases.push({ a: start + a, b: start + b, line: li });
  });
  return { words, phrases };
};

/** The giant word among a block's words: the longest marked word, else a seeded pick among its longest words. */
export const giantIn = (words: { text: string; mark: boolean }[], seed: number): number => {
  const all = words.map((w, i) => ({ w, i })).filter(x => x.w.mark);
  // among the marked words, one worth making giant (not a small connecting word) first; the longest, a later one on a tie
  const marked = all.some(x => isContent(x.w.text)) ? all.filter(x => isContent(x.w.text)) : all;
  if (marked.length) return marked.reduce((p, q) => ([...norm(q.w.text)].length >= [...norm(p.w.text)].length ? q : p)).i;
  const pool = words.map((w, i) => ({ w, i })).filter(x => isContent(x.w.text));
  const from = pool.length ? pool : words.map((w, i) => ({ w, i }));
  const longest = Math.max(...from.map(x => [...norm(x.w.text)].length || [...x.w.text].length));
  const long = from.filter(x => ([...norm(x.w.text)].length || [...x.w.text].length) >= 0.75 * longest);
  return long[seed % long.length].i;
};

/** A word of a block at rest, in frame pixels (its text box's top left, width and size), with when it arrives. */
export type Piece = { text: string; x: number; y: number; w: number; size: number; giant: boolean; sung: number; arrive: number; enter: number; lineId: string };
/** How a block is laid out against the subject's box: crossing her from the side, clear of her box, with no box in the region, or centred over a box that fills it. */
export type Mode = 'side' | 'clear' | 'free' | 'fill';
export type Block = {
  id: string;
  pieces: Piece[];
  /** When it first shows (its first word's arrival). */
  at: number;
  /** When its first word is sung. */
  sung: number;
  /** When it starts to leave: a cut (gone at once) or the slide off. */
  exitFrom: number;
  /** When nothing of it shows any more. */
  gone: number;
  /** The free side of the subject (where the giant word comes from and the block leaves to): 1 right, -1 left. */
  open: 1 | -1;
  mode: Mode;
  /** Which step of the ladder laid it out. */
  rung: Rung;
};
export type StylePlan = {
  blocks: Block[];
  o: Options;
  region: Region;
  /** The subject's box in frame pixels, or null when it does not reach the region. */
  subject: { x0: number; y0: number; x1: number; y1: number } | null;
  /**
   * Some block found no room clear of the subject's box (it covers the region): such a block is centred as if she were not
   * there. `behind` is decided by the options alone, so the style cannot move itself to the front layer: drawn behind, she
   * covers those words (the card tells the caller to set depth 'in front', or a region beside her, for such a box).
   */
  ignored: boolean;
};
/** A plan's input: the frame's size (to place the subject's box) and the giant word's own measure. */
export type BehindInput = PlanInput<Options> & { frame?: { width: number; height: number }; measureGiant?: Measure };

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Laid = { pieces: Omit<Piece, 'sung' | 'arrive' | 'enter' | 'lineId'>[]; mode: Mode; open: 1 | -1 };

/** The words in rows no wider than `width`, each as full as it can be; null when one word alone is wider. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] | null => {
  const rows: string[] = [];
  for (const word of words) {
    if (measure(word, size) > width + 1e-6) return null;
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows;
};
const colHeight = (rows: number, F: number) => (rows ? rows * PITCH * F - (PITCH - 1) * F : 0);

/** Row pieces: each row split back into its words, placed left to right from x. */
const rowPieces = (row: string, x: number, y: number, F: number, measure: Measure) => {
  const out: Laid['pieces'] = [];
  const space = measure(' ', F);
  let cx = x;
  for (const w of row.split(' ')) {
    const ww = measure(w, F);
    out.push({ text: w, x: cx, y, w: ww, size: F, giant: false });
    cx += ww + space;
  }
  return out;
};

type Fit = { before: string[]; giant: string; after: string[]; floor: number; ratio: number; size: number; measure: Measure; measureGiant: Measure };

/**
 * The block in a box, nothing covered: the giant word centred and as big as the box and `size` allow, the small words in
 * centred rows above and below it. When it does not fit, the giant word gets smaller first; under the floor every word
 * gets smaller together.
 */
const layFree = (f: Fit, box: Rect, mode: Mode, open: 1 | -1): Laid | null => {
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  if (bw <= 1 || bh <= 1) return null;
  const per = Math.max(1e-6, f.measureGiant(f.giant, 100) / 100);
  let H = Math.min(bw / per, f.size, bh);
  for (let guard = 0; guard < 400 && H > 0.5; guard++, H *= 0.96) {
    const F = H > f.floor ? Math.min(H, Math.max(f.floor, f.ratio * H)) : H;
    const rb = f.before.length ? wrap(f.before, bw, F, f.measure) : [];
    const ra = f.after.length ? wrap(f.after, bw, F, f.measure) : [];
    if (!rb || !ra) continue;
    const g = 0.18 * F;
    const hb = colHeight(rb.length, F) + (rb.length ? g : 0);
    const ha = colHeight(ra.length, F) + (ra.length ? g : 0);
    if (hb + H + ha > bh + 1e-6) continue;
    const W = per * H;
    const top = box.y0 + (bh - hb - H - ha) / 2;
    const gx = box.x0 + (bw - W) / 2;
    const pieces: Laid['pieces'] = [];
    rb.forEach((r, i) => pieces.push(...rowPieces(r, box.x0 + (bw - f.measure(r, F)) / 2, top + i * PITCH * F, F, f.measure)));
    pieces.push({ text: f.giant, x: gx, y: top + hb, w: W, size: H, giant: true });
    ra.forEach((r, i) => pieces.push(...rowPieces(r, box.x0 + (bw - f.measure(r, F)) / 2, top + hb + H + g + i * PITCH * F, F, f.measure)));
    return { pieces, mode, open };
  }
  return null;
};

/** How a side layout sets its small words: `bands` lets a row run the region's width where her box does not reach its height; `low` lets the giant word go smaller. */
type Way = { bands: boolean; low: boolean };

/** The most of a word's width her box may cover: `cover`, and at most a quarter for a word under 6 letters. */
const shareOf = (word: string, o: Options) => ([...word].length < 6 ? Math.min(o.cover, 0.25) : o.cover);

/**
 * The block beside the subject, its giant word crossing her: the word reaches from the free side into her box by at most
 * its share of its width and a third of its letters (its far end clear), as big as the free side allows; the small words in
 * the free column (never in her box), above the giant word (those before it) and below (those after), or, with `split`,
 * those before it on her other side, or, with `edge`, all of them in one small row at the bottom of the free side. With
 * `bands`, a group of rows runs the region's width where her box does not reach its height. Null when the free side cannot
 * hold the small words at their floor with a giant word at least `hMin` (lower with `low`, never under twice the floor).
 */
const laySide = (f: Fit, box: Rect, s: Rect, open: 1 | -1, o: Options, region: Region, way: Way): Laid | null => {
  const share = shareOf(f.giant, o);
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const gx = 0.015 * region.width;
  const col = open === 1 ? { x0: s.x1 + gx, x1: box.x1 } : { x0: box.x0, x1: s.x0 - gx };
  const other = open === 1 ? { x0: box.x0, x1: s.x0 - gx } : { x0: s.x1 + gx, x1: box.x1 };
  const wide = { x0: box.x0, x1: box.x1 };
  const free = open === 1 ? box.x1 - s.x1 : s.x0 - box.x0;
  const cw = col.x1 - col.x0;
  if (cw <= 0 || free <= 0) return null;
  const per = Math.max(1e-6, f.measureGiant(f.giant, 100) / 100);
  const Wmax = Math.min(free / Math.max(0.01, 1 - share), bw);
  let H = Math.min(Wmax / per, f.size, bh);
  const hFloor = Math.max(f.floor / f.ratio, 2 * f.floor);
  const hMin = (way.low ? Math.max(0.6 * hFloor, 2 * f.floor) : hFloor) * 0.999;
  const mid = (Math.max(box.y0, s.y0) + Math.min(box.y1, s.y1)) / 2;
  const clearOf = (y0: number, y1: number) => y1 <= s.y0 + 1e-6 || y0 >= s.y1 - 1e-6;
  for (let guard = 0; guard < 600 && H >= hMin; guard++, H *= 0.985) {
    const F = Math.min(H, Math.max(f.floor, f.ratio * H));
    const W = per * H;
    // a crossing into her box of at most its share of the word's width, and of no more letters than leave two thirds of
    // them clear (the next letter starts past her edge); its far end on the free side, inside the box
    const d = Math.max(0, Math.min(share * W, crossLimit(f.giant, H, f.measureGiant, open)));
    const x = open === 1 ? s.x1 - d : s.x0 - (W - d);
    if (x < box.x0 - 1e-6 || x + W > box.x1 + 1e-6) continue;
    const g = 0.2 * F;
    const pieces: Laid['pieces'] = [];
    if (o.place === 'edge') {
      // one word across her: the other words in one small row (more only when it must) at the bottom of the free side
      const rows = wrap([...f.before, ...f.after], cw, f.floor, f.measure);
      if (!rows) continue;
      const hr = colHeight(rows.length, f.floor);
      const rowsTop = box.y1 - hr;
      const top = clamp(mid - H / 2, box.y0, rowsTop - g - H);
      if (top < box.y0 - 1e-6) continue;
      const small: Laid['pieces'] = [];
      rows.forEach((r, i) => {
        const rw = f.measure(r, f.floor);
        small.push(...rowPieces(r, open === 1 ? col.x1 - rw : col.x0, rowsTop + i * PITCH * f.floor, f.floor, f.measure));
      });
      pieces.push(...small.slice(0, f.before.length), { text: f.giant, x, y: top, w: W, size: H, giant: true }, ...small.slice(f.before.length));
      return { pieces, mode: 'side', open };
    }
    // the clear part of the giant word, where `stack` centres its rows
    const clear = { x0: Math.max(col.x0, x), x1: Math.min(col.x1, x + W) };
    const rowX = (rw: number, c: { x0: number; x1: number }) => {
      const hi = c.x1 - rw;
      if (o.place === 'stack') return clamp((clear.x0 + clear.x1) / 2 - rw / 2, c.x0, hi);
      // aligned to the giant word's far end
      return open === 1 ? clamp(Math.min(c.x1, x + W) - rw, c.x0, hi) : clamp(Math.max(c.x0, x), c.x0, hi);
    };
    // where each group of rows may run: the free column, her other side (split), or the region's width (bands)
    const tries: [{ x0: number; x1: number }, { x0: number; x1: number }][] = [];
    const beforeCol = o.place === 'split' && f.before.length && other.x1 - other.x0 > 0 ? other : col;
    if (way.bands) tries.push([wide, wide], [wide, col], [beforeCol, wide]);
    tries.push([beforeCol, col]);
    if (beforeCol !== col) tries.push([col, col]);
    for (const [cb, ca] of tries) {
      const rb = f.before.length ? wrap(f.before, cb.x1 - cb.x0, F, f.measure) : [];
      const ra = f.after.length ? wrap(f.after, ca.x1 - ca.x0, F, f.measure) : [];
      if (!rb || !ra) continue;
      const hb = colHeight(rb.length, F) + (rb.length ? g : 0);
      const ha = colHeight(ra.length, F) + (ra.length ? g : 0);
      if (hb + H + ha > bh + 1e-6) continue;
      // mid-height of her box (inside the region), moved only as far as the rows need; with bands, also level with her
      // box's top or bottom, so the rows above or below it run clear of her (the giant word still at her height)
      const lo = box.y0 + hb;
      const hi = box.y1 - ha - H;
      const tops = [clamp(mid - H / 2, lo, hi), ...(way.bands ? [Math.max(box.y0, s.y0), Math.min(box.y1, s.y1) - H] : [])];
      // a row that runs the region's width must lie wholly above or below her box
      const top = tops.find(
        t =>
          t >= lo - 1e-6 &&
          t <= hi + 1e-6 &&
          !(cb === wide && rb.length && !clearOf(t - hb, t)) &&
          !(ca === wide && ra.length && !clearOf(t + H, t + H + ha)) &&
          t + H / 2 > s.y0 &&
          t + H / 2 < s.y1,
      );
      if (top === undefined) continue;
      const out: Laid['pieces'] = [];
      rb.forEach((r, i) => {
        const rw = f.measure(r, F);
        const xr = cb === other ? (open === 1 ? cb.x1 - rw : cb.x0) : rowX(rw, cb);
        out.push(...rowPieces(r, xr, top - hb + i * PITCH * F, F, f.measure));
      });
      out.push({ text: f.giant, x, y: top, w: W, size: H, giant: true });
      ra.forEach((r, i) => out.push(...rowPieces(r, rowX(f.measure(r, F), ca), top + H + g + i * PITCH * F, F, f.measure)));
      return { pieces: out, mode: 'side', open };
    }
  }
  return null;
};

/**
 * How far a word at size H may reach into the subject from its near end and leave two thirds of its letters clear:
 * the width of the letters that may be covered (a third of them, rounded down), a hair short of the next one.
 */
export const crossLimit = (word: string, H: number, measure: Measure, open: 1 | -1): number => {
  const letters = [...word];
  const n = letters.length;
  const k = n - Math.ceil((2 * n) / 3 - 1e-9);
  if (k <= 0) return 0;
  // from the near end: the word's start when it reaches in from the right of her, its end when from the left
  const covered = open === 1 ? letters.slice(0, k).join('') : letters.slice(n - k).join('');
  return Math.max(0, measure(covered, H) - 0.5);
};

/**
 * Which step of the ladder laid a block out: a, beside her with the small words in her free column; b, the same with
 * rows allowed the region's width above or below her box; c, a smaller giant word; d, another word of the block as the
 * giant word; e, the block clear of her box, nothing crossing. `free`: her box is not in the region. `fill`: no room
 * clear of her box is left, so the block is centred as if she were not there.
 */
export type Rung = 'a' | 'b' | 'c' | 'd' | 'e' | 'free' | 'fill';

/** The other words of a block worth making the giant word, longest first. */
const othersOf = (texts: string[], gi: number): number[] => {
  const len = (w: string) => [...norm(w)].length || [...w].length;
  const idx = texts.map((_, i) => i).filter(i => i !== gi);
  const pool = idx.filter(i => isContent(texts[i]));
  return (pool.length ? pool : idx).sort((a, b) => len(texts[b]) - len(texts[a]) || b - a).slice(0, 3);
};

/**
 * A block's words laid out against the subject's box, down the ladder (Rung): never with the giant word's middle in her
 * box, never a small word in it. Returns the layout, which word is giant, and the step.
 */
const layBlock = (
  texts: string[],
  gi0: number,
  region: Region,
  s: Rect | null,
  o: Options,
  measure: Measure,
  measureGiant: Measure,
  seed: number,
): { laid: Laid; gi: number; rung: Rung } => {
  const edge = edgeOf(region);
  const drift = o.drift * region.height;
  const box: Rect = { x0: region.x + edge, y0: region.y + edge + drift, x1: region.x + region.width - edge, y1: region.y + region.height - edge };
  const floor = 0.045 * Math.min(region.width, region.height);
  const fitOf = (gi: number): Fit => ({
    before: texts.slice(0, gi),
    giant: texts[gi],
    after: texts.slice(gi + 1),
    floor,
    ratio: o.small.ratio,
    size: o.giant.size * Math.min(region.width, region.height),
    measure,
    measureGiant,
  });
  const f0 = fitOf(gi0);
  const coin: 1 | -1 = seed % 2 === 0 ? 1 : -1;
  const centred = (mode: Mode) => {
    const laid = layFree(f0, box, mode, coin) ?? forceFit(f0, box, coin);
    return { ...laid, mode };
  };
  const sb = s && { x0: Math.max(box.x0, s.x0), y0: Math.max(box.y0, s.y0), x1: Math.min(box.x1, s.x1), y1: Math.min(box.y1, s.y1) };
  if (!sb || sb.x1 <= sb.x0 || sb.y1 <= sb.y0) return { laid: centred('free'), gi: gi0, rung: 'free' };
  const freeR = box.x1 - sb.x1;
  const freeL = sb.x0 - box.x0;
  const sides: (1 | -1)[] = freeR > freeL + 1 ? [1, -1] : freeL > freeR + 1 ? [-1, 1] : [coin, -coin as 1 | -1];
  const beside = (f: Fit, way: Way): Laid | null => {
    for (const side of sides) {
      if ((side === 1 ? freeR : freeL) < 0.15 * (box.x1 - box.x0)) continue;
      const laid = laySide(f, box, sb, side, o, region, way);
      if (laid) return laid;
    }
    return null;
  };
  const ways: [Rung, Way][] = [
    ['a', { bands: false, low: false }],
    ['b', { bands: true, low: false }],
    ['c', { bands: true, low: true }],
  ];
  for (const [rung, way] of ways) {
    const laid = beside(f0, way);
    if (laid) return { laid, gi: gi0, rung };
  }
  // d: another word of the block as the giant word; the long one sits with the small words, at their size
  for (const gi of othersOf(texts, gi0))
    for (const [, way] of ways) {
      const laid = beside(fitOf(gi), way);
      if (laid) return { laid, gi, rung: 'd' };
    }
  // e: the whole block clear of her box, above or below it, else beside it; nothing crosses
  const gy = 0.02 * region.height;
  const gx = 0.015 * region.width;
  const rooms: Rect[] = [
    { x0: box.x0, y0: box.y0, x1: box.x1, y1: sb.y0 - gy },
    { x0: box.x0, y0: sb.y1 + gy + drift, x1: box.x1, y1: box.y1 },
    { x0: sb.x1 + gx, y0: box.y0, x1: box.x1, y1: box.y1 },
    { x0: box.x0, y0: box.y0, x1: sb.x0 - gx, y1: box.y1 },
  ].sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
  // a room: at least 15 % of the region's width, and tall enough for a giant word twice the floor
  const roomy = rooms.filter(room => room.x1 - room.x0 >= 0.15 * (box.x1 - box.x0) && room.y1 - room.y0 >= 2 * floor);
  const openOf = (room: Rect): 1 | -1 => ((room.x0 + room.x1) / 2 >= (sb.x0 + sb.x1) / 2 ? 1 : -1);
  for (const room of roomy) {
    const laid = layFree(f0, room, 'clear', openOf(room));
    if (laid && laid.pieces.every(p => p.size >= floor - 1e-6)) return { laid, gi: gi0, rung: 'e' };
  }
  // a word too long for any room at the floor: the largest room still, its words smaller than the floor, never in her box
  if (roomy.length) {
    const room = roomy[0];
    return { laid: layFree(f0, room, 'clear', openOf(room)) ?? forceFit(f0, room, openOf(room), 'clear'), gi: gi0, rung: 'e' };
  }
  // no room clear of her box: centred as if she were not there (right in front; drawn behind, she covers it)
  return { laid: centred('fill'), gi: gi0, rung: 'fill' };
};

/** Every word one size, smaller until the rows fit: the last resort for a region too small for the floor. */
const forceFit = (f: Fit, box: Rect, open: 1 | -1, mode: Mode = 'free'): Laid => {
  const words = [...f.before, f.giant, ...f.after];
  const bw = Math.max(1, box.x1 - box.x0);
  const bh = Math.max(1, box.y1 - box.y0);
  let F = Math.min(f.floor, bh);
  let rows = wrap(words, bw, F, f.measure);
  for (let guard = 0; guard < 400 && (!rows || colHeight(rows.length, F) > bh) && F > 0.5; guard++) {
    F *= 0.94;
    rows = wrap(words, bw, F, f.measure);
  }
  const rs = rows ?? words;
  const top = box.y0 + Math.max(0, (bh - colHeight(rs.length, F)) / 2);
  const pieces: Laid['pieces'] = [];
  rs.forEach((r, i) => pieces.push(...rowPieces(r, box.x0 + Math.max(0, (bw - f.measure(r, F)) / 2), top + i * PITCH * F, F, f.measure)));
  // the giant word keeps its name (it is the same size as the rest)
  let k = f.before.length;
  for (const p of pieces) {
    if (k === 0) {
      p.giant = true;
      break;
    }
    k--;
  }
  return { pieces, mode, open };
};

/**
 * The blocks of the song. Each line is cut into phrases (a line of up to five words is one); a block is a phrase, and it
 * takes the next phrase only where it would otherwise not be whole for WHOLE, never across a word sung NEVER_JOIN or more
 * after the one before, crossing a line break only for that, and inside a line it takes the next phrase when the rest of
 * the line could not stand on its own. A block arrives with its first word (a frame of it never more than LATITUDE late),
 * its words arrive as they are sung (up to LATITUDE ahead so it has its reading time), and it holds until the next block
 * arrives: then a hard cut. With nothing close behind it holds its reading time (at least DWELL), never long after its
 * line ends, and slides off (or is cut). Nothing shows before 0 s or on the song's last frame.
 */
export const plan = (input: BehindInput): StylePlan => {
  const { lines, region, options, manifest, fps, measure } = input;
  const measureGiant = input.measureGiant ?? measure;
  const o = resolve(options);
  const frame = input.frame ?? { width: 1920, height: 1080 };
  const fb = o.subject === 'none' ? null : boxOf(o.subject);
  const subj: Rect | null = fb && { x0: fb[0] * frame.width, y0: fb[1] * frame.height, x1: fb[2] * frame.width, y1: fb[3] * frame.height };
  const reaches = !!subj && subj.x0 < region.x + region.width && subj.x1 > region.x && subj.y0 < region.y + region.height && subj.y1 > region.y;
  // the lateness a block may have, one frame and a little under LATITUDE, so its first drawn frame is within LATITUDE
  const late = Math.max(0, LATITUDE - 1.2 / fps);
  // parts of a score: a block ends by the start of the next line of the song (any part's) after its last line, unless that
  // line is one of this part's own (then the next block cuts it); with no song lines (manifest.lyrics empty), unbounded
  const ownIds = new Set(lines.map(l => l.id));
  const song = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim()).sort((a, b) => a.start - b.start);
  const boundOf = (lineId: string): number => {
    const own = lines.find(l => l.id === lineId);
    if (!own || !song.length) return Infinity;
    const next = song.find(l => l.start > own.start + 1e-9 && l.id !== lineId);
    return next && !ownIds.has(next.id) ? next.start : Infinity;
  };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const { words, phrases } = wordsOf(lines, o);
  const minEnter = Math.min(MIN_ENTER, 2 / fps);
  const cut = o.enter === 'cut';

  /** The latest a block's words can be at rest by, at best (each up to LATITUDE ahead of its singing). */
  const lastEndMax = (a: number, b: number, at: number) => {
    let m = at;
    for (let i = a; i < b; i++) m = Math.max(m, Math.max(at, words[i].sung - late) + (cut ? 0 : minEnter));
    return m;
  };
  /** Whether the block of phrases [k, j) arriving at `at` can be whole for WHOLE, with the next block up to LATITUDE late. */
  const stands = (k: number, j: number, at: number) => {
    if (j >= phrases.length) return true;
    const next = words[phrases[j].a].sung;
    return next + late - lastEndMax(phrases[k].a, phrases[j - 1].b, at) >= WHOLE && next + late - at >= MIN_SPAN;
  };
  /** Whether phrases [k, e) of one line can be cut into blocks of their own, each whole for WHOLE. */
  const canSplit = (k: number, e: number): boolean => {
    if (k >= e) return true;
    for (let m = k + 1; m <= e; m++) if (stands(k, m, words[phrases[k].a].sung) && canSplit(m, e)) return true;
    return false;
  };
  const lineStop = (k: number) => {
    let e = k;
    while (e < phrases.length && phrases[e].line === phrases[k].line) e++;
    return e;
  };

  const blocks: Block[] = [];
  let ignoredAny = false;
  let at = words.length ? Math.max(0, words[phrases[0].a].sung) : 0;
  for (let k = 0; k < phrases.length; ) {
    let j = k + 1;
    while (j < phrases.length) {
      const first = phrases[j].a;
      if (words[first].sung - words[first - 1].sung >= NEVER_JOIN) break;
      if (phrases[j].b - phrases[k].a > MAX_BLOCK) break;
      if (!stands(k, j, at)) {
        j++;
        continue;
      }
      // inside a line, look one step ahead: a rest of the line that cannot stand on its own is taken now
      if (phrases[j].line === phrases[j - 1].line && !canSplit(j, lineStop(j))) {
        j++;
        continue;
      }
      break;
    }
    const a = phrases[k].a;
    const b = phrases[j - 1].b;
    const ws = words.slice(a, b);
    const nextSung = j < phrases.length ? words[phrases[j].a].sung : Infinity;
    const sung = ws[0].sung;
    at = Math.max(at, 0);
    // entrance lengths: the option, at most a third of the block's time, leaving it WHOLE; never under two frames
    const span = Math.max(1 / fps, (Number.isFinite(nextSung) ? nextSung : at + DWELL) - at);
    const giantIn_ = cut ? 0 : clamp(Math.min(o.time, span / 3, span - WHOLE), minEnter, o.time);
    const smallIn = cut ? 0 : clamp(Math.min(SMALL_IN, span / 3), minEnter, SMALL_IN);
    const seed = hash(`${ws[0].lineId}|${a}|${ws.map(w => w.text).join(' ')}`);
    // laid out first: when the key word cannot cross her, another word may be the giant one
    const { laid, gi, rung } = layBlock(
      ws.map(w => w.text),
      giantIn(ws, seed),
      region,
      reaches ? subj : null,
      o,
      measure,
      measureGiant,
      seed,
    );
    const enterOf = (i: number) => (i === gi ? giantIn_ : smallIn);
    const read = readOf(ws.length);
    // as sung: each word at rest by this
    const natural = Math.max(...ws.map((w, i) => Math.max(at, w.sung) + enterOf(i)));
    const ideal = Math.min(
      Math.max(ws[ws.length - 1].end, natural + read, at + DWELL) + o.hold,
      Math.max(ws[ws.length - 1].lineEnd + AFTER_LINE + o.hold, natural + WHOLE),
    );
    const exitLen = o.exit === 'slide' ? EXIT_TIME : 0;
    let exitFrom: number;
    let gone: number;
    let nextAt: number;
    if (nextSung >= ideal + exitLen) {
      exitFrom = ideal;
      gone = ideal + exitLen;
      nextAt = nextSung;
    } else {
      // the next block comes first: this one holds until it arrives (up to LATITUDE late, for this one's reading time)
      exitFrom = Math.max(nextSung, Math.min(nextSung + late, Math.max(natural + read, at + MIN_SPAN)));
      gone = exitFrom;
      nextAt = exitFrom;
    }
    // another part's next line: gone by its start
    const bound = boundOf(ws[ws.length - 1].lineId);
    if (gone > bound) {
      const len = gone - exitFrom;
      gone = bound;
      exitFrom = Math.max(at, bound - len);
    }
    exitFrom = Math.min(exitFrom, songEnd);
    gone = Math.min(gone, songEnd);
    // each word arrives as it is sung, up to LATITUDE ahead where the block would not get its reading time
    const pieceTimes = ws.map((w, i) => {
      const e = enterOf(i);
      let arrive = Math.max(at, Math.min(w.sung, Math.max(w.sung - late, exitFrom - read - e)));
      let en = e;
      // still not WHOLE: the entrance gets shorter (to two frames)
      if (exitFrom - (arrive + en) < WHOLE && !cut) en = Math.max(minEnter, Math.min(en, exitFrom - WHOLE - arrive));
      arrive = Math.min(arrive, Math.max(at, exitFrom - 1 / fps));
      return { arrive, enter: Math.max(0, Math.min(en, Math.max(0, exitFrom - arrive))) };
    });
    // in reading order: a word never arrives after a word that follows it (one pulled ahead brings those before it along)
    for (let i = pieceTimes.length - 2; i >= 0; i--) pieceTimes[i].arrive = Math.min(pieceTimes[i].arrive, pieceTimes[i + 1].arrive);
    if (gone - at >= 1 / fps && at < songEnd) {
      // the laid pieces are in reading order: before, giant, after (a row split into its words)
      const pieces: Piece[] = laid.pieces.map((p, i) => ({ ...p, sung: ws[i].sung, arrive: pieceTimes[i].arrive, enter: pieceTimes[i].enter, lineId: ws[i].lineId }));
      blocks.push({ id: `${ws[0].lineId}:${a}`, pieces, at, sung, exitFrom, gone, open: laid.open, mode: laid.mode, rung });
      if (rung === 'fill') ignoredAny = true;
    }
    at = Number.isFinite(nextAt) ? nextAt : at;
    k = j;
  }
  return { blocks, o, region, subject: reaches ? subj : null, ignored: ignoredAny };
};

/** A word as it is drawn at a moment: moved, turned (degrees), stretched sideways, scaled, and how strongly it shows. */
export type Pose = { dx: number; dy: number; rot: number; stretch: number; scale: number; opacity: number };

/** The block's drift: up, slowly, over its life, at most `drift` of the region's height. */
const driftAt = (p: StylePlan, b: Block, t: number) => -p.o.drift * p.region.height * clamp((t - b.at) / Math.max(1.5, b.exitFrom - b.at));

/** The slide off: towards the free side, out of the region. */
const exitAt = (p: StylePlan, b: Block, t: number) => {
  if (t < b.exitFrom || b.gone <= b.exitFrom) return 0;
  const r = p.region;
  const q = easeIn(clamp((t - b.exitFrom) / (b.gone - b.exitFrom)));
  const reach = b.open === 1 ? r.x + r.width - Math.min(...b.pieces.map(x => x.x)) : Math.max(...b.pieces.map(x => x.x + x.w)) - r.x;
  return b.open * reach * q;
};

/** A word's pose at song time t, or null when it does not show (not arrived yet, or its block is gone). */
export const poseAt = (p: StylePlan, b: Block, piece: Piece, t: number): Pose | null => {
  if (t < b.at || t >= b.gone || t < piece.arrive) return null;
  const pose: Pose = { dx: exitAt(p, b, t), dy: driftAt(p, b, t), rot: 0, stretch: 1, scale: 1, opacity: 1 };
  const q = piece.enter > 0 ? clamp((t - piece.arrive) / piece.enter) : 1;
  if (q >= 1) return pose;
  const e = easeOut(q);
  const r = p.region;
  if (!piece.giant) {
    // a small word pops in
    pose.scale = 1 + 0.25 * (1 - e);
    pose.opacity = clamp(q / 0.6);
  } else if (p.o.enter === 'slide') {
    // from just past the region's edge on the free side, turning flat as it comes
    const reach = b.open === 1 ? r.x + r.width - piece.x : piece.x + piece.w - r.x;
    pose.dx += b.open * reach * (1 - e);
    pose.rot = b.open * SLIDE_TURN * (1 - e);
  } else if (p.o.enter === 'tower') {
    // it rises from below the region turned on its side (reading upward) and turns flat as it settles
    const reach = r.y + r.height + piece.w / 2 - (piece.y + piece.size / 2);
    pose.dy += reach * (1 - e);
    pose.rot = -90 * (1 - e);
  } else if (p.o.enter === 'fade') {
    pose.opacity = q;
  } else if (p.o.enter === 'blur') {
    pose.stretch = 1 + 1.4 * (1 - e);
    pose.opacity = clamp(q / 0.5);
  }
  return pose.opacity > 0 ? pose : null;
};

/** The words that show at song time t, with their poses. */
export const liveAt = (p: StylePlan, t: number): { block: Block; piece: Piece; pose: Pose }[] =>
  p.blocks.flatMap(block =>
    block.pieces.flatMap(piece => {
      const pose = poseAt(p, block, piece, t);
      return pose ? [{ block, piece, pose }] : [];
    }),
  );

/** A word's upright box at a pose: its centre moved, its box stretched, scaled and turned, in frame pixels. */
export const placed = (piece: Piece, pose: Pose) => {
  const w = piece.w * pose.stretch * pose.scale;
  const h = piece.size * pose.scale;
  const cx = piece.x + piece.w / 2 + pose.dx;
  const cy = piece.y + piece.size / 2 + pose.dy;
  const a = (pose.rot * Math.PI) / 180;
  const bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a));
  const bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, moved, turned and scaled as it is at
 * that moment, cut to the region (RegionClip cuts what is drawn there). The ghost word is a faint copy of a word already
 * drawn, texture behind the block, and has no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const r = p.region;
  return liveAt(p, t).flatMap(({ piece, pose }) => {
    const b = placed(piece, pose);
    const x0 = Math.max(b.x, r.x);
    const x1 = Math.min(b.x + b.w, r.x + r.width);
    const y0 = Math.max(b.y, r.y);
    const y1 = Math.min(b.y + b.h, r.y + r.height);
    if (x1 - x0 < 1 || y1 - y0 < 1) return [];
    return [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: piece.text }];
  });
};
