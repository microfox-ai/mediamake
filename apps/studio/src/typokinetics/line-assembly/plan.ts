// line-assembly's plan: which words make a unit on screen, where each stroke of each letter rests, where it flies in
// from, when it lands and snaps, and how it leaves. Worked out once from the lines; pure, with no JSX, so it is tested in
// node with a stand-in measure. index.tsx only draws `piecesAt`, `barsAt`, `fontWordsAt`, `guidesAt` and `tipAt`.
//
// The letters are the style's own stroke alphabet (alphabet.ts). A word with a character the alphabet lacks is set in a
// real font and wiped on by bars that slide in, so the look holds for any script.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DESCENT, glyphOf, H, spells, type Glyph, type GlyphSeg } from './alphabet.ts';
import { DEFAULTS, EXITS, FONTS, FROMS, type Options } from './options.ts';

/** A unit's first strokes start to fly this long before its first word is sung, s. */
export const LEAD = 0.18;
/** A word is whole this long after it is sung, when there is room, s (never more than 0.2). */
export const LATE = 0.12;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole, s. */
export const WHOLE = 0.25;
/** The flight a unit keeps before it would rather take the next word than shorten it more, s. */
const SHORT_FLIGHT = 0.2;
/** The most words a unit takes. */
const MOST_WORDS = 6;
/** A unit waits for the next one (one pass hands over) when that comes within this long of its reading time's end, s. */
const BRIDGE = 1.2;
/** At a handover the old strokes fade and move away for at most this long while the next words start, s (4 frames at 30 fps). */
export const HAND = 0.13;
/** The shortest entrance flight a unit keeps when it gives way at a bound, in frames. */
const LEAST_FLIGHT = 3;
/** At most this many units turn from their flight colours to the words' colour in any second. */
export const SETTLES = 3;
/** Nothing is left this long after a line ends when no line follows, s. */
const CLEAR = 1.9;
/** No word is drawn smaller than this share of the region's shorter side (its capitals' height). */
export const FLOOR = 0.045;
/** The share of a flight at which a stroke reaches its place; it then overshoots a little and settles back. */
export const PASS = 0.78;
/** How far a stroke overshoots its place, as a share of the letters' height. */
const OVERSHOOT = 0.07;
/** The gap between two letters and the space between two words, grid units. */
const GAP = 0.85;
const SPACE = 3.4;
/** The room between two rows, grid units. */
const ROW_GAP = 0.55 * H;
/** A font's capitals stand this share of its size. */
export const CAP = 0.7;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k: number) => clamp(k) ** 2;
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
    size: within(o.size, 10, 600, d.size),
    weight: within(o.weight, 0.03, 0.3, d.weight),
    font: pick(FONTS, o.font, d.font),
    from: pick(FROMS, o.from, d.from),
    exit: pick(EXITS, o.exit, d.exit),
    flight: within(o.flight, 0.067, 1.5, d.flight),
    out: within(o.out, 0, 1.5, d.out),
    hold: within(o.hold, 0, 5, d.hold),
    tip: o.tip,
    colour: { a: colour(o.colour.a), b: colour(o.colour.b), word: colour(o.colour.word) },
    fallback: o.fallback.trim() || d.fallback,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

// ---------------------------------------------------------------- geometry

export type Pt = [number, number];
/** A stroke in frame px: a line, or an arc swept clockwise from a0 to a1 degrees. */
export type Geo = { kind: 'line'; x1: number; y1: number; x2: number; y2: number } | { kind: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number };
type Box = { x: number; y: number; w: number; h: number };

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Points along a stroke, evenly spread (n of them). */
export const polyOf = (g: Geo, n = 16): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1);
    if (g.kind === 'line') return [lerp(g.x1, g.x2, k), lerp(g.y1, g.y2, k)];
    const a = rad(lerp(g.a0, g.a1, k));
    return [g.cx + g.r * Math.cos(a), g.cy + g.r * Math.sin(a)];
  });
const boxOfPts = (pts: Pt[], pad: number): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
};
/** The upright box round a stroke, its weight `width` included. */
export const boxOfGeo = (g: Geo, width: number): Box => boxOfPts(g.kind === 'line' ? polyOf(g, 2) : polyOf(g, 25), width / 2);
const moved = (g: Geo, dx: number, dy: number, turn = 0): Geo =>
  g.kind === 'line' ? { ...g, x1: g.x1 + dx, y1: g.y1 + dy, x2: g.x2 + dx, y2: g.y2 + dy } : { ...g, cx: g.cx + dx, cy: g.cy + dy, a0: g.a0 + turn, a1: g.a1 + turn };
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const grow = (b: Box, p: number): Box => ({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p });
const clip = (b: Box, r: Region): Box | null => {
  const x = Math.max(b.x, r.x);
  const y = Math.max(b.y, r.y);
  const w = Math.min(b.x + b.w, r.x + r.width) - x;
  const h = Math.min(b.y + b.h, r.y + r.height) - y;
  return w > 0.01 && h > 0.01 ? { x, y, w, h } : null;
};

// ---------------------------------------------------------------- the plan's types

/** A stroke of a letter: where it rests, where it comes from and when, and how it leaves. */
export type Seg = {
  rest: Geo;
  /** The letter it belongs to (an index into its unit's letters). */
  letter: number;
  /** Its colour in flight: 0 the first segment colour, 1 the second, 2 the words' own. */
  paint: 0 | 1 | 2;
  /** In: from `a` to `b` (it rests from `b`); out: from `c` to `d` (gone from `d`; c = d is a cut). */
  a: number;
  b: number;
  c: number;
  d: number;
  /** How it arrives: 'fly' from an offset (`dx`, `dy`, an arc turned `turn` degrees), 'draw' along itself, 'morph' from `src` (a stroke of the words before). */
  mode: 'fly' | 'draw' | 'morph';
  dx: number;
  dy: number;
  turn: number;
  src?: Pt[];
  /** Drawn from its far end (guides). */
  back: boolean;
  /** How it leaves: 'fly' by (`ox`, `oy`), 'draw' undrawn, 'cut' gone at once (also handed to the next words). */
  leave: 'fly' | 'draw' | 'cut';
  /** Where it flies to as it leaves: back the way it came, or (at a handover) away from the next words. */
  ox: number;
  oy: number;
  /** It fades as it leaves (at a handover). It never changes colour as it leaves. */
  fade: boolean;
};
/** A letter of the stroke alphabet, placed. */
export type Letter = { ch: string; word: number; box: Box };
/** A word set in the fallback font, wiped on by bars from one side. */
export type FontWord = {
  text: string;
  word: number;
  box: Box;
  /** The font's size, px. */
  size: number;
  /** Its bars slide in from the left (else from the right). */
  fromLeft: boolean;
  /** Where its bars start, frame x. */
  edgeX: number;
  a: number;
  b: number;
  c: number;
  d: number;
  leave: 'fly' | 'cut';
};
/** A word of a unit: its text, when it is sung, when its strokes start and when it is whole, its box. */
export type UnitWord = { text: string; sung: number; from: number; land: number; box: Box; hero: boolean };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its first strokes start, it is whole, its exit starts, everything is gone. */
  start: number;
  whole: number;
  exit: number;
  gone: number;
  /** The letters' height and the strokes' weight, px. */
  cap: number;
  width: number;
  words: UnitWord[];
  letters: Letter[];
  segs: Seg[];
  fonts: FontWord[];
  /** The places the flitting arrow tip hops between (beside the last letter), in the order it takes them. */
  tips: Pt[];
  seed: number;
  /** It hands over straight to the next unit (its exit is the next unit's start). */
  handover: boolean;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region };

// ---------------------------------------------------------------- words and units

type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; hero: boolean };

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const own = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
  if (own.length === texts.length && own.length && bare(own.map(w => w.text).join('')) === bare(texts.join('')))
    return own.map((w, i) => ({ text: texts[i], start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const step = (end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

const heroesOf = (line: LyricLine): Set<string> => {
  const html = typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
  const out = new Set<string>();
  for (const m of html.matchAll(/<b>(.*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (bare(w)) out.add(bare(w));
  return out;
};

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out (the next line takes over). */
const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timedWords(line);
    const heroes = heroesOf(line);
    const cut = shown[li + 1] ? timedWords(shown[li + 1])[0]?.start ?? Infinity : Infinity;
    let pushed = 0;
    for (const w of words) {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, hero: heroes.has(bare(w.text)) });
        pushed++;
      }
    }
    if (pushed) out[out.length - 1].last = true;
  });
  return out;
};

/**
 * When the words i..j of the stream land (are whole) as one unit, the next unit starting at `next`. The first word lands
 * LATE after it is sung; each joined word as early as it may be drawn (its strokes fly SHORT_FLIGHT from 0.4 s before
 * it is sung, so the build runs up to 0.2 s ahead of the singing), never before the word ahead of it. When the unit
 * would then stand whole under 0.25 s, its landings move earlier, down to a flight of `least` s.
 */
const landsOf = (S: Sung[], i: number, j: number, next: number, least: number, frame: number): number[] => {
  const start = Math.max(0, S[i].start - LEAD);
  const lands: number[] = [];
  for (let k = i; k <= j; k++) {
    const sung = S[k].start;
    const land = k === i ? sung + LATE : Math.min(sung + LATE, Math.max(sung - EARLY + SHORT_FLIGHT, lands[lands.length - 1] + 2 * frame));
    lands.push(Math.max(land, lands[lands.length - 1] ?? -Infinity, start + 2 * frame));
  }
  const aim = WHOLE + 1.5 * frame;
  if (next - lands[lands.length - 1] < aim) {
    const least_ = Math.max(start + least, S[j].start - EARLY + least);
    const to = Math.max(least_, next - aim);
    for (let k = 0; k < lands.length; k++) lands[k] = Math.min(lands[k], to);
  }
  // never at or after the next unit's start
  return lands.map(x => Math.min(x, next - frame));
};

/**
 * The units: runs of words shown together. A unit takes the next word while it would otherwise be whole for under
 * 0.25 s (across a line break too), or, inside a line, while it is under a small target (0.25 s whole and 0.1 s a word)
 * and the next word brings it closer, and the rest of the line can still form its own units. It never takes a word sung
 * 0.5 s or more after the one before, nor more than 6 words; a marked word is not joined to reach the target.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const wholeOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const lands = landsOf(S, i, j, next, SHORT_FLIGHT, frame);
    return next - lands[lands.length - 1];
  };
  const target = (k: number) => WHOLE + 0.1 * k;
  const mayTake = (i: number, j: number) => j + 1 < n && j - i + 1 < MOST_WORDS && S[j + 1].start - S[j].start < APART - 1e-9;
  /** Whether the words from `from` to the end of their line can form units that each stand whole 0.25 s, within the line. */
  const restForms = (from: number): boolean => {
    let i = from;
    while (i < n) {
      let j = i;
      while (!S[j].last && mayTake(i, j) && wholeOf(i, j) < WHOLE - 1e-9) j++;
      if (wholeOf(i, j) < WHOLE - 1e-9) return false;
      if (S[j].last) return true;
      i = j + 1;
    }
    return true;
  };
  const units: [number, number][] = [];
  let i = 0;
  while (i < n) {
    let j = i;
    while (mayTake(i, j)) {
      const whole = wholeOf(i, j);
      const k = j - i + 1;
      if (whole < WHOLE - 1e-9) {
        j++;
        continue;
      }
      if (!S[j].last) {
        // look one step ahead: a unit stops inside a line only when the rest of the line can still stand on its own
        if (!restForms(j + 1)) {
          j++;
          continue;
        }
        const deficit = target(k) - whole;
        const closer = Math.max(0, target(k + 1) - wholeOf(i, j + 1)) < deficit;
        if (k < 3 && deficit > 0 && closer && !S[j].hero && !S[j + 1].hero && (S[j + 1].last || restForms(j + 2))) {
          j++;
          continue;
        }
      }
      break;
    }
    units.push([i, j]);
    i = j + 1;
  }
  return units;
};

// ---------------------------------------------------------------- layout

type Tok = { word: number; text: string; glyphs: Glyph[] | null; units: number; joined: boolean };

/** A unit's words in rows as big as they fit the box (never above `cap`, never under `floor` unless it cannot fit). */
const layout = (words: string[], box: Box, cap: number, floor: number, o: Options, measure: Measure) => {
  const wU = o.weight * H;
  const rowH = H + wU + DESCENT;
  const toks: Tok[] = words.map((text, word) => {
    if (spells(text)) {
      const glyphs = [...text].map(ch => glyphOf(ch)!);
      return { word, text, glyphs, units: glyphs.reduce((s, g) => s + g.w + wU, 0) + GAP * (glyphs.length - 1), joined: false };
    }
    const ref = (100 * H) / CAP;
    const upper = text.toLocaleUpperCase();
    return { word, text: upper, glyphs: null, units: measure(upper, ref) / 100, joined: false };
  });
  const rowWidth = (row: Tok[]) => row.reduce((s, t, i) => s + t.units + (i && !t.joined ? SPACE : 0), 0);
  const height = (k: number) => k * rowH + (k - 1) * ROW_GAP;
  // every way to put the words in 1 to 3 rows in order: the one with the biggest letters (fewer rows unless 12 % bigger)
  const best = { rows: [toks] as Tok[][], scale: -1 };
  const tryRows = (rows: Tok[][]) => {
    const widest = Math.max(1e-6, ...rows.map(rowWidth));
    const scale = Math.min(cap / H, box.w / widest, box.h / height(rows.length));
    if (best.scale < 0 || scale > best.scale * (rows.length > best.rows.length ? 1.12 : 1)) Object.assign(best, { rows, scale });
  };
  const n = toks.length;
  for (let k = 1; k <= Math.min(3, n); k++) {
    const walk = (from: number, left: number, acc: Tok[][]) => {
      if (left === 1) return tryRows([...acc, toks.slice(from)]);
      for (let cut = from + 1; cut <= n - left + 1; cut++) walk(cut, left - 1, [...acc, toks.slice(from, cut)]);
    };
    walk(0, k, []);
  }
  let { rows, scale } = best;
  if (scale * H < floor) {
    // at the floor the words do not fit: break the long words between letters and wrap them into as many rows as needed
    scale = floor / H;
    const room = box.w / scale;
    const pieces: Tok[] = [];
    for (const t of toks) {
      if (!t.glyphs || t.units <= room) {
        pieces.push(t);
        continue;
      }
      let chunk: Glyph[] = [];
      const flush = (joined: boolean) => {
        const text = chunk.map(g => g.ch).join('');
        pieces.push({ word: t.word, text, glyphs: chunk, units: chunk.reduce((s, g) => s + g.w + wU, 0) + GAP * (chunk.length - 1), joined });
        chunk = [];
      };
      let first = true;
      for (const g of t.glyphs) {
        const w = [...chunk, g].reduce((s, x) => s + x.w + wU, 0) + GAP * chunk.length;
        if (chunk.length && w > room) {
          flush(!first);
          first = false;
        }
        chunk.push(g);
      }
      flush(!first);
    }
    rows = [];
    for (const p of pieces) {
      const last = rows[rows.length - 1];
      if (last && rowWidth([...last, p]) <= room) last.push(p);
      else rows.push([p]);
    }
    scale = Math.min(scale, box.w / Math.max(1e-6, ...rows.map(rowWidth)), box.h / height(rows.length));
  }
  return { rows, scale, rowH, wU };
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short units (see `unitsOf`); a unit sits centred in the region, its words in
 * one to three rows. Each word's strokes start to fly in before it is sung and land, overshoot a hair and settle (their
 * colour turning to the words' colour) about 0.12 s after it is sung; a unit's first strokes start 0.18 s before its
 * first word. The unit holds whole until the next unit's strokes start (a cut, a flight back out, or its strokes
 * travelling to become the next words'), or, with no next unit soon, for its reading time and then leaves on its own.
 * Flights, entrances and exits give way to fast singing; the whole time gives way last. A line with no text is left
 * out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  // strokes start just inside the region's edge, in the margin where RegionClip fades
  const outer: Box = grow(box, edge * 0.6);
  const short = Math.min(region.width, region.height);
  const capMax = o.size * Math.min(region.width / 960, region.height / 600);
  const floor = FLOOR * short;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = unitsOf(S, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit ends before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - 0.15 : Infinity;
  };

  // 1. when each unit's words land: before the next unit starts, and before the unit must be gone (a part's bound, the
  // song's end), so it stands whole 0.25 s when there is room; the entrance gives way down to a 3-frame flight
  const stopOf = (j: number) => Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
  const timed = ranges.map(([i, j], u) => {
    const start = startOf(i);
    const next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = stopOf(j);
    // before the next unit a flight may go down to 2 frames, as the stop rule plans; before a bound to 3
    const lands = landsOf(S, i, j, Math.min(next, stop), (stop < next ? LEAST_FLIGHT : 2) * frame, frame);
    return { i, j, start, next, stop, landJ: lands[lands.length - 1], lands };
  });

  // 2. how long each holds, and how it leaves
  const units: Unit[] = [];
  const read = (n: number) => 0.3 + 0.12 * n;
  timed.forEach((tu, u) => {
    const { i, j, start, next, stop, landJ } = tu;
    const n = j - i + 1;
    const natural = Math.max(landJ + read(n), S[j].end, S[j].last && n <= 2 ? landJ + 1 : 0) + o.hold;
    if (stop <= start + 2 * frame) return;
    let exit: number;
    let gone: number;
    let handover = false;
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // a handover: the old strokes leave as the next words start, for at most HAND (shortened again once the next
      // unit is planned, so no old stroke is left when one of the next words' strokes settles)
      handover = true;
      exit = next;
      gone = o.exit === 'cut' ? exit : Math.min(stop, exit + Math.min(o.out, HAND));
    } else {
      // on its own: whole for at least 0.25 s (at the song's end its whole reading time, 0.25 s and 0.1 s a word),
      // then the flight out; before a bound the flight out gives way first (to a cut), then the hold
      const want = (stop === songEnd ? WHOLE + 0.1 * n : WHOLE) + 1.5 * frame;
      const outLen = o.exit === 'cut' ? 0 : clamp(stop - landJ - want, 0, o.out);
      exit = Math.min(Math.max(natural, landJ + want), stop - outLen, next);
      gone = exit + outLen;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole: landJ,
      exit,
      gone: Math.max(gone, exit),
      cap: 0,
      width: 0,
      words: S.slice(i, j + 1).map((w, k) => ({ text: w.text, sung: w.start, from: start, land: tu.lands[k], box: { x: 0, y: 0, w: 0, h: 0 }, hero: w.hero })),
      letters: [],
      segs: [],
      fonts: [],
      tips: [],
      seed: hash(`${S[i].line.id}|${S.slice(i, j + 1).map(w => w.text).join(' ')}|${i}`),
      handover,
    });
  });

  // 3. where each unit's letters rest and how their strokes come in
  for (const unit of units) build(unit, o, box, outer, capMax, floor, measure, frame);

  // 4. how each leaves: at a handover the old strokes are gone before the first of the next words' strokes settles, in
  // at most HAND; with under 2 frames for that the old unit cuts
  units.forEach((unit, u) => {
    const next = units[u + 1];
    const handing = !!next && unit.handover && next.start <= unit.gone + 1e-9;
    if (handing && unit.gone > unit.exit) {
      const settles = Math.min(...next.segs.map(sg => sg.b), ...next.fonts.map(f => f.b));
      unit.gone = Math.min(unit.gone, settles);
      if (unit.gone - unit.exit < 2 * frame - 1e-9) unit.gone = unit.exit;
    }
    setExits(unit, o, frame, handing ? next.words.map(w => w.box).reduce(union) : null);
  });

  // 5. rebuild: at a handover the strokes of the words before travel to become the first word's strokes
  if (o.exit === 'rebuild')
    units.forEach((unit, u) => {
      const next = units[u + 1];
      if (!next || !unit.handover || Math.abs(next.start - unit.exit) > 1e-9) return;
      const olds = unit.segs.map((s, k) => ({ s, k }));
      const r = rng(unit.seed ^ 0x9e3779b9);
      for (let k = olds.length - 1; k > 0; k--) {
        const m = Math.floor(r() * (k + 1));
        [olds[k], olds[m]] = [olds[m], olds[k]];
      }
      const firstWord = next.segs.filter(s => next.letters[s.letter].word === 0);
      firstWord.forEach((s, k) => {
        const old = olds[k];
        if (!old) return;
        s.mode = 'morph';
        s.src = polyOf(old.s.rest);
        s.a = next.start;
        old.s.c = unit.exit;
        old.s.d = unit.exit;
        old.s.leave = 'cut';
      });
    });

  // 6. the colour change: a unit's strokes fly in in the segment colours and settle to the words' colour; when that
  // would be a fourth settle within a second, the unit's strokes fly in already in the words' colour
  const settled: number[] = [];
  for (const unit of units) {
    if (!unit.segs.some(sg => sg.paint !== 2)) continue;
    const at = wholeSpan(unit)[0];
    if (settled.filter(x => x > at - 1 - 1e-9).length >= SETTLES) for (const sg of unit.segs) sg.paint = 2;
    else settled.push(at);
  }
  return { units, o, region };
};

/** Lays out one unit and plans every stroke's flight. */
const build = (unit: Unit, o: Options, box: Box, outer: Box, capMax: number, floor: number, measure: Measure, frame: number) => {
  const cap = unit.words.length === 1 ? capMax : capMax * 0.85;
  const { rows, scale, rowH, wU } = layout(
    unit.words.map(w => w.text),
    box,
    cap,
    floor,
    o,
    measure,
  );
  const s = scale;
  const width = wU * s;
  unit.cap = H * s;
  unit.width = width;
  const rowWidth = (row: Tok[]) => row.reduce((acc, t, i) => acc + t.units + (i && !t.joined ? SPACE : 0), 0);
  const total = rows.length * rowH + (rows.length - 1) * ROW_GAP;
  const top = box.y + (box.h - total * s) / 2;
  const r = rng(unit.seed);
  const firstInRow = new Set<number>();
  const rowOfWord = new Map<number, number>();
  const placedLetters: { glyph: Glyph; x0: number; y0: number; word: number; row: number }[] = [];
  rows.forEach((row, ri) => {
    const y = top + ri * (rowH + ROW_GAP) * s;
    let x = box.x + (box.w - rowWidth(row) * s) / 2;
    row.forEach((t, ti) => {
      if (ti && !t.joined) x += SPACE * s;
      if (ti === 0 && !t.joined) firstInRow.add(t.word);
      if (!rowOfWord.has(t.word)) rowOfWord.set(t.word, ri);
      if (t.glyphs) {
        t.glyphs.forEach((g, gi) => {
          placedLetters.push({ glyph: g, x0: x + width / 2, y0: y + width / 2, word: t.word, row: ri });
          x += (g.w + wU) * s + (gi < t.glyphs!.length - 1 ? GAP * s : 0);
        });
      } else {
        const w = t.units * s;
        const fb: Box = { x, y, w, h: rowH * s };
        unit.fonts.push({ text: t.text, word: t.word, box: fb, size: (H * s) / CAP, fromLeft: false, edgeX: 0, a: 0, b: 0, c: 0, d: 0, leave: 'cut' });
        x += w;
      }
    });
  });
  const geoOf = (g: GlyphSeg, x0: number, y0: number): Geo =>
    g.kind === 'line'
      ? { kind: 'line', x1: x0 + g.x1 * s, y1: y0 + g.y1 * s, x2: x0 + g.x2 * s, y2: y0 + g.y2 * s }
      : { kind: 'arc', cx: x0 + g.cx * s, cy: y0 + g.cy * s, r: g.r * s, a0: g.a0, a1: g.a1 };
  for (const p of placedLetters) {
    const rests = p.glyph.segs.map(g => geoOf(g, p.x0, p.y0));
    const lb = rests.map(g => boxOfGeo(g, width)).reduce(union);
    unit.letters.push({ ch: p.glyph.ch, word: p.word, box: lb });
    for (const rest of rests)
      unit.segs.push({ rest, letter: unit.letters.length - 1, paint: 2, a: 0, b: 0, c: 0, d: 0, mode: 'fly', dx: 0, dy: 0, turn: 0, back: false, leave: 'cut', ox: 0, oy: 0, fade: false });
  }
  // each word's box (its letters', or its font box)
  unit.words.forEach((w, k) => {
    const boxes = [...unit.letters.filter(l => l.word === k).map(l => l.box), ...unit.fonts.filter(f => f.word === k).map(f => f.box)];
    if (boxes.length) w.box = boxes.reduce(union);
  });
  const rowsCount = rows.length;
  const T = unit.exit - unit.start;
  const flight = Math.min(o.flight, Math.max(2 * frame, T / 3));
  // the words' windows: from when their strokes start to when they are whole
  unit.words.forEach((w, k) => {
    w.from = Math.max(unit.start, w.land - flight, w.sung - EARLY);
    if (w.land - w.from < 2 * frame) w.from = Math.max(unit.start, w.land - 2 * frame);
  });
  unit.words[0].from = unit.start;
  const guides = o.from === 'guides';
  // the strokes, a letter at a time
  unit.letters.forEach((l, li) => {
    const w = unit.words[l.word];
    const mine = unit.letters.map((x, i) => ({ x, i })).filter(x => x.x.word === l.word);
    const m = mine.findIndex(x => x.i === li);
    const M = mine.length;
    const win = w.land - w.from;
    const letterEnd = w.land - win * 0.3 * (M > 1 ? (M - 1 - m) / (M - 1) : 0);
    const segs = unit.segs.filter(sg => sg.letter === li);
    const earlier = unit.words.filter((_, k) => k < l.word).map(x => grow(x.box, width * 0.25));
    const row = rowOfWord.get(l.word) ?? 0;
    segs.forEach((sg, q) => {
      const r1 = r();
      const r2 = r();
      const drawFrom = guides ? w.from + win * 0.25 : w.from;
      sg.a = m === 0 && q === 0 ? drawFrom : drawFrom + (letterEnd - drawFrom) * 0.35 * r1;
      sg.b = letterEnd - win * 0.06 * r2;
      if (sg.b - sg.a < 2 * frame) sg.a = Math.max(w.from, sg.b - 2 * frame);
      if (sg.b - sg.a < frame) sg.b = Math.min(w.land, sg.a + frame);
      const p = r();
      sg.paint = p < 0.42 ? 0 : p < 0.74 ? 1 : 2;
      if (guides) {
        sg.mode = 'draw';
        sg.back = r() < 0.35;
      } else {
        const dir = routeOf(sg.rest, width, unit.cap, outer, earlier, firstInRow.has(l.word), row, rowsCount, r);
        sg.dx = -dir.x * dir.D;
        sg.dy = -dir.y * dir.D;
        sg.turn = sg.rest.kind === 'arc' ? (r() < 0.5 ? -1 : 1) * (50 + 60 * r()) : 0;
      }
    });
  });
  // words in the fallback font: bars that slide in from the region's edge and wipe them on
  for (const f of unit.fonts) {
    const w = unit.words[f.word];
    f.fromLeft = firstInRow.has(f.word);
    f.edgeX = f.fromLeft ? outer.x : outer.x + outer.w;
    f.a = w.from;
    f.b = w.land;
  }
  // the tip's places: up beside the last letter's top corner (clear of where a full stop or comma would sit)
  const lastBox = unit.words[unit.words.length - 1].box;
  const x = lastBox.x + lastBox.w + width * 1.5;
  const y = lastBox.y + width / 2;
  const spots: Pt[] = [
    [x, y],
    [x + width * 1.6, y + unit.cap * 0.18],
    [x, y + unit.cap * 0.36],
  ];
  const order = [0, 1, 2, 0, 2, 1];
  const turn = unit.seed % 3;
  unit.tips = order.map(k => spots[(k + turn) % 3]);
};

/**
 * How a unit's strokes and font words leave, from `exit` to `gone`. On its own they fly back the way they came (or are
 * undrawn, with guides); at a handover (`toward`: the next words' box) they fade and move away from the next words,
 * never across them. They keep the words' colour as they go. A unit with no time to leave is cut.
 */
const setExits = (unit: Unit, o: Options, frame: number, toward: Box | null) => {
  const exitLen = unit.gone - unit.exit;
  const cut = o.exit === 'cut' || exitLen <= 0;
  const r = rng(unit.seed ^ 0x51ed27);
  const cx = toward ? toward.x + toward.w / 2 : 0;
  const cy = toward ? toward.y + toward.h / 2 : 0;
  for (const sg of unit.segs) {
    sg.c = unit.exit;
    if (cut) {
      sg.d = unit.exit;
      sg.leave = 'cut';
      continue;
    }
    // every stroke starts to leave at once (nothing is left standing beside the next words), some faster
    sg.d = Math.max(sg.c + frame * 0.5, unit.gone - exitLen * 0.35 * r());
    sg.fade = !!toward;
    if (o.from === 'guides') {
      sg.leave = 'draw';
      continue;
    }
    sg.leave = 'fly';
    if (!toward) {
      sg.ox = sg.dx;
      sg.oy = sg.dy;
      continue;
    }
    const b = boxOfGeo(sg.rest, unit.width);
    let vx = b.x + b.w / 2 - cx;
    let vy = b.y + b.h / 2 - cy;
    const l = Math.hypot(vx, vy);
    if (l < 1e-6) [vx, vy] = [0, -1];
    else [vx, vy] = [vx / l, vy / l];
    sg.ox = vx * unit.cap * 1.5;
    sg.oy = vy * unit.cap * 1.5;
  }
  for (const f of unit.fonts) {
    f.c = unit.exit;
    f.d = cut ? unit.exit : unit.gone;
    f.leave = cut ? 'cut' : 'fly';
  }
};

/**
 * Which way a stroke comes in, and from how far: along its own length where it can, else across, starting just inside
 * the region's edge. A way whose path would cross a word of the unit that is already whole is not taken (or taken
 * short), so a flight never passes over words being read.
 */
const routeOf = (rest: Geo, width: number, cap: number, outer: Box, earlier: Box[], firstInRow: boolean, row: number, rows: number, r: () => number) => {
  const b = boxOfGeo(rest, width);
  const horizontal = firstInRow ? { x: 1, y: 0 } : { x: -1, y: 0 };
  const verticals = [...(row === 0 ? [{ x: 0, y: 1 }] : []), ...(row === rows - 1 ? [{ x: 0, y: -1 }] : [])];
  if (verticals.length === 2 && r() < 0.5) verticals.reverse();
  let cands: { x: number; y: number }[];
  if (rest.kind === 'line') {
    const len = Math.hypot(rest.x2 - rest.x1, rest.y2 - rest.y1) || 1;
    const ux = (rest.x2 - rest.x1) / len;
    const uy = (rest.y2 - rest.y1) / len;
    if (Math.abs(uy) < 0.35) cands = [horizontal, ...verticals];
    else if (Math.abs(ux) < 0.35) cands = [...verticals, horizontal];
    else {
      const along = r() < 0.5 ? [{ x: ux, y: uy }, { x: -ux, y: -uy }] : [{ x: -ux, y: -uy }, { x: ux, y: uy }];
      cands = [...along, horizontal, ...verticals];
    }
  } else cands = r() < 0.6 ? [horizontal, ...verticals] : [...verticals, horizontal];
  if (!cands.length) cands = [horizontal];
  let best = { x: cands[0].x, y: cands[0].y, D: cap * 0.15, score: -Infinity };
  cands.forEach((d, idx) => {
    // the farthest it can start along -d with its box still inside the region
    let D = Infinity;
    if (d.x > 1e-6) D = Math.min(D, (b.x - outer.x) / d.x);
    if (d.x < -1e-6) D = Math.min(D, (outer.x + outer.w - (b.x + b.w)) / -d.x);
    if (d.y > 1e-6) D = Math.min(D, (b.y - outer.y) / d.y);
    if (d.y < -1e-6) D = Math.min(D, (outer.y + outer.h - (b.y + b.h)) / -d.y);
    if (!Number.isFinite(D)) D = cap;
    D = Math.max(cap * 0.3, D * (0.82 + 0.18 * r()));
    const hits = (dd: number) => earlier.some(e => meets(union(b, { ...b, x: b.x - d.x * dd, y: b.y - d.y * dd }), e));
    while (D > cap * 0.12 && hits(D)) D *= 0.8;
    if (hits(D)) return;
    const score = D * (1 - 0.18 * idx);
    if (score > best.score) best = { x: d.x, y: d.y, D, score };
  });
  return best;
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A stroke as it is drawn at a moment. */
export type Piece = {
  unit: string;
  letter: number;
  /** Its shape now: a line or an arc, or (morphing) a polyline. */
  geo: Geo | null;
  poly: Pt[] | null;
  /** How much of it is drawn, 0 to 1, from its start (or its end, `back`). */
  part: number;
  back: boolean;
  /** Its paint in flight, and how far it has settled into the words' colour (1 settled). */
  paint: 0 | 1 | 2;
  settled: number;
  /** Still moving or being drawn. */
  moving: boolean;
  /** Its opacity, 0 to 1 (an old stroke fading at a handover). */
  fade: number;
};

/** The offset of a flying stroke at u (0 its start, 1 rest): 1 at its start, 0 when it reaches its place at PASS, then a small overshoot past it and back. */
const flyK = (u: number) => (u < PASS ? 1 - easeOut(u / PASS) : 0);
const overK = (u: number) => (u < PASS ? 0 : Math.sin((Math.PI * (u - PASS)) / (1 - PASS)));

const segAt = (unit: Unit, sg: Seg, t: number): Piece | null => {
  if (t < sg.a || t >= sg.d || (sg.leave === 'cut' && t >= sg.c)) return null;
  const base = { unit: unit.id, letter: sg.letter, poly: null as Pt[] | null, part: 1, back: sg.back, paint: sg.paint, settled: 1, moving: false, fade: 1 };
  if (t < sg.b) {
    const u = (t - sg.a) / Math.max(1e-6, sg.b - sg.a);
    const settled = clamp((u - PASS) / (1 - PASS));
    if (sg.mode === 'draw') return { ...base, geo: sg.rest, part: easeInOut(u / PASS), settled, moving: true };
    if (sg.mode === 'morph' && sg.src) {
      const to = polyOf(sg.rest);
      const src = sg.src;
      const k = easeInOut(u / PASS);
      const poly = to.map((p, i): Pt => [lerp(src[i][0], p[0], k), lerp(src[i][1], p[1], k)]);
      return { ...base, geo: null, poly, settled, moving: true };
    }
    const len = Math.hypot(sg.dx, sg.dy) || 1;
    const over = OVERSHOOT * unit.cap * overK(u);
    const k = flyK(u);
    const dx = sg.dx * k - (sg.dx / len) * over;
    const dy = sg.dy * k - (sg.dy / len) * over;
    let geo = moved(sg.rest, dx, dy, sg.turn * k);
    // a streak: a bar flying along its own length is drawn longer behind it, by how far it moves in about 2 frames
    if (geo.kind === 'line' && u < PASS) {
      const lx = geo.x2 - geo.x1;
      const ly = geo.y2 - geo.y1;
      const l = Math.hypot(lx, ly) || 1;
      const along = Math.abs((lx * sg.dx + ly * sg.dy) / (l * len));
      if (along > 0.9) {
        const tail = Math.min(l * 3, len * (flyK(Math.max(0, u - 0.12)) - k));
        const back = (lx * sg.dx + ly * sg.dy) > 0 ? 2 : 1;
        const ex = (sg.dx / len) * tail;
        const ey = (sg.dy / len) * tail;
        geo = back === 2 ? { ...geo, x2: geo.x2 + ex, y2: geo.y2 + ey } : { ...geo, x1: geo.x1 + ex, y1: geo.y1 + ey };
      }
    }
    return { ...base, geo, settled, moving: true };
  }
  if (t < sg.c) return { ...base, geo: sg.rest };
  // leaving, in the words' colour: undrawn, or flying out (at a handover fading, and quick to move away)
  const v = clamp((t - sg.c) / Math.max(1e-6, sg.d - sg.c));
  const fade = sg.fade ? 1 - v : 1;
  if (sg.leave === 'draw') return { ...base, geo: sg.rest, part: 1 - easeInOut(v), back: !sg.back, moving: true, fade };
  const k = sg.fade ? easeOut(v) : easeIn(v);
  return { ...base, geo: moved(sg.rest, sg.ox * k, sg.oy * k, sg.turn * k), moving: true, fade };
};

/** Every stroke drawn at song time t. */
export const piecesAt = (p: StylePlan, t: number): Piece[] => {
  const out: Piece[] = [];
  for (const unit of p.units) {
    if (t < unit.start - 1e-9 || t >= unit.gone + 1e-9) continue;
    for (const sg of unit.segs) {
      const piece = segAt(unit, sg, t);
      if (piece) out.push(piece);
    }
  }
  return out;
};

/** The units on screen at t (any stroke, bar or font word of them drawn). */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.start && t < Math.max(u.gone, u.exit) + 1e-9);

/** A word in the fallback font as drawn at t: the part of it shown (frame x from `x0` to `x1`). */
export type FontPose = { unit: string; font: FontWord; text: string; box: Box; size: number; x0: number; x1: number };
/** A bar that wipes a font word on or off, frame px, and its paint. */
export type Bar = { x: number; y: number; w: number; h: number; paint: 0 | 1 | 2 };

const fontProgress = (f: FontWord, t: number): number | null => {
  if (t < f.a || t >= f.d || (f.leave === 'cut' && t >= f.c)) return null;
  if (t < f.b) return (t - f.a) / Math.max(1e-6, f.b - f.a);
  if (t < f.c) return 1;
  return 1 + (t - f.c) / Math.max(1e-6, f.d - f.c);
};

/** How far band m (of three, top to bottom) of a font word has come in, 0 to 1: each starts a little after the one above. */
const bandK = (g: number, m: number) => (g <= 1 ? clamp((g - 0.12 * m) / 0.76) : 1 - clamp((g - 1 - 0.12 * m) / 0.76));

/**
 * A font word's three bands at t: each band's bar head (frame x; it runs from the region's edge to the word's far side
 * coming in, and back out leaving) and how much of the band is shown (0 to 1 of the word's width, from its near side).
 */
export const bandsOf = (f: FontWord, t: number): { k: number; head: number; shown: number }[] | null => {
  const g = fontProgress(f, t);
  if (g === null) return null;
  const far = f.fromLeft ? f.box.x + f.box.w : f.box.x;
  const near = f.fromLeft ? f.box.x : f.box.x + f.box.w;
  return [0, 1, 2].map(m => {
    const k = bandK(g, m);
    const head = lerp(f.edgeX, far, easeOut(k));
    const shown = k >= 1 ? 1 : clamp((head - near) / (far - near || 1));
    return { k, head, shown };
  });
};

export const fontWordsAt = (p: StylePlan, t: number): FontPose[] => {
  const out: FontPose[] = [];
  for (const unit of p.units)
    for (const f of unit.fonts) {
      const bands = bandsOf(f, t);
      if (!bands) continue;
      const shown = Math.max(...bands.map(b => b.shown));
      if (shown <= 0.001) continue;
      const near = f.fromLeft ? f.box.x : f.box.x + f.box.w;
      const front = lerp(near, f.fromLeft ? f.box.x + f.box.w : f.box.x, shown);
      out.push({ unit: unit.id, font: f, text: f.text, box: f.box, size: f.size, x0: Math.min(near, front), x1: Math.max(near, front) });
    }
  return out;
};

/** The bars that sweep the font words on and off at t. */
export const barsAt = (p: StylePlan, t: number): Bar[] => {
  const out: Bar[] = [];
  for (const unit of p.units)
    for (const f of unit.fonts) {
      const bands = bandsOf(f, t);
      if (!bands) continue;
      bands.forEach(({ k, head }, m) => {
        if (k <= 0 || k >= 1) return;
        const len = Math.max(2, f.box.w * 0.45 * (1 - k));
        const bandH = f.box.h / 3;
        const h = bandH * 0.55;
        const y = f.box.y + bandH * m + (bandH - h) / 2;
        out.push({ x: f.fromLeft ? head - len : head, y, w: len, h, paint: ((m + unit.seed) % 3) as 0 | 1 | 2 });
      });
    }
  return out;
};

/** A construction line (guides), frame px, and how strongly it shows. */
export type Guide = { x1: number; y1: number; x2: number; y2: number; alpha: number };

/** The construction lines at t (from: guides): a word's cap line and baseline and a cell round each letter, drawn first, gone soon after the word is whole. */
export const guidesAt = (p: StylePlan, t: number): Guide[] => {
  if (p.o.from !== 'guides') return [];
  const out: Guide[] = [];
  for (const unit of p.units) {
    if (t >= unit.exit) continue;
    unit.words.forEach((w, k) => {
      const win = w.land - w.from;
      if (t < w.from || t > w.land + 0.3) return;
      const spread = easeOut((t - w.from) / Math.max(1e-6, win * 0.3));
      const alpha = 0.6 * (t <= w.land ? 1 : 1 - (t - w.land) / 0.3);
      if (alpha <= 0.01) return;
      const b = w.box;
      const pad = unit.cap * 0.25;
      const top = b.y + unit.width / 2;
      const base = top + unit.cap;
      const x0 = b.x - pad;
      const x1 = b.x + b.w + pad;
      const span = (x1 - x0) * spread;
      out.push({ x1: x0, y1: top, x2: x0 + span, y2: top, alpha }, { x1: x1, y1: base, x2: x1 - span, y2: base, alpha });
      for (const l of unit.letters)
        if (l.word === k) {
          const h = (base - top + unit.width) * spread;
          out.push({ x1: l.box.x, y1: base + unit.width / 2, x2: l.box.x, y2: base + unit.width / 2 - h, alpha: alpha * 0.7 });
          out.push({ x1: l.box.x + l.box.w, y1: top - unit.width / 2, x2: l.box.x + l.box.w, y2: top - unit.width / 2 + h, alpha: alpha * 0.7 });
        }
    });
  }
  return out;
};

/** The pen's dot riding the front of a stroke being drawn (guides), frame px. */
export const pensAt = (p: StylePlan, pieces: Piece[]): Pt[] =>
  p.o.from !== 'guides'
    ? []
    : pieces
        .filter(pc => pc.moving && pc.geo && pc.part > 0 && pc.part < 1)
        .map(pc => {
          const pts = polyOf(pc.geo!, 25);
          const k = pc.back ? 1 - pc.part : pc.part;
          return pts[Math.round(k * (pts.length - 1))];
        });

/** The small arrow tip that flits beside a unit's last letter while it holds: where it is at t, its size and which way it points (degrees), or null. */
export const tipAt = (p: StylePlan, t: number): { x: number; y: number; r: number; turn: number } | null => {
  if (!p.o.tip) return null;
  for (const unit of p.units) {
    const from = unit.whole + 0.3;
    if (t < from || t >= unit.exit || !unit.tips.length) continue;
    const STEP = 0.5;
    const GLIDE = 0.12;
    const k = (t - from) / STEP;
    const at = Math.floor(k);
    const a = unit.tips[at % unit.tips.length];
    const b = unit.tips[(at + 1) % unit.tips.length];
    const e = easeInOut(clamp((k - at - (1 - GLIDE / STEP)) / (GLIDE / STEP)));
    // it points the way it is going next
    const turn = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    return { x: lerp(a[0], b[0], e), y: lerp(a[1], b[1], e), r: Math.max(2, unit.width * 0.75), turn };
  }
  return null;
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter any of whose strokes shows (the upright box
 * round its strokes as they are then, in flight or at rest, cut to the region, where only that part is drawn), and one
 * a word in the fallback font (the part of it wiped on). [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const out: TextBox[] = [];
  const byLetter = new Map<string, Box>();
  const units = new Map(p.units.map(u => [u.id, u]));
  for (const pc of piecesAt(p, t)) {
    const unit = units.get(pc.unit)!;
    const b = pc.geo ? boxOfGeo(pc.geo, unit.width) : boxOfPts(pc.poly!, unit.width / 2);
    const key = `${pc.unit}#${pc.letter}`;
    const was = byLetter.get(key);
    byLetter.set(key, was ? union(was, b) : b);
  }
  for (const [key, b] of byLetter) {
    const [uid, li] = key.split('#');
    const c = clip(b, p.region);
    if (c) out.push({ ...c, text: units.get(uid)!.letters[Number(li)].ch });
  }
  for (const f of fontWordsAt(p, t)) {
    const c = clip({ x: f.x0, y: f.box.y, w: f.x1 - f.x0, h: f.box.h }, p.region);
    if (c) out.push({ ...c, text: f.text });
  }
  return out;
};

/** When each unit is whole (every stroke at rest and settled, every font word wiped on) and until when: [from, to). */
export const wholeSpan = (u: Unit): [number, number] => {
  const from = Math.max(u.whole, ...u.segs.map(s => s.b), ...u.fonts.map(f => f.b));
  const to = Math.min(u.exit, ...u.segs.map(s => s.c), ...u.fonts.map(f => f.c));
  return [from, to];
};

/** The manifest a plan reads (re-exported for the tests). */
export type { Manifest };
