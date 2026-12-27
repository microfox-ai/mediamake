// pixel-wipe's plan: one word at a time in the middle of the region, and the passes of square cells that take one word
// off and put the next one on. Worked out once from the lines; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx draws `liveAt(plan, t)`.
//
// A pass is a grid of cells over the word's box. Its cells go on one by one (in the pattern's order) until the grid is
// whole, the word under it changes, and the cells go off again in the same order, uncovering the new word. So a word is
// never drawn under a cell that is on, and nothing is left behind a word once its pass is over. A word that is followed
// straight by another is covered by that word's pass; a word with nothing after it gets a pass of its own that covers
// it and clears away.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { PART_LEAD } from '../sections.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, PALETTE_NAMES, PALETTES, PATTERNS, type Options, type Pattern } from './options.ts';

/** A word as it is shown: its text, its box (top left, width; its height is its size) in frame pixels, and from when until when it is on screen. */
export type WordUnit = { id: string; lineId: string; text: string; hero: boolean; size: number; x: number; y: number; w: number; show: number; hide: number };
/**
 * A pass of cells: they go on from `from` until the grid is whole at `swap`, then go off until `to`. `out` is the word
 * (its number in the plan) the pass covers, `in` the word it uncovers; either can be missing. The grid's top left is
 * (x0, y0); a cell is `cell` px a side; `ranks` says when each cell goes (0 first, towards 1 last) and `tints` which
 * colour of the palette it takes (0 to 1), both row by row.
 */
export type Pass = {
  id: string;
  from: number;
  swap: number;
  to: number;
  out: number | null;
  in: number | null;
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  rows: number;
  ranks: number[];
  tints: number[];
};
export type StylePlan = { words: WordUnit[]; passes: Pass[]; region: Region; options: Options };

/** A cell as it is drawn at a moment: the square's top left and side, and its tint (0 to 1, a place in the palette). */
export type Cell = { x: number; y: number; side: number; tint: number };
/** What shows at a moment: the word (if any), the path its text is cut to (null for the whole word), and the cells that are on. */
export type Live = { word: WordUnit | null; clip: string | null; cells: Cell[] };

/** The seconds the cells take to close over a word, and to clear off the next one, at speed 1. */
const COVER = 0.22;
const CLEAR = 0.32;
/** The least a word stands whole after its cells have cleared, and how long it stands after it is sung when no word follows, s. */
const WHOLE = 0.25;
const STAND = 0.45;
/** The share of a pass's half that one cell takes to grow on or shrink off. */
const SOFT = 0.3;
/** The room a grid keeps round the word, in cells. */
const PAD = 0.6;
/** The most cells a grid has; a finer grid over a long word gets bigger cells. */
export const MOST_CELLS = 700;
/** The most colours a palette of the person's own keeps. */
export const MOST_COLOURS = 12;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 24, 600, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    tracking: within(o.tracking, -0.1, 1, DEFAULTS.tracking),
    palette: inList(PALETTE_NAMES, o.palette, DEFAULTS.palette),
    cell: within(o.cell, 0.06, 1, DEFAULTS.cell),
    gap: within(o.gap, 0, 0.5, DEFAULTS.gap),
    pattern: inList(PATTERNS, o.pattern, DEFAULTS.pattern),
    ragged: within(o.ragged, 0, 1, DEFAULTS.ragged),
    speed: within(o.speed, 0.4, 3, DEFAULTS.speed),
    hold: within(o.hold, 0, 3, DEFAULTS.hold),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.25, region.width / 8, region.height / 8);

// ---------------------------------------------------------------- the colours

/** The hex colours in a text ("#ff0055, 0fa, #2200ff"), as #rrggbb in lower case; anything else in it is skipped. */
export const parseColours = (text: unknown): string[] => {
  if (typeof text !== 'string') return [];
  const out: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(part);
    if (!m) continue;
    const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
    out.push(`#${hex.toLowerCase()}`);
    if (out.length === MOST_COLOURS) break;
  }
  return out;
};

/**
 * The colours the cells take: the person's own (`colours`) when it holds at least one, else the named palette. The
 * `video` palette is the video's accent, hero and word colours (each once); with none of them to be had, neon.
 */
export const paletteOf = (o: Pick<Options, 'palette' | 'colours'>, colours?: { word?: string; hero?: string; accent?: string }): string[] => {
  const own = parseColours(o.colours);
  if (own.length) return own;
  if (o.palette === 'video') {
    const given = [...new Set(parseColours([colours?.accent, colours?.hero, colours?.word].filter(c => typeof c === 'string').join(',')))];
    return given.length ? given : PALETTES.neon;
  }
  return PALETTES[inList(PALETTE_NAMES, o.palette, DEFAULTS.palette) as keyof typeof PALETTES] ?? PALETTES.neon;
};

/** A cell's colour: its tint's place in the palette. */
export const colourOf = (palette: string[], tint: number): string => palette[Math.min(palette.length - 1, Math.floor(clamp(tint, 0, 0.999999) * palette.length))];

// ---------------------------------------------------------------- the words

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (norm(w)) out.add(norm(w));
  return out;
};

type Sung = { id: string; lineId: string; raw: string; start: number; end: number; hero: boolean; hardEnd: number };

/** A line's words with their times; with no word times, its text spread evenly over its time. The last one lasts to the line's end. */
const sungOf = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const timed = (line.words ?? []).filter(w => typeof w?.text === 'string' && w.text.trim() && Number.isFinite(w.start));
  const end = Number.isFinite(line.end) ? line.end : line.start;
  if (timed.length) return timed.map((w, i) => ({ text: w.text.trim(), start: w.start, end: Math.max(w.start, Number.isFinite(w.end) ? w.end : w.start, i === timed.length - 1 ? end : w.start) }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = Math.max(0, end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: i === texts.length - 1 ? Math.max(end, line.start) : line.start + (i + 1) * step }));
};

/** The size at which the word fits the box, and its width there. */
const fitWord = (text: string, box: { width: number; height: number }, o: Options, measure: Measure) => {
  let size = Math.max(1, Math.min(o.size, box.height));
  let w = measure(text, size);
  if (w > box.width && w > 0) {
    size = Math.max(1, (size * box.width) / w);
    w = Math.min(measure(text, size), box.width);
  }
  return { size, w };
};

// ---------------------------------------------------------------- the grid

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** The grid of a pass over a rectangle: its cells' size and count, the order they go in and their tints, the same for the same seed. */
const gridOf = (rect: Rect, cell0: number, pattern: Pattern, ragged: number, flip: boolean, seed: string) => {
  const w = Math.max(1, rect.x1 - rect.x0);
  const h = Math.max(1, rect.y1 - rect.y0);
  let cell = Math.max(2, cell0);
  if (Math.ceil(w / cell) * Math.ceil(h / cell) > MOST_CELLS) cell = Math.max(cell, Math.sqrt((w * h) / MOST_CELLS));
  let cols = Math.max(1, Math.ceil(w / cell));
  let rows = Math.max(1, Math.ceil(h / cell));
  while (cols * rows > MOST_CELLS) {
    cell *= 1.05;
    cols = Math.max(1, Math.ceil(w / cell));
    rows = Math.max(1, Math.ceil(h / cell));
  }
  const next = rng(hash(seed));
  const ranks: number[] = [];
  const tints: number[] = [];
  const far = Math.hypot(cols / 2, rows / 2) || 1;
  const spread = 0.5 * ragged;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const u = cols > 1 ? c / (cols - 1) : 0.5;
      const v = rows > 1 ? r / (rows - 1) : 0.5;
      const across = flip ? 1 - u : u;
      const jitter = next();
      const base =
        pattern === 'sweep'
          ? across
          : pattern === 'diagonal'
            ? (across + v) / 2
            : pattern === 'centre'
              ? Math.hypot(c + 0.5 - cols / 2, r + 0.5 - rows / 2) / far
              : pattern === 'rows'
                ? // row by row, each row the other way to the one above
                  ((flip ? rows - 1 - r : r) + (r % 2 ? 1 - u : u) * 0.999) / rows
                : jitter;
      ranks.push(clamp(pattern === 'random' ? jitter : (base + spread * jitter) / (1 + spread), 0, 0.999));
      tints.push(next());
    }
  return { x0: (rect.x0 + rect.x1) / 2 - (cols * cell) / 2, y0: (rect.y0 + rect.y1) / 2 - (rows * cell) / 2, cell, cols, rows, ranks, tints };
};

// ---------------------------------------------------------------- the plan

/**
 * A word a screen, in the middle of the region: every sung word of every line with text, in the order it is sung, each
 * shown from its own start (never later, however fast the singing: the word before gives way) until the next word's
 * start, or, with nothing after it, until it has stood a moment and its cells have closed over it. A line with no word
 * times has its words spread evenly over its time. A word too wide for the region is made smaller. An option of the
 * wrong kind falls back to its default.
 *
 * The part bound: in a score of several styles, a word is gone 0.2 s and a frame before the next line of another part
 * (its cells have closed over it and cleared by then); nothing is drawn on the song's last frame.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps - 1e-6;
  const cover = clamp(COVER / o.speed, 2 / fps, 0.6);
  const clear = clamp(CLEAR / o.speed, 2 / fps, 0.9);
  // a word cut short by the song's end or another part's line: its cells have this long to clear after it is covered
  const tail = Math.min(cover, 0.08);

  // the part bound: before the first line of another part that starts after a line of this one
  const own = new Set(lines.map(l => l.id));
  const others = [...(manifest.lyrics ?? [])].filter(l => !own.has(l.id) && l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine): number => {
    const next = others.find(l => l.start > line.start + 1e-6);
    return next ? next.start - PART_LEAD - 1 / fps - 1e-6 : Infinity;
  };

  const sung: Sung[] = [...lines]
    .filter(l => l.text.trim() && Number.isFinite(l.start))
    .sort((a, b) => a.start - b.start)
    .flatMap(line => {
      const heroes = heroWords(line);
      const hardEnd = Math.min(boundOf(line), songEnd);
      return sungOf(line).map((w, i) => ({ id: `${line.id}:${i}`, lineId: line.id, raw: w.text, start: Math.max(0, w.start), end: w.end, hero: heroes.has(norm(w.text)), hardEnd }));
    })
    // a word that would have no time before the bound is left out
    .filter(w => w.start < w.hardEnd - tail - 1e-3)
    .sort((a, b) => a.start - b.start);

  const n = sung.length;
  const s = sung.map(w => w.start);
  const gapAfter = (i: number) => (i + 1 < n ? s[i + 1] - s[i] : Infinity);
  // how long a word's cells take to clear off it: never more than two fifths of the time until the next word
  const uncover = s.map((_, i) => Math.min(clear, 0.4 * gapAfter(i)));
  // a word's own way out (used when the next word does not take it off): its cells start to close at exitFrom, it is gone at exitHide
  const exitFrom: number[] = [];
  const exitHide: number[] = [];
  const linked: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const limit = sung[i].hardEnd - tail;
    const wanted = Math.max(sung[i].end, s[i] + uncover[i] + WHOLE) + STAND + o.hold;
    exitFrom[i] = Math.max(s[i], Math.min(wanted, limit - cover));
    exitHide[i] = Math.max(s[i], Math.min(exitFrom[i] + cover, limit));
    // the next word's pass takes this one off when it would start before this one is gone by itself
    linked[i] = i + 1 < n && s[i + 1] <= limit && s[i + 1] - cover <= exitHide[i];
  }
  // when the pass that puts a word on starts: never more than three tenths of the time since the word before
  const passFrom = (i: number): number =>
    i > 0 && linked[i - 1] ? s[i] - Math.min(cover, 0.3 * (s[i] - s[i - 1])) : s[i] - Math.min(cover, Math.max(0, s[i] - (i > 0 ? exitHide[i - 1] : 0)));

  const words: WordUnit[] = sung.map((w, i) => {
    const text = o.caps ? w.raw.toLocaleUpperCase() : w.raw;
    const fitted = fitWord(text, box, o, measure);
    return {
      id: w.id,
      lineId: w.lineId,
      text,
      hero: w.hero,
      size: fitted.size,
      x: box.x + (box.width - fitted.w) / 2,
      y: box.y + (box.height - fitted.size) / 2,
      w: fitted.w,
      show: s[i],
      hide: linked[i] ? s[i + 1] : exitHide[i],
    };
  });

  const inRegion = (r: Rect): Rect => ({ x0: Math.max(r.x0, region.x), y0: Math.max(r.y0, region.y), x1: Math.min(r.x1, region.x + region.width), y1: Math.min(r.y1, region.y + region.height) });
  const rectOf = (i: number, pad: number): Rect => ({ x0: words[i].x - pad, y0: words[i].y - pad, x1: words[i].x + words[i].w + pad, y1: words[i].y + words[i].size + pad });
  const union = (a: Rect, b: Rect): Rect => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
  const passes: Pass[] = [];
  const add = (id: string, from: number, swap: number, to: number, out: number | null, into: number | null) => {
    if (!(to - from > 1e-6)) return;
    const lead = into ?? out!;
    const cell0 = o.cell * words[lead].size;
    const pad = PAD * cell0;
    const rect = inRegion(out !== null && into !== null ? union(rectOf(out, pad), rectOf(into, pad)) : rectOf(lead, pad));
    // a sweep, a diagonal or the rows come from the other side every other pass
    const grid = gridOf(rect, cell0, o.pattern, o.ragged, passes.length % 2 === 1, `${id}|${words[lead].text}|${passes.length}`);
    passes.push({ id, from, swap, to, out, in: into, ...grid });
  };
  for (let i = 0; i < n; i++) {
    const until = linked[i] ? s[i + 1] : exitFrom[i];
    add(`in:${words[i].id}`, passFrom(i), s[i], s[i] + Math.min(uncover[i], Math.max(0, until - s[i])), i > 0 && linked[i - 1] ? i - 1 : null, i);
    if (!linked[i]) add(`out:${words[i].id}`, exitFrom[i], exitHide[i], Math.min(exitHide[i] + cover, sung[i].hardEnd, i + 1 < n ? passFrom(i + 1) : Infinity), i, null);
  }
  return { words, passes, region, options: o };
};

// ---------------------------------------------------------------- a moment

/** When a cell of a pass starts to go on, and when it starts to go off. */
const startsOn = (pass: Pass, i: number) => pass.from + pass.ranks[i] * (1 - SOFT) * (pass.swap - pass.from);
const startsOff = (pass: Pass, i: number) => pass.swap + pass.ranks[i] * (1 - SOFT) * (pass.to - pass.swap);

/** How much of a cell is on at song time t: 0 (off) to 1 (the whole square). Every cell is whole at the pass's swap. */
export const cellAt = (pass: Pass, i: number, t: number): number => {
  if (t < pass.from || t >= pass.to) return 0;
  if (t < pass.swap) {
    const a = startsOn(pass, i);
    const grow = SOFT * (pass.swap - pass.from);
    return t < a ? 0 : grow > 0 ? Math.min(1, (t - a) / grow) : 1;
  }
  const b = startsOff(pass, i);
  const shrink = SOFT * (pass.to - pass.swap);
  return t < b ? 1 : shrink > 0 ? Math.max(0, 1 - (t - b) / shrink) : 0;
};

const px = (v: number) => +v.toFixed(2);
const square = (x: number, y: number, side: number) => `M${px(x)} ${px(y)}h${px(side)}v${px(side)}h${px(-side)}Z`;

/**
 * What shows at song time t: the word on screen (at most one), the path its text is cut to (even-odd; null for the
 * whole word), and the cells that are on. While a pass closes over a word, the word is cut away under every cell that
 * has started to go on; while a pass clears off a word, the word shows only where a cell has started to go off.
 */
export const liveAt = (p: StylePlan, t: number): Live => {
  const index = p.words.findIndex(w => t >= w.show && t < w.hide);
  const word = index >= 0 ? p.words[index] : null;
  let clip: string | null = null;
  const cells: Cell[] = [];
  const gap = p.options.gap;
  for (const pass of p.passes) {
    if (t < pass.from || t >= pass.to) continue;
    const covering = word !== null && pass.out === index && t < pass.swap;
    const clearing = word !== null && pass.in === index && t >= pass.swap;
    // covering: the whole region, less the cells that have started; clearing: only the cells that have started
    let path = covering ? `M${px(p.region.x)} ${px(p.region.y)}h${px(p.region.width)}v${px(p.region.height)}h${px(-p.region.width)}Z` : '';
    for (let i = 0; i < pass.ranks.length; i++) {
      const x = pass.x0 + (i % pass.cols) * pass.cell;
      const y = pass.y0 + Math.floor(i / pass.cols) * pass.cell;
      if ((covering && t >= startsOn(pass, i)) || (clearing && t >= startsOff(pass, i))) path += square(x, y, pass.cell);
      const k = cellAt(pass, i, t);
      if (k <= 0) continue;
      const side = pass.cell * (1 - gap) * k;
      cells.push({ x: x + (pass.cell - side) / 2, y: y + (pass.cell - side) / 2, side, tint: pass.tints[i] });
    }
    // a pass that clears with no cell started yet shows none of the word
    if (covering || clearing) clip = path || 'M0 0Z';
  }
  return { word, clip, cells };
};

/** The cells that are on at a moment as one path a colour of the palette (a colour with no cell on is left out). */
export const cellPaths = (cells: Cell[], palette: string[]): { colour: string; d: string }[] => {
  const by = new Map<string, string>();
  for (const c of cells) {
    const colour = colourOf(palette, c.tint);
    by.set(colour, (by.get(colour) ?? '') + square(c.x, c.y, c.side));
  }
  return [...by].map(([colour, d]) => ({ colour, d }));
};

/**
 * What the style draws at song time t, in frame pixels: one box for the word on screen, the upright box its text is
 * laid out in (while cells still lie over part of it, too); [] when no word shows. The cells are not text, so they have
 * no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const w = p.words.find(u => t >= u.show && t < u.hide);
  return w ? [{ x: w.x, y: w.y, w: w.w, h: w.size, text: w.text }] : [];
};
