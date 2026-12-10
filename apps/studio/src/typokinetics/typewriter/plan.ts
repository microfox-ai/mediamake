// typewriter's plan: which letters stand where, when each is typed, where the cursor is and when it blinks, when a
// page clears and how. Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in
// measure. index.tsx only draws `drawAt(plan, t)`.
//
// A page is one line, or up to `stack` lines typed one under the other when a line comes too soon to replace the one
// before. The whole page is laid out first, so a letter has its place before it is typed and nothing typed ever moves.
// The letters of each word are typed so the word stands whole by the time it is sung (never more than 0.2 s after, its
// first letter never more than 0.4 s before), at the preferred speed where the song leaves room and faster, in chunks of
// letters a frame, where it does not. A short marked line with room stands as a big stack of its words instead, each
// arriving out of a blur.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, CURSORS, DEFAULTS, EXITS, FACES, TINTS, type Options } from './options.ts';

/** A typed word's first letter shows at most this long before the word is sung, s. */
export const EARLY = 0.4;
/** A word stands whole at most this long after it is sung, s. */
export const LATE = 0.2;
/** The least a word stands whole before its page goes, s (counted in drawn frames). */
export const WHOLE = 0.25;
/** In a score: a page has gone this long (and a frame) before another part's next line starts. */
export const PART_MARGIN = 0.2;
/** At most this many changes of the look in any one second (cursor blinks included). */
export const CAP = 3;
/** At most this many words arrive in the key colour in any one second. */
export const KEY_CAP = 3;
/** The cursor shows at a new page's first place this long before its first letter (never before the old page has gone). */
export const CURSOR_LEAD = 0.15;
/** The cursor blinks only when typing has stopped this long; each blink is off this long, then on this long. */
export const BLINK_DELAY = 0.25;
export const BLINK = 0.35;
/** A typed word likes to stand whole this long before it is sung (it may be later where the song is fast). */
export const AHEAD = 0.1;
/** The smallest letters, as a part of the region's shorter side. */
export const FLOOR = 0.045;
/** A short marked line becomes a stack only when this long is left before the next line, s. */
export const PUNCH_ROOM = 1.2;
/** A stack has at most this many words (a row each). */
export const PUNCH_WORDS = 4;
/** A stack's word starts out of its blur at most this long before it is sung, and is sharp within PUNCH_ENTER. */
export const PUNCH_EARLY = 0.1;
export const PUNCH_ENTER = 0.22;
/** The least blur-in a stack's word gets, s; with less room the line is typed instead. */
const PUNCH_MIN_ENTER = 0.1;
/** A stack fades out through a blur this long when the song leaves room, s. */
const PUNCH_FADE = 0.15;
/** A backspace takes at most this long, s; a glitch exit this long. */
const BACKSPACE_MAX = 0.45;
const GLITCH = 0.2;
/** A page is held until the next one comes (one pass) when the next comes within this long of its reading time, s. */
const BRIDGE = 0.8;
/**
 * The retype: half a second after the page is whole and once its last line is sung, the word goes this many times faster
 * than it is typed, waits, comes back and stands whole this long; the page is gone within RETYPE_GONE of its last line.
 */
const RETYPE_DELETE = 1.6;
const RETYPE_PAUSE = 0.2;
const RETYPE_AFTER = 0.4;
const RETYPE_READ = 0.5;
const RETYPE_GONE = 1.9;
/** Rows of typed text sit this many times the size apart; a stack's rows this much. */
const PITCH = 1.35;
const PUNCH_PITCH = 1.02;
/** The most rows a page takes at the style's size. */
const MAX_ROWS = 6;
/** A zero-width mark in front of a text asks the measure for the bold face; index.tsx's measure strips it. */
export const BOLD_MARK = '⁠';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v: number, a: number, b: number) => clamp(Number.isFinite(v) ? v : a, a, b);
/** A page stays whole this long once typed: about 0.3 s plus 0.12 s a word, at least a second, and the hold. */
const readOf = (words: number, hold: number): number => Math.min(2.5, Math.max(1, 0.3 + 0.12 * words)) + hold;

const SEGMENTER = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as they are typed: whole written characters (a Telugu letter with its marks is one). */
export const lettersOf = (text: string): string[] => (SEGMENTER ? [...SEGMENTER.segment(text)].map(s => s.segment) : Array.from(text));

/** The options as plan can trust them: a value of the wrong kind or a choice the style lacks gives the default, a number is kept in range. */
export const checked = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const pick = (value: string, list: readonly string[], fallback: string) => (list.includes(value) ? value : fallback);
  return {
    ...o,
    face: pick(o.face, FACES, DEFAULTS.face),
    size: num(o.size, FLOOR, 0.12),
    align: pick(o.align, ALIGNS, DEFAULTS.align),
    cursor: pick(o.cursor, CURSORS, DEFAULTS.cursor),
    speed: num(o.speed, 6, 30),
    stack: Math.round(num(o.stack, 2, 4)),
    hold: num(o.hold, 0, 5),
    exit: pick(o.exit, EXITS, DEFAULTS.exit),
    punch: { ...o.punch, size: num(o.punch.size, 0.08, 0.25) },
    glow: num(o.glow, 0, 1),
    tint: pick(o.tint, TINTS, DEFAULTS.tint),
    key: /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(o.key.trim()) ? o.key.trim() : DEFAULTS.key,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades: half the letters' size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number =>
  Math.min(num(o.size, FLOOR, 0.12) * Math.min(region.width, region.height) * 0.5, region.width / 4, region.height / 4);

/** The cursor's box for letters of size 1: its width, height and top below the row's top. */
export const cursorShape = (cursor: string): { w: number; h: number; top: number } =>
  cursor === 'block' ? { w: 0.56, h: 0.92, top: 0.1 } : cursor === 'underscore' ? { w: 0.56, h: 0.09, top: 0.93 } : { w: 0.07, h: 1, top: 0.06 };
/** The gap between the last letter and the cursor, for letters of size 1. */
const CURSOR_GAP = 0.06;

/**
 * A word standing in its place: its box (top left, size) in frame pixels, its letters' right edges (`adv`, from its
 * left), when each letter is typed (`times`); a stack's word comes out of its blur from `from` and is sharp at `sharp`.
 */
export type PWord = {
  text: string;
  letters: string[];
  x: number;
  y: number;
  size: number;
  bold: boolean;
  hero: boolean;
  key: boolean;
  start: number;
  times: number[];
  adv: number[];
  /** Its first letter's place among the page's letters. */
  flat: number;
  /** Whether its line had word times (else its words were spread over the line's time). */
  timed: boolean;
  /** A stack's word: when it comes out of the blur and is sharp. */
  from: number;
  sharp: number;
};
/** A page's typed retype: its last word goes letter by letter at `del` and comes back at `back`. */
export type Retype = { word: number; del: number[]; back: number[] };
/**
 * A page as it is drawn: its words; it shows from `arrive` (the cursor at its first place), stands until `exitStart`, and
 * has gone by `exitEnd` (a backspace takes its letters away from the end at `delTimes`; a glitch breaks it up; a stack
 * fades through a blur; a cut takes it at once). The cursor is hidden between each pair of `blinks`.
 */
export type Page = {
  id: string;
  kind: 'type' | 'punch';
  lines: { id: string; start: number; end: number }[];
  words: PWord[];
  size: number;
  letters: number;
  arrive: number;
  /** When its last letter is typed (a stack: its last word sharp). */
  whole: number;
  exitStart: number;
  exitEnd: number;
  exit: 'cut' | 'backspace' | 'glitch' | 'fade';
  delTimes: number[];
  retype: Retype | null;
  blinks: number[];
  tint: number;
  seed: number;
  /** Cut before its last word stood whole WHOLE: the next line came too soon and the page could take no more lines. */
  forced: boolean;
};
export type StylePlan = { pages: Page[]; options: Options; fps: number; region: Region };

type SungWord = { text: string; start: number; end: number; hero: boolean };
type Sung = { line: LyricLine; words: SungWord[]; timed: boolean };

/** Which words are marked: the <b>…</b> spans of the line's htmlText, in word order. */
const heroFlags = (line: LyricLine): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: string }).htmlText ?? '';
  const flags: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
  }
  return flags;
};

/** A line's words with their sung times; a line with no word times has its words spread evenly over its own time. */
const sungOf = (line: LyricLine): Sung => {
  const flags = heroFlags(line);
  const timed = (line.words ?? []).filter(w => w.text.trim());
  const base = timed.length
    ? timed.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }))
    : (() => {
        const texts = line.text.split(/\s+/).filter(Boolean);
        const step = (line.end - line.start) / Math.max(1, texts.length);
        return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
      })();
  // a line whose words are all marked has none
  const some = flags.slice(0, base.length).some(Boolean) && !(base.length > 0 && base.every((_, i) => flags[i]));
  return { line, words: base.map((w, i) => ({ ...w, hero: some && !!flags[i] })), timed: timed.length > 0 };
};

/** The words in rows no wider than `width` (word indices), as even as can be for the fewest rows. */
const balanced = (widths: number[], space: number, width: number): number[][] => {
  const greedy = (w: number) => {
    const rows: number[][] = [];
    let used = 0;
    widths.forEach((x, i) => {
      const last = rows[rows.length - 1];
      if (last && used + space + x <= w) {
        last.push(i);
        used += space + x;
      } else {
        rows.push([i]);
        used = x;
      }
    });
    return rows;
  };
  const first = greedy(width);
  if (first.length < 2) return first;
  let lo = Math.max(...widths);
  let hi = width;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (greedy(mid).length <= first.length) hi = mid;
    else lo = mid;
  }
  return greedy(hi);
};

/**
 * When each letter of a line's words is typed, from `begin` on: each word's letters at the preferred speed so the word
 * stands whole as it is sung, never its first letter more than EARLY before, whole by LATE after (a frame kept, so the
 * drawn frame has it), the next word at least a frame after the last. Where the song leaves too little room the letters
 * come faster, several to a frame, or the word at once. `latestBegin` is the latest the first word can start and still
 * be typed a letter a frame.
 */
export const typeTimes = (
  words: { n: number; start: number }[],
  begin: number,
  rate: number,
  frame: number,
  endBy = Infinity,
): { times: number[][]; latestBegin: number; latestWhole: number; finish: number } => {
  const K = words.length;
  // latest: each word's latest finish when the words after it are typed a letter a frame; chunked: when they may come whole
  const latest = new Array<number>(K);
  const chunked = new Array<number>(K);
  for (let k = K - 1; k >= 0; k--) {
    const own = Math.min(words[k].start + LATE - frame, k === K - 1 ? endBy : Infinity);
    latest[k] = k === K - 1 ? own : Math.min(own, latest[k + 1] - (words[k + 1].n - 1) * frame - frame);
    chunked[k] = k === K - 1 ? own : Math.min(own, chunked[k + 1] - frame);
  }
  const times: number[][] = [];
  let prev = -Infinity;
  words.forEach(({ n, start }, k) => {
    const hard = Math.max(begin, start - EARLY, prev + frame);
    const aim = Math.min(start - AHEAD, latest[k]);
    // behind the song (at the preferred pace the word would be whole over half of LATE after it is sung): no pause
    // before it, and its letters come faster, a letter a frame at most, to be whole as it is sung where they can
    const behind = hard + (n - 1) / rate > start + LATE / 2;
    const soft = behind ? hard : Math.max(hard, Math.min(prev + 1 / rate, aim - (n - 1) / rate));
    let b = Math.max(soft, aim - (n - 1) / rate);
    b = Math.min(b, latest[k] - (n - 1) * frame);
    b = Math.max(b, hard);
    const f = Math.max(b, Math.min(b + (n - 1) / rate, latest[k], behind ? Math.max(b + (n - 1) * frame, start) : Infinity));
    times.push(Array.from({ length: n }, (_, j) => (n > 1 ? b + (j * (f - b)) / (n - 1) : b)));
    prev = f;
  });
  return { times, latestBegin: K ? latest[0] - (words[0].n - 1) * frame : Infinity, latestWhole: K ? chunked[0] : Infinity, finish: prev };
};

type Ctx = {
  o: Options;
  box: { x: number; y: number; width: number; height: number };
  short: number;
  frame: number;
  measure: Measure;
};

/** A word's width in its face (bold for a marked word). */
const widthOf = (text: string, size: number, bold: boolean, measure: Measure) =>
  bold ? Math.max(0, measure(BOLD_MARK + text, size) - measure(BOLD_MARK, size)) : measure(text, size);

type Laid = { size: number; words: { li: number; wi: number; x: number; y: number; w: number }[]; rows: number };

/** A typed page's lines laid out at a size: each line from a new row, wrapped in balanced rows, the block centred. */
const layoutTyped = (lines: Sung[], size: number, c: Ctx): { laid: Laid; widest: number; height: number } => {
  const cur = cursorShape(c.o.cursor);
  const width = c.box.width - (cur.w + CURSOR_GAP) * size;
  const space = Math.max(c.measure(' ', size), 0.25 * size);
  const rows: { li: number; wi: number; w: number }[][] = [];
  lines.forEach((s, li) => {
    const texts = s.words.map(w => (c.o.caps ? w.text.toUpperCase() : w.text));
    const widths = texts.map((t, wi) => widthOf(t, size, s.words[wi].hero, c.measure));
    for (const r of balanced(widths, space, width)) rows.push(r.map(wi => ({ li, wi, w: widths[wi] })));
  });
  const rowW = rows.map(r => r.reduce((a, x) => a + x.w, 0) + space * (r.length - 1));
  const widest = Math.max(...rowW);
  const height = rows.length * size * PITCH;
  const top = c.box.y + (c.box.height - height) / 2 + ((PITCH - 1) * size) / 2;
  const left = c.box.x + (c.box.width - widest) / 2;
  const words: Laid['words'] = [];
  rows.forEach((r, ri) => {
    let x = c.o.align === 'left' ? left : c.box.x + (c.box.width - rowW[ri]) / 2;
    for (const it of r) {
      words.push({ li: it.li, wi: it.wi, x, y: top + ri * size * PITCH, w: it.w });
      x += it.w + space;
    }
  });
  return { laid: { size, words, rows: rows.length }, widest, height };
};

/** The style's size for typed letters in this region. */
const baseSize = (c: Ctx) => Math.max(c.o.size, FLOOR) * c.short;

/** A typed page's layout at the base size, or smaller until it fits; null when `strict` and it does not fit at the base size. */
const fitTyped = (lines: Sung[], c: Ctx, strict: boolean): Laid | null => {
  const cur = cursorShape(c.o.cursor);
  let size = baseSize(c);
  let L = layoutTyped(lines, size, c);
  const room = (l: typeof L, s: number) => l.widest <= c.box.width - (cur.w + CURSOR_GAP) * s + 1e-6 && l.height <= c.box.height + 1e-6;
  if (strict) return room(L, size) && L.laid.rows <= MAX_ROWS ? L.laid : null;
  while (!room(L, size) && size > 2) {
    size *= 0.94;
    L = layoutTyped(lines, size, c);
  }
  return L.laid;
};

/** A stack's words, a row each, staggered left and right, as big as the stack size allows and fits; null when it would not be big. */
const layoutPunch = (s: Sung, c: Ctx): Laid | null => {
  const texts = s.words.map(w => (c.o.caps ? w.text.toUpperCase() : w.text));
  let size = c.o.punch.size * c.short;
  const shape = (sz: number) => {
    const widths = texts.map(t => widthOf(t, sz, true, c.measure));
    const shift = texts.length > 1 ? 0.3 * sz : 0;
    return { widths, shift, widest: Math.max(...widths) + 2 * shift, height: texts.length * sz * PUNCH_PITCH };
  };
  let L = shape(size);
  while ((L.widest > c.box.width || L.height > c.box.height) && size > 2) {
    size *= 0.94;
    L = shape(size);
  }
  if (size < 1.6 * baseSize(c)) return null;
  const top = c.box.y + (c.box.height - L.height) / 2 + ((PUNCH_PITCH - 1) * size) / 2;
  const cx = c.box.x + c.box.width / 2;
  const words = texts.map((_, wi) => {
    const side = texts.length > 1 ? (wi % 2 === 0 ? -1 : 1) : 0;
    const x = clamp(cx - L.widths[wi] / 2 + side * L.shift, c.box.x, c.box.x + c.box.width - L.widths[wi]);
    return { li: 0, wi, x, y: top + wi * size * PUNCH_PITCH, w: L.widths[wi] };
  });
  return { size, words, rows: texts.length };
};

/** A word placed: its letters and their right edges. */
const placeWord = (sw: SungWord, at: { x: number; y: number }, size: number, bold: boolean, c: Ctx, flat: number, timed: boolean): PWord => {
  const text = c.o.caps ? sw.text.toUpperCase() : sw.text;
  const letters = lettersOf(text);
  const adv = letters.map((_, j) => widthOf(letters.slice(0, j + 1).join(''), size, bold, c.measure));
  return { text, letters, x: at.x, y: at.y, size, bold, hero: sw.hero, key: false, start: sw.start, times: [], adv, flat, timed, from: 0, sharp: 0 };
};

/**
 * Every page. Lines are taken in order. A short marked line with PUNCH_ROOM before the next line stands as a stack. A
 * typed line replaces the page before when that page's last word has stood whole WHOLE by the time the line's first
 * word must start to be typed a letter a frame; else it types on the row below (up to `stack` lines while they fit at the
 * style's size); else the page before is cut as late as the new line allows (its whole time gives way, the new line's
 * lateness never does). A page stays to be read (about 0.3 s plus 0.12 s a word, at least a second, and `hold`) and
 * while its last line is sung, then goes by its exit when the song leaves room, else it is cut as the next page comes.
 * In a score a page has gone PART_MARGIN and a frame before another part's next line. Nothing shows before 0 s or on
 * the song's last frame. A line with no text is left out; word times are used when a line has them, else its words are
 * spread over its time.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = checked(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const frame = 1 / fps;
  const c: Ctx = { o, box, short: Math.min(region.width, region.height), frame, measure };
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const own = new Set(lines.map(l => l.id));
  const all = (manifest.lyrics ?? []).filter(l => l.text?.trim());
  const others = all.filter(l => !own.has(l.id)).map(l => l.start);
  /** The next line of another part after song time t. */
  const otherAfter = (t: number) => Math.min(Infinity, ...others.filter(s => s > t + 1e-6));
  /** A line right after another part's line shows no earlier than that part allows a style to start. */
  const afterOther = (line: LyricLine) => {
    const before = all.filter(l => l.start < line.start - 1e-6).reduce<LyricLine | null>((a, l) => (!a || l.start >= a.start ? l : a), null);
    return before && !own.has(before.id) ? line.start - PART_MARGIN : -Infinity;
  };
  const sung: Sung[] = [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .map(sungOf)
    .filter(s => s.words.length);
  const nextStart = (i: number) => Math.min(sung[i + 1]?.words[0].start ?? Infinity, otherAfter(sung[i].line.start));

  type Open = { page: Page; sung: Sung[]; laid: Laid | null; lastFinish: number; lastEnd: number; latestBegin: number; latestWhole: number };
  const pages: Page[] = [];
  let open: Open | null = null;
  let prevEnd = 0;

  /** A typed page's words and letter times from `begin`, for the lines given (each next line a frame after the last). */
  const typePage = (ss: Sung[], laid: Laid, begin: number) => {
    const words: PWord[] = [];
    let flat = 0;
    let t = begin;
    let latestBegin = Infinity;
    let latestWhole = Infinity;
    ss.forEach((s, li) => {
      const placed = s.words.map((sw, wi) => {
        const at = laid.words.find(x => x.li === li && x.wi === wi)!;
        const w = placeWord(sw, at, laid.size, sw.hero, c, flat, s.timed);
        flat += w.letters.length;
        return w;
      });
      const tt = typeTimes(
        placed.map(w => ({ n: w.letters.length, start: w.start })),
        li === 0 ? t : t + frame,
        o.speed,
        frame,
      );
      if (li === 0) {
        latestBegin = tt.latestBegin;
        latestWhole = tt.latestWhole;
      }
      placed.forEach((w, k) => (w.times = tt.times[k]));
      t = tt.finish;
      words.push(...placed);
    });
    return { words, letters: flat, finish: t, latestBegin, latestWhole };
  };

  /** A stack's words from `begin`: each out of its blur from up to PUNCH_EARLY before it is sung, sharp within LATE after. */
  const punchPage = (s: Sung, laid: Laid, begin: number) => {
    let prev = -Infinity;
    const words = s.words.map((sw, wi) => {
      const w = placeWord(sw, laid.words[wi], laid.size, true, c, wi, s.timed);
      w.from = Math.max(begin, sw.start - PUNCH_EARLY, prev + frame, 0);
      w.sharp = Math.max(w.from + 2 * frame, Math.min(w.from + PUNCH_ENTER, sw.start + LATE - frame));
      w.times = [w.sharp];
      prev = w.from;
      return w;
    });
    const latestBegin = s.words[0].start + LATE - frame - PUNCH_MIN_ENTER;
    return { words, letters: s.words.length, finish: Math.max(...words.map(w => w.sharp)), latestBegin, latestWhole: latestBegin };
  };

  /** Closes the open page: when its exit starts and ends, given the time it must be gone by (`limit`). */
  const close = (op: Open, limit: number, room = limit) => {
    const p = op.page;
    const bound = otherAfter(p.lines[p.lines.length - 1].start) - PART_MARGIN - frame;
    // another part's line comes too soon for this page to stand whole WHOLE: its last line is typed sooner where it can
    if (p.kind === 'type' && p.whole + WHOLE + frame > bound) pull(op, { latestBegin: bound, latestWhole: bound });
    const floor = p.whole + WHOLE + frame;
    let wantEnd = Math.max(p.whole + readOf(p.words.length, o.hold), op.lastEnd);
    const kind: Page['exit'] = p.kind === 'punch' ? 'fade' : (o.exit as Page['exit']);
    const exitDur =
      kind === 'fade' ? PUNCH_FADE : kind === 'glitch' ? GLITCH : kind === 'backspace' ? Math.min(BACKSPACE_MAX, Math.max(4 * frame, p.letters / (2.5 * o.speed))) : 0;
    // gone by the next page, another part's next line (never before its own floor) and the song's last frame
    let gone = Math.min(limit, Math.max(bound, floor), songEnd);
    // the retype: in a gap after the page has been read and its last line sung, its last word goes and comes back (the
    // page then stays a little longer, where the gap has the room, and goes by its exit after)
    if (o.retype && p.kind === 'type') {
      const w = p.words[p.words.length - 1];
      const n = w.letters.length;
      const from = Math.max(p.whole + RETYPE_READ, op.lastEnd + 0.1);
      const del = Array.from({ length: n }, (_, j) => from + (j + 1) / (RETYPE_DELETE * o.speed));
      const back = Array.from({ length: n }, (_, j) => del[n - 1] + RETYPE_PAUSE + j / o.speed);
      const stay = back[n - 1] + RETYPE_AFTER;
      // it may hold the next page back, up to the latest that page can start (`room`), its exit as short as 3 frames
      const most = Math.min(Math.max(gone, Math.min(room, Math.max(bound, floor), songEnd)), op.lastEnd + RETYPE_GONE);
      if (stay + 3 * frame <= most) {
        p.retype = { word: p.words.length - 1, del, back };
        wantEnd = Math.max(wantEnd, stay);
        gone = Math.max(gone, Math.min(most, stay + exitDur));
        limit = Math.max(limit, gone);
      }
    }
    let start = wantEnd;
    let end = wantEnd + exitDur;
    if (end <= gone) {
      // the next page is close: hold until it comes, so one pass takes this page away and brings that one
      if (Number.isFinite(limit) && limit <= gone && limit - end <= BRIDGE) {
        end = limit;
        start = limit - exitDur;
      }
    } else if (gone - floor >= 3 * frame && kind !== 'cut') {
      // too little room: the exit shortens first (to 3 frames), then the hold (never below the page's floor)
      const e = Math.min(exitDur, Math.max(3 * frame, gone - wantEnd), gone - floor);
      end = gone;
      start = gone - e;
    } else {
      // no room for an exit: a cut, the hold shortened
      start = end = gone;
    }
    start = Math.min(start, end);
    p.exitStart = start;
    p.exitEnd = end;
    p.exit = end - start >= 3 * frame - 1e-9 ? kind : 'cut';
    if (p.exit === 'backspace') {
      const n = p.letters;
      p.delTimes = Array.from({ length: n }, (_, k) => start + ((k + 1) * (end - start)) / (n + 1));
    }
    prevEnd = Math.max(prevEnd, end);
  };

  /** A page for line i from `begin`: a stack when `asPunch` is its layout, else typed. */
  const openPage = (i: number, begin: number, asPunch: Laid | null): Open => {
    const s = sung[i];
    const id = s.line.id;
    const lastEnd = Math.max(s.line.end, ...s.words.map(w => w.end));
    const base = {
      id,
      lines: [{ id, start: s.line.start, end: s.line.end }],
      exitStart: Infinity,
      exitEnd: Infinity,
      exit: 'cut' as const,
      delTimes: [],
      retype: null,
      blinks: [],
      tint: 0,
      seed: hash(id + s.line.text),
      forced: false,
    };
    if (asPunch) {
      const r = punchPage(s, asPunch, begin);
      const page: Page = { ...base, kind: 'punch', words: r.words, letters: r.letters, size: asPunch.size, arrive: r.words[0].from, whole: r.finish };
      return { page, sung: [s], laid: null, lastFinish: r.finish, lastEnd, latestBegin: r.latestBegin, latestWhole: r.latestWhole };
    }
    const laid = fitTyped([s], c, false)!;
    const r = typePage([s], laid, begin);
    const arrive = Math.max(begin, r.words[0].times[0] - CURSOR_LEAD, 0);
    const page: Page = { ...base, kind: 'type', words: r.words, letters: r.letters, size: laid.size, arrive, whole: r.finish };
    return { page, sung: [s], laid, lastFinish: r.finish, lastEnd, latestBegin: r.latestBegin, latestWhole: r.latestWhole };
  };

  /** Line i's stack layout when it is one: marked, short, with room before the next line, and big where it fits. */
  const punchOf = (i: number): Laid | null => {
    const s = sung[i];
    if (!o.punch.on || !s.words.some(w => w.hero) || s.words.length > PUNCH_WORDS) return null;
    if (nextStart(i) - s.words[0].start < PUNCH_ROOM) return null;
    return layoutPunch(s, c);
  };

  /**
   * Before a break the song makes tight: the open page's last line is typed a little sooner (each word still no earlier
   * than EARLY before it is sung) so the page stands whole WHOLE before the next line must start, cleanly where it can.
   */
  const pull = (op: Open, next: { latestBegin: number; latestWhole: number }) => {
    const p = op.page;
    const lastLine = op.sung[op.sung.length - 1];
    const from = p.words.length - lastLine.words.length;
    const tail = p.words.slice(from);
    const begin = from === 0 ? p.arrive : p.words[from - 1].times[p.words[from - 1].times.length - 1] + frame;
    const spec = tail.map(w => ({ n: w.letters.length, start: w.start }));
    for (const target of [next.latestBegin, next.latestWhole]) {
      const want = target - WHOLE - frame;
      const r = typeTimes(spec, begin, o.speed, frame, want);
      if (r.finish <= want + 1e-9 || target === next.latestWhole) {
        if (r.finish < p.whole - 1e-9) {
          tail.forEach((w, k) => (w.times = r.times[k]));
          p.whole = r.finish;
          op.lastFinish = r.finish;
        }
        return;
      }
    }
  };

  // ---- where pages break: worked out over the whole song first, so a page that would be full does not force a cut
  // where an earlier break was honest. Each line typed on its own gives when it would stand whole and the latest its
  // first word can start; a break before line i is honest when line i-1 has stood whole WHOLE by then.
  const alone = sung.map((_, i) => openPage(i, Math.max(0, afterOther(sung[i].line)), null));
  const punches: (Laid | null)[] = sung.map((_, i) => punchOf(i));
  const asPunch = punches.map((l, i) => (l ? openPage(i, Math.max(0, afterOther(sung[i].line)), l) : null));
  const solo = (i: number) => (punches[i] ? asPunch[i]! : alone[i]);
  /**
   * What a break before line i costs: 0 clean (its first word typed a letter a frame, the line before as it would be
   * typed), 2 clean once the line before is typed a little sooner, 3 its first word in chunks or at once, 1000 forced.
   * Typing a line on the row below costs 1, so a page fills before the song is pushed.
   */
  const costAt = (i: number) => {
    if (i === 0) return 0;
    const before = solo(i - 1);
    const next = solo(i);
    if (before.page.whole + WHOLE + frame <= next.latestBegin + 1e-9) return 0;
    const sooner = (target: number) =>
      before.page.kind !== 'type'
        ? before.page.whole
        : Math.min(before.page.whole, typeTimes(before.page.words.map(w => ({ n: w.letters.length, start: w.start })), Math.max(0, afterOther(sung[i - 1].line)), o.speed, frame, target - WHOLE - frame).finish);
    if (sooner(next.latestBegin) + WHOLE + frame <= next.latestBegin + 1e-9) return 2;
    return sooner(next.latestWhole) + WHOLE + frame <= next.latestWhole + 1e-9 ? 3 : 1000;
  };
  // a stack needs a clean start: one that would not have it is typed instead
  for (let i = 1; i < sung.length; i++) if (punches[i] && costAt(i) > 2) punches[i] = null;
  const mustBreak = (i: number) => i === 0 || !!punches[i] || !!punches[i - 1] || others.some(x => x > sung[i - 1].line.start + 1e-6 && x < sung[i].line.start + 1e-6);
  const fitsCache = new Map<string, boolean>();
  const fits = (j: number, i: number) => {
    const key = `${j}:${i}`;
    if (!fitsCache.has(key)) fitsCache.set(key, i - j === 1 || !!fitTyped(sung.slice(j, i), c, true));
    return fitsCache.get(key)!;
  };
  // the fewest forced cuts, then the fewest lines typed under another (a line replacing the one before is the look)
  const best = new Array<number>(sung.length + 1).fill(Infinity);
  const from = new Array<number>(sung.length + 1).fill(0);
  best[0] = 0;
  for (let i = 1; i <= sung.length; i++)
    for (let j = i - 1; j >= Math.max(0, i - o.stack); j--) {
      if (j < i - 1 && (punches[j] || [...Array(i - j - 1)].some((_, k) => mustBreak(j + 1 + k)))) break;
      if (!fits(j, i)) break;
      const cost = best[j] + costAt(j) + (i - j - 1);
      if (cost < best[i]) {
        best[i] = cost;
        from[i] = j;
      }
    }
  const starts = new Set<number>();
  for (let i = sung.length; i > 0; i = from[i]) starts.add(from[i]);

  sung.forEach((s, i) => {
    const afterB = Math.max(0, afterOther(s.line));
    const punch = punches[i];
    if (!open) {
      open = openPage(i, Math.max(afterB, prevEnd), punch);
      return;
    }
    const op: Open = open;
    const t = punch ? asPunch[i]! : alone[i];
    if (starts.has(i) && op.page.kind === 'type' && op.page.whole + WHOLE + frame > t.latestBegin + 1e-9) pull(op, t);
    const cutFloor = op.page.whole + WHOLE + frame;
    const clean = cutFloor <= t.latestBegin + 1e-9;
    const honest = clean || cutFloor <= t.latestWhole + 1e-9;
    // a planned break that the page's real times would force joins instead, where it can
    const join = (!starts.has(i) || (!honest && !mustBreak(i))) && op.sung.length < o.stack;
    if (join && op.page.kind === 'type') {
      const joinLaid = fitTyped([...op.sung, s], c, true);
      if (joinLaid && Math.abs(joinLaid.size - op.page.size) < 1e-6) {
        // the line types on the row below; the lines on the page keep their places and times
        const ss = [...op.sung, s];
        const keep = op.page.words.map(w => w.times);
        const r = typePage(ss, joinLaid, op.page.arrive);
        const tail = typeTimes(
          r.words.slice(keep.length).map(w => ({ n: w.letters.length, start: w.start })),
          op.lastFinish + frame,
          o.speed,
          frame,
        );
        r.words.forEach((w, k) => (w.times = k < keep.length ? keep[k] : tail.times[k - keep.length]));
        op.page.words = r.words;
        op.page.letters = r.letters;
        op.page.whole = tail.finish;
        op.page.lines.push({ id: s.line.id, start: s.line.start, end: s.line.end });
        op.sung = ss;
        op.laid = joinLaid;
        op.lastFinish = tail.finish;
        op.lastEnd = Math.max(op.lastEnd, s.line.end, ...s.words.map(w => w.end));
        return;
      }
    }
    // replace: honestly (the old page whole WHOLE before the new line must start, kept while its last line is sung when
    // the new line allows) or, with no other way, cut as late as the new line allows (the old page's whole time gives
    // way, never the new line's lateness)
    const limit = honest
      ? Math.max(cutFloor, Math.min(Math.max(t.page.arrive, op.lastEnd), clean ? t.latestBegin : t.latestWhole))
      : Math.max(op.page.whole + frame, Math.min(cutFloor, t.latestWhole));
    op.page.forced = !honest;
    close(op, limit, honest ? Math.max(limit, clean ? t.latestBegin : t.latestWhole) : limit);
    pages.push(op.page);
    open = openPage(i, Math.max(afterB, op.page.exitEnd), punch);
  });
  if (open) {
    close(open, Infinity);
    pages.push((open as Open).page);
  }
  let typed = 0;
  for (const p of pages) if (p.kind === 'type') p.tint = typed++ % 3;
  const kept = pages.filter(p => p.exitEnd > p.arrive);
  const p0: StylePlan = { pages: kept, options: o, fps, region };
  return keyCapped(withBlinks(withoutCrowdedRetypes(p0)));
};

// ---- what is drawn at a moment

/** How many of a typed word's letters show at t (a backspace or a retype taking some away). */
export const shownOf = (p: Page, k: number, t: number): number => {
  const w = p.words[k];
  let n = 0;
  for (const x of w.times) if (x <= t + 1e-9) n++;
  if (p.retype && p.retype.word === k) {
    let gone = 0;
    for (const x of p.retype.del) if (x <= t + 1e-9) gone++;
    let back = 0;
    for (const x of p.retype.back) if (x <= t + 1e-9) back++;
    n = Math.max(0, n - gone + back);
  }
  if (p.exit === 'backspace' && t >= p.exitStart) {
    let gone = 0;
    for (const x of p.delTimes) if (x <= t + 1e-9) gone++;
    n = Math.min(n, Math.max(0, p.letters - gone - w.flat));
  }
  return n;
};

/** Whether the cursor shows at t: it is hidden between each pair of blinks. */
export const cursorOn = (p: Page, t: number): boolean => {
  let on = true;
  for (const b of p.blinks) if (b <= t + 1e-9) on = !on;
  return on;
};

export type WordDraw = { page: Page; word: PWord; k: number; shown: number; x: number; y: number; w: number; opacity: number; blur: number; dx: number };
export type CursorDraw = { page: Page; x: number; y: number; w: number; h: number; on: boolean };
/** A glitch exit: how far through (0 to 1), and the page's row offsets. */
export type Drawn = { words: WordDraw[]; cursors: CursorDraw[]; glitch: { page: Page; k: number }[] };

/** Whether a page shows at t. */
const live = (p: Page, t: number) => t >= p.arrive - 1e-9 && t < p.exitEnd - 1e-9;

/** What the style draws at song time t: the words (as much of each as is typed), the cursors, the glitches under way. */
export const drawAt = (plan: StylePlan, t: number): Drawn => {
  const out: Drawn = { words: [], cursors: [], glitch: [] };
  for (const p of plan.pages) {
    if (!live(p, t)) continue;
    if (p.kind === 'punch') {
      const fade = t >= p.exitStart ? clamp((t - p.exitStart) / Math.max(1e-6, p.exitEnd - p.exitStart)) : 0;
      p.words.forEach((w, k) => {
        if (t < w.from - 1e-9) return;
        const e = clamp((t - w.from) / Math.max(1e-6, w.sharp - w.from));
        const left = 1 - e;
        const side = k % 2 === 0 ? -1 : 1;
        const opacity = Math.min(1, 0.3 + 0.7 * e) * (1 - fade);
        if (opacity <= 0.002) return;
        out.words.push({
          page: p,
          word: w,
          k,
          shown: w.letters.length,
          x: w.x,
          y: w.y,
          w: w.adv[w.adv.length - 1] ?? 0,
          opacity,
          blur: (left * left * 0.35 + fade * 0.2) * w.size,
          dx: side * left * left * 0.25 * w.size,
        });
      });
      continue;
    }
    const g = p.exit === 'glitch' && t >= p.exitStart ? clamp((t - p.exitStart) / Math.max(1e-6, p.exitEnd - p.exitStart)) : 0;
    if (g > 0) out.glitch.push({ page: p, k: g });
    let last: WordDraw | null = null;
    p.words.forEach((w, k) => {
      const shown = shownOf(p, k, t);
      if (!shown) return;
      // the glitch shakes each row sideways a little, seeded, and fades it
      const dx = g > 0 ? ((hash(`${p.seed}:${Math.round(w.y)}:${Math.floor(t * 30)}`) % 1000) / 1000 - 0.5) * 0.3 * w.size * g : 0;
      const d: WordDraw = { page: p, word: w, k, shown, x: w.x, y: w.y, w: w.adv[shown - 1], opacity: 1 - g * g, blur: 0, dx };
      if (d.opacity > 0.002) out.words.push(d);
      last = d;
    });
    if (g > 0) continue;
    const shape = cursorShape(plan.options.cursor);
    const lw = last as WordDraw | null;
    const first = p.words[0];
    const x = lw ? lw.x + lw.w + CURSOR_GAP * p.size : first.x;
    const y = lw ? lw.y : first.y;
    out.cursors.push({ page: p, x, y: y + shape.top * p.size, w: shape.w * p.size, h: shape.h * p.size, on: cursorOn(p, t) });
  }
  return out;
};

/** A word reads at t: all its letters typed and shown, sharp, at full strength and at rest. */
export const readable = (d: WordDraw) => d.shown === d.word.letters.length && d.opacity >= 0.9 && d.blur <= 0.5 && Math.abs(d.dx) < 0.5;

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows (as much of it as is typed), around it
 * as it is laid out at that moment (a stack's sideways slide or a glitch's shake applied), before any blur or glow; []
 * when nothing shows. The cursor is not lyric text and has no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  drawAt(p, t).words.map(d => ({ x: d.x + d.dx, y: d.y, w: d.w, h: d.word.size, text: d.word.letters.slice(0, d.shown).join('') }));

// ---- the caps

/** A change of the look in a drawn frame. */
export type Change = { t: number; what: string[] };

/**
 * Every change of the look, read from the drawn frames at the plan's fps: a page arriving (its cursor and first letter;
 * the old page going in the same pass is part of it), a page starting to go (a backspace, glitch or fade, or a cut) with
 * nothing arriving within 0.3 s, the cursor going off or on, a retype starting to take its word away. The letters typed
 * into a page are its build (the unit building, as line-build's words are), not changes; a stack's words coming out of
 * their blur likewise; changes in one frame are one.
 */
export const changesOf = (p: StylePlan, fps = p.fps): Change[] => {
  if (!p.pages.length) return [];
  const from = Math.max(0, Math.floor(Math.min(...p.pages.map(x => x.arrive)) * fps));
  const to = Math.ceil(Math.max(...p.pages.map(x => x.exitEnd)) * fps) + 1;
  type F = { t: number; live: Set<Page>; going: Set<Page>; cursor: Map<Page, boolean>; deleting: Set<Page> };
  const frames: F[] = [];
  let first = 0;
  const pages = [...p.pages].sort((a, b) => a.arrive - b.arrive);
  for (let f = from; f <= to; f++) {
    const t = f / fps;
    while (first < pages.length && pages[first].exitEnd < t - 3) first++;
    const fr: F = { t, live: new Set(), going: new Set(), cursor: new Map(), deleting: new Set() };
    for (let j = first; j < pages.length && pages[j].arrive <= t + 1e-9; j++) {
      const x = pages[j];
      if (!live(x, t)) continue;
      fr.live.add(x);
      if (t >= x.exitStart - 1e-9) fr.going.add(x);
      if (x.kind === 'type' && !fr.going.has(x)) fr.cursor.set(x, cursorOn(x, t));
      if (x.retype && t >= x.retype.del[0] - 1e-9 && t < x.retype.back[0] - 1e-9) fr.deleting.add(x);
    }
    frames.push(fr);
  }
  const arrivals = frames.filter((fr, i) => i > 0 && [...fr.live].some(x => !frames[i - 1].live.has(x))).map(fr => fr.t);
  const out: Change[] = [];
  frames.forEach((fr, i) => {
    if (i === 0) {
      if (fr.live.size) out.push({ t: fr.t, what: ['arrive'] });
      return;
    }
    const b = frames[i - 1];
    const what: string[] = [];
    if ([...fr.live].some(x => !b.live.has(x))) what.push('arrive');
    const goes = [...fr.going].some(x => !b.going.has(x)) || [...b.live].some(x => !fr.live.has(x) && !b.going.has(x));
    if (goes && !arrivals.some(a => Math.abs(a - fr.t) <= 0.3 + 1e-9)) what.push('go');
    for (const [x, on] of fr.cursor) if (b.cursor.has(x) && b.cursor.get(x) !== on) what.push(on ? 'cursor on' : 'cursor off');
    if ([...fr.deleting].some(x => !b.deleting.has(x))) what.push('retype');
    if (what.length) out.push({ t: fr.t, what });
  });
  return out;
};

/** The most changes in any one second. */
export const mostInASecond = (changes: { t: number }[]): number => {
  let most = 0;
  for (let a = 0, b = 0; a < changes.length; a++) {
    while (b < changes.length && changes[b].t < changes[a].t + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

/** A retype whose taking-away would make the look change more than CAP times in a second is left out. */
const withoutCrowdedRetypes = (p: StylePlan): StylePlan => {
  for (let pass = 0; pass < 50; pass++) {
    const ch = changesOf(p);
    let drop: Page | null = null;
    for (let a = 0, b = 0; a < ch.length && !drop; a++) {
      while (b < ch.length && ch[b].t < ch[a].t + 1 - 1e-9) b++;
      if (b - a > CAP) {
        const r = ch.slice(a, b).find(x => x.what.includes('retype'));
        if (r) drop = p.pages.find(x => x.retype && Math.abs(Math.ceil(x.retype.del[0] * p.fps - 1e-9) / p.fps - r.t) < 1e-6) ?? null;
      }
    }
    if (!drop) return p;
    drop.retype = null;
  }
  return p;
};

/**
 * The cursor's blinks: off BLINK, on BLINK, from BLINK_DELAY after the last letter is typed (or retyped) until the page
 * starts to go; a blink (its off and on) is kept only where the look still changes at most CAP times in every second.
 */
const withBlinks = (p: StylePlan): StylePlan => {
  const fps = p.fps;
  const base = changesOf(p).map(c => Math.round(c.t * fps));
  const events = [...base].sort((a, b) => a - b);
  const fits = (fs: number[]) => {
    const all = [...events, ...fs].sort((a, b) => a - b);
    for (const f of fs) {
      // every one-second window that holds f
      for (const s of all) {
        if (s > f || s <= f - fps) continue;
        let n = 0;
        for (const x of all) if (x >= s && x < s + fps) n++;
        if (n > CAP) return false;
      }
    }
    return true;
  };
  for (const page of p.pages) {
    if (page.kind !== 'type') continue;
    const typed = Math.max(page.whole, page.retype ? page.retype.back[page.retype.back.length - 1] : -Infinity);
    const quietFrom = typed + BLINK_DELAY;
    const pre = page.retype ? page.retype.del[0] : Infinity;
    const last = page.exitStart - 0.05;
    for (let a = quietFrom; a + BLINK <= last + 1e-9; a += 2 * BLINK) {
      // no blink across a retype (it types)
      if (page.retype && a < page.retype.back[page.retype.back.length - 1] + BLINK_DELAY && a + 2 * BLINK > pre - 0.3) continue;
      const fa = Math.ceil(a * fps - 1e-9);
      // a last blink with no room to come back on leaves the cursor off until the page goes
      const pair = a + 2 * BLINK <= last + 1e-9;
      const fs = pair ? [fa, Math.ceil((a + BLINK) * fps - 1e-9)] : [fa];
      if (!fits(fs)) continue;
      events.push(...fs);
      events.sort((x, y) => x - y);
      page.blinks.push(...fs.map(f => f / fps));
    }
  }
  return p;
};

/** The first drawn frame a stack's word shows in at fps. */
const firstFrame = (t: number, fps: number) => Math.ceil(t * fps - 1e-9);

/**
 * The key colour: a stack's marked words take it, kept to KEY_CAP arrivals in any second, read on drawn frames (in the
 * order they first show, each keeping it only while fewer than KEY_CAP did in the second before); the rest stay plain.
 */
export const keyCapped = (p: StylePlan): StylePlan => {
  const marked = p.pages.flatMap(page => (page.kind === 'punch' ? page.words.filter(w => w.hero) : [])).map(w => ({ w, f: firstFrame(w.from, p.fps) }));
  marked.sort((a, b) => a.f - b.f);
  const kept: number[] = [];
  for (const m of marked) {
    while (kept.length && kept[0] <= m.f - p.fps) kept.shift();
    m.w.key = kept.length < KEY_CAP;
    if (m.w.key) kept.push(m.f);
  }
  return p;
};
