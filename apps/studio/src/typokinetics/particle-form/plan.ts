// particle-form's plan: which words show together (a unit: a word, or a short phrase or line when the song is fast),
// where their letters sit (one or two centred rows), when each word's particles gather into it, when the unit holds
// whole, when it breaks (or becomes the next unit), and when a sweeping point crosses it. Pure, with no JSX, so it is
// tested in node with a stand-in measure. How a particle moves at a moment is particles.ts; index.tsx draws the frame.
//
// The timing, in numbers:
// - each word of a unit condenses by its own sung time: its particles start to gather up to LEAD (0.18 s) before it
//   is sung (its unit's first word) and it is whole DONE (0.12 s) after it is sung, never more than LATE (0.2 s) after;
//   a unit's first drawn frame is never more than 0.2 s from its first word, either way. Where the next unit comes
//   soon, the unit's last words are built ahead of the singing (up to AHEAD, 0.2 s) so the unit is whole 0.25 s.
// - a word's gather takes `gather` (0.33 s) at most, never more than a third of its unit's time on screen; on a fast
//   song it shortens first (to 2 frames), then the 0.25 s whole time gives way; lateness never does.
// - when the next unit comes within BRIDGE (0.6 s) of the moment this one has been read, this one holds until it, and
//   the next unit's first gather is this one's exit, one pass (with `exit: 'become'` its particles fly on into the
//   next). Otherwise it breaks into particles over EXIT (0.5 s) after its reading time.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { COUNTS, DEFAULTS, DIRECTIONS, EXITS, SHAPES, type Options } from './options.ts';

/** A unit's first word starts to gather at most this long before it is sung. */
export const LEAD = 0.18;
/** A word is whole this long after it is sung, where the song leaves room. */
export const DONE = 0.12;
/** A unit's first drawn frame is within this of its first word's time, either way, and every word is whole by this long after it is sung. */
export const LATE = 0.2;
/** A word may be built (whole) up to this long before it is sung, to leave its unit its whole time. */
export const AHEAD = 0.2;
/** A unit is whole at least this long where the song allows; the stop rule's small target adds PER_WORD a word. */
export const WHOLE = 0.25;
export const PER_WORD = 0.1;
/** A unit never takes a word sung this long or more after the word before it. */
export const MAX_GAP = 0.5;
/** No word is drawn more than this long before it is sung. */
export const MAX_EARLY = 0.4;
/** A unit takes at most this many words. */
/** The most words a unit takes: a whole fast line of six, else five. */
export const MAX_WORDS = 6;
/** A unit with no next one soon breaks over this long, after it has been read. */
export const EXIT = 0.5;
/** A gap to the next unit under this long is bridged: the unit holds and hands over in one pass. */
export const BRIDGE = 0.6;
/** Part of a gather (or break) by which the last letter is late: the letters form one after another. */
export const STAGGER = 0.35;
/** A sweep crosses the word in this long (shorter, down to SWEEP_MIN, when the hold is shorter). */
export const SWEEP = 0.8;
export const SWEEP_MIN = 0.5;
/** The smallest a word may be drawn, as a share of the region's shorter side. */
export const FLOOR_SIZE = 0.045;
/** Two units in a row differ in size by at most this factor, unless one is a lone short word. */
export const JUMP = 1.25;
/** A lone word that holds this long or is marked stands this much bigger. */
export const LONE_HOLD = 0.8;
export const LONE_BIG = 1.3;
/** A short word, for the size rules: at most this many letters. */
const SHORT_WORD = 6;
/** Rows sit this many times the size apart. */
const PITCH = 1.12;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) && v >= a && v <= b ? v : fallback);
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
export const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices too, numbers out of range too. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    ...o,
    size: within(o.size, 0.03, 0.6, d.size),
    font: o.font.trim() ? o.font : d.font,
    weight: within(o.weight, 100, 900, d.weight),
    particles: {
      shape: inList(SHAPES, o.particles.shape, d.particles.shape),
      count: inList(COUNTS, o.particles.count, d.particles.count),
      colour: o.particles.colour,
      scale: within(o.particles.scale, 0.2, 4, d.particles.scale),
    },
    direction: inList(DIRECTIONS, o.direction, d.direction),
    exit: inList(EXITS, o.exit, d.exit),
    gather: within(o.gather, 0.05, 1, d.gather),
    hold: within(o.hold, 0, 5, d.hold),
  };
};

/** The particles' colour: the option, else the video's accent, else the style's pale blue. */
export const particleColourOf = (o: Pick<Options, 'particles'>, colours?: { accent?: string }): string => o.particles.colour || colours?.accent || '#8fd6ff';

const bareWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs. */
export const graphemes = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(g => g.segment) : [...s]);

/** One sung word in the song's order. */
export type Word = { text: string; start: number; end: number; lineIx: number; lineId: string; lineStart: number; lastOfLine: boolean; lineEnd: number; hero: boolean };

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (w) out.add(bareWord(w));
  return out;
};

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
    const heroes = heroWords(line);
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
        hero: heroes.has(bareWord(text)),
        order: words.length,
      }),
    );
  });
  // overlapping lines: every word keeps its place in the order it is sung
  return words.sort((a, b) => a.start - b.start || a.order - b.order);
};


/**
 * What shows at once and when. Word m of the unit gathers from `a[m]` and is whole at `b[m]`; the unit is first drawn
 * at `from` (= a[0]), is whole (every word) from `whole` until `end`, and is gone at `to`.
 */
export type Timed = {
  id: string;
  lineId: string;
  words: Word[];
  a: number[];
  b: number[];
  from: number;
  whole: number;
  end: number;
  to: number;
  /** How it leaves: its particles fly into the next unit, it breaks into particles that blow away, or it fades. */
  out: 'become' | 'break' | 'fade';
  /** The unit before's particles fly into this one's first word (it gathers from them, not from afar). */
  fromPrev: boolean;
  /** A point crosses it while it holds, from `sweep[0]` to `sweep[1]`. */
  sweep: [number, number] | null;
};

/**
 * The units and their times, from the lines alone (no measure, no region). Words are joined into units by a stop rule
 * over the whole song, found at once (so it looks ahead): each unit is whole for 0.25 s or more where it can be, near a
 * small target (a gather, 0.25 s whole and 0.1 s a word); a unit never takes a word sung 0.5 s or more after the one
 * before, and no word is drawn more than 0.4 s before it is sung. A line break is the preferred boundary: a line's last
 * unit that would be whole under 0.25 s first stays into the next line (its first word then gathers late, up to 0.2 s
 * after it is sung at the most), and a unit crosses a line break only when neither is whole.
 *
 * `manifest.lyrics` (every line of the song) bounds the units: a unit is gone, its exit included, LATE and a frame
 * before the next line of another part starts (its exit shortened first, then its hold), never before its own last word
 * has been drawn 0.25 s.
 */
export const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const w = wordsOf(lines);
  const n = w.length;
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
  /** How long before its first word a unit starts to gather, at most. */
  const lead = clamp(o.gather - DONE, 0, LEAD);

  /** When a unit starting with word i is first drawn, at the earliest: its lead, `late` later after a stay. */
  const fromOf = (i: number, late: number) => Math.max(0, w[i].start - lead + late);
  /** Each word's gather (from a[m]) and whole moment (b[m]) for words i..j of a unit drawn from `from` and whole until `end`. */
  const formsOf = (i: number, j: number, from: number, end: number) => {
    const span = end - from;
    let g = Math.min(o.gather, span / 3);
    if (span - g < WHOLE) g = Math.min(g, Math.max(2 * frame, span - WHOLE));
    g = Math.max(g, Math.min(2 * frame, span / 2));
    const a: number[] = [];
    const b: number[] = [];
    let prev = -Infinity;
    for (let m = i; m <= j; m++) {
      const sung = w[m].start;
      // whole a moment after it is sung; earlier (ahead of the singing, at most AHEAD) so the unit gets its whole time
      let bm = Math.min(sung + DONE, end - WHOLE);
      bm = Math.max(bm, sung - AHEAD, prev, from + 2 * frame);
      bm = Math.min(bm, sung + LATE);
      const am = Math.min(bm - Math.min(frame, bm - from), Math.max(from, bm - g, sung - MAX_EARLY));
      a.push(am);
      b.push(bm);
      prev = bm;
    }
    return { a, b, whole: Math.max(...b) };
  };
  /** Word j may join a unit that starts with word i, its first word `late` late. */
  const joins = (i: number, j: number, late: number) =>
    fromOf(i, late) <= w[i].start + LATE - 2 * frame + 1e-9 && (j === i || ((j - i < MAX_WORDS - 1 || (j - i < MAX_WORDS && sameLine(i, j))) && w[j].start - w[j - 1].start < MAX_GAP));
  /** Where the unit of words i..j drawn from `from` stops being whole: at the next unit's arrival (a handover), or after its reading time. */
  const endOf = (i: number, j: number, from: number): { end: number; exit: number; hand: boolean } => {
    const last = w[j];
    const k = j - i + 1;
    const read = last.lastOfLine ? 1 : 0.3 + 0.12 * k;
    const natural = Math.max((last.lastOfLine ? Math.max(last.end, last.lineEnd) : last.end) + o.hold, last.start + DONE + read);
    const next = w[j + 1];
    const limit = limitOf(j);
    if (next && !(foreignAfter(j) < next.start)) {
      const nf = Math.max(0, next.start - lead);
      if (nf <= natural + BRIDGE && nf <= limit) return { end: Math.max(nf, from + 2 * frame), exit: 0, hand: true };
    }
    let end = natural;
    let exit = EXIT;
    if (end + exit > limit) {
      exit = Math.max(2 * frame, Math.min(EXIT, limit - end));
      // (never gone before the last word has shown 0.25 s from when it is sung, its exit counted)
      if (end + exit > limit) end = Math.max(last.start + WHOLE - exit, from + 2 * frame, limit - exit);
    }
    return { end, exit, hand: false };
  };
  const wholeOf = (i: number, j: number, from: number, end: number) => end - formsOf(i, j, from, end).whole;
  /** The words from m can make a whole unit (of its line, or running on to a later line's end), its first word `late` late. */
  const alone = new Map<number, boolean>();
  const standsAlone = (m: number, late: number): boolean => {
    const key = m * 512 + Math.round(late * 240);
    const known = alone.get(key);
    if (known !== undefined) return known;
    alone.set(key, false);
    const from = fromOf(m, late);
    let ok = false;
    // whole as it is, or with a stay of its own into the line after (a chain of short lines, each a little late)
    for (let j = m; !ok && j < n && joins(m, j, late); j++) {
      if (!sameLine(j, m) && j + 1 < n && sameLine(j, j + 1)) continue;
      ok = wholeOf(m, j, from, endOf(m, j, from).end) >= WHOLE - 1e-9 || stayOf(m, j, from, late) !== null;
    }
    alone.set(key, ok);
    return ok;
  };
  /** How long a line's last unit (words i..j from `from`) stays into the next line to be whole, or null. */
  const stayOf = (i: number, j: number, from: number, late: number): number | null => {
    const next = w[j + 1];
    // (inside a line too: on a fast line a unit that cannot be whole lets the next start a little late)
    if (!next) return null;
    const e = endOf(i, j, from);
    if (!e.hand || wholeOf(i, j, from, e.end) >= WHOLE - 1e-9) return null;
    // the next line's first word may then start to gather as late as 0.2 s after it is sung, less its two frames
    // (a unit itself late stays no longer than it is late, so lateness never grows down a run of short lines)
    const most = late > 0 ? Math.min(late, lead + LATE - 2 * frame) : lead + LATE - 2 * frame;
    for (let s = 1 / 240; s <= most + 1e-9; s += 1 / 240) {
      if (e.end + s > limitOf(j)) return null;
      if (wholeOf(i, j, from, e.end + s) >= WHOLE - 1e-9) return standsAlone(j + 1, s) ? s : null;
    }
    return null;
  };
  /** Words i..j may cross their line breaks: at each break, the unit stopped there is not whole, even with a stay. */
  const mayCross = (i: number, j: number, late: number) => {
    const from = fromOf(i, late);
    for (let m = i + 1; m <= j; m++) {
      if (sameLine(m - 1, m)) continue;
      if (wholeOf(i, m - 1, from, endOf(i, m - 1, from).end) >= WHOLE - 1e-9 || stayOf(i, m - 1, from, late) !== null) return false;
    }
    return true;
  };
  const costOf = (whole: number, span: number, k: number, crossings: number, late: number) => {
    // the small target counts a gather: the lead is the entrance, and it needs its time to be seen
    const target = o.gather + WHOLE + PER_WORD * k;
    return (
      (whole < WHOLE - 1e-9 ? 5 + 20 * (WHOLE - whole) : 0) +
      Math.max(0, target - span) +
      0.4 * Math.max(0, Math.min(span, target + 0.6) - target) +
      0.8 * crossings +
      (k > 3 ? 1.5 * (k - 3) : 0) +
      0.02 * (k - 1) +
      0.5 * late
    );
  };
  type Step = { cost: number; j: number; end: number; late: number };
  const memo = new Map<number, Step>();
  const best = (i: number, late: number): Step => {
    if (i >= n) return { cost: 0, j: n, end: 0, late: 0 };
    const key = i * 512 + Math.round(late * 240);
    const known = memo.get(key);
    if (known) return known;
    let out: Step = { cost: Infinity, j: i, end: 0, late: 0 };
    const from = fromOf(i, late);
    for (const strict of [true, false]) {
      for (let j = i; j < n && joins(i, j, late); j++) {
        let crossings = 0;
        for (let m = i + 1; m <= j; m++) if (!sameLine(m - 1, m)) crossings++;
        // a unit that crosses a line break ends at a line's end (never splitting the line it reaches); crossing where
        // the line could have stood whole on its own costs more than a crossing that has to be
        if (strict && crossings && j + 1 < n && sameLine(j, j + 1)) continue;
        const needless = crossings && !mayCross(i, j, late) ? 2 : 0;
        const e = endOf(i, j, from);
        const stay = stayOf(i, j, from, late);
        const ends: [number, number][] = [[e.end, 0]];
        if (stay !== null) ends.push([e.end + stay, stay]);
        for (const [end, nextLate] of ends) {
          if (end - from < 1 / 60) continue;
          // a stay inside a line (a cut the singing gives no break for) is a last resort
          const inLine = nextLate > 0 && j + 1 < n && sameLine(j, j + 1) ? 3 : 0;
          const c = costOf(wholeOf(i, j, from, end), end - from, j - i + 1, crossings, late) + needless + inLine + best(j + 1, nextLate).cost;
          if (c < out.cost) out = { cost: c, j, end, late: nextLate };
        }
      }
      if (Number.isFinite(out.cost)) break;
    }
    memo.set(key, out);
    return out;
  };
  // fill the table from the end, so the recursion stays shallow
  for (let i = n - 1; i >= 0; i--) best(i, 0);

  type Draft = { i: number; j: number; from: number; end: number; exit: number; hand: boolean; forms: { a: number[]; b: number[]; whole: number } };
  const drafts: Draft[] = [];
  for (let i = 0, late = 0; i < n; ) {
    const step = best(i, late);
    if (!Number.isFinite(step.cost) || step.j < i) {
      i++;
      late = 0;
      continue;
    }
    const from = fromOf(i, late);
    const e = endOf(i, step.j, from);
    drafts.push({ i, j: step.j, from, end: step.end, exit: e.exit, hand: e.hand, forms: { a: [], b: [], whole: 0 } });
    i = step.j + 1;
    late = step.late;
  }
  // from the last unit back: a handover ends at the next unit's first drawn frame (a short gather starts it later)
  for (let k = drafts.length - 1; k >= 0; k--) {
    const d = drafts[k];
    const next = drafts[k + 1];
    if (d.hand && next && next.i === d.j + 1) d.end = Math.max(d.end, next.forms.a[0]);
    else if (d.hand) {
      d.hand = false;
      d.exit = Math.max(2 * frame, Math.min(EXIT, limitOf(d.j) - d.end));
    }
    d.forms = formsOf(d.i, d.j, d.from, d.end);
  }
  const units: Timed[] = drafts.map(d => {
    const words = w.slice(d.i, d.j + 1);
    return {
      id: `${words[0].lineId}:${d.i}`,
      lineId: words[0].lineId,
      words,
      a: d.forms.a,
      b: d.forms.b,
      from: d.forms.a[0],
      whole: d.forms.whole,
      end: d.end,
      to: d.end + d.exit,
      out: o.exit === 'fade' ? 'fade' : o.exit === 'become' && d.hand ? 'become' : 'break',
      fromPrev: false,
      sweep: null,
    };
  });
  units.forEach((u, k) => {
    const next = units[k + 1];
    // a handover's exit is the next unit's first gather: one pass
    if (drafts[k].hand && next) {
      u.to = u.end + (next.b[0] - next.a[0]);
      if (u.out === 'become') next.fromPrev = true;
    }
    u.to = Math.min(u.to, songEnd);
    u.end = Math.min(u.end, u.to);
    // a sweep runs through a hold long enough to read the unit first and still be whole after
    if (o.sweep) {
      const s0 = u.whole + Math.max(0.35, 0.3 + 0.12 * u.words.length);
      const len = Math.min(SWEEP, u.end - WHOLE - s0);
      if (len >= SWEEP_MIN) u.sweep = [s0, s0 + len];
    }
  });
  return units.filter(u => u.to - u.from >= frame);
};

/** One letter of a unit, placed in frame pixels (its top-left at rest), with its stagger in the gather and the break. */
export type Letter = { ch: string; x: number; y: number; w: number; word: number; lagIn: number; lagOut: number };
/** A row of a unit's text as laid out: its text and its top-left and width in frame pixels. */
export type Row = { text: string; x: number; y: number; w: number };
export type Unit = Timed & { size: number; rows: Row[]; letters: Letter[]; block: { x: number; y: number; w: number; h: number } };
export type StylePlan = { units: Unit[]; options: Options; region: Region; box: { x: number; y: number; width: number; height: number }; fps: number };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => {
  const short = Math.min(region.width, region.height);
  return Math.min(short * o.size * 0.5, region.width / 6, region.height / 6);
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

/** A unit's words in the fewest rows (one or two where it can) that keep them near the biggest size the box allows. */
const rowsFor = (texts: string[], box: { width: number; height: number }, cap: number, measure: Measure) => {
  const U = 100;
  const widths = texts.map(t => measure(t, U) / U);
  const space = measure(' ', U) / U || 0.28;
  const tries: { size: number; ends: number[] }[] = [];
  for (let r = 1; r <= Math.min(texts.length, 8); r++) {
    const ends = balance(widths, space, r);
    let widest = 0;
    let s = 0;
    for (const e of ends) {
      widest = Math.max(widest, widths.slice(s, e).reduce((a, b) => a + b, 0) + space * (e - s - 1));
      s = e;
    }
    tries.push({ size: Math.min(cap, box.width / Math.max(1e-6, widest), box.height / ((r - 1) * PITCH + 1)), ends });
  }
  const most = Math.max(...tries.map(t => t.size));
  return tries.find(t => t.size >= 0.9 * most) ?? tries[0];
};

/**
 * The units of `timeline`, each laid out: its words in one or two centred rows (more only when the region needs it),
 * sized from the region. A lone word that holds long or is marked stands bigger; two units in a row differ by at most
 * JUMP unless one is a lone short word; no word is drawn under FLOOR_SIZE of the region's shorter side where it fits.
 * A line with no text is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const timed = timeline(lines, o, manifest, fps);
  const base = Math.max(o.size, FLOOR_SIZE) * short;
  const textsOf = (u: Timed) => u.words.map(x => (o.caps ? x.text.toLocaleUpperCase() : x.text));
  const loneShort = (u: Timed) => u.words.length === 1 && graphemes(u.words[0].text).length <= SHORT_WORD;
  const laid = timed.map(u => {
    const lone = u.words.length === 1 && (u.words[0].hero || u.end - u.whole >= LONE_HOLD);
    return rowsFor(textsOf(u), box, base * (lone ? LONE_BIG : 1), measure);
  });
  const sizes = laid.map(l => l.size);
  // no jump of more than JUMP between two units in a row, unless one is a lone short word: the bigger one gives way
  for (let pass = 0; pass < 4; pass++)
    for (let k = 1; k < sizes.length; k++) {
      if (loneShort(timed[k]) || loneShort(timed[k - 1]) || timed[k].from - timed[k - 1].to > 1) continue;
      if (sizes[k] > JUMP * sizes[k - 1]) sizes[k] = JUMP * sizes[k - 1];
      else if (sizes[k - 1] > JUMP * sizes[k]) sizes[k - 1] = JUMP * sizes[k];
    }
  const units = timed.map((u, k): Unit => {
    const texts = textsOf(u);
    const size = Math.max(sizes[k], Math.min(FLOOR_SIZE * short, laid[k].size));
    const ends = laid[k].ends;
    const rows: { text: string; words: number[] }[] = [];
    let s = 0;
    for (const e of ends) {
      rows.push({ text: texts.slice(s, e).join(' '), words: Array.from({ length: e - s }, (_, q) => s + q) });
      s = e;
    }
    const h = (rows.length - 1) * size * PITCH + size;
    const top = box.y + (box.height - h) / 2;
    const letters: Letter[] = [];
    let blockL = Infinity;
    let blockR = -Infinity;
    const placed: Row[] = [];
    rows.forEach((row, r) => {
      const rw = measure(row.text, size);
      const x0 = box.x + (box.width - rw) / 2;
      placed.push({ text: row.text, x: x0, y: top + r * size * PITCH, w: rw });
      blockL = Math.min(blockL, x0);
      blockR = Math.max(blockR, x0 + rw);
      let prefix = '';
      let word = row.words[0];
      for (const ch of graphemes(row.text)) {
        const x = measure(prefix, size);
        prefix += ch;
        if (!ch.trim()) {
          word++;
          continue;
        }
        letters.push({ ch, x: x0 + x, y: top + r * size * PITCH, w: Math.max(0, measure(prefix, size) - x), word, lagIn: 0, lagOut: 0 });
      }
    });
    const block = { x: blockL, y: top, w: Math.max(0, blockR - blockL), h };
    staggerOf(letters, block, o, hash(u.id));
    return { ...u, size, rows: placed, letters, block };
  });
  return { units, options: o, region, box, fps };
};

/**
 * Each letter's place in the stagger (0 first, 1 last): in a word's gather the letters nearest where the particles come
 * from form first (`in` and `scatter`: in reading order), and in the unit's break those nearest where they go leave
 * first (`in`: the middle first; `scatter`: in a seeded order).
 */
const staggerOf = (letters: Letter[], block: { x: number; y: number; w: number; h: number }, o: Options, seed: number) => {
  const r = rng(seed);
  const d = o.direction;
  const words = new Map<number, Letter[]>();
  for (const l of letters) words.set(l.word, [...(words.get(l.word) ?? []), l]);
  for (const own of words.values()) {
    const left = Math.min(...own.map(l => l.x));
    const right = Math.max(...own.map(l => l.x + l.w));
    own.forEach((l, i) => {
      const fx = right > left ? clamp((l.x + l.w / 2 - left) / (right - left)) : 0.5;
      const order = own.length > 1 ? i / (own.length - 1) : 0;
      l.lagIn = clamp(d === 'right' ? fx : d === 'left' ? 1 - fx : order);
    });
  }
  letters.forEach(l => {
    const fx = block.w > 0 ? clamp((l.x + l.w / 2 - block.x) / block.w) : 0.5;
    const fy = block.h > 0 ? clamp((l.y - block.y) / block.h) : 0;
    l.lagOut = clamp(
      d === 'right' ? 1 - fx : d === 'left' ? fx : d === 'down' ? 1 - fy * 0.7 - fx * 0.3 : d === 'up' ? fy * 0.7 + fx * 0.3 : d === 'in' ? 1 - Math.abs(fx - 0.5) * 2 : r(),
    );
  });
};

/** How far a letter is through a pass of progress u (0..1), its lag taken into account. */
export const lagged = (u: number, lag: number) => clamp((u - lag * STAGGER) / (1 - STAGGER));

/** Where a sweep's point is at song time t, or null when it does not show. */
export const sweepPointAt = (u: Unit, t: number): { x: number; y: number; r: number } | null => {
  if (!u.sweep || t < u.sweep[0] || t >= u.sweep[1]) return null;
  const k = (t - u.sweep[0]) / (u.sweep[1] - u.sweep[0]);
  const r = u.size * 0.85;
  const x = u.block.x - r + k * (u.block.w + 2 * r);
  const y = u.block.y + u.block.h / 2 + Math.sin(k * Math.PI * 2 + (hash(u.id) % 7)) * u.block.h * 0.25;
  return { x, y, r };
};

/** How much a letter is pushed by the sweep's point at t, 0 (not at all) to 1, and which way (a unit vector). */
export const pushOf = (u: Unit, l: Letter, t: number): { k: number; dx: number; dy: number } => {
  const pt = sweepPointAt(u, t);
  if (!pt) return { k: 0, dx: 0, dy: 0 };
  const cx = l.x + l.w / 2;
  const cy = l.y + u.size / 2;
  const d = Math.hypot(cx - pt.x, cy - pt.y);
  const k = Math.max(0, 1 - d / pt.r) ** 2;
  if (k <= 0) return { k: 0, dx: 0, dy: 0 };
  return d > 1e-6 ? { k, dx: (cx - pt.x) / d, dy: (cy - pt.y) / d } : { k, dx: 0, dy: -1 };
};

/** A letter as drawn at a moment: its offset from its place (the sweep), its strength (0..1) and its softness (blur px). */
export type LetterPose = { dx: number; dy: number; strength: number; blur: number };

/** A letter's pose at song time t, or null when it does not show (its unit is not there, or its word has not begun to gather). */
export const letterPoseAt = (u: Unit, l: Letter, t: number): LetterPose | null => {
  const a = u.a[l.word] ?? u.from;
  const b = u.b[l.word] ?? u.whole;
  if (t < a || t >= u.to) return null;
  let strength = 1;
  if (t < b) strength = smooth((lagged((t - a) / Math.max(1e-6, b - a), l.lagIn) - 0.45) / 0.55);
  if (t >= u.end) {
    const v = (t - u.end) / Math.max(1e-6, u.to - u.end);
    strength = Math.min(strength, u.out === 'fade' ? 1 - smooth(v / 0.5) : 1 - smooth(lagged(v, l.lagOut) / 0.5));
  }
  const push = pushOf(u, l, t);
  const reach = push.k * u.size * 0.45;
  return { dx: push.dx * reach, dy: push.dy * reach, strength: strength * (1 - 0.75 * push.k), blur: (1 - strength) * u.size * 0.05 + push.k * u.size * 0.04 };
};

/** Whether a letter is whole at t: at 0.9 strength or more, sharp and in its place. */
export const letterWhole = (u: Unit, l: Letter, t: number): boolean => {
  const pose = letterPoseAt(u, l, t);
  return !!pose && pose.strength >= 0.9 && pose.blur < 0.5 && Math.hypot(pose.dx, pose.dy) < 0.5;
};

/** The boxes (frame px) of the words of the units that show at t that are whole then: every letter of the word whole. */
export const wholeWordsAt = (p: StylePlan, t: number): { x: number; y: number; w: number; h: number }[] =>
  liveAt(p, t).flatMap(u => {
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (let m = 0; m < u.words.length; m++) {
      const own = u.letters.filter(l => l.word === m);
      if (!own.length || !own.every(l => letterWhole(u, l, t))) continue;
      const x = Math.min(...own.map(l => l.x));
      const y = Math.min(...own.map(l => l.y));
      out.push({ x, y, w: Math.max(...own.map(l => l.x + l.w)) - x, h: Math.max(...own.map(l => l.y)) - y + u.size });
    }
    return out;
  });

/** Whether a unit is whole at t: every letter at 0.9 strength or more, sharp and in its place. */
export const isWhole = (u: Unit, t: number): boolean => u.letters.length > 0 && u.letters.every(l => letterWhole(u, l, t));

/** The units that show at song time t. */
export const liveAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows (its particles gathering into it,
 * whole, or breaking), the upright box it is laid out in with the sweep's push applied, kept inside the box the
 * words keep to; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(u =>
    u.letters.flatMap(l => {
      const pose = letterPoseAt(u, l, t);
      if (!pose) return [];
      const x = clamp(l.x + pose.dx, p.box.x, Math.max(p.box.x, p.box.x + p.box.width - l.w));
      const y = clamp(l.y + pose.dy, p.box.y, Math.max(p.box.y, p.box.y + p.box.height - u.size));
      return [{ x, y, w: l.w, h: u.size, text: l.ch }];
    }),
  );
