// word-wall's plan: walls of rows, one wall for each sung word (or each line), worked out once from the lines. Pure,
// with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// A wall fills the region with rows of equal height. Some rows are the words to read: the line so far, stacked, the
// sung word in its own colour, solid and still. Every other row is decoration: the sung word repeated edge to edge,
// dim or outlined, scrolling sideways (a strip longer than the region, moved by time modulo one copy's width, so it
// never leaves the region), cut along a slice, or flipped as a mirror. Only the rows to read have boxes.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, DIRECTIONS, ECHOES, PER, type Options } from './options.ts';

/** A row to read: its text laid out in frame pixels (x, y the top left of its em box; w its width, slant included). */
export type ReadRow = {
  key: string;
  /** The line's words it holds, first and last (by index). */
  words: [number, number];
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
  /** The sung word (or words) of this wall: drawn in the hero colour. */
  hero: boolean;
  /** Where this row stood in the wall before (it slides from there as the wall re-forms); null for a new row. */
  fromY: number | null;
  /** A new row is revealed by a wipe from this side. */
  wipe: -1 | 1;
  /** The wall's row it sits in (-1 for the word on top). */
  slot: number;
  /** Every word of it stood in the wall before (in this row or another): it is whole from the start, never wiped in again. */
  stood: boolean;
};
/** A row of decoration: copies of `text` side by side every `period` px (a strip), or one flipped copy (a mirror). */
export type EchoRow = {
  kind: 'strip' | 'mirror';
  text: string;
  y: number;
  size: number;
  /** A mirror's left edge; a strip's copies start from its scroll position (stripLeft). */
  x: number;
  /** One copy and the gap after it, px. */
  period: number;
  /** How many copies a strip draws to cover the region whatever its scroll position. */
  copies: number;
  /** Scroll speed, px a second; the sign is the direction. */
  speed: number;
  phase: number;
  look: 'dim' | 'outline' | 'solid';
  /** Only the top or the bottom half shows: the row is cut along a slice. */
  cut: 'none' | 'top' | 'bottom';
  /** Slant of the letters, degrees. */
  slant: number;
  /** It lies behind a word on top: drawn fainter, so the word reads over it. */
  behind: boolean;
  /** The side it slides in from. */
  side: -1 | 1;
};
export type Wall = {
  id: string;
  lineId: string;
  from: number;
  to: number;
  /** When the wall starts to leave (it slices away, or fades); Infinity when the next wall overwrites it. */
  exitAt: number;
  exitDur: number;
  /** Seconds the repeat rows take to slide in. */
  enter: number;
  /** Seconds the rows to read that stood in the wall before take to move to their new place (0 when none moves). */
  move: number;
  /** Seconds a new row to read (the sung word) takes to wipe in, from the wall's start. */
  wipe: number;
  read: ReadRow[];
  echoes: EchoRow[];
  /** Slant of the rows to read, degrees. */
  slant: number;
};
export type StylePlan = { walls: Wall[]; box: { x: number; y: number; width: number; height: number }; slice: boolean; blur: boolean; onTop: boolean };

/** Rows sit this many times their size apart: capitals packed tight, as a wall. */
const PITCH = 0.9;
/** The gap after each copy in a strip, in sizes. */
const GAP = 0.35;
/** Seconds a line's last word takes to land, for when its last wall may begin to leave. */
const LAND = 0.35;
/** Seconds a new row to read takes to wipe in. */
const WIPE = 0.1;
/** Nothing of a line is left this many seconds after it ends. */
const TAIL = 1.9;

/** The longest hold that still lengthens the dwell: past it the line's end cuts it off (TAIL less the exit). */
export const HOLD_MAX = 1.5;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const oneOf = <T extends string>(value: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(value) ? (value as T) : fallback);
const within = (v: number, lo: number, hi: number, fallback: number) => (v >= lo && v <= hi ? v : fallback);

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  o.size = within(o.size, 20, 800, DEFAULTS.size);
  o.weight = within(o.weight, 100, 900, DEFAULTS.weight);
  o.rows = Math.round(within(o.rows, 3, 12, DEFAULTS.rows));
  o.per = oneOf(o.per, PER, 'word');
  o.echo = oneOf(o.echo, ECHOES, 'mix');
  o.direction = oneOf(o.direction, DIRECTIONS, 'alternate');
  o.shortest = within(o.shortest, 0.1, 3, DEFAULTS.shortest);
  o.speed = within(o.speed, 0, 10, DEFAULTS.speed);
  o.slant = within(o.slant, -30, 30, DEFAULTS.slant);
  o.hold = within(o.hold, 0, HOLD_MAX, DEFAULTS.hold);
  o.exit = { slice: o.exit.slice, seconds: within(o.exit.seconds, 0, 2, DEFAULTS.exit.seconds) };
  if (!o.heroColour.trim()) o.heroColour = DEFAULTS.heroColour;
  if (!o.font.trim()) o.font = DEFAULTS.font;
  return o;
};

/** The largest row size for a region: the option's size for a region 960 wide or more, smaller for a narrower one. */
const maxSizeOf = (region: Region, o: Options) => o.size * Math.min(1, region.width / 960);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(maxSizeOf(region, o) * 0.12, region.width / 10, region.height / 10);

/** Seconds a line of n words stays whole and still once all of it is sung: about 1 s for a word or two, 0.3 s + 0.12 s a word for more. */
export const dwellOf = (words: number, hold: number) => Math.max(hold, words <= 2 ? 1 : 0.3 + 0.12 * words);

type Word = { text: string; start: number };

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
export const wordsOf = (line: LyricLine): Word[] => {
  const own = (line.words ?? []).filter(w => w.text.trim());
  if (own.length && bare(own.map(w => w.text).join('')) === bare(line.text)) return own.map(w => ({ text: w.text.trim(), start: w.start }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step }));
};

/**
 * The walls of a line: one a sung word, words sung closer together than `shortest` sharing one (a fast chant re-forms
 * per two words or more, never as a strobe); one for the whole line with `per: 'line'`. Each is [first, last] word.
 */
export const unitsOf = (words: Word[], o: Options): [number, number][] => {
  if (!words.length) return [];
  if (o.per === 'line') return [[0, words.length - 1]];
  const units: [number, number][] = [];
  let i = 0;
  while (i < words.length) {
    let j = i;
    while (j + 1 < words.length && words[j + 1].start - words[i].start < o.shortest) j++;
    units.push([i, j]);
    i = j + 1;
  }
  return units;
};

/** The words in rows no wider than `width` at `size`, each row as full as it can be: [first, last] word of each. */
const wrap = (texts: string[], from: number, to: number, width: number, size: number, measure: Measure): [number, number][] => {
  const rows: [number, number][] = [];
  for (let i = from; i <= to; i++) {
    const last = rows[rows.length - 1];
    if (last && measure(texts.slice(last[0], i + 1).join(' '), size) <= width) last[1] = i;
    else rows.push([i, i]);
  }
  return rows;
};

type Ctx = { o: Options; box: StylePlan['box']; s0: number; measure: Measure; slantK: number };

/** A row's size: `size`, or smaller so the text (slant included) fits the box's width. */
const fitted = (ctx: Ctx, text: string, size: number) => {
  const w1 = ctx.measure(text, 1) + ctx.slantK;
  return Math.max(1, Math.min(size, (ctx.box.width * 0.96) / Math.max(1e-6, w1)));
};

/** The rows to read in one wall, top to bottom, with their sizes; the caller places them. */
const readTexts = (ctx: Ctx, texts: string[], unit: [number, number], cap: number, lineId: string) => {
  const { o, s0, box, measure } = ctx;
  const join = (r: [number, number]) => texts.slice(r[0], r[1] + 1).join(' ');
  const width = box.width * 0.96 - ctx.slantK * s0;
  if (o.onTop) {
    // the sung word (or the line) big, over the wall: wrapped, and smaller until it fits a little over half the box
    let size = s0 * 1.6;
    const rowsAt = (s: number) => wrap(texts, unit[0], unit[1], box.width * 0.96 - ctx.slantK * s, s, measure);
    let rows = rowsAt(size);
    const widest = () => Math.max(...rows.map(r => measure(join(r), size) + ctx.slantK * size));
    while ((rows.length * size * PITCH > box.height * 0.6 || widest() > box.width * 0.96) && size > 2) {
      size *= 0.92;
      rows = rowsAt(size);
    }
    return rows.map(r => ({ key: `${lineId}:${r[0]}-${r[1]}`, words: r, text: join(r), size: fitted(ctx, join(r), size), hero: true }));
  }
  if (o.per === 'line') {
    let size = s0;
    let rows = wrap(texts, unit[0], unit[1], width, size, measure);
    while (rows.length > cap && size > 2) {
      size *= 0.92;
      rows = wrap(texts, unit[0], unit[1], box.width * 0.96 - ctx.slantK * size, size, measure);
    }
    return rows.map(r => ({ key: `${lineId}:${r[0]}-${r[1]}`, words: r, text: join(r), size: fitted(ctx, join(r), size), hero: false }));
  }
  // the line so far: the words before this wall's own, wrapped, the last rows of them that fit, then the sung word(s)
  const before = unit[0] > 0 ? wrap(texts, 0, unit[0] - 1, width, s0, measure).slice(-(cap - 1)) : [];
  const shown = cap > 1 ? before : [];
  return [
    ...shown.map(r => ({ key: `${lineId}:${r[0]}-${r[1]}`, words: r, text: join(r), size: fitted(ctx, join(r), s0), hero: false })),
    { key: `${lineId}:${unit[0]}-${unit[1]}`, words: unit, text: join(unit), size: fitted(ctx, join(unit), s0), hero: true },
  ];
};

/** One wall: which rows are to read and where, and the repeat rows around them. */
const wallOf = (ctx: Ctx, texts: string[], unit: [number, number], index: number, line: LyricLine, prev: ReadRow[] | null): { read: ReadRow[]; echoes: EchoRow[] } => {
  const { o, box, s0, measure } = ctx;
  const R = o.rows;
  const rand = rng(hash(`${line.text}|${index}|${line.id}`));
  const cap = R >= 4 ? R - 2 : R - 1;
  const reads = readTexts(ctx, texts, unit, cap, line.id);
  const echoText = texts.slice(unit[0], unit[1] + 1).join(' ');
  // which slots hold the rows to read: a run of them, with repeats above and below where there is room; it moves from
  // wall to wall (seeded by the text), so the wall reshapes as it re-forms
  const k = o.onTop ? 0 : reads.length;
  const lows = Array.from({ length: R - k + 1 }, (_, b) => b);
  const roomy = lows.filter(b => b >= 1 && b + k <= R - 1);
  const pool = roomy.length ? roomy : lows;
  const centre = (R - k) / 2;
  // rows that stood in the wall before keep their row when they can (the stack grows down); else the block moves
  const startsRow = (r: { words: [number, number] }) => prev?.find(q => q.words[0] === r.words[0]);
  const kept = o.onTop || !prev ? -1 : reads.findIndex(r => startsRow(r));
  const stay = kept >= 0 ? startsRow(reads[kept])!.slot - kept : -1;
  const b =
    o.per === 'line'
      ? Math.floor(centre)
      : stay >= 0 && stay <= R - k
        ? stay
        : pool.sort((p, q) => Math.abs(p - centre) - Math.abs(q - centre))[Math.min(pool.length - 1, Math.floor(rand() * Math.min(3, pool.length)))];
  const isRead = (slot: number) => slot >= b && slot < b + k;
  // slot weights: 1 each, or smaller away from the rows to read (a ladder)
  const dist = (slot: number) => (o.onTop ? Math.abs(slot - (R - 1) / 2) : isRead(slot) ? 0 : slot < b ? b - slot : slot - (b + k - 1));
  const weight = (slot: number) => (o.ladder ? Math.pow(0.78, dist(slot)) : 1);
  const weights = Array.from({ length: R }, (_, i) => weight(i));
  const unitH = Math.min(s0, box.height / (weights.reduce((a, c) => a + c, 0) * PITCH));
  const total = weights.reduce((a, c) => a + c * unitH * PITCH, 0);
  let top = box.y + (box.height - total) / 2;
  const slots = weights.map(w => {
    const h = w * unitH * PITCH;
    const s = { top, h, size: w * unitH };
    top += h;
    return s;
  });
  const read: ReadRow[] = [];
  const place = (r: { key: string; words: [number, number]; text: string; size: number; hero: boolean }, cy: number, slot: number) => {
    // a little under its row, so tall capitals in a tight wall never touch the row above
    const size = Math.min(r.size, o.onTop ? r.size : unitH * 0.94);
    const w = measure(r.text, size) + ctx.slantK * size;
    const y = cy - size / 2;
    // a row rewrapped from rows of the wall before slides from where its first word stood, and is whole at once
    const holding = (i: number) => prev?.find(q => q.words[0] <= i && i <= q.words[1]);
    const before = holding(r.words[0]);
    let stood = !!prev;
    for (let i = r.words[0]; i <= r.words[1] && stood; i++) stood = !!holding(i);
    read.push({ key: r.key, words: r.words, text: r.text, x: box.x + (box.width - w) / 2, y, w, size, hero: r.hero, fromY: before && Math.abs(before.y - y) > 0.5 ? before.y : null, wipe: rand() < 0.5 ? -1 : 1, slot, stood });
  };
  if (o.onTop) {
    const tall = reads.reduce((a, r) => a + r.size * PITCH, 0);
    let y = box.y + (box.height - tall) / 2;
    for (const r of reads) {
      place(r, y + (r.size * PITCH) / 2, -1);
      y += r.size * PITCH;
    }
  } else reads.forEach((r, i) => place(r, slots[b + i].top + slots[b + i].h / 2, b + i));
  const echoes: EchoRow[] = [];
  const hero = read[read.length - 1];
  slots.forEach((slot, i) => {
    if (isRead(i)) return;
    const size = slot.size;
    const look: EchoRow['look'] = o.echo === 'mix' ? (i % 2 ? 'outline' : 'dim') : (o.echo as EchoRow['look']);
    const slant = o.alternateSlant ? (i % 2 ? o.slant || 12 : 0) : o.slant;
    const side: -1 | 1 = i % 2 ? 1 : -1;
    const cy = slot.top + slot.h / 2;
    // the row right under the rows to read is a flipped copy of the sung word, set where it stands
    if (o.mirror && !o.onTop && hero && i === b + k) {
      const s = Math.min(hero.size, size);
      const w = measure(hero.text, s);
      echoes.push({ kind: 'mirror', text: hero.text, y: cy - s / 2, size: s, x: box.x + (box.width - w) / 2, period: w, copies: 1, speed: 0, phase: 0, look, cut: 'none', slant: o.slant, behind: false, side });
      return;
    }
    const period = measure(echoText, size) + GAP * size + Math.abs(Math.tan((slant * Math.PI) / 180)) * size;
    const dir = o.direction === 'left' ? -1 : o.direction === 'right' ? 1 : o.direction === 'mixed' ? (rand() < 0.5 ? -1 : 1) : i % 2 ? 1 : -1;
    const speed = dir * o.speed * size * (0.85 + 0.3 * rand());
    const cutRoll = rand();
    const cut: EchoRow['cut'] = o.slices && cutRoll < 0.3 ? (cutRoll < 0.15 ? 'top' : 'bottom') : 'none';
    echoes.push({
      kind: 'strip',
      text: echoText,
      y: cy - size / 2,
      size,
      x: box.x,
      period,
      copies: Math.min(60, Math.ceil(box.width / Math.max(1, period)) + 2),
      speed,
      phase: rand() * period,
      look,
      cut,
      slant,
      behind: false,
      side,
    });
  });
  // under a word on top, the rows it covers stand back
  for (const e of echoes) e.behind = o.onTop && read.some(r => e.y < r.y + r.size && e.y + e.size > r.y);
  return { read, echoes };
};

/**
 * Every wall of every line, in time order. A wall stands from its first word until the next wall (of this line or
 * the next) overwrites it. A line's last wall stays whole and still for its dwell once the line is sung (dwellOf,
 * never less than `hold`), then slices away (or fades) over `exit.seconds`; nothing of a line is left TAIL seconds
 * after it ends, nor on the song's last frame. A line starting before the one before it has finished cuts it there.
 * A line with no text is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const maxSize = maxSizeOf(region, o);
  const s0 = Math.min(maxSize, box.height / (o.rows * PITCH));
  // the extra width slanted letters take, per px of size
  const slantK = Math.abs(Math.tan((o.slant * Math.PI) / 180));
  const ctx: Ctx = { o, box, s0, measure, slantK };
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const perLine = shown.map(line => {
    const words = wordsOf(line);
    const texts = words.map(w => (o.caps ? w.text.toUpperCase() : w.text));
    const units = unitsOf(words, o);
    let prev: ReadRow[] | null = null;
    return units.map((unit, j): Wall => {
      const from = Math.max(0, o.per === 'line' ? line.start : j === 0 ? Math.min(line.start, words[unit[0]].start) : words[unit[0]].start);
      const { read, echoes } = wallOf(ctx, texts, unit, j, line, prev);
      prev = read;
      const last = j === units.length - 1;
      let to = Infinity;
      let exitAt = Infinity;
      if (last) {
        const held = Math.max(line.end, from + LAND, words[unit[1]].start + LAND) + dwellOf(words.length, o.hold);
        to = Math.min(held + o.exit.seconds, Math.max(line.end, from + LAND) + TAIL);
        exitAt = to - o.exit.seconds;
      }
      return { id: `${line.id}:${j}`, lineId: line.id, from, to, exitAt, exitDur: o.exit.seconds, enter: 0, move: 0, wipe: 0, read, echoes, slant: o.slant };
    });
  });
  // a line's walls are cut where the next line's first wall begins; each wall ends where the next begins
  const walls: Wall[] = [];
  perLine.forEach((own, i) => {
    const nextFrom = perLine.slice(i + 1).find(w => w.length)?.[0].from ?? Infinity;
    const kept = own.filter((w, j) => j === 0 || w.from < nextFrom - 0.05);
    kept.forEach((w, j) => {
      const next = j + 1 < kept.length ? kept[j + 1].from : nextFrom;
      const to = Math.min(w.to, next, songEnd);
      // overwritten by the next wall before its own exit was over: it has no exit of its own
      const exitAt = to < w.exitAt + w.exitDur ? (to === songEnd && w.to > songEnd ? Math.max(w.from, to - w.exitDur) : Infinity) : w.exitAt;
      walls.push({ ...w, to, exitAt });
    });
  });
  const out = walls
    .map(w => ({ ...w, from: Math.max(w.from, 0) }))
    .filter(w => w.to > w.from)
    .map(w => {
      const span = w.to - w.from;
      const move = w.read.some(r => r.fromY !== null) ? Math.min(0.14, 0.3 * span) : 0;
      return { ...w, enter: Math.min(0.28, 0.5 * span), move, wipe: Math.min(WIPE, 0.25 * span) };
    });
  return { walls: out, box, slice: o.exit.slice, blur: o.blur, onTop: o.onTop };
};

/** The wall that stands at song time t, if any. */
export const wallAt = (p: StylePlan, t: number): Wall | undefined => p.walls.find(w => t >= w.from && t < w.to);

/** How far the wall has left at t, 0 (whole) to 1 (gone). */
export const leaving = (w: Wall, t: number) => (Number.isFinite(w.exitAt) ? (w.exitDur > 0 ? clamp((t - w.exitAt) / w.exitDur) : t >= w.exitAt ? 1 : 0) : 0);

/** How far the wall has come in at t, 0 to 1 (eased). */
export const arrived = (w: Wall, t: number) => (w.enter > 0 ? ease((t - w.from) / w.enter) : 1);

/**
 * A row to read as it stands at t: its top (sliding from where it stood in the wall before) and how much of it is
 * wiped in. A row whose words stood in the wall before is whole; a new one (the sung word) wipes in from the wall's
 * start, while the others move, so it is whole WIPE seconds after it is sung.
 */
export const readPose = (w: Wall, r: ReadRow, t: number) => {
  const moved = w.move > 0 ? ease((t - w.from) / w.move) : 1;
  const shown = r.stood ? 1 : w.wipe > 0 ? clamp((t - w.from) / w.wipe) : 1;
  return { y: r.fromY === null ? r.y : r.fromY + (r.y - r.fromY) * moved, shown };
};

/** Where a strip's first copy starts at song time t: its scroll position, wrapped so the copies always cover the box. */
export const stripLeft = (e: EchoRow, t: number) => {
  const shift = (((e.phase + e.speed * t) % e.period) + e.period) % e.period;
  return e.x - e.period + shift;
};

/**
 * What the style draws at song time t, in frame pixels: one box a row to read (the line so far, the sung word), the
 * upright box round its text as it stands then; a row slicing away has the band that is left of it. The repeat rows
 * are decoration and have no box. [] when no wall stands.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const w = wallAt(p, t);
  if (!w) return [];
  const gone = leaving(w, t);
  if (gone >= 1) return [];
  return w.read.flatMap(r => {
    const { y, shown } = readPose(w, r, t);
    if (shown <= 0) return [];
    if (!p.slice) return [{ x: r.x, y, w: r.w, h: r.size, text: r.text }];
    const h = r.size * (1 - gone);
    return h > 0 ? [{ x: r.x, y: y + (r.size - h) / 2, w: r.w, h, text: r.text }] : [];
  });
};

/** The walls a line is given (by its id), in order. */
export const wallsOf = (p: StylePlan, lineId: string) => p.walls.filter(w => w.lineId === lineId);
