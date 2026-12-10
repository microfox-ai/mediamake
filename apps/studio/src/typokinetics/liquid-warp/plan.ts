// liquid-warp's plan: a line (or a few short lines) at a time as one centred block of rows. The block wobbles in out
// of blobs, is read once plainly at rest, then a gentle liquid ripple runs through it in waves (with rests between),
// a stronger ripple passes in the gaps between sung words (or on the beat), and at the next block it pools into blobs
// that the next block comes out of.
//
// Three levels of warp, measured as how far the liquid moves a letter each way, as a part of the size:
// - rest: at most REST_DISP (1.5 %), blur at most REST_BLUR (0.5 px), full strength: plainly readable;
// - gentle: over that up to GENTLE_MAX (6 %), blur at most GENTLE_BLUR (1 px), full strength: visibly liquid, every
//   letter still read (the waves of the hold run at GENTLE, 5 %, at the default strength);
// - peak: anything more (the strong ripples and the blobs of an entrance, an exit or a handover).
//
// Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// The timing half (`timeline`: which lines share a block, when each block shows, how strongly it is warped at each
// moment) needs no region and no measure; `poseAt` gives the warp, the pooling and the strength the scene draws.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Look, type Options, type WarpOn } from './options.ts';

/** A block is whole (at rest, sharp, at full strength) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Lines whose words are this far apart or more never share a block. */
export const NEVER_JOIN = 0.5;
/** A line never joins a block that would show it more than this long before its first word is sung. */
export const EARLY = 0.4;
/** A block shows at the latest this long after its first word is sung (counted from when it is at rest). */
export const LATE = 0.2;
/** The most lines a block stacks, and only when fewer could not be whole for WHOLE. */
const MAX_LINES = 4;
/** Under this many seconds from one block to the next, the handover is a plain cut through two frames of blobs. */
export const FAST = 0.5;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.8;
/** A block with nothing after it stays at least this long from its first word. */
const DWELL = 1;

/** How far the liquid pushes the letters at full warp (the blobs of a handover), as a part of the size. */
export const DISP = 0.36;
/** The small ripple that never stops, in DISP: the letters stay plainly readable under it (REST_DISP). */
export const REST_WARP = 0.045;
/** A block is at rest when the liquid moves its letters no more than this part of the size each way... */
export const REST_DISP = 0.015;
/** ...and blurs them by no more than this many px. */
export const REST_BLUR = 0.5;
/** The blur that pools the letters into blobs at full pooling, as a part of the size. */
export const POOL = 0.07;
/** How much a passing ripple pools the letters, against the blobs of a handover. */
const SWELL_POOL = 0.5;
/** How far rows slide sideways at full warp, as a part of the size. */
export const SLIDE = 0.035;
/** A ripple between words lasts this long; its peak (half its height or more) is half of it. */
export const SWELL = 0.55;
/** A ripple on the beat lasts this long; its peak is half of it (at most 0.2 s). */
export const BEAT_SWELL = 0.26;
/** A ripple's peak keeps this far from a word's start. */
const WORD_MARGIN = 0.05;
/** The gentle level: a wave of the hold moves the letters this much each way at the default strength... */
export const GENTLE = 0.05;
/** ...never more than this (above it is a peak)... */
export const GENTLE_MAX = 0.06;
/** ...and blurs them at most this many px. */
export const GENTLE_BLUR = 1;
/** A ripple shows (as liquid, not as a shimmer) from this much each way. */
export const VISIBLE = 0.03;
/** After a block arrives it is read at rest this long before the liquid moves. */
const READ_FIRST = 0.25;
/** A gentle wave lasts from MIN_WAVE (when the room is short) to MAX_WAVE; waves sit WAVE_GAP apart (at rest). */
const MIN_WAVE = 0.25;
const MAX_WAVE = 0.8;
const WAVE_GAP = 0.3;
/** A wave's rise and fall. */
const RAMP = 0.1;
/** How far a wave runs on into the stronger warp it meets. */
const JOIN = 0.3;
/** The pooling at a block's end starts at least this long after its last word starts, where the gap allows. */
const LAST_WORD = 0.25;
/** How much further each look pushes than the ripple. */
export const PUSH: Record<Look, number> = { ripple: 1, smear: 1.3, fringe: 1.15 };
/** Rows sit this many sizes apart. */
const PITCH = 1.02;
/** The reflection sits this many sizes under the block. */
const REFLECT_GAP = 0.12;

const LOOKS: Look[] = ['ripple', 'smear', 'fringe'];
const WARP_ON: WarpOn[] = ['between', 'beat'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
const inRange = (v: number, a: number, b: number) => v >= a && v <= b;

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    font: o.font.trim() ? o.font : d.font,
    weight: inRange(o.weight, 100, 900) ? o.weight : d.weight,
    size: inRange(o.size, 0.03, 0.6) ? o.size : d.size,
    look: LOOKS.includes(o.look) ? o.look : d.look,
    warp: {
      on: WARP_ON.includes(o.warp.on) ? o.warp.on : d.warp.on,
      strength: inRange(o.warp.strength, 0, 1) ? o.warp.strength : d.warp.strength,
      rest: inRange(o.warp.rest, WHOLE, 4) ? o.warp.rest : d.warp.rest,
    },
    ripple: {
      scale: inRange(o.ripple.scale, 0.1, 3) ? o.ripple.scale : d.ripple.scale,
      flow: inRange(o.ripple.flow, 0, 4) ? o.ripple.flow : d.ripple.flow,
    },
    handover: inRange(o.handover, 0, 1) ? o.handover : d.handover,
    enter: inRange(o.enter, 0, 1) ? o.enter : d.enter,
    exit: inRange(o.exit, 0, 1) ? o.exit : d.exit,
    hold: inRange(o.hold, 0, AFTER_LINE) ? o.hold : d.hold,
  };
};

/** A sung word. */
export type Word = { text: string; start: number; end: number };
/** A line as the plan uses it: its words (timed, or spread over its time), its first word's start and its end. */
type Unit = { id: string; words: Word[]; start: number; end: number };

/** Every line with text, in time order: its word times, or its text spread evenly over its time. */
const unitsOf = (lines: LyricLine[]): Unit[] => {
  const out: Unit[] = [];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    const timed = (line.words ?? []).filter(w => w.text.trim());
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const step = (line.end - line.start) / Math.max(1, texts.length);
    const words = texts.map((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = timed.length ? timed[i].end : line.start + (i + 1) * step;
      return { text, start, end: Math.max(start, end) };
    });
    out.push({ id: line.id, words, start: words[0].start, end: Math.max(line.end, ...words.map(w => w.end)) });
  }
  // a stable sort: lines that start together keep their order
  return out.map((u, i) => ({ u, i })).sort((a, b) => a.u.start - b.u.start || a.i - b.i).map(x => x.u);
};

/** A gentle wave: from and to in song seconds, the length of its rise and of its fall (none where it runs on into a stronger warp). */
export type Wave = { from: number; to: number; rampIn: number; rampOut: number };

/** A block as timed: its lines, when it shows, its entrance and exit, and the ripples that pass through it. */
export type Timed = {
  id: string;
  /** Its place among the song's blocks. */
  index: number;
  lines: { id: string; words: Word[] }[];
  /** Its first word's start. */
  sung: number;
  from: number;
  to: number;
  enter: number;
  exit: number;
  /** It wobbles in from nothing (no block before it) and dissolves to nothing (none after it). */
  soloIn: boolean;
  soloOut: boolean;
  /** The ripples' middles, and how long each lasts. */
  swells: number[];
  swell: number;
  /** The gentle waves of the hold. */
  waves: Wave[];
  /** One noise field a block: the same on every frame and every render. */
  seed: number;
};
export type Timeline = { blocks: Timed[]; o: Options; frame: number; beatsUsed: boolean };

/** How long a handover's half (one block's exit, or the next one's entrance) may be for a block of `time` seconds. */
const halfFor = (time: number, half: number, frame: number) =>
  time < FAST ? frame : Math.max(frame, Math.min(half, time / 4, (time - WHOLE) / 2));
/** How long before its first word a block starts, for an entrance of `enter` seconds: it is at rest soon after. */
const leadFor = (enter: number, frame: number) => (enter <= frame + 1e-9 ? frame : Math.min(LATE, 0.65 * enter));

/**
 * Which lines share a block and when each block shows; where the ripples fall in it. A block starts a little before
 * its first word (its blobs come first) and is at rest by at most LATE after it. Lines join a block only while it
 * would otherwise be whole for under WHOLE, never across NEVER_JOIN, never taking a line EARLY or more before it is
 * sung, at most MAX_LINES. A block hands over to the next through blobs (`handover` seconds split between the two,
 * two frames of blobs when they are under FAST apart), or dissolves after its hold when the next is far. Ripples
 * pass only while the block is at rest for `warp.rest` before and after, and their peaks keep off the words' starts
 * (on the beat, they fall on the beats instead and are short).
 */
export const timeline = (lines: LyricLine[], options: unknown, manifest: Manifest, fps: number): Timeline => {
  const o = trusted(options);
  const frame = 1 / Math.max(1, fps);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const units = unitsOf(lines);
  const n = units.length;

  // lines into blocks
  const groups: Unit[][] = [];
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && j - i < MAX_LINES) {
      const gap = units[j].start - units[i].start;
      if (gap > 1e-6) {
        if (gap - 2 * frame >= WHOLE) break;
        if (units[j].start - units[j - 1].words.at(-1)!.start >= NEVER_JOIN) break;
        // the block starts at least a frame before its first word (build keeps it within EARLY of every line)
        if (units[j].start - (units[i].start - frame) > EARLY) break;
      }
      j++;
    }
    groups.push(units.slice(i, j));
    i = j;
  }

  const m = groups.length;
  const sung = groups.map(g => g[0].start);
  const words = groups.map(g => g.flatMap(u => u.words));
  // when each block would end with nothing after it: its hold, at least its reading time, never long after its lines
  const natural = groups.map((g, k) => {
    const lastEnd = Math.max(...words[k].map(w => w.end));
    const lineEnd = Math.max(...g.map(u => u.end));
    const read = Math.max(DWELL, 0.3 + 0.12 * words[k].length);
    return Math.max(sung[k] + 2 * frame, Math.min(Math.max(lastEnd + o.hold, sung[k] + read), lineEnd + AFTER_LINE - o.exit));
  });
  const lastStart = words.map(ws => Math.max(...ws.map(w => w.start)));
  // the next line of another part of the score (any line of the song that is not one of these and starts after the
  // block's last line): the block has gone, its exit included, before that part's block can arrive, which is at most
  // LATE before its first word whatever its options (a frame more for rounding)
  const own = new Set(units.map(u => u.id));
  const foreign = (manifest.lyrics ?? [])
    .filter(l => !own.has(l.id) && l.text?.trim())
    .map(l => (l.words?.find(w => w.text.trim())?.start ?? l.start))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const after = groups.map(g => foreign.find(t => t > g.at(-1)!.start + 1e-6) ?? Infinity);
  const limit = after.map(t => t - LATE - frame);
  // a block with nothing after it: the exit it wants, shortened (down to a frame) to end before the next part
  const exitWant = sung.map(() => o.exit);
  for (let k = 0; k < m; k++) {
    if (!(natural[k] + o.exit > limit[k])) continue;
    exitWant[k] = Math.max(frame, Math.min(o.exit, limit[k] - Math.max(lastStart[k] + LAST_WORD, sung[k] + 2 * frame)));
    natural[k] = Math.max(sung[k] + 2 * frame, Math.min(natural[k], limit[k] - exitWant[k]));
  }
  const soloLead = leadFor(o.enter, frame);
  // a block hands over to the next when its hold and exit would run into the next one's arrival, unless a line of
  // another part comes between them
  const hands = sung.map((_, k) => k + 1 < m && natural[k] + exitWant[k] > sung[k + 1] - soloLead && !(after[k] < sung[k + 1]));
  // each block's span from its first word: to the next first word, or to its own end
  const span = sung.map((s, k) => (hands[k] ? sung[k + 1] - s : natural[k] + exitWant[k] - s + soloLead));
  // the half of the handover at the start of each block (index k: between k - 1 and k), short enough that the block
  // before starts to pool LAST_WORD after its last word starts; where that leaves no room, the two-frame cut
  const half = sung.map((s, k) => {
    if (!(k > 0 && hands[k - 1])) return 0;
    const h = Math.min(halfFor(span[k - 1], o.handover / 2, frame), halfFor(span[k], o.handover / 2, frame), (s - lastStart[k - 1] - LAST_WORD) / 1.65);
    return h < 2 * frame ? frame : h;
  });

  const build = (): Timed[] => {
    const out: Timed[] = [];
    for (let k = 0; k < m; k++) {
      const soloIn = !(k > 0 && hands[k - 1]);
      const soloOut = !hands[k];
      let enter = soloIn ? Math.max(frame, Math.min(o.enter, span[k] / 3)) : half[k];
      // no line of the block shows more than EARLY before it is sung; a later start shortens the entrance, so the
      // blobs are past their peak by the first word and the block is at rest soon after
      const from = Math.max(0, sung[k] - leadFor(enter, frame), groups[k].at(-1)!.start - EARLY);
      enter = Math.min(enter, Math.max(frame, (sung[k] - from) / 0.65));
      // at the song's very start there is no room for blobs before the first word: the block cuts in plain
      if (sung[k] - from < frame - 1e-9) enter = 0;
      let to: number;
      let exit: number;
      if (soloOut) {
        exit = Math.max(frame, Math.min(exitWant[k], (natural[k] - from) / 3));
        to = Math.min(natural[k] + exit, limit[k]);
      } else {
        exit = half[k + 1];
        to = Math.max(0, sung[k + 1] - leadFor(half[k + 1], frame));
      }
      to = Math.min(to, songEnd);
      if (!(to > from)) continue;
      // a last block cut by the song's end still pools LAST_WORD after its last word starts, or leaves on the cut
      if (soloOut) exit = Math.min(exit, Math.max(frame, to - (lastStart[k] + LAST_WORD)));
      // a block cut short by the song's end: its entrance and exit share what is left
      if (to - from < enter + exit) {
        const k2 = (to - from) / Math.max(1e-9, enter + exit);
        enter = Math.max(Math.min(frame, to - from), enter * k2);
        exit = Math.max(0, Math.min(exit * k2, to - from - enter));
      }
      const id = `${groups[k][0].id}-${k}`;
      out.push({
        id,
        index: k,
        lines: groups[k].map(u => ({ id: u.id, words: u.words })),
        sung: sung[k],
        from,
        to,
        enter,
        exit,
        soloIn,
        soloOut,
        swells: [],
        swell: SWELL,
        waves: [],
        seed: (hash(`${groups[k].map(u => u.words.map(w => w.text).join(' ')).join('|')}|${k}`) % 9973) + 1,
      });
    }
    return out;
  };
  let blocks = build();
  // a block that would not be whole for WHOLE cuts in and out through two frames of blobs (twice: a neighbour moves)
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const b of blocks) {
      const k = b.index;
      if (b.to - b.from - b.enter - b.exit >= WHOLE - 1e-9) continue;
      if (half[k] > frame) {
        half[k] = frame;
        changed = true;
      }
      if (k + 1 < m && half[k + 1] > frame) {
        half[k + 1] = frame;
        changed = true;
      }
    }
    if (!changed) break;
    blocks = build();
  }

  // the ripples
  const beats = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite);
  const onBeat = o.warp.on === 'beat' && beats.length > 0;
  if (o.warp.strength > 0)
    for (const b of blocks) {
      const a = b.from + b.enter;
      const z = b.to - b.exit;
      if (onBeat) {
        b.swell = BEAT_SWELL;
        let free = a + WHOLE;
        for (const t of beats) {
          const s = t - BEAT_SWELL / 2;
          const e = t + BEAT_SWELL / 2;
          // a rest of WHOLE before the exit too
          if (s < free - 1e-9 || e + WHOLE > z + 1e-9) continue;
          b.swells.push(t);
          free = e + WHOLE;
        }
      } else {
        const starts = b.lines.flatMap(l => l.words.map(w => w.start)).sort((x, y) => x - y);
        const reach = SWELL / 4 + WORD_MARGIN;
        let c = a + o.warp.rest + SWELL / 2;
        while (c + SWELL / 2 + o.warp.rest <= z + 1e-9) {
          // a word starting under the peak moves the ripple to after it
          const hit = starts.find(s => Math.abs(s - c) < reach);
          if (hit !== undefined) {
            c = hit + reach + 1e-3;
            continue;
          }
          b.swells.push(c);
          c += SWELL + o.warp.rest;
        }
      }
    }

  // the gentle waves of the hold, in what is left at rest: the block is read at rest for READ_FIRST after it arrives,
  // stays at rest for half its time on screen and for WHOLE at a time; a wave runs into the exit or a strong ripple,
  // or leaves a rest of WHOLE before it
  const height = gentleWarp(o);
  if (height > 0)
    for (const b of blocks) {
      const frames: { t: number; rest: boolean }[] = [];
      for (let t = b.from; t < b.to - 1e-9; t += frame) frames.push({ t, rest: poseAt(b, o, frame, t)?.rest ?? false });
      const restCount = frames.filter(f => f.rest).length;
      let budget = (restCount - frames.length / 2 - 1.5) * frame;
      // the stretches at rest, as [first, end) times
      const runs: [number, number][] = [];
      for (let i = 0; i < frames.length; i++) {
        if (!frames[i].rest) continue;
        let j = i;
        while (j + 1 < frames.length && frames[j + 1].rest) j++;
        runs.push([frames[i].t, frames[j].t + frame]);
        i = j;
      }
      runs.forEach(([s0, e], r) => {
        // the first stretch is read plainly first; a stretch that runs to the block's end keeps a rest of WHOLE
        const s = r === 0 ? s0 + READ_FIRST : s0;
        const intoNext = e < b.to - 1e-9;
        let cur = intoNext ? e : e - WHOLE;
        let joinsEnd = intoNext;
        const placed: Wave[] = [];
        while (budget >= MIN_WAVE - 1e-9 && cur - s >= MIN_WAVE - 1e-9) {
          let len = Math.min(MAX_WAVE, budget, cur - s);
          if (len < MIN_WAVE - 1e-9) break;
          // the rest left before the wave is none (the wave runs on from what is before it) or WHOLE at least
          const before = cur - len - s;
          if (before > 1e-6 && before < WHOLE) len = cur - s <= Math.min(MAX_WAVE, budget) ? cur - s : cur - s - WHOLE;
          if (len < MIN_WAVE - 1e-9) break;
          const start = cur - len;
          // a wave that meets what is not at rest (an exit, a ripple) runs on into it with no fall, so no sliver of
          // rest is left between them
          const joinsStart = r > 0 && start - s < 1e-6;
          placed.push({ from: joinsStart ? start - JOIN : start, to: joinsEnd ? cur + JOIN : cur, rampIn: joinsStart ? 0 : RAMP, rampOut: joinsEnd ? 0 : RAMP });
          budget -= len + frame;
          cur = start - WAVE_GAP;
          joinsEnd = false;
        }
        b.waves.push(...placed.reverse());
      });
      b.waves.sort((x, y) => x.from - y.from);
    }
  return { blocks, o, frame, beatsUsed: onBeat };
};

/** The gentle waves' height in DISP for a look: GENTLE each way at the default strength, never over GENTLE_MAX. */
export const gentleWarp = (o: Options): number => (2 * Math.min(GENTLE_MAX, (GENTLE * o.warp.strength) / 0.7)) / (DISP * PUSH[o.look]);

/** How high the gentle waves are at t (0 to 1): a smooth rise, a hold and a smooth fall. */
export const waveAt = (b: Timed, t: number): number => {
  let most = 0;
  for (const w of b.waves) {
    if (t < w.from || t >= w.to) continue;
    const rise = w.rampIn > 0 ? smooth((t - w.from) / Math.min(w.rampIn, (w.to - w.from) / 4)) : 1;
    const fall = w.rampOut > 0 ? smooth((w.to - t) / Math.min(w.rampOut, (w.to - w.from) / 4)) : 1;
    most = Math.max(most, rise * fall);
  }
  return most;
};

/** How a block is drawn at song time t: how far the liquid pushes (in DISP), how much it pools, its strength, its rows' slide, its level. */
export type Level = 'rest' | 'gentle' | 'peak';
export type Pose = { warp: number; pool: number; opacity: number; slide: number; rest: boolean; level: Level };

const bump = (t: number, c: number, len: number) => (Math.abs(t - c) < len / 2 ? 0.5 * (1 + Math.cos((2 * Math.PI * (t - c)) / len)) : 0);

/** The ripples' height at t (0 to 1), the highest one. */
export const swellAt = (b: Timed, t: number): number => b.swells.reduce((most, c) => Math.max(most, bump(t, c, b.swell)), 0);

/**
 * The block's pose at song time t: out of blobs over its entrance (the last frame of it is at rest), a ripple's
 * swell while it holds, into blobs over its exit (its last frame the blob). A solo entrance and exit fade from and
 * to nothing; at a handover the blobs stay part visible, so one block pools into the next. Null outside its time.
 */
export const poseAt = (b: Timed, o: Options, frame: number, t: number, size = 100): Pose | null => {
  if (t < b.from || t >= b.to) return null;
  const k = b.enter <= 1e-9 ? 1 : b.enter <= frame + 1e-9 ? (t < b.from + frame - 1e-9 ? 0 : 1) : clamp((t - b.from) / (b.enter - frame));
  const u = b.exit <= 1e-9 ? 0 : b.exit <= frame + 1e-9 ? (t >= b.to - frame - 1e-9 ? 1 : 0) : clamp((t - (b.to - b.exit)) / (b.exit - frame));
  const blob = Math.max(1 - smooth(k), smooth(u));
  const swell = swellAt(b, t) * o.warp.strength;
  const warp = Math.max(REST_WARP, blob, swell, b.waves.length ? waveAt(b, t) * gentleWarp(o) : 0);
  // a ripple pools the letters only over its top half
  // the blobs pool only over the strongest part of an entrance or an exit, so the letters are sharp by the first word
  const pool = Math.max(clamp((blob - 0.25) / 0.75), Math.max(0, 2 * swellAt(b, t) - 1) * SWELL_POOL * Math.min(1, o.warp.strength / 0.7));
  const inOp = b.soloIn ? smooth(k / 0.7) : lerp(0.85, 1, smooth(k / 0.6));
  const outOp = b.soloOut ? 1 - smooth((u - 0.3) / 0.7) : lerp(1, 0.85, smooth((u - 0.4) / 0.6));
  const opacity = Math.min(inOp, outOp);
  const slide = Math.max(0.6 * blob, swell);
  const each = (warp * DISP * PUSH[o.look]) / 2;
  const blur = pool * POOL * size;
  const whole = opacity >= 0.999;
  const level: Level =
    each <= REST_DISP + 1e-9 && blur <= REST_BLUR && whole ? 'rest' : each <= GENTLE_MAX + 1e-9 && blur <= GENTLE_BLUR && whole ? 'gentle' : 'peak';
  const rest = level === 'rest';
  return { warp, pool, opacity, slide: rest ? 0 : slide, rest, level };
};

/** A row of a block, placed in frame pixels; `sign` is the way it slides. */
export type Row = { text: string; x: number; y: number; w: number; h: number; sign: number };
/** A block as drawn: its rows, their size, and the box the liquid may push them in (the rows plus `pad` all round). */
export type Block = Timed & { rows: Row[]; mirror: Row[]; size: number; pad: number; box: { x: number; y: number; w: number; h: number } };
export type StylePlan = { blocks: Block[]; o: Options; frame: number };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/** How far past its rows a block's letters may be pushed, as a part of the size: half the strongest push, the slide and a little for the blobs. */
export const padOf = (o: Options): number => (DISP * PUSH[o.look]) / 2 + SLIDE + 0.03;

/** The words in rows no wider than `width`, each row as full as it can be. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows;
};

/** The words in as few rows as fit `width`, then evened out: the narrowest width that keeps that many rows. */
const balanced = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows = wrap(words, width, size, measure);
  if (rows.length < 2) return rows;
  let lo = Math.max(...words.map(w => measure(w, size)));
  let hi = width;
  for (let i = 0; i < 18 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (wrap(words, mid, size, measure).length <= rows.length) hi = mid;
    else lo = mid;
  }
  return wrap(words, hi, size, measure);
};

/**
 * The plan: the timeline's blocks, each laid out as rows centred in the region (a line's words wrap into rows of
 * their own, a stacked line starts a new row), as big as the size option allows, all rows one size, kept inside by
 * the furthest the liquid can push them. With a reflection the block sits over a mirror image of itself. An option of
 * the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const { blocks, o, frame } = timeline(lines, options, manifest, fps);
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const short = Math.min(region.width, region.height);
  const show = (text: string) => (o.allCaps ? text.toUpperCase() : text);
  const padK = padOf(o);
  const layers = o.reflection ? 2 : 1;
  return {
    o,
    frame,
    blocks: blocks.map((b): Block => {
      const texts = b.lines.map(l => l.words.map(w => show(w.text)));
      const fit = (size: number) => {
        const pad = padK * size;
        const w = Math.max(1, inner.w - 2 * pad);
        const rows = texts.flatMap(t => balanced(t, w, size, measure));
        const widest = Math.max(...rows.map(r => measure(r, size)));
        const tall = layers * rows.length * size * PITCH + (layers - 1) * REFLECT_GAP * size;
        return { rows, pad, ok: widest <= w + 1e-6 && tall + 2 * pad <= inner.h + 1e-6, widest, tall };
      };
      let size = o.size * short;
      let f = fit(size);
      while (!f.ok && size > 2) {
        size *= 0.95;
        f = fit(size);
      }
      // a last exact fit, for a row wider or a block taller than the room even at the smallest size tried
      const scale = Math.min(1, (inner.w - 2 * f.pad) / Math.max(1e-6, f.widest), (inner.h - 2 * f.pad) / Math.max(1e-6, f.tall));
      if (scale < 1) {
        size *= scale;
        f = { ...fit(size), rows: f.rows };
      }
      const pad = padK * size;
      const count = f.rows.length;
      const blockH = count * size * PITCH - (PITCH - 1) * size;
      const total = layers * blockH + (layers - 1) * (REFLECT_GAP * size + (PITCH - 1) * size);
      const top = inner.y + (inner.h - total) / 2;
      const rows: Row[] = f.rows.map((text, r) => {
        const w = measure(text, size);
        return { text, x: inner.x + (inner.w - w) / 2, y: top + r * size * PITCH, w, h: size, sign: (r + b.seed) % 2 ? 1 : -1 };
      });
      // the mirror image: the rows in reverse order under the block, upside down
      const below = top + blockH + REFLECT_GAP * size + (PITCH - 1) * size;
      const mirror: Row[] = o.reflection ? rows.map((r, i) => ({ ...r, y: below + (count - 1 - i) * size * PITCH })) : [];
      const all = [...rows, ...mirror];
      const x0 = Math.min(...all.map(r => r.x));
      const x1 = Math.max(...all.map(r => r.x + r.w));
      const y0 = Math.min(...all.map(r => r.y));
      const y1 = Math.max(...all.map(r => r.y + r.h));
      return { ...b, rows, mirror, size, pad, box: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
    }),
  };
};

/** The block that shows at song time t (one at a time: each ends as the next begins), or none. */
export const blockAt = (p: StylePlan, t: number): Block | undefined => p.blocks.find(b => t >= b.from && t < b.to);

/** A block with its pose at t, or none. */
export const liveAt = (p: StylePlan, t: number): { block: Block; pose: Pose } | null => {
  const block = blockAt(p, t);
  if (!block) return null;
  const pose = poseAt(block, p.o, p.frame, t, block.size);
  return pose && pose.opacity > 0 ? { block, pose } : null;
};

/** How far a row slides sideways at a pose, px. */
export const slideOf = (b: Block, r: Row, pose: Pose): number => r.sign * pose.slide * SLIDE * b.size;

/**
 * What the style draws at song time t, in frame pixels: a box a row of the block that shows (and a box a row of its
 * mirror image), slid as the ripple slides it, before the liquid's push; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const live = liveAt(p, t);
  if (!live) return [];
  const { block, pose } = live;
  return [...block.rows, ...block.mirror].map(r => ({ x: r.x + slideOf(block, r, pose), y: r.y, w: r.w, h: r.h, text: r.text }));
};

/** How far the liquid pushes the letters at a pose, px: the displacement filter's scale (it moves a pixel half of it at most each way). */
export const pushOf = (b: Block, o: Options, pose: Pose): number => pose.warp * DISP * PUSH[o.look] * b.size;
/** How far the blobs are blurred at a pose, px. */
export const blurOf = (b: Block, pose: Pose): number => pose.pool * POOL * b.size;
