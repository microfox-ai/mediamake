// word-pop's plan: which words share a screen, the one spot they are drawn at, their size, when each pops in, lights,
// and leaves. Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in measure.
// index.tsx only draws `poseAt` for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, EDGES, ENTRANCES, FONT_NAMES, KEYS, LATERS, PILLS, POSITIONS, type Options } from './options.ts';

/** A unit's entrance starts this long before its first word is sung, s. */
export const LEAD = 0.035;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (every word at rest and at full strength), s. */
export const WHOLE = 0.25;
/** The most words a unit takes, whatever the singing. */
export const MOST_WORDS = 4;
/** How strong a later word of a unit is drawn before it lights (light mode). */
export const DIM = 0.4;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit leaving on its own (a gap after it) takes this long to go, s. */
export const OUT = 0.15;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a unit holds its last word's sung length past being whole, s: nothing sits frozen for seconds. */
const SUSTAIN = 1;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** At most this many key-word colour (or glow) changes in any second. */
export const KEY_CHANGES = 3;
/** A key word's size with key 'bigger'. */
export const KEY_SCALE = 1.2;
/** Rows of a unit sit this many times the size apart. */
const PITCH = 1.12;
/** The pill's room round the words, in sizes, and its line's weight. */
export const PILL_PAD = { x: 0.42, y: 0.18, line: 0.055 };
/** The pill eases from one unit's width to the next unit's over this many frames. */
export const PILL_EASE = 3;
/** The style's own colours, used when neither the options nor the video give one. */
export const OWN = { word: '#ffffff', key: '#ffd23f', pill: '#4f7dff' };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeInOut = (k: number) => {
  const x = clamp(k);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const isColour = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  const colour = (v: string) => (v.trim() && isColour(v) ? v.trim() : '');
  return {
    font: pick(FONT_NAMES, o.font, d.font),
    caps: o.caps,
    size: within(o.size, 16, 400, d.size),
    position: pick(POSITIONS, o.position, d.position),
    entrance: pick(ENTRANCES, o.entrance, d.entrance),
    pop: { scale: within(o.pop.scale, 1, 1.4, d.pop.scale), time: within(o.pop.time, 0.05, 0.3, d.pop.time) },
    later: pick(LATERS, o.later, d.later),
    key: pick(KEYS, o.key, d.key),
    pill: pick(PILLS, o.pill, d.pill),
    edge: pick(EDGES, o.edge, d.edge),
    hold: within(o.hold, 0, 5, d.hold),
    colour: { word: colour(o.colour.word), key: colour(o.colour.key), pill: colour(o.colour.pill) },
  };
};

/** The colours drawn: the option, else the video's, else the style's own; a key colour never the words' own. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string; accent?: string }) => {
  const word = o.colour.word || colours?.word || OWN.word;
  let key = o.colour.key || colours?.hero || OWN.key;
  if (key.trim().toLowerCase() === word.trim().toLowerCase()) key = word.trim().toLowerCase() === OWN.key ? '#ff7a3d' : OWN.key;
  const pill = o.colour.pill || colours?.accent || OWN.pill;
  return { word, key, pill };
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
 * The time a unit must stand whole, worked out so that it is whole 0.25 s on the frames actually drawn: a stretch of
 * time t holds at least floor(t · fps) frames, so 0.25 s rounded up to whole frames (8 frames, 0.267 s, at 30 fps;
 * 15 frames, 0.25 s, at 60), and no cushion beyond that.
 */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * How long a unit's entrance takes: the option, at most a third of its time on screen, and short enough to leave it
 * 0.25 s whole when it can; at least a frame (a cut, where the singing leaves no more).
 */
const entranceOf = (o: Options, room: number, frame: number) => clamp(Math.min(o.pop.time, room / 3, room - aimOf(frame)), frame, o.pop.time);

/** A later word of a unit is never drawn more than this long before it is sung, s (the lead the build may run ahead). */
export const AHEAD = 0.2;

/** How late a unit may come in after its usual start when the unit before it needs the time to stand whole, s. */
export const LATE = 0.06;

/**
 * When each word of the words i..j stands lit (whole) as one unit, the unit's time ending at `limit`: the first word as
 * its entrance ends, each later one as it is sung, never before the word ahead of it; when the unit would then stand
 * whole under 0.25 s, the later words light earlier, down to the end of the entrance, but a later word is never drawn more
 * than 0.2 s before it is sung (lit that early, it cuts in whole); with `keysWait` (later: light) a key word is lit no
 * earlier than the lead every unit starts with (0.035 s before it is sung).
 */
export const litsOf = (S: Sung[], i: number, j: number, start: number, pop: number, limit: number, frame: number, keysWait = false): number[] => {
  const lits: number[] = [start + pop];
  for (let k = i + 1; k <= j; k++) lits.push(Math.max(lits[lits.length - 1], S[k].start));
  const aim = aimOf(frame);
  if (limit - lits[lits.length - 1] < aim) {
    const to = Math.max(lits[0], limit - aim);
    for (let k = 1; k < lits.length; k++) {
      const floor = S[i + k].key && keysWait ? S[i + k].start - LEAD : S[i + k].start - AHEAD;
      lits[k] = Math.max(lits[0], lits[k - 1], Math.min(lits[k], Math.max(to, floor)));
    }
  }
  return lits;
};

/**
 * The units: runs of words shown together. A word that can stand whole 0.25 s by itself stands alone; words join only
 * where they must to meet the time rules, crossing a line break when that is the only way. Of the ways to cut the song
 * into units that each stand whole 0.25 s, it takes the one that leaves the most words alone, then the one whose shared
 * screens are smallest, then the one that crosses the fewest line breaks. A unit never takes a word sung 0.5 s or more after the one before, a word
 * it would draw more than 0.4 s before it is sung, nor a fifth word; where no cut gives a word its 0.25 s, the whole time
 * gives way for that unit.
 */
export const unitsOf = (S: Sung[], o: Options, frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const wholeOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const start = startOf(i);
    const lits = litsOf(S, i, j, start, entranceOf(o, next - start, frame), next, frame, o.later === 'light');
    return next - lits[lits.length - 1];
  };
  // the unit i..j may grow back to word i: i and i+1 sung less than 0.5 s apart, and word j not 0.4 s after i's start
  const joins = (i: number, j: number) => S[i + 1].start - S[i].start < APART - 1e-9 && S[j].start - startOf(i) <= EARLY + 1e-9;
  // best[j]: the cost of cutting the words before j into units: most of all each moment a unit stands whole under its
  // 0.25 s, then each word that shares the screen (so the most words stand alone), then each join (so shared screens hold
  // as few words as they can), and a little for each line break a unit crosses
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
/** A piece of a word as laid out at rest (a long word that cannot fit breaks into pieces of whole letters). */
export type Piece = { text: string; x: number; y: number; w: number; size: number };
export type UnitWord = { text: string; sung: number; lit: number; key: boolean; pieces: Piece[] };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its entrance starts, the entrance's length, it is whole (every word lit), its exit starts, it is gone. */
  start: number;
  pop: number;
  whole: number;
  exit: number;
  gone: number;
  /** It is replaced by the next unit at once (a cut), and it follows the unit before with no gap (the pill eases on). */
  handover: boolean;
  follows: boolean;
  words: UnitWord[];
  /** The size of its words, px (a key word with key 'bigger' is bigger), and the box round all its words at rest. */
  size: number;
  block: Box;
  /** The most it scales up as it pops (kept inside the region). */
  peak: number;
  /** Its key words show the key colour (or glow): false where that would change the colour more than 3 times a second. */
  keyColour: boolean;
  /** The outline pill round its words at rest, when the pill is on. */
  pill: Box | null;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string; scale: number };
type Laid = { rows: Tok[][]; width: number; height: number };

/** The words in 1 or 2 rows (a unit of 3 or 4 words may take 3), whichever fits `room` biggest at `size`. */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, measure: Measure): { laid: Laid; fit: number } => {
  const gap = (row: Tok[]) => Math.max(...row.map(t => t.scale)) * size * 0.28;
  const rowW = (row: Tok[]) => row.reduce((s, t) => s + measure(t.text, size * t.scale), 0) + gap(row) * (row.length - 1);
  const rowH = (row: Tok[]) => Math.max(...row.map(t => t.scale)) * size;
  const shape = (rows: Tok[][]): Laid => ({
    rows,
    width: Math.max(...rows.map(rowW)),
    height: rows.reduce((s, r) => s + rowH(r), 0) + (rows.length - 1) * size * (PITCH - 1),
  });
  let best: { laid: Laid; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shape(rows);
    const fit = Math.min(room.w / Math.max(1e-6, laid.width), room.h / Math.max(1e-6, laid.height));
    // fewer rows unless more rows are plainly bigger (never bigger than the size asked for)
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
    if (measure(t.text, size * t.scale) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && measure(chunk + c, size * t.scale) > width) {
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
 * The style's plan. Words are joined into short units only where they come too fast to be read one by one (see
 * `unitsOf`). Every unit is drawn at the same spot (the region's centre, or its top or bottom), one size for each line
 * (fitting its longest unit, never under the floor, at most 1.25 times its neighbour line's). A unit pops in (or fades
 * in) just as its first word is sung; a later word of it lights as it is sung. It holds until the next unit replaces it
 * with a cut, or, with a gap after it, for its reading time, and then leaves. Before another part's line (in
 * manifest.lyrics) it is gone 0.2 s and a frame early: its exit gives way first, then its hold, then its entrance (down
 * to 3 frames). A line with no text is left out; word times are not needed. An option of the wrong kind falls back to
 * its default.
 */
/** `cut` (for tests only) plans the song cut into the given units instead of the units `unitsOf` picks. */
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

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each unit starts, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  // where no cut into units leaves one its 0.25 s whole, the next unit comes in up to LATE after its usual start instead
  const late: number[] = ranges.map(() => 0);
  ranges.forEach(([i, j], u) => {
    const start = startOf(i) + late[u];
    let next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const aim = aimOf(frame);
    const litsTo = (limit: number) => {
      // before a bound the entrance gives way down to 3 frames so the unit still stands whole its 0.25 s
      const pop = stop < next ? Math.min(entranceOf(o, limit - start, frame), Math.max(3 * frame, limit - start - aim)) : entranceOf(o, limit - start, frame);
      return { pop, lits: litsOf(S, i, j, start, Math.min(pop, limit - start), limit, frame, o.later === 'light') };
    };
    let { pop, lits } = litsTo(Math.min(next, stop));
    const lacking = aim - (next - lits[lits.length - 1]);
    if (next < stop && lacking > 1e-9) {
      late[u + 1] = Math.min(LATE, lacking, stop - next);
      next += late[u + 1];
      ({ pop, lits } = litsTo(Math.min(next, stop)));
    }
    const whole = lits[lits.length - 1];
    const n = j - i + 1;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0) + o.hold;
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
      const outLen = clamp(stop - whole - want, 0, OUT);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.min(exit + outLen, songEnd);
      if (gone < exit) gone = exit;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      pop: Math.min(pop, whole - start),
      whole,
      exit,
      gone,
      handover,
      follows: false,
      words: S.slice(i, j + 1).map((w, k) => ({ text: o.caps ? w.text.toLocaleUpperCase() : w.text, sung: w.start, lit: lits[k], key: w.key, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      peak: 1,
      keyColour: false,
      pill: null,
    });
  });
  units.forEach((unit, u) => {
    const prev = units[u - 1];
    unit.follows = !!prev && prev.handover && Math.abs(prev.gone - unit.start) < 1e-9;
  });

  // 2. one size a line: the biggest that fits its longest unit, not over the base, never under the floor; neighbour
  // lines' sizes kept within 1.25 of each other (only ever made smaller to do it)
  const pill = o.pill === 'outline';
  const room = { w: box.w / (pill ? 1 + 2 * PILL_PAD.x * 0.5 : 1), h: box.h / (pill ? 1.35 : 1) };
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text, scale: o.key === 'bigger' && w.key ? KEY_SCALE : 1 }));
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

  // 3. where each unit's words rest: centred on the one spot, in 1 to 3 rows; a word too long even at the floor breaks
  // into pieces of whole letters
  const anchorY = box.y + box.h * (o.position === 'top' ? 0.24 : o.position === 'bottom' ? 0.76 : 0.5);
  const cx = box.x + box.w / 2;
  for (const unit of units) {
    let size = sizes.get(lineOf(unit))!;
    let toks = toksOf(unit);
    let { laid, fit } = arrange(toks, size, room, measure);
    if (fit < 1 - 1e-9) {
      toks = breakLong(toks, size, room.w, measure);
      ({ laid, fit } = arrange(toks, size, room, measure));
      if (toks.length > MOST_WORDS) {
        // pieces wrapped into as many rows as they need
        const gap = size * 0.28;
        const w = (row: Tok[]) => row.reduce((s, x) => s + measure(x.text, size * x.scale), 0) + gap * (row.length - 1);
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && w([...last, t]) <= room.w) last.push(t);
          else rows.push([t]);
        }
        const height = rows.reduce((s, r) => s + Math.max(...r.map(x => x.scale)) * size, 0) + (rows.length - 1) * size * (PITCH - 1);
        laid = { rows, width: Math.max(...rows.map(w)), height };
        fit = Math.min(room.w / laid.width, room.h / height);
      }
      // what still does not fit gets smaller (the rows keep their words), below the floor only when nothing else fits it
      if (fit < 1) {
        size *= fit;
        laid = { rows: laid.rows, width: laid.width * fit, height: laid.height * fit };
      }
    }
    unit.size = size;
    const top = clamp(anchorY - laid.height / 2, box.y, box.y + box.h - laid.height);
    let y = top;
    const pieces: Piece[][] = unit.words.map(() => []);
    for (const row of laid.rows) {
      const rowSize = Math.max(...row.map(t => t.scale)) * size;
      const gap = rowSize * 0.28;
      const widths = row.map(t => measure(t.text, size * t.scale));
      const rowW = widths.reduce((s, w) => s + w, 0) + gap * (row.length - 1);
      let x = cx - rowW / 2;
      row.forEach((t, k) => {
        const s = size * t.scale;
        // a word of a row sits on the row's baseline
        pieces[t.word].push({ text: t.text, x, y: y + rowSize - s, w: widths[k], size: s });
        x += widths[k] + gap;
      });
      y += rowSize + size * (PITCH - 1);
    }
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const all_ = pieces.flat();
    const x0 = Math.min(...all_.map(p => p.x));
    const y0 = Math.min(...all_.map(p => p.y));
    const x1 = Math.max(...all_.map(p => p.x + p.w));
    const y1 = Math.max(...all_.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (pill) {
      const px = PILL_PAD.x * size;
      const py = PILL_PAD.y * size;
      const pb = { x: x0 - px, y: y0 - py, w: x1 - x0 + 2 * px, h: y1 - y0 + 2 * py };
      // kept inside the region
      const rx = { x: region.x + 1, y: region.y + 1, w: region.width - 2, h: region.height - 2 };
      const nx = Math.max(pb.x, rx.x);
      const ny = Math.max(pb.y, rx.y);
      unit.pill = { x: nx, y: ny, w: Math.min(pb.x + pb.w, rx.x + rx.w) - nx, h: Math.min(pb.y + pb.h, rx.y + rx.h) - ny };
    }
    // the pop's overshoot, kept inside the region's box: a key word pops a little more
    const want = o.pop.scale + (unit.words.some(w => w.key) && o.key !== 'none' ? 0.05 : 0);
    const bcx = unit.block.x + unit.block.w / 2;
    const bcy = unit.block.y + unit.block.h / 2;
    const roomX = 2 * Math.min(bcx - region.x, region.x + region.width - bcx) / Math.max(1e-6, unit.block.w);
    const roomY = 2 * Math.min(bcy - region.y, region.y + region.height - bcy) / Math.max(1e-6, unit.block.h);
    unit.peak = o.entrance === 'pop' ? Math.max(1, Math.min(want, roomX, roomY)) : 1;
  }

  // 4. the key colour (or glow) is an emphasis, not a rhythm: a unit keeps it only while the colour changes at most 3
  // times in any second (a change: the key colour coming on with a unit, or going off with the next)
  if (o.key === 'colour' || o.key === 'glow') {
    const changes: number[] = [];
    const fits = (extra: number[]) => {
      const all_ = [...changes, ...extra].sort((a, b) => a - b);
      for (let a = 0, b = 0; a < all_.length; a++) {
        while (b < all_.length && all_[b] < all_[a] + 1 - 1e-9) b++;
        if (b - a > KEY_CHANGES) return false;
      }
      return true;
    };
    for (const unit of units) {
      if (!unit.words.some(w => w.key)) continue;
      const extra = [...unit.words.flatMap((w, k) => (w.key ? [k === 0 ? unit.start : o.later === 'light' ? w.lit - 2 * frame : w.lit] : [])), unit.gone];
      if (fits(extra)) {
        unit.keyColour = true;
        changes.push(...extra);
      }
    }
  }
  return { units, o, region, frame };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A piece of text drawn at a moment, in frame px (its scale applied), with its strength and how it is coloured. */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; size: number; opacity: number; scale: number; role: 'word' | 'key' | 'current'; glow: boolean };
/** The outline pill drawn at a moment. */
export type DrawnPill = { unit: string; x: number; y: number; w: number; h: number; line: number; opacity: number };

/** A unit's own strength and scale at song time t, before its words' own (null when it is not drawn). */
export const unitPose = (p: StylePlan, u: Unit, t: number): { opacity: number; scale: number } | null => {
  if (t < u.start || t >= u.gone || u.gone <= u.start) return null;
  let opacity = 1;
  let scale = 1;
  if (t < u.start + u.pop) {
    const k = (t - u.start) / Math.max(1e-6, u.pop);
    // strength is read at the frame's end, so a unit's first frame already shows it (no blank frame at a cut)
    const f = p.frame;
    if (p.o.entrance === 'pop') {
      opacity = clamp((t - u.start + f) / (0.4 * u.pop + f));
      scale = k < 0.55 ? lerp(0.72, u.peak, easeOut(k / 0.55)) : lerp(u.peak, 1, easeInOut((k - 0.55) / 0.45));
    } else opacity = easeOut((t - u.start + f) / (u.pop + f));
  } else if (t >= u.exit && u.gone > u.exit) {
    const q = clamp((t - u.exit) / (u.gone - u.exit));
    opacity = 1 - q;
    if (p.o.entrance === 'pop') scale = 1 - 0.12 * easeOut(q);
  }
  return opacity > 1e-3 ? { opacity, scale } : null;
};

/** Everything drawn at song time t: each piece of each word that shows, and the pill. */
export const poseAt = (p: StylePlan, t: number): { pieces: Drawn[]; pills: DrawnPill[] } => {
  const pieces: Drawn[] = [];
  const pills: DrawnPill[] = [];
  const { o, frame } = p;
  p.units.forEach((u, ui) => {
    const pose = unitPose(p, u, t);
    if (!pose) return;
    const cx = u.block.x + u.block.w / 2;
    const cy = u.block.y + u.block.h / 2;
    // the word being sung: the last word lit by now
    let current = 0;
    u.words.forEach((w, k) => {
      if (t >= w.lit - 2 * frame) current = k;
    });
    u.words.forEach((w, k) => {
      let strength = 1;
      let own = 1;
      if (k > 0) {
        if (o.later === 'light') {
          // drawn dim from the unit's start, a key word dimmed with its neighbours, each lit (and coloured) as it is sung
          strength = lerp(DIM, 1, clamp((t - (w.lit - 2 * frame)) / (2 * frame)));
        } else {
          // pops in on its own as it is sung: its entrance never starts more than 0.2 s before it is sung
          // (lit 0.2 s ahead to keep the unit whole its 0.25 s, it cuts in whole instead)
          const len = Math.max(0, Math.min(u.pop, w.lit - u.start, w.lit - (w.sung - AHEAD)));
          const from = w.lit - len;
          if (t < from - 1e-9) return;
          const kk = len < 2 * frame ? 1 : (t - from) / len;
          if (kk < 1) {
            // its own overshoot, no more than the unit's (so it stays inside the region), and none beside a key word or
            // while the unit itself still pops (a key word is never the smallest on screen)
            const plain = !w.key && (u.words.some(x => x.key) || t < u.start + u.pop);
            const peak = plain ? 1 : Math.min(1.1, u.peak);
            if (w.key) {
              // a key word is never the dimmest or smallest on screen: at full strength at once, it swells and settles
              own = o.entrance === 'pop' ? (kk < 0.55 ? lerp(1, peak, easeOut(kk / 0.55)) : lerp(peak, 1, easeInOut((kk - 0.55) / 0.45))) : 1;
            } else {
              strength = clamp((t - from + frame) / (0.4 * len + frame));
              own = o.entrance === 'pop' ? (kk < 0.55 ? lerp(0.72, peak, easeOut(kk / 0.55)) : lerp(peak, 1, easeInOut((kk - 0.55) / 0.45))) : 1;
              if (o.entrance === 'fade') strength = easeOut((t - from + frame) / (len + frame));
            }
          }
        }
      }
      const opacity = pose.opacity * strength;
      if (opacity <= 1e-3) return;
      const lit = t >= w.lit - 2 * frame || k === 0;
      const role: Drawn['role'] = w.key && lit && u.keyColour && o.key === 'colour' ? 'key' : o.pill === 'colour' && k === current ? 'current' : 'word';
      for (const pc of w.pieces) {
        // the unit scales about its centre; a word popping on its own about its own centre
        const wx = pc.x + pc.w / 2;
        const wy = pc.y + pc.size / 2;
        const ox = cx + (wx - cx) * pose.scale;
        const oy = cy + (wy - cy) * pose.scale;
        // never past the unit's own peak, which keeps every word inside the region
        const s = Math.min(pose.scale * own, Math.max(u.peak, pose.scale));
        pieces.push({ unit: u.id, word: k, text: pc.text, x: ox - (pc.w * s) / 2, y: oy - (pc.size * s) / 2, w: pc.w * s, size: pc.size * s, opacity, scale: s, role, glow: w.key && lit && u.keyColour && o.key === 'glow' });
      }
    });
    if (u.pill) {
      const prev = p.units[ui - 1];
      let b = u.pill;
      let op = pose.opacity;
      let sc = pose.scale;
      if (u.follows && prev?.pill && t < u.start + PILL_EASE * frame) {
        // the pill does not jump: it eases from the words before to these over a few frames, at full strength
        const k = easeOut((t - u.start) / (PILL_EASE * frame));
        b = { x: lerp(prev.pill.x, u.pill.x, k), y: lerp(prev.pill.y, u.pill.y, k), w: lerp(prev.pill.w, u.pill.w, k), h: lerp(prev.pill.h, u.pill.h, k) };
        op = 1;
        sc = 1;
      } else if (u.follows) sc = 1;
      const bx = cx + (b.x + b.w / 2 - cx) * sc;
      const by = cy + (b.y + b.h / 2 - cy) * sc;
      pills.push({ unit: u.id, x: bx - (b.w * sc) / 2, y: by - (b.h * sc) / 2, w: b.w * sc, h: b.h * sc, line: PILL_PAD.line * u.size * sc, opacity: op });
    }
  });
  return { pieces, pills };
};

/**
 * What the style draws at song time t, in frame pixels: one box a piece of a word that shows (any strength above 0),
 * its scale of that moment applied; [] when nothing shows. The pill is not text and has no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).pieces.map(d => ({ x: d.x, y: d.y, w: d.w, h: d.size, text: d.text }));
