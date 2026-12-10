// stretch-morph's plan: which word (or short run of words) fills the region when, worked out once from the lines, and
// how it is stretched at any moment. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx
// draws it for the current frame.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { AXES, DEFAULTS, SWAPS, type Options } from './options.ts';

/** One row of a unit's words, placed in its block at rest (px from the block's top left, before the stretch). */
export type Row = { text: string; x: number; y: number; w: number };
/** What fills the region at once: a word, or 2 or 3 short ones in rows. */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  /** The font size; the rows stand `tall` times taller than the font. */
  size: number;
  /** The rows at rest, centred in the region. */
  block: { x: number; y: number; w: number; h: number };
  words: number;
  /** Which ink it takes: 0 the first, 1 the second (or the light picture's dark ink). */
  ink: 0 | 1;
  /** When it arrives (as bands), when it is whole, when it starts to stretch away and when it is gone. */
  from: number;
  enter: number;
  exitFrom: number;
  to: number;
  /** One offset a slice, -1 to 1, from the unit's text. */
  slices: number[];
  /** How far it stretches as it comes in, and as it goes: 1 a full morph (bands across the region), SMALL a short squash inside its own box. */
  reachIn: number;
  reachOut: number;
  /** When each of its words is sung. */
  sung: number[];
  /** Whether its whole time gave way under the floor (the last lever: no neighbour could join it). */
  short: boolean;
  /** How far its letters stretch along the axis at the most in a full morph: up to MAX_LETTER, and never much past the region (the bands carry the rest). */
  room: number;
};
export type StylePlan = { units: Unit[]; options: Options; region: Region };

/** The stretch of a unit at a moment: its scale across and up, how smeared it is, and how far its slices are pulled apart. */
export type Pose = {
  sx: number;
  sy: number;
  blur: number;
  slice: number;
  alpha: number;
  phase: 'in' | 'hold' | 'out';
  /** How far the unit is from rest, its reach applied: 0 at rest, 1 all bands. */
  m: number;
  /** How strongly the letters show (they fade under the bands at the peak of a full morph), 0 to 1. */
  letters: number;
  /** How strongly the bands show, 0 to 1, and how far they reach from the letters to across the region, 0 to 1. */
  bands: number;
  span: number;
  /** How thick the bands are, 0.3 (thin lines over stretched letters) to 1 (full bars at the stretched end). */
  thick: number;
};
/** A band or oval of a full morph, in frame pixels: a rounded bar filled with the ink, or an oval ring (`ring` its line's width). */
export type Band = { x: number; y: number; w: number; h: number; r: number; ring: number; alpha: number };

/** Rows sit this many times their height apart. */
const PITCH = 1.02;
/** A beat this close to a word's time moves its arrival onto the beat. */
const BEAT_SNAP = 0.08;
/** A unit whose next one comes this much after it has been read leaves by its own stretch instead of being cut. */
const BIG_GAP = 0.8;
/** No word is drawn smaller than this share of the region's shorter side. */
const FLOOR = 0.045;
/** The reach of a handover that does not get the full morph: a squash along the axis to 1 - SMALL that eases out inside the word's own box (under the pass threshold). */
export const SMALL = 0.28;
/** Letters are never stretched past this along the axis: the bands carry the rest of the stretch. */
export const MAX_LETTER = 2.5;
/** A unit never takes a word sung this long or more after the word before it. */
export const APART = 0.5;
/** A unit never takes a word it would draw more than this long before it is sung. */
export const EARLY = 0.4;
/** A full arrival runs its whole length (up to morph.in) only while the unit keeps this long whole after it. */
const LONG_WHOLE = 0.6;
/** A full morph is a pass of a big graphic across the region: at most 2 start in any second, they start at least this far apart, and they cover at most this share of any 2 seconds. */
const PASS_GAP = 0.55;
const PASS_COVER = 0.38;
/** A pass starts where the stretch goes above this, and covers the words where it is above COVERED. */
export const PASS_M = 0.3;
export const COVERED = 0.05;
/** How the entrance's stretch falls over its time: m = (1 - e)^IN_CURVE, so more of its frames sit in the middle of the morph. */
const IN_CURVE = 1.2;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const isColour = (v: unknown) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    font: o.font.trim() || DEFAULTS.font,
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    fill: within(o.fill, 0.3, 1, DEFAULTS.fill),
    tall: within(o.tall, 1, 2.5, DEFAULTS.tall),
    axis: (AXES as readonly string[]).includes(o.axis) ? o.axis : DEFAULTS.axis,
    morph: {
      in: within(o.morph.in, 0.04, 1.5, DEFAULTS.morph.in),
      out: within(o.morph.out, 0, 1.5, DEFAULTS.morph.out),
      stretch: within(o.morph.stretch, 0.1, 3, DEFAULTS.morph.stretch),
    },
    echoes: Math.round(within(o.echoes, 0, 10, DEFAULTS.echoes)),
    slices: Math.round(within(o.slices, 0, 60, DEFAULTS.slices)),
    swap: (SWAPS as readonly string[]).includes(o.swap) ? o.swap : DEFAULTS.swap,
    inkA: o.inkA === '' || isColour(o.inkA) ? o.inkA : DEFAULTS.inkA,
    inkB: isColour(o.inkB) ? o.inkB : DEFAULTS.inkB,
    darkInk: isColour(o.darkInk) ? o.darkInk : DEFAULTS.darkInk,
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
    join: within(o.join, 0, 1, DEFAULTS.join),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

/**
 * The one timing of a unit that is up for `time` seconds and holds `words` words: how long it unstretches, stays whole
 * and stretches away. `full.in` and `full.out` say whether its arrival and its leaving are full morphs; a full leaving
 * gets at least 2 frames, a short handover none, and a short arrival a third of the full one. The morph lengths are
 * upper bounds that give way to the song: the stretch-away shortens first, then the unstretch (to 2 frames if it must,
 * and never more than a third of the unit). The whole time is the reading time (0.3 s and 0.12 s a word) when the
 * song allows, at least `floor` when it can be had. A full arrival runs up to `morph.in` while the unit keeps 0.6 s whole
 * after it; a short unit (under about 1.2 s in all) is whole by `WHOLE_BY` after its first word is sung instead (`late`:
 * how far after that word the unit arrives, its beat snap). The grouping (with both full, the longest) and the drawing
 * both use this.
 */
/** A short unit (under about 1.2 s in all) is whole at most this long after its first word is sung. */
export const WHOLE_BY = 0.35;

export const timingOf = (time: number, words: number, full: { in: boolean; out: boolean }, o: Pick<Options, 'morph'>, fps: number, floor: number, late = 0) => {
  const read = 0.3 + 0.12 * words;
  const outPlan = full.out ? o.morph.out : 0;
  // a short unit (under about 1.2 s in all) is whole by WHOLE_BY after its first word and gives the entrance a third of
  // its time at the most; a longer one runs the full arrival while it keeps LONG_WHOLE whole after it
  const short = Math.min(time / 3, Math.max(2 / fps, WHOLE_BY - Math.max(0, late) - 1 / fps));
  let enter = Math.max(1 / fps, full.in ? Math.min(o.morph.in, Math.max(short, time - outPlan - LONG_WHOLE)) : Math.min(o.morph.in, 4 / fps, time / 3));
  let exit = full.out && o.morph.out > 0 ? Math.min(o.morph.out, Math.max(2 / fps, time - enter - read)) : 0;
  if (time - enter - exit < floor) exit = Math.max(0, Math.min(exit, time - enter - floor));
  if (time - enter - exit < floor) enter = Math.min(enter, Math.max(2 / fps, time - floor - exit));
  return { enter, exit, whole: time - enter - exit };
};

/** A line's words with their start and end times: the words' own when they match the text, else spread evenly over the line. */
const timedWords = (line: LyricLine, n: number): { start: number; end: number }[] => {
  // a line with no usable end gets the shortest time
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.4);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - line.start) / n;
  let at = line.start;
  return Array.from({ length: n }, (_, i) => {
    const start = Math.max(at, usable ? own[i].start : line.start + i * step);
    const stop = Math.max(start, usable ? own[i].end : line.start + (i + 1) * step);
    at = start;
    return { start, end: stop };
  });
};

/** The words split into `k` rows, in order, so that the widest row is as narrow as it can be (every split tried for a short unit). */
const rowsIn = (words: string[], k: number, width: (s: string) => number): string[] => {
  const n = words.length;
  if (k >= n) return words.slice();
  if (k <= 1) return [words.join(' ')];
  let best: string[] = [words.join(' ')];
  let bestW = Infinity;
  const walk = (from: number, left: number, acc: string[]) => {
    if (left === 1) {
      const rows = [...acc, words.slice(from).join(' ')];
      const w = Math.max(...rows.map(width));
      if (w < bestW) ((bestW = w), (best = rows));
      return;
    }
    for (let cut = from + 1; cut <= n - left + 1; cut++) walk(cut, left - 1, [...acc, words.slice(from, cut).join(' ')]);
  };
  walk(0, k, []);
  return best;
};

/** A unit's words laid out as large as the box allows: on one row, or stacked in up to 4 rows, whichever fills it the more. */
const layOut = (texts: string[], box: { width: number; height: number }, o: Options, measure: Measure, floor: number) => {
  const REF = 100;
  const width = (s: string) => measure(s, REF) / REF;
  let best = { rows: [texts.join(' ')], size: 0 };
  const most = texts.length <= 8 ? Math.min(4, texts.length) : 4;
  for (let k = 1; k <= most; k++) {
    const rows = texts.length <= 8 ? rowsIn(texts, k, width) : greedy(texts, k, width);
    const widest = Math.max(1e-6, ...rows.map(width));
    const size = Math.min((o.fill * box.width) / widest, box.height / (rows.length * o.tall * PITCH));
    if (size > best.size * 1.02) best = { rows, size };
  }
  // the hard floor: never smaller than a share of the region (the word may then crop at the edge, as the stretch does)
  return { rows: best.rows, size: Math.max(best.size, floor) };
};

/** Words wrapped into about `k` rows of even width (for a long unit, where trying every split would take too long). */
const greedy = (words: string[], k: number, width: (s: string) => number): string[] => {
  const target = width(words.join(' ')) / k;
  const rows: string[] = [];
  for (const w of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && width(`${last} ${w}`) <= target * 1.05) rows[rows.length - 1] = `${last} ${w}`;
    else rows.push(w);
  }
  return rows;
};

type Draft = { id: string; lineId: string; texts: string[]; at: number; sung: number; times: number[]; end: number; words: number };

/**
 * A unit for each word, the word filling the region, planned over the song's whole word stream. Words join into short
 * units of 2 or 3 where a word alone could not stay whole for `join` seconds (across a line break too), or, inside a
 * line, is under a small target (0.25 s whole and 0.1 s a word) and taking the next word brings it closer; a unit never
 * takes a word sung 0.5 s or more after the one before it, nor one it would draw more than 0.4 s early. Each unit arrives at its word's time
 * (moved onto a beat within 0.08 s) as stretched bands that unstretch into the word, holds whole, and stretches away
 * into bands just before the next unit arrives; a unit with no next one soon holds for its reading time and then
 * stretches away. A line cuts off the line before it. Every other unit takes the other ink, unless that would change
 * the colour more than 3 times a second. A line with no text is left out; word times are not needed. An option of the
 * wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const sizeFloor = FLOOR * Math.min(region.width, region.height);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = o.beats ? (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite) : [];
  const snap = (t: number) => {
    let best = t;
    let d = BEAT_SNAP;
    for (const b of beats) if (Math.abs(b - t) <= d) ((d = Math.abs(b - t)), (best = b));
    return Math.max(0, best);
  };
  const shown = [...lines].filter(l => l.text.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  /** The least whole time, joining or not. */
  const floor = o.join <= 0 ? 0 : Math.min(o.join, 0.25);
  /** The small target a unit is joined toward while it is under it: the floor and 0.1 s a word. */
  const target = (n: number) => (o.join <= 0 ? 0 : o.join + 0.1 * n);
  const wholeOf = (time: number, n: number) => timingOf(time, n, { in: true, out: true }, o, fps, floor).whole;
  const caps = (s: string) => (o.caps ? s.toLocaleUpperCase() : s);

  // 1. the song's word stream: every line's words in order, a word sung at or after the next line's first word left out
  // (the next line cuts it off)
  type Sung = { text: string; start: number; end: number; lineId: string; last: boolean; lineEnd: number };
  const stream: Sung[] = [];
  const timesOf = (l: LyricLine) => timedWords(l, l.text.split(/\s+/).filter(Boolean).length);
  shown.forEach((line, li) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const times = timedWords(line, raw.length);
    const cut = shown[li + 1] ? timesOf(shown[li + 1])[0].start : Infinity;
    let pushed = 0;
    raw.forEach((text, k) => {
      const prev = stream[stream.length - 1];
      if (times[k].start < cut && (!prev || times[k].start >= prev.start)) {
        stream.push({ text: caps(text), start: times[k].start, end: times[k].end, lineId: line.id, last: false, lineEnd: line.end });
        pushed++;
      }
    });
    if (pushed) stream[stream.length - 1].last = true;
  });
  const N = stream.length;
  /** How long the unit of words i..j can be up: until the next word sung, wherever it is. */
  const timeOf = (i: number, j: number) => (j + 1 < N ? stream[j + 1].start : Infinity) - stream[i].start;
  const wholeAt = (i: number, j: number) => wholeOf(timeOf(i, j), j - i + 1);
  /** The bounds that hold whatever the stop rule says: the next word is under 0.5 s after the one before it, and it would not be drawn more than 0.4 s early. */
  const mayTake = (i: number, j: number) =>
    j + 1 < N && stream[j + 1].start - stream[j].start < APART - 1e-9 && stream[j + 1].start - stream[i].start <= EARLY + 1e-9;
  /** Whether the words from `from` to the end of their line can form units that each get the floor. */
  const restForms = (from: number) => {
    let i = from;
    while (i < N) {
      let j = i;
      while (!stream[j].last && mayTake(i, j) && wholeAt(i, j) < floor - 1e-9) j++;
      if (wholeAt(i, j) < floor - 1e-9) return false;
      if (stream[j].last) return true;
      i = j + 1;
    }
    return true;
  };
  // 2. the units, over the whole stream: a unit takes the next word while it would be whole under the floor (across a
  // line break too), or, inside a line, while it is under its small target and the word brings it closer, and the rest
  // of the line still forms its own units; never past the two bounds. A word that cannot take the next stands alone and
  // gives way (its entrance to 2 frames, then its whole time).
  const drafts: Draft[] = [];
  const count = new Map<string, number>();
  let i = 0;
  while (i < N) {
    let j = i;
    while (mayTake(i, j)) {
      const whole = wholeAt(i, j);
      const n = j - i + 1;
      if (whole < floor - 1e-9) {
        j++;
        continue;
      }
      const deficit = target(n) - whole;
      if (!stream[j].last && n < 3 && deficit > 0 && Math.max(0, target(n + 1) - wholeAt(i, j + 1)) < deficit && (stream[j + 1].last || restForms(j + 1))) {
        j++;
        continue;
      }
      break;
    }
    const lineId = stream[i].lineId;
    const k = count.get(lineId) ?? 0;
    count.set(lineId, k + 1);
    const words = stream.slice(i, j + 1);
    const lastW = stream[j];
    drafts.push({
      id: `${lineId}:${k}`,
      lineId,
      texts: words.map(w => w.text),
      at: stream[i].start,
      sung: stream[i].start,
      times: words.map(w => w.start),
      end: lastW.last && Number.isFinite(lastW.lineEnd) ? Math.max(lastW.lineEnd, lastW.end) : lastW.end,
      words: j - i + 1,
    });
    i = j + 1;
  }
  // arrivals move onto beats, but never so that a unit loses much of the time it was given, nor so that its last word
  // is drawn more than 0.4 s early
  drafts.forEach((d, k) => {
    const s = snap(d.at);
    const prev = drafts[k - 1]?.at ?? -Infinity;
    const next = drafts[k + 1]?.at ?? Infinity;
    const margin = 0.375;
    const ok = s !== d.at && s - prev >= Math.min(margin, d.at - prev) && next - s >= Math.min(margin, next - d.at) && d.times[d.times.length - 1] - s <= EARLY + 1e-9;
    d.at = ok ? s : Math.max(0, d.at);
  });

  // 3. a line cuts off the line before it
  const firstAt = new Map<string, number>();
  for (const d of drafts) if (!firstAt.has(d.lineId)) firstAt.set(d.lineId, d.at);
  const order = shown.map(l => l.id);
  const cutoffOf = (lineId: string) => {
    for (let n = order.indexOf(lineId) + 1; n < order.length; n++) {
      const at = firstAt.get(order[n]);
      if (at !== undefined) return at;
    }
    return Infinity;
  };
  const kept = drafts.filter(d => d.at < cutoffOf(d.lineId)).sort((a, b) => a.at - b.at);

  // 4. when each is up
  type Slot = { d: Draft; time: number; touching: boolean; full: boolean; soloOut: boolean };
  const slots: Slot[] = [];
  kept.forEach((d, k) => {
    const nextAt = kept[k + 1]?.at ?? Infinity;
    const limit = Math.min(cutoffOf(d.lineId), songEnd);
    const read = 0.3 + 0.12 * d.words;
    const own = d.at + o.morph.in + Math.max(read, o.hold, d.end - d.at - o.morph.in);
    // the next unit arrives soon after it has been read: it hands over just before; else this one leaves on its own
    let time = nextAt <= own + o.morph.out + BIG_GAP ? nextAt - d.at : own + o.morph.out - d.at;
    time = Math.min(time, limit - d.at);
    if (time >= 2 / fps) slots.push({ d, time, touching: false, full: false, soloOut: false });
  });
  slots.forEach((sl, k) => {
    const next = slots[k + 1];
    sl.touching = !!next && Math.abs(sl.d.at + sl.time - next.d.at) < 1e-6;
  });
  const fullOut = (k: number) => (slots[k].touching ? slots[k + 1].full : slots[k].soloOut);
  const timingAt = (k: number) => timingOf(slots[k].time, slots[k].d.words, { in: slots[k].full, out: fullOut(k) }, o, fps, floor, slots[k].d.at - slots[k].d.sung);
  /** Where slot k's stretch is above x (its own reach applied), song seconds. */
  const above = (k: number, x: number): [number, number][] => {
    const sl = slots[k];
    const { enter, exit } = timingAt(k);
    const out: [number, number][] = [];
    if (sl.full) out.push([sl.d.at, sl.d.at + enter * (1 - Math.pow(x, 1 / IN_CURVE))]);
    else if (SMALL > x) out.push([sl.d.at, sl.d.at + enter * (1 - Math.sqrt(x / SMALL))]);
    if (exit > 0 && fullOut(k)) out.push([sl.d.at + sl.time - exit * (1 - Math.sqrt(x)), sl.d.at + sl.time]);
    return out;
  };
  /** The stretches above x of the slots near song time t, the ones that touch joined into one. */
  const runs = (t: number, x: number) => {
    const near: [number, number][] = [];
    slots.forEach((sl, k) => {
      if (sl.d.at > t - 6 && sl.d.at < t + 6) near.push(...above(k, x));
    });
    near.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of near) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    }
    return merged;
  };
  /** Whether the passes near t keep their caps: at most 2 starts in a second, starts apart, and the cover of any 2 seconds. */
  const capsHold = (t: number) => {
    const starts = runs(t, PASS_M).map(r => r[0]);
    for (let i = 0; i < starts.length; i++) {
      if (i + 1 < starts.length && starts[i + 1] - starts[i] < PASS_GAP) return false;
      if (i + 2 < starts.length && starts[i + 2] - starts[i] <= 1.02) return false;
    }
    const cover = runs(t, COVERED);
    const edges = cover.flatMap(r => [r[0], r[1] - 2]);
    for (const w of edges) {
      let sum = 0;
      for (const [a, b] of cover) sum += Math.max(0, Math.min(b, w + 2) - Math.max(a, w));
      if (sum > PASS_COVER * 2) return false;
    }
    return true;
  };
  // which handovers get the full morph: the start of a line and an arrival after a quiet half second first, then the
  // rest in time order, each only while the caps hold
  type Choice = { k: number; leave: boolean; first: boolean };
  const picks: Choice[] = [];
  slots.forEach((sl, k) => {
    const prev = slots[k - 1];
    const first = !prev || !prev.touching || prev.d.lineId !== sl.d.lineId || sl.d.at - prev.d.end >= 0.5;
    picks.push({ k, leave: false, first });
    if (!sl.touching) picks.push({ k, leave: true, first: true });
  });
  const at = (pk: Choice) => (pk.leave ? slots[pk.k].d.at + slots[pk.k].time : slots[pk.k].d.at);
  for (const pk of [...picks.filter(x => x.first), ...picks.filter(x => !x.first)]) {
    const sl = slots[pk.k];
    if (pk.leave) sl.soloOut = true;
    else sl.full = true;
    // a full handover needs room to show: the new unit 4 frames to unstretch (3 when the old one stretches away over
    // 2), and the old one 2 frames to stretch away (none where it is too short, when the unstretch takes 6)
    const exitBefore = pk.k > 0 && slots[pk.k - 1].touching ? timingAt(pk.k - 1).exit : 0;
    const enter = timingAt(pk.k).enter;
    const f = (n: number) => n / fps - 1e-6;
    const touched = pk.k > 0 && slots[pk.k - 1].touching;
    const roomy = pk.leave
      ? timingAt(pk.k).exit >= f(2)
      : (enter >= f(4) || (enter >= f(3) && exitBefore >= f(2))) && (!touched || exitBefore >= f(2) || enter >= f(6));
    if (!roomy || !capsHold(at(pk))) {
      if (pk.leave) sl.soloOut = false;
      else sl.full = false;
    }
  }

  // 5. where each unit's words sit at rest
  const units: Unit[] = [];
  slots.forEach(({ d, time }, k) => {
    const { enter, exit } = timingAt(k);
    const { rows, size } = layOut(d.texts, box, o, measure, sizeFloor);
    const rowH = size * o.tall;
    const widths = rows.map(r => measure(r, size));
    const bw = Math.max(...widths);
    const bh = (rows.length - 1) * rowH * PITCH + rowH;
    const rand = rng(hash(d.id));
    units.push({
      id: d.id,
      lineId: d.lineId,
      rows: rows.map((text, r) => ({ text, x: (bw - widths[r]) / 2, y: r * rowH * PITCH, w: widths[r] })),
      size,
      block: { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh },
      words: d.words,
      ink: 0,
      from: d.at,
      enter,
      exitFrom: d.at + time - exit,
      to: d.at + time,
      slices: Array.from({ length: o.slices }, () => rand() * 2 - 1),
      reachIn: slots[k].full ? 1 : SMALL,
      reachOut: exit > 0 ? 1 : 0,
      sung: d.times,
      short: time - enter - exit < floor - 1e-9,
      room: Math.min(MAX_LETTER, Math.max(1.1, (o.axis === 'horizontal' ? region.width / bw : region.height / bh) * 1.3)),
    });
  });

  // 6. the inks: every other unit takes the other one, unless the colour would change more than 3 times in a second
  // (a change lands with a full morph at most twice a second, as full morphs do)
  const changes: number[] = [];
  const fits = (more: number[]) => {
    const c = [...changes, ...more].sort((a, b) => a - b);
    return c.every((t, m) => m + 3 >= c.length || c[m + 3] - t >= 1);
  };
  units.forEach((u, k) => {
    const prev = units[k - 1];
    if (o.swap === 'off') return;
    // the picture swap counts the picture going back to dark in a gap; the ink swap only what is drawn
    const touching = prev && prev.to >= u.from - 1e-6;
    const before: 0 | 1 = prev && (o.swap === 'ink' || touching) ? prev.ink : 0;
    const want: 0 | 1 = prev ? (prev.ink === 1 ? 0 : 1) : 0;
    const next = units[k + 1];
    const more: number[] = [];
    if (want !== before) more.push(u.from);
    if (o.swap === 'picture' && want === 1 && !(next && next.from <= u.to + 1e-6)) more.push(u.to);
    const ink = more.length === 0 || fits(more) ? want : before;
    if (ink !== before) changes.push(u.from);
    if (o.swap === 'picture' && ink === 1 && !(next && next.from <= u.to + 1e-6)) changes.push(u.to);
    u.ink = ink;
  });
  return { units, options: o, region };
};

const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

/**
 * A full morph at stretch m (0 the word at rest, 1 all bands): the letters stretch along the axis up to MAX_LETTER
 * and flatten a little across it, then fade under clean bands and ovals that grow out of them to span the region.
 */
const fullShape = (m: number, o: Options, room: number) => ({
  // the letters stretch first and stay readable through the middle of the morph, thin bands running over them; past
  // about 0.7 the bands thicken and reach across the region, and the letters fade under them
  along: 1 + (room - 1) * Math.min(1, o.morph.stretch) * smooth(0, 0.5, m),
  across: 1 - 0.25 * smooth(0.3, 1, m),
  letters: 1 - smooth(0.7, 0.95, m),
  bands: smooth(0.15, 0.7, m),
  span: smooth(0.35, 1, m),
  thick: 0.3 + 0.7 * smooth(0.55, 0.95, m),
})

/**
 * A unit's look at song time t, or null when it is not on screen. A full arrival starts as bands and ovals across the
 * region (one set for each row of letters, or a bar for each letter on the vertical axis) that shrink onto the word
 * and cross-fade into its letters, spending most of its frames in the middle of the morph; a full leaving is the same
 * in reverse. A short arrival squashes the word along the axis inside its own box and eases it back. Whole, it is at
 * rest. A pure function of t.
 */
export const poseAt = (u: Unit, o: Options, t: number): Pose | null => {
  if (!(t >= u.from && t < u.to)) return null;
  const horizontal = o.axis === 'horizontal';
  const set = (along: number, across: number, rest: Omit<Pose, 'sx' | 'sy'>): Pose =>
    horizontal ? { sx: along, sy: across, ...rest } : { sx: across, sy: along, ...rest };
  const full = (m: number, phase: 'in' | 'out', alpha: number) => {
    const f = fullShape(m, o, u.room);
    return set(f.along, f.across, { blur: 0.004 * m, slice: m, alpha, phase, m, letters: f.letters, bands: f.bands, span: f.span, thick: f.thick });
  };
  if (t < u.from + u.enter) {
    const e = clamp((t - u.from) / Math.max(1e-6, u.enter));
    if (u.reachIn < 1) {
      const m = SMALL * (1 - e) * (1 - e);
      return set(1 - m, 1, { blur: 0, slice: m, alpha: 1, phase: 'in', m, letters: 1, bands: 0, span: 0, thick: 0 });
    }
    return full(Math.pow(1 - e, IN_CURVE), 'in', 1);
  }
  if (t >= u.exitFrom) {
    const q = clamp((t - u.exitFrom) / Math.max(1e-6, u.to - u.exitFrom));
    return full(q * q, 'out', 1);
  }
  return { sx: 1, sy: 1, blur: 0, slice: 0, alpha: 1, phase: 'hold', m: 0, letters: 1, bands: 0, span: 0, thick: 0 };
};

/**
 * The bands and ovals of a unit at song time t, in frame pixels (none while it is whole or on a short handover). On
 * the horizontal axis each row of letters gives a bar along its top and its foot and an oval ring between, with
 * `echoes` thinner stripes stacked above and below; on the vertical axis each letter gives an upright rounded bar.
 * They start the length of the stretched letters and grow to span the region along the axis. Not lyric text: no box.
 */
export const bandsAt = (p: StylePlan, u: Unit, t: number): Band[] => {
  const o = p.options;
  const pose = poseAt(u, o, t);
  if (!pose || pose.bands <= 0.001) return [];
  const { block } = u;
  const mx = block.x + block.w / 2;
  const my = block.y + block.h / 2;
  const rowH = u.size * o.tall;
  const out: Band[] = [];
  if (o.axis === 'horizontal') {
    for (const r of u.rows) {
      const reach = Math.max(p.region.width * 1.15, r.w * u.room * 1.05);
      const h = rowH * pose.sy;
      const top = my + (block.y + r.y - my) * pose.sy;
      const len = r.w * pose.sx + (reach - r.w * pose.sx) * pose.span;
      const x = mx - len / 2;
      const bar = h * 0.15 * pose.thick;
      out.push({ x, y: top, w: len, h: bar, r: bar / 2, ring: 0, alpha: pose.bands });
      out.push({ x, y: top + h - bar, w: len, h: bar, r: bar / 2, ring: 0, alpha: pose.bands });
      const ovalH = h * 0.5;
      out.push({ x: x + len * 0.04, y: top + (h - ovalH) / 2, w: len * 0.92, h: ovalH, r: ovalH / 2, ring: h * 0.11 * pose.thick, alpha: pose.bands });
      for (let k = 1; k <= o.echoes; k++) {
        const thin = bar * Math.pow(0.7, k);
        const a = pose.bands * (1 - k / (o.echoes + 1)) * 0.8;
        out.push({ x, y: top - k * bar * 1.6, w: len, h: thin, r: thin / 2, ring: 0, alpha: a });
        out.push({ x, y: top + h - bar + k * bar * 1.6 + (bar - thin), w: len, h: thin, r: thin / 2, ring: 0, alpha: a });
      }
    }
  } else {
    const reach = Math.max(p.region.height * 1.15, rowH * u.room * 1.05);
    for (const r of u.rows) {
      const letters = [...r.text].filter(ch => ch.trim());
      if (!letters.length) continue;
      const step = (r.w * pose.sx) / letters.length;
      const left = mx + (block.x + r.x - mx) * pose.sx;
      const len = rowH * pose.sy + (reach - rowH * pose.sy) * pose.span;
      const w = step * 0.42 * pose.thick;
      letters.forEach((_, i) => out.push({ x: left + (i + 0.5) * step - w / 2, y: my - len / 2, w, h: len, r: w / 2, ring: 0, alpha: pose.bands }));
    }
  }
  return out;
};

/** How far the slices of a unit are pulled apart at the most, px (the box grows by it on each side). */
export const sliceReach = (u: Unit, o: Options) => (o.slices > 0 ? u.size * 0.7 * o.morph.stretch : 0);

/** What shows at song time t: each unit with its stretch at that moment. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; pose: Pose }[] =>
  p.units.flatMap(unit => {
    const pose = poseAt(unit, p.options, t);
    return pose ? [{ unit, pose }] : [];
  });

/**
 * What the style draws at song time t, in frame pixels: one box a row of what shows, the box its text is laid out in
 * with the stretch of that moment applied (scaled about the word's middle, and widened by how far its slices are
 * pulled apart), before the trailing copies and the blur; [] when nothing shows. While a word is stretched its box
 * reaches past the region (the region crops it, the look of the style).
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, pose }) => {
    const { block } = unit;
    const mx = block.x + block.w / 2;
    const my = block.y + block.h / 2;
    const spread = sliceReach(unit, p.options) * pose.slice;
    const rowH = unit.size * p.options.tall;
    return unit.rows.map(r => {
      const x = mx + (block.x + r.x - mx) * pose.sx - spread;
      const y = my + (block.y + r.y - my) * pose.sy;
      return { x, y, w: r.w * pose.sx + 2 * spread, h: rowH * pose.sy, text: r.text };
    });
  });

/**
 * The picture the style wants under its words at song time t. With `swap: 'picture'` the picture is light under a
 * word that takes the second ink (its ink is then dark) and dark otherwise; with the other swaps it is always dark,
 * under light ink. Worked out from the lines and the options alone (a stand-in measure: sizes do not change it).
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest, fps = 30): ((t: number) => PictureWant) => {
  const o = resolve(options);
  if (o.swap !== 'picture') return () => 'dark';
  const p = plan({ lines, region: { x: 0, y: 0, width: 1920, height: 1080 }, options: o, manifest, fps, measure: (s, size) => [...s].length * size * 0.55 });
  const light = p.units.filter(u => u.ink === 1);
  return t => (light.some(u => t >= u.from && t < u.to) ? 'light' : 'dark');
};
