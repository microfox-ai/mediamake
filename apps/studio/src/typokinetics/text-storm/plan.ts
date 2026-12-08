// text-storm's plan: the reading copy (the line being sung, a phrase at a time, in one steady band across the middle of
// the region) and the storm round it (fragments of what has already been sung, at many sizes, blinking on in bursts,
// swapping tones, thinning out at the end of a section). Worked out from the lines once; pure, with no JSX, so it is
// tested in node with a stand-in measure. Every fragment's place, size, life and tones are fixed in the plan: the
// storm at a frame is read from the plan, never from the frame before. index.tsx only draws what `drawnAt` gives.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { sectionOf } from '../sections.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { BOUNDS, DEFAULTS, type Options } from './options.ts';

/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (every word of it drawn), s. */
export const WHOLE = 0.25;
/** The most words a unit of the reading copy takes (in one row or two). */
export const MOST_WORDS = 4;
/** A word of the reading copy is drawn this long before it is sung, s (a squeezed unit's build may run up to HEAD ahead). */
export const LEAD = 0.04;
/** The most the build of a squeezed unit runs ahead of the singing, s. */
export const HEAD = 0.2;
/** Another part's unit may start this early: a part is gone this long (plus a frame) before that line, s. */
export const MARGIN = 0.2;
/** No word of the reading copy is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Bursts (every change of the storm: fragments on, off or to another tone) start at least this long apart, s: at most 3 a second. */
export const BURST_APART = 0.34;
/** A marked word's key colour in the reading copy: its arrivals and departures together change the copy's colour at most 3 times a second. */
export const KEY_CHANGES = 3;
/** A gap longer than this between units ends a storm (it thins out and is gone), s. */
export const STORM_GAP = 2;
/** A beat at least this strong (onset energy, 0 to 1) is a strong beat: with beats, the storm bursts on them. */
export const STRONG = 0.3;
/**
 * Storm fragment sizes, as shares of the region's shorter side (the two smallest are texture, under the floor). A rung
 * over 0.6 of the storm's smallest reading size is left out (the top rung needs reading copy of 0.107 of the short side).
 */
export const LADDER = [0.026, 0.036, 0.05, 0.064];
/** How often each rung of the ladder is picked. */
const LADDER_WEIGHT = [0.16, 0.24, 0.32, 0.28];
/** How many fragments a burst adds at most, and how many standing ones it swaps to another tone at most. */
export const BURST = 3;
/** The flash bar, by the region's area: in any second at most 3 drawn frames on which type covering more than this share of the region appears, disappears or changes colour at once (reading copy and storm together). */
export const FLASH_SHARE = 0.1;
/** The most such frames in any second; also the most key-colour arrivals in any second, reading copy and storm together. */
export const FLASHES = 3;
/** The longest thin-out, in bursts before the storm's end (it takes as few as keep each step under the flash bar). */
const THIN_MOST = 12;
/** The most fragments of one text standing at once: this share of the density, and never under 3. */
export const IDENTICAL = 0.1;
export const identicalOf = (density: number) => Math.max(3, Math.round(IDENTICAL * density));
/** Two times this close are one moment. */
const TIE = 1e-7;
/** The biggest storm fragment is at most this share of the smallest reading-copy size of its storm. */
export const STORM_MOST = 0.6;
/** The reading copy's size at most: this share of the region's width less its edges, and of its height. */
export const BASE = { width: 0.12, height: 0.14 };
/** Rows of the reading copy sit this many sizes apart; the room between its words, in sizes. */
export const PITCH = 1.08;
const GAP = 0.28;
/** The clear margin kept round the reading band (no fragment inside it), in reading-copy sizes. */
export const CLEAR_MARGIN = 0.4;
/** The room kept between storm fragments, in the smaller fragment's size. */
const PAD = 0.12;
/** The storm starts at this share of its cap and builds to the whole cap by this share of its time. */
export const RAMP = { from: 0.25, full: 0.85 };
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a unit holds its last word's sung length past being whole, s. */
const SUSTAIN = 1;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;

/**
 * The storm's tones, by index: the plain colour (the video's word colour, else white) at three strengths, a red, a blue,
 * and the key colour (the video's hero colour, else a yellow). `colour: 'word'` is the video's word colour; 'key' the key.
 */
export const TONES: { colour: string; alpha: number }[] = [
  { colour: 'word', alpha: 0.92 },
  { colour: 'word', alpha: 0.62 },
  { colour: 'word', alpha: 0.4 },
  { colour: '#ff3b30', alpha: 0.95 },
  { colour: '#4d7cff', alpha: 0.95 },
  { colour: 'key', alpha: 1 },
];
export const KEY_TONE = 5;
/** The key colour when the video gives no hero colour (or gives the words' own colour). */
export const KEY_DEFAULT = '#ffd60a';
/** The tones a storm of `colours` tones may take (the key colour only on a marked word). */
export const tonesOf = (colours: number): number[] => (colours >= 3 ? [0, 1, 2, 3, 4] : colours === 2 ? [0, 1, 2, 3] : [0, 1, 2]);
/** How often each tone is picked at a fragment's birth, by `colours`. */
const TONE_WEIGHT: Record<number, number[]> = { 1: [0.35, 0.4, 0.25], 2: [0.28, 0.24, 0.13, 0.35], 3: [0.22, 0.16, 0.1, 0.26, 0.26] };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, [a, b]: readonly [number, number], d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);

/** The options as the plan trusts them: a value of the wrong kind or out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    density: Math.round(within(o.density, BOUNDS.density, DEFAULTS.density)),
    colours: Math.round(within(o.colours, BOUNDS.colours, DEFAULTS.colours)),
  };
};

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

/** Which of a line's words are marked (inside a <b> of its htmlText), by their place in the line. */
export const markedOf = (line: LyricLine): boolean[] => {
  const html = line.metadata?.htmlText;
  const count = line.text.split(/\s+/).filter(Boolean).length;
  if (typeof html !== 'string') return Array(count).fill(false);
  const out: boolean[] = [];
  let bold = false;
  let inWord = false;
  for (const part of html.split(/(<\/?b>|\s+)/i)) {
    if (!part) continue;
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (/^\s+$/.test(part)) inWord = false;
    else if (bare(part.replace(/<[^>]*>/g, ''))) {
      if (!inWord) out.push(bold);
      else if (bold) out[out.length - 1] = true;
      inWord = true;
    }
  }
  return Array.from({ length: count }, (_, i) => !!out[i]);
};

/** A sung word of the stream: its line, whether it is its line's last, whether it is marked. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; marked: boolean };

/** The part's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    const marks = markedOf(line);
    let pushed = 0;
    timed[li].forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, marked: marks[k] ?? false });
        pushed++;
      }
    });
    if (pushed) out[out.length - 1].last = true;
  });
  return out;
};

// ---------------------------------------------------------------- the reading copy's units

/** 0.25 s rounded up to whole frames: a stretch of time t holds at least floor(t · fps) drawn frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * The reading copy's units: phrases of a line, one to four words, each word drawn as it is sung. A line is cut into as
 * few phrases as keep four words a phrase, the phrases as even as can be and no word left alone where the line has
 * more. A unit must stand whole (its last word drawn) 0.25 s before the next arrives; where it cannot, it takes the
 * next word, crossing a line break only then. A unit never takes a word sung 0.5 s or more after the word before it.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const lineLength = new Map<LyricLine, number>();
  for (const w of S) lineLength.set(w.line, (lineLength.get(w.line) ?? 0) + 1);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const whole = next - startOf(j);
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    const alone = size === 1 && (lineLength.get(S[i].line) ?? 1) > 1 ? 0.5 : 0;
    return 1e5 * Math.max(0, aim - whole) + 100 * breaks + 1 + 0.08 * size * size + alone;
  };
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    from[j] = j - 1;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && S[i + 1].start - S[i].start >= APART - 1e-9) break;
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
/** A piece of a word of the reading copy at rest: its text box (top left, width, font size). */
export type Piece = { text: string; x: number; y: number; w: number; size: number; row: number };
/** A word of the reading copy: drawn from `at`, sung at `sung`; `key` when it takes the key colour. */
export type ReadWord = { text: string; sung: number; at: number; marked: boolean; key: boolean; stream: number; pieces: Piece[] };
/** A unit of the reading copy: it cuts in at `start` (its first word), is whole at `whole` (its last word drawn), is cut at `gone`. */
export type Unit = { id: string; lineIds: string[]; start: number; whole: number; gone: number; bound: number; words: ReadWord[]; size: number; storm: number };
/** A storm fragment: a run of sung words at one place and size for its whole life, on from `on` until `off`; its tone changes at `tones[k].at`. */
export type Fragment = { id: string; text: string; x: number; y: number; w: number; size: number; on: number; off: number; tones: { at: number; tone: number }[]; marked: boolean; storm: number; words: number[] };
/** A moment the storm changes: fragments on, off, or to another tone. */
export type Burst = { t: number; storm: number; on: number; off: number; swaps: number; kind: 'build' | 'thin' };
/** A storm: a run of units (a section, or till a gap or another part), from its first unit to its end. */
export type Storm = { id: number; from: number; to: number; section: string | null; units: [number, number]; ladder: number[] };
export type StylePlan = {
  units: Unit[];
  fragments: Fragment[];
  bursts: Burst[];
  storms: Storm[];
  /** The reading band (the reading copy's place) and the clear zone round it, which no fragment touches. */
  band: Box;
  clear: Box;
  o: Options;
  region: Region;
  frame: number;
  dropped: number;
  beats: boolean;
};

// ---------------------------------------------------------------- layout helpers

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
export const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string };
const rowW = (row: Tok[], size: number, m: Measure) => row.reduce((s, t) => s + m(t.text, size), 0) + size * GAP * (row.length - 1);
const shapeOf = (rows: Tok[][], size: number, m: Measure) => ({ rows, width: Math.max(...rows.map(r => rowW(r, size, m))), height: (rows.length - 1) * PITCH * size + size });

/** The words in one row or two, whichever fits biggest (one unless two are plainly bigger); `fitOf` says how far a shape fits (1 or more fits). */
const arrange = (toks: Tok[], size: number, fitOf: (laid: ReturnType<typeof shapeOf>) => number, m: Measure) => {
  let best: { laid: ReturnType<typeof shapeOf>; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, m);
    const fit = fitOf(laid);
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.12 : 1)) best = { laid, fit };
  };
  consider([toks]);
  for (let a = 1; a < toks.length; a++) consider([toks.slice(0, a), toks.slice(a)]);
  return best!;
};

/** Long words broken into pieces of whole letters that fit `width` at `size`, each piece its own token. */
const breakLong = (toks: Tok[], size: number, width: number, m: Measure): Tok[] =>
  toks.flatMap(t => {
    if (m(t.text, size) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && m(chunk + c, size) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(3, Math.min(region.width, region.height) * 0.04);

const overlaps = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. The reading copy: the part's words cut into phrases (`unitsOf`), each drawn word by word as it is
 * sung (0.04 s ahead) in heavy capitals in one band across the middle of the region, one or two rows, and cut as the
 * next phrase cuts in (or after its reading time, into a gap). The storm: for each section (or run of lines till a
 * gap of 2 s or another part's line), fragments of the words already sung in it blink on in bursts (on strong beats
 * when the manifest has them, else as each phrase hands over), at most 3 bursts a second; each takes a place and a
 * size from a ladder by a seeded packing, never on another fragment nor in the band and its clear margin, and keeps
 * them for its life; a burst also swaps some standing fragments to another tone. The cap on standing fragments
 * builds over the storm's time (the oldest blink out when it is reached); at the storm's end it thins in bursts and is
 * gone with the last phrase. Before another part's line (in manifest.lyrics) all of it is gone 0.2 s and a frame early.
 * Two bars are held on the frames the plan's fps draws: the key colour arrives at most 3 times in any second (the
 * copy's arrivals first, the storm's flashes in what is left), and the storm changes on a frame only as far as keeps
 * that frame's changed type under a tenth of the region's area (unless the copy alone passes it there), so in any
 * second at most 3 frames flash and none of them is the storm's own.
 * `extra.light` measures the storm's lighter face (the reading copy's measure when missing).
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, extra: { light?: Measure } = {}): StylePlan => {
  const o = trusted(options);
  const light = extra.light ?? measure;
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, Math.min(BASE.width * box.w, BASE.height * box.h));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = unitsOf(S, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, everything is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id && !own.has(l.id));
    return next ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each unit cuts in, is whole, and is cut
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  let dropped = 0;
  // where a unit could not stand whole 0.25 s, the next one arrives later (still drawn within 0.2 s of its first word)
  const starts = ranges.map(([i]) => startOf(i));
  for (let u = 0; u + 1 < ranges.length; u++) {
    const need = Math.max(starts[u], startOf(ranges[u][1])) + aim;
    if (starts[u + 1] < need - 1e-9) starts[u + 1] = Math.max(starts[u + 1], Math.min(need, S[ranges[u + 1][0]].start + 0.2 - 1.1 * frame));
  }
  const wordOf = (k: number, at: number): ReadWord => ({ text: S[k].text, sung: S[k].start, at, marked: S[k].marked, key: false, stream: k, pieces: [] });
  ranges.forEach(([i, j], u) => {
    let start = starts[u];
    let head = LEAD;
    const next = u + 1 < ranges.length ? starts[u + 1] : Infinity;
    const bound = boundOf(S[j].line);
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, bound);
    const atOf = (k: number) => Math.max(start, S[k].start - head);
    if (stop < atOf(j) + aim - 1e-9) {
      // squeezed by another part's line: its build may run up to 0.2 s ahead of the singing, where the unit before
      // keeps its 0.25 s whole, so its last word stands as long as it can; a word that cannot be drawn for one frame
      // before the bound is left out
      const prev = units[units.length - 1];
      head = HEAD - 0.5 * frame;
      start = Math.max(0, S[i].start - head, prev ? prev.whole + aim : 0);
      if (stop < atOf(j) + 1.01 * frame) {
        // or its words join the unit before, where that keeps the bounds (4 words, 0.5 s apart), which then stays
        // until the bound
        const last = prev?.words[prev.words.length - 1];
        const words = S.slice(i, j + 1);
        if (
          prev &&
          last &&
          prev.words.length + words.length <= MOST_WORDS &&
          words.every((w, k) => w.start - (k ? words[k - 1].start : last.sung) < APART - 1e-9) &&
          words.every(w => Math.max(prev.start, w.start - LEAD) < stop - 1.01 * frame) &&
          stop > prev.whole + frame
        ) {
          words.forEach((w, k) => prev.words.push(wordOf(i + k, Math.max(prev.start, w.start - LEAD))));
          prev.whole = Math.max(...prev.words.map(w => w.at));
          prev.lineIds = [...new Set([...prev.lineIds, ...words.map(w => w.line.id)])];
          prev.gone = Math.max(prev.gone, stop);
          prev.bound = Math.min(prev.bound, bound);
          return;
        }
        dropped += j - i + 1;
        return;
      }
      if (prev && prev.gone > start) prev.gone = start;
    }
    const whole = atOf(j);
    const n = j - i + 1;
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd);
    // a handover: cut as the next unit cuts in; else its reading time, then cut into the gap. Where the bound and the
    // 0.25 s whole cannot both hold, the bound wins.
    const gone = next < Infinity && next <= natural + BRIDGE && next <= stop ? next : Math.min(Math.max(natural, whole + aim), stop, songEnd);
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole,
      gone,
      bound,
      words: S.slice(i, j + 1).map((_, k) => wordOf(i + k, atOf(i + k))),
      size: 0,
      storm: -1,
    });
  });
  // a unit is never drawn past the one after it
  for (let u = 0; u + 1 < units.length; u++) units[u].gone = Math.min(units[u].gone, units[u + 1].start);

  // the first drawn frame at or after a moment (what is drawn from `t` shows on this frame and after)
  const F = (t: number) => Math.ceil((t - TIE) * fps - 1e-9);
  /** Whether frames `more` join `list` keeping at most FLASHES of them in any second (each counted, two on one frame two). */
  const inBudget = (list: number[], more: number[]) => {
    const all = [...list, ...more].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < all.length; a++) {
      while (b < all.length && all[b] / fps < all[a] / fps + 1 - 1e-9) b++;
      if (b - a > FLASHES) return false;
    }
    return true;
  };

  // 2. a marked word's key colour in the reading copy: its arrival and its unit's cut change the copy's colour; at most
  // 3 such changes in any second (in time order). The key colour's arrivals, the copy's and the storm's together, are
  // at most 3 in any second on drawn frames: the copy's come first (they follow the song), the storm takes what is left.
  let keys: number[] = [];
  const changes: number[] = [];
  const fits = (more: number[]) => {
    const list = [...new Set([...changes, ...more].map(t => Math.round(t * 1e6) / 1e6))].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < list.length; a++) {
      while (b < list.length && list[b] < list[a] + 1 - 1e-9) b++;
      if (b - a > KEY_CHANGES) return false;
    }
    return true;
  };
  for (const u of units) {
    const firstKey = u.words.find(w => w.marked);
    if (!firstKey) continue;
    const more = [...new Set(u.words.filter(w => w.marked).map(w => w.at)), u.gone];
    const arrivals = u.words.filter(w => w.marked && Math.max(F(u.start), F(w.at)) < F(u.gone)).map(w => Math.max(F(u.start), F(w.at)));
    if (fits(more) && inBudget(keys, arrivals)) {
      changes.push(...more);
      keys.push(...arrivals);
      for (const w of u.words) w.key = w.marked;
    }
  }

  // 3. the reading copy's place: a band across the middle of the region, two rows of the biggest size high
  const bandH = base * (1 + PITCH);
  const band: Box = { x: box.x, y: box.y + (box.h - bandH) / 2, w: box.w, h: bandH };
  const margin = CLEAR_MARGIN * base;
  const clear: Box = { x: region.x, y: band.y - margin, w: region.width, h: bandH + 2 * margin };
  const fitOf = (laid: ReturnType<typeof shapeOf>) => Math.min(box.w / Math.max(1e-6, laid.width), bandH / Math.max(1e-6, laid.height));
  const cx = box.x + box.w / 2;
  const cy = band.y + bandH / 2;
  for (const unit of units) {
    let size = base;
    let toks: Tok[] = unit.words.map((w, word) => ({ word, text: w.text.toLocaleUpperCase() }));
    let { laid, fit } = arrange(toks, size, fitOf, measure);
    if (fit < 1 - 1e-9) {
      size = Math.max(floor, size * fit);
      ({ laid, fit } = arrange(toks, size, fitOf, measure));
      if (fit < 1 - 1e-9) {
        // a word too long at the floor is broken into pieces of whole letters, in rows as full as they can be
        toks = breakLong(toks, size, box.w, measure);
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowW([...last, t], size, measure) <= box.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, measure);
      }
    }
    unit.size = size;
    const top = cy - laid.height / 2;
    const pieces: Piece[][] = unit.words.map(() => []);
    laid.rows.forEach((row, r) => {
      let x = cx - rowW(row, size, measure) / 2;
      const y = top + r * PITCH * size;
      for (const t of row) {
        const w = measure(t.text, size);
        pieces[t.word].push({ text: t.text, x, y, w, size, row: r });
        x += w + GAP * size;
      }
    });
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
  }

  // 4. the storms: runs of units of one section, broken by a gap of 2 s or another part's line
  const sections = manifest.sections ?? [];
  const storms: Storm[] = [];
  units.forEach((u, k) => {
    const prev = units[k - 1];
    const section = sectionOf(lines.find(l => l.id === u.lineIds[0]) ?? ({ start: u.start } as LyricLine), sections);
    const last = storms[storms.length - 1];
    if (!prev || !last || section !== last.section || u.start - prev.gone > STORM_GAP || prev.bound < u.start) storms.push({ id: storms.length, from: u.start, to: u.gone, section, units: [k, k], ladder: [] });
    else {
      last.units[1] = k;
      last.to = u.gone;
    }
    u.storm = storms[storms.length - 1].id;
  });

  // 5. the flash bar, by the region's area: the reading copy's changes frame by frame (each word as it is first drawn,
  // and all its drawn words as its unit is cut). The storm changes on a frame only as far as keeps that frame's
  // changed type under a tenth of the region, unless the copy alone already passes it there (the frame counts once):
  // so the storm adds no flash of its own, and its bursts and thinning wait for room or stay small.
  const limit = FLASH_SHARE * region.width * region.height;
  const addTo = (m: Map<number, number>, n: number, a: number) => m.set(n, (m.get(n) ?? 0) + a);
  const readArea = new Map<number, number>();
  for (const u of units) {
    const cut = F(u.gone);
    let shown = 0;
    for (const w of u.words) {
      const a = Math.max(F(u.start), F(w.at));
      const size = w.pieces.reduce((s, pc) => s + pc.w * pc.size, 0);
      if (a >= cut) continue;
      addTo(readArea, a, size);
      shown += size;
    }
    if (shown) addTo(readArea, cut, shown);
  }
  let stormArea = new Map<number, number>();
  const roomAt = (n: number, area: Map<number, number>) => {
    const read = readArea.get(n) ?? 0;
    return read > limit ? Infinity : limit * (1 - 1e-6) - read - (area.get(n) ?? 0);
  };

  // 6. each storm's bursts and fragments
  const beatList = (manifest.beats?.list ?? []).filter(b => Number.isFinite(b?.t));
  const strong = beatList.filter(b => (b.strength ?? 0) >= STRONG).map(b => b.t);
  const beats = strong.length > 0;
  const fragments: Fragment[] = [];
  const bursts: Burst[] = [];
  const zones = [
    { y0: box.y, y1: clear.y },
    { y0: clear.y + clear.h, y1: box.y + box.h },
  ].filter(z => z.y1 - z.y0 > 1);
  let lastBurst = -Infinity;
  for (const st of storms) {
    const mine = units.slice(st.units[0], st.units[1] + 1);
    const smallest = Math.min(...mine.map(u => u.size));
    const most = STORM_MOST * smallest;
    const ladder = LADDER.map(r => r * short).filter((s, i) => i === 0 || s <= most + 1e-9);
    st.ladder = ladder.map(s => Math.min(s, most));
    const seed = hash(`text-storm|${st.id}|${mine.map(u => u.words.map(w => w.text).join(' ')).join('/')}`);
    // the words of the units already handed over by t (sung, of this storm)
    const sungBy = (t: number) =>
      mine
        .filter(u => u.gone <= t + 1e-6)
        .flatMap(u => u.words.map(w => w.stream))
        .filter(k => S[k].start <= t + 1e-9);
    const cap = (t: number) => Math.max(2, Math.round(o.density * (RAMP.from + (1 - RAMP.from) * clamp((t - st.from) / Math.max(1e-6, RAMP.full * (st.to - st.from))))));
    const allowed = tonesOf(o.colours);

    /**
     * The storm with a thin-out of `steps` bursts before its end: the bursts, fragments, key arrivals and changed areas
     * it would add, and by how much its last step (all that stands, gone at the end) passes the flash bar's room.
     */
    const attempt = (steps: number, endShare: boolean) => {
      const r = rng(seed);
      const mineFragments: Fragment[] = [];
      const mineBursts: Burst[] = [];
      const myKeys = [...keys];
      const area = new Map(stormArea);
      let last = lastBurst;
      const standing: Fragment[] = [];
      const used = new Set<number>();
      const thinAt = Array.from({ length: steps }, (_, k) => st.to - (steps - k) * BURST_APART).filter(t => t > st.from + 1e-9);
      const lastBuild = (thinAt[0] ?? st.to) - BURST_APART;
      const candidates = (beats ? strong : mine.slice(1).map(u => u.start)).filter(t => t >= st.from - 1e-9 && t <= lastBuild + 1e-9);
      const pickSize = () => {
        const x = r() * LADDER_WEIGHT.slice(0, st.ladder.length).reduce((a, b) => a + b, 0);
        let acc = 0;
        for (let i = 0; i < st.ladder.length; i++) if ((acc += LADDER_WEIGHT[i]) >= x) return i;
        return st.ladder.length - 1;
      };
      const pickTone = (not?: number) => {
        const weights = TONE_WEIGHT[o.colours].map((w, i) => (allowed[i] === not ? 0 : w));
        const x = r() * weights.reduce((a, b) => a + b, 0);
        let acc = 0;
        for (let i = 0; i < weights.length; i++) if (weights[i] > 0 && (acc += weights[i]) >= x) return allowed[i];
        return allowed.find(a => a !== not) ?? allowed[0];
      };
      /** A run of 1 to 3 words of one line from the pool, fresh words first; a marked word stands alone. */
      const runOf = (pool: number[]): number[] => {
        if (!pool.length) return [];
        const fresh = pool.filter(k => !used.has(k));
        const k0 = fresh.length ? fresh[0] : pool[Math.floor(r() * pool.length)];
        const x = r();
        const length = x < 0.25 ? 1 : x < 0.65 ? 2 : 3;
        const run = [k0];
        if (!S[k0].marked)
          while (run.length < length) {
            const k = run[run.length - 1] + 1;
            if (!pool.includes(k) || S[k].line !== S[k0].line || S[k].marked) break;
            run.push(k);
          }
        return run;
      };
      const place = (text: string, rung: number, t: number): Box | null => {
        for (let tryRung = rung; tryRung >= 0; tryRung--) {
          const size = st.ladder[tryRung];
          const w = light(text, size);
          const h = size;
          const fitting = zones.filter(z => z.y1 - z.y0 >= h && box.w >= w);
          if (!fitting.length) continue;
          const room = fitting.map(z => (z.y1 - z.y0 - h) * (box.w - w) + 1);
          const total = room.reduce((a, b) => a + b, 0);
          const live = standing.filter(f => f.off > t + 1e-9);
          const free = (b: Box) =>
            fitting.some(z => b.y >= z.y0 - 1e-9 && b.y + b.h <= z.y1 + 1e-9) &&
            b.x >= box.x - 1e-9 &&
            b.x + b.w <= box.x + box.w + 1e-9 &&
            live.every(f => !overlaps(b, { x: f.x, y: f.y, w: f.w, h: f.size }, PAD * Math.min(f.size, size)));
          for (let tries = 0; tries < 60; tries++) {
            let b: Box;
            if (live.length && r() < 0.6) {
              // beside a standing fragment (after it on its bottom line, before it, or under or over it): the storm
              // clusters into runs and columns of text, as pages of prose do
              const a = live[Math.floor(r() * live.length)];
              const gap = PAD * Math.min(a.size, size) + 0.5;
              const side = Math.floor(r() * 4);
              b =
                side === 0
                  ? { x: a.x + a.w + gap + 0.25 * size, y: a.y + a.size - h, w, h }
                  : side === 1
                    ? { x: a.x - w - gap - 0.25 * size, y: a.y + a.size - h, w, h }
                    : side === 2
                      ? { x: a.x + r() * Math.max(0, a.w - w), y: a.y + a.size + gap, w, h }
                      : { x: a.x + r() * Math.max(0, a.w - w), y: a.y - h - gap, w, h };
            } else {
              let x = r() * total;
              let zi = 0;
              while (zi < fitting.length - 1 && x > room[zi]) x -= room[zi++];
              const z = fitting[zi];
              b = { x: box.x + r() * (box.w - w), y: z.y0 + r() * (z.y1 - z.y0 - h), w, h };
            }
            if (free(b)) return b;
          }
        }
        return null;
      };
      const sizeOf = (f: { w: number; size: number }) => f.w * f.size;
      const event = (t: number, kind: Burst['kind'], removeCount: number, add: boolean) => {
        const n = F(t);
        const room = roomAt(n, area);
        let spent = 0;
        const fits = (a: number) => spent + a <= room;
        // the oldest blink out first (at a build in strict order; a thinning step passes over one too big for the room)
        const live = standing.filter(f => f.off > t + 1e-9);
        const out: Fragment[] = [];
        for (const f of live) {
          if (out.length >= removeCount) break;
          if (!fits(sizeOf(f))) {
            if (kind === 'build') break;
            continue;
          }
          spent += sizeOf(f);
          out.push(f);
        }
        for (const f of out) f.off = t;
        let on = 0;
        if (add) {
          const pool = sungBy(t);
          const space = Math.max(0, cap(t) - (live.length - out.length));
          for (let a = 0; a < Math.min(BURST, space) && pool.length; a++) {
            // a repeated chant would fill the storm with one word: at most a tenth of the density of one text stand at once (a few
            // other runs are tried first)
            const many = (run: number[]) => {
              const said = run.map(k => S[k].text).join(' ').toLowerCase();
              return standing.filter(f => f.off > t + 1e-9 && f.text.toLowerCase() === said).length >= identicalOf(o.density);
            };
            let run = runOf(pool);
            for (let again = 0; again < 6 && many(run); again++) run = runOf(pool);
            if (many(run)) continue;
            const marked = run.some(k => S[k].marked);
            const rung = pickSize();
            const upper = r() < 0.25;
            const raw = run.map(k => S[k].text).join(' ');
            const text = upper ? raw.toLocaleUpperCase() : raw;
            const b = place(text, rung, t);
            if (!b || !fits(b.w * b.h)) continue;
            spent += b.w * b.h;
            for (const k of run) used.add(k);
            const f: Fragment = { id: `${st.id}:${fragments.length + mineFragments.length}`, text, x: b.x, y: b.y, w: b.w, size: b.h, on: t, off: Infinity, tones: [{ at: t, tone: pickTone() }], marked, storm: st.id, words: run };
            mineFragments.push(f);
            standing.push(f);
            on++;
          }
        }
        // some standing fragments swap to another tone (a marked one may flash the key colour, where the key colour's
        // budget has room left after the reading copy's)
        let swaps = 0;
        if (kind === 'build') {
          const old = standing.filter(f => f.off > t + 1e-9 && f.on < t - 1e-9);
          for (let s = 0; s < BURST && old.length; s++) {
            const f = old.splice(Math.floor(r() * old.length), 1)[0];
            const now = f.tones[f.tones.length - 1].tone;
            let tone = f.marked && now !== KEY_TONE && r() < 0.5 ? KEY_TONE : pickTone(now);
            if (tone === KEY_TONE && !inBudget(myKeys, [n])) tone = pickTone(now);
            if (tone === now || !fits(sizeOf(f))) continue;
            spent += sizeOf(f);
            f.tones.push({ at: t, tone });
            if (tone === KEY_TONE) myKeys.push(n);
            swaps++;
          }
        }
        if (on || out.length || swaps) {
          addTo(area, n, spent);
          mineBursts.push({ t, storm: st.id, on, off: out.length, swaps, kind });
          last = t;
        }
      };
      for (const t of candidates) {
        if (t < last + BURST_APART - 1e-9) continue;
        const live = standing.filter(f => f.off > t + 1e-9).length;
        const remove = Math.min(BURST, Math.max(0, live + BURST - cap(t)));
        event(t, 'build', remove, true);
      }
      // the thinning: each step takes an even share of what stands (the end takes the last share, or none where the
      // end's frame has little room), the oldest first
      thinAt.forEach((t, k) => {
        if (t < last + BURST_APART - 1e-9) return;
        const live = standing.filter(f => f.off > t + 1e-9).length;
        event(t, 'thin', Math.ceil(live / (thinAt.length - k + (endShare ? 1 : 0))), false);
      });
      const end = st.to;
      const left = standing.filter(f => f.off > end + 1e-9);
      let over = 0;
      if (left.length) {
        const n = F(end);
        const size = left.reduce((s, f) => s + sizeOf(f), 0);
        over = Math.max(0, size - roomAt(n, area));
        for (const f of left) f.off = end;
        addTo(area, n, size);
        mineBursts.push({ t: end, storm: st.id, on: 0, off: left.length, swaps: 0, kind: 'thin' });
        last = Math.max(last, end);
      }
      // a fragment's tone changes after it is gone are dropped (and a key arrival with them)
      for (const f of standing) {
        const kept = f.tones.filter((x, i) => i === 0 || x.at < f.off - 1e-9);
        for (const x of f.tones) if (!kept.includes(x) && x.tone === KEY_TONE) myKeys.splice(myKeys.indexOf(F(x.at)), 1);
        f.tones = kept;
      }
      return { fragments: mineFragments, bursts: mineBursts, keys: myKeys, area, last, over, steps };
    };
    // as few thinning steps as keep the end under the flash bar (the most steps tried, the least over, where none does)
    let best = attempt(2, true);
    for (let steps = 2; best.over > 0 && steps <= THIN_MOST; steps++)
      for (const endShare of steps === 2 ? [false] : [true, false]) {
        if (best.over === 0) break;
        const next = attempt(steps, endShare);
        if (next.over < best.over) best = next;
      }
    fragments.push(...best.fragments);
    bursts.push(...best.bursts);
    keys = best.keys;
    stormArea = best.area;
    lastBurst = best.last;
  }
  bursts.sort((a, b) => a.t - b.t);
  return { units, fragments, bursts, storms, band, clear, o, region, frame, dropped, beats };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A piece of text drawn at a moment, in frame px: a word (or piece) of the reading copy, or a storm fragment. */
export type Drawn = {
  kind: 'read' | 'storm';
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  /** For the storm, its tone (TONES); for the reading copy, 0 plain or KEY_TONE. */
  tone: number;
  word: number;
};

/** The unit of the reading copy drawn at song time t, if any (at a handover the old one is gone on the frame the new one starts). */
export const unitAt = (p: StylePlan, t: number): Unit | null => p.units.find(u => t >= u.start - TIE && t < u.gone - TIE && u.gone > u.start) ?? null;

/** The reading copy's words drawn at song time t. */
export const readAt = (p: StylePlan, t: number): Drawn[] => {
  const u = unitAt(p, t);
  if (!u) return [];
  return u.words.flatMap((w, k) =>
    t >= w.at - TIE ? w.pieces.map(pc => ({ kind: 'read' as const, id: u.id, text: pc.text, x: pc.x, y: pc.y, w: pc.w, h: pc.size, size: pc.size, tone: w.key ? KEY_TONE : 0, word: k })) : [],
  );
};

/** A fragment's tone at song time t. */
export const toneAt = (f: Fragment, t: number): number => {
  let tone = f.tones[0].tone;
  for (const x of f.tones) if (x.at <= t + TIE) tone = x.tone;
  return tone;
};

/** The storm's fragments drawn at song time t. */
export const stormAt = (p: StylePlan, t: number): Drawn[] =>
  p.fragments
    .filter(f => t >= f.on - TIE && t < f.off - TIE)
    .map(f => ({ kind: 'storm' as const, id: f.id, text: f.text, x: f.x, y: f.y, w: f.w, h: f.size, size: f.size, tone: toneAt(f, t), word: -1 }));

/** Everything drawn at song time t: the storm under the reading copy. */
export const drawnAt = (p: StylePlan, t: number): Drawn[] => [...stormAt(p, t), ...readAt(p, t)];

/** What the style draws at song time t, in frame pixels: one box a piece of text that shows; [] when nothing shows. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => drawnAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));
