// neon-sign's plan: a lyric line at a time is a neon sign in the middle of the region. Its unlit tubes are there from
// its start as a faint outline of glass; each word lights as it is sung, whole, with a short buzz as it catches (or
// its letters blink on in a seeded order, like a faulty sign; or a tube traces along the word, or it brightens), so
// the sign fills in reading order as the line is sung. Then it holds, buzzing now and then, and blinks off before the
// next line. Pure, with no JSX, so it is tested in node with a stand-in
// measure; index.tsx only draws it for the current frame.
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
/** Lines whose words are this far apart or more never share a sign. */
export const NEVER_JOIN = 0.5;
/** A word starts to light at most this long before it is sung. */
export const LEAD = 0.1;
/** Every letter of a word is lit at most this long after the word is sung. */
export const LIGHT_BY = 0.2;
/** A word's own lighting (its buzz as it catches, or its letters' blink-on) takes at most this long. */
const WORD_ENTER = 0.17;
/** A word that lights whole dips to this as it catches: dim, never dark (the sign is never all dark once it has begun). */
export const CATCH_LEVEL = 0.4;
/** A sign may stay this long into the next line's time (the next sign then comes late by as much, never more than 0.2 s). */
const EXTEND = 0.2 - 1 / 30;
/** A sign ends this long (and a frame) before the next line of another part of the score. */
export const PART_MARGIN = 0.2;
/** The longest blink-off. */
export const EXIT_TIME = 0.2;
/** No buzz before a sign has been whole this long, none longer than BUZZ_FRAMES, at most 3 a second. */
export const BUZZ_CALM = 0.25;
export const BUZZ_FRAMES = 2;
/** A sign whole for this long or more buzzes at least once (when the flicker option is above 0). */
export const BUZZ_FROM = 0.5;
/** A buzz dims a letter or a word to this (a very faulty sign, flicker 0.7 or more, takes one letter right off). */
export const BUZZ_LEVEL = 0.5;
/** The least time a buzz has to itself: buzzes in the middle fifth of slots this long are more than 1/3 s apart. */
const BUZZ_SLOT = 0.45;
/** A pulse dims the whole sign's glow to this, at most 3 changes a second. */
export const PULSE_LEVEL = 0.45;
const PULSE_PERIOD = 0.8;
const PULSE_DIM = 0.3;
/** At most this many changes of colour, or dark frames of the whole sign starting, in any second. */
export const MAX_A_SECOND = 3;
export const MAX_DARK_A_SECOND = 2;
/** A sign takes at most this many lines and this many words; a line of more words splits. */
const MAX_LINES = 4;
const MAX_WORDS = 12;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.8;
/** Rows sit this many sizes apart. */
const PITCH = 1.12;
/** The glow reaches about this many sizes past a letter: kept inside the region. */
export const GLOW_PAD = 0.4;
/** The reflection: its gap under the sign and its height, in sizes of the type. */
const REFLECT_GAP = 0.12;
const REFLECT_H = 0.75;
/** Neighbouring signs differ in size by at most this factor (a line of one short word may be bigger). */
export const SIZE_STEP = 1.25;
/** A word this short, alone on its line, may be bigger than its neighbours. */
const SHORT_WORD = 6;
/** How fast a drifting sign moves at most, in sizes a second. */
const DRIFT_SPEED = 0.3;
/** How far a drifting sign travels through its hold at most, in sizes. */
const DRIFT = 0.35;

const FACES: Face[] = ['tube', 'outline'];
const ENTERS: Enter[] = ['word', 'blink', 'trace', 'dim'];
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

/** A sung word, whether it is marked, and its line. */
export type Word = { text: string; start: number; end: number; hero: boolean; lineId: string; lineStart: number; lineEnd: number };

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

/** A line's sung words, in time order: its word times, or its text spread evenly over its time. */
const wordsOfLine = (line: LyricLine): Word[] => {
  const timed = (line.words ?? []).filter(w => w.text.trim());
  const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
  const marks = marksOf(line, texts);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  return texts
    .map((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = Math.max(start, timed.length ? timed[i].end : line.start + (i + 1) * step);
      return { text, start, end, hero: marks[i], lineId: line.id, lineStart: Math.max(0, line.start), lineEnd: Math.max(line.end, end) };
    })
    .map((w, i) => ({ w, i }))
    .sort((a, b) => a.w.start - b.w.start || a.i - b.i)
    .map(x => x.w);
};

/** A word of a sign as laid out: its text, its row, where it starts in its row's text, its box. */
export type PlacedWord = { text: string; row: number; at: number; x: number; y: number; w: number; hero: boolean };
/** A letter (a character that is not a space): its row, its place in the row's text, its word. */
export type Letter = {
  row: number;
  at: number;
  word: number;
  /** Where its middle is along its word, 0 to 1, for a trace. */
  pos: number;
  /** The frame of its word's entrance it lights on, and the frame it drops out once (-1 none). */
  on: number;
  blink: number;
  /** The frame of the exit it goes off on, and the frame it relights once (-1 none). */
  off: number;
  relight: number;
  accent: boolean;
};
/** When a word lights: from `from` over `frames` frames (it is whole from `from + frames / fps`). */
export type Lighting = { from: number; frames: number };
/** A buzz while the sign holds: a letter (or a whole word) dims from `t` for `frames` frames to `level`. */
export type Buzz = { letter: number; word: number; t: number; frames: number; level: number };
/** A spark running along a word's baseline: from `t` for `frames` frames, from `x0` along the word (0 to 1) toward `dir`. */
export type Spark = { word: number; t: number; frames: number; x0: number; dir: 1 | -1; seed: number };
export type Row = { text: string; x: number; y: number; w: number };
export type Sign = {
  id: string;
  words: Word[];
  from: number;
  to: number;
  /** When every letter is lit (the last word's entrance done), and when the exit starts (its length `to - exitFrom`). */
  litBy: number;
  exitFrom: number;
  /** Whether the exit ends on a dark frame (only while dark frames start at most MAX_DARK_A_SECOND times a second). */
  dark: boolean;
  lighting: Lighting[];
  rows: Row[];
  size: number;
  placed: PlacedWord[];
  letters: Letter[];
  buzzes: Buzz[];
  sparks: Spark[];
  /** The tube colour's place in the palette (0 unless the tube cycles). */
  hue: number;
  /** Whether its accented letters take the second colour (marked accents give way when they would change too often). */
  accented: boolean;
  /** The reflection's top, in frame pixels. */
  mirror: number;
  /** How far the sign drifts from its place through the hold, px (negative to the left). */
  drift: number;
};
export type StylePlan = { signs: Sign[]; o: Options; fps: number; edge: number };

/** A run of words that starts as one sign: a line, or a piece of a long one. */
type Unit = { words: Word[]; lines: number };

/** A line's words cut in two at a comma near the middle, else at the middle. */
const halves = (words: Word[]): [Word[], Word[]] => {
  const mid = words.length / 2;
  let cut = Math.round(mid);
  let best = Infinity;
  words.forEach((w, i) => {
    if (i + 1 >= words.length || !/[,;:.!?]$/.test(w.text)) return;
    const d = Math.abs(i + 1 - mid);
    if (d < best && d <= words.length / 4 + 0.5) {
      best = d;
      cut = i + 1;
    }
  });
  cut = clamp(cut, 1, words.length - 1);
  return [words.slice(0, cut), words.slice(cut)];
};

/** Every way to cut `texts` into `count` rows, keeping the one whose widest row is narrowest. */
const split = (texts: string[], count: number, unit: (s: string) => number): string[] => {
  if (count <= 1) return [texts.join(' ')];
  if (count >= texts.length) return texts.slice();
  let best: string[] = [texts.join(' ')];
  let bestWidest = Infinity;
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

/** Whether adding `add` keeps every second at `most` times or fewer. */
const fitsCap = (times: number[], add: number[], most: number) => {
  const all = [...times, ...add];
  return add.every(t => all.filter(u => u >= t - 1 + 1e-9 && u <= t + 1e-9).length <= most);
};

/** Which letters of a word take the accent: its end (the last third of its letters), one seeded letter, or all of it. */
const accentOf = (text: string, part: AccentPart, r: () => number): boolean[] => {
  const chars = [...text];
  const idx = chars.map((_, i) => i).filter(i => /[\p{L}\p{N}]/u.test(chars[i]));
  if (part === 'word' || !idx.length) return chars.map(ch => !/\s/.test(ch));
  if (part === 'letter') {
    const pick = idx[Math.floor(r() * idx.length)];
    return chars.map((_, i) => i === pick);
  }
  const count = Math.max(1, Math.ceil(idx.length / 3));
  const from = idx[idx.length - count];
  return chars.map((ch, i) => i >= from && !/\s/.test(ch));
};

/** A seeded shuffle of 0..n-1. */
const shuffled = (n: number, r: () => number) => {
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * The plan. Each lyric line is a sign (a line too long for its rows at the small-word floor, or of more than 12 words,
 * is cut in two at a comma or its middle). A sign starts as its first word starts to light (LEAD before it is sung, or
 * as the sign before it ends); each word lights as it is sung, every letter by LIGHT_BY after. A sign ends at the next
 * sign, or after its hold; it may stay up to EXTEND into the next line's time to be whole for WHOLE, and where even
 * that is too short it takes the next line as another row (never across NEVER_JOIN, at most MAX_LINES lines). Every
 * sign is bounded by the next line of the whole song (`manifest.lyrics`, every part of a score), the song's end and
 * AFTER_LINE after its line. One size a sign; neighbours differ by at most SIZE_STEP. An option of the wrong kind falls
 * back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const short = Math.min(region.width, region.height);
  const most = o.size * short;
  const floor = 0.045 * short;
  const show = (s: string) => (o.caps ? s.toUpperCase() : s);
  const unitW = (s: string) => measure(s, 100) / 100;
  const tall = (rows: number) => 1 + (rows - 1) * PITCH + 2 * GLOW_PAD + (o.reflection ? REFLECT_GAP + REFLECT_H : 0);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  // the lines of the song's other parts (a score's other styles): a sign ends before the next of them starts
  const mine = new Set(lines.map(l => l.id));
  const sung = (manifest.lyrics ?? []).filter(l => l.text?.trim());
  const otherStarts = sung.filter(l => !mine.has(l.id)).map(l => l.start);
  /**
   * When the song's line just before this one is another part's, the latest its sign may have to stay (its last word
   * lit by LIGHT_BY after it is sung, then whole for WHOLE and a frame): this part's sign starts no sooner, within the
   * lateness latitude of its own first word.
   */
  const afterOther = (first: Word): number => {
    const before = sung.filter(l => l.start < first.lineStart - 1e-6).reduce<LyricLine | null>((a, l) => (!a || l.start > a.start ? l : a), null);
    if (!before || mine.has(before.id)) return 0;
    const last = before.words?.length ? Math.max(...before.words.map(w => w.start)) : before.start;
    return Math.min(last + LIGHT_BY + WHOLE + frame, first.start + LIGHT_BY - frame);
  };

  /** The rows of a sign of these lines' words, and their size: each line one row, or two when that is clearly bigger. */
  const layout = (groups: Word[][]): { rows: string[]; size: number } => {
    const fit = (rows: string[]) => Math.max(0, Math.min(most, inner.w / (Math.max(...rows.map(unitW)) + 2 * GLOW_PAD + (o.drift ? 2 * DRIFT : 0)), inner.h / tall(rows.length)));
    const one = groups.map(g => g.map(w => show(w.text)).join(' '));
    const two = groups.flatMap(g => split(g.map(w => show(w.text)), Math.min(2, g.length), unitW));
    const a = fit(one);
    const b = fit(two);
    return b > a * 1.2 && (a < 0.6 * most || a < floor) ? { rows: two, size: b } : { rows: one, size: a };
  };

  // the units: lines, a long one cut in two (again, while a piece is still too long)
  const units: Unit[] = [];
  const cut = (words: Word[]) => {
    if (words.length >= 2 && (words.length > MAX_WORDS || layout([words]).size < floor)) {
      const [a, b] = halves(words);
      cut(a);
      cut(b);
    } else units.push({ words, lines: 1 });
  };
  for (const line of [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start)) {
    const ws = wordsOfLine(line);
    if (ws.length) cut(ws);
  }

  /** A word's lighting when its sign starts at `from`: LEAD before it is sung, never before the sign, lit by LIGHT_BY after. */
  const lightOf = (w: Word, from: number): Lighting => {
    const start = Math.max(from, w.start - LEAD);
    const room = Math.floor((w.start + LIGHT_BY - start) * fps + 1e-6);
    return { from: start, frames: Math.max(1, Math.min(Math.round(WORD_ENTER * fps), room)) };
  };
  const litByOf = (ws: Word[], from: number) => Math.max(...ws.map(w => ((l: Lighting) => l.from + l.frames * frame)(lightOf(w, from))));
  /** The latest a sign of these words may stay: its hold (and reading time), its lines' ends, the song and the next line of the song. */
  const holdOf = (ws: Word[], from: number) => {
    const last = ws.reduce((a, w) => (w.end > a.end ? w : a), ws[0]);
    const lit = litByOf(ws, from);
    const lastLine = Math.max(...ws.map(w => w.lineStart));
    const next = Math.min(...otherStarts.filter(start => start > lastLine + 1e-6));
    // another part's next line: its first sign may start up to the lateness latitude before its first word, so this one
    // ends that much (and a frame) before it, but never before its own last word has been whole for WHOLE
    const bound = Math.max(next - PART_MARGIN - frame, lit + WHOLE + frame);
    return Math.min(Math.max(last.end + o.hold, lit + 0.3 + 0.12 * ws.length) + EXIT_TIME, Math.max(...ws.map(w => w.lineEnd)) + AFTER_LINE, songEnd, bound);
  };

  // the timing, sign by sign: merge a unit with the next while it cannot be whole for WHOLE
  type Timed = { words: Word[]; lines: number; from: number; to: number };
  const timed: Timed[] = [];
  let prevTo = -Infinity;
  for (let i = 0; i < units.length; ) {
    let words = units[i].words.slice();
    let count = units[i].lines;
    let j = i + 1;
    const from = Math.max(words[0].start - LEAD, prevTo, 0, afterOther(words[0]));
    const endOf = (ws: Word[], k: number) => {
      const hold = holdOf(ws, from);
      return k < units.length ? Math.min(hold, units[k].words[0].start + EXTEND) : hold;
    };
    const wholeOf = (ws: Word[], k: number) => {
      const end = endOf(ws, k);
      // the exit needs a frame at least when the next sign follows straight on
      return end - litByOf(ws, from) - frame;
    };
    while (
      j < units.length &&
      wholeOf(words, j) < WHOLE &&
      count < MAX_LINES &&
      units[j].words[0].start - words[words.length - 1].start < NEVER_JOIN &&
      layout(groupsOf([...words, ...units[j].words])).size >= floor
    ) {
      words = [...words, ...units[j].words];
      count += units[j].lines;
      j++;
    }
    // where the next sign starts: as its first word starts to light, or after the ones sung with this one
    const nextStart = j < units.length ? Math.max(units[j].words[0].start - LEAD, from) : Infinity;
    let to = Math.min(holdOf(words, from), Math.max(nextStart, Math.min(endOf(words, j), j < units.length ? units[j].words[0].start + EXTEND : Infinity)));
    // stay only as far into the next line as being whole needs
    if (j < units.length) to = Math.min(to, Math.max(nextStart, litByOf(words, from) + WHOLE + frame + EXIT_TIME));
    if (to > from + 1e-9) {
      timed.push({ words, lines: count, from, to });
      prevTo = to;
    }
    i = j;
  }

  // sizes: each sign's own fit, then neighbours brought within SIZE_STEP of each other (only ever smaller)
  const layouts = timed.map(s => layout(groupsOf(s.words)));
  const free = timed.map(s => s.words.length === 1 && [...s.words[0].text].length <= SHORT_WORD);
  const sizes = layouts.map(l => l.size);
  for (let pass = 0; pass < 4; pass++)
    for (let k = 0; k < sizes.length; k++) {
      if (free[k]) continue;
      for (const n of [k - 1, k + 1])
        if (n >= 0 && n < sizes.length && !free[n] && timed[Math.max(k, n)].from - timed[Math.min(k, n)].to < 2) sizes[k] = Math.min(sizes[k], sizes[n] * SIZE_STEP);
    }

  const colourTimes: number[] = [];
  const darkTimes: number[] = [];
  let hue = 0;
  let lastHue = -Infinity;
  const signs = timed.map((s, k): Sign => {
    const r = rng(hash(`${o.seed}|${s.words.map(w => w.text).join(' ')}|${k}`));
    const size = sizes[k];
    const rowsText = layouts[k].rows;
    const fullH = size * (tall(rowsText.length) - 2 * GLOW_PAD);
    const top = inner.y + (inner.h - fullH) / 2;
    const rows: Row[] = rowsText.map((text, i) => {
      const w = measure(text, size);
      return { text, x: inner.x + (inner.w - w) / 2, y: top + i * size * PITCH, w };
    });
    // each word's place in its row, and its letters
    const placed: PlacedWord[] = [];
    const letters: Letter[] = [];
    let wi = 0;
    rows.forEach((row, ri) => {
      let at = 0;
      for (const text of row.text.split(' ')) {
        const word = s.words[wi];
        const x = row.x + measure(row.text.slice(0, at), size);
        const w = measure(text, size);
        placed.push({ text, row: ri, at, x, y: row.y, w, hero: word?.hero ?? false });
        const accents = o.accent.on === 'every' || (o.accent.on === 'marked' && word?.hero) ? accentOf(text, o.accent.part, r) : [...text].map(() => false);
        [...text].forEach((ch, ci) => {
          if (/\s/.test(ch)) return;
          const cx = measure(text.slice(0, ci), size) + measure(ch, size) / 2;
          letters.push({ row: ri, at: at + ci, word: wi, pos: w > 0 ? cx / w : 0, on: 0, blink: -1, off: 0, relight: -1, accent: accents[ci] });
        });
        at += [...text].length + 1;
        wi++;
      }
    });
    // each word's entrance: its letters light in a seeded order over its frames; some drop out once, but never the
    // sign's very first letter (so the sign is never all dark once it has begun)
    const lighting = s.words.map(w => lightOf(w, s.from));
    s.words.forEach((_, w) => {
      const own = letters.map((l, i) => (l.word === w ? i : -1)).filter(i => i >= 0);
      const n = lighting[w].frames;
      shuffled(own.length, r).forEach((rank, idx) => {
        const L = letters[own[idx]];
        L.on = own.length > 1 ? Math.floor((rank * Math.max(0, n - 1)) / own.length) : 0;
        // some letters drop out once, never the sign's very first (so the sign is never all dark once it has begun)
        if (!(w === 0 && rank === 0) && L.on + 1 < n - 1 && r() < 0.45) L.blink = L.on + 1 + Math.floor(r() * (n - 2 - L.on));
      });
    });
    const litBy = Math.max(...lighting.map(l => l.from + l.frames * frame));
    // the exit: as long as it can be without cutting the sign's WHOLE; it ends dark only within the dark cap
    const room = s.to - litBy - WHOLE;
    let nX = Math.max(0, Math.min(Math.round(EXIT_TIME * fps), Math.floor(room * fps + 1e-6)));
    const next = timed[k + 1];
    const straightOn = !!next && next.from - s.to < 1e-6;
    // when an exit of n frames goes all dark: at once when short, when a dim reaches nothing, when the last letter goes off
    const darkFrom = (n: number) =>
      s.to - n * frame + (n < 3 ? 0 : o.exit === 'dim' ? (n - 2) * frame : Math.min(Math.floor(((letters.length - 1) * (n - 1)) / letters.length), n - 1) * frame);
    let dark = nX >= 1 && fitsCap(darkTimes, [darkFrom(nX)], MAX_DARK_A_SECOND);
    if (!next || !straightOn) {
      // nothing follows at once: the sign goes off whatever the cap (the gap is dark anyway)
      nX = Math.max(1, nX);
      dark = true;
    }
    if (!dark) nX = 0;
    const exitFrom = s.to - nX * frame;
    shuffled(letters.length, r).forEach((rank, li) => {
      letters[li].off = nX >= 3 ? Math.floor((rank * (nX - 1)) / letters.length) : 0;
    });
    // a letter relights once only while another is still lit (the sign goes dark once, never twice)
    const allOff = Math.max(0, ...letters.map(L => L.off));
    for (const L of letters) if (nX >= 3 && L.off + 1 < allOff && r() < 0.35) L.relight = L.off + 1;
    if (dark) darkTimes.push(darkFrom(nX));
    const buzzes: Buzz[] = [];
    // sparks while it holds, along the words' baselines
    const sparks: Spark[] = [];
    if (o.crackle && placed.length) {
      let t = litBy + r() * 0.15;
      while (t < exitFrom - 4 * frame) {
        sparks.push({ word: Math.floor(r() * placed.length), t, frames: 3 + Math.floor(r() * 3), x0: r(), dir: r() < 0.5 ? 1 : -1, seed: Math.floor(r() * 1e9) });
        t += 0.12 + r() * 0.3;
      }
    }
    // colours: a marked accent and a cycling tube change colour at most MAX_A_SECOND times a second
    const marked = o.accent.on === 'marked' && letters.some(l => l.accent);
    const accented = o.accent.on === 'every' || (marked && fitsCap(colourTimes, [s.from, s.to], MAX_A_SECOND));
    if (marked && accented) colourTimes.push(s.from, s.to);
    if (o.tube.cycle && k > 0 && s.from - lastHue >= 1 / MAX_A_SECOND) {
      hue++;
      lastHue = s.from;
    }
    const mirror = rows[rows.length - 1].y + size + REFLECT_GAP * size;
    const x0 = Math.min(...rows.map(row => row.x));
    const x1 = Math.max(...rows.map(row => row.x + row.w));
    // the drift: from the sign's place one way through the hold, at most DRIFT_SPEED of its size a second
    const way = r() < 0.5 ? -1 : 1;
    const side = way < 0 ? x0 - inner.x - GLOW_PAD * size : inner.x + inner.w - x1 - GLOW_PAD * size;
    const drift = o.drift ? way * Math.max(0, Math.min(DRIFT * size, side, DRIFT_SPEED * size * Math.max(0, exitFrom - litBy))) : 0;
    return { id: `${s.words[0].lineId}-${k}`, words: s.words, from: s.from, to: s.to, litBy, exitFrom, dark, lighting, rows, size, placed, letters, buzzes, sparks, hue, accented, mirror, drift };
  });
  const p: StylePlan = { signs, o, fps, edge };
  // the buzz, keyed to what is drawn: a sign drawn whole (every letter lit, from the frame its last letter is lit and
  // stays lit to its exit's first frame) for BUZZ_FROM or more buzzes at least once, never in its first BUZZ_CALM
  // whole; a letter (or a word) dips for a frame or two, at most 3 a second
  const steady: StylePlan = { ...p, o: { ...o, pulse: false } };
  signs.forEach((s, k) => {
    const wholeFrom = wholeFromOf(steady, s);
    const calmFrom = wholeFrom + BUZZ_CALM;
    const holdTo = s.exitFrom - BUZZ_FRAMES * frame;
    if (!(o.flicker > 0 && s.letters.length && holdTo > calmFrom + 1e-9)) return;
    const r = rng(hash(`${o.seed}|buzz|${s.words.map(w => w.text).join(' ')}|${k}`));
    const span = holdTo - calmFrom;
    const want = Math.max(s.exitFrom - wholeFrom >= BUZZ_FROM - 1e-6 ? 1 : 0, Math.round(span * 2.2 * o.flicker));
    // each buzz near the middle of its own slot of BUZZ_SLOT or more: never more than MAX_A_SECOND in any second
    const count = Math.min(want, Math.max(1, Math.floor(span / BUZZ_SLOT)));
    const gap = span / Math.max(1, count);
    for (let b = 0; b < count; b++) {
      // half a frame before a frame of the grid, so a buzz of n frames dims exactly n frames
      const t = (Math.ceil((calmFrom + gap * (b + 0.4 + 0.2 * r())) * fps - 1e-6) + 0.5) / fps;
      if (t + BUZZ_FRAMES * frame > s.exitFrom + 1e-9) continue;
      const letter = Math.floor(r() * s.letters.length);
      const wordWide = r() < 0.3;
      // a faulty sign drops a letter out altogether, but never the only letter of a sign (never the whole sign dark)
      const out = o.flicker >= 0.7 && !wordWide && s.letters.length > 1;
      s.buzzes.push({ letter, word: wordWide ? s.letters[letter].word : -1, t, frames: r() < 0.5 ? 1 : BUZZ_FRAMES, level: out ? 0 : BUZZ_LEVEL });
    }
  });
  return p;
};

/** The first frame of the song's grid from which a sign stays whole (every letter at 0.9 or more) up to its exit. */
const wholeFromOf = (p: StylePlan, s: Sign): number => {
  const end = Math.ceil(s.exitFrom * p.fps - 1e-6);
  let first = end;
  for (let f = end - 1; f >= Math.floor(s.from * p.fps); f--) {
    if (!wholeAt(p, s, f / p.fps)) break;
    first = f;
  }
  return first / p.fps;
};

/** The words of a sign grouped by line (each line is a row, or two). */
function groupsOf(words: Word[]): Word[][] {
  const out: Word[][] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (last && last[0].lineId === w.lineId) last.push(w);
    else out.push([w]);
  }
  return out;
}

/** The sign that shows at song time t (one at a time: each is cut by the next), or none. */
export const signAt = (p: StylePlan, t: number): Sign | undefined => p.signs.find(s => t >= s.from && t < s.to);

/** The frame of a clock that starts at `from`, at t. */
const frameOf = (p: StylePlan, from: number, t: number) => Math.floor((t - from) * p.fps + 1e-6);

/** Where a trace's bright head is at t: the word it is lighting and how far along it (0 to 1); null when none is. */
export const headAt = (p: StylePlan, s: Sign, t: number): { word: number; k: number } | null => {
  if (p.o.enter !== 'trace' || t < s.from || t >= s.litBy) return null;
  for (let w = s.lighting.length - 1; w >= 0; w--) {
    const l = s.lighting[w];
    const end = l.from + l.frames / p.fps;
    if (t >= l.from && t < end && l.frames > 1) return { word: w, k: clamp((t - l.from) / (end - l.from)) };
  }
  return null;
};

/** How far through its hold the sign is at t, 0 to 1 (for the drift and the sweep). */
export const holdAt = (s: Sign, t: number): number => clamp((t - s.litBy) / Math.max(1e-6, s.exitFrom - s.litBy));

/** The pulse: the whole sign's strength while it holds, 1 or PULSE_LEVEL (at most 3 changes a second). */
export const pulseAt = (p: StylePlan, s: Sign, t: number): number => {
  if (!p.o.pulse || t < s.litBy + BUZZ_CALM || t >= s.exitFrom) return 1;
  const phase = (t - s.litBy - BUZZ_CALM) % PULSE_PERIOD;
  return phase >= PULSE_PERIOD - PULSE_DIM ? PULSE_LEVEL : 1;
};

/** The sideways drift of a sign at t, px. */
export const driftAt = (s: Sign, t: number): number => (s.drift ? s.drift * smooth(holdAt(s, t)) : 0);

/**
 * Whether a word that lights whole is in a dip of its catch at frame f of its `frames`: two short dips over an
 * entrance of five frames or more (about 0.15 s), one in the middle of a shorter one, none under three frames. The
 * first and the last frame are always lit.
 */
export const catchDip = (f: number, frames: number): boolean => {
  if (frames < 3 || f <= 0 || f >= frames - 1) return false;
  const k = (f + 0.5) / frames;
  return frames < 5 ? k >= 0.34 && k < 0.67 : (k >= 0.2 && k < 0.4) || (k >= 0.6 && k < 0.8);
};

/**
 * How lit a letter of a sign is at song time t: 1 lit, 0 dark (only its unlit tube shows), between while it dims or
 * buzzes. Its word's entrance lights the word whole, with a dip or two as it catches (or blinks its letters on in
 * their order, or a trace lights each one its head has passed, or they brighten together); the exit blinks them off
 * (or dims them); a short exit is a plain off, and an exit with no dark frame is a hard cut to the next sign.
 */
export const levelAt = (p: StylePlan, s: Sign, li: number, t: number): number => {
  if (t < s.from || t >= s.to) return 0;
  const L = s.letters[li];
  const o = p.o;
  if (t >= s.exitFrom - 1e-9) {
    const nX = Math.round((s.to - s.exitFrom) * p.fps);
    const g = frameOf(p, s.exitFrom, t);
    if (nX < 3 || g >= nX - 1) return 0;
    if (o.exit === 'dim') return 1 - smooth(clamp((g + 1) / (nX - 1)));
    return g < L.off || g === L.relight ? 1 : 0;
  }
  const l = s.lighting[L.word];
  if (t < l.from - 1e-9) return 0;
  const f = frameOf(p, l.from, t);
  if (f < l.frames) {
    if (o.enter === 'word') return catchDip(f, l.frames) ? CATCH_LEVEL : 1;
    if (o.enter === 'trace') return clamp((f + 1) / l.frames) >= L.pos ? 1 : 0;
    if (o.enter === 'dim') return Math.max(0.2, smooth((f + 1) / (l.frames + 1)));
    return f >= L.on && f !== L.blink ? 1 : 0;
  }
  let level = pulseAt(p, s, t);
  for (const b of s.buzzes) if ((b.letter === li || b.word === L.word) && t >= b.t && t < b.t + b.frames / p.fps) level = Math.min(level, b.level);
  return level;
};

/** Whether a sign is whole at t: every letter lit at 0.9 or more (it has no move, turn or blur, except a drift). */
export const wholeAt = (p: StylePlan, s: Sign, t: number): boolean => s.letters.every((_, i) => levelAt(p, s, i, t) >= 0.9);

/** Whether a sign is fully dark at t: no letter lit (its unlit tubes alone, or nothing). */
export const darkAt = (p: StylePlan, t: number): boolean => {
  const s = signAt(p, t);
  return !s || s.letters.every((_, i) => levelAt(p, s, i, t) <= 0.001);
};

/** The sparks of a sign at t, each with how far it has run (0 to 1). */
export const sparksAt = (p: StylePlan, s: Sign, t: number): { spark: Spark; k: number }[] =>
  s.sparks.filter(sp => t >= sp.t && t < sp.t + sp.frames / p.fps).map(spark => ({ spark, k: (t - spark.t) / (spark.frames / p.fps) }));

/** The shortest hold a sweep runs in, s (on a shorter one it would be a flash). */
export const SWEEP_FROM = 1;
/** Where the sweep's hot spot is along the sign's rows at t, 0 to 1 (one pass through the hold); null when none. */
export const sweepAt = (p: StylePlan, s: Sign, t: number): number | null => {
  if (!p.o.sweep || s.exitFrom - s.litBy < SWEEP_FROM || t < s.litBy || t >= s.exitFrom) return null;
  return holdAt(s, t);
};

/**
 * What the style draws at song time t, in frame pixels: a box a word of the sign with any letter lit (its drift
 * applied); [] when none is. The unlit tubes, the reflection, the trace's head, the sweep and the sparks are not lyric
 * text being shown and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const s = signAt(p, t);
  if (!s) return [];
  const dx = driftAt(s, t);
  return s.placed
    .filter((_, wi) => s.letters.some((l, li) => l.word === wi && levelAt(p, s, li, t) > 0))
    .map(w => ({ x: w.x + dx, y: w.y, w: w.w, h: s.size, text: w.text }));
};

/** The palette a cycling tube takes its colours from, and the neon defaults when neither the options nor the video give colours. */
export const PALETTE = ['#ff2fcf', '#2fd6ff', '#ffb41f', '#7cff4f', '#b06bff', '#ff3d4f'];
export const TUBE = '#ff2fcf';
export const ACCENT = '#2fd6ff';

export type { Manifest };
