// outline-fill's plan: which words share a screen (a unit of one to three words of one line), where the unit stands,
// when its outline draws on, when each word fills and when the unit is cut. Worked out once from the lines; pure, with
// no JSX, so it is tested in node with a stand-in measure. index.tsx only draws `drawAt(plan, t)`.
//
// A unit's outline comes in just before its first word is sung: its letters flick in as thin outlines that thicken to
// their full width (the outline is not traced stroke by stroke). As each word is sung its letters fill to solid, a
// sweep from left to right that runs with the singing. The unit holds, then the next unit replaces it with a cut.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FONT_STYLE, FONTS, type Options } from './options.ts';

/** A unit's outline starts to draw this long before its first word is sung, s. */
export const LEAD = 0.12;
/** The outline takes at most this long to draw on, s (less where the song leaves less room). */
export const DRAW = 0.12;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A unit never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a unit stands whole (its outline fully drawn), s. */
export const WHOLE = 0.25;
/** The most words a unit takes. */
export const MOST_WORDS = 3;
/** A unit's last word fills over its sung length, at least this long, s... */
export const FILL_MIN = 0.12;
/** ...and at most this long, so a held word is solid before its end, s. */
export const FILL_MAX = 1.2;
/** A word joined to others in a unit is filled by its own sung end plus at most this, s (the sweep then waits for the next word). */
export const JOINED_LATE = 0.2;
/** The fill ends at least this long before the unit is cut, when the unit's time allows, s. */
export const SOLID = 0.1;
/** The last unit of a line stays this long after it is whole when the song leaves room (and at least to the line's end), s. */
export const LAST_READ = 1;
/** Nothing of a line stays longer than this after it is sung, s (the hold option adds to it). */
export const CLEAR = 1.5;
/** In a score: a unit has gone this long (and a frame) before the next line of another part starts, s. */
export const PART_MARGIN = 0.2;
/** At most this many marked words arrive in the key colour in any one second. */
export const KEY_CAP = 3;
/** The outline starts this thin, as a share of its full width, and thickens as it draws on. */
export const HAIRLINE = 0.35;
/** The outline's width is never under this, px. */
export const STROKE_FLOOR = 2;
/** The soft shadow under the outline spreads this far, as a share of the size. */
export const SHADOW = 0.05;
/** Room kept above and below a row for accents, descenders and the stroke, as a share of the size. */
export const VPAD = 0.14;
/** Stacked rows of a unit sit this many sizes apart. */
export const PITCH = 1.05;
/** No word is drawn smaller than this share of the region's shorter side (unless a single word cannot fit otherwise). */
export const FLOOR = 0.045;
/** How far a heavy italic's letters reach past their advance (left, right), as a share of the size, when the page's real ink is not measured. */
export const ITALIC_INK = { left: 0.06, right: 0.16 };
/** The same for an upright face. */
export const UPRIGHT_INK = { left: 0.03, right: 0.03 };
/** The style's own colours, used when neither the options nor the video give one. */
export const OWN = { word: '#ffffff', key: '#c8ff2e', other: '#ffb020' };

/** How far a text's ink reaches past its advance box on the left and the right, px, at a size. */
export type Ink = (text: string, size: number) => { left: number; right: number };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const isColour = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i.test(v.trim());

/** The options as the plan trusts them: a value of the wrong kind, an unknown font or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    font: (FONTS as readonly string[]).includes(o.font) ? o.font : DEFAULTS.font,
    fill: o.fill,
    stroke: clamp(Number.isFinite(o.stroke) ? o.stroke : DEFAULTS.stroke, 0.02, 0.1),
    size: within(o.size, 0.04, 0.4, DEFAULTS.size),
    caps: o.caps,
    colour: isColour(o.colour) ? o.colour.trim() : '',
    hold: within(o.hold, 0, 10, DEFAULTS.hold),
  };
};

/** The font as it is drawn: family, weight and whether it is italic. */
export const fontOf = (o: Options) => {
  const name = (FONTS as readonly string[]).includes(o.font) ? (o.font as (typeof FONTS)[number]) : (DEFAULTS.font as (typeof FONTS)[number]);
  return { family: name, ...FONT_STYLE[name] };
};

/** The colours drawn: the type's own, and the key colour (the option, else the video's hero colour, else lime), never the same as the words'. */
export const coloursOf = (o: Options, colours?: { word?: string; hero?: string }) => {
  const word = colours?.word || OWN.word;
  let key = o.colour || colours?.hero || OWN.key;
  if (key.trim().toLowerCase() === word.trim().toLowerCase()) key = word.trim().toLowerCase() === OWN.key ? OWN.other : OWN.key;
  return { word, key };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => clamp(Math.min(region.width, region.height) * 0.03, 2, 40);

/** The outline's full width at a size, px: the option's share of the size, never under 2 px. */
export const strokeOf = (o: Options, size: number) => Math.max(STROKE_FLOOR, o.stroke * size);

// ---------------------------------------------------------------- words

/** Letters and digits only, lower case. */
const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** A line's words with their times: its own when it has them, else its text spread evenly over its time. */
export const timedWords = (line: LyricLine): { text: string; start: number; end: number }[] => {
  const own = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  if (own.length) return own.map(w => ({ text: w.text.trim(), start: w.start, end: Number.isFinite(w.end) ? Math.max(w.start, w.end) : w.start }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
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

/** A sung word: its text as drawn, its sung time, whether it is marked. */
export type Sung = { text: string; start: number; end: number; marked: boolean };
/** A line as the plan uses it: its sung words (a word sung once the next line has begun is left out). */
export type SungLine = { line: LyricLine; words: Sung[]; end: number };

/** The lines in order with their words; a word sung at or after the next line's first word, or before the word ahead of it, is left out. */
export const sungLines = (lines: LyricLine[], caps: boolean): SungLine[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: SungLine[] = [];
  let last = -Infinity;
  shown.forEach((line, li) => {
    const marks = marksOf(
      line,
      timed[li].map(w => w.text),
    );
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    const words: Sung[] = [];
    timed[li].forEach((w, k) => {
      if (w.start >= cut || w.start < last) return;
      last = w.start;
      words.push({ text: caps ? w.text.toLocaleUpperCase() : w.text, start: w.start, end: w.end, marked: marks[k] });
    });
    if (words.length) out.push({ line, words, end: Math.max(Number.isFinite(line.end) ? line.end : line.start, ...words.map(w => w.end)) });
  });
  return out;
};

// ---------------------------------------------------------------- units

/** The time a unit must stand whole so that it is whole 0.25 s on the drawn frames: 0.25 s rounded up to whole frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/**
 * How long the outline takes to draw on in a unit's time on screen: at most DRAW, a third of that time, and what leaves it
 * 0.25 s whole on the drawn frames (a frame kept for where the frames fall); at least a frame.
 */
export const drawOf = (room: number, frame: number) => clamp(Math.min(DRAW, room / 3, room - aimOf(frame) - frame), frame, DRAW);
/** How long a unit stands whole on the drawn frames in a time on screen, at the least (a frame lost to where the frames fall). */
export const wholeIn = (room: number, frame: number) => room - drawOf(room, frame) - frame;
/** How long before its first word a unit of the words i..j comes in: LEAD, less where its last word would then be drawn over 0.4 s early. */
export const leadOf = (words: { start: number }[], i: number, j: number) => clamp(EARLY - (words[j].start - words[i].start), 0, LEAD);

/**
 * A line's words cut into units, as [first, last] word indices. A word stands alone when it can stand whole 0.25 s by
 * itself; words join only where they must, never across the line, never a word sung 0.5 s or more after the one before,
 * never one the unit would draw more than 0.4 s before it is sung, never a fourth. Of the cuts that leave every unit its
 * 0.25 s whole, it takes the one whose shared screens are smallest (two screens of two words before one of three and a
 * word alone); where no cut gives a unit its 0.25 s, the one that comes closest.
 * `end` is when the line's last unit must have gone (the next line's first outline, or the line's reading time).
 */
export const unitsOf = (words: Sung[], end: number, frame: number): [number, number][] => {
  const n = words.length;
  const aim = aimOf(frame);
  // the next unit is taken to come in LEAD before its word (a unit that comes in later only leaves this one more time)
  const wholeOf = (i: number, j: number) => wholeIn((j + 1 < n ? Math.max(0, words[j + 1].start - LEAD) : end) - Math.max(0, words[i].start - leadOf(words, i, j)), frame);
  const joins = (i: number, j: number) => words[j].start - words[j - 1].start < APART - 1e-9 && words[j].start - words[i].start <= EARLY + 1e-9;
  const best: number[] = [0];
  const from: number[] = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0 && j - i <= MOST_WORDS; i--) {
      if (i < j - 1 && !joins(i, j - 1)) break;
      const size = j - i;
      const cost = best[i] + 1e5 * Math.max(0, aim - wholeOf(i, j - 1)) + (size - 1) ** 2;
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

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (an accented letter or a Telugu syllable is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);
/** A word in the Latin script (with digits and marks): its letters flick in one by one; any other word comes whole. */
export const isLatin = (s: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{M}]+$/u.test(s);

/** A piece of a word drawn on its own (a letter, or a whole word in another script): its place in the word, px. */
export type Piece = { text: string; x: number; w: number; arrive: number };
export type UnitWord = {
  text: string;
  /** Its sung time, and when its fill starts and ends (the sweep from left to right). */
  sung: number;
  fillFrom: number;
  fillTo: number;
  marked: boolean;
  /** It fills to solid (every word with fill on; only a marked word with fill off). */
  fills: boolean;
  /** It takes the key colour (a marked word, within the cap of 3 a second). */
  key: boolean;
  /** Its box at rest, frame pixels (its advance box: the ink reaches past it by the measured overhang). */
  x: number;
  y: number;
  w: number;
  row: number;
  latin: boolean;
  pieces: Piece[];
};
export type Unit = {
  id: string;
  lineId: string;
  words: UnitWord[];
  size: number;
  /** The outline's full width, px. */
  stroke: number;
  /** It is first drawn after `from`, its outline is whole from `wholeAt`, and it is cut at `gone`. */
  from: number;
  wholeAt: number;
  gone: number;
  /** The next unit comes in exactly at `gone`: this one still shows at `gone` (the next shows only after its from), so no frame is empty. */
  handover: boolean;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number; italic: boolean };

// ---------------------------------------------------------------- layout

type Laid = { rows: number[][]; size: number };

/**
 * The plan. A line's words are cut into units (`unitsOf`). A unit stands centred in the region, its words in one row or,
 * when that does not fit, a row a word, at one size for the whole line (its biggest unit's that fits, never over the
 * size asked for). Its outline draws on from 0.12 s before its first word is sung (at most 0.12 s, shorter when the song
 * leaves less room) and is whole by the time the word is sung; each word fills as it is sung (the sweep runs on into the
 * next word of the unit, so the unit fills in one pass), at least 0.12 s and at most 1.2 s for its last word. The next
 * unit cuts it off; the last unit of a line holds 1 s (to the line's end at least) when no unit comes, then is cut. In a
 * score it has gone 0.2 s and a frame before the next line of another part. A line with no text is left out; word
 * times are not needed. An option of the wrong kind falls back to its default.
 *
 * `ink` gives a text's real overhang past its advance on the page (italic letters lean past it); with none (in node),
 * the heavy italic's or the upright's usual overhang is kept free.
 */
export const plan = ({ lines, region, options, manifest, fps, measure, ink }: PlanInput<Options> & { ink?: Ink }): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const font = fontOf(o);
  const inkOf: Ink = ink ?? ((_, size) => ({ left: (font.italic ? ITALIC_INK : UPRIGHT_INK).left * size, right: (font.italic ? ITALIC_INK : UPRIGHT_INK).right * size }));
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const base = Math.max(FLOOR * short, o.size * short);
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const S = sungLines(lines, o.caps);
  const aim = aimOf(frame);
  /** When a line's last unit goes if nothing cuts it: its reading time from when it is whole, at least to the line's end, at most CLEAR after it (the hold added). */
  const readEndOf = (sl: SungLine, wholeAt: number, n: number) => Math.min(Math.max(sl.end, wholeAt + Math.max(LAST_READ, 0.3 + 0.12 * n)) + o.hold, sl.end + CLEAR + o.hold);

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a unit is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - PART_MARGIN - frame : Infinity;
  };

  // a row's width with its ink, stroke and shadow, and a block's height, at a size
  const rowText = (texts: string[]) => texts.join(' ');
  const inkWidth = (text: string, size: number) => {
    const k = inkOf(text, size);
    return measure(text, size) + k.left + k.right + strokeOf(o, size) + 2 * SHADOW * size;
  };
  const blockHeight = (rows: number, size: number) => size * ((rows - 1) * PITCH + 1 + 2 * VPAD) + strokeOf(o, size) + 2 * SHADOW * size;
  /** The ways a unit of n words can stand: one row, two rows, or a row a word. */
  const shapes = (n: number): number[][][] => {
    const all: number[][][] = [[Array.from({ length: n }, (_, k) => k)]];
    for (let a = 1; a < n; a++) all.push([Array.from({ length: a }, (_, k) => k), Array.from({ length: n - a }, (_, k) => a + k)]);
    if (n === 3) all.push([[0], [1], [2]]);
    return all;
  };
  const fits = (texts: string[], rows: number[][], size: number) =>
    rows.every(r => inkWidth(rowText(r.map(k => texts[k])), size) <= box.w + 1e-6) && blockHeight(rows.length, size) <= box.h + 1e-6;
  /** The biggest size (up to `cap`) at which the words stand in the given rows. */
  const fitSize = (texts: string[], rows: number[][], cap: number) => {
    let size = cap;
    for (let i = 0; i < 200 && !fits(texts, rows, size) && size > 1; i++) size *= 0.96;
    return size;
  };
  /** The unit's rows and the biggest size they allow: fewer rows unless more rows are plainly bigger. */
  const layout = (texts: string[], cap: number): Laid => {
    let best: Laid | null = null;
    for (const rows of shapes(texts.length)) {
      const size = fitSize(texts, rows, cap);
      if (!best || size > best.size * (rows.length > best.rows.length ? 1.15 : 1) + 1e-9) best = { rows, size };
    }
    return best!;
  };

  // every line's units first (each line's last unit bounded by the next line's first), then their times
  const cuts = S.map((sl, li) => {
    const next = S[li + 1];
    const nextFrom = next ? Math.max(0, next.words[0].start - LEAD) : Infinity;
    return unitsOf(sl.words, Math.min(nextFrom, readEndOf(sl, sl.words[sl.words.length - 1].start, 1), boundOf(sl.line)), frame);
  });
  // when each unit comes in: its lead before its first word, or later (never after its first word is sung) where the unit
  // before it would otherwise not stand whole 0.25 s
  const froms: number[][] = cuts.map(r => r.map(() => 0));
  let prevFrom = -Infinity;
  cuts.forEach((ranges, li) =>
    ranges.forEach(([i, j], u) => {
      const sung = S[li].words[i].start;
      const nominal = Math.max(0, sung - leadOf(S[li].words, i, j));
      const from = Math.max(nominal, Math.min(prevFrom + aim + 2 * frame, sung), prevFrom + frame);
      froms[li][u] = from;
      prevFrom = from;
    }),
  );
  const fromOf = (li: number, u: number) => froms[li][u];
  const units: Unit[] = [];
  S.forEach((sl, li) => {
    const { words, line } = sl;
    const ranges = cuts[li];
    const nextFrom = li + 1 < S.length ? fromOf(li + 1, 0) : Infinity;
    const bound = boundOf(line);
    // one size for the line: its biggest unit's that fits
    const laid = ranges.map(([i, j]) => layout(words.slice(i, j + 1).map(w => w.text), base));
    const size = Math.min(...laid.map(l => l.size));
    ranges.forEach(([i, j], u) => {
      const ws = words.slice(i, j + 1);
      const texts = ws.map(w => w.text);
      // the fewest rows that fit at the line's size
      const rows = shapes(texts.length).find(r => fits(texts, r, size)) ?? laid[u].rows;
      // ---- times
      const from = fromOf(li, u);
      // the next unit of the line cuts it as it comes; the line's last unit holds its reading time or until the next line
      let gone = u + 1 < ranges.length ? Math.max(fromOf(li, u + 1), from + frame) : Math.min(nextFrom, readEndOf(sl, from + DRAW, ws.length));
      // before another part's line: gone 0.2 s and a frame early, never before it has stood whole its 0.25 s
      if (gone > bound) gone = Math.max(bound, Math.min(gone, from + drawOf(gone - from, frame) + aim + frame));
      gone = Math.min(gone, songEnd);
      if (gone <= from + frame / 2) return;
      const draw = drawOf(gone - from, frame);
      const wholeAt = from + draw;
      // ---- the fill: each word from when it is sung (never before the outline is whole) to the next word's, the last
      // word over its sung length; all of it done SOLID before the cut when the unit's time allows
      const solidBy = Math.max(wholeAt + frame, gone - SOLID);
      const fillFroms = ws.map(w => Math.min(Math.max(w.start, wholeAt), solidBy - frame));
      const fillTos = ws.map((w, k) =>
        k + 1 < ws.length ? Math.max(fillFroms[k] + frame, Math.min(fillFroms[k + 1], solidBy, w.end + JOINED_LATE)) : Math.min(fillFroms[k] + clamp(w.end - w.start, FILL_MIN, FILL_MAX), solidBy),
      );
      // ---- where: rows centred in the box, each row's ink centred
      const height = blockHeight(rows.length, size);
      const pad = VPAD * size + strokeOf(o, size) / 2 + SHADOW * size;
      const top = box.y + (box.h - height) / 2 + pad;
      const placed: UnitWord[] = new Array(ws.length);
      rows.forEach((r, ri) => {
        const text = rowText(r.map(k => texts[k]));
        const k0 = inkOf(text, size);
        const left = box.x + (box.w - inkWidth(text, size)) / 2 + k0.left + strokeOf(o, size) / 2 + SHADOW * size;
        const y = top + ri * size * PITCH;
        let before = '';
        for (const k of r) {
          const x = left + (before ? measure(`${before} `, size) : 0);
          const w = measure(texts[k], size);
          const latin = isLatin(texts[k]);
          // its letters (a whole word in another script), each at the width of the word up to it
          let prefix = '';
          const pieces: Piece[] = (latin ? clusters(texts[k]) : [texts[k]]).map(text => {
            const x = measure(prefix, size);
            prefix += text;
            return { text, x, w: measure(prefix, size) - x, arrive: 0 };
          });
          placed[k] = {
            text: texts[k],
            sung: ws[k].start,
            fillFrom: fillFroms[k],
            fillTo: fillTos[k],
            marked: ws[k].marked,
            fills: o.fill || ws[k].marked,
            key: ws[k].marked,
            x,
            y,
            w,
            row: ri,
            latin,
            pieces,
          };
          before = before ? `${before} ${texts[k]}` : texts[k];
        }
      });
      // the outline's letters flick in in a seeded order across the unit, all of them by wholeAt
      const all = placed.flatMap(w => w.pieces);
      const order = all.map((_, k) => k);
      const r = rng(hash(`${line.id}:${i}:${texts.join(' ')}`));
      for (let k = order.length - 1; k > 0; k--) {
        const m = Math.floor(r() * (k + 1));
        [order[k], order[m]] = [order[m], order[k]];
      }
      order.forEach((k, rank) => {
        all[k].arrive = from + (rank / Math.max(1, order.length)) * draw * 0.75;
      });
      units.push({ id: `${line.id}:${i}`, lineId: line.id, words: placed, size, stroke: strokeOf(o, size), from, wholeAt, gone, handover: false });
    });
  });
  // a unit is cut as the next comes, never after it
  for (let u = 0; u + 1 < units.length; u++) {
    units[u].gone = Math.min(units[u].gone, units[u + 1].from);
    units[u].handover = units[u].gone === units[u + 1].from;
  }
  const kept = units.filter(u => u.gone > u.from + frame / 2);
  return keyCapped({ units: kept, o, region, frame, italic: font.italic });
};

/** The first drawn frame a unit shows in (it shows only after `from`). */
export const firstFrameOf = (u: Unit, frame: number): number => Math.floor(u.from / frame + 1e-9) + 1;

/**
 * The key colour kept to KEY_CAP arrivals in any second, read on drawn frames: marked words in the order their units first
 * show, each keeping the key colour only while fewer than KEY_CAP kept ones arrived in the second before it; the rest are
 * drawn in the type's own colour.
 */
export const keyCapped = (p: StylePlan): StylePlan => {
  const perSecond = Math.round(1 / p.frame);
  const kept: number[] = [];
  return {
    ...p,
    units: p.units.map(u => {
      const f = firstFrameOf(u, p.frame);
      return {
        ...u,
        words: u.words.map(w => {
          if (!w.marked) return { ...w, key: false };
          while (kept.length && kept[0] <= f - perSecond) kept.shift();
          if (kept.length >= KEY_CAP) return { ...w, key: false };
          kept.push(f);
          return { ...w, key: true };
        }),
      };
    }),
  };
};

// ---------------------------------------------------------------- drawing at a moment

const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;

/** A piece at a moment: whether its outline shows, and how far across it the fill has come (0 to 1). */
export type PiecePose = { piece: Piece; outline: boolean; fill: number };
export type WordPose = { word: UnitWord; pieces: PiecePose[] };
/** A unit at a moment: its words, the outline's width now (it thickens as it draws on), whether it is whole. */
export type UnitPose = { unit: Unit; words: WordPose[]; stroke: number; whole: boolean };

/** How far across a word its fill has come at t, 0 to 1 (a sweep with the singing). */
export const fillOf = (w: UnitWord, t: number) => (!w.fills ? 0 : w.fillTo > w.fillFrom ? clamp((t - w.fillFrom) / (w.fillTo - w.fillFrom)) : t >= w.fillTo ? 1 : 0);

/** A unit as it stands at song time t, or null when it does not show. */
export const unitAt = (u: Unit, t: number): UnitPose | null => {
  if (t <= u.from || t > u.gone || (t === u.gone && !u.handover)) return null;
  const draw = u.wholeAt - u.from;
  const k = draw > 0 ? clamp((t - u.from) / draw) : 1;
  const words = u.words.map(word => {
    const f = fillOf(word, t) * word.w;
    return {
      word,
      pieces: word.pieces.map(piece => ({ piece, outline: t > piece.arrive || k >= 1, fill: word.fills ? clamp((f - piece.x) / Math.max(1e-6, piece.w)) : 0 })),
    };
  });
  return { unit: u, words, stroke: u.stroke * (HAIRLINE + (1 - HAIRLINE) * easeOut(k)), whole: k >= 1 };
};

/** Everything the style draws at song time t (one unit at most). */
export const drawAt = (p: StylePlan, t: number): UnitPose[] => {
  const out: UnitPose[] = [];
  for (const u of p.units) {
    if (u.from >= t) break;
    const pose = unitAt(u, t);
    if (pose) out.push(pose);
  }
  return out;
};

/**
 * What the style draws at song time t, in frame pixels: one box a word of the unit that shows (once any letter of its
 * outline is in), its advance box at rest (the style moves nothing), before its shadow; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  drawAt(p, t).flatMap(pose =>
    pose.words.filter(w => w.pieces.some(x => x.outline)).map(({ word }) => ({ x: word.x, y: word.y, w: word.w, h: pose.unit.size, text: word.text })),
  );

/** The box a word's ink, stroke and shadow can reach, frame pixels (for the tests: it must stay inside the region). */
export const inkBoxOf = (p: StylePlan, u: Unit, w: UnitWord, ink?: Ink): { x: number; y: number; w: number; h: number } => {
  const k = ink ? ink(w.text, u.size) : { left: (p.italic ? ITALIC_INK : UPRIGHT_INK).left * u.size, right: (p.italic ? ITALIC_INK : UPRIGHT_INK).right * u.size };
  const m = u.stroke / 2 + SHADOW * u.size;
  return { x: w.x - k.left - m, y: w.y - VPAD * u.size - m, w: w.w + k.left + k.right + 2 * m, h: u.size * (1 + 2 * VPAD) + 2 * m };
};

/**
 * Every change of a unit's look on the drawn frames at `fps`: its arrival (the first frame it shows), the start of its
 * fill (the sweep runs on across the unit with the singing, so it is one change; a sweep that stands still for 0.2 s or
 * more and starts again is another), and its cut when no unit takes its place in that frame. Each with the unit's id.
 */
export const changesOf = (p: StylePlan, fps = Math.round(1 / p.frame)): { t: number; unit: string; what: 'arrive' | 'fill' | 'cut' }[] => {
  const out: { t: number; unit: string; what: 'arrive' | 'fill' | 'cut' }[] = [];
  p.units.forEach((u, i) => {
    const first = Math.floor(u.from * fps + 1e-9) + 1;
    const last = u.handover ? Math.floor(u.gone * fps + 1e-9) : Math.ceil(u.gone * fps - 1e-9) - 1;
    if (last < first) return;
    out.push({ t: first / fps, unit: u.id, what: 'arrive' });
    let prev = 0;
    let still = Infinity;
    for (let f = first; f <= last; f++) {
      const t = f / fps;
      const pose = unitAt(u, t);
      const filled = pose ? pose.words.reduce((s, w) => s + w.pieces.reduce((a, x) => a + x.fill * x.piece.w, 0), 0) : prev;
      if (filled > prev + 1e-6) {
        if (still * (1 / fps) >= 0.2 - 1e-9 || prev === 0) out.push({ t, unit: u.id, what: 'fill' });
        still = 0;
      } else if (prev > 0) still++;
      prev = filled;
    }
    const nextFirst = p.units[i + 1] ? Math.floor(p.units[i + 1].from * fps + 1e-9) + 1 : Infinity;
    if (nextFirst > last + 1) out.push({ t: (last + 1) / fps, unit: u.id, what: 'cut' });
  });
  return out.sort((a, b) => a.t - b.t);
};
