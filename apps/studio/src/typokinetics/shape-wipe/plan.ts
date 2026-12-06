// shape-wipe's plan: each screen's words laid out in the region, the shape of each pass, and what shows at a moment.
// The times come from timing.ts (the same ones the picture state is read from); this file adds the places. Pure, with
// no JSX, so it is tested in node with a stand-in measure; index.tsx draws `liveAt(plan, t)`.
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import type { Options } from './options.ts';
import { MID, shapeOf, type Field, type Rest, type Shape, type ShapeNow } from './shapes.ts';
import { EPS, HOLD, MIN_WHOLE, timingOf, type Pass, type Timing, type Tone } from './timing.ts';

/** A word in its place, frame pixels: its left, top, width and size. */
export type PWord = { text: string; x: number; y: number; w: number; size: number };
/**
 * A screen as it is drawn: its words, the tone of the picture it is shown on, the disc it rests on (circles with `rest` only), and
 * when it shows: from its arrival's full cover (`from`) to its leaving pass's (`to`). `entrance` > 0 when it came by a
 * cut (no shape): it rises in over that long.
 */
export type Unit = { id: string; words: PWord[]; size: number; tone: Tone; rest: Rest | null; from: number; to: number; arrive: number; leave: number; entrance: number };
export type PassGeo = Pass & { geo: Shape | null };
export type StylePlan = { units: Unit[]; passes: PassGeo[]; timing: Timing; options: Options; region: Region; edge: number; songEnd: number };

/** Rows sit this many times the size apart. */
const PITCH = 1.12;
/** The smallest a word is drawn, as a part of the region's shorter side. */
const FLOOR = 0.045;
/** A cut's rise: its length, s, and its distance, a part of the size. */
const RISE = { seconds: 0.1, by: 0.22 };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => {
  const short = Math.min(region.width, region.height);
  return Math.min(o.size * short * 0.5, region.width / 5, region.height / 5);
};

/** The words in rows no wider than `width`, each row as full as it can be. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[][] => {
  const rows: string[][] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last && measure([...last, word].join(' '), size) <= width) last.push(word);
    else rows.push([word]);
  }
  return rows;
};

/** A screen's lines as rows centred in the box: each line starts a row, a long one wraps; all smaller together to fit. */
const layout = (lines: string[][], box: { x: number; y: number; width: number; height: number }, start: number, floor: number, measure: Measure) => {
  let size = start;
  const rowsAt = (sz: number) => lines.flatMap(l => wrap(l, box.width, sz, measure));
  let rows = rowsAt(size);
  const fits = () => rows.length * size * PITCH - size * (PITCH - 1) <= box.height && Math.max(...rows.map(r => measure(r.join(' '), size))) <= box.width;
  // smaller until it fits; below the floor only when nothing else keeps it inside the region
  while (!fits() && size > floor) {
    size = Math.max(floor, size * 0.93);
    rows = rowsAt(size);
  }
  while (!fits() && size > 2) {
    size *= 0.93;
    rows = rowsAt(size);
  }
  const h = rows.length * size * PITCH - size * (PITCH - 1);
  const top = box.y + (box.height - h) / 2;
  const words: PWord[] = [];
  let bw = 0;
  rows.forEach((row, ri) => {
    const rw = measure(row.join(' '), size);
    bw = Math.max(bw, rw);
    const left = box.x + (box.width - rw) / 2;
    row.forEach((text, k) => {
      const x = left + (k ? measure(`${row.slice(0, k).join(' ')} `, size) : 0);
      words.push({ text, x, y: top + ri * size * PITCH, w: measure(text, size), size });
    });
  });
  return { words, size, rows: rows.length, block: { x: box.x + (box.width - bw) / 2, y: top, w: bw, h } };
};

/**
 * The plan: timing.ts's screens and passes, each screen laid out in the region less its edge, and the shape of each
 * pass that keeps one over the whole region. Word times are not needed; a value of the wrong kind falls back to its
 * default.
 */
export const plan = ({ lines, region, options, manifest, measure }: PlanInput<Options>): StylePlan => {
  const timing = timingOf(lines, options, manifest);
  const o = timing.options;
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const field: Field = { x0: region.x, y0: region.y, x1: region.x + region.width, y1: region.y + region.height };
  const leaveOf = (k: number) => timing.passes.findIndex(p => p.old === k);
  const arriveOf = (k: number) => timing.passes.findIndex(p => p.neu === k);
  const units: Unit[] = timing.screens.map((sc, k) => {
    const lay = layout(sc.lines.map(l => l.words), box, o.size * short, FLOOR * short, measure);
    const arrive = arriveOf(k);
    const leave = leaveOf(k);
    const a = timing.passes[arrive];
    const from = a.c;
    const to = Math.min(leave >= 0 ? timing.passes[leave].c : timing.songEnd, timing.songEnd);
    // a cut's rise never takes the screen's quarter second whole: it ends that long before the next shape comes
    const lp = leave >= 0 ? timing.passes[leave] : null;
    const leaveFrom = lp ? (lp.shape ? lp.s : lp.c) : to;
    const wordCount = lay.words.length;
    const rr = 0.5 * Math.hypot(lay.block.w, lay.block.h) + 0.35 * lay.size;
    const rest = o.rest && o.shape === 'circles' && a.shape && wordCount <= 5 && lay.rows <= 2 && rr <= short / 2 - 2 ? { x: lay.block.x + lay.block.w / 2, y: lay.block.y + lay.block.h / 2, r: rr } : null;
    return { id: sc.id, words: lay.words, size: lay.size, tone: sc.tone, rest, from, to, arrive, leave, entrance: a.shape ? 0 : clamp(leaveFrom - from - MIN_WHOLE - 0.01, 1 / 30, RISE.seconds) };
  });
  const passes: PassGeo[] = timing.passes.map(p => ({
    ...p,
    geo: p.shape ? shapeOf(o.shape, field, p.seed, { corner: o.origin === 'corner', rest: p.neu !== null ? units[p.neu].rest : null }) : null,
  }));
  return { units, passes, timing, options: o, region, edge, songEnd: timing.songEnd };
};

/**
 * How far through its pass the shape is at t, 0..1: it reaches its full cover (MID) HOLD s before the pass's middle and
 * keeps it until HOLD s after, so the frame on the middle (where the tone may turn) always shows the region covered.
 */
export const phaseOf = (pass: Pass, t: number): number => {
  const h = Math.min(HOLD, 0.45 * MID * pass.d, 0.45 * (1 - MID) * pass.d) / pass.d;
  const p = clamp((t - pass.s) / pass.d);
  if (p < MID - h) return (MID * p) / (MID - h);
  if (p <= MID + h) return MID;
  return MID + ((1 - MID) * (p - MID - h)) / (1 - MID - h);
};

/** What shows at song time t: the pass under way and its shape now, the screens that show and how far each has risen in. */
export const liveAt = (p: StylePlan, t: number) => {
  const pass = p.passes.find(x => x.geo && t >= x.s && t < x.s + x.d) ?? null;
  const now: ShapeNow | null = pass?.geo ? pass.geo.at(phaseOf(pass, t)) : null;
  const units = t >= p.songEnd ? [] : p.units.filter(u => t + EPS >= u.from && t + EPS < u.to);
  return {
    pass,
    now,
    units: units.map(u => {
      const rise = u.entrance > 0 ? clamp((t - u.from) / u.entrance) : 1;
      const arrive = p.passes[u.arrive];
      // the resting disc lies under the words once the pass that brought it is over (during it, the shape draws it)
      const rest = u.rest && t >= arrive.s + arrive.d ? u.rest : null;
      return { unit: u, rise, dy: (1 - rise) * RISE.by * u.size, rest };
    }),
  };
};

/** Points across a word's box: a word is hidden when the shape lies over all of them, covered when over any. */
const samples = (w: PWord, dy: number): [number, number][] => {
  const pts: [number, number][] = [];
  for (const fx of [0.08, 0.36, 0.64, 0.92]) for (const fy of [0.2, 0.5, 0.8]) pts.push([w.x + w.w * fx, w.y + dy + w.size * fy]);
  return pts;
};

/** Whether the shape lies over any word that shows at t (a word under the shape is not whole). */
export const coveredAt = (p: StylePlan, t: number): boolean => {
  const live = liveAt(p, t);
  if (!live.now) return false;
  return live.units.some(({ unit, dy }) => unit.words.some(w => samples(w, dy).some(([x, y]) => live.now!.covers(x, y))));
};

/** One screen's boxes at t (see boxesAt), and whether it stands whole: every word in its place, the shape over none. */
export const unitAt = (p: StylePlan, i: number, t: number): { boxes: TextBox[]; whole: boolean } => {
  const live = liveAt(p, t);
  const entry = live.units.find(x => x.unit === p.units[i]);
  if (!entry || entry.rise <= 0) return { boxes: [], whole: false };
  const { unit, dy, rise } = entry;
  const under = (w: PWord) => samples(w, dy).map(([x, y]) => !!live.now && live.now.covers(x, y));
  const flags = unit.words.map(under);
  const boxes = unit.words.filter((_, k) => !flags[k].every(Boolean)).map(w => ({ x: w.x, y: w.y + dy, w: w.w, h: w.size, text: w.text }));
  return { boxes, whole: rise >= 1 && flags.every(f => !f.some(Boolean)) };
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the box it is laid out in (risen in
 * by a cut's rise). A word the shape lies over completely does not show. The shape is not text and has no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => liveAt(p, t).units.flatMap(({ unit }) => unitAt(p, p.units.indexOf(unit), t).boxes);
