// picture-in-letters' plan: each row set laid out as huge stacked rows fitted to the region's width, which rows are
// windows onto the picture and which are solid, what the picture inside the letters does, and the circle that opens
// over a set as it leaves. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it
// for the current frame. When things happen is timing.ts's (the same timing gives the picture state).
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import type { Options } from './options.ts';
import { EARLY, NEVER_JOIN, timingOf, type SetTime, type Word } from './timing.ts';

/** A font's heights as parts of its size: capitals, the tallest lower-case letters, and the deepest descender. */
export type Metrics = { cap: number; asc: number; desc: number };
/** Heights near a heavy narrow face's, for the node tests (the scene measures the real font). */
export const STAND_IN_METRICS: Metrics = { cap: 0.72, asc: 0.76, desc: 0.2 };

/** Rows sit this part of the smaller one's size apart. */
const GAP = 0.07;
/** A row is at most this part of the region's inner height tall. */
const TALLEST = 0.5;
/** No row is drawn under this part of the biggest row's size beside it. */
const SMALLEST = 1 / 3.5;
/** No word is drawn under this part of the region's shorter side. */
const FLOOR = 0.045;
/** A short word's row is at most this many times the biggest other row of its set. */
const SHORT_ROW = 1.25;
/** Partitions of a set into rows tried before the plan settles for a simple one. */
const TRIES = 4000;
/** With the inside 'cycle', a new crop this often (about 3 a second at most). */
export const CYCLE = 0.35;
/** With the inside 'pan': the copy inside the letters is this much bigger, and travels this part of the frame a second. */
const PAN = { scale: 1.3, speed: 0.045 };
/** With the inside 'zoom': the copy starts this much bigger and grows this much a second, up to the most. */
const ZOOM = { from: 1.08, rate: 0.09, most: 1.5 };
/** With `reveal`, the picture fades into a row's letters over this long once it has landed. */
export const REVEAL = 0.4;
/** The accent colour comes and goes at most this many times in any second. */
const ACCENT_A_SECOND = 3;

/** A row of a set, placed in frame pixels: `y` is its top, `baseline` where its letters sit. */
export type Row = {
  text: string;
  words: Word[];
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  baseline: number;
  /** Fitted rows are drawn exactly this wide (the measure's width). */
  appear: number;
  hero: boolean;
  /** A solid row (not a window); `accent` takes the hero colour. */
  solid: boolean;
  accent: boolean;
};
/** A set as drawn: its rows, the box round them, the circle's centre and the radius that covers the region. */
export type Screen = SetTime & { rows: Row[]; cx: number; cy: number; reach: number; seed: number };
export type StylePlan = { screens: Screen[]; o: Options; region: Region; songEnd: number };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.035 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

type Layout = { sizes: number[]; top: number; cost: number; rows: Word[][] };

/**
 * The best stack for a set: its words cut into rows (never across a phrase, at most `most` words a row, a marked word
 * never sharing a row with an unmarked one, a row's later words sung within EARLY of when the row shows), each row
 * fitted to the width, all made smaller together when the stack is too tall. Best is the stack that fills the region
 * (its height and its rows' widths), with sizes not too far apart and few rows of one tiny word.
 */
const layoutOf = (
  s: SetTime,
  inner: { x: number; y: number; w: number; h: number },
  unit: (text: string) => number,
  show: (text: string) => string,
  vr: number,
  most: number,
): Layout => {
  const ws = s.words;
  const n = ws.length;
  // where a row may end: not across a phrase
  const phraseEnd = new Set<number>();
  let at = 0;
  for (const p of s.phrases) phraseEnd.add((at += p.words.length));
  const showAt = (a: number) => Math.max(s.from, ws[a].start - s.ahead);
  const rowOk = (a: number, b: number) => {
    if (b - a > most) return false;
    for (let k = a + 1; k < b; k++) {
      if (phraseEnd.has(k)) return false;
      if (ws[k].hero !== ws[a].hero) return false;
      if (ws[k].start - ws[k - 1].start >= NEVER_JOIN) return false;
      if (ws[k].start - showAt(a) > EARLY + 1e-9) return false;
    }
    return true;
  };
  const textOf = (a: number, b: number) => show(ws.slice(a, b).map(w => w.text).join(' '));
  const evaluate = (cuts: number[]): Layout => {
    const rows: [number, number][] = cuts.slice(0, -1).map((c, i) => [c, cuts[i + 1]]);
    const units = rows.map(([a, b]) => Math.max(1e-6, unit(textOf(a, b))));
    let sizes = units.map(u => Math.min(inner.w / u, (TALLEST * inner.h) / vr));
    const least = Math.min(...sizes);
    sizes = sizes.map(z => Math.min(z, least / SMALLEST));
    // a row of a short word (3 letters or fewer) is never much bigger than the set's other rows
    const short = rows.map(([a, b]) => [...textOf(a, b).replace(/[^\p{L}\p{N}]/gu, '')].length <= 3);
    const others = sizes.filter((_, i) => !short[i]);
    if (others.length) sizes = sizes.map((z, i) => (short[i] ? Math.min(z, SHORT_ROW * Math.max(...others)) : z));
    const gaps = sizes.slice(1).reduce((sum, z, i) => sum + GAP * Math.min(z, sizes[i]), 0);
    const total = sizes.reduce((sum, z) => sum + z * vr, 0) + gaps;
    const k = Math.min(1, inner.h / total);
    sizes = sizes.map(z => z * k);
    const fillH = (k * total) / inner.h;
    const fillW = units.reduce((sum, u, i) => sum + Math.min(1, (sizes[i] * u) / inner.w), 0) / units.length;
    const tiny = rows.filter(([a, b]) => n > 1 && b - a === 1 && [...ws[a].text].length <= 2).length;
    const spread = Math.log2(Math.max(...sizes) / Math.min(...sizes));
    const cost = 2 * (1 - fillH) + (1 - fillW) + 0.35 * tiny + 0.15 * Math.max(0, spread - 1) + 0.02 * rows.length;
    return { sizes, top: inner.y + (inner.h - k * total) / 2, cost, rows: rows.map(([a, b]) => ws.slice(a, b)) };
  };
  let best: Layout | null = null;
  let tries = 0;
  const walk = (cuts: number[]) => {
    if (tries > TRIES) return;
    const a = cuts[cuts.length - 1];
    if (a === n) {
      tries++;
      const l = evaluate(cuts);
      if (!best || l.cost < best.cost - 1e-9) best = l;
      return;
    }
    for (let b = a + 1; b <= n && b - a <= most; b++) if (rowOk(a, b)) walk([...cuts, b]);
  };
  walk([0]);
  if (best) return best;
  // a simple stack: a row a word
  return evaluate(Array.from({ length: n + 1 }, (_, i) => i));
};

/**
 * The plan: the timing's sets, each laid out as stacked rows in the region (each fitted to its width, all smaller
 * together when the stack is too tall, centred top to bottom), which rows are windows and which solid, and the circle's
 * centre and reach. A row shows when its first word is sung (up to the set's `ahead` before it, never before the set).
 * `metrics` are the font's heights (the scene measures them; the tests use a stand-in). An option of the wrong kind
 * falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, measure, metrics = STAND_IN_METRICS }: PlanInput<Options> & { metrics?: Metrics }): StylePlan => {
  const timing = timingOf(lines, options, manifest);
  const o = timing.options;
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const unit = (text: string) => measure(text, 100) / 100;
  const show = (text: string) => (o.caps ? text.toUpperCase() : text);
  const vr = o.caps ? metrics.cap : metrics.asc + metrics.desc;
  const lift = o.caps ? metrics.cap : metrics.asc;
  const wide = inner.w / Math.max(1, inner.h) > 1.4;
  const most = o.perRow === 1 ? 1 : Math.min(4, o.perRow + (wide ? 1 : 0));
  const floor = FLOOR * Math.min(region.width, region.height);
  const accentTimes: number[] = [];
  const screens = timing.sets.map((s): Screen => {
    const l = layoutOf(s, inner, unit, show, vr, most);
    let y = l.top;
    const rows: Row[] = l.rows.map((words, i) => {
      const text = show(words.map(w => w.text).join(' '));
      const size = Math.max(l.sizes[i], Math.min(floor, inner.w / Math.max(1e-6, unit(text))));
      const h = size * vr;
      const row: Row = {
        text,
        words,
        x: inner.x,
        y,
        w: Math.min(inner.w, measure(text, size)),
        h,
        size,
        baseline: y + size * lift,
        appear: clamp(words[0].start - s.ahead, s.from, s.to - 1e-3),
        hero: words.some(w => w.hero),
        solid: false,
        accent: false,
      };
      y += h + GAP * Math.min(size, l.sizes[i + 1] ?? size);
      return row;
    });
    // the floor on small words can make the stack taller than the room: then all of it gets smaller together
    const over = (rows[rows.length - 1].y + rows[rows.length - 1].h - inner.y) / inner.h;
    if (over > 1) {
      for (const r of rows) {
        r.y = inner.y + (r.y - inner.y) / over;
        r.size /= over;
        r.h /= over;
        r.w /= over;
        r.baseline = r.y + r.size * lift;
      }
    }
    const seed = hash(`${s.id}|${s.words.map(w => w.text).join(' ')}`);
    // no marked word: a seeded row is the hero, where the set has two rows or more
    if (!rows.some(r => r.hero) && rows.length > 1) rows[Math.floor(rng(seed)() * rows.length)].hero = true;
    rows.forEach((r, i) => {
      r.solid = o.windows === 'none' || (o.windows === 'all-but-hero' && r.hero) || (o.windows === 'alternate' && (r.hero || i % 2 === 1));
    });
    // the hero colour comes and goes at most ACCENT_A_SECOND times in any second; past that the hero rows are drawn as
    // the look's other rows (a window, or solid in the words' colour)
    const heroes = rows.filter(r => r.hero && r.solid);
    if (heroes.length) {
      const add = [Math.min(...heroes.map(r => r.appear)), s.circle ? s.circle.s + s.circle.d : s.to];
      const all = [...accentTimes, ...add];
      if (add.every(t => all.filter(x => x > t - 1 + 1e-9 && x <= t + 1e-9).length <= ACCENT_A_SECOND)) {
        accentTimes.push(...add);
        for (const r of heroes) r.accent = true;
      } else for (const r of heroes) r.solid = o.windows === 'none' || (o.windows === 'alternate' && rows.indexOf(r) % 2 === 1);
    }
    const x0 = Math.min(...rows.map(r => r.x));
    const x1 = Math.max(...rows.map(r => r.x + r.w));
    const y0 = Math.min(...rows.map(r => r.y));
    const y1 = Math.max(...rows.map(r => r.y + r.h));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const reach = Math.max(
      ...[
        [region.x, region.y],
        [region.x + region.width, region.y],
        [region.x, region.y + region.height],
        [region.x + region.width, region.y + region.height],
      ].map(([px, py]) => Math.hypot(px - cx, py - cy)),
    );
    return { ...s, rows, cx, cy, reach, seed };
  });
  return { screens, o, region, songEnd: timing.songEnd };
};

/** When a set is gone: its circle's end, or its `to`. */
export const goneAt = (s: Screen) => (s.circle ? s.circle.s + s.circle.d : s.to);

/** The set that shows at song time t (one at a time), or none. */
export const screenAt = (p: StylePlan, t: number): Screen | undefined => p.screens.find(s => t >= s.from && t < goneAt(s));

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/** The circle's radius at t (0 before it starts), opening from the set's middle until it covers the region. */
export const radiusAt = (s: Screen, t: number): number => (s.circle && t >= s.circle.s ? s.reach * easeInOut(clamp((t - s.circle.s) / s.circle.d)) : 0);

/** Whether a row is wholly inside a circle of radius r round the set's middle. */
const covered = (s: Screen, r: Row, radius: number) =>
  radius > 0 &&
  [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x, r.y + r.h],
    [r.x + r.w, r.y + r.h],
  ].every(([px, py]) => Math.hypot(px - s.cx, py - s.cy) <= radius);

/** How much of a row shows at t from its entrance (0 before it shows, 1 once it has landed). */
export const strengthAt = (s: Screen, r: Row, t: number): number => (t < r.appear ? 0 : s.enter > 0 ? clamp((t - r.appear) / s.enter) : 1);

/** The rows of the set that shows at t, each with its strength; a row the circle has wholly covered is gone. */
export const rowsAt = (p: StylePlan, t: number): { screen: Screen; rows: { row: Row; strength: number }[] } | undefined => {
  const s = screenAt(p, t);
  if (!s) return undefined;
  const radius = radiusAt(s, t);
  return {
    screen: s,
    rows: s.rows.filter(r => t >= r.appear && !covered(s, r, radius)).map(row => ({ row, strength: strengthAt(s, row, t) })),
  };
};

/**
 * What the picture inside the letters does at t, as a copy of the frame-aligned picture: scaled by `scale` round the
 * frame point (fx, fy) (each 0 to 1 of the frame), then moved by (dx, dy) parts of the frame. 'still' is the picture
 * as it lies behind; 'pan' a bigger copy travelling slowly one way (a seeded way a set); 'zoom' a slow push in round the
 * set's middle; 'cycle' a new seeded crop every CYCLE s. The copy always covers the frame.
 */
export const insideAt = (s: Screen, o: Options, region: Region, t: number): { scale: number; fx: number; fy: number; dx: number; dy: number } => {
  const age = Math.max(0, t - s.from);
  const r = rng(s.seed + 7);
  if (o.inside === 'pan') {
    const angle = r() * Math.PI * 2;
    const room = (PAN.scale - 1) / 2 / PAN.scale;
    const life = Math.max(0.5, goneAt(s) - s.from);
    const travel = Math.min(PAN.speed * life, 1.6 * room);
    const k = age / life - 0.5;
    return { scale: PAN.scale, fx: 0.5, fy: 0.5, dx: Math.cos(angle) * travel * k, dy: Math.sin(angle) * travel * k };
  }
  if (o.inside === 'zoom') {
    const fx = clamp(s.cx / Math.max(1, region.x * 2 + region.width) || 0.5);
    return { scale: Math.min(ZOOM.most, ZOOM.from + ZOOM.rate * age), fx, fy: 0.5, dx: 0, dy: 0 };
  }
  if (o.inside === 'cycle') {
    const step = Math.floor(age / CYCLE);
    const c = rng(s.seed + 101 * (step + 1));
    return { scale: 1.5 + 0.6 * c(), fx: 0.2 + 0.6 * c(), fy: 0.2 + 0.6 * c(), dx: 0, dy: 0 };
  }
  return { scale: 1, fx: 0.5, fy: 0.5, dx: 0, dy: 0 };
};

/**
 * Where the copy of the picture inside the letters lies at t: scaled by `scale` from the frame's origin, then moved by
 * (tx, ty) frame pixels. With `light` (the brightest part of the picture, as parts of the frame, read once from the
 * picture by the scene), a moving copy ('pan', 'zoom', 'cycle') is aimed so that its light lies under the set's
 * middle: on a dark picture the windows then show its light, not the dark piece behind them. 'still' always shows the
 * piece behind. The copy always covers the region.
 */
export const copyAt = (
  s: Screen,
  o: Options,
  region: Region,
  frame: { width: number; height: number },
  t: number,
  light?: { x: number; y: number } | null,
): { scale: number; tx: number; ty: number } => {
  const m = insideAt(s, o, region, t);
  const W = frame.width;
  const H = frame.height;
  let tx = m.dx * W + m.fx * W * (1 - m.scale);
  let ty = m.dy * H + m.fy * H * (1 - m.scale);
  if (light && o.inside !== 'still') {
    // the light under the set's middle, the copy's own move on top
    const jitter = o.inside === 'cycle' ? { x: (m.fx - 0.5) * 0.3, y: (m.fy - 0.5) * 0.3 } : { x: 0, y: 0 };
    tx = s.cx - m.scale * (light.x + jitter.x) * W + m.dx * W;
    ty = s.cy - m.scale * (light.y + jitter.y) * H + m.dy * H;
  }
  // never leave a piece of the region uncovered
  tx = clamp(tx, region.x + region.width - m.scale * W, region.x);
  ty = clamp(ty, region.y + region.height - m.scale * H, region.y);
  return { scale: m.scale, tx, ty };
};

/**
 * What the style draws at song time t, in frame pixels: a box a row of the set that shows (from when the row shows until
 * the set is cut, or the circle has wholly covered it); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const live = rowsAt(p, t);
  if (!live) return [];
  return live.rows.map(({ row }) => ({ x: row.x, y: row.y, w: row.w, h: row.h, text: row.text }));
};

/** The measure the scene and the tests share the shape of. */
export type { Measure };
