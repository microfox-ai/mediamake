// chrome-title's plan: which words share a screen, where they rest, when each screen arrives, when light sweeps across
// it, whether it turns, and how it leaves. Worked out once from the lines; pure, with no JSX, so it is tested in node with
// a stand-in measure. index.tsx only draws `posesAt` for the current frame, in the material `materialOf` gives.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, FACE_FONTS, FACES, GLINTS, MATERIALS, type Options } from './options.ts';

/** A screen arrives this long before its first word is sung, s. */
export const LEAD = 0.04;
/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A screen never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a screen stands whole (every word at full strength, sharp, at rest), s. */
export const WHOLE = 0.25;
/** The most words a screen takes, whatever the singing. */
export const MOST_WORDS = 4;
/** The longest entrance (a settle from slightly large, out of a blur that clears), s; fast singing shortens it to 2 frames. */
export const ENTER = 0.14;
/** How big a screen starts its entrance (it settles to 1), kept inside the region. */
export const PEAK = 1.07;
/** The entrance's blur at its start, in sizes. */
export const BLUR_IN = 0.035;
/** A screen leaving on its own fades and blurs out over this long, s. */
export const OUT_ALONE = 0.3;
/** At a handover the old screen fades out over at most this long, ending as the next one starts to fade in, s. */
export const OUT_HAND = 0.1;
/** The exit's blur at its end, in sizes. */
export const BLUR_OUT = 0.06;
/** The slow push that stands in for the camera: the screen grows this much a second while it rests, at most PUSH_MAX. */
export const PUSH = 0.01;
export const PUSH_MAX = 0.018;
/** How long the light band takes to cross a screen, s, by glint. */
export const SWEEP: Record<Options['glint'], number> = { default: 0.45, slow: 0.8, off: 0 };
/** Sweeps of one screen start at least this far apart, s. */
export const SWEEP_GAP = 1;
/** With no beats, a held screen's next sweep comes this long after its last, s. */
export const SWEEP_EVERY = 1.5;
/** The band's brightest, 0 to 1 (the letters' dark rim is never covered, so their edges still read). */
export const BAND_PEAK = 0.85;
/**
 * The band as drawn across the letters: a white core with a darker edge before and after it (the material's dark edge
 * colour), so it reads on the pale sky band as well as on the dark ground band. Its width, in sizes, and each part's
 * place across it (0 to 1) and strength.
 */
export const BAND = { width: 0.95, stops: [[0, 'edge', 0], [0.18, 'edge', 0.6], [0.36, 'core', 0.45], [0.5, 'core', BAND_PEAK], [0.64, 'core', 0.45], [0.82, 'edge', 0.6], [1, 'edge', 0]] as [number, 'edge' | 'core', number][] };
/** The least contrast between the band's core and its dark edges, over any part of the face (WCAG). */
export const BAND_CONTRAST = 3;
/** A turn (front, edge-on, front) takes this long, s; it starts this long after the reading time and leaves the screen whole at least TURN_REST after it. */
export const TURN = 0.75;
export const TURN_AFTER = 0.2;
export const TURN_REST = 0.3;
/** At most this many light events (arriving, a sweep, a turn, leaving) of a screen start in any second. */
export const CHANGES = 3;
/** At most this many key-colour arrivals in any second. */
export const KEY_ARRIVALS = 3;
/** Nothing is left this long after its line (or its last word) ends, s. */
const CLEAR = 1.9;
/** A screen holds until the next one when that comes within this long of its reading time's end, s. */
const BRIDGE = 0.35;
/** The longest a screen holds its last word's sung length past being whole, s. */
const SUSTAIN = 1;
/** A line's last screen, with a gap after it, stays at least this long whole, s. */
const LINE_TAIL = 0.8;
/** Another part's unit may start this early: a part's last screen is gone this long (plus a frame) before that line, s. */
export const MARGIN = 0.2;
/** No word is drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** Consecutive lines' sizes differ by at most this ratio. */
export const STEP = 1.25;
/** A hero (marked) word's size against its screen's other words. */
export const HERO_SCALE = 1.2;
/** The script line's size against the chrome word's. */
export const SCRIPT_SCALE = 0.5;
/** Rows sit this many times the size apart. */
const PITCH = 1.08;
/** The room between words of a row, in sizes. */
const GAP = 0.3;
/** The bevel round a word, in sizes: the dark rim, the light and dark edges, and the extrusion down and right. */
export const BEVEL = { rim: 0.045, edge: 0.014, depth: 0.07, layers: 4 };
/** The room the bevel takes beyond a word's text box, in sizes, on each side (left/top, right/bottom). */
const SPARE = { lead: BEVEL.rim + BEVEL.edge, tail: BEVEL.rim + BEVEL.depth };
/** The style's own key colour, when the video gives none. */
export const OWN_KEY = '#ff3d9a';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number, power = 3) => 1 - (1 - clamp(k)) ** power;
const easeInOut = (k: number) => (1 - Math.cos(Math.PI * clamp(k))) / 2;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const isColour = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    material: pick(MATERIALS, o.material, d.material),
    face: pick(FACES, o.face, d.face),
    size: within(o.size, 16, 600, d.size),
    glint: pick(GLINTS, o.glint, d.glint),
    turn: o.turn,
    script: o.script,
    hold: within(o.hold, 0, 5, d.hold),
    colour: { key: o.colour.key.trim() && isColour(o.colour.key) ? o.colour.key.trim() : '' },
  };
};

// ---------------------------------------------------------------- the materials

/** A gradient stop: where (0 top to 1 bottom of the letters) and its colour. */
export type Stop = [number, string];
/**
 * A material: the face's banded gradient (a sky band, a hard horizon, a ground band), the colour its horizon line takes
 * when it is not a key word's, the bevel's colours (the dark rim round the letters, the light top-left edge, the dark
 * bottom-right edge, the extrusion from near to far), and its grain (stone and ice: specks and cracks, the same every frame).
 */
export type Material = {
  sky: Stop[];
  horizon: string;
  ground: Stop[];
  rim: string;
  light: string;
  dark: string;
  extrusion: [string, string];
  grain: null | { specks: number; cracks: number; dark: string; light: string; opacity: number };
  sparkle: boolean;
};
export const MATERIAL: Record<Options['material'], Material> = {
  chrome: {
    sky: [[0, '#0e2f7a'], [0.2, '#3f8fe0'], [0.4, '#cfeaff'], [0.5, '#ffffff']],
    horizon: '#2a1406',
    ground: [[0.53, '#2a1406'], [0.62, '#5a2d10'], [0.8, '#d98a4a'], [0.93, '#ffe0b8'], [1, '#fff6ea']],
    rim: '#0b0614',
    light: '#ffffff',
    dark: '#1b0f2e',
    extrusion: ['#4a3a6e', '#0d0818'],
    grain: null,
    sparkle: true,
  },
  gold: {
    sky: [[0, '#8a560e'], [0.2, '#e0a63a'], [0.42, '#fff3b8'], [0.5, '#fffbe0']],
    horizon: '#5a3205',
    ground: [[0.53, '#5a3205'], [0.7, '#a8651a'], [0.88, '#f2c25a'], [1, '#fff0b0']],
    rim: '#1a0d02',
    light: '#fff6d0',
    dark: '#2e1a03',
    extrusion: ['#7a4a0c', '#1e1002'],
    grain: null,
    sparkle: true,
  },
  stone: {
    sky: [[0, '#ece6d8'], [0.45, '#cdc3b0'], [0.5, '#d8cfbd']],
    horizon: '#b3a892',
    ground: [[0.53, '#b8ad98'], [0.8, '#9c917e'], [1, '#8c816f']],
    rim: '#0d0b09',
    light: '#faf5ea',
    dark: '#2b2620',
    extrusion: ['#6e665a', '#2a251f'],
    grain: { specks: 60, cracks: 4, dark: '#3e372e', light: '#fffaf0', opacity: 0.7 },
    sparkle: false,
  },
  ice: {
    sky: [[0, '#e9f8ff'], [0.3, '#9fd6f2'], [0.46, '#f4fcff'], [0.5, '#ffffff']],
    horizon: '#1f5f8c',
    ground: [[0.53, '#1f5f8c'], [0.75, '#5aa6d6'], [1, '#d4f1ff']],
    rim: '#06141f',
    light: '#ffffff',
    dark: '#0b2a40',
    extrusion: ['#2a6f9c', '#071c2b'],
    grain: { specks: 12, cracks: 5, dark: '#0f3a57', light: '#ffffff', opacity: 0.6 },
    sparkle: true,
  },
};

/** A colour's red, green and blue (0 to 1), or null when it isn't a hex colour. */
const rgbOf = (s: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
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

/** The key colour drawn: the option's, else the video's hero colour, else the style's own pink. */
export const keyOf = (o: Options, colours?: { hero?: string }) => o.colour.key || colours?.hero || OWN_KEY;

/** The face's gradient stops for a word: a key word's horizon is a line of the key colour. */
export const faceStops = (m: Material, key: string | null): Stop[] => {
  const top = m.sky[m.sky.length - 1][0];
  const bottom = m.ground[0][0];
  // a key word's horizon is a broader line of the key colour, so it shows at a glance
  if (key) return [...m.sky.filter(([at]) => at < top - 0.015), [top - 0.015, m.sky[m.sky.length - 1][1]], [top - 0.015, key], [bottom + 0.015, key], ...m.ground.filter(([at]) => at > bottom + 0.015)];
  return [...m.sky, [top, m.horizon], [bottom, m.horizon], ...m.ground];
};

// ---------------------------------------------------------------- words

/** Letters and digits only, lower case. */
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
  let out: boolean[];
  if (marked.length === words.length) out = marked;
  else {
    const set = new Set<string>();
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (bare(w)) set.add(bare(w));
    out = words.map(w => set.has(bare(w)));
  }
  return out.every(Boolean) ? none : out;
};

/** A sung word of the stream: `key` marked in the lyric (bigger, and it may take the key colour). */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean; key: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const words = timed[li];
    const marks = marksOf(line, words.map(w => w.text));
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    let pushed = 0;
    words.forEach((w, k) => {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false, key: marks[k] });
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

/** How long a screen's entrance takes when `room` seconds pass from its start to the next: at most a third of the room and short enough to leave it 0.25 s whole; at least 2 frames. */
export const enterOf = (room: number, frame: number) => clamp(Math.min(ENTER, room / 3, room - aimOf(frame)), 2 * frame, ENTER);

/**
 * The screens: runs of words shown together. A word stands alone when, from its arrival to the next screen's, there is
 * room for an entrance of 2 frames and 0.25 s whole; otherwise it joins the words beside it until the screen has that
 * room. Of the ways to cut the song that meet this, it takes the one that leaves the most words alone, then the one whose
 * shared screens are smallest; it crosses a line break only where a screen would otherwise not stand whole 0.25 s. A
 * screen never takes a word sung 0.5 s or more after the word before it, a word it would draw more than 0.4 s before it
 * is sung, nor a fifth word; where no cut gives a screen its 0.25 s, the whole time gives way.
 */
export const unitsOf = (S: Sung[], frame = 1 / 30): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const room = next - startOf(i);
    const whole = room - enterOf(room, frame);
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
/** A piece of a word as laid out at rest: its text box (top left, width, font size). `script` pieces are the small script line. */
export type Piece = { text: string; x: number; y: number; w: number; size: number; script: boolean };
export type UnitWord = { text: string; sung: number; key: boolean; script: boolean; pieces: Piece[] };
/** A stone or ice grain, in a square tile `tile` px wide repeated over the letters: specks (x, y, r, dark) and cracks. */
export type Grain = { tile: number; specks: [number, number, number, boolean][]; cracks: Pt[][] };
export type Unit = {
  id: string;
  lineIds: string[];
  /** It starts to arrive, it is whole, its exit starts, it is gone. */
  start: number;
  whole: number;
  exit: number;
  gone: number;
  /** A fade at a handover (or a cut where there is no room), or a slower fade and blur on its own. */
  leave: 'hand' | 'alone' | 'cut';
  words: UnitWord[];
  /** The chrome words' size, px, and the box round all its words at rest. */
  size: number;
  block: Box;
  /** How big it starts its entrance (kept inside the region). */
  peak: number;
  /** Whether its marked words show the key colour (at most 3 arrivals a second). */
  keyColour: boolean;
  /** Each light sweep: when it starts and how long it takes to cross the whole screen, s. */
  sweeps: { at: number; len: number }[];
  /** Its turn, when it has one: from, to (s). */
  turn: { from: number; to: number } | null;
  grain: Grain | null;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string; scale: number; script: boolean };
type Laid = { rows: Tok[][]; width: number; height: number };
type Measures = { face: Measure; script: Measure };

const tokW = (t: Tok, size: number, m: Measures) => (t.script ? m.script : m.face)(t.text, size * t.scale);
/** A row's width with the room its bevel takes (chrome rows only). */
const rowWidth = (row: Tok[], size: number, m: Measures) => {
  const scale = Math.max(...row.map(t => t.scale));
  const bevel = row.some(t => !t.script) ? (SPARE.lead + SPARE.tail) * size * scale : 0.1 * size * scale;
  return row.reduce((s, t) => s + tokW(t, size, m), 0) + size * scale * GAP * (row.length - 1) + bevel;
};
const rowHeight = (row: Tok[], size: number) => Math.max(...row.map(t => t.scale)) * size;
const shapeOf = (rows: Tok[][], size: number, m: Measures): Laid => {
  const bevel = rows.some(r => r.some(t => !t.script)) ? (SPARE.lead + SPARE.tail) * size : 0;
  return {
    rows,
    width: Math.max(...rows.map(r => rowWidth(r, size, m))),
    height: rows.reduce((s, r) => s + rowHeight(r, size), 0) + (rows.length - 1) * size * (PITCH - 1) + bevel,
  };
};

/** The chrome words in 1 to 3 stacked rows, whichever fits `room` biggest at `size` (fewer rows unless more are plainly bigger). */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, m: Measures): { laid: Laid; fit: number } => {
  let best: { laid: Laid; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, m);
    const fit = Math.min(room.w / Math.max(1e-6, laid.width), room.h / Math.max(1e-6, laid.height));
    if (!best || Math.min(1, fit) > Math.min(1, best.fit) * (rows.length > best.laid.rows.length ? 1.12 : 1)) best = { laid, fit };
  };
  consider([toks]);
  const n = toks.length;
  for (let a = 1; a < n; a++) consider([toks.slice(0, a), toks.slice(a)]);
  if (n >= 3) for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) consider([toks.slice(0, a), toks.slice(a, b), toks.slice(b)]);
  return best!;
};

/** Long words broken into pieces of whole letters that fit `width` at `size`, each piece its own token. */
const breakLong = (toks: Tok[], size: number, width: number, m: Measures): Tok[] =>
  toks.flatMap(t => {
    if (tokW(t, size, m) <= width) return [t];
    const out: Tok[] = [];
    let chunk = '';
    for (const c of clusters(t.text)) {
      if (chunk && tokW({ ...t, text: chunk + c }, size, m) > width) {
        out.push({ ...t, text: chunk });
        chunk = '';
      }
      chunk += c;
    }
    if (chunk) out.push({ ...t, text: chunk });
    return out;
  });

/** Script words in rows no wider than `width`. */
const wrapScript = (toks: Tok[], size: number, width: number, m: Measures): Tok[][] => {
  const rows: Tok[][] = [];
  for (const t of toks) {
    const last = rows[rows.length - 1];
    if (last && rowWidth([...last, t], size, m) <= width) last.push(t);
    else rows.push([t]);
  }
  return rows;
};

/** A stone or ice grain from a seed: specks and a few cracks in a tile. */
const grainOf = (mat: Material, size: number, seed: number): Grain | null => {
  if (!mat.grain) return null;
  const r = rng(seed);
  const tile = Math.max(8, 0.9 * size);
  const specks: Grain['specks'] = Array.from({ length: mat.grain.specks }, () => [r() * tile, r() * tile, size * (0.005 + 0.016 * r()), r() < 0.6]);
  const cracks: Pt[][] = Array.from({ length: mat.grain.cracks }, () => {
    const pts: Pt[] = [{ x: r() * tile, y: r() * tile }];
    const a = r() * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const last = pts[pts.length - 1];
      const turn = a + (r() - 0.5) * 1.4;
      pts.push({ x: last.x + Math.cos(turn) * tile * 0.12, y: last.y + Math.sin(turn) * tile * 0.12 });
    }
    return pts;
  });
  return { tile, specks, cracks };
};

// ---------------------------------------------------------------- the plan

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.max(3, Math.min(region.width, region.height) * 0.04);

/** A tidy sorted list of times with at most `n` in any one second, `t` added when it fits. */
const fitsCap = (times: number[], t: number, n: number) => {
  const all = [...times, t].sort((a, b) => a - b);
  for (let a = 0, b = 0; a < all.length; a++) {
    while (b < all.length && all[b] < all[a] + 1 - 1e-9) b++;
    if (b - a > n) return false;
  }
  return true;
};

/**
 * The style's plan. Words are joined into short screens only where they come too fast to be read one by one
 * (`unitsOf`). Every screen is drawn centred in the region, in 1 to 3 stacked rows, one size for each line (fitting its
 * longest screen, never under the floor, at most 1.25 times its neighbour line's); a marked word is 1.2 times bigger.
 * With `script` on, a screen of two words or more shows its key word (its marked word, else its longest) in the metal and
 * the others as a small script line above it (the words before) and below it (the words after). A screen arrives just
 * before its first word is sung: it settles from slightly large out of a blur within 0.14 s (2 frames on fast singing),
 * then rests, growing 1 % a second (1.8 % at most). A light band (a white core between darker edges) sweeps across
 * it with its entrance, crossing the whole screen before it leaves, and again on later beats (at most one a second, 3 light
 * events a second). A screen held well past its reading time turns once about its upright
 * axis. At a handover it fades out within 0.1 s, ending as the next starts to fade in (a cut where there is no room);
 * with a gap after it, it stays for its reading time, then fades and blurs out. Before another part's line (in
 * manifest.lyrics) it is gone 0.2 s and a frame early. A line with no text is left out; word times are not needed.
 *
 * `extra.script` measures the script face (else the face's measure is used); `extra.cut` (for tests) plans the given units.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, extra: { script?: Measure; cut?: [number, number][] } = {}): StylePlan => {
  const o = trusted(options);
  const mat = MATERIAL[o.material];
  const face = FACE_FONTS[o.face];
  const m: Measures = { face: measure, script: extra.script ?? measure };
  const frame = 1 / fps;
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = extra.cut ?? unitsOf(S, frame);
  const startOf = (i: number) => Math.max(0, S[i].start - LEAD);
  const aim = aimOf(frame);
  const sweepLen = SWEEP[o.glint];
  const beats = ((manifest.beats?.list ?? []) as unknown[]).map(b => (typeof b === 'number' ? b : (b as { t?: number; time?: number })?.t ?? (b as { time?: number })?.time)).filter((b): b is number => Number.isFinite(b));

  // the next line of any part after a line (manifest.lyrics): when it is another part's, a screen is gone before it
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine) => {
    const next = all.find(l => l.start > line.start + 1e-6 && l.id !== line.id);
    return next && !own.has(next.id) ? next.start - MARGIN - frame : Infinity;
  };

  // 1. when each screen arrives, is whole, and goes
  const read = (n: number) => 0.3 + 0.12 * n;
  const units: Unit[] = [];
  ranges.forEach(([i, j], u) => {
    const start = startOf(i);
    const next = ranges[u + 1] ? startOf(ranges[u + 1][0]) : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const limit = Math.min(next, stop);
    const enter = Math.min(enterOf(limit - start, frame), limit - start);
    const whole = start + enter;
    const n = j - i + 1;
    const nextInLine = ranges[u + 1] && S[ranges[u + 1][0]].line === S[j].line ? next : 0;
    const lineEnd = S[j].last && Number.isFinite(S[j].line.end) ? S[j].line.end : 0;
    const natural = Math.max(whole + read(n), Math.min(S[j].end, whole + SUSTAIN), S[j].last ? whole + LINE_TAIL : 0, nextInLine, lineEnd) + o.hold;
    let exit: number;
    let gone: number;
    let leave: Unit['leave'];
    if (next < Infinity && next <= natural + BRIDGE && next <= stop) {
      // a handover: a quick fade out ending as the next screen starts; the fade gives way first
      gone = next;
      const out = clamp(next - whole - aim, 0, OUT_HAND);
      leave = out >= 2 * frame ? 'hand' : 'cut';
      exit = leave === 'cut' ? next : next - out;
    } else {
      // on its own: its reading time, then a fade and blur; before a bound the exit gives way first, then the hold
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, OUT_ALONE);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      gone = Math.max(exit, Math.min(exit + outLen, songEnd));
      leave = gone - exit < 2 * frame ? 'cut' : 'alone';
      if (leave === 'cut') gone = exit;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole,
      exit,
      gone,
      leave,
      words: S.slice(i, j + 1).map(w => ({ text: w.text, sung: w.start, key: w.key, script: false, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      peak: 1,
      keyColour: false,
      sweeps: [],
      turn: null,
      grain: null,
    });
  });

  // 2. which words are drawn in the metal: all of them, or with `script` only the key word of a screen of two or more
  for (const unit of units) {
    if (!o.script || unit.words.length < 2) continue;
    let hero = unit.words.findIndex(w => w.key);
    if (hero < 0) unit.words.forEach((w, k) => (hero < 0 || [...bare(w.text)].length > [...bare(unit.words[hero].text)].length ? (hero = k) : 0));
    unit.words.forEach((w, k) => (w.script = k !== hero));
  }
  const caseOf = (w: UnitWord) => (w.script || !face.caps ? w.text : w.text.toLocaleUpperCase());
  const chromeToks = (unit: Unit): Tok[] =>
    unit.words.flatMap((w, word) => (w.script ? [] : [{ word, text: caseOf(w), scale: w.key && unit.words.length > 1 && !o.script ? HERO_SCALE : 1, script: false }]));
  const scriptToks = (unit: Unit, before: boolean): Tok[] => {
    const hero = unit.words.findIndex(w => !w.script);
    return unit.words.flatMap((w, word) => (w.script && (word < hero) === before ? [{ word, text: caseOf(w), scale: SCRIPT_SCALE, script: true }] : []));
  };

  // 3. one size a line: the biggest that fits its longest screen, not over the base, never under the floor
  const room = { w: box.w, h: box.h };
  const scriptRoom = (unit: Unit) => (unit.words.some(w => w.script) ? 1 + 2 * SCRIPT_SCALE * PITCH : 1);
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fits = units.filter(un => lineOf(un) === id).map(un => arrange(chromeToks(un), base, { w: room.w, h: room.h / scriptRoom(un) }, m).fit);
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fits)));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 4. where each screen's words rest: centred, the chrome rows stacked, the script rows above and below
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  for (const unit of units) {
    let size = sizes.get(lineOf(unit))!;
    let toks = chromeToks(unit);
    const roomH = room.h / scriptRoom(unit);
    let { laid, fit } = arrange(toks, size, { w: room.w, h: roomH }, m);
    if (fit < 1 - 1e-9) {
      toks = breakLong(toks, size, room.w - (SPARE.lead + SPARE.tail) * size * HERO_SCALE, m);
      ({ laid, fit } = arrange(toks, size, { w: room.w, h: roomH }, m));
      if (toks.length > 3) {
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowWidth([...last, t], size, m) <= room.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, m);
        fit = Math.min(room.w / laid.width, roomH / laid.height);
      }
      if (fit < 1) {
        size *= fit;
        laid = shapeOf(laid.rows, size, m);
      }
    }
    // the script rows, at a size never under the floor (smaller chrome first, when they would not fit)
    let sSize = Math.max(floor / SCRIPT_SCALE, size);
    let above = wrapScript(scriptToks(unit, true), sSize, room.w, m);
    let below = wrapScript(scriptToks(unit, false), sSize, room.w, m);
    const heightOf = () =>
      laid.height + [...above, ...below].reduce((s, r) => s + rowHeight(r, sSize) + sSize * (PITCH - 1) * SCRIPT_SCALE + 0.12 * size, 0);
    for (let k = 0; k < 30 && (above.length || below.length) && heightOf() > room.h; k++) {
      size *= 0.92;
      sSize = Math.max(floor / SCRIPT_SCALE, size);
      laid = shapeOf(laid.rows, size, m);
      above = wrapScript(scriptToks(unit, true), sSize, room.w, m);
      below = wrapScript(scriptToks(unit, false), sSize, room.w, m);
    }
    unit.size = size;
    const total = heightOf();
    let y = clamp(cy - total / 2, box.y, Math.max(box.y, box.y + box.h - total));
    const pieces: Piece[][] = unit.words.map(() => []);
    const place = (row: Tok[], at: number) => {
      const s = row[0].script ? sSize : size;
      const rh = rowHeight(row, s);
      const lead = row.some(t => !t.script) ? SPARE.lead * s * Math.max(...row.map(t => t.scale)) : 0;
      let x = cx - rowWidth(row, s, m) / 2 + lead;
      for (const t of row) {
        const fs = s * t.scale;
        const w = tokW(t, s, m);
        pieces[t.word].push({ text: t.text, x, y: at + rh - fs, w, size: fs, script: t.script });
        x += w + s * Math.max(...row.map(q => q.scale)) * GAP;
      }
      return rh;
    };
    for (const row of above) y += place(row, y) + sSize * (PITCH - 1) * SCRIPT_SCALE + 0.12 * size;
    y += SPARE.lead * size;
    for (const row of laid.rows) y += place(row, y) + size * (PITCH - 1);
    y += SPARE.tail * size - size * (PITCH - 1) + 0.12 * size;
    for (const row of below) y += place(row, y) + sSize * (PITCH - 1) * SCRIPT_SCALE + 0.12 * size;
    unit.words.forEach((w, k) => (w.pieces = pieces[k]));
    const flat = pieces.flat();
    const x0 = Math.min(...flat.map(p => p.x));
    const y0 = Math.min(...flat.map(p => p.y));
    const x1 = Math.max(...flat.map(p => p.x + p.w));
    const y1 = Math.max(...flat.map(p => p.y + p.size));
    unit.block = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    // how big it starts and how far it pushes: never so big that it or its bevel leaves the region
    const bcx = (x0 + x1) / 2;
    const bcy = (y0 + y1) / 2;
    const spare = SPARE.tail * size * HERO_SCALE + 1;
    const roomX = (2 * (Math.min(bcx - region.x, region.x + region.width - bcx) - spare)) / Math.max(1e-6, x1 - x0);
    const roomY = (2 * (Math.min(bcy - region.y, region.y + region.height - bcy) - spare)) / Math.max(1e-6, y1 - y0);
    unit.peak = Math.max(1, Math.min(PEAK, roomX, roomY));
  }

  // 5. the key colour is an emphasis, not a rhythm: at most 3 key-colour arrivals in any second
  const keyArrivals: number[] = [];
  for (const unit of units) {
    if (!unit.words.some(w => w.key && !w.script)) continue;
    if (fitsCap(keyArrivals, unit.start, KEY_ARRIVALS)) {
      unit.keyColour = true;
      keyArrivals.push(unit.start);
    }
  }

  // 6. the light: a sweep as it lands, then on later beats (or every 1.5 s), at most one a second; a turn on a screen held
  // well past its reading time; at most 3 light events of a screen in any second (arriving and leaving count)
  units.forEach((unit, k) => {
    const n = unit.words.length;
    const events = [unit.start, ...(unit.leave === 'cut' ? [] : [unit.exit])];
    if (o.turn) {
      const from = unit.whole + read(n) + TURN_AFTER;
      if (from + TURN + TURN_REST <= unit.exit && fitsCap(events, from, CHANGES)) {
        unit.turn = { from, to: from + TURN };
        events.push(from);
      }
    }
    if (sweepLen > 0) {
      // the first sweep comes with the entrance and has crossed the whole screen before its exit starts (on a short
      // screen it runs faster); it starts with the screen, so it is not a light event of its own
      unit.sweeps.push({ at: unit.start, len: Math.max(2 * frame, Math.min(sweepLen, unit.exit - unit.start - 1.05 * frame)) });
      // later sweeps on the beat (or every 1.5 s), at least a second apart, each over before the exit and clear of the turn
      const free = (t: number) => t + sweepLen <= unit.exit + 1e-9 && (!unit.turn || t + sweepLen <= unit.turn.from || t >= unit.turn.to);
      let last = unit.start;
      for (let guard = 0; guard < 200; guard++) {
        const t = beats.length ? beats.find(b => b >= last + SWEEP_GAP - 1e-9) : last + SWEEP_EVERY;
        if (t === undefined || t + sweepLen > unit.exit) break;
        if (unit.turn && t + sweepLen > unit.turn.from && t < unit.turn.to) {
          last = unit.turn.to + 0.05 - SWEEP_GAP;
          continue;
        }
        if (free(t) && fitsCap(events, t, CHANGES) && t >= unit.sweeps[unit.sweeps.length - 1].at + SWEEP_GAP - 1e-9) {
          unit.sweeps.push({ at: t, len: sweepLen });
          events.push(t);
        }
        last = t;
      }
    }
    unit.grain = grainOf(mat, unit.size, hash(`${unit.id}|${k}|${unit.words.map(w => w.text).join(' ')}`));
  });
  return { units, o, region, frame };
};

// ---------------------------------------------------------------- what is drawn at a moment

/**
 * A screen as it is drawn at a moment: its phase, strength, scale about its centre, its width under the turn (1 front,
 * near 0 edge-on, never below 0: it is never mirrored), its blur (px), how dim the turn leaves its light (1 = full), and
 * the light band when one is crossing it (k from 0 to 1 across the screen).
 */
export type UnitPose = { unit: Unit; phase: 'in' | 'rest' | 'out'; opacity: number; scale: number; scaleX: number; blur: number; shade: number; band: number | null };

/** A screen's pose at song time t (null when it is not drawn). */
export const unitPose = (p: StylePlan, u: Unit, t: number): UnitPose | null => {
  if (t < u.start || t >= u.gone || u.gone <= u.start) return null;
  const { frame } = p;
  const push = 1 + Math.min(PUSH_MAX, PUSH * Math.max(0, t - u.whole));
  const sweep = u.sweeps.find(s => t >= s.at && t < s.at + s.len);
  const band = sweep === undefined ? null : (t - sweep.at) / sweep.len;
  if (t < u.whole) {
    // read at the frame's end, so the first frame already shows the words
    const e = easeOut(clamp((t - u.start + frame) / (u.whole - u.start + frame)));
    return { unit: u, phase: 'in', opacity: lerp(0.35, 1, e), scale: lerp(u.peak, 1, e), scaleX: 1, blur: BLUR_IN * u.size * (1 - e), shade: 1, band };
  }
  let scaleX = 1;
  let shade = 1;
  if (u.turn && t >= u.turn.from && t < u.turn.to) {
    // front, edge-on, front: the width follows the cosine of the turn, folded so the back is never shown
    const th = Math.PI * easeInOut((t - u.turn.from) / (u.turn.to - u.turn.from));
    scaleX = Math.max(0.02, Math.abs(Math.cos(th)));
    shade = 0.6 + 0.4 * scaleX;
  }
  if (t < u.exit || u.leave === 'cut') return { unit: u, phase: 'rest', opacity: 1, scale: push, scaleX, blur: 0, shade, band };
  const q = clamp((t - u.exit) / Math.max(frame, u.gone - u.exit));
  const opacity = 1 - easeOut(q, 2);
  return opacity > 1e-3 ? { unit: u, phase: 'out', opacity, scale: push, scaleX, blur: BLUR_OUT * u.size * q, shade, band } : null;
};

/** Every screen drawn at song time t (at a handover the old screen is gone on the frame the new one starts). */
export const posesAt = (p: StylePlan, t: number): UnitPose[] => p.units.flatMap(u => unitPose(p, u, t) ?? []);

/** A point of a screen at rest, where it is drawn under the pose (scaled about its centre, narrowed by the turn). */
export const placed = (pose: UnitPose, pt: Pt): Pt => {
  const b = pose.unit.block;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { x: cx + (pt.x - cx) * pose.scale * pose.scaleX, y: cy + (pt.y - cy) * pose.scale };
};

/** A piece of text drawn at a moment, in frame px (the pose applied). */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; h: number; opacity: number; key: boolean; script: boolean; size: number };

/** Every piece of every word drawn at song time t. */
export const piecesAt = (p: StylePlan, t: number): Drawn[] =>
  posesAt(p, t).flatMap(pose => {
    const u = pose.unit;
    return u.words.flatMap((w, k) =>
      w.pieces.map(pc => {
        const a = placed(pose, { x: pc.x, y: pc.y });
        return { unit: u.id, word: k, text: pc.text, x: a.x, y: a.y, w: pc.w * pose.scale * pose.scaleX, h: pc.size * pose.scale, opacity: pose.opacity, key: w.key && !w.script && u.keyColour, script: pc.script, size: pc.size };
      }),
    );
  });

/** What the style draws at song time t, in frame pixels: one box a piece of a word that shows, its pose applied; [] when nothing shows. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => piecesAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));

/** Where the band's core is at k (0 to 1 of its sweep), frame px at rest: from wholly before the screen to wholly past it. */
export const bandCentre = (u: Unit, k: number) => u.block.x - (BAND.width * u.size) / 2 + k * (u.block.w + BAND.width * u.size);

/** A colour laid over another at a strength, as the band is drawn (6-digit hex; anything else gives the base). */
export const over = (base: string, top: string, alpha: number): string => {
  const a = rgbOf(base);
  const b = rgbOf(top);
  if (!a || !b) return base;
  return `#${a.map((v, i) => Math.round((v + (b[i] - v) * alpha) * 255).toString(16).padStart(2, '0')).join('')}`;
};

/** The material a plan draws in. */
export const materialOf = (p: StylePlan): Material => MATERIAL[p.o.material];
