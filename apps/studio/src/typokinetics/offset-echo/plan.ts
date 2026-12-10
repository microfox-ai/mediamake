// offset-echo's plan: which words share a screen, where their letters rest, how far the copies behind them fan out,
// and when each unit pops in, fans out, holds, folds back and scatters. Worked out once from the lines; pure, with no
// JSX, so it is tested in node with a stand-in measure. index.tsx only draws `poseAt` for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { isColour } from './colours.ts';
import { COPY_COLOURS, DEFAULTS, DIRECTIONS, KEYS, VARIANTS, type Direction, type Options } from './options.ts';

/** A unit's entrance starts this long before its first word is sung, s. */
export const LEAD = 0.035;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (every letter at rest and at full strength), s. */
export const WHOLE = 0.25;
/** The most words a unit takes, whatever the singing. */
export const MOST_WORDS = 4;
/** The longest the pop takes (its letters one after another), s; fast singing shortens it. */
export const POP = 0.15;
/** The share of the pop over which the letters' starts are spread, left to right. */
const STAGGER = 0.45;
/** How far a letter overshoots as it pops, and how far it is jolted (a share of the size) and turned (degrees). */
export const PEAK = 1.1;
const JOLT = 0.035;
const TURN = 7;
/** Room kept round the words for the pop and the jolt, a share of the size on each side. */
const PAD = 0.1;
/** A unit leaving on its own: the copies fold back in this long, then its letters scatter in this long, s. */
export const FOLD = 0.2;
export const SCATTER = 0.3;
/** Below this much time to leave, a unit just fades, s. */
const SHORT_OUT = 0.12;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** How late a unit may come in after its usual start when the unit before it needs the time to stand whole, s. */
export const LATE = 0.06;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** A unit with room grows until its words are `fill` of the region's width or this share of its height. */
export const FILL_H = 0.4;
/**
 * At most this many changes of the copies start in any second, counted on the drawn frames: a fan-out, a fold-back,
 * and an arrival whose copies stand out differently from the screen before it. And at most this many key colours.
 */
export const CHANGES = 3;
export const KEY_ARRIVALS = 3;
/** In a tight region the fan shrinks first, down to this share of its full length, before the words get smaller. */
export const FAN_MIN = 0.3;
/** Before a cut, the copies fold back in this long (at least 3 frames) where the cap leaves room, s. */
export const CUT_FOLD = 0.12;
/** A cut fold starts at least this long after the unit is whole, s. */
const HELD = 0.1;
/** How far a zigzag letter steps up or down, a share of the size, and the room added between its letters (em). */
const ZIG = 0.16;
const ZIG_TRACK = 0.08;
/** The copies sway over this many seconds while a unit holds. */
const SWAY_PERIOD = 2.4;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeInOut = (k: number) => {
  const x = clamp(k);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  const colour = (v: string) => (isColour(v) ? v.trim() : '');
  return {
    variant: pick(VARIANTS, o.variant, d.variant),
    size: within(o.size, 16, 400, d.size),
    fill: within(o.fill, 0, 0.9, d.fill),
    caps: o.caps,
    copies: Math.round(within(o.copies, 1, 10, d.copies)),
    direction: pick(DIRECTIONS, o.direction, d.direction),
    step: within(o.step, 0.02, 0.8, d.step),
    colours: pick(COPY_COLOURS, o.colours, d.colours),
    fan: { time: within(o.fan.time, 0.05, 1, d.fan.time), sway: within(o.fan.sway, 0, 0.3, d.fan.sway) },
    key: pick(KEYS, o.key, d.key),
    hold: within(o.hold, 0, 5, d.hold),
    colour: { word: colour(o.colour.word), key: colour(o.colour.key), ink: colour(o.colour.ink), trail: colour(o.colour.trail) },
  };
};

/** Each direction as a unit vector on the screen (y down). A diagonal leans down more than across, as a dropped shadow does. */
export const VECTORS: Record<Direction, [number, number]> = {
  'down-right': [0.45, 0.893],
  'down-left': [-0.45, 0.893],
  'up-right': [0.45, -0.893],
  'up-left': [-0.45, -0.893],
  down: [0, 1],
  up: [0, -1],
  right: [1, 0],
  left: [-1, 0],
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- words

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
export const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const own = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
  if (own.length === texts.length && own.length && bare(own.map(w => w.text).join('')) === bare(texts.join('')))
    return own.map((w, i) => ({ text: texts[i], start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const step = (end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

/** Which of a line's words its htmlText marks with <b>; a line whose words are all marked counts as having none. */
export const marksOf = (line: LyricLine, words: string[]): boolean[] => {
  const none = words.map(() => false);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b>/i.test(html)) return none;
  const marked: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
  }
  let out: boolean[];
  if (marked.length === words.length) out = marked;
  else {
    const set = new Set<string>();
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (bare(w)) set.add(bare(w));
    out = words.map(w => set.has(bare(w)));
  }
  return out.every(Boolean) ? none : out;
};

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out (the next line takes over). */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const keys = marksOf(line, words.map(w => w.text));
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    let pushed = 0;
    words.forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, key: keys[k] });
        pushed++;
      }
    });
    if (pushed) out[out.length - 1].last = true;
  });
  return out;
};

// ---------------------------------------------------------------- units

/** 0.25 s rounded up to whole frames: a stretch that long holds that many drawn frames wherever the frames fall. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/** How long a unit's pop takes: at most POP and a third of its time, short enough to leave it 0.25 s whole; at least a frame (a cut). */
export const popOf = (room: number, frame: number) => clamp(Math.min(POP, room / 3, room - aimOf(frame)), frame, POP);

/**
 * The units: runs of words shown together. A unit's words all pop in together as its first word is sung. A word that
 * can stand whole 0.25 s by itself stands alone; words join only where they must, crossing a line break when that is
 * the only way. Of the ways to cut the song into units, it takes the one that leaves a unit whole under 0.25 s least,
 * then the one that leaves the most words alone, then the one whose shared screens are smallest, then the one that
 * crosses the fewest line breaks. A unit never takes a word sung 0.5 s or more after the one before, a word it would
 * draw more than 0.4 s before it is sung, nor a fifth word.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const wholeOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const start = startOf(i);
    return next - (start + popOf(next - start, frame));
  };
  const joins = (i: number, j: number) => S[j].start - S[j - 1].start < APART - 1e-9 && S[j].start - startOf(i) <= EARLY + 1e-9;
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && !joins(i, j - 1)) break;
      let breaks = 0;
      for (let k = i; k < j - 1; k++) if (S[k].last) breaks++;
      const size = j - i;
      const cost = best[i] + 1e5 * Math.max(0, aim - wholeOf(i, j - 1)) + (size > 1 ? size + 0.1 * (size - 1) : 0) + 0.02 * breaks;
      if (cost < best[j] - 1e-9) {
        best[j] = cost;
        from[j] = i;
      }
    }
  }
  const units: [number, number][] = [];
  for (let j = n; j > 0; j = from[j]) units.unshift([from[j], j - 1]);
  return units;
};

// ---------------------------------------------------------------- the plan's types

type Box = { x: number; y: number; w: number; h: number };
/** A letter (a whole cluster) as laid out at rest, in frame px: its box's top-left, its width. */
export type Letter = { text: string; word: number; x: number; y: number; w: number };
export type UnitWord = { text: string; sung: number; key: boolean };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its pop starts, the pop's length, it is whole (every letter at rest), it starts leaving, it is gone. */
  start: number;
  pop: number;
  whole: number;
  exit: number;
  gone: number;
  /**
   * Seconds the copies take to fold back, from `foldAt` (0: no fold). Before a gap the fold starts its exit and the
   * letters scatter after it; before a cut it ends at the cut.
   */
  fold: number;
  foldAt: number;
  /** It is replaced by the next unit at once (a cut). */
  handover: boolean;
  /** How far its copies stand out as it arrives (0 folded, 1 the full fan): 0 when it fans out, else the screen's. */
  arrive: number;
  /** When its copies fan out (to the full fan, from `arrive`); Infinity: they never do. */
  fanAt: number;
  /** Its copies fan out while it shows (fanAt is finite). */
  fans: boolean;
  /** Its marked words show the key colour (false where that would bring more than 3 key colours in a second). */
  keyColour: boolean;
  words: UnitWord[];
  letters: Letter[];
  size: number;
  /** The box round all its letters at rest. */
  block: Box;
  /** The fan's full length, px, along `dir`: the farthest copy sits this far from the word. */
  fan: number;
  /** Seeds for the letters' jolt as they pop. */
  seed: number;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; dir: [number, number] };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
export const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string };
/** The look's measures, per unit of size: the room between words, the row pitch, a row's height, the letter tracking. */
const metricsOf = (o: Options) => {
  const zig = o.variant === 'zigzag';
  return { gap: zig ? 0.45 : 0.3, pitch: o.variant === 'script' ? 1.3 : 1.08, rowH: zig ? 1 + 2 * ZIG : 1, track: zig ? ZIG_TRACK : 0 };
};

/**
 * The style's plan. Words join into short units only where they come too fast to be read one by one (`unitsOf`). A
 * unit's letters pop in one after another with a small jolt as its first word is sung; its copies fan out behind it at
 * the same time, then sway a little while it holds (at most 3 changes of the copies start in a second; a unit that would
 * be one more arrives with its copies as the screen had them). The next unit cuts it away, its copies snapping back in
 * the last frames where there is time; with a gap after it, it holds its reading time, then its copies fold back and
 * its letters scatter, last first. Before another part's line (in manifest.lyrics) it is gone 0.2 s and a frame early:
 * its exit gives way first, then its hold. Every unit sits at the same spot, its words and fan together centred in the
 * region, as big as its room allows (`fill`); in a tight region the fan shrinks before the words do. A line with no text
 * is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const dir = VECTORS[o.direction];
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = cut ?? unitsOf(S, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const m = metricsOf(o);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each unit pops in, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const aim = aimOf(frame);
  const units: Unit[] = [];
  const late: number[] = ranges.map(() => 0);
  ranges.forEach(([i, j], u) => {
    const start = startOf(i) + late[u];
    let next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const popTo = (limit: number) => Math.max(frame, Math.min(popOf(limit - start, frame), stop < next ? Math.max(frame, limit - start - aim) : POP));
    let pop = popTo(Math.min(next, stop));
    // where no cut into units leaves this one its 0.25 s whole, the next comes in up to LATE after its usual start
    const lacking = aim - (next - (start + pop));
    if (next < stop && lacking > 1e-9) {
      late[u + 1] = Math.min(LATE, lacking, stop - next);
      next += late[u + 1];
      pop = popTo(Math.min(next, stop));
    }
    const whole = start + pop;
    const n = j - i + 1;
    const lastLine = S[j].last ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), S[j].end, lastLine, S[j].last ? whole + LINE_TAIL : 0) + o.hold;
    let exit: number;
    let gone: number;
    let handover = false;
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      handover = true;
      exit = gone = next;
    } else {
      // on its own: its reading time, then it leaves; before a bound the exit gives way first, then the hold, but it
      // stays whole 0.25 s (at the song's end its whole reading time) unless the song itself ends
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      // gone before the next unit comes, too
      const until = Math.min(stop, next);
      const outLen = clamp(until - whole - want, 0, FOLD + SCATTER);
      exit = Math.min(Math.max(natural, whole + want), until - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd));
    }
    const out = gone - exit;
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      pop,
      whole,
      exit,
      gone,
      fold: out >= SHORT_OUT ? Math.min(FOLD, out * (FOLD / (FOLD + SCATTER))) : 0,
      foldAt: exit,
      handover,
      arrive: 0,
      fanAt: start,
      fans: true,
      keyColour: false,
      words: S.slice(i, j + 1).map(w => ({ text: o.caps ? w.text.toLocaleUpperCase() : w.text, sung: w.start, key: w.key })),
      letters: [],
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      fan: 0,
      seed: hash(`${S[i].line.id}:${i}:${S[i].text}`),
    });
  });

  // 2. a change of the copies (they fan out, fold back, or arrive standing out differently from the screen before) is
  // a change of the screen's brightness: at most 3 start in any second, counted with 2 frames to spare. First pass, in
  // order: a unit fans out as it pops in where that fits; where it does not, it arrives with its copies as the screen
  // had them (out after a screen with copies out, folded after a gap or folded copies), which changes nothing but the
  // cut, and fans out later in its time if a slot comes. A fold before a gap that would break the cap is dropped (its
  // letters scatter with their copies).
  const changes: number[] = [];
  const span = 1 + 2 * frame;
  const fits = (at: number) => windowOk([...changes, at], CHANGES, span);
  const lean = (u: Unit) => (u.handover ? u.gone : u.exit) - 0.5 * o.fan.time;
  units.forEach((u, k) => {
    const prev = units[k - 1];
    const before = prev && prev.gone >= u.start - 1e-6 ? rawAt(o, prev, prev.gone - 1e-6) : 0;
    u.arrive = 0;
    u.fanAt = Infinity;
    if (u.gone - u.start > 3 * frame && fits(u.start)) u.fanAt = u.start;
    else {
      u.arrive = before;
      if (before < 0.9)
        for (let t = u.start + frame; t <= lean(u) + 1e-9; t += frame)
          if (fits(t)) {
            u.fanAt = t;
            break;
          }
    }
    if (u.fanAt < Infinity) changes.push(u.fanAt);
    if (u.fold > 0) {
      if (rawAt(o, u, u.exit) > 0.1 && fits(u.exit)) changes.push(u.exit);
      else u.fold = 0;
    }
    u.fans = u.fanAt < Infinity;
  });
  // second pass: before a cut to a unit that fans out from nothing, the copies fold back in the last frames, faster
  // and faster into the cut, and the next unit's fan springs out of it: the copies never stop moving, so the fold and
  // that fan-out are one change, which starts with the fold (the count moves it there, where the cap must hold it).
  // Only where the unit has been whole a moment and its own fan is out by then.
  const cutFold = Math.max(CUT_FOLD, 3 * frame);
  units.forEach((u, k) => {
    const next = units[k + 1];
    if (!u.handover || !next || next.fanAt !== next.start || next.arrive !== 0) return;
    const at = u.gone - cutFold;
    // the copies only: its letters stay whole through the fold, to the cut; the fan has been out a moment first
    if (at < u.whole + HELD - 1e-9) return;
    if (u.fanAt < Infinity && at < u.fanAt + 0.6 * o.fan.time - 1e-9) return;
    if (rawAt(o, u, at) < 0.3) return;
    const i = changes.indexOf(next.start);
    changes.splice(i, 1);
    if (!fits(at)) {
      changes.splice(i, 0, next.start);
      return;
    }
    u.fold = cutFold;
    u.foldAt = at;
    changes.push(at);
  });
  // only the marked word takes the key colour, and at most 3 key colours arrive in any second
  if (o.key === 'colour') {
    const arrivals: number[] = [];
    for (const u of units) {
      if (!u.words.some(w => w.key)) continue;
      if (windowOk([...arrivals, u.start], KEY_ARRIVALS)) {
        u.keyColour = true;
        arrivals.push(u.start);
      }
    }
  }

  // 3. sizes: each unit fills its room. It grows past the base until its words are `fill` of the region's width or
  // FILL_H of its height, never smaller than the base; in a tight region its fan gets shorter first (down to FAN_MIN of
  // its length), then its words. Never under the floor unless nothing else fits.
  const ax = Math.abs(dir[0]);
  const ay = Math.abs(dir[1]);
  const fullFan = o.copies * o.step;
  const tokWidth = (t: Tok, size: number) => measure(t.text, size) + m.track * size * Math.max(0, clusters(t.text).length - 1);
  /** A unit's words in rows: the rows and the block's width and height. */
  const shape = (rows: Tok[][], size: number) => {
    const rowW = (row: Tok[]) => row.reduce((s, t) => s + tokWidth(t, size), 0) + m.gap * size * (row.length - 1);
    return { rows, w: Math.max(...rows.map(rowW)), h: rows.length * m.rowH * size + (rows.length - 1) * (m.pitch - 1) * size };
  };
  /** The size at which `rows` fit the box with a fan of `share` of its length, from their width and height at the base size. */
  const fitAt = (rows: Tok[][], share: number) => {
    const s = shape(rows, base);
    const w = s.w + 2 * PAD * base + ax * share * fullFan * base;
    const h = s.h + 2 * PAD * base + ay * share * fullFan * base;
    return base * Math.min(box.w / Math.max(1e-6, w), box.h / Math.max(1e-6, h));
  };
  /** The size `rows` would take with all the room they want: the base, or bigger up to `fill` wide and FILL_H tall. */
  const roomOf = (rows: Tok[][]) => {
    const s = shape(rows, base);
    const grown = base * Math.min((o.fill * region.width) / Math.max(1e-6, s.w), (FILL_H * region.height) / Math.max(1e-6, s.h));
    return Math.max(base, o.fill > 0 ? grown : base);
  };
  /** The size `rows` take: their room, unless the box holds them only smaller with the least fan. */
  const fitOf = (rows: Tok[][]) => Math.min(fitAt(rows, FAN_MIN), roomOf(rows));
  /** The words in 1 to 3 rows, whichever fits biggest (fewer rows unless more are plainly bigger). */
  const arrange = (toks: Tok[]): { rows: Tok[][]; fit: number } => {
    // a way that cuts the fan counts as 15 % smaller, so the words take more rows rather than lose their fan
    const worth = (rows: Tok[][], f: number) => f * (fitAt(rows, 1) >= f - 1e-9 ? 1 : 0.85);
    let bestRows: Tok[][] = [toks];
    let bestFit = fitOf(bestRows);
    let bestWorth = worth(bestRows, bestFit);
    const consider = (rows: Tok[][]) => {
      const f = fitOf(rows);
      const w = worth(rows, f);
      if (w > bestWorth * (rows.length > bestRows.length ? 1.15 : 1)) {
        bestRows = rows;
        bestFit = f;
        bestWorth = w;
      }
    };
    const n = toks.length;
    for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
    if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
    return { rows: bestRows, fit: bestFit };
  };
  /** Words too long to fit even at the floor, broken between whole letters into pieces that fit; each piece a token. */
  const breakLong = (toks: Tok[]): Tok[] => {
    const room = (box.w - 2 * PAD * floor - ax * FAN_MIN * fullFan * floor) * 0.98;
    return toks.flatMap(t => {
      if (tokWidth(t, floor) <= room) return [t];
      const out: Tok[] = [];
      let chunk = '';
      for (const c of clusters(t.text)) {
        if (chunk && tokWidth({ word: t.word, text: chunk + c }, floor) > room) {
          out.push({ word: t.word, text: chunk });
          chunk = '';
        }
        chunk += c;
      }
      if (chunk) out.push({ word: t.word, text: chunk });
      return out;
    });
  };
  const layouts = units.map(u => {
    let toks: Tok[] = u.words.map((w, word) => ({ word, text: w.text }));
    let { rows, fit } = arrange(toks);
    if (fitAt(rows, FAN_MIN) < floor) {
      toks = breakLong(toks);
      if (toks.length > u.words.length) {
        // pieces of a long word, wrapped into as many rows as they need at the floor
        const room = box.w - 2 * PAD * floor - ax * FAN_MIN * fullFan * floor;
        rows = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && shape([[...last, t]], floor).w <= room) last.push(t);
          else rows.push([t]);
        }
        fit = fitOf(rows);
      }
    }
    return { rows, fit };
  });
  // 4. where each unit's letters rest: its words and its fan together centred in the box; the fan as long as the box
  // allows, up to its full length
  units.forEach((u, k) => {
    const { rows, fit } = layouts[k];
    const size = fit;
    const sh = shape(rows, size);
    const pad = PAD * size;
    const fx = ax > 1e-9 ? (box.w - sh.w - 2 * pad) / ax : Infinity;
    const fy = ay > 1e-9 ? (box.h - sh.h - 2 * pad) / ay : Infinity;
    const fan = Math.max(0, Math.min(fullFan * size, fx, fy));
    const uw = sh.w + ax * fan;
    const uh = sh.h + ay * fan;
    const bx = box.x + (box.w - uw) / 2 + (dir[0] < 0 ? ax * fan : 0);
    const by = box.y + (box.h - uh) / 2 + (dir[1] < 0 ? ay * fan : 0);
    const letters: Letter[] = [];
    let y = by;
    for (const row of rows) {
      const rowW = row.reduce((s, t) => s + tokWidth(t, size), 0) + m.gap * size * (row.length - 1);
      let x = bx + (sh.w - rowW) / 2;
      for (const t of row) {
        let prefix = '';
        clusters(t.text).forEach((c, ci) => {
          const lx = x + measure(prefix, size) + m.track * size * ci;
          const w = measure(prefix + c, size) - measure(prefix, size);
          const zig = o.variant === 'zigzag' ? (letters.length % 2 ? ZIG : -ZIG) * size + ZIG * size : 0;
          letters.push({ text: c, word: t.word, x: lx, y: y + zig, w: Math.max(0, w) });
          prefix += c;
        });
        x += tokWidth(t, size) + m.gap * size;
      }
      y += m.rowH * size + (m.pitch - 1) * size;
    }
    u.letters = letters;
    u.size = size;
    u.block = { x: bx, y: by, w: sh.w, h: sh.h };
    u.fan = fan;
  });
  return { units, o, region, frame, dir };
};

/** Whether no window of 1 s holds more than `cap` of the times. */
const windowOk = (times: number[], cap: number, span = 1) => {
  const s = [...times].sort((a, b) => a - b);
  for (let a = 0, b = 0; a < s.length; a++) {
    while (b < s.length && s[b] < s[a] + span - 1e-9) b++;
    if (b - a > cap) return false;
  }
  return true;
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A letter drawn at a moment, in frame px: its box at rest moved, scaled about its centre and turned. */
export type Drawn = {
  unit: string;
  letter: number;
  word: number;
  text: string;
  /** Its box at rest, before the scale and turn (x, y the top-left), and the move, scale and turn of the moment. */
  x: number;
  y: number;
  w: number;
  size: number;
  scale: number;
  turn: number;
  opacity: number;
  role: 'word' | 'key';
  /** How far the copies stand out at this moment: 0 (folded behind the letter) to 1 (the full fan). */
  spread: number;
};

/** How far a unit's copies stand out at song time t, 0 to 1. */
export const spreadAt = (p: StylePlan, u: Unit, t: number): number =>
  // a slow sway, only ever shorter than the full fan, on the song's clock so it runs on unbroken across a cut
  clamp(rawAt(p.o, u, t) * (1 - p.o.fan.sway * (0.5 - 0.5 * Math.cos((2 * Math.PI * Math.max(0, t)) / SWAY_PERIOD))));

/** How far a unit's copies stand out at t before the sway: as it arrived, fanning out, folding back. */
const rawAt = (o: Options, u: Pick<Unit, 'arrive' | 'fanAt' | 'fold' | 'foldAt' | 'handover'>, t: number): number => {
  let s = t < u.fanAt ? u.arrive : lerp(u.arrive, 1, easeOut((t - u.fanAt) / o.fan.time));
  // before a gap the fold eases in and out; before a cut it speeds into the cut
  const k = clamp((t - u.foldAt) / u.fold);
  if (u.fold > 0 && t >= u.foldAt) s *= u.handover ? 1 - k * k : 1 - easeInOut(k);
  return clamp(s);
};

/** Everything drawn at song time t: each letter of each unit that shows, with its copies' spread. */
export const poseAt = (p: StylePlan, t: number): Drawn[] => {
  const out: Drawn[] = [];
  for (const u of p.units) {
    if (t < u.start || t >= u.gone || u.gone <= u.start) continue;
    const spread = spreadAt(p, u, t);
    const n = u.letters.length;
    const rand = rng(u.seed);
    // a unit cut away never scatters
    const scatterFrom = u.handover ? Infinity : u.exit + u.fold;
    const out_ = u.gone - scatterFrom;
    u.letters.forEach((l, k) => {
      const jx = (rand() * 2 - 1) * JOLT * u.size;
      const jy = (rand() * 2 - 1) * JOLT * u.size;
      const turn0 = (rand() * 2 - 1) * TURN;
      let x = l.x;
      let y = l.y;
      let scale = 1;
      let turn = 0;
      let opacity = 1;
      if (t < u.whole) {
        // its own pop: a short overshoot with a jolt that settles; the letters start one after another, left to right
        const lag = n > 1 ? (STAGGER * u.pop * k) / (n - 1) : 0;
        const len = Math.max(1e-6, u.pop - (n > 1 ? STAGGER * u.pop : 0));
        const from = u.start + lag;
        if (u.pop <= 1.5 * p.frame) {
          // a cut: in at full strength at once
        } else if (t < from) {
          return;
        } else {
          const kk = clamp((t - from) / len);
          // strength read at the frame's end, so a letter's first frame already shows it
          opacity = clamp((t - from + p.frame) / (0.45 * len + p.frame));
          scale = kk < 0.6 ? lerp(0.35, PEAK, easeOut(kk / 0.6)) : lerp(PEAK, 1, easeInOut((kk - 0.6) / 0.4));
          const settle = 1 - easeOut(kk);
          x += jx * settle;
          y += jy * settle;
          turn = turn0 * settle;
          if (kk >= 1) {
            scale = 1;
            turn = 0;
            x = l.x;
            y = l.y;
          }
        }
      } else if (t >= scatterFrom && out_ > 0) {
        if (u.fold === 0 && out_ < SHORT_OUT) {
          opacity = 1 - clamp((t - scatterFrom) / out_);
        } else {
          // the scatter: each letter flies to the corner and shrinks, the last letter first
          const lag = n > 1 ? (0.4 * out_ * (n - 1 - k)) / (n - 1) : 0;
          const len = Math.max(1e-6, out_ - (n > 1 ? 0.4 * out_ : 0));
          const kk = clamp((t - scatterFrom - lag) / len);
          const e = easeInOut(kk);
          // toward the block's top right corner (most of the way), so it never leaves the block
          const toX = u.block.x + u.block.w - l.w / 2 - (l.x + l.w / 2);
          const toY = u.block.y + u.size / 2 - (l.y + u.size / 2);
          x = l.x + toX * 0.75 * e;
          y = l.y + toY * 0.75 * e;
          scale = lerp(1, 0.2, e);
          turn = turn0 * 2 * e;
          opacity = kk < 0.6 ? 1 : 1 - (kk - 0.6) / 0.4;
          if (opacity <= 1e-3) return;
        }
      }
      if (opacity <= 1e-3) return;
      const role: Drawn['role'] = u.keyColour && u.words[l.word].key ? 'key' : 'word';
      out.push({ unit: u.id, letter: k, word: l.word, text: l.text, x, y, w: l.w, size: u.size, scale, turn, opacity, role, spread });
    });
  }
  return out;
};

/** The upright box round a letter as drawn: its box scaled about its centre and turned. */
export const boxOf = (d: Drawn): Box => {
  const r = (Math.abs(d.turn) * Math.PI) / 180;
  const w0 = d.w * d.scale;
  const h0 = d.size * d.scale;
  const w = w0 * Math.cos(r) + h0 * Math.sin(r);
  const h = w0 * Math.sin(r) + h0 * Math.cos(r);
  const cx = d.x + d.w / 2;
  const cy = d.y + d.size / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
};

/** The offset of copy k (1 = nearest the word) of a unit at a spread, px. */
export const copyOffset = (p: StylePlan, u: { fan: number }, k: number, spread: number): [number, number] => {
  const d = (u.fan * spread * k) / p.o.copies;
  return [p.dir[0] * d, p.dir[1] * d];
};

/** The boxes of every copy drawn at t (not text to read: the copies are the style's material). */
export const copyBoxesAt = (p: StylePlan, t: number): Box[] => {
  const byId = new Map(p.units.map(u => [u.id, u]));
  return poseAt(p, t).flatMap(d => {
    const u = byId.get(d.unit)!;
    const b = boxOf(d);
    return Array.from({ length: p.o.copies }, (_, k) => {
      const [ox, oy] = copyOffset(p, u, k + 1, d.spread);
      // a letter popping or shrinking draws its copies nearer, never farther than the fan
      const k_ = Math.min(1, d.scale);
      return { x: b.x + ox * k_, y: b.y + oy * k_, w: b.w, h: b.h };
    });
  });
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter of the front word that shows (any strength
 * above 0), its scale and turn of that moment applied; [] when nothing shows. The copies behind are not boxes.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  poseAt(p, t).map(d => {
    const b = boxOf(d);
    return { ...b, text: d.text };
  });

export { windowOk };
