// write-on's plan: which words are written where and when, and how far the pen has got at any moment. Worked out
// once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx only draws
// `frameAt(plan, t)`.
//
// The pen: each word is written across its own letters, left to right, as it is sung. A word's time is shared out
// over its letters by their widths, and inside a letter the pen slows at its ends and speeds through its middle, so
// the writing moves letter by letter rather than as one even wipe. Words are written one after another, never two at
// once on a screen.
//
// The page: a line is laid out whole before a letter is written, as a signature is placed on a page: its rows as even
// as they go, each centred on the region's middle, the block in the region's middle. Sizes follow the region, so a
// line fills the same share of a small frame as of a large one.
import type { LyricLine } from '../../kit/manifest.ts';
import { hash, rng } from '../random.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, EXITS, PENS, SUSTAINS, UNDERLINES, UNITS, type ExitStyle, type Options } from './options.ts';

/** A word as it is written: its letters (graphemes), their right edges, where it sits and when the pen draws it. */
export type PWord = {
  text: string;
  letters: string[];
  /** edges[j] is the width of the first j letters, px (edges[0] = 0; the last is the word's width). */
  edges: number[];
  row: number;
  x: number;
  hero: boolean;
  /** The pen draws it from `from` to `to`, song seconds. */
  from: number;
  to: number;
  /** Where it starts along the screen's whole pen line (the words' widths one after another), px. */
  at: number;
};
export type Row = { text: string; x: number; y: number; w: number; words: number[] };
/** A swash drawn under some words once they are written: from x0 to x1 under the row at `y` (its top); `seed` gives its hand. */
export type Swash = { x0: number; x1: number; y: number; from: number; to: number; seed: number };
/** A screen: a line (or a word, in the word unit) and everything about when it is written and leaves. */
export type Screen = {
  id: string;
  size: number;
  rows: Row[];
  words: PWord[];
  /** The total pen line, px: every word's width added up. */
  length: number;
  swashes: Swash[];
  from: number;
  /** When its last word is written. */
  written: number;
  /** It leaves from `exitFrom` to `to`, in its exit's way; nothing of it shows from `to`. */
  exitFrom: number;
  to: number;
  exit: ExitStyle;
  /** How far it slides left over its life, px (0 for none). */
  drift: number;
};
export type StylePlan = { screens: Screen[]; options: Options };

/** How a row shows at a moment: the part from `back` to `front` (frame x) is written. */
export type RowState = { row: Row; back: number; front: number };
export type ScreenState = {
  screen: Screen;
  rows: RowState[];
  /**
   * The pen tip, while it writes or unwrites: where it is, how bright (0 to 1), the row it is on, and where it was
   * a few moments ago while it writes this word (nearest first): the glint it trails.
   */
  tip: { x: number; y: number; strength: number; row: number; trail: { x: number; y: number }[] } | null;
  /** 0 to 1 while a light passes over the line just after it is written, else null. */
  sheen: number | null;
  /** 1, or less while it fades out. */
  opacity: number;
  /** 0 to 1: how far the flash exit has turned it to the accent colour. */
  flash: number;
  /** The move of the drift at this moment, px. */
  dx: number;
  /** How much of each swash is drawn: from `a` to `b` along it, 0 to 1. */
  swashes: { swash: Swash; a: number; b: number }[];
};

/** The pen's front leans like the script: this many degrees from upright. */
export const SLANT = 16;
/** Seconds fresh ink takes to settle: a word is a touch brighter while it is written and for this long after. */
export const SETTLE = 0.3;
/** A light passes over a line once it is written: this long after its last word, for this long, s. */
export const SHEEN = { after: 0.1, seconds: 0.55 };
/** The pen tip's glint trails behind it: where the tip was this many seconds ago, and twice and three times that. */
const TRAIL = 0.028;
/** Rows of a line sit this many times the size apart (script capitals and loops reach far up and down). */
export const PITCH = 1.3;
/** Seconds a written word is left to be read before the screen may start to leave. */
export const READ = 0.25;
/** A screen has left within this many seconds of the end of its singing when nothing comes after it. */
export const LINGER = 1.9;

/** Seconds a written screen stays whole before it leaves: the hold, and a little more for each word past the first. */
export const dwellOf = (o: Options, words: number): number => o.hold + 0.08 * Math.max(0, words - 1);
/** In the stack unit: a block of lines is cleared when the singing stops for longer than this, s, or it has this many lines. */
const STACK_GAP = 1.5;
const STACK_LINES = 4;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The options as plan can trust them: a value of the wrong kind or a choice the style lacks gives the default. */
export const checked = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const pick = <T extends string>(value: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(value) ? (value as T) : fallback);
  return {
    ...o,
    pen: pick(o.pen, PENS, DEFAULTS.pen),
    unit: pick(o.unit, UNITS, DEFAULTS.unit),
    underline: pick(o.underline, UNDERLINES, DEFAULTS.underline),
    sustain: pick(o.sustain, SUSTAINS, DEFAULTS.sustain),
    size: o.size > 0 ? o.size : DEFAULTS.size,
    hold: Math.max(0, o.hold),
    exit: { style: pick(o.exit.style, EXITS, DEFAULTS.exit.style), seconds: Math.max(0, o.exit.seconds) },
    pace: { min: Math.max(0, o.pace.min), max: Math.max(o.pace.min > 0 ? o.pace.min : 0, o.pace.max) },
  };
};

/**
 * How a size in the options becomes px in a region: the options' sizes are for a region 1600 wide and 900 high, and
 * follow the tighter of the region's two sides, so a line looks the same in a small preview as in a full frame.
 */
export const scaleOf = (region: Region): number => Math.min(region.width / 1600, region.height / 900);
/** The words' size in a region, px, before a long line makes it smaller. */
export const sizeIn = (region: Region, o: Options): number => o.size * scaleOf(region);

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a sixth of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(sizeIn(region, o) * 0.5, region.width / 6, region.height / 6);

/** A text's letters as the eye counts them (a Telugu letter with its marks is one). */
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
export const lettersOf = (text: string): string[] => (segmenter ? [...segmenter.segment(text)].map(s => s.segment) : [...text]);

/** Which words are heroes: the <b>…</b> spans of the line's htmlText, in word order. */
const heroFlags = (line: LyricLine): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: string }).htmlText ?? '';
  const flags: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
  }
  return flags;
};

/** A line's words with their sung times; a line with no word times has its words spread evenly over its own time. */
const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const timed = (line.words ?? []).filter(w => w.text.trim());
  if (timed.length) return timed.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

/**
 * The words in rows no wider than `width` (word indices): as few rows as hold them, and those rows as even as they
 * go, so a line of two rows is two rows of about the same length, not a full one and a leftover.
 */
const wrap = (widths: number[], space: number, width: number): number[][] => {
  // as few rows as it takes, each as full as it can be
  let count = 0;
  let w = 0;
  widths.forEach((ww, i) => {
    if (i && w + space + ww <= width) w += space + ww;
    else {
      count++;
      w = ww;
    }
  });
  const n = widths.length;
  if (count <= 1 || count >= n) return count <= 1 ? [widths.map((_, i) => i)] : widths.map((_, i) => [i]);
  // then the same number of rows with the widest of them as narrow as it can be
  const rowW = (a: number, b: number) => {
    let sum = 0;
    for (let i = a; i < b; i++) sum += widths[i] + (i > a ? space : 0);
    return sum;
  };
  // best[k][i]: the least widest row when the first i words stand in k rows
  const best: number[][] = Array.from({ length: count + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: count + 1 }, () => new Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= count; k++)
    for (let i = k; i <= n; i++)
      for (let j = k - 1; j < i; j++) {
        const widest = Math.max(best[k - 1][j], rowW(j, i));
        if (widest < best[k][i] - 1e-9) {
          best[k][i] = widest;
          cut[k][i] = j;
        }
      }
  const rows: number[][] = [];
  for (let k = count, i = n; k > 0; k--) {
    const j = cut[k][i];
    rows.unshift(Array.from({ length: i - j }, (_, d) => j + d));
    i = j;
  }
  return rows;
};

type Unit = { id: string; words: { text: string; start: number; end: number; hero: boolean }[]; start: number; end: number };

/** Rows of one unit at a size, wrapped to `width`. */
const layout = (u: Unit, size: number, width: number, measure: Measure) => {
  const widths = u.words.map(w => measure(w.text, size));
  const space = measure(' ', size);
  const rows = wrap(widths, space, width);
  const rowW = (r: number[]) => r.reduce((s, i) => s + widths[i], 0) + space * (r.length - 1);
  return { widths, space, rows, widest: Math.max(...rows.map(rowW)), rowW };
};

/** The pen's times for a unit's words: each from its sung start, for its sung time held to the pace, never into the next. */
const penTimes = (u: Unit, letters: number[], o: Options): { from: number; to: number }[] =>
  u.words.map((w, i) => {
    const from = Math.max(0, w.start);
    const n = Math.max(1, letters[i]);
    let to = from + clamp(w.end - w.start, n * o.pace.min, n * o.pace.max);
    const next = u.words[i + 1];
    if (next) to = Math.min(to, Math.max(from + 0.06, next.start));
    return { from, to: Math.max(to, from + 0.06) };
  });

/**
 * A screen of a unit, its rows placed at `size` from the top-left `(left, top)` of a `width` wide column, each row
 * centred in it (or set in by `indent` from the left).
 */
const placeScreen = (u: Unit, size: number, left: number, top: number, width: number, align: 'centre' | number, measure: Measure, o: Options) => {
  const { widths, space, rows, rowW } = layout(u, size, width, measure);
  const letters = u.words.map(w => lettersOf(w.text));
  const times = penTimes(
    u,
    letters.map(l => l.length),
    o,
  );
  const words: PWord[] = [];
  const placedRows: Row[] = [];
  let at = 0;
  rows.forEach((r, ri) => {
    const w = rowW(r);
    const x0 = align === 'centre' ? left + (width - w) / 2 : left + Math.min(align, width - w);
    const y = top + ri * size * PITCH;
    let x = x0;
    for (const i of r) {
      const ls = letters[i];
      const edges = [0];
      for (let j = 1; j <= ls.length; j++) edges.push(measure(ls.slice(0, j).join(''), size));
      // a measure that is not quite additive still ends the last letter at the word's width
      edges[edges.length - 1] = widths[i];
      words.push({ text: u.words[i].text, letters: ls, edges, row: ri, x, hero: u.words[i].hero, from: times[i].from, to: times[i].to, at });
      at += widths[i];
      x += widths[i] + space;
    }
    placedRows.push({ text: r.map(i => u.words[i].text).join(' '), x: x0, y, w, words: r });
  });
  return { rows: placedRows, words, length: at };
};

/** The size at which a set of units fits `width` × `height` (rows stacked, each unit wrapped on its own), from `size` down. */
const fitSize = (units: Unit[], size: number, width: number, height: number, measure: Measure): number => {
  const fits = (s: number) => {
    let rows = 0;
    for (const u of units) {
      const l = layout(u, s, width, measure);
      if (l.widest > width) return false;
      rows += l.rows.length;
    }
    return rows * s * PITCH <= height;
  };
  let s = size;
  while (!fits(s) && s > 2) s *= 0.93;
  return s;
};

/** The swashes of a screen: under each hero word (a run of them is one), or under its last row, once written. */
const swashesOf = (id: string, words: PWord[], rows: Row[], size: number, o: Options, box: Region): Swash[] => {
  if (o.underline === 'none' || !words.length) return [];
  let drawn = 0;
  const under = (x0: number, x1: number, row: number, from: number): Swash => ({
    seed: hash(`${id}|swash|${drawn++}`),
    x0: Math.max(box.x, x0 - size * 0.08),
    x1: Math.min(box.x + box.width, x1 + size * 0.18),
    y: rows[row].y,
    from,
    to: from + 0.32,
  });
  if (o.underline === 'line') {
    const last = rows.length - 1;
    const r = rows[last];
    const lastWord = words[r.words[r.words.length - 1]];
    return [under(r.x, r.x + r.w, last, lastWord.to)];
  }
  const out: Swash[] = [];
  let run: PWord[] = [];
  const flush = () => {
    if (!run.length) return;
    const lastW = run[run.length - 1];
    out.push(under(run[0].x, lastW.x + lastW.edges[lastW.edges.length - 1], run[0].row, lastW.to));
    run = [];
  };
  for (const w of words) {
    if (w.hero && (!run.length || run[run.length - 1].row === w.row)) run.push(w);
    else {
      flush();
      if (w.hero) run.push(w);
    }
  }
  flush();
  return out;
};

/**
 * Every screen. In the line unit, a line is a screen, its rows centred in the region less its edge; a line too wide
 * wraps into even rows, and rows too tall or wide get smaller together. The size is the option's, scaled to the
 * region (`sizeIn`). In the word unit, a word is a screen, big and centred. In
 * the stack unit, lines pile up from the top of a block until the singing stops (or the block has 4 lines), then the
 * whole block leaves together. A screen stays whole for its dwell (dwellOf) once its last word is written, then
 * leaves; it has left sooner when the next one comes or at the song's end (nothing shows on its last frame), and
 * always within LINGER of the end of its singing. Its exit starts no sooner than READ after its last word is written. A line with no text is left out; word times are used when the line has them.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  // a value of the wrong kind in a score draws the default look
  const o = checked(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  // a drifting line is set narrower by the drift, so it stays inside as it slides
  const eff = sizeIn(region, o);
  const drift = o.drift ? Math.min(box.width * 0.08, eff) : 0;
  const inner = { ...box, x: box.x + drift / 2, width: box.width - drift };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;

  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const lineUnits: Unit[] = shown.map(line => {
    const flags = heroFlags(line);
    const words = timedWords(line).map((w, i) => ({ ...w, hero: flags[i] ?? false }));
    return { id: line.id, words, start: line.start, end: line.end };
  });
  const units: Unit[] =
    o.unit === 'word'
      ? lineUnits.flatMap(u => u.words.map((w, i) => ({ id: `${u.id}:${i}`, words: [w], start: w.start, end: w.end })))
      : lineUnits.filter(u => u.words.length);

  // which units share a screen's place and leave together: one each, or a block each in the stack unit
  const groups: Unit[][] = [];
  for (const u of units) {
    const last = groups[groups.length - 1];
    const prev = last?.[last.length - 1];
    if (o.unit === 'stack' && last && last.length < STACK_LINES && prev && u.start - prev.end <= STACK_GAP) last.push(u);
    else groups.push([u]);
  }

  const screens: Screen[] = [];
  groups.forEach((group, gi) => {
    const base = o.unit === 'word' ? eff * 1.25 : o.unit === 'stack' ? eff * 0.7 : eff;
    const size = fitSize(group, base, inner.width, inner.height, measure);
    const blockRows = group.reduce((s, u) => s + layout(u, size, inner.width, measure).rows.length, 0);
    let top = inner.y + (inner.height - blockRows * size * PITCH) / 2;
    const next = groups[gi + 1]?.[0];
    const groupEnd = Math.max(...group.map(u => u.end));
    const placedUnits = group.map(u => {
      const l = layout(u, size, inner.width, measure);
      // in a block, each line is set in from the left by its own amount, so the lines do not all start in one column
      const align = o.unit === 'stack' ? (hash(u.id) % 1000) / 1000 * Math.max(0, inner.width - l.widest) * 0.6 : 'centre';
      const placed = placeScreen(u, size, inner.x, top, inner.width, align, measure, o);
      top += l.rows.length * size * PITCH;
      return { u, placed };
    });
    // the screens of a group leave together: whole for their dwell after the group's last word is written, then
    // their exit; sooner when the next comes or the song ends, and always within LINGER of the singing's end
    const written = Math.max(...placedUnits.flatMap(({ placed }) => placed.words.map(w => w.to)));
    const words = placedUnits.reduce((n, { placed }) => n + placed.words.length, 0);
    const to = Math.max(
      0,
      Math.min(written + dwellOf(o, words) + o.exit.seconds, groupEnd + LINGER, next ? next.start : Infinity, songEnd),
    );
    // not before its last word has been read
    const exitFrom = Math.min(to, Math.max(written + READ, to - o.exit.seconds));
    const exit: ExitStyle = o.exit.style === 'cut' || exitFrom >= to ? 'cut' : o.exit.style;
    for (const { u, placed } of placedUnits)
      screens.push({
        id: u.id,
        size,
        rows: placed.rows,
        words: placed.words,
        length: placed.length,
        swashes: swashesOf(u.id, placed.words, placed.rows, size, o, box),
        from: Math.min(...placed.words.map(w => w.from)),
        written: Math.max(...placed.words.map(w => w.to)),
        exitFrom: exit === 'cut' ? to : exitFrom,
        to,
        exit,
        drift,
      });
  });
  return { screens: screens.filter(s => s.to > s.from), options: o };
};

/** Inside a letter the pen slows at its ends and speeds through its middle. */
const penEase = (v: number) => v - (0.55 / (2 * Math.PI)) * Math.sin(2 * Math.PI * v);

/** How far along a word the pen is at t, px, and how far through its current letter (0 to 1). */
const wordPen = (w: PWord, t: number): { x: number; letter: number } => {
  const n = w.letters.length;
  const width = w.edges[n];
  if (t >= w.to || width <= 0) return { x: width, letter: 1 };
  if (t <= w.from) return { x: 0, letter: 0 };
  // the word's time is shared over its letters by their widths
  const along = ((t - w.from) / (w.to - w.from)) * width;
  let j = 0;
  while (j < n - 1 && w.edges[j + 1] <= along) j++;
  const lw = w.edges[j + 1] - w.edges[j];
  const v = lw > 0 ? (along - w.edges[j]) / lw : 1;
  return { x: w.edges[j] + lw * penEase(v), letter: v };
};

/**
 * Where the pen's point is when it has written `len` along the screen's pen line and is `letter` (0 to 1) through a
 * letter of the word `w`: on the slanted front, moving up and down through the band between the letters' feet and
 * their middle height, as a hand does.
 */
const tipPoint = (s: Screen, w: PWord, len: number, letter: number): { x: number; y: number } => {
  const row = s.rows[w.row];
  const y = row.y + s.size * (0.62 + 0.15 * Math.cos(2 * Math.PI * 1.5 * letter));
  const x = w.x + clamp(len - w.at, 0, w.edges[w.edges.length - 1]) + (row.y + s.size * 0.6 - y) * Math.tan((SLANT * Math.PI) / 180);
  return { x, y };
};

/** How wet a word's ink is at t, 0 to 1: 1 while the pen writes it, settling to 0 over SETTLE once it is written, 0 before. */
export const wetOf = (w: PWord, t: number): number => (t < w.from ? 0 : t <= w.to ? 1 : clamp(1 - (t - w.to) / SETTLE));

/**
 * A swash as a hand draws it: the outline of a stroke from the swash's left to its right, drawn from `a` to `b` of
 * its length (0 to 1), `width` px at its thickest. It sets down a little thin, swells as the pen presses, sags under
 * the word and flicks up to a point past its end; its sag, its flick and its wobble are the swash's own (its seed),
 * the same on every frame. Points in frame px, going along one edge and back along the other; [] when nothing of it
 * is drawn.
 */
export const swashOutline = (swash: Swash, size: number, width: number, a = 0, b = 1): [number, number][] => {
  const [from, to] = [clamp(a), clamp(b)];
  if (to - from <= 1e-6 || swash.x1 <= swash.x0) return [];
  const next = rng(swash.seed);
  const [sag, mid, flick, phase] = [next(), next(), next(), next()];
  const y0 = swash.y + size * 1.02;
  const w = swash.x1 - swash.x0;
  // the pen's path: down a little under the word's start, along under it, and up in a flick at the end
  const P: [number, number][] = [
    [swash.x0, y0 - size * 0.02],
    [swash.x0 + w * 0.3, y0 + size * (0.1 + 0.07 * sag)],
    [swash.x0 + w * (0.72 + 0.08 * mid), y0 + size * (0.03 + 0.07 * mid)],
    [swash.x1, y0 - size * (0.13 + 0.09 * flick)],
  ];
  const at = (u: number, k: 0 | 1) => (1 - u) ** 3 * P[0][k] + 3 * (1 - u) ** 2 * u * P[1][k] + 3 * (1 - u) * u * u * P[2][k] + u ** 3 * P[3][k];
  const slope = (u: number, k: 0 | 1) => 3 * (1 - u) ** 2 * (P[1][k] - P[0][k]) + 6 * (1 - u) * u * (P[2][k] - P[1][k]) + 3 * u * u * (P[3][k] - P[2][k]);
  // half the stroke's width along it: thin where the pen lands, full by a fifth of the way, tapering to a point
  const half = (u: number) => {
    const press = Math.min(1, 0.3 + (0.7 * u) / 0.2) * Math.pow(Math.max(0, 1 - Math.pow(u, 2.4)), 0.85);
    const hand = 1 + 0.12 * Math.sin(2 * Math.PI * (1.6 * u + phase));
    // while it is being drawn (or rubbed out) its live end is rounded off, not cut square
    const ends = Math.min(to < 1 ? clamp((to - u) / 0.05, 0.25, 1) : 1, from > 0 ? clamp((u - from) / 0.05, 0.25, 1) : 1);
    return (width / 2) * press * hand * ends;
  };
  const N = 28;
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const u = from + ((to - from) * i) / N;
    const [x, y] = [at(u, 0), at(u, 1)];
    const [tx, ty] = [slope(u, 0), slope(u, 1)];
    const len = Math.hypot(tx, ty) || 1;
    const h = half(u);
    upper.push([x + (ty / len) * h, y - (tx / len) * h]);
    lower.push([x - (ty / len) * h, y + (tx / len) * h]);
  }
  return [...upper, ...lower.reverse()];
};

/** How far the pen has written along the screen's whole pen line at t, px. */
const writtenLength = (s: Screen, t: number): number => {
  let len = 0;
  for (const w of s.words) {
    if (t < w.from) break;
    len = w.at + wordPen(w, t).x;
  }
  return len;
};

/** The part of the pen line that shows at t, [a, b] px, or null. */
const shownLength = (s: Screen, t: number): [number, number] | null => {
  if (t < s.from || t >= s.to) return null;
  const b = writtenLength(s, t);
  if (t < s.exitFrom) return b > 0 ? [0, b] : null;
  const k = clamp((t - s.exitFrom) / (s.to - s.exitFrom));
  // the pen runs back over it from its end, or rubs it out from its first letter
  if (s.exit === 'unwrite') return k < 1 ? [0, b * (1 - penEase(k))] : null;
  if (s.exit === 'erase') return k < 1 ? [b * penEase(k), b] : null;
  return [0, b];
};

/** The screen's state at song time t, or null when nothing of it shows. */
export const screenAt = (s: Screen, t: number): ScreenState | null => {
  const span = shownLength(s, t);
  if (!span) return null;
  const [a, b] = span;
  if (b - a <= 0) return null;
  const exiting = t >= s.exitFrom;
  const k = exiting ? clamp((t - s.exitFrom) / (s.to - s.exitFrom)) : 0;
  const opacity = !exiting ? 1 : s.exit === 'fade' ? 1 - k : s.exit === 'flash' ? (k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65) : 1;
  if (opacity <= 0) return null;
  const flash = exiting && s.exit === 'flash' ? (k < 0.35 ? Math.sin((k / 0.35) * Math.PI * 0.5) : 1) : 0;
  const life = s.to - s.from;
  const dx = s.drift ? s.drift * (0.5 - clamp((t - s.from) / (life > 0 ? life : 1))) : 0;

  const rows: RowState[] = [];
  s.rows.forEach((row, ri) => {
    const ws = row.words.map(i => s.words[i]);
    const first = ws[0];
    const last = ws[ws.length - 1];
    const rowA = first.at;
    const rowB = last.at + last.edges[last.edges.length - 1];
    const lo = Math.max(a, rowA);
    const hi = Math.min(b, rowB);
    if (hi <= lo) return;
    // a pen-line length to its x in this row
    const xOf = (len: number) => {
      const w = ws.find(w => len <= w.at + w.edges[w.edges.length - 1]) ?? last;
      return w.x + clamp(len - w.at, 0, w.edges[w.edges.length - 1]);
    };
    // a row written to its end shows all of it, the loops that reach past its letters' widths too
    const back = lo <= rowA + 0.01 ? row.x - s.size : xOf(lo);
    const front = hi >= rowB - 0.01 ? row.x + row.w + s.size : xOf(hi);
    rows[ri] = { row, back: back + dx, front: front + dx };
  });

  // the tip rides the front while a word is being written, or the edge that moves while it leaves
  let tip: ScreenState['tip'] = null;
  const writing = !exiting ? s.words.find(w => t >= w.from && t < w.to) : undefined;
  const moving = exiting && (s.exit === 'unwrite' || s.exit === 'erase');
  if (writing || moving) {
    const len = writing ? writing.at + wordPen(writing, t).x : s.exit === 'unwrite' ? b : a;
    const w = writing ?? s.words.find(w => len <= w.at + w.edges[w.edges.length - 1]) ?? s.words[s.words.length - 1];
    const letter = writing ? wordPen(writing, t).letter : (len / Math.max(1, s.size * 0.5)) % 1;
    const edgeFade = writing ? Math.min(clamp((t - writing.from) / 0.05), clamp((writing.to - t) / 0.05)) : Math.min(clamp(k / 0.1), clamp((1 - k) / 0.1));
    // the pen lifts off the page as a word ends and comes down as the next begins
    const lift = s.size * 0.16 * (1 - edgeFade) * (1 - edgeFade);
    const at = tipPoint(s, w, len, letter);
    // where it was a few moments ago in this word: the glint it trails
    const trail: { x: number; y: number }[] = [];
    if (writing)
      for (let i = 1; i <= 3; i++) {
        const before = t - i * TRAIL;
        if (before <= writing.from) break;
        const pen = wordPen(writing, before);
        const was = tipPoint(s, writing, writing.at + pen.x, pen.letter);
        trail.push({ x: was.x + dx, y: was.y });
      }
    tip = { x: at.x + dx, y: at.y - lift, strength: edgeFade, row: w.row, trail };
  }
  // once the last word is written a light passes over the line, once
  const since = t - s.written - SHEEN.after;
  const sheen = !exiting && since > 0 && since < SHEEN.seconds ? since / SHEEN.seconds : null;

  const swashes = s.swashes
    .map(swash => {
      const drawn = clamp((t - swash.from) / (swash.to - swash.from));
      if (drawn <= 0) return null;
      let [sa, sb] = [0, drawn];
      if (exiting && s.exit === 'unwrite') sb = Math.min(sb, 1 - penEase(k) * 1.4);
      if (exiting && s.exit === 'erase') sa = Math.max(sa, penEase(k));
      return sb > sa ? { swash: { ...swash, x0: swash.x0 + dx, x1: swash.x1 + dx }, a: sa, b: sb } : null;
    })
    .filter((x): x is ScreenState['swashes'][number] => !!x);

  return { screen: s, rows: rows.filter(Boolean), tip, sheen, opacity, flash, dx, swashes };
};

/** The screens that show at song time t. */
export const frameAt = (p: StylePlan, t: number): ScreenState[] => p.screens.map(s => screenAt(s, t)).filter((s): s is ScreenState => !!s);

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, around the letters of it that are
 * written (the pen's front counts a letter it has begun), or the whole word while the ghost of the line shows; [] when
 * nothing shows. The swashes and the pen tip are not text and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  frameAt(p, t).flatMap(st => {
    const s = st.screen;
    const span = shownLength(s, t);
    if (!span) return [];
    const [a, b] = span;
    return s.words.flatMap(w => {
      const n = w.letters.length;
      const width = w.edges[n];
      const y = s.rows[w.row].y;
      if (p.options.ghost) return [{ x: w.x + st.dx, y, w: width, h: s.size, text: w.text }];
      const lo = a - w.at;
      const hi = b - w.at;
      if (hi <= 0 || lo >= width) return [];
      // the letters the shown part touches
      let first = 0;
      while (first < n - 1 && w.edges[first + 1] <= lo) first++;
      let last = first;
      while (last < n - 1 && w.edges[last + 1] < hi) last++;
      const x0 = w.edges[first];
      const x1 = w.edges[last + 1];
      return [{ x: w.x + x0 + st.dx, y, w: x1 - x0, h: s.size, text: w.letters.slice(first, last + 1).join('') }];
    });
  });
