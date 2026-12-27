// fire-streak's plan: which words share a screen, where they rest, when each screen arrives and goes, and the fire round
// it at any moment (the flames' height and flicker, their tongues, sparks and ember glow, the streaks' and the shadow's
// copies, the burn's ragged edge). Worked out from the lines once; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx only draws what `posesAt`, `flameAt`, `tonguesAt`, `sparksAt`, `emberAt`, `heatAt`,
// `copiesAt`, `burnAt` and `smoulderAt` give for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { COLOURS, DEFAULTS, EFFECTS, type Options } from './options.ts';

/** A word is never drawn more than this long before it is sung, s. */
export const EARLY = 0.4;
/** A screen never takes a word sung this long or more after the word before it, s. */
export const APART = 0.5;
/** The least time a screen stands whole (every word at full strength, sharp, at rest, the burn's edge off it), s. */
export const WHOLE = 0.25;
/**
 * The least time from a screen's arrival to the next screen's, s: a screen arriving is a brightness change of the words
 * as a whole, and no more than 3 may come in any one second, at any frame rate.
 */
export const APIECE = 1 / 3;
/** The most words a screen takes, whatever the singing: two or three where words come fast. */
export const MOST_WORDS = 3;
/**
 * How early a screen arrives before its first word is sung, and its longest entrance, s: a burn-in takes longer, short
 * enough that the word is whole within 0.2 s of being sung less a frame; the others cut in with a quick fade.
 */
export const ARRIVE: Record<Options['effect'], { lead: number; enter: number }> = {
  flame: { lead: 0.04, enter: 0.1 },
  burn: { lead: 0.04, enter: 0.19 },
  streak: { lead: 0.04, enter: 0.1 },
  shadow: { lead: 0.04, enter: 0.1 },
};
/** A burn-in runs at most this long (it may start up to 0.2 s before the word, where the screen before keeps its 0.25 s whole); a burn in or away given less than MIN_BURN is a fade or a cut instead, s. */
export const BURN_IN = 0.3;
export const MIN_BURN = 0.2;
/** A screen with a burn-in denied by the cap fades in over at most this long, s. */
export const FADE_IN = 0.1;
/** How big a fading screen starts (it settles to 1), kept inside the region. */
export const PEAK = 1.03;
/** The flames, streaks or shadow grow to full over this long from the screen's start, s. */
export const GROW = 0.3;
/** A screen leaving on its own burns away over at most this long (or, when the cap says no, fades over at most FADE_OUT), s. */
export const BURN_OUT = 0.4;
export const FADE_OUT = 0.2;
/** The passing opaque graphic cap on the burn's edge: at most this many passes start in any second, covering at most this share of any 2 s. */
export const PASSES = 2;
export const COVER = 0.4;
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
/** Rows sit this many times the size apart (Anton's capitals are about 0.74 of the size tall; its line box is 1.5). */
const PITCH = 0.9;
/** The room between words of a row, in sizes. */
const GAP = 0.22;
/** The thin dark edge round the letters, in sizes (each side): enough to hold their shape on a bright picture, never a cartoon outline. */
export const RIM = 0.018;
/** The top of the capitals and the baseline under a piece's text box, in sizes (Anton). */
export const CAP_TOP = 0.13;
export const BASE = 0.87;

/** The flames: their height over the capitals, the copies stacked up, the shake, the noise's scale, the copies' outline and a soft blur, all in sizes; how fast the noise rises, sizes a second. */
export const FLAME = { height: 0.62, copies: 11, shake: 0.3, noise: [1.5, 0.6] as [number, number], rise: 1.5, stroke: 0.05, soften: 0.016 };
/** The share of the flames' height the bed of fire along the letters' tops takes (the stacked copies); the tongues stand the rest of the way up. */
export const BED = 0.45;
/**
 * The tongues of flame: one about every `every` sizes along a word's top edge. Each is born at the letters' top (sunk
 * `sink` sizes into them), grows to its height over `hold` of its life while it sways, then breaks off: its foot closes,
 * it rises and shrinks to nothing. Widths in sizes, heights as a share of the flames' height, lives in seconds.
 */
export const TONGUE = { every: 0.3, width: [0.2, 0.36] as [number, number], height: [0.55, 1] as [number, number], life: [0.5, 0.95] as [number, number], sink: 0.1, sway: 0.14, hold: 0.62, most: 40 };
/** The sparks: a few a word, each rising from the letters' top to the flames' height while it drifts, shrinks and dies. Radii and drift in sizes, lives in seconds. */
export const SPARK = { every: 0.45, least: 5, most: 16, life: [0.8, 1.5] as [number, number], radius: [0.012, 0.026] as [number, number], drift: 0.14 };
/** The ember glow under a word on fire: how far it spreads past the word and how tall it is, in sizes, and its strength. */
export const EMBER = { spread: 0.3, height: 0.34, strength: 0.5 };
/** The heat round the letters: a tight dark halo that holds them on a bright picture and two warm glows, their radii in sizes; the glows' strength by effect (the burn has its smoulder). */
export const HEAT = { halo: 0.03, near: 0.07, far: 0.2, by: { flame: 1, burn: 0, streak: 0.6, shadow: 0.5 } as Record<Options['effect'], number> };
/** The flames' strength (their opacity) and how much it and their height flicker. */
export const FLICKER = { base: 0.9, swing: 0.07, height: 0.14 };
/**
 * The streaks: copies scaled out sideways from the word's centre, each this much wider than the last and, so the rays
 * taper, shorter: the farthest is `taper` less tall than the word (at most half its height once it can be seen); blurred
 * by `blur` sizes; each screen's copies reach only as far as the room it has (Unit.fan).
 */
export const STREAK = { copies: 24, step: 0.035, taper: 0.6, blur: 0.008, alpha: 0.36 };
/** A streak pulse lifts the streaks' length by `lift` and their strength by `glow`, rising over `rise` s and dying over `fall` s; pulses come on beats at least `gap` s apart, else every `every` s. */
export const PULSE = { lift: 0.22, glow: 0.18, rise: 0.06, fall: 0.2, gap: 0.5, every: 0.6 };
/** The long shadow: copies scaled out from a point `vanish` sizes above the word's top, each this much bigger than the last. */
export const SHADOW = { copies: 32, step: 0.028, vanish: 0.9, blur: 0.012, alpha: 0.3 };
/** The burn's edge: how ragged it is (its radius swings by up to `ragged` of itself), the points round it, its bands' widths in sizes (hot to deep), how fast it crawls, and the fringe round the letters its glow shows in, in sizes. */
export const BURN = { ragged: 0.16, points: 64, bands: [0.045, 0.09, 0.15] as [number, number, number], crawl: 1.2, fringe: 0.09, span: Math.SQRT2, finish: 0.95 };
/** In `streak` and `shadow` a screen's words take at most this share of the region's width (less its edges), so at least 22.5 % of the width is left each side for the fan, which at the default strength reaches up to 0.51 (streak, at a pulse's top) or 0.45 (shadow) of the words' width beyond them where the room allows. */
export const FAN_WIDTH = 0.55;
/** A copy fainter than this is not counted as seen (the fan's far copies fade to nothing before the region's edge). */
export const VISIBLE = 0.01;
/** The burn style's smoulder while a word holds: a soft hot glow round the letters, its width and blur in sizes, and its strength. */
export const SMOULDER = { width: 0.07, blur: 0.035, base: 0.8, swing: 0.1 };

/** A colour set: the word's face (its lightest tone, at the letters' feet) and its dark edge, and the fire from its hot core to its deep edge. */
export type Palette = { face: string; rim: string; core: string; mid: string; edge: string; deep: string };
export const PALETTES: Record<Options['colours'], Palette> = {
  fire: { face: '#fff4e2', rim: '#1d0700', core: '#fff27a', mid: '#ff8a1c', edge: '#d8260a', deep: '#5a0800' },
  blue: { face: '#f2f8ff', rim: '#020c1c', core: '#e6fbff', mid: '#3fb6ff', edge: '#2140ff', deep: '#0d0a5a' },
  white: { face: '#ffffff', rim: '#1a0a00', core: '#ffffff', mid: '#fff1b0', edge: '#ffb347', deep: '#a83a00' },
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number, power = 3) => 1 - (1 - clamp(k)) ** power;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    effect: pick(EFFECTS, o.effect, d.effect),
    colours: pick(COLOURS, o.colours, d.colours),
    strength: within(o.strength, 0.4, 1.8, d.strength),
    size: within(o.size, 16, 600, d.size),
    hold: within(o.hold, 0, 5, d.hold),
  };
};

// ---------------------------------------------------------------- colour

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
/** A colour between two hex colours. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return b;
  return `#${x.map((v, i) => Math.round((v + (y[i] - v) * clamp(k)) * 255).toString(16).padStart(2, '0')).join('')}`;
};
/** The fire's colour at k, from the hot core (0) through the middle and the edge to the deep red (1). */
export const fireAt = (pal: Palette, k: number): string => {
  const stops = [pal.core, pal.mid, pal.edge, pal.deep];
  const x = clamp(k) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
};

/**
 * The letters' own heat: a face that runs from the palette's light face at the letters' feet through the fire's core to
 * a hotter tone at their tops (each stop a share of a piece's text box, top to bottom). Every stop stays light, so the
 * word reads on a dark picture; the dark edge and the halo hold it on a bright one.
 */
export const faceStops = (pal: Palette): { at: number; colour: string }[] => [
  { at: 0.16, colour: mix(pal.core, pal.mid, 0.8) },
  { at: 0.5, colour: mix(pal.face, pal.core, 0.75) },
  { at: 0.84, colour: pal.face },
];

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

/** A sung word of the stream. */
export type Sung = { text: string; start: number; end: number; line: LyricLine; last: boolean };

/** The song's word stream: every line's words in order; a word sung at or after the next line's first word is left out. */
export const streamOf = (lines: LyricLine[]): Sung[] => {
  const shown = [...lines].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const timed = shown.map(timedWords);
  const out: Sung[] = [];
  shown.forEach((line, li) => {
    const cut = timed[li + 1]?.[0]?.start ?? Infinity;
    let pushed = 0;
    for (const w of timed[li]) {
      const prev = out[out.length - 1];
      if (w.start < cut && (!prev || w.start >= prev.start)) {
        out.push({ ...w, line, last: false });
        pushed++;
      }
    }
    if (pushed) out[out.length - 1].last = true;
  });
  return out;
};

// ---------------------------------------------------------------- screens (units)

/** 0.25 s rounded up to whole frames: a stretch of time t holds at least floor(t · fps) drawn frames. */
export const aimOf = (frame: number) => Math.ceil(WHOLE / frame - 1e-6) * frame;

/** How long a screen's entrance takes when `room` seconds pass from its start to the next: at most `most` and a third of the room, short enough to leave it 0.25 s whole; at least 2 frames. */
export const enterOf = (room: number, frame: number, most: number) => clamp(Math.min(most, room / 3, room - aimOf(frame)), 2 * frame, most);

/**
 * The screens: runs of words shown together. A word stands alone when, from its arrival to the next screen's, there is
 * room for its entrance and 0.25 s whole, and a third of a second at the least (3 screens a second at the most, at any
 * frame rate); otherwise it joins the words beside it until the screen has that room. Of the
 * ways to cut the song that meet this, it takes the one that leaves the most words alone, then the one whose shared
 * screens are smallest; it crosses a line break only where a screen would otherwise not stand whole 0.25 s. A screen never
 * takes a word sung 0.5 s or more after the word before it, a word it would draw more than 0.4 s before it is sung, nor
 * a fourth word; where no cut gives a screen its 0.25 s, the plan makes the next screen arrive later (inside the 0.2 s
 * lateness).
 */
export const unitsOf = (S: Sung[], frame = 1 / 30, arrive = ARRIVE.flame): [number, number][] => {
  const n = S.length;
  const startOf = (i: number) => Math.max(0, S[i].start - arrive.lead);
  const aim = aimOf(frame);
  const costOf = (i: number, j: number) => {
    const next = j + 1 < n ? startOf(j + 1) : Infinity;
    const room = next - startOf(i);
    const whole = room - enterOf(room, frame, arrive.enter);
    let breaks = 0;
    for (let k = i; k < j; k++) if (S[k].last) breaks++;
    const size = j - i + 1;
    return 1e5 * (Math.max(0, aim - whole) + Math.max(0, APIECE - room - 1e-9)) + (size > 1 ? size + 0.1 * (size - 1) : 0) + (size >= 3 ? 4 : 0) + 100 * breaks;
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
/** A piece of a word as laid out at rest: its text box (top left, width, font size). */
export type Piece = { text: string; x: number; y: number; w: number; size: number };
export type UnitWord = { text: string; sung: number; pieces: Piece[] };
export type Unit = {
  id: string;
  lineIds: string[];
  /** It starts to arrive, it is whole, its exit starts, it is gone. */
  start: number;
  whole: number;
  exit: number;
  gone: number;
  /** How it arrives: through a burn (the burn effect) or a quick fade and settle. */
  enter: 'burn' | 'fade';
  /** How it leaves: cut at a handover, burned away or (when the cap says no) faded on its own. */
  leave: 'cut' | 'burn' | 'fade';
  words: UnitWord[];
  /** Its words' size, px, the box round all its words at rest, and the box the fire reaches. */
  size: number;
  block: Box;
  reach: Box;
  /** How big it starts a fade-in (kept inside the region). */
  peak: number;
  /** The streaks' pulses (song s). */
  pulses: number[];
  /** The share of its full length the streaks' or the shadow's fan takes, so its farthest copy ends inside the region (0 to 1). */
  fan: number;
  /** A seed for its flicker, its noise and its burn's shape. */
  seed: number;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; frame: number };

// ---------------------------------------------------------------- layout

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as whole clusters (a Telugu syllable or an accented letter is never split). */
const clusters = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s]);

type Tok = { word: number; text: string };
const rowW = (row: Tok[], size: number, m: Measure) => row.reduce((s, t) => s + m(t.text, size), 0) + size * GAP * (row.length - 1) + 2 * RIM * size;
const shapeOf = (rows: Tok[][], size: number, m: Measure) => ({ rows, width: Math.max(...rows.map(r => rowW(r, size, m))), height: (rows.length - 1) * PITCH * size + size });

/** The words in one row or two, whichever fits `room` biggest at `size` (one unless two are plainly bigger). */
const arrange = (toks: Tok[], size: number, room: { w: number; h: number }, m: Measure) => {
  let best: { laid: ReturnType<typeof shapeOf>; fit: number } | null = null;
  const consider = (rows: Tok[][]) => {
    const laid = shapeOf(rows, size, m);
    const fit = Math.min(room.w / Math.max(1e-6, laid.width), room.h / Math.max(1e-6, laid.height));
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

/** The room the fire takes beyond the words, in sizes: above (flames), below (the shadow's fan, as a share of the block's height), at the sides. */
const roomOf = (o: Options) => ({
  above: o.effect === 'flame' ? FLAME.height * o.strength * (1 + FLICKER.height) : 0,
  below: o.effect === 'shadow' ? 0.7 * o.strength : 0,
});

// ---------------------------------------------------------------- the burn's cap

/**
 * Whether a pass [a, b] of the burn's edge fits the cap with the passes already taken. A pass is counted a frame longer
 * than planned and its start a frame either way, so the cap holds on the frames drawn, whatever their phase.
 */
const passFits = (passes: [number, number][], a: number, b: number, frame: number) => {
  const all = [...passes, [a, b + frame] as [number, number]].sort((x, y) => x[0] - y[0]);
  for (let i = 0; i < all.length; i++) if (all.filter(p => p[0] >= all[i][0] - 1e-9 && p[0] < all[i][0] + 1 + frame - 1e-9).length > PASSES) return false;
  // the share of any 2 s covered: the worst window starts at a pass's start or ends at a pass's end
  const covered = (w0: number) => all.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, w0 + 2) - Math.max(x, w0)), 0);
  for (const [x, y] of all) if (covered(x) > 2 * COVER + 1e-9 || covered(y - 2) > 2 * COVER + 1e-9) return false;
  return true;
};

// ---------------------------------------------------------------- the plan

/**
 * The style's plan. Words are joined into short screens (two or three words, one row or two) only where they come too
 * fast to be read one by one (`unitsOf`). Every screen is drawn centred in the region (a little low under flames, a
 * little high over a shadow), one size for each line (fitting its longest screen, never under the floor, at most 1.25
 * times its neighbour line's; in `streak` and `shadow` its words take at most FAN_WIDTH of the region's width and their fan
 * reaches only as far as the room each screen has). A screen arrives just before its first word is sung: through a ragged
 * burn with the burn effect (starting up to 0.2 s before the word where the screen before keeps its 0.25 s), else with a
 * quick fade and settle while its flames, streaks or shadow grow. At a handover it is cut as the next arrives; with a gap
 * after it, it stays for its reading time, then burns away. A burn given less than 0.2 s is a fade (or a cut) instead. The
 * burn's edge is an opaque graphic: where a burn would break its cap (2 passes a second, 40 % of any 2 s, on the frames
 * drawn), the screen fades instead. Before another part's
 * line (in manifest.lyrics) it is gone 0.2 s and a frame early. A line with no text is left out; word times are not needed.
 *
 * `extra.cut` (for tests) plans the given units.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, extra: { cut?: [number, number][] } = {}): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const arrive = ARRIVE[o.effect];
  const edge = edgeOf(region);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const short = Math.min(region.width, region.height);
  const floor = FLOOR * short;
  const base = Math.max(floor, o.size * Math.min(region.width / 960, region.height / 1080));
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 * frame;
  const S = streamOf(lines);
  const ranges = extra.cut ?? unitsOf(S, frame, arrive);
  const startOf = (i: number) => Math.max(0, S[i].start - arrive.lead);
  const aim = aimOf(frame);
  const beats = ((manifest.beats?.list ?? []) as unknown[])
    .map(b => (typeof b === 'number' ? b : ((b as { t?: number; time?: number })?.t ?? (b as { time?: number })?.time)))
    .filter((b): b is number => Number.isFinite(b))
    .sort((a, b) => a - b);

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
  // where a screen could not stand whole 0.25 s even with a 2-frame entrance, the next one arrives later (it is still drawn
  // and whole within 0.2 s of its first word)
  const starts = ranges.map(([i]) => startOf(i));
  for (let u = 0; u + 1 < ranges.length; u++) {
    const need = starts[u] + 2 * frame + aim;
    if (starts[u + 1] < need - 1e-9) starts[u + 1] = Math.max(starts[u + 1], Math.min(need, S[ranges[u + 1][0]].start + 0.2 - 3.1 * frame));
  }
  ranges.forEach(([i, j], u) => {
    let start = starts[u];
    const next = u + 1 < ranges.length ? starts[u + 1] : Infinity;
    const stop = Math.min(S[j].line.end + CLEAR, S[j].end + CLEAR, songEnd, boundOf(S[j].line));
    if (stop <= start + 2 * frame) return;
    const limit = Math.min(next, stop);
    // whole within 0.2 s of its first word less a frame, also where the song's start holds it back
    let enter = Math.min(enterOf(limit - start, frame, arrive.enter), limit - start, Math.max(2 * frame, S[i].start + 0.2 - 1.05 * frame - start));
    let how: Unit['enter'] = 'fade';
    if (o.effect === 'burn') {
      // a burn-in up to BURN_IN long: it starts as early as it may, up to 0.2 s before the word (no word over 0.4 s early)
      // where the screen before keeps its 0.25 s whole, and it is over (the word whole) within 0.2 s of the word less a
      // frame, leaving this screen its 0.25 s; given less than MIN_BURN it is a quick fade instead
      const prev = units[units.length - 1];
      const earliest = Math.max(0, S[i].start - 0.2, S[j].start - EARLY, prev ? (prev.leave === 'cut' ? prev.whole + aim : prev.gone) : 0);
      const from = Math.min(start, earliest);
      const wholeBy = Math.min(from + BURN_IN, S[i].start + 0.2 - 1.05 * frame, limit - aim);
      if (wholeBy - from >= MIN_BURN - 1e-9) {
        start = from;
        enter = wholeBy - from;
        how = 'burn';
        if (prev && prev.leave === 'cut' && prev.gone > start) prev.exit = prev.gone = start;
      } else enter = Math.min(enter, FADE_IN);
    }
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
      // on its own: its reading time, then it burns away; before a bound the burn gives way first, then the hold
      const want = (stop === songEnd ? 0.1 * n : 0) + aim;
      const outLen = clamp(stop - whole - want, 0, BURN_OUT);
      exit = Math.min(Math.max(natural, whole + want), stop - outLen);
      exit = Math.min(Math.max(exit, whole + aim), songEnd);
      // the burn is over before the next screen arrives
      gone = Math.max(exit, Math.min(exit + outLen, songEnd, next));
      // a burn given less than MIN_BURN is a quick fade instead (a cut under 2 frames)
      leave = gone - exit < 2 * frame ? 'cut' : gone - exit < MIN_BURN - 1e-9 ? 'fade' : 'burn';
      if (leave === 'cut') gone = exit;
    }
    units.push({
      id: `${S[i].line.id}:${i}`,
      lineIds: [...new Set(S.slice(i, j + 1).map(w => w.line.id))],
      start,
      whole,
      exit,
      gone,
      enter: how,
      leave,
      words: S.slice(i, j + 1).map(w => ({ text: w.text, sung: w.start, pieces: [] })),
      size: 0,
      block: { x: 0, y: 0, w: 0, h: 0 },
      reach: { x: 0, y: 0, w: 0, h: 0 },
      peak: 1,
      pulses: [],
      fan: 1,
      seed: hash(`${S[i].line.id}|${i}|${S.slice(i, j + 1).map(w => w.text).join(' ')}`),
    });
  });

  // 2. the burn's edge is an opaque graphic: in time order, a pass that would break the cap becomes a fade
  const passes: [number, number][] = [];
  const events = units.flatMap(u => [
    ...(u.enter === 'burn' ? [{ u, at: u.start, kind: 'in' as const }] : []),
    ...(u.leave === 'burn' ? [{ u, at: u.exit, kind: 'out' as const }] : []),
  ]);
  events.sort((a, b) => a.at - b.at);
  for (const e of events) {
    const [a, b] = e.kind === 'in' ? [e.u.start, e.u.whole] : [e.u.exit, e.u.gone];
    if (passFits(passes, a, b, frame)) passes.push([a, b + frame]);
    else if (e.kind === 'in') {
      // a quick fade instead, so the word is whole sooner, never later
      e.u.enter = 'fade';
      e.u.whole = Math.min(e.u.whole, e.u.start + Math.max(2 * frame, Math.min(FADE_IN, e.u.whole - e.u.start)));
    } else {
      e.u.leave = 'fade';
      e.u.gone = Math.min(e.u.gone, e.u.exit + FADE_OUT);
    }
  }

  // 3. one size a line: the biggest that fits its longest screen, not over the base, never under the floor
  const fire = roomOf(o);
  // the streaks and the shadow fan out sideways: their words leave room for it
  const roomFor = (size: number) => ({ w: box.w * (o.effect === 'streak' || o.effect === 'shadow' ? FAN_WIDTH : 1), h: Math.max(1, box.h - fire.above * size) / (1 + fire.below) });
  const toksOf = (unit: Unit): Tok[] => unit.words.map((w, word) => ({ word, text: w.text.toLocaleUpperCase() }));
  const lineOf = (unit: Unit) => unit.lineIds[0];
  const lineIds = [...new Set(units.map(lineOf))];
  const sizes = new Map<string, number>();
  for (const id of lineIds) {
    const fits = units.filter(un => lineOf(un) === id).map(un => arrange(toksOf(un), base, roomFor(base), measure).fit);
    sizes.set(id, Math.max(floor, base * Math.min(1, ...fits)));
  }
  const order = lineIds.map(id => sizes.get(id)!);
  for (let k = 1; k < order.length; k++) order[k] = Math.min(order[k], order[k - 1] * STEP);
  for (let k = order.length - 2; k >= 0; k--) order[k] = Math.min(order[k], order[k + 1] * STEP);
  lineIds.forEach((id, k) => sizes.set(id, Math.max(floor, order[k])));

  // 4. where each screen's words rest: centred in the room the fire leaves, rows stacked
  const cx = box.x + box.w / 2;
  units.forEach(unit => {
    let size = sizes.get(lineOf(unit))!;
    let toks = toksOf(unit);
    let room = roomFor(size);
    let { laid, fit } = arrange(toks, size, room, measure);
    if (fit < 1 - 1e-9) {
      toks = breakLong(toks, size, room.w - 2 * RIM * size, measure);
      ({ laid, fit } = arrange(toks, size, room, measure));
      if (toks.length > 3) {
        const rows: Tok[][] = [];
        for (const t of toks) {
          const last = rows[rows.length - 1];
          if (last && rowW([...last, t], size, measure) <= room.w) last.push(t);
          else rows.push([t]);
        }
        laid = shapeOf(rows, size, measure);
        fit = Math.min(room.w / laid.width, room.h / laid.height);
      }
      if (fit < 1) {
        // the floor holds: a word that does not fit at it was broken above
        size = Math.max(floor, size * fit);
        room = roomFor(size);
        laid = shapeOf(laid.rows, size, measure);
      }
    }
    unit.size = size;
    // the words and the room their fire takes, centred together in the box
    const above = fire.above * size;
    const below = fire.below * laid.height;
    const total = above + laid.height + below;
    const top = clamp(box.y + (box.h - total) / 2 + above, box.y, Math.max(box.y, box.y + box.h - laid.height));
    const pieces: Piece[][] = unit.words.map(() => []);
    laid.rows.forEach((row, r) => {
      let x = cx - rowW(row, size, measure) / 2 + RIM * size;
      const y = top + r * PITCH * size;
      for (const t of row) {
        const w = measure(t.text, size);
        pieces[t.word].push({ text: t.text, x, y, w, size });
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
    unit.fan = fanOf(o, unit, box);
    unit.reach = reachOf(o, unit);
    const bcx = (x0 + x1) / 2;
    const bcy = (y0 + y1) / 2;
    const spare = RIM * size + 1;
    const roomX = (2 * (Math.min(bcx - region.x, region.x + region.width - bcx) - spare)) / Math.max(1e-6, x1 - x0);
    const roomY = (2 * (Math.min(bcy - region.y, region.y + region.height - bcy) - spare)) / Math.max(1e-6, y1 - y0);
    unit.peak = Math.max(1, Math.min(PEAK, roomX, roomY));
  });

  // 5. the streaks' pulses: on beats at least 0.5 s apart once the streaks have grown, else a steady step
  if (o.effect === 'streak')
    for (const unit of units) {
      const from = unit.start + GROW;
      const until = unit.leave === 'cut' ? unit.gone : unit.exit;
      let last = -Infinity;
      if (beats.length) {
        for (const b of beats) if (b >= from && b < until - PULSE.rise && b >= last + PULSE.gap - 1e-9) unit.pulses.push((last = b));
      } else for (let t = from; t < until - PULSE.rise; t += PULSE.every) unit.pulses.push(t);
    }
  return { units, o, region, frame };
};

// ---------------------------------------------------------------- the fire's reach

/** Where a streak or shadow copy is scaled about, and how much each copy grows, for a unit. */
const copyCentre = (o: Options, u: Unit): Pt =>
  o.effect === 'shadow' ? { x: u.block.x + u.block.w / 2, y: u.block.y - SHADOW.vanish * u.size } : { x: u.block.x + u.block.w / 2, y: u.block.y + u.block.h / 2 };
/** The box a copy of the block scaled by (sx, sy) about `c` covers. */
const scaled = (b: Box, c: Pt, sx: number, sy: number): Box => ({ x: c.x + (b.x - c.x) * sx, y: c.y + (b.y - c.y) * sy, w: b.w * sx, h: b.h * sy });
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
/** The longest copy's growth over the word at full strength (at full growth and a pulse's top), before a screen's room caps it. */
const fullLength = (o: Options) => (o.effect === 'streak' ? STREAK.copies * STREAK.step * o.strength * (1 + PULSE.lift) : SHADOW.copies * SHADOW.step * o.strength);
/** The longest copy's scale (at full growth and a pulse's top), x and y. */
const farthest = (o: Options, fan = 1): [number, number] => {
  const l = fullLength(o) * fan;
  return o.effect === 'streak' ? [1 + l, 1] : [1 + l, 1 + l];
};
/**
 * The share of its full length a screen's fan takes so that its farthest copy, blur and all, ends inside the region less
 * its edges: the room left and right of the words (and above and below for the streaks, below for the shadow) over what
 * the full fan would take. The copies fade along the fan, so its tips fade to nothing before that.
 */
export const fanOf = (o: Options, u: Unit, box: Box): number => {
  if (o.effect !== 'streak' && o.effect !== 'shadow') return 1;
  const b = u.block;
  const c = copyCentre(o, u);
  const m = 3 * (o.effect === 'shadow' ? SHADOW.blur : STREAK.blur) * u.size + 1;
  const L = fullLength(o);
  const side = (Math.min(c.x - box.x, box.x + box.w - c.x) - m) / Math.max(1e-6, b.w / 2) - 1;
  let fit = side / L;
  // (the streaks grow no taller than the word; the shadow grows down)
  if (o.effect === 'shadow') fit = Math.min(fit, ((box.y + box.h - m - c.y) / Math.max(1e-6, b.y + b.h - c.y) - 1) / L);
  return clamp(fit);
};
/** The box the fire round a unit can reach at its fullest (the burn's edge must pass all of it). */
export const reachOf = (o: Options, u: Unit): Box => {
  const b = u.block;
  const pad = 0.12 * u.size;
  const grown: Box = { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  if (o.effect === 'flame') {
    const up = FLAME.height * o.strength * (1 + FLICKER.height) * u.size + FLAME.shake * u.size;
    return { x: grown.x - FLAME.shake * u.size, y: grown.y - up, w: grown.w + 2 * FLAME.shake * u.size, h: grown.h + up };
  }
  if (o.effect === 'streak' || o.effect === 'shadow') {
    const [sx, sy] = farthest(o, u.fan);
    return union(grown, scaled(grown, copyCentre(o, u), sx, sy));
  }
  return grown;
};

// ---------------------------------------------------------------- what is drawn at a moment

/** A smooth flicker in [-1, 1] at song time t (three slow waves of a seed's phases): its change a frame is bounded (FLICKER_RATE). */
export const flicker = (seed: number, t: number): number => {
  const r = rng(seed);
  const a = r() * 6.283;
  const b = r() * 6.283;
  const c = r() * 6.283;
  return 0.5 * Math.sin(6.283 * 1.7 * t + a) + 0.3 * Math.sin(6.283 * 2.9 * t + b) + 0.2 * Math.sin(6.283 * 4.3 * t + c);
};
/** The flicker's fastest change, per second (the waves' frequencies times their weights, times 2π). */
export const FLICKER_RATE = 6.283 * (0.5 * 1.7 + 0.3 * 2.9 + 0.2 * 4.3);

/**
 * A screen as it is drawn at a moment: its phase, its words' strength and scale about its centre, how grown its fire is
 * (0 to 1, falling with a fade-out), and the burn when its edge is crossing it (`k` 0 to 1).
 */
export type UnitPose = { unit: Unit; phase: 'in' | 'rest' | 'out'; opacity: number; scale: number; grow: number; burn: { kind: 'in' | 'out'; k: number } | null };

const TIE = 1e-7;
/**
 * How far a burn has gone on the frame `since` s into it, of `length` s, for its n frames: from 1/(n+1) on its first frame
 * to n/(n+1) on its last (a burn-away: its last bits go with the next frame), or with `after` 0 from 1/n to 1 (a burn-in:
 * it has finished on its last frame).
 */
/** A burn-in's step on the frame at t: 1/n on the first of the n frames drawn from `from` to before `to`, 1 on the last. */
const inStep = (t: number, from: number, to: number, frame: number) => {
  const first = Math.ceil(from / frame - 1e-6);
  const n = Math.max(1, Math.ceil(to / frame - 1e-6) - first);
  return clamp((Math.floor(t / frame + 1e-6) - first + 1) / n);
};
const stepOf = (since: number, length: number, frame: number, after = 1) => clamp((Math.floor(since / frame + 1e-6) + 1) / (Math.ceil(length / frame - 1e-6) + after));
/** A screen's pose at song time t (null when it is not drawn). */
export const unitPose = (p: StylePlan, u: Unit, t: number): UnitPose | null => {
  // a frame on a plan time counts as after it (a sum of seconds may land a hair past the frame it is meant for)
  if (t < u.start - TIE || t >= u.gone - TIE || u.gone <= u.start) return null;
  const { frame } = p;
  // read at the frame's end, so the first frame already shows something
  const grow = easeOut((t - u.start + frame) / GROW, 2);
  if (t < u.whole - TIE) {
    const e = easeOut(clamp((t - u.start + frame) / (u.whole - u.start + frame)));
    // the burn crawls across the letters at a steady pace, a step a frame: on the first frame it has bitten in, on the
    // last it is still on the letters
    if (u.enter === 'burn') return { unit: u, phase: 'in', opacity: 1, scale: 1, grow, burn: { kind: 'in', k: inStep(t, u.start, u.whole, frame) } };
    return { unit: u, phase: 'in', opacity: lerp(0.35, 1, e), scale: lerp(u.peak, 1, e), grow, burn: null };
  }
  if (t < u.exit - TIE || u.leave === 'cut') return { unit: u, phase: 'rest', opacity: 1, scale: 1, grow, burn: null };
  const q = clamp((t - u.exit) / Math.max(frame, u.gone - u.exit));
  if (u.leave === 'burn') {
    // the holes eat the letters at a steady pace while the fire round them dies down with them
    const k = stepOf(t - u.exit, u.gone - u.exit, frame);
    return { unit: u, phase: 'out', opacity: 1, scale: 1, grow: grow * (1 - k) ** 2, burn: { kind: 'out', k } };
  }
  const opacity = 1 - easeOut(q, 2);
  return opacity > 1e-3 ? { unit: u, phase: 'out', opacity, scale: 1, grow: grow * opacity, burn: null } : null;
};

/** Every screen drawn at song time t (at a handover the old screen is gone on the frame the new one starts). */
export const posesAt = (p: StylePlan, t: number): UnitPose[] => p.units.flatMap(u => unitPose(p, u, t) ?? []);

/** A point of a screen at rest, where it is drawn under the pose (scaled about its centre). */
export const placed = (pose: UnitPose, pt: Pt): Pt => {
  const b = pose.unit.block;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { x: cx + (pt.x - cx) * pose.scale, y: cy + (pt.y - cy) * pose.scale };
};

/** A piece of text drawn at a moment, in frame px (the pose applied). */
export type Drawn = { unit: string; word: number; text: string; x: number; y: number; w: number; h: number; opacity: number; size: number };

/** Every piece of every word drawn at song time t. */
export const piecesAt = (p: StylePlan, t: number): Drawn[] =>
  posesAt(p, t).flatMap(pose => {
    const u = pose.unit;
    return u.words.flatMap((w, k) =>
      w.pieces.map(pc => {
        const a = placed(pose, { x: pc.x, y: pc.y });
        return { unit: u.id, word: k, text: pc.text, x: a.x, y: a.y, w: pc.w * pose.scale, h: pc.size * pose.scale, opacity: pose.opacity, size: pc.size };
      }),
    );
  });

/** What the style draws at song time t, in frame pixels: one box a piece of a word that shows, its pose applied; [] when nothing shows. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => piecesAt(p, t).map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h, text: d.text }));

/** The palette a plan draws in. */
export const paletteOf = (p: StylePlan): Palette => PALETTES[p.o.colours];

/**
 * The flames at a moment (the flame effect): how tall they stand over the capitals (px), their strength, how far the
 * noise has risen (px, a function of the time alone), the noise's scale (per px, x and y) and its shake (px).
 */
export type Flame = { height: number; opacity: number; scroll: number; noise: [number, number]; shake: number; copies: number; stroke: number; soften: number };
export const flameAt = (p: StylePlan, pose: UnitPose, t: number): Flame | null => {
  if (p.o.effect !== 'flame') return null;
  const u = pose.unit;
  const f = flicker(u.seed, t);
  const g = flicker(u.seed ^ 0x5bd1e995, t);
  return {
    height: FLAME.height * p.o.strength * u.size * pose.grow * (1 + FLICKER.height * g),
    opacity: clamp(FLICKER.base + FLICKER.swing * f) * Math.min(1, pose.opacity),
    scroll: FLAME.rise * u.size * t,
    noise: [FLAME.noise[0] / u.size, FLAME.noise[1] / u.size],
    shake: FLAME.shake * u.size * (0.4 + 0.6 * pose.grow),
    copies: FLAME.copies,
    stroke: FLAME.stroke * u.size,
    soften: FLAME.soften * u.size,
  };
};

const frac = (v: number) => v - Math.floor(v);

/**
 * A tongue of flame at a moment, in frame px: its foot (x, y), its width and height, how far its tip leans, how far it
 * has risen off the letters (`lift`), how closed its foot is (`pinch`, 0 to 1: 1 is a drop that has broken away), and
 * its strength.
 */
export type Tongue = { x: number; y: number; w: number; h: number; lean: number; lift: number; pinch: number; alpha: number };
/**
 * The tongues round a screen at song time t (the flame effect): a function of the screen's seed and the time alone, so
 * the same frame always draws the same fire. No tongue's tip stands higher over the capitals than the flames' height.
 */
export const tonguesAt = (p: StylePlan, pose: UnitPose, t: number): Tongue[] => {
  const flame = flameAt(p, pose, t);
  if (!flame || flame.height <= 0.5) return [];
  const u = pose.unit;
  const pieces = u.words.flatMap((w, wi) => w.pieces.map((pc, pi) => ({ pc, key: `${wi}.${pi}` })));
  const wide = pieces.reduce((sum, { pc }) => sum + pc.w, 0);
  // fewer on a screen of many letters, so the busiest frame stays cheap
  const every = Math.max(TONGUE.every, wide / Math.max(1, u.size) / TONGUE.most);
  const out: Tongue[] = [];
  for (const { pc, key } of pieces) {
    const n = Math.max(1, Math.round(pc.w / (every * pc.size)));
    const r = rng(hash(`${u.seed}|tongue|${key}`));
    for (let i = 0; i < n; i++) {
      const [jitter, a, b, c, off, phase] = [r(), r(), r(), r(), r(), r() * 6.283];
      const k = frac(t / lerp(TONGUE.life[0], TONGUE.life[1], c) + off);
      const tall = (flame.height + TONGUE.sink * pc.size) * lerp(TONGUE.height[0], TONGUE.height[1], b);
      // growing while it holds on, then breaking off and rising as it shrinks: its tip never passes its full height
      const on = clamp(k / TONGUE.hold);
      const away = clamp((k - TONGUE.hold) / (1 - TONGUE.hold));
      const h = tall * (k < TONGUE.hold ? 0.3 + 0.7 * easeOut(on, 2) : 1 - 0.6 * away);
      out.push({
        x: pc.x + ((i + 0.2 + 0.6 * jitter) / n) * pc.w,
        y: pc.y + (CAP_TOP + TONGUE.sink) * pc.size,
        w: lerp(TONGUE.width[0], TONGUE.width[1], a) * pc.size * (1 - 0.35 * away),
        h,
        lean: TONGUE.sway * pc.size * Math.sin(6.283 * 1.1 * t + phase) * (0.35 + 0.65 * k),
        lift: tall * 0.6 * away,
        pinch: clamp(away * 2.5),
        alpha: Math.min(1, on * 4) * (1 - away) ** 1.2,
      });
    }
  }
  return out;
};

/** A spark at a moment, in frame px: where it is, its radius, its strength and its colour. */
export type Spark = { x: number; y: number; r: number; alpha: number; colour: string };
/** The sparks over a screen at song time t (the flame effect): each rises from the letters' top as it drifts, shrinks and dies, then is born again. */
export const sparksAt = (p: StylePlan, pose: UnitPose, t: number): Spark[] => {
  if (p.o.effect !== 'flame' || pose.grow <= 0.01) return [];
  const u = pose.unit;
  const pal = paletteOf(p);
  const b = u.block;
  const top = b.y + CAP_TOP * u.size;
  const reach = FLAME.height * p.o.strength * u.size * pose.grow;
  const n = Math.round(clamp(b.w / (SPARK.every * u.size), SPARK.least, SPARK.most));
  return Array.from({ length: n }, (_, i) => {
    const r = rng(hash(`${u.seed}|spark|${i}`));
    const [x0, life, off, high, big, phase] = [r(), r(), r(), r(), r(), r()];
    const k = frac(t / lerp(SPARK.life[0], SPARK.life[1], life) + off);
    return {
      x: b.x + x0 * b.w + SPARK.drift * u.size * Math.sin(6.283 * (1.5 * k + phase)) * k,
      y: top - k * reach * lerp(0.6, 1, high),
      r: lerp(SPARK.radius[0], SPARK.radius[1], big) * u.size * (1 - 0.6 * k),
      alpha: pose.grow * Math.min(1, pose.opacity) * (k < 0.12 ? k / 0.12 : (1 - k) ** 1.4),
      colour: fireAt(pal, 0.05 + 0.5 * k),
    };
  });
};

/** The ember glow under a screen on fire (the flame effect): a soft ellipse on the baseline, in frame px, its strength breathing with the fire. */
export const emberAt = (p: StylePlan, pose: UnitPose, t: number): { cx: number; cy: number; rx: number; ry: number; opacity: number; colour: string } | null => {
  if (p.o.effect !== 'flame') return null;
  const u = pose.unit;
  const b = u.block;
  return {
    cx: b.x + b.w / 2,
    cy: b.y + b.h - (1 - BASE) * u.size,
    rx: b.w / 2 + EMBER.spread * u.size,
    ry: EMBER.height * u.size,
    opacity: clamp(EMBER.strength * (1 + 0.15 * flicker(u.seed ^ 0x1b873593, t))) * pose.grow * Math.min(1, pose.opacity),
    colour: paletteOf(p).edge,
  };
};

/**
 * The heat round the letters at a moment: a tight dark halo (px) that holds them on a bright picture, and two warm glows
 * (their radii in px, their colours, their strength 0 to 1, growing with the fire and breathing a little with it).
 */
export const heatAt = (p: StylePlan, pose: UnitPose, t: number): { halo: number; near: number; far: number; hot: string; deep: string; strength: number } => {
  const u = pose.unit;
  const pal = paletteOf(p);
  return {
    halo: HEAT.halo * u.size,
    near: HEAT.near * u.size,
    far: HEAT.far * u.size,
    hot: pal.mid,
    deep: pal.edge,
    strength: clamp(HEAT.by[p.o.effect] * pose.grow * (0.9 + 0.1 * flicker(u.seed ^ 0x68e31da4, t))),
  };
};

/** A streak's or shadow's copy of the word: scaled by (sx, sy) about (cx, cy), in a colour at a strength. */
export type Copy = { cx: number; cy: number; sx: number; sy: number; colour: string; alpha: number };
/** The streak pulse at a moment: 0 at rest, up to 1 at a pulse's top. */
export const pulseAt = (u: Unit, t: number): number => {
  let v = 0;
  for (const at of u.pulses) {
    const d = t - at;
    if (d < 0) break;
    v = Math.max(v, d < PULSE.rise ? d / PULSE.rise : Math.exp(-(d - PULSE.rise) / PULSE.fall));
  }
  return v;
};
/** The streak or shadow copies drawn at a moment, far to near (the farthest first); [] for the other effects. */
export const copiesAt = (p: StylePlan, pose: UnitPose, t: number): Copy[] => {
  const { o } = p;
  if (o.effect !== 'streak' && o.effect !== 'shadow') return [];
  const u = pose.unit;
  const pal = paletteOf(p);
  const c = copyCentre(o, u);
  const out: Copy[] = [];
  if (o.effect === 'streak') {
    const pulse = pulseAt(u, t);
    const len = STREAK.step * o.strength * pose.grow * u.fan * (1 + PULSE.lift * pulse);
    const glow = (1 + PULSE.glow * pulse) * Math.min(1, pose.opacity);
    for (let k = STREAK.copies; k >= 1; k--) {
      const s = 1 + k * len;
      out.push({ cx: c.x, cy: c.y, sx: s, sy: 1 - (STREAK.taper * k) / STREAK.copies, colour: fireAt(pal, (k - 1) / (STREAK.copies - 1)), alpha: clamp(STREAK.alpha * (1 - (k - 1) / STREAK.copies) ** 1.3 * glow) });
    }
  } else {
    const f = flicker(u.seed, t);
    const len = SHADOW.step * o.strength * pose.grow * u.fan;
    const glow = (1 + 0.05 * f) * Math.min(1, pose.opacity);
    for (let k = SHADOW.copies; k >= 1; k--) {
      const s = 1 + k * len;
      out.push({ cx: c.x, cy: c.y, sx: s, sy: s, colour: fireAt(pal, 0.15 + (0.85 * (k - 1)) / (SHADOW.copies - 1)), alpha: clamp(SHADOW.alpha * (1 - (k - 1) / SHADOW.copies) ** 1.1 * glow) });
    }
  }
  return out;
};
/** The blur over the copies, px. */
export const copyBlurOf = (p: StylePlan, u: Unit) => (p.o.effect === 'shadow' ? SHADOW.blur : STREAK.blur) * u.size;

/**
 * The burn at a moment: its ragged edges (closed outlines in frame px: one hole opening from the words' centre as they
 * burn in, or two holes eating in from their top and bottom as they burn away), and the bands of its glowing edge (each
 * an outline beside the edge: hot nearest to it, deep farthest), and the fringe round the letters the bands' glow shows in
 * (px). Burning in, the word shows inside the edges; burning away, outside them. The holes are sized to the words' own
 * block (ellipses as wide and tall as the capitals, whose mean edge reaches the block's corners at k = 1), so the edge
 * crosses the letters from the first frame of a burn to its last at a steady pace.
 */
export type Burn = { kind: 'in' | 'out'; edges: Pt[][]; bands: { colour: string; outline: Pt[][] }[]; fringe: number };
export const burnAt = (p: StylePlan, pose: UnitPose, t: number): Burn | null => {
  if (!pose.burn) return null;
  const u = pose.unit;
  const { kind, k } = pose.burn;
  const b = u.block;
  const pal = paletteOf(p);
  const w = BURN.bands.map(bw => bw * u.size * p.o.strength);
  // the letters' own block: from the capitals' top to the baseline
  const top = b.y + CAP_TOP * u.size;
  const foot = b.y + b.h - (1 - BASE) * u.size;
  // each hole: its centre, the half-width and half-height it covers, and its span (at k = 1 its edge is that many times
  // its half-width and half-height out from the centre, before the raggedness)
  const holes: { o: Pt; dx: number; dy: number; span: number }[] = [];
  if (kind === 'in') {
    // burning in, one hole a row, opening on the row's widest piece, so its edge is on that row's letters from the first
    // frame; on the last frame (k = 1) its edge is BURN.finish of the way to the row's corners, so only slivers of them are
    // left to appear on the next frame
    const rows = new Map<number, Piece[]>();
    for (const pc of u.words.flatMap(w => w.pieces)) rows.set(Math.round(pc.y), [...(rows.get(Math.round(pc.y)) ?? []), pc]);
    for (const row of rows.values()) {
      const wide = row.reduce((a, c) => (c.w > a.w ? c : a));
      const x0 = Math.min(...row.map(pc => pc.x));
      const x1 = Math.max(...row.map(pc => pc.x + pc.w));
      const y0 = Math.min(...row.map(pc => pc.y + CAP_TOP * pc.size));
      const y1 = Math.max(...row.map(pc => pc.y + BASE * pc.size));
      const o: Pt = { x: wide.x + wide.w / 2, y: (y0 + y1) / 2 };
      holes.push({ o, dx: Math.max(o.x - x0, x1 - o.x), dy: (y1 - y0) / 2, span: Math.SQRT2 * BURN.finish });
    }
  } else
    // burning away, two holes eating in from the capitals' top and the baseline, each covering its half
    for (const [i, r] of [rng(u.seed)(), rng(u.seed + 1)()].entries()) {
      const x = b.x + b.w * (0.35 + 0.3 * r);
      holes.push({ o: { x, y: i ? foot : top }, dx: Math.max(x - b.x, b.x + b.w - x), dy: (foot - top) / 2, span: BURN.span });
    }
  const rand = rng(u.seed ^ 0x2545f491);
  const waves = [3, 5, 8, 13].map((n, i) => ({ n, w: [0.42, 0.28, 0.18, 0.12][i], ph: rand() * 6.283, sp: (rand() - 0.5) * 2 * BURN.crawl }));
  const outline = (h: (typeof holes)[number], grow: number): Pt[] =>
    Array.from({ length: BURN.points }, (_, i) => {
      const th = (i / BURN.points) * 6.283;
      const g = waves.reduce((s, v) => s + v.w * Math.sin(v.n * th + v.ph + v.sp * t), 0);
      // the ellipse's radius at this angle, grown with k
      const radius = (k * h.span) / Math.hypot(Math.cos(th) / h.dx, Math.sin(th) / h.dy);
      // burning in, the raggedness settles as the hole nears its end, so the edge closes on the row's corners on its last
      // frame without passing them earlier anywhere
      const rr = Math.max(0, radius * (1 + BURN.ragged * (kind === 'in' ? 1 - k : 1) * g) + grow);
      return { x: h.o.x + Math.cos(th) * rr, y: h.o.y + Math.sin(th) * rr };
    });
  const edges: Pt[][] = [];
  const bands: Burn['bands'] = [0, 1, 2].map(i => ({ colour: [pal.core, pal.mid, pal.edge][i], outline: [] as Pt[][] }));
  for (const h of holes) {
    edges.push(outline(h, 0));
    // the bands lie on the side of the edge where the word still shows: inside it burning in, outside it burning away
    w.forEach((bw, i) => bands[i].outline.push(outline(h, kind === 'in' ? -bw : bw)));
  }
  return { kind, edges, bands, fringe: BURN.fringe * u.size };
};

/** The burn style's smoulder round the letters while a word holds: a soft glow's width and blur (px), strength, and its hot inner and deep outer colours; null for the other effects. */
export const smoulderAt = (p: StylePlan, pose: UnitPose, t: number): { width: number; blur: number; opacity: number; colour: string; outer: string } | null => {
  if (p.o.effect !== 'burn') return null;
  const u = pose.unit;
  const pal = paletteOf(p);
  return {
    width: SMOULDER.width * u.size * p.o.strength,
    blur: SMOULDER.blur * u.size,
    opacity: clamp(SMOULDER.base + SMOULDER.swing * flicker(u.seed, t)) * pose.grow * Math.min(1, pose.opacity),
    colour: pal.mid,
    outer: pal.edge,
  };
};
