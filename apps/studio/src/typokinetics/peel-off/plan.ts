// peel-off's plan: a phrase at a time (a line, or a piece of one), its letters stickers lying on the picture, the block
// lying back (28 degrees by default). Each letter lays down as its word is sung (a fold sweeps across it from the right,
// its back folding over and pressing flat); while the phrase holds, a peel front runs through it, lifting one letter's
// corner at a time to show the sticker's back and laying it down again; when the phrase's time is up it leaves: by a cut
// of its last word where the next phrase follows straight on (the words before it peeling off in reading order first
// when there is room), else every letter peeling off in reading order. Pure, with no JSX, so it is tested in node with a
// stand-in measure; index.tsx only draws `letterAt` for each letter of the frame.
//
// How the times are worked out:
// - A phrase is a line, or a piece of a long line (about 3 words, cut at the widest pauses); a piece joins the one before
//   it only where that one would otherwise be whole (every letter flat) for under WHOLE, never across words NEVER_JOIN
//   or more apart.
// - A phrase starts LEAD before its first word, later to give the phrase before it its WHOLE and then to keep that one
//   until its words are sung (its last word to its sung end, each at least STAY), never more than LATE late; a push for
//   that stay is taken back wherever it would cost this or a later phrase its WHOLE before its next start or part bound. Where the
//   phrase before is still there (a direct handover) it starts on a frame and its first word lays down within FIRST_LAY,
//   its letters together, while the old phrase's last word goes in CUT: a line change leaves no readable word for only a
//   few frames. Its other words lay down as they are sung, each flat about NATURAL after it; where the phrase would
//   otherwise be whole for under WHOLE before the next one, its later words lay down earlier (none drawn more than EARLY
//   before it is sung).
// - It stays until the next phrase comes (whose first letter lays down only once the last letter of this one is off), or
//   after its line for its hold and reading time, then peels off; never past AFTER_LINE after its line, never into
//   another part's next line (less 0.2 s and a frame), never on the song's last frame.
// Where these meet: the part bound, then the 0.2 s / 0.4 s caps, then WHOLE, then staying while sung, then keeping every word.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { areaOf, clipBox, cornerFold, pieces, sweepFold, type Box, type Fold } from './fold.ts';
import { DEFAULTS, type Options, type Peel, type Underside } from './options.ts';

/** A phrase is whole (every letter of it flat) at least this long where the song allows, s. */
export const WHOLE = 0.25;
/** No word is drawn more than this before it is sung, s; a phrase's first letter no more than LATE before or after. */
export const EARLY = 0.4;
export const LATE = 0.2;
/** Words this far apart or more never share a phrase, s. */
export const NEVER_JOIN = 0.5;
/** How late a unit may be against the singing, s (another part's next line may start this early). */
export const LATENESS = 0.2;
/** A phrase starts laying down this long before its first word is sung, s; a word is flat about NATURAL after it is sung. */
export const LEAD = 0.06;
export const NATURAL = 0.1;
/** One letter takes LETTER_LAY to lay down, LETTER_PEEL to peel off; a word's letters follow each other STAGGER apart (at speed 1), s. */
export const LETTER_LAY = 0.12;
export const LETTER_PEEL = 0.12;
export const STAGGER = 0.035;
/** A word lays down within at most WORD_LAY, s. */
export const WORD_LAY = 0.3;
/** A phrase peels off within EXIT, s (at speed 1); shortened to fit, never under two frames. */
export const EXIT = 0.24;
/**
 * At a direct handover (the next phrase lays down as this one goes) the last word peels off within CUT and the next
 * phrase's first word lays down within FIRST_LAY, its letters together (each at least two frames, at every speed), so
 * a line change leaves no word readable for only a few frames. The slow letter-by-letter lay-down is for the words after
 * the first and for a phrase after a gap.
 */
export const CUT = 0.06;
export const FIRST_LAY = 0.06;
/** A word stays readable this long after it is sung (or to its sung end, if sooner), and a phrase stays until its last word's sung end, where the caps allow, s. */
export const STAY = 0.25;
/** A letter shows from the first frame of its lay-down: the fold starts this far across it. */
export const LAY_IN = 0.85;
/** Where a phrase's words are laid down early, they leave room for an exit of about this, s. */
const EXIT_SOFT = 0.08;
/**
 * A lift while the phrase holds (at speed 1): the corner rises over LIFT_RAMP, stays up LIFT_TOP and lays back over
 * LIFT_RAMP, s. One letter of a phrase is lifted at a time, and lifts start at most LIFTS_PER_SECOND a second (each is
 * one change of a letter's tone). A front runs through the phrase's letters in reading order; it starts again from the
 * first after LIFT_REST.
 */
export const LIFT_RAMP = 0.08;
export const LIFT_TOP = 0.14;
export const LIFTS_PER_SECOND = 3;
export const LIFT_REST = 0.6;
/** Lifts start a little over a third of a second apart, so drawn frames never see a fourth in a second. */
const LIFT_SPARE = 0.02;
/** At its peak a lift hides at most PEAK of its letter's box (never over 0.35), and its flap covers at most NEIGHBOUR of a neighbour's box. */
export const PEAK = 0.33;
export const NEIGHBOUR = 0.1;
/** A lift's flap reaches past its own box by at most OUTSIDE of that box. */
export const OUTSIDE = 0.08;
/** A lift ends at least this long before its phrase starts to peel off, s. */
const LIFT_CLEAR = 0.04;
/** A phrase with nothing after it stays at least DWELL from its start, and reads 0.3 s + 0.12 s a word; never more than AFTER_LINE after its line, s. */
const DWELL = 1;
const AFTER_LINE = 1.5;
/** Letters are never drawn smaller than FLOOR of the region's shorter side (the box's drawn height); a line is cut to keep READ. */
export const FLOOR = 0.045;
const READ = 0.08;
/** The most rows in a phrase, words in a piece of a line, and words in a phrase. */
export const MAX_ROWS = 2;
const PIECE = 3;
const MAX_WORDS = 6;
/** Rows sit PITCH sizes apart; a letter's baseline is BASE sizes below its row's top. */
export const PITCH = 1.12;
export const BASE = 0.8;
/** A sticker reaches PAD sizes past its letter's ink on every side (its light rim); the ink reaches INK_TOP sizes above the
 * baseline and, for lower case, INK_DROP below it. */
export const PAD = 0.07;
export const INK_TOP = 0.74;
export const INK_DROP = 0.21;
/** The rim's width as a part of the size (half of it shows outside the letter). */
export const RIM = 0.11;
/** Room kept inside the region's edge for its fade, as a part of its shorter side. */
const EDGE = 0.05;
/** The block lies back round its bottom edge, seen from PERSPECTIVE region heights away; at most TILT_MAX degrees. */
export const PERSPECTIVE = 1.3;
export const TILT_MAX = 35;
/** A marked word takes the key colour only while such arrivals stay at most this many a second. */
const HERO_PER_SECOND = 3;

const UNDERSIDES: Underside[] = ['shade', 'black', 'kraft'];
const PEELS: Peel[] = ['corner', 'none'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

// ---------------------------------------------------------------------------------------------------------------
// Options

/** The options as the plan trusts them: kinds, choices and ranges checked, a wrong one giving the default's. */
export const settle = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  const within = (v: number, a: number, b: number, dv: number) => (v >= a && v <= b ? v : dv);
  return {
    ...o,
    size: within(o.size, 0.04, 0.4, d.size),
    weight: within(o.weight, 100, 900, d.weight),
    font: o.font.trim() ? o.font : d.font,
    speed: within(o.speed, 0.5, 1, d.speed),
    tilt: within(o.tilt, 0, TILT_MAX, d.tilt),
    underside: UNDERSIDES.includes(o.underside) ? o.underside : d.underside,
    peel: PEELS.includes(o.peel) ? o.peel : d.peel,
    hold: within(o.hold, 0, AFTER_LINE, d.hold),
  };
};

/** The room the region's edge fade takes (RegionClip), px. */
export const edgeOf = (region: Region): number => Math.min(EDGE * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/** A lift's length and the least time between two lifts' starts, at a speed, s. */
export const liftTimes = (speed: number) => ({ ramp: LIFT_RAMP / speed, top: LIFT_TOP / speed, length: (2 * LIFT_RAMP + LIFT_TOP) / speed, every: 1 / (LIFTS_PER_SECOND * speed) + LIFT_SPARE });

/** How far up a lift is (0 to 1) `u` s after it started. */
export const liftProfile = (u: number, speed: number): number => {
  const { ramp, top, length } = liftTimes(speed);
  if (u <= 0 || u >= length) return 0;
  if (u < ramp) return ease(u / ramp);
  if (u <= ramp + top) return 1;
  return ease((length - u) / ramp);
};

// ---------------------------------------------------------------------------------------------------------------
// Words

/** A sung word: its text, when it is sung (never before the word before it) and its sung end, its line, and whether it is marked. */
export type W = { text: string; s: number; e: number; lineId: string; line: number; first: boolean; hero: boolean };

const shownLines = (lines: LyricLine[]) => [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

/** Which of a line's words are inside a <b> mark of its htmlText; none when the marks cannot be lined up with the words. */
export const marksOf = (line: LyricLine, texts: string[]): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? (line.metadata.htmlText as string) : '';
  if (!html.includes('<b>')) return texts.map(() => false);
  const tokens: { text: string; hero: boolean }[] = [];
  let bold = false;
  let word: { text: string; hero: boolean } | null = null;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (part.startsWith('<')) continue;
    else
      for (const ch of part) {
        if (/\s/.test(ch)) word = null;
        else if (word) {
          word.text += ch;
          word.hero ||= bold;
        } else tokens.push((word = { text: ch, hero: bold }));
      }
  }
  return tokens.length === texts.length ? tokens.map(t => t.hero) : texts.map(() => false);
};

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
export const wordsOf = (lines: LyricLine[]): W[] => {
  const out: W[] = [];
  let last = -Infinity;
  shownLines(lines).forEach((line, li) => {
    const timed = (line.words ?? []).filter(w => w.text.trim() && Number.isFinite(w.start));
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = marksOf(line, texts);
    const step = Math.max(0, line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const s0 = timed.length ? timed[i].start : line.start + i * step;
      last = Math.max(last, Math.max(0, s0));
      const e0 = timed.length ? (Number.isFinite(timed[i].end) ? timed[i].end : (timed[i + 1]?.start ?? line.end)) : line.start + (i + 1) * step;
      out.push({ text, s: last, e: Math.max(last, e0), lineId: line.id, line: li, first: i === 0, hero: marks[i] });
    });
  });
  return out;
};

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** A word's letters (grapheme clusters, never split inside one), each with its left and right at `size` from x. */
export const lettersOf = (text: string, x: number, size: number, measure: Measure): { ch: string; x0: number; x1: number }[] => {
  const out: { ch: string; x0: number; x1: number }[] = [];
  let prefix = '';
  for (const { segment } of graphemes.segment(text)) {
    const x0 = x + (prefix ? measure(prefix, size) : 0);
    prefix += segment;
    if (segment.trim()) out.push({ ch: segment, x0, x1: x + measure(prefix, size) });
  }
  return out;
};

/** Whether a letter lifts while its phrase holds: letters and digits do, marks of punctuation lie still. */
export const lifts = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

// ---------------------------------------------------------------------------------------------------------------
// The plan's parts

/** A letter as laid out (flat, before the block's tilt) with its times. */
export type Letter = {
  ch: string;
  /** Its word in the phrase (0 first), its row, and whether the word is marked and takes the key colour. */
  word: number;
  row: number;
  hero: boolean;
  /** Its advance box (the letter's own room, a size tall) and its sticker box (its ink's band and its rim). */
  box: Box;
  sticker: Box;
  baseline: number;
  /** It lays down from lay0 to lay1, and peels off from peel0 to peel1. */
  lay0: number;
  lay1: number;
  peel0: number;
  peel1: number;
  /** The most a lift may hide of its sticker box (0 when it does not lift). */
  peak: number;
};
export type Lift = { letter: number; t0: number; t1: number };
export type Unit = {
  id: string;
  index: number;
  lineIds: string[];
  /** Its words' indexes in the plan's words. */
  first: number;
  last: number;
  size: number;
  letters: Letter[];
  /** It shows from `from` (its first letter starts to lay down) to `to` (its last letter is off). */
  from: number;
  to: number;
  /** Every letter of it is flat from `whole`; it peels off from `exit`. */
  whole: number;
  exit: number;
  /** When each of its words is flat. */
  flats: number[];
  lifts: Lift[];
  /** The block's tilt, degrees, and the point it turns round (its bottom edge's middle), px. */
  tilt: number;
  ox: number;
  oy: number;
};
export type StylePlan = { units: Unit[]; words: W[]; o: Options; region: Region; fps: number; floor: number; perspective: number; /** Sung words no phrase draws. */ dropped: number };

/** Cut a line's words into `k` pieces of near even counts, each cut moved to the widest pause within a word of it. */
const splitLine = (ids: number[], ws: W[], k: number): number[][] => {
  const n = ids.length;
  const gap = (c: number) => ws[ids[c]].s - ws[ids[c - 1]].s;
  const cuts: number[] = [];
  for (let j = 1; j < k; j++) {
    const even = Math.round((j * n) / k);
    let best = clamp(even, (cuts.at(-1) ?? 0) + 1, n - 1);
    for (const c of [even - 1, even, even + 1]) if (c > (cuts.at(-1) ?? 0) && c < n && gap(c) > gap(best) + 1e-9) best = c;
    cuts.push(best);
  }
  const out: number[][] = [];
  let from = 0;
  for (const c of [...cuts, n]) {
    if (c > from) out.push(ids.slice(from, c));
    from = Math.max(from, c);
  }
  return out;
};

/** How a point (x, y) is drawn with the block tilted by `deg` round (ox, oy), seen from `perspective` px away. */
export const project = (x: number, y: number, deg: number, ox: number, oy: number, perspective: number): [number, number] => {
  if (deg <= 0) return [x, y];
  const a = (deg * Math.PI) / 180;
  const dy = y - oy;
  const z = dy * Math.sin(a);
  const f = perspective / (perspective - z);
  return [ox + (x - ox) * f, oy + dy * Math.cos(a) * f];
};

/** The upright box round a box as drawn with the block's tilt. */
export const projectBox = (b: Box, u: Pick<Unit, 'tilt' | 'ox' | 'oy'>, perspective: number): Box => {
  const pts = [
    project(b.x, b.y, u.tilt, u.ox, u.oy, perspective),
    project(b.x + b.w, b.y, u.tilt, u.ox, u.oy, perspective),
    project(b.x + b.w, b.y + b.h, u.tilt, u.ox, u.oy, perspective),
    project(b.x, b.y + b.h, u.tilt, u.ox, u.oy, perspective),
  ];
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

const overlapArea = (poly: [number, number][], b: Box) => (poly.length ? areaOf(clipBox(poly, b)) : 0);

/** The most a corner lift of a letter may hide: up to PEAK, its flap past its own box at most OUTSIDE of it, over a neighbour at most NEIGHBOUR of the neighbour's box. */
export const peakOf = (l: Pick<Letter, 'sticker'>, neighbours: Box[]): number => {
  const area = l.sticker.w * l.sticker.h;
  const fits = (share: number) => {
    const { flap } = pieces(l.sticker, cornerFold(l.sticker, share));
    if (areaOf(flap) - overlapArea(flap, l.sticker) > OUTSIDE * area + 1e-6) return false;
    return !neighbours.some(nb => overlapArea(flap, nb) > NEIGHBOUR * nb.w * nb.h + 1e-6);
  };
  if (fits(PEAK)) return PEAK;
  // the flap grows with the share: the largest share that fits, to 0.005
  let lo = 0;
  let hi = PEAK;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
};

// ---------------------------------------------------------------------------------------------------------------
// The plan

/**
 * The plan for a part's lines. An option of the wrong kind falls back to its default. A phrase is gone by the song's
 * last frame, and always before the next line of another part (manifest.lyrics) less 0.2 s and a frame, even where that
 * cuts its whole time short.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = settle(options);
  const frame = 1 / fps;
  const minimum = 2 * frame;
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const cap = Math.max(floor, o.size * short);
  const pad = edgeOf(region) + 0.02 * short;
  const box = { x: region.x + pad, y: region.y + pad, w: Math.max(1, region.width - 2 * pad), h: Math.max(1, region.height - 2 * pad) };
  const perspective = PERSPECTIVE * region.height;
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame - 1e-6;
  const show = (t: string) => (o.allCaps ? t.toUpperCase() : t);
  const words = wordsOf(lines);
  const n = words.length;
  const unitW = (text: string) => Math.max(1e-6, measure(text, 100) / 100);
  const sp = o.speed;
  const exitMost = EXIT / sp;

  // the next line of another part after a line: a phrase ending with that line is gone 0.2 s and a frame before it
  const lyrics = [...(manifest.lyrics ?? [])].sort((a, b) => a.start - b.start);
  const mine = new Set(shownLines(lines).map(l => l.id));
  const lineById = new Map(shownLines(lines).map(l => [l.id, l]));
  const boundAfter = (lineId: string): number => {
    const own = lineById.get(lineId)!;
    const after = lyrics.find(l => l.start > own.start + 1e-9 && l.id !== own.id);
    return after && !mine.has(after.id) ? after.start - LATENESS - frame : Infinity;
  };

  // ---- a phrase's rows: words wrapped at the biggest size that fits MAX_ROWS rows in the box
  type Layout = { rows: number[][]; size: number };
  const wrapAt = (ids: number[], size: number): number[][] => {
    const rows: number[][] = [];
    for (const k of ids) {
      const last = rows[rows.length - 1];
      if (last && unitW(show([...last, k].map(i => words[i].text).join(' '))) * size <= box.w) last.push(k);
      else rows.push([k]);
    }
    return rows;
  };
  const layoutMemo = new Map<string, Layout | null>();
  const layoutOf = (i: number, j: number): Layout | null => {
    const key = `${i},${j}`;
    if (layoutMemo.has(key)) return layoutMemo.get(key)!;
    const ids = Array.from({ length: j - i }, (_, q) => i + q);
    let size = cap;
    let out: Layout | null = null;
    for (let tries = 0; tries < 80; tries++) {
      const rows = wrapAt(ids, size);
      const widest = Math.max(...rows.map(r => unitW(show(r.map(k => words[k].text).join(' ')))));
      const tall = 1 + PITCH * (rows.length - 1);
      if (rows.length <= MAX_ROWS && widest * size <= box.w + 1e-6 && tall * size <= box.h + 1e-6) {
        out = { rows, size };
        break;
      }
      size = rows.length === 1 ? Math.min(size * 0.95, box.w / widest, box.h / tall) : size * 0.95;
    }
    // a lone word always gets a size, the biggest that fits
    if (!out && j - i === 1) out = { rows: [[i]], size: Math.min(cap, box.w / unitW(show(words[i].text)), box.h) };
    if (out && out.size < floor - 1e-6 && j - i > 1) out = null;
    layoutMemo.set(key, out);
    return out;
  };

  // ---- the timing of words [i, j): when each word may lay down, at the earliest and as sung
  /** A word's natural lay-down window, s: its letters STAGGER apart, each LETTER_LAY, at most WORD_LAY. */
  const winOf = (k: number) => {
    const count = [...graphemes.segment(show(words[k].text))].filter(g => g.segment.trim()).length;
    return Math.min(WORD_LAY, (LETTER_LAY + Math.max(0, count - 1) * STAGGER) / sp);
  };
  /** The earliest each word can be flat: the first one as its phrase starts at its earliest, the others drawn at most EARLY before they are sung. */
  const lowestFlat = (i: number, k: number) =>
    k === i ? Math.max(0, words[i].s - LEAD) + Math.min(winOf(i), minimum) : Math.max(words[k].s - EARLY + Math.min(winOf(k), minimum), words[i].s - LEAD + minimum);
  /** When the phrase after words [i, j) would start as sung, and the bound of another part's line. */
  const nextOf = (j: number) => Math.min(j < n ? Math.max(0, words[j].s - LEAD) : Infinity, j > 0 ? boundAfter(words[j - 1].lineId) : Infinity);
  /** How long words [i, j) can stand whole before the next phrase, at best. */
  const wholeOf = (i: number, j: number) => {
    let w = -Infinity;
    for (let k = i; k < j; k++) w = Math.max(w, lowestFlat(i, k));
    return nextOf(j) - minimum - w;
  };

  // ---- each line cut into pieces of about PIECE words that keep a readable size
  const segments: [number, number][] = [];
  const target = Math.max(floor, Math.min(cap, READ * short));
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && words[j].line === words[i].line) j++;
    const ids = Array.from({ length: j - i }, (_, q) => i + q);
    let chosen: number[][] | null = null;
    let fallback: { pieces: number[][]; size: number } | null = null;
    // fewer pieces where a piece would not stand whole for WHOLE; more where it would not fit
    for (let k = Math.ceil(ids.length / PIECE); k >= 1 && !chosen; k--) {
      const ps = splitLine(ids, words, k);
      const outs = ps.map(p => layoutOf(p[0], p[p.length - 1] + 1));
      if (outs.some(x => !x)) continue;
      const least = Math.min(...outs.map(x => x!.size));
      const stands = ps.every(p => wholeOf(p[0], p[p.length - 1] + 1) >= WHOLE);
      if (least >= target - 1e-6 && (stands || k === 1)) chosen = ps;
      else if (!fallback || least > fallback.size + 1e-6) fallback = { pieces: ps, size: least };
    }
    if (!chosen && !fallback)
      for (let k = Math.ceil(ids.length / PIECE) + 1; k <= ids.length && !chosen; k++) {
        const ps = splitLine(ids, words, k);
        if (ps.every(p => layoutOf(p[0], p[p.length - 1] + 1))) chosen = ps;
      }
    for (const p of chosen ?? fallback?.pieces ?? ids.map(x => [x])) segments.push([p[0], p[p.length - 1] + 1]);
    i = j;
  }

  // ---- phrases: a piece joins the phrase before only where that one would otherwise be whole for under WHOLE
  const canJoin = (a: [number, number], b: [number, number]) =>
    b[1] - a[0] <= MAX_WORDS && words[b[0]].s - words[a[1] - 1].s < NEVER_JOIN - 1e-9 && !!layoutOf(a[0], b[1]);
  const ranges: [number, number][] = [];
  for (const seg of segments) {
    const cur = ranges[ranges.length - 1];
    if (cur && wholeOf(cur[0], cur[1]) < WHOLE - 1e-9 && canJoin(cur, seg) && wholeOf(cur[0], seg[1]) > wholeOf(cur[0], cur[1]) + 1e-9) cur[1] = seg[1];
    else ranges.push([...seg]);
  }
  for (let k = ranges.length - 1; k > 0; k--) {
    const here = wholeOf(ranges[k][0], ranges[k][1]);
    if (here >= WHOLE - 1e-9) continue;
    const prev = ranges[k - 1];
    if (canJoin(prev, ranges[k]) && wholeOf(prev[0], ranges[k][1]) > here + 1e-9) {
      prev[1] = ranges[k][1];
      ranges.splice(k, 1);
    }
  }

  // ---- when each phrase starts: as sung (LEAD before), later only to give the phrase before its WHOLE
  const lowestWhole = (i: number, j: number) => {
    let w = -Infinity;
    for (let k = i; k < j; k++) w = Math.max(w, lowestFlat(i, k));
    return w;
  };
  // at a direct handover: the old phrase's cut and the new one's first word, each at least two frames
  const onFrame = (x: number) => Math.round(x * fps) / fps;
  const cut = Math.max(minimum, onFrame(CUT));
  const firstLay = Math.max(minimum, onFrame(FIRST_LAY));
  /** The earliest every word of [i, j) can be flat when the phrase starts at S (its first word fast when it follows directly). */
  const wholeFrom = (i: number, j: number, S: number, direct: boolean) => {
    let w = S + (direct ? firstLay : Math.min(winOf(i), minimum));
    for (let k = i + 1; k < j; k++) w = Math.max(w, words[k].s - EARLY + Math.min(winOf(k), minimum), S + minimum);
    return w;
  };
  /** Until when words [i, j) want to stay: the last to its sung end, each at least STAY after it is sung (or to its end). */
  const stayOf = (i: number, j: number) => {
    let x = words[j - 1].e;
    for (let k = i; k < j; k++) x = Math.max(x, Math.min(words[k].s + STAY, words[k].e));
    return x;
  };
  /** Where the phrase of words [i, j) must be gone by itself: its line's end and AFTER_LINE, another part's next line. */
  const reachOf = (i: number, j: number) => {
    const ids = new Set(Array.from({ length: j - i }, (_, q) => words[i + q].lineId));
    return Math.min(Math.max(...[...ids].map(id => lineById.get(id)!.end)) + AFTER_LINE, boundAfter(words[j - 1].lineId), songEnd);
  };
  // a phrase starts as sung (LEAD before), later to give the phrase before its WHOLE and to keep it until its words are
  // sung (in that order), never more than LATE late; it follows directly when the phrase before is still there
  const asSung = ranges.map(([i]) => Math.max(0, words[i].s - LEAD));
  const starts = [...asSung];
  const direct = ranges.map(() => false);
  /** The latest phrase k may start (LATE after its first word, less its fast first lay-down). */
  const hiOf = (k: number) => {
    const s = words[ranges[k][0]].s;
    return Math.max(Math.max(0, s - LATE), s + LATE - firstLay);
  };
  /**
   * The latest a phrase may start for the phrase before's stay and still stand whole in its own room (before its part
   * bound, its line's AFTER_LINE and the latest the next phrase may start); -Infinity where its later words leave no room.
   */
  const stayCapOf = (k: number) => {
    const [i, j] = ranges[k];
    const room = Math.min(reachOf(i, j), k + 1 < ranges.length ? hiOf(k + 1) : Infinity) - WHOLE - cut - frame;
    for (let q = i + 1; q < j; q++) if (words[q].s - EARLY + Math.min(winOf(q), minimum) > room + 1e-9) return -Infinity;
    return Math.min(hiOf(k), room - Math.max(firstLay, minimum) - frame);
  };
  // phrases whose start no longer moves for the phrase before's stay, and those that did move for it
  const noStay = ranges.map(() => false);
  const byStay = ranges.map(() => false);
  const startAll = () => {
    for (let k = 1; k < ranges.length; k++) {
      const [i] = ranges[k];
      const [pi, pj] = ranges[k - 1];
      const lo = Math.max(0, words[i].s - LATE);
      const hi = hiOf(k);
      // the phrase before's WHOLE, its last cut shortened to two frames where that keeps it (as its exit does)
      const need = wholeFrom(pi, pj, starts[k - 1], direct[k - 1]) + WHOLE + minimum;
      // staying while sung comes after every phrase's own WHOLE
      const want = noStay[k] ? -Infinity : Math.min(stayOf(pi, pj) + cut, stayCapOf(k));
      const base = clamp(Math.max(asSung[k], Math.min(need, hi)), lo, hi);
      // on a frame, so the cut and the first word's lay-down each take whole frames
      const at = clamp(Math.max(base, Math.min(want, hi)), lo, hi);
      const up = Math.ceil(at * fps - 1e-9) / fps;
      const S = up > hi + 1e-9 ? Math.floor(at * fps + 1e-9) / fps : up;
      const reach = reachOf(pi, pj);
      starts[k] = S <= reach + 1e-9 ? S : asSung[k];
      byStay[k] = at > base + 1e-9;
      direct[k] = starts[k] <= reach + 1e-9;
    }
  };
  // where a phrase could no longer stand whole before the next start or its bound, the nearest push for a stay at or
  // before it (through the phrases that follow straight on) is taken back, until none is left to take back
  for (let round = 0; round <= ranges.length; round++) {
    startAll();
    let changed = false;
    for (let k = 0; k < ranges.length && !changed; k++) {
      const [i, j] = ranges[k];
      const end = Math.min(reachOf(i, j), k + 1 < ranges.length && direct[k + 1] ? starts[k + 1] : Infinity);
      if (wholeFrom(i, j, starts[k], direct[k]) + WHOLE + minimum <= end + 1e-9) continue;
      for (let m = k; m >= 1 && !changed; m--) {
        if (byStay[m] && !noStay[m]) changed = noStay[m] = true;
        if (!direct[m]) break;
      }
    }
    if (!changed) break;
  }

  // ---- hero arrivals: at most HERO_PER_SECOND a second take the key colour
  const heroTimes: number[] = [];

  // ---- each phrase laid out and timed
  const units: Unit[] = [];
  let dropped = 0;
  ranges.forEach(([i, j], index) => {
    const lay = layoutOf(i, j) ?? { rows: [Array.from({ length: j - i }, (_, q) => i + q)], size: floor };
    const S = starts[index];
    const lastLine = lineById.get(words[j - 1].lineId)!;
    const lineIds = [...new Set(Array.from({ length: j - i }, (_, q) => words[i + q].lineId))];
    const lineEnd = Math.max(...lineIds.map(id => lineById.get(id)!.end));
    const nextS = index + 1 < ranges.length ? starts[index + 1] : Infinity;
    // its end: the next phrase's start when that comes within AFTER_LINE of its line's end; else its own hold, reading
    // time and dwell, then its exit; bounded by another part's next line and the song's end
    const wantWhole = lowestWhole(i, j);
    const own =
      Math.max(lineEnd + o.hold, Math.max(wantWhole, words[j - 1].s + NATURAL) + 0.3 + 0.12 * (j - i), S + DWELL) + exitMost;
    const held = nextS <= lineEnd + AFTER_LINE + 1e-9 ? nextS : Math.min(own, lineEnd + AFTER_LINE);
    const E = Math.min(held, nextS, boundAfter(lastLine.id), songEnd);
    if (!(E > S + minimum)) {
      dropped += j - i;
      return;
    }
    // the next phrase lays down as this one goes: this one leaves by a cut
    const handover = index + 1 < ranges.length && direct[index + 1] && Math.abs(E - nextS) < 1e-9;
    // each word flat as sung, or earlier where the phrase would otherwise not stand whole for WHOLE
    const pull = E - WHOLE - (handover ? cut : EXIT_SOFT / sp);
    const flats: number[] = [];
    const wins: number[] = [];
    for (let k = i; k < j; k++) {
      if (k === i && direct[index]) {
        // after a direct handover the first word lays down fast, its letters together
        // (shortened to two frames where its whole would otherwise fall short)
        const flat = Math.max(S + 1e-3, Math.min(S + firstLay, Math.max(S + minimum, E - minimum - WHOLE), E - minimum));
        flats.push(flat);
        wins.push(flat - S);
        continue;
      }
      if (k === i) {
        // the first word lays down from the phrase's start, its window shortened (to two frames) where the phrase needs
        const quickest = S + Math.min(minimum, E - S);
        const flat = Math.max(quickest, Math.min(clamp(pull, quickest, S + winOf(i)), words[i].s + LATE, E - minimum));
        flats.push(flat);
        wins.push(flat - S);
        continue;
      }
      // as sung (flat NATURAL after it), never later than LATE after it, never before the phrase's first frames
      const natural = Math.max(Math.min(Math.max(words[k].s + NATURAL, S + winOf(k)), words[k].s + LATE), S + Math.min(minimum, E - S));
      const lowest = lowestFlat(i, k);
      let flat = clamp(pull, Math.min(lowest, natural), natural);
      flat = Math.max(flat, flats[flats.length - 1]);
      flat = Math.min(flat, E - minimum);
      const start = Math.max(S, words[k].s - EARLY, flat - winOf(k));
      flats.push(flat);
      wins.push(Math.max(1e-3, flat - start));
    }
    const W = Math.max(...flats);
    // the exit: after the phrase's WHOLE and, where it can, after its words are sung; at a handover the last word goes
    // by a cut (the words before it peeling in reading order first when there is room), else every letter in reading order
    const stay = stayOf(i, j);
    const lastCut = handover ? Math.max(minimum, Math.min(cut, E - W - WHOLE)) : 0;
    const exitLen = Math.min(
      handover ? Math.max(lastCut, Math.min(exitMost, E - Math.max(W + WHOLE, stay))) : Math.min(exitMost, Math.max(minimum, E - W - WHOLE)),
      Math.max(1e-3, E - S - minimum),
    );
    const exit = E - exitLen;

    // letters laid out in rows, centred in the box
    const size = lay.size;
    const total = size * (1 + PITCH * (lay.rows.length - 1));
    const top = box.y + (box.h - total) / 2;
    const letters: Letter[] = [];
    lay.rows.forEach((r, q) => {
      const rowText = show(r.map(k => words[k].text).join(' '));
      let x = box.x + (box.w - measure(rowText, size)) / 2;
      const y = top + q * size * PITCH;
      r.forEach((k, m) => {
        const wt = show(words[k].text);
        const ls = lettersOf(wt, x, size, measure);
        const wIndex = k - i;
        const win = wins[wIndex];
        const ld = Math.min(LETTER_LAY / sp, win);
        const step = ls.length > 1 ? (win - ld) / (ls.length - 1) : 0;
        ls.forEach((l, li) => {
          const lay0 = flats[wIndex] - win + li * step;
          const bx: Box = { x: l.x0, y, w: Math.max(1e-3, l.x1 - l.x0), h: size };
          letters.push({
            ch: l.ch,
            word: wIndex,
            row: q,
            hero: false,
            box: bx,
            sticker: {
              x: bx.x - PAD * size,
              y: y + (BASE - INK_TOP - PAD) * size,
              w: bx.w + 2 * PAD * size,
              h: (INK_TOP + (o.allCaps ? 0 : INK_DROP) + 2 * PAD) * size,
            },
            baseline: y + BASE * size,
            lay0,
            lay1: lay0 + ld,
            peel0: 0,
            peel1: 0,
            peak: 0,
          });
        });
        if (m < r.length - 1) x += measure(`${wt} `, size);
      });
    });
    // the exit: the letters peel off in reading order within exitLen; at a handover the last word's letters together in
    // the last cut, the others in reading order before it
    const lastWord = j - 1 - i;
    const cutting = handover ? letters.filter(l => l.word === lastWord || exitLen - lastCut < minimum - 1e-9) : [];
    const ordered = letters.filter(l => !cutting.includes(l));
    const span = handover ? Math.max(0, exitLen - lastCut) : exitLen;
    const pd = Math.min(LETTER_PEEL / sp, span);
    const pstep = ordered.length > 1 ? (span - pd) / (ordered.length - 1) : 0;
    ordered.forEach((l, m) => {
      l.peel0 = exit + m * pstep;
      l.peel1 = l.peel0 + pd;
    });
    for (const l of cutting) {
      l.peel0 = E - Math.min(lastCut, exitLen);
      l.peel1 = E;
    }
    // the most each letter may lift, kept off its neighbours in its row
    letters.forEach((l, m) => {
      if (o.peel === 'none' || !lifts(l.ch)) return;
      const nbs = [letters[m - 1], letters[m + 1]].filter(nb => nb && nb.row === l.row).map(nb => nb.sticker);
      l.peak = peakOf(l, nbs);
    });
    // marked words take the key colour, at most HERO_PER_SECOND arrivals a second
    for (let k = i; k < j; k++) {
      if (!words[k].hero) continue;
      const at = flats[k - i];
      // marked words that land together are one arrival
      const together = heroTimes.some(t => Math.abs(t - at) < 0.02);
      if (!together && heroTimes.filter(t => Math.abs(t - at) < 1 - 1e-9).length >= HERO_PER_SECOND) continue;
      if (!together) heroTimes.push(at);
      for (const l of letters) if (l.word === k - i) l.hero = true;
    }

    // the peel front: one letter at a time in reading order, each once its word has stood flat for WHOLE, never in the
    // phrase's first WHOLE whole, ending before the exit
    const liftList: Lift[] = [];
    if (o.peel === 'corner') {
      const { length, every } = liftTimes(sp);
      const order = letters.map((l, m) => m).filter(m => letters[m].peak > 0.1);
      const guard0 = W - length;
      const guard1 = W + WHOLE + frame;
      let t = -Infinity;
      for (let pass = 0; order.length && pass < 200; pass++) {
        let any = false;
        for (const m of order) {
          let t0 = Math.max(t, flats[letters[m].word] + WHOLE + frame);
          if (t0 > guard0 + 1e-9 && t0 < guard1) t0 = guard1;
          if (t0 + length > exit - LIFT_CLEAR) break;
          liftList.push({ letter: m, t0, t1: t0 + length });
          t = t0 + Math.max(length, every);
          any = true;
        }
        if (!any) break;
        t += LIFT_REST;
      }
    }

    // the block lies back as far as the tilt asks while its smallest letter keeps the floor
    const ox = box.x + box.w / 2;
    const oy = top + total;
    let tilt = o.tilt;
    const smallest = (deg: number) => Math.min(...letters.map(l => projectBox(l.box, { tilt: deg, ox, oy }, perspective).h));
    while (tilt > 0 && letters.length && smallest(tilt) < floor - 1e-6) tilt = Math.max(0, tilt - 1);

    units.push({
      id: `${lineIds.join('+')}-${i}`,
      index: units.length,
      lineIds,
      first: i,
      last: j - 1,
      size,
      letters,
      from: Math.min(S, ...letters.map(l => l.lay0)),
      to: E,
      whole: W,
      exit,
      flats,
      lifts: liftList,
      tilt,
      ox,
      oy,
    });
  });
  return { units, words, o, region, fps, floor, perspective, dropped };
};

// ---------------------------------------------------------------------------------------------------------------
// What shows at a moment

/** A letter as drawn at a moment: its fold (null when flat), how strongly its flap shows, and what is lifting it. */
export type LetterPose = { fold: Fold | null; flap: number; kind: 'flat' | 'lay' | 'peel' | 'lift'; lift: number };

/** How a letter of a phrase is drawn at song time t, or null when nothing of it shows. */
export const letterAt = (p: StylePlan, u: Unit, m: number, t: number): LetterPose | null => {
  const l = u.letters[m];
  if (t < l.lay0 - 1e-9 || t >= u.to - 1e-9 || t >= l.peel1 - 1e-9) return null;
  const layP = t < l.lay1 ? LAY_IN * (1 - ease((t - l.lay0) / Math.max(1e-6, l.lay1 - l.lay0))) : 0;
  const peelP = t >= l.peel0 ? ease((t - l.peel0) / Math.max(1e-6, l.peel1 - l.peel0)) : 0;
  const sweep = Math.max(layP, peelP);
  if (sweep >= 1 - 1e-9) return null;
  if (sweep > 1e-9) return { fold: sweepFold(l.sticker, sweep), flap: sweep < 0.7 ? 1 : clamp((1 - sweep) / 0.3), kind: peelP > layP ? 'peel' : 'lay', lift: sweep };
  for (const lf of u.lifts) {
    if (lf.letter !== m || t < lf.t0 || t >= lf.t1) continue;
    const up = liftProfile(t - lf.t0, p.o.speed);
    if (up <= 0) break;
    return { fold: cornerFold(l.sticker, l.peak * up), flap: 1, kind: 'lift', lift: up };
  }
  return { fold: null, flap: 0, kind: 'flat', lift: 0 };
};

/** The phrases that draw something at song time t (one at a time: each is gone before the next lays down). */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from - 1e-9 && t < u.to - 1e-9);

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows (laying down, flat, lifted or peeling
 * off), the box of its own room as drawn with the block's tilt; [] when none.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const out: TextBox[] = [];
  for (const u of unitsAt(p, t))
    u.letters.forEach((l, m) => {
      if (!letterAt(p, u, m, t)) return;
      out.push({ ...projectBox(l.box, u, p.perspective), text: l.ch });
    });
  return out;
};

export type { Measure };
