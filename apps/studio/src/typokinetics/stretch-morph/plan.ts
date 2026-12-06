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
};
export type StylePlan = { units: Unit[]; options: Options };

/** The stretch of a unit at a moment: its scale across and up, how smeared it is, and how far its slices are pulled apart. */
export type Pose = { sx: number; sy: number; blur: number; slice: number; alpha: number; phase: 'in' | 'hold' | 'out'; /** 0 at rest, 1 at the most stretched. */ m: number };

/** Rows sit this many times their height apart. */
const PITCH = 1.02;
/** A beat this close to a word's time moves its arrival onto the beat. */
const BEAT_SNAP = 0.08;
/** A unit whose next one comes this much after it has been read leaves by its own stretch instead of being cut. */
const BIG_GAP = 0.8;
/** No word is drawn smaller than this share of the region's shorter side. */
const FLOOR = 0.045;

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
    shade: isColour(o.shade) ? o.shade : DEFAULTS.shade,
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
    join: within(o.join, 0, 1, DEFAULTS.join),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

/**
 * The one timing of a unit that is up for `time` seconds and holds `words` words: how long it unstretches, stays whole
 * and stretches away. The morph lengths are upper bounds that give way to the song: the stretch-away shortens first
 * (to none), then the unstretch (to 2 frames if it must, and never more than a third of the unit). The whole time is
 * the reading time (0.3 s and 0.12 s a word) when the song allows, at least `floor` when it can be had. The grouping
 * and the drawing both use this.
 */
export const timingOf = (time: number, words: number, o: Pick<Options, 'morph'>, fps: number, floor: number) => {
  const read = 0.3 + 0.12 * words;
  let enter = Math.max(1 / fps, Math.min(o.morph.in, time / 3));
  // a unit that would miss its whole floor unstretches over 2 frames at most
  if (time - enter < floor) enter = Math.min(enter, 2 / fps);
  const exit = Math.min(o.morph.out, Math.max(0, time - enter - read));
  return { enter, exit, whole: time - enter - exit };
};

/** A line's words with their start and end times: the words' own when they match the text, else spread evenly over the line. */
const timedWords = (line: LyricLine, n: number): { start: number; end: number }[] => {
  const end = Math.max(line.end, line.start + 0.4);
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

type Draft = { id: string; lineId: string; texts: string[]; at: number; end: number; words: number };

/**
 * A unit for each word of a line, the word filling the region. Words join into short units of 2 or 3 (more only when
 * the song is that fast) where a word alone could not stay whole for `join` seconds, or is under a small target
 * (0.25 s whole and 0.1 s a word) and taking the next word brings it closer. Each unit arrives at its word's time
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
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  /** The least whole time, joining or not. */
  const floor = o.join <= 0 ? 0 : Math.min(o.join, 0.25);
  /** The small target a unit is joined toward while it is under it: the floor and 0.1 s a word. */
  const target = (n: number) => (o.join <= 0 ? 0 : o.join + 0.1 * n);
  const wholeOf = (time: number, n: number) => timingOf(time, n, o, fps, floor).whole;
  const caps = (s: string) => (o.caps ? s.toLocaleUpperCase() : s);

  // 1. what fills the region at once, and when it arrives
  const drafts: Draft[] = [];
  shown.forEach((line, li) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const times = timedWords(line, raw.length);
    const nextLine = shown[li + 1];
    const nextLineAt = nextLine ? snap(timedWords(nextLine, nextLine.text.split(/\s+/).filter(Boolean).length)[0].start) : Infinity;
    /** How long the unit of words i..j can be up: until the next word, the last until the next line. */
    const timeOf = (i: number, j: number) => (j + 1 < raw.length ? times[j + 1].start - times[i].start : nextLineAt - times[i].start);
    const wholeAt = (i: number, j: number) => wholeOf(timeOf(i, j), j - i + 1);
    /** Whether the words from `from` to the end can form units that each get the floor. */
    const restForms = (from: number) => {
      let i = from;
      const out: { i: number; j: number }[] = [];
      while (i < raw.length) {
        let j = i;
        while (j + 1 < raw.length && wholeAt(i, j) < floor - 1e-9) j++;
        out.push({ i, j });
        i = j + 1;
      }
      while (out.length > 1 && wholeAt(out[out.length - 1].i, out[out.length - 1].j) < floor - 1e-9) out[out.length - 2].j = out.pop()!.j;
      return out.every(g => wholeAt(g.i, g.j) >= floor - 1e-9);
    };
    const groups: { i: number; j: number }[] = [];
    let i = 0;
    while (i < raw.length) {
      let j = i;
      while (j + 1 < raw.length) {
        const whole = wholeAt(i, j);
        const n = j - i + 1;
        // too short to be whole for the floor: it takes the next word
        if (whole < floor - 1e-9) {
          j++;
          continue;
        }
        // under its small target (units joined this way stop at 3 words), the next word brings it closer, and the rest of the line still forms its own units
        const deficit = target(n) - whole;
        if (n < 3 && deficit > 0 && Math.max(0, target(n + 1) - wholeAt(i, j + 1)) < deficit && (j + 2 >= raw.length || restForms(j + 1))) {
          j++;
          continue;
        }
        break;
      }
      groups.push({ i, j });
      i = j + 1;
    }
    // a last unit too short for its floor joins the one before it
    while (groups.length > 1 && wholeAt(groups[groups.length - 1].i, groups[groups.length - 1].j) < floor - 1e-9) groups[groups.length - 2].j = groups.pop()!.j;
    const made: Draft[] = groups.map(({ i, j }, k) => ({
      id: `${line.id}:${k}`,
      lineId: line.id,
      texts: raw.slice(i, j + 1).map(caps),
      at: times[i].start,
      end: j === raw.length - 1 ? Math.max(line.end, times[j].end) : times[j].end,
      words: j - i + 1,
    }));
    // arrivals move onto beats, but never so that a unit loses much of the time it was given
    made.forEach((d, k) => {
      const s = snap(d.at);
      const prev = made[k - 1]?.at ?? -Infinity;
      const next = made[k + 1]?.at ?? nextLineAt;
      const margin = 0.375;
      d.at = s !== d.at && s - prev >= Math.min(margin, d.at - prev) && next - s >= Math.min(margin, next - d.at) ? s : Math.max(0, d.at);
    });
    drafts.push(...made);
  });

  // 2. a line cuts off the line before it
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

  // 3. when each is up, and where its words sit at rest
  const units: Unit[] = [];
  kept.forEach((d, k) => {
    const nextAt = kept[k + 1]?.at ?? Infinity;
    const limit = Math.min(cutoffOf(d.lineId), songEnd);
    const read = 0.3 + 0.12 * d.words;
    const own = d.at + o.morph.in + Math.max(read, o.hold, d.end - d.at - o.morph.in);
    // the next unit arrives soon after it has been read: it stretches away just before; else it leaves on its own
    let time = nextAt <= own + o.morph.out + BIG_GAP ? nextAt - d.at : own + o.morph.out - d.at;
    time = Math.min(time, limit - d.at);
    if (time < 2 / fps) return;
    const { enter, exit } = timingOf(time, d.words, o, fps, floor);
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
    });
  });

  // 4. the inks: every other unit takes the other one, unless the colour would change more than 3 times in a second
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
  return { units, options: o };
};

/** How far the letters stretch at the most, along the axis and across it, as the word comes in. */
const enterScale = (o: Options) => ({ along: 1 + 11 * o.morph.stretch, across: 1 + 0.9 * o.morph.stretch });

/**
 * A unit's stretch at song time t, or null when it is not on screen. Coming in, it starts as the word blown up far
 * along the axis (its letters are bands and ovals across the region) and unstretches into the word, fast then
 * settling; whole, it is at rest; going, it flattens into a thin band along the axis. A pure function of t.
 */
export const poseAt = (u: Unit, o: Options, t: number): Pose | null => {
  if (!(t >= u.from && t < u.to)) return null;
  const horizontal = o.axis === 'horizontal';
  const set = (along: number, across: number, rest: Omit<Pose, 'sx' | 'sy'>): Pose =>
    horizontal ? { sx: along, sy: across, ...rest } : { sx: across, sy: along, ...rest };
  if (t < u.from + u.enter) {
    const e = clamp((t - u.from) / Math.max(1e-6, u.enter));
    const m = Math.pow(1 - e, 3);
    const s = enterScale(o);
    return set(1 + (s.along - 1) * m, 1 + (s.across - 1) * m, { blur: 0.015 * m, slice: m, alpha: 1, phase: 'in', m });
  }
  if (t >= u.exitFrom) {
    const q = clamp((t - u.exitFrom) / Math.max(1e-6, u.to - u.exitFrom));
    const m = q * q;
    return set(1 + 0.6 * o.morph.stretch * m, 1 - 0.9 * m, { blur: 0.012 * m, slice: m, alpha: 1 - 0.3 * q, phase: 'out', m });
  }
  return { sx: 1, sy: 1, blur: 0, slice: 0, alpha: 1, phase: 'hold', m: 0 };
};

/**
 * The copies that trail a stretch (the slit-scan smear), nearest first: coming in, copies each a step bigger than the
 * word (drawn in turn in its ink and in the shade, their rims stack into bands and rings round the letters); going,
 * copies between the flat band and the word at rest, where it has just been. None while the word is whole. A pure
 * function of t.
 */
export const echoesAt = (u: Unit, o: Options, t: number): Pose[] => {
  const now = poseAt(u, o, t);
  if (!now || now.phase === 'hold' || o.echoes <= 0 || now.m < 0.01) return [];
  const horizontal = o.axis === 'horizontal';
  const along = horizontal ? now.sx : now.sy;
  const across = horizontal ? now.sy : now.sx;
  return Array.from({ length: o.echoes }, (_, i) => {
    const k = i + 1;
    const grow = 1 + 0.1 * k * Math.sqrt(now.m);
    const a = now.phase === 'in' ? along * grow : along;
    const c = now.phase === 'in' ? across * grow : across + (1 - across) * (k / (o.echoes + 1));
    return horizontal ? { ...now, sx: a, sy: c } : { ...now, sx: c, sy: a };
  });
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
