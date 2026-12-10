// colour-cycle's plan: one screen a line, the whole line at once in rows fitted to the width, and what its colour
// does while it holds. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it for
// the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { baseLabel, sectionOf } from '../sections.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { CASES, DEFAULTS, ENTERS, EXITS, MODES, PER, SLIDES, STEP_ON, type Options } from './options.ts';
import { mix, PALETTE_NAMES, seedOf } from './palette.ts';

/** One row of a line's words, placed in frame pixels (x, y the top left of its em box). */
export type Row = { text: string; x: number; y: number; w: number; size: number };
/**
 * A line as it is drawn. It arrives at `from`, stays whole until `until` (read time and hold), then leaves over
 * `exitTime` (nothing for a cut); the next line's start, or the song's end, cuts it at `end`.
 */
export type Screen = {
  id: string;
  rows: Row[];
  from: number;
  until: number;
  end: number;
  /** Per line: what picks its palette and its first colour. */
  seed: number;
  /** The beats (song seconds) after `from` that step the colour, or null for the steady speed. */
  beats: number[] | null;
  /** How far the arrival slides it, px: sideways, upward. */
  slide: { dx: number; dy: number };
};
export type StylePlan = { screens: Screen[]; options: Options };

/** Rows sit this many times their size apart: capitals packed close. */
const PITCH = 0.9;
/** The share of the width the narrowest row of a line should fill. */
const FULL = 0.62;
/** The most rows a line is split into. */
const MAX_ROWS = 6;
/** Beats this far apart or closer step the colour on the beat; sparser beats leave the steady speed. */
const BEAT_MAX = 0.6;
/** On the beat, no two colour changes are closer than this: beats closer than it are stepped on every second (or third...) one. */
const BEAT_MIN = 0.34;
/** The first colour change of a line comes this long after it arrives (or at the step, when that is shorter). */
const FIRST_STEP = 0.3;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const oneOf = <T extends string>(value: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(value) ? (value as T) : fallback);
const within = (v: number, lo: number, hi: number, fallback: number) => (v >= lo && v <= hi ? v : fallback);

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  o.size = within(o.size, 20, 800, DEFAULTS.size);
  o.weight = within(o.weight, 100, 900, DEFAULTS.weight);
  o.case = oneOf(o.case, CASES, 'upper');
  o.palette = oneOf(o.palette, PALETTE_NAMES, 'mixed');
  o.per = oneOf(o.per, PER, 'line');
  o.mode = oneOf(o.mode, MODES, 'steps');
  o.step = { seconds: within(o.step.seconds, 0, 3, DEFAULTS.step.seconds), on: oneOf(o.step.on, STEP_ON, 'time') };
  if (o.step.seconds > 0 && o.step.seconds < 0.03) o.step.seconds = 0.03;
  o.pulse = { seconds: within(o.pulse.seconds, 0.2, 6, DEFAULTS.pulse.seconds) };
  o.glow = { on: o.glow.on, strength: within(o.glow.strength, 0, 4, DEFAULTS.glow.strength) };
  o.enter = oneOf(o.enter, ENTERS, 'fade');
  o.enterTime = within(o.enterTime, 0, 1, DEFAULTS.enterTime);
  o.slide = oneOf(o.slide, SLIDES, 'left');
  o.exit = oneOf(o.exit, EXITS, 'cut');
  o.exitTime = within(o.exitTime, 0, 1, DEFAULTS.exitTime);
  o.hold = within(o.hold, 0, 1, DEFAULTS.hold);
  if (!o.font.trim()) o.font = DEFAULTS.font;
  return o;
};

/** The biggest row size for a region: the option's size for a region 960 wide or more, smaller for a narrower one. */
const capOf = (region: Region, o: Options) => o.size * Math.min(1, region.width / 960);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(capOf(region, o) * 0.12, region.width / 10, region.height / 10);

/** Seconds a line of n words stays whole once it has arrived: about 1 s for a word or two, 0.3 s + 0.12 s a word for more. */
export const readTimeOf = (words: number) => (words <= 2 ? 1 : 0.3 + 0.12 * words);

/** The line's text as it is shown. */
export const shownText = (text: string, o: Options) => (o.case === 'upper' ? text.toUpperCase() : o.case === 'lower' ? text.toLowerCase() : text);

/** The words split into `k` rows in order so the widest row is as narrow as it can be: the [first, last] word of each. */
const split = (widths: number[], gap: number, k: number): [number, number][] => {
  const n = widths.length;
  const span = (i: number, j: number) => widths.slice(i, j + 1).reduce((a, c) => a + c, 0) + gap * (j - i);
  // best[r][j]: the least widest row for the first j words in r rows
  const best = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let j = r; j <= n; j++)
      for (let i = r - 1; i < j; i++) {
        const v = Math.max(best[r - 1][i], span(i, j - 1));
        if (v < best[r][j]) {
          best[r][j] = v;
          cut[r][j] = i;
        }
      }
  const rows: [number, number][] = [];
  for (let r = k, j = n; r >= 1; r--) {
    rows.unshift([cut[r][j], j - 1]);
    j = cut[r][j];
  }
  return rows;
};

/**
 * The rows of a line: the words split into as many rows as give the biggest letters, each row's size fitted to the
 * width (up to `cap`), the whole stack made smaller when it is too tall, centred in the box.
 */
export const rowsOf = (text: string, box: { x: number; y: number; width: number; height: number }, cap: number, measure: Measure): Row[] => {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // widths at a size of 1, so they scale
  const unit = (s: string) => measure(s, 100) / 100;
  const widths = words.map(unit);
  const gap = unit(' ') || 0.25;
  const W = box.width;
  // the split with the biggest letters whose rows still nearly fill the width (the least narrow row at least FULL of it)
  let pick: { rows: [number, number][]; sizes: number[]; score: number; full: boolean; narrow: number } | null = null;
  for (let k = 1; k <= Math.min(words.length, MAX_ROWS); k++) {
    const rows = split(widths, gap, k);
    const sizes = rows.map(([a, b]) => Math.min(cap, W / Math.max(1e-6, unit(words.slice(a, b + 1).join(' ')))));
    const tall = sizes.reduce((a, s, i) => a + (i < sizes.length - 1 ? s * PITCH : s), 0);
    const f = Math.min(1, box.height / tall);
    const score = Math.min(...sizes) * f;
    const narrow = Math.min(...sizes.map((s, i) => (s * f * unit(words.slice(rows[i][0], rows[i][1] + 1).join(' '))) / W));
    const full = narrow >= FULL;
    const better = !pick || (full && !pick.full) || (full === pick.full && (full ? score > pick.score * 1.01 : narrow > pick.narrow * 1.01));
    if (better) pick = { rows, sizes: sizes.map(s => s * f), score, full, narrow };
  }
  const { rows, sizes } = pick!;
  const total = sizes.reduce((a, s, i) => a + (i < sizes.length - 1 ? s * PITCH : s), 0);
  let y = box.y + (box.height - total) / 2;
  return rows.map(([a, b], i) => {
    const t = words.slice(a, b + 1).join(' ');
    const size = sizes[i];
    const w = measure(t, size);
    const row = { text: t, x: box.x + (box.width - w) / 2, y, w, size };
    y += size * PITCH;
    return row;
  });
};

/** The beats between the first and the last time a colour might step for a line, when the song's beats are close enough to step on. */
const beatsFor = (manifest: PlanInput<Options>['manifest'], from: number, to: number): number[] | null => {
  const all = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite).sort((a, b) => a - b);
  if (all.length < 4) return null;
  const gaps = all.slice(1).map((t, i) => t - all[i]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  if (!(median > 0 && median <= BEAT_MAX)) return null;
  const stride = Math.max(1, Math.ceil(BEAT_MIN / median));
  const inside = all.filter(t => t > from && t <= to).filter((_, i) => i % stride === 0);
  // a line with no beat in its time steps at the steady speed
  return inside.length ? inside : null;
};

/**
 * One screen a line, in time order. A line arrives at its start, stays whole until it has been sung and read
 * (`readTimeOf`), plus `hold`, then leaves (a cut by default, or a fade, over `exitTime`); the next line's start cuts it
 * short, so one line shows at a time, and so does the song's end. A line with no text is left out; word times are not
 * needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cap = capOf(region, o);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const slideMax = edge * 0.9;
  return {
    options: o,
    screens: shown.map((line: LyricLine, i): Screen => {
      const text = shownText(line.text.trim(), o);
      const words = text.split(/\s+/).filter(Boolean).length;
      const next = shown[i + 1];
      const from = line.start;
      const until = Math.max(line.end, from + readTimeOf(words)) + o.hold;
      const leaves = o.exit === 'cut' ? 0 : o.exitTime;
      const end = Math.min(until + leaves, next ? next.start : Infinity, songEnd);
      const key = o.per === 'section' ? (sectionOf(line, manifest.sections ?? []) ?? baseLabel(line.text)) : line.text;
      return {
        id: line.id,
        rows: rowsOf(text, box, cap, measure),
        from,
        until: Math.min(until, end),
        end,
        seed: seedOf(o.seed, key),
        beats: o.step.on === 'beat' && o.mode === 'steps' ? beatsFor(manifest, from, end) : null,
        slide: { dx: o.slide === 'left' ? -slideMax : 0, dy: o.slide === 'up' ? slideMax : 0 },
      };
    }),
  };
};

/** How far a screen has arrived at song time t, 0 to 1 (over `enterTime`). */
export const arrivalAt = (s: Screen, o: Options, t: number): number => (o.enterTime > 0 ? clamp((t - s.from) / o.enterTime) : 1);

/** How present a screen is at song time t, 0 to 1: it arrives over `enterTime`, and leaves over `exitTime` after `until`. */
export const presenceAt = (s: Screen, o: Options, t: number): number => {
  if (t <= s.from || t >= s.end) return 0;
  const arrive = arrivalAt(s, o, t);
  const leave = o.exit !== 'cut' && o.exitTime > 0 && t > s.until ? clamp(1 - (t - s.until) / o.exitTime) : 1;
  return Math.min(arrive, leave);
};

/** The screens that show at song time t, with how present each is. */
export const screensAt = (p: StylePlan, t: number): { screen: Screen; presence: number }[] =>
  p.screens.map(screen => ({ screen, presence: presenceAt(screen, p.options, t) })).filter(s => s.presence > 0);

/** The colour a line shows at song time t, and how strong its halo is (0 to 1), from the colours of its palette. */
export const colourAt = (s: Screen, o: Options, colours: string[], t: number): { colour: string; glow: number; step: number } => {
  const n = colours.length;
  if (o.mode === 'pulse' && n > 1) {
    const pos = (((t - s.from) / o.pulse.seconds) % 1 + 1) % 1 * n;
    const i = Math.floor(pos);
    const k = pos - i;
    const smooth = (1 - Math.cos(Math.PI * k)) / 2;
    return { colour: mix(colours[i % n], colours[(i + 1) % n], smooth), glow: 0.65 + 0.35 * Math.cos(2 * Math.PI * pos), step: i };
  }
  let step = 0;
  if (o.step.seconds > 0 || s.beats) {
    if (s.beats) step = s.beats.filter(b => b <= t).length;
    // the first change comes FIRST_STEP after the line arrives, then one every step
    else step = Math.max(0, Math.floor((t - s.from + o.step.seconds - Math.min(FIRST_STEP, o.step.seconds)) / o.step.seconds));
  }
  return { colour: colours[step % n], glow: 1, step };
};

/**
 * What the style draws at song time t, in frame pixels: one box a row of the line that shows (any presence above 0),
 * the upright box its text is laid out in with the slide of that moment, before any glow; [] when nothing shows. The
 * conformance tests read this (TextBox in ../types.ts says it exactly). The outlines of the ghosts look are
 * decoration and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(({ screen }) => {
    const slide = 1 - ease(arrivalAt(screen, p.options, t));
    return screen.rows.map(r => ({ x: r.x + screen.slide.dx * slide, y: r.y + screen.slide.dy * slide, w: r.w, h: r.size, text: r.text }));
  });
