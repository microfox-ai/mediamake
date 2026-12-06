// picture-cuts' plan: which word (or short run of words) shows when and where, and which shot the picture is in
// meanwhile, both worked out from one timeline so a word's cut and the picture's cut land on the same frame. Pure, with
// no JSX, so it is tested in node with a stand-in measure; index.tsx draws the words for the current frame and the
// video applies the picture state (`pictureOf`).
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import type { Measure, PictureGrade, PictureState, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { CASES, DEFAULTS, ENTERS, LOOKS, PLACES, optionsOf, type Options } from './options.ts';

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
/** A line's last unit may stay this long into the next line (which then comes this much late) to be whole. */
export const STAY = 0.2;
/** The push of `shot.zoom`: scale added a second, and at most in one shot (never past what keeps `shot.keep` in frame). */
export const ZOOM_RATE = 0.12;
export const ZOOM_MAX = 0.2;
/** A kept box that leaves less room than this (scale over 1) leaves none: the crop does nothing, a cut is its look and flash alone. */
export const NO_ROOM = 0.03;
/** With the push on, a wide shot starts at least this far under its largest scale: 0.4 s of push. */
export const PUSH_ROOM = 0.05;
/** On a run too fast for a cut a unit, a cut prefers a unit this close to a beat, when one is due within BEAT_LOOK seconds. */
export const BEAT_NEAR = 0.06;
export const BEAT_LOOK = 0.35;
/** Rows sit this many times their size apart. */
const PITCH = 1.12;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);

/**
 * A kept box as the plan trusts it: a side left out or not a number is the default's, each held to 0..1; a box under
 * 0.05 wide or high is the default box.
 */
const keepOf = (given: unknown): Options['shot']['keep'] => {
  const d = DEFAULTS.shot.keep;
  const g = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>;
  const side = (k: keyof typeof d) => (typeof g[k] === 'number' && Number.isFinite(g[k]) ? clamp(g[k] as number) : d[k]);
  const box = { x0: side('x0'), y0: side('y0'), x1: side('x1'), y1: side('y1') };
  return box.x1 - box.x0 >= 0.05 && box.y1 - box.y0 >= 0.05 ? box : { ...d };
};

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
      keep: keepOf(o.shot.keep),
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
  const base = clamp(o.enter.time, ENTER_MIN, ENTER_MAX);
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
 * the one before, nor one that would be drawn more than 0.4 s early. A unit comes in when its first word is sung and is
 * cut when the next comes, or after its hold (a line's last word stays about a second, or its line's end plus `hold`); a
 * gap under 0.6 s after that is bridged. Nothing shows on the song's last frame.
 *
 * A line break is the preferred boundary. A line's last unit that would be whole under 0.25 s first stays into the next
 * line, up to 0.2 s (the next line's first unit then comes that much late, and the stay never follows a late start, so
 * lateness never grows), when the next line can still make a whole unit of its own words after it. A unit crosses a
 * line break only when neither of those is whole: the hard part of the stop rule. The best plan of the whole song is
 * found at once (it looks ahead, so a unit never stops inside a line where the rest of the line cannot stand alone).
 */
export const timeline = (lines: LyricLine[], o: Options, duration: number): Timed[] => {
  const w = wordsOf(lines);
  const n = w.length;
  const songEnd = Number.isFinite(duration) ? duration - 1 / 30 : Infinity;
  const sameLine = (a: number, b: number) => w[a].lineIx === w[b].lineIx;
  /** Where a unit of words i to j drawn from `from` is cut, with no stay. */
  const endOf = (i: number, j: number, from: number) => {
    const last = w[j];
    const k = j - i + 1;
    const read = last.lastOfLine ? 1 : 0.3 + 0.12 * k;
    const natural = Math.max((last.lastOfLine ? Math.max(last.end, last.lineEnd) : last.end) + o.hold, from + ENTER_MAX + read);
    const next = w[j + 1];
    const to = next && next.start <= natural + 0.6 ? next.start : natural;
    return Math.min(to, songEnd);
  };
  const wholeOf = (from: number, to: number) => to - from - entranceOf(to - from, o);
  /** Word j may join a unit that starts with word i, drawn from `from`. */
  const joins = (i: number, j: number, from: number) => j === i || (w[j].start - w[j - 1].start < MAX_GAP && w[j].start - from <= MAX_EARLY + 1e-9);
  /** The next line can make a whole unit of its own words from word m, drawn `late` after it is sung. */
  const standsAlone = (m: number, late: number) => {
    const from = w[m].start + late;
    for (let j = m; j < Math.min(n, m + 5) && sameLine(j, m) && joins(m, j, from); j++) if (wholeOf(from, endOf(m, j, from)) >= FLOOR - 1e-9) return true;
    return false;
  };
  /** How long a line's last unit (words i to j, drawn from `from`) stays into the next line to be whole, or null. */
  const stayOf = (i: number, j: number, from: number): number | null => {
    const next = w[j + 1];
    if (from > w[i].start + 1e-9 || !next || sameLine(j, j + 1) || endOf(i, j, from) !== next.start) return null;
    if (wholeOf(from, next.start) >= FLOOR - 1e-9) return null;
    for (let k = 1; k <= Math.round(STAY * 240); k++) {
      const stay = k / 240;
      if (next.start + stay > songEnd) return null;
      if (wholeOf(from, next.start + stay) >= FLOOR - 1e-9) return standsAlone(j + 1, stay) ? stay : null;
    }
    return null;
  };
  /** Words i to j may cross their line breaks: at each break, the unit stopped there is not whole, even with a stay. */
  const mayCross = (i: number, j: number, from: number) => {
    for (let m = i + 1; m <= j; m++) if (!sameLine(m - 1, m) && (wholeOf(from, endOf(i, m - 1, from)) >= FLOOR - 1e-9 || stayOf(i, m - 1, from) !== null)) return false;
    return true;
  };
  const costOf = (from: number, to: number, k: number, crossings: number, late: number) => {
    const whole = wholeOf(from, to);
    const target = FLOOR + PER_WORD * k;
    return (
      (whole < FLOOR - 1e-9 ? 5 + 20 * (FLOOR - whole) : 0) +
      Math.max(0, target - whole) +
      0.4 * Math.max(0, Math.min(whole, target + 0.6) - target) +
      0.8 * crossings +
      (k > 3 ? 3 * (k - 3) : 0) +
      // a tie goes to the shorter unit (a word a cut where it can be)
      0.02 * (k - 1) +
      0.5 * late
    );
  };
  type Step = { cost: number; j: number; to: number; late: number };
  const memo = new Map<number, Step>();
  /** The best plan of the words from i on, its first unit drawn `late` after word i is sung. */
  const best = (i: number, late: number): Step => {
    if (i >= n) return { cost: 0, j: n, to: 0, late: 0 };
    const key = i * 512 + Math.round(late * 240);
    const known = memo.get(key);
    if (known) return known;
    const from = w[i].start + late;
    let out: Step = { cost: Infinity, j: i, to: endOf(i, i, from), late: 0 };
    for (const strict of [true, false]) {
      for (let j = i; j < Math.min(n, i + 5) && joins(i, j, from); j++) {
        let crossings = 0;
        for (let m = i + 1; m <= j; m++) if (!sameLine(m - 1, m)) crossings++;
        if (strict && crossings && !mayCross(i, j, from)) continue;
        const stay = stayOf(i, j, from);
        const ends: [number, number][] = [[endOf(i, j, from), 0]];
        if (stay !== null) ends.push([w[j + 1].start + stay, stay]);
        for (const [to, nextLate] of ends) {
          if (to - from < 1 / 60) continue;
          const c = costOf(from, to, j - i + 1, crossings, late) + best(j + 1, nextLate).cost;
          if (c < out.cost) out = { cost: c, j, to, late: nextLate };
        }
      }
      if (Number.isFinite(out.cost)) break;
    }
    memo.set(key, out);
    return out;
  };
  // fill the table from the end, so the recursion stays shallow
  for (let i = n - 1; i >= 0; i--) best(i, 0);
  const units: Timed[] = [];
  const coloured: number[] = [];
  for (let i = 0, late = 0; i < n; ) {
    const step = best(i, late);
    const from = w[i].start + late;
    const words = w.slice(i, step.j + 1);
    i = step.j + 1;
    late = step.late;
    if (!Number.isFinite(step.cost)) continue;
    // a hero's colour at most 3 times in any second: past that, a hero is only bigger
    let heroColour = false;
    if (words.some(x => x.hero) && coloured.filter(c => c > from - 1).length < 3) {
      heroColour = true;
      coloured.push(from);
    }
    units.push({ id: `${words[0].lineId}:${i - words.length}`, lineId: words[0].lineId, words, from, to: step.to, enter: entranceOf(step.to - from, o), heroColour });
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
  const units = cutsOf(lines, o, manifest).units.map((u): Unit => {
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
 * The framings a shot can take. A framing is a scale about a focus point (frame fractions): a point p of the picture
 * lands at f + (p − f)·s. Its scale is never more than keeps the whole `shot.keep` box in frame (so the subject never
 * leaves it), nor more than MAX_SCALE. Focus points spread over the frame (left, right, high, low, centre), with more
 * inside the kept box, so the tightest framings close in on it.
 */
export const MAX_SCALE = 1.4;
export const SCALE_STEPS = [1, 1.04, 1.08, 1.12, 1.16, 1.2, 1.24, 1.28, 1.32, 1.36, 1.4];
const FOCUS_X = [0.2, 0.35, 0.5, 0.65, 0.8];
const FOCUS_Y = [0.25, 0.5, 0.75];
/** Two shots in a row differ by at least this scale step and move the picture by at least this share of the frame. */
export const MIN_SCALE_STEP = 0.08;
export const MIN_MOVE = 0.08;
export type Framing = { scale: number; x: number; y: number };
type Keep = Options['shot']['keep'];

/** The largest scale about f (one axis) that keeps a..b inside 0..1. */
const axisBound = (f: number, a: number, b: number) => Math.min(f > a ? f / (f - a) : Infinity, b > f ? (1 - f) / (b - f) : Infinity);
/** The largest scale about (x, y) that keeps the whole kept box in frame (at most MAX_SCALE, at least 1). */
export const scaleBound = (x: number, y: number, keep: Keep) => Math.max(1, Math.min(MAX_SCALE, axisBound(x, keep.x0, keep.x1), axisBound(y, keep.y0, keep.y1)));
/** How far a cut from framing a to framing b moves the picture: the largest move of a frame corner's picture point, in frame fractions. */
export const framingMove = (a: Framing, b: Framing) =>
  Math.max(...[0, 1].flatMap(p => [p * (a.scale - b.scale) + a.x * (1 - a.scale) - b.x * (1 - b.scale), p * (a.scale - b.scale) + a.y * (1 - a.scale) - b.y * (1 - b.scale)]).map(Math.abs));
/** Every framing for a kept box: each focus point with each scale step it allows and its largest (the uncropped picture once). */
export const framingsOf = (keep: Keep): (Framing & { top: number })[] => {
  const cx = (keep.x0 + keep.x1) / 2;
  const cy = (keep.y0 + keep.y1) / 2;
  const qx = (keep.x1 - keep.x0) / 4;
  const qy = (keep.y1 - keep.y0) / 4;
  const points: [number, number][] = [...FOCUS_X.flatMap(x => FOCUS_Y.map((y): [number, number] => [x, y])), [cx, cy], [cx - qx, cy], [cx + qx, cy], [cx, cy - qy], [cx, cy + qy]];
  const out: (Framing & { top: number })[] = [{ scale: 1, x: cx, y: cy, top: scaleBound(cx, cy, keep) }];
  for (const [x, y] of points) {
    const top = scaleBound(x, y, keep);
    for (const scale of SCALE_STEPS) if (scale > 1 && scale < top - 0.02) out.push({ scale, x, y, top });
    if (top > 1.02) out.push({ scale: top, x, y, top });
  }
  return out;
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

/** A shot of the picture: from its cut to the next (or to its return to the picture as it is), its framing, the scale its push or pull moves toward (`top`) and its look. */
export type Shot = Framing & { from: number; to: number; top: number; look: number };

/** A shot's framing at song time t: its own, moved toward `top` with `shot.zoom` (in on a wide shot, out on a tight one; never past what keeps the kept box in frame). */
export const framingAt = (s: Shot, t: number, o: Options): Framing => ({
  scale: o.shot.zoom ? s.scale + Math.sign(s.top - s.scale) * Math.min(ZOOM_RATE * Math.max(0, t - s.from), ZOOM_MAX, Math.abs(s.top - s.scale)) : s.scale,
  x: s.x,
  y: s.y,
});

/**
 * The picture's shots over the units. A run of units with no gap of 2 s or more between them cuts on its first unit
 * and then on every unit whose cut keeps 0.36 s from the last change (so at most 3 changes in any second); a unit too
 * soon holds the shot (its words still change). With beats, a cut due off the beat waits for a unit on the beat within
 * 0.35 s. After a run the picture goes back to as it is, as the last word is cut (or once 0.36 s have passed since the
 * last cut). Every cut changes the framing and the look together. The framings go wide (the lowest quarter of the room
 * the kept box leaves) and tight (its top quarter) in turn, each the farthest from how the shot before ended among its
 * kind (seeded from the text among the near-farthest), tight ones toward another part of the box each time; on the
 * default box a cut moves the picture's far corner by 0.087 of the frame (0.095 is the most that box allows). With the
 * push, a wide shot pushes in and a tight one pulls out, by a third of the room at most, so the next cut still jumps.
 * A box that leaves no room (NO_ROOM) is never re-framed: a cut is its look and flash alone.
 */
export const shotsOf = (units: Timed[], o: Options, manifest: Manifest): Shot[] => {
  const beats = (manifest.beats?.list ?? []).map(b => (typeof b === 'number' ? b : b?.t)).filter((b): b is number => Number.isFinite(b));
  const onBeat = (t: number) => beats.some(b => Math.abs(b - t) <= BEAT_NEAR);
  const shots: Shot[] = [];
  const keep = o.shot.keep;
  const cx = (keep.x0 + keep.x1) / 2;
  const cy = (keep.y0 + keep.y1) / 2;
  const framings = framingsOf(keep);
  const grades = GRADES[o.shot.looks];
  // the room the kept box leaves: wide framings sit in its lowest quarter, tight ones in its top quarter
  const most = Math.max(...framings.map(f => f.top));
  const room = most - 1;
  const roomless = room < NO_ROOM;
  const wide = framings.filter(f => f.scale <= 1 + room / 4 + 1e-9);
  const tight = framings.filter(f => f.scale >= 1 + (3 * room) / 4 - 1e-9);
  let lastTight: Framing | undefined;
  let lastChange = -Infinity;
  let prev: Shot | undefined;
  const open = (u: Timed) => {
    const r = rng(hash(`${u.id}|${u.words.map(w => w.text).join(' ')}|${shots.length}`));
    if (prev && prev.to === Infinity) prev.to = u.from;
    let framing: Framing;
    let top: number;
    if (!o.shot.crop || roomless) {
      framing = { scale: 1, x: cx, y: cy };
      top = roomless ? 1 : scaleBound(cx, cy, keep);
    } else {
      // wide and tight in turn, from how the shot before ended: the picture jumps by all the room the box leaves
      const was = prev ? framingAt(prev, prev.to, o) : undefined;
      const farFrom = (list: Framing[], from: Framing | undefined) => Math.max(...list.map(f => (from ? framingMove(f, from) : 1)));
      // with the push on, a wide shot has room to push in where the box allows it
      const wides = o.shot.zoom && wide.some(f => f.top - f.scale >= PUSH_ROOM) ? wide.filter(f => f.top - f.scale >= PUSH_ROOM) : wide;
      // a tight framing the next wide one can still jump far from (one off the box's middle has less room)
      const reach = (f: Framing) => farFrom(wides, o.shot.zoom ? { ...f, scale: f.scale - room / 3 } : f);
      const best = Math.max(...tight.map(reach));
      const tights = tight.filter(f => reach(f) >= Math.min(best, MIN_MOVE) - 1e-9);
      const goTight = !was || farFrom(tights, was) > farFrom(wides, was) + 1e-9 || (farFrom(tights, was) > farFrom(wides, was) - 1e-9 && was.scale < 1 + room / 2);
      const pool = goTight ? tights : wides;
      const moves = pool.map(f => (was ? framingMove(f, was) : 1));
      const far = Math.max(...moves);
      let near = pool.filter((_, i) => moves[i] >= Math.max(0.9 * far, Math.min(far, MIN_MOVE)) - 1e-9);
      // tight framings close in on another part of the box each time: toward the corner opposite the last one
      if (goTight && lastTight) {
        const away = (f: Framing) => Math.hypot(f.x - lastTight!.x, f.y - lastTight!.y);
        const farthest = Math.max(...near.map(away));
        near = near.filter(f => away(f) >= farthest - 0.05 - 1e-9);
      }
      const pick = near[Math.floor(r() * near.length)];
      framing = { scale: pick.scale, x: pick.x, y: pick.y };
      if (goTight) lastTight = framing;
      // with the push on, a wide shot pushes in and a tight one pulls out, over at most a third of the room (so the next
      // cut still jumps); both stay inside what keeps the box in frame
      top = goTight ? pick.scale - room / 3 : Math.min(pick.top, pick.scale + room / 3);
    }
    const k = Math.floor(r() * (prev ? grades.length - 1 : grades.length));
    const look = prev && k >= prev.look ? k + 1 : k;
    const shot: Shot = { from: u.from, to: Infinity, scale: framing.scale, x: framing.x, y: framing.y, top, look };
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
  if (o.shot.crop || o.shot.zoom) state.cut = framingAt(s, t, o);
  if (o.shot.grade) state.grade = GRADES[o.shot.looks][s.look];
  const k = t - s.from;
  if (o.shot.flash && o.shot.strength > 0 && k < FLASH_TIME) state.flash = o.shot.strength * (1 - k / FLASH_TIME);
  return Object.keys(state).length ? state : null;
};

/**
 * The units and the shots, from one timeline. Under a flash the cut is the word's entrance: a unit that opens a flashed
 * shot comes in at full strength on the cut's frame (lateness 0); the others come in as `enter` says.
 */
export const cutsOf = (lines: LyricLine[], o: Options, manifest: Manifest): { units: Timed[]; shots: Shot[] } => {
  const units = timeline(lines, o, manifest.audio?.duration ?? Infinity);
  const shots = shotsOf(units, o, manifest);
  if (o.shot.flash && o.shot.strength > 0) {
    const cuts = new Set(shots.map(s => s.from));
    for (const u of units) if (cuts.has(u.from)) u.enter = 0;
  }
  return { units, shots };
};

/**
 * The style's `picture`: what the picture does at each moment, from the same timeline as the words (a score's options
 * as given; merged and checked here). Null (the picture as it is) before the first word, after the last and across
 * gaps of 2 s or more.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const o = resolve(optionsOf(options));
  const { shots } = cutsOf(lines, o, manifest);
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
