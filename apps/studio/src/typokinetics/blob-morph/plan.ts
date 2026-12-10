// blob-morph's plan: which words show together (a unit: a word, or two or three when the song is fast), where their
// letters and blobs sit (one chunky centred row, or up to three stacked rows when the words are many or long), when the
// blobs swell, when the word comes up through them as one blobby lump and relaxes into sharp letters, when it is sharp,
// when it melts back into blobs, and where those blobs travel to grow the next unit. Pure, with no JSX, so it is tested
// in node with a stand-in measure; index.tsx draws the frame.
//
// How a frame looks is two numbers a letter and one for the whole picture. A letter never moves off its rest place and
// never changes size: what changes is its form (0 to 1, how opaque it is drawn under the goo; under strong goo a faint
// letter is a small soft core, a full one the letter's blobby silhouette) and a slow small wobble. The goo's strength at
// the frame (gooAt, 0 to 1) blurs everything drawn by gooAt × SIGMA × the size and cuts the blur at a hard alpha edge, so
// near shapes fuse like drops of goo. A word is readable only while the goo is at or under G_READ, every letter is formed
// (form ≥ FORMED) at full size and its place within PLACE of its rest place.
//
// The timing, in numbers (a unit's entrance runs from `a` to `whole`; k is how far through it is, 0 to 1):
// - 0 ≤ k < 0.25: only blobs: they swell from nothing at the word's places (or travel there from the unit before's
//   blobs, a handover) under goo that is full by k = 0.12. No letter is drawn yet.
// - 0.25 ≤ k < 0.5: the letters come up through the blobs at their own places (form from 0 to 1) under full goo: the
//   word is one soft blobby lump of its own shape. The blobs shrink away by k = 0.7.
// - 0.4 ≤ k < 1: the goo relaxes evenly (1 to G_READ at k = 0.85, none at 0.95): the blobby word's edges go sharp; it
//   is readable from READ_K = 0.85. The letters-under-goo stage is three quarters of the entrance.
// - the unit holds sharp from `whole` to `end`, with a slow small wobble (WOBBLE_*), the goo at none. Its sharp time
//   comes first: the morph takes what is left of the unit's slot after its reading time (0.3 s and 0.12 s a word), never
//   under MIN_MORPH.
// - handover: at the next unit's `a` this unit melts in place: the goo rises over the sharp word (a blobby word again)
//   and its letters fade into the next unit's blobs, which swell at this word's blob places and slide to the next word's.
//   The old letters are gone by SHRINK (0.4) of the next entrance, as the new letters come up.
// - melt (no next unit soon): the goo rises over the word, its letters fade into its own blobs over the first half of
//   EXIT, and the blobs shrink away by its end.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FACES, isHex, MORPH_MAX, MORPH_MIN, type Options } from './options.ts';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) && v >= a && v <= b ? v : fallback);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** A unit's first letter is drawn no more than this before its first word is sung, nor more than this after. */
export const LATE = 0.2;
/** A unit is formed this long after its first word is sung, where the song leaves room. */
export const DONE = 0.1;
/** A unit is whole (sharp and formed) at least this long where the song allows. */
export const WHOLE = 0.25;
/** A unit's reading time: READ and PER_READ a word. Its sharp time comes before its morph wherever the slot allows. */
export const READ = 0.3;
export const PER_READ = 0.12;
/** The shortest morph the plan gives a unit for its reading time (shorter only where the song leaves no room). */
export const MIN_MORPH = 0.1;
/** A unit never takes a word sung this long or more after the word before it. */
export const MAX_GAP = 0.5;
/** No word is drawn more than this long before it is sung. */
export const MAX_EARLY = 0.4;
/** The most words a unit takes (more than 3 only when no split gives each unit its whole time). */
export const MAX_WORDS = 6;
/** A unit stays this long after its line is sung, unless the next unit comes first. */
export const HOLD = 0.3;
/** A unit with no next one soon melts away over this long. */
export const EXIT = 0.5;
/** A unit's blobs may start this long before its first word is sung, at the most. */
export const EARLIEST = 0.45;
/** A morph this long is long enough to be seen; the plan keeps one this long where the song has room. */
export const SEEN = 0.3;
/** A gap to the next unit under this long is bridged: the unit holds and hands its blobs over in one pass. */
export const BRIDGE = 0.7;
/**
 * What a second of drift costs the search: a word readable more than 0.05 s before it is sung, or its first letter
 * after it is sung. Dear, so a run of fast lines joins words into units rather than drifting early and then late.
 */
const DRIFT = 30;
/** The share of an entrance with blobs only: the first letter is drawn here. */
export const BLOBS_ONLY = 0.25;
/** The letters' form rises from 0 at BLOBS_ONLY to 1 over this share of the entrance. */
const FORM_SPAN = 0.25;
/**
 * The goo is full by GOO_RISE of an entrance, relaxes evenly from GOO_FALL_FROM to G_READ at GOO_READ (the blobby word's
 * edges sharpening one step a frame, through the strengths where it is a lump of its own shape), then to none by 0.95.
 */
const GOO_RISE = 0.12;
const GOO_FALL_FROM = 0.4;
const GOO_READ = 0.85;
/** A letter counts as formed at this form (it is drawn at 97 % or more of its full opacity, at its full size). */
export const FORMED = 0.97;
/** A letter is at its rest place within this much of the size (its wobble included). */
export const PLACE = 0.03;
/** The share of a handover's entrance (the next unit's) by which the old letters are gone. */
export const SHRINK = 0.4;
/**
 * The goo's blur at full strength, as a share of the size: 0.12 em fuses the letters of a word and closes every
 * counter, so the word is a soft lump of its own shape.
 */
export const SIGMA = 0.12;
/**
 * The most goo under which a word counts as readable: 0.15 × 0.12 = 0.018 em of blur. The blur closes a gap of width c
 * once it passes about c / 1.7 (the gap's middle then rises over the alpha edge at 0.4) and eats a stroke of width w
 * only past about w; the bubbly faces' tightest gaps (between letters, inside an e) are about 0.06 em and their
 * strokes about 0.14 em, so at 0.018 em every gap is held at twice the margin and the corners round by under 2 % of
 * the size. The layout is held too: a readable word's letters are at full size and within PLACE of their rest places.
 */
export const G_READ = 0.15;
/** The goo of an entrance at progress k (0 to 1). */
export const entranceGoo = (k: number) => {
  const fall =
    k < GOO_FALL_FROM ? 1 : k < GOO_READ ? 1 - ((1 - G_READ) * (k - GOO_FALL_FROM)) / (GOO_READ - GOO_FALL_FROM) : G_READ * (1 - smooth((k - GOO_READ) / (0.95 - GOO_READ)));
  return Math.min(smooth(k / GOO_RISE), fall);
};
/** A letter's form in an entrance at progress k. */
export const entranceForm = (k: number) => smooth((k - BLOBS_ONLY) / FORM_SPAN);
/** The share of an entrance by which the word is readable (the goo at or under G_READ, every letter formed). */
export const READ_K = (() => {
  let lo = GOO_FALL_FROM;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (entranceGoo(m) <= G_READ) hi = m;
    else lo = m;
  }
  return Math.ceil(hi * 1e4) / 1e4;
})();
/**
 * The wobble: a turn of at most WOBBLE_TURN degrees and a lift of at most WOBBLE_LIFT of the size, about once a second,
 * each letter on its own phase, so a held word's baseline ripples. At the demo's size (283 px) the lift is ±5 px; in a
 * 300 × 200 region (56 px) ±1 px. It stays inside PLACE.
 */
export const WOBBLE_TURN = 1.5;
export const WOBBLE_LIFT = 0.018;
export const WOBBLE_HZ = 1.1;
/** The words' size, as a share of the region's shorter side, before a long word or the region makes them smaller. */
export const SIZE = 0.28;
/** The smallest a word may be drawn, as a share of the region's shorter side (where the region has room). */
export const FLOOR_SIZE = 0.045;
/** Two units in a row differ in size by at most this factor, unless one is a lone short word. */
export const JUMP = 1.25;
/** A lone word that holds this long stands this much bigger. */
export const LONE_HOLD = 0.8;
export const LONE_BIG = 1.2;
/** The most blobs a unit has; a word gets one blob for every three letters or fewer. */
export const MAX_BLOBS = 6;
const GROUP = 3;
const SHORT_WORD = 6;
/** Rows sit this many times the size apart. */
const PITCH = 1.08;


/** The options as the plan trusts them: wrong kinds, unknown faces and a morph out of range give the defaults. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    face: (FACES as readonly string[]).includes(o.face) ? o.face : DEFAULTS.face,
    colour: isHex(o.colour) ? o.colour.trim() : DEFAULTS.colour,
    morph: within(o.morph, MORPH_MIN, MORPH_MAX, DEFAULTS.morph),
  };
};

const bareWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs. */
export const graphemes = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(g => g.segment) : [...s]);

/** One sung word in the song's order (its text as the lyric has it: its own case, its punctuation). */
export type Word = { text: string; start: number; end: number; lineIx: number; lineId: string; lineStart: number; lastOfLine: boolean; lineEnd: number };

/** A line's words with their times: its own when they match its text, else spread evenly over the line. */
const timedWords = (line: LyricLine, tokens: string[]): { start: number; end: number }[] => {
  const n = tokens.length;
  const start0 = Number.isFinite(line.start) ? line.start : 0;
  const end = Math.max(Number.isFinite(line.end) ? line.end : start0, start0 + 0.4);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - start0) / n;
  let at = start0;
  return tokens.map((_, i) => {
    const start = Math.max(at, usable ? own[i].start : start0 + i * step);
    const stop = Math.max(start, usable ? own[i].end : start0 + (i + 1) * step);
    at = start;
    return { start, end: stop };
  });
};

/** The song's words in sung order, each with its line. A line with no text is left out. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const shown = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => typeof l.text === 'string' && l.text.trim())
    .sort((a, b) => a.l.start - b.l.start || a.i - b.i)
    .map(({ l }) => l);
  const words: (Word & { order: number })[] = [];
  shown.forEach((line, lineIx) => {
    const tokens = line.text.split(/\s+/).filter(Boolean);
    const times = timedWords(line, tokens);
    const lineEnd = Math.max(Number.isFinite(line.end) ? line.end : 0, times[times.length - 1].end);
    tokens.forEach((text, k) =>
      words.push({
        text,
        start: Math.max(0, times[k].start),
        end: Math.max(0, times[k].end),
        lineIx,
        lineId: line.id,
        lineStart: Math.max(0, times[0].start),
        lastOfLine: k === tokens.length - 1,
        lineEnd,
        order: words.length,
      }),
    );
  });
  // overlapping lines: every word keeps its place in the order it is sung
  return words.sort((a, b) => a.start - b.start || a.order - b.order);
};

/**
 * What shows at once and when. The entrance runs from `a` (blobs only until `from`, the first frame a letter is drawn)
 * to `whole`; the unit is sharp until `end`, then melts until `to` (into the next unit's blobs when `out` is 'hand').
 */
export type Timed = { id: string; lineId: string; words: Word[]; a: number; from: number; whole: number; end: number; to: number; out: 'hand' | 'melt'; fromPrev: boolean };

/**
 * The units and their times, from the lines alone (no measure, no region). One search over the whole song (so it looks
 * ahead) picks where each unit's entrance starts (on a grid of 1/60 s) and which words it takes:
 * - a unit's first letter is drawn within 0.2 s of its first word, either way, and no earlier than 0.4 s before its
 *   last word; it is readable by 0.2 s after its first word on every frame grid (by a frame before, analytically); its
 *   morph is never longer than the `morph` option;
 * - each unit is whole (formed and sharp) for 0.25 s or more where it can be, and its reading time (READ and PER_READ a
 *   word) comes before its morph: the morph takes what the slot leaves, never under MIN_MORPH where the bounds allow, and
 *   is long enough to be seen (0.3 s, or the option if shorter) where the song has room;
 * - a unit never takes a word sung 0.5 s or more after the one before; a line break is the preferred boundary, and a
 *   unit crosses one only where the unit stopped at the break could not be whole.
 * A handover's melt starts as the next unit's entrance starts (the old letters shrink into its blobs); with no next
 * unit soon (its natural start more than BRIDGE after this unit's reading time) the unit melts away over EXIT.
 *
 * `manifest.lyrics` (every line of the song) bounds the units: a unit is gone, its melt included, LATE and a frame before
 * the next line of another part starts (its melt shortened first, then its hold), and a unit after another part's line
 * draws nothing, not even a blob, more than LATE before its first word.
 */
export const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const w = wordsOf(lines);
  const n = w.length;
  if (!n) return [];
  const frame = 1 / fps;
  const duration = manifest.audio?.duration;
  const songEnd = Number.isFinite(duration) ? (duration as number) - frame : Infinity;
  const sameLine = (a: number, b: number) => w[a].lineIx === w[b].lineIx;
  // the lines of other parts of the score: a unit is gone before the next one after its line can arrive
  const own = new Set(lines.map(l => l.id));
  const foreign = (manifest.lyrics ?? [])
    .filter(l => !own.has(l.id) && typeof l.text === 'string' && l.text.trim())
    .map(l => l.words?.find(x => x.text.trim())?.start ?? l.start)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const foreignAfter = (j: number) => foreign.find(t => t > w[j].lineStart + 1e-6) ?? Infinity;
  const limitOf = (j: number) => Math.min(songEnd, foreignAfter(j) - LATE - frame);
  const s = (i: number) => w[i].start;

  // the grid of entrance starts of a unit that starts with word i: from EARLIEST before its word (never before 0 s,
  // never more than LATE before it after another part's line) to the latest that can still be read in time
  const G = 60;
  const afterForeign = (i: number) => foreign.some(t => t > (i ? s(i - 1) : -Infinity) + 1e-6 && t <= s(i) + 1e-6);
  const aLo = w.map((_, i) => Math.max(0, s(i) - EARLIEST, afterForeign(i) ? s(i) - LATE : -Infinity));
  // readable no later than LATE after its word on every frame grid: by a frame before it
  const aHi = w.map((_, i) => s(i) + LATE - frame - READ_K * 2 * frame);
  const Q = w.map((_, i) => Math.max(0, Math.floor((aHi[i] - aLo[i]) * G + 1e-9) + 1));
  const aOf = (i: number, q: number) => aLo[i] + q / G;

  /** The entrance of words i..j started at `a` and whole until `e`: its length, or null when no length keeps the bounds. */
  const entranceOf = (i: number, j: number, a: number, e: number): number | null => {
    const lo = Math.max(2 * frame, (s(i) - LATE - a) / BLOBS_ONLY, (s(j) - MAX_EARLY - a) / BLOBS_ONLY);
    const hi = Math.min(o.morph, (s(i) + LATE - frame - a) / READ_K);
    if (lo > hi + 1e-9) return null;
    // formed DONE after the first word is sung, or with a morph long enough to be seen when that is sooner
    let E = Math.max(s(i) + DONE - a, Math.min(o.morph, SEEN));
    // the reading time first: the morph takes what the slot leaves after it, down to MIN_MORPH; then the 0.25 s
    E = Math.min(E, hi, Math.max(e - a - readOf(i, j), MIN_MORPH), e - a - WHOLE);
    E = Math.max(E, lo);
    return a + E < e - 1e-9 ? E : null;
  };
  /** A unit's reading time. */
  const readOf = (i: number, j: number) => READ + PER_READ * (j - i + 1);
  /** When a unit of words i..j would stop being whole with no next unit: after its line is sung and it has been read. */
  const naturalOf = (i: number, j: number) => {
    const last = w[j];
    const read = last.lastOfLine ? 1 : readOf(i, j);
    return Math.max((last.lastOfLine ? Math.max(last.end, last.lineEnd) : last.end) + HOLD, last.start + DONE + read);
  };
  /**
   * About how long a unit of words i..j can be whole when every unit keeps to its own words' times: from its words
   * (its last no more than 0.4 s ahead) to the next unit's word, less the shortest entrance.
   */
  const bestWhole = (i: number, j: number) => {
    const formed = Math.max(s(i) - 0.05, s(j) - MAX_EARLY + 0.05);
    const until = j + 1 < n ? Math.min(s(j + 1), naturalOf(i, j) + BRIDGE) : naturalOf(i, j);
    return until - formed - READ_K * 2 * frame;
  };
  /** Words m.. of a line can make a unit that can be whole, at best. */
  const standsFrom = (m: number) => {
    for (let j = m; j < n && j - m < MAX_WORDS && sameLine(j, m) && (j === m || s(j) - s(j - 1) < MAX_GAP); j++) if (bestWhole(m, j) >= WHOLE + 0.05) return true;
    return false;
  };
  const unitCost = (i: number, j: number, a: number, E: number, e: number, crossCost: number) => {
    const k = j - i + 1;
    const W = e - (a + E);
    const target = readOf(i, j);
    return (
      (W < WHOLE - 1e-9 ? 5 + 20 * (WHOLE - W) : 0) +
      // the reading time comes before the morph: each second short of it costs more than a second of morph
      3 * Math.max(0, target - W) +
      0.4 * Math.max(0, Math.min(W, target + 0.6) - target) +
      1.2 * Math.max(0, Math.min(o.morph, SEEN) - E) +
      // a morph under MIN_MORPH is hardly seen: dear
      12 * Math.max(0, Math.min(o.morph, MIN_MORPH) - E) +
      crossCost +
      (k > 3 ? 1.5 * (k - 3) : 0) +
      0.02 * (k - 1) +
      // readable as the word is sung: late costs, and so does early (the word would show before its time)
      1.5 * Math.max(0, a + READ_K * E - (s(i) + DONE)) +
      // a first letter after the word is sung: lateness that could build up down a run, so it costs most
      DRIFT * Math.max(0, a + BLOBS_ONLY * E - s(i)) +
      DRIFT * Math.max(0, s(i) - 0.05 - (a + READ_K * E))
    );
  };

  type Choice = { j: number; hand: boolean; q2: number; e: number; exit: number };
  const cost: number[][] = w.map((_, i) => new Array(Q[i]).fill(Infinity));
  const choice: (Choice | null)[][] = w.map((_, i) => new Array(Q[i]).fill(null));
  // the cheapest start at or after a grid index, for a unit free to start any time after the one before has melted
  const suffix: { c: number; q: number }[][] = w.map(() => []);
  const freeFrom = (i: number, at: number): { c: number; q: number } => {
    if (i >= n) return { c: 0, q: 0 };
    const q = Math.max(0, Math.ceil((at - aLo[i]) * G - 1e-9));
    return q < Q[i] ? suffix[i][q] : { c: Infinity, q: -1 };
  };
  for (let i = n - 1; i >= 0; i--) {
    for (let q = 0; q < Q[i]; q++) {
      const a = aOf(i, q);
      let best = Infinity;
      let pick: Choice | null = null;
      for (let j = i; j < n && j - i < MAX_WORDS && (j === i || s(j) - s(j - 1) < MAX_GAP); j++) {
        if (j - i === MAX_WORDS - 1 && !sameLine(i, j)) break;
        // crossing a line break: dearer where the unit stopped at the break could be whole and the rest could stand;
        // and a unit that crosses ends at a line's end
        let crossCost = 0;
        for (let m = i + 1; m <= j; m++) if (!sameLine(m - 1, m)) crossCost += 0.8 + (bestWhole(i, m - 1) >= WHOLE + 0.05 && standsFrom(m) ? 2 : 0);
        if (crossCost && j + 1 < n && sameLine(j, j + 1)) crossCost += 50;
        const natural = naturalOf(i, j);
        const limit = limitOf(j);
        const next = j + 1 < n;
        const hand = next && !(foreignAfter(j) < s(j + 1)) && Math.max(aLo[j + 1], s(j + 1) + DONE - o.morph) <= natural + BRIDGE;
        let handed = false;
        if (hand) {
          for (let q2 = 0; q2 < Q[j + 1]; q2++) {
            const e = aOf(j + 1, q2);
            if (e > natural + BRIDGE && q2 > 0) break;
            if (e > limit - 2 * frame) break;
            if (e <= a) continue;
            const E = entranceOf(i, j, a, e);
            if (E === null || !Number.isFinite(cost[j + 1][q2])) continue;
            handed = true;
            const c = unitCost(i, j, a, E, e, crossCost) + cost[j + 1][q2];
            if (c < best) ((best = c), (pick = { j, hand: true, q2, e, exit: 0 }));
          }
        }
        if (!handed) {
          // melt: shortened, then the hold too, to be gone by the bound (the bound wins over the whole time)
          let e = natural;
          let exit = EXIT;
          if (e + exit > limit) {
            exit = Math.max(2 * frame, Math.min(EXIT, limit - e));
            if (e + exit > limit) e = Math.max(a + 3 * frame, limit - exit);
          }
          const E = entranceOf(i, j, a, e) ?? (e - a > 2 * frame ? Math.min(2 * frame, (e - a) / 2) : null);
          if (E === null) continue;
          const after = freeFrom(j + 1, e + exit);
          const c = unitCost(i, j, a, E, e, crossCost) + after.c + (entranceOf(i, j, a, e) === null ? 100 : 0);
          if (c < best) ((best = c), (pick = { j, hand: false, q2: after.q, e, exit }));
        }
      }
      cost[i][q] = best;
      choice[i][q] = pick;
    }
    suffix[i] = new Array(Q[i]);
    for (let q = Q[i] - 1; q >= 0; q--) {
      const here = { c: cost[i][q], q };
      suffix[i][q] = q + 1 < Q[i] && suffix[i][q + 1].c < here.c ? suffix[i][q + 1] : here;
    }
  }

  type Draft = { i: number; j: number; a: number; E: number; e: number; exit: number; hand: boolean };
  const drafts: Draft[] = [];
  let i = 0;
  let q = freeFrom(0, 0).q;
  while (i < n) {
    const c = q >= 0 && q < Q[i] ? choice[i][q] : null;
    if (!c) {
      // no start keeps every bound (words piled on one moment): the word shows briefly at its time, and the next starts after
      const a = Math.max(aLo[i], s(i) - 0.1);
      const e = Math.max(a + 4 * frame, Math.min(naturalOf(i, i), i + 1 < n ? s(i + 1) : Infinity));
      drafts.push({ i, j: i, a, E: 2 * frame, e, exit: 2 * frame, hand: false });
      i++;
      q = i < n ? freeFrom(i, e + 2 * frame).q : 0;
      continue;
    }
    const a = aOf(i, q);
    const E = entranceOf(i, c.j, a, c.e) ?? Math.min(2 * frame, (c.e - a) / 2);
    drafts.push({ i, j: c.j, a, E, e: c.e, exit: c.exit, hand: c.hand });
    i = c.j + 1;
    q = c.q2;
  }
  const units: Timed[] = drafts.map(d => {
    const words = w.slice(d.i, d.j + 1);
    return {
      id: `${words[0].lineId}:${d.i}`,
      lineId: words[0].lineId,
      words,
      a: d.a,
      from: d.a + BLOBS_ONLY * d.E,
      whole: d.a + d.E,
      end: d.e,
      to: d.e + d.exit,
      out: d.hand ? 'hand' : 'melt',
      fromPrev: false,
    };
  });
  units.forEach((u, k) => {
    const next = units[k + 1];
    // a handover's melt is the first part of the next unit's entrance: one pass
    if (u.out === 'hand' && next) {
      u.to = Math.min(u.end + SHRINK * (next.whole - next.a), limitOf(drafts[k].j));
      next.fromPrev = true;
    }
    u.to = Math.min(u.to, songEnd);
    u.end = Math.min(u.end, u.to);
  });
  return units.filter(u => u.to - u.from >= frame);
};

/** One letter of a unit, placed in frame pixels (its top-left at rest), and the blob it grows out of and melts into. */
export type Letter = { ch: string; x: number; y: number; w: number; word: number; group: number; phase: number };
/** A blob of a unit: where it sits among its letters (its home) and its full radius. */
export type Blob = { x: number; y: number; r: number };
/** A blob's path in an entrance: from `x0, y0` (a blob of the unit before, or its own home) to its home `x1, y1`. */
export type Track = { x0: number; y0: number; x1: number; y1: number; r: number };
/** A row of a unit's text as laid out: its text and its top-left and width in frame pixels. */
export type Row = { text: string; x: number; y: number; w: number };
export type Unit = Timed & {
  size: number;
  rows: Row[];
  letters: Letter[];
  blobs: Blob[];
  tracks: Track[];
  /** For each blob, the track of the next unit it melts into (a handover). */
  outTrack: number[];
  block: { x: number; y: number; w: number; h: number };
};
export type StylePlan = { units: Unit[]; options: Options; region: Region; box: { x: number; y: number; width: number; height: number }; fps: number };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => {
  const short = Math.min(region.width, region.height);
  return Math.min(short * SIZE * 0.3, region.width / 8, region.height / 8);
};

/** The cuts of `widths` into `rows` rows in order whose widest row is narrowest: the end index of each row. */
const balance = (widths: number[], space: number, rows: number): number[] => {
  const n = widths.length;
  const span = (i: number, j: number) => widths.slice(i, j).reduce((a, b) => a + b, 0) + space * (j - i - 1);
  const best: number[][] = Array.from({ length: rows + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: rows + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= rows; k++)
    for (let j = k; j <= n; j++)
      for (let i = k - 1; i < j; i++) {
        const v = Math.max(best[k - 1][i], span(i, j));
        if (v < best[k][j]) {
          best[k][j] = v;
          cut[k][j] = i;
        }
      }
  const ends: number[] = [];
  for (let k = rows, j = n; k > 0; k--) {
    ends.unshift(j);
    j = cut[k][j];
  }
  return ends;
};

/** A piece of a unit's text set as one: a word, or a piece of a word too long to fit at the floor. */
type Piece = { text: string; word: number; joinNext: boolean };

/** A unit's pieces in the fewest rows (one or two where it can) that keep them near the biggest size the box allows. */
const rowsFor = (pieces: Piece[], box: { width: number; height: number }, cap: number, measure: Measure) => {
  const U = 100;
  const widths = pieces.map(t => measure(t.text, U) / U);
  const space = measure(' ', U) / U || 0.28;
  const tries: { size: number; ends: number[] }[] = [];
  for (let r = 1; r <= Math.min(pieces.length, 8); r++) {
    const ends = balance(widths, space, r);
    // a piece of a broken word starts a row of its own
    if (pieces.some((p, i) => p.joinNext && ends.indexOf(i + 1) < 0) && r < pieces.length) continue;
    let widest = 0;
    let s = 0;
    for (const e of ends) {
      widest = Math.max(widest, widths.slice(s, e).reduce((a, b) => a + b, 0) + space * (e - s - 1));
      s = e;
    }
    tries.push({ size: Math.min(cap, box.width / Math.max(1e-6, widest), box.height / ((r - 1) * PITCH + 1)), ends });
  }
  if (!tries.length) {
    const ends = pieces.map((_, i) => i + 1);
    const widest = Math.max(...widths);
    tries.push({ size: Math.min(cap, box.width / Math.max(1e-6, widest), box.height / ((pieces.length - 1) * PITCH + 1)), ends });
  }
  const most = Math.max(...tries.map(t => t.size));
  return tries.find(t => t.size >= 0.9 * most) ?? tries[0];
};

/** The pieces of a unit's words: a word wider than the box at the floor is cut into pieces that fit, each on a row. */
const piecesOf = (texts: string[], width: number, floor: number, measure: Measure): Piece[] =>
  texts.flatMap((text, word) => {
    if (measure(text, floor) <= width) return [{ text, word, joinNext: false }];
    const out: Piece[] = [];
    let cur = '';
    for (const ch of graphemes(text)) {
      if (cur && measure(cur + ch, floor) > width) {
        out.push({ text: cur, word, joinNext: true });
        cur = '';
      }
      cur += ch;
    }
    out.push({ text: cur, word, joinNext: false });
    return out;
  });

/**
 * The units of `timeline`, each laid out: its words in the fewest centred rows that keep them within 0.9 of the biggest
 * size the box allows (one to three rows on the demo; more only for many long words in a narrow region),
 * sized from the region, its letters in groups of up to three a word, each group with a blob. A lone word that holds long
 * stands bigger; two units in a row differ by at most JUMP unless one is a lone short word; no word is drawn under
 * FLOOR_SIZE of the region's shorter side where the region has room (a word too long for it is broken into rows). A line
 * with no text is left out; word times are not needed. An option of the wrong kind falls back to its default. Letters
 * are measured one by one, as they are drawn.
 */
export const plan = ({ lines, region, options, manifest, fps, measure: measureText }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  // each letter is drawn on its own, so a text is as wide as its letters drawn one by one (a face's joined or
  // alternate letters in a whole word would put the single letters in the wrong places)
  const measure: Measure = (text, size) => graphemes(text).reduce((a, g) => a + measureText(g, size), 0);
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const timed = timeline(lines, o, manifest, fps);
  const base = SIZE * short;
  const floor = FLOOR_SIZE * short;
  const piecesFor = (u: Timed) =>
    piecesOf(
      u.words.map(x => x.text),
      box.width,
      floor,
      measure,
    );
  const loneShort = (u: Timed) => u.words.length === 1 && graphemes(u.words[0].text).length <= SHORT_WORD;
  const laid = timed.map(u => rowsFor(piecesFor(u), box, base * (u.words.length === 1 && u.end - u.whole >= LONE_HOLD ? LONE_BIG : 1), measure));
  const sizes = laid.map(l => l.size);
  // no jump of more than JUMP between two units in a row, unless one is a lone short word: the bigger one gives way
  for (let pass = 0; pass < 4; pass++)
    for (let k = 1; k < sizes.length; k++) {
      if (loneShort(timed[k]) || loneShort(timed[k - 1]) || timed[k].a - timed[k - 1].to > 1) continue;
      if (sizes[k] > JUMP * sizes[k - 1]) sizes[k] = JUMP * sizes[k - 1];
      else if (sizes[k - 1] > JUMP * sizes[k]) sizes[k - 1] = JUMP * sizes[k];
    }
  const units = timed.map((u, k): Omit<Unit, 'tracks' | 'outTrack'> => {
    const pieces = piecesFor(u);
    // the floor where the region has room for it; a size the jump rule lowered never goes under it
    const size = Math.max(sizes[k], Math.min(floor, laid[k].size));
    const ends = laid[k].ends;
    const rows: { text: string; pieces: Piece[] }[] = [];
    let s = 0;
    for (const e of ends) {
      const ps = pieces.slice(s, e);
      rows.push({ text: ps.map(p => p.text).join(' '), pieces: ps });
      s = e;
    }
    const h = (rows.length - 1) * size * PITCH + size;
    const top = box.y + (box.height - h) / 2;
    const letters: Letter[] = [];
    let blockL = Infinity;
    let blockR = -Infinity;
    const placed: Row[] = [];
    const seed = hash(u.id);
    rows.forEach((row, r) => {
      const rw = measure(row.text, size);
      const x0 = box.x + (box.width - rw) / 2;
      placed.push({ text: row.text, x: x0, y: top + r * size * PITCH, w: rw });
      blockL = Math.min(blockL, x0);
      blockR = Math.max(blockR, x0 + rw);
      let prefix = '';
      row.pieces.forEach((piece, q) => {
        if (q) prefix += ' ';
        for (const ch of graphemes(piece.text)) {
          const x = measure(prefix, size);
          prefix += ch;
          if (!ch.trim()) continue;
          letters.push({ ch, x: x0 + x, y: top + r * size * PITCH, w: Math.max(0, measure(prefix, size) - x), word: piece.word, group: 0, phase: ((seed + letters.length * 2654435761) >>> 0) / 4294967296 });
        }
      });
    });
    const blobs = groupLetters(letters, size);
    const block = { x: blockL, y: top, w: Math.max(0, blockR - blockL), h };
    return { ...u, size, rows: placed, letters, blobs, block };
  });
  // a unit's blobs come from the blobs of the unit before when it hands over, else they swell where they are
  const out: Unit[] = units.map(u => ({ ...u, tracks: u.blobs.map(b => ({ x0: b.x, y0: b.y, x1: b.x, y1: b.y, r: b.r })), outTrack: u.blobs.map(() => 0) }));
  out.forEach((u, k) => {
    const prev = out[k - 1];
    if (!u.fromPrev || !prev) return;
    const ko = prev.blobs.length;
    const kn = u.blobs.length;
    u.tracks = u.blobs.map((b, j) => {
      const src = prev.blobs[kn > 1 ? Math.round((j * (ko - 1)) / (kn - 1)) : Math.round((ko - 1) / 2)];
      return { x0: src.x, y0: src.y, x1: b.x, y1: b.y, r: b.r };
    });
    prev.outTrack = prev.blobs.map((_, i) => (ko > 1 ? Math.round((i * (kn - 1)) / (ko - 1)) : Math.round((kn - 1) / 2)));
  });
  return { units: out, options: o, region, box, fps };
};

/**
 * The letters in groups (a word's letters three at a time, fewer groups when there would be more than MAX_BLOBS), each
 * group's index written on its letters; gives each group's blob: in the middle of its letters, as big as the letters'
 * body (a third to two fifths of the size across).
 */
const groupLetters = (letters: Letter[], size: number): Blob[] => {
  const words = new Map<string, Letter[]>();
  for (const l of letters) {
    // a word broken over two rows makes groups on each row
    const key = `${l.word}:${Math.round(l.y)}`;
    words.set(key, [...(words.get(key) ?? []), l]);
  }
  let per = GROUP;
  const count = (g: number) => [...words.values()].reduce((a, ls) => a + Math.ceil(ls.length / g), 0);
  while (count(per) > MAX_BLOBS && per < 64) per++;
  const blobs: Blob[] = [];
  for (const ls of words.values()) {
    const groups = Math.ceil(ls.length / per);
    const each = Math.ceil(ls.length / groups);
    for (let g = 0; g < groups; g++) {
      const own = ls.slice(g * each, (g + 1) * each);
      if (!own.length) continue;
      const x0 = Math.min(...own.map(l => l.x));
      const x1 = Math.max(...own.map(l => l.x + l.w));
      const ix = blobs.length;
      for (const l of own) l.group = ix;
      blobs.push({ x: (x0 + x1) / 2, y: own[0].y + size * 0.55, r: clamp(0.36 * (x1 - x0), 0.24 * size, 0.42 * size) });
    }
  }
  return blobs;
};

/** How far through its entrance a unit is at t (0 to 1), or null outside it. */
export const entranceAt = (u: Timed, t: number): number | null => (t >= u.a && t < u.whole && u.whole > u.a ? (t - u.a) / (u.whole - u.a) : null);
/** How far through its melt a unit is at t (0 to 1), or null outside it. */
export const exitAt = (u: Timed, t: number): number | null => (t >= u.end && t < u.to && u.to > u.end ? (t - u.end) / (u.to - u.end) : null);

/** The goo of one unit at t: rising as its blobs swell, falling to none as its letters form, rising again as it melts. */
export const unitGoo = (u: Timed, t: number): number => {
  if (t < u.a || t >= u.to) return 0;
  const k = entranceAt(u, t);
  const v = exitAt(u, t);
  let g = 0;
  if (k !== null) g = Math.max(g, entranceGoo(k));
  // a melt: the goo rises over the sharp word first (a handover's within its first frames, as the next unit's rises too)
  if (v !== null) g = Math.max(g, smooth(v / (u.out === 'hand' ? 0.4 : 0.3)));
  return g;
};

/** The units drawn at t (blobs or letters): from the start of their entrance until they are gone. */
export const drawnAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.a && t < u.to);

/** The goo's strength at song time t, 0 (none: the letters are sharp) to 1 (full: every shape is a round blob). */
export const gooAt = (p: StylePlan, t: number): number => drawnAt(p, t).reduce((g, u) => Math.max(g, unitGoo(u, t)), 0);

/** The goo's blur at t, in px: its strength × SIGMA × the size of the unit that has the most. */
export const blurAt = (p: StylePlan, t: number): number => drawnAt(p, t).reduce((b, u) => Math.max(b, unitGoo(u, t) * SIGMA * u.size), 0);

/** Where a track's blob is at entrance progress k, and its radius. */
const trackAt = (tr: Track, k: number): { x: number; y: number; r: number } => {
  const m = smooth(k / 0.35);
  return { x: lerp(tr.x0, tr.x1, m), y: lerp(tr.y0, tr.y1, m), r: tr.r * smooth(k / 0.15) * (1 - smooth((k - 0.4) / 0.3)) };
};

/** The blobs drawn at song time t, in frame pixels (decoration of the goo: they have no text, so no box). */
export const blobsAt = (p: StylePlan, t: number): { x: number; y: number; r: number; unit: string }[] =>
  drawnAt(p, t).flatMap(u => {
    const k = entranceAt(u, t);
    const v = exitAt(u, t);
    const out: { x: number; y: number; r: number; unit: string }[] = [];
    if (k !== null) for (const tr of u.tracks) out.push({ ...trackAt(tr, k), unit: u.id });
    if (v !== null && u.out === 'melt') for (const b of u.blobs) out.push({ x: b.x, y: b.y, r: b.r * smooth((v - 0.1) / 0.3) * (1 - smooth((v - 0.5) / 0.5)), unit: u.id });
    return out.filter(b => b.r > 0.5);
  });

/** A letter as drawn at a moment: its middle, its scale and turn, and its form (0 not drawn, 1 its own full shape). */
export type LetterPose = { cx: number; cy: number; scale: number; turn: number; form: number };

/**
 * A letter's pose at song time t, or null when it is not drawn (before its unit's first letter, or after it is gone).
 * It sits at its rest place at its full size on every frame it is drawn; only its form (how opaque it is under the goo)
 * and its small wobble change.
 */
export const letterPoseAt = (p: StylePlan, u: Unit, l: Letter, t: number): LetterPose | null => {
  if (t < u.from || t >= u.to) return null;
  let form = 1;
  const k = entranceAt(u, t);
  if (k !== null) form = entranceForm(k);
  const v = exitAt(u, t);
  // a handover: gone by SHRINK of the next entrance (the whole of this melt); a melt: gone by 0.55 of EXIT
  if (v !== null) form = Math.min(form, u.out === 'hand' ? 1 - smooth(v) : 1 - smooth((v - 0.15) / 0.4));
  if (form <= 0) return null;
  const ph = l.phase * Math.PI * 2;
  const turn = WOBBLE_TURN * Math.sin(2 * Math.PI * WOBBLE_HZ * t + ph);
  const lift = WOBBLE_LIFT * u.size * Math.sin(2 * Math.PI * WOBBLE_HZ * 0.83 * t + ph * 1.7);
  return { cx: l.x + l.w / 2, cy: l.y + u.size * 0.55 + lift, scale: 1, turn, form };
};

/**
 * Whether a unit is readable at t: drawn, the goo at or under G_READ, and every letter formed (form ≥ FORMED), at its
 * full size and within PLACE of its rest place.
 */
export const isReadable = (p: StylePlan, u: Unit, t: number): boolean => {
  if (t < u.from || t >= u.to || !u.letters.length) return false;
  if (gooAt(p, t) > G_READ + 1e-9) return false;
  return u.letters.every(l => {
    const pose = letterPoseAt(p, u, l, t);
    return !!pose && pose.form >= FORMED && pose.scale >= FORMED && Math.hypot(pose.cx - (l.x + l.w / 2), pose.cy - (l.y + u.size * 0.55)) <= PLACE * u.size + 1e-9;
  });
};

/** The units with letters drawn at song time t. */
export const liveAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

/** The upright box around a letter as posed (its scale and turn applied), kept inside the box the words keep to. */
const letterBox = (p: StylePlan, u: Unit, l: Letter, pose: LetterPose): TextBox => {
  const rad = (pose.turn * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const w0 = l.w * pose.scale;
  const h0 = u.size * pose.scale;
  const w = w0 * c + h0 * s;
  const h = w0 * s + h0 * c;
  // the letter's middle sits at 0.55 of its height (as `own` in letterPoseAt)
  const x = clamp(pose.cx - w / 2, p.box.x, Math.max(p.box.x, p.box.x + p.box.width - w));
  const y = clamp(pose.cy - h * 0.55, p.box.y, Math.max(p.box.y, p.box.y + p.box.height - h));
  return { x, y, w, h, text: l.ch };
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter that is drawn (growing out of its blob, formed,
 * or melting into a blob), the upright box it has at that moment (moved, scaled and turned), kept inside the box the
 * words keep to; [] when no letter is drawn. The blobs have no box: they are not text.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(u =>
    u.letters.flatMap(l => {
      const pose = letterPoseAt(p, u, l, t);
      return pose ? [letterBox(p, u, l, pose)] : [];
    }),
  );

/** The goo's colour: the option, else the video's accent when it is a hex colour, else white. */
export const gooColourOf = (o: Pick<Options, 'colour'>, colours?: { accent?: string }): string =>
  isHex(o.colour) ? o.colour.trim() : colours?.accent && isHex(colours.accent) ? colours.accent.trim() : '#ffffff';

/** A colour's relative luminance (WCAG), from #rgb or #rrggbb; null when it cannot be read. */
export const luminance = (colour: string): number | null => {
  const m = colour.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const ch = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
/** The WCAG contrast of two luminances. */
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The rim drawn round the goo so it holds on any picture: near-black round a light goo, near-white round a dark one. */
export const RIM_DARK = '#08050c';
export const RIM_LIGHT = '#ffffff';
export const rimOf = (colour: string): string => {
  const l = luminance(colour);
  if (l === null) return RIM_DARK;
  return contrast(l, luminance(RIM_DARK)!) >= contrast(l, luminance(RIM_LIGHT)!) ? RIM_DARK : RIM_LIGHT;
};
/** The rim's width, as a share of the size, and its shadow's softness and drop. */
export const RIM = 0.028;
export const SHADOW = { blur: 0.04, drop: 0.035, opacity: 0.5 };

/** The area the goo filter works on at t (frame px): the drawn units' letters and blobs with room for the blur, inside the region. */
export const filterAreaAt = (p: StylePlan, t: number): { x: number; y: number; width: number; height: number } | null => {
  const drawn = drawnAt(p, t);
  if (!drawn.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const u of drawn) {
    const pad = u.size * (0.5 + 3 * SIGMA);
    x0 = Math.min(x0, u.block.x - pad);
    y0 = Math.min(y0, u.block.y - pad);
    x1 = Math.max(x1, u.block.x + u.block.w + pad);
    y1 = Math.max(y1, u.block.y + u.block.h + pad);
  }
  const r = p.region;
  const x = Math.max(r.x, x0);
  const y = Math.max(r.y, y0);
  return { x, y, width: Math.max(1, Math.min(r.x + r.width, x1) - x), height: Math.max(1, Math.min(r.y + r.height, y1) - y) };
};
