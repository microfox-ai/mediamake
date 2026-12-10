// glass-lens's plan: a block of plain type (a line, or two short lines where they come fast) stands centred in the
// region, its words appearing in place as they are sung, and a piece of glass glides across it, bending the words under
// it. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws what `poseAt` gives.
//
// How the times are worked out:
// - A block is a line, or a piece of a long line (cut so its words keep a readable size in at most MAX_ROWS rows). Each
//   word appears in its place as it is sung; where the block would be whole for under 0.25 s before the next one, its
//   later words appear a little early (never more than 0.4 s), and where that is not enough the next line joins the
//   block as more rows. A block shows from its first word until the next block's first word (a cut), or after its line
//   for its hold, then fades out; in a long gap nothing is left.
// - The glass is a run of passes. A pass slides in from outside the region on a straight path, crosses words that have
//   had their reading time (WORD_READ: the fade in, then 0.3 s plain), and slides out the other side at a steady speed.
//   On a fast line a smaller glass trails the singing: it crosses the first words while the later ones still arrive, and
//   is off the block in time for it to stand whole for 0.25 s before it goes; on a held block it may stay to the cut.
//   A pass is kept only where it bends something a viewer sees: a whole letter at least half under the glass for 0.15 s,
//   the glass clear of the region's edge band while it is over a word. One glass is on screen at a time; it covers words
//   at most 40 % of any 2 s, and no pass meets another part's line (from its start less 0.2 s and a frame). Each pass is
//   found by trying paths through or beside a word that may be crossed, at moments 0.05 s apart, checking every moment
//   of the path near the words against every word drawn then. Where no path fits the glass stays away. The search's work is bounded by the song's length (STEPS_PER_SECOND).
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options, type Shape } from './options.ts';

/** A block is whole (every word drawn, none under the glass) at least this long, s, where the song allows. */
export const WHOLE = 0.25;
/** No word shows more than this before it is sung, s. */
export const EARLY = 0.4;
/** Words this far apart or more never join one block, s. */
export const NEVER_JOIN = 0.5;
/** How late a unit may be against the singing, s (another part's next line may start this early). */
export const LATENESS = 0.2;
/** A word's reading time: the glass never crosses it this long after it appears, s (its fade in, then 0.3 s plain). */
export const WORD_READ = 0.36;
/** A word fades in over this, s (a few frames); a block fades out over at most FADE_GAP before a gap. */
export const FADE_IN = 0.06;
const FADE_GAP = 0.3;
/** A block with nothing after it stays at least DWELL from its start, never longer than AFTER_LINE after its line. */
const DWELL = 1;
const AFTER_LINE = 1.8;
/** Words are never drawn smaller than this share of the region's shorter side; a long line is cut to keep READ. */
export const FLOOR = 0.045;
const READ = 0.07;
/** The most rows in a block. */
export const MAX_ROWS = 3;
/** A word's box is LH sizes tall; rows sit PITCH sizes apart. */
export const LH = 0.95;
export const PITCH = 1.12;
/** Room kept inside the region's edge for its fade, as a part of its shorter side. */
const EDGE = 0.06;

/** The glass covers words at most COVER_SHARE of any COVER_WINDOW s; the plan keeps to COVER_PLAN of the window. */
export const COVER_WINDOW = 2;
export const COVER_SHARE = 0.4;
const COVER_PLAN = 0.7;
/** At most this many passes start in any second. */
export const PASSES_PER_SECOND = 2;
/** One glass is on screen at a time, and it is gone at least PASS_GAP between passes, s. */
export const AT_ONCE = 1;
export const PASS_GAP = 0.3;
/** A pass crosses words for at least MIN_COVER s, and is aimed at about TARGET_COVER. */
export const MIN_COVER = 0.15;
/**
 * A pass is drawn only where it bends something a viewer sees: one whole letter at least HALF_UNDER under the glass for
 * MIN_BEND s or more, with the glass clear of the region's edge band whenever it is over a word (no crescent on a letter).
 */
export const MIN_BEND = 0.15;
export const HALF_UNDER = 0.5;
const TARGET_COVER = 0.45;
/** The sizes a pass's glass is tried at, as parts of its full size: a smaller glass trails a fast line. Never under TRAIL_FLOOR of the type's size (radius). */
export const TRAIL_SIZES = [1, 0.75, 0.55];
export const TRAIL_FLOOR = 0.6;
/** A smaller glass is taken only where the full one cannot come within FULL_WAIT s. */
const FULL_WAIT = 0.3;
/** Paths through a word: through its middle, or this part of the way to its side, so the glass grazes it. */
const OFFSETS = [0, 0.55, -0.55];
/** Blocks less than RUN_GAP apart make one run: passes come only inside a run, starting at most LEAD_IN before it. */
const RUN_GAP = 1;
const LEAD_IN = 0.3;
/** Moments tried for a pass, s apart; the path checked every CHECK s. */
const TRY_STEP = 0.05;
const CHECK = 1 / 40;
/** The plan's work: at most STEPS_PER_SECOND path steps a second of song, plus STEPS_BASE, plus one search's SEARCH_SLACK. */
export const STEPS_PER_SECOND = 20000;
export const STEPS_BASE = 60000;
export const SEARCH_SLACK = 40000;
/** The directions a pass may take, degrees from the region's x axis (y down). */
const DIRS = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180];
/** The blob's outline: up to BLOB_AMP of its radius in and out, in three slow waves (turns a second, phase). */
export const BLOB_AMP = 0.14;
export const BLOB_WAVES: { n: number; amp: number; speed: number }[] = [
  { n: 2, amp: 0.07, speed: 0.9 },
  { n: 3, amp: 0.045, speed: -0.7 },
  { n: 5, amp: 0.025, speed: 1.3 },
];
/** The glass letter is this many times the glass's radius tall (its capital height). */
export const LETTER_TALL = 2.3;
/** A capital is about CAP of the font's size tall. */
export const CAP = 0.727;

const SHAPES: Shape[] = ['lens', 'blob', 'letter'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------------------------------------------
// Options

/** The options as the plan trusts them: kinds, choices and ranges checked, a wrong one giving the default's. */
export type Settled = Options;
export const settle = (options: unknown): Settled => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  const within = (v: number, a: number, b: number, dv: number) => (v >= a && v <= b ? v : dv);
  return {
    ...o,
    shape: SHAPES.includes(o.shape) ? o.shape : d.shape,
    strength: within(o.strength, 0, 1, d.strength),
    glass: { size: within(o.glass.size, 0.5, 3, d.glass.size), speed: within(o.glass.speed, 0.2, 1.5, d.glass.speed) },
    size: within(o.size, 0.04, 0.3, d.size),
    hold: within(o.hold, 0, AFTER_LINE, d.hold),
  };
};

/** How much the middle of the glass is drawn from toward its centre: 1 is flat glass, 0.5 magnifies twice. */
export const f0Of = (o: Settled) => 1 - 0.5 * o.strength;

/** How far the red and blue copies are pushed apart, px, for a glass whose field is `rf` px round: none on flat glass. */
export const fringeOf = (o: Settled, rf: number): number => (o.fringe && o.strength > 0 ? Math.max(1.5, 0.035 * rf) : 0);

/** The words' edge (a stroke behind the fill, so half of it shows): 0.05 of the type's size, never under EDGE_FLOOR px. */
export const EDGE_FLOOR = 3;
export const edgeWidthOf = (size: number): number => Math.max(EDGE_FLOOR, 0.05 * size);

/** The room the region's edge fade takes (RegionClip), px. */
export const edgeOf = (region: Region): number => Math.min(EDGE * Math.min(region.width, region.height), region.width / 4, region.height / 4);

// ---------------------------------------------------------------------------------------------------------------
// Words

/** A sung word: its text, the time it is sung (never before the word before it), its line and whether it starts it. */
export type W = { text: string; s: number; lineId: string; line: number; first: boolean };

/** The lines with text, in time order. */
const shownLines = (lines: LyricLine[]) => [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
export const wordsOf = (lines: LyricLine[]): W[] => {
  const out: W[] = [];
  let last = -Infinity;
  shownLines(lines).forEach((line, li) => {
    const timed = (line.words ?? []).filter(w => w.text.trim() && Number.isFinite(w.start));
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const step = Math.max(0, line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const s0 = timed.length ? timed[i].start : line.start + i * step;
      last = Math.max(last, Math.max(0, s0));
      out.push({ text, s: last, lineId: line.id, line: li, first: i === 0 });
    });
  });
  return out;
};

// ---------------------------------------------------------------------------------------------------------------
// The plan's parts

/** A word as drawn: its index in the plan's words, its text and box, when it appears and when the glass may not cross it. */
export type Word = { k: number; text: string; x: number; y: number; w: number; h: number; on: number; guard: [number, number][]; /** Each letter's left and right, px (by grapheme). */ glyphs: [number, number][] };
export type Block = {
  id: string;
  index: number;
  words: Word[];
  rows: number;
  size: number;
  from: number;
  to: number;
  fadeOut: number;
  /** When every word of it is drawn at full strength. */
  wholeFrom: number;
  lineIds: string[];
  /** The box round its words. */
  box: { x: number; y: number; w: number; h: number };
};
/** What the glass looks like on a pass: its shape, radius (px) and, for a glass letter, the letter and its box. */
export type Glass = { shape: Shape; r: number; seed: number; letter?: { char: string; size: number; w: number; h: number } };
/** A pass of the glass: from t0 to t1 its middle moves from (x0, y0) along (dx, dy) at v px a second. */
export type Pass = {
  index: number;
  /** A crossing over a whole block's words that have been read, or a pass trailing the singing (later words still to come). */
  kind: 'cross' | 'trail';
  t0: number;
  t1: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  v: number;
  glass: Glass;
  /** The block it was aimed at, and the stretches it crosses words (as planned, a little wide). */
  block: number;
  covers: [number, number][];
};
export type StylePlan = { blocks: Block[]; passes: Pass[]; words: W[]; o: Settled; region: Region; fps: number; floor: number; f0: number; v: number; /** Path steps the plan took. */ cost: number };

/** Cut a line's words into `k` pieces of near even counts, each cut moved to the widest pause within a word of it. */
const splitLine = (words: number[], ws: W[], k: number): number[][] => {
  const n = words.length;
  const cuts: number[] = [];
  for (let j = 1; j < k; j++) {
    const even = Math.round((j * n) / k);
    let best = even;
    for (const c of [even - 1, even, even + 1])
      if (c > (cuts.at(-1) ?? 0) && c < n && best > 0 && best < n && ws[words[c]].s - ws[words[c - 1]].s > ws[words[best]].s - ws[words[best - 1]].s + 1e-9) best = c;
    cuts.push(Math.max((cuts.at(-1) ?? 0) + 1, Math.min(n - 1, best)));
  }
  const out: number[][] = [];
  let from = 0;
  for (const c of [...cuts, n]) {
    out.push(words.slice(from, c));
    from = c;
  }
  return out.filter(s => s.length);
};

// ---------------------------------------------------------------------------------------------------------------
// The glass's outline and reach

/** How far the glass reaches from its middle, as a box's half sides (px): what may count as under it. */
export const reachOf = (g: Glass): { hx: number; hy: number; round: boolean } => {
  if (g.shape === 'letter' && g.letter) return { hx: g.letter.w / 2, hy: g.letter.h / 2, round: false };
  const r = g.shape === 'blob' ? g.r * (1 + BLOB_AMP) : g.r;
  return { hx: r, hy: r, round: true };
};

/** Whether the glass with its middle at (cx, cy), grown by `m` px, touches the box. */
export const touches = (g: Glass, cx: number, cy: number, b: { x: number; y: number; w: number; h: number }, m = 0): boolean => {
  const { hx, hy, round } = reachOf(g);
  if (!round) return cx + hx + m > b.x && cx - hx - m < b.x + b.w && cy + hy + m > b.y && cy - hy - m < b.y + b.h;
  const nx = clamp(cx, b.x, b.x + b.w);
  const ny = clamp(cy, b.y, b.y + b.h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < (hx + m) ** 2;
};

/** The blob's radius toward angle `a` at song time t, as a part of its radius. */
export const blobAt = (seed: number, a: number, t: number): number =>
  1 + BLOB_WAVES.reduce((sum, w, i) => sum + w.amp * Math.sin(w.n * a + w.speed * t + ((seed >>> (i * 5)) % 628) / 100), 0);

/**
 * The glass's outline at song time t, its middle at (cx, cy): points round it (a lens or a blob), or the corners of the
 * glass letter's box (the letter itself is drawn from the font).
 */
export const outlineOf = (g: Glass, cx: number, cy: number, t: number, points = 48): [number, number][] => {
  if (g.shape === 'letter' && g.letter) {
    const { w, h } = g.letter;
    return [
      [cx - w / 2, cy - h / 2],
      [cx + w / 2, cy - h / 2],
      [cx + w / 2, cy + h / 2],
      [cx - w / 2, cy + h / 2],
    ];
  }
  return Array.from({ length: points }, (_, i) => {
    const a = (2 * Math.PI * i) / points;
    const r = g.shape === 'blob' ? g.r * blobAt(g.seed, a, t) : g.r;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
};

// ---------------------------------------------------------------------------------------------------------------
// The plan

/**
 * The plan for a part's lines. An option of the wrong kind falls back to its default. A block is gone by the song's last
 * frame, and not before it has been whole for WHOLE where the song allows; it is always gone before the next line of
 * another part (manifest.lyrics) less 0.2 s and a frame, even where that cuts its whole time short.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = settle(options);
  const frame = 1 / fps;
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const cap = Math.max(floor, o.size * short);
  const pad = edgeOf(region) + 0.02 * short;
  const box = { x: region.x + pad, y: region.y + pad, w: Math.max(1, region.width - 2 * pad), h: Math.max(1, region.height - 2 * pad) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame - 1e-6;
  const show = (t: string) => (o.allCaps ? t.toUpperCase() : t);
  const words = wordsOf(lines);
  const n = words.length;
  const unit = (text: string) => Math.max(1e-6, measure(text, 100) / 100);

  // the next line of another part after a word's line: a block ending with that word is gone 0.2 s and a frame before it
  const lyrics = [...(manifest.lyrics ?? [])].sort((a, b) => a.start - b.start);
  const mine = new Set(shownLines(lines).map(l => l.id));
  const lineById = new Map(shownLines(lines).map(l => [l.id, l]));
  const boundAfter = (lineId: string): number => {
    const own = lineById.get(lineId)!;
    const after = lyrics.find(l => l.start > own.start + 1e-9 && l.id !== own.id);
    return after && !mine.has(after.id) ? after.start - LATENESS - frame : Infinity;
  };

  // ---- a block's rows: each line starts a row, its words wrapped at the biggest size that fits MAX_ROWS rows
  type Layout = { rows: number[][]; size: number };
  const wrapAt = (ids: number[], size: number): number[][] => {
    const rows: number[][] = [];
    ids.forEach((k, q) => {
      const last = rows[rows.length - 1];
      const joinable = last && q > 0 && words[k].line === words[ids[q - 1]].line;
      if (joinable && unit(show([...last, k].map(i => words[i].text).join(' '))) * size <= box.w) last.push(k);
      else rows.push([k]);
    });
    return rows;
  };
  const layoutMemo = new Map<string, Layout | null>();
  const layoutOf = (i: number, j: number): Layout | null => {
    const key = `${i},${j}`;
    if (layoutMemo.has(key)) return layoutMemo.get(key)!;
    const ids = Array.from({ length: j - i }, (_, q) => i + q);
    let size = cap;
    let out: Layout | null = null;
    for (let tries = 0; tries < 80; tries++) {
      const rows = wrapAt(ids, size);
      const widest = Math.max(...rows.map(r => unit(show(r.map(k => words[k].text).join(' ')))));
      const tall = LH + PITCH * (rows.length - 1);
      if (rows.length <= MAX_ROWS && widest * size <= box.w + 1e-6 && tall * size <= box.h + 1e-6) {
        out = { rows, size };
        break;
      }
      // a single row that is too wide: the size that makes it fit, at once
      size = rows.length === 1 ? Math.min(size * 0.95, box.w / widest, box.h / tall) : size * 0.95;
    }
    // a lone word always gets a size, the biggest that fits
    if (!out && j - i === 1) out = { rows: [[i]], size: Math.min(cap, box.w / unit(show(words[i].text)), box.h / LH) };
    if (out && out.size < floor - 1e-6 && j - i > 1) out = null;
    layoutMemo.set(key, out);
    return out;
  };
  /** When each word appears: as it is sung, or earlier (never past EARLY, never before its block) so the block is whole for WHOLE. */
  const onsOf = (i: number, j: number, next: number): number[] => {
    const target = next - FADE_IN - WHOLE - 1.5 * frame;
    return Array.from({ length: j - i }, (_, q) => {
      const k = i + q;
      return q === 0 ? words[i].s : clamp(target, Math.max(words[i].s, words[k].s - EARLY), words[k].s);
    });
  };
  const nextOf = (j: number) => Math.min(j < n ? words[j].s : Infinity, j > 0 ? boundAfter(words[j - 1].lineId) : Infinity);
  const wholeOf = (i: number, j: number) => {
    const next = nextOf(j);
    return next - (Math.max(...onsOf(i, j, next)) + FADE_IN);
  };

  // ---- each line cut into pieces that keep a readable size in at most MAX_ROWS rows
  const segments: [number, number][] = [];
  const target = Math.max(floor, Math.min(cap, READ * short));
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && words[j].line === words[i].line) j++;
    const ids = Array.from({ length: j - i }, (_, q) => i + q);
    let chosen: number[][] | null = null;
    let fallback: { pieces: number[][]; size: number } | null = null;
    for (let k = 1; k <= ids.length && !chosen; k++) {
      const pieces = splitLine(ids, words, k);
      const outs = pieces.map(p => layoutOf(p[0], p[p.length - 1] + 1));
      if (outs.some(x => !x)) continue;
      const least = Math.min(...outs.map(x => x!.size));
      if (least >= target - 1e-6) chosen = pieces;
      else if (!fallback || least > fallback.size + 1e-6) fallback = { pieces, size: least };
    }
    for (const p of chosen ?? fallback?.pieces ?? ids.map(x => [x])) segments.push([p[0], p[p.length - 1] + 1]);
    i = j;
  }

  // ---- blocks: a piece joins the block before only where that block would otherwise be whole for under WHOLE
  const canJoin = (a: [number, number], b: [number, number]) => words[b[0]].s - words[a[1] - 1].s < NEVER_JOIN - 1e-9 && !!layoutOf(a[0], b[1]);
  const ranges: [number, number][] = [];
  for (const seg of segments) {
    const cur = ranges[ranges.length - 1];
    if (cur && wholeOf(cur[0], cur[1]) < WHOLE - 1e-9 && canJoin(cur, seg)) cur[1] = seg[1];
    else ranges.push([...seg]);
  }
  // a block still too short joins the one before when that helps
  for (let k = ranges.length - 1; k > 0; k--) {
    const here = wholeOf(ranges[k][0], ranges[k][1]);
    if (here >= WHOLE - 1e-9) continue;
    const prev = ranges[k - 1];
    if (!canJoin(prev, ranges[k])) continue;
    if (wholeOf(prev[0], ranges[k][1]) > here + 1e-9) {
      prev[1] = ranges[k][1];
      ranges.splice(k, 1);
    }
  }

  // ---- each block laid out and timed
  const blocks: Block[] = ranges.map(([i, j], index) => {
    const lay = layoutOf(i, j)!;
    const ons = onsOf(i, j, nextOf(j));
    const size = lay.size;
    const total = size * (LH + PITCH * (lay.rows.length - 1));
    const top = box.y + (box.h - total) / 2;
    const placed: Word[] = [];
    lay.rows.forEach((r, q) => {
      const text = show(r.map(k => words[k].text).join(' '));
      const rw = measure(text, size);
      let x = box.x + (box.w - rw) / 2;
      r.forEach((k, m) => {
        const wt = show(words[k].text);
        const w = measure(wt, size);
        placed.push({ k, text: wt, x, y: top + q * size * PITCH, w, h: size * LH, on: ons[k - i], guard: [], glyphs: glyphsOf(wt, x, size, measure) });
        if (m < r.length - 1) x += measure(`${wt} `, size);
      });
    });
    const lineIds = [...new Set(placed.map(w => words[w.k].lineId))];
    const x0 = Math.min(...placed.map(w => w.x));
    const x1 = Math.max(...placed.map(w => w.x + w.w));
    return {
      id: `${lineIds.join('+')}-${i}`,
      index,
      words: placed,
      rows: lay.rows.length,
      size,
      from: words[i].s,
      to: 0,
      fadeOut: 0,
      wholeFrom: Math.max(...ons) + FADE_IN,
      lineIds,
      box: { x: x0, y: top, w: x1 - x0, h: total },
    };
  });
  blocks.forEach((b, k) => {
    const next = blocks[k + 1];
    const lastLine = lineById.get(b.lineIds[b.lineIds.length - 1])!;
    const lineEnd = Math.max(...b.lineIds.map(id => lineById.get(id)!.end));
    const readBy = b.wholeFrom + WHOLE + frame;
    // the block is held: through its hold, its reading time and DWELL, and on to the next block when that comes within
    // AFTER_LINE of its line's end
    const own = Math.min(Math.max(lineEnd + o.hold, b.wholeFrom + 0.3 + 0.12 * b.words.length, b.from + DWELL), lineEnd + AFTER_LINE);
    const natural = next && next.from <= lineEnd + AFTER_LINE + 1e-9 ? Math.max(own, next.from) : own;
    const nextFrom = next ? next.from : Infinity;
    // its reading time where the song allows; another part's next line (less 0.2 s and a frame) wins over it
    b.to = Math.min(Math.max(Math.min(readBy, songEnd), Math.min(natural, nextFrom, songEnd)), boundAfter(lastLine.id));
    if (next && b.to > nextFrom) b.to = nextFrom;
    const handsOver = !!next && Math.abs(b.to - nextFrom) < 1e-9;
    b.fadeOut = handsOver ? 0 : Math.min(FADE_GAP, Math.max(0, b.to - readBy));
    // the glass never crosses a word in its reading time (the block's whole stretch is kept by the passes' search)
    for (const w of b.words) w.guard = [[w.on - 1e-6, w.on + WORD_READ]];
  });

  const f0 = f0Of(o);
  const v = o.glass.speed * region.width;
  // the time round each line of another part: from its start less 0.2 s and a frame to its end (at least 0.5 s on)
  const others: [number, number][] = lyrics
    .filter(l => !mine.has(l.id) && l.text?.trim())
    .map(l => [l.start - LATENESS - frame, Math.max(l.end, l.start + 0.5)]);
  const { passes, steps } = passesOf(blocks, o, region, short, v, words, ch => measure(ch, 100), frame, others);
  return { blocks, passes, words, o, region, fps, floor, f0, v, cost: steps };
};

// ---------------------------------------------------------------------------------------------------------------
// The glass's passes

/** Each letter of a word drawn from x at `size`: its left and right, px, by grapheme (a cluster is one letter). */
export const glyphsOf = (text: string, x: number, size: number, measure: Measure): [number, number][] => {
  const out: [number, number][] = [];
  let prefix = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    const a = x + (prefix ? measure(prefix, size) : 0);
    prefix += segment;
    if (segment.trim()) out.push([a, x + measure(prefix, size)]);
  }
  return out;
};

/** Whether a point is under the glass (its middle at (cx, cy), at song time t): the lens's disc, the blob's outline, the letter's box. */
export const underGlass = (g: Glass, cx: number, cy: number, t: number, px: number, py: number): boolean => {
  if (g.shape === 'letter' && g.letter) return Math.abs(px - cx) <= g.letter.w / 2 && Math.abs(py - cy) <= g.letter.h / 2;
  const d = Math.hypot(px - cx, py - cy);
  if (g.shape !== 'blob') return d <= g.r;
  return d <= g.r * blobAt(g.seed, Math.atan2(py - cy, px - cx), t);
};

/** The part of a letter's ink box (its left and right, the capitals' band round the row's middle) under the glass, from a 5 × 5 grid. */
export const letterUnder = (g: Glass, cx: number, cy: number, t: number, x0: number, x1: number, mid: number, size: number): number => {
  const half = (CAP * size) / 2;
  const { hx, hy } = reachOf(g);
  // a letter that the glass's reach does not meet has nothing under it
  if (x1 < cx - hx || x0 > cx + hx || mid + half < cy - hy || mid - half > cy + hy) return 0;
  let n = 0;
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) if (underGlass(g, cx, cy, t, x0 + ((i + 0.5) / 5) * (x1 - x0), mid - half + ((j + 0.5) / 5) * 2 * half)) n++;
  return n / 25;
};

/** Whether the glass is wholly inside the region, clear of its edge band. */
export const clearOfEdge = (g: Glass, cx: number, cy: number, region: Region): boolean => {
  const { hx, hy } = reachOf(g);
  const e = edgeOf(region);
  return cx - hx >= region.x + e - 1e-6 && cx + hx <= region.x + region.width - e + 1e-6 && cy - hy >= region.y + e - 1e-6 && cy + hy <= region.y + region.height - e + 1e-6;
};

/** The blocks that draw something at song time t (blocks are in time order and only neighbours meet, at a cut). */
const liveFinder = (blocks: Block[]) => (t: number, near = 0): Block[] => {
  let lo = 0;
  let hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].from - near - 1e-9 <= t) lo = mid + 1;
    else hi = mid;
  }
  const out: Block[] = [];
  for (let k = lo - 1; k >= 0 && k >= lo - 4; k--) if (t < blocks[k].to + near - 1e-9) out.unshift(blocks[k]);
  return out;
};

/** The blocks that draw something at some moment of [a, b]. */
const blocksIn = (blocks: Block[], a: number, b: number): Block[] => {
  let lo = 0;
  let hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].to <= a) lo = mid + 1;
    else hi = mid;
  }
  const out: Block[] = [];
  for (let k = lo; k < blocks.length && blocks[k].from < b; k++) out.push(blocks[k]);
  return out;
};

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** The block's first letter or digit, a whole grapheme (a leading quote or bracket is skipped, a cluster never cut). */
export const letterOf = (texts: string[]): string => {
  for (const text of texts) for (const { segment } of graphemes.segment(text)) if (/^[\p{L}\p{N}]/u.test(segment)) return segment;
  return 'O';
};

/** The glass for a pass over block b, at `part` of its full size. */
const glassFor = (b: Block, o: Settled, short: number, seed: number, words: W[], part: number, measure?: (text: string) => number): Glass => {
  const r = part * Math.min(o.glass.size * b.size, 0.24 * short);
  const g: Glass = { shape: o.shape, r, seed };
  if (o.shape === 'letter') {
    const first = letterOf(b.words.map(w => (o.allCaps ? words[w.k].text.toUpperCase() : words[w.k].text)));
    const size = (LETTER_TALL * r) / CAP;
    const w = Math.max(0.35 * size, measure ? measure(first) * (size / 100) : 0.62 * size);
    g.letter = { char: first, size, w, h: LETTER_TALL * r };
  }
  return g;
};

/** How far along direction (dx, dy) from (x, y) the glass is wholly outside the region, px. */
const outAlong = (x: number, y: number, dx: number, dy: number, region: Region, hx: number, hy: number): number => {
  const ks: number[] = [];
  if (dx > 1e-9) ks.push((region.x + region.width + hx - x) / dx);
  if (dx < -1e-9) ks.push((region.x - hx - x) / dx);
  if (dy > 1e-9) ks.push((region.y + region.height + hy - y) / dy);
  if (dy < -1e-9) ks.push((region.y - hy - y) / dy);
  return Math.max(0, Math.min(...ks)) + 1;
};

/** The length of [from, to] the intervals cover. */
const coveredIn = (spans: [number, number][], from: number, to: number) =>
  spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);

/** The moments of [t0, t1] a point moving from p0 at velocity u is within `reach` of [lo, hi], on one axis. */
const within1 = (p0: number, u: number, t0: number, t1: number, lo: number, hi: number, reach: number): [number, number] | null => {
  const a = lo - reach;
  const b = hi + reach;
  if (Math.abs(u) < 1e-9) return p0 > a && p0 < b ? [t0, t1] : null;
  const ta = t0 + (a - p0) / u;
  const tb = t0 + (b - p0) / u;
  const from = Math.max(t0, Math.min(ta, tb));
  const to = Math.min(t1, Math.max(ta, tb));
  return to > from ? [from, to] : null;
};

/**
 * The glass's passes. Each crosses words of the block on screen once they have been read, on a straight path from
 * outside the region to outside it, at the glass's speed. On a fast line a smaller glass trails the singing: it crosses
 * the first words while the later ones are still arriving, and is off the block in time for it to stand whole for
 * WHOLE before it goes; on a held block it may stay to the cut and slide on across the change. Where no such path is
 * found the glass stays away (there is no idle drift). The work is bounded: at most STEPS_PER_SECOND path steps a second
 * of song, plus STEPS_BASE and one search's SEARCH_SLACK.
 */
const passesOf = (blocks: Block[], o: Settled, region: Region, short: number, v: number, words: W[], measureLetter: (text: string) => number, frame: number, others: [number, number][]) => {
  const live = liveFinder(blocks);
  const runs: { from: number; to: number }[] = [];
  for (const b of blocks) {
    const last = runs[runs.length - 1];
    if (last && b.from - last.to < RUN_GAP) last.to = Math.max(last.to, b.to);
    else runs.push({ from: b.from, to: b.to });
  }
  const passes: Pass[] = [];
  const spans: [number, number][] = [];
  const blockSpans: [number, number][][] = blocks.map(() => []);
  const need = WHOLE + 2 * frame + CHECK;
  const start = blocks[0]?.from ?? 0;
  let steps = 0;
  const allowed = (t: number) => STEPS_PER_SECOND * Math.max(0, t - start) + STEPS_BASE;

  /** Whether block b still stands whole for `need` between its last word coming in and its going, with these crossings. */
  const wholeOk = (b: Block, sp: [number, number][]): boolean => {
    const from = b.wholeFrom - CHECK;
    const to = b.to - b.fadeOut;
    const inside = sp.filter(([a, z]) => z > from && a < to).sort((x, y) => x[0] - y[0]);
    if (!inside.length) return true;
    let at = from;
    let best = 0;
    for (const [a, z] of inside) {
      best = Math.max(best, a - at);
      at = Math.max(at, z);
    }
    return Math.max(best, to - at) >= need - 1e-9;
  };

  /**
   * The stretches a path crosses words (each a little wide), or null when it would cross a word in its reading time,
   * leave a block no whole stretch, or break the cover cap. The path is checked every CHECK s, only while the glass is
   * near a block that shows.
   */
  const simulate = (glass: Glass, x0: number, y0: number, dx: number, dy: number, speed: number, t0: number, t1: number): [number, number][] | null => {
    const { hx, hy } = reachOf(glass);
    const margin = (speed * CHECK) / 2 + 2;
    const near: [number, number][] = [];
    for (const b of blocksIn(blocks, t0 - CHECK, t1 + CHECK)) {
      const bb = b.box;
      const wx = within1(x0, dx * speed, t0, t1, bb.x, bb.x + bb.w, hx + margin);
      const wy = within1(y0, dy * speed, t0, t1, bb.y, bb.y + bb.h, hy + margin);
      if (!wx || !wy) continue;
      const a = Math.max(wx[0], wy[0], b.from - CHECK);
      const z = Math.min(wx[1], wy[1], b.to + CHECK);
      if (z > a) near.push([a, z]);
    }
    near.sort((p, q) => p[0] - q[0]);
    const covers: [number, number][] = [];
    const per = new Map<number, [number, number][]>();
    let bentFor = 0;
    const add = (list: [number, number][], t: number) => {
      const last = list[list.length - 1];
      if (last && t - last[1] <= CHECK * 1.5) last[1] = t + CHECK / 2;
      else list.push([t - CHECK / 2, t + CHECK / 2]);
    };
    let done = -1;
    for (const [a, z] of near) {
      for (let s = Math.max(done + 1, Math.floor((a - t0) / CHECK)); t0 + s * CHECK <= z + CHECK; s++) {
        done = s;
        const t = Math.min(t1, t0 + s * CHECK);
        steps++;
        const px = x0 + dx * speed * (t - t0);
        const py = y0 + dy * speed * (t - t0);
        let over = false;
        let bent = false;
        for (const lb of live(t, CHECK)) {
          let mine = false;
          for (const w of lb.words) {
            if (t < w.on - CHECK || !touches(glass, px, py, w, margin)) continue;
            if (w.guard.some(([ga, gz]) => t >= ga - CHECK && t <= gz + CHECK)) return null;
            // over a word the glass is clear of the edge band, so no letter is bent by a crescent
            if (!clearOfEdge(glass, px, py, region)) return null;
            mine = true;
            if (!bent && t >= w.on + FADE_IN && t < lb.to - lb.fadeOut - CHECK)
              bent = w.glyphs.some(([a, z]) => letterUnder(glass, px, py, t, a, z, w.y + w.h / 2, lb.size) >= HALF_UNDER + 0.02);
          }
          if (mine) {
            over = true;
            if (!per.has(lb.index)) per.set(lb.index, []);
            add(per.get(lb.index)!, t);
          }
        }
        if (over) add(covers, t);
        if (bent) bentFor += CHECK;
      }
    }
    for (const [bi, sp] of per) if (!wholeOk(blocks[bi], [...blockSpans[bi], ...sp])) return null;
    if (covers.length) {
      // the cover cap over every 2 s window that meets this pass's crossings
      const from = covers[0][0] - COVER_WINDOW;
      let k = spans.length;
      while (k > 0 && spans[k - 1][1] >= from) k--;
      const all = [...spans.slice(k), ...covers];
      const starts = all.flatMap(([a, z]) => [a, z - COVER_WINDOW]).filter(w => w >= from - 1e-9 && w <= covers[covers.length - 1][1] + 1e-9);
      if (starts.some(w => coveredIn(all, w, w + COVER_WINDOW) > COVER_PLAN + 1e-9)) return null;
    }
    lastPer = per;
    lastBent = bentFor;
    return covers;
  };
  let lastPer = new Map<number, [number, number][]>();
  let lastBent = 0;

  /** Whether a pass from t0 to t1 meets the time round another part's line (none may show then). */
  const othersMeet = (t0: number, t1: number): boolean => others.some(([a, z]) => t0 < z && t1 > a);

  /** The best pass over words the glass may cross at tc, or null: the full glass first, then smaller ones. */
  const passAt = (tc: number, run: { from: number; to: number }, last: Pass | undefined, parts: number[] = TRAIL_SIZES): { pass: Pass; per: Map<number, [number, number][]> } | null => {
    const here = live(tc);
    if (!here.length) return null;
    const b = here[here.length - 1];
    const free = b.words.filter(w => tc >= w.on + WORD_READ + CHECK);
    if (!free.length) return null;
    const earliest = Math.max(last ? last.t1 + PASS_GAP : -Infinity, run.from - LEAD_IN);
    const seed = hash(`${b.id}|${passes.length}`);
    for (const part of parts) {
      const glass = glassFor(b, o, short, seed, words, part, measureLetter);
      if (part < 1 && glass.r < TRAIL_FLOOR * b.size) break;
      const { hx, hy } = reachOf(glass);
      let best: { pass: Pass; per: Map<number, [number, number][]>; score: number } | null = null;
      for (const target of [...new Set([free[0], free[free.length - 1]])]) {
        for (const deg of DIRS) {
          const dx = Math.cos((deg * Math.PI) / 180);
          const dy = Math.sin((deg * Math.PI) / 180);
          // through the word's middle, or to one side so the glass grazes it
          const side = Math.abs(dy) * (hx + target.w / 2) + Math.abs(dx) * (hy + target.h / 2);
          for (const off of OFFSETS) {
            if (steps > allowed(tc) + SEARCH_SLACK) return best ? { pass: best.pass, per: best.per } : null;
            const cx = target.x + target.w / 2 - dy * off * side;
            const cy = target.y + target.h / 2 + dx * off * side;
            const back = outAlong(cx, cy, -dx, -dy, region, hx, hy);
            const ahead = outAlong(cx, cy, dx, dy, region, hx, hy);
            const t0 = tc - back / v;
            const t1 = tc + ahead / v;
            if (t0 < earliest - 1e-9 || t1 > run.to + 1e-9) continue;
            const x0 = cx - dx * back;
            const y0 = cy - dy * back;
            if (othersMeet(t0, t1)) continue;
            const covers = simulate(glass, x0, y0, dx, dy, v, t0, t1);
            if (!covers) continue;
            const cover = covers.reduce((s2, [a, z]) => s2 + z - a, 0);
            // the bend is checked every CHECK s: two more steps so the drawn frames, at any rate, see MIN_BEND
            if (cover < MIN_COVER || lastBent < MIN_BEND + 2 * CHECK - 1e-9) continue;
            // aimed at about TARGET_COVER, through the middle rather than a graze, short so the next can come soon, and
            // turning from the last pass's way
            const same = last ? dx * last.dx + dy * last.dy : 0;
            const score = Math.abs(cover - TARGET_COVER) - lastBent + 0.1 * Math.abs(off) + 0.3 * (t1 - t0) + (same > 0.8 ? 0.2 : 0);
            const kind = tc < b.wholeFrom - 1e-9 ? 'trail' : 'cross';
            if (!best || score < best.score - 1e-9) best = { pass: { index: passes.length, kind, t0, t1, x0, y0, dx, dy, v, glass, block: b.index, covers }, per: lastPer, score };
          }
        }
      }
      if (best) return { pass: best.pass, per: best.per };
    }
    return null;
  };

  for (const run of runs) {
    for (let tc = run.from; tc < run.to; tc += TRY_STEP) {
      const last = passes[passes.length - 1];
      if (steps > allowed(tc) || (last && tc < last.t1 + PASS_GAP)) continue;
      // the full glass where it fits; a smaller one only where the full one does not fit within FULL_WAIT either
      let found = passAt(tc, run, last, [1]);
      if (!found) {
        const small = passAt(tc, run, last, TRAIL_SIZES.slice(1));
        if (!small) continue;
        for (let k = 1; k * TRY_STEP <= FULL_WAIT + 1e-9 && !found && tc + k * TRY_STEP < run.to; k++) found = passAt(tc + k * TRY_STEP, run, last, [1]);
        found ??= small;
      }
      passes.push(found.pass);
      spans.push(...found.pass.covers);
      for (const [bi, sp] of found.per) blockSpans[bi].push(...sp);
    }
  }
  return { passes, steps };
};

/** The most path steps a plan may take: STEPS_PER_SECOND a second of its blocks' time, STEPS_BASE, one search's slack and one path. */
export const costBound = (p: StylePlan): number => {
  if (!p.blocks.length) return STEPS_BASE + SEARCH_SLACK;
  const span = p.blocks[p.blocks.length - 1].to - p.blocks[0].from;
  const short = Math.min(p.region.width, p.region.height);
  const path = Math.ceil((p.region.width + p.region.height + 4 * short) / p.v / CHECK) + 2;
  return Math.ceil(STEPS_PER_SECOND * span + STEPS_BASE + SEARCH_SLACK + path);
};

// ---------------------------------------------------------------------------------------------------------------
// What shows at a moment

export type WordPose = { key: string; k: number; block: number; text: string; x: number; y: number; w: number; h: number; size: number; alpha: number };
export type GlassPose = { pass: number; cx: number; cy: number; glass: Glass };
/** The words that show, and the glasses on screen (`glass` is the first of them, or null). */
export type Pose = { words: WordPose[]; glass: GlassPose | null; glasses: GlassPose[] };

/** How strongly a word of block b shows at t. */
export const wordAlpha = (b: Block, w: Word, t: number): number => {
  if (t < w.on - 1e-9 || t < b.from - 1e-9 || t >= b.to - 1e-9) return 0;
  const inn = Math.max(0.2, clamp((t - w.on) / FADE_IN));
  const out = b.fadeOut > 0 ? clamp((b.to - t) / b.fadeOut) : 1;
  return inn * out;
};

/** The glasses on screen at t: the pass on screen and its middle (at most AT_ONCE, one). */
export const glassesAt = (p: StylePlan, t: number): GlassPose[] => {
  const out: GlassPose[] = [];
  for (const ps of p.passes) {
    if (ps.t0 > t + 1e-9) break;
    if (t > ps.t1 + 1e-9) continue;
    const d = ps.v * (t - ps.t0);
    out.push({ pass: ps.index, cx: ps.x0 + ps.dx * d, cy: ps.y0 + ps.dy * d, glass: ps.glass });
  }
  return out;
};
/** The first glass on screen at t, or null. */
export const glassAt = (p: StylePlan, t: number): GlassPose | null => glassesAt(p, t)[0] ?? null;

/** Everything drawn at song time t: the words that show (their strength) and the glass. */
export const poseAt = (p: StylePlan, t: number): Pose => {
  const words: WordPose[] = [];
  for (const b of p.blocks) {
    if (t < b.from - 1e-9 || t >= b.to - 1e-9) continue;
    for (const w of b.words) {
      const alpha = wordAlpha(b, w, t);
      if (alpha <= 1e-4) continue;
      words.push({ key: `${b.id}-${w.k}`, k: w.k, block: b.index, text: w.text, x: w.x, y: w.y, w: w.w, h: w.h, size: b.size, alpha });
    }
  }
  const glasses = glassesAt(p, t);
  return { words, glass: glasses[0] ?? null, glasses };
};

/** The words under a glass at t (their keys). */
export const coveredAt = (p: StylePlan, pose: Pose): Set<string> => {
  const out = new Set<string>();
  const glasses = pose.glasses ?? (pose.glass ? [pose.glass] : []);
  for (const g of glasses) for (const w of pose.words) if (touches(g.glass, g.cx, g.cy, w)) out.add(w.key);
  return out;
};

/** What the style draws at song time t, in frame pixels: one box a word that shows; [] when none. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).words.map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, text: w.text }));

export type { Measure };
