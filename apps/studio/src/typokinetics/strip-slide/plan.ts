// strip-slide's plan: which words share a screen, where they rest, and how the strips they are cut into slide
// together, hold a hair apart and slide away. Worked out once from the lines; pure, with no JSX, so it is tested in
// node with a stand-in measure. index.tsx only draws `poseAt` for the current frame.
//
// The cuts are one grid for the whole region (lines across it at a fixed pitch, or down it), so every screen is cut
// in the same places: at a handover each strip of the new words comes in through the same cut the old words leave by,
// pushing them out the far side.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, DIRECTIONS, FONT_NAMES, KEYS, OUTLINES, type Options } from './options.ts';

/** A screen's slide starts this long before its first word is sung, s. */
export const LEAD = 0.08;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A screen never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a screen stands whole (every strip true and at full strength), s. */
export const WHOLE = 0.25;
/** The least slide that reads as strips sliding together, s: a word stands alone only when it leaves this much and its 0.25 s whole. */
export const SHOW = 0.13;
/** The most words a screen takes, whatever the singing. */
export const MOST_WORDS = 4;
/** A strip counts as true while it is within this share of the size of where it rests. */
export const TOL = 0.05;
/** The most the strips may stay apart while a word holds, in sizes (kept under TOL, so a held word is whole). */
export const MOST_OFFSET = 0.035;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A screen leaving on its own (a gap after it) slides apart over this long, s. */
export const OUT = 0.2;
/** A screen holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a screen holds its last word's sung length past being whole when its line has ended, s. */
const SUSTAIN = 1;
/** A line's last screen, with a gap after it, stays at least this long whole (and at least until its line ends), s. */
const LINE_TAIL = 0.8;
/** A unit of another part may start this early: a part's last screen is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** At most this many key-colour changes in any second. */
export const KEY_CHANGES = 3;
/** Rows of a screen sit this many times the size apart. */
const PITCH = 1.06;
/** The room between two screens' words as one pushes the other out, and between words of a row, in sizes. */
const GAP = 0.3;
/** How far beyond its em box a word's strips are drawn (accents, tall glyphs), in sizes. */
export const PAD = 0.35;
/** The style's own colours, used when neither the options nor the video give one. */
export const OWN = { word: '#ffffff', key: '#ff3b30' };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const isColour = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());
/** The slide's ease: fast off the mark, settling into place (`power` 4; 2 for a slide of under 4 frames, so it still shows on 2 of them). */
export const easeOut = (k: number, power = 4) => 1 - (1 - clamp(k)) ** power;
/** The ease's power for a slide of `slide` seconds. */
const powerOf = (slide: number, frame: number) => (slide < 4 * frame - 1e-9 ? 2 : 4);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  const colour = (v: string) => (v.trim() && isColour(v) ? v.trim() : '');
  return {
    font: pick(FONT_NAMES, o.font, d.font),
    caps: o.caps,
    size: within(o.size, 16, 400, d.size),
    direction: pick(DIRECTIONS, o.direction, d.direction),
    strips: Math.round(within(o.strips, 2, 10, d.strips)),
    offset: within(o.offset, 0, MOST_OFFSET, d.offset),
    slide: within(o.slide, 0.08, 0.4, d.slide),
    outline: pick(OUTLINES, o.outline, d.outline),
    key: pick(KEYS, o.key, d.key),
    hold: within(o.hold, 0, 5, d.hold),
    colour: { word: colour(o.colour.word), key: colour(o.colour.key) },
  };
};

/** The colours drawn: the option, else the video's, else the style's own; a key colour never the words' own. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string }) => {
  const word = o.colour.word || colours?.word || OWN.word;
  let key = o.colour.key || colours?.hero || OWN.key;
  if (key.trim().toLowerCase() === word.trim().toLowerCase()) key = word.trim().toLowerCase() === OWN.key ? '#ffd23f' : OWN.key;
  return { word, key };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- words

/** Letters and digits only, lower case. */
const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Small connecting words: never picked as a key word on a line with no marks. */
const STOP = new Set(
  'a an the and or but nor so yet of to in on at by for from with as into onto over under up down out off i im ive id ill me my mine you youre your yours we our us he him his she her it its they them their is am are was were be been being do does did have has had will would can could shall should may might must not no yes just that this these those there here then than what when where who why how all oh ooh yeah hey la na'.split(
    ' ',
  ),
);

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

/** A line with no marks: its longest word of 5 letters or more that is not a small connecting word (a later one wins a tie). */
export const pickedKeys = (words: string[]): boolean[] => {
  let best = -1;
  words.forEach((w, i) => {
    const n = [...bare(w)].length;
    if (n >= 5 && !STOP.has(bare(w)) && (best < 0 || n >= [...bare(words[best])].length)) best = i;
  });
  return words.map((_, i) => i === best);
};

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const marks = marksOf(line, words.map(w => w.text));
    // the marked words, else the line's own pick
    const keys = marks.some(Boolean) ? marks : pickedKeys(words.map(w => w.text));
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

// ---------------------------------------------------------------- screens (units)

/** 0.25 s rounded up to whole frames: a stretch of time t holds at least floor(t · fps) drawn frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * How long a screen's slide takes when `room` seconds pass from its start to the next screen's: the option, at most a
 * third of the room, and short enough to leave it 0.25 s whole; at least 2 frames.
 */
export const slideOf = (o: Options, room: number, frame: number) => clamp(Math.min(o.slide, room / 3, room - aimOf(frame)), 2 * frame, o.slide);

/**
 * The screens: runs of words shown together. The grouping rule: a word stands alone when, from its slide's start to the
 * next screen's, there is room for a slide that shows (SHOW, 4 frames at 30 fps) and 0.25 s whole after it (0.4 s at
 * 30 fps); otherwise it joins the words beside it, on one or two rows, until the screen has that room. Of the ways to
 * cut the song that meet this, it takes the one that leaves the most words alone, then the one whose shared screens
 * are smallest; it crosses a line break only where a screen would otherwise not stand whole 0.25 s. A screen never
 * takes a word sung 0.5 s or more after the word before it, a word it would draw more than 0.4 s before it is sung, nor a
 * fifth word; where no cut gives a screen its 0.25 s, the slide gives way first (to 2 frames), then the whole time.
 */
export const unitsOf = (S: Sung[], o: Options, frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const show = Math.min(SHOW, o.slide);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const room = next - startOf(i);
    const slide = slideOf(o, room, frame);
    const whole = room - slide;
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    return (
      1e5 * Math.max(0, aim - whole) +
      // a slide too short to show: 10 a frame, worth joining a word for inside a line, never worth crossing a line for
      10 * Math.max(0, show - slide - 1e-9) / frame +
      (size > 1 ? size + 0.1 * (size - 1) : 0) +
      (size >= 4 ? 6 : 0) +
      1000 * breaks
    );
  };
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    from[j] = j - 1;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && (S[i + 1].start - S[i].start >= APART - 1e-9 || S[j - 1].start - startOf(i) > EARLY + 1e-9)) break;
      const cost = best[i] + costOf(i, j - 1);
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
/** A piece of a word as laid out at rest (a long word that cannot fit breaks into pieces of whole letters). */
export type Piece = { text: string; x: number; y: number; w: number; size: number };
export type UnitWord = { text: string; sung: number; key: boolean; outline: boolean; pieces: Piece[] };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its slide starts, the slide's length, it is whole (the slide ends), its exit starts, it is gone. */
  start: number;
  slide: number;
  whole: number;
  exit: number;
  gone: number;
  /** How it leaves: pushed out through the cuts by the next screen sliding in, or sliding apart on its own. */
  leave: 'push' | 'apart';
  /** It slides in pushing the screen before out. */
  follows: boolean;
  /** How far its strips travel coming in and going out, px, and the power of each move's ease. */
  inDist: number;
  outDist: number;
  inPower: number;
  outPower: number;
  words: UnitWord[];
  /** The size of its words, px, and the box round all its words at rest. */
  size: number;
  block: Box;
  /** How far apart its strips stay while it holds, px (each strip this far to its side of true). */
  offset: number;
  /** Its key words show the key colour: false where that would change the colour more than 3 times a second. */
  keyColour: boolean;
};
/** The cuts: one grid over the whole region, crossing it at `pitch` px from the region's middle. */
export type Cuts = { direction: Options['direction']; pitch: number; origin: number };
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; cuts: Cuts };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string };
type Laid = { rows: Tok[][]; width: number; height: number };

const rowWidth = (row: Tok[], size: number, measure: Measure) => row.reduce((s, t) => s + measure(t.text, size), 0) + size * GAP * (row.length - 1);

/** The words in 1 to 3 rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, measure: Measure): { laid: Laid; fit: number } => {
  const shape = (rows: Tok[][]): Laid => ({
    rows,
    width: Math.max(...rows.map(r => rowWidth(r, size, measure))),
    height: rows.length * size + (rows.length - 1) * size * (PITCH - 1),
  });
  let best: { laid: Laid; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shape(rows);
    const fit = Math.min(room.w / Math.max(1e-6, laid.width), room.h / Math.max(1e-6, laid.height));
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.15 : 1)) best = { laid, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

/** Long words broken into pieces of whole letters that fit `width` at `size`, each piece its own token. */
const breakLong = (toks: Tok[], size: number, width: number, measure: Measure): Tok[] =>
  toks.flatMap(t => {
    if (measure(t.text, size) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && measure(chunk + c, size) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short screens where they come too fast for a slide that shows (`unitsOf`).
 * Every screen rests centred in the region, one size for each line (fitting its longest screen, never under the floor,
 * at most 1.25 times its neighbour line's). A screen's strips slide together from both sides just before its first word
 * is sung, hold a hair apart, and either are pushed out through the same cuts by the next screen or, with a gap after
 * them, slide apart once read. Before another part's line (in manifest.lyrics) a screen is gone 0.2 s and a frame early:
 * its exit gives way first, then its hold, then its slide (down to 3 frames). A line with no text is left out; word
 * times are not needed. An option of the wrong kind falls back to its default.
 *
 * `cut` (for tests only) plans the song cut into the given screens instead of the ones `unitsOf` picks.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = cut ?? unitsOf(S, o, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a screen is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each screen starts, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  ranges.forEach(([i, j], u) => {
    const start = startOf(i);
    const next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const limit = Math.min(next, stop);
    // before a bound the slide gives way down to 3 frames so the screen still stands whole its 0.25 s
    let slide = stop < next ? clamp(Math.min(o.slide, limit - start - aim), 3 * frame, o.slide) : slideOf(o, limit - start, frame);
    slide = Math.min(slide, limit - start);
    const whole = start + slide;
    const n = j - i + 1;
    // while its line is sung something of it stays: a screen holds, still, until the next screen of its line takes over,
    // and a line's last screen until the line ends; the sustain and tail are only for the time after that
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd) + o.hold;
    let exit: number;
    let gone: number;
    let leave: Unit['leave'] = 'apart';
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // pushed out by the next screen: its gone is set once the next screen's slide is known
      leave = 'push';
      exit = gone = next;
    } else {
      // on its own: its reading time, then it slides apart; before a bound the exit gives way first, then the hold, but
      // it stays whole 0.25 s (at the song's end its whole reading time) unless the song itself ends
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, OUT);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd));
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      slide,
      whole,
      exit,
      gone,
      leave,
      follows: false,
      inDist: 0,
      outDist: 0,
      inPower: powerOf(slide, frame),
      outPower: 4,
      words: S.slice(i, j + 1).map(w => ({ text: o.caps ? w.text.toLocaleUpperCase() : w.text, sung: w.start, key: w.key, outline: false, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      offset: 0,
      keyColour: false,
    });
  });
  // a pushed screen leaves as the next slides in, over the same time
  units.forEach((unit, u) => {
    const next = units[u + 1];
    if (unit.leave !== 'push') return;
    if (!next || Math.abs(next.start - unit.exit) > 1e-9) {
      unit.leave = 'apart';
      unit.gone = Math.min(unit.exit + OUT, songEnd);
      return;
    }
    next.follows = true;
    unit.gone = Math.min(unit.exit + next.slide, songEnd);
  });

  // 2. solid against outline: in a screen of two or more words with a key word, the key words solid, the others outlined
  for (const unit of units)
    if (o.outline === 'others' && unit.words.length > 1 && unit.words.some(w => w.key) && unit.words.some(w => !w.key))
      for (const w of unit.words) w.outline = !w.key;

  // 3. one size a line: the biggest that fits its longest screen, not over the base, never under the floor; neighbour
  // lines' sizes kept within 1.25 of each other (only ever made smaller to do it)
  const room = { w: box.w / (1 + 2 * o.offset), h: box.h };
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text }));
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fits = units.filter(un => lineOf(un) === id).map(un => arrange(toksOf(un), base, room, measure).fit);
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fits)));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 4. where each screen's words rest: centred in the region, in 1 to 3 rows; a word too long even at the floor breaks
  // into pieces of whole letters
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  for (const unit of units) {
    let size = sizes.get(lineOf(unit))!;
    let toks = toksOf(unit);
    let { laid, fit } = arrange(toks, size, room, measure);
    if (fit < 1 - 1e-9) {
      toks = breakLong(toks, size, room.w, measure);
      ({ laid, fit } = arrange(toks, size, room, measure));
      if (toks.length > 3) {
        // pieces wrapped into as many rows as they need
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowWidth([...last, t], size, measure) <= room.w) last.push(t);
          else rows.push([t]);
        }
        const height = rows.length * size + (rows.length - 1) * size * (PITCH - 1);
        laid = { rows, width: Math.max(...rows.map(r => rowWidth(r, size, measure))), height };
        fit = Math.min(room.w / laid.width, room.h / height);
      }
      // what still does not fit gets smaller (the rows keep their words), below the floor only when nothing else fits it
      if (fit < 1) {
        size *= fit;
        laid = { rows: laid.rows, width: laid.width * fit, height: laid.height * fit };
      }
    }
    unit.size = size;
    unit.offset = o.offset * size;
    let y = clamp(cy - laid.height / 2, box.y, box.y + box.h - laid.height);
    const pieces: Piece[][] = unit.words.map(() => []);
    for (const row of laid.rows) {
      const widths = row.map(t => measure(t.text, size));
      let x = cx - rowWidth(row, size, measure) / 2;
      row.forEach((t, k) => {
        pieces[t.word].push({ text: t.text, x, y, w: widths[k], size });
        x += widths[k] + size * GAP;
      });
      y += size * PITCH;
    }
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const flat = pieces.flat();
    const x0 = Math.min(...flat.map(p => p.x));
    const y0 = Math.min(...flat.map(p => p.y));
    const x1 = Math.max(...flat.map(p => p.x + p.w));
    const y1 = Math.max(...flat.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // 5. how far the strips travel: coming in on its own (or sliding apart), a little under half its words' length and
  // half a size, so the strips start well off true; pushed, the two screens' half lengths and a gap, so the old words
  // and the new never lie on each other in a strip
  const along = (unit: Unit) => (o.direction === 'horizontal' ? unit.block.w : unit.block.h);
  units.forEach((unit, u) => {
    const prev = units[u - 1];
    const ownDist = 0.45 * along(unit) + 0.5 * unit.size;
    unit.inDist = unit.follows && prev ? (along(prev) + along(unit)) / 2 + GAP * Math.max(prev.size, unit.size) : ownDist;
    unit.outDist = ownDist;
  });
  units.forEach((unit, u) => {
    if (unit.leave === 'push') {
      unit.outDist = units[u + 1].inDist;
      unit.outPower = units[u + 1].inPower;
    }
  });

  // 6. the key colour is an emphasis, not a rhythm: a screen keeps it only while the colour changes at most 3 times in
  // any second (a change: the key colour coming on with a screen, or going off with it)
  if (o.key === 'colour') {
    const changes: number[] = [];
    const fits = (extra: number[]) => {
      const sorted = [...changes, ...extra].sort((a, b) => a - b);
      for (let a = 0, b = 0; a < sorted.length; a++) {
        while (b < sorted.length && sorted[b] < sorted[a] + 1 - 1e-9) b++;
        if (b - a > KEY_CHANGES) return false;
      }
      return true;
    };
    for (const unit of units) {
      if (!unit.words.some(w => w.key)) continue;
      const extra = [unit.start, unit.gone];
      if (fits(extra)) {
        unit.keyColour = true;
        changes.push(...extra);
      }
    }
  }

  // 7. the cuts: one pitch for the whole region, from the usual size of its screens
  const used = units.map(u => u.size).sort((a, b) => a - b);
  const usual = used.length ? used[Math.floor(used.length / 2)] : base;
  const cuts: Cuts =
    o.direction === 'horizontal'
      ? { direction: 'horizontal', pitch: Math.max(2, usual / o.strips), origin: cy }
      : { direction: 'vertical', pitch: Math.max(2, (2 * usual) / o.strips), origin: cx };
  return { units, o, region, frame, cuts };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** The way strip `b` of the cuts slides: +1 towards the right (or down), -1 towards the left (or up); neighbours alternate. */
export const signOf = (b: number) => (((b % 2) + 2) % 2 === 0 ? 1 : -1);

/** The strip `b` of the cuts, in frame px: a band across the region (or a column down it), its edges on whole pixels. */
export const windowOf = (p: StylePlan, b: number): Box => {
  const { region, cuts } = p;
  const a = Math.round(cuts.origin + b * cuts.pitch);
  const z = Math.round(cuts.origin + (b + 1) * cuts.pitch);
  return cuts.direction === 'horizontal' ? { x: region.x, y: a, w: region.width, h: z - a } : { x: a, y: region.y, w: z - a, h: region.height };
};

/** The strips of the cuts that a span [from, to] (along the cuts' crossing axis) lies in. */
const stripsOver = (p: StylePlan, from: number, to: number): number[] => {
  const { cuts } = p;
  const out: number[] = [];
  for (let b = Math.floor((from - cuts.origin) / cuts.pitch) - 1; b <= Math.floor((to - cuts.origin) / cuts.pitch) + 1; b++) {
    const w = windowOf(p, b);
    const [a, z] = cuts.direction === 'horizontal' ? [w.y, w.y + w.h] : [w.x, w.x + w.w];
    if (z > from && a < to && z > a) out.push(b);
  }
  return out;
};

/**
 * A screen at song time t: how strong it is and how far a strip that slides the +1 way is from where it would sit
 * with no offset at all (`along`; a strip that slides the -1 way is the same distance the other way). Null when it is
 * not drawn.
 */
export const unitPose = (p: StylePlan, u: Unit, t: number): { opacity: number; along: number; phase: 'in' | 'rest' | 'out' } | null => {
  if (t < u.start || t >= u.gone || u.gone <= u.start) return null;
  const f = p.frame;
  if (t < u.whole) {
    const k = (t - u.start) / Math.max(1e-6, u.slide);
    // strength is read at the frame's end, so a screen's first frame already shows it; pushing in, it is there at once
    const opacity = u.follows ? 1 : clamp((t - u.start + f) / (0.3 * u.slide + f));
    return { opacity, along: u.offset - u.inDist * (1 - easeOut(k, u.inPower)), phase: 'in' };
  }
  if (t < u.exit || u.gone <= u.exit) return { opacity: 1, along: u.offset, phase: 'rest' };
  const k = clamp((t - u.exit) / (u.gone - u.exit));
  if (u.leave === 'push') {
    // moved exactly as the next screen's strips come in behind it, fading only once it is well on its way
    return { opacity: 1 - clamp((k - 0.4) / 0.6), along: u.offset + u.outDist * easeOut(k, u.outPower), phase: 'out' };
  }
  return { opacity: 1 - k, along: u.offset + u.outDist * k * k, phase: 'out' };
};

/** A strip drawn at a moment: a piece of a word as laid out at rest, moved by (dx, dy), shown only inside `window`. */
export type Strip = {
  unit: string;
  word: number;
  piece: number;
  strip: number;
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
  dx: number;
  dy: number;
  window: Box;
  opacity: number;
  role: 'word' | 'key';
  outline: boolean;
};

/** Everything drawn at song time t: each strip of each piece of each word that shows. */
export const poseAt = (p: StylePlan, t: number): Strip[] => {
  const out: Strip[] = [];
  const horizontal = p.cuts.direction === 'horizontal';
  for (const u of p.units) {
    const pose = unitPose(p, u, t);
    if (!pose || pose.opacity <= 1e-3) continue;
    const pad = PAD * u.size;
    u.words.forEach((w, k) => {
      const role: Strip['role'] = w.key && u.keyColour && p.o.key === 'colour' ? 'key' : 'word';
      w.pieces.forEach((pc, n) => {
        const [from, to] = horizontal ? [pc.y - pad, pc.y + pc.size + pad] : [pc.x - 0.1 * pc.size, pc.x + pc.w + 0.1 * pc.size];
        for (const b of stripsOver(p, from, to)) {
          const shift = signOf(b) * pose.along;
          out.push({
            unit: u.id,
            word: k,
            piece: n,
            strip: b,
            text: pc.text,
            x: pc.x,
            y: pc.y,
            w: pc.w,
            size: pc.size,
            dx: horizontal ? shift : 0,
            dy: horizontal ? 0 : shift,
            window: windowOf(p, b),
            opacity: pose.opacity,
            role,
            outline: w.outline,
          });
        }
      });
    });
  }
  return out;
};

/** The part of a strip's text box that shows: inside its window and inside the region; null when none does. */
export const shownBox = (p: StylePlan, s: Strip): TextBox | null => {
  const r = p.region;
  const x0 = Math.max(s.x + s.dx, s.window.x, r.x);
  const x1 = Math.min(s.x + s.dx + s.w, s.window.x + s.window.w, r.x + r.width);
  const y0 = Math.max(s.y + s.dy, s.window.y, r.y);
  const y1 = Math.min(s.y + s.dy + s.size, s.window.y + s.window.h, r.y + r.height);
  return x1 > x0 + 1e-6 && y1 > y0 + 1e-6 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: s.text } : null;
};

/**
 * What the style draws at song time t, in frame pixels: one box a strip of a piece of a word that shows (any strength
 * above 0), the part of the piece's box that lies inside its strip and inside the region (a strip sliding in from
 * beyond the region is cut by it); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).flatMap(s => shownBox(p, s) ?? []);
