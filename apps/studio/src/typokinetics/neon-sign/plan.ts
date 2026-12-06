// neon-sign's plan: a word or a few words at a time lit as a neon sign in the middle of the region. The letters blink
// on in a seeded order like a faulty sign (or a tube traces along them, or the sign brightens from its unlit tubes),
// the sign glows and now and then a letter flickers, then it blinks off and the next sign comes on. Pure, with no JSX,
// so it is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// Every letter's brightness at a moment is a function of the plan and the time alone (`levelAt`), so any frame can be
// drawn on its own.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type AccentOn, type AccentPart, type Enter, type Exit, type Face, type Options } from './options.ts';

/** A sign is whole (every letter lit, at rest) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more never share a sign. */
export const NEVER_JOIN = 0.5;
/** A word never shows more than this long before it is sung (it starts the next sign instead). */
export const EARLY = 0.4;
/** Every letter of a sign is lit at most this long after its first word is sung. */
export const LIGHT_BY = 0.2;
/** The longest blink-off. */
export const EXIT_TIME = 0.22;
/** A sign shorter than this comes on and goes off plainly, with one flicker. */
export const FAST = 0.4;
/** No flicker takes a letter off for more than this many frames, and none comes in a sign's first FLICKER_CALM s of being whole. */
export const FLICKER_FRAMES = 2;
export const FLICKER_CALM = 0.25;
/** The most words a sign takes, and only when fewer cannot be whole for WHOLE. */
const MAX_WORDS = 4;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.8;
/** A sign with nothing after it stays at least this long from its start. */
const DWELL = 1;
/** At most this many changes of colour (the accent coming or going, a new tube colour) in any second. */
export const MAX_A_SECOND = 3;
/** Rows sit this many sizes apart. */
const PITCH = 1.12;
/** The glow reaches about this many sizes past a letter: kept inside the region. */
export const GLOW_PAD = 0.4;
/** The reflection: its gap under the sign and its height, in sizes of the type. */
const REFLECT_GAP = 0.12;
const REFLECT_H = 0.75;

const FACES: Face[] = ['tube', 'outline'];
const ENTERS: Enter[] = ['blink', 'trace', 'dim'];
const EXITS: Exit[] = ['blink', 'dim'];
const ACCENT_ON: AccentOn[] = ['marked', 'every', 'none'];
const ACCENT_PARTS: AccentPart[] = ['end', 'letter', 'word'];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inRange = (v: number, a: number, b: number) => v >= a && v <= b;
const smooth = (k: number) => k * k * (3 - 2 * k);

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    size: inRange(o.size, 0.03, 0.6) ? o.size : d.size,
    face: FACES.includes(o.face) ? o.face : d.face,
    enter: ENTERS.includes(o.enter) ? o.enter : d.enter,
    exit: EXITS.includes(o.exit) ? o.exit : d.exit,
    flicker: inRange(o.flicker, 0, 1) ? o.flicker : d.flicker,
    glow: inRange(o.glow, 0, 2) ? o.glow : d.glow,
    ghost: inRange(o.ghost, 0, 1) ? o.ghost : d.ghost,
    hold: inRange(o.hold, 0, AFTER_LINE) ? o.hold : d.hold,
    accent: {
      on: ACCENT_ON.includes(o.accent.on) ? o.accent.on : d.accent.on,
      part: ACCENT_PARTS.includes(o.accent.part) ? o.accent.part : d.accent.part,
      colour: o.accent.colour,
    },
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/** A sung word, whether it is marked, its line and whether it starts its line. */
export type Word = { text: string; start: number; end: number; hero: boolean; lineId: string; lineEnd: number; first: boolean };

/** Which of a line's words are inside a <b> mark of its htmlText; none when the marks cannot be lined up with the words. */
export const marksOf = (line: LyricLine, texts: string[]): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? (line.metadata.htmlText as string) : '';
  if (!/<b>/i.test(html)) return texts.map(() => false);
  const tokens: { text: string; hero: boolean }[] = [];
  let bold = false;
  let word: { text: string; hero: boolean } | null = null;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (part.startsWith('<')) continue;
    else
      for (const ch of part) {
        if (/\s/.test(ch)) word = null;
        else if (word) {
          word.text += ch;
          word.hero ||= bold;
        } else tokens.push((word = { text: ch, hero: bold }));
      }
  }
  return tokens.length === texts.length ? tokens.map(t => t.hero) : texts.map(() => false);
};

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const out: Word[] = [];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    const timed = (line.words ?? []).filter(w => w.text.trim());
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = marksOf(line, texts);
    const step = (line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = Math.max(start, timed.length ? timed[i].end : line.start + (i + 1) * step);
      out.push({ text, start, end, hero: marks[i], lineId: line.id, lineEnd: Math.max(line.end, end), first: i === 0 });
    });
  }
  // a stable sort: the words of overlapping lines take their turns by time
  return out.map((w, i) => ({ w, i })).sort((a, b) => a.w.start - b.w.start || a.i - b.i).map(x => x.w);
};

/**
 * How a sign of `time` seconds splits its time: its entrance, its exit and whether it is a fast one (a plain on with
 * one flicker, a plain off). The entrance is at most LIGHT_BY and a third of the sign; the exit gives way first, then
 * the entrance (to two frames), so the sign is whole for WHOLE when the song allows. Lengths are whole frames.
 */
export const timesOf = (time: number, fps: number): { enter: number; exit: number; fast: boolean } => {
  const frame = 1 / fps;
  const snap = (s: number) => Math.round(s * fps) / fps;
  if (time < FAST) return { enter: 2 * frame, exit: Math.min(frame, Math.max(0, time - 2 * frame)), fast: true };
  let enter = Math.max(2 * frame, snap(Math.min(LIGHT_BY, time / 3)));
  let exit = snap(EXIT_TIME);
  if (time - enter - exit < WHOLE) exit = Math.max(frame, Math.floor((time - enter - WHOLE) * fps + 1e-9) / fps);
  if (time - enter - exit < WHOLE) enter = Math.max(2 * frame, Math.floor((time - exit - WHOLE) * fps + 1e-9) / fps);
  return { enter, exit, fast: false };
};

/** A sign as timed: its words and when it shows. */
export type Timed = { id: string; words: Word[]; from: number; to: number; enter: number; exit: number; fast: boolean };

/**
 * Which words share a sign and when each sign shows. A sign shows from its first word's start to the next sign's start
 * or, with nothing after it, for its hold (at least DWELL from its start), never past AFTER_LINE after its line ends nor
 * on the song's last frame. Words join a sign only while it would otherwise be whole for under WHOLE (or while it is
 * under a small target and the word brings it closer), never across NEVER_JOIN, never taking a word EARLY or more before
 * it is sung. A line break stays the boundary unless a sign on either side would otherwise be whole for under WHOLE.
 */
export const timeline = (lines: LyricLine[], options: unknown, manifest: Manifest, fps: number): Timed[] => {
  const o = trusted(options);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 / fps;
  const words = wordsOf(lines);
  const n = words.length;
  const endOf = (i: number, j: number) => {
    const last = words[j - 1];
    const hold = Math.min(Math.max(last.end + o.hold, words[i].start + DWELL), last.lineEnd + AFTER_LINE, songEnd);
    return Math.min(j < n ? words[j].start : Infinity, hold);
  };
  const wholeOf = (i: number, j: number) => {
    const time = endOf(i, j) - words[i].start;
    const { enter, exit } = timesOf(time, fps);
    return time - enter - exit;
  };
  const target = (count: number) => WHOLE + 0.1 * count;
  const mayTake = (i: number, k: number) =>
    k < n && k - i < MAX_WORDS && words[k].start - words[k - 1].start < NEVER_JOIN && words[k].start - words[i].start <= EARLY + 1e-9;
  /** Whether a sign starting at word j can be whole for WHOLE with the words it may take. */
  const canStand = (j: number) => {
    for (let k = j + 1; k <= n && k - j <= MAX_WORDS; k++) {
      if (wholeOf(j, k) >= WHOLE) return true;
      if (!mayTake(j, k)) return false;
    }
    return false;
  };
  /** The first word of the line after word j's (n at the end). */
  const lineStop = (j: number) => {
    let k = j + 1;
    while (k < n && !words[k].first) k++;
    return k;
  };
  const memo = new Map<string, boolean>();
  /** Whether words [j, e) of one line can be cut into signs of their own, each whole for WHOLE within the bounds. */
  const canSplit = (j: number, e: number): boolean => {
    if (j >= e) return true;
    const key = `${j}-${e}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let ok = false;
    for (let k = j + 1; k <= e && !ok; k++) {
      if (k > j + 1 && !mayTake(j, k - 1)) break;
      ok = wholeOf(j, k) >= WHOLE && canSplit(k, e);
    }
    memo.set(key, ok);
    return ok;
  };
  const groups: [number, number][] = [];
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (mayTake(i, j)) {
      const now = wholeOf(i, j);
      if (now >= WHOLE) {
        if (words[j].first) {
          if (canStand(j)) break;
          j++;
          continue;
        }
        // look one step ahead: if the rest of the line cannot stand on its own, take its next word
        const stranded = !canSplit(j, lineStop(j - 1));
        if (!stranded) {
          if (now >= target(j - i)) break;
          if (!(Math.abs(wholeOf(i, j + 1) - target(j - i + 1)) < Math.abs(now - target(j - i)))) break;
          if (j + 1 < lineStop(j - 1) && !canSplit(j + 1, lineStop(j - 1))) break;
        }
      }
      j++;
    }
    // words sung at the very same moment as the next ones share their sign
    while (j < n && !(endOf(i, j) > words[i].start)) j++;
    const last = groups.at(-1);
    if (!(endOf(i, j) > words[i].start) && last && endOf(last[0], j) > words[last[0]].start) last[1] = j;
    else groups.push([i, j]);
    i = j;
  }
  const out: Timed[] = [];
  for (const [i, j] of groups) {
    const from = words[i].start;
    const to = endOf(i, j);
    if (!(to > from)) continue;
    out.push({ id: `${words[i].lineId}-${i}`, words: words.slice(i, j), from, to, ...timesOf(to - from, fps) });
  }
  return out;
};

/** A word of a sign as laid out: its text, where it starts in its row's text, its box. */
export type PlacedWord = { text: string; row: number; at: number; x: number; y: number; w: number; hero: boolean };
/** A letter (a character that is not a space): its row, its place in the row's text, and its part of the sign. */
export type Letter = {
  row: number;
  at: number;
  word: number;
  /** Where its middle is along the sign, 0 to 1, for a trace. */
  pos: number;
  /** The frame of the entrance it lights on, and the frame it blinks off once (-1 none). */
  on: number;
  blink: number;
  /** The frame of the exit it goes off on, and the frame it relights once (-1 none). */
  off: number;
  relight: number;
  accent: boolean;
};
/** A flicker while the sign holds: a letter off from `t` for `frames` frames. */
export type Flicker = { letter: number; t: number; frames: number };
/** A spark running along a word's baseline: from `t` for `frames` frames, from `x0` along the word (0 to 1) toward `dir`. */
export type Spark = { word: number; t: number; frames: number; x0: number; dir: 1 | -1; seed: number };
export type Row = { text: string; x: number; y: number; w: number };
export type Sign = Timed & {
  rows: Row[];
  size: number;
  placed: PlacedWord[];
  letters: Letter[];
  flickers: Flicker[];
  sparks: Spark[];
  /** The tube colour's place in the palette (0 unless the tube cycles). */
  hue: number;
  /** Whether its accented letters take the second colour (marked accents give way when they would change too often). */
  accented: boolean;
  /** The reflection's top, in frame pixels (when the reflection is on). */
  mirror: number;
};
export type StylePlan = { signs: Sign[]; o: Options; fps: number; edge: number };

/** The rows of a sign's words: the words split into `count` rows as evenly as their widths allow. */
const split = (texts: string[], count: number, unit: (s: string) => number): string[] => {
  if (count <= 1) return [texts.join(' ')];
  if (count >= texts.length) return texts.slice();
  let best: string[] = [texts.join(' ')];
  let bestWidest = Infinity;
  // every way to cut the words into `count` rows (signs have at most MAX_WORDS words, so this is small)
  const walk = (from: number, left: number, acc: string[]) => {
    if (left === 1) {
      const rows = [...acc, texts.slice(from).join(' ')];
      const widest = Math.max(...rows.map(unit));
      if (widest < bestWidest - 1e-9) {
        bestWidest = widest;
        best = rows;
      }
      return;
    }
    for (let k = from + 1; k <= texts.length - left + 1; k++) walk(k, left - 1, [...acc, texts.slice(from, k).join(' ')]);
  };
  walk(0, count, []);
  return best;
};

/** Seconds of colour change in any one second: whether adding `add` keeps every second at MAX_A_SECOND or fewer. */
const fitsCap = (times: number[], add: number[]) => {
  const all = [...times, ...add];
  return add.every(t => all.filter(u => u >= t - 1 + 1e-9 && u <= t + 1e-9).length <= MAX_A_SECOND);
};

/** Which letters of a word take the accent: its end (the last third of its letters), one seeded letter, or all of it. */
const accentOf = (text: string, part: AccentPart, r: () => number): boolean[] => {
  const chars = [...text];
  const isLetter = chars.map(ch => /[\p{L}\p{N}]/u.test(ch));
  const idx = chars.map((_, i) => i).filter(i => isLetter[i]);
  if (part === 'word' || !idx.length) return chars.map(ch => !/\s/.test(ch));
  if (part === 'letter') {
    const pick = idx[Math.floor(r() * idx.length)];
    return chars.map((_, i) => i === pick);
  }
  const count = Math.max(1, Math.ceil(idx.length / 3));
  const from = idx[idx.length - count];
  return chars.map((ch, i) => i >= from && !/\s/.test(ch));
};

/**
 * The plan: the timeline's signs, each laid out in the middle of the region (one row, or rows when that makes it
 * bigger), its letters' blink order, its flickers and sparks. Its glow and its reflection are counted inside the
 * region. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const timed = timeline(lines, o, manifest, fps);
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const short = Math.min(region.width, region.height);
  const most = o.size * short;
  const floor = 0.045 * short;
  const frame = 1 / fps;
  const show = (s: string) => (o.caps ? s.toUpperCase() : s);
  const unit = (s: string) => measure(s, 100) / 100;
  // the height a block of rows takes, in sizes, with its glow and its reflection
  const tall = (rows: number) => 1 + (rows - 1) * PITCH + 2 * GLOW_PAD + (o.reflection ? REFLECT_GAP + REFLECT_H : 0);
  const colourTimes: number[] = [];
  let hue = 0;
  let lastHue = -Infinity;
  const signs = timed.map((s, k): Sign => {
    const r = rng(hash(`${o.seed}|${s.words.map(w => w.text).join(' ')}|${k}`));
    const texts = s.words.map(w => show(w.text));
    // as big as fits: one row, or more rows when one row is well under the biggest size and rows are clearly bigger
    let rowsText = [texts.join(' ')];
    let size = -1;
    for (let count = 1; count <= texts.length; count++) {
      const rowsTry = split(texts, count, unit);
      const widest = Math.max(...rowsTry.map(unit));
      const fit = Math.max(0, Math.min(most, inner.w / (widest + 2 * GLOW_PAD), inner.h / tall(rowsTry.length)));
      // more rows only for a sign that one row leaves well under its biggest size (or under the floor)
      if (size < 0 || (fit > size * (size < floor ? 1 : 1.2) && (size < floor || size < 0.6 * most))) {
        rowsText = rowsTry;
        size = fit;
      }
    }
    const fullH = size * tall(rowsText.length) - 2 * GLOW_PAD * size;
    const top = inner.y + (inner.h - fullH) / 2;
    const rows: Row[] = rowsText.map((text, i) => {
      const w = measure(text, size);
      return { text, x: inner.x + (inner.w - w) / 2, y: top + i * size * PITCH, w };
    });
    // each word's place in its row, and its letters
    const placed: PlacedWord[] = [];
    const letters: Letter[] = [];
    let wi = 0;
    const total = rows.reduce((a, row) => a + row.w, 0) || 1;
    let before = 0;
    rows.forEach((row, ri) => {
      let at = 0;
      for (const text of row.text.split(' ')) {
        const word = s.words[wi];
        const x = row.x + measure(row.text.slice(0, at), size);
        const w = measure(text, size);
        placed.push({ text, row: ri, at, x, y: row.y, w, hero: word?.hero ?? false });
        const accents =
          o.accent.on === 'every' || (o.accent.on === 'marked' && word?.hero) ? accentOf(text, o.accent.part, r) : [...text].map(() => false);
        [...text].forEach((ch, ci) => {
          if (/\s/.test(ch)) return;
          const cx = measure(row.text.slice(0, at) + text.slice(0, ci), size) + measure(ch, size) / 2;
          letters.push({ row: ri, at: at + ci, word: wi, pos: (before + cx) / total, on: 0, blink: -1, off: 0, relight: -1, accent: accents[ci] });
        });
        at += [...text].length + 1;
        wi++;
      }
      before += row.w;
    });
    // the entrance: letters light in a seeded order, the first at once, all of them by its last frame; some blink once
    const nE = Math.round(s.enter * fps);
    const order = letters.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    order.forEach((li, rank) => {
      const L = letters[li];
      L.on = order.length > 1 ? Math.floor((rank * Math.max(0, nE - 1)) / order.length) : 0;
      if (L.on + 1 < nE - 1 && r() < 0.45) L.blink = L.on + 1 + Math.floor(r() * (nE - 2 - L.on));
    });
    // the exit: letters go off in a seeded order, all of them by its last frame; some relight once
    const nX = Math.round(s.exit * fps);
    const outOrder = letters.map((_, i) => i);
    for (let i = outOrder.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [outOrder[i], outOrder[j]] = [outOrder[j], outOrder[i]];
    }
    outOrder.forEach((li, rank) => {
      const L = letters[li];
      L.off = nX >= 3 ? Math.floor((rank * (nX - 1)) / outOrder.length) : 0;
      if (nX >= 3 && L.off + 1 <= nX - 2 && r() < 0.35) L.relight = L.off + 1;
    });
    // flickers while it holds: never in its first FLICKER_CALM s of being whole, never past its exit
    const calmFrom = s.from + s.enter + FLICKER_CALM;
    const holdTo = s.to - s.exit - FLICKER_FRAMES * frame;
    const flickers: Flicker[] = [];
    if (o.flicker > 0 && letters.length && holdTo > calmFrom) {
      const rate = 2.2 * o.flicker;
      let t = calmFrom + (r() * 0.6) / rate;
      while (t < holdTo) {
        flickers.push({ letter: Math.floor(r() * letters.length), t, frames: r() < 0.5 ? 1 : FLICKER_FRAMES });
        t += (0.35 + r() * 1.3) / rate;
      }
    }
    // sparks while it holds, along the words' baselines
    const sparks: Spark[] = [];
    if (o.crackle && placed.length && holdTo > s.from + s.enter) {
      let t = s.from + s.enter + r() * 0.15;
      while (t < s.to - s.exit - 4 * frame) {
        sparks.push({ word: Math.floor(r() * placed.length), t, frames: 3 + Math.floor(r() * 3), x0: r(), dir: r() < 0.5 ? 1 : -1, seed: Math.floor(r() * 1e9) });
        t += 0.12 + r() * 0.3;
      }
    }
    // colours: a marked accent and a cycling tube change colour at most MAX_A_SECOND times a second
    const marked = o.accent.on === 'marked' && letters.some(l => l.accent);
    const accented = o.accent.on === 'every' || (marked && fitsCap(colourTimes, [s.from, s.to]));
    if (marked && accented) colourTimes.push(s.from, s.to);
    if (o.tube.cycle && k > 0 && s.from - lastHue >= 1 / MAX_A_SECOND) {
      hue++;
      lastHue = s.from;
    }
    const mirror = rows[rows.length - 1].y + size + REFLECT_GAP * size;
    return { ...s, rows, size, placed, letters, flickers, sparks, hue, accented, mirror };
  });
  return { signs, o, fps, edge };
};

/** The sign that shows at song time t (one at a time: each is cut by the next), or none. */
export const signAt = (p: StylePlan, t: number): Sign | undefined => p.signs.find(s => t >= s.from && t < s.to);

/** The frame of a sign's own clock at t (0 at its start). */
const frameOf = (p: StylePlan, from: number, t: number) => Math.floor((t - from) * p.fps + 1e-6);

/** Where a trace's bright head is along the sign at t, 0 to 1, while it traces; null otherwise. */
export const headAt = (p: StylePlan, s: Sign, t: number): number | null =>
  p.o.enter === 'trace' && !s.fast && t >= s.from && t < s.from + s.enter ? clamp((t - s.from) / s.enter) : null;

/**
 * How lit a letter of a sign is at song time t: 1 lit, 0 dark (only its unlit tube shows), between while it dims.
 * The entrance blinks letters on in their order (or the trace lights each one the head has passed, or all brighten
 * together); a fast sign is on, off for one frame, on. The exit blinks them off (or dims them); a short exit is a plain off.
 */
export const levelAt = (p: StylePlan, s: Sign, li: number, t: number): number => {
  if (t < s.from || t >= s.to) return 0;
  const L = s.letters[li];
  const o = p.o;
  if (t >= s.to - s.exit - 1e-9) {
    const g = frameOf(p, s.to - s.exit, t);
    const nX = Math.round(s.exit * p.fps);
    if (s.fast || nX < 3) return 0;
    if (o.exit === 'dim') return 1 - smooth(clamp((t - (s.to - s.exit)) / (s.exit - 1 / p.fps)));
    return g < L.off || g === L.relight ? 1 : 0;
  }
  if (t < s.from + s.enter - 1e-9) {
    const f = frameOf(p, s.from, t);
    if (s.fast) return f === 1 ? 0 : 1;
    if (o.enter === 'trace') return (headAt(p, s, t) ?? 1) >= L.pos ? 1 : 0;
    if (o.enter === 'dim') return Math.max(0.05, smooth(clamp((t - s.from + 1 / p.fps) / s.enter)));
    return f >= L.on && f !== L.blink ? 1 : 0;
  }
  for (const fl of s.flickers) if (fl.letter === li && t >= fl.t && t < fl.t + fl.frames / p.fps) return 0;
  return 1;
};

/** Whether a sign is whole at t: every letter lit at 0.9 or more (it has no move, turn or blur). */
export const wholeAt = (p: StylePlan, s: Sign, t: number): boolean => s.letters.every((_, i) => levelAt(p, s, i, t) >= 0.9);

/** The sparks of a sign at t, each with how far it has run (0 to 1). */
export const sparksAt = (p: StylePlan, s: Sign, t: number): { spark: Spark; k: number }[] =>
  s.sparks.filter(sp => t >= sp.t && t < sp.t + sp.frames / p.fps).map(spark => ({ spark, k: (t - spark.t) / (spark.frames / p.fps) }));

/**
 * What the style draws at song time t, in frame pixels: a box a word of the sign that shows (it has no move, turn or
 * scale); [] when no sign shows. The reflection, the trace's head and the sparks are not lyric text and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const s = signAt(p, t);
  if (!s) return [];
  const lit = s.placed.map((_, wi) => s.letters.some((l, li) => l.word === wi && levelAt(p, s, li, t) > 0));
  // a word with no letter lit still shows as its unlit tube when the ghost is on
  return s.placed.filter((_, wi) => lit[wi] || p.o.ghost > 0).map(w => ({ x: w.x, y: w.y, w: w.w, h: s.size, text: w.text }));
};

/** A colour change of the tube: the palette a cycling tube takes its colours from. */
export const PALETTE = ['#ff2fcf', '#2fd6ff', '#ffb41f', '#7cff4f', '#b06bff', '#ff3d4f'];
/** The neon defaults when neither the options nor the video give colours. */
export const TUBE = '#ff2fcf';
export const ACCENT = '#ff9a1f';

export type { Manifest };
