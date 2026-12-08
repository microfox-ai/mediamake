// bloom-pulse's plan: a held, centred stack of heavy capitals (a block of 1 to 4 rows) with a hot glow round the
// letters that swells on the beat and breathes between beats. Its rows appear in place as they are sung; at a
// handover the next block takes the stack's places row by row (a word swapping in place), and the picture is shown as
// its negative in stretches that begin and end on marked words (about half the time at the default), the letters
// turning with it. Pure, with no JSX, so it is tested in node
// with a stand-in measure; index.tsx only draws what `poseAt` gives for the frame.
//
// How the times are worked out:
// - A block is a line, or a piece of a long line (cut so its words keep a readable size in at most 4 rows). A row is
//   one to three words of one line sung within 0.4 s of each other: it appears as its first word is sung, so no word
//   shows more than 0.4 s early. Where a block would be whole for under 0.25 s, its later rows appear a little early
//   (never past 0.4 s), and where that is not enough, the next line joins it as more rows (a fast chant stacks).
// - A block shows from its first word until the next block's first word, or after its line for its hold. Blocks that
//   follow each other with the same number of rows keep one grid (the same size and row places): at the handover the
//   old block's rows that the new one does not share dip to 0.4 just before the new block's first word (PRE, once the
//   old block was whole) and fade out over GO (0.15 s) from it, each gone at once when the new row in its place appears (a hard swap, never two words cross-fading in one place), and
//   each new row appears in its place as it is sung; a row whose words are the same in both stays, so in a chant that
//   changes one word only that word swaps. Otherwise (or with `swap` off) the old block is gone as the new one's first
//   word lands.
// - The picture turns at a marked word as it lands, or on a strong beat, at most once a second, and it is
//   back to the picture as it is before each stretch of lines ends (the timing half, `turnsOf`, needs no measure, so
//   `picture` gives exactly what the scene draws).
// - The glow rests, breathes slowly, and swells on every second beat or so (on the sung lines without beats); a marked
//   word that takes the key colour gets the biggest swell. On the turned (light) picture it rests stronger and wider,
//   so the ring round the dark letters reads at rest, and a swell there goes to full strength and widens the ring; the
//   change between the two rides the turn. Swells, turns and key-colour arrivals together come at most 3 times in any
//   second. The glow never gets so strong next to the letters that they lose their edge on it.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Face, type Invert, type Options } from './options.ts';

/** A block is whole (every row at full strength) at least this long, s, where the song allows. */
export const WHOLE = 0.25;
/** No word shows more than this before it is sung, s. */
export const EARLY = 0.4;
/** Words this far apart or more never share a row, nor do lines join across such a gap, s. */
export const NEVER_JOIN = 0.5;
/** How late a word may be readable after it is sung, s. */
export const LATENESS = 0.2;
/** The most rows in a block, and words in a row. */
export const MAX_ROWS = 4;
const ROW_WORDS = 3;
/** A row fades in over this, s (a few frames). */
export const FADE_IN = 0.06;
/** A block fades out over this before a gap, s, at most. */
const FADE_GAP = 0.3;
/**
 * At a handover in place, the old rows the new block does not share fade out over this from the new block's first
 * word, s (linearly: half strength at half of it). None waits at a faint level.
 */
export const GO = 0.15;
/**
 * They are already down to AT_HANDOVER on the frame the new block's first word is drawn: they dip from full over PRE
 * before it, never starting before the old block has been whole its 0.25 s (with no room left the dip is the step to
 * AT_HANDOVER on that frame), then fade from there to nothing over GO. So an old row and
 * a new one are never both at half strength or more, even for a frame.
 */
export const PRE = 0.05;
export const AT_HANDOVER = 0.4;
/** A new row shows at least this strong from its first frame (its fade-in starts there, never at nothing). */
const FIRST_FRAME = 0.2;
/**
 * A block with nothing after it stays at least this long from its start, and never longer than AFTER_LINE after its
 * line; it is held on to the next block when that one starts within AFTER_LINE of its line's end.
 */
const DWELL = 1;
const AFTER_LINE = 1.8;
/** Words are never drawn smaller than this share of the region's shorter side; a long line is cut to keep READ. */
export const FLOOR = 0.045;
const READ = 0.07;
/** Blocks share a grid only while that keeps each at least this share of the size it would have alone. */
const CHAIN = 0.72;
/** A row's box is LH sizes tall (capitals are about 0.7 of the size); rows sit PITCH sizes apart, a tight stack. */
export const LH = 0.78;
export const PITCH = 0.8;
/** Room kept inside the region's edge for the fade and for the glow, as parts of its shorter side. */
const EDGE = 0.06;
const GLOW_ROOM = 0.06;

/** The glow: its strength at rest, the slow breath round it, and a swell's peak (a beat's, a marked word's). */
export const REST = 0.38;
/**
 * On the turned (light) picture the glow rests at REST_LIGHT and is LIGHT_BLUR times as wide, so the ring round the
 * dark letters reads at rest as in the reference; a swell there rises the same share of the way to full strength.
 */
export const REST_LIGHT = 0.85;
export const LIGHT_BLUR = 1.3;
/**
 * There the strength has little room left, so a swell shows mainly as the ring widening: at a swell's peak the glow's
 * strength goes to full and its width grows by WIDEN_BEAT (a beat) or WIDEN_KEY (a marked word) of the rest width, in
 * step with the swell's rise and fall.
 */
export const WIDEN_BEAT = 0.3;
export const WIDEN_KEY = 0.55;
const BREATH = 0.05;
const BREATH_PERIOD = 2.4;
export const BEAT_PEAK = 0.72;
export const KEY_PEAK = 1;
/** A swell rises over RISE and falls back over FALL, s; swells are at least SWELL_GAP apart. */
export const RISE = 0.16;
export const FALL = 0.6;
export const SWELL_GAP = 0.9;
/** The blurred letters' strength is multiplied by this before it is coloured (a blurred edge is half strength). */
export const GAIN = 1.6;
/**
 * The letters keep at least this contrast with the glow right beside them, taken at the glow's full alpha (where the
 * blurred letters of a dense stack add up, the filter's alpha is 1 and its colour runs to the core colour).
 */
export const EDGE_CONTRAST = 1.8;

/** Turns of the picture: at least TURN_GAP apart (a strong beat waits BEAT_TURN_GAP), 'beats' at least FAST_TURN_GAP. */
export const TURN_GAP = 1;
const BEAT_TURN_GAP = 2;
const FAST_TURN_GAP = 0.34;
/** A beat at least this strong is a strong beat. */
const STRONG = 0.6;
/** A stretch with no line for longer than this ends a run of the picture's turns. */
const QUIET = 2;
/** The picture does not turn in the first START_IN of a run, and is back as it is BACK before the run ends, s. */
const START_IN = 0.2;
const BACK = 0.25;
/** Swells, turns and key-colour arrivals together: at most this many in any second. */
export const CHANGES = 3;
/** The window they are counted over, s: a second and a little more, so a frame's rounding never makes it 4. */
const WINDOW = 1.1;

const FACES: Face[] = ['rounded', 'block'];
const INVERTS: Invert[] = ['calm', 'beats', 'off'];
/** The font each face loads, and its weight. */
export const FONT_OF: Record<Face, { family: string; weight: number }> = {
  rounded: { family: 'Rubik', weight: 900 },
  block: { family: 'Archivo Black', weight: 400 },
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};

// ---------------------------------------------------------------------------------------------------------------
// Colours

type RGB = [number, number, number];
/** A #rgb or #rrggbb colour as 0..1 channels, or null. */
export const parseColour = (c: string): RGB | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
};
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * k) as RGB;
const BLACK: RGB = [0, 0, 0];
const WHITE: RGB = [1, 1, 1];

/**
 * The glow's colour where the blurred letters are `a` strong (0 far out, 1 inside a letter): from the outer colour to
 * the colour close to the letters. The scene's filter draws the same ramp.
 */
export const rampAt = (o: Settled, a: number): RGB => mix(o.rgb.colour, o.rgb.core, clamp(a));

/** Where the filter's alpha reaches 1 (blurred strength 1 / GAIN) and above: the colours the glow has at full alpha. */
const FULL_FROM = 1 / GAIN;
/**
 * The lowest contrast of `ink` with the glow at strength `s` at its full alpha, over a ground: the glow there is the ramp
 * from where its alpha reaches 1 to the core colour, laid over the ground at `s`.
 */
export const edgeContrast = (o: Settled, ink: RGB, ground: RGB, s: number): number => {
  let low = Infinity;
  for (let i = 0; i <= 16; i++) low = Math.min(low, contrast(ink, mix(ground, rampAt(o, FULL_FROM + ((1 - FULL_FROM) * i) / 16), s)));
  return low;
};
/** The letters' colours on the picture as it is, or turned: plain and marked. */
export const inksOf = (o: Settled, turned: boolean): RGB[] => (turned ? [o.rgb.dark, o.rgb.keyOnLight] : [o.rgb.ink, o.rgb.key]);
export const GROUNDS = { black: BLACK, grey: [0.5, 0.5, 0.5] as RGB, white: WHITE };
/**
 * The strongest the glow may be (0 to 1) for the letters to keep EDGE_CONTRAST with it right beside them at its full
 * alpha, on the picture as it is (taken as black: the style needs a dark picture) or turned (taken as white), for the
 * plain letters and a marked word.
 */
export const glowCap = (o: Settled, turned: boolean): number => {
  const ground = turned ? WHITE : BLACK;
  const inks = inksOf(o, turned);
  const ok = (s: number) => inks.every(ink => edgeContrast(o, ink, ground, s) >= EDGE_CONTRAST);
  if (ok(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
};

// ---------------------------------------------------------------------------------------------------------------
// Options

/** The options as the plan trusts them: kinds, choices, ranges and colours checked, a wrong one giving the default's. */
export type Settled = Options & { rgb: { colour: RGB; core: RGB; ink: RGB; dark: RGB; key: RGB; keyOnLight: RGB } };
export const settle = (options: unknown): Settled => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  const colour = (v: string, dv: string) => (parseColour(v) ? v : dv);
  const s: Options = {
    ...o,
    face: FACES.includes(o.face) ? o.face : d.face,
    invert: INVERTS.includes(o.invert) ? o.invert : d.invert,
    size: o.size >= 0.05 && o.size <= 0.6 ? o.size : d.size,
    hold: o.hold >= 0 && o.hold <= AFTER_LINE ? o.hold : d.hold,
    bloom: {
      colour: colour(o.bloom.colour, d.bloom.colour),
      core: colour(o.bloom.core, d.bloom.core),
      size: o.bloom.size >= 0 && o.bloom.size <= 0.6 ? o.bloom.size : d.bloom.size,
    },
    ink: colour(o.ink, d.ink),
    dark: colour(o.dark, d.dark),
    key: colour(o.key, d.key),
    keyOnLight: colour(o.keyOnLight, d.keyOnLight),
  };
  const rgb = (c: string) => parseColour(c)!;
  return { ...s, rgb: { colour: rgb(s.bloom.colour), core: rgb(s.bloom.core), ink: rgb(s.ink), dark: rgb(s.dark), key: rgb(s.key), keyOnLight: rgb(s.keyOnLight) } };
};

/** The room the region's edge fade takes (RegionClip), px. */
export const edgeOf = (region: Region): number => Math.min(EDGE * Math.min(region.width, region.height), region.width / 4, region.height / 4);

// ---------------------------------------------------------------------------------------------------------------
// Words

/** A sung word: its text, the time it is sung (never before the word before it), its line and whether it is marked. */
export type W = { text: string; s: number; hero: boolean; lineId: string; line: number; first: boolean };

/** Which words of a line its htmlText marks with <b>; none when the marks cannot be lined up with the words. */
const heroMarks = (line: LyricLine, count: number): boolean[] => {
  const none = Array.from({ length: count }, () => false);
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<b>/i.test(html)) return none;
  const marked: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
  }
  return marked.length === count ? marked : none;
};

/** The lines with text, in time order. */
const shownLines = (lines: LyricLine[]) => [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
export const wordsOf = (lines: LyricLine[]): W[] => {
  const out: W[] = [];
  let last = -Infinity;
  shownLines(lines).forEach((line, li) => {
    const timed = (line.words ?? []).filter(w => w.text.trim() && Number.isFinite(w.start));
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = heroMarks(line, texts.length);
    const step = Math.max(0, line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const s0 = timed.length ? timed[i].start : line.start + i * step;
      last = Math.max(last, Math.max(0, s0));
      out.push({ text, s: last, hero: marks[i], lineId: line.id, line: li, first: i === 0 });
    });
  });
  return out;
};

// ---------------------------------------------------------------------------------------------------------------
// The picture's turns (no measure needed)

export type Turn = { t: number; tone: PictureWant };
/** A stretch of the part's lines with no other part's line and no long silence between them. */
type Run = { from: number; to: number };

/** The runs of the part's own lines: split where another part's line comes between, or nothing is sung for QUIET. */
const runsOf = (lines: LyricLine[], manifest: Manifest): Run[] => {
  const mine = shownLines(lines);
  const ids = new Set(mine.map(l => l.id));
  const others = (manifest.lyrics ?? []).filter(l => !ids.has(l.id) && l.text.trim()).map(l => l.start);
  const runs: Run[] = [];
  mine.forEach((l, i) => {
    const prev = mine[i - 1];
    const split = !prev || l.start - runs[runs.length - 1].to > QUIET || others.some(s => s > prev.start + 1e-9 && s < l.start + 1e-9);
    if (split) runs.push({ from: l.start, to: l.end });
    else runs[runs.length - 1].to = Math.max(runs[runs.length - 1].to, l.end);
  });
  return runs;
};

/** The beats as times and strengths. */
const beatsOf = (manifest: Manifest) =>
  (manifest.beats?.list ?? [])
    .filter(b => Number.isFinite(b?.t))
    .map(b => ({ t: b.t, strength: Number.isFinite(b.strength) ? b.strength : 0.5 }))
    .sort((a, b) => a.t - b.t);

/**
 * When the picture turns, and to what: within each run it starts as it is, turns to light (the letters to dark) and back
 * at the candidates the setting gives, each at least its gap after the turn before, and is back as it is BACK before the
 * run ends (a turn to light is only taken where there is room to turn back). 'calm': a marked word as it is sung (at
 * least TURN_GAP after the last turn), a strong beat (BEAT_TURN_GAP), or, on a song with neither marks nor beats, a
 * line's first word (BEAT_TURN_GAP). 'beats': every beat, or every line's first word without beats (FAST_TURN_GAP).
 */
export const turnsOf = (lines: LyricLine[], options: unknown, manifest: Manifest): Turn[] => {
  const o = settle(options);
  if (o.invert === 'off') return [];
  const words = wordsOf(lines);
  const beats = beatsOf(manifest);
  const marked = words.filter(w => w.hero);
  const starts = words.filter(w => w.first).map(w => w.s);
  type Cand = { t: number; gap: number };
  let cands: Cand[];
  if (o.invert === 'beats') cands = (beats.length ? beats.map(b => b.t) : starts).map(t => ({ t, gap: FAST_TURN_GAP }));
  else {
    cands = marked.map(w => ({ t: w.s, gap: TURN_GAP }));
    cands.push(...beats.filter(b => b.strength >= STRONG).map(b => ({ t: b.t, gap: BEAT_TURN_GAP })));
    if (!marked.length && !beats.length) cands.push(...starts.map(t => ({ t, gap: BEAT_TURN_GAP })));
  }
  cands.sort((a, b) => a.t - b.t || a.gap - b.gap);
  const turns: Turn[] = [];
  for (const run of runsOf(lines, manifest)) {
    const latest = run.to - BACK;
    let light = false;
    let last = -Infinity;
    for (const c of cands) {
      if (c.t < run.from + START_IN - 1e-9 || c.t > latest + 1e-9) continue;
      if (c.t - last < c.gap - 1e-9) continue;
      if (!light && c.t + TURN_GAP > latest + 1e-9) continue;
      light = !light;
      last = c.t;
      turns.push({ t: c.t, tone: light ? 'light' : null });
    }
    if (light) {
      // back as it is: on the next word or beat once the turn has held TURN_GAP, else at the latest moment
      const from = last + TURN_GAP;
      const next = [...words.map(w => w.s), ...beats.map(b => b.t)].filter(t => t >= from - 1e-9 && t <= latest + 1e-9).sort((a, b) => a - b)[0];
      turns.push({ t: next ?? latest, tone: null });
    }
  }
  return turns;
};

/** The picture the style wants at song time t, from the turns. */
export const toneAt = (turns: Turn[], t: number): PictureWant => {
  let tone: PictureWant = null;
  for (const c of turns) {
    if (c.t > t + 1e-9) break;
    tone = c.tone;
  }
  return tone;
};

/** The style's picture: the picture as it is, or turned to light while the letters are dark. */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const turns = turnsOf(lines, options, manifest);
  return (t: number): PictureWant => toneAt(turns, t);
};

// ---------------------------------------------------------------------------------------------------------------
// Blocks and rows

/** A row of a block as laid out: its words (indices into the plan's words), text, box and when it appears. */
export type Row = {
  words: number[];
  /** Per word: whether it takes the key colour. */
  keys: boolean[];
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** When it appears (fades in from here; a kept row is already there). */
  on: number;
  /** It stays from the block before, the same words in the same place: it neither fades in nor counts as arriving. */
  kept: boolean;
  /** It fades out over GO once its block has handed over in place (the new block does not share it). */
  leaves: boolean;
  /** When the new row in its place appears: a leaving row is gone from then (a hard swap, never a cross-fade). */
  takenAt: number;
};
export type Block = {
  id: string;
  index: number;
  rows: Row[];
  size: number;
  from: number;
  to: number;
  fadeOut: number;
  lineIds: string[];
  /** It hands over to the next block in place (same grid): the rows the next one does not share fade out over GO. */
  swaps: boolean;
  /** Where those rows start their dip to AT_HANDOVER (at most PRE before `to`, never before the block was whole). */
  dipFrom: number;
};
export type Swell = { t: number; peak: number };
export type StylePlan = {
  blocks: Block[];
  words: W[];
  turns: Turn[];
  swells: Swell[];
  keyArrivals: number[];
  o: Settled;
  region: Region;
  fps: number;
  floor: number;
  caps: { plain: number; turned: number };
};

/** Cut a line's words into `k` pieces of near even counts, each cut moved to the widest pause within a word of it. */
const splitLine = (words: number[], ws: W[], k: number): number[][] => {
  const n = words.length;
  const cuts: number[] = [];
  for (let j = 1; j < k; j++) {
    const even = Math.round((j * n) / k);
    let best = even;
    for (const c of [even - 1, even, even + 1])
      if (c > (cuts.at(-1) ?? 0) && c < n && ws[words[c]].s - ws[words[c - 1]].s > ws[words[best]].s - ws[words[best - 1]].s + 1e-9) best = c;
    cuts.push(Math.max((cuts.at(-1) ?? 0) + 1, Math.min(n - 1, best)));
  }
  const out: number[][] = [];
  let from = 0;
  for (const c of [...cuts, n]) {
    out.push(words.slice(from, c));
    from = c;
  }
  return out.filter(s => s.length);
};

/**
 * The plan for a part's lines. An option of the wrong kind falls back to its default. A block is gone before the next
 * line of another part (manifest.lyrics) less 0.2 s and a frame, and by the song's last frame, but never before its
 * last row has been whole for WHOLE.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = settle(options);
  const frame = 1 / fps;
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const cap = Math.max(floor, o.size * short);
  const pad = edgeOf(region) + GLOW_ROOM * short;
  const box = { x: region.x + pad, y: region.y + pad, w: Math.max(1, region.width - 2 * pad), h: Math.max(1, region.height - 2 * pad) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame - 1e-6;
  const show = (t: string) => (o.allCaps ? t.toUpperCase() : t);
  const words = wordsOf(lines);
  const n = words.length;
  const unit = (text: string) => Math.max(1e-6, measure(text, 100) / 100);
  const textOf = (ids: number[]) => show(ids.map(i => words[i].text).join(' '));
  /** The biggest size rows of these texts fit at, in the box. */
  const fitOf = (texts: string[]) => {
    const tall = LH + PITCH * (texts.length - 1);
    return Math.min(cap, box.h / tall, ...texts.map(t => box.w / unit(t)));
  };

  // the next line of another part after a word's line: a block ending with that word is gone 0.2 s and a frame before it
  const lyrics = [...(manifest.lyrics ?? [])].sort((a, b) => a.start - b.start);
  const mine = new Set(shownLines(lines).map(l => l.id));
  const lineById = new Map(shownLines(lines).map(l => [l.id, l]));
  const boundAfter = (lineId: string): number => {
    const own = lineById.get(lineId)!;
    const after = lyrics.find(l => l.start > own.start + 1e-9 && l.id !== own.id);
    return after && !mine.has(after.id) ? after.start - LATENESS - frame : Infinity;
  };

  // ---- a block's rows: the cut of its words into rows that keeps them biggest, and when each row appears
  type Layout = { rows: number[][]; size: number; ons: number[]; whole: number };
  /** When each row appears: as its first word is sung, or earlier (never past EARLY) so the block is whole for WHOLE. */
  const onsOf = (rows: number[][], next: number): number[] => {
    const start = words[rows[0][0]].s;
    const target = next - FADE_IN - WHOLE - 1.5 * frame;
    return rows.map(r => clamp(target, Math.max(start, words[r[r.length - 1]].s - EARLY), words[r[0]].s));
  };
  const memo = new Map<string, Layout | null>();
  /**
   * The best rows for words [i, j), the block after starting at word j (or another part's line bounding it): whole for
   * WHOLE where it can be, then biggest.
   */
  const layoutOf = (i: number, j: number): Layout | null => {
    const key = `${i},${j}`;
    if (memo.has(key)) return memo.get(key)!;
    const next = Math.min(j < n ? words[j].s : Infinity, boundAfter(words[j - 1].lineId));
    const m = j - i;
    if (m > MAX_ROWS * ROW_WORDS) {
      memo.set(key, null);
      return null;
    }
    let best: Layout | null = null;
    let bestKey: number[] = [];
    for (let mask = 0; mask < 1 << Math.max(0, m - 1); mask++) {
      const rows: number[][] = [];
      let ok = true;
      for (let k = i; k < j && ok; k++) {
        const bit = k > i && (mask & (1 << (k - i - 1))) !== 0;
        // a line's first word always starts a row (only the masks with its bit set are tried, so each cut is tried once)
        if (k > i && words[k].line !== words[k - 1].line && !bit) ok = false;
        else if (k === i || bit) rows.push([k]);
        else {
          const r = rows[rows.length - 1];
          ok = r.length < ROW_WORDS && words[k].s - words[k - 1].s < NEVER_JOIN - 1e-9 && words[k].s - words[r[0]].s <= EARLY + 1e-9;
          r.push(k);
        }
        if (rows.length > MAX_ROWS) ok = false;
      }
      if (!ok) continue;
      const size = fitOf(rows.map(textOf));
      const ons = onsOf(rows, next);
      const whole = next - (Math.max(...ons) + FADE_IN);
      // biggest, a little in favour of more rows (a word a row is the stack's own look)
      const k2 = [whole >= WHOLE - 1e-9 ? 0 : 1, -Math.round(size * (1 + 0.05 * (rows.length - 1)) * 2), rows.length];
      const d = best ? k2.findIndex((v, q) => v !== bestKey[q]) : -1;
      if (!best || (d >= 0 && k2[d] < bestKey[d])) {
        best = { rows, size, ons, whole };
        bestKey = k2;
      }
    }
    memo.set(key, best);
    return best;
  };

  // ---- each line cut into pieces that keep a readable size in at most MAX_ROWS rows
  const segments: [number, number][] = [];
  const target = Math.max(floor, Math.min(cap, READ * short));
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && words[j].line === words[i].line) j++;
    const ids = Array.from({ length: j - i }, (_, k) => i + k);
    let chosen: number[][] | null = null;
    let fallback: { pieces: number[][]; size: number } | null = null;
    for (let k = 1; k <= ids.length && !chosen; k++) {
      const pieces = splitLine(ids, words, k);
      const outs = pieces.map(p => layoutOf(p[0], p[p.length - 1] + 1));
      if (outs.some(x => !x)) continue;
      const least = Math.min(...outs.map(x => x!.size));
      if (least >= target - 1e-6) chosen = pieces;
      else if (!fallback || least > fallback.size + 1e-6) fallback = { pieces, size: least };
    }
    for (const p of chosen ?? fallback?.pieces ?? ids.map(x => [x])) segments.push([p[0], p[p.length - 1] + 1]);
    i = j;
  }

  // ---- blocks: a piece joins the block before only where that block would otherwise be whole for under WHOLE
  const canJoin = (a: [number, number], b: [number, number]) => {
    if (words[b[0]].s - words[a[1] - 1].s >= NEVER_JOIN - 1e-9) return false;
    const l = layoutOf(a[0], b[1]);
    return !!l && l.size >= floor - 1e-6;
  };
  const ranges: [number, number][] = [];
  for (const seg of segments) {
    const cur = ranges[ranges.length - 1];
    if (cur && layoutOf(cur[0], cur[1])!.whole < WHOLE - 1e-9 && canJoin(cur, seg)) cur[1] = seg[1];
    else ranges.push([...seg]);
  }
  // a block still too short joins the one before when that helps
  for (let k = ranges.length - 1; k > 0; k--) {
    const here = layoutOf(ranges[k][0], ranges[k][1])!;
    if (here.whole >= WHOLE - 1e-9) continue;
    const prev = ranges[k - 1];
    if (!canJoin(prev, ranges[k])) continue;
    const merged = layoutOf(prev[0], ranges[k][1])!;
    if (merged.whole > here.whole + 1e-9) {
      prev[1] = ranges[k][1];
      ranges.splice(k, 1);
    }
  }

  // ---- when each block shows
  const blocks: Block[] = ranges.map(([i, j], index) => {
    const lay = layoutOf(i, j)!;
    const lineIds = [...new Set(lay.rows.flat().map(k => words[k].lineId))];
    const rows: Row[] = lay.rows.map((r, q) => ({ words: r, keys: r.map(() => false), text: textOf(r), x: 0, y: 0, w: 0, h: 0, on: lay.ons[q], kept: false, leaves: false, takenAt: Infinity }));
    return { id: `${lineIds.join('+')}-${i}`, index, rows, size: lay.size, from: words[i].s, to: 0, fadeOut: 0, lineIds, swaps: false, dipFrom: 0 };
  });
  blocks.forEach((b, k) => {
    const next = blocks[k + 1];
    const lastOn = Math.max(...b.rows.map(r => r.on));
    const count = b.rows.reduce((c, r) => c + r.words.length, 0);
    const lastLine = lineById.get(b.lineIds[b.lineIds.length - 1])!;
    const lineEnd = Math.max(...b.lineIds.map(id => lineById.get(id)!.end));
    const readBy = lastOn + FADE_IN + WHOLE + frame;
    // the stack is held: through its hold, its reading time and DWELL, and on to the next block when that comes within
    // AFTER_LINE of its line's end
    const own = Math.min(Math.max(lineEnd + o.hold, lastOn + FADE_IN + 0.3 + 0.12 * count, b.from + DWELL), lineEnd + AFTER_LINE);
    const natural = next && next.from <= lineEnd + AFTER_LINE + 1e-9 ? Math.max(own, next.from) : own;
    const bound = boundAfter(lastLine.id);
    const nextFrom = next ? next.from : Infinity;
    b.to = Math.max(Math.min(readBy, songEnd), Math.min(natural, nextFrom, bound, songEnd));
    if (next && b.to > nextFrom) b.to = nextFrom;
    const handsOver = !!next && Math.abs(b.to - nextFrom) < 1e-9;
    b.fadeOut = handsOver ? 0 : Math.min(FADE_GAP, Math.max(0, b.to - readBy));
    b.dipFrom = Math.min(b.to, Math.max(b.to - PRE, readBy));
  });

  // ---- grids: blocks that hand over to each other with the same number of rows share one size and row places
  const fit = blocks.map(b => b.size);
  const chains: number[][] = [];
  blocks.forEach((b, k) => {
    const chain = chains[chains.length - 1];
    const prev = blocks[k - 1];
    if (o.swap && chain && prev && Math.abs(prev.to - b.from) < 1e-9 && prev.rows.length === b.rows.length) {
      const size = Math.min(...chain.map(c => fit[c]), fit[k]);
      if ([...chain, k].every(c => size >= CHAIN * fit[c] - 1e-9)) {
        chain.push(k);
        return;
      }
    }
    chains.push([k]);
  });
  for (const chain of chains) {
    const size = Math.min(...chain.map(c => fit[c]));
    for (const c of chain) {
      const b = blocks[c];
      b.size = size;
      const total = size * (LH + PITCH * (b.rows.length - 1));
      const top = box.y + (box.h - total) / 2;
      b.rows.forEach((r, q) => {
        r.w = measure(r.text, size);
        r.h = size * LH;
        r.x = box.x + (box.w - r.w) / 2;
        r.y = top + q * size * PITCH;
      });
    }
    // the handovers inside a chain: a row with the same words stays, the others fade out over GO
    for (let q = 0; q + 1 < chain.length; q++) {
      const a = blocks[chain[q]];
      const b = blocks[chain[q + 1]];
      a.swaps = true;
      a.rows.forEach((r, i) => {
        const nr = b.rows[i];
        if (nr.text === r.text) {
          nr.kept = true;
          nr.on = b.from;
        } else {
          r.leaves = true;
          r.takenAt = nr.on;
        }
      });
    }
  }

  // ---- the turns, then the key colour, then the swells: together at most CHANGES in any second
  const turns = turnsOf(lines, o, manifest);
  const events: number[] = turns.map(c => c.t);
  const fits = (t: number) => {
    const all = [...events, t].sort((a, b) => a - b).filter((x, i, arr) => i === 0 || x - arr[i - 1] > 1e-6);
    for (const a of all) if (a >= t - WINDOW - 1e-9 && a <= t + 1e-9 && all.filter(x => x >= a - 1e-9 && x < a + WINDOW - 1e-9).length > CHANGES) return false;
    return true;
  };
  const keyArrivals: number[] = [];
  const keyRows: { t: number; row: Row; block: Block }[] = [];
  for (const b of blocks)
    for (const r of b.rows) if (!r.kept && r.words.some(k => words[k].hero)) keyRows.push({ t: r.on, row: r, block: b });
  keyRows.sort((a, b) => a.t - b.t);
  for (const { t, row } of keyRows) {
    if (keyArrivals.filter(x => x > t - WINDOW + 1e-9 && x <= t + 1e-9).length >= CHANGES || !fits(t)) continue;
    keyArrivals.push(t);
    events.push(t);
    row.keys = row.words.map(k => words[k].hero);
  }
  // a kept row (the same words in the same place) keeps a key colour it had only where the new line marks that word
  // too: it never gains one (that would be an arrival nobody counted)
  for (const b of blocks)
    b.rows.forEach((r, q) => {
      if (r.kept) r.keys = blocks[b.index - 1].rows[q].keys.map((k, i) => k && words[r.words[i]].hero);
    });

  const swells: Swell[] = [];
  const visible = (t: number) => blocks.some(b => t >= b.from - 1e-9 && t < b.to - RISE);
  const trySwell = (t: number, peak: number) => {
    if (!visible(t) || swells.some(s => Math.abs(s.t - t) < SWELL_GAP - 1e-9) || !fits(t)) return;
    swells.push({ t, peak });
    events.push(t);
  };
  for (const t of keyArrivals) trySwell(t, KEY_PEAK);
  const beats = beatsOf(manifest);
  const beatTimes = beats.length ? beats.map(b => b.t) : blocks.flatMap(b => b.rows.filter(r => !r.kept && words[r.words[0]].first).map(r => r.on));
  for (const t of [...beatTimes].sort((a, b) => a - b)) trySwell(t, BEAT_PEAK);
  swells.sort((a, b) => a.t - b.t);

  return { blocks, words, turns, swells, keyArrivals, o, region, fps, floor, caps: { plain: glowCap(o, false), turned: glowCap(o, true) } };
};

// ---------------------------------------------------------------------------------------------------------------
// What shows at a moment

export type RowPose = {
  key: string;
  block: number;
  row: number;
  text: string;
  /** Per word: its text and whether it takes the key colour. */
  words: { text: string; key: boolean }[];
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  /** 0 to 1: how strongly it shows. */
  alpha: number;
  /** An old row leaving at a handover in place (fading out over GO, no glow, no key colour). */
  ghost: boolean;
  kept: boolean;
};
export type GlowPose = { strength: number; blur: number; x: number; y: number; w: number; h: number };
export type Pose = { rows: RowPose[]; glow: GlowPose | null; turned: boolean; tone: PictureWant };

/** A block's fade-out factor at t (1 before its exit). */
const outOf = (b: Block, t: number) => (b.fadeOut > 0 ? clamp((b.to - t) / b.fadeOut) : 1);

/** How strongly a row of block b shows at t: fading in (from FIRST_FRAME), full, fading out after a handover, or gone. */
export const rowAlpha = (b: Block, r: Row, t: number): { alpha: number; ghost: boolean } => {
  if (t < r.on - 1e-9) return { alpha: 0, ghost: false };
  const leaving = b.swaps && r.leaves;
  if (t < b.to - 1e-9) {
    const inn = r.kept ? 1 : Math.max(FIRST_FRAME, clamp((t - r.on) / FADE_IN));
    const dip = leaving && b.to - b.dipFrom > 1e-6 ? 1 - (1 - AT_HANDOVER) * clamp((t - b.dipFrom) / (b.to - b.dipFrom)) : 1;
    return { alpha: inn * outOf(b, t) * dip, ghost: false };
  }
  if (leaving && t < b.to + GO - 1e-9 && t < r.takenAt - 1e-9) return { alpha: AT_HANDOVER * (1 - (t - b.to) / GO), ghost: true };
  return { alpha: 0, ghost: false };
};

/** A swell's peak strength: on the turned picture every swell goes to full (it shows there mainly as the ring widening). */
export const peakOn = (peak: number, turned: boolean) => (turned ? 1 : peak);
/** The latest swell at t: how far up it is (0 at rest, 1 at its peak) and its peak. */
export const swellAt = (p: StylePlan, t: number): { env: number; peak: number } => {
  let env = 0;
  let peak = 0;
  for (const s of p.swells) {
    if (s.t > t + 1e-9) break;
    const k = t - s.t;
    env = k < RISE ? smooth(k / RISE) : k < RISE + FALL ? 1 - smooth((k - RISE) / FALL) : 0;
    peak = s.peak;
  }
  return { env, peak };
};
/**
 * The glow's strength at t (before its cap): at rest, breathing, and the latest swell rising or falling; on the turned
 * picture from its own rest to full.
 */
export const glowAt = (p: StylePlan, t: number, turned = false): number => {
  const rest = turned ? REST_LIGHT : REST;
  const breath = BREATH * Math.sin((2 * Math.PI * t) / BREATH_PERIOD);
  const { env, peak } = swellAt(p, t);
  return rest + breath + (env ? (peakOn(peak, turned) - rest) * env : 0);
};
/** How much wider than its strength alone makes it the glow is at t: LIGHT_BLUR on the turned picture, widening on a swell. */
export const widthAt = (p: StylePlan, t: number, turned: boolean): number => {
  if (!turned) return 1;
  const { env, peak } = swellAt(p, t);
  return LIGHT_BLUR * (1 + env * (peak >= KEY_PEAK - 1e-9 ? WIDEN_KEY : WIDEN_BEAT));
};

/** Everything drawn at song time t: the rows that show (their strength, colours), the glow and the picture's turn. */
export const poseAt = (p: StylePlan, t: number): Pose => {
  const tone = toneAt(p.turns, t);
  const turned = tone === 'light';
  const rows: RowPose[] = [];
  for (const b of p.blocks) {
    if (t < b.from - 1e-9 || t >= b.to + (b.swaps ? GO : 0) - 1e-9) continue;
    b.rows.forEach((r, q) => {
      const { alpha, ghost } = rowAlpha(b, r, t);
      if (alpha <= 1e-4) return;
      const ws = r.words.map((k, i) => ({ text: p.o.allCaps ? p.words[k].text.toUpperCase() : p.words[k].text, key: r.keys[i] && !ghost }));
      rows.push({ key: `${b.id}-${q}`, block: b.index, row: q, text: r.text, words: ws, x: r.x, y: r.y, w: r.w, h: r.h, size: b.size, alpha, ghost, kept: r.kept });
    });
  }
  const lit = rows.filter(r => !r.ghost);
  let glow: GlowPose | null = null;
  if (lit.length) {
    const size = Math.max(...lit.map(r => r.size));
    const strength = Math.min(glowAt(p, t, turned), turned ? p.caps.turned : p.caps.plain);
    const x0 = Math.min(...lit.map(r => r.x));
    const y0 = Math.min(...lit.map(r => r.y));
    const x1 = Math.max(...lit.map(r => r.x + r.w));
    const y1 = Math.max(...lit.map(r => r.y + r.h));
    glow = { strength, blur: size * p.o.bloom.size * (0.45 + 0.55 * strength) * widthAt(p, t, turned), x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return { rows, glow, turned, tone };
};

/** What the style draws at song time t, in frame pixels: one box a row that shows (also one fading out); [] when none. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h, text: r.text }));

/** The letters' colours at a pose: plain on the picture as it is, dark on the turned picture; a marked word's key colour. */
export const inkOf = (o: Settled, turned: boolean, accent?: string) => ({ ink: turned ? o.dark : o.ink, key: turned ? o.keyOnLight : (accent ?? o.key) });

export type { Measure };
