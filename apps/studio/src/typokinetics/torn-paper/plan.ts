// torn-paper's plan: how each line is cut into phrases, how a phrase is laid out, when each torn strip passes and what
// it carries. Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure.
// index.tsx only draws `liveAt(plan, t)` and `papersAt(plan, t)`; strip.ts is the paper's geometry.
//
// One phrase stands at a time, centred in the region. A torn strip of paper crosses the region and hands one phrase
// over to the next in one pass: ahead of its leading edge the old phrase still stands, behind it the new one is left.
// When it has gone only the new phrase stands, with no paper behind it. A phrase with no next phrase close after it is
// taken off by a strip of its own once it has been read; the first phrase after a gap comes in on one.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, DIRECTIONS, JUMPS, PASSES, REPEATS, type Options } from './options.ts';
import { bandsAt, clipAt, coverOf, newShows, oldShows, paperAt, passSpec, sharesOf, stateAt, type PassSpec, type SBox } from './strip.ts';

/** A word standing in its place, in frame pixels (top left, width, size). `hero`: it takes the hero colour. `lineAt`: when its line's first word is sung. */
export type PWord = { text: string; x: number; y: number; w: number; size: number; row: number; marked: boolean; hero: boolean; lineAt: number };
/** A row of a phrase: its words, its size and its box. Rows after the first may land later (`land`, song s), slamming in over `slam` s. */
export type Row = { words: number[]; size: number; x: number; y: number; w: number; land: number; swell: number; slam: number };
/** A faint copy of the key row (repeat rows): where it sits and how strong it is. */
export type Echo = { x: number; y: number; size: number; text: string; alpha: number };
/** A hand-drawn ring round a word: its path in frame px, its length, its stroke width. */
export type Ring = { d: string; length: number; width: number; pts: [number, number][]; word: number };
/** A phrase as it is drawn and when. */
export type Unit = {
  id: string;
  lineId: string;
  words: PWord[];
  rows: Row[];
  key: number;
  ring: Ring | null;
  /** Seconds the ring takes to draw on. */
  ringFor: number;
  echoes: Echo[];
  /** The phrase's first word is sung, its last word ends. */
  first: number;
  sungEnd: number;
  /** It shows from `from`, is whole from `whole`, starts to go at `leaving` and has gone at `to`. */
  from: number;
  whole: number;
  leaving: number;
  to: number;
  arrive: number;
  leave: number;
  /** The last rule gave way: the song left no way to keep it whole for 0.25 s without running late. */
  short: boolean;
};
/** A strip's pass: its paper, its time, the phrase it takes off and the one it brings. */
export type Pass = {
  /** `a<i>`: phrase i arrives; `x<i>`: phrase i leaves alone. */
  key: string;
  priority: number;
  /** A strip of paper passes (else the handover is a cut: no paper, the new phrase's rows slam in). */
  paper: boolean;
  spec: PassSpec | null;
  t0: number;
  dur: number;
  old: number | null;
  neu: number | null;
  colour: string;
  /** Shares of its time: the old phrase first touched, all gone; the new one whole, its first row first showing. */
  shares: { touch: number; gone: number; whole: number; appear: number };
  /** When its paper lies over the words (song s), or null. */
  cover: [number, number] | null;
};
export type StylePlan = { units: Unit[]; passes: Pass[]; options: Options };

/** Rows sit this many times their size apart. */
const PITCH = 1.04;
/** The least a phrase stays whole, s. */
const MIN_WHOLE = 0.25;
/** The most a pass starts before the phrase it brings is sung, and the most an old phrase stays into the next one's time. */
const EARLY = 0.2;
const LATE = 0.2;
/** A phrase is handed straight to the next by one pass when the next comes within this long of its leaving. */
const BRIDGE = 0.8;
/** How long a row takes to land (slam in), s. */
const SLAM = 0.1;
/** A row lands on a beat within this long of when it is sung. */
const SNAP = 0.08;
/** The most words a phrase takes before a long line is cut. */
const PHRASE_WORDS = 7;
/** A ring round a word: its radii against the word's half width and size, and the most it grows past them. */
const RING = { rx: 0.674, rxSize: 0.08, ry: 0.8, max: 1.12 };
/** A joined phrase's later lines land this long before they are sung. */
const ROW_EARLY = 0.15;
/** The lateness a joined phrase may count on when deciding to join, s. */
const JOIN_LATE = 0.1;
/** The most rows a phrase stands in. */
const MOST_ROWS = 4;
/** The smallest a word is drawn: a part of the region's shorter side. */
const FLOOR = 0.045;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const isColour = (v: unknown): v is string => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as plan can trust them: a value of the wrong kind or an unknown choice gives the default, numbers stay in range. */
export const checked = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: num(o.size, 0.05, 0.3, DEFAULTS.size),
    weight: num(o.weight, 100, 900, DEFAULTS.weight),
    ink: o.ink === '' || isColour(o.ink) ? o.ink : DEFAULTS.ink,
    strip: {
      ...o.strip,
      pass: pick(o.strip.pass, PASSES, DEFAULTS.strip.pass),
      paper: isColour(o.strip.paper) ? o.strip.paper : DEFAULTS.strip.paper,
      second: o.strip.second === '' || isColour(o.strip.second) ? o.strip.second : DEFAULTS.strip.second,
      seconds: num(o.strip.seconds, 0.1, 1.5, DEFAULTS.strip.seconds),
      direction: pick(o.strip.direction, DIRECTIONS, DEFAULTS.strip.direction),
    },
    hero: { ...o.hero, colour: isColour(o.hero.colour) ? o.hero.colour : DEFAULTS.hero.colour, size: num(o.hero.size, 1, 2, DEFAULTS.hero.size) },
    repeat: pick(o.repeat, REPEATS, DEFAULTS.repeat),
    jump: pick(o.jump, JUMPS, DEFAULTS.jump),
    hold: num(o.hold, 0, 10, DEFAULTS.hold),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * Math.min(region.width, region.height) * 0.35, region.width / 5, region.height / 5);

/** The words a line's htmlText marks with <b>, in word order; a line whose words are all marked has none. */
const heroFlags = (line: LyricLine, n: number): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: unknown }).htmlText;
  const flags: boolean[] = [];
  if (typeof html === 'string') {
    let bold = false;
    for (const part of html.split(/(<\/?b>)/i)) {
      if (/^<b>$/i.test(part)) bold = true;
      else if (/^<\/b>$/i.test(part)) bold = false;
      else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
    }
  }
  const out = Array.from({ length: n }, (_, i) => !!flags[i]);
  return out.every(Boolean) ? out.map(() => false) : out;
};

type Sung = { text: string; start: number; end: number; marked: boolean };

/** A line's words with their sung times; a line with no word times has its words spread evenly over its own time. */
const sungWords = (line: LyricLine): Sung[] => {
  const timed = (line.words ?? []).filter(w => w.text.trim());
  const base = timed.length
    ? timed.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }))
    : (() => {
        const texts = line.text.split(/\s+/).filter(Boolean);
        const step = (line.end - line.start) / Math.max(1, texts.length);
        return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
      })();
  const flags = heroFlags(line, base.length);
  return base.map((w, i) => ({ ...w, marked: flags[i] }));
};

/** How long a phrase stays whole to be read: about 0.3 s and 0.12 s a word, a second at least, and `hold` more. */
const readOf = (words: number, hold: number) => Math.max(0.9, 0.3 + 0.12 * words) + hold;

/**
 * A line cut into phrases: one phrase for a line of up to 7 words; a longer one in as many even phrases of up to 7 as
 * the song gives time for (each phrase about 0.7 s or more, its last counted to where it really stays), else fewer.
 */
const phrasesOf = (words: Sung[], stays: number): Sung[][] => {
  const n = words.length;
  const most = Math.ceil(n / PHRASE_WORDS);
  for (let k = most; k > 1; k--) {
    const pieces = Array.from({ length: k }, (_, i) => words.slice(Math.round((i * n) / k), Math.round(((i + 1) * n) / k)));
    const ok = pieces.every((p, i) => (i < k - 1 ? pieces[i + 1][0].start : stays) - p[0].start >= 0.7);
    if (ok) return pieces;
  }
  return [words];
};

/** Rows of word indices, in order, `k` rows whose widest is as narrow as it can be (widths in any one size). */
const partition = (widths: number[], space: number, k: number): number[][] => {
  const n = widths.length;
  const width = (a: number, b: number) => widths.slice(a, b).reduce((s, w) => s + w, 0) + space * (b - a - 1);
  const best: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let i = r; i <= n; i++)
      for (let j = r - 1; j <= i - 1; j++) {
        const v = Math.max(best[r - 1][j], width(j, i));
        if (v < best[r][i]) {
          best[r][i] = v;
          cut[r][i] = j;
        }
      }
  const rows: number[][] = [];
  for (let r = k, i = n; r >= 1; r--) {
    const j = cut[r][i];
    rows.unshift(Array.from({ length: i - j }, (_, x) => j + x));
    i = j;
  }
  return rows;
};

/** A hand-drawn ring round an ellipse: a little more than one turn, its end overshooting outwards. */
const ringOf = (cx: number, cy: number, rx: number, ry: number, seed: number, width: number): Ring => {
  const r = rng(seed);
  const a0 = -Math.PI * (0.6 + 0.25 * r());
  const turns = 1.1 + 0.06 * r();
  const phase = r() * 6.3;
  const tilt = (r() - 0.5) * 0.08;
  const n = 48;
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const a = a0 + u * turns * 2 * Math.PI;
    const f = 1.0 + 0.03 * Math.sin(2 * a + phase) + 0.06 * u * u;
    const x = rx * f * Math.cos(a);
    const y = ry * f * Math.sin(a);
    pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  let length = 0;
  for (let k = 1; k < pts.length; k++) length += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return { d, length: length * 1.02, width, pts, word: -1 };
};

type Layout = { words: PWord[]; rows: Row[]; key: number; ring: Ring | null; echoes: Echo[] };

/**
 * A phrase laid out centred in `box`: its words in 1 to 3 rows in its own order (more only when the words would
 * otherwise fall under the size floor), the key row (the one with the first marked word, else the shortest) bigger
 * than the rest. The first marked word of a line gets room for its ring beside it and above and below its row, so
 * the ring never crosses a letter. Sizes come from the region: never above `size`, smaller until it fits.
 */
const layoutOf = (
  texts: string[],
  marked: boolean[],
  ringAt: number,
  box: { x: number; y: number; width: number; height: number },
  o: Options,
  short: number,
  measure: Measure,
  seed: number,
  repeat: Options['repeat'],
  groups: number[][] | null = null,
): Layout => {
  const n = texts.length;
  const REF = 100;
  const w1 = texts.map(t => measure(t, REF) / REF);
  const space = Math.max(measure(' ', REF) / REF, 0.22);
  const cap = o.size * short;
  const floor = FLOOR * short;
  const preferred = groups ? groups.length : n <= 2 ? 1 : n <= 5 ? 2 : 3;
  type Try = { rows: number[][]; key: number; scale: number[]; size: number; rowW1: number[]; gaps: number[][]; heights: number[] };
  /** `k` rows; joined lines each start a row of their own, the extra rows going to the widest lines. */
  const rowsOf = (k: number): number[][] => {
    if (!groups) return partition(w1, space, k);
    const per = groups.map(() => 1);
    const width = (g: number[]) => g.reduce((s, i) => s + w1[i], 0) + space * (g.length - 1);
    for (let extra = k - groups.length; extra > 0; extra--) {
      let best = -1;
      groups.forEach((g, gi) => {
        if (per[gi] < g.length && (best < 0 || width(g) / per[gi] > width(groups[best]) / per[best])) best = gi;
      });
      if (best < 0) break;
      per[best]++;
    }
    return groups.flatMap((g, gi) => partition(g.map(i => w1[i]), space, per[gi]).map(r => r.map(x => g[x])));
  };
  const tryRows = (k: number): Try => {
    const rows = rowsOf(k);
    const markedRow = rows.findIndex(r => r.some(i => marked[i]));
    const key = rows.length < 2 ? 0 : markedRow >= 0 ? markedRow : rows.reduce((best, r, i) => (r.reduce((s, x) => s + texts[x].length, 0) <= rows[best].reduce((s, x) => s + texts[x].length, 0) ? i : best), 0);
    const scale = rows.map((_, i) => (i === key && rows.length > 1 ? o.hero.size : markedRow === i ? o.hero.size : 1));
    // the gap before each word of each row, per unit of size; a ring's word gets room on both sides
    const gaps = rows.map((r, ri) =>
      r.map((i, j) => {
        const ring = (k: number) => (k === ringAt ? (RING.rx * RING.max - 0.5) * w1[k] + RING.rxSize * RING.max + 0.06 : 0);
        return j === 0 ? 0 : space + ring(i) + ring(r[j - 1]);
      }),
    );
    const rowW1 = rows.map((r, ri) => {
      const s = scale[ri];
      const ringEnds = (r[0] === ringAt ? 1 : 0) + (r[r.length - 1] === ringAt ? 1 : 0);
      const ringW = ringAt >= 0 ? (RING.rx * RING.max - 0.5) * w1[ringAt] + RING.rxSize * RING.max + 0.04 : 0;
      return s * (r.reduce((sum, i) => sum + w1[i], 0) + gaps[ri].reduce((a, b) => a + b, 0) + ringEnds * ringW);
    });
    const ringRow = rows.findIndex(r => r.includes(ringAt));
    const heights = rows.map((_, ri) => scale[ri] * (PITCH + (ri === ringRow ? 2 * (RING.ry * RING.max - 0.5) - (PITCH - 1) + 0.06 : 0)));
    const size = Math.min(cap, box.width / Math.max(...rowW1), box.height / heights.reduce((a, b) => a + b, 0));
    return { rows, key, scale, size, rowW1, gaps, heights };
  };
  let best: Try | null = null;
  for (let k = groups ? groups.length : 1; k <= n; k++) {
    if (k > Math.max(3, groups?.length ?? 0) && best && best.size >= floor) break;
    const t = tryRows(k);
    const better = !best || t.size > best.size * 1.03 || (Math.abs(t.size - best.size) <= best.size * 0.03 && Math.abs(k - preferred) < Math.abs(best.rows.length - preferred));
    if (better) best = t;
  }
  const L = best!;
  const size = L.size;
  const total = L.heights.reduce((a, b) => a + b, 0) * size;
  let top = box.y + (box.height - total) / 2;
  const cx = box.x + box.width / 2;
  const words: PWord[] = new Array(n);
  const ringRow = L.rows.findIndex(r => r.includes(ringAt));
  const rows: Row[] = L.rows.map((r, ri) => {
    const s = size * L.scale[ri];
    const h = L.heights[ri] * size;
    const w = L.rowW1[ri] * size;
    let x = cx - w / 2;
    const ringW = ringAt >= 0 ? s * ((RING.rx * RING.max - 0.5) * w1[ringAt] + RING.rxSize * RING.max + 0.04) : 0;
    if (r[0] === ringAt) x += ringW;
    const y = top + (h - s) / 2;
    r.forEach((i, j) => {
      x += L.gaps[ri][j] * s;
      words[i] = { text: texts[i], x, y, w: w1[i] * s, size: s, row: ri, marked: marked[i], hero: marked[i], lineAt: 0 };
      x += w1[i] * s;
    });
    top += h;
    return { words: r, size: s, x: cx - w / 2, y, w, land: -Infinity, swell: 0, slam: SLAM };
  });
  let ring: Ring | null = null;
  if (ringAt >= 0 && ringRow >= 0) {
    const hw = words[ringAt];
    ring = { ...ringOf(hw.x + hw.w / 2, hw.y + hw.size / 2, RING.rx * hw.w + RING.rxSize * hw.size, RING.ry * hw.size, seed, Math.max(2, 0.07 * hw.size)), word: ringAt };
  }
  // repeat rows: the key row again, fainter, above and below the phrase where the region has room
  const echoes: Echo[] = [];
  if (repeat === 'always' || (repeat === 'sparing' && rows.length === 1 && n <= 3)) {
    const kr = rows[L.key];
    const text = kr.words.map(i => texts[i]).join(' ');
    // centred on the row (its own spacing, not the ring's room)
    const ex = kr.x + kr.w / 2 - measure(text, kr.size) / 2;
    const pitch = kr.size * PITCH;
    const above = rows[0].y - (L.heights[0] * size - rows[0].size) / 2;
    const below = rows[rows.length - 1].y + rows[rows.length - 1].size + (L.heights[rows.length - 1] * size - rows[rows.length - 1].size) / 2;
    for (let j = 1; j <= 2; j++) {
      const alpha = j === 1 ? 0.24 : 0.11;
      const ya = above - j * pitch + (pitch - kr.size);
      // above the first row only on a one-row phrase, so the phrase still reads from its first row down
      if (rows.length === 1 && ya >= box.y - kr.size * 0.2) echoes.push({ x: ex, y: ya, size: kr.size, text, alpha });
      const yb = below + (j - 1) * pitch + (pitch - kr.size);
      if (yb + kr.size <= box.y + box.height + kr.size * 0.2) echoes.push({ x: ex, y: yb, size: kr.size, text, alpha });
    }
  }
  return { words, rows, key: L.key, ring, echoes };
};

/** The beat nearest to t within SNAP, else t. */
const snapped = (t: number, beats: number[]): number => {
  let best = t;
  let gap = SNAP;
  for (const b of beats)
    if (Math.abs(b - t) <= gap) {
      gap = Math.abs(b - t);
      best = b;
    }
  return best;
};

type Draft = Layout & {
  lineId: string;
  id: string;
  first: number;
  sungEnd: number;
  read: number;
  rowTimes: number[];
  heroLine: boolean;
  lineStart: boolean;
  /** A joined phrase's rows land at these times (its first row with the phrase); null for a phrase of one line. */
  forced: number[] | null;
};

/**
 * The whole plan. Each line is cut into phrases (a long one into a few, as the song gives time), each laid out on its
 * own. Then the passes, in order: a phrase comes in on a strip that starts up to 0.2 s before it is sung; it stays
 * whole for its reading time (about 0.3 s and 0.12 s a word, a second at least, and `hold` more), and leaves on the
 * strip that brings the next phrase when that comes soon enough, else on a strip of its own. At a handover the old
 * phrase is whole for at least 0.25 s and is covered no later than 0.2 s into the next phrase's time; the strip's
 * time is an upper bound that shortens (to a third of the phrase's time, 3 frames at least) when the song is fast.
 * With `jump: 'rows'` a phrase's later rows land as they are sung, on a beat when one is within 0.08 s, when the
 * phrase has time to be read after its last row. Nothing shows before 0 s or on the song's last frame.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = checked(options);
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = ((manifest as Manifest).beats?.list ?? []).map(b => (typeof b === 'number' ? b : b?.t)).filter((t): t is number => Number.isFinite(t));
  const minPass = 3 / fps;

  // ---- phrases, laid out
  const sung = [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .map(line => ({ line, words: sungWords(line) }))
    .filter(s => s.words.length);
  const drafts: Draft[] = [];
  const slam2 = 2 / fps;
  const cut = sung.map(({ line, words }, li) => {
    const sungEnd = Math.max(line.end, ...words.map(w => w.end));
    const nextFirst = sung[li + 1]?.words[0].start;
    const stays = nextFirst ?? sungEnd + readOf(Math.min(words.length, PHRASE_WORDS), o.hold);
    return { line, words, sungEnd, pieces: phrasesOf(words, stays) };
  });
  /**
   * Lines that come faster than a phrase can be shown are joined into one phrase on screen, a row (or more) a line,
   * each later line landing just before it is sung, so the phrase is whole from its last line until the next arrives:
   * its lateness never carries over to the next. A line joins while the phrase would otherwise be whole for under
   * 0.25 s (a cut handover, 2 frames), up to 4 rows.
   */
  const wholeIf = (from: number, to: number): number => {
    const next = cut[to + 1]?.words[0].start ?? Infinity;
    const lastFirst = cut[to].words[0].start;
    // a later line lands just before it is sung, or with the phrase when that comes late (by up to JOIN_LATE)
    const lastLand = Math.max(lastFirst - ROW_EARLY, cut[from].words[0].start + JOIN_LATE);
    return from === to ? next - slam2 - lastFirst : next + JOIN_LATE - lastLand - 2 * slam2;
  };
  const joinable = (li: number) => cut[li].pieces.length === 1;
  for (let li = 0; li < cut.length; ) {
    let to = li;
    if (joinable(li))
      while (
        to + 1 < cut.length &&
        joinable(to + 1) &&
        wholeIf(li, to) < MIN_WHOLE &&
        to + 1 - li + 1 <= MOST_ROWS &&
        cut[to + 1].words[0].start - cut[to].words[0].start < 2 * MIN_WHOLE + 2 * slam2
      )
        to++;
    if (to > li) {
      // a joined phrase
      const lines = cut.slice(li, to + 1);
      const words = lines.flatMap(c => c.words);
      const groups: number[][] = [];
      let at = 0;
      for (const c of lines) {
        groups.push(c.words.map((_, j) => at + j));
        at += c.words.length;
      }
      const firstMarked = words.findIndex(w => w.marked);
      const ringAt = o.hero.ring ? firstMarked : -1;
      const id = `${lines[0].line.id}+${lines.length - 1}`;
      const texts = words.map(w => w.text.toLocaleUpperCase());
      const lay = layoutOf(texts, words.map(w => w.marked), ringAt, box, o, short, measure, hash(id + words.map(w => w.text).join(' ')), o.repeat, groups.length <= MOST_ROWS ? groups : null);
      const lineOf = (i: number) => groups.findIndex(g => g.includes(i));
      for (const [i, w] of lay.words.entries()) w.lineAt = lines[lineOf(i)].words[0].start;
      const rowTimes = lay.rows.map(r => words[r.words[0]].start);
      const forced: number[] = [];
      // a line's own later rows jump in as sung only when the phrase still stands whole after them before the next
      // arrives; else they come with their line (a line that starts before the last has been sung is never lost)
      const nextFirst = cut[to + 1]?.words[0].start ?? Infinity;
      lay.rows.forEach((r, ri) => {
        const g = lineOf(r.words[0]);
        const startsLine = ri === 0 || lineOf(lay.rows[ri - 1].words[0]) !== g;
        const lineLand = ri === 0 ? -Infinity : lines[g].words[0].start - ROW_EARLY;
        const jumpAt = snapped(rowTimes[ri], beats);
        // (and never after the next line of the phrase, which would then come in late)
        const nextLine = g + 1 < lines.length ? lines[g + 1].words[0].start - ROW_EARLY : Infinity;
        const jumps = o.jump === 'rows' && jumpAt + 2 * slam2 + MIN_WHOLE <= nextFirst && jumpAt <= nextLine;
        const land = ri === 0 ? -Infinity : startsLine ? lineLand : jumps ? Math.max(forced[ri - 1], jumpAt) : forced[ri - 1];
        forced.push(ri === 0 ? -Infinity : Math.max(land, forced[ri - 1] ?? -Infinity));
      });
      drafts.push({
        ...lay,
        id,
        lineId: lines[0].line.id,
        first: words[0].start,
        sungEnd: lines[lines.length - 1].sungEnd,
        read: readOf(words.length, o.hold),
        rowTimes,
        heroLine: words.some(w => w.marked),
        lineStart: true,
        forced,
      });
    } else {
      const { line, words, sungEnd, pieces } = cut[li];
      const firstMarked = words.findIndex(w => w.marked);
      let at = 0;
      for (const [pi, phrase] of pieces.entries()) {
        const texts = phrase.map(w => w.text.toLocaleUpperCase());
        const ringAt = o.hero.ring && firstMarked >= at && firstMarked < at + phrase.length ? firstMarked - at : -1;
        const id = `${line.id}#${pi}`;
        const lay = layoutOf(texts, phrase.map(w => w.marked), ringAt, box, o, short, measure, hash(id + line.text), o.repeat);
        for (const w of lay.words) w.lineAt = phrase[0].start;
        drafts.push({
          ...lay,
          id,
          lineId: line.id,
          first: phrase[0].start,
          sungEnd: at + phrase.length === words.length ? sungEnd : Math.max(...phrase.map(w => w.end)),
          read: readOf(phrase.length, o.hold),
          rowTimes: lay.rows.map(r => phrase[r.words[0]].start),
          heroLine: phrase.some(w => w.marked),
          lineStart: pi === 0,
          forced: null,
        });
        at += phrase.length;
      }
    }
    li = to + 1;
  }

  // ---- the passes
  const dirOf = (k: number): 1 | -1 => (o.strip.direction === 'down' ? 1 : o.strip.direction === 'up' ? -1 : k % 2 ? -1 : 1);
  const sBox = (d: { words: PWord[] }, dir: 1 | -1): SBox[] =>
    d.words.map(w => (dir > 0 ? { x0: w.x, x1: w.x + w.w, s0: w.y - region.y, s1: w.y + w.size - region.y } : { x0: w.x, x1: w.x + w.w, s0: region.y + region.height - w.y - w.size, s1: region.y + region.height - w.y }));
  const specFor = (kind: 'through' | 'tear', dir: 1 | -1, old: Draft | null, neu: Draft | null) => {
    const boxes = [...(old ? sBox(old, dir) : []), ...(neu ? sBox(neu, dir) : [])];
    const block: [number, number] | null = boxes.length ? [Math.min(...boxes.map(b => b.s0)), Math.max(...boxes.map(b => b.s1))] : null;
    const spec = passSpec({ kind, dir, region, block, seedText: `${old?.id ?? ''}|${neu?.id ?? ''}`, grain: o.strip.grain, inset: edge });
    // when the new phrase's first row starts to show (its later rows wait for their own time)
    const first = neu ? { words: neu.words.filter(w => w.row === 0) } : null;
    const appear = first ? sharesOf(spec, [], sBox(first, dir)).appear : 0;
    return { spec, shares: { ...sharesOf(spec, old ? sBox(old, dir) : [], neu ? sBox(neu, dir) : []), appear }, cover: coverOf(spec, wordsBox([old, neu])) };
  };
  const D0 = o.strip.seconds * (o.strip.pass === 'tear' ? 1.6 : 1);
  const triesOf = (time: number) =>
    [...new Set([D0, D0 * 0.75, D0 * 0.5, Math.max(minPass, Math.min(D0, time / 3)), minPass].map(d => +Math.max(minPass, d).toFixed(4)))].sort((a, b) => b - a);
  /** A handover with no paper: the old phrase is cut and the new one's rows slam in. */
  const CUT = { touch: 0, gone: 0, whole: 1, appear: 0 };

  /** The landing time of each row after the first (when they land on their own), and when the last has landed. */
  const landings = (d: Draft, deadline: number): number[] => {
    if (d.forced) return d.forced;
    if (o.jump !== 'rows' || d.rows.length < 2) return d.rows.map(() => -Infinity);
    const lands = d.rows.map((_, r) => (r === 0 ? -Infinity : snapped(d.rowTimes[r], beats)));
    const last = Math.max(...lands);
    return last + SLAM + d.read <= deadline ? lands : d.rows.map(() => -Infinity);
  };
  // a landing row comes in a little big, never so big that it leaves the room the type is laid out in
  const swellOf = (r: Row) => {
    const cy = r.y + r.size / 2;
    return Math.max(0, Math.min(0.32, box.width / Math.max(1, r.w) - 1, (cy - box.y) / (r.size / 2) - 1, (box.y + box.height - cy) / (r.size / 2) - 1));
  };
  /** Which handovers matter most for a strip: a line's first phrase, then a phrase with a marked word, then a lone exit. */
  const priorityOf = (key: string): number => {
    const i = +key.slice(1);
    return key[0] === 'x' ? 1 : (drafts[i].lineStart ? 2 : 0) + (drafts[i].heroLine ? 1 : 0);
  };

  /** Every handover in order; `paperFor(key)` says which get a strip (`a<i>`: phrase i arrives, `x<i>`: it leaves alone). */
  const schedule = (paperFor: (key: string) => boolean): { units: Unit[]; passes: Pass[] } => {
    const units: Unit[] = [];
    const passes: Pass[] = [];
    let lastEnd = 0;
    let strips = 0;
    const addPass = (key: string, made: ReturnType<typeof specFor> | null, t0: number, dur: number, old: number | null, neu: number | null) => {
      const paper = !!made;
      passes.push({
        key,
        priority: priorityOf(key),
        paper,
        spec: made?.spec ?? null,
        shares: made?.shares ?? CUT,
        cover: made?.cover ? [t0 + dur * made.cover[0], t0 + dur * made.cover[1]] : null,
        t0,
        dur,
        old,
        neu,
        colour: o.strip.second && strips % 2 ? o.strip.second : o.strip.paper,
      });
      if (paper) strips++;
      lastEnd = t0 + dur;
      return passes.length - 1;
    };

    /** Take unit `u` off alone, no earlier than `at` (and its 0.25 s whole), gone before the song ends. */
    const exitAlone = (u: number, at: number) => {
      const unit = units[u];
      const key = `x${u}`;
      const made = paperFor(key) ? specFor('through', dirOf(strips), drafts[u], null) : null;
      const shares = made?.shares ?? CUT;
      let chosen = { t0: Math.max(Math.min(at, songEnd - 0.002), lastEnd), dur: slam2 };
      if (made)
        for (const D of triesOf(Infinity)) {
          const t0 = Math.min(at, songEnd - 0.002 - D * shares.gone);
          if (t0 + D * shares.touch >= unit.whole + MIN_WHOLE || D === minPass) {
            chosen = { t0: Math.max(t0, lastEnd), dur: D };
            break;
          }
        }
      const k = addPass(key, made, chosen.t0, chosen.dur, u, null);
      unit.leave = k;
      unit.leaving = chosen.t0;
      unit.to = Math.min(chosen.t0 + chosen.dur * shares.gone + 1e-6, songEnd);
    };

    drafts.forEach((d, i) => {
      const next = drafts[i + 1];
      const prev = i > 0 ? units[i - 1] : null;
      const prevDraft = i > 0 ? drafts[i - 1] : null;
      // the previous phrase leaves on its own when this one comes too long after it has been read
      const linked = !!prev && d.first - EARLY <= Math.max(prev.whole + prevDraft!.read, prevDraft!.sungEnd) + BRIDGE;
      if (prev && !linked) exitAlone(i - 1, Math.max(prev.whole + prevDraft!.read, prevDraft!.sungEnd));
      const old = linked ? prevDraft : null;
      const key = `a${i}`;
      const made = paperFor(key) ? specFor(o.strip.pass, dirOf(strips), old, d) : null;
      const shares = made?.shares ?? CUT;
      const time = (next ? next.first : d.sungEnd + d.read) - d.first;
      const lands = landings(d, next ? next.first : Infinity);
      // where this phrase's own time runs out, roughly: the spare time of a handover is shared by word count
      const newEnd = next ? next.first : d.sungEnd + d.read;
      let chosen: { t0: number; dur: number } | null = null;
      const tries = made ? triesOf(time) : [slam2];
      for (const D of tries) {
        // a strip that would show the new phrase only after it is sung is too long here
        if (D * shares.appear > EARLY + 1e-9 && D !== tries[tries.length - 1]) continue;
        const lo = Math.max(0, lastEnd, d.first - EARLY, prev && linked ? prev.whole + MIN_WHOLE - D * shares.touch : -Infinity);
        // the old phrase is covered, and the new one first shows, no later than 0.2 s into the new one's time
        const hi = Math.min(d.first + LATE - D * shares.appear, prev && linked ? d.first + LATE - D * shares.gone : Infinity);
        const ideal = Math.max(d.first - D * shares.whole, d.first - EARLY);
        let target = ideal;
        if (prev && linked) {
          const soft = prev.whole + prevDraft!.read - D * shares.touch;
          const spare = newEnd - prev.whole - D * (shares.whole - shares.touch);
          const share = prev.whole + (spare * prevDraft!.words.length) / (prevDraft!.words.length + d.words.length) - D * shares.touch;
          // reading time is wanted, never paid for in lateness: the new phrase shows by the time it is sung
          target = Math.min(Math.max(ideal, soft), share, d.first - D * shares.appear);
        }
        if (lo <= hi + 1e-9) {
          const t0 = Math.max(lo, Math.min(hi, target));
          // a strip still passing when the next phrase is due would make that one late: a shorter one, then
          if (next && t0 + D > next.first + LATE - 2 * slam2 && D !== tries[tries.length - 1]) continue;
          chosen = { t0, dur: D };
          break;
        }
      }
      // no length keeps both rules: lateness does not give, so the old phrase's whole time does (the last lever)
      if (!chosen) {
        const D = tries[tries.length - 1];
        const lo = Math.max(0, lastEnd, d.first - EARLY);
        const hi = d.first + LATE - D * shares.appear;
        chosen = { t0: Math.max(lo, Math.min(hi, prev ? prev.whole + MIN_WHOLE - D * shares.touch : -Infinity)), dur: D };
        if (prev) {
          prev.short = true;
          // its words are never lost: rows that would land too late to be seen whole come in sooner
          const by = chosen.t0 + D * shares.touch - 2 / fps;
          if (prev.whole > by) {
            for (const r of prev.rows) if (r.land > -Infinity && r.land + r.slam > by) r.land = Math.max(prev.from, by - r.slam);
            prev.whole = Math.max(prev.from, ...prev.rows.map(r => (r.land > -Infinity ? r.land + r.slam : -Infinity)), passes[prev.arrive].t0 + passes[prev.arrive].dur * passes[prev.arrive].shares.whole);
          }
        }
      }
      const { t0, dur } = chosen;
      const k = addPass(key, made, t0, dur, old ? i - 1 : null, i);
      if (prev && linked) {
        prev.leave = k;
        prev.leaving = t0;
        prev.to = Math.min(t0 + dur * shares.gone + 1e-6, songEnd);
      }
      const revealed = t0 + dur * shares.whole;
      // rows that land with the cut, or a joined phrase's lines, slam in over 2 frames; a jumping row over SLAM
      const rows = d.rows.map((r, ri) => ({ ...r, land: lands[ri] > (d.forced ? t0 : revealed) ? lands[ri] : made ? -Infinity : t0, swell: swellOf(r), slam: d.forced || !(lands[ri] > revealed) ? slam2 : SLAM }));
      const whole = Math.max(revealed, ...rows.map(r => (r.land > -Infinity ? r.land + r.slam : -Infinity)));
      units.push({ id: d.id, lineId: d.lineId, words: d.words.map(w => ({ ...w })), rows, key: d.key, ring: d.ring, ringFor: 0.3, echoes: d.echoes, first: d.first, sungEnd: d.sungEnd, from: t0, whole, leaving: Infinity, to: Infinity, arrive: k, leave: -1, short: false });
    });
    if (units.length) {
      const u = units.length - 1;
      exitAlone(u, Math.max(units[u].whole + drafts[u].read, drafts[u].sungEnd));
    }
    return { units, passes };
  };

  // ---- strips are a rhythm, not a flicker: never more than 4 paper on/off changes (2 strips) in any second, and paper
  // over the words for at most 40 % of any 2 seconds. The strips go to line starts and marked phrases first; a
  // handover that loses its strip is a cut, the new phrase's rows slamming in.
  const broken = (ps: Pass[]): Pass[] | null => {
    const paper = ps.filter(x => x.paper);
    const events = paper.flatMap(x => [{ t: x.t0, x }, { t: x.t0 + x.dur, x }]).sort((a, b) => a.t - b.t);
    for (let i = 0; i + 4 < events.length; i++) if (events[i + 4].t - events[i].t <= 1 + 1 / 30) return events.slice(i, i + 5).map(e => e.x);
    const covers = paper.filter(x => x.cover);
    for (const c of covers)
      for (const x of [c.cover![0], c.cover![1] - 2]) {
        const inside = covers.filter(d => d.cover![1] > x && d.cover![0] < x + 2);
        const sum = inside.reduce((n, d) => n + Math.min(x + 2, d.cover![1]) - Math.max(x, d.cover![0]), 0);
        if (sum > 0.8 - 0.03) return inside;
      }
    return null;
  };
  const all = schedule(() => true);
  const kept: Pass[] = [];
  for (const c of all.passes.filter(x => x.paper).sort((a, b) => b.priority - a.priority || a.t0 - b.t0)) if (!broken([...kept, c])) kept.push(c);
  const keys = new Set(kept.map(x => x.key));
  let result = schedule(k => keys.has(k));
  for (let n = 0; n < 60; n++) {
    const bad = broken(result.passes);
    if (!bad) break;
    const drop = [...bad].sort((a, b) => a.priority - b.priority || b.t0 - a.t0)[0];
    keys.delete(drop.key);
    result = schedule(k => keys.has(k));
  }
  const { units, passes } = result;

  // ---- the ring draws on within the first third of the time the phrase stands whole (2 frames at least)
  for (const u of units) {
    const leave = passes[u.leave];
    const touch = leave ? leave.t0 + leave.dur * leave.shares.touch : u.whole + 0.9;
    u.ringFor = clamp((touch - u.whole) / 3, 2 / fps, 0.3);
  }

  // ---- the hero colour is an emphasis, not a rhythm: at most 3 changes a second, else the colour waits
  let lastColour = -Infinity;
  units.forEach((u, i) => {
    if (!drafts[i].heroLine) return;
    if (u.whole - lastColour < 1 / 3) for (const w of u.words) w.hero = false;
    else lastColour = u.whole;
  });
  return { units: units.filter(u => u.to > u.from), passes, options: o };
};

/** How a phrase stands at a moment: the clip of a pass over it (null for none), and each row's landing (0 to 1, -1 not yet). */
export type Live = { unit: Unit; clip: string | null; rows: number[]; ring: number; drift: number };

/** Where in a pass a time is, 0 to 1, or null outside it. */
const uOf = (p: Pass, t: number): number | null => (t >= p.t0 && t < p.t0 + p.dur ? (t - p.t0) / Math.max(1e-6, p.dur) : null);

const rowState = (r: Row, t: number): number => (r.land === -Infinity ? 1 : t < r.land ? -1 : clamp((t - r.land) / r.slam));

/** The phrases that show at song time t, with what covers them. */
export const liveAt = (p: StylePlan, t: number): Live[] =>
  p.units
    .filter(u => t >= u.from && t < u.to)
    .map(unit => {
      const arrive = p.passes[unit.arrive];
      const leave = unit.leave >= 0 ? p.passes[unit.leave] : null;
      const ua = uOf(arrive, t);
      const ul = leave ? uOf(leave, t) : null;
      const clip = ua !== null && arrive.spec ? clipAt(arrive.spec, ua, 'new') : ul !== null && leave?.spec ? clipAt(leave.spec, ul, 'old') : null;
      const holdFrom = unit.whole;
      const holdTo = Math.max(holdFrom + 0.01, Math.min(unit.leaving, holdFrom + 4));
      return {
        unit,
        clip,
        rows: unit.rows.map(r => rowState(r, t)),
        ring: unit.ring ? clamp((t - unit.whole) / unit.ringFor) : 0,
        drift: clamp((t - holdFrom) / (holdTo - holdFrom)),
      };
    });

/** The strips passing at song time t: their paper, white torn edges and specks as paths, and their colour. */
export const papersAt = (p: StylePlan, t: number): { paper: string; fibre: string; specks: string; colour: string; key: number }[] =>
  p.passes.flatMap((pass, key) => {
    const u = uOf(pass, t);
    return u === null || !pass.spec ? [] : [{ ...paperAt(pass.spec, u), colour: pass.colour, key }];
  });

/** The boxes the paper spans at song time t (each piece's band across the strip), in frame pixels. */
export const paperBoxesAt = (p: StylePlan, t: number): { x0: number; x1: number; y0: number; y1: number }[] =>
  p.passes.flatMap(pass => {
    const u = uOf(pass, t);
    return u === null || !pass.spec ? [] : bandsAt(pass.spec, u);
  });

/** The box round every word of the given phrases, in frame pixels; null for none. */
export const wordsBox = (ds: ({ words: PWord[] } | null)[]): { x0: number; x1: number; y0: number; y1: number } | null => {
  const ws = ds.flatMap(d => d?.words ?? []);
  return ws.length ? { x0: Math.min(...ws.map(w => w.x)), x1: Math.max(...ws.map(w => w.x + w.w)), y0: Math.min(...ws.map(w => w.y)), y1: Math.max(...ws.map(w => w.y + w.size)) } : null;
};

/** A landing row's scale: in big (by up to `swell`) and settling to its size. */
export const slamScale = (k: number, swell: number) => 1 + swell * (1 - k) * (1 - k);

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, around the part of it the strips
 * leave showing (a landing row's scale applied); [] when nothing shows. The paper, the ring, the ghost and the repeat
 * rows are not lyric text in their own right, so they have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, rows }) => {
    if (t < unit.from || t >= unit.to) return [];
    const arrive = p.passes[unit.arrive];
    const leave = unit.leave >= 0 ? p.passes[unit.leave] : null;
    const ua = uOf(arrive, t);
    const ul = leave ? uOf(leave, t) : null;
    return unit.words.flatMap((w): TextBox[] => {
      const k = rows[w.row];
      if (k < 0) return [];
      const r = unit.rows[w.row];
      const sc = slamScale(k, r.swell);
      const rcx = r.x + r.w / 2;
      const rcy = r.y + r.size / 2;
      const x = rcx + (w.x - rcx) * sc;
      const y = rcy + (w.y - rcy) * sc;
      const bw = w.w * sc;
      const bh = w.size * sc;
      const pass = ua !== null ? arrive : ul !== null ? leave : null;
      if (!pass?.spec) return [{ x, y, w: bw, h: bh, text: w.text }];
      const s = pass.spec;
      const sb: SBox = s.dir > 0 ? { x0: x, x1: x + bw, s0: y - s.ry, s1: y + bh - s.ry } : { x0: x, x1: x + bw, s0: s.ry + s.rh - y - bh, s1: s.ry + s.rh - y };
      const st = stateAt(s, ua !== null ? ua : ul!);
      const part = ua !== null ? newShows(st, sb) : oldShows(st, sb);
      if (!part) return [];
      const [a, b] = s.dir > 0 ? [s.ry + part[0], s.ry + part[1]] : [s.ry + s.rh - part[1], s.ry + s.rh - part[0]];
      return b - a > 0.01 ? [{ x, y: a, w: bw, h: b - a, text: w.text }] : [];
    });
  });
