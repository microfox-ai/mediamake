// letter-scatter's plan: every letter of a line has a place in tidy rows and a place in the scatter (a loose grid or a
// turning ring), and the line's times say when its letters fly in, hold still in their rows, and loosen again. Pure,
// with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws `lettersAt` and `linksAt` for the
// current frame.
//
// A line is whole and still in its rows until the next line's flight begins. Then one short pass does both: the new
// letters fly from their loose places into the rows (landing on the line's start, or the beat nearest it) while the old
// ones loosen out to theirs. The old letters stay there, dim and joined by hairlines, kept clear of the new rows where
// there is room, through the new line's reading time, and fade by the next handover. So on a verse the scattered
// constellation is behind one whole, readable line on most frames.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Hit, Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options } from './options.ts';

type Spot = { x: number; y: number; turn: number; scale: number };
type Box = { x: number; y: number; width: number; height: number };

/** One letter (a grapheme) of a line: its place in the rows, and where it goes in the scatter. */
export type Letter = {
  ch: string;
  /** The middle of its place in the rows, frame px, and its width there. */
  x: number;
  y: number;
  w: number;
  hero: boolean;
  /** Where it flies in from and out to (a grid cell's middle, a point near its row place), and its turn there. */
  inn: Spot;
  out: Spot;
  /** Its place on the ring (orbit): an angle and how far out, 0..1. */
  angle: number;
  reach: number;
  /** 0..1: how late it leaves or lands in a flight, so the letters do not move as one. */
  lag: number;
  /** A phase for its slow drift while scattered. */
  phase: number;
};

export type Screen = {
  id: string;
  size: number;
  letters: Letter[];
  /** The letters show from `idle` (scattered, fading in), fly from `flight` and are in their rows at `land`. */
  idle: number;
  flight: number;
  land: number;
  /** They loosen from `exit`, are out on their loose places at `loose`, linger dim and are gone at `gone`. */
  exit: number;
  loose: number;
  gone: number;
  /** The inner box the letters keep to. */
  box: Box;
  /** The upright box round the rows. */
  block: Box;
  /** The ring's size and the letters' scale on it. */
  ring: { rx: number; ry: number; scale: number };
};
export type StylePlan = { screens: Screen[]; o: Options };

/** A letter as it is drawn at a moment: its middle, turn, scale, squash and opacity, and how scattered it is (0 in its row). */
export type LetterPose = {
  ch: string;
  cx: number;
  cy: number;
  w: number;
  size: number;
  turn: number;
  scale: number;
  /** A horizontal squash, 1 to 0: the block flip seen edge-on. */
  sx: number;
  opacity: number;
  hero: boolean;
  k: number;
  screen: string;
};
/** A hairline between two scattered letters: from, to, a point it bends toward, and how strong it shows (0..1). */
export type Link = { x1: number; y1: number; x2: number; y2: number; qx: number; qy: number; alpha: number };

/** Rows sit this many times the size apart (capitals stack tighter). */
const pitchOf = (o: Options) => (o.caps ? 0.96 : 1.14);
/** The least time a line is still in its rows before the next one may start to fly in, s. */
const READ = 0.33;
/** The shortest flight in, s (a line that has to land late still flies). */
const LEAST_FLIGHT = 0.18;
/**
 * A line lands no later than this after it starts to be sung, however fast the lines come. On a run of lines faster
 * than a reading and a flight, the flight gives way first (down to 2 frames), then the reading time of the line before:
 * lateness never adds up.
 */
export const LATE = 0.2;
/** Seconds the letters take to loosen when no next line comes. */
const OUT = 0.5;
/** Seconds a line's last word takes to land, for its dwell. */
const LAND = 0.3;
/** At most this long the letters idle scattered before they fly in, when there is room, s; they fade in over FADE_IN. */
const IDLE = 0.8;
const FADE_IN = 0.25;
/** Part of a flight by which the last letter is late. */
const STAGGER = 0.35;
/** The beat a line lands on is at most this far before or after its start, s. */
const BEAT_EARLY = 0.25;
const BEAT_LATE = 0.15;
/** A hero word's letters go only this far toward the scatter as they fly in: in place first, the others gather round. */
const HERO_K = 0.12;
/** The ring turns this many radians a second. */
const SPIN = 0.22;
/** How strong the old letters show while they linger scattered behind the next line, and dimmer where they cross its rows. */
const LINGER = 0.32;
const CROSSING = 0.45;
/** The longest they linger once out, s, and the seconds they fade over at its end. */
const LINGER_MAX = 1.2;
const LINGER_FADE = 0.3;
/** After the last line before a gap, nothing is left this long after it ends, s. */
const CLEAR = 1.9;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
/** Slow off, fast through the middle, a firm landing: the letters are seen scattered before they snap. */
const easeInOut = (k: number) => {
  const x = clamp(k);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
const inRange = (v: number, a: number, b: number) => v >= a && v <= b;
const oneOf = <T extends string>(v: T, list: readonly T[], fallback: T): T => (list.includes(v) ? v : fallback);
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  if (!inRange(o.size, 20, 600)) o.size = d.size;
  if (!inRange(o.weight, 100, 900)) o.weight = d.weight;
  if (!o.font.trim()) o.font = d.font;
  o.scatter = oneOf(o.scatter, ['grid', 'orbit', 'tumble', 'flip'], d.scatter);
  o.rows = oneOf(o.rows, ['left', 'centre', 'stair'], d.rows);
  if (!inRange(o.spread, 0, 1)) o.spread = d.spread;
  if (!inRange(o.flight, 0.1, 2)) o.flight = d.flight;
  if (!inRange(o.hold, 0, 5)) o.hold = d.hold;
  return o;
};

/** Whether the old letters stay out scattered behind the next line: the grid and the ring, when lines assemble. */
const lingers = (o: Options) => o.assemble && (o.scatter === 'grid' || o.scatter === 'orbit');

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(region.width, region.height) * 0.05;

/** Seconds a line of n words stays whole after it is sung: about 1 s for a word or two, 0.3 s + 0.12 s a word for more, plus `hold`. */
export const dwellOf = (words: number, hold: number) => (words <= 2 ? 1 : 0.3 + 0.12 * words) + hold;

const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs, a combined mark stays on its letter. */
export const graphemes = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(g => g.segment) : [...s]);

type Word = { text: string; start: number; hero: boolean };

/** The line's words: its own times when they spell the line, else its text spread evenly over its time; hero words marked. */
const wordsOf = (line: LyricLine): Word[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
  const heroes = new Set<string>();
  for (const m of html.matchAll(/<b>(.*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (bare(w)) heroes.add(bare(w));
  const own = (line.words ?? []).filter(w => w.text.trim());
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  const words =
    own.length && bare(own.map(w => w.text).join('')) === bare(line.text)
      ? own.map(w => ({ text: w.text.trim(), start: w.start }))
      : texts.map((text, i) => ({ text, start: line.start + i * step }));
  return words.map(w => ({ ...w, hero: heroes.has(bare(w.text)) }));
};

/** The song's beats, in order. */
const beatsOf = (manifest: Manifest): number[] =>
  (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(t => Number.isFinite(t))
    .sort((a, b) => a - b);

/** When a line lands: on the beat nearest its start (beat lock on, the song has beats, one near enough), else on its start. */
export const snapOf = (start: number, beats: number[], lock: boolean): number => {
  if (!lock || beats.length < 2) return start;
  let best = start;
  let gap = Infinity;
  for (const b of beats) {
    if (b < start - BEAT_EARLY || b > start + BEAT_LATE) continue;
    if (Math.abs(b - start) < gap) {
      gap = Math.abs(b - start);
      best = b;
    }
  }
  return best;
};

type Timed = { line: LyricLine; words: Word[]; idle: number; flight: number; land: number; exit: number; loose: number; gone: number };

/** When every line's letters show, fly in, land, loosen, linger and go. Lines with no text are left out. */
const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = beatsOf(manifest);
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const out: Timed[] = [];
  for (const line of shown) {
    const prev = out[out.length - 1];
    const snap = Math.max(0, snapOf(line.start, beats, o.beatLock));
    // the flight in ends on the snap, or after it when the line before has not been still long enough to read
    let flight = Math.max(0, snap - o.flight, prev ? prev.land + READ : 0);
    let land = Math.max(snap, flight + Math.min(o.flight, LEAST_FLIGHT));
    const latest = Math.max(snap, line.start + LATE);
    if (land > latest) {
      // too late: it lands at the cap, after a flight of 2 frames when the line before can keep its reading time,
      // else straight after that line has landed
      land = latest;
      flight = Math.min(land, flight, Math.max(prev ? prev.land : 0, land - 2 / fps));
    }
    out.push({ line, words: wordsOf(line), idle: flight, flight, land, exit: Infinity, loose: Infinity, gone: Infinity });
  }
  out.forEach((s, i) => {
    const next = out[i + 1];
    const last = s.words.length ? s.words[s.words.length - 1].start : s.line.start;
    const natural = Math.max(s.line.end, last + LAND, s.land) + dwellOf(s.words.length, o.hold);
    if (next && next.flight <= natural) {
      // a handover: whole and still until the next line starts to fly in, then out in the same pass
      s.exit = Math.max(next.flight, s.land);
      s.loose = Math.max(next.land, s.exit + 0.1);
      // they linger out there until the next handover starts, at most LINGER_MAX
      const after = out[i + 2];
      s.gone = lingers(o) ? Math.max(s.loose, Math.min(s.loose + LINGER_MAX, after ? after.flight : Infinity)) : s.loose;
    } else {
      // the last line before a gap: it loosens and is gone well within two seconds of its end (later only by `hold`)
      s.exit = natural;
      s.loose = natural + OUT;
      s.gone = lingers(o) ? Math.max(s.loose, Math.min(s.loose + LINGER_MAX, s.line.end + CLEAR)) : s.loose;
    }
    s.gone = Math.min(s.gone, songEnd);
    s.loose = Math.min(s.loose, s.gone);
    s.exit = Math.min(s.exit, s.loose);
    // with room before it (a gap, the song's start), the line idles scattered a moment before it flies in
    const free = i ? out[i - 1].gone : 0;
    const room = s.flight - free;
    if (room >= 0.6) s.idle = s.flight - Math.min(IDLE, room - 0.3);
  });
  return out.filter(s => s.gone > s.idle && s.idle < songEnd);
};

/** The cuts of `widths` into `rows` rows in order whose widest row is narrowest: the end index of each row. */
const balance = (widths: number[], space: number, rows: number): number[] => {
  const n = widths.length;
  const span = (i: number, j: number) => widths.slice(i, j).reduce((a, b) => a + b, 0) + space * (j - i - 1);
  const best: number[][] = Array.from({ length: rows + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: rows + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= rows; k++)
    for (let j = k; j <= n; j++)
      for (let i = k - 1; i < j; i++) {
        const v = Math.max(best[k - 1][i], span(i, j));
        if (v < best[k][j]) {
          best[k][j] = v;
          cut[k][j] = i;
        }
      }
  const ends: number[] = [];
  for (let k = rows, j = n; k > 0; k--) {
    ends.unshift(j);
    j = cut[k][j];
  }
  return ends;
};

/**
 * The places of a scatter for n letters: a loose grid's cells over the box, each a little off its middle. Shuffled, a
 * few turned sideways, preferring cells clear of `avoid`; or, `ordered`, taken in reading order (left to right, top to
 * bottom) and upright, so the scattered line can still be followed.
 */
const gridSpots = (n: number, box: Box, size: number, seed: number, ordered: boolean, avoid?: Box): Spot[] => {
  const r = rng(seed);
  const cells = Math.ceil(n * 1.35);
  const cols = Math.max(1, Math.round(Math.sqrt((cells * box.width) / box.height)));
  const rows = Math.max(1, Math.ceil(cells / cols));
  const cw = box.width / cols;
  const ch = box.height / rows;
  let order = Array.from({ length: cols * rows }, (_, i) => i);
  if (!ordered) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (avoid) {
      const pad = size * 0.1;
      const near = { x: avoid.x - pad, y: avoid.y - pad, width: avoid.width + 2 * pad, height: avoid.height + 2 * pad };
      const clear = (c: number) => !meets({ x: box.x + (c % cols) * cw, y: box.y + Math.floor(c / cols) * ch, width: cw, height: ch }, near);
      order = [...order.filter(clear), ...order.filter(c => !clear(c))];
    }
  }
  const scale = Math.min(1, (0.85 * Math.min(cw, ch)) / size);
  const jitter = ordered ? 0.15 : 0.3;
  return Array.from({ length: n }, (_, k) => {
    const c = order[k % order.length];
    const turn = !ordered && r() < 0.25 ? (r() < 0.5 ? -90 : 90) : 0;
    return {
      x: box.x + ((c % cols) + 0.5 + (r() - 0.5) * jitter) * cw,
      y: box.y + (Math.floor(c / cols) + 0.5 + (r() - 0.5) * jitter) * ch,
      turn,
      scale,
    };
  });
};

/** Places close to each letter's row place, each turned about half a turn: the letters tumble round as they land. */
const tumbleSpots = (letters: { x: number; y: number }[], box: Box, seed: number): Spot[] => {
  const r = rng(seed);
  return letters.map(l => ({
    x: l.x + (r() - 0.5) * box.width * 0.45,
    y: l.y + (r() - 0.5) * box.height * 0.55,
    turn: (r() < 0.5 ? -1 : 1) * (150 + r() * 60),
    scale: 1,
  }));
};

type Laid = { size: number; placed: { ch: string; x: number; y: number; w: number; hero: boolean }[]; block: Box };

/** A line's letters in rows, as big as they fit the box (never above `cap`). */
const layout = (words: Word[], box: Box, cap: number, o: Options, measure: Measure): Laid => {
  const U = 100;
  const text = (w: Word) => (o.caps ? w.text.toUpperCase() : w.text);
  const letters = words.map(w => graphemes(text(w)));
  const unit = letters.map(ls => ls.map(ch => measure(ch, U) / U));
  const widths = unit.map(ls => ls.reduce((a, b) => a + b, 0));
  const space = measure(' ', U) / U || 0.25;
  const pitch = pitchOf(o);
  // the row count that gives the biggest letters; the fewer rows of two nearly as big
  const tries: { size: number; ends: number[] }[] = [];
  for (let r = 1; r <= words.length; r++) {
    const ends = balance(widths, space, r);
    let widest = 0;
    let start = 0;
    for (const end of ends) {
      widest = Math.max(widest, widths.slice(start, end).reduce((a, b) => a + b, 0) + space * (end - start - 1));
      start = end;
    }
    tries.push({ size: Math.min(cap, box.width / Math.max(1e-6, widest), box.height / ((r - 1) * pitch + 1)), ends });
    if (r >= 8 && tries[r - 1].size < tries[r - 2].size) break;
  }
  const most = Math.max(...tries.map(t => t.size));
  const { size, ends } = tries.find(t => t.size >= 0.97 * most) ?? tries[0];
  const total = (ends.length - 1) * pitch * size + size;
  const top = box.y + (box.height - total) / 2;
  const placed: Laid['placed'] = [];
  let start = 0;
  ends.forEach((end, r) => {
    const rowWidth = (widths.slice(start, end).reduce((a, b) => a + b, 0) + space * (end - start - 1)) * size;
    const free = box.width - rowWidth;
    const step = ends.length > 1 ? r / (ends.length - 1) : 0;
    let x = box.x + (o.rows === 'left' ? 0 : o.rows === 'centre' ? free / 2 : free * step);
    for (let wi = start; wi < end; wi++) {
      if (wi > start) x += space * size;
      letters[wi].forEach((ch, li) => {
        const w = unit[wi][li] * size;
        if (ch.trim()) placed.push({ ch, x: x + w / 2, y: top + r * pitch * size + size / 2, w, hero: words[wi].hero });
        x += w;
      });
    }
    start = end;
  });
  const xs = placed.map(l => l.x - l.w / 2);
  const xe = placed.map(l => l.x + l.w / 2);
  const left = xs.length ? Math.min(...xs) : box.x;
  const block = { x: left, y: top, width: (xe.length ? Math.max(...xe) : box.x) - left, height: total };
  return { size, placed, block };
};

/** Every letter with its scatter places: in from a scatter of its own, out to one clear of the next line's rows. */
const scatterOf = (line: LyricLine, laid: Laid, box: Box, o: Options, nextBlock?: Box) => {
  const { size, placed } = laid;
  const seed = hash(`${line.id}|${line.text}`);
  const ordered = !o.assemble;
  const spots = (s: number, avoid?: Box): Spot[] =>
    o.scatter === 'tumble' ? tumbleSpots(placed, box, s) : gridSpots(placed.length, box, size, s, ordered, avoid);
  const inn = spots(seed);
  const out = ordered ? inn : spots(seed ^ 0x5bd1e995, nextBlock);
  const r = rng(seed + 7);
  const n = Math.max(1, placed.length);
  const start0 = ordered ? -Math.PI / 2 : r() * Math.PI * 2;
  const letters: Letter[] = placed.map((l, k) => ({
    ...l,
    inn: inn[k],
    out: out[k],
    // in reading order: clockwise from the top, all at one distance
    angle: ordered ? start0 + (k / n) * Math.PI * 2 : start0 + ((k + (r() - 0.5) * 0.5) / n) * Math.PI * 2,
    reach: ordered ? 0.92 : 0.55 + r() * 0.45,
    lag: r(),
    phase: r() * Math.PI * 2,
  }));
  // a ring round the middle of the box; letters on it small enough that they do not crowd
  const rx = box.width * 0.42;
  const ry = box.height * 0.42;
  const around = Math.PI * (rx + ry);
  const ringScale = Math.min(1, (0.8 * around) / (n * size * 0.75));
  return { letters, ring: { rx, ry, scale: ringScale } };
};

/**
 * A screen a line: its letters in tidy rows filling the region, each with its places in the scatter, and when they
 * fly in, hold, loosen and linger. A line with no text is left out; word times are not needed. An option of the wrong
 * kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cap = o.size * (region.width / 960);
  const timed = timeline(lines, o, manifest, fps);
  const laid = timed.map(s => layout(s.words, box, cap, o, measure));
  const screens = timed.map(({ line, idle, flight, land, exit, loose, gone }, i): Screen => {
    const { letters, ring } = scatterOf(line, laid[i], box, o, laid[i + 1]?.block);
    return { id: line.id, size: laid[i].size, letters, idle, flight, land, exit, loose, gone, box, block: laid[i].block, ring };
  });
  return { screens, o };
};

/** The moments the lines land in their rows (on the beat when it is locked): a video can react to them. */
export const hitsOf = (lines: LyricLine[], options: unknown, manifest: Manifest, fps = 30): Hit[] =>
  timeline(lines, trusted(options), manifest, fps).map(s => ({ t: s.land, strength: 0.7, lineId: s.line.id }));

/** Where a letter is in the scatter at song time t (the ring turns; grid letters sway a little). */
const scatterAt = (s: Screen, l: Letter, spot: Spot, t: number, o: Options): Spot => {
  if (o.scatter === 'orbit') {
    // the ring turns from where the line first shows, so a held line starts at the top
    const a = l.angle + (t - s.idle) * SPIN;
    const cx = s.box.x + s.box.width / 2;
    const cy = s.box.y + s.box.height / 2;
    const tilt = o.assemble ? Math.sin(l.phase) * 28 : Math.sin(l.phase) * 6;
    return {
      x: cx + Math.cos(a) * s.ring.rx * l.reach,
      y: cy + Math.sin(a) * s.ring.ry * l.reach,
      turn: tilt + Math.sin(t * 0.7 + l.phase) * (o.assemble ? 10 : 4),
      scale: s.ring.scale,
    };
  }
  const sway = s.size * spot.scale * 0.06;
  return {
    ...spot,
    x: spot.x + Math.sin(t * 1.1 + l.phase) * sway,
    y: spot.y + Math.cos(t * 0.9 + l.phase * 1.3) * sway,
    turn: spot.turn + (o.scatter === 'tumble' ? Math.sin(t * 1.3 + l.phase) * 8 : 0),
  };
};

/** How far one letter is into a flight of progress u (0..1), its lag taken into account. */
const lagged = (u: number, lag: number) => clamp((u - lag * STAGGER) / (1 - STAGGER));

/** How far the block is turned toward edge-on (0 face on, 1 edge-on) at t, for the flip: out in its pass's first half, in in the second. */
const flipOf = (s: Screen, t: number): number | null => {
  if (t < s.land) {
    const u = (t - s.flight) / Math.max(1e-6, s.land - s.flight);
    return u < 0.5 ? null : 1 - smooth((u - 0.5) / 0.5);
  }
  if (t < s.exit) return 0;
  const u = (t - s.exit) / Math.max(1e-6, s.loose - s.exit);
  return u >= 0.5 ? null : smooth(u / 0.5);
};

/** Every letter that shows at song time t, as it is drawn then. */
export const lettersAt = (p: StylePlan, t: number): LetterPose[] => {
  const { o } = p;
  const out: LetterPose[] = [];
  // the rows being read now: lingering letters crossing them are dimmer
  const reading = p.screens.filter(s => t >= s.flight && t < s.exit).map(s => s.block);
  for (const s of p.screens) {
    if (t < s.idle || t >= s.gone) continue;
    if (o.scatter === 'flip' && o.assemble) {
      if (t < s.flight) continue;
      const f = flipOf(s, t);
      if (f === null) continue;
      const sx = Math.max(0, Math.cos((f * Math.PI) / 2));
      if (sx <= 0.001) continue;
      const mid = s.block.x + s.block.width / 2;
      for (const l of s.letters)
        out.push({ ch: l.ch, cx: mid + (l.x - mid) * sx, cy: l.y, w: l.w, size: s.size, turn: 0, scale: 1, sx, opacity: 1, hero: l.hero, k: 0, screen: s.id });
      continue;
    }
    for (const l of s.letters) {
      let k: number;
      let opacity = 1;
      let spot = l.inn;
      let lingering = false;
      if (!o.assemble) {
        // held scatter: the letters never snap; they fade in, stay on their loose places in reading order, fade out
        k = 1;
        if (t < s.land) opacity = s.idle < s.flight ? clamp((t - s.idle) / FADE_IN) : clamp((t - s.flight) / Math.max(0.1, s.land - s.flight));
        else if (t >= s.exit) opacity = 1 - smooth((t - s.exit) / Math.max(1e-6, s.loose - s.exit));
      } else if (t < s.flight) {
        k = 1;
        opacity = clamp((t - s.idle) / FADE_IN);
      } else if (t < s.land) {
        const u = (t - s.flight) / Math.max(1e-6, s.land - s.flight);
        k = 1 - easeInOut(lagged(u, l.lag));
        // no idle before it: the letters fade in as they start to fly
        if (s.idle >= s.flight) opacity = clamp(u / 0.3);
        if (l.hero) k *= HERO_K;
      } else if (t < s.exit) {
        k = 0;
      } else if (t < s.loose) {
        const u = (t - s.exit) / Math.max(1e-6, s.loose - s.exit);
        spot = l.out;
        k = easeOut(lagged(u, 1 - l.lag));
        lingering = lingers(o);
        // out to the scatter, dimming to the linger as they go (or fading away when they do not linger)
        opacity = lingering ? lerp(1, LINGER, smooth(u)) : 1 - smooth((u - 0.5) / 0.5);
      } else {
        spot = l.out;
        k = 1;
        lingering = true;
        opacity = LINGER * clamp((s.gone - t) / LINGER_FADE);
      }
      if (opacity <= 0.001) continue;
      const at = scatterAt(s, l, spot, t, o);
      const amount = k * (o.assemble ? o.spread : 1);
      const scale = lerp(1, at.scale, k);
      const turn = at.turn * k;
      let cx = lerp(l.x, at.x, amount);
      let cy = lerp(l.y, at.y, amount);
      // keep the turned letter's upright box inside the box
      const [hw, hh] = half(l.w * scale, s.size * scale, turn);
      cx = hw * 2 >= s.box.width ? s.box.x + s.box.width / 2 : clamp(cx, s.box.x + hw, s.box.x + s.box.width - hw);
      cy = hh * 2 >= s.box.height ? s.box.y + s.box.height / 2 : clamp(cy, s.box.y + hh, s.box.y + s.box.height - hh);
      if (lingering && reading.some(b => b !== s.block && meets({ x: cx - hw, y: cy - hh, width: 2 * hw, height: 2 * hh }, b))) opacity *= CROSSING;
      out.push({ ch: l.ch, cx, cy, w: l.w, size: s.size, turn, scale, sx: 1, opacity, hero: l.hero, k, screen: s.id });
    }
  }
  return out;
};

/** Half the width and height of the upright box round a w × h box turned by `deg` degrees. */
const half = (w: number, h: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return [(w * c + h * s) / 2, (w * s + h * c) / 2];
};

/** The hairlines among the letters drawn: each scattered letter joined to the next of its line, as strong as the fainter of the two. */
export const linksAt = (p: StylePlan, poses: LetterPose[]): Link[] => {
  if (!p.o.hairlines) return [];
  const links: Link[] = [];
  for (let i = 1; i < poses.length; i++) {
    const a = poses[i - 1];
    const b = poses[i];
    if (a.screen !== b.screen) continue;
    const alpha = Math.min(a.k, b.k) * Math.min(a.opacity, b.opacity);
    if (alpha <= 0.02) continue;
    const mx = (a.cx + b.cx) / 2;
    const my = (a.cy + b.cy) / 2;
    // on the ring the line bows outward, as an arc; on a grid it is straight
    const bow = p.o.scatter === 'orbit' ? 0.35 : 0;
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    links.push({ x1: a.cx, y1: a.cy, x2: b.cx, y2: b.cy, qx: mx - dy * bow, qy: my + dx * bow, alpha });
  }
  return links;
};

/** What the style draws at song time t, in frame pixels: one box a letter that shows, the upright box round it as turned, scaled and squashed then. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  lettersAt(p, t).map(l => {
    const [hw, hh] = half(l.w * l.scale * l.sx, l.size * l.scale, l.turn);
    return { x: l.cx - hw, y: l.cy - hh, w: hw * 2, h: hh * 2, text: l.ch };
  });
