// drip-melt's plan: which words share a screen, where they rest, when each screen arrives and goes, and the liquid round
// it at any moment (every drip's length, every falling bead, the slow colour drift inside the letters). Worked out from
// the lines once; pure, with no JSX, so it is tested in node with a stand-in measure. Every drip is a closed form of the
// song time and the plan (no simulation over frames): the same frame draws the same picture whatever was drawn before.
// index.tsx only draws what `posesAt`, `dripsAt`, `beadsAt`, `smearAt` and `marbleAt` give for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { COLOURS, DEFAULTS, SMEARS, type Options } from './options.ts';

/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A screen never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a screen stands whole (every word at full strength, at rest), s. */
export const WHOLE = 0.25;
/** The most words a screen takes, whatever the singing. */
export const MOST_WORDS = 3;
/** A screen cuts in this long before its first word is sung, s. */
export const LEAD = 0.04;
/** Another part's unit may start this early: a part's last screen (drips and beads too) is gone this long (plus a frame) before that line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** Rows sit this many sizes apart; the room between words of a row, in sizes. */
const PITCH = 1.0;
const GAP = 0.26;
/** Rubik Black: the capitals are CAP sizes tall; a piece's text box runs from ASC sizes above the baseline to DESC below it. */
export const CAP = 0.7;
export const ASC = 0.82;
export const DESC = 0.18;
/** The width of the face's vertical stems, in sizes (Rubik Black). */
export const STEM = 0.2;
/** The dark edge round the letters and the drips, in sizes (each side). */
export const RIM = 0.022;

/** The arrival's white heat: the letters arrive white and cool to their colour over `length` s; a heat starts at most every `apart` s (3 a second). */
export const HOT = { length: 0.25, apart: 0.34 };
/** A marked word's key colour arrives at most every `apart` s. */
export const KEY_APART = 0.34;
/**
 * The smear: a drag of `copies` stretched copies of the words hanging under them, pulling up into the letters for at most
 * `in` s or dragging the words down over at most `out` s. The drag reaches `reach` cap heights below the words' box (less
 * where the region ends), its copies evenly spaced (a fifth of a cap apart at most, so it reads as one drag), the nearest
 * at `strength` of the letters'; `stretch` of each copy's offset is its stretch, the rest a slide. A material with a
 * split also draws a copy each side, `split` sizes off, at `splitAlpha`, early in the smear.
 */
export const SMEAR = { in: 0.15, out: 0.45, copies: 14, reach: 2.5, strength: 0.85, stretch: 0.6, split: 0.08, splitAlpha: 0.9 };
/** A screen leaving on its own melts away over at most MELT s: its drips let go, it slides down DROP cap heights and fades. */
export const MELT = 0.4;
export const DROP = 0.3;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A screen holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a screen holds its last word's sung length past being whole, s. */
const SUSTAIN = 1;
/** A line's last screen, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** The room kept under the words for the drips: at least `caps` cap heights and `share` of the region's height (less its edges). */
export const ROOM = { caps: 1.3, share: 0.42 };

/**
 * The drips, in cap heights (h) and seconds. A drip's hanging length below its letter's baseline grows as
 * head + grow·k·s·τ + accel·k·s·τ² (slow at first, then faster; s the speed option, k a seeded 0.8 to 1.2), from a seeded
 * head start (0.12 to 0.3 h) on a screen's first frame and from 0 on later drips; at a seeded 0.75 to 1 of its longest
 * length (`longest` h, 1.3 times that on a marked word, never past the room) its bead lets go and falls at `fall` h/s²
 * from the speed the drip had, off the region's bottom edge; what is left (a stub of `stub` of its length) pulls back
 * into the letter over `retract` s, and after a seeded rest the next drip starts there. Its top sits `overlap` h inside the
 * letter's ink (drawn under the letter, so no gap ever shows). Widths, as shares of the face's stem: the drip `width`
 * (seeded), its neck `neck` of that, the soft flare where it leaves the letter `flare` of that, the bead's radius `bead`
 * of that (wider than the neck: a round bead at the tip).
 */
export const DRIP = {
  head: [0.12, 0.3] as [number, number],
  grow: 1.4,
  accel: 1.2,
  longest: 2.8,
  marked: 1.3,
  release: [0.75, 1] as [number, number],
  fall: 14,
  stub: 0.35,
  retract: 0.3,
  rest: [0.1, 0.35] as [number, number],
  overlap: 0.2,
  width: [0.55, 0.85] as [number, number],
  neck: 0.62,
  flare: 1.8,
  bead: 0.78,
};
/** A drip counts as seen when it hangs at least `length` cap heights below its letter for at least `time` s. */
export const SEEN = { length: 0.5, time: 0.15 };
/** The colour drift inside the letters: bands `period` sizes apart drifting `drift` sizes a second, the bands' angle swinging `swing` degrees at `rate` Hz. */
export const MARBLE = { period: 0.9, drift: 0.12, swing: 18, rate: 0.05 };

/** A material: the letters' bands of colour (two layers that drift against each other), their dark edge, their glow, a marked word's key colour, the falling beads' colour and the smear's streak colours. */
export type Palette = { bands: string[]; swirl: string[]; rim: string; glow: string; glowAlpha: number; key: string[]; bead: string; streaks: string[]; split: [string, string] | null };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    drips: Math.round(within(o.drips, 1, 6, d.drips)),
    speed: within(o.speed, 0.5, 2, d.speed),
    colour: pick(COLOURS, o.colour, d.colour),
    smear: pick(SMEARS, o.smear, d.smear),
    size: within(o.size, 16, 600, d.size),
    hold: within(o.hold, 0, 5, d.hold),
  };
};

// ---------------------------------------------------------------- colour

const rgbOf = (s: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s).trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
};
/** A colour's relative luminance (WCAG), or null when it can't be read. */
export const luminance = (s: string): number | null => {
  const c = rgbOf(s);
  if (!c) return null;
  const lin = c.map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
};
/** Two colours' contrast ratio (WCAG, 1 to 21); 1 when either can't be read. */
export const contrast = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/** A colour between two hex colours. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return b;
  return `#${x.map((v, i) => Math.round((v + (y[i] - v) * clamp(k)) * 255).toString(16).padStart(2, '0')).join('')}`;
};

const FIXED: Record<Exclude<Options['colour'], 'plain'>, Palette> = {
  molten: {
    bands: ['#ffe95c', '#ffb21e', '#ff7f12', '#f5520e', '#ff9a1f', '#ffd43b'],
    swirl: ['#fff3a0', '#ff6a14', '#ffc830'],
    rim: '#4a0d00',
    glow: '#ff3000',
    glowAlpha: 0.75,
    key: ['#ff6fb0', '#ff2d6f', '#ff5c8f'],
    bead: '#ff8a1a',
    streaks: ['#ffd43b', '#ff7f12', '#f5520e'],
    split: null,
  },
  blood: {
    bands: ['#ff8a8f', '#ef233c', '#c1121f', '#e5383b', '#ffb3b8', '#d90429'],
    swirl: ['#ffd6d8', '#b5121b', '#ff5a5f'],
    rim: '#1f0000',
    glow: '#ff0a2a',
    glowAlpha: 0.7,
    key: ['#ffe28a', '#ffb703', '#ffd166'],
    bead: '#d90429',
    streaks: ['#ffffff', '#ff5a5f', '#d90429'],
    split: null,
  },
  frost: {
    bands: ['#ffffff', '#eef4ff', '#d6e4ff', '#ffffff', '#e2ecff', '#f7faff'],
    swirl: ['#ffffff', '#c9dcff', '#ffffff'],
    rim: '#001a66',
    glow: '#2a5cff',
    glowAlpha: 0.9,
    key: ['#9ee7ff', '#38bdf8', '#7dd3fc'],
    bead: '#dce8ff',
    streaks: ['#ffffff', '#cfe0ff', '#7fa8ff'],
    split: ['#ff2a4a', '#2a6aff'],
  },
};

/** A plan's palette: a fixed material, or (plain) the video's own word colour with a darker edge. A hero colour given by the video is the key colour in every material. */
export const paletteOf = (colour: Options['colour'], colours?: { word?: string; hero?: string }): Palette => {
  const heroOk = colours?.hero && rgbOf(colours.hero) ? colours.hero : null;
  let pal: Palette;
  if (colour === 'plain') {
    const base = colours?.word && rgbOf(colours.word) ? colours.word : '#ffffff';
    pal = {
      bands: [mix(base, '#ffffff', 0.35), base, mix(base, '#000000', 0.18), base, mix(base, '#ffffff', 0.2), base],
      swirl: [mix(base, '#ffffff', 0.5), mix(base, '#000000', 0.25), base],
      rim: mix(base, '#000000', 0.88),
      glow: mix(base, '#000000', 0.3),
      glowAlpha: 0.45,
      key: ['#ffd166', '#ffb703', '#ffe28a'],
      bead: base,
      streaks: [mix(base, '#ffffff', 0.4), base, mix(base, '#000000', 0.3)],
      split: null,
    };
  } else pal = FIXED[colour];
  return heroOk ? { ...pal, key: [mix(heroOk, '#ffffff', 0.3), heroOk, mix(heroOk, '#000000', 0.15)] } : pal;
};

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

/** Which of a line's words are marked (inside a <b> of its htmlText), by their place in the line. */
export const markedOf = (line: LyricLine): boolean[] => {
  const html = line.metadata?.htmlText;
  const count = line.text.split(/\s+/).filter(Boolean).length;
  if (typeof html !== 'string') return Array(count).fill(false);
  const out: boolean[] = [];
  let bold = false;
  let inWord = false;
  for (const part of html.split(/(<\/?b>|\s+)/i)) {
    if (!part) continue;
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (/^\s+$/.test(part)) inWord = false;
    else if (bare(part.replace(/<[^>]*>/g, ''))) {
      if (!inWord) out.push(bold);
      else if (bold) out[out.length - 1] = true;
      inWord = true;
    }
  }
  return Array.from({ length: count }, (_, i) => !!out[i]);
};

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; marked: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    const marks = markedOf(line);
    let pushed = 0;
    timed[li].forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, marked: marks[k] ?? false });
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

/** How long a screen's entrance takes when `room` seconds pass from its start to the next: a cut (0) unless it smears in, then at most `most` and a third of the room, short enough to leave it 0.25 s whole; at least 2 frames. */
export const enterOf = (room: number, frame: number, most: number) => (most <= 0 ? 0 : clamp(Math.min(most, room / 3, room - aimOf(frame)), 2 * frame, most));

/**
 * The screens: runs of words shown together. A word stands alone when, from its arrival to the next screen's, there is
 * room for its entrance and 0.25 s whole; otherwise it joins the words beside it until the screen has that room. Of the
 * ways to cut the song that meet this, it takes the one that leaves the most words alone, then the one whose shared
 * screens are smallest; it crosses a line break only where a screen would otherwise not stand whole 0.25 s. A screen never
 * takes a word sung 0.5 s or more after the word before it, a word it would draw more than 0.4 s before it is sung, nor
 * a fourth word.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30, most = 0): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const room = next - startOf(i);
    const whole = room - enterOf(room, frame, most);
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    return 1e5 * Math.max(0, aim - whole) + (size > 1 ? size + 0.1 * (size - 1) : 0) + (size >= 3 ? 4 : 0) + 100 * breaks;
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

export type Box = { x: number; y: number; w: number; h: number };
/** A piece of a word as laid out at rest: its text box (top left, width, font size) and its baseline. */
export type Piece = { text: string; x: number; y: number; w: number; size: number; baseline: number; row: number };
export type UnitWord = { text: string; sung: number; marked: boolean; key: boolean; pieces: Piece[] };
/** One drip of a run at a spot: it starts at `from` with `head` px already hanging, grows as head + g·τ + a·τ² (px), and lets go of its bead at `release` (hanging `length` px, falling from `speed` px/s). */
export type Cycle = { from: number; head: number; release: number; length: number; speed: number; g: number; a: number; bead: boolean };
/** A spot on a letter's ink bottom the drips hang from, and the drips that hang there one after another. */
export type Slot = { x: number; baseline: number; width: number; span: number; longest: number; word: number; cycles: Cycle[] };
export type Unit = {
  id: string;
  lineIds: string[];
  /** It cuts in, it is whole, its exit starts, it is gone; nothing of it (beads too) is drawn from `limit` on. */
  start: number;
  whole: number;
  exit: number;
  gone: number;
  limit: number;
  /** How it arrives: a cut (white-hot) or smeared up into its letters. */
  enter: 'cut' | 'smear';
  /** How it leaves: cut at a handover, melted away on its own, or dragged down in a smear. */
  leave: 'cut' | 'melt' | 'smear';
  /** Whether it arrives white-hot (at most 3 heats start a second). */
  hot: boolean;
  words: UnitWord[];
  size: number;
  block: Box;
  /** The room under its bottom row, to the region's bottom edge, px. */
  below: number;
  slots: Slot[];
  seed: number;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; dropped: number };

// ---------------------------------------------------------------- letters and where they drip

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
export const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

/**
 * Where a capital of the face has ink on its baseline, as spans of its advance width (0 to 1): a flat foot across it, two
 * feet or one stem, the low middle of a round letter. A letter with no foot on the baseline (punctuation, marks) has none.
 * An accented letter drips as its base letter. A letter of another script drips from the middle of its cluster's box.
 */
const FEET: Record<string, [number, number][]> = {
  A: [[0.08, 0.3], [0.7, 0.92]],
  B: [[0.12, 0.78]],
  C: [[0.38, 0.72]],
  D: [[0.12, 0.72]],
  E: [[0.12, 0.88]],
  F: [[0.12, 0.38]],
  G: [[0.38, 0.72]],
  H: [[0.1, 0.32], [0.68, 0.9]],
  I: [[0.28, 0.72]],
  J: [[0.3, 0.62]],
  K: [[0.1, 0.32], [0.68, 0.92]],
  L: [[0.12, 0.88]],
  M: [[0.08, 0.26], [0.74, 0.92]],
  N: [[0.1, 0.3], [0.7, 0.9]],
  O: [[0.35, 0.65]],
  P: [[0.12, 0.38]],
  Q: [[0.35, 0.62]],
  R: [[0.1, 0.32], [0.68, 0.9]],
  S: [[0.35, 0.65]],
  T: [[0.38, 0.62]],
  U: [[0.35, 0.65]],
  V: [[0.42, 0.58]],
  W: [[0.24, 0.38], [0.62, 0.76]],
  X: [[0.08, 0.3], [0.7, 0.92]],
  Y: [[0.38, 0.62]],
  Z: [[0.12, 0.88]],
  '0': [[0.35, 0.65]],
  '1': [[0.35, 0.75]],
  '2': [[0.12, 0.88]],
  '3': [[0.35, 0.65]],
  '4': [[0.55, 0.78]],
  '5': [[0.35, 0.65]],
  '6': [[0.35, 0.65]],
  '7': [[0.3, 0.52]],
  '8': [[0.35, 0.65]],
  '9': [[0.35, 0.65]],
};
/** The spans of a cluster's advance where it has ink on the baseline (FEET), and whether they are the table's (true) or a cluster's middle (false). */
export const feetOf = (cluster: string): { spans: [number, number][]; known: boolean } => {
  const base = cluster.normalize('NFD').replace(/\p{M}/gu, '').toLocaleUpperCase();
  if (FEET[base]) return { spans: FEET[base], known: true };
  if (/^[A-Za-z0-9]$/.test(base) || !/\p{L}/u.test(cluster)) return { spans: [], known: true };
  return { spans: [[0.35, 0.65]], known: false };
};

type Tok = { word: number; text: string };
const rowW = (row: Tok[], size: number, m: Measure) => row.reduce((s, t) => s + m(t.text, size), 0) + size * GAP * (row.length - 1);
const shapeOf = (rows: Tok[][], size: number, m: Measure) => ({ rows, width: Math.max(...rows.map(r => rowW(r, size, m))), height: (rows.length - 1) * PITCH * size + size });

/** The words in one row or two, whichever fits biggest (one unless two are plainly bigger); `fitOf` says how far a shape fits (1 or more fits). */
const arrange = (toks: Tok[], size: number, fitOf: (laid: ReturnType<typeof shapeOf>) => number, m: Measure) => {
  let best: { laid: ReturnType<typeof shapeOf>; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, m);
    const fit = fitOf(laid);
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.12 : 1)) best = { laid, fit };
  };
  consider([toks]);
  for (let a = 1; a < toks.length; a++) consider([toks.slice(0, a), toks.slice(a)]);
  return best!;
};

/** Long words broken into pieces of whole letters that fit `width` at `size`, each piece its own token. */
const breakLong = (toks: Tok[], size: number, width: number, m: Measure): Tok[] =>
  toks.flatMap(t => {
    if (m(t.text, size) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && m(chunk + c, size) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(3, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short screens (two or three words, one row or two) only where they come too
 * fast to be read one by one (`unitsOf`). Every screen sits in the upper part of the region, centred across it, with room
 * under its bottom row for the drips (ROOM); one size a line (fitting its longest screen, never under the floor, at most
 * 1.25 times its neighbour line's). A screen cuts in white-hot just before its first word is sung (or smears up into its
 * letters with `smear`), its drips already hanging a little; at a handover it is cut as the next arrives (its beads that
 * have let go finish their fall); with a gap after it, it stays for its reading time, then melts away (its drips let go
 * and run off, the letters slide down and fade) or is dragged down off the region (`smear`). Before another part's line
 * (in manifest.lyrics) all of it, beads too, is gone 0.2 s and a frame early. A line with no text is left out; word
 * times are not needed. `colours` is the video's (the plain material and the key colour use it).
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, extra: { cut?: [number, number][] } = {}): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const smearIn = o.smear === 'enter' || o.smear === 'both';
  const smearOut = o.smear === 'exit' || o.smear === 'both';
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = extra.cut ?? unitsOf(S, frame, smearIn ? SMEAR.in : 0);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a screen is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  // (the first other part's line after it, past any of its own: a screen's beads may fall on past its own next line)
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id && !own.has(l.id));
    return next ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each screen arrives, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  let dropped = 0;
  // where a screen could not stand whole 0.25 s even with its shortest entrance, the next one arrives later (it is still
  // drawn and whole within 0.2 s of its first word)
  const starts = ranges.map(([i]) => startOf(i));
  const shortest = smearIn ? 2 * frame : 0;
  for (let u = 0; u + 1 < ranges.length; u++) {
    const need = starts[u] + shortest + aim;
    if (starts[u + 1] < need - 1e-9) starts[u + 1] = Math.max(starts[u + 1], Math.min(need, S[ranges[u + 1][0]].start + 0.2 - 3.1 * frame));
  }
  ranges.forEach(([i, j], u) => {
    let start = starts[u];
    const next = u + 1 < ranges.length ? starts[u + 1] : Infinity;
    const bound = boundOf(S[j].line);
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, bound);
    if (stop <= start + 2 * frame) {
      // squeezed by another part's line: it may cut in up to 0.2 s before its word, where the screen before keeps its
      // 0.25 s whole; else it is left out
      const prev = units[units.length - 1];
      const earliest = Math.max(0, S[i].start - 0.2 + 0.5 * frame, prev ? prev.whole + aim : 0, S[j].start - EARLY);
      if (stop <= earliest + 2 * frame) {
        // or its words join the screen before, where that keeps the bounds (3 words, 0.4 s early, 0.5 s apart), which
        // then stays until the bound
        const words = S.slice(i, j + 1);
        const last = prev?.words[prev.words.length - 1];
        if (
          prev &&
          last &&
          prev.words.length + words.length <= MOST_WORDS &&
          S[j].start - prev.start <= EARLY + 1e-9 &&
          words.every((w, k) => w.start - (k ? words[k - 1].start : last.sung) < APART - 1e-9) &&
          stop > prev.whole + 2 * frame
        ) {
          prev.words.push(...words.map(w => ({ text: w.text, sung: w.start, marked: w.marked, key: false, pieces: [] })));
          prev.lineIds = [...new Set([...prev.lineIds, ...words.map(w => w.line.id)])];
          prev.exit = prev.gone = Math.max(prev.gone, stop);
          prev.leave = 'cut';
          prev.limit = Math.min(prev.limit, stop);
          return;
        }
        dropped += j - i + 1;
        return;
      }
      start = earliest;
      if (prev && prev.gone > start) {
        prev.exit = Math.min(prev.exit, start);
        prev.gone = start;
        prev.leave = 'cut';
      }
    }
    const limit = Math.min(next, stop);
    // smeared in: settled within 0.2 s of its first word less a frame, leaving it its 0.25 s
    const enter = smearIn ? Math.min(enterOf(limit - start, frame, SMEAR.in), limit - start, Math.max(2 * frame, S[i].start + 0.2 - 1.05 * frame - start)) : 0;
    const whole = start + enter;
    const n = j - i + 1;
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd) + o.hold;
    let exit: number;
    let gone: number;
    let leave: Unit['leave'];
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // a handover: cut as the next screen arrives
      exit = gone = next;
      leave = 'cut';
    } else {
      // on its own: its reading time, then it melts (or is dragged) away; before a bound the exit gives way first, then
      // the hold; where the bound and the 0.25 s whole cannot both hold, the bound wins
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, smearOut ? SMEAR.out : MELT);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd, stop);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd, next, stop));
      leave = gone - exit < 2 * frame ? 'cut' : smearOut ? 'smear' : 'melt';
      if (leave === 'cut') gone = exit;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole,
      exit,
      gone,
      limit: Math.min(stop, songEnd),
      enter: enter > 0 ? 'smear' : 'cut',
      leave,
      hot: false,
      words: S.slice(i, j + 1).map(w => ({ text: w.text, sung: w.start, marked: w.marked, key: false, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      below: 0,
      slots: [],
      seed: hash(`${S[i].line.id}|${i}|${S.slice(i, j + 1).map(w => w.text).join(' ')}`),
    });
  });

  // 2. the arrival's white heat and a marked word's key colour: each starts at most 3 times a second (in time order)
  let lastHot = -Infinity;
  let lastKey = -Infinity;
  for (const u of units) {
    if (u.start >= lastHot + HOT.apart - 1e-9) {
      u.hot = true;
      lastHot = u.start;
    }
    if (u.words.some(w => w.marked) && u.start >= lastKey + KEY_APART - 1e-9) {
      for (const w of u.words) w.key = w.marked;
      lastKey = u.start;
    }
  }

  // 3. one size a line: the biggest that fits its longest screen with the drips' room under it, never under the floor
  const fitOf = (size: number) => (laid: ReturnType<typeof shapeOf>) =>
    Math.min(box.w / Math.max(1e-6, laid.width), (box.h * (1 - ROOM.share)) / Math.max(1e-6, laid.height), box.h / Math.max(1e-6, laid.height + ROOM.caps * CAP * size));
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text.toLocaleUpperCase() }));
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fits = units.filter(un => lineOf(un) === id).map(un => arrange(toksOf(un), base, fitOf(base), measure).fit);
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fits)));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 4. where each screen's words rest (centred across, in the upper part) and where its drips hang
  const cx = box.x + box.w / 2;
  const bottom = region.y + region.height;
  units.forEach(unit => {
    let size = sizes.get(lineOf(unit))!;
    let toks = toksOf(unit);
    let { laid, fit } = arrange(toks, size, fitOf(size), measure);
    if (fit < 1 - 1e-9) {
      toks = breakLong(toks, size, box.w, measure);
      ({ laid, fit } = arrange(toks, size, fitOf(size), measure));
      if (toks.length > 3) {
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowW([...last, t], size, measure) <= box.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, measure);
        fit = fitOf(size)(laid);
      }
      if (fit < 1) {
        // the floor holds: a word that does not fit at it was broken above
        size = Math.max(floor, size * fit);
        laid = shapeOf(laid.rows, size, measure);
      }
    }
    unit.size = size;
    const below = Math.max(ROOM.caps * CAP * size, ROOM.share * box.h);
    // the words in the part above the drips' room (or at the top, where the region is too short for both)
    const top = clamp(box.y + (box.h - below - laid.height) / 2, box.y, Math.max(box.y, box.y + box.h - laid.height));
    const pieces: Piece[][] = unit.words.map(() => []);
    laid.rows.forEach((row, r) => {
      let x = cx - rowW(row, size, measure) / 2;
      const y = top + r * PITCH * size;
      for (const t of row) {
        const w = measure(t.text, size);
        pieces[t.word].push({ text: t.text, x, y, w, size, baseline: y + ASC * size, row: r });
        x += w + GAP * size;
      }
    });
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const flat = pieces.flat();
    const x0 = Math.min(...flat.map(p => p.x));
    const y0 = Math.min(...flat.map(p => p.y));
    const x1 = Math.max(...flat.map(p => p.x + p.w));
    const y1 = Math.max(...flat.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const lastRow = Math.max(...flat.map(p => p.row));
    const baseline = Math.max(...flat.filter(p => p.row === lastRow).map(p => p.baseline));
    unit.below = bottom - baseline;
    unit.slots = slotsOf(o, unit, lastRow, measure, bottom);
  });
  return { units, o, region, frame, dropped };
};

/**
 * Where a screen's drips hang and when each drip of each spot grows and lets go. Only the bottom row drips (an upper
 * row's drips would hang into the row under it). The spots are the feet of its letters (FEET), as many as `drips`, a
 * marked word's first (it carries the screen's longest drip), the rest picked at random and spread apart. A spot's drips
 * run one after another until the screen starts to leave (cut: the hanging drip goes with it; melting or dragged away:
 * it lets go of its bead then).
 */
const slotsOf = (o: Options, u: Unit, row: number, measure: Measure, bottom: number): Slot[] => {
  const cap = CAP * u.size;
  const stem = STEM * u.size;
  type Spot = { x: number; span: number; word: number; marked: boolean; baseline: number };
  const spots: Spot[] = [];
  u.words.forEach((w, k) =>
    w.pieces
      .filter(pc => pc.row === row)
      .forEach(pc => {
        let at = pc.x;
        for (const c of clusters(pc.text)) {
          const adv = measure(c, pc.size);
          for (const [a, b] of feetOf(c).spans) spots.push({ x: at + adv * ((a + b) / 2), span: adv * (b - a), word: k, marked: w.marked, baseline: pc.baseline });
          at += adv;
        }
      }),
  );
  if (!spots.length) return [];
  const r = rng(u.seed ^ 0x9e3779b9);
  const order = spots.map((s, i) => ({ s, k: (s.marked ? -1 : 0) + r(), i })).sort((a, b) => a.k - b.k);
  const chosen: Spot[] = [];
  for (const { s } of order) if (chosen.length < o.drips && chosen.every(c => Math.abs(c.x - s.x) >= 1.5 * stem)) chosen.push(s);
  for (const { s } of order) if (chosen.length < o.drips && !chosen.includes(s) && chosen.every(c => Math.abs(c.x - s.x) >= 0.6 * stem)) chosen.push(s);
  chosen.sort((a, b) => a.x - b.x);
  const end = u.leave === 'cut' ? u.gone : u.exit;
  return chosen.flatMap((s, i) => {
    const q = rng(u.seed + 7919 * (i + 1));
    const width = Math.min(lerp(DRIP.width[0], DRIP.width[1], q()) * stem, 0.9 * s.span);
    const bead = DRIP.bead * width;
    const room = bottom - s.baseline - 2.5 * bead;
    const longest = Math.min(DRIP.longest * (s.marked ? DRIP.marked : 1) * cap, room);
    if (longest < 0.3 * cap) return [];
    const k = lerp(0.8, 1.2, q());
    const g = DRIP.grow * k * o.speed * cap;
    const a = DRIP.accel * k * o.speed * cap;
    const cycles: Cycle[] = [];
    let from = u.start;
    let head = Math.min(lerp(DRIP.head[0], DRIP.head[1], q()) * cap, 0.5 * longest);
    for (let guard = 0; from < end - 1e-9 && guard < 200; guard++) {
      const length = Math.max(head + 0.05 * cap, lerp(DRIP.release[0], DRIP.release[1], q()) * longest);
      // head + g τ + a τ² = length
      const tau = (-g + Math.sqrt(g * g + 4 * a * (length - head))) / (2 * a);
      let release = from + tau;
      let at = length;
      if (release >= end) {
        if (u.leave === 'cut') {
          cycles.push({ from, head, release: Infinity, length: Infinity, speed: 0, g, a, bead: false });
          break;
        }
        // melting or dragged away: it lets go as the screen starts to leave
        release = end;
        at = head + g * (end - from) + a * (end - from) ** 2;
      }
      // a drip barely begun when the screen leaves pulls back into its letter with no bead
      cycles.push({ from, head, release, length: at, speed: g + 2 * a * (release - from), g, a, bead: at >= 0.3 * cap });
      from = release + DRIP.retract + lerp(DRIP.rest[0], DRIP.rest[1], q());
      head = 0;
    }
    return [{ x: s.x, baseline: s.baseline, width, span: s.span, longest, word: s.word, cycles }];
  });
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A screen as it is drawn at a moment: its phase, its words' strength, how far it has slid down (px), how white-hot it is (0 to 1), and how far a smear has gone (0 to 1). */
export type UnitPose = { unit: Unit; phase: 'in' | 'rest' | 'out'; opacity: number; dy: number; heat: number; smear: number };

const TIE = 1e-7;
/** A screen's pose at song time t (null when it is not drawn). */
export const unitPose = (p: StylePlan, u: Unit, t: number): UnitPose | null => {
  // a frame on a plan time counts as after it (a sum of seconds may land a hair past the frame it is meant for)
  if (t < u.start - TIE || t >= u.gone - TIE || u.gone <= u.start) return null;
  const { frame } = p;
  const heat = u.hot ? clamp(1 - (t - u.start) / HOT.length) ** 1.5 : 0;
  if (t < u.whole - TIE) {
    // smeared in: the streaks pull up into the letters, which come up to full strength as they settle
    const q = clamp((t - u.start + frame) / (u.whole - u.start + frame));
    return { unit: u, phase: 'in', opacity: lerp(0.55, 1, q), dy: 0, heat, smear: 1 - q };
  }
  if (t < u.exit - TIE || u.leave === 'cut') return { unit: u, phase: 'rest', opacity: 1, dy: 0, heat, smear: 0 };
  const q = clamp((t - u.exit + frame) / Math.max(frame, u.gone - u.exit));
  if (u.leave === 'smear') return { unit: u, phase: 'out', opacity: 1 - q ** 1.5, dy: q * q * 0.35 * u.below, heat, smear: q };
  return { unit: u, phase: 'out', opacity: 1 - q * q, dy: DROP * CAP * u.size * q * q, heat, smear: 0 };
};

/** Every screen drawn at song time t (at a handover the old screen is gone on the frame the new one starts). */
export const posesAt = (p: StylePlan, t: number): UnitPose[] => p.units.flatMap(u => unitPose(p, u, t) ?? []);

/** A piece of text drawn at a moment, in frame px (the pose applied). */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; h: number; opacity: number; size: number; baseline: number; key: boolean };

/** Every piece of every word drawn at song time t. */
export const piecesAt = (p: StylePlan, t: number): Drawn[] =>
  posesAt(p, t).flatMap(pose => {
    const u = pose.unit;
    return u.words.flatMap((w, k) =>
      w.pieces.map(pc => ({ unit: u.id, word: k, text: pc.text, x: pc.x, y: pc.y + pose.dy, w: pc.w, h: pc.size, opacity: pose.opacity, size: pc.size, baseline: pc.baseline + pose.dy, key: w.key })),
    );
  });

/** What the style draws at song time t, in frame pixels: one box a piece of a word that shows, its pose applied; [] when nothing shows. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => piecesAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));

/** A drip's hanging length (px below the baseline) at song time t in its cycle, or null when that cycle is not hanging then. */
export const hangingAt = (c: Cycle, t: number): number | null => {
  if (t < c.from - TIE || t >= c.release - TIE) return null;
  const tau = t - c.from;
  return c.head + c.g * tau + c.a * tau * tau;
};

/**
 * A drip as drawn: its spot (x), where its top sits inside the letter (top, px), how far it hangs below the baseline (px),
 * its width, its neck's and its flare's widths and its bead's radius (px); `stub` when it is what is left after its bead
 * let go, pulling back into the letter.
 */
export type Drip = { x: number; top: number; baseline: number; length: number; width: number; neck: number; flare: number; bead: number; stub: boolean; slot: number };

/** The drips hanging from a screen at song time t (they move with its letters). */
export const dripsAt = (p: StylePlan, pose: UnitPose, t: number): Drip[] => {
  const u = pose.unit;
  const cap = CAP * u.size;
  const out: Drip[] = [];
  u.slots.forEach((s, i) => {
    for (const c of s.cycles) {
      let length = hangingAt(c, t);
      let stub = false;
      if (length === null && t >= c.release - TIE && t < c.release + DRIP.retract - TIE && Number.isFinite(c.length)) {
        length = DRIP.stub * c.length * (1 - clamp((t - c.release) / DRIP.retract)) ** 2;
        stub = true;
      }
      if (length === null || length <= 0.5) continue;
      const baseline = s.baseline + pose.dy;
      out.push({
        x: s.x,
        top: baseline - DRIP.overlap * cap,
        baseline,
        length,
        width: s.width,
        neck: DRIP.neck * s.width,
        flare: Math.min(DRIP.flare * s.width, s.span),
        bead: stub ? 0 : Math.min(DRIP.bead * s.width, Math.max(0.5 * s.width, (length + DRIP.overlap * cap) / 2.4)),
        stub,
        slot: i,
      });
    }
  });
  return out;
};

/** A bead falling at a moment: its centre and radius (px) and how much its fall stretches it (1 = round). */
export type Bead = { x: number; y: number; r: number; stretch: number; unit: string };

/** Every bead falling at song time t, from every screen: from its drip's tip at the moment it let go, faster and faster, off the region's bottom edge; none from its screen's limit on. */
export const beadsAt = (p: StylePlan, t: number): Bead[] => {
  const out: Bead[] = [];
  const bottom = p.region.y + p.region.height;
  for (const u of p.units) {
    if (t < u.start - TIE || t >= u.limit - TIE) continue;
    const cap = CAP * u.size;
    const fall = DRIP.fall * cap;
    u.slots.forEach(s => {
      for (const c of s.cycles) {
        if (!c.bead || !Number.isFinite(c.release) || t < c.release - TIE) continue;
        const tau = t - c.release;
        const r = DRIP.bead * s.width;
        // (a screen lets go of its drips as it starts to leave, before it slides)
        const y = s.baseline + Math.max(c.length - r, r) + c.speed * tau + 0.5 * fall * tau * tau;
        if (y - r > bottom) continue;
        out.push({ x: s.x, y, r, stretch: 1 + clamp((c.speed + fall * tau) / (12 * cap)) * 0.6, unit: u.id });
      }
    });
  }
  return out;
};

/**
 * The streaks of a smear at a moment: copies of the words slid `dx`, `dy` px and stretched `sy` times down from `oy` (the
 * words' top, so a copy never rises above them), at a strength relative to the letters', far to near; a split's two side
 * copies last.
 */
export type Streak = { dx: number; dy: number; sy: number; oy: number; alpha: number; colour: string };
export const smearAt = (p: StylePlan, pose: UnitPose, pal: Palette): Streak[] => {
  if (pose.smear <= 0) return [];
  const u = pose.unit;
  const cap = CAP * u.size;
  const k = pose.smear;
  const oy = u.block.y;
  const h = Math.max(1, u.block.h);
  // the room under the words' box to the region's edge (the box's bottom is DESC under the bottom row's baseline)
  const room = Math.max(0, u.below - DESC * u.size - pose.dy);
  const most = Math.min(SMEAR.reach * cap, room);
  // the drag is long at once and shortens as it pulls in (in), or grows fast as the words are dragged (out)
  const length = most * Math.sqrt(k);
  // in: as strong as it starts until it has pulled in; out: fading as the words go
  const fade = pose.phase === 'in' ? 1 : 1 - k * k;
  const n = SMEAR.copies;
  const out: Streak[] = [];
  for (let i = n; i >= 1; i--) {
    const d = (length * i) / n;
    out.push({
      dx: 0,
      dy: (1 - SMEAR.stretch) * d,
      sy: 1 + (SMEAR.stretch * d) / h,
      oy,
      alpha: clamp(SMEAR.strength * (1 - (i - 1) / n) ** 0.6 * fade),
      colour: pal.streaks[Math.min(pal.streaks.length - 1, Math.floor((pal.streaks.length * (i - 1)) / n))],
    });
  }
  if (pal.split) {
    // the colour split: strong while the smear is young (in: its first half; out: its first 0.4, gone by 0.7)
    const e = pose.phase === 'in' ? clamp((k - 0.4) / 0.2) : Math.min(clamp(k / 0.08), clamp((0.7 - k) / 0.3));
    if (e > 0) {
      const dx = SMEAR.split * u.size * e;
      const d = 0.5 * cap * e;
      out.push(
        { dx: -dx, dy: (1 - SMEAR.stretch) * d, sy: 1 + (SMEAR.stretch * d) / h, oy, alpha: SMEAR.splitAlpha, colour: pal.split[0] },
        { dx, dy: (1 - SMEAR.stretch) * d, sy: 1 + (SMEAR.stretch * d) / h, oy, alpha: SMEAR.splitAlpha, colour: pal.split[1] },
      );
    }
  }
  return out;
};

/** The colour drift inside the letters at song time t: the bands' angle (degrees) and how far they have drifted (px), for the two layers. */
export const marbleAt = (u: Unit, t: number): { angle: number; shift: number; angle2: number; shift2: number; period: number } => {
  const r = rng(u.seed ^ 0x51ed270b);
  const ph = r() * 6.283;
  return {
    angle: 35 + MARBLE.swing * Math.sin(6.283 * MARBLE.rate * t + ph),
    shift: MARBLE.drift * u.size * t,
    angle2: -55 + MARBLE.swing * Math.sin(6.283 * MARBLE.rate * 1.3 * t + ph + 2),
    shift2: -0.7 * MARBLE.drift * u.size * t,
    period: MARBLE.period * u.size,
  };
};
