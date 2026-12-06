// glyph-morph's plan: one giant letter at a time, turning into shapes (slices, bars, dots, rings, an extruded shadow,
// stripes), beside a small caption of the lyric that stays put. Pure, with no JSX, so it is tested in node with a
// stand-in measure; index.tsx only draws what `lookAt` and `captionAt` give for the current frame.
//
// The caption is where the lyric is read: a line (a long one in phrases of at most two rows; lines sung too fast to
// read one by one stacked as rows of one caption), arriving just before its first word and staying until the next
// one, or for its reading time and a hold. The giant letter is the picture beside it: the first letter of the key
// word of each short unit of words (at least GLYPH_MIN long, so it changes under 3 times a second), or one a caption.
// Its whole life is one shape: it grows in from bars or dots, morphs while it holds (one step on a fast verse, a step
// every beat or so on a slow line, each step through the plain letter, so every change is a real change of shape)
// and dissolves into bars or dots, which the next letter grows out of.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, ENTERS, GIANTS, MORPHS, PALETTES, PICKS, PLACES, type Options } from './options.ts';

/** A caption is whole (sharp, at rest, full strength) at least this long, seconds. */
export const WHOLE = 0.25;
/** A caption arrives this long before its first word is sung, seconds. */
export const LEAD = 0.1;
/** A caption may start at most this late on its first word (when the one before needs its WHOLE), seconds. */
export const LATE = 0.2;
/** A caption takes a line sung within this of its first drawn frame, at most, seconds. */
export const EARLY_JOIN = 0.4;
/** Two words this far apart or more are never in one caption joined across lines, seconds. */
export const NEVER_JOIN = 0.5;
/** The caption's entrance (a quick rise and fade) and its exit at the end of a stretch of singing, seconds, at most. */
export const ENTER = 0.12;
export const EXIT = 0.35;
/** A short caption with nothing after it stays about this long, seconds. */
const SOLO = 1;
/** A giant letter lives at least this long (unless its stretch of singing is shorter), long enough to morph. */
export const GLYPH_MIN = 0.75;
/** A letter is that of a word sung at most LETTER_EARLY after it starts, or at most LETTER_LATE before, seconds. */
export const LETTER_EARLY = 0.4;
export const LETTER_LATE = 0.2;
/** A letter starts with a caption rather than a word when one comes within this after its least life, seconds. */
const PREFER = 0.5;
/** At a handover the old letter dissolves over at most HAND_OUT and the next grows over at most HAND_IN, seconds. */
export const HAND_OUT = 0.12;
export const HAND_IN = 0.16;
/** At a handover the letters dissolve this far (1 is all gone), so a few bars or specks carry over. */
const HAND_KEEP = 0.8;
/** The first letter of a stretch grows in over at most this, seconds. */
const GROW = 0.4;
/** Morph steps are at least this far apart, seconds; with no beats in reach they come every PACE. */
export const STEP_MIN = 0.4;
const PACE = 0.7;
/** A morph step takes at most this long, seconds. */
const MORPH = 0.24;
/** The plain letter stands at least this long (at most 40 % of its hold) before its first morph step, seconds. */
const REST = 0.3;
/** A unit ends this much before the next line of another part of the score starts (its first unit may start that early), seconds. */
export const PART_MARGIN = 0.2;
/** Changes of the giant letter in any one second, at most: its colour; and its starts and morph steps together. */
export const MAX_CHANGES = 3;
/** Caption rows sit this many times the size apart; the caption has room for two. */
const PITCH = 1.18;
const BAND_ROWS = 2;
/** The size floor of a lyric word, a share of the region's shorter side. */
const FLOOR_SIZE = 0.045;
/** Slices the letter is cut into for the slice and bar shapes. */
export const BANDS = 9;
/** How far a slice shifts sideways at full strength, a share of the letter's size. */
const SLICE = 0.09;

export const PALETTE: Record<(typeof PALETTES)[number], string[]> = {
  orange: ['#ff5a1f'],
  poster: ['#ff5a1f', '#ff4f7a', '#f5e83a', '#ffc69e', '#3cd2f5'],
  spectrum: ['#ff3d7f', '#3da5ff', '#ffd23d', '#8a63ff', '#33e0a1', '#ff7a2f'],
  cream: ['#f1e9d6'],
  pink: ['#ff9ec4', '#ff4b4b', '#5c8dff'],
  video: ['#ff5a1f'],
};

/** A shape the letter takes while it holds. */
export type Kind = 'slice' | 'dots' | 'bars' | 'pixel' | 'rings' | 'shadow' | 'stripes' | 'outline';
/** Each morph set's shapes, in the order they come (a letter starts at a seeded one). */
export const SETS: Record<(typeof MORPHS)[number], Kind[]> = {
  mixed: ['slice', 'dots', 'bars'],
  erode: ['dots'],
  pixel: ['pixel'],
  contour: ['rings'],
  treatments: ['shadow', 'stripes', 'outline', 'dots', 'rings'],
  slices: ['stripes', 'slice'],
};
/** How strong each shape is held: strong enough to see, light enough that the letter still reads. */
const AMOUNT: Record<Kind, number> = { slice: 1, dots: 0.4, bars: 0.5, pixel: 0.45, rings: 1, shadow: 1, stripes: 1, outline: 1 };

type Mode = 'bars' | 'dots';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices the default's, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    font: o.font || DEFAULTS.font,
    weight: clamp(o.weight, 100, 900),
    pick: pick(PICKS, o.pick, DEFAULTS.pick),
    giant: pick(GIANTS, o.giant, DEFAULTS.giant),
    morph: pick(MORPHS, o.morph, DEFAULTS.morph),
    enter: pick(ENTERS, o.enter, DEFAULTS.enter),
    palette: pick(PALETTES, o.palette, DEFAULTS.palette),
    caption: {
      on: o.caption.on,
      place: pick(PLACES, o.caption.place, DEFAULTS.caption.place),
      size: clamp(o.caption.size, FLOOR_SIZE, 0.2),
      font: o.caption.font || DEFAULTS.caption.font,
      weight: clamp(o.caption.weight, 100, 900),
    },
    hold: clamp(o.hold, 0, 5),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.035 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

// --- letters ---

const VIRAMA = /[्্੍્୍்్್്්ฺ྄္្‍]$/u;
/** A text's letters as they are drawn: a letter with its marks is one, and a conjunct (letters joined by a virama) is one. */
export const clusters = (s: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  const raw = Seg
    ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment)
    : [...s].reduce<string[]>((out, ch) => (/\p{M}/u.test(ch) && out.length ? ((out[out.length - 1] += ch), out) : (out.push(ch), out)), []);
  const out: string[] = [];
  for (const g of raw) {
    const last = out[out.length - 1];
    if (last !== undefined && VIRAMA.test(last)) out[out.length - 1] = last + g;
    else out.push(g);
  }
  return out;
};
const isLetter = (g: string) => /[\p{L}\p{N}]/u.test(g);
/** A word's first letter or digit with its marks (never a mark alone), or null when it has none. */
export const firstLetter = (word: string): string | null => clusters(word).find(isLetter) ?? null;
/** The letter in capitals when that keeps it one letter (ß stays ß). */
const upper = (g: string) => {
  const u = g.toLocaleUpperCase();
  return clusters(u).length === 1 ? u : g;
};

// --- words ---

export type Word = { text: string; at: number; end: number; hero: boolean; line: number };

/** Which words of a line are marked (`<b>` in its metadata's htmlText), by place. */
const heroes = (line: LyricLine, n: number): boolean[] => {
  const html = line.metadata?.htmlText;
  if (typeof html !== 'string' || !html.includes('<b>')) return Array(n).fill(false);
  const out: boolean[] = [];
  let bold = false;
  for (const token of html.split(/\s+/).filter(Boolean)) {
    const opens = token.includes('<b>');
    const closes = token.includes('</b>');
    const text = token.replace(/<[^>]*>/g, '');
    if (text) out.push(bold || opens);
    if (opens) bold = true;
    if (closes) bold = false;
  }
  return Array.from({ length: n }, (_, i) => out[i] ?? false);
};

/** A line's words with their times: the words' own when they match the text, else spread evenly over the line. */
const wordsOf = (line: LyricLine, index: number): Word[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const n = texts.length;
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start));
  const end = Math.max(line.end, line.start + 0.1 * n);
  const hero = heroes(line, n);
  let at = -Infinity;
  const starts = texts.map((_, i) => (at = Math.max(at, usable ? own[i].start : line.start + (i * (end - line.start)) / n)));
  return texts.map((text, i) => ({
    text,
    at: starts[i],
    end: Math.max(starts[i], usable && Number.isFinite(own[i].end) ? own[i].end : i + 1 < n ? starts[i + 1] : end),
    hero: hero[i],
    line: index,
  }));
};

// --- caption layout ---

/** The words in rows no wider than `width`, each row as full as it can be; a word wider than a row is cut between its letters. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[][] => {
  const rows: string[][] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last && measure([...last, word].join(' '), size) <= width) last.push(word);
    else rows.push([word]);
  }
  return rows;
};

/** A caption's rows (word indices) and size: each part (a line, or a phrase of one) on its own rows, two rows in all. */
const layoutRows = (parts: string[][], base: number, floor: number, width: number, measure: Measure): { rows: number[][]; size: number } => {
  const indexRows = (rows: string[][][]) => {
    let k = 0;
    return rows.flatMap(part => part.map(r => r.map(() => k++)));
  };
  const at = (size: number) => parts.map(p => wrap(p, width, size, measure));
  const fits = (rows: string[][][], size: number) => rows.flat().length <= BAND_ROWS && rows.flat().every(r => measure(r.join(' '), size) <= width + 1e-6);
  for (let size = base; size >= floor - 1e-9; size *= 0.94) {
    const rows = at(size);
    if (fits(rows, size)) return { rows: indexRows(rows), size };
    // parts that do not fit a row each share rows
    const all = [wrap(parts.flat(), width, size, measure)];
    if (fits(all, size)) return { rows: indexRows(all), size };
  }
  // the last resort: smaller than the floor until it fits
  let size = floor;
  let all = [wrap(parts.flat(), width, size, measure)];
  while (!fits(all, size) && size > 2) {
    size *= 0.92;
    all = [wrap(parts.flat(), width, size, measure)];
  }
  return { rows: indexRows(all), size };
};

/** A line's words cut into the fewest even phrases that each fit two caption rows at the size. */
const phrasesOf = (words: Word[], size: number, width: number, measure: Measure): Word[][] => {
  const fits = (ws: Word[]) => wrap(ws.map(w => w.text), width, size, measure).length <= BAND_ROWS;
  for (let count = 1; count <= words.length; count++) {
    const per = words.length / count;
    const pieces = Array.from({ length: count }, (_, k) => words.slice(Math.round(k * per), Math.round((k + 1) * per)));
    if (pieces.every(fits) || count === words.length) return pieces.filter(p => p.length);
  }
  return [words];
};

// --- the plan ---

export type CaptionRow = { words: number[]; text: string; x: number; y: number; w: number };
/** A caption: its words, rows and size, and when it shows: it rises in from `from` (whole at `wholeAt`) and goes at `to`, fading from `exitFrom`. */
export type Screen = {
  id: string;
  words: Word[];
  rows: CaptionRow[];
  size: number;
  from: number;
  wholeAt: number;
  exitFrom: number;
  to: number;
  /** Ids of the lines it shows. */
  lines: string[];
};
/** A morph step: from `at` over `dur` the letter goes from its shape to `kind` (through the plain letter). */
export type Step = { at: number; dur: number; kind: Kind };
/** A letter's ink from where its text is anchored (the middle of its advance, on its baseline), px at a size. */
export type Ink = { left: number; right: number; ascent: number; descent: number };
/** A letter's ink at a size: the page reads it off the font (canvas); the tests use the stand-in below. */
export type InkMeasure = (text: string, size: number) => Ink;
/** A giant letter and its life. */
export type Glyph = {
  id: string;
  text: string;
  /** Where its text is anchored (the middle of its advance) and its baseline, frame px. */
  x: number;
  baseline: number;
  /** Its ink box, frame px: the plain letter as drawn, before slices, shadow or outline. */
  ink: { x: number; y: number; w: number; h: number };
  /** The ink's centre, and its width, frame px; its font size. */
  cx: number;
  cy: number;
  w: number;
  size: number;
  /** How far the slices may travel sideways when it dissolves into bars, px. */
  travel: number;
  from: number;
  to: number;
  /** Seconds it grows in from `from`, and dissolves before `to`. */
  enter: number;
  exit: number;
  enterMode: Mode;
  exitMode: Mode;
  /** Its colour: an index into the palette. */
  colour: number;
  steps: Step[];
  /** The word that gave it its letter: a caption and the word's place in it. */
  key: { screen: number; word: number };
  /** It grows out of the letter before it, and dissolves into the next one (a handover, not out of or into nothing). */
  handIn: boolean;
  handOut: boolean;
  /** Pixel squares instead of round dots. */
  square: boolean;
  seed: number;
};
/** The word of a caption marked in the letter's colour (none when the caption is that one word), and when. */
export type Mark = { screen: number; words: number[]; from: number; to: number };
export type Geometry = { region: Region; edge: number; area: { x: number; y: number; w: number; h: number }; band: { x: number; y: number; w: number; h: number } | null };
export type StylePlan = { screens: Screen[]; glyphs: Glyph[]; marks: Mark[]; o: Options; geo: Geometry; palette: number };

/**
 * A stand-in for a font's ink, a share of the size, for the four fonts the card names (read off their files: Archivo
 * Black, Inter 600, Silkscreen; Lobster from Lobster Two Bold, with room to spare), any other font roomy: capitals and
 * digits (`capDesc` under them for Q and J, `capLow` for the rest: a script's capitals have swashes below), short lowercase (`x`, g's ear included), tall lowercase (`asc`), descenders
 * (`desc`), and half the widest letter's ink (`half`). Accented and other letters get the full em and more.
 */
const FONT_INK: Record<string, { cap: number; capDesc: number; capLow: number; x: number; asc: number; desc: number; half: number }> = {
  'Archivo Black': { cap: 0.71, capDesc: 0.14, capLow: 0.02, x: 0.64, asc: 0.75, desc: 0.22, half: 0.39 },
  Inter: { cap: 0.75, capDesc: 0.07, capLow: 0.02, x: 0.57, asc: 0.78, desc: 0.22, half: 0.35 },
  Lobster: { cap: 0.8, capDesc: 0.24, capLow: 0.24, x: 0.58, asc: 0.8, desc: 0.28, half: 0.42 },
  Silkscreen: { cap: 0.64, capDesc: 0.13, capLow: 0.02, x: 0.64, asc: 0.64, desc: 0.13, half: 0.39 },
};
const ROOMY = { cap: 0.8, capDesc: 0.25, capLow: 0.25, x: 0.65, asc: 0.85, desc: 0.3, half: 0.45 };
/** A font's ink as the node tests take it (the page reads the font itself): by kind of letter, a little over the real one. */
export const standInInk =
  (font: string, measure: Measure): InkMeasure =>
  (text, size) => {
    const f = FONT_INK[font] ?? ROOMY;
    const c = text[0] ?? '';
    const low = 0.02;
    const [ascent, descent] = /[A-Z0-9]/.test(c)
      ? [f.cap, /[QJ]/.test(c) ? f.capDesc : f.capLow]
      : /[gpqy]/.test(c)
        ? [f.x, f.desc]
        : /[fj]/.test(c)
          ? [f.asc, f.desc]
          : /[bdhiklt]/.test(c)
            ? [f.asc, low]
            : /[a-z]/.test(c)
              ? [f.x, low]
              : [1.05, Math.max(f.desc, 0.3)];
    const half = Math.max(measure(text, size) / 2 + 0.06 * size, f.half * size);
    return { left: half, right: half, ascent: ascent * size, descent: descent * size };
  };
/** The extruded shadow: its steps, and each step's offset, a share of the size. */
export const SHADOW_STEPS = 12;
export const SHADOW_STEP = 0.008;
/** The outline's width, a share of the size. */
export const OUTLINE = 0.022;

/**
 * The plan. The lines are cut into captions: a line a caption (a long one in the fewest even phrases that fit two
 * rows), the next line joining as more rows while a caption would be whole under WHOLE (never across NEVER_JOIN, never
 * a line sung more than EARLY_JOIN after the caption's first frame). A caption rises in LEAD before its first word, and
 * stays until the next caption, or (at the end of a stretch of singing) for its reading time, about 1 s for a short
 * one, and the hold, then fades out with its letter. It is bounded by the song's end and the next line of another
 * part of the score (`manifest.lyrics`), never gone before its last word has been whole WHOLE. The giant letters run
 * through each stretch of captions: each lives at least GLYPH_MIN, starting with a caption (preferred) or a word, and
 * takes the first letter of the key word sung from LETTER_LATE before it starts to LETTER_EARLY after. Each morphs at
 * least once; letter starts and morph steps together come at most MAX_CHANGES in any second. A line with no text is
 * left out; word times are not needed; beats, when the song has them, set the morph steps. An option of the wrong kind
 * falls back to its default. `ink` gives the giant letter's ink in its own font (the caption's words are measured with
 * `measure`); with none, a stand-in by kind of letter.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, ink?: InkMeasure): StylePlan => {
  const o = resolve(options);
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const short = Math.min(region.width, region.height);
  const inner = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const capBase = o.caption.size * short;
  const floor = Math.min(capBase, FLOOR_SIZE * short);
  const bandH = o.caption.on ? capBase * (1 + (BAND_ROWS - 1) * PITCH) : 0;
  const gap = o.caption.on ? capBase * 0.5 : 0;
  const band = o.caption.on ? { x: inner.x, y: o.caption.place === 'top' ? inner.y : inner.y + inner.h - bandH, w: inner.w, h: bandH } : null;
  const area = { x: inner.x, y: o.caption.place === 'top' && band ? inner.y + bandH + gap : inner.y, w: inner.w, h: Math.max(1, inner.h - bandH - gap) };
  const geo: Geometry = { region, edge, area, band };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const set = SETS[o.morph];
  const palette = PALETTE[o.palette].length;

  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const mine = new Set(lines.map(l => l.id));
  const otherStarts = (manifest.lyrics ?? [])
    .filter(l => l.text?.trim() && !mine.has(l.id))
    .map(l => l.start)
    .sort((a, b) => a - b);
  /** The latest a unit whose last line starts at `lineStart` may stay: before another part's next line can start. */
  const boundAfter = (lineStart: number) => {
    const next = otherStarts.find(s => s > lineStart + 1e-6);
    return next === undefined ? Infinity : next - PART_MARGIN - frame;
  };

  // 1. phrases: a line, a long one cut into phrases of two rows
  type Phrase = { words: Word[]; line: LyricLine };
  const phrases: Phrase[] = [];
  shown.forEach((line, li) => {
    const ws = wordsOf(line, li);
    if (!ws.length) return;
    for (const p of phrasesOf(ws, capBase, inner.w, measure)) phrases.push({ words: p, line });
  });

  // 2. captions
  const enterOf = (room: number) => Math.min(ENTER, Math.max(2 * frame, room / 3));
  const screens: Screen[] = [];
  let prevTo = 0;
  for (let k = 0; k < phrases.length; ) {
    const ws = [...phrases[k].words];
    const parts = [phrases[k].words];
    const ids = [phrases[k].line.id];
    const from = Math.max(ws[0].at - LEAD, prevTo, 0);
    let j = k + 1;
    while (j < phrases.length) {
      const nx = phrases[j];
      const room = nx.words[0].at - LEAD - from;
      if (room - enterOf(room) >= WHOLE) break;
      if (nx.words[0].at - ws[ws.length - 1].at >= NEVER_JOIN) break;
      if (nx.words[0].at - from > EARLY_JOIN + 1e-9) break;
      if (parts.length >= 3) break;
      const trial = layoutRows([...parts, nx.words].map(p => p.map(w => w.text)), capBase, floor, inner.w, measure);
      if (trial.size < floor - 1e-9) break;
      ws.push(...nx.words);
      parts.push(nx.words);
      if (!ids.includes(nx.line.id)) ids.push(nx.line.id);
      j++;
    }
    const next = phrases[j];
    const { rows: rowIdx, size } = layoutRows(
      parts.map(p => p.map(w => w.text)),
      capBase,
      floor,
      inner.w,
      measure,
    );
    // the rows sit at the caption's edge of the band: its bottom for a bottom caption, its top for a top one
    const pitch = size * PITCH;
    const top = band ? (o.caption.place === 'top' ? band.y : band.y + band.h - size - (rowIdx.length - 1) * pitch) : inner.y;
    const rows: CaptionRow[] = rowIdx.map((r, i) => {
      const text = r.map(n => ws[n].text).join(' ');
      return { words: r, text, x: inner.x, y: top + i * pitch, w: measure(text, size) };
    });
    const lastAt = Math.max(...ws.map(w => w.at));
    const lastEnd = Math.max(...ws.map(w => w.end));
    const lastLineStart = Math.max(...ws.map(w => shown[w.line].start));
    const bound = Math.min(songEnd, boundAfter(lastLineStart));
    const nextFrom = next ? next.words[0].at - LEAD : Infinity;
    const room0 = Math.min(nextFrom, bound) - from;
    const enter = enterOf(room0);
    const wholeAt = from + enter;
    // never gone before its last word has been whole for WHOLE
    const floorWhole = Math.max(wholeAt, lastAt) + WHOLE;
    const naturalWhole = Math.max(lastEnd + o.hold, wholeAt + Math.max(0.3 + 0.12 * ws.length, SOLO), floorWhole);
    let to: number;
    let exitFrom: number;
    if (next && nextFrom <= naturalWhole + EXIT && nextFrom <= bound) {
      // the next caption takes over: this one stays whole until it comes (up to LATE into its time to be whole WHOLE)
      to = Math.max(nextFrom, Math.min(wholeAt + WHOLE, next.words[0].at + LATE));
      to = Math.min(to, songEnd);
      exitFrom = to;
    } else {
      // the end of a stretch: whole for its reading time and hold, then it fades; the bound shortens the exit, then the hold
      to = Math.min(naturalWhole + EXIT, bound);
      to = Math.min(Math.max(to, floorWhole + frame), songEnd);
      exitFrom = to - clamp(to - floorWhole, 0, EXIT);
    }
    if (to > from)
      screens.push({ id: `${phrases[k].line.id}:${screens.length}`, words: ws, rows, size, from, wholeAt: Math.min(wholeAt, to), exitFrom: Math.max(exitFrom, Math.min(wholeAt, to)), to, lines: ids });
    prevTo = Math.max(prevTo, to);
    k = j;
  }

  // 3. the giant letters, stretch by stretch (captions handing over to each other)
  const inkFor = ink ?? standInInk(o.font, measure);
  const lettered = (w: Word) => !!firstLetter(w.text);
  type Raw = { from: number; to: number; key: { screen: number; word: number }; text: string };
  const raws: Raw[] = [];
  const stretches: number[][] = [];
  screens.forEach((s, si) => {
    const last = stretches[stretches.length - 1];
    if (last && Math.abs(screens[last[last.length - 1]].to - s.from) < 1e-6) last.push(si);
    else stretches.push([si]);
  });
  for (const stretch of stretches) {
    /** The key word sung from LETTER_LATE before t to LETTER_EARLY after it, in this stretch. */
    const keyAt = (t: number): { screen: number; word: number } | null => {
      const near: { screen: number; word: number; w: Word }[] = [];
      for (const si of stretch)
        screens[si].words.forEach((w, wi) => {
          if (w.at >= t - LETTER_LATE - 1e-9 && w.at <= t + LETTER_EARLY + 1e-9 && lettered(w)) near.push({ screen: si, word: wi, w });
        });
      if (!near.length) return null;
      let best = near[0];
      if (o.pick === 'key') {
        const hero = near.find(n => n.w.hero);
        const size = (w: Word) => clusters(w.text).filter(isLetter).length;
        best = hero ?? near.reduce((a, n) => (size(n.w) > size(a.w) ? n : a), near[0]);
      }
      return { screen: best.screen, word: best.word };
    };
    // where a letter may start: a caption's start, or (a letter a run) a word's
    const starts: { t: number; first: boolean }[] = [];
    for (const si of stretch) {
      const s = screens[si];
      starts.push({ t: s.from, first: true });
      if (o.giant === 'unit') s.words.forEach((w, wi) => wi > 0 && starts.push({ t: Math.max(s.from, w.at - 0.05), first: false }));
    }
    starts.sort((a, b) => a.t - b.t || Number(b.first) - Number(a.first));
    const end = screens[stretch[stretch.length - 1]].to;
    let cur = starts.find(s => keyAt(s.t));
    while (cur) {
      const key = keyAt(cur.t)!;
      const least = cur.t + GLYPH_MIN;
      const eligible = starts.filter(s => s.t >= least - 1e-9 && s.t <= end - GLYPH_MIN + 1e-9 && keyAt(s.t));
      const next = eligible.find(s => s.first && s.t <= least + PREFER) ?? eligible[0];
      const w = screens[key.screen].words[key.word];
      const g = firstLetter(w.text)!;
      raws.push({ from: cur.t, to: next ? next.t : end, key, text: o.caps ? upper(g) : g });
      cur = next;
    }
  }
  const adjacent = (a: Raw, b: Raw) => Math.abs(a.to - b.from) < 1e-6;

  const beats = (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const changes: number[] = [];
  let colour = 0;
  const shadowed = set.includes('shadow') ? SHADOW_STEPS * SHADOW_STEP : 0;
  const stroke = set.includes('outline') ? OUTLINE / 2 : 0;
  const glyphs: Glyph[] = raws.map((r, gi) => {
    const prev = raws[gi - 1];
    const next = raws[gi + 1];
    const fromPrev = !!prev && adjacent(prev, r);
    const toNext = !!next && adjacent(r, next);
    const dur = r.to - r.from;
    const seed = hash(`${screens[r.key.screen].id}|${gi}|${r.text}`);
    const modeOf = (s: number): Mode => (o.enter === 'bars' || o.enter === 'dots' ? o.enter : o.morph === 'mixed' ? (s % 2 ? 'bars' : 'dots') : o.morph === 'slices' ? 'bars' : 'dots');
    const enterMode = modeOf(seed);
    const enter = fromPrev ? Math.min(HAND_IN, dur / 3) : Math.min(GROW, dur / 3);
    // the caption it ends with
    const s = screens.find(x => x.from < r.to - 1e-9 && r.to <= x.to + 1e-6) ?? screens[r.key.screen];
    // at a handover the old letter dissolves the way the next one grows; at a stretch's end, with its caption
    const exit = toNext ? Math.min(HAND_OUT, dur / 4) : Math.min(Math.max(s.to - s.exitFrom, 2 * frame), dur / 3);
    // a new colour each letter, unless that would change it more than MAX_CHANGES times in a second
    if (gi > 0 && palette > 1 && changes.filter(c => c > r.from - 1 + 1e-9).length < MAX_CHANGES) {
      colour = (colour + 1) % palette;
      changes.push(r.from);
    }
    // the ink (with the shadow below and right, the outline round it, the slices' shift beside it) fits the area
    const i100 = inkFor(r.text, 100);
    const hr = (i100.ascent + i100.descent) / 100 + shadowed + 2 * stroke;
    const wr = (i100.left + i100.right) / 100 + shadowed + 2 * stroke;
    const size = Math.max(1, Math.min(area.h / Math.max(hr, 0.05), area.w / (Math.max(wr, 0.05) + 2 * SLICE + 0.06)));
    const top = area.y + (area.h - hr * size) / 2 + stroke * size;
    const left = area.x + (area.w - wr * size) / 2 + stroke * size;
    const inkBox = { x: left, y: top, w: ((i100.left + i100.right) / 100) * size, h: ((i100.ascent + i100.descent) / 100) * size };
    const steps: Step[] = [];
    const hs = r.from + enter;
    const he = r.to - exit;
    const hold = he - hs;
    if (hold >= 0.12) {
      const first = hs + Math.min(REST, 0.4 * hold);
      const last = he - 0.12;
      const times: number[] = [];
      for (const b of beats) if (b >= first - 1e-9 && b <= last && (!times.length || b - times[times.length - 1] >= STEP_MIN)) times.push(b);
      // no beat in reach: the first step after the rest; long gaps between beats are filled every PACE
      if (!times.length || times[0] - first > PACE) times.unshift(first);
      for (let i = 0; i < times.length; i++) {
        const until = i + 1 < times.length ? times[i + 1] : last + 0.12;
        for (let t = times[i] + PACE; t + STEP_MIN <= until && t <= last; t += PACE) times.splice(++i, 0, t);
      }
      const start = seed % set.length;
      times.forEach((t, i) => steps.push({ at: t, dur: 0, kind: set[(start + i) % set.length] }));
    }
    return {
      id: `g${gi}`,
      text: r.text,
      x: left + (i100.left / 100) * size,
      baseline: top + (i100.ascent / 100) * size,
      ink: inkBox,
      cx: inkBox.x + inkBox.w / 2,
      cy: inkBox.y + inkBox.h / 2,
      w: inkBox.w,
      size,
      travel: Math.max(0, (area.w - wr * size) / 2 - SLICE * size),
      from: r.from,
      to: r.to,
      enter,
      exit,
      enterMode,
      exitMode: enterMode,
      colour,
      steps,
      key: r.key,
      handIn: fromPrev,
      handOut: toNext,
      square: o.morph === 'pixel',
      seed,
    };
  });
  // letter starts and morph steps together: at most MAX_CHANGES in any second; a letter that loses every step to the
  // cap takes one later in its hold where the cap allows
  const events = glyphs.map(g => g.from).sort((a, b) => a - b);
  const fits = (t: number) => {
    const ev = [...events.filter(e => e > t - 1 && e < t + 1), t].sort((a, b) => a - b);
    for (let a = 0, b = 0; a < ev.length; a++) {
      while (b < ev.length && ev[b] < ev[a] + 1 - 1e-9) b++;
      if (b - a > MAX_CHANGES) return false;
    }
    return true;
  };
  for (const g of glyphs) {
    const he = g.to - g.exit;
    const wanted = g.steps;
    const kept: Step[] = [];
    for (const s of wanted)
      if (fits(s.at)) {
        kept.push(s);
        events.push(s.at);
      }
    if (!kept.length && wanted.length)
      for (let t = wanted[0].at; t <= he - 0.12 + 1e-9; t += 0.05)
        if (fits(t)) {
          kept.push({ ...wanted[0], at: t });
          events.push(t);
          break;
        }
    kept.forEach((s, i) => (s.dur = Math.max(2 * frame, Math.min(MORPH, (i + 1 < kept.length ? kept[i + 1].at : he) - s.at))));
    g.steps = kept;
  }
  // at a handover the old letter dissolves the way the next one grows
  glyphs.forEach((g, i) => {
    const next = glyphs[i + 1];
    if (next && Math.abs(g.to - next.from) < 1e-6) g.exitMode = next.enterMode;
  });
  // the word that gave the letter is marked while the letter is up and its caption shows (not when it is the caption's only word)
  const marks: Mark[] = glyphs.map(g => {
    const s = screens[g.key.screen];
    return { screen: g.key.screen, words: s.words.length > 1 ? [g.key.word] : [], from: Math.max(g.from, s.from), to: Math.min(g.to, s.to) };
  });
  return { screens, glyphs, marks, o, geo, palette };
};

// --- what is drawn at a moment ---

/** The caption at song time t: its strength (0 to 1) and how far below its place it still is, px. */
export const captionAt = (p: StylePlan, t: number): { screen: Screen; index: number; opacity: number; dy: number } | null => {
  if (!p.o.caption.on) return null;
  const index = p.screens.findIndex(s => t >= s.from && t < s.to);
  if (index < 0) return null;
  const s = p.screens[index];
  const e = s.wholeAt > s.from ? ease((t - s.from) / (s.wholeAt - s.from)) : 1;
  const x = s.to > s.exitFrom && t > s.exitFrom ? clamp((t - s.exitFrom) / (s.to - s.exitFrom)) : 0;
  const opacity = Math.min(e, 1 - x);
  // it rises from a little below its place, never further than the region's edge margin
  return opacity > 0 ? { screen: s, index, opacity, dy: (1 - e) * Math.min(0.3 * s.size, 0.8 * p.geo.edge) } : null;
};

/** Whether the caption is whole at t: every word at full strength (0.9 or more) and at rest. */
export const captionWholeAt = (p: StylePlan, t: number): boolean => {
  const c = captionAt(p, t);
  return !!c && c.opacity >= 0.9 && c.dy < 0.5;
};

/** The caption's word marked at t (in the letter's colour): the one that gave the giant letter, while that letter is up; none when it is the caption's only word. */
export const markedAt = (p: StylePlan, t: number): Set<number> => {
  const c = captionAt(p, t);
  const g = p.glyphs.find(x => t >= x.from && t < x.to);
  if (!c || !g || g.key.screen !== c.index || c.screen.words.length < 2) return new Set();
  return new Set([g.key.word]);
};

/** How a giant letter is drawn at a moment: everything index.tsx needs, worked out here so the tests read it too. */
export type Look = {
  glyph: Glyph;
  /** Whole-letter strength. */
  opacity: number;
  /** The slices: their sideways shift each (px), and how thin they are (0 whole, 1 gone). Null when it is not sliced. */
  bands: { dx: number[]; thin: number } | null;
  /** How far the letter is eroded into dots (0 whole, 1 gone). */
  erosion: number;
  shadow: number;
  stripes: number;
  outline: number;
  rings: number;
  /** Seconds the present shape has been held, for its slow motion (stripes turning, rings flowing). */
  phase: number;
};

/** The shape and amount at time t of a letter's hold, through the plain letter between two shapes. */
const shapeAt = (g: Glyph, t: number): { kind: Kind | null; amount: number; phase: number } => {
  let kind: Kind | null = null;
  let since = g.from;
  for (const s of g.steps) {
    if (t < s.at) break;
    const m = (t - s.at) / s.dur;
    if (m < 1) {
      // out of the shape it had, then into the next one
      // from the plain letter it grows into the shape over the whole step
      if (!kind) return { kind: s.kind, amount: AMOUNT[s.kind] * ease(m), phase: t - s.at };
      if (m < 0.5) return { kind, amount: AMOUNT[kind] * ease(1 - 2 * m), phase: t - since };
      return { kind: s.kind, amount: AMOUNT[s.kind] * ease(2 * m - 1), phase: t - (s.at + s.dur / 2) };
    }
    kind = s.kind;
    since = s.at + s.dur / 2;
  }
  return kind ? { kind, amount: AMOUNT[kind], phase: t - since } : { kind: null, amount: 0, phase: 0 };
};

/** Each slice's own direction and spread, from the letter's seed. */
const bandSeeds = (g: Glyph) => {
  const r = rng(g.seed);
  return Array.from({ length: BANDS }, (_, i) => ({ dir: (i % 2 ? 1 : -1) * (r() < 0.25 ? -1 : 1), spread: 0.5 + 0.5 * r(), phase: r() * Math.PI * 2 }));
};

/** The giant letter at song time t, or null when none shows. */
export const lookAt = (p: StylePlan, t: number): Look | null => {
  const g = p.glyphs.find(x => t >= x.from && t < x.to);
  if (!g) return null;
  const e = g.enter > 0 ? clamp((t - g.from) / g.enter) : 1;
  const x = g.exit > 0 && t > g.to - g.exit ? clamp((t - (g.to - g.exit)) / g.exit) : 0;
  const leaving = x > 0;
  // at a handover a few bars or specks are left at the swap, so the shapes carry over from one letter to the next
  const handover = leaving ? g.handOut : g.handIn;
  const u = ease(leaving ? x : 1 - e) * (handover ? HAND_KEEP : 1);
  const mode = leaving ? g.exitMode : g.enterMode;
  const { kind, amount, phase } = shapeAt(g, t);
  const seeds = bandSeeds(g);
  const slice = kind === 'slice' ? amount : 0;
  const barred = kind === 'bars' ? amount : 0;
  let bands: Look['bands'] = null;
  let opacity = 1;
  if (slice > 0 || barred > 0 || (mode === 'bars' && u > 0)) {
    const out = mode === 'bars' ? u : 0;
    const dx = seeds.map(s => {
      const wobble = 0.75 + 0.25 * Math.sin((2 * Math.PI * phase) / 1.4 + s.phase);
      return s.dir * s.spread * (SLICE * g.size * slice * wobble + g.travel * ease(out));
    });
    bands = { dx, thin: Math.max(0.55 * barred, Math.min(1, out * 1.5) * 0.85) };
    if (out > 0.75 && !handover) opacity = (1 - out) / 0.25;
  }
  const dotted = kind === 'dots' || kind === 'pixel' ? amount * (1 + 0.08 * Math.sin((2 * Math.PI * phase) / 1.2)) : 0;
  const erosion = clamp(Math.max(dotted, mode === 'dots' ? u : 0));
  const on = (k: Kind) => (kind === k ? amount : 0);
  return { glyph: g, opacity, bands, erosion, shadow: on('shadow'), stripes: on('stripes'), outline: on('outline'), rings: on('rings'), phase };
};

/** Whether the giant letter reads as a letter at t (not dissolved into bars or dots). */
export const legible = (l: Look | null): boolean => !!l && l.opacity >= 0.5 && (!l.bands || l.bands.thin < 0.5) && l.erosion < 0.6;

/** The dots (or pixel squares) a letter is eroded into at an erosion: centre and radius (half side), frame px; dots scattered (the middle a little first), squares from the edge in. */
export const dotsOf = (g: Glyph, erosion: number): { x: number; y: number; r: number }[] => {
  const pitch = g.size / (g.square ? 9 : 13);
  const half = { w: g.ink.w / 2 + 0.06 * g.size, h: g.ink.h / 2 + 0.06 * g.size };
  const cols = Math.ceil((2 * half.w) / pitch);
  const rowsN = Math.ceil((2 * half.h) / pitch);
  const x0 = g.cx - (cols * pitch) / 2;
  const y0 = g.cy - (rowsN * pitch) / 2;
  const R = g.square ? pitch * 0.51 : pitch * 0.75;
  const W = 0.35;
  const u = erosion * (1 + W);
  const r = rng(g.seed ^ 0x9e3779b9);
  const out: { x: number; y: number; r: number }[] = [];
  for (let j = 0; j < rowsN; j++)
    for (let i = 0; i < cols; i++) {
      const x = x0 + (i + 0.5) * pitch;
      const y = y0 + (j + 0.5) * pitch;
      const d = Math.min(1, Math.hypot((x - g.cx) / half.w, (y - g.cy) / half.h));
      // round dots: mostly scattered, a little more from the middle out, so specks are left all over the letter; pixel
      // squares: from the edge in, so the letter grows out from its middle and shrinks back toward it (no true 2-pixel seed:
      // a letter hollow in the middle shows nothing until its inner edge fills in)
      const th = g.square ? 0.9 * (1 - d) + 0.1 * r() : 0.35 * d + 0.65 * r();
      const rad = R * clamp((th + W - u) / W);
      if (rad > 0.2) out.push({ x, y, r: rad });
    }
  return out;
};

/** The giant letter's ink as drawn from a look: its ink box moved by its slices, with its shadow and outline. */
export const inkOf = (l: Look): { x: number; y: number; w: number; h: number } => {
  const g = l.glyph;
  const lo = l.bands ? Math.min(0, ...l.bands.dx) : 0;
  const hi = l.bands ? Math.max(0, ...l.bands.dx) : 0;
  const depth = l.shadow * SHADOW_STEPS * SHADOW_STEP * g.size;
  const stroke = (l.outline * OUTLINE * g.size) / 2;
  return { x: g.ink.x + lo - stroke, y: g.ink.y - stroke, w: g.ink.w + hi - lo + depth + 2 * stroke, h: g.ink.h + depth + 2 * stroke };
};

/**
 * What the style draws at song time t, in frame pixels: the giant letter's box (its ink, moved by its slices, with its
 * shadow) while it shows, and a box a row of the caption; [] when nothing shows. The conformance tests read this.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const out: TextBox[] = [];
  const l = lookAt(p, t);
  if (l && l.opacity > 0.01 && l.erosion < 0.999 && (!l.bands || l.bands.thin < 0.999)) out.push({ ...inkOf(l), text: l.glyph.text });
  const c = captionAt(p, t);
  if (c) for (const r of c.screen.rows) out.push({ x: r.x, y: r.y + c.dy, w: r.w, h: c.screen.size, text: r.text });
  return out;
};
