// jigsaw-cluster's plan: each line packed as a tight block of words of very different sizes (pack.ts), each word
// coming in at its own place as it is sung, the block whole and still to be read, then cleared as the next block's
// first word comes. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Hit, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, CASES, DIRS, ENTERS, FACE_HERO, HANDOVERS, HEROES, type Options } from './options.ts';
import { arrange, layout, readsInOrder, rowsOf, shortForms, signature, turned, type Cell as PackedCell, type Node, type Words } from './pack.ts';

/** Which face a word is set in. */
export type Face = 'word' | 'hero';
/** Measures a text in one of the two faces (the scene's); the tests use the plan's `measure` for both. */
export type FaceMeasure = (face: Face, text: string, size: number) => number;
export type JigsawInput = PlanInput<Options> & { measureFace?: FaceMeasure };

/** A word in its cell, in frame pixels before the block's turn: its box, its size, how it comes in and when. */
export type Cell = {
  text: string;
  index: number;
  hero: boolean;
  face: Face;
  /** 0 upright; 90 turned to read down, -90 to read up. */
  rot: number;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  /** When it is sung (its entrance is centred on it). */
  arrive: number;
  /** Its entrance runs from `in` for `enter` seconds. */
  in: number;
  /** Which side a smear comes from (-1 from the left or top of the text, 1 from the other end). */
  side: number;
  /** How much of the full entrance move this word gets, 0 to 1, so it stays inside the region. */
  amp: number;
};

/** A line as one block. */
export type Block = {
  id: string;
  lineId: string;
  cells: Cell[];
  /** The block's centre, which it turns about. */
  cx: number;
  cy: number;
  /** Its bounds before any turn. */
  bounds: { x: number; y: number; w: number; h: number };
  /** Degrees it is turned as it builds, and after its step. */
  tilt: number;
  stepTilt: number;
  /** When the step comes (Infinity: none). */
  stepAt: number;
  /** The first word's entrance starts. */
  from: number;
  /** The last word is in: the block is whole. */
  whole: number;
  /** The clear starts, and the block is gone. */
  out: number;
  to: number;
  /** How far a whip may carry it, px (to the region's edge), and which way. */
  room: number;
  whipDir: number;
  arrangement: string;
};

export type StylePlan = { blocks: Block[]; options: Options; enter: number; flash: number; region: Region };

/** A pop starts this much bigger than the word; a slam this much bigger, then dips below and settles. */
export const POP = 1.3;
export const SLAM = 1.6;
/** A smear starts this much stretched along the text, and this many of its own lengths aside. */
export const SMEAR_STRETCH = 1.6;
export const SMEAR_SHIFT = 0.45;
/** Frames a word's entrance takes. */
export const ENTER_FRAMES = 4;
/** Frames of the flash at a handover. */
export const FLASH_FRAMES = 2;
/** Seconds of the other handovers. */
export const FADE_TIME = 0.22;
export const WHIP_FRAMES = 5;
export const CIRCLE_TIME = 0.32;
/** A line of more words than this is set straight (a turned long block crowds its own rows). */
const MOST_TILTED = 6;
/** A line of more words than this has no sideways word (it would be too small to read). */
const MOST_FOR_SIDEWAYS = 9;
/** Arrangements tried for each line. */
const TRIES = 48;
/** Words with no times arrive over this share of their line's time. */
const SPREAD = 0.5;
/** A word may come this many seconds before it is sung, and a block may stay this long into the next line. */
export const LEAD = 0.2;
/** A line's words are all in this long before the next line starts, where LEAD allows. */
export const READY = 0.25;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const easeOut = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const easeIn = (u: number) => Math.pow(clamp(u), 2);

/** The options as plan trusts them: wrong kinds give the defaults, unknown choices too, numbers are held to a sane range. */
export const trusted = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 16, 800, DEFAULTS.size),
    font: o.font.trim() || DEFAULTS.font,
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    heroWeight: within(o.heroWeight, 100, 900, DEFAULTS.heroWeight),
    caps: inList(CASES, o.caps, DEFAULTS.caps),
    contrast: within(o.contrast, 1.5, 5, DEFAULTS.contrast),
    enter: inList(ENTERS, o.enter, DEFAULTS.enter),
    handover: inList(HANDOVERS, o.handover, DEFAULTS.handover),
    hero: inList(HEROES, o.hero, DEFAULTS.hero),
    rotate: {
      on: o.rotate.on,
      often: within(o.rotate.often, 0, 1, DEFAULTS.rotate.often),
      most: Math.round(within(o.rotate.most, 1, 2, DEFAULTS.rotate.most)),
      dir: inList(DIRS, o.rotate.dir, DEFAULTS.rotate.dir),
    },
    tilt: { most: within(o.tilt.most, 0, 15, DEFAULTS.tilt.most), step: within(o.tilt.step, 0, 8, DEFAULTS.tilt.step) },
    glow: within(o.glow, 0, 1, DEFAULTS.glow),
    hold: within(o.hold, 0, 10, DEFAULTS.hold),
    snap: within(o.snap, 0, 0.5, DEFAULTS.snap),
  };
};

/** The font a hero word is set in, and whether it is the second face. */
export const heroFontOf = (o: Pick<Options, 'font' | 'heroFont' | 'hero'>): string => o.heroFont.trim() || (o.hero === 'face' ? FACE_HERO : o.font);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.12, region.width * 0.05, region.height * 0.05);

/** A cell's height for a size-1 word: tight for capitals, room for ascenders and descenders in lower case. */
export const lineHeightOf = (caps: Options['caps']): number => (caps === 'all' ? 0.84 : 1.08);

/** Lower case letters and digits of a word, to find it again whatever its marks. */
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Which of the line's words its htmlText marks with <b>, else none. */
export const heroMarks = (line: LyricLine, words: string[]): boolean[] => {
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
  if (marked.length === words.length) return marked;
  // the html splits differently from the text: mark the words its bold parts name
  const named = new Set(
    [...html.matchAll(/<b>([\s\S]*?)<\/b>/gi)].flatMap(m =>
      m[1]
        .replace(/<[^>]*>/g, ' ')
        .split(/\s+/)
        .map(bare)
        .filter(Boolean),
    ),
  );
  return words.map(w => named.has(bare(w)));
};

/** The word that gets the biggest cell: the first hero word, else the longest word (the later one on a tie). */
export const keyWord = (words: string[], marks: boolean[]): number => {
  const first = marks.indexOf(true);
  if (first >= 0) return first;
  let best = 0;
  words.forEach((w, i) => {
    if ([...bare(w)].length >= [...bare(words[best])].length) best = i;
  });
  return best;
};

/** The song's beats, in order. */
const beatsOf = (manifest: Manifest): number[] =>
  (manifest.beats?.list ?? [])
    .map(b => (typeof b === 'number' ? b : (b as { t?: number }).t))
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
    .sort((a, b) => a - b);

/** The beat nearest t within `window` s, else t. */
export const snapTo = (t: number, beats: number[], window: number): number => {
  if (!(window > 0) || !beats.length) return t;
  let best = t;
  let gap = window + 1e-9;
  for (const b of beats) {
    const d = Math.abs(b - t);
    if (d <= gap) {
      gap = d;
      best = b;
    }
    if (b > t + window) break;
  }
  return best;
};

/**
 * When each word of a line is sung: its own time when the line's words are timed one a word, else spread evenly over
 * the first half of the line. With beats (and `snap` above 0) a word lands on a beat within `snap` s of its time when
 * that keeps the words in order and leaves it time to be read before the line ends.
 */
export const arrivals = (line: LyricLine, count: number, beats: number[], snap: number, frame: number): number[] => {
  const timed = line.words && line.words.length === count && line.words.every(w => Number.isFinite(w.start));
  const span = Math.max(0, line.end - line.start) * SPREAD;
  const raw = Array.from({ length: count }, (_, i) => (timed ? line.words![i].start : line.start + (count > 1 ? (i * span) / (count - 1) : 0)));
  const out: number[] = [];
  raw.forEach((t, i) => {
    const prev = i ? out[i - 1] : -Infinity;
    const s = snapTo(t, beats, snap);
    const ok = s >= prev + frame && s <= Math.max(t, line.end - 0.25);
    out.push(Math.max(ok ? s : t, prev));
  });
  return out;
};

/** The words of a line as the block shows them (capitals as the options ask). */
const shownText = (word: string, hero: boolean, caps: Options['caps']) => (caps === 'all' || (caps === 'hero' && hero) ? word.toLocaleUpperCase() : word);

/** The upright box around a rectangle turned by `deg` about (cx, cy), then moved by `ox`. */
const turnedBox = (corners: [number, number][], cx: number, cy: number, deg: number, ox = 0) => {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [px, py] of corners) {
    const x = cx + (px - cx) * cos - (py - cy) * sin + ox;
    const y = cy + (px - cx) * sin + (py - cy) * cos;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** A word's state at a moment: its scale along and across its text, its shift along its text (px), its opacity, its smear blur (px). */
export type WordState = { sx: number; sy: number; dx: number; opacity: number; blur: number };

/** A word's entrance at u (0 to 1 of it), for the kind of entrance and the word's own amplitude. */
export const entranceAt = (kind: Options['enter'], u: number, amp: number, side: number, length: number): WordState => {
  if (u >= 1) return { sx: 1, sy: 1, dx: 0, opacity: 1, blur: 0 };
  const e = easeOut(u);
  if (kind === 'pop') {
    const s = 1 + (POP - 1) * amp * (1 - e);
    return { sx: s, sy: s, dx: 0, opacity: clamp(0.15 + u * 1.6), blur: 0 };
  }
  if (kind === 'slam') {
    // big, down past its size, back to it
    const s = u < 0.6 ? 1 + (SLAM - 1) * amp * (1 - u / 0.6) - 0.06 * amp * easeIn(u / 0.6) : 1 - 0.06 * amp * (1 - (u - 0.6) / 0.4);
    return { sx: s, sy: s, dx: 0, opacity: clamp(0.4 + u * 2), blur: 0 };
  }
  // smear: stretched along its text and shifted from one side, sliding and shrinking into place
  const k = amp * (1 - e);
  return { sx: 1 + (SMEAR_STRETCH - 1) * k, sy: 1, dx: side * SMEAR_SHIFT * length * k, opacity: clamp(0.35 + u * 1.3), blur: length * 0.12 * k };
};

/** The corners of a cell's word in its state, before the block's turn: its text box scaled and shifted along its text, then turned with the word. */
const cornersOf = (c: Pick<Cell, 'x' | 'y' | 'w' | 'h' | 'rot'>, s: Pick<WordState, 'sx' | 'sy' | 'dx'>): [number, number][] => {
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const turnedWord = c.rot !== 0;
  const len = turnedWord ? c.h : c.w;
  const thick = turnedWord ? c.w : c.h;
  const hl = (len / 2) * s.sx;
  const ht = (thick / 2) * s.sy;
  const local: [number, number][] = [
    [-hl + s.dx, -ht],
    [hl + s.dx, -ht],
    [-hl + s.dx, ht],
    [hl + s.dx, ht],
  ];
  // turned 90 (reads down): along the text is down the frame; -90 (reads up): up the frame
  return local.map(([a, b]) => (c.rot === 90 ? [cx - b, cy + a] : c.rot === -90 ? [cx + b, cy - a] : [cx + a, cy + b]));
};

/** Whether a box lies inside a region (with a pixel to spare). */
const inside = (b: { x: number; y: number; w: number; h: number }, r: Region) => b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.width && b.y + b.h <= r.y + r.height;

type Candidate = { node: Node; cells: PackedCell[]; width: number; height: number; score: number; sig: string; miss: number };

/** The smallest word is never smaller than this share of the biggest… */
export const LEAST_OF_MOST = 0.3;
/** …nor than this share of the region's shorter side (unless the size cap is smaller). */
export const LEAST_OF_REGION = 0.05;
/** In a line of two or three words the key word is at least this many times the smallest. */
export const SHORT_CONTRAST = 1.6;

/**
 * The best arrangement of a line in a box, from TRIES seeded ones, the plain rows (the most even sizes) and, for two
 * or three words, the short forms. Hard rules first: the smallest word at least `floor` px and at least 0.3 of the
 * biggest, and in a short line the key word at least 1.6 times the smallest; of the arrangements that keep them, the
 * one with its words big, its sizes about `contrast` apart, its key word the biggest, the box well filled, and not
 * the same arrangement as the line before. When none keeps them, the one that misses them least (a long line in a
 * small region: the plain rows, its sizes even, as big as they fit).
 */
const choose = (
  words: Words,
  key: number,
  seed: string,
  box: { width: number; height: number },
  floor: number,
  cap: number,
  contrast: number,
  sideways: number,
  tilt: number,
  previous: string | undefined,
): Candidate => {
  const r = rng(hash(seed));
  const n = words.m.length;
  const a = (Math.abs(tilt) * Math.PI) / 180;
  const target = Math.min(contrast, 1 / LEAST_OF_MOST);
  const short = n >= 2 && n <= 3;
  const nodes: Node[] = [
    ...Array.from({ length: TRIES }, () => arrange(n, key, r, sideways)),
    ...Array.from({ length: Math.min(n, 8) }, (_, k) => rowsOf(words.m, k + 1)),
    ...shortForms(n, key),
  ];
  let best: Candidate | undefined;
  for (const node of nodes) {
    const unit = layout(node, words, 1);
    const unitH = Math.max(...unit.map(c => c.y + c.h));
    // the block at the width that fits the box (turned), no word above the cap
    const tw = Math.cos(a) + unitH * Math.sin(a);
    const th = Math.sin(a) + unitH * Math.cos(a);
    const biggest = Math.max(...unit.map(c => c.size));
    const width = Math.min(box.width / tw, box.height / th, cap / biggest);
    const sizes = unit.map(c => c.size * width);
    const least = Math.min(...sizes);
    const most = Math.max(...sizes);
    const keySize = sizes[unit.findIndex(c => c.i === key)];
    // how far it misses the hard rules (0: keeps them)
    const miss =
      Math.max(0, Math.log(floor / least)) +
      Math.max(0, Math.log((LEAST_OF_MOST * most) / least)) +
      (short ? Math.max(0, Math.log((SHORT_CONTRAST * least) / keySize)) : 0);
    const fill = (width * width * unitH) / (box.width * box.height);
    const sig = signature(node);
    const middle = [...sizes].sort((x, y) => x - y)[Math.floor(sizes.length / 2)];
    const score =
      // big words are good up to where the cap would flatten the sizes: past that, the contrast decides
      1.2 * Math.log(Math.min(middle, cap / Math.sqrt(target))) -
      2 * Math.abs(Math.log(most / least / target)) -
      // the key word stands out by its size
      3 * (1 - keySize / most) +
      0.8 * Math.log(Math.max(1e-6, fill)) -
      (sig === previous ? 1 : 0) -
      // a block that was to have a sideways word has one unless that costs its key word or its sizes too much
      (sideways && !turned(node) ? 0.8 : 0) +
      r() * 0.05;
    const better = !best || miss < best.miss - 1e-9 || (Math.abs(miss - best.miss) <= 1e-9 && score > best.score);
    if (better)
      best = { node, cells: unit.map(c => ({ ...c, x: c.x * width, y: c.y * width, w: c.w * width, h: c.h * width, size: c.size * width })), width, height: unitH * width, score, sig, miss };
  }
  return best!;
};

/**
 * A block a line: its words packed by `choose`, centred in the region less its edge, turned a little (short lines),
 * each word coming in at its sung time; whole for at least its reading time, then cleared by the handover, which
 * the next block's first word cuts short (the old block is gone as it comes). A line with no text is left out; word
 * times, beats and hero marks are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure, measureFace }: JigsawInput): StylePlan => {
  const o = trusted(options);
  const frame = 1 / fps;
  const fm: FaceMeasure = measureFace ?? ((_face, text, size) => measure(text, size));
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  const beats = beatsOf(manifest);
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const enter = ENTER_FRAMES * frame;
  const lh = lineHeightOf(o.caps);
  const hfont = heroFontOf(o);
  const heroFace = o.hero === 'face' || hfont !== o.font;

  const floor = Math.min(LEAST_OF_REGION * Math.min(region.width, region.height), o.size);
  const clear = o.handover === 'flash' ? FLASH_FRAMES * frame : o.handover === 'fade' ? FADE_TIME : o.handover === 'whip' ? WHIP_FRAMES * frame : CIRCLE_TIME;

  // first the words and their times. A line's words may come up to LEAD s before they are sung, so that they are all
  // in READY s before the next line starts (the later words lead more, the first not at all, unless it is alone)
  const sung = shown.map(line => {
    const texts = line.text.split(/\s+/).filter(Boolean);
    let marks = heroMarks(line, texts);
    // a line whose words are all marked has no word that stands out by its mark
    if (marks.every(Boolean)) marks = marks.map(() => false);
    return { line, texts, marks, times: arrivals(line, texts.length, beats, o.snap, frame) };
  });
  const prepared = sung.map((p, i) => {
    const n = p.times.length;
    const nextStart = sung[i + 1]?.times[0] ?? Infinity;
    // and, where the next line comes soon, early enough that with the next block held up to LEAD s the block is whole
    // for its full dwell (the two LEADs between them: never more than LEAD s either way)
    const read = Math.max(1, 0.3 + 0.12 * n);
    const want = Math.max(p.times[n - 1] - (nextStart - READY), p.times[n - 1] + enter + read - (nextStart + LEAD));
    const lead = clamp(want, 0, LEAD);
    const led = p.times.map((t, j) => t - lead * (n > 1 ? j / (n - 1) : 1));
    return { ...p, led, natural: Math.max(0, led[0] - enter / 2) };
  });

  const blocks: Block[] = [];
  let previous: string | undefined;
  // a block may hold up to LEAD s into the next line, which then starts that much late (its words arrive as it does)
  let from = prepared[0]?.natural ?? 0;
  prepared.forEach(({ line, texts, marks, led }, li) => {
    const n = texts.length;
    const arrive: number[] = [];
    led.forEach((t, j) => arrive.push(Math.max(t, from + enter / 2, j ? arrive[j - 1] : -Infinity)));
    const whole = arrive[n - 1] + enter / 2;
    const read = Math.max(1, 0.3 + 0.12 * n);
    const natural = Math.max(line.end + o.hold, whole + read) + clear;
    const next = prepared[li + 1];
    // the next block starts once this one has been read, but no more than LEAD s after its own time
    const nextFrom = next ? Math.max(from + frame, clamp(whole + read, next.natural, next.natural + LEAD)) : Infinity;
    const blockFrom = from;
    from = nextFrom;
    // its clear: after its dwell when there is time; else it starts as the next block does and is over by the time
    // that block's first word is in (one pass), a flash keeping its two frames
    const flash = o.handover === 'flash';
    const out0 = natural <= nextFrom ? natural - clear : Math.max(whole, Math.min(nextFrom, natural - clear));
    const end = natural <= nextFrom ? natural : Math.min(out0 + clear, Math.max(nextFrom + Math.min(clear, enter), out0 + (flash ? clear : 0)));
    const to = Math.min(end, songEnd);
    const out = Math.min(Math.max(blockFrom, out0), to);
    if (!(to > blockFrom)) return;

    const seed = `${o.seed}|${line.text}|${li}`;
    const r = rng(hash(`${seed}|look`));
    const shownTexts = texts.map((w, i) => shownText(w, marks[i], o.caps));
    const faces: Face[] = marks.map(h => (h && heroFace ? 'hero' : 'word'));
    const words: Words = { m: shownTexts.map((t, i) => fm(faces[i], t, 100) / 100), lh };
    const key = keyWord(texts, marks);
    const tilted = n <= MOST_TILTED;
    const tilt = tilted ? (r() < 0.5 ? -1 : 1) * o.tilt.most * (0.5 + 0.5 * r()) : 0;
    const step = tilted ? (tilt >= 0 ? -1 : 1) * o.tilt.step : 0;
    const sideways = o.rotate.on && n >= 3 && n <= MOST_FOR_SIDEWAYS && r() < o.rotate.often ? o.rotate.most : 0;
    const pick = choose(words, key, seed, box, floor, o.size, o.contrast, sideways, Math.abs(tilt) + Math.abs(step), previous);
    previous = pick.sig;
    // with no mark, the block's biggest word (the key word on a tie) is its hero
    const heroes = marks.some(Boolean)
      ? marks
      : (() => {
          const most = Math.max(...pick.cells.map(c => c.size));
          const big = pick.cells.find(c => c.i === key && c.size >= most * 0.999) ?? pick.cells.find(c => c.size >= most * 0.999)!;
          return texts.map((_, i) => i === big.i);
        })();

    // centred in the box
    const bx = box.x + (box.width - pick.width) / 2;
    const by = box.y + (box.height - pick.height) / 2;
    const cx = bx + pick.width / 2;
    const cy = by + pick.height / 2;
    const rotOf = (rot: boolean) => (rot ? (o.rotate.dir === 'up' ? -90 : 90) : 0);

    // the step comes once the block has been whole a while, if it is still standing then
    const stepAt = step && whole + Math.min(0.5, read * 0.4) < out ? whole + Math.min(0.5, read * 0.4) : Infinity;

    const cells: Cell[] = pick.cells.map(pc => {
      const i = pc.i;
      const rot = rotOf(pc.rot);
      const c = { x: bx + pc.x, y: by + pc.y, w: pc.w, h: pc.h, rot };
      const side = hash(`${seed}|side|${i}`) % 2 ? 1 : -1;
      const length = rot ? c.h : c.w;
      // the most of the entrance move that keeps the word inside the region, found by halving
      let lo = 0;
      let hi = 1;
      const fits = (amp: number) => inside(turnedBox(cornersOf(c, entranceAt(o.enter, 0, amp, side, length)), cx, cy, tilt), region);
      if (fits(1)) lo = 1;
      else for (let k = 0; k < 12; k++) (fits((lo + hi) / 2) ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2));
      return {
        text: shownTexts[i],
        index: i,
        hero: heroes[i],
        face: faces[i],
        ...c,
        size: pc.size,
        arrive: arrive[i],
        in: Math.max(0, arrive[i] - enter / 2),
        side,
        amp: lo,
      };
    });

    // how far a whip may carry the block before it leaves the region
    const whipDir = hash(`${seed}|whip`) % 2 ? 1 : -1;
    const turnedBounds = turnedBox(
      [
        [bx, by],
        [bx + pick.width, by],
        [bx, by + pick.height],
        [bx + pick.width, by + pick.height],
      ],
      cx,
      cy,
      Math.abs(tilt) + Math.abs(step),
    );
    const room = Math.max(0, whipDir > 0 ? region.x + region.width - (turnedBounds.x + turnedBounds.w) - 1 : turnedBounds.x - region.x - 1);

    blocks.push({
      id: `${line.id}`,
      lineId: line.id,
      cells,
      cx,
      cy,
      bounds: { x: bx, y: by, w: pick.width, h: pick.height },
      tilt,
      stepTilt: tilt + step,
      stepAt,
      from: blockFrom,
      whole,
      out,
      to,
      room,
      whipDir,
      arrangement: pick.sig,
    });
  });
  return { blocks, options: o, enter, flash: FLASH_FRAMES * frame, region };
};

/** The block's turn at t: its tilt, stepping (over 3 frames' worth) once it has stood whole a while. */
export const tiltAt = (p: StylePlan, b: Block, t: number): number => {
  if (t < b.stepAt) return b.tilt;
  const u = clamp((t - b.stepAt) / (p.enter * 0.75));
  return b.tilt + (b.stepTilt - b.tilt) * easeOut(u);
};

/** A word as it is drawn at a moment. */
export type Drawn = {
  block: Block;
  cell: Cell;
  state: WordState;
  /** The block's turn, and its shift sideways (a whip), px. */
  tilt: number;
  ox: number;
  /** The clear's progress, 0 to 1 (0 before it starts). */
  clear: number;
  /** The flash: the words in the accent colour. */
  flash: boolean;
  /** A circle wipe's radius about the block's centre (Infinity: none). */
  radius: number;
};

/** The words that show at song time t. */
export const wordsAt = (p: StylePlan, t: number): Drawn[] => {
  const o = p.options;
  const out: Drawn[] = [];
  for (const b of p.blocks) {
    if (t < b.from || t >= b.to) continue;
    const clear = t >= b.out ? clamp((t - b.out) / Math.max(1e-6, b.to - b.out)) : 0;
    const clearing = t >= b.out;
    const tilt = tiltAt(p, b, t);
    const ox = clearing && o.handover === 'whip' ? b.whipDir * b.room * easeIn(clear) : 0;
    const R = Math.hypot(b.bounds.w, b.bounds.h) / 2 + 2;
    const radius = clearing && o.handover === 'circle' ? R * (1 - easeIn(clear)) : Infinity;
    const flash = clearing && o.handover === 'flash';
    for (const c of b.cells) {
      if (t < c.in) continue;
      const length = c.rot ? c.h : c.w;
      const s = entranceAt(o.enter, (t - c.in) / p.enter, c.amp, c.side, length);
      let opacity = s.opacity;
      if (clearing && o.handover === 'fade') opacity *= 1 - clear;
      if (clearing && o.handover === 'whip') opacity *= 1 - 0.85 * clear;
      if (radius !== Infinity) {
        // a word wholly outside the closing circle is gone
        const nx = clamp(b.cx, c.x, c.x + c.w);
        const ny = clamp(b.cy, c.y, c.y + c.h);
        if (Math.hypot(nx - b.cx, ny - b.cy) >= radius) continue;
      }
      if (opacity <= 0) continue;
      out.push({ block: b, cell: c, state: { ...s, opacity, blur: s.blur + (clearing && o.handover === 'whip' ? length * 0.15 * clear : 0) }, tilt, ox, clear, flash, radius });
    }
  }
  return out;
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the upright box around it with
 * its entrance (scale, stretch, shift), its turn and the block's turn and shift of that moment; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  wordsAt(p, t).map(d => ({ ...turnedBox(cornersOf(d.cell, d.state), d.block.cx, d.block.cy, d.tilt, d.ox), text: d.cell.text }));

/** The cells of a block, as packed (before any turn), in the order the words come: for the reading-order test. */
export const cellsOf = (b: Block) => [...b.cells].sort((a, c) => a.index - c.index);

/** Whether a block's words read in the line's order (pack.ts). */
export const blockReadsInOrder = (b: Block): boolean => readsInOrder(b.cells.map(c => ({ i: c.index, x: c.x, y: c.y, w: c.w, h: c.h })));

/** The moments the style lands: each block's first word, and each hero word harder. */
export const hitsOf = (p: StylePlan): Hit[] =>
  p.blocks
    .flatMap(b => b.cells.filter(c => c.index === 0 || c.hero).map(c => ({ t: c.arrive, strength: c.hero ? 1 : 0.5, lineId: b.lineId })))
    .sort((a, b) => a.t - b.t);
