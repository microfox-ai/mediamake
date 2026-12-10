// letter-mosaic's plan: the picture seen again through a grid of small turned letters, with the words being sung on it
// as one plain reading copy. The sung words are cut into short units; each unit is the reading copy, still and whole in
// one steady place low in the region, inside a clear window the grid leaves free. Around it a grid of cells fills the
// region: each cell a letter of the unit's words (or one chosen character), turned along a slow flowing field, and the
// scene fills the letters with a box of the picture, so the grid as a whole shows the image. The grid sweeps in across
// the region when a run of units starts, changes its letters to each new unit (at most twice a second, by a quick
// sweep), swirls slowly while it holds and blanks out in a sweep before the run ends. Nothing here reads the picture:
// which part shows is the `inside.from` box, and the cells' turn comes from a seeded field. Pure, with no JSX, so it is
// tested in node with a stand-in measure; index.tsx only draws `drawAt` for a frame.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PictureState, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Box, type Options } from './options.ts';

/** A unit is whole (drawn, at full strength, still) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more never share a unit. */
export const NEVER_JOIN = 0.5;
/** A word never shows more than this long before it is sung (it starts the next unit instead). */
export const EARLY = 0.4;
/** The latest a unit's copy is first drawn whole after its first word is sung. */
export const LATE = 0.2;
/** The most words a unit takes. */
export const MAX_WORDS = 4;
/** A unit shorter than this is avoided a little; three units in a row span a second, so the copy changes at most 3 times a second. */
const MIN_UNIT = 0.34;
/** A gap shorter than this between two units is bridged: the first stays until the second. */
const BRIDGE = 0.5;
/** Nothing stays longer than this after its line ends; a unit with nothing after it stays at least DWELL. */
export const AFTER_LINE = 1.8;
const DWELL = 1;
/** Seconds a unit stays after its line ends when nothing comes next. */
export const HOLD = 0.6;
/** The margin before another part's next line, besides one frame: that part's first unit may start this early. */
export const PART_MARGIN = 0.2;

/** No word of the reading copy is drawn smaller than this part of the region's shorter side. */
export const FLOOR = 0.045;
/** The reading copy's size, as a part of the region's shorter side (smaller only to fit). */
const COPY = 0.08;
/** The copy takes at most this part of the inner width, and its rows sit this many sizes apart. */
const COPY_WIDTH = 0.9;
const COPY_PITCH = 1.15;
/** The copy's rows: at most 2, more only when 2 cannot keep the floor. */
const COPY_ROWS = 2;
/** The copy's middle sits this far down the inner region (a caption's place, leaving the picture's middle to the grid). */
const COPY_Y = 0.8;
/** The clear window round the copy: this many copy sizes on each side, and at least one cell. */
const WINDOW = 0.35;
/** How ragged the window's edge is (its reach out past the rounded box, as a part of it, at most). */
const WINDOW_RAG = 0.35;

/** The cells' spacing, as a part of the region's shorter side: its bounds, and the least in pixels that still shows a letter. */
export const CELL = { least: 0.018, most: 0.08 };
export const PITCH_PX = 10;
/** At most this many cells: the spacing opens up beyond. */
export const MAX_CELLS = 2500;
/** A cell's letter is this part of the spacing (so a turned letter never touches the next). */
export const GLYPH = 0.8;

/** The grid sweeps in over this, blanks out over this, and changes its letters over this (each the most; a short run takes less). */
export const SWEEP_IN = 0.45;
export const SWEEP_OUT = 0.4;
export const CHANGE = 0.2;
/** Changes of the whole grid (in, a change of letters, out) start at least this far apart: at most 2 in any second, with room to spare. */
export const CHANGE_GAP = 0.55;
/** A run of units shorter than this gets no grid (the copy alone shows). */
export const GRID_MIN = 1;
/** The grid stays up across a gap between units shorter than this. */
const GRID_BRIDGE = 0.8;

/** The fastest turn `swirl` may ask, degrees a second (beyond it the grid shimmers). */
export const SWIRL_MAX = 60;
/** The swirl's swing either side of the field, degrees, and the field's own turn either side of upright. */
const SWING = 30;
const FIELD = [55, 35];

/** A marked word takes the key colour at most this many times in any second. */
const MARKS_PER_SECOND = 3;

/** The picture behind while the grid is up: no ease of it is shorter than this, so its brightness never jumps. */
export const EASE_LEAST = 0.3;
/** How far the picture's saturation drops with it, at the full dim. */
const DIM_SATURATE = 0.3;
/** The picture behind while the grid is up: its brightness (1 = as it is). */
export const DIM = 0.4;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** A number held to [a, b] (out of range takes the nearest bound); not a number gives d. */
const within = (v: number, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);

/** Grapheme clusters of a text: a cell holds a whole one, never a part. */
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
export const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);
const isLetter = (c: string) => /[\p{L}\p{N}]/u.test(c);

/**
 * The `from` box as the plan trusts it: a side left out or not a number is the default's, each held to 0..1; a box
 * under 0.05 of the frame wide or high, or turned inside out, is the whole frame.
 */
export const boxOf = (given: unknown): Box => {
  const d = DEFAULTS.inside.from;
  const g = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>;
  const side = (k: keyof Box) => (typeof g[k] === 'number' && Number.isFinite(g[k]) ? clamp(g[k] as number) : d[k]);
  const box = { x0: side('x0'), y0: side('y0'), x1: side('x1'), y1: side('y1') };
  return box.x1 - box.x0 >= 0.05 && box.y1 - box.y0 >= 0.05 ? box : { ...d };
};

/** `glyph` as the plan trusts it: 'lyric', or one character (a grapheme cluster that is not a space); else 'lyric'. */
export const glyphOf = (g: unknown): string => {
  if (typeof g !== 'string') return 'lyric';
  const s = g.trim();
  if (s.toLowerCase() === 'lyric') return 'lyric';
  const c = clusters(s);
  return c.length === 1 && !/^\s$/u.test(c[0]) ? c[0] : 'lyric';
};

/** Options as the plan trusts them: a value of the wrong kind gives the default, a number out of range the nearest bound. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    glyph: glyphOf(o.glyph),
    cell: within(o.cell, CELL.least, CELL.most, d.cell),
    swirl: within(o.swirl, 0, SWIRL_MAX, d.swirl),
    inside: { from: boxOf(o.inside.from) },
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.025 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/** A sung word, its line, and whether the line marks it (a `<b>` in its htmlText). */
export type Word = { text: string; start: number; lineId: string; lineStart: number; lineEnd: number; first: boolean; hero: boolean };

/** Which words of a line its htmlText marks with `<b>`, word by word; [] when it has none. */
export const heroFlags = (line: LyricLine): boolean[] => {
  const html = (line.metadata as Record<string, unknown> | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b\b/i.test(html)) return [];
  const flags: boolean[] = [];
  let inside = false;
  for (const token of html.split(/\s+/).filter(Boolean)) {
    let hero = false;
    let text = '';
    for (const part of token.split(/(<\/?b\s*>)/i)) {
      if (/^<b\s*>$/i.test(part)) inside = true;
      else if (/^<\/b\s*>$/i.test(part)) inside = false;
      else {
        const plain = part.replace(/<[^>]*>/g, '');
        if (plain) {
          text += plain;
          if (inside) hero = true;
        }
      }
    }
    if (text) flags.push(hero);
  }
  return flags;
};

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
const wordsOf = (lines: LyricLine[]): Word[] => {
  const out: Word[] = [];
  for (const line of lines) {
    if (!line.text?.trim()) continue;
    const timed = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const flags = heroFlags(line);
    const marks = flags.length === texts.length ? flags : [];
    const step = (line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = timed.length ? timed[i].end : line.start + (i + 1) * step;
      out.push({ text, start, lineId: line.id, lineStart: line.start, lineEnd: Math.max(line.end, end, start), first: i === 0, hero: !!marks[i] });
    });
  }
  // a stable sort: words of overlapping lines take their turns by time
  return out.map((w, i) => ({ w, i })).sort((a, b) => a.w.start - b.w.start || a.i - b.i).map(x => x.w);
};

/**
 * Which words share a unit: the cut with the least cost, a line break the preferred boundary. A unit never takes more
 * than MAX_WORDS words, a word sung NEVER_JOIN or more after the one before it, nor one sung more than EARLY after its
 * first. A unit whole for under WHOLE costs a lot (more the shorter), one under MIN_UNIT a little (less than crossing a
 * line break), and three units in a row that start and end within a second cost a lot (the copy changes at most 3
 * times a second); a one-word unit costs a little more than two to four, so a line splits into even phrases. A
 * shortest path over (word, the last two units' lengths).
 */
const groupWords = (words: Word[], endOf: (i: number, j: number) => number): [number, number][] => {
  const n = words.length;
  const may = (i: number, j: number) => {
    if (j - i > MAX_WORDS) return false;
    for (let k = i + 1; k < j; k++) if (words[k].start - words[k - 1].start >= NEVER_JOIN || words[k].start - words[i].start > EARLY + 1e-9) return false;
    return true;
  };
  const ends = new Map<number, number>();
  const end = (i: number, j: number) => {
    const key = i * (MAX_WORDS + 1) + (j - i);
    let v = ends.get(key);
    if (v === undefined) ends.set(key, (v = endOf(i, j)));
    return v;
  };
  const cost = (i: number, j: number) => {
    const time = end(i, j) - words[i].start;
    let c = 1;
    if (time < WHOLE - 1e-9) c += 100 + 1000 * (WHOLE - time);
    else if (time < MIN_UNIT - 1e-9) c += 5;
    for (let k = i + 1; k < j; k++) if (words[k].first) c += 30;
    if (j - i === 4) c += 0.5;
    if (j - i === 1) c += 0.3;
    return c;
  };
  const S = MAX_WORDS + 1;
  const idx = (i: number, a: number, b: number) => (i * S + a) * S + b;
  const best = new Float64Array((n + 1) * S * S).fill(Infinity);
  const from = new Int32Array((n + 1) * S * S).fill(-1);
  best[idx(0, 0, 0)] = 0;
  for (let i = 0; i < n; i++)
    for (let a = 0; a < S; a++)
      for (let b = 0; b < S; b++) {
        const here = best[idx(i, a, b)];
        if (!Number.isFinite(here)) continue;
        for (let j = i + 1; j <= n && may(i, j); j++) {
          let c = here + cost(i, j);
          if (a && b && end(i, j) - words[i - a - b].start < 1 - 1e-9) c += 200;
          const at = idx(j, j - i, a);
          if (c < best[at]) {
            best[at] = c;
            from[at] = idx(i, a, b);
          }
        }
      }
  let at = -1;
  for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) if (at < 0 || best[idx(n, a, b)] < best[at]) at = idx(n, a, b);
  const groups: [number, number][] = [];
  while (at >= 0 && from[at] >= 0) {
    const j = Math.floor(at / (S * S));
    const i = Math.floor(from[at] / (S * S));
    groups.unshift([i, j]);
    at = from[at];
  }
  return groups;
};

/** A unit as timed: its words, when its copy shows, and the letters it gives the grid (grapheme clusters, in order). */
export type UnitTime = { id: string; words: Word[]; from: number; to: number; letters: string[]; key: boolean[] };
/** A change of the grid's letters: from `at` (a sweep of CHANGE across the grid) the cells hold `letters`, from unit `unit`. */
export type GridChange = { at: number; letters: string[]; unit: number; seed: number };
/** A run of units with the grid up: it sweeps in from `inAt`, changes its letters, and blanks out from `outAt` to `end`. */
export type GridRun = { units: number[]; inAt: number; inDur: number; outAt: number; outDur: number; end: number; changes: GridChange[]; seed: number };
export type Timing = { o: Options; units: UnitTime[]; runs: GridRun[]; songEnd: number; lastLineEnd: number; firstLineStart: number; frame: number; forbid: [number, number][] };

/** WHOLE in the video's frames: the least whole time a unit is drawn for, as a count of frames (8 at 30 fps). */
export const wholeTime = (frame: number) => Math.ceil(WHOLE / frame - 1e-9) * frame;

/**
 * The timing of a part, with no layout (the picture state comes from it too):
 * - The words are cut into units (`groupWords`). A unit's copy shows from its first word's start (never late) until
 *   the next unit's start, or, with nothing after it, for its hold (at least DWELL), never past AFTER_LINE after its
 *   line ends nor on the song's last frame, and in a score before another part's next line (PART_MARGIN and a frame
 *   before it). A gap under BRIDGE to the next unit is bridged. It is never gone before it has been whole for WHOLE,
 *   nor before its last word is sung, unless the next unit or the song's end comes first.
 * - Units whose gaps are under GRID_BRIDGE (with no other part's line in between) make a run; a run of GRID_MIN or more
 *   gets the grid. Its whole-grid changes (the sweep in, each change of letters, the start of the blank-out) start at
 *   least CHANGE_GAP apart; a unit whose letters cannot come in time keeps the unit before it in the grid (both sung).
 */
export const timingOf = (lines: LyricLine[], options: unknown, manifest: Pick<Manifest, 'audio' | 'lyrics'> | undefined, fps: number): Timing => {
  const o = trusted(options);
  const frame = 1 / (fps > 0 ? fps : 30);
  const songEnd = (manifest?.audio?.duration ?? Infinity) - 1.5 * frame;
  const words = wordsOf(lines).filter(w => w.start < songEnd);
  const n = words.length;
  // in a score: the next line of any other part after a line, by the line's start
  const own = new Set(lines.map(l => l.id));
  const others = (manifest?.lyrics ?? []).filter(l => !own.has(l.id) && l.text?.trim()).map(l => l.start);
  const otherAfter = (lineStart: number) => Math.min(Infinity, ...others.filter(s => s > lineStart + 1e-6));
  // the part bound, which has the last say: from PART_MARGIN and a frame before another part's next line after an own
  // line until this part's next line, nothing of this part is drawn (the spans, in time order)
  const ownStarts = [...new Set(lines.filter(l => l.text?.trim()).map(l => l.start))].sort((a, b) => a - b);
  const otherStarts = [...others].sort((a, b) => a - b);
  const forbid: [number, number][] = [];
  if (otherStarts.length)
    [-Infinity, ...ownStarts].forEach((own, k, all) => {
      const next = k + 1 < all.length ? all[k + 1] : Infinity;
      const s = otherStarts.find(x => x > own + 1e-6);
      if (s !== undefined && s < next) forbid.push([s - PART_MARGIN - frame, next]);
    });
  /** The latest a unit drawn from `from` may still show: the start of the next span it would reach (at or before `from` when it starts in one). */
  const capOf = (from: number) => {
    for (const [a, b] of forbid) if (b > from + 1e-9) return a;
    return Infinity;
  };
  /** Whether the part may be drawn all through [a, b). */
  const clear = (a: number, b: number) => !forbid.some(([x, y]) => x < b - 1e-9 && y > a + 1e-9);

  const endOf = (i: number, j: number) => {
    const ws = words.slice(i, j);
    const from = words[i].start;
    const lineEnd = Math.max(...ws.map(w => w.lineEnd));
    const nextStart = j < n ? words[j].start : Infinity;
    let to = Math.min(Math.max(lineEnd + HOLD, from + DWELL), lineEnd + AFTER_LINE);
    if (nextStart - to < BRIDGE) to = nextStart;
    to = Math.min(to, nextStart);
    const other = otherAfter(Math.max(...ws.map(w => w.lineStart))) - PART_MARGIN - frame;
    if (Number.isFinite(other) && !(nextStart <= other + PART_MARGIN + frame - 1e-6)) to = Math.min(to, other);
    const least = Math.max(wholeTime(frame), ws[ws.length - 1].start - from + 2 * frame);
    // the order where bars meet: the part bound, then the song's end and the next unit, then whole and kept while sung
    return Math.min(Math.max(to, from + least), songEnd, nextStart, capOf(from));
  };

  const raw: { ws: Word[]; from: number; to: number }[] = [];
  for (const [i, j] of groupWords(words, endOf)) {
    const ws = words.slice(i, j);
    const from = ws[0].start;
    const to = endOf(i, j);
    // a unit with no time (sung at the very moment of the next, or at the song's end) joins the one before it
    if (!(to - from > 1e-6)) {
      const last = raw.at(-1);
      if (last) last.ws.push(...ws);
      continue;
    }
    raw.push({ ws, from, to });
  }
  // a unit cut by its own part's next unit before it has been whole for WHOLE takes the time it lacks from the start of
  // that next one, as far as the next may come late (LATE less a frame after its first word) and still be whole itself;
  // the part bound is never moved
  const whole = wholeTime(frame);
  for (let k = 0; k + 1 < raw.length; k++) {
    const r = raw[k];
    const nx = raw[k + 1];
    if (Math.abs(r.to - nx.from) > 1e-9 || r.to - r.from >= whole - 1e-9) continue;
    const at = Math.min(r.from + whole, nx.ws[0].start + LATE - frame, nx.to - whole);
    if (at > r.to + 1e-9) r.to = nx.from = at;
  }
  // a unit cut by the part bound to less than a frame is drawn on the frame it is sung in (under a frame early), the one
  // before it giving up that frame, so no word goes unread
  for (let k = 0; k < raw.length; k++) {
    const r = raw[k];
    if (Math.ceil(r.from / frame - 1e-9) * frame < r.to - 1e-9) continue;
    const at = Math.floor(r.from / frame + 1e-9) * frame;
    const prev = raw[k - 1];
    if (prev && prev.to > at + 1e-9) {
      if (!(Math.ceil(prev.from / frame - 1e-9) * frame < at - 1e-9)) continue;
      prev.to = at;
    }
    r.from = at;
  }

  // a marked word takes the key colour at most MARKS_PER_SECOND times in any second
  const keyed: number[] = [];
  const units: UnitTime[] = raw.map((r, k) => {
    const marked = r.ws.some(w => w.hero) && keyed.filter(t => t > r.from - 1 + 1e-9).length < MARKS_PER_SECOND;
    if (marked) keyed.push(r.from);
    const letters = clusters(r.ws.map(w => w.text).join(' ').toUpperCase()).filter(isLetter);
    return { id: `${r.ws[0].lineId}-${k}`, words: r.ws, from: r.from, to: r.to, letters, key: r.ws.map(w => marked && w.hero) };
  });

  // runs of units with the grid up
  const runs: GridRun[] = [];
  let k = 0;
  while (k < units.length) {
    const ids = [k];
    while (k + 1 < units.length) {
      const a = units[k];
      const b = units[k + 1];
      const otherBetween = others.some(s => s > a.from + 1e-6 && s < b.from + PART_MARGIN + frame);
      if (b.from - a.to >= GRID_BRIDGE || (b.from > a.to + 1e-6 && otherBetween) || !clear(a.to, b.from)) break;
      ids.push(++k);
    }
    k++;
    const start = units[ids[0]].from;
    const end = units[ids[ids.length - 1]].to;
    if (end - start < GRID_MIN - 1e-9) continue;
    const seed = hash(`${units[ids[0]].id}|${start.toFixed(3)}`);
    const inDur = Math.max(2 * frame, Math.min(SWEEP_IN, (end - start) / 3));
    const changes: GridChange[] = [];
    const glyph = o.glyph === 'lyric' ? null : [o.glyph];
    changes.push({ at: start, letters: glyph ?? units[ids[0]].letters, unit: ids[0], seed });
    let last = start;
    // a unit near the end whose letters cannot come in time: the grid blanks out from the first moment it may
    let early = Infinity;
    if (!glyph)
      for (const u of ids.slice(1)) {
        const at = Math.max(units[u].from, last + CHANGE_GAP);
        // the change lands while the unit is still the copy, and leaves the blank-out its own start CHANGE_GAP later
        if (at >= units[u].to - 1e-9) continue;
        if (at + CHANGE_GAP > end - 2 * frame + 1e-9) {
          early = Math.min(early, at);
          continue;
        }
        changes.push({ at, letters: units[u].letters, unit: u, seed: hash(`${units[u].id}|change`) });
        last = at;
      }
    // the blank-out: SWEEP_OUT before the run's end at most, never sooner than CHANGE_GAP after the last change
    const outAt = Math.min(Math.max(end - Math.max(2 * frame, Math.min(SWEEP_OUT, (end - start) / 3)), last + CHANGE_GAP), early);
    const outDur = end - outAt;
    runs.push({ units: ids, inAt: start, inDur, outAt, outDur, end, changes, seed });
  }
  const shown = lines.filter(l => l.text?.trim());
  return {
    o,
    units,
    runs,
    songEnd,
    lastLineEnd: shown.length ? Math.max(...shown.map(l => l.end)) : 0,
    firstLineStart: shown.length ? Math.min(...shown.map(l => l.start)) : 0,
    frame,
    forbid,
  };
};

/** A row of the reading copy, in frame pixels, with its words (a keyed word is drawn in the key colour). */
export type CopyRow = { text: string; x: number; y: number; w: number; size: number; words: { text: string; key: boolean }[] };
/** A unit as laid out: its copy's rows and size, and the clear window round it. */
export type Unit = UnitTime & { rows: CopyRow[]; size: number; box: Rect };
export type Rect = { x: number; y: number; w: number; h: number };
/** A cell of the grid: its row and column and its middle, frame pixels. */
export type Cell = { r: number; c: number; x: number; y: number; i: number };

export type StylePlan = {
  o: Options;
  region: Region;
  /** The inner region, frame pixels. */
  X0: number;
  Y0: number;
  W: number;
  H: number;
  units: Unit[];
  /** Each run with its clear window, and which cells lie in it (1) and are never drawn while the run is up. */
  runs: (GridRun & { window: Rect; hidden: Uint8Array })[];
  /** The picture's box inside the grid, frame pixels, and the cells outside it (1), which are never drawn. */
  picture: Rect;
  outside: Uint8Array;
  /** The grid: its spacing, its letters' size, the cells, the rows and columns. */
  pitch: number;
  glyphSize: number;
  cells: Cell[];
  rows: number;
  cols: number;
  /** Each grid row's seeded offset into the letters, and the field's seeded phases. */
  rowOffset: number[];
  phases: number[];
  /** Per cell: the field's turn, and the swirl's phase and swing (degrees, radians, degrees), worked out once. */
  field: Float64Array;
  swirlPhase: Float64Array;
  swirlSwing: Float64Array;
  /** Per sweep seed: each cell's place along that sweep (filled as asked; the same for a seed every time). */
  sweeps: Map<number, Float64Array>;
  measure: Measure;
  timing: Timing;
};

/**
 * The copy's rows: its words cut onto 1 to COPY_ROWS rows (more only when the floor needs them) of one size. Of all
 * the cuts, the one with the biggest size (fewer rows on a tie), never over `target`, never wider than COPY_WIDTH of the
 * inner width; under the floor only when a single word is wider than the region at the floor.
 */
const layCopy = (words: { text: string; key: boolean }[], W: number, H: number, target: number, floor: number, measure: Measure) => {
  const unit = (text: string) => Math.max(1e-6, measure(text, 100) / 100);
  type Best = { rows: { text: string; key: boolean }[][]; size: number };
  const search = (most: number): Best | null => {
    let best: Best | null = null;
    const tryRows = (rows: { text: string; key: boolean }[][]) => {
      const widest = Math.max(...rows.map(r => unit(r.map(w => w.text).join(' '))));
      const tall = rows.length + (rows.length - 1) * (COPY_PITCH - 1);
      const size = Math.min(target, (COPY_WIDTH * W) / widest, (0.45 * H) / tall);
      if (!best || size > best.size + 1e-6 || (size > best.size - 1e-6 && rows.length < best.rows.length)) best = { rows, size };
    };
    const cut = (from: number, rows: { text: string; key: boolean }[][]) => {
      if (from === words.length) return tryRows(rows);
      if (rows.length === most) return;
      for (let to = from + 1; to <= words.length; to++) cut(to, [...rows, words.slice(from, to)]);
    };
    cut(0, []);
    return best;
  };
  let best = search(COPY_ROWS);
  if (best && best.size < floor) {
    const more = search(Math.max(COPY_ROWS, words.length));
    if (more && more.size > best.size + 1e-6) best = more;
  }
  return best as Best | null;
};

/**
 * The plan: the timing, the copy of each unit laid out once in its steady place, and the grid. An option of the wrong
 * kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure, aspect }: PlanInput<Options> & { aspect?: number }): StylePlan => {
  const timing = timingOf(lines, options, manifest, fps);
  const o = timing.o;
  const edge = edgeOf(region);
  const X0 = region.x + edge;
  const Y0 = region.y + edge;
  const W = Math.max(1, region.width - 2 * edge);
  const H = Math.max(1, region.height - 2 * edge);
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const target = Math.max(floor, COPY * short);

  const units: Unit[] = timing.units.map(u => {
    const shown = u.words.map((w, i) => ({ text: w.text.toUpperCase(), key: u.key[i] }));
    const laid = layCopy(shown, W, H, target, floor, measure);
    const size = laid ? laid.size : target;
    const rowsOf = laid ? laid.rows : [];
    const tall = rowsOf.length ? size * (rowsOf.length + (rowsOf.length - 1) * (COPY_PITCH - 1)) : 0;
    const top = clamp(Y0 + COPY_Y * H - tall / 2, Y0, Math.max(Y0, Y0 + H - tall));
    const rows: CopyRow[] = rowsOf.map((ws, i) => {
      const text = ws.map(w => w.text).join(' ');
      const w = measure(text, size);
      return { text, x: X0 + (W - w) / 2, y: top + i * size * COPY_PITCH, w, size, words: ws };
    });
    const x0 = Math.min(...rows.map(r => r.x));
    const x1 = Math.max(...rows.map(r => r.x + r.w));
    const box = rows.length ? { x: x0, y: top, w: x1 - x0, h: tall } : { x: X0 + W / 2, y: top, w: 0, h: 0 };
    return { ...u, rows, size, box };
  });

  // the grid: a spacing from `cell`, never under PITCH_PX, opened up to keep MAX_CELLS
  let pitch = Math.max(o.cell * short, PITCH_PX, Math.sqrt((W * H) / MAX_CELLS));
  let cols = Math.max(1, Math.floor(W / pitch + 1e-9));
  let rowsN = Math.max(1, Math.floor(H / pitch + 1e-9));
  while (cols * rowsN > MAX_CELLS) {
    pitch *= 1.02;
    cols = Math.max(1, Math.floor(W / pitch + 1e-9));
    rowsN = Math.max(1, Math.floor(H / pitch + 1e-9));
  }
  // the picture's box laid inside the grid (contain, centred); the grid is drawn only over it, so the box reads as the picture
  const f = o.inside.from;
  const frameAspect = typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const boxAspect = ((f.x1 - f.x0) * frameAspect) / (f.y1 - f.y0);
  const pw = Math.min(W, H * boxAspect);
  const ph = pw / boxAspect;
  const picture = { x: X0 + (W - pw) / 2, y: Y0 + (H - ph) / 2, w: pw, h: ph };
  const gx = X0 + (W - cols * pitch) / 2 + pitch / 2;
  const gy = Y0 + (H - rowsN * pitch) / 2 + pitch / 2;
  const cells: Cell[] = [];
  for (let r = 0; r < rowsN; r++) for (let c = 0; c < cols; c++) cells.push({ r, c, x: gx + c * pitch, y: gy + r * pitch, i: cells.length });
  const outside = Uint8Array.from(cells, c => (c.x < picture.x || c.x > picture.x + picture.w || c.y < picture.y || c.y > picture.y + picture.h ? 1 : 0));
  const seed = hash(`letter-mosaic|${lines.map(l => l.id).join(',')}`);
  const rand = rng(seed);
  const rowOffset = Array.from({ length: rowsN }, () => Math.floor(rand() * 1000));
  const phases = Array.from({ length: 4 }, () => rand() * Math.PI * 2);

  // a run's clear window: round every copy of its units, WINDOW sizes and at least one cell on each side
  const runs = timing.runs.map(run => {
    const boxes = run.units.map(i => units[i]).filter(u => u.rows.length);
    if (!boxes.length) return { ...run, window: { x: 0, y: 0, w: 0, h: 0 } };
    const m = Math.max(...boxes.map(u => WINDOW * u.size), pitch);
    const x0 = Math.min(...boxes.map(u => u.box.x)) - m;
    const y0 = Math.min(...boxes.map(u => u.box.y)) - m;
    const x1 = Math.max(...boxes.map(u => u.box.x + u.box.w)) + m;
    const y1 = Math.max(...boxes.map(u => u.box.y + u.box.h)) + m;
    return { ...run, window: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  });

  const glyphSize = GLYPH * pitch;
  const reach = 0.5 * glyphSize;
  // the window's edge: a rounded box (a superellipse through the window's corners' middles) with a seeded ragged
  // border of up to WINDOW_RAG cells, so the hole reads as a clearing in the grid and not as a plate
  const withHidden = runs.map(run => {
    const w = run.window;
    const cx = w.x + w.w / 2;
    const cy = w.y + w.h / 2;
    const rag = rng(run.seed ^ 0x2c1b3c6d);
    return {
      ...run,
      hidden: Uint8Array.from(cells, c => {
        if (w.w <= 0 || w.h <= 0) return 0;
        // grown by the letter's reach and a little more so the corners still clear the copy
        const ax = w.w / 2 + reach + 0.6 * pitch;
        const ay = w.h / 2 + reach + 0.6 * pitch;
        const d = Math.pow(Math.abs(c.x - cx) / ax, 4) + Math.pow(Math.abs(c.y - cy) / ay, 4);
        const inBox = c.x + reach > w.x && c.x - reach < w.x + w.w && c.y + reach > w.y && c.y - reach < w.y + w.h;
        return inBox || d < 1 + WINDOW_RAG * rag() ? 1 : 0;
      }),
    };
  });
  // the field and the swirl, per cell
  const [a, b, c, d] = phases;
  const field = new Float64Array(cells.length);
  const swirlPhase = new Float64Array(cells.length);
  const swirlSwing = new Float64Array(cells.length);
  cells.forEach((cell, i) => {
    const u = (cell.c + 0.5) / cols;
    const v = (cell.r + 0.5) / rowsN;
    field[i] = FIELD[0] * Math.sin(2 * Math.PI * (0.7 * u + 0.45 * v) + a) + FIELD[1] * Math.cos(2 * Math.PI * (0.55 * u - 0.8 * v) + b);
    swirlPhase[i] = 2 * Math.PI * (0.35 * u + 0.6 * v) + c;
    swirlSwing[i] = SWING * (0.6 + 0.4 * Math.cos(d + 2 * Math.PI * u));
  });
  return {
    o,
    region,
    X0,
    Y0,
    W,
    H,
    units,
    runs: withHidden,
    picture,
    outside,
    pitch,
    glyphSize,
    cells,
    rows: rowsN,
    cols,
    rowOffset,
    phases,
    field,
    swirlPhase,
    swirlSwing,
    sweeps: new Map(),
    measure,
    timing,
  };
};

/** The unit whose copy shows at song time t (one at a time: each is cut by the next), or none. */
export const unitAt = (p: StylePlan, t: number): Unit | undefined => p.units.find(u => t >= u.from && t < u.to);

/** The run whose grid shows at t, or none. */
export const runAt = (p: StylePlan, t: number) => p.runs.find(r => t >= r.inAt && t < r.end);

/**
 * A cell's place along a sweep, 0 to 1: its position across the grid along a seeded direction, with a little seeded
 * scatter, so the cells come (or go, or change) as a ragged front crossing the region.
 */
export const sweepOf = (p: StylePlan, cell: Cell, seed: number): number => {
  let all = p.sweeps.get(seed);
  if (!all) {
    const deg = (seed % 3600) / 10;
    const dx = Math.cos((deg * Math.PI) / 180);
    const dy = Math.sin((deg * Math.PI) / 180);
    const span = Math.abs(dx) * 0.5 + Math.abs(dy) * 0.5 || 1;
    const jitter = rng(seed);
    all = Float64Array.from(p.cells, c => {
      const u = (c.c + 0.5) / p.cols - 0.5;
      const v = (c.r + 0.5) / p.rows - 0.5;
      const along = clamp((u * dx + v * dy) / span / 2 + 0.5);
      return clamp(0.85 * along + 0.15 * jitter());
    });
    p.sweeps.set(seed, all);
  }
  return all[cell.i];
};

/**
 * A cell's turn at t, degrees: the seeded field (a sum of two slow waves across the grid) plus the swirl, a wave of
 * SWING degrees moving through the field at a rate that turns no cell faster than `swirl` degrees a second.
 */
export const angleOf = (p: StylePlan, cell: Cell, t: number): number =>
  // radians a second: a swing of S degrees turns at most S × omega degrees a second, and S is at most SWING
  p.field[cell.i] + p.swirlSwing[cell.i] * Math.sin(p.swirlPhase[cell.i] + (p.o.swirl / SWING) * t);

/** The stride along a grid row through the letters: never the next letter, so no row reads the words left to right. */
export const strideOf = (n: number): number => {
  if (n < 3) return 0;
  for (let a = 2; a <= n - 2; a++) {
    let x = a;
    let y = n;
    while (y) [x, y] = [y, x % y];
    if (x === 1) return a;
  }
  return n >= 4 ? 2 : 0;
};

/** The letter a cell holds from a list of letters: along a row by the stride (never the next letter), each row from its own seeded place. */
export const letterIndex = (p: StylePlan, cell: Cell, n: number): number => {
  const k = cell.c * strideOf(n) + cell.r + p.rowOffset[cell.r];
  return ((k % n) + n) % n;
};
export const letterOf = (p: StylePlan, cell: Cell, letters: string[]): string => (letters.length ? letters[letterIndex(p, cell, letters.length)] : '');

/** Whether a cell lies in the clear window: its turned letter's reach (half its size, from its middle) meets the window. */
export const inWindow = (p: StylePlan, cell: Cell, window: Rect) => {
  const reach = 0.5 * p.glyphSize;
  return cell.x + reach > window.x && cell.x - reach < window.x + window.w && cell.y + reach > window.y && cell.y - reach < window.y + window.h;
};

/** A cell as drawn at a moment: where its middle is, its turn and its letter. */
export type DrawnCell = { cell: Cell; angle: number; ch: string };
export type Drawn = { unit: Unit | null; run: StylePlan['runs'][number] | null; cells: DrawnCell[] };

/** The letters a run's cell holds at t: the latest change that has reached it along its sweep. */
export const lettersAt = (p: StylePlan, run: StylePlan['runs'][number], cell: Cell, t: number): string[] => {
  let letters = run.changes[0].letters;
  for (let i = 1; i < run.changes.length; i++) {
    const ch = run.changes[i];
    if (t >= ch.at + CHANGE * sweepOf(p, cell, ch.seed) - 1e-9) letters = ch.letters;
    else break;
  }
  return letters;
};

/** Whether a run's cell shows at t: it has come in along the sweep in, and not yet gone along the blank-out. */
export const cellOn = (p: StylePlan, run: StylePlan['runs'][number], cell: Cell, t: number) =>
  t >= run.inAt + run.inDur * sweepOf(p, cell, run.seed) - 1e-9 && t < run.outAt + run.outDur * sweepOf(p, cell, run.seed ^ 0x5bd1e995) - 1e-9;

/** What the style draws at song time t: the copy that shows, and the grid's cells that show (each with its turn and letter). */
export const drawAt = (p: StylePlan, t: number): Drawn => {
  const unit = unitAt(p, t) ?? null;
  const run = runAt(p, t) ?? null;
  const cells: DrawnCell[] = [];
  if (run)
    for (const cell of p.cells) {
      if (p.outside[cell.i] || run.hidden[cell.i] || !cellOn(p, run, cell, t)) continue;
      const ch = letterOf(p, cell, lettersAt(p, run, cell, t));
      if (ch) cells.push({ cell, angle: angleOf(p, cell, t), ch });
    }
  return { unit: unit && unit.rows.length ? unit : null, run, cells };
};

/** The upright box round a cell's letter as it is turned, frame pixels. */
export const cellBox = (p: StylePlan, d: DrawnCell): TextBox => {
  const s = p.glyphSize;
  const w0 = p.measure(d.ch, s);
  const a = (d.angle * Math.PI) / 180;
  const w = Math.abs(w0 * Math.cos(a)) + Math.abs(s * Math.sin(a));
  const h = Math.abs(w0 * Math.sin(a)) + Math.abs(s * Math.cos(a));
  return { x: d.cell.x - w / 2, y: d.cell.y - h / 2, w, h, text: d.ch };
};

/**
 * What the style draws at song time t, in frame pixels: the copy's rows, then each cell's letter when the cells are
 * lyric letters (one chosen character is decoration and has no box); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const copy = copyBoxes(p, t);
  if (p.o.glyph !== 'lyric') return copy;
  return [...copy, ...drawAt(p, t).cells.map(c => cellBox(p, c))];
};

/** The copy's boxes at song time t (one a row), [] when no copy shows: the first boxes `boxesAt` gives. */
export const copyBoxes = (p: StylePlan, t: number): TextBox[] => {
  const u = unitAt(p, t);
  return u ? u.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.size, text: r.text })) : [];
};

/** A cell's letter as an SVG glyph: the point it is drawn from (its left baseline) so that turned, its middle is the cell's. */
export const glyphOrigin = (d: DrawnCell, size: number, advance: number, capHeight: number) => {
  const a = (d.angle * Math.PI) / 180;
  const vx = advance / 2;
  const vy = -capHeight / 2;
  return { x: d.cell.x - (vx * Math.cos(a) - vy * Math.sin(a)), y: d.cell.y - (vx * Math.sin(a) + vy * Math.cos(a)), size };
};

/**
 * The grid's letters at a moment as the scene draws them: one row of cells is one SVG <text>, in any script. Each
 * letter is placed and turned by its own values: as lists on the <text> when every letter of the row is one UTF-16
 * character, else as <tspan>s: a run of one-character letters one span, and a cluster of a few characters (in Telugu,
 * say) a span of its own, so it stays whole and turns as one.
 */
export type GlyphRow = { r: number; text: string; x: string; y: string; rotate: string; spans: { text: string; x: string; y: string; rotate: string }[] | null };
/** A row's <tspan>s: a run of one-character letters as one span (lists of places and turns), a longer cluster its own. */
const spansOf = (row: DrawnCell[], xs: string[], ys: string[], rs: string[]) => {
  const spans: { text: string; x: string; y: string; rotate: string }[] = [];
  let i = 0;
  while (i < row.length) {
    let j = i + 1;
    if (row[i].ch.length === 1) while (j < row.length && row[j].ch.length === 1) j++;
    spans.push({ text: row.slice(i, j).map(c => c.ch).join(''), x: xs.slice(i, j).join(' '), y: ys.slice(i, j).join(' '), rotate: rs.slice(i, j).join(' ') });
    i = j;
  }
  return spans;
};
export const glyphRows = (p: StylePlan, cells: DrawnCell[], capHeight: number): GlyphRow[] => {
  const byRow = new Map<number, DrawnCell[]>();
  for (const c of cells) {
    const row = byRow.get(c.cell.r);
    if (row) row.push(c);
    else byRow.set(c.cell.r, [c]);
  }
  const gs = p.glyphSize;
  const out: GlyphRow[] = [];
  for (const [r, row] of byRow) {
    const placed = row.map(c => ({ c, at: glyphOrigin(c, gs, p.measure(c.ch, gs), capHeight * gs) }));
    const xs = placed.map(g => g.at.x.toFixed(1));
    const ys = placed.map(g => g.at.y.toFixed(1));
    const rs = placed.map(g => g.c.angle.toFixed(1));
    const simple = row.every(c => c.ch.length === 1);
    out.push({
      r,
      text: row.map(c => c.ch).join(''),
      x: simple ? xs.join(' ') : '',
      y: simple ? ys.join(' ') : '',
      rotate: simple ? rs.join(' ') : '',
      spans: simple ? null : spansOf(row, xs, ys, rs),
    });
  }
  return out;
};

/**
 * The tone curve each layer of the artwork gets inside the letters, applied by the browser (an SVG
 * feComponentTransfer on each channel, in sRGB): nothing is measured from the picture. One layer (a still with no
 * cut-out subject): a gamma of GAMMA, which raises the shadows and keeps white at white. Two (the plate and the
 * cut-out subject over it): the plate held down by PLATE_SLOPE, so the ground stays near the floor tint, and the subject
 * through the stronger SUBJECT_GAMMA, so the figure stands out of its ground. Every curve maps 0..1 into 0..1 and rises,
 * so the top never clips to a flat white.
 */
export type Tone = { type: 'gamma'; exponent: number } | { type: 'linear'; slope: number };
export const GAMMA = 0.6;
export const SUBJECT_GAMMA = 0.5;
export const PLATE_SLOPE = 0.6;
export const tonesOf = (layers: number): Tone[] =>
  layers >= 2
    ? [{ type: 'linear', slope: PLATE_SLOPE }, ...Array.from({ length: layers - 1 }, () => ({ type: 'gamma', exponent: SUBJECT_GAMMA }) as Tone)]
    : layers === 1
      ? [{ type: 'gamma', exponent: GAMMA }]
      : [];
/** A tone curve's value for a channel value v (0..1). */
export const toneAt = (tone: Tone, v: number): number => clamp(tone.type === 'gamma' ? Math.pow(clamp(v), tone.exponent) : tone.slope * clamp(v));

/** Where the picture lies inside the letters: the frame-aligned picture scaled by `scale` from the frame's origin, then moved. */
export type Copy = { scale: number; tx: number; ty: number };

/** The `inside.from` box of the picture fitted over the grid's box: all of it inside, centred (the plan's `picture`). */
export const pictureFit = (p: StylePlan, frame: { width: number; height: number }): Copy => {
  const f = p.o.inside.from;
  const b = { x: f.x0 * frame.width, y: f.y0 * frame.height, w: (f.x1 - f.x0) * frame.width, h: (f.y1 - f.y0) * frame.height };
  const r = { x: p.X0, y: p.Y0, w: p.W, h: p.H };
  const scale = Math.min(r.w / b.w, r.h / b.h);
  return { scale, tx: r.x + r.w / 2 - scale * (b.x + b.w / 2), ty: r.y + r.h / 2 - scale * (b.y + b.h / 2) };
};

const smoothstep = (u: number) => {
  const x = clamp(u);
  return x * x * (3 - 2 * x);
};

/** The picture's dimming over runs of the grid: eased in over [inA, inB], held, eased back over [outA, outB]. */
export type Dim = { inA: number; inB: number; outA: number; outB: number };

/**
 * When the picture behind is dimmed: over each run with the grid, eased in as the grid sweeps in and back as it blanks
 * out (each ease at least EASE_LEAST), back to as it is by the part's last line's end (the video asks only until then),
 * and before the next run starts.
 */
export const dimsOf = (timing: Timing): Dim[] => {
  const out: Dim[] = [];
  timing.runs.forEach((run, i) => {
    const next = timing.runs[i + 1];
    const prev = out.at(-1);
    const inA = Math.max(run.inAt, prev ? prev.outB : -Infinity, timing.firstLineStart);
    const inB = inA + Math.max(EASE_LEAST, run.inDur);
    let outA = run.outAt;
    let outB = Math.max(run.end, outA + EASE_LEAST);
    if (outB > timing.lastLineEnd) {
      const len = Math.max(outB - outA, EASE_LEAST);
      outB = timing.lastLineEnd;
      outA = outB - len;
    }
    if (next && outB > next.inAt) outB = Math.max(next.inAt, outA + EASE_LEAST);
    if (outB <= inA + 1e-6) return;
    out.push({ inA, inB: Math.min(inB, outB), outA: Math.max(outA, inA), outB });
  });
  return out;
};

/** How dimmed the picture is at t, 0 (as it is) to 1 (fully). */
export const dimAt = (dims: Dim[], t: number): number => {
  for (const r of dims) {
    if (t < r.inA || t >= r.outB) continue;
    const up = r.inB > r.inA ? smoothstep((t - r.inA) / (r.inB - r.inA)) : 1;
    const down = 1 - (r.outB > r.outA ? smoothstep((t - r.outA) / (r.outB - r.outA)) : 1);
    return Math.min(up, down);
  }
  return 0;
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The style's `picture`: the picture behind is dimmed (and calmed a little) while the grid is up, so the letters, which
 * carry the picture, read as the picture and the copy has a dark ground; eased, never a jump; null (as it is) otherwise.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const timing = timingOf(lines, options, manifest, 30);
  const dims = dimsOf(timing);
  const dim = DIM;
  return (t: number): PictureState | null => {
    const d = dimAt(dims, t);
    if (d < 0.002) return null;
    return { grade: { brightness: r3(1 - (1 - dim) * d), saturate: r3(1 - DIM_SATURATE * d) } };
  };
};

export type { Manifest };
