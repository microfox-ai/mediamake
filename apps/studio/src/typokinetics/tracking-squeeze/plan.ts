// tracking-squeeze's plan: which words share a screen, where each letter rests, how wide they start, when each unit
// closes up, holds and opens out again. Worked out once from the lines; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx only draws `poseAt` for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FONT_NAMES, FONTS, LOOKS, type Options } from './options.ts';

/** A unit's close-up starts this long before its first word is sung, s. */
export const LEAD = 0.12;

/**
 * When the unit of words i..j starts its close-up: LEAD before its first word, or later, so that its last word is never
 * drawn more than 0.4 s before it is sung; never before the song starts.
 */
export const startOfUnit = (S: { start: number }[], i: number, j: number) => Math.max(0, S[i].start - clamp(EARLY - (S[j].start - S[i].start), 0, LEAD));
/** A close-up shorter than this many frames starts earlier where the reading bars leave room (see plan). */
export const SHORT_POP = 4;
/** The longest close-up, s: whole by 0.16 s after the first word is sung. */
export const ENTER = 0.28;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (every letter at rest and at full strength), s. */
export const WHOLE = 0.25;
/** A word is readable, and a unit whole, no later than this after the word is sung, s. */
export const READ_BY = 0.2;
/** The most words a unit takes, whatever the singing. */
export const MOST_WORDS = 4;
/** How late a unit may come in after its usual start when the unit before it needs the time to stand whole, s. */
export const LATE = 0.06;
/** A unit leaving on its own (a gap after it) opens out and fades over this long, s. */
export const OUT = 0.3;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a unit holds its last word's sung length past being whole (a line's last unit holds to the line's end), s. */
const SUSTAIN = 1;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** At most this many arrivals or departures of the key colour (a giant initial, a sliding outline letter) in any second. */
export const KEY_CHANGES = 3;
/** The giant initial's size, times the word's. */
export const INIT = 2.4;
/** Space between words of a unit: this many ems, plus WORD_TRACK times the letters' tracking. */
const WORD_GAP = 0.35;
const WORD_TRACK = 1.4;
/** Rows of a unit sit this many sizes apart beyond their own height. */
const ROW_GAP = 0.18;
/**
 * A word reads as one word once its letters are no more than this many ems apart (closer than about half a letter, the
 * eye groups them into a word); it is counted whole only once its letters are at rest.
 */
export const READABLE = 0.4;
/** The start tracking keeps at least this much above the rest tracking before the words themselves get smaller, em. */
const MIN_SWING = 0.3;
/** At the exit the letters open out by at most this much over the rest tracking, em. */
const EXIT_SWING = 0.6;
/** While a unit holds, its letters keep tightening, the outermost moving at most this many px in all. */
export const DRIFT_PX = 4;
/** A one-piece row (a one-letter word, a word in a script that is not split into letters) slides in this many sizes per em of tracking. */
const SOLO = 0.6;
/** A sliding outline letter pushes letters within this many sizes of it aside. */
const PUSH = 1;
/** The style's own colours, used when the video gives none. */
export const OWN = { word: '#ffffff', accent: { slide: '#ffd400', echo: '#ff2d4a' } };
/** The giant initial's gradients (top to bottom), one picked per word from its text; the video's hero colour replaces the first stop. */
export const GRADIENTS: [string, string][] = [
  ['#3ff0b6', '#2f6bff'],
  ['#ff8a4c', '#ff2f7a'],
  ['#c06bff', '#ff4fb0'],
];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k: number) => clamp(k) ** 2;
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
  const rest = within(o.tracking.rest, 0, 0.4, d.tracking.rest);
  return {
    size: within(o.size, 16, 400, d.size),
    font: pick(FONT_NAMES, o.font, d.font),
    tracking: { start: Math.max(rest, within(o.tracking.start, 0, 3, d.tracking.start)), rest },
    initial: o.initial,
    look: pick(LOOKS, o.look, d.look),
    hold: within(o.hold, 0, 5, d.hold),
  };
};

/** The colours drawn: the video's, else the style's own; the outline letter's or echo's colour is never the words' own. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string; accent?: string }) => {
  const word = colours?.word || OWN.word;
  const own = o.look === 'echo' ? [OWN.accent.echo, OWN.accent.slide] : [OWN.accent.slide, OWN.accent.echo];
  const same = (a: string) => a.trim().toLowerCase() === word.trim().toLowerCase();
  const accent = [colours?.accent ?? '', ...own, '#ffffff'].find(c => c && !same(c))!;
  return { word, accent, hero: colours?.hero || '' };
};

/** The giant initial's two gradient stops for a unit. */
export const gradientOf = (u: Unit, hero?: string): [string, string] => {
  const g = GRADIENTS[u.gradient % GRADIENTS.length];
  return hero ? [hero, g[1]] : g;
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

/** Small connecting words: never picked as a key word when a song has no marks. */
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

/** With no marks in the whole song: each line's longest word of 6 letters or more that is not a small connecting word (a later one wins a tie). */
export const pickedKeys = (words: string[]): boolean[] => {
  let best = -1;
  words.forEach((w, i) => {
    const n = [...bare(w)].length;
    if (n >= 6 && !STOP.has(bare(w)) && (best < 0 || n >= [...bare(words[best])].length)) best = i;
  });
  return words.map((_, i) => i === best);
};

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out (the next line takes over). */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const marks = shown.map((l, i) => marksOf(l, timed[i].map(w => w.text)));
  const anyMarks = marks.some(m => m.some(Boolean));
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const keys = anyMarks ? marks[li] : pickedKeys(words.map(w => w.text));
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

/**
 * The time a unit must stand whole, worked out so that it is whole 0.25 s on the frames actually drawn: 0.25 s rounded
 * up to whole frames (8 frames, 0.267 s, at 30 fps).
 */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * How long a unit's close-up takes: 0.28 s at most, at most a third of its time on screen, short enough to leave it
 * 0.25 s whole when it can, and over by a frame before 0.2 s after its first word is sung; at least a frame (a cut, where
 * the singing leaves no more).
 */
export const entranceOf = (room: number, start: number, sung: number, frame: number) =>
  clamp(Math.min(ENTER, room / 3, room - aimOf(frame), sung + READ_BY - frame - start), frame, ENTER);

/** The small target a unit is joined toward: whole 0.25 s (in drawn frames) and 0.1 s a word, so its close-up has room to show. */
export const targetOf = (words: number, aim: number) => aim + 0.1 * words;
/** How much a second short of the small target weighs against a word sharing the screen (which costs about 1). */
const TARGET_WEIGHT = 30;

/**
 * The units: runs of words shown together. Words join where they come too fast for each to stand whole 0.25 s, and
 * where a word alone would fall well short of the small target (`targetOf`) and joining brings it nearer; within a line
 * only, unless the words before a line break or those after it could not stand whole 0.25 s on their own. Of the ways to
 * cut the song, it takes the one with the least time short of 0.25 s whole, then the best balance of time short of the
 * target against words sharing the screen, then the one that crosses the fewest line breaks. A unit never takes a word
 * sung 0.5 s or more after the one before, a word it would draw more than 0.4 s before it is sung, nor a fifth word;
 * where no cut gives a unit its 0.25 s, the whole time gives way for that unit.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const aim = aimOf(frame);
  // the next unit is taken to start as early as it can (LEAD before its word): the time this one stands whole is never overrated
  const wholeOf = (i: number, j: number) => {
    const next = j + 1 < n ? Math.max(0, S[j + 1].start - LEAD) : Infinity;
    const start = startOfUnit(S, i, j);
    return next - (start + entranceOf(next - start, start, S[i].start, frame));
  };
  const joins = (i: number, j: number) => S[i + 1].start - S[i].start < APART - 1e-9 && S[j].start - S[i].start <= EARLY + 1e-9;
  // a unit crosses a line break only when the line's last words cannot form a unit of their own line that stands whole
  // 0.25 s, or the next line's first words cannot; never just to come nearer the small target
  const sameLine = (a: number, b: number) => S[a].line === S[b].line;
  const tailStands = (k: number) => {
    for (let a = k; a >= 0 && k - a < MOST_WORDS && sameLine(a, k) && (a === k || joins(a, k)); a--) if (wholeOf(a, k) >= aim - 1e-9) return true;
    return false;
  };
  const headStands = (k: number) => {
    for (let b = k; b < n && b - k < MOST_WORDS && sameLine(k, b) && (b === k || joins(k, b)); b++) if (wholeOf(k, b) >= aim - 1e-9) return true;
    return false;
  };
  const crosses = (i: number, j: number) => {
    for (let k = i; k < j; k++) if (S[k].last && tailStands(k) && headStands(k + 1)) return false;
    return true;
  };
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && !joins(i, j - 1)) break;
      let breaks = 0;
      for (let k = i; k < j - 1; k++) if (S[k].last) breaks++;
      if (breaks && !crosses(i, j - 1)) continue;
      const size = j - i;
      const whole = wholeOf(i, j - 1);
      const cost = best[i] + 1e5 * Math.max(0, aim - whole) + TARGET_WEIGHT * Math.max(0, targetOf(size, aim) - whole) + (size > 1 ? size + 0.1 * (size - 1) : 0) + 0.02 * breaks;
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
/** What a piece is: an ordinary letter (or a whole word in a script that is not split), the giant initial, or the sliding outline letter. */
export type Role = 'letter' | 'initial' | 'slider';
/** A piece of a unit's text, laid out at rest: a letter (a whole cluster), or a whole word when its script is not split. */
export type Piece = {
  text: string;
  word: number;
  role: Role;
  /** Where it rests (top left, frame px), and how far it moves sideways for each em the tracking opens, px. */
  x: number;
  y: number;
  c: number;
  w: number;
  size: number;
  row: number;
};
export type UnitWord = { text: string; sung: number; key: boolean };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its close-up starts, how long it takes, it is whole (every letter at rest), its exit starts, it is gone. */
  start: number;
  pop: number;
  whole: number;
  exit: number;
  gone: number;
  /** It is replaced by the next unit at once (a cut). */
  handover: boolean;
  words: UnitWord[];
  size: number;
  pieces: Piece[];
  /** The tracking it starts at (kept inside the region), opens out to as it leaves, and the most it tightens while it holds, em. */
  from: number;
  to: number;
  drift: number;
  /** The giant initial's sideways start, px from its own place (it slides across to its place). */
  slide: number;
  /** Where the outline letter starts its slide, frame px. */
  sliderFrom: number;
  /** It shows its key colour (giant initial, outline letter on its marked word): false where that would change the colour more than 3 times a second. */
  keyColour: boolean;
  /** Its outline letter is on a marked word and shows the key colour (else it is drawn in the words' own colour). */
  sliderKey: boolean;
  /** Which of GRADIENTS its giant initial takes. */
  gradient: number;
  /** The box round all its pieces at rest. */
  block: Box;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; box: Box; frame: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);
/** Scripts whose letters stand apart (so they can be spaced out one by one); others (Telugu, Japanese ...) move as whole words. */
const splits = (s: string) => /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\p{M}]+$/u.test(s);
const isLetter = (s: string) => /\p{L}/u.test(s);

type Tok = { word: number; pieces: { text: string; scale: number; role: Role }[] };

/** The words of a unit as pieces: letters of a script that splits, else the whole word; the key word's first letter giant when it has the initial. */
const toksOf = (words: UnitWord[], initialWord: number, sliderWord: number): Tok[] =>
  words.map((w, word) => {
    const parts = splits(w.text) ? clusters(w.text) : [w.text];
    const lastLetter = parts.length >= 2 ? parts.map((p, k) => (isLetter(p) ? k : -1)).filter(k => k > 0).pop() ?? -1 : -1;
    return {
      word,
      pieces: parts.map((text, k) => ({
        text,
        scale: word === initialWord && k === 0 ? INIT : 1,
        role: word === initialWord && k === 0 ? ('initial' as const) : word === sliderWord && k === lastLetter ? ('slider' as const) : ('letter' as const),
      })),
    };
  });

/** A row's width at a tracking, its weighted gaps (a letter gap counts 1, a word gap WORD_TRACK), and its height above and below the baseline. */
const rowShape = (row: Tok[], size: number, measure: Measure, base: number) => {
  let w = 0;
  let gaps = 0;
  let above = 0;
  let below = 0;
  row.forEach((t, ti) => {
    if (ti > 0) {
      w += WORD_GAP * size;
      gaps += WORD_TRACK;
    }
    t.pieces.forEach((p, k) => {
      if (k > 0) gaps += 1;
      w += measure(p.text, size * p.scale);
      above = Math.max(above, base * size * p.scale);
      below = Math.max(below, (1 - base) * size * p.scale);
    });
  });
  return { w, gaps, above, below };
};

/** The words in 1 to 3 rows, whichever fits `room` biggest at `size` with the letters `swing` ems wider than at rest. */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, measure: Measure, base: number, track: number) => {
  const fitOf = (rows: Tok[][]) => {
    const shapes = rows.map(r => rowShape(r, size, measure, base));
    const width = Math.max(...shapes.map(s => s.w + track * size * s.gaps));
    const height = shapes.reduce((s, r) => s + r.above + r.below, 0) + (rows.length - 1) * ROW_GAP * size;
    return Math.min(room.w / Math.max(1e-6, width), room.h / Math.max(1e-6, height));
  };
  let best: { rows: Tok[][]; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const fit = fitOf(rows);
    // fewer rows unless more rows are plainly bigger (never bigger than the size asked for)
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.rows.length ? 1.15 : 1)) best = { rows, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short units only where they come too fast to be read one by one (`unitsOf`).
 * Each unit is centred in the region, one size a line (fitting its longest unit with room for its letters to start
 * spread, never under the floor, at most 1.25 times its neighbour line's). It arrives 0.12 s before its first word is
 * sung with its letters spread wide (as wide as the region allows, never more than `tracking.start`) and closes up to
 * `tracking.rest` within 0.28 s; a key word's giant gradient initial slides in from the left into its place as it does. It holds,
 * tightening by a few px, until the next unit replaces it with a cut, or, with a gap after it, for its reading time, and
 * then opens out and fades. Within a line it stays until the line's next unit, however slow the singing. Before another
 * part's line (manifest.lyrics) it is gone 0.2 s and a frame early: its exit gives way first, then its hold. A line with
 * no text is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const font = FONTS[o.font];
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = unitsOf(S, frame);
  const startOf = (u: number) => startOfUnit(S, ranges[u][0], ranges[u][1]);
  const rest = o.tracking.rest;
  const swing = clamp(o.tracking.start - rest, 0, MIN_SWING);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each unit starts, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const aim = aimOf(frame);
  const units: Unit[] = [];
  const late: number[] = ranges.map(() => 0);
  ranges.forEach(([i, j], u) => {
    const start = startOf(u) + late[u];
    let next = ranges[u + 1] ? startOf(u + 1) : Infinity;
    const lastLine = S[j].line;
    const stop = Math.min(Math.max(lastLine.end, S[j].end) + CLEAR, songEnd, boundOf(lastLine));
    if (stop <= start + 2 * frame) return;
    const popTo = (limit: number) => {
      const room = limit - start;
      // before a bound the close-up gives way down to 3 frames so the unit still stands whole its 0.25 s
      const p = entranceOf(room, start, S[i].start, frame);
      return Math.max(frame, stop < next ? Math.min(p, Math.max(3 * frame, room - aim)) : p);
    };
    let pop = popTo(Math.min(next, stop));
    const lacking = aim - (next - (start + pop));
    if (next < stop && lacking > 1e-9) {
      late[u + 1] = Math.min(LATE, lacking, stop - next);
      next += late[u + 1];
      pop = popTo(Math.min(next, stop));
    }
    pop = Math.min(pop, Math.max(frame, stop - start - frame));
    const whole = start + pop;
    const n = j - i + 1;
    const lineEnd = S[j].last ? Math.max(lastLine.end, whole + LINE_TAIL) : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), lineEnd) + o.hold;
    let exit: number;
    let gone: number;
    let handover = false;
    if (next < Infinity && next <= stop && (!S[j].last || next <= natural + BRIDGE)) {
      // the next unit cuts in: always within a line (something of a slow line stays while it is sung), and across a line
      // break when it comes soon after this one has been read
      handover = true;
      exit = gone = next;
    } else {
      // on its own: its reading time, then it opens out and fades; before a bound the exit gives way first, then the hold,
      // but it stays whole 0.25 s (at the song's end its whole reading time) unless the song itself ends
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, OUT);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.min(exit + outLen, songEnd, next);
      if (gone < exit) gone = exit;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      pop,
      whole,
      exit,
      gone,
      handover,
      words: S.slice(i, j + 1).map(w => ({ text: splits(w.text) ? w.text.toLocaleUpperCase() : w.text, sung: w.start, key: w.key })),
      size: 0,
      pieces: [],
      from: rest,
      to: rest,
      drift: 0,
      slide: 0,
      sliderFrom: 0,
      keyColour: false,
      sliderKey: false,
      gradient: hash(S.slice(i, j + 1).map(w => w.text).join(' ')) % GRADIENTS.length,
      block: { x: 0, y: 0, w: 0, h: 0 },
    });
  });

  // 1b. a close-up under 4 frames barely shows: it starts earlier where the bars allow (the unit before keeps its 0.25 s
  // whole, the unit is drawn no more than 0.2 s before its first word and 0.4 s before its last), so it is whole when it was
  units.forEach((u, k) => {
    const want = SHORT_POP * frame - u.pop;
    if (want <= 1e-9) return;
    const prev = units[k - 1];
    const words = u.words;
    let earliest = Math.max(0, words[0].sung - READ_BY, words[words.length - 1].sung - EARLY);
    if (prev) earliest = Math.max(earliest, prev.handover ? prev.whole + aim : prev.gone);
    const start = Math.max(earliest, u.start - want);
    if (start >= u.start - 1e-9) return;
    if (prev?.handover) prev.exit = prev.gone = start;
    u.pop = u.whole - start;
    u.start = start;
  });

  // 2. the key colour is an emphasis, not a rhythm, and only a marked word's: a unit's giant initial and an outline letter
  // on its marked word show the key colour only while it comes and goes at most 3 times in any second. Past that the
  // unit drops its initial; its outline letter still slides, in the words' own colour (as it always is on a word that is
  // not marked)
  const initialWordOf = (u: Unit) => {
    const k = u.words.findIndex(w => w.key && splits(w.text) && isLetter(clusters(w.text)[0] ?? ''));
    return o.initial ? k : -1;
  };
  const sliderWordOf = (u: Unit) => {
    if (o.look !== 'slide') return -1;
    // the marked word, else the unit's longest word, when it has a letter after its first
    const letters = (w: UnitWord) => (splits(w.text) ? clusters(w.text).filter(isLetter).length : 0);
    let k = u.words.findIndex(w => w.key && letters(w) >= 2);
    if (k < 0) u.words.forEach((w, i) => (letters(w) >= 2 && (k < 0 || letters(w) > letters(u.words[k])) ? (k = i) : 0));
    return k;
  };
  const changes: number[] = [];
  const fits = (extra: number[]) => {
    const list = [...changes, ...extra].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < list.length; a++) {
      while (b < list.length && list[b] < list[a] + 1 - 1e-9) b++;
      if (b - a > KEY_CHANGES) return false;
    }
    return true;
  };
  const marked = units.map(u => ({ initial: initialWordOf(u), slider: sliderWordOf(u) }));
  units.forEach((u, k) => {
    const { initial, slider } = marked[k];
    u.sliderKey = slider >= 0 && u.words[slider].key;
    if (initial < 0 && !u.sliderKey) return;
    if (fits([u.start, u.gone])) {
      u.keyColour = true;
      changes.push(u.start, u.gone);
    } else {
      marked[k] = { initial: -1, slider };
      u.sliderKey = false;
    }
  });

  // 3. one size a line: the biggest that fits its longest unit with its letters spread a little, not over the base, never
  // under the floor (the start tracking gives way before the words get smaller); neighbour lines within 1.25
  const room = { w: box.w, h: box.h };
  const toks = units.map((u, k) => toksOf(u.words, marked[k].initial, marked[k].slider));
  const lineOf = (u: Unit) => u.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fitsOf = units.flatMap((un, k) => (lineOf(un) === id ? [arrange(toks[k], base, room, measure, font.base, rest + swing).fit] : []));
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fitsOf)));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 4. where each piece rests, centred in the region, and how far it moves with the tracking
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  units.forEach((unit, k) => {
    let size = sizes.get(lineOf(unit))!;
    // laid out with room for its letters to start spread (the rows the line's size was worked out for)
    let track = rest + swing;
    let laid = arrange(toks[k], size, room, measure, font.base, track);
    if (laid.fit < 1 - 1e-9) {
      // at the floor the start tracking gives way first: laid out to fit at rest, it starts as wide as the room left
      const tight = arrange(toks[k], size, room, measure, font.base, rest);
      if (tight.fit >= 1 - 1e-9) ((laid = tight), (track = rest));
    }
    // what still does not fit gets smaller (below the floor only when nothing else fits it)
    for (let tries = 0; laid.fit < 1 - 1e-9 && tries < 4; tries++) {
      size *= laid.fit * 0.999;
      laid = arrange(toks[k], size, room, measure, font.base, track);
    }
    unit.size = size;
    const shapes = laid.rows.map(r => rowShape(r, size, measure, font.base));
    const height = shapes.reduce((s, r) => s + r.above + r.below, 0) + (laid.rows.length - 1) * ROW_GAP * size;
    let y = clamp(cy - height / 2, box.y, box.y + box.h - height);
    const side = hash(unit.id) % 2 ? 1 : -1;
    laid.rows.forEach((row, ri) => {
      const shape = shapes[ri];
      const baseline = y + shape.above;
      const restW = shape.w + rest * size * shape.gaps;
      let x = cx - restW / 2;
      let gapsLeft = 0;
      const solo = row.length === 1 && row[0].pieces.length === 1;
      row.forEach((t, ti) => {
        if (ti > 0) {
          x += (WORD_GAP + WORD_TRACK * rest) * size;
          gapsLeft += WORD_TRACK;
        }
        t.pieces.forEach((pc, pk) => {
          if (pk > 0) {
            x += rest * size;
            gapsLeft += 1;
          }
          const s = size * pc.scale;
          const w = measure(pc.text, s);
          unit.pieces.push({
            text: pc.text,
            word: t.word,
            role: pc.role,
            x,
            y: baseline - font.base * s,
            c: solo ? SOLO * size * side : size * (gapsLeft - shape.gaps / 2),
            w,
            size: s,
            row: ri,
          });
          x += w;
        });
      });
      y += shape.above + shape.below + ROW_GAP * size;
    });
    const ps = unit.pieces;
    const x0 = Math.min(...ps.map(p => p.x));
    const y0 = Math.min(...ps.map(p => p.y));
    unit.block = { x: x0, y: y0, w: Math.max(...ps.map(p => p.x + p.w)) - x0, h: Math.max(...ps.map(p => p.y + p.size)) - y0 };
    // the start tracking: the option, as wide as keeps every piece inside the region's box
    let from = o.tracking.start;
    for (const p of ps) {
      if (p.c > 1e-9) from = Math.min(from, rest + Math.max(0, box.x + box.w - p.x - p.w) / p.c);
      else if (p.c < -1e-9) from = Math.min(from, rest + Math.max(0, p.x - box.x) / -p.c);
    }
    unit.from = Math.max(rest, from);
    unit.to = rest + Math.min(unit.from - rest, EXIT_SWING);
    const reach = Math.max(0, ...ps.map(p => Math.abs(p.c)));
    unit.drift = reach > 0 ? Math.min(DRIFT_PX / reach, rest) : 0;
    const init = ps.find(p => p.role === 'initial');
    if (init) {
      // it slides in from the box's left edge, ahead of its own word: its word's letters open away from it to the right,
      // so it never crosses them (a word before it in its row it may pass, faded: see poseAt)
      const at = init.x + init.c * (unit.from - rest);
      unit.slide = Math.min(0, box.x - at);
    }
    const sl = ps.find(p => p.role === 'slider');
    if (sl) {
      // it starts at the far end of its row (spread at the start tracking) and slides across to its place
      const mine = ps.filter(p => p.row === sl.row);
      const atStart = (p: Piece) => p.x + p.c * (unit.from - rest);
      // (from the row's right end when a giant initial shares its row, so it never crosses the initial)
      const initRow = ps.some(p => p.role === 'initial' && p.row === sl.row);
      unit.sliderFrom =
        sl.x + sl.w / 2 >= cx && !initRow
          ? Math.max(box.x, Math.min(...mine.map(atStart)) - 0.2 * size)
          : Math.min(box.x + box.w - sl.w, Math.max(...mine.map(p => atStart(p) + p.w)) + 0.2 * size - sl.w);
    }
  });
  return { units, o, region, box, frame };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A unit's tracking and strength at song time t (null when it is not drawn); `settled` once its close-up is over and before it leaves. */
export const unitPose = (p: StylePlan, u: Unit, t: number): { tracking: number; opacity: number; k: number; q: number; settled: boolean } | null => {
  // a frame that falls on a boundary (to within a microsecond) counts as past it
  const e = 1e-6;
  if (t < u.start - e || t >= u.gone - e || u.gone <= u.start) return null;
  const rest = p.o.tracking.rest;
  const f = p.frame;
  const holdLen = Math.max(0.6, u.exit - u.whole);
  const held = (at: number) => rest - u.drift * easeInOut((at - u.whole) / holdLen);
  if (t < u.whole - e) {
    const k = (t - u.start) / Math.max(1e-6, u.pop);
    // strength is read at the frame's end, so a unit's first frame already shows it
    return { tracking: rest + (u.from - rest) * (1 - easeOut(k)), opacity: clamp((t - u.start + f) / (0.45 * u.pop + f)), k, q: 0, settled: false };
  }
  if (t < u.exit - e || u.gone <= u.exit) return { tracking: held(Math.min(t, u.exit)), opacity: 1, k: 1, q: 0, settled: true };
  const q = clamp((t - u.exit) / (u.gone - u.exit));
  const atExit = held(u.exit);
  return { tracking: atExit + (u.to - atExit) * easeIn(q), opacity: 1 - q, k: 1, q, settled: false };
};

/** A piece as drawn at a moment, frame px. `trail` (look echo): where it was a few frames ago, nearest first. */
export type Drawn = { unit: string; piece: number; word: number; text: string; role: Role; x: number; y: number; w: number; size: number; opacity: number; settled: boolean; keyColour: boolean };

/** Where each piece of a unit is at song time t (x only: nothing moves up or down). */
const xsAt = (p: StylePlan, u: Unit, t: number): number[] | null => {
  const pose = unitPose(p, u, t);
  if (!pose) return null;
  const rest = p.o.tracking.rest;
  const { box } = p;
  const xs = u.pieces.map(pc => pc.x + pc.c * (pose.tracking - rest));
  const init = u.pieces.findIndex(pc => pc.role === 'initial');
  if (init >= 0) xs[init] += u.slide * (1 - easeOut(pose.k)) + 0.5 * u.slide * easeIn(pose.q);
  const sl = u.pieces.findIndex(pc => pc.role === 'slider');
  if (sl >= 0 && pose.k < 1) {
    // the outline letter crosses the word; the letters near it make way and settle as it lands
    const s = u.pieces[sl];
    xs[sl] = lerp(u.sliderFrom, xs[sl], easeInOut(pose.k));
    const sc = xs[sl] + s.w / 2;
    const reach = PUSH * u.size;
    u.pieces.forEach((pc, i) => {
      if (i === sl || pc.row !== s.row) return;
      const d = xs[i] + pc.w / 2 - sc;
      xs[i] += Math.sign(d || 1) * reach * Math.max(0, 1 - Math.abs(d) / reach) * (1 - easeOut(pose.k));
    });
  }
  return xs.map((x, i) => clamp(x, box.x, box.x + box.w - u.pieces[i].w));
};

/**
 * How strongly the giant initial shows where it passes a letter of its own row: full with a tenth of the words' size or
 * more between their ink boxes, fading to nothing as they close and while they overlap. At rest the gap is the tracking
 * (0.22 em or more), so a resting initial is always at full strength.
 */
export const CLEAR_GAP = 0.1;
const clearOf = (u: Unit, xs: number[], i: number) => {
  const me = u.pieces[i];
  let gap = Infinity;
  u.pieces.forEach((pc, k) => {
    if (k === i || pc.row !== me.row) return;
    gap = Math.min(gap, Math.max(xs[k] - (xs[i] + me.w), xs[i] - (xs[k] + pc.w)));
  });
  return clamp(gap / (CLEAR_GAP * u.size));
};

/** Everything drawn at song time t: each piece of each unit that shows. */
export const poseAt = (p: StylePlan, t: number): Drawn[] => {
  const out: Drawn[] = [];
  for (const u of p.units) {
    const pose = unitPose(p, u, t);
    if (!pose || pose.opacity <= 1e-3) continue;
    const xs = xsAt(p, u, t)!;
    u.pieces.forEach((pc, i) =>
      out.push({ unit: u.id, piece: i, word: pc.word, text: pc.text, role: pc.role, x: xs[i], y: pc.y, w: pc.w, size: pc.size, opacity: pc.role === 'initial' ? pose.opacity * clearOf(u, xs, i) : pose.opacity, settled: pose.settled, keyColour: u.keyColour && (pc.role === 'initial' || (pc.role === 'slider' && u.sliderKey)) }),
    );
  }
  return out;
};

/**
 * The echo look's trail: where each piece of a unit was a little earlier, for each of `shares` (0 to 1, nearest first),
 * or null when the unit is not drawn. The trail looks back over a share of what is left of the close-up (or of the exit
 * so far), so it has caught up with the letters by the time they rest: the nearest copy then lies inside them as their fill.
 */
export const trailAt = (p: StylePlan, u: Unit, t: number, shares: number[]): number[][] | null => {
  const pose = unitPose(p, u, t);
  if (!pose) return null;
  const span = pose.k < 1 ? u.pop * (1 - pose.k) : pose.q > 0 ? (u.gone - u.exit) * pose.q : 0;
  return shares.map(share => xsAt(p, u, Math.max(u.start, t - share * span)) ?? xsAt(p, u, u.start)!);
};

/**
 * What the style draws at song time t, in frame pixels: one box a piece that shows (a letter, the giant initial, the
 * outline letter, or a whole word in a script that is not split), its slide and tracking of that moment applied; []
 * when nothing shows. The echo look's trailing copies are a shadow of the letters, not text, and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.size, text: d.text }));
