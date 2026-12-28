// grunge-hit's plan: which words share a screen, where they rest, how each screen is hit in (a burst of ink, a
// starburst, a stamp or a slam), the worn texture its letters carry while they hold, and how it decays or shatters
// where the song leaves room. Worked out once from the lines; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx only draws `poseAt` and `graphicsAt` for the current frame.
//
// Every mark (ink blots, the swipe's bristles, the starburst, the stamp's border, scuffs, scratches, dust, shards) is made here from
// a seed taken from the text, so the same frame draws the same way on every render.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FONT_NAMES, HITS, KEYS, type Options } from './options.ts';

/** A screen's hit starts this long before its first word is sung, s. */
export const LEAD = 0.03;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A screen never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a screen stands whole (every word sharp, at rest and at full strength), s. */
export const WHOLE = 0.25;
/** The most words a screen takes, whatever the singing. */
export const MOST_WORDS = 4;
/** The longest a screen's slam takes (from its hit to rest), s, by hit; fast singing shortens it to 2 frames. */
export const SLAM: Record<Options['hit'], number> = { splatter: 0.1, starburst: 0.1, stamp: 0.12, shatter: 0.12 };
/** How big a screen starts as it is hit (it slams down to 1), by hit; kept inside the region. */
export const PEAK: Record<Options['hit'], number> = { splatter: 1.22, starburst: 1.18, stamp: 1.35, shatter: 1.1 };
/** How far under its size a screen dips as it lands, before it comes to rest (the recoil of the hit; it is over when the slam is). */
export const RECOIL = 0.035;
/** The widest a screen's words are laid out is the region's width less its edges, over this: the room a full-width word keeps to be hit in bigger. */
export const SLAM_ROOM = 1.1;
/** The share of the slam a screen takes to come down and land; the rest is its recoil back to rest. */
export const LAND = 0.7;
/** A screen is blurred as it is hit, sharp as it lands: the blur at the hit, in sizes. */
export const HIT_BLUR: Record<Options['hit'], number> = { splatter: 0.022, starburst: 0.022, stamp: 0.022, shatter: 0.04 };
/** How far the letters' holes are blown open as a screen is hit (1 = the texture at rest): they close as it slams down. */
export const HOLE_IN: Record<Options['hit'], number> = { splatter: 1.8, starburst: 1.4, stamp: 1.7, shatter: 1 };
/** The jolt while a screen slams down, in sizes. */
export const SHAKE: Record<Options['hit'], number> = { splatter: 0.012, starburst: 0.016, stamp: 0.024, shatter: 0.02 };
/** Two offset copies of the letters, in other colours, while a screen slams down, in sizes (the starburst's misprint). */
export const FRINGE: Record<Options['hit'], number> = { splatter: 0.018, starburst: 0.035, stamp: 0, shatter: 0 };
/** How long a burst (the drops and stripes, the starburst, the stamp's blots, the chips) lasts from the hit, s. */
export const BURST = 0.25;
/** At most this many bursts start in any second: a screen past it slams in with its words alone. */
export const BURSTS_PER_SECOND = 2;
/** A screen leaving on its own (a gap after it) decays to speckle over this long, or shatters, s. */
export const OUT: Record<'decay' | 'shatter', number> = { decay: 0.35, shatter: 0.4 };
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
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
/** A hero word's size against its screen's other words (or a lone hero word's against its line's size). */
export const HERO_SCALE = 1.2;
/**
 * A hero word's outline, in sizes: none. An outline fills a stencil face's bridges and closes the S's openings (an S
 * reads as an 8) and runs letters together; a hero word's weight is its size (HERO_SCALE) and, marked, the key colour.
 */
export const HERO_STROKE = 0;
/** The most outline a drawn word may carry, in sizes (no outline at all). */
export const STROKE_LIMIT = 0;
/** A stripe or a starburst covers the words for at most this share of any 2 s of the video, counted at any strength. */
export const COVER_SHARE = 0.4;
/** The burst's shapes and drops are ink: a deep shade of a palette colour, at least this contrast against every word of the screen. */
export const INK_CONTRAST = 4;
/** The plain ink, where a colour can't be read. */
export const INK = '#141414';
/** Rows of a screen sit this many times the size apart. */
const PITCH = 1.04;
/** The room between words of a row, in sizes. */
const GAP = 0.28;
/** The stamp's border sits this far round the words, in sizes, drawn this thick. */
export const STAMP = { pad: 0.2, line: 0.055 };
/** The scratches crawl along themselves this fast, in sizes a second. */
export const CRAWL = 0.5;
/** How much of a word's box its scuffs cover at rest: none at texture 0, and the more at texture 1. */
export const COVER = { at0: 0, per: 0.06 };
/** The region a size is given for: 960 wide and 540 tall or taller (`sizeScale`). */
export const SIZE_REGION = { width: 960, height: 540 };
/** The style's own colours: the words' palette (one a screen), a cream word when the palette is off, a red key word. */
export const OWN = { palette: ['#f1e4c8', '#f6a531', '#3cc893', '#f47ba3', '#5ab9f2', '#e6e04a'], word: '#f1e4c8', key: '#ff2f2f' };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number, power = 3) => 1 - (1 - clamp(k)) ** power;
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
    size: within(o.size, 16, 600, d.size),
    hit: pick(HITS, o.hit, d.hit),
    texture: within(o.texture, 0, 1, d.texture),
    colourPerWord: o.colourPerWord,
    key: pick(KEYS, o.key, d.key),
    hold: within(o.hold, 0, 5, d.hold),
    colour: { word: colour(o.colour.word), key: colour(o.colour.key) },
  };
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The colours drawn: the palette a screen steps through (never holding the key colour), the word colour when the
 * palette is off, and the key colour (never the words' own).
 */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string }) => {
  const word = o.colour.word || colours?.word || OWN.word;
  let key = o.colour.key || colours?.hero || OWN.key;
  if (same(key, word)) key = same(word, OWN.key) ? '#ff8a00' : OWN.key;
  const palette = o.colourPerWord ? OWN.palette.filter(c => !same(c, key)) : [word];
  return { palette, word, key };
};

/** A word's outline in px at a size (a hero's: HERO_STROKE, which is none). */
export const strokeOf = (hero: boolean, size: number) => (hero ? HERO_STROKE * size : 0);

/** A colour's red, green and blue (0 to 1), or null when it isn't a hex or rgb() colour. */
const rgbOf = (s: string): [number, number, number] | null => {
  const v = s.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return [0, 1, 2].map(i => parseInt(h[i] + h[i], 16) / 255) as [number, number, number];
    if (h.length === 6 || h.length === 8) return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
    return null;
  }
  m = /^rgba?\(([^)]*)\)$/.exec(v);
  if (m) {
    const n = m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number);
    return n.length === 3 && n.every(Number.isFinite) ? (n.map(x => clamp(x / 255)) as [number, number, number]) : null;
  }
  return null;
};
const hexOf = (c: [number, number, number]) => `#${c.map(x => Math.round(clamp(x) * 255).toString(16).padStart(2, '0')).join('')}`;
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
/** A colour taken toward black (or toward white, behind dark words) until it has `min` contrast against every one of `against`. */
export const inkOf = (base: string, against: string[], min = INK_CONTRAST): string => {
  const c = rgbOf(base) ?? (rgbOf(INK) as [number, number, number]);
  const lums = against.map(luminance).filter((l): l is number => l !== null);
  if (!lums.length) return INK;
  // light words take a dark ink; dark words a light one (whichever way leaves more room)
  const lo = Math.min(...lums);
  const hi = Math.max(...lums);
  const dark = (lo + 0.05) / 0.05 >= 1.05 / (hi + 0.05);
  for (let k = 0; k <= 40; k++) {
    const f = k / 40;
    const mixed = hexOf(c.map(x => (dark ? x * (1 - f) : x + (1 - x) * f)) as [number, number, number]);
    if (against.every(a => contrast(mixed, a) >= min)) return mixed;
  }
  return dark ? '#000000' : '#ffffff';
};

/** The colours a screen is drawn in: its words' colour, its key colour when it shows, and its two inks for the burst. */
export const unitColours = (c: { palette: string[]; key: string }, o: Options, u: Pick<Unit, 'colour' | 'keyColour' | 'words'>) => {
  const n = c.palette.length;
  const at = (k: number) => c.palette[(((u.colour + k) % n) + n) % n];
  const word = at(0);
  const keyShows = o.key === 'colour' && u.keyColour && u.words.some(w => w.key);
  const against = keyShows ? [word, c.key] : [word];
  const mono = !o.colourPerWord;
  return {
    word,
    key: c.key,
    // with one word colour the burst is one ink too: the key colour, deepened until every word of the screen reads on it
    next: mono ? inkOf(c.key, [word]) : at(2),
    other: mono ? inkOf(c.key, [word]) : at(3),
    ink: inkOf(mono ? c.key : at(2), against),
    ink2: inkOf(mono ? c.key : at(3), against),
  };
};
export type ColourRole = 'word' | 'next' | 'other' | 'ink' | 'ink2';

/**
 * How a size given for a region 960 wide and 540 tall (or taller) is scaled to a region: by its width, or by its
 * height where it is lower than 9:16 of its width, so a short word fills about the same share of a narrow column, a
 * whole 16:9 frame and a small preview.
 */
export const sizeScale = (region: Region): number => Math.min(region.width / SIZE_REGION.width, region.height / SIZE_REGION.height);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- words

/** Letters and digits only, lower case. */
const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Small connecting words: never picked as a hero word on a line with no marks. */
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

/** The style's own hero on a line with no marks: its longest word of 5 letters or more that is not a small connecting word (a later one wins a tie). */
export const pickedHeroes = (words: string[]): boolean[] => {
  let best = -1;
  words.forEach((w, i) => {
    const n = [...bare(w)].length;
    if (n >= 5 && !STOP.has(bare(w)) && (best < 0 || n >= [...bare(words[best])].length)) best = i;
  });
  return words.map((_, i) => i === best);
};

/** A sung word of the stream: `key` marked in the lyric (it may take the key colour), `hero` bigger and heavier. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean; hero: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const marks = marksOf(line, words.map(w => w.text));
    // the marked words are the heroes; a line with none takes the style's own pick (which never takes the key colour)
    const heroes = marks.some(Boolean) ? marks : pickedHeroes(words.map(w => w.text));
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    let pushed = 0;
    words.forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, key: marks[k], hero: heroes[k] });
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
 * How long a screen's slam takes when `room` seconds pass from its hit to the next screen's: the hit's own, at most a
 * third of the room, and short enough to leave it 0.25 s whole; at least 2 frames.
 */
export const slamOf = (o: Options, room: number, frame: number) => clamp(Math.min(SLAM[o.hit], room / 3, room - aimOf(frame)), 2 * frame, SLAM[o.hit]);

/**
 * The screens: runs of words shown together. A word stands alone when, from its hit to the next screen's, there is room
 * for a slam of 2 frames and 0.25 s whole (0.333 s at 30 fps); otherwise it joins the words beside it, on one or two rows,
 * until the screen has that room. Of the ways to cut the song that meet this, it takes the one that leaves the most words
 * alone, then the one whose shared screens are smallest; it crosses a line break only where a screen would otherwise not
 * stand whole 0.25 s. A screen never takes a word sung 0.5 s or more after the word before it, a word it would draw more
 * than 0.4 s before it is sung, nor a fifth word; where no cut gives a screen its 0.25 s, the whole time gives way.
 */
export const unitsOf = (S: Sung[], o: Options, frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const room = next - startOf(i);
    const whole = room - slamOf(o, room, frame);
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    return 1e5 * Math.max(0, aim - whole) + (size > 1 ? size + 0.1 * (size - 1) : 0) + (size >= 4 ? 6 : 0) + 100 * breaks;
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
export type Pt = { x: number; y: number };
/** A piece of a word as laid out at rest (a long word that cannot fit breaks into pieces of whole letters). */
export type Piece = { text: string; x: number; y: number; w: number; size: number };
export type UnitWord = { text: string; sung: number; key: boolean; hero: boolean; pieces: Piece[] };
/** A hole in the letters' ink at rest (frame px, about the screen's rest position). */
export type Hole = { x: number; y: number; r: number };
/** A scratch across the letters: a dashed line that crawls along itself. */
export type Scratch = { x1: number; y1: number; x2: number; y2: number; width: number; dash: number[]; speed: number };
/** A speck of dust beside the words, drifting slowly. */
export type Speck = { x: number; y: number; r: number; vx: number; vy: number };
/** An ink drop of the splatter, a chip of the slam or a bit of confetti: where it lands and how big it is. */
export type Drop = { x: number; y: number; r: number; sat: { dx: number; dy: number; r: number }[] };
/** A shard of the screen as it shatters: its outline at rest, the way it flies and turns. */
export type Shard = { pts: Pt[]; cx: number; cy: number; vx: number; vy: number; fall: number; turn: number };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its hit starts, its slam's length, it is whole, its exit starts, it is gone. */
  start: number;
  slam: number;
  whole: number;
  exit: number;
  gone: number;
  /** A cut to the next screen, a decay to speckle, or a shatter. */
  leave: 'cut' | 'decay' | 'shatter';
  /** It arrives with its burst (false past the cap of 2 a second: it slams in with its words alone). */
  burst: boolean;
  words: UnitWord[];
  /** The size of its words, px (a hero word is bigger), and the box round all its words at rest. */
  size: number;
  block: Box;
  /** How big it starts as it is hit (kept inside the region). */
  peak: number;
  /** Its colour in the palette (one a screen), and whether its key words show the key colour (at most 3 changes a second). */
  colour: number;
  keyColour: boolean;
  /** Its marks, made from its seed: holes and scratches in the letters, dust round them, the burst and the shards. */
  holes: Hole[];
  scratches: Scratch[];
  specks: Speck[];
  drops: Drop[];
  stripes: Pt[][];
  star: Pt[];
  border: Pt[];
  shards: Shard[];
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; palette: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string; scale: number };
type Laid = { rows: Tok[][]; width: number; height: number };

const tokW = (t: Tok, size: number, measure: Measure) => measure(t.text, size * t.scale) + (t.scale > 1 ? 2 * strokeOf(true, size * t.scale) : 0);
const rowWidth = (row: Tok[], size: number, measure: Measure) => row.reduce((s, t) => s + tokW(t, size, measure), 0) + size * GAP * (row.length - 1);
const rowHeight = (row: Tok[], size: number) => Math.max(...row.map(t => t.scale)) * size;
const shapeOf = (rows: Tok[][], size: number, measure: Measure): Laid => ({
  rows,
  width: Math.max(...rows.map(r => rowWidth(r, size, measure))),
  height: rows.reduce((s, r) => s + rowHeight(r, size), 0) + (rows.length - 1) * size * (PITCH - 1),
});

/** The words in 1 to 3 rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, measure: Measure): { laid: Laid; fit: number } => {
  let best: { laid: Laid; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, measure);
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
    if (tokW(t, size, measure) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && tokW({ ...t, text: chunk + c }, size, measure) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

// ---------------------------------------------------------------- marks

/** A point kept inside a box. */
const inside = (p: Pt, b: Box): Pt => ({ x: clamp(p.x, b.x, b.x + b.w), y: clamp(p.y, b.y, b.y + b.h) });

/** A rough closed outline round a rectangle: its edges broken into short steps that wander a little. */
const roughRect = (b: Box, wander: number, r: () => number): Pt[] => {
  const pts: Pt[] = [];
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / Math.max(4, 6 * wander)));
    for (let s = 0; s < steps; s++) {
      const k = s / steps;
      const nx = -(y1 - y0);
      const ny = x1 - x0;
      const len = Math.hypot(nx, ny) || 1;
      const off = (r() - 0.5) * 2 * wander;
      pts.push({ x: lerp(x0, x1, k) + (nx / len) * off, y: lerp(y0, y1, k) + (ny / len) * off });
    }
  };
  side(b.x, b.y, b.x + b.w, b.y);
  side(b.x + b.w, b.y, b.x + b.w, b.y + b.h);
  side(b.x + b.w, b.y + b.h, b.x, b.y + b.h);
  side(b.x, b.y + b.h, b.x, b.y);
  return pts;
};

/** The marks of one screen, made from its seed, all inside `safe` (the region less a hair). */
const marksOf_ = (u: Unit, o: Options, safe: Box, seed: number) => {
  const r = rng(seed);
  const { block, size } = u;
  const cx = block.x + block.w / 2;
  const cy = block.y + block.h / 2;
  const tex = o.texture;

  // the wear, at the scale of the letters: scuffs where a print rubs off first, along the letters' tops and feet (a
  // short run of overlapping pits each), and a few nicks inside; until they cover the share of the words' box the
  // texture asks for (none at 0)
  const holes: Hole[] = [];
  const pieces = u.words.flatMap(w => w.pieces);
  const want = (COVER.at0 + COVER.per * tex) * block.w * block.h;
  let covered = 0;
  for (let k = 0; k < 60 && covered < want && pieces.length; k++) {
    const pc = pieces[Math.min(pieces.length - 1, Math.floor(r() * pieces.length))];
    const where = r();
    const edge = where < 0.84;
    // the capitals stand from about 0.15 to 0.85 of the piece's box
    const y0 = pc.y + pc.size * (where < 0.42 ? 0.16 + 0.07 * r() : edge ? 0.84 - 0.07 * r() : 0.3 + 0.4 * r());
    const rad = pc.size * (edge ? 0.022 + 0.026 * r() : 0.012 + 0.014 * r());
    const count = edge ? 3 + Math.floor(4 * r()) : 1 + Math.floor(2 * r());
    const slope = (r() - 0.5) * 0.3;
    let dx = 0;
    const x0 = pc.x + r() * pc.w;
    for (let i = 0; i < count; i++) {
      const rr = rad * (0.6 + 0.5 * r());
      holes.push({ x: x0 + dx, y: y0 + dx * slope, r: rr });
      covered += Math.PI * rr * rr;
      dx += rr * (0.9 + 0.6 * r());
    }
  }

  // scratches: a few long shallow hairlines across the words, dashed, crawling along themselves (none at texture 0)
  const scratches: Scratch[] = [];
  const nScratch = Math.round(4 * tex);
  for (let k = 0; k < nScratch; k++) {
    const angle = (r() - 0.5) * 0.7;
    const half = Math.hypot(block.w, block.h) * 0.6;
    const mx = block.x + r() * block.w;
    const my = block.y + r() * block.h;
    const dash = [size * (0.25 + 0.5 * r()), size * (0.1 + 0.3 * r()), size * (0.05 + 0.3 * r()), size * (0.2 + 0.3 * r())];
    scratches.push({
      x1: mx - Math.cos(angle) * half,
      y1: my - Math.sin(angle) * half,
      x2: mx + Math.cos(angle) * half,
      y2: my + Math.sin(angle) * half,
      width: size * (0.005 + 0.008 * r()),
      dash,
      speed: CRAWL * size * (r() < 0.5 ? -1 : 1) * (0.6 + 0.8 * r()),
    });
  }

  // dust: a few flecks of the print round the words, of mixed sizes, drifting slowly (none at texture 0; they stay
  // inside the region)
  const specks: Speck[] = [];
  const nSpeck = Math.round(10 * tex);
  for (let k = 0; k < nSpeck; k++) {
    const p = inside({ x: cx + (r() - 0.5) * block.w * 1.5, y: cy + (r() - 0.5) * (block.h + 1.2 * size) }, safe);
    specks.push({ x: p.x, y: p.y, r: size * (0.004 + 0.018 * r() ** 2), vx: (r() - 0.5) * 0.06 * size, vy: (r() - 0.3) * 0.06 * size });
  }

  // the burst's ink. The splatter is thrown in a direction from the middle of the words: a few big blots, each with a
  // ragged edge (lobes) and a tail of smaller drops strung out the way it flew, and a spray of fine drops flung further.
  // The slam's chips and the starburst's confetti are small drops round the words.
  const drops: Drop[] = [];
  if (o.hit === 'splatter') {
    const reachX = block.w / 2 + 0.45 * size;
    const reachY = block.h / 2 + 0.3 * size;
    // mostly sideways (the way a swipe goes), a little up or down
    const throwAt = (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.9;
    const nBlot = 4 + Math.floor(3 * r());
    for (let k = 0; k < nBlot; k++) {
      // most go with the throw, every third is flung back
      const a = throwAt + (r() - 0.5) * 1.5 + (k % 3 === 2 ? Math.PI : 0);
      const reach = 0.75 + 0.5 * r();
      const at = inside({ x: cx + Math.cos(a) * reachX * reach, y: cy + Math.sin(a) * reachY * reach }, safe);
      const rad = size * (0.05 + 0.07 * r());
      const sat: Drop['sat'] = [];
      const lobes = 3 + Math.floor(3 * r());
      for (let i = 0; i < lobes; i++) {
        const la = r() * Math.PI * 2;
        const d = rad * (0.55 + 0.35 * r());
        sat.push({ dx: Math.cos(la) * d, dy: Math.sin(la) * d, r: rad * (0.45 + 0.3 * r()) });
      }
      let d = rad * 1.1;
      let tr = rad * (0.45 + 0.15 * r());
      const tail = 3 + Math.floor(3 * r());
      for (let i = 0; i < tail; i++) {
        d += tr * (1.5 + r());
        sat.push({ dx: Math.cos(a) * d + (r() - 0.5) * tr, dy: Math.sin(a) * d + (r() - 0.5) * tr, r: tr });
        tr *= 0.6 + 0.18 * r();
      }
      drops.push({ x: at.x, y: at.y, r: rad, sat });
    }
    for (let k = 0; k < 16; k++) {
      const a = throwAt + (r() - 0.5) * 2.4 + (k % 4 === 3 ? Math.PI : 0);
      const reach = 1 + 0.7 * r();
      const at = inside({ x: cx + Math.cos(a) * reachX * reach, y: cy + Math.sin(a) * reachY * reach }, safe);
      const rad = size * (0.008 + 0.024 * r() ** 2);
      const sat = r() < 0.4 ? [{ dx: Math.cos(a) * rad * 2.2, dy: Math.sin(a) * rad * 2.2, r: rad * 0.45 }] : [];
      drops.push({ x: at.x, y: at.y, r: rad, sat });
    }
  } else {
    const nDrop = o.hit === 'shatter' ? 16 : o.hit === 'starburst' ? 12 : 10;
    for (let k = 0; k < nDrop; k++) {
      const a = r() * Math.PI * 2;
      // on an ellipse round the words, a little beyond them
      const reach = 0.85 + 0.55 * r();
      const at = inside({ x: cx + Math.cos(a) * (block.w / 2 + 0.15 * size) * reach, y: cy + Math.sin(a) * (block.h / 2 + 0.3 * size) * reach }, safe);
      drops.push({ x: at.x, y: at.y, r: size * (0.01 + 0.025 * r()), sat: [] });
    }
  }

  // the splatter's paint: one broad dry-brush swipe behind the words, a stack of bristle streaks with gaps between
  // them, each starting and trailing off at its own place, scraped in from the left
  const stripes: Pt[][] = [];
  if (o.hit === 'splatter') {
    const tall = Math.min(block.h * 0.78, safe.h);
    const top = clamp(cy - tall / 2 + (r() - 0.5) * 0.08 * size, safe.y, safe.y + safe.h - tall);
    const left = Math.max(safe.x, block.x - (0.25 + 0.25 * r()) * size);
    const right = Math.min(safe.x + safe.w, block.x + block.w + (0.35 + 0.4 * r()) * size);
    const count = clamp(Math.round(tall / (0.07 * size)), 5, 12);
    const pitch = tall / count;
    for (let k = 0; k < count; k++) {
      const h = pitch * (0.62 + 0.3 * r());
      const y = top + k * pitch + (pitch - h) * r();
      const x0 = left + r() ** 2 * 0.25 * size;
      const x1 = Math.max(x0 + 0.3 * size, right - r() ** 1.5 * 0.9 * size);
      stripes.push(roughRect({ x: x0, y, w: x1 - x0, h }, h * 0.22, r).map(pt => inside(pt, safe)));
    }
  }

  // the starburst: spikes round the words, wider than tall like the words
  const star: Pt[] = [];
  if (o.hit === 'starburst') {
    const rx = Math.min(block.w / 2 + 0.55 * size, cx - safe.x, safe.x + safe.w - cx);
    const ry = Math.min(block.h / 2 + 0.6 * size, cy - safe.y, safe.y + safe.h - cy);
    const spikes = 14 + Math.floor(5 * r());
    const turn = r() * Math.PI;
    for (let k = 0; k < spikes * 2; k++) {
      const a = turn + (k / (spikes * 2)) * Math.PI * 2;
      const out = k % 2 === 0 ? 0.88 + 0.12 * r() : 0.52 + 0.1 * r();
      star.push({ x: cx + Math.cos(a) * rx * out, y: cy + Math.sin(a) * ry * out });
    }
  }

  // the stamp's border: a rough rectangle round the words
  const border: Pt[] = [];
  if (o.hit === 'stamp') {
    const pad = STAMP.pad * size;
    const b = { x: block.x - pad, y: block.y - pad * 0.7, w: block.w + 2 * pad, h: block.h + 1.4 * pad };
    border.push(...roughRect(b, size * 0.012, r).map(p => inside(p, safe)));
  }

  // the shards it breaks into: the words' box cut by jagged slanted lines into columns, each column cut once across
  const shards: Shard[] = [];
  if (o.hit === 'shatter') {
    const box = { x: block.x - 0.05 * size, y: block.y - 0.1 * size, w: block.w + 0.1 * size, h: block.h + 0.2 * size };
    const cols = clamp(Math.round(box.w / (0.9 * size)), 2, 6);
    const cutsTop = [box.x];
    const cutsBottom = [box.x];
    for (let k = 1; k < cols; k++) {
      const x = box.x + (k / cols) * box.w;
      cutsTop.push(x + (r() - 0.5) * 0.5 * (box.w / cols));
      cutsBottom.push(x + (r() - 0.5) * 0.5 * (box.w / cols));
    }
    cutsTop.push(box.x + box.w);
    cutsBottom.push(box.x + box.w);
    for (let k = 0; k < cols; k++) {
      const midL = lerp(cutsTop[k], cutsBottom[k], 0.5);
      const midR = lerp(cutsTop[k + 1], cutsBottom[k + 1], 0.5);
      const yl = box.y + box.h * (0.35 + 0.3 * r());
      const yr = box.y + box.h * (0.35 + 0.3 * r());
      const upper = [
        { x: cutsTop[k], y: box.y },
        { x: cutsTop[k + 1], y: box.y },
        { x: midR, y: yr },
        { x: midL, y: yl },
      ];
      const lower = [
        { x: midL, y: yl },
        { x: midR, y: yr },
        { x: cutsBottom[k + 1], y: box.y + box.h },
        { x: cutsBottom[k], y: box.y + box.h },
      ];
      for (const pts of [upper, lower]) {
        const scx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const scy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        shards.push({
          pts,
          cx: scx,
          cy: scy,
          vx: ((scx - cx) / Math.max(1, block.w / 2)) * 0.35 * size + (r() - 0.5) * 0.15 * size,
          vy: ((scy - cy) / Math.max(1, block.h / 2)) * 0.2 * size,
          fall: size * (0.3 + 0.3 * r()),
          turn: (r() - 0.5) * 0.5,
        });
      }
    }
  }
  return { holes, scratches, specks, drops, stripes, star, border, shards };
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short screens only where they come too fast to be read one by one (see
 * `unitsOf`). Every screen is drawn centred in the region, one size for each line (fitting its longest screen, never
 * under the floor, at most 1.25 times its neighbour line's); a hero word is 1.2 times bigger and heavier. A screen is hit
 * in just before its first word is sung: it slams down from bigger and blurred to rest within 0.1 s (2 frames on fast
 * singing) with a small recoil, its letters' scuffs closing to the texture at rest, while its burst plays round and
 * behind it for 0.25 s (at most 2 bursts start in
 * any second). It holds, its scratches crawling, until the next screen cuts in; with a gap after it, for its reading time
 * (and while its line is still sung), then it decays to speckle (or shatters). Before another part's line (in
 * manifest.lyrics) it is gone 0.2 s and a frame early: its exit gives way first, then its hold. A line with no text is
 * left out; word times are not needed. An option of the wrong kind falls back to its default.
 *
 * `cut` (for tests only) plans the song cut into the given units instead of the units `unitsOf` picks.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const safe: Box = { x: region.x + 1, y: region.y + 1, w: Math.max(1, region.width - 2), h: Math.max(1, region.height - 2) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * sizeScale(region));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = cut ?? unitsOf(S, o, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const out: 'decay' | 'shatter' = o.hit === 'shatter' ? 'shatter' : 'decay';

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a screen is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each screen is hit, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  ranges.forEach(([i, j], u) => {
    const start = startOf(i);
    const next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const limit = Math.min(next, stop);
    // before a bound the slam gives way down to 2 frames so the screen still stands whole its 0.25 s
    let slam = stop < next ? clamp(Math.min(SLAM[o.hit], limit - start - aim), 2 * frame, SLAM[o.hit]) : slamOf(o, limit - start, frame);
    slam = Math.min(slam, limit - start);
    const whole = start + slam;
    const n = j - i + 1;
    // while its line is sung something of it stays: a screen holds until the next screen of its line cuts in, and a
    // line's last screen until the line ends; the sustain and tail are only for the time after that
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd) + o.hold;
    let exit: number;
    let gone: number;
    let leave: Unit['leave'] = out;
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // a hard cut to the next screen
      leave = 'cut';
      exit = gone = next;
    } else {
      // on its own: its reading time, then it decays (or shatters); before a bound the exit gives way first, then the
      // hold, but it stays whole 0.25 s (at the song's end its whole reading time) unless the song itself ends
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, OUT[out]);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd));
      if (gone - exit < 2 * frame) {
        // no room for the decay to show: a cut
        leave = 'cut';
        gone = exit;
      }
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      slam,
      whole,
      exit,
      gone,
      leave,
      burst: false,
      words: S.slice(i, j + 1).map(w => ({ text: o.caps ? w.text.toLocaleUpperCase() : w.text, sung: w.start, key: w.key, hero: w.hero, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      peak: 1,
      colour: 0,
      keyColour: false,
      holes: [],
      scratches: [],
      specks: [],
      drops: [],
      stripes: [],
      star: [],
      border: [],
      shards: [],
    });
  });

  // 2. one size a line: the biggest that fits its longest screen, not over the base, never under the floor; neighbour
  // lines' sizes kept within 1.25 of each other (only ever made smaller to do it). The stamp's border takes its room.
  const stampPad = o.hit === 'stamp' ? 1 + 2 * STAMP.pad * 1.3 : 1;
  // a word that fills the width keeps room to slam down from bigger (SLAM_ROOM)
  const room = { w: box.w / (o.hit === 'stamp' ? 1 + 0.25 : SLAM_ROOM), h: box.h / stampPad };
  // a hero word is bigger, unless its screen is that word alone and the line's other screens are not (then the line's
  // size already fills the region): bigger against its neighbours
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text, scale: w.hero ? HERO_SCALE : 1 }));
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

  // 3. where each screen's words rest: centred in the region, in 1 to 3 rows; a word too long even at the floor breaks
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
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowWidth([...last, t], size, measure) <= room.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, measure);
        fit = Math.min(room.w / laid.width, room.h / laid.height);
      }
      // what still does not fit gets smaller (the rows keep their words), below the floor only when nothing else fits it
      if (fit < 1) {
        size *= fit;
        laid = shapeOf(laid.rows, size, measure);
      }
    }
    unit.size = size;
    let y = clamp(cy - laid.height / 2, box.y, Math.max(box.y, box.y + box.h - laid.height));
    const pieces: Piece[][] = unit.words.map(() => []);
    for (const row of laid.rows) {
      const rh = rowHeight(row, size);
      let x = cx - rowWidth(row, size, measure) / 2;
      row.forEach(t => {
        const s = size * t.scale;
        const w = tokW(t, size, measure);
        // a word of a row sits on the row's baseline
        pieces[t.word].push({ text: t.text, x, y: y + rh - s, w, size: s });
        x += w + size * GAP;
      });
      y += rh + size * (PITCH - 1);
    }
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const flat = pieces.flat();
    const x0 = Math.min(...flat.map(p => p.x));
    const y0 = Math.min(...flat.map(p => p.y));
    const x1 = Math.max(...flat.map(p => p.x + p.w));
    const y1 = Math.max(...flat.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    // how big it starts as it is hit: never so big that it, its jolt or its misprint leaves the region
    const bcx = x0 + (x1 - x0) / 2;
    const bcy = y0 + (y1 - y0) / 2;
    const spare = (SHAKE[o.hit] + FRINGE[o.hit]) * size;
    const roomX = (2 * (Math.min(bcx - region.x, region.x + region.width - bcx) - spare)) / Math.max(1e-6, x1 - x0);
    const roomY = (2 * (Math.min(bcy - region.y, region.y + region.height - bcy) - spare)) / Math.max(1e-6, y1 - y0);
    unit.peak = Math.max(1, Math.min(PEAK[o.hit], roomX, roomY));
  }

  // 4. the bursts: at most 2 start in any second, the screens with a marked word first, then in order. Where the burst
  // lays a shape over the words (the splatter's stripes, the starburst), it covers them for at most COVER_SHARE of any
  // 2 s: a burst shows on at most ceil(BURST / frame) frames, so only so many may start in any 2 s + BURST
  const bursts: number[] = [];
  const atMost = (t: number, n: number, span: number) => {
    const all_ = [...bursts, t].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < all_.length; a++) {
      while (b < all_.length && all_[b] < all_[a] + span - 1e-9) b++;
      if (b - a > n) return false;
    }
    return true;
  };
  const shaped = o.hit === 'splatter' || o.hit === 'starburst';
  const perBurst = Math.ceil(BURST / frame - 1e-9);
  const covering = Math.max(1, Math.floor((COVER_SHARE * Math.round(2 / frame)) / perBurst + 1e-9));
  const fitsWindow = (t: number) => atMost(t, BURSTS_PER_SECOND, 1) && (!shaped || atMost(t, covering, 2 + BURST));
  for (const pass of [true, false])
    for (const unit of units) {
      if (unit.burst || unit.words.some(w => w.key) !== pass) continue;
      if (fitsWindow(unit.start)) {
        unit.burst = true;
        bursts.push(unit.start);
      }
    }

  // 5. the key colour is an emphasis, not a rhythm: a screen keeps it only while the colour changes at most 3 times in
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

  // 6. a colour a screen, stepping once per screen through the palette from a place the song's first words pick; the
  // marks made from each screen's own words
  const songSeed = hash(S.slice(0, 4).map(w => w.text).join(' '));
  units.forEach((unit, k) => {
    unit.colour = songSeed % 7 + k;
    Object.assign(unit, marksOf_(unit, o, safe, hash(`${unit.id}|${unit.words.map(w => w.text).join(' ')}`)));
  });
  return { units, o, region, frame, palette: songSeed % 7 };
};

// ---------------------------------------------------------------- what is drawn at a moment

/**
 * A screen as it is drawn at a moment: its phase, its strength, how big it is about its centre and how far it is
 * jolted, its blur, how far its holes are blown open (1 at rest), its misprint (px each way), how far its scratches have
 * crawled (s since the hit), and how far it has decayed or shattered (0 to 1).
 */
export type UnitPose = {
  unit: Unit;
  phase: 'in' | 'rest' | 'out';
  opacity: number;
  scale: number;
  dx: number;
  dy: number;
  blur: number;
  holeScale: number;
  fringe: number;
  crawl: number;
  q: number;
};

/** A screen's pose at song time t (null when it is not drawn). */
export const unitPose = (p: StylePlan, u: Unit, t: number): UnitPose | null => {
  if (t < u.start || t >= u.gone || u.gone <= u.start) return null;
  const { o, frame } = p;
  const base = { unit: u, opacity: 1, scale: 1, dx: 0, dy: 0, blur: 0, holeScale: 1, fringe: 0, crawl: t - u.start, q: 0 };
  if (t < u.whole) {
    // the slam, read at the frame's end so the first frame already shows the words (no blank frame at a cut)
    const k = clamp((t - u.start + frame) / (u.slam + frame));
    const e = easeOut(k);
    // the jolt: a seeded shove each frame, dying out as it lands
    const f = Math.floor((t - u.start) / frame + 1e-6);
    const r = rng(hash(`${u.id}|${f}`));
    const jolt = SHAKE[o.hit] * u.size * (1 - e);
    return {
      ...base,
      phase: 'in',
      opacity: o.hit === 'shatter' ? lerp(0.7, 1, e) : lerp(0.85, 1, e),
      // down from bigger, faster and faster, so it hits; a little under its size as it lands (the recoil), and back to
      // rest by the time the slam is over
      scale: k < LAND ? lerp(u.peak, 1 - RECOIL, (k / LAND) ** 2) : lerp(1 - RECOIL, 1, easeOut((k - LAND) / (1 - LAND), 2)),
      dx: (r() - 0.5) * 2 * jolt,
      dy: (r() - 0.5) * 2 * jolt,
      blur: HIT_BLUR[o.hit] * u.size * (1 - k) ** 2,
      holeScale: lerp(HOLE_IN[o.hit], 1, e),
      fringe: FRINGE[o.hit] * u.size * (1 - e),
    };
  }
  if (t < u.exit || u.leave === 'cut') return { ...base, phase: 'rest' };
  const q = clamp((t - u.exit) / Math.max(1e-6, u.gone - u.exit));
  if (u.leave === 'decay') {
    // eaten by its holes: they open wide, and what is left of the ink fades
    const opacity = 1 - q * q;
    return opacity > 1e-3 ? { ...base, phase: 'out', opacity, holeScale: 1 + 5 * q, q } : null;
  }
  const opacity = 1 - q;
  return opacity > 1e-3 ? { ...base, phase: 'out', opacity, q } : null;
};

/** Every screen drawn at song time t (at a hard cut the old screen is gone on the frame the new one is hit). */
export const posesAt = (p: StylePlan, t: number): UnitPose[] => p.units.flatMap(u => unitPose(p, u, t) ?? []);

/** A point of a screen at rest, where it is drawn under the pose (scaled about its centre, jolted). */
export const placed = (pose: UnitPose, pt: Pt): Pt => {
  const b = pose.unit.block;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { x: cx + (pt.x - cx) * pose.scale + pose.dx, y: cy + (pt.y - cy) * pose.scale + pose.dy };
};

/** Where a shard is at a shatter's progress q: flown out, fallen, turned, its points kept inside the region. */
export const shardAt = (p: StylePlan, s: Shard, q: number): { dx: number; dy: number; turn: number; pts: Pt[] } => {
  const e = easeOut(q, 2);
  const turn = s.turn * e;
  let dx = s.vx * e;
  let dy = s.vy * e + s.fall * q * q;
  const rot = (pt: Pt) => {
    const x = pt.x - s.cx;
    const y = pt.y - s.cy;
    return { x: s.cx + x * Math.cos(turn) - y * Math.sin(turn), y: s.cy + x * Math.sin(turn) + y * Math.cos(turn) };
  };
  const turned = s.pts.map(rot);
  // kept inside the region: the move is cut back where it would carry a point out
  const r = p.region;
  const xs = turned.map(pt => pt.x);
  const ys = turned.map(pt => pt.y);
  dx = clamp(dx, r.x + 1 - Math.min(...xs), r.x + r.width - 1 - Math.max(...xs));
  dy = clamp(dy, r.y + 1 - Math.min(...ys), r.y + r.height - 1 - Math.max(...ys));
  return { dx, dy, turn, pts: turned.map(pt => ({ x: pt.x + dx, y: pt.y + dy })) };
};

const bboxOf = (pts: Pt[]): Box => {
  const xs = pts.map(pt => pt.x);
  const ys = pts.map(pt => pt.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A piece of text drawn at a moment, in frame px (the pose applied), with how it is coloured. */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; h: number; opacity: number; role: 'word' | 'key'; hero: boolean; size: number; stroke: number };

/** Every piece of every word drawn at song time t. */
export const piecesAt = (p: StylePlan, t: number): Drawn[] =>
  posesAt(p, t).flatMap(pose => {
    const u = pose.unit;
    return u.words.flatMap((w, k) =>
      w.pieces.map(pc => {
        let b: Box;
        if (pose.phase === 'out' && u.leave === 'shatter') {
          // the box round the shards that carry this piece, where they have flown
          const rest = { x: pc.x, y: pc.y, w: pc.w, h: pc.size };
          const moved = u.shards.filter(s => meets(bboxOf(s.pts), rest)).map(s => bboxOf(shardAt(p, s, pose.q).pts));
          const xs = moved.flatMap(m => [m.x, m.x + m.w]);
          const ys = moved.flatMap(m => [m.y, m.y + m.h]);
          b = moved.length ? { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : rest;
        } else {
          const a = placed(pose, { x: pc.x, y: pc.y });
          b = { x: a.x - pose.fringe, y: a.y, w: pc.w * pose.scale + 2 * pose.fringe, h: pc.size * pose.scale };
        }
        return { unit: u.id, word: k, text: pc.text, ...b, opacity: pose.opacity, role: w.key && u.keyColour && p.o.key === 'colour' ? 'key' : 'word', hero: w.hero, size: pc.size, stroke: strokeOf(w.hero, pc.size) } as Drawn;
      }),
    );
  });

/**
 * What the style draws at song time t, in frame pixels: one box a piece of a word that shows, its pose of that moment
 * applied (a shattering piece: the box round its shards); [] when nothing shows. The marks are not text and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => piecesAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));

/** A mark drawn at a moment, in frame px: a filled outline, a dot or a stroke, with its strength and colour role. */
export type Mark =
  | { kind: 'shape'; unit: string; pts: Pt[]; opacity: number; colour: ColourRole; behind: boolean; burst: boolean }
  | { kind: 'dot'; unit: string; x: number; y: number; r: number; opacity: number; colour: ColourRole; behind: boolean; burst: boolean }
  | { kind: 'line'; unit: string; pts: Pt[]; width: number; opacity: number; colour: 'word'; behind: boolean; burst: boolean };

/**
 * The marks drawn at song time t besides the words: the burst while it lasts (ink drops flying out and drying to
 * specks, paint stripes scraping in, the starburst, the stamp's blots, the slam's chips), the stamp's border, and dust.
 * Every mark is inside the region.
 */
export const graphicsAt = (p: StylePlan, t: number): Mark[] => {
  const marks: Mark[] = [];
  const { o } = p;
  for (const pose of posesAt(p, t)) {
    const u = pose.unit;
    const since = t - u.start;
    const b = since / BURST;
    const fadeOut = pose.phase === 'out' ? pose.opacity : 1;
    if (u.burst && b < 1) {
      if (o.hit === 'splatter') {
        // stripes scrape in from the left over the first 40 %, then fade
        const k = easeOut(clamp((since + p.frame) / (0.4 * BURST + p.frame)));
        const fade = 1 - clamp((b - 0.4) / 0.6);
        for (const s of u.stripes) {
          const left = Math.min(...s.map(pt => pt.x));
          const right = Math.max(...s.map(pt => pt.x));
          const cutAt = lerp(left, right, k);
          const shown = s.map(pt => ({ x: Math.min(pt.x, cutAt), y: pt.y }));
          marks.push({ kind: 'shape', unit: u.id, pts: shown, opacity: 0.9 * fade, colour: 'ink', behind: true, burst: true });
        }
      }
      if (o.hit === 'starburst') {
        const grow = b < 0.25 ? lerp(0.35, 1.06, easeOut(b / 0.25)) : b < 0.6 ? 1 : lerp(1, 0.9, (b - 0.6) / 0.4);
        const c = { x: u.block.x + u.block.w / 2, y: u.block.y + u.block.h / 2 };
        // grown about the words' centre, but never past where it rests (which is inside the region)
        const g = Math.min(grow, 1);
        const pts = u.star.map(pt => ({ x: c.x + (pt.x - c.x) * g, y: c.y + (pt.y - c.y) * g }));
        marks.push({ kind: 'shape', unit: u.id, pts, opacity: 1 - clamp((b - 0.6) / 0.4), colour: 'ink2', behind: true, burst: true });
      }
    }
    // the drops: thrown out over the first 40 % of the burst; the splatter's blots settle (a little smaller, a little
    // fainter) and stay with the words, the others are gone with the burst. A splatter screen past the burst cap keeps
    // only a dried trace of its ink
    if (u.burst || o.hit === 'splatter') {
      const c = { x: u.block.x + u.block.w / 2, y: u.block.y + u.block.h / 2 };
      const fly = easeOut(clamp((since + p.frame) / (0.4 * BURST + p.frame)));
      const dry = o.hit === 'splatter' ? (u.burst ? lerp(1.15, 0.9, clamp((b - 0.4) / 0.6)) : 0.4) : 1;
      const alive = o.hit === 'splatter' ? (u.burst ? lerp(1, 0.72, clamp((b - 0.6) / 1.4)) : 1) : 1 - clamp((b - 0.5) / 0.5);
      const flying = u.burst && b < 1;
      if (alive > 1e-3 && (o.hit === 'splatter' || b < 1))
        for (const d of u.drops) {
          const x = lerp(c.x, d.x, u.burst ? fly : 1);
          const y = lerp(c.y, d.y, u.burst ? fly : 1);
          const r = d.r * dry * (u.burst ? 1 : 0.8);
          // ink, never the words' own colour: a drop that lands under a letter must not eat into it
          const colour = 'ink';
          const keep = (pt: Pt, rad: number): Pt => ({ x: clamp(pt.x, p.region.x + rad + 0.5, p.region.x + p.region.width - rad - 0.5), y: clamp(pt.y, p.region.y + rad + 0.5, p.region.y + p.region.height - rad - 0.5) });
          const at = keep({ x, y }, r);
          marks.push({ kind: 'dot', unit: u.id, x: at.x, y: at.y, r, opacity: alive * fadeOut * (o.hit === 'splatter' ? 0.9 : 1), colour, behind: true, burst: flying });
          for (const s of d.sat) {
            const sp = keep({ x: x + s.dx * dry, y: y + s.dy * dry }, s.r * dry);
            marks.push({ kind: 'dot', unit: u.id, x: sp.x, y: sp.y, r: s.r * dry, opacity: alive * fadeOut * 0.9, colour, behind: true, burst: flying });
          }
        }
    }
    // the stamp's border slams down with the words and stays with them
    if (o.hit === 'stamp' && u.border.length) {
      const pts = u.border.map(pt => placed(pose, pt)).map(pt => ({ x: clamp(pt.x, p.region.x + 1, p.region.x + p.region.width - 1), y: clamp(pt.y, p.region.y + 1, p.region.y + p.region.height - 1) }));
      marks.push({ kind: 'line', unit: u.id, pts: [...pts, pts[0]], width: STAMP.line * u.size * pose.scale, opacity: pose.opacity, colour: 'word', behind: false, burst: false });
    }
    // dust: fine specks drifting slowly round the words, the more as it decays
    const drift = Math.max(0, t - u.start);
    for (const s of u.specks) {
      const r = s.r * (pose.phase === 'out' ? 1 + 1.5 * pose.q : 1);
      const x = clamp(s.x + s.vx * drift, p.region.x + r + 0.5, p.region.x + p.region.width - r - 0.5);
      const y = clamp(s.y + s.vy * drift, p.region.y + r + 0.5, p.region.y + p.region.height - r - 0.5);
      marks.push({ kind: 'dot', unit: u.id, x, y, r, opacity: 0.45 * fadeOut, colour: 'word', behind: false, burst: false });
    }
  }
  return marks;
};

/** The box round a mark (its stroke's half width included). */
export const markBox = (m: Mark): Box => {
  if (m.kind === 'dot') return { x: m.x - m.r, y: m.y - m.r, w: 2 * m.r, h: 2 * m.r };
  const b = bboxOf(m.pts);
  const pad = m.kind === 'line' ? m.width / 2 : 0;
  return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
};

/** The holes of a screen as drawn under its pose (blown open as it is hit or decays). */
export const holesAt = (pose: UnitPose): Hole[] => pose.unit.holes.map(h => ({ x: h.x, y: h.y, r: h.r * pose.holeScale }));

/** How much of a screen's words' box its holes cover under a pose (overlaps counted twice, so an upper bound). */
export const coverOf = (pose: UnitPose): number => {
  const b = pose.unit.block;
  return holesAt(pose).reduce((s, h) => s + Math.PI * h.r * h.r, 0) / Math.max(1, b.w * b.h);
};

/** The hits the video may react to: each screen that arrives with its burst, a marked one the strongest. */
export const hitsOf = (p: StylePlan): { t: number; strength: number; lineId: string }[] =>
  p.units.filter(u => u.burst).map(u => ({ t: u.start, strength: u.words.some(w => w.key) ? 1 : 0.6, lineId: u.lineIds[0] }));
