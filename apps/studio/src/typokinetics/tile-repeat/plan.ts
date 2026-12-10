// tile-repeat's plan: the sung words are cut into short blocks (a phrase stacked on one to three width-fitted rows),
// and each block is drawn as a tile repeated in a grid that zooms out and back in, turns into mirrored quarter tiles,
// or warps panel by panel. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws
// what `drawAt` gives for the current frame.
//
// The reading place: the top-left tile is the block itself, always upright, unmirrored and unwarped, at full strength
// and never smaller than a readable size; the other tiles are repeats, dimmer, the texture around it. The layout moves
// in steps (a grid count, a quarter turn, a warp, the window), at most 3 a second whatever the tempo: on a block's
// arrival (its entrance is the step), or in a block's hold once its words have been read, on the beats when the song
// has them; the reading tile is at rest while its words are sung.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, MOVES, type Move, type Options } from './options.ts';

/** A block is whole (arrived, at full strength, at rest) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more never share a block. */
export const NEVER_JOIN = 0.5;
/** A word never shows more than this long before it is sung (it starts the next block instead). */
export const EARLY = 0.4;
/** The most words a block takes. */
export const MAX_WORDS = 4;
/** The most rows a block is stacked on. */
const MAX_ROWS = 3;
/** The longest a step of the layout takes, seconds (a block that arrives with a step is readable by then). */
export const STEP = 0.15;
/** The least time between two steps of the layout: never more than 3 in any second. */
export const MIN_STEP = 0.34;
/** Steps in a block's hold are at least this far apart, and without beats this far apart exactly. */
export const HOLD_GAP = 0.5;
/** How far ahead a step looks for a block with a long word, so the grid is never too fine for the block on screen. */
const LOOK = 1;
/** A block fades in this long at the start of a run, and out this long at its end (both shorten on a short block). */
const FADE_IN = 0.15;
const FADE_OUT = 0.3;
/** Nothing stays longer than this after its line ends; a block with nothing after it stays at least DWELL. */
const AFTER_LINE = 1.8;
const DWELL = 1;
/** A beat this close after a block's start still counts as its own. */
const BEAT_NEAR = 0.09;
/** The margin before another part's next line, besides one frame: that part's first unit may start this early. */
export const PART_MARGIN = 0.2;
/** The reading tile's smallest row is at least this part of the region's shorter side (else the grid stays coarser). */
export const READ_FLOOR = 0.06;
/** No word is ever drawn smaller than this part of the region's shorter side when a coarser grid can avoid it. */
export const FLOOR = 0.045;
/** Within a block no row is more than this many times the size of its smallest. */
export const RATIO = 3;
/** Rows of a block sit this many sizes apart. */
const PITCH = 0.94;
/** Room inside each tile, as a part of its shorter side. */
const PAD = 0.07;
/** The pinwheel: the whole block, then this many quarter-tile poses before it comes back to whole. */
const TURNS = 3;
/** Slices a warped tile is cut into. */
export const SLICES = 8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    grid: Number.isFinite(o.grid) && o.grid >= 2 && o.grid <= 4 ? Math.round(o.grid) : d.grid,
    move: MOVES.includes(o.move) ? o.move : d.move,
    texture: o.texture >= 0.1 && o.texture <= 0.9 ? o.texture : d.texture,
    weight: o.weight >= 100 && o.weight <= 900 ? o.weight : d.weight,
    hold: o.hold >= 0 && o.hold <= AFTER_LINE ? o.hold : d.hold,
    font: o.font.trim() ? o.font : d.font,
    alt: o.alt.trim() ? o.alt : d.alt,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.03 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/** A sung word and its line. */
type Word = { text: string; start: number; lineId: string; lineStart: number; lineEnd: number; first: boolean };

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
const wordsOf = (lines: LyricLine[]): Word[] => {
  const out: Word[] = [];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    const timed = line.words.filter(w => w.text.trim());
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const step = (line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = timed.length ? timed[i].end : line.start + (i + 1) * step;
      out.push({ text, start, lineId: line.id, lineStart: line.start, lineEnd: Math.max(line.end, end, start), first: i === 0 });
    });
  }
  // a stable sort: words of overlapping lines take their turns by time
  return out.map((w, i) => ({ w, i })).sort((a, b) => a.w.start - b.w.start || a.i - b.i).map(x => x.w);
};

/** A row of a block, in the block's own frame (the inner region at one tile, 0..W × 0..H). */
export type Row = { text: string; x: number; y: number; w: number; size: number };
/** A block's rows and the box they fill. */
export type Block = { rows: Row[]; x0: number; y0: number; x1: number; y1: number; smallest: number };

/**
 * A block laid out in a W × H tile: one to three rows, each as wide as the tile (less its room) unless that would make
 * it over RATIO times its smallest row, smaller together when they are too tall, left aligned and centred top to
 * bottom; of all the ways to cut the words into rows, the one whose smallest row is biggest (fewer rows on a tie).
 */
export const layBlock = (texts: string[], W: number, H: number, measure: Measure): Block => {
  const pad = PAD * Math.min(W, H);
  const bw = Math.max(1, W - 2 * pad);
  const bh = Math.max(1, H - 2 * pad);
  const unit = (text: string) => Math.max(1e-6, measure(text, 100) / 100);
  let best: { rows: string[]; sizes: number[]; min: number } | null = null;
  const tryRows = (rows: string[]) => {
    let sizes = rows.map(r => bw / unit(r));
    const min0 = Math.min(...sizes);
    sizes = sizes.map(s => Math.min(s, RATIO * min0));
    const total = sizes.reduce((a, s, i) => a + (i < sizes.length - 1 ? s * PITCH : s), 0);
    if (total > bh) sizes = sizes.map(s => (s * bh) / total);
    const min = Math.min(...sizes);
    if (!best || min > best.min + 1e-6) best = { rows, sizes, min };
  };
  // every cut of the words into 1 to MAX_ROWS rows of consecutive words
  const cut = (from: number, rows: string[]) => {
    if (from === texts.length) return tryRows(rows);
    if (rows.length === MAX_ROWS) return;
    for (let to = from + 1; to <= texts.length; to++) cut(to, [...rows, texts.slice(from, to).join(' ')]);
  };
  cut(0, []);
  const b = best as { rows: string[]; sizes: number[]; min: number } | null;
  if (!b) return { rows: [], x0: W / 2, y0: H / 2, x1: W / 2, y1: H / 2, smallest: 0 };
  const total = b.sizes.reduce((a, s, i) => a + (i < b.sizes.length - 1 ? s * PITCH : s), 0);
  let y = pad + (bh - total) / 2;
  const rows: Row[] = b.rows.map((text, i) => {
    const size = b.sizes[i];
    const row = { text, x: pad, y, w: measure(text, size), size };
    y += size * PITCH;
    return row;
  });
  return {
    rows,
    x0: pad,
    y0: rows[0].y,
    x1: pad + Math.max(...rows.map(r => r.w)),
    y1: rows[rows.length - 1].y + rows[rows.length - 1].size,
    smallest: b.min,
  };
};

/** The layout's state between steps: grid level, pinwheel phase, warp phase, window, and which way the zoom goes. */
export type State = { level: number; phase: number; warp: number; window: number; dir: number };
const REST: State = { level: 1, phase: 0, warp: 0, window: 0, dir: 1 };
const same = (a: State, b: State) => a.level === b.level && a.phase === b.phase && a.warp === b.warp && a.window === b.window;
/** A step of the layout: from state `a` to `b`, starting at t and taking d seconds (0: at once, nothing on screen). */
export type Step = { t: number; d: number; a: State; b: State };

/** A block as timed and laid out. */
export type Piece = {
  id: string;
  words: Word[];
  text: string;
  from: number;
  to: number;
  /** Its entrance: a step of the layout, a cut, or a fade at the start of a run. */
  enter: number;
  kind: 'fade' | 'cut' | 'step';
  /** Its exit fade, at the end of a run (0 when the next block takes over). */
  fadeOut: number;
  /** The finest grid (tiles a side) at which its reading tile still reads. */
  maxLevel: number;
  block: Block;
};

export type StylePlan = {
  o: Options;
  region: Region;
  /** The inner region the tiles share, in frame pixels. */
  X0: number;
  Y0: number;
  W: number;
  H: number;
  pieces: Piece[];
  steps: Step[];
  seed: number;
};

/** WHOLE in the video's frames: the least whole time a block is drawn for, as a count of frames (8 at 30 fps). */
export const wholeTime = (frame: number) => Math.ceil(WHOLE / frame - 1e-9) * frame;
/**
 * The longest an entrance may take on a block shown for `time` seconds: `most`, at most a third, and short enough to
 * leave the block whole for WHOLE counted in drawn frames; never under 2 frames.
 */
const enterOf = (time: number, most: number, frame: number) =>
  clamp(Math.min(most, time / 3, time - wholeTime(frame)), Math.min(2 * frame, Math.max(0, time)), Math.max(2 * frame, most));

/**
 * Which words share a block: the cut with the fewest blocks where every block is whole for WHOLE, a line break the
 * preferred boundary. A block never takes more than MAX_WORDS words, a word sung NEVER_JOIN or more after the one before
 * it, nor one sung more than EARLY after its first; it crosses a line break only where a block on either side would
 * otherwise be whole for under WHOLE. `endOf(i, j)` is when a block of words [i, j) stops.
 */
const groupWords = (words: Word[], endOf: (i: number, j: number) => number, frame: number): [number, number][] => {
  const n = words.length;
  const may = (i: number, j: number) => {
    if (j - i > MAX_WORDS) return false;
    for (let k = i + 1; k < j; k++) if (words[k].start - words[k - 1].start >= NEVER_JOIN || words[k].start - words[i].start > EARLY + 1e-9) return false;
    return true;
  };
  const cost = (i: number, j: number) => {
    const time = endOf(i, j) - words[i].start;
    const whole = time - enterOf(time, STEP, frame);
    let c = 1;
    if (whole < wholeTime(frame) - 1e-9) c += 100 + 1000 * (wholeTime(frame) - whole);
    for (let k = i + 1; k < j; k++) if (words[k].first) c += 30;
    return c;
  };
  const best: number[] = Array(n + 1).fill(Infinity);
  const next: number[] = Array(n + 1).fill(n);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--)
    for (let j = i + 1; j <= n && may(i, j); j++) {
      const c = cost(i, j) + best[j];
      if (c < best[i]) {
        best[i] = c;
        next[i] = j;
      }
    }
  const groups: [number, number][] = [];
  for (let i = 0; i < n; i = next[i]) groups.push([i, next[i]]);
  return groups;
};

/** The levels a move can be at for a block: zoom and warp use the grid level, the pinwheel is whole (1) or quarters (2). */
const levelOf = (s: State, move: Move) => (move === 'pinwheel' ? (s.phase > 0 ? 2 : 1) : s.level);

/** The next state at a step, never finer than `most` tiles a side. */
const advance = (s: State, most: number, o: Options): State => {
  const window = o.invert ? s.window + 1 : s.window;
  const top = Math.max(1, Math.min(o.grid, most));
  if (o.move === 'pinwheel') return { ...s, window, phase: top >= 2 ? (s.phase + 1) % (TURNS + 1) : 0 };
  if (o.move === 'warp') {
    if (s.level !== top) return { ...s, window, level: top };
    return { ...s, window, warp: top > 1 ? s.warp + 1 : s.warp };
  }
  // zoom: up and down between one tile and the grid's size, one level a step
  if (s.level > top) return { ...s, window, level: top, dir: -1 };
  let dir = s.dir;
  let level = s.level + dir;
  if (level > top) {
    dir = -1;
    level = s.level - 1;
  }
  if (level < 1) {
    dir = 1;
    level = Math.min(2, top);
  }
  return { ...s, window, level, dir };
};

/** The state a run ends in: back to one block. */
const backToOne = (s: State, o: Options): State => (o.move === 'pinwheel' ? { ...s, phase: 0 } : { ...s, level: 1, dir: 1 });

/**
 * The plan: the words cut into blocks, each laid out once for a tile of the inner region, and the steps of the layout
 * over the song. A block shows from its first word's start (never late, never early) until the next block's start, or,
 * with nothing after it, for its hold (at least DWELL), never past AFTER_LINE after its line ends nor on the song's last
 * frame, and in a score before another part's next line (PART_MARGIN and a frame before it). An option of the wrong
 * kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const frame = 1 / (fps > 0 ? fps : 30);
  const edge = edgeOf(region);
  const X0 = region.x + edge;
  const Y0 = region.y + edge;
  const W = Math.max(1, region.width - 2 * edge);
  const H = Math.max(1, region.height - 2 * edge);
  const short = Math.min(region.width, region.height);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const words = wordsOf(lines);
  const n = words.length;

  // in a score: the next line of any other part after a line, by the line's start
  const own = new Set(lines.map(l => l.id));
  const others = (manifest.lyrics ?? []).filter(l => !own.has(l.id) && l.text?.trim()).map(l => l.start);
  const otherAfter = (lineStart: number) => Math.min(Infinity, ...others.filter(s => s > lineStart + 1e-6));

  const endOf = (i: number, j: number) => {
    const ws = words.slice(i, j);
    const lineEnd = Math.max(...ws.map(w => w.lineEnd));
    const hold = Math.min(Math.max(lineEnd + o.hold, words[i].start + DWELL), lineEnd + AFTER_LINE, songEnd);
    const nextStart = j < n ? words[j].start : Infinity;
    let to = Math.min(nextStart, hold);
    const other = otherAfter(Math.max(...ws.map(w => w.lineStart))) - PART_MARGIN - frame;
    if (Number.isFinite(other) && !(nextStart <= other + PART_MARGIN + frame - 1e-6)) to = Math.min(to, other);
    // never gone before it has been whole for WHOLE (when the song lasts that long)
    const time = to - words[i].start;
    const least = wholeTime(frame) + enterOf(Math.max(time, wholeTime(frame) * 1.5), STEP, frame);
    return Math.min(Math.max(to, words[i].start + least), songEnd, nextStart);
  };

  const groups = groupWords(words, endOf, frame);
  const show = (t: string) => (o.allCaps ? t.toUpperCase() : t);
  const pieces: Piece[] = [];
  for (const [i, j] of groups) {
    const ws = words.slice(i, j);
    const from = ws[0].start;
    const to = endOf(i, j);
    // a block with no time (sung at the very moment of the next, or past the song's end) joins the one before it
    if (!(to - from > 1e-6)) {
      const last = pieces.at(-1);
      if (last) {
        last.words.push(...ws);
        last.text = last.words.map(w => w.text).join(' ');
      }
      continue;
    }
    pieces.push({ id: `${ws[0].lineId}-${i}`, words: ws, text: ws.map(w => w.text).join(' '), from, to, enter: 0, kind: 'fade', fadeOut: 0, maxLevel: 1, block: undefined as unknown as Block });
  }
  for (const p of pieces) {
    p.block = layBlock(p.words.map(w => show(w.text)), W, H, measure);
    let most = 1;
    for (let k = 2; k <= o.grid; k++) if (p.block.smallest / k >= READ_FLOOR * short - 1e-6) most = k;
    p.maxLevel = most;
  }

  // the steps of the layout
  const beats = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite);
  const steps: Step[] = [];
  let state = REST;
  let last = -Infinity;
  const go = (t: number, d: number, next: State) => {
    if (same(state, next)) return false;
    steps.push({ t, d, a: state, b: next });
    state = next;
    if (d > 0) last = t;
    return true;
  };
  const mostAt = (k: number, t: number) => {
    let most = o.grid;
    for (let m = k; m < pieces.length && pieces[m].from < t + LOOK; m++) if (pieces[m].to > t) most = Math.min(most, pieces[m].maxLevel);
    return most;
  };
  pieces.forEach((p, k) => {
    const prev = pieces[k - 1];
    const next = pieces[k + 1];
    const time = p.to - p.from;
    const starts = !prev || prev.to < p.from - 1e-6;
    const ends = !next || next.from > p.to + 1e-6;
    if (starts) {
      // a run starts with one block, faded in; nothing was on screen before it
      if (!same(state, { ...REST, window: state.window })) steps.push({ t: p.from, d: 0, a: state, b: (state = { ...REST, window: state.window }) });
      p.kind = 'fade';
      p.enter = enterOf(time, FADE_IN, frame);
    } else {
      // the arrival: a step on the beat (on every arrival without beats), and always when the grid is too fine for it
      const forced = levelOf(state, o.move) > p.maxLevel;
      const onBeat = !beats.length || beats.some(b => b > prev.from + BEAT_NEAR && b <= p.from + BEAT_NEAR);
      p.kind = 'cut';
      p.enter = enterOf(time, 2 * frame, frame);
      if ((onBeat || forced) && p.from - last >= MIN_STEP - 1e-9) {
        const enter = enterOf(time, STEP, frame);
        if (go(p.from, enter, advance(state, mostAt(k, p.from), o))) {
          p.kind = 'step';
          p.enter = enter;
        }
      }
    }
    // the exit at the end of a run: back to one block, then a fade; the fade shortens first, then the zoom back goes
    const read = Math.max(WHOLE, 0.3 + 0.12 * p.words.length);
    const lastSung = p.words[p.words.length - 1].start;
    const settled = Math.max(p.from + p.enter + wholeTime(frame), lastSung + WHOLE);
    if (ends) p.fadeOut = Math.max(0, Math.min(FADE_OUT, p.to - settled));
    const exitAt = ends ? p.to - p.fadeOut - STEP : Infinity;
    // the hold: once its words have been read, the tiles keep living on the beats (or every HOLD_GAP without them)
    const free = Math.max(p.from + p.enter + read, lastSung + 0.3);
    const until = Math.min(ends ? exitAt - MIN_STEP : p.to - MIN_STEP, (ends ? p.to - p.fadeOut : p.to) - STEP - frame);
    const candidates = beats.length
      ? beats.filter(b => b >= free && b <= until)
      : Array.from({ length: Math.max(0, Math.floor((until - free) / HOLD_GAP + 1e-9) + 1) }, (_, m) => free + m * HOLD_GAP);
    for (const c of candidates) if (c - last >= HOLD_GAP - 1e-9 && c <= until + 1e-9) go(c, STEP, advance(state, mostAt(k, c), o));
    // on the song's last beat before it when there is one
    const exitBeat = beats.filter(b => b >= Math.max(settled, last + MIN_STEP) - 1e-9 && b <= exitAt + 1e-9).at(-1);
    const exit = beats.length ? exitBeat : exitAt;
    if (ends && exit !== undefined && levelOf(state, o.move) > 1 && exit >= settled - 1e-9 && exit - last >= MIN_STEP - 1e-9) go(exit, STEP, backToOne(state, o));
  });
  return { o, region, X0, Y0, W, H, pieces, steps, seed: hash(lines.map(l => l.text).join('|')) };
};

/** An affine map [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (CSS matrix()). */
export type Mat = [number, number, number, number, number, number];
const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** How a repeat is bent: turned (degrees), mirrored, stretched, skewed (degrees) and sliced (a part of the block's width). */
export type Bend = { turn: number; mx: number; my: number; sx: number; sy: number; skx: number; sky: number; amp: number; freq: number; ph: number };
const PLAIN: Bend = { turn: 0, mx: 1, my: 1, sx: 1, sy: 1, skx: 0, sky: 0, amp: 0, freq: 0, ph: 0 };
const mixBend = (a: Bend, b: Bend, k: number): Bend => ({
  turn: lerp(a.turn, b.turn, k),
  // a mirror flips through a squeeze, never a jump
  mx: lerp(a.mx, b.mx, k),
  my: lerp(a.my, b.my, k),
  sx: lerp(a.sx, b.sx, k),
  sy: lerp(a.sy, b.sy, k),
  skx: lerp(a.skx, b.skx, k),
  sky: lerp(a.sky, b.sky, k),
  amp: lerp(a.amp, b.amp, k),
  freq: lerp(a.freq, b.freq, k),
  ph: lerp(a.ph, b.ph, k),
});

/** A tile as drawn: its cell, whether it is the reading tile, the map from the block's frame to the picture, its strength and its slicing. */
export type Tile = { i: number; j: number; reading: boolean; m: Mat; alpha: number; bend: Bend };
/** A repeat's strength inside the window: stronger, so the window's shape shows in the swapped colour; never the reading tile's full strength. */
export const insideAlpha = (tile: Tile): number => (tile.reading ? 1 : Math.min(0.85, tile.alpha * 1.8));
/** The window that swaps the type's colours, as a polygon in frame pixels. */
export type Window = [number, number][];
export type Drawn = { piece: Piece; alpha: number; tiles: Tile[]; window: Window | null; rest: boolean };

/** The bend of a warped repeat at a warp phase: each panel changes every other step, half the panels at a time. */
const warpBend = (p: StylePlan, idx: number, warp: number): Bend => {
  const epoch = Math.floor((warp + (idx % 2)) / 2);
  const r = rng(hash(`${p.seed}|warp|${idx}|${epoch}`));
  const kind = Math.floor(r() * 4);
  const sign = r() < 0.5 ? -1 : 1;
  if (kind === 0) return { ...PLAIN, skx: sign * (14 + 10 * r()), sky: -sign * 4 * r() };
  if (kind === 1) return r() < 0.5 ? { ...PLAIN, sx: 0.62 + 0.12 * r(), sy: 1.25 + 0.2 * r() } : { ...PLAIN, sx: 1.25 + 0.15 * r(), sy: 0.65 + 0.1 * r() };
  if (kind === 2) return { ...PLAIN, amp: 0.07 + 0.05 * r(), freq: 2.6 + 0.5 * r(), ph: 6.3 * r() };
  return { ...PLAIN, amp: 0.05 + 0.04 * r(), freq: 0.7 + 0.3 * r(), ph: 6.3 * r(), skx: sign * 6 * r() };
};

/** The pinwheel's pose of a quarter tile: the kaleidoscope's mirrors, turned a quarter more at each pose. */
const quarterBend = (i: number, j: number, pose: number): Bend => {
  const base: Bend = i === 1 && j === 0 ? { ...PLAIN, mx: -1 } : i === 0 && j === 1 ? { ...PLAIN, my: -1 } : { ...PLAIN, turn: 180 };
  return { ...base, turn: base.turn + 90 * pose };
};

/** Whether a bend leaves the block as it is laid out. */
export const isPlain = (b: Bend): boolean =>
  Math.abs(b.turn) < 1e-9 && b.mx === 1 && b.my === 1 && b.sx === 1 && b.sy === 1 && b.skx === 0 && b.sky === 0 && b.amp === 0;

/** The bend's linear part (turn · mirror · stretch · skew). */
const linear = (b: Bend): Mat => {
  const r = (b.turn * Math.PI) / 180;
  const rot: Mat = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
  const mir: Mat = [b.mx * b.sx, 0, 0, b.my * b.sy, 0, 0];
  const sk: Mat = [1, Math.tan((b.sky * Math.PI) / 180), Math.tan((b.skx * Math.PI) / 180), 1, 0, 0];
  return mul(rot, mul(mir, sk));
};

/**
 * A tile's map: the block, bent about the tile's centre and made as much smaller as keeps its bent rows inside the
 * tile, placed in cell (i, j) of a grid whose tiles are `s` of the inner region.
 */
const tileMat = (p: StylePlan, block: Block, i: number, j: number, s: number, bend: Bend): Mat => {
  const L = linear(bend);
  const cw = block.x1 - block.x0;
  const spread = bend.amp * cw;
  let mx = 1e-6;
  let my = 1e-6;
  for (const [x, y] of [
    [block.x0 - spread, block.y0],
    [block.x1 + spread, block.y0],
    [block.x0 - spread, block.y1],
    [block.x1 + spread, block.y1],
  ]) {
    const [u, v] = apply(L, x - p.W / 2, y - p.H / 2);
    mx = Math.max(mx, Math.abs(u));
    my = Math.max(my, Math.abs(v));
  }
  // the block as laid out fits its tile less its room; a bent one is made smaller until it does too
  const pad = PAD * Math.min(p.W, p.H);
  const k = isPlain(bend) ? 1 : Math.min(1, (p.W / 2 - pad / 2) / mx, (p.H / 2 - pad / 2) / my);
  const cx = p.X0 + (i + 0.5) * p.W * s;
  const cy = p.Y0 + (j + 0.5) * p.H * s;
  return mul([s * k, 0, 0, s * k, cx, cy], mul(L, [1, 0, 0, 1, -p.W / 2, -p.H / 2]));
};

/** The window's polygon at a window number: a circle or a diamond, its place and size from the number. */
const windowOf = (p: StylePlan, w: number): { cx: number; cy: number; r: number; diamond: number; turn: number } => {
  const g = rng(hash(`${p.seed}|window|${w}`));
  const short = Math.min(p.W, p.H);
  return { cx: p.X0 + p.W * (0.3 + 0.4 * g()), cy: p.Y0 + p.H * (0.3 + 0.4 * g()), r: short * (0.3 + 0.14 * g()), diamond: w % 2, turn: 45 * g() };
};
const windowPolygon = (p: StylePlan, a: number, b: number, k: number): Window => {
  const wa = windowOf(p, a);
  const wb = windowOf(p, b);
  const cx = lerp(wa.cx, wb.cx, k);
  const cy = lerp(wa.cy, wb.cy, k);
  const r = lerp(wa.r, wb.r, k);
  const d = lerp(wa.diamond, wb.diamond, k);
  const turn = (lerp(wa.turn, wb.turn, k) * Math.PI) / 180;
  return Array.from({ length: 48 }, (_, n) => {
    const phi = (n / 48) * 2 * Math.PI;
    // a diamond is the circle pulled in to |x| + |y| = 1.2 r
    const toDiamond = 1.2 / (Math.abs(Math.cos(phi)) + Math.abs(Math.sin(phi)));
    const rr = r * lerp(1, toDiamond, d);
    return [cx + rr * Math.cos(phi + turn), cy + rr * Math.sin(phi + turn)] as [number, number];
  });
};

/** The step under way or last done at t. */
const stepAt = (p: StylePlan, t: number): Step | undefined => {
  let found: Step | undefined;
  for (const s of p.steps) {
    if (s.t > t + 1e-9) break;
    found = s;
  }
  return found;
};

/** The tiles at a state, or between two states at progress k (0 to 1). */
const tilesBetween = (p: StylePlan, block: Block, a: State, b: State, k: number): Tile[] => {
  const { o } = p;
  const tex = o.texture;
  const tiles: Tile[] = [];
  const lattice = (s: number, extra: (i: number, j: number) => { alpha: number; bend: Bend } | null) => {
    const fit = Math.floor(1 / s + 1e-6);
    for (let j = 0; j < fit; j++)
      for (let i = 0; i < fit; i++) {
        if (i === 0 && j === 0) {
          tiles.push({ i, j, reading: true, m: tileMat(p, block, 0, 0, s, PLAIN), alpha: 1, bend: PLAIN });
          continue;
        }
        const x = extra(i, j);
        if (x && x.alpha > 1e-3) tiles.push({ i, j, reading: false, m: tileMat(p, block, i, j, s, x.bend), alpha: x.alpha, bend: x.bend });
      }
  };
  if (o.move === 'pinwheel') {
    const qa = a.phase > 0;
    const qb = b.phase > 0;
    const poseOf = (s: State) => Math.max(0, s.phase - 1);
    if (!qa && !qb) lattice(1, () => null);
    else if (qa && qb) lattice(0.5, (i, j) => ({ alpha: tex, bend: mixBend(quarterBend(i, j, poseOf(a)), quarterBend(i, j, poseOf(a) + (b.phase !== a.phase ? 1 : 0)), k) }));
    else {
      // whole to quarters: the block shrinks to its quarter, then the other three turn in; quarters to whole the other way
      const out = !qa && qb;
      const kk = out ? k : 1 - k;
      const pose = out ? poseOf(b) : poseOf(a);
      if (kk < 0.5) lattice(lerp(1, 0.5, ease(kk / 0.5)), () => null);
      else {
        const turnIn = ease((kk - 0.5) / 0.5);
        lattice(0.5, (i, j) => {
          const end = quarterBend(i, j, pose);
          return { alpha: tex * turnIn, bend: { ...end, turn: end.turn - 90 * (1 - turnIn) } };
        });
      }
    }
    return tiles;
  }
  // zoom and warp: a grid that zooms between a.level and b.level tiles a side. The tiles both levels have move with
  // the zoom; the ones only the finer level has stay on its grid, growing in as the grid zooms out, shrinking away as
  // it zooms in.
  const e = ease(k);
  const s = lerp(1 / a.level, 1 / b.level, e);
  const kept = Math.min(a.level, b.level);
  const fine = Math.max(a.level, b.level);
  const out = b.level > a.level;
  const bendOf = (i: number, j: number, st: State) => (o.move === 'warp' ? warpBend(p, j * Math.max(1, st.level) + i, st.warp) : PLAIN);
  for (let j = 0; j < fine; j++)
    for (let i = 0; i < fine; i++) {
      if (i === 0 && j === 0) {
        tiles.push({ i, j, reading: true, m: tileMat(p, block, 0, 0, s, PLAIN), alpha: 1, bend: PLAIN });
        continue;
      }
      if (Math.max(i, j) < kept) {
        const bend = o.move === 'warp' ? mixBend(bendOf(i, j, a), bendOf(i, j, b), e) : PLAIN;
        tiles.push({ i, j, reading: false, m: tileMat(p, block, i, j, s, bend), alpha: tex, bend });
        continue;
      }
      // only on the finer grid: in late as it zooms out, away early as it zooms in, so they barely cross the block
      const grow = out ? clamp((k - 0.4) / 0.6) : clamp(1 - k / 0.4);
      if (grow <= 1e-3) continue;
      const bend = bendOf(i, j, out ? b : a);
      const m = tileMat(p, block, i, j, 1 / fine, bend);
      // smaller about its own centre while it comes or goes
      const g = lerp(0.6, 1, grow);
      const cx = p.X0 + (i + 0.5) * (p.W / fine);
      const cy = p.Y0 + (j + 0.5) * (p.H / fine);
      tiles.push({ i, j, reading: false, m: mul([g, 0, 0, g, cx * (1 - g), cy * (1 - g)], m), alpha: tex * grow, bend });
    }
  return tiles;
};

/** The block that shows at song time t (one at a time: each is cut by the next), or none. */
export const pieceAt = (p: StylePlan, t: number): Piece | undefined => p.pieces.find(q => t >= q.from && t < q.to);

/** How strongly a block shows at t: its entrance, then whole, then its exit fade at the end of a run. */
export const alphaOf = (q: Piece, t: number): number => {
  const k = q.enter > 0 ? clamp((t - q.from) / q.enter) : 1;
  const enter = q.kind === 'fade' ? k : q.kind === 'cut' ? lerp(0.5, 1, k) : 1;
  const exit = q.fadeOut > 0 ? clamp((q.to - t) / q.fadeOut) : 1;
  return Math.min(enter, exit);
};

/**
 * What the style draws at song time t: the block on screen, how strongly, its tiles (the reading tile first) and the
 * window; `rest` when no step is under way. Null when nothing shows.
 */
export const drawAt = (p: StylePlan, t: number): Drawn | null => {
  const piece = pieceAt(p, t);
  if (!piece || !piece.block.rows.length) return null;
  const alpha = alphaOf(piece, t);
  if (alpha <= 0) return null;
  const step = stepAt(p, t);
  const a = step ? step.a : REST;
  const b = step ? step.b : REST;
  const k = step ? (step.d > 0 ? clamp((t - step.t) / step.d) : 1) : 1;
  const rest = k >= 1 - 1e-9;
  const tiles = rest ? tilesBetween(p, piece.block, b, b, 1) : tilesBetween(p, piece.block, a, b, k);
  const window = p.o.invert ? windowPolygon(p, a.window, b.window, rest ? 1 : ease(k)) : null;
  return { piece, alpha, tiles, window, rest };
};

/** A row's slice offsets in a tile: how far each of the SLICES strips is pushed sideways, in the block's frame. */
export const sliceOffsets = (block: Block, bend: Bend): number[] =>
  Array.from({ length: SLICES }, (_, n) => bend.amp * (block.x1 - block.x0) * Math.sin(bend.ph + n * bend.freq));

/** A row's box in a tile: its rect (widened by the slices' push) mapped to the picture, the upright box around it. */
export const rowBox = (tile: Tile, block: Block, r: Row): TextBox => {
  const spread = tile.bend.amp * (block.x1 - block.x0);
  const pts = [
    apply(tile.m, r.x - spread, r.y),
    apply(tile.m, r.x + r.w + spread, r.y),
    apply(tile.m, r.x - spread, r.y + r.size),
    apply(tile.m, r.x + r.w + spread, r.y + r.size),
  ];
  const xs = pts.map(q => q[0]);
  const ys = pts.map(q => q[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, text: r.text };
};

/** What the style draws at song time t, in frame pixels: a box a row of every tile that shows; [] when nothing shows. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const d = drawAt(p, t);
  if (!d) return [];
  return d.tiles.flatMap(tile => d.piece.block.rows.map(r => rowBox(tile, d.piece.block, r)));
};

/** The measure the scene and the tests share the shape of. */
export type { Measure, Manifest };
