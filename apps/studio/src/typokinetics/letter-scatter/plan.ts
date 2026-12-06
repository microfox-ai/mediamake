// letter-scatter's plan: every letter of a line has a place in tidy rows and a place in the scatter (a loose grid, a
// turning ring, or close by and spun half a turn), and the line's times say when its letters fly in, hold still in their
// rows, and loosen again. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws
// `lettersAt` and `linksAt` for the current frame.
//
// At a handover one pass does both: the old line's letters fly out to the scatter while the new line's fly into their
// rows, and the new line lands on its start (or on the beat nearest it). A line's still, whole time in its rows is the
// reading time; only the next line's arrival cuts it short.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Hit, Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options } from './options.ts';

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
type Spot = { x: number; y: number; turn: number; scale: number };

export type Screen = {
  id: string;
  size: number;
  letters: Letter[];
  /** The letters show from `idle` (scattered, fading in), fly from `flight` and are in their rows at `land`. */
  idle: number;
  flight: number;
  land: number;
  /** They loosen from `exit` and are gone at `gone`. */
  exit: number;
  gone: number;
  /** The inner box the letters keep to, and its middle (the ring's middle). */
  box: Box;
  /** The ring's size and the letters' scale on it. */
  ring: { rx: number; ry: number; scale: number };
};
type Box = { x: number; y: number; width: number; height: number };
export type StylePlan = { screens: Screen[]; o: Options };

/** A letter as it is drawn at a moment: its middle, turn, scale and opacity, and how scattered it is (0 in its row). */
export type LetterPose = {
  ch: string;
  cx: number;
  cy: number;
  w: number;
  size: number;
  turn: number;
  scale: number;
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
const READ = 0.4;
/** The shortest flight in, s (a line that has to land late still flies). */
const LEAST_FLIGHT = 0.3;
/** Seconds the letters take to loosen and fade when no next line comes. */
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
/** A hero word's letters go only this far toward the scatter: they stay put while the others scatter. */
const HERO_K = 0.12;
/** The ring turns this many radians a second. */
const SPIN = 0.22;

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

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  if (!inRange(o.size, 20, 600)) o.size = d.size;
  if (!inRange(o.weight, 100, 900)) o.weight = d.weight;
  if (!o.font.trim()) o.font = d.font;
  o.scatter = oneOf(o.scatter, ['grid', 'orbit', 'spin-flip'], d.scatter);
  o.rows = oneOf(o.rows, ['left', 'centre', 'stair'], d.rows);
  if (!inRange(o.spread, 0, 1)) o.spread = d.spread;
  if (!inRange(o.flight, 0.1, 2)) o.flight = d.flight;
  if (!inRange(o.hold, 0, 5)) o.hold = d.hold;
  return o;
};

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

type Timed = { line: LyricLine; words: Word[]; idle: number; flight: number; land: number; exit: number; gone: number };

/** When every line's letters show, fly in, land, loosen and go. Lines with no text are left out. */
const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = beatsOf(manifest);
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const out: Timed[] = [];
  for (const line of shown) {
    const prev = out[out.length - 1];
    const snap = Math.max(0, snapOf(line.start, beats, o.beatLock));
    // the flight in ends on the snap, never before the line before has been still long enough to read
    const flight = Math.max(0, snap - o.flight, prev ? prev.land + READ : 0);
    const land = Math.max(snap, flight + Math.min(o.flight, LEAST_FLIGHT));
    out.push({ line, words: wordsOf(line), idle: flight, flight, land, exit: Infinity, gone: Infinity });
  }
  out.forEach((s, i) => {
    const next = out[i + 1];
    const last = s.words.length ? s.words[s.words.length - 1].start : s.line.start;
    const natural = Math.max(s.line.end, last + LAND, s.land) + dwellOf(s.words.length, o.hold);
    if (next && next.flight <= natural) {
      // a handover: the old letters fly out as the new ones fly in, gone when they land
      s.exit = Math.max(next.flight, s.land);
      s.gone = Math.max(next.land, s.exit + 0.2);
    } else {
      s.exit = natural;
      s.gone = natural + OUT;
    }
    s.gone = Math.min(s.gone, songEnd);
    s.exit = Math.min(s.exit, s.gone);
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

/** The places of a scatter for n letters: a loose grid's cells over the box, shuffled, each a little off its middle. */
const gridSpots = (n: number, box: Box, size: number, seed: number): Spot[] => {
  const r = rng(seed);
  const cells = Math.ceil(n * 1.35);
  const cols = Math.max(1, Math.round(Math.sqrt((cells * box.width) / box.height)));
  const rows = Math.max(1, Math.ceil(cells / cols));
  const cw = box.width / cols;
  const ch = box.height / rows;
  const order = Array.from({ length: cols * rows }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const scale = Math.min(1, (0.85 * Math.min(cw, ch)) / size);
  return Array.from({ length: n }, (_, k) => {
    const c = order[k % order.length];
    const turn = r() < 0.25 ? (r() < 0.5 ? -90 : 90) : 0;
    return {
      x: box.x + ((c % cols) + 0.5 + (r() - 0.5) * 0.3) * cw,
      y: box.y + (Math.floor(c / cols) + 0.5 + (r() - 0.5) * 0.3) * ch,
      turn,
      scale,
    };
  });
};

/** Places close to each letter's row place, each turned about half a turn: the letters tumble round as they land. */
const spinSpots = (letters: { x: number; y: number }[], box: Box, seed: number): Spot[] => {
  const r = rng(seed);
  return letters.map(l => ({
    x: l.x + (r() - 0.5) * box.width * 0.45,
    y: l.y + (r() - 0.5) * box.height * 0.55,
    turn: (r() < 0.5 ? -1 : 1) * (150 + r() * 60),
    scale: 1,
  }));
};

/** A line's letters in rows, as big as they fit the box (never above `cap`); every letter with its scatter places. */
const layout = (line: LyricLine, words: Word[], box: Box, cap: number, o: Options, measure: Measure) => {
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
  const placed: { ch: string; x: number; y: number; w: number; hero: boolean }[] = [];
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
  const seed = hash(`${line.id}|${line.text}`);
  const spots = (s: number): Spot[] => (o.scatter === 'spin-flip' ? spinSpots(placed, box, s) : gridSpots(placed.length, box, size, s));
  const inn = spots(seed);
  const out = spots(seed ^ 0x5bd1e995);
  const r = rng(seed + 7);
  const n = Math.max(1, placed.length);
  const start0 = r() * Math.PI * 2;
  const out2: Letter[] = placed.map((l, k) => ({
    ...l,
    inn: inn[k],
    out: out[k],
    angle: start0 + ((k + (r() - 0.5) * 0.5) / n) * Math.PI * 2,
    reach: 0.55 + r() * 0.45,
    lag: r(),
    phase: r() * Math.PI * 2,
  }));
  // a ring round the middle of the box; letters on it small enough that they do not crowd
  const rx = box.width * 0.42;
  const ry = box.height * 0.42;
  const around = Math.PI * (rx + ry);
  const ringScale = Math.min(1, (0.8 * around) / (n * size * 0.75));
  return { size, letters: out2, ring: { rx, ry, scale: ringScale } };
};

/**
 * A screen a line: its letters in tidy rows filling the region, each with its places in the scatter, and when they
 * fly in, hold and loosen. A line with no text is left out; word times are not needed. An option of the wrong kind
 * falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cap = o.size * (region.width / 960);
  const screens = timeline(lines, o, manifest, fps).map(({ line, words, idle, flight, land, exit, gone }): Screen => {
    const laid = layout(line, words, box, cap, o, measure);
    return { id: line.id, size: laid.size, letters: laid.letters, idle, flight, land, exit, gone, box, ring: laid.ring };
  });
  return { screens, o };
};

/** The moments the lines land in their rows (on the beat when it is locked): a video can react to them. */
export const hitsOf = (lines: LyricLine[], options: unknown, manifest: Manifest, fps = 30): Hit[] =>
  timeline(lines, trusted(options), manifest, fps).map(s => ({ t: s.land, strength: 0.7, lineId: s.line.id }));

/** Where a letter is in the scatter at song time t (the ring turns; grid letters sway a little). */
const scatterAt = (s: Screen, l: Letter, spot: Spot, t: number, o: Options): Spot => {
  if (o.scatter === 'orbit') {
    const a = l.angle + t * SPIN;
    const cx = s.box.x + s.box.width / 2;
    const cy = s.box.y + s.box.height / 2;
    return {
      x: cx + Math.cos(a) * s.ring.rx * l.reach,
      y: cy + Math.sin(a) * s.ring.ry * l.reach,
      turn: Math.sin(l.phase) * 28 + Math.sin(t * 0.7 + l.phase) * 10,
      scale: s.ring.scale,
    };
  }
  const sway = s.size * spot.scale * 0.06;
  return {
    ...spot,
    x: spot.x + Math.sin(t * 1.1 + l.phase) * sway,
    y: spot.y + Math.cos(t * 0.9 + l.phase * 1.3) * sway,
    turn: spot.turn + (o.scatter === 'spin-flip' ? Math.sin(t * 1.3 + l.phase) * 8 : 0),
  };
};

/** How far one letter is into a flight of progress u (0..1), its lag taken into account. */
const lagged = (u: number, lag: number) => clamp((u - lag * STAGGER) / (1 - STAGGER));

/** Every letter that shows at song time t, as it is drawn then. */
export const lettersAt = (p: StylePlan, t: number): LetterPose[] => {
  const { o } = p;
  const out: LetterPose[] = [];
  for (const s of p.screens) {
    if (t < s.idle || t >= s.gone) continue;
    for (const l of s.letters) {
      let k: number;
      let opacity = 1;
      let spot = l.inn;
      if (t < s.flight) {
        k = 1;
        opacity = clamp((t - s.idle) / FADE_IN);
      } else if (t < s.land) {
        const u = (t - s.flight) / Math.max(1e-6, s.land - s.flight);
        k = 1 - easeInOut(lagged(u, l.lag));
        // no idle before it: the letters fade in as they start to fly
        if (s.idle >= s.flight) opacity = clamp(u / 0.3);
      } else if (t < s.exit) {
        k = 0;
      } else {
        const u = (t - s.exit) / Math.max(1e-6, s.gone - s.exit);
        spot = l.out;
        // the old letters clear the rows in the first part of the pass, so the new ones land on an open space
        k = easeOut(lagged(Math.min(1, u * 1.6), 1 - l.lag));
        opacity = 1 - smooth((u - 0.5) / 0.5);
      }
      if (opacity <= 0.001) continue;
      // a hero word is in place first while the others gather round it; it leaves with them, clearing the rows for the next line
      if (l.hero && t < s.exit) k *= HERO_K;
      const at = scatterAt(s, l, spot, t, o);
      const amount = k * o.spread;
      const scale = lerp(1, at.scale, k);
      const turn = at.turn * k;
      let cx = lerp(l.x, at.x, amount);
      let cy = lerp(l.y, at.y, amount);
      // keep the turned letter's upright box inside the box
      const [hw, hh] = half(l.w * scale, s.size * scale, turn);
      cx = hw * 2 >= s.box.width ? s.box.x + s.box.width / 2 : clamp(cx, s.box.x + hw, s.box.x + s.box.width - hw);
      cy = hh * 2 >= s.box.height ? s.box.y + s.box.height / 2 : clamp(cy, s.box.y + hh, s.box.y + s.box.height - hh);
      out.push({ ch: l.ch, cx, cy, w: l.w, size: s.size, turn, scale, opacity, hero: l.hero, k, screen: s.id });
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

/** The hairlines at song time t: each scattered letter joined to the next of its line, fading as they gather into rows. */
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

/** What the style draws at song time t, in frame pixels: one box a letter that shows, the upright box round it as turned and scaled then. */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  lettersAt(p, t).map(l => {
    const [hw, hh] = half(l.w * l.scale, l.size * l.scale, l.turn);
    return { x: l.cx - hw, y: l.cy - hh, w: hw * 2, h: hh * 2, text: l.ch };
  });
