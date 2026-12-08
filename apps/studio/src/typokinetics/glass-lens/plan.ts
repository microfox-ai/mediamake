// glass-lens's plan: a block of plain type (a line, or two short lines where they come fast) stands centred in the
// region, its words appearing in place as they are sung, and a piece of glass glides across it now and then, bending
// the words under it. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws what
// `poseAt` gives for the frame.
//
// How the times are worked out:
// - A block is a line, or a piece of a long line (cut so its words keep a readable size in at most MAX_ROWS rows). Each
//   word appears in its place as it is sung; where the block would be whole for under 0.25 s before the next one, its
//   later words appear a little early (never more than 0.4 s), and where that is not enough the next line joins the
//   block as more rows (a fast chant stacks two short lines). A block shows from its first word until the next block's
//   first word (a cut), or after its line for its hold, then fades out; in a long gap nothing is left.
// - The glass is a run of passes. A pass slides in from outside the region on a straight path, crosses the block over
//   words that have had their reading time, and slides out the other side, at a steady speed. A word is never under
//   the glass for its first WORD_READ after it appears, nor while its block has its first 0.25 s whole; the glass
//   covers words at most 40 % of any 2 s, only one pass is on screen at a time, and passes come only while blocks are
//   up (none in a long gap). Each pass is found by trying paths through a word that may be crossed, at moments a
//   tenth of a second apart, and checking every moment of the path against every word drawn then.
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
/** A word's reading time: the glass never crosses it this long after it appears, s (0.3 s + 0.12 s a word). */
export const WORD_READ = 0.42;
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
/** The glass is gone at least this long between passes, s. */
export const PASS_GAP = 0.35;
/** A pass crosses words for at least MIN_COVER s, and is aimed at about TARGET_COVER. */
const MIN_COVER = 0.15;
const TARGET_COVER = 0.6;
/** Where no crossing has come for DRIFT_AFTER s, the glass drifts through an empty part at DRIFT of its speed. */
const DRIFT_AFTER = 0.8;
export const DRIFT = 0.4;
/** Blocks less than RUN_GAP apart make one run: passes come only inside a run. */
const RUN_GAP = 1;
/** Moments tried for a pass, s apart; the path checked every CHECK s. */
const TRY_STEP = 0.1;
const CHECK = 1 / 40;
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
export type Word = { k: number; text: string; x: number; y: number; w: number; h: number; on: number; guard: [number, number][] };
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
  /** A crossing over words that have been read, or a slow drift through an empty part of the region. */
  kind: 'cross' | 'drift';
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
export type StylePlan = { blocks: Block[]; passes: Pass[]; words: W[]; o: Settled; region: Region; fps: number; floor: number; f0: number; v: number };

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
        placed.push({ k, text: wt, x, y: top + q * size * PITCH, w, h: size * LH, on: ons[k - i], guard: [] });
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
    // the glass never crosses a word in its reading time, nor any word of the block while it is first whole
    for (const w of b.words) w.guard = [[w.on - 1e-6, w.on + WORD_READ], [b.wholeFrom - 1e-6, b.wholeFrom + WHOLE + 2 * frame]];
  });

  const f0 = f0Of(o);
  const v = o.glass.speed * region.width;
  const passes = passesOf(blocks, o, region, short, v, words, ch => measure(ch, 100));
  return { blocks, passes, words, o, region, fps, floor, f0, v };
};

// ---------------------------------------------------------------------------------------------------------------
// The glass's passes

/** The blocks that draw something at song time t. */
const liveBlocks = (blocks: Block[], t: number, near = 0) => blocks.filter(b => t >= b.from - near - 1e-9 && t < b.to + near - 1e-9);

/** The glass for a pass aimed at block b. */
const glassFor = (b: Block, o: Settled, short: number, seed: number, words: W[], measure?: (text: string) => number): Glass => {
  const r = Math.min(o.glass.size * b.size, 0.24 * short);
  const g: Glass = { shape: o.shape, r, seed };
  if (o.shape === 'letter') {
    const first = [...(o.allCaps ? words[b.words[0].k].text.toUpperCase() : words[b.words[0].k].text)][0] ?? 'O';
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

const passesOf = (blocks: Block[], o: Settled, region: Region, short: number, v: number, words: W[], measureLetter: (text: string) => number): Pass[] => {
  // runs: blocks less than RUN_GAP apart; the glass passes only inside one
  const runs: { from: number; to: number }[] = [];
  for (const b of blocks) {
    const last = runs[runs.length - 1];
    if (last && b.from - last.to < RUN_GAP) last.to = Math.max(last.to, b.to);
    else runs.push({ from: b.from, to: b.to });
  }
  const passes: Pass[] = [];
  const spans: [number, number][] = [];
  const edge = edgeOf(region);

  /**
   * The stretches a path crosses words (each a little wide), or null when it would cross a word in its reading time or
   * break the cover cap. Every moment of the path, CHECK s apart, against every word drawn then.
   */
  const simulate = (glass: Glass, x0: number, y0: number, dx: number, dy: number, speed: number, t0: number, t1: number): [number, number][] | null => {
    const { hx, hy } = reachOf(glass);
    const margin = (speed * CHECK) / 2 + 2;
    const covers: [number, number][] = [];
    const steps = Math.ceil((t1 - t0) / CHECK);
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(t1, t0 + s * CHECK);
      const px = x0 + dx * speed * (t - t0);
      const py = y0 + dy * speed * (t - t0);
      let over = false;
      for (const lb of liveBlocks(blocks, t, CHECK)) {
        const bb = lb.box;
        if (px + hx + margin < bb.x || px - hx - margin > bb.x + bb.w || py + hy + margin < bb.y || py - hy - margin > bb.y + bb.h) continue;
        for (const w of lb.words) {
          if (t < w.on - CHECK || !touches(glass, px, py, w, margin)) continue;
          if (w.guard.some(([a, z]) => t >= a - CHECK && t <= z + CHECK)) return null;
          over = true;
        }
      }
      if (over) {
        const lastSpan = covers[covers.length - 1];
        if (lastSpan && t - lastSpan[1] <= CHECK * 1.5) lastSpan[1] = t + CHECK / 2;
        else covers.push([t - CHECK / 2, t + CHECK / 2]);
      }
    }
    if (covers.length) {
      // the cover cap over every 2 s window that meets this pass's crossings
      const all = [...spans, ...covers];
      const starts = all.flatMap(([a, z]) => [a, z - COVER_WINDOW]).filter(w => w >= covers[0][0] - COVER_WINDOW - 1e-9 && w <= covers[covers.length - 1][1] + 1e-9);
      if (starts.some(w => coveredIn(all, w, w + COVER_WINDOW) > COVER_PLAN + 1e-9)) return null;
    }
    return covers;
  };

  /** The best crossing through a word the glass may cross at tc, straight across the region, or null. */
  const crossingAt = (tc: number, run: { from: number; to: number }, cursor: number, last: Pass | undefined): Pass | null => {
    const here = liveBlocks(blocks, tc);
    if (!here.length) return null;
    const b = here[here.length - 1];
    const free = b.words.filter(w => tc >= w.on && !w.guard.some(([a, z]) => tc >= a && tc <= z));
    if (!free.length) return null;
    const glass = glassFor(b, o, short, hash(`${b.id}|${passes.length}`), words, measureLetter);
    const { hx, hy } = reachOf(glass);
    let best: { pass: Pass; score: number } | null = null;
    for (const target of [...new Set([free[0], free[Math.floor(free.length / 2)], free[free.length - 1]])]) {
      const cx = target.x + target.w / 2;
      const cy = target.y + target.h / 2;
      for (const deg of DIRS) {
        const dx = Math.cos((deg * Math.PI) / 180);
        const dy = Math.sin((deg * Math.PI) / 180);
        const back = outAlong(cx, cy, -dx, -dy, region, hx, hy);
        const ahead = outAlong(cx, cy, dx, dy, region, hx, hy);
        const t0 = tc - back / v;
        const t1 = tc + ahead / v;
        if (t0 < cursor - 1e-9 || t1 > run.to + 1e-9) continue;
        const x0 = cx - dx * back;
        const y0 = cy - dy * back;
        const covers = simulate(glass, x0, y0, dx, dy, v, t0, t1);
        if (!covers) continue;
        const cover = covers.reduce((s2, [a, z]) => s2 + z - a, 0);
        if (cover < MIN_COVER) continue;
        // aimed at about TARGET_COVER; a turn away from the last pass's way is liked
        const same = last ? dx * last.dx + dy * last.dy : 0;
        const score = Math.abs(cover - TARGET_COVER) + (same > 0.8 ? 0.2 : 0);
        if (!best || score < best.score - 1e-9) best = { pass: { index: passes.length, kind: 'cross', t0, t1, x0, y0, dx, dy, v, glass, block: b.index, covers }, score };
      }
    }
    return best?.pass ?? null;
  };

  let cursor = -Infinity;
  for (const run of runs) {
    cursor = Math.max(cursor, run.from);
    for (let tc = cursor; tc < run.to; tc += TRY_STEP) {
      const here = liveBlocks(blocks, tc);
      if (!here.length) continue;
      const b = here[here.length - 1];
      const seed = hash(`${b.id}|${passes.length}`);
      const glass = glassFor(b, o, short, seed, words, measureLetter);
      const { hx, hy } = reachOf(glass);
      const last = passes[passes.length - 1];
      let best: Pass | null = crossingAt(tc, run, cursor, last);
      // a drift: where no crossing has come for a while, the glass glides slowly through the empty part above or below
      // the words, from one side to the other
      if (!best && tc - cursor >= DRIFT_AFTER - 1e-9) {
        const slow = v * DRIFT;
        const span = region.width + 2 * hx + 2;
        const t0 = tc;
        const t1 = tc + span / slow;
        // only where no crossing could start before the drift would be over
        let soon = false;
        for (let ta = tc + TRY_STEP; ta <= t1 + PASS_GAP && !soon; ta += TRY_STEP) soon = !!crossingAt(ta, run, cursor, last);
        if (!soon && t1 <= run.to + 1e-9) {
          const near = blocks.filter(lb => lb.from < t1 && lb.to > t0);
          const top = Math.min(...near.map(lb => lb.box.y));
          const bottom = Math.max(...near.map(lb => lb.box.y + lb.box.h));
          const room = 0.3 * b.size;
          const bands = [
            { from: region.y + edge * 0.5, to: top, near: top - hy - room },
            { from: bottom, to: region.y + region.height - edge * 0.5, near: bottom + hy + room },
          ]
            .filter(bd => bd.to - bd.from >= 2 * hy)
            .sort((a, c) => c.to - c.from - (a.to - a.from));
          const way = last && last.dx > 0 ? -1 : 1;
          // close to the words where there is room, else in the middle of the empty part
          const ys = bands.flatMap(bd => [bd.near, (bd.from + bd.to) / 2].filter(y => y - hy >= bd.from - 1e-6 && y + hy <= bd.to + 1e-6));
          for (const y0 of ys) {
            const x0 = way > 0 ? region.x - hx - 1 : region.x + region.width + hx + 1;
            const covers = simulate(glass, x0, y0, way, 0, slow, t0, t1);
            if (!covers) continue;
            best = { index: passes.length, kind: 'drift', t0, t1, x0, y0, dx: way, dy: 0, v: slow, glass, block: b.index, covers };
            break;
          }
        }
      }
      if (best) {
        passes.push(best);
        spans.push(...best.covers);
        cursor = best.t1 + PASS_GAP;
        tc = cursor - TRY_STEP;
      }
    }
  }
  return passes;
};

// ---------------------------------------------------------------------------------------------------------------
// What shows at a moment

export type WordPose = { key: string; k: number; block: number; text: string; x: number; y: number; w: number; h: number; size: number; alpha: number };
export type GlassPose = { pass: number; cx: number; cy: number; glass: Glass };
export type Pose = { words: WordPose[]; glass: GlassPose | null };

/** How strongly a word of block b shows at t. */
export const wordAlpha = (b: Block, w: Word, t: number): number => {
  if (t < w.on - 1e-9 || t < b.from - 1e-9 || t >= b.to - 1e-9) return 0;
  const inn = Math.max(0.2, clamp((t - w.on) / FADE_IN));
  const out = b.fadeOut > 0 ? clamp((b.to - t) / b.fadeOut) : 1;
  return inn * out;
};

/** Where the glass is at t: the pass on screen and its middle, or null. */
export const glassAt = (p: StylePlan, t: number): GlassPose | null => {
  for (const ps of p.passes) {
    if (t < ps.t0 - 1e-9 || t > ps.t1 + 1e-9) continue;
    const d = ps.v * (t - ps.t0);
    return { pass: ps.index, cx: ps.x0 + ps.dx * d, cy: ps.y0 + ps.dy * d, glass: ps.glass };
  }
  return null;
};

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
  return { words, glass: glassAt(p, t) };
};

/** The words under the glass at t (their keys). */
export const coveredAt = (p: StylePlan, pose: Pose): Set<string> => {
  const out = new Set<string>();
  if (!pose.glass) return out;
  for (const w of pose.words) if (touches(pose.glass.glass, pose.glass.cx, pose.glass.cy, w)) out.add(w.key);
  return out;
};

/** What the style draws at song time t, in frame pixels: one box a word that shows; [] when none. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).words.map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, text: w.text }));

export type { Measure };
