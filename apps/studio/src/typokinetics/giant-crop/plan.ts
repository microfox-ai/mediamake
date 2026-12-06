// giant-crop's plan: a word of each unit drawn far bigger than its band and cropped by the region's edges, pushed
// through like a ticker, while the unit's words sit small and whole beside it (giant against tiny). Pure, with no JSX,
// so it is tested in node with a stand-in measure; index.tsx only draws what `giantAt` and `copiesAt` give.
//
// The song's words are cut into short units (a word, or 2 to 4 sung close together). Each unit shows its words small
// and whole in the copy band (under the giant band, or over it) from the moment it arrives until the next unit
// arrives. Each unit also has one or more giant cards (its key word; its letters on a slow unit; its whole phrase): the
// next card pushes the old one off along the words' length, or cuts in with a flash. A resting card drifts on.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { COPY_PLACES, DEFAULTS, DIRECTIONS, HANDOVERS, PLACES, UNITS, type Options } from './options.ts';

/** The shortest time a unit's words are whole on screen, seconds: faster words join until they get it. */
export const WHOLE = 0.25;
/** A unit shows at most this long after its first word is sung, and at most this long before it. */
export const LATE = 0.2;
/** A word joins a unit only when it is sung at most this long after the unit's first word. */
export const EARLY_JOIN = 0.4;
/** Words this far apart or more are never joined. */
export const NEVER_JOIN = 0.5;
/** The most words a unit takes. */
const MOST_WORDS = 4;
/** A letter of the giant layer's spelled word gets at least this long, seconds (over a third of a second, so the letters keep the 3-a-second cap); a faster unit shows the word. */
export const LETTER_MIN = 0.36;
/** The margin before another part's next line, besides one frame: that part's first unit may start this early. */
export const PART_MARGIN = 0.2;
/** Seconds the last card of a stretch takes to slide out. */
export const EXIT = 0.25;
/** A stretch of singing ends when the next unit comes this long after the last one's natural end. */
const BREAK = 0.6;
/** The least time a lone unit stays, seconds. */
const SOLO = 1;
/** Anton's cap height, a share of its size: the giant letters are sized by it. */
export const CAP = 0.86;
/** The copy's size floor, a share of the region's shorter side. */
export const FLOOR_SIZE = 0.045;
/** Rows of the copy sit this many times its size apart. */
const PITCH = 1.15;
/** The most rows a unit's copy takes. */
const MOST_ROWS = 3;
/** At most this many changes of the giant layer (a push, a cut, a letter, a blink, an exit) start in any second. */
export const CHANGES_A_SECOND = 3;
/** A beat this far before a unit's first word, or this far after, may carry its arrival. */
export const BEAT_BEFORE = 0.06;
export const BEAT_AFTER = 0.1;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const colourOr = (v: unknown, fallback: string) => (typeof v === 'string' ? v.trim() : fallback);

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices the default's, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    unit: pick(UNITS, o.unit, DEFAULTS.unit),
    handover: pick(HANDOVERS, o.handover, DEFAULTS.handover),
    direction: pick(DIRECTIONS, o.direction, DEFAULTS.direction),
    font: o.font || DEFAULTS.font,
    giant: {
      size: clamp(o.giant.size, 0.3, 2.5),
      place: pick(PLACES, o.giant.place, DEFAULTS.giant.place),
      colour: colourOr(o.giant.colour, ''),
      opacity: clamp(o.giant.opacity, 0, 1),
    },
    copy: {
      size: clamp(o.copy.size, FLOOR_SIZE, 0.2),
      place: pick(COPY_PLACES, o.copy.place, DEFAULTS.copy.place),
      font: o.copy.font || DEFAULTS.copy.font,
      weight: clamp(o.copy.weight, 100, 900),
      colour: colourOr(o.copy.colour, ''),
    },
    push: clamp(o.push, 1 / 60, 0.6),
    drift: clamp(o.drift, 0, 0.5),
    hold: clamp(o.hold, 0, 1.2),
  };
};

/** The room inside each edge of the region where RegionClip fades: small, so the giant letters are cut nearly straight. */
export const edgeOf = (region: Region): number => clamp(0.006 * Math.min(region.width, region.height), 1, 6);

/** A text's graphemes (letters as they are drawn: a Telugu letter with its marks is one). */
export const graphemes = (s: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s];
};

/** Letters outside the Latin blocks: the page may draw them in another font than the one the text was measured with. */
const WIDE = /[^\u0000-ɏḀ-ỿ -⁯]/u;

/**
 * A measure that a word in a script the font lacks cannot outgrow: such a text is counted at least a full size a
 * letter (CJK letters are about that wide, Telugu ones less), so the copy is never cut and a giant word always leaves.
 */
export const safeMeasure =
  (measure: Measure): Measure =>
  (text, size) => {
    const w = measure(text, size);
    const g = graphemes(text);
    return g.some(c => WIDE.test(c)) ? Math.max(w, g.filter(c => c.trim()).length * size) : w;
  };

/** The words in rows no wider than `width`; a word wider than a row is cut between its letters. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else if (measure(word, size) <= width) rows.push(word);
    else {
      let piece = '';
      for (const g of graphemes(word)) {
        if (piece && measure(piece + g, size) > width) {
          rows.push(piece);
          piece = g;
        } else piece += g;
      }
      if (piece) rows.push(piece);
    }
  }
  return rows;
};

/** A word without the marks around it (inner apostrophes and hyphens stay); the word itself when that leaves nothing. */
const bareWord = (w: string) => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '') || w;

/** The words a line marks as heroes (`<b>` in its metadata.htmlText), bare and lower case. */
const heroesOf = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>(.*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, '').split(/\s+/)) if (w) out.add(bareWord(w).toLowerCase());
  return out;
};

/** A line's word start times: its own when they match its text, else spread evenly over the line. */
const wordTimes = (line: LyricLine, n: number): number[] => {
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start));
  const end = Math.max(line.end, line.start + 0.1 * n);
  return Array.from({ length: n }, (_, i) => (usable ? own[i].start : line.start + (i * (end - line.start)) / n));
};

/** One sung word, in song order. */
type Word = { text: string; t: number; line: number; hero: boolean };

/** A unit: words i..j of the song. */
type Group = { i: number; j: number };

/**
 * The song's words cut into units. A unit takes the next word while it would otherwise be whole for under 0.25 s (it
 * may then cross a line break), or, inside its line, while it is under a small target (0.25 s + 0.1 s a word, up to
 * 3 words) and the next word brings it closer. Bounds that always hold: a word sung 0.5 s or more after the one before
 * starts a new unit, and so does one sung more than 0.4 s after the unit's first word. Before a unit stops inside a
 * line it checks that the rest of the line can still form a unit of its own; when it cannot, it takes it.
 */
export const groupWords = (words: { t: number; line: number }[]): Group[] => {
  const n = words.length;
  const t = (i: number) => words[i].t;
  const lastOfLine = (i: number) => {
    let k = i;
    while (k + 1 < n && words[k + 1].line === words[i].line) k++;
    return k;
  };
  /** How long words i.. would stay whole if the unit ended at j: until the next word, or for long when it is far. */
  const wholeOf = (i: number, j: number) => (j + 1 < n && t(j + 1) - t(j) < NEVER_JOIN ? t(j + 1) - t(i) : Infinity);
  const joinable = (i: number, j: number, k: number) => k < n && t(k) - t(j) < NEVER_JOIN - 1e-9 && t(k) - t(i) <= EARLY_JOIN + 1e-9 && k - i + 1 <= MOST_WORDS;
  const groups: Group[] = [];
  let i = 0;
  while (i < n) {
    let j = i;
    for (;;) {
      const k = j + 1;
      if (!joinable(i, j, k)) break;
      const whole = t(k) - t(i);
      // too short to be read: it takes the next word, across a line break if it must
      if (whole < WHOLE - 1e-9) {
        j = k;
        continue;
      }
      if (words[k].line !== words[j].line) break;
      // the rest of the line must be able to stand as a unit of its own; if it cannot, this unit takes it
      const tail = lastOfLine(j);
      if (wholeOf(k, tail) < WHOLE - 1e-9 && joinable(i, j, tail)) {
        j = tail;
        break;
      }
      const size = j - i + 1;
      if (size >= 3) break;
      const target = WHOLE + 0.1 * size;
      if (whole >= target) break;
      const next = wholeOf(i, k);
      if (Math.abs(WHOLE + 0.1 * (size + 1) - next) < target - whole) {
        j = k;
        continue;
      }
      break;
    }
    groups.push({ i, j });
    i = j + 1;
  }
  // 3 + 1 becomes 2 + 2 (and the like) inside a line, when neither unit is then shorter than 0.25 s or breaks a bound
  for (let g = 0; g + 1 < groups.length; g++) {
    const a = groups[g];
    const b = groups[g + 1];
    if (words[a.j].line !== words[b.i].line || words[a.i].line !== words[b.j].line) continue;
    const sa = a.j - a.i + 1;
    const sb = b.j - b.i + 1;
    if (Math.abs(sa - sb) < 2) continue;
    const moved = sa > sb ? { a: { i: a.i, j: a.j - 1 }, b: { i: a.j, j: b.j } } : { a: { i: a.i, j: a.j + 1 }, b: { i: a.j + 2, j: b.j } };
    const okUnit = (u: Group, next: number) => (next < n ? t(next) - t(u.i) >= WHOLE - 1e-9 : true) && t(u.j) - t(u.i) <= EARLY_JOIN + 1e-9;
    if (okUnit(moved.a, moved.a.j + 1) && okUnit(moved.b, moved.b.j + 1)) {
      groups[g] = moved.a;
      groups[g + 1] = moved.b;
    }
  }
  return groups;
};

/** A row of the small copy, placed in frame pixels. */
export type Row = { text: string; x: number; y: number; w: number };
/** A unit's small copy: its rows, whole from `from` to `until`, fading out by `out` when nothing replaces it. */
export type Copy = { id: string; rows: Row[]; size: number; from: number; until: number; out: number; first: number; last: number; words: number };
/**
 * A giant card: one text far bigger than its band. It comes in from `from` (at `p0` along the words' length) to its
 * rest at `arrive` (at once when it cuts in), drifts on from there, and from `until` to `out` is pushed (or slides)
 * off by `outDelta`, or is gone at `until` when it is cut.
 */
export type Card = {
  id: string;
  unit: number;
  text: string;
  size: number;
  /** Its length along the motion, px. */
  len: number;
  /** Where its baseline lies across the motion: a y (upright) or an x (turned). */
  base: number;
  rest: number;
  p0: number;
  from: number;
  arrive: number;
  until: number;
  out: number;
  outDelta: number;
  /** It is gone at once at `until` (cut by the next card, a blink, or a flash exit). */
  cutOut: boolean;
  /** It is the last card of a stretch of singing: it slides out with nothing behind it. */
  ending: boolean;
};
/** The giant layer's band: the region less the copy band. */
export type Band = { x: number; y: number; w: number; h: number };
export type StylePlan = {
  o: Options;
  region: Region;
  band: Band;
  edge: number;
  /** +1 when the cards travel to higher x (or y), -1 to lower. */
  sign: number;
  /** The giant layer is turned (the words run up the band). */
  turned: boolean;
  cards: Card[];
  copies: Copy[];
};

/** Eases a push in and out. */
const ease = (x: number) => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
/** Eases a slide out: slow at first, then away. */
const easeIn = (x: number) => clamp(x) ** 2;

/** How far a resting card has drifted after `dt` seconds: it starts at `speed` and slows towards `most`, never stopping. */
const driftOf = (dt: number, speed: number, most: number) => (speed <= 0 || most <= 0 ? 0 : most * (1 - Math.exp((-speed * Math.max(0, dt)) / most)));

/** The band's span along the motion. */
const spanOf = (p: Pick<StylePlan, 'band' | 'turned'>) => (p.turned ? { lo: p.band.y, hi: p.band.y + p.band.h } : { lo: p.band.x, hi: p.band.x + p.band.w });

/** Where card c lies along the motion at song time t as it comes in and rests, leaving aside how it goes. */
export const heldAt = (p: StylePlan, c: Card, t: number): number => {
  if (t < c.arrive) return c.p0 + (c.rest - c.p0) * ease((t - c.from) / Math.max(1e-9, c.arrive - c.from));
  const { lo, hi } = spanOf(p);
  const span = hi - lo;
  return c.rest + p.sign * driftOf(t - c.arrive, p.o.drift * span, 0.35 * span);
};

/** Where card c lies along the motion at song time t (its low end), or null when it is not drawn. */
export const posAt = (p: StylePlan, c: Card, t: number): number | null => {
  if (t < c.from || t >= c.out || (c.cutOut && t >= c.until)) return null;
  if (t < c.until) return heldAt(p, c, t);
  const k = (t - c.until) / Math.max(1e-9, c.out - c.until);
  return heldAt(p, c, c.until) + c.outDelta * (c.ending ? easeIn(k) : ease(k));
};

/** A card's upright box at a position along the motion, as laid out (before the band crops it). */
const cardBox = (p: StylePlan, c: Card, pos: number): TextBox =>
  p.turned ? { x: c.base - c.size, y: pos, w: c.size, h: c.len, text: c.text } : { x: pos, y: c.base - c.size, w: c.len, h: c.size, text: c.text };

/** A box cut to the band; null when nothing of it is left. */
const toBand = (b: TextBox, band: Band): TextBox | null => {
  const x = Math.max(b.x, band.x);
  const y = Math.max(b.y, band.y);
  const r = Math.min(b.x + b.w, band.x + band.w);
  const d = Math.min(b.y + b.h, band.y + band.h);
  return r - x > 0.5 && d - y > 0.5 ? { x, y, w: r - x, h: d - y, text: b.text } : null;
};

/**
 * The plan. Units arrive on their first word's time (on a beat when one is within reach, never later than 0.2 s after
 * the word nor earlier than 0.2 s before), each pushing the last off; a unit holds until the next arrives, unless the
 * next comes long after its natural end (its reading time and hold), when its giant card slides out and its copy fades.
 * Another part's next line (manifest.lyrics) bounds a unit's hold and exit, less 0.2 s and a frame. A line with no
 * text is left out; word times are not needed. An option of the wrong kind falls back to its default. `giantMeasure`
 * measures the giant layer's font when it is not the copy's.
 */
export const plan = ({ lines, region, options, manifest, fps, measure: rawMeasure }: PlanInput<Options>, giantMeasure?: Measure): StylePlan => {
  const o = resolve(options);
  // the copy is measured in its font, the giant words in theirs (the same measure when only one is given)
  const measure = safeMeasure(rawMeasure);
  const measureGiant = safeMeasure(giantMeasure ?? rawMeasure);
  const frame = 1 / fps;
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const edge = edgeOf(region);
  const short = Math.min(region.width, region.height);
  const turned = o.rotation;
  // a ticker travels against the reading: upright words read rightwards and travel left; turned ones read upwards and
  // travel down, so a word's start always comes into view first
  const sign = (o.direction === 'right' ? 1 : -1) * (turned ? -1 : 1);

  // 1. the song's words, in order, their times never going back
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const words: Word[] = [];
  const lineEnds: number[] = [];
  shown.forEach((line, li) => {
    const texts = line.text.split(/\s+/).filter(Boolean);
    const times = wordTimes(line, texts.length);
    const heroes = heroesOf(line);
    lineEnds.push(Math.max(line.end, times[times.length - 1]));
    texts.forEach((text, k) => {
      const prev = words[words.length - 1];
      words.push({ text, t: Math.max(times[k], prev ? prev.t : -Infinity), line: li, hero: heroes.has(bareWord(text).toLowerCase()) });
    });
  });
  const groups = groupWords(words);

  // 2. the copy band and the giant band
  const copySize = Math.max(FLOOR_SIZE * short, o.copy.size * short);
  const floor = FLOOR_SIZE * short;
  const margin = Math.max(edge + 1, 0.6 * copySize);
  const rowWidth = Math.max(1, region.width - 2 * margin);
  /** A unit's copy rows and size: a row a line it holds, wrapped; smaller (to the floor, then below) to keep 3 rows. */
  const copyRows = (g: Group) => {
    const parts: string[][] = [];
    for (let k = g.i; k <= g.j; k++) {
      if (k === g.i || words[k].line !== words[k - 1].line) parts.push([]);
      parts[parts.length - 1].push(words[k].text);
    }
    const fit = (size: number) => parts.flatMap(part => wrap(part, rowWidth, size, measure));
    let size = copySize;
    let rows = fit(size);
    while (rows.length > MOST_ROWS && size > floor) {
      size = Math.max(floor, size * 0.92);
      rows = fit(size);
    }
    while (rows.length > MOST_ROWS && size > 2) {
      size *= 0.92;
      rows = fit(size);
    }
    return { rows, size };
  };
  const laid = groups.map(copyRows);
  const tallest = Math.max(1, ...laid.map(l => (l.rows.length - 1) * l.size * PITCH + l.size));
  const copyBand = Math.min(margin + tallest + 0.5 * copySize, region.height * 0.6);
  const top = o.copy.place === 'top';
  const band: Band = { x: region.x, y: region.y + (top ? copyBand : 0), w: region.width, h: Math.max(1, region.height - copyBand) };
  const { lo, hi } = spanOf({ band, turned });
  const span = hi - lo;
  const across = turned ? band.w : band.h;

  // 3. when each unit arrives
  const beats = (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const onBeat = (w: number) => {
    let best = w;
    let gap = Infinity;
    for (const b of beats) {
      if (b < w - BEAT_BEFORE - 1e-9) continue;
      if (b > w + BEAT_AFTER + 1e-9) break;
      if (Math.abs(b - w) < gap) ((gap = Math.abs(b - w)), (best = b));
    }
    return best;
  };
  const push = o.handover === 'push';
  type Timed = { g: Group; first: number; last: number; show: number; arrive: number; pushTime: number };
  const timed: Timed[] = [];
  groups.forEach((g, k) => {
    const first = words[g.i].t;
    const last = words[g.j].t;
    const next = groups[k + 1] ? words[groups[k + 1].i].t : Infinity;
    const prev = timed[timed.length - 1];
    const target = onBeat(first);
    // a push gives way to a fast song, and never starts more than 0.18 s before the word
    let p = push ? Math.min(o.push, Math.max(2 * frame, 0.4 * (next - first)), LATE - 0.02 + (target - first)) : 0;
    if (prev) p = Math.min(p, Math.max(2 * frame, 0.4 * (first - prev.first)));
    p = Math.max(0, p);
    let show = target - p;
    if (prev) show = Math.max(show, prev.show + WHOLE);
    show = Math.min(show, first + LATE);
    if (prev) show = Math.max(show, prev.show + 2 * frame);
    show = Math.max(0, show);
    timed.push({ g, first, last, show, arrive: show + p, pushTime: p });
  });
  while (timed.length && timed[timed.length - 1].show >= songEnd - frame) timed.pop();

  // 4. how long each unit stays: until the next, or to its natural end and out; bounded by another part's next line
  const sung = (manifest.lyrics ?? []).filter(l => l.text?.trim()).sort((a, b) => a.start - b.start);
  type Span = { until: number; out: number; ends: boolean };
  const spans: Span[] = timed.map((u, k) => {
    const lastLine = shown[words[u.g.j].line];
    const n = u.g.j - u.g.i + 1;
    const natural = Math.max(Math.max(lineEnds[words[u.g.j].line], u.last, u.show + 0.3 + 0.12 * n) + o.hold, u.show + SOLO);
    const next = timed[k + 1];
    const exit = push ? EXIT : 0;
    // another part's line that comes before this part's next unit
    const other = sung.find(l => l.start > lastLine.start + 1e-6 && l.id !== lastLine.id);
    const ownNext = next && other && shown[words[next.g.i].line].start <= other.start + 1e-6;
    let bound = Infinity;
    if (other && !ownNext) bound = Math.max(other.start - PART_MARGIN - frame, u.show + WHOLE, u.last);
    if (next && next.show - natural <= BREAK && next.show <= bound + 1e-9) return { until: next.show, out: next.arrive, ends: false };
    let until = natural;
    let out = until + exit;
    const end = Math.min(bound, songEnd, next ? next.show : Infinity);
    if (out > end) {
      // the exit shortens first, then the hold
      const keep = Math.min(Math.max(u.show + WHOLE, u.last), end);
      until = Math.max(keep, Math.min(until, end - exit));
      out = Math.max(until, end);
      out = Math.min(out, until + exit);
    }
    return { until, out, ends: true };
  });

  // 5. the giant cards. The giant layer changes (a push, a cut, a letter, a blink, an exit) at most 3 times in any
  // second: a unit that comes sooner than that keeps the giant word of the units before it (chosen again from all of
  // them: the marked word, else the longest), which drifts on, while the caption keeps its own pace.
  const changes: number[] = [];
  /** Whether one more change at t keeps every 1-second window at 3 or fewer (with 2 frames to spare for how it is drawn). */
  const fits = (t: number, more: number[] = []) => {
    const all = [...changes, ...more, t].sort((a, b) => a - b);
    for (let i = 0; i + CHANGES_A_SECOND < all.length; i++) if (all[i + CHANGES_A_SECOND] - all[i] < 1 + 2 * frame) return false;
    return true;
  };
  const runs: number[][] = [];
  timed.forEach((u, k) => {
    const starts = k === 0 || spans[k - 1].ends;
    if (starts || fits(u.show)) {
      runs.push([k]);
      changes.push(u.show);
    } else runs[runs.length - 1].push(k);
    if (spans[k].ends) changes.push(spans[k].until);
  });
  const rand = (s: string) => rng(hash(s));
  const cards: Card[] = [];
  const caps = (s: string) => (o.caps ? s.toUpperCase() : s);
  for (const run of runs) {
    const first = timed[run[0]];
    const k = run[run.length - 1];
    const runWords = words.slice(first.g.i, timed[k].g.j + 1);
    const key = runWords.find(w => w.hero) ?? runWords.reduce((a, w) => (graphemes(bareWord(w.text)).length > graphemes(bareWord(a.text)).length ? w : a));
    let texts = [caps(bareWord(key.text))];
    if (o.unit === 'phrase') texts = [caps(runWords.map(w => w.text).join(' '))];
    const until = spans[k].until;
    if (o.unit === 'letter') {
      const letters = graphemes(bareWord(key.text)).filter(c => /[\p{L}\p{N}]/u.test(c));
      const slot = (until - first.show) / letters.length;
      const at = letters.slice(1).map((_, i) => first.show + (i + 1) * slot);
      // spelled only where every letter gets its time and the letters keep the cap
      if (letters.length >= 2 && slot >= LETTER_MIN && at.every((t, i) => fits(t, at.slice(0, i)))) {
        texts = letters.map(caps);
        changes.push(...at);
      }
    }
    const slot = (until - first.show) / texts.length;
    const r = rand(`${shown[words[first.g.i].line].id}:${first.g.i}:${texts.join('')}`);
    const corner = o.giant.place === 'corner';
    texts.forEach((text, i) => {
      const size = (o.giant.size * (corner ? 0.42 : 1) * across) / CAP;
      const len = measureGiant(text, size);
      const from = first.show + i * slot;
      const p = i === 0 ? first.pushTime : push ? Math.min(o.push, 0.4 * slot) : 0;
      // where it rests: a long word is cropped at both ends, showing its start more when it travels on towards it
      const f = 0.08 + 0.22 * r();
      let rest: number;
      if (corner) rest = sign < 0 ? hi - Math.min(0.7 * len, 0.9 * span) : lo - len + Math.min(0.7 * len, 0.9 * span);
      else if (len > span) rest = sign < 0 ? lo - f * (len - span) : lo - (1 - f) * (len - span);
      else rest = lo + (span - len) * (0.5 + 0.4 * (r() - 0.5));
      // across: the baseline at the band's far edge (the letters cropped on the other side), or a corner's
      const high = corner && r() < 0.5;
      const base = turned ? (high ? band.x + CAP * size * 0.8 : band.x + band.w) : high ? band.y + CAP * size * 0.8 : band.y + band.h;
      const lastOfRun = i === texts.length - 1;
      cards.push({
        id: `${first.g.i}:${i}`,
        unit: k,
        text,
        size,
        len,
        base,
        rest,
        p0: rest,
        from,
        arrive: from + p,
        until: lastOfRun ? until : from + slot,
        out: lastOfRun ? spans[k].out : from + slot,
        outDelta: 0,
        cutOut: false,
        ending: lastOfRun && spans[k].ends,
      });
    });
  }

  const startsStretch = (i: number) => i === 0 || cards[i - 1].ending;

  // 7. how each card comes in (from the band's far edge, or right behind the card it pushes) and goes (with the card
  // that pushes it, faster if it must to leave the band; at once when the next cuts in; sliding out at a stretch's end)
  const sofar: StylePlan = { o, region, band, edge, sign, turned, cards, copies: [] };
  const gap = (c: Card) => 0.08 * c.size;
  const leaveFrom = (c: Card, at: number) => (sign < 0 ? lo - 1 - (at + c.len) : hi + 1 - at);
  cards.forEach((c, i) => {
    const prev = startsStretch(i) ? null : cards[i - 1];
    if (c.arrive <= c.from) return;
    const lead = prev ? heldAt(sofar, prev, c.from) : null;
    c.p0 = sign < 0 ? Math.max(hi, lead === null ? hi : lead + prev!.len) + gap(c) : Math.min(lo, lead === null ? lo : lead) - gap(c) - c.len;
  });
  cards.forEach((c, i) => {
    const at = heldAt(sofar, c, c.until);
    if (c.ending) {
      if (push && c.out > c.until) c.outDelta = leaveFrom(c, at);
      else ((c.out = c.until), (c.cutOut = true));
      return;
    }
    const next = cards[i + 1];
    if (next.arrive > next.from) {
      const moved = next.rest - next.p0;
      const leave = leaveFrom(c, at);
      c.outDelta = sign < 0 ? Math.min(moved, leave) : Math.max(moved, leave);
      c.out = next.arrive;
    } else ((c.out = c.until), (c.cutOut = true));
  });
  if (!push && o.strobe)
    cards.forEach((c, i) => {
      const next = cards[i + 1];
      if (!next || c.ending || next.arrive > next.from) return;
      const blink = Math.min(3 * frame, 0.3 * (next.from - c.arrive));
      const off = next.from - blink;
      if (blink < 2 * frame - 1e-9 || off - c.arrive < WHOLE || !fits(off)) return;
      c.until = c.out = off;
      changes.push(off);
    });

  // 8. the copies
  const copies: Copy[] = timed.map((u, k) => {
    const { rows, size } = laid[k];
    const h = (rows.length - 1) * size * PITCH + size;
    const y0 = top ? region.y + margin : region.y + region.height - margin - h;
    return {
      id: `${shown[words[u.g.i].line].id}:${u.g.i}`,
      rows: rows.map((text, r) => ({ text, x: region.x + margin, y: y0 + r * size * PITCH, w: Math.min(rowWidth, measure(text, size)) })),
      size,
      from: u.show,
      until: spans[k].until,
      out: spans[k].ends ? spans[k].out : spans[k].until,
      first: u.first,
      last: u.last,
      words: u.g.j - u.g.i + 1,
    };
  });
  return { o, region, band, edge, sign, turned, cards, copies };
};

/** Every giant card drawn at song time t, with where it lies along the motion and how fast it moves (px a second). */
export const giantAt = (p: StylePlan, t: number): { card: Card; pos: number; speed: number }[] => {
  const out: { card: Card; pos: number; speed: number }[] = [];
  for (const c of p.cards) {
    if (t < c.from || t >= c.out) continue;
    const pos = posAt(p, c, t);
    if (pos === null) continue;
    if (!toBand(cardBox(p, c, pos), p.band)) continue;
    const before = posAt(p, c, t - 1 / 60);
    out.push({ card: c, pos, speed: before === null ? 0 : (pos - before) * 60 });
  }
  return out;
};

/** The box of a drawn card, cut to its band. */
export const giantBox = (p: StylePlan, c: Card, pos: number): TextBox | null => toBand(cardBox(p, c, pos), p.band);

/**
 * The echo slices of a card at a moment: copies trailing behind its motion (further the faster it moves), each a
 * narrower slice across the band and fainter. Decoration of the giant word: they have no box.
 */
export const echoesOf = (p: StylePlan, c: Card, pos: number, speed: number): { pos: number; opacity: number; keep: number }[] => {
  if (!p.o.echo) return [];
  const step = Math.min(0.5 * c.size, 0.06 * c.size + 0.03 * Math.abs(speed));
  return [1, 2, 3].map(k => ({ pos: pos - p.sign * k * step, opacity: [0.55, 0.35, 0.18][k - 1], keep: [1, 0.7, 0.4][k - 1] }));
};

/**
 * The strip of the band an echo slice is drawn in, in frame pixels: `keep` of the band across the motion, centred,
 * the band's whole length along it (upright: a band of rows; turned: a band of columns). The strip is not turned with
 * the text: it is laid over the band as drawn.
 */
export const sliceOf = (p: Pick<StylePlan, 'band' | 'turned'>, keep: number): Band =>
  p.turned
    ? { x: p.band.x + (p.band.w * (1 - keep)) / 2, y: p.band.y, w: p.band.w * keep, h: p.band.h }
    : { x: p.band.x, y: p.band.y + (p.band.h * (1 - keep)) / 2, w: p.band.w, h: p.band.h * keep };

/** The copies drawn at song time t, each with how strong it is (1 whole, fading after `until` when nothing replaces it). */
export const copiesAt = (p: StylePlan, t: number): { copy: Copy; opacity: number }[] =>
  p.copies
    .filter(c => t >= c.from && t < Math.max(c.until, c.out))
    .map(copy => ({ copy, opacity: t < copy.until ? 1 : 1 - clamp((t - copy.until) / Math.max(1e-9, copy.out - copy.until)) }))
    .filter(c => c.opacity > 0);

/**
 * What the style draws at song time t, in frame pixels: a box for each row of the small copy that shows, and for each
 * giant card the part of it its band lets show (its echoes have none); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => [
  ...giantAt(p, t).flatMap(({ card, pos }) => {
    const b = giantBox(p, card, pos);
    return b ? [b] : [];
  }),
  ...copiesAt(p, t).flatMap(({ copy }) => copy.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: copy.size, text: r.text }))),
];
