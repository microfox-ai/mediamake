// word-shape's plan: the sung words are cut into short blocks, and each block is drawn twice over. Once as the reading
// place: the block itself in the waist of the shape (a band across the middle of the region), upright, still, at full
// strength and a readable size. And again as texture: small repeats of the block filling rows above and below the band,
// dimmer, whose widths and sideways offsets make a silhouette (an hourglass, a bulge, a wave, a ribbon, or full rows
// cut to a giant letter). The rows slide along and the silhouette breathes and sways, every motion pinned at the waist
// so the reading place never moves; at a line break the shape may cut to the next one, its rows growing out of the
// waist. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws `drawAt` for a frame.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, SHAPES, type Options } from './options.ts';

/** A block is whole (drawn, at full strength, still) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more never share a block. */
export const NEVER_JOIN = 0.5;
/** A word never shows more than this long before it is sung (it starts the next block instead). */
export const EARLY = 0.4;
/** The most words a block takes. */
export const MAX_WORDS = 4;
/** A block shorter than this is avoided a little; three blocks in a row span a second, so blocks (each a change of the unit) come at most 3 a second. */
export const MIN_UNIT = 0.34;
/** A gap shorter than this between two blocks is bridged: the first stays until the second (no off-and-on). */
const BRIDGE = 0.5;
/** Nothing stays longer than this after its line ends; a block with nothing after it stays at least DWELL. */
const AFTER_LINE = 1.8;
const DWELL = 1;
/** The margin before another part's next line, besides one frame: that part's first unit may start this early. */
export const PART_MARGIN = 0.2;
/** The longest the rows take to grow out of the waist when a shape comes in. */
export const GROW = 0.3;
/** A shape stays at least this long before it cuts to the next (at a line break). */
export const SHAPE_MIN = 1.2;
/** No repeat is drawn smaller than this part of the region's shorter side (unless a long word forces the block under it). */
export const FLOOR = 0.045;
/** The block in the waist is this many times the repeats' size (smaller only to fit the width). */
export const READ = 2.4;
/** The block takes at most this part of the inner width and of the inner height. */
const READ_WIDTH = 0.9;
const READ_HEIGHT = 0.42;
/** The block's size is at most this part of the inner height, so big repeats still leave rows for the shape. */
const READ_MAX = 0.12;
/** The most rows a block is cut onto. */
const READ_ROWS = 3;
/** Rows of the block sit this many sizes apart. */
const READ_PITCH = 1.06;
/** The hourglass's neck (its rows beside the block) is between these parts of the inner width. */
const NECK_MIN = 0.2;
const NECK_MAX = 0.32;
/** With this many rows a side or fewer, the shape breathes deeper, so a coarse silhouette still swells and pinches. */
const FEW_ROWS = 5;
/** Rows of repeats sit this many sizes apart. */
export const PITCH = 1.18;
/** Room between the block and the nearest rows of repeats, in repeat sizes. */
const BAND_GAP = 0.5;
/** The most rows of repeats (the pitch opens up beyond), and the most repeats a row draws. */
export const MAX_ROWS = 40;
export const MAX_REPEATS = 60;
/** Between two repeats in a row. */
export const SEP = '   ';
/** The breath's and the sway's periods, seconds, and the rows' slide, in repeat sizes a second (all at sway.speed 1). */
const BREATH = 2.6;
const SWAY = 3.4;
const SLIDE = 1.5;
/** The shapes `cycle` goes through, in order. */
export const CYCLE = ['hourglass', 'wave', 'bulge', 'ribbon'] as const;
export type Shape = 'hourglass' | 'bulge' | 'wave' | 'ribbon' | 'glyph';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    shape: SHAPES.includes(o.shape) ? o.shape : d.shape,
    rows: {
      size: o.rows.size >= FLOOR && o.rows.size <= 0.1 ? o.rows.size : d.rows.size,
      slant: o.rows.slant,
    },
    sway: { speed: o.sway.speed >= 0 && o.sway.speed <= 3 ? o.sway.speed : d.sway.speed },
    texture: o.texture >= 0.15 && o.texture <= 0.7 ? o.texture : d.texture,
    weight: o.weight >= 100 && o.weight <= 900 ? o.weight : d.weight,
    hold: o.hold >= 0 && o.hold <= AFTER_LINE ? o.hold : d.hold,
    font: o.font.trim() ? o.font : d.font,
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
    if (!line.text.trim()) continue;
    const timed = (line.words ?? []).filter(w => w.text.trim());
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

/** A row of the block in the waist, in frame pixels, with its words (a marked word is drawn in the hero colour). */
export type ReadRow = { text: string; x: number; y: number; w: number; size: number; words: { text: string; hero: boolean }[] };

/** A block as timed and laid out. */
export type Piece = {
  id: string;
  words: Word[];
  /** The block's text as drawn (capitals when `caps`). */
  text: string;
  from: number;
  to: number;
  /** The block's rows, still for its whole time. */
  read: ReadRow[];
  /** The block's size, and the repeats' size. */
  size: number;
  rep: number;
  /** The band the block keeps free of repeats: its top and bottom, frame pixels. */
  bandTop: number;
  bandBottom: number;
  /** The neck: the hourglass's narrowest rows, beside the block, as a part of the inner width (a third of the block's width). */
  neck: number;
  /** The shape it is drawn in (an index into the plan's segments). */
  segment: number;
};

/** A shape as it stays on screen: from when it comes in, what it is, and for `glyph` its letter. */
export type Segment = { from: number; shape: Shape; letter: string; grow: number };

export type StylePlan = {
  o: Options;
  region: Region;
  /** The inner region, frame pixels. */
  X0: number;
  Y0: number;
  W: number;
  H: number;
  pieces: Piece[];
  segments: Segment[];
  /** The measures the rows are laid out with (upright and italic). */
  measure: Measure;
  italic: Measure;
};

/** WHOLE in the video's frames: the least whole time a block is drawn for, as a count of frames (8 at 30 fps). */
export const wholeTime = (frame: number) => Math.ceil(WHOLE / frame - 1e-9) * frame;

/**
 * Which words share a block: the cut with the least cost, a line break the preferred boundary. A block never takes more
 * than MAX_WORDS words, a word sung NEVER_JOIN or more after the one before it, nor one sung more than EARLY after its
 * first. A block whole for under WHOLE costs a lot (more the shorter), one under MIN_UNIT a little (less than crossing a
 * line break, 30), and three blocks in a row that start and end within a second cost a lot, since each block is a change
 * of the unit and there are at most 3 in any second; four words cost a little and one word less, so a line splits into
 * even phrases. `endOf(i, j)` is when a block of words [i, j) stops. A shortest path over (word, the last two blocks'
 * lengths).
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
    if (j - i === 1) c += 0.2;
    return c;
  };
  // state at word i: the lengths of the last block (a) and the one before it (b), 0 for none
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
          // three blocks in a row: the first starts and the third ends at least a second apart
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

/**
 * The block's rows: its words cut onto 1 to READ_ROWS rows of one size, centred about the waist. Of all the cuts, the
 * one with the biggest size (fewer rows on a tie), never over `target`, as wide as READ_WIDTH of the inner width and as
 * tall as READ_HEIGHT of it at most.
 */
const layBlock = (words: { text: string; hero: boolean }[], W: number, H: number, target: number, measure: Measure) => {
  const unit = (text: string) => Math.max(1e-6, measure(text, 100) / 100);
  let best: { rows: { text: string; hero: boolean }[][]; size: number } | null = null;
  const tryRows = (rows: { text: string; hero: boolean }[][]) => {
    const widest = Math.max(...rows.map(r => unit(r.map(w => w.text).join(' '))));
    const tall = rows.length + (rows.length - 1) * (READ_PITCH - 1);
    const size = Math.min(target, (READ_WIDTH * W) / widest, (READ_HEIGHT * H) / tall);
    if (!best || size > best.size + 1e-6) best = { rows, size };
  };
  const cut = (from: number, rows: { text: string; hero: boolean }[][]) => {
    if (from === words.length) return tryRows(rows);
    if (rows.length === READ_ROWS) return;
    for (let to = from + 1; to <= words.length; to++) cut(to, [...rows, words.slice(from, to)]);
  };
  cut(0, []);
  return best as { rows: { text: string; hero: boolean }[][]; size: number } | null;
};

/**
 * The plan: the words cut into blocks, each laid out once in the waist, and the shapes over the song. A block shows from
 * its first word's start (never late) until the next block's start, or, with nothing after it, for its hold (at least
 * DWELL), never past AFTER_LINE after its line ends nor on the song's last frame, and in a score before another part's
 * next line (PART_MARGIN and a frame before it). A gap under BRIDGE to the next block is bridged. An option of the wrong
 * kind falls back to its default. `italic` measures the slanted rows (the upright measure when not given).
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, italic: Measure = measure): StylePlan => {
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
    const from = words[i].start;
    const lineEnd = Math.max(...ws.map(w => w.lineEnd));
    const nextStart = j < n ? words[j].start : Infinity;
    let to = Math.min(Math.max(lineEnd + o.hold, from + DWELL), lineEnd + AFTER_LINE);
    // a short gap to the next block is bridged; the next block always cuts this one
    if (nextStart - to < BRIDGE) to = nextStart;
    to = Math.min(to, nextStart);
    const other = otherAfter(Math.max(...ws.map(w => w.lineStart))) - PART_MARGIN - frame;
    if (Number.isFinite(other) && !(nextStart <= other + PART_MARGIN + frame - 1e-6)) to = Math.min(to, other);
    // never gone before it has been whole for WHOLE, nor before its last word is sung
    const least = Math.max(wholeTime(frame), ws[ws.length - 1].start - from + 2 * frame);
    return Math.min(Math.max(to, from + least), songEnd, nextStart);
  };

  const groups = groupWords(words, endOf);
  const show = (t: string) => (o.caps ? t.toUpperCase() : t);
  const raw: { ws: Word[]; from: number; to: number }[] = [];
  for (const [i, j] of groups) {
    const ws = words.slice(i, j);
    const from = ws[0].start;
    const to = endOf(i, j);
    // a block with no time (sung at the very moment of the next, or past the song's end) joins the one before it
    if (!(to - from > 1e-6)) {
      const last = raw.at(-1);
      if (last) last.ws.push(...ws);
      continue;
    }
    raw.push({ ws, from, to });
  }

  const target = o.rows.size * short;
  const floor = FLOOR * short;
  const mid = Y0 + H / 2;
  const pieces: Piece[] = [];
  const segments: Segment[] = [];
  for (const [k, r] of raw.entries()) {
    const shown = r.ws.map(w => ({ text: show(w.text), hero: w.hero }));
    const most = Math.max(target, Math.min(READ * target, READ_MAX * H));
    const laid = layBlock(shown, W, H, most, measure);
    const size = laid ? laid.size : most;
    // the repeats: the row size asked for, never under the floor, never bigger than the block
    const rep = Math.max(Math.min(target, size), Math.min(floor, size));
    const rowsOf = laid ? laid.rows : [];
    const tall = rowsOf.length ? size * (rowsOf.length + (rowsOf.length - 1) * (READ_PITCH - 1)) : 0;
    const top = mid - tall / 2;
    const read: ReadRow[] = rowsOf.map((ws, i) => {
      const text = ws.map(w => w.text).join(' ');
      const w = measure(text, size);
      return { text, x: X0 + (W - w) / 2, y: top + i * size * READ_PITCH, w, size, words: ws };
    });
    const widest = Math.max(0, ...read.map(x => x.w));
    // the shape: a new one at the start of a run, and at a line break once the shape has been up SHAPE_MIN
    const prev = pieces.at(-1);
    const starts = !prev || prev.to < r.from - 1e-6;
    const seg = segments.at(-1);
    let segment = segments.length - 1;
    if (starts || !seg || (r.ws[0].first && r.from - seg.from >= SHAPE_MIN - 1e-9)) {
      const index = segments.length;
      const shape: Shape = o.shape === 'cycle' ? CYCLE[index % CYCLE.length] : o.shape;
      const first = show(r.ws[0].text);
      const letter = [...first].find(ch => /[\p{L}\p{N}]/u.test(ch)) ?? [...first][0] ?? 'O';
      const time = r.to - r.from;
      segments.push({ from: r.from, shape, letter, grow: clamp(Math.min(GROW, time / 3), Math.min(2 * frame, time), GROW) });
      segment = index;
    }
    pieces.push({
      id: `${r.ws[0].lineId}-${k}`,
      words: r.ws,
      text: shown.map(w => w.text).join(' '),
      from: r.from,
      to: r.to,
      read,
      size,
      rep,
      bandTop: top - BAND_GAP * rep,
      bandBottom: top + tall + BAND_GAP * rep,
      neck: clamp(Math.min(NECK_MAX, Math.max(NECK_MIN, (0.35 * widest + 2 * rep) / W))),
      segment,
    });
  }
  return { o, region, X0, Y0, W, H, pieces, segments, measure, italic };
};

/**
 * A row's profile at a place u (-1 at the top of the inner region, 0 at the waist, 1 at the bottom) and song time t:
 * its half width and its centre's offset, both as parts of half the inner width, kept inside it. Every sway is
 * written as f(u) - f(0), so the waist never moves. The hourglass and the bulge take their widths from `v`, the row's
 * place on its side of the block (0 beside the block, 1 at the far end; |u| when not given), so their neck sits beside
 * the block and their ends reach the region's width or tip however big the band is; `few` (a side of FEW_ROWS rows or
 * fewer) makes them breathe deeper. The neck is the hourglass's narrowest row.
 */
export const profile = (shape: Shape, u: number, t: number, neck: number, speed: number, v = Math.abs(u), few = false): { hw: number; cx: number } => {
  const b = (2 * Math.PI * t * speed) / BREATH;
  const s = (2 * Math.PI * t * speed) / SWAY;
  const a = clamp(v);
  const swing = few ? 0.7 : 0.45;
  let hw = 1;
  let cx = 0;
  if (shape === 'hourglass') {
    // the neck pinches in as the curve swells out, and back
    const n = neck * (1 - (few ? 0.25 : 0.15) * Math.sin(b));
    hw = n + (1 - n) * a ** (1.5 + swing * Math.sin(b));
    cx = 0.06 * (Math.sin(Math.PI * u + s) - Math.sin(s));
  } else if (shape === 'bulge') {
    const tip = 0.2 + (few ? 0.08 : 0.05) * Math.sin(b);
    hw = 1 - (1 - tip) * a ** (1.3 + swing * Math.sin(b + 1));
    cx = 0.05 * (Math.sin(1.3 * Math.PI * u + s) - Math.sin(s));
  } else if (shape === 'wave') {
    hw = 0.4 + 0.06 * Math.sin(b);
    cx = 0.45 * (Math.sin(1.6 * Math.PI * u + s) - Math.sin(s));
  } else if (shape === 'ribbon') {
    hw = 0.28 + 0.03 * Math.sin(b);
    cx = 0.4 * (Math.sin(0.9 * Math.PI * u + s) - Math.sin(s));
  }
  hw = clamp(hw);
  return { hw, cx: clamp(cx, -(1 - hw), 1 - hw) };
};

/** A row of repeats as drawn: where it is, the span it shows, where its first repeat starts, and how many it draws. */
export type RowDrawn = { y: number; size: number; x0: number; x1: number; start: number; unit: number; textW: number; count: number; italic: boolean; alpha: number; slot: number };
/** The giant letter the rows are cut to (`glyph`): its centre, baseline and size, frame pixels. */
export type Glyph = { letter: string; x: number; baseline: number; size: number };
export type Drawn = { piece: Piece; segment: Segment; rows: RowDrawn[]; glyph: Glyph | null };

/** The block that shows at song time t (one at a time: each is cut by the next), or none. */
export const pieceAt = (p: StylePlan, t: number): Piece | undefined => p.pieces.find(q => t >= q.from && t < q.to);

/** The rows of repeats' resting places for a block: outward from its band, up and down, as many as fit (at most MAX_ROWS). */
export const slotsOf = (p: StylePlan, q: Piece): { y: number; up: boolean }[] => {
  const above = q.bandTop - p.Y0;
  const below = p.Y0 + p.H - q.bandBottom;
  const fit = (room: number, pitch: number) => (room >= q.rep ? Math.floor((room - q.rep) / pitch + 1e-9) + 1 : 0);
  let pitch = q.rep * PITCH;
  // the pitch opens up when the region holds more rows than MAX_ROWS
  while (fit(above, pitch) + fit(below, pitch) > MAX_ROWS) pitch *= 1.05;
  const out: { y: number; up: boolean }[] = [];
  for (let k = 0; k < fit(above, pitch); k++) out.push({ y: q.bandTop - q.rep - k * pitch, up: true });
  for (let k = 0; k < fit(below, pitch); k++) out.push({ y: q.bandBottom + k * pitch, up: false });
  return out.sort((a, b) => a.y - b.y);
};

/**
 * What the style draws at song time t: the block on screen, its shape, and the rows of repeats as they are at t
 * (grown, breathing, swaying, sliding); null when nothing shows.
 */
export const drawAt = (p: StylePlan, t: number): Drawn | null => {
  const piece = pieceAt(p, t);
  if (!piece || !piece.read.length) return null;
  const { o, X0, W, Y0, H } = p;
  const segment = p.segments[piece.segment];
  const mid = Y0 + H / 2;
  const speed = o.sway.speed;
  const k = segment.grow > 0 ? clamp((t - segment.from) / segment.grow) : 1;
  const text = piece.text;
  const rows: RowDrawn[] = [];
  const slots = slotsOf(p, piece);
  const ups = slots.filter(x => x.up).length;
  const downs = slots.length - ups;
  slots.forEach((slot, i) => {
    const u = clamp((slot.y + piece.rep / 2 - mid) / (H / 2), -1, 1);
    // its place on its side of the block: 0 beside the block, 1 at the far end
    const side = slot.up ? ups : downs;
    const nth = slot.up ? ups - 1 - i : i - ups;
    const v = side > 1 ? nth / (side - 1) : 1;
    // the shape grows out of the waist: the rows near it first, each sliding open sideways from the middle to its span
    const g = ease(clamp((k - 0.45 * Math.abs(u)) / 0.55));
    if (g <= 1e-3) return;
    const target = profile(segment.shape, u, t, piece.neck, speed, v, side <= FEW_ROWS);
    const hw = target.hw * g;
    const cx = target.cx * g;
    const y = slot.y;
    const x0 = X0 + (W / 2) * (1 + cx - hw);
    const x1 = X0 + (W / 2) * (1 + cx + hw);
    if (x1 - x0 < 0.5) return;
    const italic = o.rows.slant && i % 2 === 1;
    const measure = italic ? p.italic : p.measure;
    const textW = measure(text, piece.rep);
    const unit = Math.max(1e-3, measure(text + SEP, piece.rep));
    // alternate rows slide the other way
    const offset = (i % 2 ? 1 : -1) * SLIDE * piece.rep * speed * t;
    const phase = ((offset % unit) + unit) % unit;
    const start = x0 - phase;
    const count = Math.min(MAX_REPEATS, Math.ceil((x1 - start) / unit));
    rows.push({ y, size: piece.rep, x0, x1: Math.min(x1, start + count * unit), start, unit, textW, count, italic, alpha: o.texture * clamp(g * 1.5), slot: i });
  });
  const glyph: Glyph | null =
    segment.shape === 'glyph' ? { letter: segment.letter, x: X0 + W / 2, baseline: Y0 + H * 0.5 + 0.36 * H * 1.12, size: H * 1.12 } : null;
  return { piece, segment, rows, glyph };
};

/** A row's repeats as boxes: each repeat of the block, cut to the row's span (only the part that shows). */
export const repeatBoxes = (row: RowDrawn, text: string): TextBox[] => {
  const out: TextBox[] = [];
  for (let k = 0; k < row.count; k++) {
    const a = Math.max(row.start + k * row.unit, row.x0);
    const b = Math.min(row.start + k * row.unit + row.textW, row.x1);
    if (b - a > 0.5) out.push({ x: a, y: row.y, w: b - a, h: row.size, text });
  }
  return out;
};

/** What the style draws at song time t, in frame pixels: the block's rows, then every repeat that shows; [] when nothing does. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const d = drawAt(p, t);
  if (!d) return [];
  return [...d.piece.read.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.size, text: r.text })), ...d.rows.flatMap(r => repeatBoxes(r, d.piece.text))];
};

export type { Manifest };
