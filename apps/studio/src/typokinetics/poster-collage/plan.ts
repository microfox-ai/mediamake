// poster-collage's plan: an editorial collage that is laid out again for every line. Pure, with no JSX, so it is
// tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// Each unit (a line, a phrase of a long line, or short lines joined) gets an arrangement from the layout set: its key
// word at a big size in one face, the words before and after it at other sizes and faces, some of them on paper
// blocks, beside 0 to 3 pieces of the artwork. Words arrive in their places as they are sung. Decoration that is not
// there to be read has no box: a huge copy of the key word cropped by the region's edge, and narrow columns of the
// neighbouring lines' words drifting up. Every sung word is also set whole, inside the region, where it is read.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { artworkFill, type Artwork } from '../artwork.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { sectionOf } from '../sections.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, HANDOVERS, LAYOUT_SETS, PALETTES, SWAPS, type Handover, type LayoutSet, type Options, type Palette } from './options.ts';

// ---------------------------------------------------------------------------------------------------------------
// Time

/** The timing is worked out at this rate whatever the video's. */
const TIMING_FPS = 30;
/** The shortest entrance: two frames. */
export const MIN_IN = 2 / TIMING_FPS;
/** A word's entrance: it slides or grows into its place in this long. */
export const WORD_IN = 3 / TIMING_FPS;
/** A word is drawn up to this long before it is sung. */
export const LEAD = 0.1;
/** A layout may stay this long into the next one's first word (the next then starts that late). */
export const LATE = 0.2;
/** A layout is whole (every word in, landed) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more never share a layout. */
export const NEVER_JOIN = 0.5;
/** A new layout comes at most about 3 times a second: one shorter than this joins its neighbour. */
export const MIN_LAYOUT = 0.34;
/** A line longer than this many words is cut into phrases. */
const MAX_PHRASE = 7;
/** Joined units take at most this many words. */
const MAX_JOIN = 10;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.6;
/** A layout with nothing after it stays at least this long from its start. */
const DWELL = 1;
/** A pause this long between layouts starts a new stanza (a new swatch, when the song has no sections). */
const STANZA_GAP = 2;
/** The handovers' longest passes. */
const PUSH_TIME = 0.2;
const ZOOM_TIME = 0.24;
/** Pieces and blocks slide in over this long after a cut. */
const PIECE_IN = 5 / TIMING_FPS;
/** At most this many changes of the accent colour in any second. */
const MAX_A_SECOND = 3;
/** At most this many passes (a push or a zoom) start in any second: a third becomes a cut. */
export const MAX_PASSES = 2;
/** The timing aims a frame past WHOLE, so a layout is whole for WHOLE as drawn at any frame rate. */
const WHOLE_AIM = WHOLE + 1 / 60;

// ---------------------------------------------------------------------------------------------------------------
// Sizes and faces

export type Face = 'display' | 'serif' | 'caption';
/** A text's width at a size in a face. The scene measures each face; the tests use one stand-in for all. */
export type MeasureFace = (face: Face, text: string, size: number) => number;
/** Rows of a face sit this many sizes apart. */
const PITCH: Record<Face, number> = { display: 1.0, serif: 1.06, caption: 1.2 };
/** No word that is read is smaller than this share of the region's shorter side ... */
export const FLOOR = 0.045;
/** ... nor under a quarter of the biggest word beside it. */
export const RATIO = 4;
/** Blocks and pieces together cover at most this share of the region. */
export const AREA_CAP = 0.4;
/** No piece of the picture covers more than this share of the region when the caller gave `pieces.from` (the subject's box) ... */
export const PIECE_MOST = 0.22;
/** ... nor more than this share with the default `from`, where a crop may land on an empty part of the picture. */
export const PIECE_MOST_DEFAULT = 0.14;
/** A print's underlay: one of its swatch's colours (never the paper) brought to an HSL lightness in this range. */
export const UNDER_LIGHT: [number, number] = [0.42, 0.62];
/** A block no word ever sits on is a small accent swatch: at most this share of the region. */
export const SWATCH_MOST = 0.06;
/** The key word is at least this many times the size of the next-biggest word of its layout. */
export const HERO_OVER = 1.6;
/** A lone word is set at least this share of the region's shorter side, or as wide as the region's inner box when it is too long for that. */
export const ONE_WORD = 0.3;
/** The crops are zoomed this much at least and at most: a piece still reads as a print of the picture. */
export const PIECE_ZOOM: [number, number] = [1, 1.4];

// ---------------------------------------------------------------------------------------------------------------
// Palettes

/** A swatch: paper (blocks, piece frames), ink and mark (words and key word on paper), art and hot (on the picture). */
export type Swatch = { name: string; paper: string; ink: string; mark: string; art: string; hot: string };
export const SWATCHES: Record<string, Swatch> = {
  yellow: { name: 'yellow', paper: '#f5c518', ink: '#161210', mark: '#d7261e', art: '#f5c518', hot: '#ff4433' },
  red: { name: 'red', paper: '#d7261e', ink: '#f4ead5', mark: '#f5c518', art: '#f4ead5', hot: '#f5c518' },
  cream: { name: 'cream', paper: '#f1e6cf', ink: '#161210', mark: '#d7261e', art: '#f1e6cf', hot: '#ff4433' },
  white: { name: 'white', paper: '#f4f3ef', ink: '#111111', mark: '#e8177a', art: '#ffffff', hot: '#ff4fa3' },
  black: { name: 'black', paper: '#121212', ink: '#f4f3ef', mark: '#ff4fa3', art: '#f4f3ef', hot: '#ff4fa3' },
  pink: { name: 'pink', paper: '#e8177a', ink: '#ffffff', mark: '#111111', art: '#ffe3f0', hot: '#ff4fa3' },
  ember: { name: 'ember', paper: '#ff3b1f', ink: '#160c0a', mark: '#ffe0d6', art: '#ff3b1f', hot: '#ffa08a' },
  rust: { name: 'rust', paper: '#8e1b0e', ink: '#ffb4a3', mark: '#ffe0d6', art: '#ff5a3c', hot: '#ffd2c6' },
  chalk: { name: 'chalk', paper: '#ededed', ink: '#0c0c0c', mark: '#000000', art: '#c9c9c9', hot: '#ffffff' },
  graphite: { name: 'graphite', paper: '#2e2e2e', ink: '#f2f2f2', mark: '#ffffff', art: '#ededed', hot: '#ffffff' },
};
/** Each family's swatches, in the order the sections take them. */
export const FAMILIES: Record<Palette, string[]> = {
  poster: ['yellow', 'red', 'cream'],
  editorial: ['white', 'black', 'pink'],
  mono: ['ember', 'rust'],
  swiss: ['chalk', 'graphite'],
};

/** `chorus: pink, verse: cream` as a map of section labels to swatches; unknown swatches and bad parts are left out. */
export const pinsOf = (text: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const part of text.split(/[,;\n]/)) {
    const [label, swatch] = part.split(/[:=]/).map(s => s?.trim().toLowerCase());
    if (label && swatch && SWATCHES[swatch]) out[label.replace(/-\d+$/, '')] = swatch;
  }
  return out;
};

// ---------------------------------------------------------------------------------------------------------------
// Options as the plan trusts them

const inRange = (v: number, a: number, b: number) => v >= a && v <= b;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - k) * (1 - k);
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/** A box in fractions of the frame, `x0, y0, x1, y1`, each 0 to 1 with x0 < x1 and y0 < y1; null when it is not one. */
export const boxOf = (text: string): { x0: number; y0: number; x1: number; y1: number } | null => {
  const v = text.split(/[,\s]+/).filter(Boolean).map(Number);
  if (v.length !== 4 || v.some(x => !Number.isFinite(x) || x < 0 || x > 1)) return null;
  const [x0, y0, x1, y1] = v;
  return x1 - x0 >= 0.02 && y1 - y0 >= 0.02 ? { x0, y0, x1, y1 } : null;
};

const hsl = (hex: string): [number, number, number] => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  const l = (hi + lo) / 2;
  if (hi === lo) return [0, 0, l];
  const d = hi - lo;
  const sat = l > 0.5 ? d / (2 - hi - lo) : d / (hi + lo);
  const h = hi === r ? (g - b) / d + (g < b ? 6 : 0) : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, sat, l];
};
/** A #rrggbb colour's HSL lightness, 0 to 1. */
export const lightnessOf = (hex: string) => hsl(hex)[2];
/** A colour brought to a mid tone: its hue and saturation, its lightness clamped into UNDER_LIGHT. */
export const midTone = (hex: string): string => {
  const [h, sat, l0] = hsl(hex);
  const l = clamp(l0, UNDER_LIGHT[0], UNDER_LIGHT[1]);
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p = 2 * l - q;
  const ch = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    return u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p;
  };
  return `#${[h + 1 / 3, h, h - 1 / 3].map(t => Math.round(ch(t) * 255).toString(16).padStart(2, '0')).join('')}`;
};
/** The swatch colours a print's underlay may take: every one but the paper (and any that is the paper's colour). */
export const UNDER_KEYS = ['ink', 'mark', 'art', 'hot'] as const;

/** A value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    layouts: (LAYOUT_SETS as readonly string[]).includes(o.layouts) ? o.layouts : d.layouts,
    palette: (PALETTES as readonly string[]).includes(o.palette) ? o.palette : d.palette,
    swap: (SWAPS as readonly string[]).includes(o.swap) ? o.swap : d.swap,
    handover: (HANDOVERS as readonly string[]).includes(o.handover) ? o.handover : d.handover,
    size: inRange(o.size, 0.5, 1.5) ? o.size : d.size,
    hold: inRange(o.hold, 0, AFTER_LINE) ? o.hold : d.hold,
    pieces: { show: o.pieces.show, from: boxOf(o.pieces.from) ? o.pieces.from : d.pieces.from },
    fonts: {
      display: o.fonts.display.trim() ? o.fonts.display : d.fonts.display,
      serif: o.fonts.serif.trim() ? o.fonts.serif : d.fonts.serif,
      caption: o.fonts.caption.trim() ? o.fonts.caption : d.fonts.caption,
    },
  };
};

// ---------------------------------------------------------------------------------------------------------------
// Words and units

/** A sung word with its line. */
export type Word = { text: string; start: number; end: number; marked: boolean; lineId: string; line: number; lineEnd: number; first: boolean };

/** Which of a line's words are inside a <b> mark of its htmlText; none when the marks cannot be lined up with the words. */
export const marksOf = (line: LyricLine, count: number): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? (line.metadata.htmlText as string) : '';
  if (!html.includes('<b>')) return Array(count).fill(false);
  const marks: boolean[] = [];
  let bold = false;
  let inWord = false;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (!part.startsWith('<'))
      for (const ch of part) {
        if (/\s/.test(ch)) inWord = false;
        else if (inWord) marks[marks.length - 1] ||= bold;
        else {
          marks.push(bold);
          inWord = true;
        }
      }
  }
  return marks.length === count ? marks : Array(count).fill(false);
};

/** Every sung word in time order: its word times, or its line's text spread evenly over the line's time. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const out: Word[] = [];
  const shown = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  shown.forEach((line, li) => {
    const timed = (line.words ?? []).filter(w => w.text.trim());
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = marksOf(line, texts.length);
    const step = (line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const start = Math.max(0, timed.length ? timed[i].start : line.start + i * step);
      const end = Math.max(start, timed.length ? timed[i].end : line.start + (i + 1) * step);
      out.push({ text, start, end, marked: marks[i], lineId: line.id, line: li, lineEnd: Math.max(line.end, end), first: i === 0 });
    });
  });
  return out.map((w, i) => ({ w, i })).sort((a, b) => a.w.start - b.w.start || a.i - b.i).map(x => x.w);
};

/** A unit as timed: its words [i, j), when it shows, when it is whole, and its handover's longest pass. */
export type Timed = {
  i: number;
  j: number;
  from: number;
  to: number;
  wholeAt: number;
  /** Its last word arrives late (held back by the unit before) and it stays into the next unit's time: lateness would grow. */
  chains: boolean;
};

/** Seconds a unit of n words wants to be read once whole. */
const readTime = (n: number) => 0.3 + 0.12 * n;

/**
 * When each unit shows. A unit starts as its first word is sung (up to LEAD before, never before the last one has
 * gone: at most LATE after); its words arrive as they are sung; it stays until the next unit's first word, held up to
 * LATE longer when it would otherwise be whole for under WHOLE; with nothing after it, it holds for its read and hold
 * time, never past AFTER_LINE after its line ends nor on the song's last frame.
 */
export const timeUnits = (words: Word[], groups: [number, number][], hold: number, songEnd: number): Timed[] => {
  let prevTo = -Infinity;
  return groups.map(([i, j], k) => {
    const ws = words.slice(i, j);
    const last = ws[ws.length - 1];
    const from = Math.max(0, ws[0].start - LEAD, prevTo);
    const arrive = Math.max(from, last.start - LEAD);
    let wholeAt = arrive + WORD_IN;
    const lineEnd = Math.max(...ws.map(w => w.lineEnd));
    const own = Math.min(Math.max(last.end + hold, wholeAt + readTime(ws.length), from + DWELL), lineEnd + AFTER_LINE, songEnd);
    const nextWord = k + 1 < groups.length ? words[groups[k + 1][0]] : undefined;
    const cap = nextWord ? Math.min(nextWord.start + LATE, songEnd) : songEnd;
    const settle = (want: number) => {
      if (!nextWord) return Math.min(own, cap);
      const natural = nextWord.start - LEAD;
      if (own <= natural) return own;
      return Math.min(Math.max(natural, Math.min(own, want)), cap);
    };
    let to = settle(wholeAt + WHOLE_AIM);
    // a push or zoom brings the unit in (its pass a third of the unit's time, up to ZOOM_TIME): it is whole only once
    // that pass is over, and a longer stay makes a longer pass, so it is worked out until it settles
    const landed = wholeAt;
    for (let n = 0; n < 4; n++) {
      const pass = clamp(Math.min(ZOOM_TIME, (to - from) / 3), MIN_IN, ZOOM_TIME);
      wholeAt = Math.max(landed, from + pass);
      to = Math.max(to, settle(wholeAt + WHOLE_AIM));
    }
    wholeAt = Math.max(landed, from + clamp(Math.min(ZOOM_TIME, (to - from) / 3), MIN_IN, ZOOM_TIME));
    prevTo = to;
    const chains = arrive > last.start - LEAD + 1e-6 && !!nextWord && to > nextWord.start - LEAD + 1e-6;
    return { i, j, from, to, wholeAt, chains };
  });
};

/**
 * Which words share a layout. A line is one unit; a line of more than MAX_PHRASE words is cut into even phrases at its
 * longest pauses; a pause of NEVER_JOIN or more always cuts. Then a unit that would be whole for under WHOLE, or would
 * come less than MIN_LAYOUT after the one before (more than about 3 layouts a second), joins a neighbour: one of its
 * own line first, else the next unit (across a line break), else the one before, while the words are under
 * NEVER_JOIN apart and the joined unit has at most MAX_JOIN words. So does a unit held back by the one before that
 * would itself stay into the next one's time: lateness never grows along a run.
 */
export const unitsOf = (words: Word[], hold: number, songEnd: number): Timed[] => {
  const n = words.length;
  if (!n) return [];
  // a line or a pause cuts
  let groups: [number, number][] = [];
  for (let a = 0; a < n; ) {
    let b = a + 1;
    while (b < n && words[b].line === words[a].line && !words[b].first && words[b].start - words[b - 1].start < NEVER_JOIN) b++;
    groups.push([a, b]);
    a = b;
  }
  // long phrases are cut evenly, each cut moved to the longest pause near it
  groups = groups.flatMap(([a, b]): [number, number][] => {
    const count = b - a;
    const span = words[b - 1].start - words[a].start;
    const parts = Math.max(Math.ceil(count / MAX_PHRASE), count >= 4 && span > 4.5 ? 2 : 1);
    if (parts <= 1) return [[a, b]];
    const cuts: number[] = [];
    for (let p = 1; p < parts; p++) {
      const even = a + Math.round((count * p) / parts);
      let best = even;
      for (const c of [even - 1, even, even + 1])
        if (c > (cuts[cuts.length - 1] ?? a) + 1 && c < b - 1 && words[c].start - words[c - 1].start > words[best].start - words[best - 1].start) best = c;
      cuts.push(Math.max((cuts[cuts.length - 1] ?? a) + 1, Math.min(b - 1, best)));
    }
    const edges = [a, ...cuts, b];
    return edges.slice(1).map((e, k): [number, number] => [edges[k], e]);
  });
  const mayJoin = (x: [number, number], y: [number, number]) => words[y[0]].start - words[x[1] - 1].start < NEVER_JOIN && y[1] - x[0] <= MAX_JOIN;
  const stuck = new Set<number>();
  for (let guard = 0; guard < 4 * n + 8; guard++) {
    const timed = timeUnits(words, groups, hold, songEnd);
    // the hard condition: too short to be whole, or too soon after the one before
    const hard = (t: Timed) => t.to - t.wholeAt < WHOLE - 1e-6 || t.to - t.from < MIN_LAYOUT - 1e-6;
    const bad = timed.findIndex((t, k) => !stuck.has(groups[k][0]) && (hard(t) || t.chains));
    if (bad < 0) return timed;
    const g = groups[bad];
    const prev = groups[bad - 1];
    const next = groups[bad + 1];
    const sameLine = (x: [number, number], y: [number, number]) => words[x[1] - 1].line === words[y[0]].line && !words[y[0]].first;
    // a unit only held late (not too short) crosses a line break only when, one step ahead, the unit after it would be
    // held late too: then the lateness would carry on down the run; otherwise it is taken up there
    const crossOk = hard(timed[bad]) || !!timed[bad + 1]?.chains;
    const order: ('prev' | 'next')[] = prev && sameLine(prev, g) ? ['prev', 'next'] : ['next', 'prev'];
    let joined = false;
    for (const side of order) {
      if (!crossOk && (side === 'next' ? next && !sameLine(g, next) : prev && !sameLine(prev, g))) continue;
      if (side === 'next' && next && mayJoin(g, next)) {
        groups.splice(bad, 2, [g[0], next[1]]);
        joined = true;
        break;
      }
      if (side === 'prev' && prev && mayJoin(prev, g)) {
        groups.splice(bad - 1, 2, [prev[0], g[1]]);
        joined = true;
        break;
      }
    }
    if (!joined) stuck.add(g[0]);
  }
  return timeUnits(words, groups, hold, songEnd);
};

// ---------------------------------------------------------------------------------------------------------------
// Layouts

type Align = 'start' | 'end' | 'centre';
type Fit = 'wrap' | 'rows';
type GroupSpec = { face: Face; fit: Fit; cap: number; align: Align };
type Shape = 'rect' | 'circle' | 'slant' | 'torn';
type Slot = { r: [number, number, number, number]; shape: Shape };
/**
 * An arrangement. `col` is the text column across the region's inner box (0 to 1); `anchor` puts the text block from
 * the top (0) to the bottom (1), or `spread`s it (the words before the key word at the top, the ones after at the
 * bottom). `block`: the groups set on paper.
 */
type Template = {
  name: string;
  col: [number, number];
  anchor: number | 'spread';
  A: GroupSpec;
  H: GroupSpec;
  B: GroupSpec;
  share: [number, number, number];
  block: ('A' | 'H' | 'B')[];
  /** One block under every group together, instead of one a group. */
  blockAll?: boolean;
  slots: Slot[];
  pieces: number;
  echo: Face | null;
};

const g = (face: Face, fit: Fit, cap: number, align: Align): GroupSpec => ({ face, fit, cap, align });
const TEMPLATES: Record<string, Template> = {
  // giant capitals a word a row, each row filling the column, the key word on a paper block
  stack: {
    name: 'stack',
    col: [0, 0.6],
    anchor: 0.15,
    A: g('display', 'rows', 0.3, 'start'),
    H: g('display', 'rows', 0.42, 'start'),
    B: g('display', 'rows', 0.3, 'start'),
    share: [0.34, 0.32, 0.34],
    block: ['H'],
    slots: [
      { r: [0.64, 0.03, 1.04, 0.5], shape: 'rect' },
      { r: [0.66, 0.56, 1.0, 0.9], shape: 'circle' },
    ],
    pieces: 2,
    echo: 'display',
  },
  // the key word huge in serif italic, condensed capitals above and below it
  lockup: {
    name: 'lockup',
    col: [0, 1],
    anchor: 0.5,
    A: g('display', 'wrap', 0.11, 'start'),
    H: g('serif', 'wrap', 0.46, 'start'),
    B: g('display', 'wrap', 0.11, 'end'),
    share: [0.22, 0.5, 0.28],
    block: ['B'],
    slots: [
      { r: [0.5, -0.03, 1.03, 0.3], shape: 'slant' },
      { r: [-0.03, 0.72, 0.4, 1.03], shape: 'rect' },
    ],
    pieces: 2,
    echo: 'serif',
  },
  // small serif at the top, the key word huge across the middle, a caption on paper at the bottom
  split: {
    name: 'split',
    col: [0, 1],
    anchor: 'spread',
    A: g('serif', 'wrap', 0.12, 'start'),
    H: g('display', 'wrap', 0.5, 'centre'),
    B: g('caption', 'wrap', 0.085, 'end'),
    share: [0.25, 0.5, 0.25],
    block: ['B'],
    slots: [
      { r: [0.6, 0.0, 1.0, 0.36], shape: 'circle' },
      { r: [-0.02, 0.62, 0.46, 1.02], shape: 'torn' },
    ],
    pieces: 2,
    echo: null,
  },
  // a narrow column of capitals a word a row, a strip of the picture and a huge cropped copy of the key word beside it
  column: {
    name: 'column',
    col: [0, 0.36],
    anchor: 0.5,
    A: g('display', 'rows', 0.2, 'start'),
    H: g('display', 'rows', 0.28, 'start'),
    B: g('display', 'rows', 0.2, 'start'),
    share: [0.36, 0.28, 0.36],
    block: ['A', 'H', 'B'],
    blockAll: true,
    slots: [{ r: [0.45, 0.06, 0.68, 0.94], shape: 'rect' }],
    pieces: 1,
    echo: 'serif',
  },
  // the whole phrase on one band of paper across the region, the key word big in serif italic between its capitals
  band: {
    name: 'band',
    col: [0.03, 0.97],
    anchor: 0.58,
    A: g('display', 'wrap', 0.09, 'centre'),
    H: g('serif', 'wrap', 0.2, 'centre'),
    B: g('display', 'wrap', 0.09, 'centre'),
    share: [0.28, 0.44, 0.28],
    block: ['A', 'H', 'B'],
    blockAll: true,
    slots: [
      { r: [0.46, -0.02, 1.03, 0.34], shape: 'rect' },
      { r: [-0.03, 0.0, 0.4, 0.24], shape: 'slant' },
      { r: [0.06, 0.84, 0.3, 1.02], shape: 'circle' },
    ],
    pieces: 3,
    echo: null,
  },
  // low in a corner: a caption on paper, the key word big, a serif tail; a torn piece of the picture above
  corner: {
    name: 'corner',
    col: [0, 0.84],
    anchor: 1,
    A: g('caption', 'wrap', 0.08, 'start'),
    H: g('display', 'wrap', 0.38, 'start'),
    B: g('serif', 'wrap', 0.12, 'start'),
    share: [0.2, 0.5, 0.3],
    block: ['A'],
    slots: [
      { r: [0.34, -0.03, 1.03, 0.46], shape: 'torn' },
      { r: [0.78, 0.48, 1.0, 0.7], shape: 'circle' },
      { r: [-0.03, -0.03, 0.26, 0.2], shape: 'rect' },
    ],
    pieces: 3,
    echo: null,
  },
  // a phrase set calmly on a paper card, the key word in capitals, a round piece of the picture above it
  card: {
    name: 'card',
    col: [0.1, 0.9],
    anchor: 0.72,
    A: g('serif', 'wrap', 0.08, 'centre'),
    H: g('display', 'wrap', 0.2, 'centre'),
    B: g('serif', 'wrap', 0.08, 'centre'),
    share: [0.28, 0.44, 0.28],
    block: ['A', 'H', 'B'],
    blockAll: true,
    slots: [
      { r: [0.27, 0.0, 0.73, 0.44], shape: 'circle' },
      { r: [0.0, 0.04, 0.24, 0.3], shape: 'rect' },
    ],
    pieces: 2,
    echo: null,
  },
};
/** The last resort, when no arrangement keeps every word at a size that reads: every word wrapped, as big as fits. */
const WRAP: Template = {
  name: 'wrap',
  col: [0, 1],
  anchor: 0.5,
  A: g('display', 'wrap', 0.14, 'start'),
  H: g('display', 'wrap', 0.3, 'start'),
  B: g('display', 'wrap', 0.14, 'start'),
  share: [0.3, 0.4, 0.3],
  block: [],
  slots: [{ r: [0.6, -0.02, 1.02, 0.24], shape: 'rect' }],
  pieces: 1,
  echo: null,
};

/** Each layout set's arrangements (each is also drawn mirrored). */
export const SETS: Record<LayoutSet, string[]> = {
  mixed: ['stack', 'lockup', 'split', 'column', 'band', 'corner'],
  giant: ['stack', 'split', 'column', 'band', 'corner'],
  editorial: ['lockup', 'column', 'split', 'card', 'stack'],
  cards: ['card', 'band', 'corner', 'split', 'lockup'],
};

/** A template as a layout set draws it: `giant` sets every word in capitals and a little bigger; `editorial` makes the key word serif. */
const styled = (t: Template, set: LayoutSet): Template => {
  if (set === 'giant') {
    const big = (s: GroupSpec): GroupSpec => ({ ...s, face: 'display', cap: s.cap * 1.15 });
    // every group on paper (dark paper: the giant key word behind is drawn in the light one), one piece at most, no echo
    return { ...t, A: big(t.A), H: big(t.H), B: big(t.B), block: ['A', 'H', 'B'], blockAll: false, pieces: Math.min(1, t.pieces), echo: null };
  }
  if (set === 'editorial') return { ...t, H: { ...t.H, face: 'serif' } };
  return t;
};

/** A word as laid out: its place and size, its face, whether it is the key word, whether it sits on paper. */
export type Placed = {
  /** Its index in the unit. */
  k: number;
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
  face: Face;
  hero: boolean;
  onBlock: boolean;
  /** When it starts to arrive, and how far it rises into place. */
  arrive: number;
  slide: number;
};
/** A block of paper: it comes in (`at`) with the first word that sits on it, never before. */
export type Block = { x: number; y: number; w: number; h: number; depth: number; from: -1 | 1; at: number };
/**
 * A piece of the picture, printed in its own colours: its shape, a small turn, how far its crop is zoomed (PIECE_ZOOM)
 * and the point of the frame it is centred on (cx, cy, fractions of the frame, inside `pieces.from`); `tint` prints it
 * in the swatch's colour instead (one piece a layout at most).
 */
export type Piece = {
  x: number;
  y: number;
  w: number;
  h: number;
  shape: Shape;
  turn: number;
  zoom: number;
  cx: number;
  cy: number;
  tint: boolean;
  /** The flat colour under the print (the picture is lightened over it, so a dark crop reads as a scrap of this colour), and the swatch colour it is made from. */
  under: string;
  underFrom: (typeof UNDER_KEYS)[number];
  depth: number;
  from: -1 | 1;
  seed: number;
};
/** The giant set's key word, wall to wall behind the words and cropped by the region's edges; it lands as the key word arrives. */
export type Giant = { text: string; x: number; y: number; size: number; w: number; at: number };
export type Echo = { text: string; x: number; y: number; size: number; face: Face };
export type Column = { x: number; w: number; size: number; words: string[]; period: number; speed: number };

/** A layout as drawn. */
export type Layout = Timed & {
  id: string;
  /** When its first word is sung. */
  sung: number;
  key: string;
  template: string;
  words: Placed[];
  blocks: Block[];
  pieces: Piece[];
  echo: Echo | null;
  giant: Giant | null;
  columns: Column[];
  swatch: Swatch;
  accent: boolean;
  /** How it came in: a cut, a push (from `push`) or a zoom; and how long that pass took. */
  handover: Exclude<Handover, 'mixed'>;
  enter: number;
  push: { x: number; y: number };
  /** The way it drifts while it holds (a unit vector), and how far its words may drift. */
  drift: { x: number; y: number };
  textRoom: number;
  /** The key word's centre (a zoom goes through it). */
  hx: number;
  hy: number;
  lineIds: string[];
};
export type StylePlan = { layouts: Layout[]; region: Region; S: number; o: Options };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.05 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

const upper = (face: Face) => face !== 'serif';
/** The text a word is drawn as in a face. */
export const shownIn = (face: Face, text: string) => (upper(face) ? text.toUpperCase() : text);

/** The best way to cut widths into r rows in order, keeping the widest row as narrow as it can be. */
const partition = (widths: number[], space: number, r: number): number[][] => {
  const n = widths.length;
  const rowW = (a: number, b: number) => widths.slice(a, b).reduce((s, w) => s + w, 0) + space * (b - a - 1);
  // best[k][i]: the narrowest widest row cutting words [0, i) into k rows
  const best: number[][] = Array.from({ length: r + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: r + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= r; k++)
    for (let i = 1; i <= n; i++)
      for (let a = k - 1; a < i; a++) {
        const v = Math.max(best[k - 1][a], rowW(a, i));
        if (v < best[k][i]) {
          best[k][i] = v;
          cut[k][i] = a;
        }
      }
  const rows: number[][] = [];
  for (let k = r, i = n; k > 0; k--) {
    const a = cut[k][i];
    rows.unshift(Array.from({ length: i - a }, (_, m) => a + m));
    i = a;
  }
  return rows;
};

type GroupWord = { k: number; text: string; face: Face; hero: boolean };
type Fitted = { rows: { words: GroupWord[]; size: number }[]; spec: GroupSpec; name: 'A' | 'H' | 'B' };

/** A group of words fitted to a width and a height: wrapped into the rows that give the biggest size, or a row a word. */
const fitGroup = (ws: GroupWord[], spec: GroupSpec, width: number, height: number, cap: number, mf: MeasureFace, heroCap?: number): Fitted['rows'] => {
  const unit = (w: GroupWord) => mf(w.face, shownIn(w.face, w.text), 100) / 100;
  const pitchOf = (row: GroupWord[]) => Math.max(...row.map(w => PITCH[w.face]));
  if (spec.fit === 'rows') {
    const sizes = ws.map(w => Math.min(w.hero ? cap : Math.min(cap, heroCap ?? cap), width / Math.max(1e-6, unit(w))));
    const total = sizes.reduce((s, z, i) => s + z * (i === sizes.length - 1 ? 1 : PITCH[ws[i].face]), 0);
    const f = total > height ? height / total : 1;
    return ws.map((w, i) => ({ words: [w], size: sizes[i] * f }));
  }
  let best: Fitted['rows'] = [];
  let bestSize = -1;
  const space = mf(spec.face, ' ', 100) / 100;
  for (let r = 1; r <= ws.length; r++) {
    const rows = partition(ws.map(unit), space, r).map(ix => ix.map(i => ws[i]));
    const widest = Math.max(...rows.map(row => row.reduce((s, w) => s + unit(w), 0) + space * (row.length - 1)));
    const tall = rows.reduce((s, row, i) => s + (i === rows.length - 1 ? 1 : pitchOf(row)), 0);
    const size = Math.min(cap, width / Math.max(1e-6, widest), height / tall);
    if (size > bestSize + 1e-9) {
      bestSize = size;
      best = rows.map(row => ({ words: row, size }));
    }
  }
  return best;
};

type Built = { words: Placed[]; boxes: { x: number; y: number; w: number; h: number; group: 'A' | 'H' | 'B' }[]; sizes: number[] };

/**
 * One arrangement of a unit's words in the region, or null when it cannot keep every word at a size that reads (at
 * least FLOOR of the region's shorter side, and at least a quarter of the biggest word: the bigger ones are made
 * smaller first). `mirror` flips it left to right.
 */
const arrange = (t: Template, mirror: boolean, texts: string[], hero: number, inner: { x: number; y: number; w: number; h: number }, S: number, size: number, mf: MeasureFace, strict: boolean): Built | null => {
  const flipAlign = (a: Align): Align => (!mirror || a === 'centre' ? a : a === 'start' ? 'end' : 'start');
  // a lone word or two take the whole width and a bigger size, so a short line still makes a poster
  const short = texts.length <= 2;
  const [c0, c1] = short ? [0, 1] : mirror ? [1 - t.col[1], 1 - t.col[0]] : t.col;
  const colX = inner.x + c0 * inner.w;
  const colW = (c1 - c0) * inner.w;
  const groups: { name: 'A' | 'H' | 'B'; ws: GroupWord[]; spec: GroupSpec }[] = [];
  const before = texts.slice(0, hero).map((text, k) => ({ k, text, face: t.A.face, hero: false }));
  const after = texts.slice(hero + 1).map((text, m) => ({ k: hero + 1 + m, text, face: t.B.face, hero: false }));
  if (before.length) groups.push({ name: 'A', ws: before, spec: t.A });
  // a lone word fills its room; one of two words is big
  const heroCap = Math.max(t.H.cap, texts.length === 1 ? 0.5 : short ? 0.42 : 0);
  groups.push({ name: 'H', ws: [{ k: hero, text: texts[hero], face: t.H.face, hero: true }], spec: { ...t.H, cap: heroCap } });
  if (after.length) groups.push({ name: 'B', ws: after, spec: t.B });
  const shareOf = (name: 'A' | 'H' | 'B') => t.share[name === 'A' ? 0 : name === 'H' ? 1 : 2];
  const shares = groups.reduce((s, x) => s + shareOf(x.name), 0);
  const gapMost = 0.04 * inner.h;
  const room = inner.h - gapMost * (groups.length - 1);
  // the key word first: the others in a stack of rows stay smaller than it
  const heroGroup = groups.find(x => x.name === 'H')!;
  const fits = new Map<string, Fitted['rows']>();
  const fitOne = (x: (typeof groups)[number], heroCap?: number) =>
    fitGroup(x.ws, x.spec, colW, (room * shareOf(x.name)) / shares, Math.min(x.spec.cap * S * size, heroCap ?? Infinity), mf, heroCap);
  fits.set('H', fitOne(heroGroup));
  const heroRow = fits.get('H')![0];
  // the others stay well under the key word (HERO_OVER), in rows or wrapped
  for (const x of groups) if (x.name !== 'H') fits.set(x.name, fitOne(x, heroRow.size / HERO_OVER));
  // the size floor and the contrast rule: the biggest give way first, the others again kept under the key word
  const all = groups.flatMap(x => fits.get(x.name)!);
  const least = Math.min(...all.map(r => r.size));
  if (strict && least < FLOOR * S - 1e-6) return null;
  for (const r of all) r.size = Math.min(r.size, RATIO * least);
  for (const r of all) if (r !== heroRow) r.size = Math.min(r.size, heroRow.size / HERO_OVER);
  if (strict && Math.min(...all.map(r => r.size)) < FLOOR * S - 1e-6) return null;
  // stack the groups top to bottom
  const pitchOf = (row: GroupWord[]) => Math.max(...row.map(w => PITCH[w.face]));
  const heights = groups.map(x => fits.get(x.name)!.reduce((s, r, i, rows) => s + r.size * (i === rows.length - 1 ? 1 : pitchOf(r.words)), 0));
  const sizesOf = (x: (typeof groups)[number]) => fits.get(x.name)!.map(r => r.size);
  const gaps = groups.slice(1).map((x, i) => Math.min(gapMost, 0.2 * Math.min(...sizesOf(groups[i]), ...sizesOf(x))));
  const total = heights.reduce((s, h) => s + h, 0) + gaps.reduce((s, h) => s + h, 0);
  const tops: number[] = [];
  if (t.anchor === 'spread' && groups.length > 1) {
    // the first group at the top, the last at the bottom, any middle one centred between them
    tops[0] = inner.y;
    tops[groups.length - 1] = inner.y + inner.h - heights[groups.length - 1];
    if (groups.length === 3) {
      const top = inner.y + heights[0] + gaps[0];
      const bottom = tops[2] - gaps[1];
      tops[1] = top + Math.max(0, (bottom - top - heights[1]) / 2);
    }
  } else {
    const a = t.anchor === 'spread' ? 0.5 : t.anchor;
    let y = inner.y + Math.max(0, inner.h - total) * a;
    groups.forEach((x, i) => {
      tops[i] = y;
      y += heights[i] + (gaps[i] ?? 0);
    });
  }
  const words: Placed[] = [];
  const boxes: Built['boxes'] = [];
  groups.forEach((x, gi) => {
    const align = flipAlign(x.spec.align);
    const onBlock = t.block.includes(x.name);
    let y = tops[gi];
    const rows = fits.get(x.name)!;
    rows.forEach((row, ri) => {
      const z = row.size;
      const widths = row.words.map(w => mf(w.face, shownIn(w.face, w.text), z));
      const space = mf(x.spec.face, ' ', z);
      const rowW = widths.reduce((s, w) => s + w, 0) + space * (row.words.length - 1);
      let left = align === 'start' ? colX : align === 'end' ? colX + colW - rowW : colX + (colW - rowW) / 2;
      row.words.forEach((w, m) => {
        words.push({ k: w.k, text: shownIn(w.face, w.text), x: left, y, w: widths[m], size: z, face: w.face, hero: w.hero, onBlock, arrive: 0, slide: 0 });
        left += widths[m] + space;
      });
      y += z * (ri === rows.length - 1 ? 1 : pitchOf(row.words));
    });
    const own = words.filter(w => x.ws.some(v => v.k === w.k));
    const x0 = Math.min(...own.map(w => w.x));
    const x1 = Math.max(...own.map(w => w.x + w.w));
    const y0 = Math.min(...own.map(w => w.y));
    const y1 = Math.max(...own.map(w => w.y + w.size));
    boxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, group: x.name });
  });
  return { words: words.sort((a, b) => a.k - b.k), boxes, sizes: all.map(r => r.size) };
};

const overlapArea = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The key word of a unit: its first marked word, else its longest (a tie goes by the seed). */
const heroOf = (ws: Word[], seed: number): number => {
  const marked = ws.findIndex(w => w.marked);
  if (marked >= 0) return marked;
  const len = (w: Word) => [...w.text.replace(/[^\p{L}\p{N}]/gu, '')].length;
  const most = Math.max(...ws.map(len));
  const ties = ws.map((w, i) => (len(w) === most ? i : -1)).filter(i => i >= 0);
  return ties[Math.floor(rng(seed)() * ties.length)];
};

/** The paper under a layout's groups (with `blockAll` all of one width), padded round the words it carries. */
const blocksOf = (t: Template, words: Placed[], boxes: Built['boxes']): Omit<Block, 'from'>[] => {
  const under = boxes.filter(b => t.block.includes(b.group));
  // with blockAll the groups' blocks share one width, a column of paper that grows as its groups come in
  const x0 = Math.min(...under.map(b => b.x));
  const x1 = Math.max(...under.map(b => b.x + b.w));
  const joined = t.blockAll ? under.map(b => ({ ...b, x: x0, w: x1 - x0 })) : under;
  return joined.map(b => {
    const on = words.filter(w => w.x >= b.x - 1 && w.x <= b.x + b.w && w.y >= b.y - 1 && w.y <= b.y + b.h);
    const z = Math.max(...on.map(w => w.size));
    const p = { x: 0.2 * z, y: 0.1 * z };
    return { x: b.x - p.x, y: b.y - p.y, w: b.w + 2 * p.x, h: b.h + 2 * p.y, depth: 0.3, at: Math.min(...on.map(w => w.arrive)) };
  });
};

/** The plan's input: a measure for each face is optional (the tests give one measure for all). */
export type CollageInput = PlanInput<Options> & { measureFace?: MeasureFace; frame?: { width: number; height: number } };

/**
 * The box the crops come from, in fractions of the frame: `pieces.from`; when that is the whole frame and the frame's
 * size is known, the side of the frame beside the region (the wider one, if it is at least a quarter of the frame):
 * the type's region is the picture's free space, so a cover's subject is usually beside it. No pixel is read.
 */
export const cropBox = (from: string, region: Region, frame?: { width: number; height: number }) => {
  const box = boxOf(from) ?? boxOf(DEFAULTS.pieces.from)!;
  const whole = box.x0 === 0 && box.y0 === 0 && box.x1 === 1 && box.y1 === 1;
  if (!whole || !frame) return box;
  const r0 = clamp(region.x / frame.width);
  const r1 = clamp((region.x + region.width) / frame.width);
  const [a, b] = r0 >= 1 - r1 ? [0, r0] : [r1, 1];
  return b - a >= 0.25 ? { x0: a, y0: 0, x1: b, y1: 1 } : box;
};

/**
 * The plan: units timed (unitsOf), each laid out in an arrangement of the layout set that is not the one before it
 * (the first, by a seeded order, that keeps every word at a size that reads), with its swatch, blocks, pieces, echo and
 * columns, and the handover that brings it in. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, measure, measureFace, frame }: CollageInput): StylePlan => {
  const o = trusted(options);
  const mf: MeasureFace = measureFace ?? ((_face, text, size) => (measure as Measure)(text, size));
  const S = Math.min(region.width, region.height);
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 / TIMING_FPS;
  const words = wordsOf(lines);
  const units = unitsOf(words, o.hold, songEnd).filter(u => u.to > u.from);
  const sorted = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const sections = manifest.sections ?? [];
  const pins = pinsOf(o.sections);
  const family = FAMILIES[o.palette];
  const order = new Map<string, number>();
  let stanza = 0;
  let prevTemplate = '';
  let prevKey = '';
  const accentTimes: number[] = [];
  const passStarts: number[] = [];
  const layouts: Layout[] = [];
  const regionArea = region.width * region.height;
  const areaIn = (b: { x: number; y: number; w: number; h: number }) => overlapArea(b, { x: region.x, y: region.y, w: region.width, h: region.height });
  const cropFrom = cropBox(o.pieces.from, region, frame);
  const given = boxOf(o.pieces.from)!;
  const pieceMost = given.x0 === 0 && given.y0 === 0 && given.x1 === 1 && given.y1 === 1 ? PIECE_MOST_DEFAULT : PIECE_MOST;
  const underOf = (swatch: string, pick: number) => {
    const sw = SWATCHES[swatch];
    const keys = UNDER_KEYS.filter(k => sw[k].toLowerCase() !== sw.paper.toLowerCase() && midTone(sw[k]).toLowerCase() !== sw.paper.toLowerCase());
    const key = keys[Math.floor(pick * keys.length)] ?? 'ink';
    return { under: midTone(sw[key]), underFrom: key };
  };
  const cropSeed = rng(hash(words.map(w => w.text).join(' ')));
  const cropA = cropSeed();
  const cropB = cropSeed();
  units.forEach((u, k) => {
    const ws = words.slice(u.i, u.j);
    const texts = ws.map(w => w.text);
    const seed = hash(`${texts.join(' ')}|${k}`);
    const r = rng(seed);
    const hero = heroOf(ws, seed);
    const prev = layouts[k - 1];
    // the arrangement: the set's templates in a seeded order, not the one before
    const names = [...SETS[o.layouts]].sort((a, b) => hash(`${seed}|${a}`) - hash(`${seed}|${b}`));
    const tries = [...names.filter(n => n !== prevTemplate), ...names.filter(n => n === prevTemplate)];
    let built: Built | null = null;
    let template = WRAP;
    let mirror = r() < 0.5;
    const giantSet = o.layouts === 'giant';
    // the giant set puts every group on paper: the words are made smaller until that paper keeps under the cap
    const fitsPaper = (t: Template, b: Built) => !giantSet || blocksOf(t, b.words, b.boxes).reduce((s, x) => s + areaIn(x), 0) <= AREA_CAP * regionArea;
    for (const name of tries) {
      const t = styled(TEMPLATES[name], o.layouts);
      for (const m of [mirror, !mirror]) {
        if (`${name}-${m}` === prevKey) continue;
        for (let z = o.size, n = 0; n < 10 && !built; z *= 0.92, n++) {
          const b = arrange(t, m, texts, hero, inner, S, z, mf, true);
          if (!b) break;
          if (fitsPaper(t, b)) built = b;
        }
        if (built) {
          template = t;
          mirror = m;
          break;
        }
      }
      if (built) break;
    }
    if (!built) {
      mirror = prevKey === `wrap-${mirror}` ? !mirror : mirror;
      template = giantSet ? styled(WRAP, 'giant') : WRAP;
      for (let z = o.size, n = 0; n < 10; z *= 0.92, n++) {
        built = arrange(template, mirror, texts, hero, inner, S, z, mf, false)!;
        if (fitsPaper(template, built)) break;
      }
    }
    const laid = built!;
    prevTemplate = template.name;
    prevKey = `${template.name}-${mirror}`;

    // the handover: only between layouts that meet; otherwise it comes in by a cut
    const meets = !!prev && prev.to >= u.from - 1e-6;
    const pick = o.handover === 'mixed' ? (r() < 0.45 ? 'cut' : r() < 0.64 ? 'push' : 'zoom') : o.handover;
    // the passing-graphic cap: a pass that would be the third to start within a second is a cut instead
    const crowded = passStarts.filter(x => x > u.from - 1 + 1e-9).length >= MAX_PASSES;
    const handover = meets && !crowded ? pick : 'cut';
    if (handover !== 'cut') passStarts.push(u.from);
    const most = handover === 'push' ? PUSH_TIME : handover === 'zoom' ? ZOOM_TIME : 0;
    const enter = most ? clamp(Math.min(most, (u.to - u.from) / 3), MIN_IN, most) : 0;
    const pushes = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
    ];
    const push = pushes[Math.floor(r() * pushes.length)];

    // the words arrive as they are sung (never before the layout itself), rising a little into place
    const placed = laid.words.map(w => {
      const sung = ws[w.k];
      const roomBelow = region.y + region.height - (w.y + w.size);
      return { ...w, arrive: Math.max(u.from, sung.start - LEAD), slide: Math.max(0, Math.min(0.18 * w.size, roomBelow)) };
    });

    // paper under the groups the template sets on it; pieces of the picture in the slots the words leave free
    const blocks: Block[] = blocksOf(template, placed, laid.boxes).map(b => ({ ...b, from: r() < 0.5 ? -1 : 1 }));
    // a block too big for the cap is left out (its words then sit on the picture)
    while (blocks.length && blocks.reduce((s, b) => s + areaIn(b), 0) > AREA_CAP * regionArea) {
      blocks.sort((a, b) => areaIn(a) - areaIn(b));
      blocks.pop();
    }
    const onPaper = (w: Placed) => blocks.some(b => w.x >= b.x && w.x + w.w <= b.x + b.w + 1e-6 && w.y >= b.y && w.y + w.size <= b.y + b.h + 1e-6);
    const words2 = placed.map(w => ({ ...w, onBlock: onPaper(w) }));
    const textBoxes = words2.map(w => ({ x: w.x, y: w.y, w: w.w, h: w.size }));
    // the swatch: the section's (or the stanza's, after a pause), or the next one at every layout
    if (prev && u.from - prev.to > STANZA_GAP) stanza++;
    const label = sectionOf(sorted[ws[0].line], sections) ?? `stanza-${stanza}`;
    if (!order.has(label)) order.set(label, order.size);
    const swatchName = pins[label] ?? (o.swap === 'line' ? family[k % family.length] : family[order.get(label)! % family.length]);
    const pieces: Piece[] = [];
    if (o.pieces.show) {
      const tintAt = r() < 0.4 ? Math.floor(r() * template.pieces) : -1;
      for (const slot of template.slots) {
        if (pieces.length >= template.pieces) break;
        const [u0, v0, u1, v1] = slot.r;
        const [a0, a1] = mirror ? [1 - u1, 1 - u0] : [u0, u1];
        let box = { x: region.x + a0 * region.width, y: region.y + v0 * region.height, w: (a1 - a0) * region.width, h: (v1 - v0) * region.height };
        if (slot.shape === 'circle') {
          const d = Math.min(box.w, box.h);
          box = { x: box.x + (box.w - d) / 2, y: box.y + (box.h - d) / 2, w: d, h: d };
        }
        // no piece over its most of the region: a bigger slot is shrunk round its centre
        if (box.w * box.h > pieceMost * regionArea) {
          const f = Math.sqrt((pieceMost * regionArea) / (box.w * box.h)) - 1e-6;
          box = { x: box.x + (box.w * (1 - f)) / 2, y: box.y + (box.h * (1 - f)) / 2, w: box.w * f, h: box.h * f };
        }
        const covered = textBoxes.reduce((s, b) => s + overlapArea(b, box), 0);
        if (covered > 0.15 * box.w * box.h) continue;
        const used = blocks.reduce((s, b) => s + areaIn(b), 0) + pieces.reduce((s, b) => s + areaIn(b), 0);
        if (used + areaIn(box) > AREA_CAP * regionArea) continue;
        // the crops walk over `pieces.from` by a low-discrepancy sequence: no two layouts in a row show the same part
        const n = 3 * k + pieces.length;
        const frac = (v: number) => v - Math.floor(v);
        pieces.push({
          ...box,
          shape: slot.shape,
          turn: (r() - 0.5) * 6,
          zoom: lerp(PIECE_ZOOM[0], PIECE_ZOOM[1], r()),
          cx: lerp(cropFrom.x0, cropFrom.x1, frac(cropA + n * 0.7548776662)),
          cy: lerp(cropFrom.y0, cropFrom.y1, frac(cropB + n * 0.5698402910)),
          tint: pieces.length === tintAt,
          ...underOf(swatchName, r()),
          depth: 0.7 + r() * 0.5,
          from: r() < 0.5 ? -1 : 1,
          seed: Math.floor(r() * 1e6),
        });
      }
    }

    // the free strip beside the words: the echo and the columns go there, never over the words
    const tx0 = Math.min(...textBoxes.map(b => b.x));
    const tx1 = Math.max(...textBoxes.map(b => b.x + b.w));
    const gap = 0.04 * S;
    const left = { a: region.x, b: tx0 - gap };
    const right = { a: tx1 + gap, b: region.x + region.width };
    const strip = right.b - right.a >= left.b - left.a ? { ...right, side: 1 } : { ...left, side: -1 };
    const stripW = strip.b - strip.a;
    const heroWord = words2.find(w => w.hero)!;
    let echo: Echo | null = null;
    if (template.echo && stripW >= 0.18 * S) {
      const face = template.echo;
      const size = Math.min(1.05 * S, 0.95 * region.height) * o.size;
      const text = shownIn(face, texts[hero]);
      const w = mf(face, text, size);
      echo = { text, face, size, x: strip.side > 0 ? strip.a : strip.b - w, y: region.y + region.height * 0.62 - size * 0.5 };
    }
    // the giant set: the key word wall to wall at full strength, cropped by the region's edges, behind the words
    let giant: Giant | null = null;
    if (giantSet) {
      const text = shownIn('display', texts[hero]);
      const unit = mf('display', text, 100) / 100;
      const size = Math.min((1.15 * region.width) / Math.max(1e-6, unit), 1.2 * region.height);
      const w = unit * size;
      const x = w > region.width ? region.x - (w - region.width) * (0.2 + 0.6 * r()) : region.x + (region.width - w) / 2;
      const y = size >= region.height ? region.y + (region.height - size) / 2 : region.y + region.height * (0.25 + 0.5 * r()) - size / 2;
      giant = { text, x, y, size, w, at: placed.find(w => w.hero)!.arrive };
    }
    const columns: Column[] = [];
    const colW = Math.min(0.16 * S, stripW);
    if (o.columns && colW >= 0.07 * S) {
      const near = (li: number) => sorted[li]?.text.split(/\s+/).filter(Boolean) ?? [];
      const li = ws[0].line;
      const source = [...near(li - 1), ...texts, ...near(ws[ws.length - 1].line + 1)].map(w => w.toUpperCase());
      const size = Math.max(6, 0.03 * S);
      const count = Math.min(2, Math.floor(stripW / (colW * 1.25)));
      for (let c = 0; c < count; c++) {
        const x = strip.side > 0 ? strip.a + c * colW * 1.25 : strip.b - (c + 1) * colW * 1.25 + 0.25 * colW;
        const period = source.length * size * 1.25;
        columns.push({ x, w: colW, size, words: source, period, speed: (c % 2 ? 1 : -1) * 0.045 * S });
      }
    }

    // the accent colour: only while it comes and goes at most MAX_A_SECOND times a second
    const add = [u.from, u.to];
    const accent = add.every(t => [...accentTimes, ...add].filter(x => x >= t - 1 + 1e-9 && x <= t + 1e-9).length <= MAX_A_SECOND);
    if (accent) accentTimes.push(...add);

    // the drift: one way for the whole layout; its words keep inside the region
    const angle = (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.7;
    const drift = { x: Math.cos(angle), y: Math.sin(angle) };
    const roomAlong = Math.min(
      ...textBoxes.map(b =>
        Math.min(
          drift.x > 0 ? (region.x + region.width - (b.x + b.w)) / drift.x : drift.x < 0 ? (b.x - region.x) / -drift.x : Infinity,
          drift.y > 0 ? (region.y + region.height - (b.y + b.h)) / drift.y : drift.y < 0 ? (b.y - region.y) / -drift.y : Infinity,
        ),
      ),
    );
    layouts.push({
      ...u,
      id: `${ws[0].lineId}-${u.i}`,
      sung: ws[0].start,
      key: prevKey,
      template: template.name,
      words: words2,
      blocks,
      pieces,
      echo,
      giant,
      columns,
      swatch: SWATCHES[swatchName],
      accent,
      handover,
      enter,
      push,
      drift,
      textRoom: Math.max(0, Math.min(0.025 * S, roomAlong)),
      hx: heroWord.x + heroWord.w / 2,
      hy: heroWord.y + heroWord.size / 2,
      lineIds: [...new Set(ws.map(w => w.lineId))],
    });
  });
  return { layouts, region, S, o };
};

// ---------------------------------------------------------------------------------------------------------------
// Drawing at a moment

/** How a whole layout is placed at a moment: moved, scaled round (cx, cy), and how strongly it shows. */
export type Stage = { layout: Layout; dx: number; dy: number; scale: number; cx: number; cy: number; alpha: number; leaving: boolean };

/**
 * The layouts that show at song time t: the current one, and the one it is pushing off or zooming through (that one is
 * leaving: it goes in the same pass that brings the new one in). The leaving one first, so the new is drawn over it.
 */
export const stagesAt = (p: StylePlan, t: number): Stage[] => {
  const out: Stage[] = [];
  const { region } = p;
  const k = p.layouts.findIndex(l => t >= l.from && t < l.to);
  if (k < 0) return out;
  const cur = p.layouts[k];
  const prev = p.layouts[k - 1];
  const pass = cur.enter > 0 ? clamp((t - cur.from) / cur.enter) : 1;
  const e = easeInOut(pass);
  const D = cur.push.x !== 0 ? region.width : region.height;
  if (prev && pass < 1 && cur.handover !== 'cut' && prev.to >= cur.from - 1e-6) {
    if (cur.handover === 'push')
      out.push({ layout: prev, dx: -cur.push.x * D * e, dy: -cur.push.y * D * e, scale: 1, cx: prev.hx, cy: prev.hy, alpha: 1, leaving: true });
    else out.push({ layout: prev, dx: 0, dy: 0, scale: 1 + 2.4 * e * e, cx: prev.hx, cy: prev.hy, alpha: 1 - e, leaving: true });
  }
  if (cur.handover === 'push' && pass < 1) out.push({ layout: cur, dx: cur.push.x * D * (1 - e), dy: cur.push.y * D * (1 - e), scale: 1, cx: cur.hx, cy: cur.hy, alpha: 1, leaving: false });
  else if (cur.handover === 'zoom' && pass < 1) out.push({ layout: cur, dx: 0, dy: 0, scale: 0.8 + 0.2 * e, cx: cur.hx, cy: cur.hy, alpha: Math.min(1, 0.35 + e), leaving: false });
  else out.push({ layout: cur, dx: 0, dy: 0, scale: 1, cx: cur.hx, cy: cur.hy, alpha: 1, leaving: false });
  return out;
};

/** How far a layout's parts have drifted at t, for a part at `depth` (the words drift least, and stay inside). */
export const driftAt = (l: Layout, t: number, depth: number, S: number) => {
  const held = clamp((t - l.from) / 6, 0, 1);
  const d = depth <= 0.2 ? l.textRoom * held : 0.025 * S * depth * 6 * held;
  return { x: l.drift.x * d, y: l.drift.y * d };
};

/** A word's pose at t: how far it still has to rise, its scale round its own centre, how strongly it shows; null before it arrives. */
export const wordPose = (l: Layout, w: Placed, t: number): { dy: number; scale: number; alpha: number } | null => {
  if (t < w.arrive) return null;
  const time = Math.max(MIN_IN, Math.min(WORD_IN, (l.to - l.from) / 3));
  const k = clamp((t - w.arrive) / time);
  const e = easeOut(k);
  return { dy: w.hero ? 0 : w.slide * (1 - e), scale: w.hero ? lerp(0.86, 1, e) : 1, alpha: Math.min(1, 0.3 + k) };
};

/** The giant key word at t: how big it shows round its centre and how strongly; null before the key word arrives. It lands hard, at full strength. */
export const giantPose = (l: Layout, t: number): { scale: number; alpha: number } | null => {
  if (!l.giant || t < l.giant.at) return null;
  const k = clamp((t - l.giant.at) / WORD_IN);
  return { scale: lerp(1.06, 1, easeOut(k)), alpha: Math.min(1, 0.5 + k) };
};
/** The giant word drifts at this depth (a little, so it stays wall to wall). */
export const GIANT_DEPTH = 0.4;

/** How far a block has slid in at t (0 to 1): it comes with its first word; one that is there as its layout comes in by a pass is in already. */
export const blockIn = (l: Layout, b: Block, t: number): number => {
  if (t < b.at) return 0;
  return l.handover !== 'cut' && b.at <= l.from + 1e-6 ? 1 : easeOut(clamp((t - b.at) / PIECE_IN));
};

/**
 * A piece's print of the picture: the inner box inside its thin paper border (piece pixels), and the frame-sized fill of
 * the artwork in it (`artworkFill`: the plate and, when there is one, the cut-out subject over it, in the same box with
 * the cover's fit), the picture zoomed by the piece's zoom with its point (cx, cy) at the box's middle, kept inside the
 * picture's edges; no fill with no artwork. A still copy of the picture: it does not follow the cover's motion.
 */
export const printOf = (p: Piece, artwork: Artwork | undefined, frame: { width: number; height: number }, S: number) => {
  const border = Math.max(2, 0.006 * S);
  const iw = Math.max(1, p.w - 2 * border);
  const ih = Math.max(1, p.h - 2 * border);
  const W = frame.width * p.zoom;
  const H = frame.height * p.zoom;
  const ox = Math.max(0, Math.min(W - iw, p.cx * W - iw / 2));
  const oy = Math.max(0, Math.min(H - ih, p.cy * H - ih / 2));
  return { border, iw, ih, fill: artwork ? artworkFill(artwork, { width: W, height: H }, { x: ox, y: oy }) : null };
};

/** When a block or piece of a layout that came in by a cut has slid in: 0 to 1. */
export const partIn = (l: Layout, t: number): number => (l.handover === 'cut' ? easeOut(clamp((t - l.from) / PIECE_IN)) : 1);

/** A point of a layout through its stage. */
const through = (s: Stage, x: number, y: number) => ({ x: s.cx + (x - s.cx) * s.scale + s.dx, y: s.cy + (y - s.cy) * s.scale + s.dy });

/**
 * What the style draws at song time t, in frame pixels: a box a word that has arrived, of every layout that shows
 * (its stage, drift and arrival applied); [] when nothing shows. The echo and the columns are decoration: no boxes.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  stagesAt(p, t).flatMap(s => {
    if (s.alpha <= 0) return [];
    const d = driftAt(s.layout, t, 0.15, p.S);
    return s.layout.words.flatMap(w => {
      const pose = wordPose(s.layout, w, t);
      if (!pose) return [];
      const cx = w.x + w.w / 2 + d.x;
      const cy = w.y + w.size / 2 + pose.dy + d.y;
      const a = through(s, cx - (w.w / 2) * pose.scale, cy - (w.size / 2) * pose.scale);
      return [{ x: a.x, y: a.y, w: w.w * pose.scale * s.scale, h: w.size * pose.scale * s.scale, text: w.text }];
    });
  });
