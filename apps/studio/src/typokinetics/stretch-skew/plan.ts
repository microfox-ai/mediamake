// stretch-skew's plan: a held stack of width-fitted rows for each line, pulled about in short hits (stretch, squash,
// shear, tilt, flip, slice, a swap of two rows) that come on the song's beats or on a steady step, and between hits
// sitting neat, flat and still. Worked out once from the lines. Pure, with no JSX, so it is tested in node with a
// stand-in measure; index.tsx only draws the plan for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, ENTERS, EXITS, HANDOVERS, MOVES, TIMINGS, type Options } from './options.ts';

export type Move = 'stretch' | 'squash' | 'shear' | 'tilt' | 'flip' | 'slice' | 'swap' | 'none';
/** What a hit does to one row: its move, the way it goes (+1 or -1), and for a swap the row it trades places with. */
export type Act = { move: Move; sign: 1 | -1; with?: number };
/** A hit: it starts at `t` (row r a little later), takes `dur`; `enter` is the pop of the stack's arrival. */
export type Hit = { t: number; dur: number; window: number; enter: boolean; acts: Act[]; /** Share of a swap spent standing in the traded order. */ hold?: number };
/** A row at rest: its slot (x, y, w, h; h is the slot's height, a little under the font size) in frame pixels. */
export type Row = { text: string; x: number; y: number; w: number; h: number; size: number; cx: number; cy: number };
export type Screen = {
  id: string;
  lineId: string;
  rows: Row[];
  hits: Hit[];
  from: number;
  /** When the stack is gone. */
  to: number;
  /** When it starts to leave (a shrink or a squash over `exitDur`); `to` for a cut. */
  exitAt: number;
  exitDur: number;
  exitKind: 'shrink' | 'squash' | 'cut';
  /** Whether the rows pop in one after another (else they are there at once). */
  pop: boolean;
  strength: number;
};
export type StylePlan = { screens: Screen[]; box: { x: number; y: number; width: number; height: number } };

/** Rows sit this many times their font size apart: capitals packed tight, as a stack. */
const PITCH = 0.9;
/** Rows start a hit this many seconds after the row above (a ripple down the stack). */
export const STAGGER = 0.025;
/** Seconds a stack takes to leave, shrinking or squashing. */
const EXIT = 0.2;
const SQUASH = 0.12;
/** Seconds a line's whole stack takes to settle after it arrives, for when it may begin to leave. */
const LAND = 0.35;
/** Nothing of a line is left this many seconds after it ends. */
const TAIL = 1.9;
/** The tallest a row grows in a pull, times its slot. */
const GROW = 1.5;
/** The least a row is squeezed to, times its slot (the rows share the stack's height, so a grower takes it from the others). */
const SHRINK = 0.7;
/** A row's size is at most this many times the usual (middle) row's. */
const RATIO = 2;
export const HOLD_MAX = 1.5;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
const oneOf = <T extends string>(value: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(value) ? (value as T) : fallback);
const within = (v: number, lo: number, hi: number, fallback: number) => (v >= lo && v <= hi ? v : fallback);

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  o.size = within(o.size, 40, 900, DEFAULTS.size);
  o.weight = within(o.weight, 100, 900, DEFAULTS.weight);
  o.rows = o.rows === 0 ? 0 : Math.round(within(o.rows, 2, 8, 0));
  o.fill = within(o.fill, 0.4, 1, DEFAULTS.fill);
  o.moves = oneOf(o.moves, MOVES, 'mix');
  o.strength = within(o.strength, 0.1, 3, DEFAULTS.strength);
  o.on = oneOf(o.on, TIMINGS, 'beat');
  o.beats = Math.round(within(o.beats, 1, 16, 1));
  o.step = within(o.step, 0.2, 4, DEFAULTS.step);
  o.hit = within(o.hit, 0.06, 1.5, DEFAULTS.hit);
  o.enter = oneOf(o.enter, ENTERS, 'pop');
  o.exit = oneOf(o.exit, EXITS, 'shrink');
  o.handover = oneOf(o.handover, HANDOVERS, 'cut');
  o.hold = within(o.hold, 0, HOLD_MAX, DEFAULTS.hold);
  if (!o.font.trim()) o.font = DEFAULTS.font;
  return o;
};

/** The largest row size for a region: the option's size for a region 960 wide or more, smaller for a narrower one. */
const maxSizeOf = (region: Region, o: Options) => o.size * Math.min(1, region.width / 960);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(maxSizeOf(region, o) * 0.08, region.width / 10, region.height / 10);

/** Seconds a line of n words stays whole once it is sung: about 1 s for a word or two, 0.3 s + 0.12 s a word for more. */
export const dwellOf = (words: number, hold: number) => Math.max(hold, words <= 2 ? 1 : 0.3 + 0.12 * words);

/** How many rows a line of n words stacks into: 2 to 4 by word count (one for a single word), more for a long line. */
export const rowsFor = (words: number, o: Options): number => {
  if (words <= 1) return 1;
  if (o.rows) return Math.min(o.rows, words);
  if (words <= 2) return words;
  return words <= 6 ? 3 : words <= 9 ? 4 : Math.min(8, Math.max(4, Math.ceil(words / 2.5)));
};

/** The words in `n` rows in reading order, the rows as even in width as they can be (measured at `unit` px). */
export const splitRows = (words: string[], n: number, measure: Measure): string[][] => {
  const count = words.length;
  n = Math.max(1, Math.min(n, count));
  const width = (a: number, b: number) => measure(words.slice(a, b).join(' '), 100);
  // best[k][i]: the least widest row (then the least sum of squares) over the first i words in k rows
  const best: ({ max: number; sq: number; cut: number } | null)[][] = Array.from({ length: n + 1 }, () => Array(count + 1).fill(null));
  best[0][0] = { max: 0, sq: 0, cut: 0 };
  for (let k = 1; k <= n; k++)
    for (let i = k; i <= count - (n - k); i++)
      for (let j = k - 1; j < i; j++) {
        const prev = best[k - 1][j];
        if (!prev) continue;
        const w = width(j, i);
        const cand = { max: Math.max(prev.max, w), sq: prev.sq + w * w, cut: j };
        const cur = best[k][i];
        if (!cur || cand.max < cur.max - 1e-9 || (Math.abs(cand.max - cur.max) < 1e-9 && cand.sq < cur.sq)) best[k][i] = cand;
      }
  const rows: string[][] = [];
  let i = count;
  for (let k = n; k >= 1; k--) {
    const cut = best[k][i]?.cut ?? 0;
    rows.unshift(words.slice(cut, i));
    i = cut;
  }
  return rows;
};

/** A hit's pull on the way out and back: quick out (20%), held in its shape (to 62%), then back and a little past rest, then still. */
export const bump = (k: number): number => {
  const x = clamp(k);
  if (x < 0.2) return 1 - Math.pow(1 - x / 0.2, 3);
  if (x < 0.62) return 1;
  const u = (x - 0.62) / 0.38;
  return u < 0.8 ? 1 - 1.07 * smooth(u / 0.8) : -0.07 * (1 - smooth((u - 0.8) / 0.2));
};
/** The pull of an arriving row, settling: from fully pulled (1) through a little past rest to rest (0). */
export const settle = (k: number): number => {
  const x = clamp(k);
  if (x < 0.42) return 1;
  const u = (x - 0.42) / 0.58;
  return u < 0.75 ? 1 - 1.1 * smooth(u / 0.75) : -0.1 * (1 - smooth((u - 0.75) / 0.25));
};
/** A swap: out to the other place, there a moment, then back. 0 to 1 and back. */
export const trade = (k: number, hold = 0.3): number => {
  const x = clamp(k);
  const edge = (1 - hold) / 2;
  return x < edge ? smooth(x / edge) : x < 1 - edge ? 1 : 1 - smooth((x - (1 - edge)) / edge);
};

const wordsOf = (line: LyricLine, o: Options): string[] => {
  const text = o.caps ? line.text.toUpperCase() : line.text;
  return text.split(/\s+/).filter(Boolean);
};

const PULLS: Move[] = ['stretch', 'shear', 'squash'];

/** The acts of hit number k of a line with n rows. */
const actsOf = (k: number, n: number, o: Options, seed: number, enter: boolean, calm = false): Act[] => {
  const rand = rng(hash(`${seed}|${k}`));
  const flipped = (i: number): 1 | -1 => ((i + k + (seed % 2)) % 2 ? 1 : -1);
  const individual = (): Act[] => {
    // each row its own: one stretches wide, another shears, another squashes (from the text's seed)
    const off = (seed + k) % 3;
    return Array.from({ length: n }, (_, i) => ({ move: PULLS[(i + off) % 3], sign: flipped(i) }));
  };
  const swapAt = (): Act[] => {
    const acts: Act[] = Array.from({ length: n }, () => ({ move: 'none', sign: 1 }));
    const a = Math.min(n - 2, Math.floor(rand() * (n - 1)));
    acts[a] = { move: 'swap', sign: 1, with: a + 1 };
    acts[a + 1] = { move: 'swap', sign: -1, with: a };
    return acts;
  };
  const uniform = (move: Move): Act[] => Array.from({ length: n }, (_, i) => ({ move, sign: flipped(i) }));
  if (enter) {
    // the stack pops in: each row from its own pulled shape (flips and swaps do not make a pop)
    if (o.moves === 'shear' || o.moves === 'tilt' || o.moves === 'slice') return uniform(o.moves);
    if (o.moves === 'stretch') return Array.from({ length: n }, (_, i) => ({ move: (i + seed) % 2 ? 'stretch' : 'squash', sign: flipped(i) }) as Act);
    return individual();
  }
  switch (o.moves) {
    case 'stretch':
      return Array.from({ length: n }, (_, i) => ({ move: (i + k) % 2 ? 'stretch' : 'squash', sign: flipped(i) }) as Act);
    case 'shear':
    case 'tilt':
    case 'slice':
    case 'flip':
      return uniform(o.moves);
    case 'swap':
      return n > 1 ? swapAt() : uniform('stretch');
    default: {
      // mix: single pulls that keep every row readable; now and then (when there is room) a swap of two rows or a flip
      const kind = calm ? 'pull' : ['pull', 'pull', 'swap', 'pull', 'pull', 'flip'][(k - 1 + seed) % 6];
      if (kind === 'swap' && n > 1) return swapAt();
      if (kind === 'flip') return uniform('flip');
      return individual();
    }
  }
};

/** The seconds a hit takes: a swap and a flip need a little longer to read as a move, and a pop in a little longer to be seen. */
const durOf = (acts: Act[], o: Options, enter = false) =>
  enter ? o.hit : acts.some(a => a.move === 'swap') ? o.hit * (o.moves === 'swap' ? 2.2 : 1.6) : acts.some(a => a.move === 'flip') ? o.hit * 1.5 : o.hit;

/** Whether a hit leaves rows out of order, edge-on, cut or pulled past what can still be read (scale 0.7-1.5 and shear 14 deg at strength 1; a stretch or shear asked for harder is the look's own choice, so only the move counts). */
export const unreadable = (acts: Act[]): boolean =>
  acts.some(a => a.move === 'swap' || a.move === 'flip' || a.move === 'slice' || a.move === 'tilt');

/**
 * Every stack of every line, in time order. A stack arrives at its line's start (rows popping in at different scales,
 * or just there), is pulled in hits on the beats (a steady step with none, or with `on: 'loop'`) and sits neat between
 * them, stays whole for its dwell once the line is sung (dwellOf, never less than `hold`), then leaves (shrinks, or is
 * cut). The next line's start replaces it in one pass: a cut, or the old stack squashes flat as the new one pops in.
 * Nothing of a line is left TAIL seconds after it ends, nor on the song's last frame. A line with no text is left
 * out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const maxSize = maxSizeOf(region, o);
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const beats = (manifest.beats?.list ?? []).filter(b => Number.isFinite(b.t)).map(b => b.t);
  // beats are used when they come no more than about 0.6 s apart (or the video asked for every n-th); else the steady step
  const gaps = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b);
  const useBeats = o.on === 'beat' && beats.length > 1 && (o.beats > 1 || gaps[Math.floor(gaps.length / 2)] <= 0.65);
  const screens: Screen[] = [];
  shown.forEach((line, li) => {
    const words = wordsOf(line, o);
    if (!words.length) return;
    const seed = hash(`${line.text}|${line.id}`);
    const groups = splitRows(words, rowsFor(words.length, o), measure);
    const n = groups.length;
    // each row as wide as the stack's width allows, none more than RATIO times the smallest's size, all small enough to stack
    const texts = groups.map(g => g.join(' '));
    const fit = texts.map(t => (box.width * o.fill) / Math.max(1e-6, measure(t, 100) / 100));
    // a row of one short word is no taller than RATIO times the usual row's size
    const usual = [...fit].sort((a, b) => a - b)[Math.floor((fit.length - 1) / 2)];
    let sizes = fit.map(f => Math.min(f, usual * RATIO, maxSize));
    const tall = sizes.reduce((a, s) => a + s * PITCH, 0);
    if (tall > box.height) sizes = sizes.map(s => (s * box.height) / tall);
    const total = sizes.reduce((a, s) => a + s * PITCH, 0);
    let top = box.y + (box.height - total) / 2;
    const cx = box.x + box.width / 2;
    const rows: Row[] = texts.map((text, i) => {
      const size = sizes[i];
      const h = size * PITCH;
      const w = Math.min(box.width, measure(text, size));
      const row = { text, x: cx - w / 2, y: top, w, h, size, cx, cy: top + h / 2 };
      top += h;
      return row;
    });
    const from = Math.max(0, line.start);
    // when the stack leaves
    const held = Math.max(line.end, from + LAND) + dwellOf(words.length, o.hold);
    const exitDur = o.exit === 'shrink' ? EXIT : 0;
    const natural = Math.min(held + exitDur, Math.max(line.end, from + LAND) + TAIL);
    let to = natural;
    let exitAt = natural - exitDur;
    let exitKind: Screen['exitKind'] = o.exit === 'shrink' ? 'shrink' : 'cut';
    const next = shown[li + 1];
    if (next && next.start < natural - 1e-9) {
      // the next stack replaces this one in one pass
      if (o.handover === 'squash') {
        exitAt = Math.max(from, next.start);
        to = Math.min(natural, exitAt + SQUASH);
        exitKind = 'squash';
      } else {
        to = Math.max(from, next.start);
        exitAt = to;
        exitKind = 'cut';
      }
    }
    to = Math.min(to, songEnd);
    if (!(to > from)) return;
    exitAt = Math.min(exitAt, to);
    const exitLen = exitKind === 'cut' ? 0 : to - exitAt;
    // the hits: the arrival, then the beats or the steps while the stack holds
    const hits: Hit[] = [];
    // the first pull is never a swap or a flip: the line is read in its order when it arrives
    const first = actsOf(0, n, o, seed, true);
    const pop = o.enter === 'pop';
    hits.push({ t: from, dur: durOf(first, o, pop), window: durOf(first, o, pop) + STAGGER * (n - 1), enter: pop, acts: first });
    // a hit may start while the stack still stands: a cut ends it, and the next stack arrives on its last pull
    let standsTo = exitKind === 'cut' ? to : exitAt;
    // a stack the next line cuts may be mid-pull at the cut (that is the look); one that leaves on its own is neat for its last 0.1 s
    const byNext = !!next && next.start < natural - 1e-9;
    const endOf = (t: number, window: number) => (byNext ? t + 0.12 : t + window + 0.1);
    // rows out of order, edge-on or cut stay clear of the last reading stretch, so the line ends in order and readable
    const reading = 0.3 + 0.12 * words.length;
    const roomy = to - from >= 1.5;
    const continuous = o.hit >= o.step;
    const rest = continuous ? 0 : 0.02;
    let lastStart = hits[0].t;
    let lastWindow = hits[0].window;
    const earliest = from + hits[0].window + rest;
    const onBeats = useBeats ? beats.filter((_, i) => i % o.beats === 0) : [];
    for (let k = 1; k < 400; k++) {
      const gap = Math.max(o.step, lastWindow + rest);
      const need = k === 1 ? Math.max(earliest, lastStart + gap) : lastStart + gap;
      let t = need;
      if (useBeats) {
        // a beat before the step brings the pull to it, or within 0.08 s after it;
        // with none near (sparse beats), the steady step for this line
        const near = onBeats.filter(b => b <= need + 0.08 && b >= lastStart + lastWindow);
        const pick = near.sort((x, y) => Math.abs(x - need) - Math.abs(y - need))[0];
        if (pick !== undefined && endOf(pick, 0.2) <= standsTo) t = pick;
      }
      let acts = actsOf(k, n, o, seed, false);
      let dur = durOf(acts, o);
      let window = dur + STAGGER * (n - 1);
      if (unreadable(acts) && !(roomy && t + window <= standsTo - reading)) {
        if (o.moves !== 'mix') break;
        acts = actsOf(k, n, o, seed, false, true);
        dur = durOf(acts, o);
        window = dur + STAGGER * (n - 1);
      }
      if (!byNext && endOf(t, window) > standsTo) {
        // the last pull of a line that leaves on its own comes sooner and quicker so it ends 0.1 s before the exit
        t = Math.max(lastStart + lastWindow + 0.02, Math.min(t, standsTo - 0.1 - window));
        const room = standsTo - 0.1 - t - STAGGER * (n - 1);
        if (room >= 0.22 && room < dur) {
          dur = room;
          window = dur + STAGGER * (n - 1);
        } else if (room < 0.22 && room < dur) {
          // too little left for a pull: the stack holds a little longer (not into the next line's) so one more fits
          const ext = lastStart + lastWindow + 0.02 + 0.3 + STAGGER * (n - 1) + 0.1 - standsTo;
          const limit = Math.min(songEnd, next ? next.start - 0.05 : Infinity);
          if (ext > 0 && ext <= 0.35 && to + ext <= limit) {
            to += ext;
            exitAt += ext;
            standsTo += ext;
            t = lastStart + lastWindow + 0.02;
            dur = 0.3;
            window = dur + STAGGER * (n - 1);
          }
        }
      }
      if (endOf(t, window) > standsTo) break;
      hits.push({ t, dur, window, enter: false, acts, hold: o.moves === 'swap' ? 0.7 : undefined });
      lastStart = t;
      lastWindow = window;
    }
    screens.push({ id: `${line.id}:${li}`, lineId: line.id, rows, hits, from, to, exitAt: exitKind === 'cut' ? to : to - exitLen, exitDur: exitLen, exitKind, pop: o.enter === 'pop', strength: o.strength });
  });
  return { screens, box };
};

/** What a row's pose is at a moment: its scale, shear, turn, slide and slice, before it is fitted into the region. */
export type Pose = { sx: number; sy: number; skew: number; rot: number; dx: number; dy: number; slice: number };
const REST: Pose = { sx: 1, sy: 1, skew: 0, rot: 0, dx: 0, dy: 0, slice: 0 };

/** The pose a move gives at amount `a` (0 rest, 1 fully pulled) for a row of the stack. */
const pulled = (act: Act, a: number, s: number, screen: Screen, i: number, k: number, boxW: number, hold = 0.3): Pose => {
  const p = { ...REST };
  switch (act.move) {
    case 'stretch':
      p.sx = 1 + 0.5 * s * a;
      p.sy = 1 - 0.3 * s * a;
      break;
    case 'squash':
      p.sx = 1 - 0.3 * s * a;
      p.sy = 1 + 0.5 * s * a;
      break;
    case 'shear':
      p.skew = act.sign * 14 * s * a;
      p.sx = 1 - 0.06 * a;
      p.dx = act.sign * 0.05 * boxW * s * a;
      break;
    case 'tilt':
      p.rot = act.sign * Math.min(75, 55 * s) * a;
      break;
    case 'slice':
      p.slice = act.sign * 0.28 * screen.rows[i].size * s * a;
      p.skew = act.sign * 6 * s * a;
      break;
    case 'flip':
      p.rot = act.sign * 360 * smooth(k);
      break;
    case 'swap': {
      const j = act.with ?? i;
      // adjacent rows trade their slots: the upper goes down by the lower's slot, the lower up by the upper's
      p.dy = (j > i ? 1 : -1) * screen.rows[j].h * trade(k, hold);
      // as they pass through each other they squash to a hairline, each as thick as the room between them, so no word lies across another
      p.sy = 0.98 * Math.abs(1 - 2 * trade(k, hold));
      break;
    }
    default:
      break;
  }
  return p;
};

/** A row's pose at song time t, and whether it shows yet; before fitting. */
const rawPose = (screen: Screen, i: number, t: number, boxW: number): { pose: Pose; shown: boolean; leave: { sx: number; sy: number } } => {
  // every row of the stack shows from the first frame; a row waiting its turn in the pop stands in its pulled shape
  const shown = true;
  let pose = { ...REST };
  for (const h of screen.hits) {
    const act = h.acts[i] ?? { move: 'none' as Move, sign: 1 as const };
    // two rows that trade places move together, or they would cross through each other
    const t0 = h.t + STAGGER * (act.move === 'swap' ? Math.min(i, act.with ?? i) : i);
    if (h.enter && t >= h.t && t < t0) {
      pose = pulled(act, 1, screen.strength, screen, i, 0, boxW);
      break;
    }
    if (t < t0 || t >= t0 + h.dur) continue;
    const k = (t - t0) / h.dur;
    pose = pulled(act, h.enter ? settle(k) : bump(k), screen.strength, screen, i, k, boxW, h.hold);
    break;
  }
  // leaving: shrinks away to its middle, or squashes flat (applied to the row's band, after the rows share the height)
  const leave = { sx: 1, sy: 1 };
  if (screen.exitKind !== 'cut' && screen.exitDur > 0 && t >= screen.exitAt) {
    const e = smooth((t - screen.exitAt) / screen.exitDur);
    if (screen.exitKind === 'shrink') {
      leave.sx = 1 - e;
      leave.sy = 1 - e;
    } else {
      leave.sx = 1 + 0.12 * e;
      leave.sy = 1 - e;
    }
  }
  return { pose, shown, leave };
};

/** A row as it stands at song time t: its box in frame pixels (what it is drawn in) and its pose fitted into the stack's room. */
export type Placed = { box: { x: number; y: number; w: number; h: number }; pose: Pose };

/**
 * Fits a pose into the room the stack has: a pull grows a row past its resting box for the length of a hit, but
 * never past the region (the stretch is capped by the room, the slide and the shear by the width).
 */
export const fitPose = (row: Row, pose: Pose, room: StylePlan['box']): Placed => {
  const p = { ...pose };
  p.sy = Math.min(p.sy, GROW, room.height / row.h);
  p.sx = Math.max(0, p.sx);
  p.sy = Math.max(0, p.sy);
  const turned = Math.abs(Math.cos((p.rot * Math.PI) / 180));
  let tan = Math.abs(Math.tan((p.skew * Math.PI) / 180));
  let slice = Math.abs(p.slice);
  let w = row.w * p.sx + row.h * p.sy * turned * tan + 2 * slice;
  if (w > room.width) {
    const f = room.width / w;
    p.sx *= f;
    tan *= f;
    slice *= f;
    p.skew = (Math.sign(p.skew) * Math.atan(tan) * 180) / Math.PI;
    p.slice = Math.sign(p.slice) * slice;
    w = room.width;
  }
  const h = row.h * p.sy * turned;
  const cx = Math.min(room.x + room.width - w / 2, Math.max(room.x + w / 2, row.cx + p.dx));
  const cy = Math.min(room.y + room.height - h / 2, Math.max(room.y + h / 2, row.cy + p.dy));
  p.dx = cx - row.cx;
  p.dy = cy - row.cy;
  return { box: { x: cx - w / 2, y: cy - h / 2, w, h }, pose: p };
};

/** The stacks that show at song time t. */
export const screensAt = (p: StylePlan, t: number): Screen[] => p.screens.filter(s => t >= s.from && t < s.to);

/**
 * The rows share the stack's height: a row that grows takes it from the others, one that is squeezed gives it to them
 * (each stays within SHRINK to GROW times its slot), so the bands the rows are drawn in always sum to the stack's
 * height and no row's letters lie over another's. Rows that turn or trade places keep their slot. Returns each row's
 * band (top and height) and whether the band was shared out (the scale follows it).
 */
const bandsOf = (rows: Row[], poses: Pose[]): { top: number[]; h: number[]; shared: boolean[] } => {
  const shared = poses.map(p => p.rot === 0 && p.dy === 0 && p.sy >= 0.2);
  const h = rows.map((r, i) => (shared[i] ? r.h * clamp(poses[i].sy, SHRINK, GROW) : r.h));
  const budget = rows.reduce((a, r, i) => a + (shared[i] ? r.h : 0), 0);
  const excess = h.reduce((a, v, i) => a + (shared[i] ? v : 0), 0) - budget;
  if (Math.abs(excess) > 1e-9) {
    const room = h.map((v, i) => (!shared[i] ? 0 : excess > 0 ? v - SHRINK * rows[i].h : GROW * rows[i].h - v));
    const total = room.reduce((a, v) => a + v, 0);
    if (total > 1e-9) {
      const move = Math.min(Math.abs(excess), total);
      h.forEach((_, i) => (h[i] += (excess > 0 ? -1 : 1) * move * (room[i] / total)));
    }
  }
  let top = rows[0].y;
  const tops = h.map(v => {
    const at = top;
    top += v;
    return at;
  });
  return { top: tops, h, shared };
};

/** The rows of a stack at song time t that show, each with its fitted pose. */
export const rowsAt = (p: StylePlan, s: Screen, t: number): { index: number; row: Row; placed: Placed }[] =>
  {
    const raws = s.rows.map((_, i) => rawPose(s, i, t, p.box.width));
    const bands = bandsOf(s.rows, raws.map(r => r.pose));
    return s.rows.flatMap((row, index) => {
    const { pose, shown, leave } = raws[index];
    if (!shown) return [];
    const centre = bands.top[index] + bands.h[index] / 2;
    const pulledPose: Pose = { ...pose, dy: centre - row.cy + (bands.shared[index] ? 0 : pose.dy), sx: pose.sx * leave.sx, sy: (bands.shared[index] ? bands.h[index] / row.h : pose.sy) * leave.sy };
    const placed = fitPose(row, pulledPose, p.box);
    // a row squashed or turned to a hairline is not drawn
    return placed.box.w > 0.5 && placed.box.h > Math.max(0.5, 0.06 * row.h) ? [{ index, row, placed }] : [];
    });
  };

/**
 * What the style draws at song time t, in frame pixels: one box a row of a stack that shows, the box round the row as
 * it is pulled at that moment (stretched, squashed, sheared or slid, turned edge-on in a flip), inside the region.
 * [] when no stack stands.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(s => rowsAt(p, s, t).map(({ row, placed }) => ({ x: placed.box.x, y: placed.box.y, w: placed.box.w, h: placed.box.h, text: row.text })));

/** The hits of the stack of a line, in order (by the line's id). */
export const hitsOf = (p: StylePlan, lineId: string): Hit[] => p.screens.filter(s => s.lineId === lineId).flatMap(s => s.hits);
