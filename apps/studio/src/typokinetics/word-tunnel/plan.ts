// word-tunnel's plan: which words share a tunnel, where the walls' rows and the copy to read sit, and when each shows.
// Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx only
// draws `poseAt` for the current frame.
//
// The tunnel is one-point perspective, worked out here and drawn with CSS matrix3d: the region's centre is the vanishing
// point; four walls (or a floor and a ceiling) run from the region's edges, at depth z = 1, to a window at z = 1 / k,
// where k is the window's share of the region. A point on a wall at depth z and across-the-wall place s (-1 to 1) is
// drawn at the centre plus a / z across and b / z out, turned to that wall's side. Each wall carries rows of the unit's
// words; rows are spaced evenly in log-depth, so each row is a smaller copy of the one in front of it. One flat copy of
// the unit's words sits in the window, facing the viewer: that is the copy to read.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, WALLS, type Options, type Walls } from './options.ts';

// ---------------------------------------------------------------- timing bounds (seconds)

/** A unit is first drawn this long before its first word is sung, at most (later where its last word would be early). */
export const LEAD = 0.1;
/** Before another part's line a unit may start up to this long before its first word, to stand whole its 0.25 s. */
export const HEAD = 0.2;
/** No word is drawn more than this long before it is sung. */
export const EARLY = 0.4;
/** A unit is whole (every word of the copy to read at full strength and at rest) within this long of its first word. */
export const LATE = 0.2;
/** A unit never takes a word sung this long or more after the word before it. */
export const APART = 0.5;
/** The least time a unit stands whole. */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 4;
/** The copy to read takes at most this long to arrive (at least 2 frames). */
export const ENTER = 0.12;
/** A unit aims to stand at least this long before the next one repaints the tunnel: at most 2 repaints a second. */
export const SPAN = 0.52;
/** A unit holds until the next one when that comes within this long of its own end. */
const BRIDGE = 0.6;
/** A unit with its line's last word stays at least this long whole when nothing comes after it. */
const LINE_HOLD = 1;
/** A unit stays at least this long after its last word's end, unless the next one comes first. */
const TAIL = 0.25;
/** Nothing is left this long after its line's end. */
const CLEAR = 1.5;
/** A unit of another part may start this early: a part's last unit is gone this long (and a frame) before its line. */
export const MARGIN = 0.2;
/** The walls' rows slide out from the window over at most this long. */
export const SLIDE = 0.3;
/** A row fades in its own word over this long once that is sung (after the first word), over the word it held. */
export const FILL = 0.12;
/** The walls are one field: at most this many changes of it start in any second, across units (a new tunnel's walls
 * arriving as the old ones go, a row group taking a later word, the walls going). */
export const CHANGES = 3;
/** A unit's last word stays on screen at least this long after it is sung, where the next unit can wait for it. */
export const AFTER = 0.1;
/** A word of this many letters or fewer ("I", "A") makes no wall rows: a row of it would read as a line of dashes. */
export const LONE = 1;
/** At most this many key-colour arrivals in any second. */
export const KEY_ARRIVALS = 3;

// ---------------------------------------------------------------- sizes

/** No word of the copy to read is smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** The copy to read is at most this share of the region's shorter side. */
export const READ_MAX = 0.16;
/** The copy to read fills at most this share of the window, across and down. */
export const WIN_FILL = 0.84;
/** The most text elements drawn at once (walls' copies and the words to read). */
export const CAP = 128;
/** A wall's farthest row is at least this tall, px: fewer rows where the region is too small. */
export const MIN_ROW = 4;
/** The fastest creep, rows a second: slower than this the walls do not strobe. */
export const CREEP_MAX = 1;
/** Of each row's slab of depth, this share is left empty on each side. */
const ROW_GAP = 0.04;
/** The rows' words are laid out at this size before the perspective map scales them. */
export const LOCAL = 120;
/** A wall copy is stretched across the wall at most this much from its own shape. */
export const STRETCH = 1.6;
/** Rows of the copy to read sit this many times the size apart; words in a row this share of the size apart. */
const PITCH = 1.04;
const GAP = 0.26;

const EPS = 1e-6;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;

// ---------------------------------------------------------------- options

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    rows: Number.isFinite(o.rows) && o.rows >= 2 && o.rows <= 10 ? Math.round(o.rows) : DEFAULTS.rows,
    depth: Number.isFinite(o.depth) && o.depth >= 0.3 && o.depth <= 0.8 ? o.depth : DEFAULTS.depth,
    creep: Number.isFinite(o.creep) && o.creep >= 0 && o.creep <= CREEP_MAX ? o.creep : DEFAULTS.creep,
    walls: (WALLS as readonly string[]).includes(o.walls) ? o.walls : DEFAULTS.walls,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- words

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
export const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const own = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
  if (own.length === texts.length && own.length && bare(own.map(w => w.text).join('')) === bare(texts.join('')))
    return own.map((w, i) => ({ text: texts[i], start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const step = (end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

/** Which of a line's words its htmlText marks with <b>; a line whose words are all marked counts as having none. */
export const marksOf = (line: LyricLine, count: number): boolean[] => {
  const none = Array.from({ length: count }, () => false);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b>/i.test(html)) return none;
  const marked: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
  }
  const out = marked.length === count ? marked : none;
  return out.every(Boolean) ? none : out;
};

/** A sung word: its line, whether it ends its line and whether it is marked. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's words in the order they are sung (two lines sung at once interleave by their words' times). */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const out: (Sung & { order: number })[] = [];
  shown.forEach((line, li) => {
    const words = timedWords(line);
    const keys = marksOf(line, words.length);
    words.forEach((w, k) => out.push({ ...w, line, last: k === words.length - 1, key: keys[k], order: li * 1e4 + k }));
  });
  out.sort((a, b) => a.start - b.start || a.order - b.order);
  return out.map(({ order: _, ...w }) => w);
};

/** Capitals, letter by letter, where a capital is one letter (ß and the like stay as written). */
export const capitals = (s: string) =>
  [...s]
    .map(c => {
      const up = c.toLocaleUpperCase();
      return [...up].length === 1 ? up : c;
    })
    .join('');

// ---------------------------------------------------------------- units

/** 0.25 s rounded up to whole frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - EPS) * frame;

/**
 * The units: runs of words that share one tunnel. A unit never takes a word sung 0.5 s or more after the one before,
 * one it would draw more than 0.4 s before it is sung, a word it could then not show whole within 0.2 s of its first,
 * nor a fifth word, and never reaches across another part's line. Of the cuts of the song it takes the one that leaves
 * no unit short of its 0.25 s whole, then the one that repaints the tunnel least often (a unit stands 0.5 s before the
 * next starts where the song allows: at most 2 repaints a second), then the one that crosses the fewest line breaks,
 * then the one with the fewest words a unit. Each unit is weighed against the real start of the one after it (the cut
 * is searched over pairs of neighbouring units). `limitOf` gives, for a word, the time its unit is gone by before
 * another part's line.
 */
export const unitsOf = (S: Sung[], frame: number, limitOf: (w: Sung) => number = () => Infinity): [number, number][] => {
  const n = S.length;
  if (!n) return [];
  const fps = 1 / frame;
  const aim = aimOf(frame);
  const up = (t: number) => Math.ceil(t * fps - EPS) / fps;
  const down = (t: number) => Math.floor(t * fps + EPS) / fps;
  const earliest = (i: number, j: number) => up(Math.max(0, S[i].start - LEAD, S[j].start - EARLY));
  const lastWhole = (i: number) => down(S[i].start + LATE);
  /** Whether words i..j may form a unit. */
  const can = (i: number, j: number) => {
    if (j - i + 1 > MOST_WORDS) return false;
    for (let k = i; k < j; k++) {
      if (!(S[k + 1].start - S[k].start < APART - EPS)) return false;
      if (Number.isFinite(limitOf(S[k])) && S[k + 1].line.start > S[k].line.start + EPS) return false;
    }
    return earliest(i, j) + 2 * frame <= lastWhole(i) + EPS;
  };
  /** A unit's own cost: the line breaks it crosses, its words. */
  const own = (i: number, j: number) => {
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    return 60 * breaks + 2 * (j - i);
  };
  /** A unit's cost against the start of the one after it: short of its 0.25 s whole, under 0.5 s before the next. */
  const against = (i: number, j: number, next: number) => {
    const start = earliest(i, j);
    const end = Math.min(next, limitOf(S[j]));
    if (!Number.isFinite(end)) return 0;
    const enter = clamp(Math.min(ENTER, lastWhole(i) - start), 2 * frame, ENTER);
    // a unit that could not be drawn for 3 frames costs more than any unit short of its 0.25 s: a word is lost last
    const short = end - start < 3 * frame ? (aim + 1) * (j - i + 1) : Math.max(0, aim - (end - start - enter));
    return 1e5 * short;
  };
  // best[j][len][pl]: the least cost of the words up to j cut so the last unit is j-len+1..j and the one before it has
  // pl words (0: none); the last unit's cost against the next one not yet counted. Three neighbouring units are weighed
  // together: at most 2 repaints in any second means the third starts 1 s or more after the first
  const W = MOST_WORDS + 1;
  const best = new Float64Array(n * W * W).fill(Infinity);
  const back = new Int8Array(n * W * W);
  const at = (j: number, len: number, pl: number) => (j * W + len) * W + pl;
  const third = (first: number, start: number) => 3000 * Math.max(0, 1 - (start - first));
  for (let j = 0; j < n; j++)
    for (let len = 1; len <= MOST_WORDS && j - len + 1 >= 0; len++) {
      const i = j - len + 1;
      if (!can(i, j)) continue;
      if (i === 0) {
        best[at(j, len, 0)] = own(i, j);
        continue;
      }
      const start = earliest(i, j);
      for (let pl = 1; pl <= MOST_WORDS && i - pl >= 0; pl++) {
        const h = i - pl;
        for (let ppl = 0; ppl <= MOST_WORDS; ppl++) {
          const prev = best[at(i - 1, pl, ppl)];
          if (!Number.isFinite(prev)) continue;
          const cost = prev + against(h, i - 1, start) + own(i, j) + (ppl ? third(earliest(h - ppl, h - 1), start) : 0);
          if (cost < best[at(j, len, pl)] - 1e-9) {
            best[at(j, len, pl)] = cost;
            back[at(j, len, pl)] = ppl;
          }
        }
      }
    }
  let len = 1;
  let pl = 0;
  let least = Infinity;
  for (let l = 1; l <= MOST_WORDS && n - l >= 0; l++)
    for (let q = 0; q <= MOST_WORDS; q++) {
      const cost = best[at(n - 1, l, q)] + against(n - l, n - 1, Infinity);
      if (cost < least - 1e-9) {
        least = cost;
        len = l;
        pl = q;
      }
    }
  const units: [number, number][] = [];
  for (let j = n - 1; j >= 0 && len > 0; ) {
    const i = j - len + 1;
    units.unshift([i, j]);
    const ppl = back[at(j, len, pl)];
    j = i - 1;
    len = pl;
    pl = ppl;
  }
  return units;
};

// ---------------------------------------------------------------- the plan's types

type Box = { x: number; y: number; w: number; h: number };
export type WallName = 'bottom' | 'right' | 'top' | 'left';
/** A wall's frame: the 2D turn from its own axes (across, out) to the picture's, and its across and out extents. */
type WallFrame = { name: WallName; r: [number, number, number, number]; a: number; b: number };
/** A word of the copy to read, at rest, in frame px. */
export type ReadWord = { text: string; x: number; y: number; w: number; size: number; key: boolean; sung: number };
/** A word's copies along one row of one wall: its text, its width at LOCAL size, how many copies, and the share of its
 * place across the wall each copy fills (under 1 for a short word, which is never stretched more than STRETCH), and how
 * many times its own width each copy is drawn across the wall, in the wall's own units. */
export type RowWord = { text: string; w: number; copies: number; share: number; stretch: number };
export type Unit = {
  id: string;
  lineIds: string[];
  words: { text: string; sung: number; end: number; key: boolean }[];
  /** First drawn, whole (the copy to read at rest), gone. */
  start: number;
  whole: number;
  gone: number;
  /** When each word's rows join the walls (Infinity: never, the unit is gone first). */
  fills: number[];
  /** The walls stay until this: the next tunnel's walls arriving, when that one cuts this one (else `gone`). */
  wallsGone: number;
  /** A row group takes a later word by fading it in over the word it held (else at once, where both would pass the cap). */
  cross: boolean;
  /** The word a row holds until its own joins: the widest of those the walls arrive with. */
  base: number;
  /** The words that make wall rows (every word but a lone letter), in order: row slot p carries word
   * wall[(rows - 1 - p) mod their count]. Empty: the unit has no walls. */
  wall: number[];
  /** How long the walls' rows take to slide out from the window. */
  slide: number;
  /** The window's share of the region, its box in frame px. */
  k: number;
  window: Box;
  read: ReadWord[];
  size: number;
  /** Per wall, each word's copies along a row (which word a row carries: `wall`, and `base` until its own joins). */
  rowWords: Record<WallName, RowWord[]>;
  /** Its marked words show the key colour. */
  keyColour: boolean;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; rows: number; walls: WallFrame[]; cx: number; cy: number; hw: number; hh: number };

// ---------------------------------------------------------------- layout

/** The words in 1, 2 or 3 rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (words: string[], size: number, room: { w: number; h: number }, measure: Measure) => {
  const rowW = (row: number[]) => row.reduce((s, k) => s + measure(words[k], size), 0) + GAP * size * (row.length - 1);
  let best: { rows: number[][]; fit: number; width: number; height: number } | null = null;
  const consider = (rows: number[][]) => {
    const width = Math.max(...rows.map(rowW));
    const height = size + (rows.length - 1) * size * PITCH;
    const fit = Math.min(room.w / Math.max(EPS, width), room.h / Math.max(EPS, height));
    if (!best || fit > best.fit * (rows.length > best.rows.length ? 1.12 : 1)) best = { rows, fit, width, height };
  };
  const ks = words.map((_, k) => k);
  consider([ks]);
  for (let a = 1; a < ks.length; a++) consider([ks.slice(0, a), ks.slice(a)]);
  if (ks.length >= 3) for (let a = 1; a < ks.length - 1; a++) for (let b = a + 1; b < ks.length; b++) consider([ks.slice(0, a), ks.slice(a, b), ks.slice(b)]);
  return best!;
};

/** The walls a choice draws, each with its turn: bottom as it is, right a quarter turn, top a half, left three quarters. */
const wallFrames = (walls: Walls, hw: number, hh: number): WallFrame[] => {
  const all: WallFrame[] = [
    { name: 'bottom', r: [1, 0, 0, 1], a: hw, b: hh },
    { name: 'right', r: [0, 1, -1, 0], a: hh, b: hw },
    { name: 'top', r: [-1, 0, 0, -1], a: hw, b: hh },
    { name: 'left', r: [0, -1, 1, 0], a: hh, b: hw },
  ];
  return walls === 'four' ? all : all.filter(w => w.name === 'bottom' || w.name === 'top');
};

/** The ratio a row's ratio between its near and far depth: rows evenly spaced in log-depth from the edge to the window. */
export const rhoOf = (k: number, rows: number) => k ** (1 / rows);

/**
 * The most copies of a word in a row: few enough that neighbouring copies' upright boxes never share half of one (a
 * copy's box overlaps the next by about copies x (1 - rho) / 2 of its width), at most 5, and within the cap of text
 * elements for the walls and rows drawn.
 */
const mostCopies = (rho: number, walls: number, rows: number) =>
  Math.max(1, Math.min(5, Math.floor(0.9 / Math.max(EPS, 1 - rho)), Math.floor((CAP - MOST_WORDS) / (walls * rows))));

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. The song's words are cut into units (`unitsOf`); each unit is one tunnel. The copy to read is the
 * unit's words, flat and upright, in one to three rows as big as the window holds them (at most 0.16 of the region's
 * shorter side, never under 0.045 of it: a window too small for them is made bigger, and its walls shorter). It arrives
 * as a quick pop (at most 0.12 s, whole within 0.2 s of its first word) and is cut when the next unit starts, a moment
 * after its last word is sung where the next can wait. The walls' rows carry the words already sung: as the first word
 * is sung every row slides out from the window carrying it (the tunnel before keeps its walls until then, so the cut
 * and the arrival are one change), and as each later word is sung its own rows fade it in over the first word. The
 * walls are one field: at most 3 of these changes start in any second, across units, so a later word may join late or
 * not at all (words sung by then join together). Before another part's line
 * (manifest.lyrics) a unit is gone 0.2 s and a frame early.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const aim = aimOf(frame);
  const up = (t: number) => Math.ceil(t * fps - EPS) / fps;
  const down = (t: number) => Math.floor(t * fps + EPS) / fps;
  const edge = edgeOf(region);
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  const hw = Math.max(1, region.width / 2 - edge);
  const hh = Math.max(1, region.height / 2 - edge);
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const readMax = Math.max(floor, READ_MAX * short);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const walls = wallFrames(o.walls, hw, hh);
  const k0 = 1 - o.depth;
  // fewer rows where the farthest would be under MIN_ROW px tall, or the walls would hold more than CAP elements
  let rows = o.rows;
  const minB = Math.min(...walls.map(w => w.b));
  while (rows > 2 && (minB * k0 * (1 / rhoOf(k0, rows) - 1) < MIN_ROW || walls.length * rows * mostCopies(rhoOf(k0, rows), walls.length, rows) + MOST_WORDS > CAP)) rows--;

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const bounds = new Map<LyricLine, number>();
  const boundOf = (line: LyricLine) => {
    if (!bounds.has(line)) {
      const next = all.find(l => l.start > line.start + EPS && l.id !== line.id);
      bounds.set(line, next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity);
    }
    return bounds.get(line)!;
  };
  // a unit ending in this word is gone by this time (its last frame at or before the bound)
  const limitOf = (w: Sung) => {
    const b = boundOf(w.line);
    return Number.isFinite(b) ? down(b) + frame : Infinity;
  };

  const S = streamOf(lines);
  const read = (n: number) => 0.3 + 0.12 * n;

  // 1. when each unit starts, is whole and is gone; a unit that cannot be drawn 2 frames before a bound is left out and
  // the others timed again without it
  const timeAll = (R: [number, number][]): { range: [number, number]; start: number; whole: number; gone: number }[] => {
    const out: { range: [number, number]; start: number; whole: number; gone: number }[] = [];
    for (let u = 0; u < R.length; u++) {
      const [i, j] = R[u];
      const lastWhole = down(S[i].start + LATE);
      let start = up(Math.max(0, S[i].start - LEAD, S[j].start - EARLY));
      const prev = out.at(-1);
      if (prev) {
        // the one before keeps its 0.25 s whole where this one can still be whole on time; never two on one frame
        start = Math.max(start, Math.min(up(prev.whole + aim), lastWhole - 2 * frame), up(prev.start + 2 * frame));
        // the one before keeps its last word a moment after it is sung, where this one is still whole on time and before
        // its bound
        const hold = up(S[prev.range[1]].start + AFTER);
        if (hold > start && hold <= lastWhole - 2 * frame + EPS && hold + 2 * frame + aim <= limitOf(S[j]) + EPS) start = hold;
        // at most 2 repaints in any second: where a start was pushed later than the cut assumed, the third start within
        // 1 s of the one two before waits, where it can still be whole on time and stand its 0.25 s before the next
        const before = out.at(-2);
        const nextEarliest = u + 1 < R.length ? up(Math.max(0, S[R[u + 1][0]].start - LEAD, S[R[u + 1][1]].start - EARLY)) : Infinity;
        if (before && start < before.start + 1 - EPS) {
          const wait = up(before.start + 1);
          if (wait <= lastWhole - 2 * frame + EPS && wait + 2 * frame + aim <= Math.min(nextEarliest, limitOf(S[j])) + EPS) start = wait;
        }
      }
      const limit = limitOf(S[j]);
      // before a bound: a head start of up to 0.2 s where that gives it its 0.25 s whole
      if (Number.isFinite(limit) && limit - start < aim + 2 * frame) {
        const head = up(Math.max(0, S[i].start - HEAD, S[j].start - EARLY, prev ? prev.start + 2 * frame : 0, prev ? Math.min(prev.whole + aim, start) : 0));
        start = Math.max(head, Math.min(start, down(limit - aim - 2 * frame)));
      }
      const next = u + 1 < R.length ? up(Math.max(0, S[R[u + 1][0]].start - LEAD, S[R[u + 1][1]].start - EARLY)) : Infinity;
      const room = Math.min(next, limit) - start;
      const frames = Math.round(clamp(Math.min(ENTER, lastWhole - start, room - aim), 2 * frame, ENTER) * fps);
      const whole = start + Math.max(2, frames) * frame;
      const latest = Math.max(...S.slice(i, j + 1).map(w => w.end));
      const lineEnd = Math.max(...S.slice(i, j + 1).map(w => w.line.end));
      let natural = Math.max(whole + Math.max(aim, read(j - i + 1)), latest + TAIL, S[j].last ? whole + LINE_HOLD : 0);
      natural = Math.min(natural, Math.max(latest, lineEnd) + CLEAR);
      const gone = Math.min(natural, songEnd, limit);
      if (Number.isFinite(limit) && (gone - start < 2 * frame - EPS || start + 2 * frame > lastWhole + EPS)) {
        // it cannot be drawn on time before the bound: left out, the others timed again without it
        return timeAll(R.filter((_, v) => v !== u));
      }
      // the one before is cut as this one starts, or holds up to it when it comes within BRIDGE of its own end
      if (prev && prev.gone > start - BRIDGE - EPS) prev.gone = start;
      out.push({ range: R[u], start, whole, gone });
    }
    // a unit that holds up to the next one keeps to its own bounds
    for (const u of out) u.gone = Math.min(u.gone, limitOf(S[u.range[1]]), songEnd);
    return out;
  };
  const timed = timeAll(unitsOf(S, frame, limitOf));

  // 2. each unit's window and its copy to read; the walls' words
  const units: Unit[] = timed.map(({ range: [i, j], start, whole, gone }) => {
    const ws = S.slice(i, j + 1);
    const texts = ws.map(w => capitals(w.text));
    // the copy to read as big as the window holds it; a window too small for it at the floor is made bigger
    let k = k0;
    const fit = (kk: number) => {
      const room = { w: 2 * hw * kk * WIN_FILL, h: 2 * hh * kk * WIN_FILL };
      const laid = arrange(texts, readMax, room, measure);
      return { room, size: readMax * Math.min(1, laid.fit) };
    };
    let f = fit(k);
    while (f.size < floor - EPS && k < 0.9) {
      k = Math.min(0.9, k + 0.02);
      f = fit(k);
    }
    // (a word too long for the region even at the floor in the biggest window is made smaller still: it always fits)
    const s = f.size;
    const { rows: wordRows } = arrange(texts, s, f.room, measure);
    const height = s + (wordRows.length - 1) * s * PITCH;
    const readWords: ReadWord[] = [];
    let y = cy - height / 2;
    for (const row of wordRows) {
      const rowW = row.reduce((sum, q) => sum + measure(texts[q], s), 0) + GAP * s * (row.length - 1);
      let x = cx - rowW / 2;
      for (const q of row) {
        const w = measure(texts[q], s);
        readWords.push({ text: texts[q], x, y, w, size: s, key: ws[q].key, sung: ws[q].start });
        x += w + GAP * s;
      }
      y += s * PITCH;
    }
    // the walls' rows: each word's copies, as many as keep its letters near their own shape across the wall
    const rho = rhoOf(k, rows);
    const inset = o.walls === 'four' ? rho : 1;
    const rowWords = {} as Record<WallName, RowWord[]>;
    for (const wall of walls) {
      const ideal = ((wall.a / wall.b) * 2 * inset * Math.sqrt(rho)) / (1 - rho);
      rowWords[wall.name] = texts.map(text => {
        const w = Math.max(EPS, measure(text, LOCAL));
        const one = (w + GAP * LOCAL) / LOCAL;
        let copies = 1;
        for (let c = 2; c <= mostCopies(rho, walls.length, rows); c++) if (Math.abs(Math.log((c * one) / ideal)) < Math.abs(Math.log((copies * one) / ideal))) copies = c;
        // a short word is never stretched more than STRETCH across the wall: its copies then keep gaps between them
        const share = Math.min(1, (STRETCH * copies * one) / ideal);
        return { text, w, copies, share, stretch: (share * ideal) / (copies * one) };
      });
    }
    // the first word's rows join the walls (sliding out from the window) once it is sung; the later words' rows are paced
    // below, across units
    // a lone letter makes no wall rows: the walls arrive with the first longer word, when that is sung (every word sung by
    // then arrives with it); a unit of lone letters only has no walls
    const wallWords = ws.map((_, q) => q).filter(q => bare(ws[q].text).length > LONE);
    const fills: number[] = ws.map(() => Infinity);
    if (wallWords.length) {
      const first = up(Math.max(start, ws[wallWords[0]].start));
      if (first < gone - EPS) for (let q = 0; q < ws.length; q++) if (ws[q].start <= first + EPS) fills[q] = first;
    }
    const arrived = wallWords.filter(q => Number.isFinite(fills[q]));
    const base = arrived.length ? arrived.reduce((a, q) => (measure(texts[q], LOCAL) > measure(texts[a], LOCAL) ? q : a), arrived[0]) : 0;
    // fading a later word in over the word it held draws both: only where that stays within the cap
    let most = MOST_WORDS;
    if (wallWords.length)
      for (const wall of walls)
        for (let slot = 0; slot < rows; slot++) {
          const own = wallWords[(rows - 1 - slot) % wallWords.length];
          most += rowWords[wall.name][own].copies + (own !== base ? rowWords[wall.name][base].copies : 0);
        }
    const slide = clamp(0.35 * (gone - fills[0]), 2 * frame, SLIDE);
    return {
      id: `${ws[0].line.id}:${i}`,
      lineIds: [...new Set(ws.map(w => w.line.id))],
      words: ws.map(w => ({ text: capitals(w.text), sung: w.start, end: w.end, key: w.key })),
      start,
      whole,
      gone,
      fills,
      wallsGone: gone,
      cross: most <= CAP,
      base,
      wall: wallWords,
      slide: Number.isFinite(slide) ? slide : SLIDE,
      k,
      window: { x: cx - hw * k, y: cy - hh * k, w: 2 * hw * k, h: 2 * hh * k },
      read: readWords,
      size: s,
      rowWords,
      keyColour: false,
    };
  });

  // 3. the walls are one field that changes at most 3 times in any second. A tunnel that cuts the one before keeps that
  // one's walls until its own arrive, so the cut and the arrival are one change; then each later word's rows join the
  // walls once it is sung, at the first moment that keeps every second to 3 changes (words sung by then join together),
  // or not at all
  const lastOf = new Map(units.map((u, n) => [u, timed[n].range[1]]));
  const events: number[] = [];
  units.forEach((u, n) => {
    const next = units[n + 1];
    // (never past its bound, nor CLEAR after its line's end)
    const [a, b] = timed[n].range;
    const lineEnd = Math.max(...S.slice(a, b + 1).map(w => Math.max(w.end, w.line.end)));
    if (next && Number.isFinite(u.fills[0]) && Math.abs(next.start - u.gone) < EPS && Number.isFinite(next.fills[0]))
      u.wallsGone = Math.max(u.gone, Math.min(next.fills[0], limitOf(S[lastOf.get(u)!]), lineEnd + CLEAR));
    if (Number.isFinite(u.fills[0])) events.push(u.fills[0]);
  });
  units.forEach((u, n) => {
    const next = units[n + 1];
    if (Number.isFinite(u.fills[0]) && !(next && Math.abs(u.wallsGone - next.fills[0]) < EPS)) events.push(u.wallsGone);
  });
  events.sort((a, b) => a - b);
  const fits = (t: number) => {
    for (const a of [t, ...events.filter(e => e > t - 1 + EPS && e <= t + EPS)]) {
      if (events.filter(e => e >= a - EPS && e < a + 1 - EPS).length + 1 > CHANGES) return false;
    }
    return true;
  };
  for (const u of units) {
    if (!Number.isFinite(u.fills[0])) continue;
    // only words that make rows are paced (a lone letter has none)
    const waiting = () => u.wall.find(q => !Number.isFinite(u.fills[q]));
    for (let q = waiting(); q !== undefined; q = waiting()) {
      let at = up(Math.max(u.fills[0] + frame, u.words[q].sung));
      while (at < u.wallsGone - FILL - EPS && !fits(at)) at = up(at + frame);
      if (at >= u.wallsGone - FILL - EPS) break;
      for (const r of u.wall) if (!Number.isFinite(u.fills[r]) && u.words[r].sung <= at + EPS) u.fills[r] = at;
      events.push(at);
      events.sort((a, b) => a - b);
    }
  }

  // 4. the key colour is an emphasis, not a rhythm: a unit's marked words keep it only while at most 3 key-coloured
  // units arrive in any second
  const arrivals: number[] = [];
  for (const u of units) {
    if (!u.words.some(w => w.key)) continue;
    if (arrivals.filter(a => a > u.start - 1 + EPS).length < KEY_ARRIVALS) {
      u.keyColour = true;
      arrivals.push(u.start);
    }
  }
  return { units, o, region, frame, rows, walls, cx, cy, hw, hh };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A 2D homography as 3 rows: (u, v) goes to ((r0 . [u v 1]) / (r2 . [u v 1]), (r1 . [u v 1]) / (r2 . [u v 1])). */
export type Homography = [number, number, number, number, number, number, number, number, number];
export const project = (h: Homography, u: number, v: number): [number, number] => {
  const w = h[6] * u + h[7] * v + h[8];
  return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w];
};
/** The CSS matrix3d (column by column) that draws a homography on an element with its transform origin at 0 0. */
export const matrix3d = (h: Homography): number[] => [h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, h[8]];

/** A copy of a word on a wall at a moment. */
export type WallPiece = {
  kind: 'wall';
  unit: string;
  wall: WallName;
  slot: number;
  copy: number;
  word: number;
  text: string;
  /** Its size at LOCAL px and its map to the frame. */
  w: number;
  h: Homography;
  /** Where its row sits, in rows from the window (before the slide), and how strongly it shows. */
  at: number;
  alpha: number;
  key: boolean;
  box: Box;
};
/** A word of the copy to read at a moment. */
export type ReadPiece = { kind: 'read'; unit: string; word: number; text: string; x: number; y: number; w: number; size: number; scale: number; opacity: number; key: boolean; box: Box };
export type Piece = WallPiece | ReadPiece;

/** The map from a row's own box (0..w across, 0..LOCAL down, its letters' tops toward the window) to the frame. */
const rowMap = (p: StylePlan, wall: WallFrame, s0: number, s1: number, zFar: number, zNear: number, w: number): Homography => {
  // in the wall's own axes: across = a s / z, out = b / z, as rows [a s, b, z] of (u, v, 1)
  const A = (wall.a * (s1 - s0)) / w;
  const top: [number, number, number] = [A, 0, wall.a * s0];
  const mid: [number, number, number] = [0, 0, wall.b];
  const bot: [number, number, number] = [0, (zNear - zFar) / LOCAL, zFar];
  const [r00, r01, r10, r11] = wall.r;
  const row = (c0: number, c1: number, c: number) => [0, 1, 2].map(k => c0 * top[k] + c1 * mid[k] + c * bot[k]);
  const X = row(r00, r01, p.cx);
  const Y = row(r10, r11, p.cy);
  return [...X, ...Y, ...bot] as Homography;
};

const boxOf = (h: Homography, w: number, hgt: number): Box => {
  const pts = [project(h, 0, 0), project(h, w, 0), project(h, 0, hgt), project(h, w, hgt)];
  const xs = pts.map(q => q[0]);
  const ys = pts.map(q => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** Where a wall row sits at a moment, in rows from the window (0 to rows), and how strongly it shows (the creep's wrap). */
export const rowAt = (p: StylePlan, u: Unit, slot: number, t: number): { at: number; alpha: number } => {
  const N = p.rows;
  if (p.o.creep <= 0) return { at: slot, alpha: 1 };
  const d = p.o.creep * Math.max(0, t - u.fills[0]);
  const at = (((slot + d) % N) + N) % N;
  // a row fades out as it nears the edge and in again from the window: it is never seen to jump
  return { at, alpha: clamp(at / 0.5) * clamp((N - 1 - at) / 0.5) };
};

/** Everything drawn at song time t: the walls' copies, then the copy to read. */
export const poseAt = (p: StylePlan, t: number): Piece[] => {
  const out: Piece[] = [];
  const { frame } = p;
  for (const u of p.units) {
    if (t < u.start - EPS || t >= Math.max(u.gone, u.wallsGone) - EPS) continue;
    const z1 = 1 / u.k;
    const rho = rhoOf(u.k, p.rows);
    // the walls: only words already sung, the first word's rows sliding out from the window
    if (t >= u.fills[0] - EPS && t < u.wallsGone - EPS) {
      const e = easeOut((t - u.fills[0] + frame) / u.slide);
      for (const wall of p.walls) {
        for (let slot = 0; slot < p.rows; slot++) {
          // a row holds its own word once that is sung, the base word until then (so the walls are full from the start);
          // the own word fades in over the base, which stays at strength until it is gone (no dip)
          const own = u.wall[(p.rows - 1 - slot) % u.wall.length];
          const { at, alpha: wrap } = rowAt(p, u, slot, t);
          const zFar = z1 * rho ** (e * (at + ROW_GAP));
          const zNear = z1 * rho ** (e * (at + 1 - ROW_GAP));
          const inset = p.o.walls === 'four' ? zNear / zFar : 1;
          const layers: [number, number][] = [];
          if (u.fills[own] <= u.fills[0] + EPS) layers.push([own, clamp(3 * e)]);
          else {
            const filled = t >= u.fills[own] - EPS;
            const coming = filled ? clamp((t - u.fills[own] + frame) / FILL) : 0;
            if (!filled || (u.cross && coming < 1)) layers.push([u.base, clamp(3 * e)]);
            if (filled) layers.push([own, u.cross ? coming : 1]);
          }
          for (const [word, fade] of layers) {
            const alpha = wrap * fade;
            if (alpha <= 1e-3) continue;
            const rw = u.rowWords[wall.name][word];
            const span = (2 * inset) / rw.copies;
            const pad = rw.share < 1 ? ((1 - rw.share) * span) / 2 : rw.copies > 1 ? 0.04 * span : 0;
            for (let c = 0; c < rw.copies; c++) {
              const s0 = -inset + c * span + pad;
              const s1 = -inset + (c + 1) * span - pad;
              const h = rowMap(p, wall, s0, s1, zFar, zNear, rw.w);
              out.push({ kind: 'wall', unit: u.id, wall: wall.name, slot, copy: c, word, text: rw.text, w: rw.w, h, at, alpha, key: u.keyColour && u.words[word].key, box: boxOf(h, rw.w, LOCAL) });
            }
          }
        }
      }
    }
    // the copy to read: a quick pop, then still
    if (t >= u.gone - EPS) continue;
    const k = t >= u.whole - EPS ? 1 : clamp((t - u.start + frame) / (u.whole - u.start + frame));
    const scale = 0.84 + 0.16 * easeOut(k);
    const opacity = k >= 1 ? 1 : 0.85 * k ** 0.8;
    u.read.forEach((r, q) => {
      const ox = p.cx + (r.x + r.w / 2 - p.cx) * scale - (r.w * scale) / 2;
      const oy = p.cy + (r.y + r.size / 2 - p.cy) * scale - (r.size * scale) / 2;
      out.push({ kind: 'read', unit: u.id, word: q, text: r.text, x: r.x, y: r.y, w: r.w, size: r.size, scale, opacity, key: u.keyColour && r.key, box: { x: ox, y: oy, w: r.w * scale, h: r.size * scale } });
    });
  }
  return out;
};

/** What the style draws at song time t, in frame pixels: one box a word copy on a wall and a word of the copy to read. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).map(d => ({ ...d.box, text: d.text }));
