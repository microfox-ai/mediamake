// balloon-letters's plan: which words share a screen, where each letter rests, when the letters bounce in, how they
// wobble, squash and change surface while they hold, and how they leave. Worked out once from the lines; pure, with no
// JSX, so it is tested in node with a stand-in measure. index.tsx only draws `poseAt` for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FACE_NAMES, MATERIALS, type Material, type Options } from './options.ts';

/** A unit starts bouncing in this long before its first word is sung, s (so its letters, each 0.2 s of overshoot and
 * settle, are landed within 0.2 s of it). */
export const LEAD = 0.12;
/** A unit starts at least this long before its first word, and later than LEAD where its last word would otherwise be
 * drawn over 0.4 s early (its entrance is then shorter), s. */
const MIN_LEAD = 0.04;
/** A unit is landed at most this long after its first word is sung, s (read on drawn frames: within 0.2 s at 24 fps). */
const LAND = 0.16;
/** A word is never drawn more than this long before it is sung, s (words joined into a unit come with it). */
export const EARLY = 0.4;
/** A unit is never first drawn more than this long before its first word, s: the head start it may take before another
 * part's line, where its usual 0.12 s would leave it short of its 0.25 s whole. */
export const HEAD = 0.2;
/** The hard cap on lateness, read on drawn frames: a unit is whole within this long of its first word, s. */
export const LATE = 0.2;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (every letter landed, at full strength, at rest), s. */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 4;
/** The longest the letters take to bounce in, s (the whole unit is landed by then). */
export const ENTER = 0.28;
/** One letter's overshoot and settle, s, where the room allows: long enough to be seen at any frame rate. */
export const LETTER = 0.2;
/** At least this share of a shortened entrance spreads the letters' starts, first letter to last. */
const STAGGER = 0.2;
/** A unit leaving into the next one squashes over at most this long, where the room after its 0.25 s whole allows, s. */
export const OUT_SQUASH = 0.14;
/** Where it has to give way, a unit's head start is cut down to an entrance of this long before its exit is cut, s. */
const KEEP_ENTER = 0.12;
/** A unit starts to leave no earlier than this long before the latest end of its words, s. */
export const LEAVE = 0.1;
/** A word that starts while another line's word still has more than this long to be sung goes over it (shown beside the
 * held word, not after it), s. */
export const OVER = 0.1;
/** Frame times are compared with this slack, so a unit's end and the next one's start, set to the same number, always
 * fall between the same two frames. */
const EPS = 1e-6;
/** A unit leaving into a gap takes this long to fall apart, s. */
export const OUT = 0.32;
/** The frames two units of one run share at a handover: none (the old one is gone on the frame the next one starts). */
export const HANDOVER_FRAMES = 0;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A unit holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.6;
/** A line's last unit, with a gap after it, stays at least this long landed, s. */
const LINE_TAIL = 0.8;
/** A unit of another part may start this early: a part's last unit is gone this long (plus a frame) before its line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** The words' size at most, as a share of the region's shorter side. */
export const BASE = 0.34;
/** Consecutive units' sizes differ by at most this ratio. */
export const STEP = 1.35;
/** Room kept round a unit for its letters' overshoot and squash, as a factor on its size at rest. */
const PEAK_ROOM = 1.3;
/** Rows of a unit sit this many times the size apart; words in a row this share of the size apart. */
const PITCH = 1.04;
const GAP = 0.24;
/** At rest a letter moves at most this share of its size (the idle wobble stays inside it). */
export const REST = 0.02;
/** The idle wobble's scale swing at the default squash (0.6). */
const WOBBLE = 0.011;
/** A squash on a beat lasts this long, s. */
export const SQUASH_TIME = 0.36;
/** A held unit's surface changes at most this often, s apart. */
const SWAP_EVERY = 0.7;
/** At most this many changes of a unit's look (a squash, a change of surface) in any second. */
export const CHANGES = 3;
/** At most this many key-colour arrivals in any second, across the screen. */
export const KEY_ARRIVALS = 3;
/** With no beats in the song, a held unit squashes on this step, s. */
const NO_BEAT_STEP = 0.8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);

// ---------------------------------------------------------------- colours (pure, shared with index.tsx)

type RGB = [number, number, number];
/** A colour as red, green, blue (0-255): #rgb, #rrggbb or rgb()/rgba(); null for anything else. */
export const parseColour = (v: string): RGB | null => {
  const s = v.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [...m[1]].map(c => parseInt(c + c, 16)) as RGB;
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return [0, 2, 4].map(i => parseInt(m![1].slice(i, i + 2), 16)) as RGB;
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(s);
  if (m) return [1, 2, 3].map(i => clamp(Number(m![i]), 0, 255)) as RGB;
  return null;
};
export const hex = (c: RGB) => `#${c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** A colour's hue, degrees (0 for a grey). */
export const hueOf = ([r, g, b]: RGB): number => {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const d = max - Math.min(x, y, z);
  if (d < 1e-6) return 0;
  const h = max === x ? ((y - z) / d) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return (h * 60 + 360) % 360;
};
/** How far apart two hues are round the colour wheel, degrees (0-180). */
export const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
/** WCAG relative luminance and contrast ratio. */
export const luminance = (c: RGB) => {
  const [r, g, b] = c.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** The style's own balloon colours (pink, purple, aqua, blue, green) and its own key colour (a warm gold). */
export const PALETTE = ['#ff4fa3', '#8f6bff', '#22d3c5', '#3f9bff', '#57d163'];
export const OWN_KEY = '#ffc531';
/** No balloon colour is nearer the key colour than this round the colour wheel, degrees. */
export const KEY_HUE_GAP = 60;

/**
 * The colours drawn: the balloons' palette (the gloss option's one colour, else the style's palette with the video's
 * accent added) and the key colour (the video's hero colour, else gold). A balloon colour within 60° of the key colour's
 * hue is left out, so a balloon is never taken for a key word; a palette left empty falls back to the farthest own colour.
 */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string; accent?: string }): { palette: string[]; key: string } => {
  const keyRgb = parseColour(colours?.hero ?? '') ?? parseColour(OWN_KEY)!;
  const keyHue = hueOf(keyRgb);
  const far = (c: string) => {
    const rgb = parseColour(c);
    return !!rgb && hueGap(hueOf(rgb), keyHue) >= KEY_HUE_GAP;
  };
  const one = parseColour(o.gloss);
  let palette = one ? [hex(one)].filter(far) : [...PALETTE, ...(colours?.accent && parseColour(colours.accent) ? [hex(parseColour(colours.accent)!)] : [])].filter(far);
  palette = [...new Set(palette)];
  if (!palette.length) palette = [[...PALETTE].sort((a, b) => hueGap(hueOf(parseColour(b)!), keyHue) - hueGap(hueOf(parseColour(a)!), keyHue))[0]];
  return { palette, key: hex(keyRgb) };
};

// ---------------------------------------------------------------- options

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    face: pick(FACE_NAMES, o.face, DEFAULTS.face),
    gloss: parseColour(o.gloss) ? o.gloss.trim() : '',
    material: pick(MATERIALS, o.material, DEFAULTS.material),
    squash: Number.isFinite(o.squash) && o.squash >= 0 && o.squash <= 1 ? o.squash : DEFAULTS.squash,
    swap: o.swap,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(region.width, region.height) * 0.04);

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

/** A sung word: its line, its place in the song's order of lines, whether it ends its line and whether it is marked. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; lineIndex: number; last: boolean; key: boolean };

/**
 * The song's words in the order they are sung. Every word of every line is kept: where a line starts before an earlier
 * line's words are all sung (a duet, an ad-lib), the two lines' words interleave by their times (a tie keeps the lines'
 * order). `last` marks each line's last word.
 */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const out: (Sung & { order: number })[] = [];
  shown.forEach((line, li) => {
    const words = timedWords(line);
    const keys = marksOf(line, words.map(w => w.text));
    words.forEach((w, k) => out.push({ ...w, line, lineIndex: li, last: k === words.length - 1, key: keys[k], order: li * 1e4 + k }));
  });
  out.sort((a, b) => a.start - b.start || a.order - b.order);
  return out.map(({ order: _, ...w }) => w);
};

/**
 * The song's words in two runs: the main run, and the words sung over a held word. A word that starts while a word of
 * another line (in the main run) still has more than 0.1 s to be sung goes over it: it is shown beside the held word, in
 * its own row, so the held word stays while it is sung and the other voice is still read on time.
 */
export const voicesOf = (S: Sung[]): { main: Sung[]; over: Sung[] } => {
  const main: Sung[] = [];
  const over: Sung[] = [];
  for (const w of S) {
    const held = main.some(m => m.line !== w.line && m.start <= w.start + 1e-9 && m.end - w.start > OVER + 1e-9);
    (held ? over : main).push(w);
  }
  return { main, over };
};

// ---------------------------------------------------------------- units

/** 0.25 s rounded up to whole frames: a stretch that long holds at least that many drawn frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * The entrance and the exit squash of a unit with `room` seconds before the next one. Its 0.25 s whole comes first; of
 * what is left the entrance takes up to 0.2 s, then the exit squash up to 0.14 s, then the entrance the rest up to 0.3 s.
 * The entrance is at least 2 frames.
 */
export const shareOf = (room: number, frame: number): { enter: number; out: number } => {
  const left = Math.max(0, room - aimOf(frame));
  const enter = clamp(left <= LETTER ? left : Math.max(LETTER, left - OUT_SQUASH), Math.min(2 * frame, ENTER), ENTER);
  return { enter, out: clamp(left - enter, 0, OUT_SQUASH) };
};
export const entranceOf = (room: number, frame: number) => shareOf(room, frame).enter;
/** When the unit of words i..j starts: LEAD before its first word, later where its last word would be drawn over 0.4 s early. */
const unitStart = (S: Sung[], i: number, j: number) => Math.max(0, S[i].start - LEAD, S[j].start - EARLY);
/** An entrance cut so the unit is landed by LAND after its first word (at least 2 frames). */
const landedBy = (S: Sung[], i: number, start: number, enter: number, frame: number) => Math.max(Math.min(2 * frame, ENTER), Math.min(enter, S[i].start + LAND - start));

/**
 * The units: runs of words shown together. A word that can stand landed 0.25 s by itself stands alone; words join only
 * where they come too fast, and cross a line break only where that is the only way to give a unit its 0.25 s. Of the
 * cuts of the song, it takes the one that leaves no unit short of 0.25 s, then the one that shares the screen least,
 * then the one that crosses the fewest line breaks. A unit never takes a word sung 0.5 s or more after the one before,
 * one it would draw more than 0.4 s before it is sung, nor a fifth word.
 *
 * `boundOf` (a part of a score) gives the time a word's unit is gone by before another part's line. The last unit before
 * such a line is counted to that time, on the frame grid: a word with no room to stand there joins the words before it
 * only while every word of the unit keeps both time caps (first drawn no more than 0.4 s before its last word is sung,
 * whole within 0.2 s of its first), else it stands as a short unit of its own, and it is left out only when it could not
 * be drawn for 2 frames. A unit never reaches across another part's line.
 */
export const unitsOf = (S: Sung[], frame: number, boundOf?: (w: Sung) => number): [number, number][] => {
  const n = S.length;
  const aim = aimOf(frame);
  const fps = 1 / frame;
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  // the next unit starts no earlier than LEAD before its first word
  const nextOf = (j: number) => (j + 1 < n ? Math.max(0, S[j + 1].start - LEAD) : Infinity);
  const wholeFor = (i: number, j: number) => {
    const next = nextOf(j);
    const start = unitStart(S, i, j);
    return next - start - landedBy(S, i, start, entranceOf(next - start, frame), frame);
  };
  // a unit ending in word j is gone by this frame time before another part's line (its last frame at or before the bound)
  const limitOf = (j: number) => {
    const b = boundOf ? boundOf(S[j]) : Infinity;
    return Number.isFinite(b) ? Math.floor(b * fps + 1e-6) / fps + frame : Infinity;
  };
  const best: number[] = [0];
  const from: number[] = [0];
  // the last unit before another part's line, gone by `limit`: how long it stands whole on drawn frames, or null when it
  // cannot be drawn for 2 frames or cannot land within 0.2 s of its first word. It takes a head start of up to 0.2 s
  // where it would otherwise be short, once the unit before it (as cut so far) has stood its own 0.25 s
  const tailWhole = (i: number, j: number, limit: number): number | null => {
    let start = Math.max(0, S[i].start - HEAD, S[j].start - EARLY, Math.min(unitStart(S, i, j), limit - aim - 2 * frame));
    if (i > 0) {
      const h = from[i];
      const before = Math.max(unitStart(S, h, i - 1), h > 0 ? Math.min(S[h - 1].end, S[h].start + LAND - 2 * frame) : -Infinity);
      start = Math.max(start, up(before) + 2 * frame + aim + frame);
    }
    const first = up(start);
    const frames = Math.round((limit - first) * fps);
    const enter = Math.min(2, frames - 1);
    if (frames < 2 || first + enter * frame > S[i].start + LATE + 1e-9) return null;
    return (frames - enter) * frame;
  };
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    from[j] = j - 1;
    // the bound ends this unit where it comes before the next unit could start
    const limit = limitOf(j - 1);
    const tail = limit <= nextOf(j - 1) && limit < Infinity;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1) {
        // growing back to word i: i and i+1 under 0.5 s apart, never from before another part's line into a line after it
        if (!(S[i + 1].start - S[i].start < APART - 1e-9)) break;
        if (boundOf && Number.isFinite(boundOf(S[i])) && S[j - 1].line.start > S[i].line.start + 1e-6) break;
        // and the unit's last word not 0.4 s after its start; before a bound, where it may start later, not 0.4 s
        // after the latest start that still lands it within 0.2 s of its first word (read on frames)
        const usual = S[j - 1].start - (S[i].start - MIN_LEAD) <= EARLY + 1e-9;
        if (!usual && !(tail && up(Math.max(0, S[j - 1].start - EARLY)) + 2 * frame <= S[i].start + LATE + 1e-9)) break;
      }
      let breaks = 0;
      for (let k = i; k < j - 1; k++) if (S[k].last) breaks++;
      const size = j - i;
      const stands = tail ? tailWhole(i, j - 1, limit) : wholeFor(i, j - 1);
      // a unit that cannot be drawn costs more than any unit short of its 0.25 s: a word is left out last
      const short = stands === null ? (aim + 1) * size : Math.max(0, aim - stands);
      const cost = best[i] + 1e5 * short + (size > 1 ? size + 0.1 * (size - 1) : 0) + 3 * breaks;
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
/** One letter (a whole cluster: a Telugu syllable is never split) at rest, in frame px. */
export type Letter = { text: string; word: number; x: number; y: number; w: number; size: number; order: number; turn: number; drop: number; fall: number; phase: number };
export type UnitWord = { text: string; sung: number; key: boolean };
/** A change of a held unit's look: a squash, or a new surface. */
export type Change = { t: number; kind: 'squash' | 'swap' };
export type Unit = {
  id: string;
  lineIds: string[];
  /** Its letters start bouncing in, the entrance's length, it is landed, its exit starts, it is gone. */
  start: number;
  enter: number;
  whole: number;
  exit: number;
  gone: number;
  /** It leaves with a short squash and a pop as the next one starts (true), or falls apart into a gap. */
  handover: boolean;
  /** It holds words sung over a held word of another line (shown in its own row beside it). */
  over: boolean;
  words: UnitWord[];
  letters: Letter[];
  size: number;
  block: Box;
  /** The palette slot of its plain words (one a line), and whether its key words show the key colour. */
  slot: number;
  keyColour: boolean;
  /** Its surface as it lands, and the changes while it holds. */
  material: Material;
  changes: Change[];
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters. */
export const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);
/** Capitals, letter by letter, where a capital is one letter (ß and the like stay as written). */
export const capitals = (s: string) =>
  clusters(s)
    .map(c => {
      const up = c.toLocaleUpperCase();
      return [...up].length === [...c].length ? up : c;
    })
    .join('');

/** The words in 1, 2 or 3 rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (words: string[], size: number, room: { w: number; h: number }, measure: Measure): { rows: number[][]; fit: number; width: number; height: number } => {
  const rowW = (row: number[]) => row.reduce((s, k) => s + measure(words[k], size), 0) + GAP * size * (row.length - 1);
  let best: { rows: number[][]; fit: number; width: number; height: number } | null = null;
  const consider = (rows: number[][]) => {
    const width = Math.max(...rows.map(rowW));
    const height = size + (rows.length - 1) * size * PITCH;
    const fit = Math.min(room.w / Math.max(1e-6, width), room.h / Math.max(1e-6, height));
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.rows.length ? 1.15 : 1)) best = { rows, fit, width, height };
  };
  const ks = words.map((_, k) => k);
  consider([ks]);
  for (let a = 1; a < ks.length; a++) consider([ks.slice(0, a), ks.slice(a)]);
  if (ks.length >= 3) for (let a = 1; a < ks.length - 1; a++) for (let b = a + 1; b < ks.length; b++) consider([ks.slice(0, a), ks.slice(a, b), ks.slice(b)]);
  return best!;
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words join into short units only where they come too fast to stand alone (`unitsOf`). Each unit is
 * centred in the region, in one to three rows, as big as it fits (at most 0.34 of the region's shorter side, never under
 * the floor, at most 1.35 times its neighbour's). With swap each line lands in a surface from a seeded cycle (the
 * material leads). Its letters bounce in one after another as its first word is sung (all there from its first frame,
 * those whose turn has not come waiting small at the start of their bounce), each with about 0.1 s of jelly
 * (up to 0.2 s where there is room), landed within 0.2 s; it holds with a small wobble while its words are sung
 * (squashing on the beat and, held long, changing surface once it has stood whole 0.25 s), and leaves with a short squash
 * and a pop on the frame the next unit starts (two never share a frame), or by falling apart into a gap, never before its
 * last word's end. Words another voice sings over a held word (`voicesOf`) are
 * timed as a run of their own and set in a smaller row above or below it. Before another part's line (manifest.lyrics)
 * it is gone 0.2 s and a frame early. In such a song the order is: that bound, then the time caps (a unit whole within
 * 0.2 s of its first word, no word drawn over 0.4 s early), then the 0.25 s whole, then keeping every word: the last
 * unit before the line starts up to 0.2 s before its first word and the one before it hands over early, it stands under
 * 0.25 s where the bound leaves no more, and it is left out only when it could not be drawn for 2 frames or land in
 * time. `cut` (tests only) plans the given units.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, cut?: [number, number][]): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const aim = aimOf(frame);
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, BASE * short);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const { main, over } = voicesOf(streamOf(lines));

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  /** The song has lines of another part: the time caps are then held hard at every handover. */
  const parts = all.some(l => !own.has(l.id));
  const bounds = new Map<LyricLine, number>();
  const boundOf = (line: LyricLine) => {
    if (!bounds.has(line)) {
      const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
      bounds.set(line, next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity);
    }
    return bounds.get(line)!;
  };
  const ranges = cut ?? unitsOf(main, frame, w => boundOf(w.line));

  // 1. when each unit starts, lands and goes, in each run (the main run, then the words over a held word)
  const read = (n: number) => 0.3 + 0.12 * n;
  // with swap, each line lands in a surface from a seeded cycle in which the chosen material leads (gloss by default)
  const others = MATERIALS.filter(m => m !== o.material);
  if (rng(hash(lines.map(l => `${l.id}|${l.text}`).join('/')))() < 0.5) others.reverse();
  const cycle: Material[] = [o.material, others[0], o.material, others[1]];
  const up = (t: number) => Math.ceil(t * fps - 1e-6) / fps;
  const timeRun = (T: Sung[], R: [number, number][], isOver: boolean): Unit[] => {
    const n = R.length;
    const latest = R.map(([i, j]) => Math.max(...T.slice(i, j + 1).map(w => w.end)));
    const stops = R.map(([i, j], u) => Math.min(Math.max(...T.slice(i, j + 1).map(w => w.line.end), latest[u]) + CLEAR, songEnd, boundOf(T[j].line)));
    const early = R.map(([i, j]) => unitStart(T, i, j));
    // the latest a unit may start and still land within 0.2 s of its first word, with an entrance of 2 frames
    const onTime = R.map(([i], u) => Math.max(early[u], T[i].start + LAND - 2 * frame));
    const cap = [...onTime];
    // the hard cap, read on frames: the last frame a unit may start on and, after an entrance of 2 frames, still be whole
    // on a frame within 0.2 s of its first word
    const lastOn = R.map(([i], u) => Math.max(onTime[u], Math.floor((T[i].start + LATE) * fps + 1e-6) / fps - 2 * frame));
    // before another part's line a unit is gone by `limit` (its last frame at or before the bound). To stand whole its
    // 0.25 s by then it starts no later than `need`: the unit before hands over by then, and where its usual start
    // would leave it short it takes a head start of up to 0.2 s (never drawing its last word over 0.4 s early)
    const limits = R.map(([, j], u) => (boundOf(T[j].line) <= stops[u] + 1e-9 ? Math.floor(stops[u] * fps + 1e-6) / fps + frame : Infinity));
    R.forEach(([i, j], u) => {
      if (limits[u] === Infinity) return;
      const need = limits[u] - aim - 2 * frame;
      early[u] = Math.max(0, T[i].start - HEAD, T[j].start - EARLY, Math.min(early[u], need));
      cap[u] = Math.max(early[u], Math.min(cap[u], need));
    });
    // the latest the one before may hand over to it by squashing out first: only the slack it has beyond its own 0.25 s
    // whole and an entrance of 0.12 s, and never so late it cannot land on time
    const roomy = R.map(([i], u) => {
      const own = Math.min(u + 1 < n ? early[u + 1] : Infinity, stops[u]) - early[u];
      return Math.max(early[u], Math.min(cap[u], T[i].start + LAND - KEEP_ENTER, early[u] + Math.max(0, own - aim - KEEP_ENTER)));
    });
    // a handover happens on a frame where one lies between `least` and `most`: the time the old unit is gone and the new
    // one starts is one frame time (the first at or after `t`, else the last at or before `most`). Either way it is the
    // same number for both, so the old one's last frame and the new one's first are neighbours and never the same frame
    const onFrame = (t: number, least: number, most: number) => {
      const up = Math.ceil(t * fps - 1e-6) / fps;
      if (up <= most + 1e-9) return up;
      const down = Math.floor(most * fps + 1e-6) / fps;
      return down >= least - 1e-9 ? down : clamp(t, least, most);
    };
    const out: Unit[] = [];
    let carry = -Infinity;
    let lost = -1;
    R.forEach(([i, j], u) => {
      // a unit starts as the one before it is gone (never later than it can still land on time)
      const start = carry > -Infinity ? carry : early[u];
      carry = -Infinity;
      const stop = stops[u];
      const limit = limits[u];
      const next = u + 1 < n ? early[u + 1] : Infinity;
      // before another part's line a unit that could not be drawn for 2 frames is left out (the bound wins)
      if (limit < Infinity ? limit - up(start) < 2 * frame - 1e-9 : stop <= start + 2 * frame) {
        if (limit < Infinity && lost < 0) lost = u;
        return;
      }
      // its room runs to when the next one really starts: no earlier than a frame before its own last word's end (or,
      // before another part's line, than the next one must start to stand whole by then)
      const hurry = u + 1 < n && limits[u + 1] < Infinity ? cap[u + 1] : Infinity;
      const room = Math.min(next < Infinity ? Math.max(next, Math.min(latest[u] - frame, hurry)) : next, stop) - start;
      // before a bound the entrance gives way down to 2 frames so the unit still stands whole its 0.25 s
      let e = stop < next ? Math.min(entranceOf(room, frame), Math.max(2 * frame, room - aim)) : entranceOf(room, frame);
      // and so it does where the next one must start by `hurry`: this one's 0.25 s whole (in frames) and a frame of
      // squash still fit before then
      if (hurry < Infinity) e = Math.min(e, Math.max(2 * frame, Math.floor(hurry * fps + 1e-6) / fps - frame - aim - start));
      let enter = Math.max(Math.min(landedBy(T, i, start, e, frame), stop - start - frame), frame);
      // in a part of a score the landing is read on frames: an entrance that would end a hair after the last frame
      // within 0.2 s of the first word ends on that frame instead (never under 2 frames)
      if (parts && up(start + enter) > T[i].start + LATE + 1e-9) {
        const snap = Math.floor((T[i].start + LATE) * fps + 1e-6) / fps - start;
        if (snap >= Math.min(2 * frame, enter) - 1e-9) enter = Math.min(enter, snap);
      }
      const whole = start + enter;
      // lateness never gives: before another part's line, a unit that could not be whole within 0.2 s of its first
      // word is left out too
      if (limit < Infinity && up(whole) > T[i].start + LATE + 1e-9) {
        if (lost < 0) lost = u;
        return;
      }
      const words = j - i + 1;
      // every word in it stays while it is sung, however long it is held
      const natural = Math.max(whole + read(words), latest[u], T[j].last ? whole + LINE_TAIL : 0);
      let exit: number;
      let gone: number;
      let handover = false;
      if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
        // a short squash, starting no earlier than 0.1 s before its words are all sung, over up to 0.14 s, then it pops
        // out; the next one starts on that frame
        handover = true;
        const earliest = Math.max(whole + aim, latest[u] - LEAVE);
        exit = Math.max(earliest, next - OUT_SQUASH);
        // it is gone on the frame the next one starts (the same number): the two never share a frame and no frame falls
        // between. It stays to its last word's end where the next one can still land on time, and its squash takes the
        // room up to that frame (up to 0.14 s; where the next one must start first, as little as a frame). Where the
        // next one has another part's line after it, that one's 0.25 s whole comes before this one's stay to its last
        // word's end (this one keeps its own 0.25 s, counted in frames)
        const keep = limits[u + 1] < Infinity ? up(whole) + aim : earliest;
        let most = Math.max(roomy[u + 1], Math.min(Math.max(latest[u] + frame, exit + 2 * frame), Math.max(cap[u + 1], keep + frame)));
        // in a part of a score lateness never gives: the next one starts in time to be whole within 0.2 s (this one's
        // 0.25 s and its stay to its last word's end take the room up to that frame, no more)
        if (parts) most = Math.min(most, lastOn[u + 1]);
        gone = onFrame(Math.max(next, latest[u], earliest + frame, Math.min(exit + OUT_SQUASH, roomy[u + 1])), next, most);
        gone = Math.min(gone, limit);
        exit = Math.min(exit, gone - frame);
        carry = gone;
      } else {
        // on its own: its reading time, then it falls apart; before a bound the fall gives way first, then the hold
        const want = (stop === songEnd ? 0.1 * words : 0) + aim;
        const outLen = clamp(stop - whole - want, 0, OUT);
        exit = Math.min(Math.max(natural, whole + want), stop - outLen);
        // its 0.25 s landed wins over the fall, never over a bound or the song's end (before a bound with no room it is
        // whole to its last frame and cut there)
        exit = Math.min(Math.max(exit, whole + aim), songEnd, limit);
        gone = Math.min(Math.max(exit, Math.min(exit + outLen, songEnd, stop)), limit);
      }
      const unit: Unit = {
        id: `${T[i].line.id}:${isOver ? 'over:' : ''}${i}`,
        lineIds: [...new Set(T.slice(i, j + 1).map(w => w.line.id))],
        over: isOver,
        start,
        enter,
        whole,
        exit,
        gone,
        handover,
        words: T.slice(i, j + 1).map(w => ({ text: capitals(w.text), sung: w.start, key: w.key })),
        letters: [],
        size: 0,
        block: { x: 0, y: 0, w: 0, h: 0 },
        slot: T[i].lineIndex,
        keyColour: false,
        material: o.swap ? cycle[T[i].lineIndex % cycle.length] : o.material,
        changes: [],
      };
      out.push(unit);
    });
    // a unit left out before a bound: the others are timed again without it, so the one before it holds to the bound
    if (lost >= 0) return timeRun(T, R.filter((_, u) => u !== lost), isOver);
    return out;
  };
  const mains = timeRun(main, ranges, false);
  const overs = over.length ? timeRun(over, unitsOf(over, frame, w => boundOf(w.line)), true) : [];

  // 2. one size a unit: the biggest that fits it with room for the bounce, at most the base, never under the floor;
  // neighbouring units kept within 1.35 of each other (only ever made smaller to do it), so a short word stands big
  // without the size jumping from screen to screen
  const room = { w: box.w / PEAK_ROOM, h: box.h / PEAK_ROOM };
  const order = mains.map(un => Math.max(floor, base * Math.min(1, arrange(un.words.map(w => w.text), base, room, measure).fit)));
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);

  // 3. where each letter rests: the unit's rows centred on (cx, cy); a word too long even at the floor is made smaller
  // still (it always fits the width)
  const cx = box.x + box.w / 2;
  const lay = (unit: Unit, want: number, cy: number, space: { w: number; h: number }) => {
    const words = unit.words.map(w => w.text);
    let size = want;
    const laid = arrange(words, size, space, measure);
    if (laid.fit < 1) size *= laid.fit;
    unit.size = size;
    const { rows } = arrange(words, size, space, measure);
    const height = size + (rows.length - 1) * size * PITCH;
    let y = cy - height / 2;
    const r = rng(hash(`${unit.id}|${words.join(' ')}`));
    let order = 0;
    for (const row of rows) {
      const rowW = row.reduce((s, k) => s + measure(words[k], size), 0) + GAP * size * (row.length - 1);
      let x = cx - rowW / 2;
      for (const k of row) {
        const cs = clusters(words[k]);
        let prefix = '';
        let before = 0;
        for (const c of cs) {
          prefix += c;
          const after = measure(prefix, size);
          const sign = order % 2 ? 1 : -1;
          unit.letters.push({
            text: c,
            word: k,
            x: x + before,
            y,
            w: Math.max(0, after - before),
            size,
            order: order++,
            // each letter its own tumble in and fall out, from the unit's seed
            turn: sign * (0.1 + 0.18 * r()),
            drop: 0.22 + 0.2 * r(),
            fall: (r() - 0.5) * 1.2,
            phase: r() * Math.PI * 2,
          });
          before = after;
        }
        x += measure(words[k], size) + GAP * size;
      }
      y += size * PITCH;
    }
    const x0 = Math.min(...unit.letters.map(l => l.x));
    const x1 = Math.max(...unit.letters.map(l => l.x + l.w));
    const y0 = Math.min(...unit.letters.map(l => l.y));
    const y1 = Math.max(...unit.letters.map(l => l.y + l.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  mains.forEach((unit, k) => lay(unit, Math.max(floor, order[k]), box.y + box.h / 2, room));
  // a word over a held word takes its own row in the larger free band above or below the words held while it shows
  // (clear of their overshoot), at most 0.6 of their size, never under the floor
  for (const unit of overs) {
    const held = mains.filter(m => m.start < unit.gone && m.gone > unit.start);
    const top = held.length ? Math.min(...held.map(m => m.block.y - 0.25 * m.size)) : box.y + box.h / 2;
    const bottom = held.length ? Math.max(...held.map(m => m.block.y + m.block.h + 0.12 * m.size)) : box.y + box.h / 2;
    const below = box.y + box.h - bottom;
    const above = top - box.y;
    const band = Math.max(below, above, 0);
    const cy = !held.length ? box.y + box.h / 2 : below >= above ? bottom + below / 2 : box.y + above / 2;
    const cap = held.length ? 0.6 * Math.max(...held.map(m => m.size)) : base;
    const space = { w: room.w, h: Math.max(floor, band / PEAK_ROOM) };
    lay(unit, Math.max(floor, Math.min(cap, base * Math.min(1, arrange(unit.words.map(w => w.text), base, space, measure).fit))), cy, space);
  }
  const units = [...mains, ...overs].sort((a, b) => a.start - b.start);

  // 4. the key colour is an emphasis, not a rhythm: a unit's marked words keep it only while at most 3 key-coloured
  // units arrive in any second
  const arrivals: number[] = [];
  for (const unit of units) {
    if (!unit.words.some(w => w.key)) continue;
    const t = unit.start;
    if (arrivals.filter(a => a > t - 1 + 1e-9).length < KEY_ARRIVALS) {
      unit.keyColour = true;
      arrivals.push(t);
    }
  }

  // 5. while a unit holds, once it has stood whole 0.25 s: a squash on the beat (on a steady step with no beats) and, with
  // swap, a new surface now and then; never more than 3 changes of its look in any second, none in its first 0.25 s landed
  const beats = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite).sort((a, b) => a - b);
  for (const unit of units) {
    // a beat counts from 0.25 s after the unit has landed, the same at any frame rate. The squash starts on it, or on
    // the last of the unit's first 0.25 s of whole frames where that is later (under a frame: at 30 fps a quarter
    // second is 8 frames), so it first shows on the frame after them
    const from = unit.whole + WHOLE;
    const rested = up(unit.whole) + aim - frame;
    const wants: Change[] = [];
    if (o.squash > 0) {
      const to = unit.exit - SQUASH_TIME;
      const times = beats.length ? beats.filter(b => b >= from - 1e-9 && b <= to) : Array.from({ length: Math.max(0, Math.floor((to - from) / NO_BEAT_STEP) + 1) }, (_, k) => from + k * NO_BEAT_STEP);
      for (const t of times) wants.push({ t: Math.max(t, rested), kind: 'squash' });
    }
    const fits = (c: Change) =>
      !unit.changes.some(d => Math.abs(d.t - c.t) < 0.15 || (c.kind === 'squash' && d.kind === 'squash' && Math.abs(c.t - d.t) < SQUASH_TIME)) &&
      [...unit.changes, c].every(a => [...unit.changes, c].filter(b => b.t >= a.t - 1e-9 && b.t < a.t + 1 - 1e-9).length <= CHANGES);
    // the squashes first, on their beats; then the changes of surface, each moved on a little where a squash is near
    for (const c of wants) if (fits(c)) unit.changes.push(c);
    if (o.swap)
      for (let t = Math.max(from, unit.whole + 0.5); t <= unit.exit - 0.15; ) {
        const c: Change = { t, kind: 'swap' };
        if (fits(c)) {
          unit.changes.push(c);
          t += SWAP_EVERY;
        } else t += 0.05;
      }
    unit.changes.sort((a, b) => a.t - b.t);
  }
  return { units, o, region, frame };
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A 2D affine map as CSS matrix(a, b, c, d, e, f): (x, y) goes to (a x + c y + e, b x + d y + f). */
export type Matrix = [number, number, number, number, number, number];
const mul = (p: Matrix, q: Matrix): Matrix => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
/** Scale by (sx, sy) and turn by `turn` radians about the point (ox, oy). */
const about = (ox: number, oy: number, sx: number, sy: number, turn = 0): Matrix => {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return mul(move(ox, oy), mul([c, s, -s, c, 0, 0], mul([sx, 0, 0, sy, 0, 0], move(-ox, -oy))));
};
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** An overshooting ease that lands on 1 with no speed: `c` sets how far it overshoots. */
const backOut = (k: number, c: number) => 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
/** A squash's swing over its time, 0 to 1: squashed (+1 at most), stretched back (-), settled at 0. */
const SQUASH_RAW = (k: number) => Math.exp(-2.2 * k) * Math.sin(2.6 * Math.PI * k) * (1 - k);
const SQUASH_PEAK = Math.max(...Array.from({ length: 200 }, (_, i) => SQUASH_RAW(i / 200)));
const swing = (k: number) => (k <= 0 || k >= 1 ? 0 : SQUASH_RAW(k) / SQUASH_PEAK);

/** A letter as drawn at a moment: its map from its own box (0..w, 0..size) to the frame, its strength and surface. */
export type Drawn = { unit: string; word: number; letter: number; text: string; w: number; size: number; m: Matrix; opacity: number; material: Material; key: boolean; slot: number; box: Box };

/** A unit's surface at song time t: its material moved on one step at each change of surface so far. */
export const materialAt = (u: Unit, t: number): Material => {
  const steps = u.changes.filter(c => c.kind === 'swap' && c.t <= t + 1e-9).length;
  return MATERIALS[(MATERIALS.indexOf(u.material) + steps) % MATERIALS.length];
};

/** The upright box round a letter's own box under the map `m`. */
const boxOf = (m: Matrix, w: number, h: number): Box => {
  const pts = [apply(m, 0, 0), apply(m, w, 0), apply(m, 0, h), apply(m, w, h)];
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** Every letter drawn at song time t. */
export const poseAt = (p: StylePlan, t: number): Drawn[] => {
  const out: Drawn[] = [];
  const { o, frame, region } = p;
  const jelly = o.squash / 0.6;
  for (const u of p.units) {
    // drawn from its start to its end, both read with the same slack, so a unit that ends where the next starts hands
    // over between two neighbouring frames
    if (t < u.start - EPS || t >= u.gone - EPS || u.gone <= u.start) continue;
    const N = u.letters.length;
    const material = materialAt(u, t);
    // the unit's own squash (about its foot) and, at a handover, its short squash into its foot before it pops out
    const foot = { x: u.block.x + u.block.w / 2, y: u.block.y + u.block.h };
    let unitMap: Matrix = [1, 0, 0, 1, 0, 0];
    let unitOpacity = 1;
    for (const c of u.changes) {
      if (c.kind !== 'squash' || t < c.t || t >= c.t + SQUASH_TIME) continue;
      const g = swing((t - c.t) / SQUASH_TIME);
      const a = 0.24 * o.squash * g;
      unitMap = about(foot.x, foot.y, 1 + a, 1 - 1.25 * a);
    }
    const leaving = t >= u.exit && u.gone > u.exit;
    if (leaving && u.handover) {
      // read at the frame's end, so even a 1-frame exit shows the squash
      // it squashes down at once and holds there, still reading to its last frame (its last word may still be sung),
      // then pops (gone): up to 8 % wider and 16 % flatter
      const q = clamp((t - u.exit + frame) / (u.gone - u.exit + frame)) ** 0.7;
      unitMap = mul(about(foot.x, foot.y, 1 + 0.08 * q, 1 - 0.16 * q), unitMap);
      unitOpacity = 1 - 0.4 * q * q;
    }
    u.letters.forEach((l, li) => {
      let opacity = unitOpacity;
      let letterMap: Matrix = [1, 0, 0, 1, 0, 0];
      const lcx = l.x + l.w / 2;
      const lfoot = l.y + l.size;
      const lcy = l.y + l.size / 2;
      // each letter overshoots and settles over up to 0.2 s; the rest of the entrance spreads their starts
      const stag = N > 1 ? Math.max(u.enter - LETTER, STAGGER * u.enter) : 0;
      const len = u.enter - stag;
      const ls = u.start + (N > 1 ? (stag * l.order) / (N - 1) : 0);
      if (t < u.whole) {
        // bouncing in: from small, high and turned, overshooting its size and place, with a jelly squash, landed at
        // `whole`. Every letter is there from the unit's first frame: one whose turn has not come waits at the start of
        // its bounce (small, high and turned, as strong as a letter is on its first frame), so the stagger is seen as
        // motion and no frame shows one letter alone. Its own bounce is where it was: read at the frame's end, so its
        // first frame already shows the letter popping out, not a speck
        const k = t < ls - EPS ? 0 : clamp((t - ls + 0.5 * frame) / Math.max(1e-6, len));
        const s = lerp(0.3, 1, backOut(k, 2.2));
        const e = backOut(k, 1.4);
        // an entrance under 3 frames swings once each way (wide, then tall), so each of its frames shows the jelly
        const j = len < 3 * frame - 1e-9 ? 0.12 * Math.min(1.5, jelly) * Math.cos(Math.PI * k) * (1 - k) ** 0.3 : 0.2 * Math.min(1.5, jelly) * Math.sin(3 * Math.PI * k) * (1 - k) ** 2;
        // strength is read at the frame's end, so a letter's first frame already shows it
        opacity *= clamp((Math.max(t, ls) - ls + frame) / (0.1 * len + frame));
        letterMap = mul(move(0, -l.drop * l.size * (1 - e)), about(lcx, lfoot, s * (1 + j), s * (1 - j), l.turn * (1 - e)));
      } else if (leaving && !u.handover) {
        // falling apart: each letter in turn drops, stretching long as it falls, turns and shrinks away
        const span = u.gone - u.exit;
        const es = u.exit + (N > 1 ? (0.3 * span * l.order) / (N - 1) : 0);
        const q = clamp((t - es) / Math.max(1e-6, span - (N > 1 ? 0.3 * span : 0)));
        opacity *= 1 - q;
        letterMap = mul(move(0, 0.7 * l.size * q * q), about(lcx, lcy, (1 - 0.3 * q) * (1 - 0.18 * q), (1 - 0.3 * q) * (1 + 0.35 * q), l.fall * q));
      }
      if (t >= u.whole && !(leaving && !u.handover && t >= u.exit)) {
        // at rest: a small idle wobble, inside the at-rest bound
        const w = Math.min(0.016, WOBBLE * jelly) * Math.sin(2 * Math.PI * 1.1 * (t - u.whole) + l.phase) * clamp((t - u.whole) / 0.15);
        const bob = 0.5 * Math.min(0.016, WOBBLE * jelly) * l.size * Math.sin(2 * Math.PI * 0.8 * (t - u.whole) + 1.7 * l.phase) * clamp((t - u.whole) / 0.15);
        letterMap = mul(move(0, bob), about(lcx, lcy, 1 + w, 1 - w));
      }
      if (opacity <= 1e-3) return;
      let m = mul(unitMap, mul(letterMap, move(l.x, l.y)));
      // kept inside the region whatever it does
      const b = boxOf(m, l.w, l.size);
      const dx = b.x < region.x ? region.x - b.x : b.x + b.w > region.x + region.width ? region.x + region.width - b.x - b.w : 0;
      const dy = b.y < region.y ? region.y - b.y : b.y + b.h > region.y + region.height ? region.y + region.height - b.y - b.h : 0;
      if (dx || dy) m = mul(move(dx, dy), m);
      out.push({ unit: u.id, word: l.word, letter: li, text: l.text, w: l.w, size: l.size, m, opacity, material, key: u.words[l.word].key && u.keyColour, slot: u.slot, box: boxOf(m, l.w, l.size) });
    });
  }
  return out;
};

/** How far a drawn letter is from where it rests, as a share of its size: its corners' largest move. */
export const offRest = (p: StylePlan, d: Drawn): number => {
  const l = p.units.find(u => u.id === d.unit)!.letters[d.letter];
  const corners: [number, number][] = [
    [0, 0],
    [l.w, 0],
    [0, l.size],
    [l.w, l.size],
  ];
  return Math.max(...corners.map(([x, y]) => Math.hypot(apply(d.m, x, y)[0] - (l.x + x), apply(d.m, x, y)[1] - (l.y + y)))) / l.size;
};

/** What the style draws at song time t, in frame pixels: one box a letter that shows, as it is moved, turned and scaled. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => poseAt(p, t).map(d => ({ ...d.box, text: d.text }));
