// canvas-travel's plan: every phrase of a stretch of singing is set once on one big canvas, at its own angle and size,
// beside the phrases before it and never over them; a camera (one move, turn and zoom of the whole canvas) rests on the
// phrase being sung, level and filling the region, and travels to the next one. Earlier phrases stay where they were,
// fainter, cropped by the region's edge. When the singing stops (a gap, a new section) the canvas clears and the next
// stretch starts a new one. Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in
// measure. index.tsx draws `framesAt(plan, t)`.
import type { LyricLine, Section } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { sectionOf } from '../sections.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, ENTRANCES, LAYOUTS, MOVES, type Options } from './options.ts';

/** A word of a phrase as it sits in its phrase, in canvas units from the phrase's centre (unturned): its box's top left. */
export type Piece = {
  text: string;
  x: number;
  y: number;
  w: number;
  size: number;
  hero: boolean;
  /** Where each of its letters starts, from its left edge (the last entry is its width). */
  letters: number[];
  /** When its entrance starts and how long it takes (0: it is there with its phrase). */
  from: number;
  len: number;
};
/** A giant copy of a phrase's key word round it (decoration: no box), its centre in canvas units. */
export type Copy = { text: string; x: number; y: number; w: number; size: number; angle: number; mirror: boolean };
/** One phrase on the canvas, and when the camera comes to it. */
export type Block = {
  id: string;
  lineId: string;
  /** Its run (a stretch of singing on one canvas) and its place in it. */
  run: number;
  index: number;
  pieces: Piece[];
  /** Its size (unturned), centre and angle on the canvas (degrees), and the camera's zoom at rest on it (px a unit). */
  w: number;
  h: number;
  cx: number;
  cy: number;
  angle: number;
  k: number;
  /** When the camera sets off towards it, how long the travel takes, and when the phrase is whole (arrived, at rest). */
  at: number;
  len: number;
  whole: number;
  /** When its first word is sung. */
  sung: number;
  /** When the camera leaves it (the next travel, or its run's exit). */
  leave: number;
  /** Which way the canvas keeps turning while it is read. */
  turn: 1 | -1;
  copies: Copy[];
};
/** A stretch of singing on one canvas: its phrases (indices into blocks), and how it clears (from `exit`, over `exitLen`). */
export type Run = { blocks: number[]; from: number; exit: number; exitLen: number };
export type StylePlan = { blocks: Block[]; runs: Run[]; o: Options; region: Region; cx: number; cy: number; fps: number; end: number };
/** The camera: the canvas point at the region's centre, the canvas's turn (degrees) and its zoom (px a canvas unit). */
export type Camera = { x: number; y: number; angle: number; k: number };

/** Where the song is faster than reading, a phrase is still whole at least this long. */
export const MIN_UP = 0.25;
/** How far the camera may set off before a phrase's first word, or stay into the next one's time. */
export const LATITUDE = 0.2;
/** A phrase's reading time: 0.3 s and 0.12 s a word. */
export const readOf = (words: number) => 0.3 + 0.12 * words;
/** After a phrase's line ends (or its reading time), how long the camera may wait for the next before the canvas clears. */
export const RUN_GAP = 1.5;
/** Seconds the canvas takes to clear when the singing stops. */
export const CLEAR = 0.45;
/** Most words in a phrase cut from a long line (a joined one may hold more). */
const MAX_WORDS = 5;
/** A line of this many words or fewer is one phrase. */
const ONE_PHRASE = 6;
/** A marked word's row is this many times the others' size. */
export const HERO = 1.45;
/** The share of the region's height the line being read may fill, leaving room above and below for earlier lines. */
const FILL_H = 0.5;
/** Canvas units of a phrase's row as it is first laid out (the measure's size). */
const UNIT = 100;
/** The angles a phrase may lie at on the canvas, with how often each is picked. */
const ANGLES = [0, 12, -12, 30, -30, 90, -90];
const ANGLE_WEIGHTS = [3, 2, 2, 1.5, 1.5, 1.2, 1.2];
/** The largest the canvas turns while a line is read (degrees) and grows, at drift 1. */
export const DRIFT_TURN = 1.5;
export const DRIFT_GROW = 0.02;
/** A word's entrance in `slide` and `flip`: it starts this long before it is sung, and takes ENTER. */
const AHEAD = 0.1;
const ENTER = 0.15;
const DEG = Math.PI / 180;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Gentle in and out, so most frames of a travel show the canvas moving. */
const ease = (p: number) => (1 - Math.cos(Math.PI * clamp(p))) / 2;

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    size: within(o.size, 0.08, 0.6, DEFAULTS.size),
    layout: inList(LAYOUTS, o.layout, DEFAULTS.layout),
    camera: {
      move: inList(MOVES, o.camera.move, DEFAULTS.camera.move),
      travel: within(o.camera.travel, 0.1, 1.2, DEFAULTS.camera.travel),
      drift: within(o.camera.drift, 0, 1, DEFAULTS.camera.drift),
    },
    earlier: within(o.earlier, 0.15, 0.7, DEFAULTS.earlier),
    keep: Math.round(within(o.keep, 1, 10, DEFAULTS.keep)),
    words: inList(ENTRANCES, o.words, DEFAULTS.words),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 6, region.height / 6);

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
/** Small connecting words: never a phrase's key word while it has another. */
const STOP = new Set(
  'a an the and or but nor so yet of to in on at by for from with as into over up down out off i im ive me my you your we our us he him his she her it its they them their is am are was were be been do does did have has had will would can could not no just that this these those there here then than what when where who why how all oh ooh yeah hey la na'.split(
    ' ',
  ),
);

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
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (norm(w)) set.add(norm(w));
    out = words.map(w => set.has(norm(w)));
  }
  return out.every(Boolean) ? none : out;
};

/** A phrase's key word (for the copies round it): its first marked word, else its longest word that is not a small one, else its longest. */
export const keyWordOf = (words: string[], marks: boolean[]): number => {
  const marked = marks.indexOf(true);
  if (marked >= 0) return marked;
  let best = -1;
  for (let i = 0; i < words.length; i++) {
    const ok = !STOP.has(norm(words[i]));
    const better = best < 0 || (ok && STOP.has(norm(words[best]))) || ((ok || STOP.has(norm(words[best]))) && [...norm(words[i])].length > [...norm(words[best])].length);
    if (better) best = i;
  }
  return Math.max(0, best);
};

/** A long line cut into phrases of at most MAX_WORDS, as even as can be, a cut moved by one to sit after a comma or a stop. */
export const phrasesOf = (words: string[]): [number, number][] => {
  const n = words.length;
  if (n <= ONE_PHRASE) return [[0, n]];
  const k = Math.ceil(n / MAX_WORDS);
  const cuts: number[] = [];
  for (let i = 1; i < k; i++) {
    let c = Math.round((i * n) / k);
    const stop = (j: number) => j > 0 && j < n && /[,.;:!?]$/.test(words[j - 1]);
    if (!stop(c)) {
      if (stop(c + 1) && c + 1 - (cuts.at(-1) ?? 0) <= MAX_WORDS) c += 1;
      else if (stop(c - 1) && c - 1 > (cuts.at(-1) ?? 0)) c -= 1;
    }
    cuts.push(c);
  }
  const edges = [0, ...cuts, n];
  return edges.slice(1).map((b, i) => [edges[i], b] as [number, number]).filter(([a, b]) => b > a);
};

/** A phrase laid out at row size s, rows no wider than `omega`: left aligned, marked words on rows of their own at HERO times. */
const layBlock = (words: string[], marks: boolean[], s: number, omega: number, measure: Measure) => {
  type Row = { words: number[]; size: number; hero: boolean };
  const rows: Row[] = [];
  for (let i = 0; i < words.length; ) {
    const hero = marks[i];
    let j = i;
    while (j < words.length && marks[j] === hero) j++;
    const size = hero ? s * HERO : s;
    let cur: number[] = [];
    for (let q = i; q < j; q++) {
      if (cur.length && measure([...cur, q].map(x => words[x]).join(' '), size) > omega) {
        rows.push({ words: cur, size, hero });
        cur = [q];
      } else cur.push(q);
    }
    if (cur.length) rows.push({ words: cur, size, hero });
    i = j;
  }
  const pieces: Omit<Piece, 'from' | 'len'>[] = [];
  let y = 0;
  let w = 0;
  rows.forEach((r, ri) => {
    if (ri) y += 0.1 * s;
    r.words.forEach((q, k) => {
      const before = r.words.slice(0, k).map(x => words[x]).join(' ');
      const x = k ? measure(`${before} `, r.size) : 0;
      const ww = measure(words[q], r.size);
      const chars = [...words[q]];
      const letters = [...chars.map((_, c) => (c ? measure(chars.slice(0, c).join(''), r.size) : 0)), ww];
      pieces.push({ text: words[q], x, y, w: ww, size: r.size, hero: r.hero, letters });
      w = Math.max(w, x + ww);
    });
    y += r.size;
  });
  const h = y;
  return { pieces: pieces.map(p => ({ ...p, x: p.x - w / 2, y: p.y - h / 2 })), w, h, rows: rows.length, top: Math.max(...rows.map(r => r.size)) };
};

/**
 * A phrase at canvas row size s, wrapped so that, fitted level into the box with room for the drift, its rows come out
 * as big as they can (a little less for each extra row), no bigger than `maxRow` px: its pieces, size and the camera's
 * zoom at rest on it. A phrase whose rows would fall under the floor loses its bigger marked words first.
 */
const fitBlock = (words: string[], marks: boolean[], s: number, box: { width: number; height: number }, maxRow: number, floor: number, drift: number, measure: Measure) => {
  const d = DRIFT_TURN * drift * DEG;
  const grow = 1 + DRIFT_GROW * drift;
  const tryMarks = (mk: boolean[]) => {
    const longest = Math.max(...words.map((w, i) => measure(w, mk[i] ? s * HERO : s)));
    const full = measure(words.join(' '), mk.some(Boolean) ? s * HERO : s);
    let best: (ReturnType<typeof layBlock> & { k: number; score: number }) | null = null;
    for (let q = 0; q <= 10; q++) {
      const omega = longest + ((full - longest) * q) / 10 + 1e-6;
      const l = layBlock(words, mk, s, omega, measure);
      const aw = (l.w * Math.cos(d) + l.h * Math.sin(d)) * grow;
      const ah = (l.w * Math.sin(d) + l.h * Math.cos(d)) * grow;
      const k = Math.min(box.width / Math.max(aw, 1e-6), box.height / Math.max(ah, 1e-6), maxRow / l.top);
      const score = k * s * (1 - 0.05 * l.rows);
      if (!best || score > best.score + 1e-9) best = { ...l, k, score };
    }
    return best!;
  };
  const withMarks = tryMarks(marks);
  return marks.some(Boolean) && withMarks.k * s < floor ? tryMarks(marks.map(() => false)) : withMarks;
};

type Rect = { cx: number; cy: number; w: number; h: number; angle: number };
const cornersOf = (r: Rect): [number, number][] => {
  const c = Math.cos(r.angle * DEG);
  const s = Math.sin(r.angle * DEG);
  return [
    [-r.w / 2, -r.h / 2],
    [r.w / 2, -r.h / 2],
    [r.w / 2, r.h / 2],
    [-r.w / 2, r.h / 2],
  ].map(([x, y]) => [r.cx + x * c - y * s, r.cy + x * s + y * c]);
};
/** Whether `b`'s corners, seen level in `a`'s frame, reach into `a` grown by `pad` on every side. */
const reaches = (a: Rect, b: Rect, pad: number) => {
  const c = Math.cos(-a.angle * DEG);
  const s = Math.sin(-a.angle * DEG);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [px, py] of cornersOf(b)) {
    const dx = px - a.cx;
    const dy = py - a.cy;
    const x = dx * c - dy * s;
    const y = dx * s + dy * c;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return x1 > -a.w / 2 - pad && x0 < a.w / 2 + pad && y1 > -a.h / 2 - pad && y0 < a.h / 2 + pad;
};
/** Clear of every obstacle: neither reaches into the other's band, seen level in either's frame. */
const clearOf = (r: Rect, obstacles: { rect: Rect; pad: number }[]) => obstacles.every(o => !reaches(r, o.rect, o.pad) && !reaches(o.rect, r, o.pad));

/** The nearest place along the direction `dir` (degrees on the canvas) from (ox, oy) where `r` is clear of the obstacles. */
const nearestAlong = (r: Omit<Rect, 'cx' | 'cy'>, ox: number, oy: number, dir: number, obstacles: { rect: Rect; pad: number }[]) => {
  const ux = Math.cos(dir * DEG);
  const uy = Math.sin(dir * DEG);
  const at = (d: number): Rect => ({ ...r, cx: ox + ux * d, cy: oy + uy * d });
  const step = Math.max(1, 0.1 * (r.w + r.h));
  let d = 0;
  for (let i = 0; i < 400 && !clearOf(at(d), obstacles); i++) d += step;
  let lo = Math.max(0, d - step);
  let hi = d;
  for (let i = 0; i < 8 && d > 0; i++) {
    const mid = (lo + hi) / 2;
    if (clearOf(at(mid), obstacles)) hi = mid;
    else lo = mid;
  }
  return { d: hi, ...at(hi) };
};

type Draft = { id: string; lineId: string; words: string[]; marks: boolean[]; sungs: number[]; sung: number; end: number; read: number; seed: number; section: string | null };

/** When a phrase whole from `whole` is left: as the next arrives (`nextAt`) when that is not long after its hold, else at its hold's end. */
export const leaveAt = (whole: number, read: number, end: number, nextAt: number): { at: number; handed: boolean } => {
  const ideal = Math.min(Math.max(end, whole + Math.max(1, read)), Math.max(end, whole + read) + RUN_GAP);
  return nextAt <= Math.max(end, whole + read) + RUN_GAP ? { at: Math.max(nextAt, whole), handed: true } : { at: ideal, handed: false };
};

/**
 * The canvas and the camera's path for the whole song. Each line with text is one phrase, or (over six words) phrases of
 * up to five; a phrase too quick to be read joins its neighbour. Phrases follow each other at their first words; the
 * camera sets off up to LATITUDE before or after one to give it, or the one before, its reading time, travels for
 * `camera.travel` (at most a third of the time to the next, at least 3 frames, less where only that keeps the phrase
 * whole MIN_UP, or has it on screen within LATITUDE of its first word however fast the phrases come), and rests on it,
 * drifting slightly, until it sets off to the next. Consecutive phrases share a canvas
 * (a run) until the singing stops for more than RUN_GAP after a phrase's line, or the section changes: then the canvas
 * clears (in CLEAR, or in the next run's arrival when that comes at once) and the next run is a new canvas. Nothing shows
 * before 0 s or on the song's last frame. An option of the wrong kind falls back to its default.
 */
export const plan = (input: PlanInput<Options>): StylePlan => {
  const first = planWith(input, null);
  const caps = lateTravels(first);
  return caps.size ? planWith(input, caps) : first;
};

/**
 * The phrases the camera reaches too late: their first word not whole on screen LATITUDE after it is sung, because the camera set off
 * late (held back behind the phrase before) or the travel to them takes that long. Each with the longest travel that
 * has it there in time. A phrase the camera has on screen in time keeps its travel: on an ordinary song that is all
 * of them, or nearly.
 */
const lateTravels = (p: StylePlan): Map<string, number> => {
  const caps = new Map<string, number>();
  for (const b of p.blocks) {
    const latest = b.sung + LATITUDE;
    let seen = false;
    for (let f = Math.floor(b.at * p.fps); f / p.fps <= latest + 1e-6 && !seen; f++) {
      const t = f / p.fps;
      if (t < b.at) continue;
      for (const frame of framesAt(p, t)) {
        const own = frame.shown.find(x => x.block === b);
        // its first word, whole inside the region (as one box, or every letter of it)
        if (own && b.pieces[0] && blockBoxes(p, frame.camera, b, own.strength, t, b.pieces[0]).map(x => x.text).join('') === b.pieces[0].text) seen = true;
      }
    }
    // (a phrase held back to the cap itself cuts in: no travel is short enough)
    if (!seen) caps.set(b.id, latest - b.at >= 1 / p.fps ? latest - b.at : 0);
  }
  return caps;
};

/** The plan, with the travel to some phrases cut short (`caps`, by phrase id): see `plan`. */
const planWith = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>, caps: Map<string, number> | null): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region);
  const inset = edge * 1.5;
  // the line being read fills the width, and at most FILL_H of the height: the rest is room for the earlier lines
  const box = { width: Math.max(1, region.width - 2 * inset), height: Math.max(1, FILL_H * (region.height - 2 * inset)) };
  const minSide = Math.min(region.width, region.height);
  const floor = 0.045 * minSide;
  const maxRow = Math.max(floor, o.size * minSide);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const sections: Section[] = Array.isArray(manifest.sections) ? manifest.sections : [];
  const travelFor = (gap: number) => Math.max(3 / fps, Math.min(o.camera.travel, gap / 3));
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const firstSung = (l: LyricLine) => Math.max(l.start, Number.isFinite(l.words?.[0]?.start) ? l.words[0].start : l.start);

  const drafts: Draft[] = [];
  shown.forEach((line, li) => {
    const nextLine = shown[li + 1];
    const nextLineAt = nextLine ? firstSung(nextLine) + LATITUDE : Infinity;
    const raw = line.text.split(/\s+/).filter(Boolean);
    const n = raw.length;
    const disp = raw.map(w => {
      // straight and curly double quotes and a trailing comma, semicolon or colon are left off; a stop, ! and ? stay
      const clean = w.replace(/["“”]/g, '').replace(/[,;:]+$/, '') || w;
      return o.caps ? clean.toLocaleUpperCase() : clean;
    });
    const marks = marksOf(line, raw);
    const timed = line.words?.length === n && line.words.every(w => Number.isFinite(w.start));
    let last = line.start;
    const sungAt = raw.map((_, i) => {
      const t = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / n;
      last = clamp(Math.max(last, t), line.start, Math.max(line.start, line.end));
      return last;
    });
    let cards = phrasesOf(raw);
    // a line is cut only where each piece is whole its reading time before the next comes; else it joins its neighbour
    const short = (k: number) => {
      const sung = sungAt[cards[k][0]];
      const lastCard = k + 1 >= cards.length;
      const nextAt = lastCard ? nextLineAt : sungAt[cards[k + 1][0]];
      const read = readOf(cards[k][1] - cards[k][0]);
      const whole = sung + travelFor(nextAt - sung);
      return leaveAt(whole, read, lastCard ? line.end : nextAt, nextAt).at - whole < read - 1e-9;
    };
    for (let guard = 0; guard < 50 && cards.length > 1; guard++) {
      const k = cards.findIndex((_, i) => short(i));
      if (k < 0) break;
      const j = k + 1 < cards.length ? k + 1 : k - 1;
      const [a, b] = [Math.min(k, j), Math.max(k, j)];
      cards = [...cards.slice(0, a), [cards[a][0], cards[b][1]], ...cards.slice(b + 1)];
    }
    const section = sectionOf(line, sections);
    cards.forEach(([a, b], k) => {
      drafts.push({
        id: `${line.id}:${a}`,
        lineId: line.id,
        words: disp.slice(a, b),
        marks: marks.slice(a, b),
        sungs: sungAt.slice(a, b),
        sung: Math.max(0, sungAt[a]),
        end: k + 1 < cards.length ? sungAt[cards[k + 1][0]] : line.end,
        read: readOf(b - a),
        seed: hash(`${line.id}|${a}|${line.text}`),
        section,
      });
    });
  });
  drafts.sort((a, b) => a.sung - b.sung);
  // two phrases sung together (overlapping lines): the later one in the list stands for both
  const kept = drafts.filter((d, i) => !(drafts[i + 1] && drafts[i + 1].sung - d.sung < 1 / fps));

  // when the camera sets off to each and how long it travels: at its first word; where one would not be whole for its
  // reading time before the next sets off, it goes earlier and the next later, half each, each at most LATITUDE from its
  // own first word and never before 0 s. Run over the whole song a few times, so a shortfall is shared with the phrases
  // round it that have time to spare.
  const lens = kept.map((d, i) => travelFor((kept[i + 1]?.sung ?? Infinity) - d.sung));
  const at = kept.map(d => d.sung);
  const lo = kept.map(d => Math.max(0, d.sung - LATITUDE));
  const hi = kept.map(d => Math.max(0, d.sung + LATITUDE));
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i + 1 < kept.length; i++) {
      const short = lens[i] + kept[i].read - (at[i + 1] - at[i]);
      if (short <= 1e-6) continue;
      const back = Math.min(short / 2, at[i] - lo[i]);
      const on = Math.min(short - back, hi[i + 1] - at[i + 1]);
      const back2 = Math.min(short - back - on, at[i] - back - lo[i]);
      if (back + on + back2 < 1e-6) continue;
      at[i] -= back + back2;
      at[i + 1] += on;
      moved = true;
    }
    if (!moved) break;
  }
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 1 / fps);
  // where the song is faster than reading, every phrase is still whole MIN_UP: its travel gets shorter
  kept.forEach((_, i) => {
    if (i + 1 < kept.length) lens[i] = Math.max(1 / fps, Math.min(lens[i], at[i + 1] - at[i] - MIN_UP));
  });

  // the runs: a new canvas where the section changes or the singing stops for more than RUN_GAP after a phrase
  const runOf: number[] = [];
  kept.forEach((d, i) => {
    const prev = kept[i - 1];
    const fresh = !prev || d.section !== prev.section || at[i] > Math.max(prev.end, at[i - 1] + lens[i - 1] + prev.read) + RUN_GAP;
    runOf.push(fresh ? (runOf.at(-1) ?? -1) + 1 : runOf[i - 1]);
  });

  const move = o.camera.move;
  const blocks: Block[] = [];
  const runs: Run[] = [];
  let prevDir = 90;
  /** Each phrase's size factor on the canvas. */
  const sizes: number[] = [];
  kept.forEach((d, i) => {
    const r = rng(d.seed ^ hash(`${kept[i - 1]?.id ?? ''}>${kept[i + 1]?.id ?? ''}`));
    const run = runOf[i];
    const before = blocks.filter(b => b.run === run);
    const prev = before.at(-1);
    // its angle and size on the canvas: from the phrase's text and its neighbours, never the angle of the one before
    let angle = 0;
    if (move === 'rotate') {
      const ok = ANGLES.map((a, k) => (prev && (a === prev.angle || Math.abs(a - prev.angle) > 120) ? 0 : ANGLE_WEIGHTS[k]));
      let pick = r() * ok.reduce((s, w) => s + w, 0);
      angle = ANGLES[ok.findIndex(w => (pick -= w) < 0)] ?? 0;
    }
    const factors = move === 'zoom' ? [0.5, 1, 2.1] : move === 'pan' ? [1] : [0.75, 1, 1.3];
    let factor = factors[Math.floor(r() * factors.length)];
    // never the size of the one before, so the camera's zoom changes between them
    if (prev && factors.length > 1 && factor === sizes.at(-1)) factor = factors[(factors.indexOf(factor) + 1) % factors.length];
    sizes.push(factor);
    // laid out and fitted level into the region; then set on the canvas at the size that makes the camera's zoom at
    // rest on it `factor`, so a phrase's neighbours show at their own size times the two factors' ratio
    const laid = fitBlock(d.words, d.marks, UNIT, box, maxRow, floor, o.camera.drift, measure);
    const g = laid.k / factor;
    const fitted = {
      pieces: laid.pieces.map(x => ({ ...x, x: x.x * g, y: x.y * g, w: x.w * g, size: x.size * g, letters: x.letters.map(v => v * g) })),
      w: laid.w * g,
      h: laid.h * g,
      top: laid.top * g,
      k: factor,
    };
    // its place: beside the phrases before it on this canvas, clear of them by a band of 0.3 of a row
    let cx = 0;
    let cy = 0;
    if (prev) {
      const obstacles = before.slice(-Math.max(o.keep, 2)).map(b => ({ rect: b as Rect, pad: 0.3 * Math.max(fitted.top, Math.max(...b.pieces.map(p => p.size))) }));
      const rect = { w: fitted.w, h: fitted.h, angle };
      // above or below the one before as the camera will see it at rest (across the line's own frame), where the room
      // left round the line being read is, so the earlier lines show round it
      const across = [0, 15, -15, 30, -30];
      const dirs =
        o.layout === 'column'
          ? across.map(a => angle + 90 + a)
          : o.layout === 'spiral'
            ? [prevDir + 90, prevDir + 60, prevDir + 120]
            : [...across.map(a => angle + 90 + a), ...across.map(a => angle - 90 + a)];
      let best: { d: number; cx: number; cy: number; dir: number; score: number } | null = null;
      for (const dir of dirs) {
        const found = nearestAlong(rect, prev.cx, prev.cy, dir, obstacles);
        const score = found.d * (o.layout === 'scatter' ? 0.75 + 0.5 * r() : 1);
        if (!best || score < best.score) best = { d: found.d, cx: found.cx, cy: found.cy, dir, score };
      }
      cx = best!.cx;
      cy = best!.cy;
      prevDir = best!.dir;
    } else prevDir = 90;

    // (a phrase before may have held this one's arrival back: its travel still leaves the time before the next MIN_UP)
    const len = Math.min(caps?.get(d.id) ?? Infinity, i + 1 < kept.length ? Math.max(1 / fps, Math.min(lens[i], at[i + 1] - at[i] - MIN_UP)) : lens[i]);
    let whole = at[i] + len;
    const nextAt = i + 1 < kept.length ? at[i + 1] : Infinity;
    // the words' entrances, as sung (only in slide and flip): each starts AHEAD before its word, or up to LATITUDE ahead
    // where that keeps the phrase whole MIN_UP before the camera leaves; past that the next phrase is held back, and
    // the ones after it in turn, each never more than LATITUDE after its own first word: on a run faster than that
    // the time a phrase is whole gives way, and lateness never adds up
    const pieces: Piece[] = fitted.pieces.map(p => ({ ...p, from: at[i], len: 0 }));
    if (o.words !== 'none') {
      const done = Math.max(...d.sungs.map(t => Math.max(at[i], t - AHEAD) + ENTER));
      const shift = clamp(done - (nextAt - MIN_UP), 0, LATITUDE - AHEAD);
      pieces.forEach((p, k) => {
        p.from = Math.max(at[i], d.sungs[k] - AHEAD - shift);
        // a word already sung when the camera reaches a phrase it is late for comes with the camera, not after it
        p.len = caps?.has(d.id) && d.sungs[k] <= at[i] ? 0 : ENTER;
      });
      whole = Math.max(whole, ...pieces.map(p => p.from + p.len));
      if (i + 1 < kept.length && at[i + 1] < whole + MIN_UP) {
        at[i + 1] = Math.max(at[i + 1], Math.min(hi[i + 1], whole + MIN_UP));
        for (let j = i + 2; j < at.length; j++) at[j] = Math.max(at[j], Math.min(hi[j], at[j - 1] + MIN_UP));
      }
    }

    // copies of its key word round it: giant, at their own angles, some mirrored, clear of the phrase's band
    const copies: Copy[] = [];
    if (o.repeat) {
      const key = d.words[keyWordOf(d.words, d.marks)];
      const self: Rect = { cx, cy, w: fitted.w, h: fitted.h, angle };
      const pad = 0.35 * fitted.top;
      const turns = [0, 90, -90, 180, 30, -30];
      for (let c = 0; c < 6; c++) {
        const size = fitted.top * (1.5 + r());
        const w = measure(key, size);
        const a = angle + turns[Math.floor(r() * turns.length)];
        const dir = angle + c * 60 + (r() - 0.5) * 30;
        const found = nearestAlong({ w, h: size, angle: a }, cx, cy, dir, [{ rect: self, pad }]);
        copies.push({ text: key, x: found.cx, y: found.cy, w, size, angle: a, mirror: r() < 0.35 });
      }
    }

    blocks.push({
      id: d.id,
      lineId: d.lineId,
      run,
      index: before.length,
      pieces,
      w: fitted.w,
      h: fitted.h,
      cx,
      cy,
      angle,
      k: fitted.k,
      at: at[i],
      len,
      whole,
      sung: d.sung,
      leave: Infinity,
      turn: r() < 0.5 ? 1 : -1,
      copies,
    });
  });

  // when the camera leaves each phrase, and how each run clears
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    const d = kept[i];
    if (next && next.run === b.run) {
      b.leave = next.at;
      return;
    }
    const nextAt = next ? next.at : Infinity;
    const { at: exit, handed } = leaveAt(b.whole, d.read, d.end, nextAt);
    b.leave = exit;
    // a new canvas that follows at once takes the old one off in its own arrival; else the canvas clears in CLEAR
    const exitLen = handed && next ? Math.max(next.len, 1 / fps) : CLEAR;
    const members = blocks.map((x, k) => (x.run === b.run ? k : -1)).filter(k => k >= 0);
    runs.push({ blocks: members, from: blocks[members[0]].at, exit, exitLen });
  });

  return { blocks, runs, o, region, cx: region.x + region.width / 2, cy: region.y + region.height / 2, fps, end: songEnd };
};

/** The camera at rest on a phrase at song time t: centred on it, level, turning and growing slowly from when it is whole. */
export const restCamera = (p: StylePlan, b: Block, t: number): Camera => {
  const g = 1 - Math.exp(-Math.max(0, t - b.whole) / 1.6);
  return { x: b.cx, y: b.cy, angle: b.angle + b.turn * DRIFT_TURN * p.o.camera.drift * g, k: b.k * (1 + DRIFT_GROW * p.o.camera.drift * g) };
};

/** How far the camera pulls back halfway through a travel, by its move. */
const PULL = { rotate: 0.14, pan: 0.1, zoom: 0.3 } as const;

/** A phrase in a frame: how strongly it shows, and how much it is the one being read (for its copies). */
export type Shown = { block: Block; strength: number; current: number };
/** One canvas in a frame: its camera and its phrases. */
export type Frame = { run: Run; camera: Camera; shown: Shown[] };

/** What shows at song time t: each canvas on screen (two while a new one arrives as the old one clears), its camera and phrases. */
export const framesAt = (p: StylePlan, t: number): Frame[] => {
  if (!(t >= 0) || t >= p.end) return [];
  const out: Frame[] = [];
  for (const run of p.runs) {
    if (t < run.from || t >= run.exit + run.exitLen) continue;
    const list = run.blocks.map(k => p.blocks[k]);
    let c = 0;
    while (c + 1 < list.length && list[c + 1].at <= t) c++;
    const cur = list[c];
    const prog = cur.len > 0 ? clamp((t - cur.at) / cur.len) : 1;
    const e = ease(prog);
    const moving = t < cur.at + cur.len;
    let camera: Camera;
    if (moving && c === 0) {
      // a new canvas: the camera comes in to the first phrase from a little closer, turned a little
      const to = restCamera(p, cur, cur.whole);
      const turn = p.o.camera.move === 'rotate' ? 8 * cur.turn : 0;
      camera = { ...to, angle: to.angle + turn * (1 - e), k: to.k * (1 + 0.2 * (1 - e)) };
    } else if (moving) {
      const from = restCamera(p, list[c - 1], cur.at);
      const to = restCamera(p, cur, cur.whole);
      const k = Math.exp(lerp(Math.log(from.k), Math.log(to.k), e)) * (1 - PULL[p.o.camera.move] * Math.sin(Math.PI * prog));
      camera = { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), angle: lerp(from.angle, to.angle, e), k };
    } else camera = restCamera(p, cur, t);
    const exitP = t >= run.exit ? ease(clamp((t - run.exit) / Math.max(run.exitLen, 1e-6))) : 0;
    if (exitP > 0) camera = { ...camera, k: camera.k * (1 - 0.1 * exitP) };
    const fade = 1 - exitP;
    const earlier = p.o.earlier;
    const keep = p.o.keep;
    const shown: Shown[] = [];
    for (let j = Math.max(0, c - keep); j <= c; j++) {
      let strength: number;
      let current = 0;
      if (j === c) {
        strength = moving ? e : 1;
        current = strength;
      } else if (j === c - 1 && moving) {
        strength = lerp(1, keep > 1 ? earlier : 0, e);
        current = 1 - e;
      } else if (j === c - keep) strength = moving && keep > 1 ? earlier * (1 - e) : 0;
      else strength = earlier;
      strength *= fade;
      current *= fade;
      if (strength > 0.003) shown.push({ block: list[j], strength, current });
    }
    if (shown.length) out.push({ run, camera, shown });
  }
  return out;
};

/** A word as drawn: its centre on the screen, its turn (degrees), its size there, how strongly it shows and how far it has flipped. */
export type Drawn = { x: number; y: number; angle: number; w: number; h: number; size: number; alpha: number; flip: number };

/** A point of the canvas on the screen, through the camera. */
export const toScreen = (p: StylePlan, cam: Camera, qx: number, qy: number): [number, number] => {
  const a = -cam.angle * DEG;
  const dx = qx - cam.x;
  const dy = qy - cam.y;
  return [p.cx + cam.k * (dx * Math.cos(a) - dy * Math.sin(a)), p.cy + cam.k * (dx * Math.sin(a) + dy * Math.cos(a))];
};

/** A word of a phrase as it is drawn at song time t through the camera, with the phrase's strength; null when it does not show. */
export const drawnPiece = (p: StylePlan, cam: Camera, b: Block, piece: Piece, strength: number, t: number): Drawn | null => {
  const q = piece.len > 0 ? ease(clamp((t - piece.from) / piece.len)) : 1;
  const alpha = strength * q;
  if (alpha <= 0.003) return null;
  const slide = p.o.words === 'slide' ? 0.35 * piece.size * (1 - q) : 0;
  const flip = p.o.words === 'flip' ? q : 1;
  const ux = piece.x + piece.w / 2;
  const uy = piece.y + piece.size / 2 + slide;
  const c = Math.cos(b.angle * DEG);
  const s = Math.sin(b.angle * DEG);
  const [x, y] = toScreen(p, cam, b.cx + ux * c - uy * s, b.cy + ux * s + uy * c);
  return { x, y, angle: b.angle - cam.angle, w: piece.w * cam.k, h: piece.size * cam.k * flip, size: piece.size * cam.k, alpha, flip };
};

/** A copy as it is drawn through the camera, with how strongly it shows. */
export const drawnCopy = (p: StylePlan, cam: Camera, c: Copy, alpha: number): Drawn => {
  const [x, y] = toScreen(p, cam, c.x, c.y);
  return { x, y, angle: c.angle - cam.angle, w: c.w * cam.k, h: c.size * cam.k, size: c.size * cam.k, alpha, flip: 1 };
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows (any strength above 0), the upright
 * box round it as it is turned and zoomed by the camera at that moment, cut to the region (RegionClip cuts what is
 * drawn there; earlier phrases are cropped on purpose). A word turned at a slant on the screen gives a box a letter
 * instead, as the upright box round a slanted word reaches far past its letters. The copies of the key word are
 * decoration and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  framesAt(p, t).flatMap(f => f.shown.flatMap(({ block, strength }) => blockBoxes(p, f.camera, block, strength, t)));

/** The boxes of one phrase (or of one word of it, `only`) at song time t through the camera, with the phrase's strength (see `boxesAt`). */
const blockBoxes = (p: StylePlan, camera: Camera, block: Block, strength: number, t: number, only?: Piece): TextBox[] => {
  const r = p.region;
  const out: TextBox[] = [];
  const push = (cx: number, cy: number, w: number, h: number, a: number, text: string) => {
    const W = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a));
    const H = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
    const x0 = Math.max(cx - W / 2, r.x);
    const x1 = Math.min(cx + W / 2, r.x + r.width);
    const y0 = Math.max(cy - H / 2, r.y);
    const y1 = Math.min(cy + H / 2, r.y + r.height);
    if (x1 - x0 >= 1 && y1 - y0 >= 1) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, text });
  };
  for (const piece of only ? [only] : block.pieces) {
    const d = drawnPiece(p, camera, block, piece, strength, t);
    if (!d) continue;
    const a = d.angle * DEG;
    if (Math.abs(Math.sin(2 * a)) < 0.05) {
      push(d.x, d.y, d.w, d.h, a, piece.text);
      continue;
    }
    const chars = [...piece.text];
    const scale = d.w / Math.max(piece.w, 1e-9);
    chars.forEach((ch, c) => {
      const mid = ((piece.letters[c] + piece.letters[c + 1]) / 2) * scale - d.w / 2;
      push(d.x + mid * Math.cos(a), d.y + mid * Math.sin(a), (piece.letters[c + 1] - piece.letters[c]) * scale, d.h, a, ch);
    });
  }
  return out;
};
