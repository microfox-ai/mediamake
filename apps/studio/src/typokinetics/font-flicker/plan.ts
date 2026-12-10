// font-flicker's plan: which words share a screen, where each letter's slot is, when the unit comes, holds and goes,
// and which face, size and slant each letter is drawn in at every moment. Worked out once from the lines; pure, with
// no JSX, so it is tested in node with a stand-in measure. index.tsx only draws `poseAt` for the current frame.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FLICKS, RATES, SET_NAMES, SETS, type Face, type Options } from './options.ts';

/** A unit starts this long before its first word is sung, s. */
export const LEAD = 0.035;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole, s (rounded up to whole frames: `aimOf`). */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 4;
/** The longest entrance, s: letters appear one by one over its first half, and flick to their rest faces at its end. */
export const ENTER = 0.15;
/** An entrance shorter than this many frames has no flick: the letters appear in their rest faces. */
const FLICK_FRAMES = 3;
/** Letters dropping out take at most this long, s. */
export const OUT = 0.2;
/** The next unit may come this late after its usual start when the one before needs the time to stand whole, s. */
export const LATE = 0.06;
/** A line's last unit holds until the next line when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** A line's last unit, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No letter is drawn smaller than this share of the region's shorter side (a very long word aside). */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** Changes of the look in any one second, at most: the default and the slow rates, and `fast` (which flickers). */
export const CAP = 3;
export const FAST_CAP = 8;
/** No swap in the first this long of a unit's whole time (so the first comes on the next beat), nor in the last QUIET_END before it goes, s. */
const QUIET_START = 0.05;
const QUIET_END = 0.1;
/** A symbol stands in for its letter this long, s, and comes only after the word has been whole this long. */
export const SYMBOL_FOR = 0.4;
const SYMBOL_AFTER = 0.3;
/** At most this many key-colour changes in any second. */
export const KEY_CHANGES = 3;
/** A letter's own size and slant in letter mode: size from LOW to HIGH, slant up to SLANT degrees either way. */
export const SCALE = { low: 0.84, high: 1.1 };
export const SLANT = 8;
/** A face whose word is wider than this many times the set's middle width is drawn smaller, down to SHRINK. */
const WIDE = 1.25;
const SHRINK = 0.7;
/** Room round a unit's block, in sizes: for the letters' own size, slant and paper scraps. */
export const PAD = 0.16;
/** Space between letters' slots, between words, and rows' pitch, in sizes. */
const TRACK = 0.06;
const WORD_GAP = 0.36;
const PITCH = 1.2;
/** A paper scrap reaches this far past its letter at each side, in the letter's own size; it covers the letter's capitals' height. */
export const TILE_PAD = 0.06;
/** A scrap's top and height, in the letter's own size, from the top of its box. */
export const TILE_TOP = 0.04;
export const TILE_HEIGHT = 0.9;
/**
 * Ransom scraps are a passing graphic: a pass shows them for this long at most, s; at most SCRAP_PASSES passes start in
 * any second, and scraps are drawn at most SCRAP_SHARE of any 2-second window.
 */
export const SCRAP_FOR = 0.45;
export const SCRAP_PASSES = 2;
export const SCRAP_SHARE = 0.4;
/** The style's own colours, used when neither the options nor the video give one. */
export const OWN = { word: '#ffffff', key: '#ff4f8b' };
/** Paper scraps for ransom letters, each with the ink its letter is drawn in. */
export const PAPERS = [
  { paper: '#f3ead7', ink: '#141414' },
  { paper: '#f2d43c', ink: '#141414' },
  { paper: '#e2473f', ink: '#ffffff' },
  { paper: '#3f8fdc', ink: '#ffffff' },
  { paper: '#151515', ink: '#ffffff' },
  { paper: '#ffffff', ink: '#e2473f' },
] as const;
/**
 * How wide each face draws next to the plan's own measure, for a plan given no measure per face (the node tests): a
 * stand-in, so the black and display faces are wider and the condensed one narrower, as the real faces are.
 */
export const STAND_IN_WIDTH: Record<Face, number> = { thin: 0.92, black: 1.3, serif: 0.95, condensed: 0.7, display: 1.2 };

/** A text's width in one face, px, at a font size in px. The scene passes the page's real one. */
export type FaceMeasure = (face: Face, text: string, size: number) => number;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const isColour = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  const colour = (v: string) => (v.trim() && isColour(v) ? v.trim() : '');
  return {
    faces: pick(SET_NAMES, o.faces, d.faces),
    flick: pick(FLICKS, o.flick, d.flick),
    rate: pick(RATES, o.rate, d.rate),
    ransom: o.ransom,
    symbol: o.symbol,
    caps: o.caps,
    size: within(o.size, 16, 400, d.size),
    hold: within(o.hold, 0, 5, d.hold),
    colour: { word: colour(o.colour.word), key: colour(o.colour.key) },
  };
};

/** The faces a plan with these options can draw: the set's, and with ransom letters every face (the clean look is black). */
export const facesOf = (o: Options): Face[] => (o.ransom ? [...SETS.mixed] : [...SETS[o.faces]]);

/** The colours drawn: the option, else the video's, else the style's own; a key colour never the letters' own. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string }) => {
  const word = o.colour.word || colours?.word || OWN.word;
  let key = o.colour.key || colours?.hero || OWN.key;
  if (key.trim().toLowerCase() === word.trim().toLowerCase()) key = word.trim().toLowerCase() === OWN.key ? '#ffd23f' : OWN.key;
  return { word, key };
};

/**
 * A colour at an opacity, valid CSS for every colour `coloursOf` accepts: hex (3, 4, 6 or 8 digits), rgb()/rgba(),
 * hsl()/hsla(), or a named colour (mixed with transparent).
 */
export const withAlpha = (colour: string, alpha: number): string => {
  const c = colour.trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
  if (hex) {
    const h = hex[1].length <= 4 ? [...hex[1]].map(x => x + x).join('') : hex[1];
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    const own = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return `rgba(${r}, ${g}, ${b}, ${+(alpha * own).toFixed(3)})`;
  }
  const fn = /^(rgb|hsl)a?\(([^)]*)\)$/i.exec(c);
  if (fn) {
    const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
    if (parts.length >= 3) return `${fn[1].toLowerCase()}a(${parts.slice(0, 3).join(', ')}, ${alpha})`;
  }
  return `color-mix(in srgb, ${c} ${Math.round(alpha * 100)}%, transparent)`;
};

/** A soft dark shadow under the letters and a faint glow of their own colour, so every face reads on the picture. */
export const shadowOf = (colour: string) =>
  `0 0.03em 0.06em rgba(0,0,0,0.6), 0 0 0.25em rgba(0,0,0,0.35), 0 0 0.12em ${withAlpha(colour, 0.4)}, 0 0 0.45em ${withAlpha(colour, 0.2)}`;

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

/** The time a unit must stand whole so that it is whole 0.25 s on the frames drawn: 0.25 s rounded up to whole frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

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
  const out = marked.length === words.length ? marked : none;
  return out.every(Boolean) ? none : out;
};

/** A sung word of the stream: its line, whether it ends its line, and whether it is marked. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's words in order; a word sung at or after the next line's first word is left out (the next line takes over). */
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

/** How long a unit's entrance takes: at most 0.15 s and a third of its time, leaving it its 0.25 s whole; at least a frame. */
const entranceOf = (room: number, frame: number) => clamp(Math.min(ENTER, room / 3, room - aimOf(frame)), frame, ENTER);

/**
 * The units: runs of words shown together. A word that can stand whole 0.25 s by itself stands alone; words join only
 * where they must, crossing a line break only when that is the only way. Of the cuts into units it takes the one with
 * the least time short of 0.25 s whole, then the one that leaves the most words alone, then the smallest shared screens,
 * then the fewest line breaks crossed. A unit never takes a word sung 0.5 s or more after the one before, a word it
 * would draw more than 0.4 s before it is sung, nor a fifth word.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const wholeOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const start = startOf(i);
    return next - (start + entranceOf(next - start, frame));
  };
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      // the unit i..j-1 takes word i only when i and i+1 are sung under 0.5 s apart and word j-1 is no more than 0.4 s early
      if (i < j - 1 && !(S[i + 1].start - S[i].start < APART - 1e-9 && S[j - 1].start - startOf(i) <= EARLY + 1e-9)) break;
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
/** A paper scrap behind a ransom letter, and the ink its letter is drawn in. */
export type Tile = { paper: string; ink: string; turn: number };
/** How a letter is drawn from a moment on: its face (null: the fallback, for a script the faces lack), size, slant, scrap. */
export type LetterState = { at: number; face: Face | null; scale: number; skew: number; tile: Tile | null; symbol: boolean };
export type Letter = {
  text: string;
  word: number;
  /** Latin letters, digits and marks flick; a piece in another script is drawn whole in the fallback face. */
  native: boolean;
  /** Its slot: the centre, the width, and the row's top; the letter is centred in it whatever its face. */
  cx: number;
  slot: number;
  top: number;
  /** Its width at the unit's size in each face (unscaled), or in the fallback face. */
  widths: Partial<Record<Face, number>> & { fallback: number };
  /** It appears, it drops out. */
  appear: number;
  drop: number;
  states: LetterState[];
};
export type UnitWord = { text: string; sung: number; key: boolean };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its first letter appears, it is whole (every letter there, in its rest face), its letters start to drop, it is gone. */
  start: number;
  enter: number;
  whole: number;
  exit: number;
  gone: number;
  /** It is replaced by the next unit with a cut. */
  handover: boolean;
  words: UnitWord[];
  size: number;
  /** Each face's own scale in this unit (a wide face drawn smaller, so the slots stay close). */
  faceScale: Partial<Record<Face, number>>;
  letters: Letter[];
  block: Box;
  /** The moments its look changes (the entrance flick, swaps, a symbol coming and going). */
  changes: number[];
  /** Its marked words show the key colour: false where that would change the colour more than 3 times a second. */
  keyColour: boolean;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; faces: Face[] };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);
/** A word all in Latin letters, digits and marks: its letters can flick between the faces. */
const isNative = (s: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{M}]+$/u.test(s);

/** A letter as laid out at size 1: its widths in each face and its slot. */
type Spec = { text: string; word: number; native: boolean; widths: Partial<Record<Face, number>> & { fallback: number }; slot: number };
/** A run of letters drawn together on a row: a word, or a piece of a long word. */
type Tok = { specs: Spec[]; word: number };

const tokWidth = (t: Tok) => t.specs.reduce((s, l) => s + l.slot, 0) + TRACK * Math.max(0, t.specs.length - 1);
const rowWidth = (row: Tok[]) => row.reduce((s, t) => s + tokWidth(t), 0) + WORD_GAP * Math.max(0, row.length - 1);
const rowsHeight = (rows: number) => rows + (rows - 1) * (PITCH - 1);

/** The biggest size (per size 1) the rows fit `box` at, room round them included. */
const fitOf = (rows: Tok[][], box: Box) =>
  Math.min(box.w / (Math.max(...rows.map(rowWidth)) + 2 * PAD), box.h / (rowsHeight(rows.length) + 2 * PAD));

/** The words in 1 or 2 rows (3 for a unit of 3 or 4), whichever fits biggest; more rows only when plainly bigger. */
const arrange = (toks: Tok[], box: Box): { rows: Tok[][]; fit: number } => {
  let best: { rows: Tok[][]; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const fit = fitOf(rows, box);
    if (!best || fit > best.fit * (rows.length > best.rows.length ? 1.15 : 1)) best = { rows, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

/** Long words broken into pieces of whole letters no wider than `width` (per size 1), wrapped into as many rows as they need. */
const wrapBroken = (toks: Tok[], width: number): Tok[][] => {
  const pieces = toks.flatMap(t => {
    if (tokWidth(t) <= width) return [t];
    const out: Tok[] = [];
    let cur: Spec[] = [];
    for (const s of t.specs) {
      if (cur.length && tokWidth({ specs: [...cur, s], word: t.word }) > width) {
        out.push({ specs: cur, word: t.word });
        cur = [];
      }
      cur.push(s);
    }
    if (cur.length) out.push({ specs: cur, word: t.word });
    return out;
  });
  const rows: Tok[][] = [];
  for (const p of pieces) {
    const last = rows[rows.length - 1];
    if (last && last[last.length - 1].word !== p.word && rowWidth([...last, p]) <= width) last.push(p);
    else rows.push([p]);
  }
  return rows;
};

// ---------------------------------------------------------------- the plan

/** The moments the faces may swap at, by the rate: the beats (or every 0.5 s with none), every other one, or fast. */
const swapTimes = (o: Options, manifest: Manifest, from: number, to: number): number[] => {
  if (o.rate === 'still' || to <= from) return [];
  const beats = (manifest.beats?.list ?? [])
    .map(b => b?.t)
    .filter((t): t is number => Number.isFinite(t))
    .sort((a, b) => a - b);
  let times: number[];
  if (o.rate === 'fast') {
    // each beat gap cut in four, or every 0.125 s with no beats
    times = [];
    if (beats.length > 1)
      for (let k = 0; k + 1 < beats.length; k++) for (let q = 0; q < 4; q++) times.push(beats[k] + ((beats[k + 1] - beats[k]) * q) / 4);
    else for (let t = Math.ceil(from / 0.125) * 0.125; t < to; t += 0.125) times.push(t);
  } else if (beats.length) times = o.rate === 'slow' ? beats.filter((_, k) => k % 2 === 0) : beats;
  else {
    const step = o.rate === 'slow' ? 1 : 0.5;
    times = [];
    for (let t = Math.ceil(from / step) * step; t < to; t += step) times.push(t);
  }
  return times.filter(t => t >= from - 1e-9 && t <= to + 1e-9);
};

/**
 * Whether adding `extra` to `changes` keeps every window of `span` seconds at `cap` changes or fewer. The plan counts
 * over a second and two frames, so that rounding each moment to the frame it is drawn on never squeezes one more in.
 */
const fits = (changes: number[], extra: number[], cap: number, span = 1) => {
  const all = [...changes, ...extra].sort((a, b) => a - b);
  for (let a = 0, b = 0; a < all.length; a++) {
    while (b < all.length && all[b] < all[a] + span - 1e-9) b++;
    if (b - a > cap) return false;
  }
  return true;
};

/**
 * The style's plan. Words are joined into short units only where they come too fast to be read one by one (`unitsOf`).
 * A unit's letters sit in fixed slots, centred in the region (one size a line, never under the floor); its letters
 * appear one by one in an entrance face and flick to their rest faces as the entrance ends; while it holds, its
 * letters (or the whole word) swap face on the beats, at most 3 changes of its look in any second across the screen.
 * It holds until the next unit of its line (a cut), or, ending its line, for its reading time; then its letters drop
 * out one by one, or the next line cuts it. Before another part's line (manifest.lyrics) it is gone 0.2 s and a frame
 * early: the drop-out gives way first, then the hold. A line with no text is left out; word times are not needed.
 * `faceMeasure` is each face's own measure (the scene's); without it each face is the plan's measure times its
 * stand-in width. `cut` (tests only) plans the song cut into the given units instead.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, faceMeasure?: FaceMeasure, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const aim = aimOf(frame);
  const faces = facesOf(o);
  const fm: FaceMeasure = faceMeasure ?? ((face, text, size) => measure(text, size) * STAND_IN_WIDTH[face]);
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = cut ?? unitsOf(S, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const cap = o.rate === 'fast' ? FAST_CAP : CAP;
  const span = 1 + 2 * frame;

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
  const late: number[] = ranges.map(() => 0);
  ranges.forEach(([i, j], u) => {
    const start = startOf(i) + late[u];
    let next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const lastLine = S[j].line;
    const stop = Math.min(lastLine.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(lastLine));
    if (stop <= start + 2 * frame) return;
    let enter = entranceOf(Math.min(next, stop) - start, frame);
    const lacking = aim - (next - (start + enter));
    if (next < stop && lacking > 1e-9) {
      late[u + 1] = Math.min(LATE, lacking, stop - next);
      next += late[u + 1];
      enter = entranceOf(Math.min(next, stop) - start, frame);
    }
    const whole = start + enter;
    const n = j - i + 1;
    let exit: number;
    let gone: number;
    let handover = false;
    const natural = S[j].last
      ? Math.max(whole + read(n), whole + LINE_TAIL, Math.min(lastLine.end, whole + 4)) + o.hold
      : Infinity; // inside its line it holds until the line's next unit, so a slow line never goes blank
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      handover = true;
      exit = gone = next;
    } else {
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, OUT);
      exit = Math.min(Math.max(Math.min(natural, stop), whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd));
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      enter,
      whole,
      exit,
      gone,
      handover,
      words: S.slice(i, j + 1).map(w => ({ text: o.caps ? w.text.toLocaleUpperCase() : w.text, sung: w.start, key: w.key })),
      size: 0,
      faceScale: {},
      letters: [],
      block: { x: 0, y: 0, w: 0, h: 0 },
      changes: [],
      keyColour: false,
    });
  });

  // 2. each unit's letters at size 1: widths in every face, each face's own scale, each letter's slot
  const M = 100;
  const tokensOf = (unit: Unit): Tok[] => {
    const nativeTexts = unit.words.filter(w => isNative(w.text)).map(w => w.text);
    const wordWidth = (face: Face) => nativeTexts.reduce((s, t) => s + clusters(t).reduce((a, c) => a + fm(face, c, M) / M, 0), 0);
    const widths = faces.map(wordWidth).filter(w => w > 0);
    const middle = widths.length ? [...widths].sort((a, b) => a - b)[Math.floor(widths.length / 2)] : 1;
    for (const f of faces) {
      const w = wordWidth(f);
      unit.faceScale[f] = w > 0 ? clamp((WIDE * middle) / w, SHRINK, 1) : 1;
    }
    const tile = o.ransom ? 2 * TILE_PAD : 0;
    return unit.words.map((w, word) => {
      const native = isNative(w.text);
      const parts = native ? clusters(w.text) : [w.text];
      return {
        word,
        specs: parts.map(text => {
          const widths: Spec['widths'] = { fallback: measure(text, M) / M };
          let slot = native ? 0 : widths.fallback;
          if (native)
            for (const f of faces) {
              widths[f] = fm(f, text, M) / M;
              slot = Math.max(slot, widths[f]! * unit.faceScale[f]! + tile);
            }
          return { text, word, native, widths, slot };
        }),
      };
    });
  };
  const laid = units.map(unit => {
    const toks = tokensOf(unit);
    return { toks, ...arrange(toks, box) };
  });

  // 3. one size a line: the biggest that fits its units, not over the base, never under the floor; neighbour lines
  // kept within 1.25 of each other (only ever made smaller to do it)
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = lineIds.map(id => Math.max(floor, Math.min(base, ...units.flatMap((un, k) => (lineOf(un) === id ? [laid[k].fit] : [])))));
  for (let k = 1; k < sizes.length; k++) sizes[k] = Math.min(sizes[k], sizes[k - 1] * STEP);
  for (let k = sizes.length - 2; k >= 0; k--) sizes[k] = Math.min(sizes[k], sizes[k + 1] * STEP);
  const sizeOf = new Map(lineIds.map((id, k) => [id, Math.max(floor, sizes[k])]));

  // 4. where each letter's slot is: rows centred in the box; a word too long even at the floor breaks between letters
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  units.forEach((unit, k) => {
    let size = sizeOf.get(lineOf(unit))!;
    let { rows } = laid[k];
    if (laid[k].fit < size - 1e-9) {
      rows = wrapBroken(laid[k].toks, box.w / size - 2 * PAD);
      const fit = fitOf(rows, box);
      // what still does not fit gets smaller, below the floor only when nothing else fits it
      if (fit < size) size = fit;
    }
    unit.size = size;
    const height = rowsHeight(rows.length) * size;
    let top = cy - height / 2;
    for (const row of rows) {
      let x = cx - (rowWidth(row) * size) / 2;
      row.forEach((tok, ti) => {
        if (ti) x += WORD_GAP * size;
        tok.specs.forEach((sp, si) => {
          if (si) x += TRACK * size;
          const widths: Letter['widths'] = { fallback: sp.widths.fallback * size };
          for (const f of faces) if (sp.widths[f] !== undefined) widths[f] = sp.widths[f]! * size;
          unit.letters.push({ text: sp.text, word: sp.word, native: sp.native, cx: x + (sp.slot * size) / 2, slot: sp.slot * size, top, widths, appear: 0, drop: 0, states: [] });
          x += sp.slot * size;
        });
      });
      top += PITCH * size;
    }
    const x0 = Math.min(...unit.letters.map(l => l.cx - l.slot / 2));
    const x1 = Math.max(...unit.letters.map(l => l.cx + l.slot / 2));
    const y0 = Math.min(...unit.letters.map(l => l.top));
    const y1 = Math.max(...unit.letters.map(l => l.top + size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });

  // 5. when each letter appears and drops out: one by one in a seeded order (all at once with no room)
  for (const unit of units) {
    const r = rng(hash(`order|${unit.id}|${unit.words.map(w => w.text).join(' ')}`));
    const n = unit.letters.length;
    const order = unit.letters.map((_, i) => ({ i, k: r() })).sort((a, b) => a.k - b.k);
    const stagger = unit.enter >= FLICK_FRAMES * frame - 1e-9 ? unit.enter / 2 : 0;
    order.forEach(({ i }, rank) => (unit.letters[i].appear = unit.start + (n > 1 ? (stagger * rank) / (n - 1) : 0)));
    const dropOrder = unit.letters.map((_, i) => ({ i, k: r() })).sort((a, b) => a.k - b.k);
    dropOrder.forEach(({ i }, rank) => (unit.letters[i].drop = unit.exit + ((unit.gone - unit.exit) * rank) / Math.max(1, n)));
  }

  // 6. the faces: each letter's states, every change of the look kept under the cap across the screen
  const accepted: number[] = [];
  const scrapStarts: number[] = [];
  const scraps: [number, number][] = [];
  // a scrap pass fits while scraps stay under their share of every 2-second window (three frames kept for rounding)
  const shareFits = (list: [number, number][], extra: [number, number]) => {
    const all = [...list, extra];
    const limit = SCRAP_SHARE * 2 - 3 * frame;
    const starts = [...all.map(([a]) => a), ...all.map(([, b]) => b - 2)];
    return starts.every(w => all.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, w + 2) - Math.max(a, w)), 0) <= limit + 1e-9);
  };
  const restFace = (): Face => (faces.includes('thin') ? 'thin' : faces[0]);
  const loudFace = (calm: Face): Face => (faces.includes('black') && calm !== 'black' ? 'black' : faces.find(f => f !== calm) ?? calm);
  for (const unit of units) {
    const r = rng(hash(`faces|${unit.id}|${unit.words.map(w => w.text).join(' ')}`));
    const flickers = unit.letters.filter(l => l.native);
    const otherFace = (not: Face | null): Face => {
      const pool = faces.filter(f => f !== not);
      return pool.length ? pool[Math.floor(r() * pool.length)] : faces[0];
    };
    const paper = (): Tile => ({ ...PAPERS[Math.floor(r() * PAPERS.length)], turn: (r() * 2 - 1) * 5 });
    const jitter = () => (o.flick === 'letter' && !o.ransom ? { scale: SCALE.low + r() * (SCALE.high - SCALE.low), skew: (r() * 2 - 1) * SLANT } : { scale: 1, skew: 0 });
    const plain = (at: number, face: Face | null): LetterState => ({ at, face, scale: 1, skew: 0, tile: null, symbol: false });
    // a ransom look: each letter its own face (never the same as its neighbour's) on its own paper scrap
    const scrapFaces = faces.filter(f => f !== 'thin');
    const ransomLook = (at: number) => {
      let prev: Face | null = null;
      return flickers.map(() => {
        const pool = scrapFaces.filter(f => f !== prev);
        const face = pool[Math.floor(r() * pool.length)];
        prev = face;
        return { at, face, scale: 0.92 + r() * 0.1, skew: 0, tile: paper(), symbol: false } as LetterState;
      });
    };
    const cleanLook = (at: number) => flickers.map(() => plain(at, 'black'));
    const current = () => flickers.map(l => l.states[l.states.length - 1]);
    const set = (looks: LetterState[]) => flickers.forEach((l, k) => l.states.push(looks[k]));

    // the entrance face and the rest face
    const flick = unit.enter >= FLICK_FRAMES * frame - 1e-9 && flickers.length > 0 && fits(accepted, [unit.whole], cap, span);
    for (const l of unit.letters) if (!l.native) l.states.push(plain(l.appear, null));
    if (o.ransom) {
      // the entrance flicks through a plain face (no scrap: scraps come only as passes while a word holds)
      if (flick) set(flickers.map(() => plain(unit.start, 'condensed')));
      set(cleanLook(flick ? unit.whole : unit.start));
    } else if (o.flick === 'word') {
      const calm = restFace();
      if (flick) set(flickers.map(() => plain(unit.start, loudFace(calm))));
      set(flickers.map(() => plain(flick ? unit.whole : unit.start, calm)));
    } else {
      if (flick) set(flickers.map(() => ({ at: unit.start, face: otherFace(null), ...jitter(), tile: null, symbol: false })));
      const before = current();
      set(flickers.map((_, k) => ({ at: flick ? unit.whole : unit.start, face: otherFace(flick ? before[k].face : null), ...jitter(), tile: null, symbol: false })));
    }
    // letters show their first state from when they appear
    for (const l of flickers) l.states[0] = { ...l.states[0], at: Math.min(l.states[0].at, l.appear) };
    if (flick) {
      accepted.push(unit.whole);
      unit.changes.push(unit.whole);
    }
    if (!flickers.length) continue;

    // a symbol for one letter of a marked word, once, on a beat after the word has been whole a while
    const end = unit.handover ? unit.gone : unit.exit;
    const symbolWord = o.symbol ? unit.words.findIndex(w => w.key && [...w.text].length >= 3 && isNative(w.text)) : -1;
    let symbolDone = symbolWord < 0;
    // while a symbol stands in, its letter keeps its face and nothing else swaps
    let quietUntil = -Infinity;
    const swaps = swapTimes(o.rate === 'still' && !symbolDone ? { ...o, rate: 'beats' } : o, manifest, unit.whole + QUIET_START, end - QUIET_END);
    for (const t of swaps) {
      if (t < quietUntil - 1e-9 || accepted.some(a => Math.abs(a - t) < 1e-9)) continue;
      if (!symbolDone && t >= unit.whole + SYMBOL_AFTER - 1e-9 && t + SYMBOL_FOR + aim <= end + 1e-9 && fits(accepted, [t, t + SYMBOL_FOR], cap, span)) {
        const out = t + SYMBOL_FOR;
        const mine = flickers.filter(l => l.word === symbolWord);
        const round = mine.findIndex(l => /^[oO0]$/.test(l.text));
        const target = mine[round >= 0 ? round : Math.floor(mine.length / 2)];
        const was = target.states[target.states.length - 1];
        target.states.push({ ...was, at: t, symbol: true }, { ...was, at: out, symbol: false });
        accepted.push(t, out);
        unit.changes.push(t, out);
        symbolDone = true;
        quietUntil = out + 1e-6;
        continue;
      }
      if (o.rate === 'still') continue;
      if (o.ransom) {
        // a pass of scraps: on at this beat, off again after SCRAP_FOR (or with the unit), under the look cap, the
        // passes cap and the share cap
        let off = Math.min(t + SCRAP_FOR, end);
        if (end - off < 2 * frame) off = end;
        // the scrap goes before the letters drop out (it is gone with the unit only at a cut)
        const events = off < unit.gone - 1e-9 ? [t, off] : [t];
        if (!fits(accepted, events, cap, span) || !fits(scrapStarts, [t], SCRAP_PASSES, span) || !shareFits(scraps, [t, off])) continue;
        set(ransomLook(t));
        if (off < unit.gone - 1e-9) set(cleanLook(off));
        accepted.push(...events);
        unit.changes.push(...events);
        scrapStarts.push(t);
        scraps.push([t, off]);
        quietUntil = off + 1e-6;
        continue;
      }
      if (!fits(accepted, [t], cap, span)) continue;
      const now = current();
      if (o.flick === 'word') {
        const face = otherFace(now[0].face);
        set(flickers.map(() => plain(t, face)));
      } else {
        // about half the letters take a new face, size and slant (one change of the look); the rest keep theirs
        const count = Math.max(1, Math.round(flickers.length / 2));
        const chosen = new Set(
          flickers
            .map((_, k) => ({ k, v: r() }))
            .sort((a, b) => a.v - b.v)
            .slice(0, Math.min(count, flickers.length))
            .map(x => x.k),
        );
        set(now.map((s, k) => (chosen.has(k) ? { at: t, face: otherFace(s.face), ...jitter(), tile: null, symbol: false } : { ...s, at: t })));
      }
      accepted.push(t);
      unit.changes.push(t);
    }
  }

  // 7. the key colour is an emphasis, not a rhythm: a unit keeps it only while the colour changes at most 3 times a second
  const keyChanges: number[] = [];
  for (const unit of units) {
    if (!unit.words.some(w => w.key)) continue;
    const extra = [unit.start, unit.gone];
    if (fits(keyChanges, extra, KEY_CHANGES, span)) {
      unit.keyColour = true;
      keyChanges.push(...extra);
    }
  }
  return { units, o, region, frame, faces };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A letter drawn at a moment, in frame px: its face (null: the fallback), font size, slant, scrap, and colour role. */
export type Drawn = {
  unit: string;
  letter: number;
  word: number;
  text: string;
  face: Face | null;
  /** The upright box round the letter as drawn (its slant included), and the font size it is drawn at. */
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  /** Its slant in degrees, and the centre its slant turns about. */
  skew: number;
  cx: number;
  /** Whether the unit's entrance is over (the letter is in its rest face or later). */
  settled: boolean;
  key: boolean;
  tile: (Tile & { x: number; y: number; w: number; h: number }) | null;
  /** The letter is stood in for by a drawn symbol: it is drawn as a shape, and has no text box. */
  symbol: boolean;
};

/** A letter's state at song time t. */
export const stateAt = (l: Letter, t: number): LetterState => {
  let s = l.states[0];
  for (const x of l.states) if (x.at <= t + 1e-9) s = x;
  return s;
};

/** Everything drawn at song time t: each letter that shows. */
export const poseAt = (p: StylePlan, t: number): Drawn[] => {
  const out: Drawn[] = [];
  for (const u of p.units) {
    if (t < u.start - 1e-9 || t >= u.gone - 1e-9 || u.gone <= u.start) continue;
    const key = u.keyColour;
    u.letters.forEach((l, i) => {
      if (t < l.appear - 1e-9 || (t >= l.drop - 1e-9 && u.gone > u.exit) || !l.states.length) return;
      const s = stateAt(l, t);
      const k = s.face ? (u.faceScale[s.face] ?? 1) : 1;
      const size = u.size * k * s.scale;
      const glyph = (s.face ? (l.widths[s.face] ?? l.widths.fallback) : l.widths.fallback) * k * s.scale;
      const lean = size * Math.abs(Math.tan((s.skew * Math.PI) / 180));
      // the letter stands on its row's foot, centred in its slot
      const foot = l.top + u.size;
      const y = foot - size;
      const pad = TILE_PAD * size;
      out.push({
        unit: u.id,
        letter: i,
        word: l.word,
        text: l.text,
        face: s.face,
        x: l.cx - glyph / 2 - lean / 2,
        y,
        w: glyph + lean,
        h: size,
        size,
        skew: s.skew,
        cx: l.cx,
        settled: t >= u.whole - 1e-9,
        key: key && u.words[l.word]?.key,
        tile: s.tile ? { ...s.tile, x: l.cx - glyph / 2 - pad, y: y + TILE_TOP * size, w: glyph + 2 * pad, h: TILE_HEIGHT * size } : null,
        symbol: s.symbol,
      });
    });
  }
  return out;
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows, its size and slant of that moment
 * applied; [] when nothing shows. A symbol standing in for a letter and a paper scrap are not text and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  poseAt(p, t)
    .filter(d => !d.symbol)
    .map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));
