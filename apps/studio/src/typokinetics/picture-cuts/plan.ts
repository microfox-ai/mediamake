// picture-cuts' plan: which word (or short run of words) shows when and where, and which shot the picture is in
// meanwhile, both worked out from one timeline so a word's cut and the picture's cut land on the same frame. Pure, with
// no JSX, so it is tested in node with a stand-in measure; index.tsx draws the words for the current frame and the
// video applies the picture state (`pictureOf`).
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import type { Measure, PictureGrade, PictureState, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { CASES, DEFAULTS, ENTERS, LOOKS, PLACES, SIDES, optionsOf, type Options } from './options.ts';

/** A unit is whole (in, sharp, at rest) at least this long, and the stop rule's small target adds PER_WORD a word. */
export const FLOOR = 0.25;
export const PER_WORD = 0.1;
/** A unit never takes a word sung this long or more after the word before it. */
export const MAX_GAP = 0.5;
/** A unit never takes a word that would then be drawn more than this long before it is sung. */
export const MAX_EARLY = 0.4;
/** An entrance takes 2 to 4 frames (at 30 fps), never more than a third of its unit's time. */
export const ENTER_MIN = 2 / 30;
export const ENTER_MAX = 4 / 30;
/** Cuts of the picture are at least this far apart: at most 3 changes in any second, on any song. */
export const MIN_CUT_GAP = 0.36;
/** A gap with no word of this long or more: the picture goes back to as it is. */
export const RUN_GAP = 2;
/** A flash is gone this long after its cut. */
export const FLASH_TIME = 0.1;
/** The slow push of `shot.zoom`: scale added a second, and at most. */
export const ZOOM_RATE = 0.03;
export const ZOOM_MAX = 0.08;
/** On a run too fast for a cut a unit, a cut prefers a unit this close to a beat, when one is due within BEAT_LOOK seconds. */
export const BEAT_NEAR = 0.06;
export const BEAT_LOOK = 0.35;
/** Rows sit this many times their size apart. */
const PITCH = 1.12;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    ...o,
    size: within(o.size, 0.02, 0.5, d.size),
    font: o.font || d.font,
    weight: within(o.weight, 100, 900, d.weight),
    tracking: within(o.tracking, -0.1, 1, d.tracking),
    case: inList(CASES, o.case, d.case),
    place: inList(PLACES, o.place, d.place),
    enter: { kind: inList(ENTERS, o.enter.kind, d.enter.kind), time: within(o.enter.time, 0, 1, d.enter.time) },
    hold: within(o.hold, 0, 5, d.hold),
    hero: { scale: within(o.hero.scale, 1, 2.5, d.hero.scale), colour: o.hero.colour || d.hero.colour, caps: o.hero.caps },
    shot: {
      ...o.shot,
      strength: within(o.shot.strength, 0, 1, d.shot.strength),
      looks: inList(LOOKS, o.shot.looks, d.shot.looks),
      side: inList(SIDES, o.shot.side, d.shot.side),
    },
  };
};

/** One sung word in the song's order. */
type Word = { text: string; start: number; end: number; lineIx: number; lineId: string; hero: boolean; lastOfLine: boolean; lineEnd: number };
/** What shows at once (a word, or a few joined), and from when to when: it comes in from `from` and is cut at `to`. */
export type Timed = { id: string; lineId: string; words: Word[]; from: number; to: number; enter: number; heroColour: boolean };

const bareWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].split(/\s+/)) if (w) out.add(bareWord(w));
  return out;
};

/** A line's words with their times: its own when they match its text, else spread evenly over the line. */
const timedWords = (line: LyricLine, tokens: string[]): { start: number; end: number }[] => {
  const n = tokens.length;
  const start0 = Number.isFinite(line.start) ? line.start : 0;
  const end = Math.max(Number.isFinite(line.end) ? line.end : start0, start0 + 0.4);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - start0) / n;
  let at = start0;
  return tokens.map((_, i) => {
    const start = Math.max(at, usable ? own[i].start : start0 + i * step);
    const stop = Math.max(start, usable ? own[i].end : start0 + (i + 1) * step);
    at = start;
    return { start, end: stop };
  });
};

/** How long a unit's entrance takes, given the time it is on screen: one function for the entrance and the whole time. */
export const entranceOf = (span: number, o: Options): number => {
  let base = clamp(o.enter.time, ENTER_MIN, ENTER_MAX);
  // a flash at the cut is over by the time the word is whole
  if (o.shot.flash) base = Math.max(base, FLASH_TIME);
  return Math.max(Math.min(base, span / 3), Math.min(ENTER_MIN, span / 2));
};

/** The song's words in sung order, each with its line. A line with no text is left out. */
const wordsOf = (lines: LyricLine[]): Word[] => {
  const shown = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => typeof l.text === 'string' && l.text.trim())
    .sort((a, b) => a.l.start - b.l.start || a.i - b.i)
    .map(({ l }) => l);
  const words: (Word & { order: number })[] = [];
  shown.forEach((line, lineIx) => {
    const tokens = line.text.split(/\s+/).filter(Boolean);
    const heroes = heroWords(line);
    const times = timedWords(line, tokens);
    const lineEnd = Math.max(Number.isFinite(line.end) ? line.end : 0, times[times.length - 1].end);
    tokens.forEach((text, k) =>
      words.push({
        text,
        start: Math.max(0, times[k].start),
        end: Math.max(0, times[k].end),
        lineIx,
        lineId: line.id,
        hero: heroes.has(bareWord(text)),
        lastOfLine: k === tokens.length - 1,
        lineEnd,
        order: words.length,
      }),
    );
  });
  // overlapping lines: every word keeps its place in the order it is sung
  return words.sort((a, b) => a.start - b.start || a.order - b.order);
};

/**
 * The units and their times, worked out from the lines alone (no measure, no region), so the words and the picture come
 * from the same timeline. Words are joined into units by a stop rule over the whole song: each unit is whole for 0.25 s
 * or more where it can be, near a small target (0.25 s + 0.1 s a word); a unit never takes a word sung 0.5 s or more after
 * the one before, nor one that would be drawn more than 0.4 s early; crossing a line break costs more than any gain in
 * reaching the target, so it happens only to keep a unit from falling under 0.25 s. A unit comes in when its first word
 * is sung and is cut when the next comes, or after its hold (a line's last word stays about a second, or its line's end
 * plus `hold`); a gap under 0.6 s after that is bridged. Nothing shows on the song's last frame.
 */
export const timeline = (lines: LyricLine[], o: Options, duration: number): Timed[] => {
  const w = wordsOf(lines);
  const n = w.length;
  const songEnd = Number.isFinite(duration) ? duration - 1 / 30 : Infinity;
  const endOf = (i: number, j: number) => {
    const from = w[i].start;
    const last = w[j];
    const k = j - i + 1;
    const read = last.lastOfLine ? 1 : 0.3 + 0.12 * k;
    const natural = Math.max((last.lastOfLine ? Math.max(last.end, last.lineEnd) : last.end) + o.hold, from + ENTER_MAX + read);
    const next = w[j + 1];
    const to = next && next.start <= natural + 0.6 ? next.start : natural;
    return Math.min(to, songEnd);
  };
  const costOf = (i: number, j: number) => {
    const from = w[i].start;
    const span = endOf(i, j) - from;
    const whole = span - entranceOf(span, o);
    const k = j - i + 1;
    const target = FLOOR + PER_WORD * k;
    let crossings = 0;
    for (let m = i + 1; m <= j; m++) if (w[m].lineIx !== w[m - 1].lineIx) crossings++;
    return (
      (whole < FLOOR - 1e-9 ? 5 + 20 * (FLOOR - whole) : 0) +
      Math.max(0, target - whole) +
      0.4 * Math.max(0, Math.min(whole, target + 0.6) - target) +
      0.8 * crossings +
      (k > 3 ? 3 * (k - 3) : 0)
    );
  };
  const best = new Array<number>(n + 1).fill(Infinity);
  const pick = new Array<number>(n).fill(0);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--)
    for (let j = i; j < Math.min(n, i + 5); j++) {
      if (j > i && (w[j].start - w[j - 1].start >= MAX_GAP || w[j].start - w[i].start > MAX_EARLY)) break;
      const c = costOf(i, j) + best[j + 1];
      if (c < best[i]) {
        best[i] = c;
        pick[i] = j;
      }
    }
  const units: Timed[] = [];
  const coloured: number[] = [];
  for (let i = 0; i < n; i = pick[i] + 1) {
    const j = pick[i];
    const from = w[i].start;
    const to = endOf(i, j);
    if (to - from < 1 / 60) continue;
    const words = w.slice(i, j + 1);
    // a hero's colour at most 3 times in any second: past that, a hero is only bigger
    let heroColour = false;
    if (words.some(x => x.hero) && coloured.filter(c => c > from - 1).length < 3) {
      heroColour = true;
      coloured.push(from);
    }
    units.push({ id: `${w[i].lineId}:${i}`, lineId: w[i].lineId, words, from, to, enter: entranceOf(to - from, o), heroColour });
  }
  return units;
};

/** One word placed in frame pixels (its top-left, at rest). */
export type Placed = { text: string; x: number; y: number; w: number; size: number; hero: boolean };
export type Unit = Timed & { placed: Placed[]; block: { x: number; y: number; w: number; h: number } };
export type StylePlan = { units: Unit[]; options: Options };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size' | 'hero'>): number => {
  const short = Math.min(region.width, region.height);
  return Math.min(o.size * short * 0.4, region.width / 6, region.height / 6);
};

const cased = (text: string, o: Options, hero: boolean) =>
  hero && o.hero.caps ? text.toLocaleUpperCase() : o.case === 'lower' ? text.toLocaleLowerCase() : o.case === 'upper' ? text.toLocaleUpperCase() : text;

/** A unit's words in rows that fit the box: the size given, a hero's extra size given up first, smaller only as far as it must be to fit. */
const layout = (texts: { text: string; hero: boolean }[], box: { x: number; y: number; width: number; height: number }, base: number, o: Options, measure: Measure) => {
  const widthOf = (text: string, size: number) => measure(text, size) + o.tracking * size * Math.max(0, [...text].length - 1);
  const at = (f: number, heroScale: number) => {
    const sized = texts.map(t => ({ ...t, size: base * f * (t.hero ? heroScale : 1), w: 0 }));
    for (const s of sized) s.w = widthOf(s.text, s.size);
    const rows: (typeof sized)[] = [];
    for (const s of sized) {
      const row = rows[rows.length - 1];
      const gap = measure(' ', base * f);
      if (row && row.reduce((a, x) => a + x.w, 0) + gap * row.length + s.w <= box.width) row.push(s);
      else rows.push([s]);
    }
    const widths = rows.map(r => r.reduce((a, x) => a + x.w, 0) + measure(' ', base * f) * (r.length - 1));
    const heights = rows.map(r => Math.max(...r.map(x => x.size)));
    const h = heights.reduce((a, x) => a + x, 0) * PITCH - (PITCH - 1) * heights[heights.length - 1];
    return { rows, widths, heights, h, w: Math.max(...widths), gap: measure(' ', base * f) };
  };
  // too big for the box: a hero word gives up its extra size first (the contrast), then every word gets smaller together
  let f = 1;
  let heroScale = o.hero.scale;
  let l = at(f, heroScale);
  while ((l.w > box.width || l.h > box.height) && f > 0.02) {
    if (heroScale > 1) heroScale = Math.max(1, heroScale * 0.94);
    else f *= 0.94;
    l = at(f, heroScale);
  }
  return l;
};

/**
 * The units of `timeline`, each laid out: its words in a row (two or more when it must) at one size, a hero word bigger,
 * centred in the region or low in it. Sizes come from the region. A line with no text is left out; word times are not
 * needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const short = Math.min(region.width, region.height);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const base = Math.max(o.size * short, 0.045 * short);
  const units = timeline(lines, o, manifest.audio?.duration ?? Infinity).map((u): Unit => {
    const l = layout(
      u.words.map(x => ({ text: cased(x.text, o, x.hero), hero: x.hero })),
      box,
      base,
      o,
      measure,
    );
    const top = o.place === 'low' ? Math.max(box.y, box.y + box.height * 0.92 - l.h) : box.y + (box.height - l.h) / 2;
    const placed: Placed[] = [];
    let y = top;
    l.rows.forEach((row, r) => {
      let x = box.x + (box.width - l.widths[r]) / 2;
      for (const s of row) {
        placed.push({ text: s.text, x, y: y + l.heights[r] - s.size, w: s.w, size: s.size, hero: s.hero });
        x += s.w + l.gap;
      }
      y += l.heights[r] * PITCH;
    });
    return { ...u, placed, block: { x: box.x + (box.width - l.w) / 2, y: top, w: l.w, h: l.h } };
  });
  return { units, options: o };
};

/** A unit's look at song time t: how far in (0 to 1), its opacity and scale; null when it does not show. */
export const poseAt = (u: Timed, t: number, o: Pick<Options, 'enter'>): { k: number; opacity: number; scale: number } | null => {
  if (t < u.from || t >= u.to) return null;
  const k = u.enter > 0 ? clamp((t - u.from) / u.enter) : 1;
  if (o.enter.kind === 'fade') return k > 0 ? { k, opacity: k, scale: 1 } : null;
  const e = 1 - k;
  return { k, opacity: 0.35 + 0.65 * k, scale: 1 + 0.14 * e * e };
};

/** What shows at song time t: each unit with its pose. */
export const liveAt = (p: StylePlan, t: number) =>
  p.units.flatMap(unit => {
    const pose = poseAt(unit, t, p.options);
    return pose ? [{ unit, pose }] : [];
  });

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the upright box it is laid out in
 * with the pop's scale of that moment applied about the unit's middle, before the shadow; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, pose }) => {
    const mx = unit.block.x + unit.block.w / 2;
    const my = unit.block.y + unit.block.h / 2;
    const s = pose.scale;
    return unit.placed.map(w => ({ x: mx + (w.x - mx) * s, y: my + (w.y - my) * s, w: w.w * s, h: w.size * s, text: w.text }));
  });

/**
 * The re-crops a shot can take: scales a step of 0.11 apart, and focus points on the words' side of the frame. A re-crop
 * is a scale about its focus point, so what is under the words is that side's own picture, nearer, and the rest of the
 * picture (a subject on the other side) moves away from the words instead of into them.
 */
export const SCALES = [1.06, 1.17, 1.28, 1.39];
const FOCUS: Record<Options['shot']['side'], [number, number][]> = {
  right: [[0.64, 0.32], [0.76, 0.5], [0.64, 0.68], [0.78, 0.3], [0.78, 0.7], [0.7, 0.5]],
  left: [[0.36, 0.32], [0.24, 0.5], [0.36, 0.68], [0.22, 0.3], [0.22, 0.7], [0.3, 0.5]],
  centre: [[0.5, 0.36], [0.5, 0.64], [0.36, 0.5], [0.64, 0.5], [0.42, 0.42], [0.58, 0.58]],
};
/** The colour looks a shot can take, mild enough that the picture still reads as itself; most darken it a little. */
export const GRADES: Record<Options['shot']['looks'], PictureGrade[]> = {
  mixed: [
    { brightness: 0.92 },
    { hue: -18, saturate: 0.85, brightness: 0.9 },
    { hue: 14, saturate: 1.15, brightness: 0.92 },
    { contrast: 1.25, brightness: 0.86 },
    { saturate: 0.25, contrast: 1.1, brightness: 0.9 },
  ],
  mono: [
    { saturate: 0, contrast: 1.2, brightness: 0.9 },
    { saturate: 0, contrast: 1.45, brightness: 0.8 },
    { saturate: 0, contrast: 1.05 },
    { saturate: 0, contrast: 1.6, brightness: 0.75 },
  ],
  warm: [
    { hue: 22, saturate: 1.3, brightness: 0.9 },
    { hue: 30, saturate: 1.4, contrast: 1.15, brightness: 0.85 },
    { hue: 12, saturate: 1.2, brightness: 0.95 },
    { hue: 26, saturate: 0.9, contrast: 1.3, brightness: 0.85 },
  ],
};

/** A shot of the picture: from its cut to the next (or to its return to the picture as it is), its framing and look. */
export type Shot = { from: number; to: number; scale: number; x: number; y: number; look: number };

/**
 * The picture's shots over the units. A run of units with no gap of 2 s or more between them cuts on its first unit
 * and then on every unit whose cut keeps 0.36 s from the last change (so at most 3 changes in any second); a unit too
 * soon holds the shot (its words still change). With beats, a cut due off the beat waits for a unit on the beat within
 * 0.35 s. After a run the picture goes back to as it is, as the last word is cut (or once 0.36 s have passed since the
 * last cut). Each shot differs from the one before in framing (another focus, a scale step of 0.11 or more) and look.
 */
export const shotsOf = (units: Timed[], o: Options, manifest: Manifest): Shot[] => {
  const beats = (manifest.beats?.list ?? []).map(b => (typeof b === 'number' ? b : b?.t)).filter((b): b is number => Number.isFinite(b));
  const onBeat = (t: number) => beats.some(b => Math.abs(b - t) <= BEAT_NEAR);
  const shots: Shot[] = [];
  const focus = FOCUS[o.shot.side];
  const grades = GRADES[o.shot.looks];
  let lastChange = -Infinity;
  let prev: Shot | undefined;
  const open = (u: Timed) => {
    const r = rng(hash(`${u.id}|${u.words.map(w => w.text).join(' ')}|${shots.length}`));
    const other = (count: number, not: number | undefined) => {
      const k = Math.floor(r() * (not === undefined ? count : count - 1));
      return not !== undefined && k >= not ? k + 1 : k;
    };
    const si = other(SCALES.length, prev ? SCALES.indexOf(prev.scale) : undefined);
    const fi = other(focus.length, prev ? focus.findIndex(([x, y]) => x === prev!.x && y === prev!.y) : undefined);
    const shot: Shot = { from: u.from, to: Infinity, scale: SCALES[si], x: focus[fi][0], y: focus[fi][1], look: other(grades.length, prev?.look) };
    if (prev && prev.to === Infinity) prev.to = u.from;
    shots.push(shot);
    prev = shot;
    lastChange = u.from;
  };
  units.forEach((u, q) => {
    const before = units[q - 1];
    const newRun = !before || u.from - before.to >= RUN_GAP;
    if (newRun && prev && prev.to === Infinity) {
      prev.to = Math.max(before.to, lastChange + MIN_CUT_GAP);
      lastChange = prev.to;
    }
    if (newRun) return open(u);
    if (u.from - lastChange < MIN_CUT_GAP - 1e-9) return;
    if (beats.length && !onBeat(u.from) && units.slice(q + 1).some(v => v.from - u.from <= BEAT_LOOK && v.from - lastChange >= MIN_CUT_GAP && onBeat(v.from))) return;
    open(u);
  });
  const last = units[units.length - 1];
  if (prev && prev.to === Infinity && last) prev.to = Math.max(last.to, lastChange + MIN_CUT_GAP);
  return shots;
};

/** The picture state of a shot at song time t (t inside it), or null when no part of `shot` is on. */
export const shotState = (s: Shot, t: number, o: Options): PictureState | null => {
  const state: PictureState = {};
  if (o.shot.crop || o.shot.zoom) {
    const anchor = FOCUS[o.shot.side][5];
    const scale = (o.shot.crop ? s.scale : 1.02) + (o.shot.zoom ? Math.min(ZOOM_MAX, ZOOM_RATE * Math.max(0, t - s.from)) : 0);
    state.cut = { scale, x: o.shot.crop ? s.x : anchor[0], y: o.shot.crop ? s.y : anchor[1] };
  }
  if (o.shot.grade) state.grade = GRADES[o.shot.looks][s.look];
  const k = t - s.from;
  if (o.shot.flash && o.shot.strength > 0 && k < FLASH_TIME) state.flash = o.shot.strength * (1 - k / FLASH_TIME);
  return Object.keys(state).length ? state : null;
};

/**
 * The style's `picture`: what the picture does at each moment, from the same timeline as the words (a score's options
 * as given; merged and checked here). Null (the picture as it is) before the first word, after the last and across
 * gaps of 2 s or more.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const o = resolve(optionsOf(options));
  const shots = shotsOf(timeline(lines, o, manifest.audio?.duration ?? Infinity), o, manifest);
  return (t: number): PictureWant => {
    let lo = 0;
    let hi = shots.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (shots[mid].from <= t) lo = mid + 1;
      else hi = mid - 1;
    }
    const s = shots[hi];
    return s && t < s.to ? shotState(s, t, o) : null;
  };
};
