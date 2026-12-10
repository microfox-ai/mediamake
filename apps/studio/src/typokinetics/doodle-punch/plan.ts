// doodle-punch's plan: which word shows when and where, and the doodles round it, worked out once from the lines.
// Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx draws it for the current frame. The
// doodles' shapes and their wobble are doodles.ts.
//
// One heavy word at a time (two or three short ones together when a word would be up for under a quarter of a
// second). Each lands on a hard cut with a quick pop (on a beat when one is near), is held until the next word lands,
// and gets two to four hand-drawn doodles round it that draw on as it lands and wobble while it holds. A hero word is
// red with a ring drawn round it. Where one line hands over to the next a scribble streak sweeps across.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import type { Hit, Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { arrowStrokes, boundsOf, FILLED, ringStroke, SHAPE, strokesIn, type Box, type Kind, type Pt, type Stroke } from './doodles.ts';
import { DEFAULTS, DOODLE_SETS, LAYOUTS, type DoodleSet, type Layout, type Options } from './options.ts';

/** A word of a unit, placed about the unit's centre (px; `dy` is the top of its text box, which is `size` tall). */
export type PlacedWord = {
  text: string;
  dx: number;
  dy: number;
  w: number;
  hero: boolean;
};
/** How a doodle arrives: drawn on with a pen, drawn on while it grows (bloom), or floated in from outside (a sticker). */
export type Motion = 'draw' | 'bloom' | 'float';
export type Doodle = {
  kind: Kind;
  /** Where it sits, frame px, at rest. */
  box: Box;
  strokes: Stroke[];
  /** A filled sticker shape (closed, solid) instead of a pen line. */
  filled: boolean;
  /** The pen's width, px. */
  width: number;
  /** -1 for the doodle colour, else which pastel. */
  tone: number;
  /** When it starts to arrive (song s) and how long it takes. */
  start: number;
  time: number;
  motion: Motion;
  seed: number;
  /** The way out from the word (a unit vector): a sticker floats in along it. */
  out: Pt;
  /** Degrees a sticker is turned at rest. */
  tilt: number;
};
export type Unit = {
  id: string;
  lineId: string;
  words: PlacedWord[];
  size: number;
  /** The unit's centre at rest, frame px, and the degrees it is turned. */
  cx: number;
  cy: number;
  angle: number;
  from: number;
  to: number;
  /** It leaves on its own (no word takes its place): its doodles are rubbed out over its last moments. */
  leaves: boolean;
  doodles: Doodle[];
  /** How far the sticker drift moves it, end to end (px; 0 with drift off). */
  drift: Pt;
};
/** A scribble streak across the region at a handover between lines. */
export type Streak = {
  strokes: Stroke[];
  widths: number[];
  from: number;
  to: number;
};
export type Resolved = Omit<Options, 'layout' | 'doodles'> & {
  layout: Layout;
  doodles: DoodleSet;
};
export type StylePlan = {
  units: Unit[];
  streaks: Streak[];
  o: Resolved;
  fps: number;
};

/** A word lands this much bigger and settles to its size over SNAP seconds (2 to 3 frames). */
export const POP = 1.12;
export const SNAP = 0.08;
/** A word that would be up for less than this joins its neighbour. */
const MIN_UP = 0.25;
/** A word may land on a beat this close to its time. */
const BEAT_NEAR = 0.08;
/** Rows of a unit's words sit this many times the size apart. */
const PITCH = 1.0;
const HERO_PITCH = 1.4;
/** The most a hero's ring grows against its ellipse (its wobble and its overshoot). */
const RING_MAX = 1.1;
/** The smallest a hero's ring gets against its ellipse (its wobble), so the ellipse is made this much bigger. */
const RING_MIN = 0.985;
/** The diagonal layout turns its words this many degrees. */
const DIAGONAL_DEG = -7;
/** A unit's doodles start this far apart. */
const STAGGER = 0.04;
/** A streak sweeps for this long, starting this long before the new word lands. */
const STREAK_LEAD = 0.06;
/** Seconds a unit of `n` words stays whole once it has landed, so it can be read. */
const readTime = (n: number) => 0.3 + 0.12 * n;
/** The time a unit of `n` big punched words aims to be up for when the song allows: they read fast. */
export const READ_TARGET = (n: number) => 0.25 + 0.1 * n;

/** The style's own hero red, and the stickers' pastels. */
export const HERO_RED = '#ff2d2d';
export const PASTELS = ['#ff8fcf', '#b7a0ff', '#8fe3b4', '#8ccaff', '#ffe07a'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);

/** The options as plan and the scene use them: a wrong kind, an unknown choice or a number out of range gives the default. */
export const resolve = (given: unknown): Resolved => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 24, 600, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    case: pick(o.case, ['upper', 'as written'], 'upper'),
    layout: pick(o.layout, LAYOUTS, 'centred'),
    doodles: pick(o.doodles, DOODLE_SETS, 'punch'),
    count: Math.round(within(o.count, 2, 4, DEFAULTS.count)),
    draw: within(o.draw, 0.05, 1.5, DEFAULTS.draw),
    boil: {
      every: Math.round(within(o.boil.every, 1, 12, DEFAULTS.boil.every)),
      strength: within(o.boil.strength, 0, 4, DEFAULTS.boil.strength),
    },
    hold: within(o.hold, 0, 1.5, DEFAULTS.hold),
  };
};

/** The colours drawn: the words, the hero words and the doodles (the options, else the video's, else the style's own). */
export const coloursOf = (o: Pick<Options, 'colour' | 'hero' | 'doodleColour' | 'doodles'>, colours?: { word?: string; hero?: string }) => {
  const word = o.colour || colours?.word || '#ffffff';
  return {
    word,
    hero: o.hero || colours?.hero || HERO_RED,
    doodle: o.doodleColour || (o.doodles === 'bloom' ? word : '#ffffff'),
  };
};

/** The words' size in this region: `size` is for a region 960 wide and 1080 tall, and the type scales with the region. */
export const baseSizeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.max(6, o.size * Math.min(region.width / 960, region.height / 1080));

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(baseSizeOf(region, o) * 0.3, region.width / 6, region.height / 6);

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

type Word = { text: string; start: number; hero: boolean };

/** The line's words with their times (its own when they spell it, else spread evenly over it) and its hero marks; a line marked all over has none. */
const wordsOf = (line: LyricLine, upper: boolean): Word[] => {
  const raw = line.text.split(/\s+/).filter(Boolean);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const marked = new Set<string>();
  if (typeof html === 'string')
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (norm(w)) marked.add(norm(w));
  const heroes = raw.map(w => marked.has(norm(w)));
  const all = heroes.length > 0 && heroes.every(Boolean);
  const own = (line.words ?? []).filter(w => w.text.trim());
  const usable = own.length === raw.length && own.every(w => Number.isFinite(w.start));
  const step = (Math.max(line.end, line.start) - line.start) / Math.max(1, raw.length);
  let at = -Infinity;
  return raw.map((text, i) => {
    at = Math.max(at, usable ? own[i].start : line.start + i * step);
    return {
      text: upper ? text.toLocaleUpperCase() : text,
      start: at,
      hero: !all && heroes[i],
    };
  });
};

/** The song's beats, in order. */
const beatsOf = (manifest: Manifest): number[] =>
  (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(t => Number.isFinite(t))
    .sort((a, b) => a - b);

/** When a word lands: on the beat nearest its time when one is within BEAT_NEAR (and beats are on), else on its time. */
export const snapOf = (t: number, beats: number[], on: boolean): number => {
  if (!on) return t;
  let best = t;
  let gap = BEAT_NEAR + 1e-9;
  for (const b of beats) {
    if (Math.abs(b - t) < gap) {
      gap = Math.abs(b - t);
      best = b;
    }
  }
  return best;
};

/**
 * The words cut into units, aiming at each unit's reading time (READ_TARGET): a unit takes the line's next word (three
 * at most) while it would be up for less than that and taking the word brings it nearer to it; a word up for under
 * MIN_UP always joins while there is room. A word that has its time alone stays alone. A short last unit joins the one
 * before. Where three words a unit are still short of the target, the song's own pace stands.
 */
const groupsOf = (words: Word[], out: number): number[][] => {
  const n = words.length;
  const upOf = (a: number, b: number) => (b < n ? words[b].start : out) - words[a].start;
  const groups: number[][] = [];
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && j - i < 3) {
      const up = upOf(i, j);
      const target = READ_TARGET(j - i);
      if (up >= target) break;
      const nearer = Math.abs(upOf(i, j + 1) - READ_TARGET(j - i + 1)) < target - up - 1e-9;
      if (up >= MIN_UP && !nearer) break;
      j++;
    }
    groups.push(Array.from({ length: j - i }, (_, k) => i + k));
    i = j;
  }
  const last = groups[groups.length - 1];
  const before = groups[groups.length - 2];
  if (last && before && upOf(last[0], n) < MIN_UP && before.length + last.length <= 3) groups.splice(groups.length - 2, 2, [...before, ...last]);
  return groups;
};

/** The doodle kinds each set draws from, the more likely ones listed more than once. */
const POOLS: Record<DoodleSet, Kind[]> = {
  punch: ['arrow', 'arrow', 'crown', 'crown', 'cross', 'slash', 'bolt', 'star'],
  bloom: ['flower', 'flower', 'flower', 'asterisk', 'tendril', 'sprig'],
  stickers: ['heart', 'heart', 'sparkle', 'sparkle', 'blossom', 'starFill'],
};

type Slot = 'above' | 'below' | 'left' | 'right' | 'above-left' | 'above-right' | 'below-left' | 'below-right';
const CORNERS: Slot[] = ['above-right', 'below-left', 'above-left', 'below-right'];
const ALL_SLOTS: Slot[] = ['above', 'below', 'right', 'left', ...CORNERS];
/** Where each kind likes to sit beside the word, first choice first. */
const SLOTS: Partial<Record<Kind, Slot[]>> = {
  arrow: ['left', 'below-left', 'above-left', 'right', 'below-right', 'above-right'],
  crown: ['above', 'above-right', 'above-left'],
  cross: ['right', 'below-right', 'above-right', 'left', 'below-left'],
  slash: ['below'],
  bolt: ['above-right', 'above-left', 'right', 'left'],
  star: ['above-left', 'below-right', 'above-right', 'below-left', 'right', 'left', 'above', 'below'],
  flower: [...CORNERS, 'right', 'left', 'above'],
  tendril: ['below', 'left', 'right', 'above'],
  sprig: ['left', 'right', 'below-right', 'above-left', 'below-left', 'above-right'],
  asterisk: ['above-left', 'above-right', 'below-right', 'below-left', 'right', 'left'],
};
const slotsFor = (kind: Kind): Slot[] => SLOTS[kind] ?? [...CORNERS, 'left', 'right', 'above', 'below'];

/** The eight places beside `avoid` inside `inner`, `gap` away from it. A place with no room has a size of 0 or less. */
const slotRects = (avoid: Box, inner: Box, gap: number): Record<Slot, Box> => {
  const lx = inner.x;
  const lw = avoid.x - gap - inner.x;
  const rx = avoid.x + avoid.w + gap;
  const rw = inner.x + inner.w - rx;
  const ay = inner.y;
  const ah = avoid.y - gap - inner.y;
  const by = avoid.y + avoid.h + gap;
  const bh = inner.y + inner.h - by;
  return {
    above: { x: avoid.x, y: ay, w: avoid.w, h: ah },
    below: { x: avoid.x, y: by, w: avoid.w, h: bh },
    left: { x: lx, y: avoid.y, w: lw, h: avoid.h },
    right: { x: rx, y: avoid.y, w: rw, h: avoid.h },
    'above-left': { x: lx, y: ay, w: lw, h: ah },
    'above-right': { x: rx, y: ay, w: rw, h: ah },
    'below-left': { x: lx, y: by, w: lw, h: bh },
    'below-right': { x: rx, y: by, w: rw, h: bh },
  };
};

/** The upright box of a w × h box centred at the origin turned by `deg`, half each way. */
const turnedHalf = (w: number, h: number, deg: number) => {
  const c = Math.abs(Math.cos((deg * Math.PI) / 180));
  const s = Math.abs(Math.sin((deg * Math.PI) / 180));
  return { hx: (c * w + s * h) / 2, hy: (s * w + c * h) / 2 };
};

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
};

/**
 * The words of a unit in rows no wider than `width`, placed about the unit's centre at size `size`. Beside a hero word
 * and between the rows of a unit with one there is room for its ring.
 */
const layoutWords = (words: Word[], size: number, width: number, measure: Measure): { placed: PlacedWord[]; w: number; h: number } => {
  const widths = words.map(w => measure(w.text, size));
  const space = Math.max(measure(' ', size), size * 0.18);
  const hero = words.some(w => w.hero);
  // a hero's ring passes beside it: the gap to its neighbours leaves room for it
  const heroGap = (k: number) => (words[k].hero ? Math.max(size * 0.45, ringRadii(widths[k], size, true).rx * RING_MAX - 0.5 * widths[k] + size * 0.12) : 0);
  const gap = (a: number, b: number) => Math.max(space, heroGap(a), heroGap(b));
  const rows: number[][] = [];
  const rowWidth = (r: number[]) => r.reduce((s, k, j) => s + widths[k] + (j ? gap(r[j - 1], k) : 0), 0);
  words.forEach((_, i) => {
    const row = rows[rows.length - 1];
    if (row && rowWidth([...row, i]) <= width) row.push(i);
    else rows.push([i]);
  });
  const rowW = rows.map(rowWidth);
  const W = Math.max(...rowW);
  // rows of a unit with a hero sit further apart, so its ring passes between them
  const pitch = hero ? HERO_PITCH : PITCH;
  const H = (rows.length - 1) * size * pitch + size;
  const placed: PlacedWord[] = [];
  rows.forEach((r, ri) => {
    let x = -rowW[ri] / 2;
    r.forEach((k, j) => {
      if (j) x += gap(r[j - 1], k);
      placed.push({
        text: words[k].text,
        dx: x,
        dy: -H / 2 + ri * size * pitch,
        w: widths[k],
        hero: words[k].hero,
      });
      x += widths[k];
    });
  });
  return { placed, w: W, h: H };
};

/**
 * A hero's ring radii for a word `w` wide: wide enough to clear its ends, tall enough that its corners stay inside the
 * loop. In a unit of rows (`rows`) it is kept low enough to pass between them, and made wider to keep the corners in.
 */
export const ringRadii = (w: number, size: number, rows: boolean) => {
  let rx = 0.5 * w + 0.3 * size;
  const q = ((0.5 * w) / (rx * RING_MIN)) ** 2;
  let ry = Math.max(0.8 * size, (0.42 * size) / Math.sqrt(Math.max(0.05, 1 - q))) / RING_MIN;
  const cap = ((HERO_PITCH - 0.5 + 0.1) * size) / RING_MAX;
  if (rows && ry > cap) {
    ry = cap;
    rx = Math.max(rx, (0.5 * w) / Math.sqrt(Math.max(0.05, 1 - ((0.42 * size) / (ry * RING_MIN)) ** 2)) / RING_MIN);
  }
  return { rx, ry };
};

/** A hero's ring about the unit's centre at the origin: round the first hero word, turned with the unit. */
const ringOf = (placed: PlacedWord[], size: number, angle: number, seed: number): Stroke | null => {
  const hero = placed.find(w => w.hero);
  if (!hero) return null;
  const rows = new Set(placed.map(w => w.dy)).size > 1;
  const { rx, ry } = ringRadii(hero.w, size, rows);
  return ringStroke(hero.dx + hero.w / 2, hero.dy + size / 2, rx, ry, angle, [0, 0], seed);
};

const moved = (s: Stroke, dx: number, dy: number): Stroke => ({
  ...s,
  pts: s.pts.map(([x, y]) => [x + dx, y + dy] as Pt),
});

/**
 * A unit's doodles round `avoid` (the word, its pop and its ring), inside `inner`: each kind in the first of its
 * places with room, no two in one place, none on the word. A doodle is at least about the word's height; where no place
 * has room for that it may be smaller, down to a sixth of it, until the word has two. A place too small even for that
 * is passed over, so a small region gets fewer doodles, never doodles on the letters.
 */
const placeDoodles = (kinds: Kind[], avoid: Box, inner: Box, size: number, o: Resolved, seed: number, from: number): Doodle[] => {
  const r = rng(seed);
  const slots = slotRects(avoid, inner, size * 0.1);
  const used = new Set<Slot>();
  // a side whose two corners are free is the whole column (or row) beside the word, and takes its corners with it
  const SIDE_CORNERS: Partial<Record<Slot, [Slot, Slot]>> = {
    left: ['above-left', 'below-left'],
    right: ['above-right', 'below-right'],
    above: ['above-left', 'above-right'],
    below: ['below-left', 'below-right'],
  };
  const roomOf = (slot: Slot): { room: Box; takes: Slot[] } => {
    const corners = SIDE_CORNERS[slot];
    if (!corners || corners.some(c => used.has(c))) return { room: slots[slot], takes: [slot] };
    const flat = slot === 'above' || slot === 'below';
    const room = flat ? { x: inner.x, y: slots[slot].y, w: inner.w, h: slots[slot].h } : { x: slots[slot].x, y: inner.y, w: slots[slot].w, h: inner.h };
    return { room, takes: [slot, ...corners] };
  };
  const acx = avoid.x + avoid.w / 2;
  const acy = avoid.y + avoid.h / 2;
  const pen = size * (o.doodles === 'bloom' ? 0.06 : 0.05);
  const out: Doodle[] = [];
  kinds.forEach(kind => {
    // stickers cling to the word; pen doodles take turns near it and further out
    const spread = o.doodles === 'stickers' ? 0.15 : out.length % 2 ? 0.9 : 0.35;
    if (kind === 'ring') return;
    const shape = SHAPE[kind];
    let order = slotsFor(kind).filter(s => !used.has(s));
    if (order.length > 1 && r() < 0.4) order = [...order.slice(1), order[0]];
    // when none of its own places has room, any other place will do
    order = [...order, ...ALL_SLOTS.filter(s => !used.has(s) && !order.includes(s))];
    const big = shape.size * size * (0.85 + 0.3 * r());
    const dw0 = shape.aspect >= 1 ? big : big * shape.aspect;
    const dh0 = shape.aspect >= 1 ? big / shape.aspect : big;
    // as big as the word's height at least; smaller only so a word keeps two doodles where there is little room
    const floors = [size * (kind === 'slash' ? 1 : 0.6), size * 0.16];
    const tries = floors.flatMap((floor, pass) => (pass && out.length >= 2 ? [] : order.map(slot => ({ slot, floor }))));
    for (const { slot, floor } of tries) {
      if (used.has(slot)) continue;
      const { room, takes } = roomOf(slot);
      // the pen's width and the wobble stay inside the place too
      const pad = pen;
      const rw = room.w - 2 * pad;
      const rh = room.h - 2 * pad;
      if (rw <= 0 || rh <= 0) continue;
      const f = Math.min(1, rw / dw0, rh / dh0);
      const w = dw0 * f;
      const h = dh0 * f;
      if (Math.max(w, h) < Math.max(floor, 4) || Math.min(w, h) < Math.max(size * 0.08, 3)) continue;
      // as near the word as the place allows, then a little way into it
      let x = clamp(acx - w / 2, room.x + pad, room.x + pad + rw - w);
      let y = clamp(acy - h / 2, room.y + pad, room.y + pad + rh - h);
      const sx = Math.sign(room.x + room.w / 2 - acx) || (r() < 0.5 ? -1 : 1);
      const sy = Math.sign(room.y + room.h / 2 - acy) || (r() < 0.5 ? -1 : 1);
      x = clamp(x + sx * r() * spread * (rw - w), room.x + pad, room.x + pad + rw - w);
      y = clamp(y + sy * r() * spread * (rh - h), room.y + pad, room.y + pad + rh - h);
      const box = { x, y, w, h };
      const dseed = hash(`${seed}|${kind}|${out.length}`);
      let strokes: Stroke[];
      if (kind === 'arrow') {
        // the head is the point of its box nearest the word, the tail across from it
        const inset = 0.08;
        const head: Pt = [clamp(acx, x + w * inset, x + w * (1 - inset)), clamp(acy, y + h * inset, y + h * (1 - inset))];
        strokes = arrowStrokes([2 * (x + w / 2) - head[0], 2 * (y + h / 2) - head[1]], head, dseed);
      } else strokes = strokesIn(kind, box, dseed);
      const ol = Math.hypot(x + w / 2 - acx, y + h / 2 - acy) || 1;
      const filled = FILLED.has(kind);
      out.push({
        kind,
        box,
        strokes,
        filled,
        width: filled ? size * 0.03 : pen,
        tone: o.doodles === 'stickers' ? hash(`${dseed}|tone`) % PASTELS.length : -1,
        start: from + (out.length + 1) * STAGGER,
        time: o.doodles === 'stickers' ? 0.3 : o.draw,
        motion: o.doodles === 'stickers' ? 'float' : o.doodles === 'bloom' ? 'bloom' : 'draw',
        seed: dseed,
        out: [(x + w / 2 - acx) / ol, (y + h / 2 - acy) / ol],
        tilt: (r() - 0.5) * 24,
      });
      for (const s2 of takes) used.add(s2);
      return;
    }
  });
  return out;
};

/** The kinds a unit gets: `n` from its set (a set's favourite may come twice), after the ring when it has a hero. */
const kindsOf = (set: DoodleSet, n: number, hero: boolean, r: () => number): Kind[] => {
  const pool = [...POOLS[set]];
  const kinds: Kind[] = hero ? ['ring'] : [];
  while (kinds.length < n && pool.length) {
    const k = pool.splice(Math.floor(r() * pool.length), 1)[0];
    if (k === 'slash' && kinds.includes('slash')) continue;
    if (kinds.filter(x => x === k).length >= (k === 'flower' || k === 'heart' || k === 'sparkle' ? 2 : 1)) continue;
    kinds.push(k);
  }
  return kinds;
};

/**
 * The units of every line, each from its landing until the next one lands (the last of a line until the line is sung
 * and `hold` more seconds have passed, and not before its reading time), with their doodles; and the streaks where a
 * line hands over to the next. A line cuts off the line before it, and the song's last frame cuts everything. A line
 * with no text is left out; word times, beats and hero marks are used when the song has them. An option of the wrong
 * kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const base = baseSizeOf(region, o);
  const edge = edgeOf(region, o);
  const inner: Box = {
    x: region.x + edge,
    y: region.y + edge,
    w: Math.max(1, region.width - 2 * edge),
    h: Math.max(1, region.height - 2 * edge),
  };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = beatsOf(manifest);
  const angle = o.layout === 'diagonal' ? DIAGONAL_DEG : 0;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const wordLists = shown.map(l => wordsOf(l, o.case === 'upper'));
  // when each line's first word lands: the line before is cut there
  const lineFrom = wordLists.map(ws => Math.max(0, snapOf(ws[0].start, beats, o.beat)));
  const units: Unit[] = [];
  const streaks: Streak[] = [];
  let unitCount = 0;

  shown.forEach((line, li) => {
    const words = wordLists[li];
    const cutoff = Math.min(li + 1 < shown.length ? lineFrom[li + 1] : Infinity, songEnd);
    const end = Math.max(line.end, line.start);
    const groups = groupsOf(words, Math.min(end + o.hold, cutoff));
    // landing times, in order, at least two frames apart
    const froms: number[] = [];
    groups.forEach((g, k) => {
      const t = k === 0 ? lineFrom[li] : Math.max(0, snapOf(words[g[0]].start, beats, o.beat));
      froms.push(Math.max(t, k ? froms[k - 1] + 2 / fps : t));
    });
    const lineUnits: Unit[] = [];
    groups.forEach((g, k) => {
      const from = froms[k];
      if (from >= cutoff) return;
      const last = k === groups.length - 1 || froms[k + 1] >= cutoff;
      const n = g.length;
      const own = Math.min(Math.max(end + o.hold, from + Math.max(readTime(n), 0.7)), Math.max(end, from) + 1.9);
      const to = last ? Math.min(own, cutoff) : froms[k + 1];
      if (to - from < 1 / fps) return;
      const unitWords = g.map(i => words[i]);
      const id = `${line.id}:${k}`;
      const seed = hash(`${line.id}|${line.text}|${k}`);
      const r = rng(seed);
      const hero = unitWords.some(w => w.hero);
      const drift = o.drift ? base * 0.035 : 0;

      // the size: the base, smaller until the word (popped and turned), its ring and its drift fit, leaving room for doodles
      let size = base;
      let laid = layoutWords(unitWords, size, (inner.w * 0.84) / POP, measure);
      let ring: Stroke | null = null;
      let ringBox: Box | null = null;
      const measureAll = () => {
        laid = layoutWords(unitWords, size, (inner.w * 0.84) / POP, measure);
        const { hx, hy } = turnedHalf(laid.w, laid.h, angle);
        ring = hero ? ringOf(laid.placed, size, angle, seed) : null;
        const pen = size * 0.04;
        ringBox = ring ? boundsOf([ring]) : null;
        if (ringBox)
          ringBox = {
            x: ringBox.x - pen,
            y: ringBox.y - pen,
            w: ringBox.w + 2 * pen,
            h: ringBox.h + 2 * pen,
          };
        const word = {
          x: -hx * POP - drift,
          y: -hy * POP - drift,
          w: 2 * (hx * POP + drift),
          h: 2 * (hy * POP + drift),
        };
        return {
          word,
          all: ringBox
            ? union(word, {
                x: ringBox.x - drift,
                y: ringBox.y - drift,
                w: ringBox.w + 2 * drift,
                h: ringBox.h + 2 * drift,
              })
            : word,
        };
      };
      let fitBox = measureAll();
      const fits = () => fitBox.word.w <= inner.w * 0.92 && fitBox.word.h <= inner.h * 0.62 && fitBox.all.w <= inner.w && fitBox.all.h <= inner.h * 0.94;
      while (!fits() && size > 2) {
        size *= 0.92;
        fitBox = measureAll();
      }
      const avoidRel = fitBox.all;

      // where: the middle, or a step along the diagonal from the word before; never past the inner edge
      const step = o.layout === 'diagonal' ? [-1, 0, 1][unitCount % 3] : 0;
      const cx = clamp(inner.x + inner.w / 2 + step * inner.w * 0.16, inner.x - avoidRel.x, inner.x + inner.w - avoidRel.x - avoidRel.w);
      const cy = clamp(inner.y + inner.h / 2 - step * inner.h * 0.14, inner.y - avoidRel.y, inner.y + inner.h - avoidRel.y - avoidRel.h);
      const avoid: Box = {
        x: cx + avoidRel.x,
        y: cy + avoidRel.y,
        w: avoidRel.w,
        h: avoidRel.h,
      };

      const count = Math.max(2, o.count - (r() < 0.35 ? 1 : 0));
      const kinds = kindsOf(o.doodles, count, hero, r);
      const doodles = placeDoodles(kinds, avoid, inner, size, o, seed, from);
      const ringNow = ring as Stroke | null;
      if (ringNow) {
        const rs = moved(ringNow, cx, cy);
        doodles.unshift({
          kind: 'ring',
          box: boundsOf([rs]),
          strokes: [rs],
          filled: false,
          width: size * 0.04,
          tone: -1,
          start: from,
          time: o.draw * 1.2,
          motion: o.doodles === 'stickers' ? 'draw' : o.doodles === 'bloom' ? 'bloom' : 'draw',
          seed: hash(`${seed}|ring`),
          out: [0, -1],
          tilt: 0,
        });
      }
      const da = r() * Math.PI * 2;
      lineUnits.push({
        id,
        lineId: line.id,
        words: laid.placed,
        size,
        cx,
        cy,
        angle,
        from,
        to,
        leaves: last && to < cutoff - 1e-6,
        doodles,
        drift: [Math.cos(da) * drift, Math.sin(da) * drift],
      });
      unitCount++;
    });
    if (!lineUnits.length) return;
    // a streak where this line takes over from a line still showing
    const prev = units[units.length - 1];
    const first = lineUnits[0];
    if (o.streak && prev && prev.to >= first.from - 0.05) {
      const r = rng(hash(`${line.id}|streak`));
      const y0 = inner.y + inner.h * (0.2 + 0.6 * r());
      const y1 = clamp(y0 + (r() < 0.5 ? -1 : 1) * inner.h * (0.25 + 0.3 * r()), inner.y, inner.y + inner.h);
      const x0 = inner.x - inner.w * 0.08;
      const x1 = inner.x + inner.w * 1.08;
      const bow = (r() - 0.5) * inner.h * 0.12;
      const along = (u: number, off: number): Pt => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + bow * Math.sin(Math.PI * u) + off];
      const s = first.size;
      streaks.push({
        strokes: [
          { smooth: true, pts: [0, 0.25, 0.5, 0.75, 1].map(u => along(u, 0)) },
          {
            smooth: true,
            pts: [0.12, 0.4, 0.68, 0.94].map(u => along(u, s * 0.09)),
          },
        ],
        widths: [s * 0.035, s * 0.02],
        from: Math.max(0, first.from - STREAK_LEAD),
        to: first.from + 2 / fps,
      });
    }
    units.push(...lineUnits);
  });
  return { units, streaks, o, fps };
};

/** The units that show at song time t. */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

const easeOut = (k: number) => 1 - (1 - k) ** 3;

/** How big a unit is at t: it lands POP times its size and settles in SNAP seconds. */
export const popAt = (u: Unit, t: number): number => 1 + (POP - 1) * (1 - easeOut(clamp((t - u.from) / SNAP)));

/** Where the sticker drift has moved a unit (and its doodles) at t, px. */
export const driftAt = (u: Unit, t: number): Pt => {
  const k = 2 * clamp((t - u.from) / Math.max(1e-6, u.to - u.from)) - 1;
  return [u.drift[0] * k, u.drift[1] * k];
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the upright box round its text
 * turned with its unit, with its pop and drift of that moment applied; [] when nothing shows. The doodles, the ring and
 * the streaks are decoration and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  unitsAt(p, t).flatMap(u => {
    const k = popAt(u, t);
    const [ox, oy] = driftAt(u, t);
    const c = Math.cos((u.angle * Math.PI) / 180);
    const s = Math.sin((u.angle * Math.PI) / 180);
    return u.words.map(w => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [x, y] of [
        [w.dx, w.dy],
        [w.dx + w.w, w.dy],
        [w.dx, w.dy + u.size],
        [w.dx + w.w, w.dy + u.size],
      ]) {
        xs.push(u.cx + ox + k * (x * c - y * s));
        ys.push(u.cy + oy + k * (x * s + y * c));
      }
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      return {
        x: x0,
        y: y0,
        w: Math.max(...xs) - x0,
        h: Math.max(...ys) - y0,
        text: w.text,
      };
    });
  });

/** The moments the style lands: each line's first word, and each hero word harder. */
export const hitsOf = (lines: LyricLine[], options: unknown, manifest: Manifest): Hit[] => {
  const p = plan({
    lines,
    region: { x: 0, y: 0, width: 960, height: 1080 },
    options: options as Options,
    manifest,
    fps: 30,
    measure: (text, size) => [...text].length * size * 0.5,
  });
  const hits: Hit[] = [];
  let lastLine = '';
  for (const u of p.units) {
    const hero = u.words.some(w => w.hero);
    if (hero || u.lineId !== lastLine) hits.push({ t: u.from, strength: hero ? 1 : 0.6, lineId: u.lineId });
    lastLine = u.lineId;
  }
  return hits;
};
