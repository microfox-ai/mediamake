// soft-reveal's plan: where every letter sits, and where the soft front is at every moment. Pure, with no JSX, so it
// is tested in node with a stand-in measure; index.tsx only draws what `piecesAt` says for the current frame.
//
// A line is one row of letters (two or three rows when it will not fit), each letter placed from its own x within
// the row. One soft front travels along the line in reading order, in the line's own pixels `u` (a row is `RW` wide,
// the next row follows it). Behind the front a letter is sharp and whole, inside its width it comes up from blur (or
// from nothing), ahead of it nothing shows. The same front takes the old line out ahead of it as it brings the next
// one in, in place, so one pass is the exit of one line and the entrance of the next.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, DEFAULTS, DIRECTIONS, FRONTS, type Front, type Options } from './options.ts';

/** A letter (a grapheme), or a whole word where splitting would break its script, placed in frame pixels. */
export type Piece = { text: string; x: number; y: number; w: number; row: number; word: number; hero: boolean; u: number };
/** A row of a line: its left edge and top, in frame pixels, and its width. */
export type Row = { x: number; y: number; w: number };
/** The front: where it is (`u`, along the line) at each of its times, and how wide its soft edge is. */
export type Sweep = { t: number[]; u: number[]; width: number };
/** A line as it is drawn: its pieces, rows and size, the front that brings it in and the front that takes it out. */
export type Screen = { id: string; pieces: Piece[]; rows: Row[]; size: number; enter: Sweep; exit: Sweep; from: number; to: number };
export type StylePlan = { screens: Screen[]; front: Front; blur: number; edge: number; boxWidth: number; boxX: number; rtl: boolean; songEnd: number };

/** Rows sit this many times the size apart. */
export const PITCH = 1.15;
/** Below this share of the wanted size a line goes on to the next row count rather than shrink. */
const READABLE = 0.62;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (c: number) => c * c * (3 - 2 * c);
const pick = <T extends string>(v: unknown, choices: readonly T[], d: T): T => (choices.includes(v as T) ? (v as T) : d);

/** The options as a plan can trust them: a value of the wrong kind, an unknown choice or one out of range gives the default's. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    size: clamp(o.size, 8, 800),
    font: o.font || DEFAULTS.font,
    weight: clamp(o.weight, 100, 900),
    caps: o.caps,
    align: pick(o.align, ALIGNS, DEFAULTS.align),
    front: pick(o.front, FRONTS, DEFAULTS.front),
    direction: pick(o.direction, DIRECTIONS, DEFAULTS.direction),
    sweep: { in: clamp(o.sweep.in, 0.1, 3), out: clamp(o.sweep.out, 0.1, 3), width: clamp(o.sweep.width, 0.05, 1.5) },
    blur: clamp(o.blur, 0, 1),
    hold: clamp(o.hold, 0, 5),
    lead: clamp(o.lead, 0, 0.2),
    follow: o.follow,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * 0.3, region.width / 12, region.height / 12);

/** The front's position (along the line, px) at song time t. */
export const frontAt = (s: Sweep, t: number): number => {
  const n = s.t.length;
  if (t <= s.t[0]) return s.u[0];
  if (t >= s.t[n - 1]) return s.u[n - 1];
  let i = 1;
  while (s.t[i] < t) i++;
  const k = (t - s.t[i - 1]) / Math.max(1e-9, s.t[i] - s.t[i - 1]);
  return s.u[i - 1] + (s.u[i] - s.u[i - 1]) * k;
};
/** How far the front has passed a piece at `u`: 0 not reached, 1 well behind it. */
export const passed = (pos: number, u: number, width: number): number => clamp((pos - u) / width + 0.5);

/** The words of a line that its metadata marks (a `<b>` run), as bare lower-case words. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b[^>]*>([\s\S]*?)<\/b>/gi))
    for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) out.add(bare(w));
  return out;
};
const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

const SEGMENTER = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** Scripts whose letters stand alone: a word in any other script (Telugu, Arabic, Thai...) is kept whole. */
const SPLITS = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{N}\p{P}\p{S}\p{M}]+$/u;
/** A word's letters as [start, end) character offsets: one piece for the whole word where splitting would break it. */
const lettersOf = (word: string): [number, number][] => {
  if (!SEGMENTER || !SPLITS.test(word)) return [[0, word.length]];
  const out: [number, number][] = [];
  for (const g of SEGMENTER.segment(word)) out.push([g.index, g.index + g.segment.length]);
  return out.length ? out : [[0, word.length]];
};

/** What a line looks like, worked out once: the words in rows, every piece placed, and the times its words begin. */
type Prep = {
  line: LyricLine;
  pieces: Piece[];
  rows: Row[];
  size: number;
  /** The widest row, px. */
  width: number;
  uMin: number;
  uMax: number;
  /** Each word's leading edge along the line (u) and the time it is sung. */
  wordU: number[];
  wordT: number[];
  /** How long the sweep takes, in and out. */
  din: number;
  dout: number;
  /** The least time to read the line once it is whole. */
  read: number;
};

const prepare = (line: LyricLine, region: Region, o: Options, measure: Measure, edge: number): Prep => {
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const text = o.caps ? line.text.toUpperCase() : line.text;
  const words = text.split(/\s+/).filter(Boolean);
  const heroes = heroWords(line);
  // widths at any size are the width at the wanted size, scaled: one measure of each text while the size is searched
  const wide = (s: string, size: number) => (measure(s, o.size) * size) / o.size;
  const greedy = (width: number, size: number): string[] => {
    const rows: string[] = [];
    for (const w of words) {
      const last = rows[rows.length - 1];
      if (last !== undefined && wide(`${last} ${w}`, size) <= width) rows[rows.length - 1] = `${last} ${w}`;
      else rows.push(w);
    }
    return rows;
  };
  /** The words in at most n rows, as even as can be, or null when they will not stay inside the box at this size. */
  const rowsIn = (n: number, size: number): string[] | null => {
    const total = wide(words.join(' '), size);
    let rows: string[];
    if (n === 1) rows = [words.join(' ')];
    else {
      let lo = Math.max(...words.map(w => wide(w, size)));
      let hi = total;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (greedy(mid, size).length <= n) hi = mid;
        else lo = mid;
      }
      rows = greedy(hi, size);
    }
    if (rows.length > n || rows.length * size * PITCH > box.height) return null;
    return Math.max(...rows.map(r => wide(r, size))) <= box.width ? rows : null;
  };
  const sizeFor = (n: number): { size: number; rows: string[] } | null => {
    if (!rowsIn(n, 4)) return null;
    if (rowsIn(n, o.size)) return { size: o.size, rows: rowsIn(n, o.size)! };
    let lo = 4;
    let hi = o.size;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (rowsIn(n, mid)) lo = mid;
      else hi = mid;
    }
    return { size: lo, rows: rowsIn(n, lo)! };
  };
  // one row when it fits at a readable size, else two, else three (smaller until they fit)
  let chosen: { size: number; rows: string[] } | null = null;
  for (let n = 1; n <= 3 && !chosen; n++) {
    const c = sizeFor(n);
    if (c && (c.size >= o.size * READABLE || n === 3)) chosen = c;
  }
  if (!chosen) chosen = { size: 4, rows: greedy(box.width, 4).slice(0, 3) };
  const size = chosen.size;
  const rowText = chosen.rows;
  const top = box.y + (box.height - rowText.length * size * PITCH) / 2 + (size * (PITCH - 1)) / 2;
  const hasTimes = line.words?.length === words.length;
  const span = Math.max(0.1, line.end - line.start);
  const wordT = words.map((_, k) => (hasTimes ? line.words[k].start : line.start + (k * span) / words.length));
  const pieces: Piece[] = [];
  const rows: Row[] = [];
  let wordIndex = 0;
  const rtl = o.direction === 'rtl';
  rowText.forEach((rt, r) => {
    const rw = measure(rt, size);
    const x0 = o.align === 'right' ? box.x + box.width - rw : box.x + (box.width - rw) / 2;
    const y = top + r * size * PITCH;
    rows.push({ x: x0, y, w: rw });
    const prefix = (k: number) => (k <= 0 ? 0 : measure(`${rt.slice(0, k)}|`, size) - measure('|', size));
    let at = 0;
    for (const word of rt.split(' ')) {
      if (!word) {
        at += 1;
        continue;
      }
      for (const [a, b] of lettersOf(word)) {
        const x = x0 + prefix(at + a);
        const w = Math.max(0, x0 + prefix(at + b) - x);
        const cx = x + w / 2;
        const u = r * box.width + (rtl ? box.x + box.width - cx : cx - box.x);
        pieces.push({ text: word.slice(a, b), x, y, w, row: r, word: wordIndex, hero: heroes.has(bare(line.text.split(/\s+/).filter(Boolean)[wordIndex] ?? '')), u });
      }
      at += word.length + 1;
      wordIndex++;
    }
  });
  const wordU = words.map((_, k) => Math.min(...pieces.filter(p => p.word === k).map(p => p.u - p.w / 2)));
  const T = Math.max(0.1, line.end - line.start);
  return {
    line,
    pieces,
    rows,
    size,
    width: Math.max(...rows.map(r => r.w), 1),
    uMin: Math.min(...pieces.map(p => p.u - p.w / 2)),
    uMax: Math.max(...pieces.map(p => p.u + p.w / 2)),
    wordU,
    wordT,
    din: Math.max(0.12, Math.min(o.sweep.in, T / 3)),
    dout: Math.max(0.12, Math.min(o.sweep.out, T / 3)),
    read: 0.3 + 0.12 * words.length,
  };
};

/** A front that goes from `p0` to `p1` over `d` seconds from t0, easing a little at both ends. */
const sweepOf = (t0: number, d: number, p0: number, p1: number, width: number): Sweep => {
  const t: number[] = [];
  const u: number[] = [];
  for (let i = 0; i <= 6; i++) {
    const k = i / 6;
    t.push(t0 + d * k);
    u.push(p0 + (p1 - p0) * (0.7 * k + 0.3 * smooth(k)));
  }
  return { t, u, width };
};

/**
 * The soft edge's width in px: a share of the widest row, never narrower than about one letter and a half. A
 * wide edge makes a feather over the whole line.
 */
const widthOf = (o: Options, ...ps: Prep[]): number => Math.max(1.2 * Math.max(...ps.map(p => p.size)), o.sweep.width * Math.max(...ps.map(p => p.width)));

/**
 * The front that brings `next` in from `t0`, taking `old` out ahead of it when there is one (they share the front
 * and its line of travel). With `follow` it keeps to the next line's word times: it arrives at each word as it is
 * sung (a word already sung when it starts arrives with it), and is through the line shortly after the last begins.
 */
const enterSweep = (next: Prep, old: Prep | null, t0: number, o: Options, d: number): Sweep => {
  const width = widthOf(o, next, ...(old ? [old] : []));
  const p0 = Math.min(next.uMin, old ? old.uMin : Infinity) - width / 2;
  const p1 = Math.max(next.uMax, old ? old.uMax : -Infinity) + width / 2;
  if (!o.follow) return sweepOf(t0, d, p0, p1, width);
  // the line's own words, as sung (the first arrives at t0, a word already sung arrives with it)
  const shift = t0 - (next.wordT[0] - o.lead);
  const at: number[] = [];
  next.wordT.forEach((w, k) => at.push(Math.max(w - o.lead + Math.max(0, shift), k ? at[k - 1] + 0.03 : t0)));
  const t: number[] = [];
  const u: number[] = [];
  const push = (tt: number, uu: number) => {
    if (t.length && tt <= t[t.length - 1]) tt = t[t.length - 1] + 0.005;
    t.push(tt);
    u.push(Math.max(uu, u.length ? u[u.length - 1] : -Infinity));
  };
  push(Math.max(0, at[0] - 0.05), Math.min(p0, next.wordU[0] - width / 2));
  next.wordU.forEach((wu, k) => push(at[k], Math.min(wu, p1)));
  const lastDur = next.line.words?.length === next.wordT.length ? next.line.words[next.wordT.length - 1].end - next.wordT[next.wordT.length - 1] : 0.2;
  push(at[at.length - 1] + clamp(lastDur, 0.08, 0.2), p1);
  return { t, u, width };
};

/**
 * A screen a line. Each line enters on a front; the front that leaves it is the next line's entrance when the next
 * line comes before it would have left alone, else its own sweep after its reading time. A line is whole for its
 * reading time (0.3 s and 0.12 s a word, about a second for a short line when nothing follows), at the least 0.25 s;
 * the next line's front starts up to 0.2 s before it is sung, or up to 0.2 s after (the next line then starts late).
 * A line with no text is left out; word times are not needed.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, width: Math.max(1, region.width - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const limit = songEnd - 0.02;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const preps = shown.map(l => prepare(l, region, o, measure, edge));
  const screens: Screen[] = [];
  let enter = preps.length ? enterSweep(preps[0], null, Math.max(0, preps[0].line.start - o.lead), o, preps[0].din) : null;
  preps.forEach((cur, i) => {
    const next = preps[i + 1];
    const whole = enter!.t[enter!.t.length - 1];
    const own = (x: number, d: number): Sweep => sweepOf(x, d, cur.uMin - widthOf(o, cur) / 2, cur.uMax + widthOf(o, cur) / 2, widthOf(o, cur));
    // when it leaves by itself: after its reading time (a second when nothing follows) and its sung time
    const alone = Math.max(cur.line.end, whole + Math.max(cur.read, 1)) + o.hold;
    let exit: Sweep;
    let nextEnter: Sweep | null = null;
    if (next && alone + cur.dout <= next.line.start - o.lead) {
      exit = own(alone, cur.dout);
      nextEnter = enterSweep(next, null, Math.max(0, next.line.start - o.lead), o, next.din);
    } else if (next) {
      const ideal = next.line.start - o.lead;
      const reading = whole + cur.read + o.hold;
      const h = Math.max(next.line.start - 0.2, whole + 0.25, Math.min(Math.max(ideal, reading), next.line.start + 0.2));
      nextEnter = enterSweep(next, cur, Math.max(0, h), o, next.din);
      exit = nextEnter;
    } else {
      let d = cur.dout;
      let x = Math.min(alone, limit - d);
      if (x < whole + 0.25) {
        x = whole + 0.25;
        d = Math.max(0.05, limit - x);
      }
      exit = own(x, d);
    }
    screens.push({ id: cur.line.id, pieces: cur.pieces, rows: cur.rows, size: cur.size, enter: enter!, exit, from: enter!.t[0], to: exit.t[exit.t.length - 1] });
    if (nextEnter) enter = nextEnter;
  });
  return { screens, front: o.front, blur: o.blur, edge, boxWidth: box.width, boxX: box.x, rtl: o.direction === 'rtl', songEnd };
};

/** How a piece shows at song time t: how much (0 to 1), and how blurred (0 sharp, 1 as blurred as the front makes it). */
export const stateOf = (p: StylePlan, s: Screen, piece: Piece, t: number): { alpha: number; blur: number } => {
  const ce = passed(frontAt(s.enter, t), piece.u, s.enter.width);
  const cx = passed(frontAt(s.exit, t), piece.u, s.exit.width);
  if (p.front === 'mask') return { alpha: Math.min(ce, 1 - cx), blur: 0 };
  if (p.front === 'fade') return { alpha: smooth(ce) * (1 - smooth(cx)), blur: 0 };
  return { alpha: smooth(Math.min(1, 1.5 * ce)) * (1 - smooth(Math.min(1, 1.5 * cx))), blur: Math.max(1 - ce, cx) };
};

/** The pieces that show at song time t, with how much and how blurred each is. */
export const piecesAt = (p: StylePlan, t: number): { screen: Screen; piece: Piece; alpha: number; blur: number }[] => {
  if (t < 0 || t >= p.songEnd) return [];
  const out: { screen: Screen; piece: Piece; alpha: number; blur: number }[] = [];
  for (const screen of p.screens) {
    if (t < screen.from || t > screen.to) continue;
    for (const piece of screen.pieces) {
      const s = stateOf(p, screen, piece, t);
      if (s.alpha > 0.002) out.push({ screen, piece, ...s });
    }
  }
  return out;
};

/**
 * Where the front's two feathered edges are on a row, in px from the row's left edge (the mask front): the entering
 * edge (letters behind it show) and the leaving edge (letters behind it are gone), each as [from, to] of its feather.
 */
export const maskEdges = (p: StylePlan, s: Screen, row: number, t: number): { enter: [number, number]; exit: [number, number] } => {
  const px = (sweep: Sweep) => {
    const u = frontAt(sweep, t) - row * p.boxWidth;
    const x = p.rtl ? p.boxWidth - u : u;
    return [x - sweep.width / 2, x + sweep.width / 2] as [number, number];
  };
  return { enter: px(s.enter), exit: px(s.exit) };
};

/**
 * What the style draws at song time t, in frame pixels: one box a piece (a letter, or a word kept whole) that shows
 * at any strength, the upright box its text is laid out in, before any blur; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  piecesAt(p, t).map(({ screen, piece }) => ({ x: piece.x, y: piece.y, w: piece.w, h: screen.size, text: piece.text }));
