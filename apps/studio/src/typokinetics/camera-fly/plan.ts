// camera-fly's plan: every phrase is set once on a flat plane in one 3D space (where and at what angle from a seeded
// rule of the camera path), and the camera is a pure function of time: through a phrase's hold it faces it, the phrase
// filling the region, in one slow arc through square, pushing in; between phrases it travels (moving, turning the short
// way round, pulling back a little) on from that arc to the next phrase's. A phrase's strength comes from where its
// plane is, not from a clock: the incoming one is solid once it faces the camera enough to read, the one left stays
// solid until then. Phrases left behind stay on their planes, fainter, whole inside the region or not at all, and
// never over the current one. Worked out once from the lines; pure, with no JSX, so it
// is tested in node with a stand-in measure. index.tsx draws `viewAt(plan, t)` as a three.js scene seen from that
// camera (each plane's `matrix` is its place in the camera's own space, the projection is `lensOf`), with what three.js
// adds on top: the camera banking into a turn (`camera.bank`), the phrases left behind dimming with depth (`fogOf`), a
// light sweeping across each phrase as it arrives (`lightAt`) and fine dust the camera flies through (dust.ts).
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, ENTRANCES, LAYOUTS, PATHS, type Options, type Path } from './options.ts';
import { add, type Camera, cross, DEG, dot, IDENTITY, len3, lerp3, projectionOf, type Q, qAngle, qAxis, qConj, qFromTo, qMul, qRot, qSlerp, scale, sub, toCamera, type V3 } from './space.ts';

/** Where the song is faster than reading, a phrase is still whole at least this long. */
export const MIN_UP = 0.25;
/** How far a phrase may show before its first word is sung, or first read after it. */
export const LATITUDE = 0.2;
/** A phrase's reading time: 0.3 s and 0.12 s a word. */
export const readOf = (words: number) => 0.3 + 0.12 * words;
/** After a phrase is read (or its line ends), how long the camera may wait for the next before the phrase fades. */
export const RUN_GAP = 1.5;
/** Seconds a phrase with nothing after it takes to fade where it is. */
export const EXIT = 0.4;
/** The shortest travel: 2 frames, a cut to the next plane. */
export const CUT_FRAMES = 2;
/** At most this many lines (or pieces of lines) are stacked as rows of one plane. */
export const MAX_ROWS = 4;
/** Words this far apart or more are never on one plane. */
export const FAR = 0.5;
/** A turn of the camera over this many degrees is a full tumble; at most 2 start in any second. */
export const BIG_TURN = 60;
/** A marked word's size, times the others'. */
export const HERO = 1.35;
/** Through a hold the camera swings this many degrees each side of square (at drift 1), pushing in by PUSH each side of its resting distance. */
export const ARC = 8;
export const PUSH = 0.04;
/** A phrase is read from where its plane is: within READ_ANGLE of square at strength 0.6 or more; whole within WHOLE_ANGLE at 0.9 or more. */
export const READ_ANGLE = 35;
export const WHOLE_ANGLE = 12;
/** Into a travel, the share by which the next phrase reads (it is timed by this), is whole, and up to which the one before stays whole. */
const READS = 0.7;
const WHOLE_IN = 0.8;
const WHOLE_OUT = 0.3;
/** A stacked row is drawn no more than this long before it is sung. */
export const ROW_EARLY = 0.4;
/** A later row (or a word, in `slide`) arrives this long before it is sung, sliding along its plane for ENTER. */
export const AHEAD = 0.1;
export const ENTER = 0.15;
/** The camera's focal length, times the region's longer side. */
const FOCAL = 1.25;
/** How far the camera rolls into a turn to the side at `camera.bank` 1, degrees; it is level again by BANK_BY of the turn, about when the next phrase reads. */
export const BANK = 10;
const BANK_BY = 0.6;
/** A turn under this many degrees banks less, in step. */
const BANK_FULL = 30;
/** A phrase left behind keeps all its strength to FOG_FROM focal lengths deep, and has lost `fog` of it FOG_OVER further on. */
const FOG_FROM = 1.3;
const FOG_OVER = 2.2;
/** The longest the light takes to cross a phrase as it arrives, s (less on a short hold), and how much of their brightness unlit words lack at `light` 1. */
export const SWEEP = 0.45;
export const UNLIT = 0.4;
/** What the camera draws, in focal lengths in front of it. */
export const LENS = { near: 0.04, far: 16 };
/** How close (times the region's shorter side) a word left behind may come to the phrase being read before it fades. */
const PAD = 0.03;
/** Planes nearer the camera than this many focal lengths fade out before they reach it. */
const NEAR = 0.25;
/** Most words in a phrase cut from a long line; a line of up to ONE_PHRASE words is one phrase. */
const MAX_WORDS = 5;
const ONE_PHRASE = 6;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Gentle in and out. */
export const ease = (p: number) => (1 - Math.cos(Math.PI * clamp(p))) / 2;
/** A travel's blend from one hold's moving pose to the next's: no slope and no curve at either end, so the travel keeps the holds' own motion there. */
const smoother = (p0: number) => {
  const p = clamp(p0);
  return p * p * p * (p * (6 * p - 15) + 10);
};
const isColour = (v: unknown) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    font: o.font.trim() || DEFAULTS.font,
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    size: within(o.size, 0.08, 0.5, DEFAULTS.size),
    layout: inList(LAYOUTS, o.layout, DEFAULTS.layout),
    camera: {
      path: inList(PATHS, o.camera.path, DEFAULTS.camera.path),
      travel: within(o.camera.travel, 0.1, 1, DEFAULTS.camera.travel),
      drift: within(o.camera.drift, 0, 1, DEFAULTS.camera.drift),
      bank: within(o.camera.bank, 0, 1, DEFAULTS.camera.bank),
    },
    earlier: within(o.earlier, 0.15, 0.7, DEFAULTS.earlier),
    keep: Math.round(within(o.keep, 0, 3, DEFAULTS.keep)),
    words: inList(ENTRANCES, o.words, DEFAULTS.words),
    accent: isColour(o.accent) ? o.accent : DEFAULTS.accent,
    fog: within(o.fog, 0, 0.7, DEFAULTS.fog),
    dust: { amount: within(o.dust.amount, 0, 1, DEFAULTS.dust.amount), streak: within(o.dust.streak, 0, 1, DEFAULTS.dust.streak) },
    light: within(o.light, 0, 1, DEFAULTS.light),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 6, region.height / 6);

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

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
  return edges
    .slice(1)
    .map((b, i) => [edges[i], b] as [number, number])
    .filter(([a, b]) => b > a);
};

/** A word as it is sung: its text as drawn, when it is sung, whether it is marked, and which row group (line piece) it is in. */
type Sung = { text: string; sung: number; hero: boolean; item: number };
/** A line, or a piece of a long one: its words and when its singing ends (the next piece's first word, or the line's end). */
type Item = { lineId: string; words: Omit<Sung, 'item'>[]; end: number };

/** A word of a phrase on its plane, in px at rest from the plane's centre: its box's top left, width and size. */
export type Piece = {
  text: string;
  u: number;
  v: number;
  w: number;
  size: number;
  hero: boolean;
  /** Where each of its letters starts, from its left edge (the last entry is its width). */
  letters: number[];
  /** When it arrives on its plane and how long its slide takes (len 0: it is there with its plane). */
  from: number;
  len: number;
  /** When it is sung, and which of the unit's lines (rows group) it is in: 0 the first, later ones stacked on it. */
  sung: number;
  row: number;
};
/** One phrase on its plane, and when the camera comes to it and leaves it. */
export type Unit = {
  id: string;
  lineIds: string[];
  pieces: Piece[];
  /** Its block's size at rest, px. */
  w: number;
  h: number;
  /** When its first word is sung; when the camera sets off towards it (start), how long it travels (len), when it reads (ready) and when the travel ends (whole). */
  sung: number;
  start: number;
  len: number;
  ready: number;
  whole: number;
  /** When it begins to show (no earlier than LATITUDE before its first word), and when all its words have arrived. */
  appear: number;
  complete: number;
  /** When the camera leaves it: the next travel (handed), or the start of its fade where it is (not handed). */
  leave: number;
  handed: boolean;
  /** When the camera's hold on it ends: the next travel, or the end of its fade. */
  rest: number;
  /** Its stretch of singing: the phrases of one run are drawn together, the earlier ones left behind. */
  run: number;
  /** Its plane: centre and turn in the space, and where its centre sits on the screen at rest (px from the region's centre). */
  P: V3;
  q: Q;
  off: [number, number];
  /** Which way the camera first comes in. */
  turn: 1 | -1;
  /** The camera's turn off square at the start and at the end of its hold, in the plane's own frame (axis times degrees). */
  arc: [V3, V3];
  /** How far along the travel to it the camera's turn and its way are, at even steps of the travel's time (their speed plans). */
  warp: { turn: number[]; way: number[] };
  /** Whether the travel to it is a full tumble (a turn over BIG_TURN). */
  big: boolean;
  /** Whether its marked words take the accent colour. */
  accent: boolean;
};
export type StylePlan = { units: Unit[]; o: Options; region: Region; cx: number; cy: number; F: number; fps: number; end: number; minSide: number };

/** A unit's words laid out at row size s, rows no wider than `omega`: each line piece and each run of marked words starts a row; rows centred. */
const layBlock = (words: Sung[], s: number, omega: number, measure: Measure) => {
  type Row = { idx: number[]; size: number };
  const rows: Row[] = [];
  for (let i = 0; i < words.length; ) {
    const { hero, item } = words[i];
    let j = i;
    while (j < words.length && words[j].hero === hero && words[j].item === item) j++;
    const size = hero ? s * HERO : s;
    let cur: number[] = [];
    for (let q = i; q < j; q++) {
      if (cur.length && measure([...cur, q].map(x => words[x].text).join(' '), size) > omega) {
        rows.push({ idx: cur, size });
        cur = [q];
      } else cur.push(q);
    }
    if (cur.length) rows.push({ idx: cur, size });
    i = j;
  }
  const out: Omit<Piece, 'from' | 'len'>[] = [];
  let y = 0;
  let W = 0;
  rows.forEach((r, ri) => {
    if (ri) y += 0.12 * s;
    const rw = measure(r.idx.map(x => words[x].text).join(' '), r.size);
    W = Math.max(W, rw);
    r.idx.forEach((q, k) => {
      const before = r.idx.slice(0, k).map(x => words[x].text).join(' ');
      const x = (k ? measure(`${before} `, r.size) : 0) - rw / 2;
      const ww = measure(words[q].text, r.size);
      const chars = [...words[q].text];
      const letters = [...chars.map((_, c) => (c ? measure(chars.slice(0, c).join(''), r.size) : 0)), ww];
      out.push({ text: words[q].text, u: x, v: y, w: ww, size: r.size, hero: words[q].hero, letters, sung: words[q].sung, row: words[q].item });
    });
    y += r.size;
  });
  const H = y;
  return { pieces: out.map(p => ({ ...p, v: p.v - H / 2 })), W, H, rows: rows.length, top: Math.max(...rows.map(r => r.size)) };
};

/**
 * A unit's words wrapped so that, fitted into the box, its rows are as big as they can be (a little less for each
 * extra row), no bigger than `maxRow` px; in px at rest. A unit whose words would fall under the floor loses its bigger
 * marked words first.
 */
const fitBlock = (words: Sung[], box: { width: number; height: number }, maxRow: number, floor: number, measure: Measure) => {
  const s = 100;
  const tryWords = (ws: Sung[]) => {
    const longest = Math.max(...ws.map(w => measure(w.text, w.hero ? s * HERO : s)));
    const items = [...new Set(ws.map(w => w.item))];
    const full = Math.max(...items.map(it => measure(ws.filter(w => w.item === it).map(w => w.text).join(' '), ws.some(w => w.hero) ? s * HERO : s)));
    let best: (ReturnType<typeof layBlock> & { k: number; score: number }) | null = null;
    for (let q = 0; q <= 10; q++) {
      const omega = longest + (Math.max(0, full - longest) * q) / 10 + 1e-6;
      const l = layBlock(ws, s, omega, measure);
      const k = Math.min(box.width / Math.max(l.W, 1e-6), box.height / Math.max(l.H, 1e-6), maxRow / l.top);
      const score = k * s * (1 - 0.05 * l.rows);
      if (!best || score > best.score + 1e-9) best = { ...l, k, score };
    }
    return best!;
  };
  let laid = tryWords(words);
  if (words.some(w => w.hero) && laid.k * s < floor) laid = tryWords(words.map(w => ({ ...w, hero: false })));
  const k = laid.k;
  return {
    pieces: laid.pieces.map(p => ({ ...p, u: p.u * k, v: p.v * k, w: p.w * k, size: p.size * k, letters: p.letters.map(x => x * k) })),
    W: laid.W * k,
    H: laid.H * k,
  };
};

/** When each word of a unit arrives on its plane. */
const arrivals = (words: Sung[], whole: number, appear: number, slide: boolean, shift: number, enter = ENTER): { from: number[]; len: number[] } => {
  if (slide) {
    // (a word held back by its plane's showing slides quicker, so it is still there by just after it is sung)
    const from = words.map(w => Math.max(appear, w.sung - AHEAD - shift));
    return { from, len: from.map((f, i) => Math.min(enter, Math.max(0.05, words[i].sung + AHEAD / 2 - f))) };
  }
  // the first row group comes with its plane; a later one (a line stacked on it) slides in just before it is sung
  const firstOf = new Map<number, number>();
  for (const w of words) if (!firstOf.has(w.item)) firstOf.set(w.item, w.sung);
  const first = words[0]?.item;
  const from = words.map(w => (w.item === first ? -Infinity : Math.max(whole, firstOf.get(w.item)! - AHEAD)));
  return { from, len: from.map(f => (f > whole + 1e-9 ? ENTER : 0)) };
};
const completeOf = (a: { from: number[]; len: number[] }, whole: number) => Math.max(whole, ...a.from.map((f, i) => f + a.len[i]));

/**
 * The phrases, their planes and the camera's path for the whole song. Each line with text is a phrase, or (over six
 * words) phrases of up to five, joined back where a piece would not have its reading time; lines that come faster
 * than a phrase can be read stand as rows of one plane (up to 4), but only where a phrase would otherwise be whole for
 * under 0.25 s, never across a gap of 0.5 s. Each phrase reads within LATITUDE of its first word (at it, unless the
 * phrase before needs the time), shows no earlier than LATITUDE before it, and the travel to it, set round that moment,
 * is one function of the time there is: up to `camera.travel`, less where the phrase before must still be read, down to
 * 2 frames (a cut).
 * Then the planes: placed one after another by the path's seeded rule, at most 2 full tumbles starting in a second.
 * An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region);
  const inset = edge * 1.5;
  const minSide = Math.min(region.width, region.height);
  // the phrase being read takes about three quarters of the region, leaving room where the planes left behind show beside it
  const box = { width: Math.max(1, 0.75 * (region.width - 2 * inset)), height: Math.max(1, 0.75 * (region.height - 2 * inset)) };
  const floor = 0.045 * minSide;
  const maxRow = Math.max(floor, o.size * minSide);
  const F = FOCAL * Math.max(region.width, region.height);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const cut = CUT_FRAMES / fps;
  const slide = o.words === 'slide';
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

  // ---- lines into items (a line, or the pieces of a long one)
  const items: Item[] = [];
  for (const line of shown) {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const n = raw.length;
    const disp = raw.map(w => {
      const clean = w.replace(/["“”]/g, '').replace(/[,;:]+$/, '') || w;
      return o.caps ? clean.toLocaleUpperCase() : clean;
    });
    const marks = marksOf(line, raw);
    const timed = line.words?.length === n && line.words.every(w => Number.isFinite(w.start));
    let last = Math.max(0, line.start);
    const sungAt = raw.map((_, i) => {
      const t = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / n;
      last = clamp(Math.max(last, t), Math.max(0, line.start), Math.max(0, line.start, line.end));
      return last;
    });
    let cards = phrasesOf(raw);
    // a line is cut only where each piece has its reading time before the next piece comes
    for (let guard = 0; guard < 50 && cards.length > 1; guard++) {
      const k = cards.findIndex((c, i) => i + 1 < cards.length && sungAt[cards[i + 1][0]] - sungAt[c[0]] - cut < readOf(c[1] - c[0]));
      if (k < 0) break;
      cards = [...cards.slice(0, k), [cards[k][0], cards[k + 1][1]], ...cards.slice(k + 2)];
    }
    cards.forEach(([a, b], k) =>
      items.push({
        lineId: line.id,
        words: disp.slice(a, b).map((text, i) => ({ text, sung: sungAt[a + i], hero: marks[a + i] })),
        end: k + 1 < cards.length ? sungAt[cards[k + 1][0]] : Math.max(line.end, sungAt[b - 1]),
      }),
    );
  }
  items.sort((a, b) => a.words[0].sung - b.words[0].sung);

  // ---- items into units: a unit takes the next item only while it would otherwise be whole for under MIN_UP (the next
  // arriving as soon as it can), never past MAX_ROWS, never across a gap of FAR
  type Draft = { items: Item[]; words: Sung[] };
  const drafts: Draft[] = [];
  for (let i = 0; i < items.length; ) {
    const u: Item[] = [items[i]];
    let j = i + 1;
    while (j < items.length && u.length < MAX_ROWS) {
      const words = u.flatMap((it, k) => it.words.map(w => ({ ...w, item: k })));
      const s0 = words[0].sung;
      // (sliding words count as they can come at the most: up to LATITUDE ahead, in 2 frames)
      const lastArr = completeOf(slide ? arrivals(words, s0, Math.max(0, s0 - LATITUDE), true, LATITUDE - AHEAD, cut) : arrivals(words, s0, s0, false, 0), s0);
      const next = items[j].words[0].sung;
      if (next - cut - lastArr >= MIN_UP) break;
      if (next - words[words.length - 1].sung >= FAR) break;
      u.push(items[j]);
      j++;
    }
    drafts.push({ items: u, words: u.flatMap((it, k) => it.words.map(w => ({ ...w, item: k }))) });
    i = j;
  }

  // ---- timing: each phrase reads (its plane near enough square on, solid) at its first word, or up to LATITUDE later
  // where the one before needs the time and it has that much to spare; its travel is set round that moment
  const N = drafts.length;
  const s = drafts.map(d => d.words[0].sung);
  const read = drafts.map(d => readOf(d.words.length));
  const lineEnd = drafts.map(d => d.items[d.items.length - 1].end);
  const off0 = drafts.map(d => completeOf(arrivals(d.words, d.words[0].sung, d.words[0].sung, slide, 0), d.words[0].sung) - d.words[0].sung);
  const delta = s.map(() => 0);
  for (let k = 1; k < N; k++) {
    const avail = s[k] - cut - (s[k - 1] + delta[k - 1] + off0[k - 1]);
    const need = read[k - 1] - avail;
    if (need <= 0) continue;
    // (the last one counts as if the next came at the same pace)
    const spare = (k + 1 < N ? s[k + 1] : s[k] + (s[k] - s[k - 1])) - cut - (s[k] + off0[k]) - read[k];
    delta[k] = clamp(Math.min(need, spare), 0, LATITUDE);
  }
  const ready = s.map((x, k) => x + delta[k]);
  for (let k = 1; k < N; k++) ready[k] = Math.max(ready[k], ready[k - 1] + 3 / fps);
  const len: number[] = [];
  const start: number[] = [];
  const appear: number[] = [];
  const complete: number[] = [];
  const arr: { from: number[]; len: number[] }[] = [];
  const place = (k: number) => {
    start[k] = ready[k] - READS * len[k];
    appear[k] = Math.max(start[k], s[k] - LATITUDE, 0);
    let shift = 0;
    let enter = ENTER;
    if (slide && k + 1 < N) {
      // words that would still be sliding when the next must come go earlier (up to LATITUDE ahead), then slide quicker (to 2 frames)
      const by = ready[k + 1] - cut - MIN_UP;
      const done = completeOf(arrivals(drafts[k].words, ready[k], appear[k], true, 0), ready[k]);
      shift = clamp(done - by, 0, LATITUDE - AHEAD);
      const after = completeOf(arrivals(drafts[k].words, ready[k], appear[k], true, shift), ready[k]);
      enter = clamp(ENTER - (after - by), cut, ENTER);
    }
    arr[k] = arrivals(drafts[k].words, ready[k], appear[k], slide, shift, enter);
    complete[k] = completeOf(arr[k], ready[k]);
  };
  /** A stacked plane's last row comes earlier (never over ROW_EARLY before it is sung) where it would be whole under MIN_UP before `until`. */
  const lift = (k: number, until: number) => {
    if (slide) return;
    const words = drafts[k].words;
    const last = words[words.length - 1].item;
    if (last === words[0].item) return;
    const idx = words.map((w, i) => (w.item === last ? i : -1)).filter(i => i >= 0);
    const f = arr[k].from[idx[0]];
    if (until - (f + ENTER) >= MIN_UP) return;
    const before = Math.max(ready[k], ...words.map((w, i) => (w.item !== last && w.item !== words[0].item ? arr[k].from[i] : -Infinity)));
    const nf = Math.max(before, words[idx[0]].sung - ROW_EARLY, until - MIN_UP - ENTER);
    if (nf >= f) return;
    for (const i of idx) {
      arr[k].from[i] = nf;
      arr[k].len[i] = nf > ready[k] + 1e-9 ? ENTER : 0;
    }
    complete[k] = completeOf(arr[k], ready[k]);
  };
  for (let k = 0; k < N; k++) {
    let l = o.camera.travel;
    if (k > 0) {
      // the one before stays whole into the travel (WHOLE_OUT of it) and this one is whole WHOLE_IN in: the travel is one
      // function of the time there is, the full travel where the phrase before has its reading time, less where it must
      // still be read (keeping it whole MIN_UP), never under a cut of 2 frames
      const from = Math.max(ready[k - 1] + (WHOLE_IN - READS) * len[k - 1], complete[k - 1]);
      const T = ready[k] - from;
      const lost = READS - WHOLE_OUT;
      l = clamp(Math.min(o.camera.travel, Math.max((T - read[k - 1]) / lost, Math.min(T / 2, (T - MIN_UP) / lost))), cut, o.camera.travel);
      // and it sets off only once the travel to the one before has ended (that one shortens first, if it must)
      const room = () => ready[k] - ready[k - 1] - (1 - READS) * len[k - 1];
      if (READS * cut > room()) {
        len[k - 1] = Math.max(1 / fps, (ready[k] - ready[k - 1] - READS * cut) / (1 - READS));
        place(k - 1);
      }
      l = Math.max(1 / fps, Math.min(l, room() / READS));
    }
    len[k] = l;
    place(k);
    if (k > 0) lift(k - 1, start[k] + WHOLE_OUT * len[k]);
  }
  // the camera leaves a phrase as it sets off to the next when that comes soon; else the phrase fades where it is
  const leave: number[] = [];
  const handed: boolean[] = [];
  const run: number[] = [];
  const rest: number[] = [];
  for (let k = 0; k < N; k++) {
    const X = Math.max(lineEnd[k], complete[k] + read[k]);
    const next = k + 1 < N ? start[k + 1] : Infinity;
    const h = next <= X + RUN_GAP;
    handed.push(h);
    leave.push(h ? next : Math.max(complete[k], Math.min(Math.max(lineEnd[k], complete[k] + Math.max(1, read[k])), X + 1)));
    if (!h) leave[k] = Math.min(leave[k], songEnd - EXIT - 1 / fps);
    rest.push(h ? next : Math.max(start[k] + len[k], leave[k] + EXIT));
    run.push(k === 0 || !handed[k - 1] ? (run.at(-1) ?? -1) + 1 : run[k - 1]);
  }

  // ---- the planes, placed from the camera. Each phrase's block takes about three quarters of the region, set toward a
  // side, a corner, the top or the bottom (a seeded choice, never where the last one was), and the phrase before it is
  // seen from the camera at rest on this one deeper, turned and whole in the room left beside it: so each plane is placed
  // nearer the camera than the last, offset from it, and the earlier ones recede behind it, inside the cone of view
  const units: Unit[] = [];
  let lastAccent = -Infinity;
  const path = o.camera.path;
  const hx = region.width / 2 - inset;
  const hy = region.height / 2 - inset;
  const gap = 0.05 * minSide;
  const margin = 0.02 * minSide;
  const [t0, t1] = path === 'corridor' ? [40, 50] : path === 'drift' ? (o.layout === 'joined' ? [20, 26] : [22, 32]) : o.layout === 'joined' ? [38, 55] : [32, 58];
  let lastSpot = '';
  let lastSign = 0;
  drafts.forEach((d, k) => {
    const r = rng(hash(`${d.items.map(it => it.lineId).join('|')}|${d.words.map(w => w.text).join(' ')}|${k}`));
    const laid = fitBlock(d.words, box, maxRow, floor, measure);
    const pieces: Piece[] = laid.pieces.map((p, i) => ({ ...p, from: arr[k].from[i], len: arr[k].len[i] }));
    const prev = units[k - 1];
    // where the block sits: to a side (the room for the phrase before on the other side) or to the top or bottom
    const roomX = 2 * hx - laid.W;
    const roomY = 2 * hy - laid.H;
    const mode: 'side' | 'stack' =
      path === 'corridor' ? 'side' : path === 'drift' && o.layout === 'joined' ? 'stack' : roomX > 1.15 * roomY ? 'side' : roomY > 1.15 * roomX ? 'stack' : r() < 0.5 ? 'side' : 'stack';
    const spots: [number, number][] = [];
    for (const sg of [-1, 1]) for (const cr of [-1, 0, 1]) if (`${mode}${sg}${cr}` !== lastSpot && (path !== 'corridor' || sg !== lastSign)) spots.push([sg, cr]);
    // (the block mostly changes sides, sometimes only its corner)
    const weights = spots.map(([sg]) => (sg !== lastSign ? 3 : 1));
    let pick = r() * weights.reduce((a, b) => a + b, 0);
    const [sg, cr] = spots[Math.max(0, weights.findIndex(w => (pick -= w) < 0))];
    lastSpot = `${mode}${sg}${cr}`;
    lastSign = sg;
    // (set in from the edge a little, so a camera still settling never takes a word over it)
    const ex = Math.max(0, hx - laid.W / 2 - SET_IN * minSide);
    const ey = Math.max(0, hy - laid.H / 2 - SET_IN * minSide);
    const off: [number, number] = mode === 'side' ? [sg * ex, cr * ey] : [cr * ex, sg * ey];
    let P: V3 = [off[0], off[1], F];
    let q: Q = IDENTITY;
    if (prev) {
      // the room left, on the far side of the block from it (screen px from the region's centre)
      const band: [number, number, number, number] =
        mode === 'side'
          ? sg < 0
            ? [off[0] + laid.W / 2 + gap, -hy, hx, hy]
            : [-hx, -hy, off[0] - laid.W / 2 - gap, hy]
          : sg < 0
            ? [-hx, off[1] + laid.H / 2 + gap, hx, hy]
            : [-hx, -hy, hx, off[1] - laid.H / 2 - gap];
      // turned like a wall or a floor seen from inside a box: its outer edge nearer, receding towards the middle
      const theta = t0 + (t1 - t0) * r();
      const roll = o.layout === 'apart' ? (r() - 0.5) * (path === 'drift' ? 16 : 24) : 0;
      const b = -sg;
      let R = mode === 'side' ? qAxis([0, 1, 0], b * theta) : qAxis([1, 0, 0], -b * theta);
      if (roll) R = qMul(R, qAxis([0, 0, 1], roll));
      const sc: [number, number] = [(band[0] + band[2]) / 2, (band[1] + band[3]) / 2];
      const inner: [number, number, number, number] = [band[0] + margin, band[1] + margin, band[2] - margin, band[3] - margin];
      // the shallowest depth at which the phrase before is whole inside that room
      let D = 3.2;
      for (let dd = 1.3; dd <= 3.2 + 1e-9; dd += 0.05) {
        const A: V3 = [sc[0] * dd, sc[1] * dd, dd * F];
        const fits = prev.pieces.every(x =>
          [
            [x.u, x.v],
            [x.u + x.w, x.v],
            [x.u + x.w, x.v + x.size],
            [x.u, x.v + x.size],
          ].every(([px, py]) => {
            const v = add(A, qRot(R, [px, py, 0]));
            if (v[2] < 0.3 * F) return false;
            const X = (F * v[0]) / v[2];
            const Y = (F * v[1]) / v[2];
            return X >= inner[0] && X <= inner[2] && Y >= inner[1] && Y <= inner[3];
          }),
        );
        if (fits) {
          D = dd;
          break;
        }
      }
      const A: V3 = [sc[0] * D, sc[1] * D, D * F];
      q = qMul(prev.q, qConj(R));
      const camPos = sub(prev.P, qRot(q, A));
      P = add(camPos, qRot(q, [off[0], off[1], F]));
    }
    const big = !!prev && qAngle(prev.q, q) > BIG_TURN;
    const hasHero = pieces.some(p => p.hero);
    // the accent colour changes at most 3 times a second: a phrase too soon after the last coloured one keeps only its size
    const accent = hasHero && ready[k] - lastAccent >= 2 / 3;
    if (accent) lastAccent = ready[k];
    units.push({
      id: `${d.items[0].lineId}:${k}`,
      lineIds: d.items.map(it => it.lineId),
      pieces,
      w: laid.W,
      h: laid.H,
      sung: s[k],
      start: start[k],
      len: len[k],
      ready: ready[k],
      whole: start[k] + len[k],
      appear: appear[k],
      complete: complete[k],
      leave: leave[k],
      handed: handed[k],
      rest: rest[k],
      run: run[k],
      P,
      q,
      off,
      turn: r() < 0.5 ? 1 : -1,
      arc: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      warp: { turn: [], way: [] },
      big,
      accent,
    });
  });

  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  const sp: StylePlan = { units, o, region, cx, cy, F, fps, end: songEnd, minSide };
  // ---- the camera's arc through each hold: from the side it came from, through square, to the side of the next, as wide
  // as keeps the phrase before whole inside the region and clear of this one at both ends (3° at the least)
  const Hmax = ARC * o.camera.drift;
  const e = edgeOf(region);
  const inside = { x: region.x + e, y: region.y + e, width: region.width - 2 * e, height: region.height - 2 * e };
  const pad = PAD * minSide;
  units.forEach((u, k) => {
    let a = units[k - 1] ? sideOf(u, units[k - 1]) : null;
    let b = units[k + 1] ? sideOf(u, units[k + 1]) : null;
    if (!a && !b) b = [0, u.turn, 0];
    if (!a) a = scale(b!, -1);
    if (!b) b = scale(a, -1);
    const prev = units[k - 1];
    let H = Hmax;
    if (prev && prev.run === u.run)
      for (; H > 3.5; H -= 0.5) {
        u.arc = [scale(a, H), scale(b, H)];
        const ok = [0, 1].every(f => {
          const cam = fromAim(arcAim(sp, u, f));
          const cur = boxOf(quadsOf(sp, cam, u).flat());
          return quadsOf(sp, cam, prev).every(qd => {
            const bx = boxOf(qd);
            const away = Math.max(cur[0] - bx[2], bx[0] - cur[2], cur[1] - bx[3], bx[1] - cur[3]) >= pad;
            return away && shareIn(inside, ...bx) >= 0.975;
          });
        });
        if (ok) break;
      }
    u.arc = [scale(a, H), scale(b, H)];
  });

  // ---- each travel's speed plans, one for the camera's turn and one for its way: each leaves at the speed it had
  // on the hold before and arrives at the next hold's, growing (and falling) at most RAMP times a frame, quickest
  // between. Walked in small steps of time, each step going as far as that step's speed allows (the holds go on
  // moving under it).
  units.forEach((u, k) => {
    const steps = Math.ceil(u.len * fps * 3);
    if (steps < 2) return;
    const dt = u.len / steps;
    const prev = units[k - 1];
    const e = 0.25 / fps;
    const holdCam = (t: number) => fromAim(holdAim(sp, u, t, true));
    const prevCam = (t: number) => (prev ? fromAim(holdAim(sp, prev, t, prev.handed)) : null);
    // how far a step goes: the holds' own motion under it, then along the travel's path (which may double back on
    // itself, so measured along it, not straight)
    const goneOf =
      <S,>(at: (t: number, x: number) => S, d: (a: S, b: S) => number) =>
      (t0: number, a: number, t1: number, b: number) =>
        d(at(t0, a), at(t1, b));
    const plan1 = (gone: (t0: number, a: number, t1: number, b: number) => number, v0: number, v1: number): number[] => {
      let R = RAMP;
      const walk = (W: number): number[] => {
        const warp = [0];
        let prog = 0;
        for (let i = 0; i < steps; i++) {
          const t0 = u.start + i * dt;
          const t1 = t0 + dt;
          const m = (i + 0.5) * dt * fps;
          const want = Math.min(v0 * R ** m, v1 * R ** (u.len * fps - m), W) * dt;
          if (prog >= 1 || gone(t0, prog, t1, 1) <= want) prog = 1;
          else {
            let lo = prog;
            let hi = 1;
            for (let it = 0; it < 11; it++) {
              const mid = (lo + hi) / 2;
              if (gone(t0, prog, t1, mid) < want) lo = mid;
              else hi = mid;
            }
            prog = lo;
          }
          warp.push(prog);
        }
        return warp;
      };
      // a travel too short for its way at that rate ramps quicker
      while (R < 8 && walk(Infinity)[steps] < 1) R += 0.1;
      let lo = 0;
      let hi = 400;
      for (let it = 0; it < 18; it++) {
        const mid = (lo + hi) / 2;
        if (walk(mid)[steps] < 1) lo = mid;
        else hi = mid;
      }
      // (just short of getting there by the end rather than there early and waiting: the last step closes the gap)
      const short = walk(lo);
      const warp = short[steps] > 0.98 ? short : walk(hi);
      warp[steps] = 1;
      return warp;
    };
    const turnAt = (t: number, a: number) => travelCam(sp, k, t, a, 0).q;
    const pa = prevCam(u.start - e);
    const pb = prevCam(u.start + e);
    const turnFrom = pa && pb && prev?.handed ? (qAngle(pa.q, pb.q) * DEG) / (2 * e) : 0;
    const turnTo = (qAngle(holdCam(u.whole - e).q, holdCam(u.whole + e).q) * DEG) / (2 * e);
    const turn = plan1(goneOf(turnAt, (a, b) => qAngle(a, b) * DEG), Math.max(0.03, turnFrom), Math.max(0.03, turnTo));
    const turnOf = (t: number) => sample(turn, u.len > 0 ? clamp((t - u.start) / u.len) : 1);
    const wayAt = (t: number, b: number) => travelCam(sp, k, t, turnOf(t), b).pos;
    const wayFrom = pa && pb && prev?.handed ? len3(sub(pa.pos, pb.pos)) / (2 * e * F) : 0;
    const wayTo = len3(sub(holdCam(u.whole - e).pos, holdCam(u.whole + e).pos)) / (2 * e * F);
    const way = plan1(goneOf(wayAt, (a, b) => len3(sub(a, b)) / F), Math.max(0.03, wayFrom), Math.max(0.03, wayTo));
    u.warp = { turn, way };
  });
  return sp;
};

/** The turn from a to b as a unit axis in a's own frame, with its angle in degrees. */
const relOf = (a: Q, b: Q): { axis: V3; deg: number } => {
  let [w, x, y, z] = qMul(qConj(a), b);
  if (w < 0) [w, x, y, z] = [-w, -x, -y, -z];
  const n = Math.hypot(x, y, z);
  return n < 1e-9 ? { axis: [0, 0, 0], deg: 0 } : { axis: [x / n, y / n, z / n], deg: (2 * Math.acos(Math.min(1, w))) / DEG };
};
/**
 * Which way, in u's own frame, the camera leans to be on n's side of u: part of the turn towards n's plane, or (planes
 * facing the same way) the turn that puts the camera over towards n, still aimed at u. A unit axis, or null.
 */
const sideOf = (u: Unit, n: Unit): V3 | null => {
  const r = relOf(u.q, n.q);
  if (r.deg > 2) return r.axis;
  const d = qRot(qConj(u.q), sub(n.P, u.P));
  const l = Math.hypot(d[0], d[1]);
  return l < 1e-6 ? null : [d[1] / l, -d[0] / l, 0];
};

/** A camera pose aimed at a target: the target, the turn, how far in front of the camera the target is, and where on the screen it sits (px from the region's centre). */
type Aim = { target: V3; q: Q; dist: number; off: [number, number]; F: number };
const fromAim = (a: Aim): Camera => ({ q: a.q, pos: sub(a.target, qRot(a.q, [(a.off[0] * a.dist) / a.F, (a.off[1] * a.dist) / a.F, a.dist])) });
const aimOf = (p: StylePlan, target: V3, q: Q, dist: number, off: [number, number]): Aim => ({ target, q, dist, off, F: p.F });

/** A travel's speed grows (and falls) at most this many times from one frame to the next. */
const RAMP = 1.35;
/** How far the current block sits in from the region's inset edges, × the region's shorter side. */
const SET_IN = 0.1;
/** The hold's arc is drawn over its length, but never quicker than over ARC_TIME (a short hold sweeps less of it). */
const ARC_TIME = 0.5;
/** The camera on a unit's arc at f (0 its start, 1 its end; beyond, carried on). */
const arcAim = (p: StylePlan, u: Unit, f: number): Aim => {
  // it leaves the side it came from and turns toward the side it goes to: where both are the same side, it swings
  // out the other way between
  const [a0, a1] = u.arc;
  const s = add(a0, a1);
  const H = len3(a0);
  const same = H > 1e-9 && len3(a1) > 1e-9 ? clamp(dot(a0, a1) / (H * len3(a1))) : 0;
  let v = sub(lerp3(a0, a1, f), scale(s, same * f * (1 - f)));
  // (and so that it still turns from its start to its end, it sweeps across as well)
  if (same > 0) {
    let side = cross([0, 0, 1], s);
    if (len3(side) < 0.2 * len3(s)) side = cross([1, 0, 0], s);
    v = add(v, scale(side, (same * H * (2 * f - 1)) / len3(side)));
  }
  const a = len3(v);
  return aimOf(p, u.P, a > 1e-9 ? qMul(u.q, qAxis(scale(v, 1 / a), a)) : u.q, p.F * (1 + PUSH * p.o.camera.drift * (1 - 2 * f)), u.off);
};
/**
 * The camera through a hold on a unit at song time t: aimed at it, one slow arc from a few degrees off on the side it
 * came from, through square, to leaning towards the next plane, pushing in all the while; a long hold arcs slower.
 * `carry`: before and after the hold the arc carries on at its own speed (what a travel blends from and to).
 */
export const holdAim = (p: StylePlan, u: Unit, t: number, carry = false): Aim => {
  const D = Math.max(ARC_TIME, u.rest - u.whole);
  const raw = (t - u.whole) / D;
  const end = Math.min(1, (u.rest - u.whole) / D);
  return arcAim(p, u, carry ? raw : clamp(raw, 0, end));
};
/** Where the camera comes in from, before the first phrase. */
const farAim = (p: StylePlan, u: Unit): Aim => aimOf(p, u.P, qMul(u.q, qAxis([0, 1, 0], 22 * u.turn)), 1.8 * p.F, u.off);

/** The unit whose travel has begun last by song time t, or -1. */
const currentIndex = (p: StylePlan, t: number): number => {
  let lo = -1;
  for (let k = 0; k < p.units.length; k++) if (p.units[k].start <= t) lo = k;
  return lo;
};

/** A speed plan's value at x (0 to 1 of the travel's time). */
const sample = (w: number[], x: number) => {
  if (w.length < 2) return x;
  const i = clamp(x) * (w.length - 1);
  const a = Math.floor(i);
  return a >= w.length - 1 ? 1 : lerp(w[a], w[a + 1], i - a);
};
/**
 * The camera on the travel to unit k at time t, its turn `turn` and its way `way` of the way there (0 to 1 each): it
 * turns from the pose of the hold it leaves to the pose of the hold it comes to, both still moving on their arcs, and
 * goes from the one's place to the other's (a drift between joined phrases swings aside a little on the way).
 */
const travelCam = (p: StylePlan, k: number, t: number, turn: number, way: number): Camera => {
  const u = p.units[k];
  const prev = p.units[k - 1];
  const fa = prev ? holdAim(p, prev, t, prev.handed) : farAim(p, u);
  const ta = holdAim(p, u, t, true);
  const from = fromAim(fa);
  const to = fromAim(ta);
  const er = smoother(turn);
  const ew = smoother(way);
  let q = qSlerp(from.q, to.q, er);
  const path = p.o.camera.path;
  const bt = 16 * turn * turn * (1 - turn) * (1 - turn);
  if (path === 'drift' && p.o.layout === 'joined') q = qMul(q, qAxis([0, 1, 0], 6 * u.turn * bt));
  // it banks into a turn to the side (a turn to the right rolls its right side down; a turn up or down has no side to
  // bank into), most a third of the way round and level again by BANK_BY of it: a roll about its own line of sight,
  // which turns no plane away from it
  const bank = p.o.camera.bank;
  if (bank > 0 && turn < BANK_BY) {
    const r = relOf(from.q, to.q);
    q = qMul(q, qAxis([0, 0, 1], BANK * bank * Math.sin((Math.PI * turn) / BANK_BY) ** 2 * r.axis[1] * clamp(r.deg / BANK_FULL)));
  }
  return { q, pos: lerp3(from.pos, to.pos, ew) };
};

/**
 * The camera at song time t: a pure function of t (through a hold on a phrase, or travelling between two). A travel is
 * a blend from the hold it leaves, still moving on its arc, to the hold it comes to, already moving on its own, so the
 * camera leaves at the one hold's speed and arrives at the other's, quickest between; it pulls back a little on the way.
 */
export const cameraAt = (p: StylePlan, t: number): Camera | null => {
  const k = currentIndex(p, t);
  if (k < 0) return p.units.length ? fromAim(farAim(p, p.units[0])) : null;
  const u = p.units[k];
  if (t >= u.whole) return fromAim(holdAim(p, u, t));
  const x = u.len > 0 ? clamp((t - u.start) / u.len) : 1;
  return travelCam(p, k, t, sample(u.warp.turn, x), sample(u.warp.way, x));
};

/** A unit's words as the camera sees them at rest (arrived, unslid): their corners on the screen, px; behind the camera, left out. */
const quadsOf = (p: StylePlan, cam: Camera, u: Unit): [number, number][][] => {
  const c = toCamera(cam, u.P);
  const qm = qMul(qConj(cam.q), u.q);
  const out: [number, number][][] = [];
  for (const x of u.pieces) {
    const pts = (
      [
        [x.u, x.v],
        [x.u + x.w, x.v],
        [x.u + x.w, x.v + x.size],
        [x.u, x.v + x.size],
      ] as const
    ).map(([a, b]) => add(c, qRot(qm, [a, b, 0])));
    if (pts.some(v => v[2] <= 0.05 * p.F)) continue;
    out.push(pts.map(v => [p.cx + (p.F * v[0]) / v[2], p.cy + (p.F * v[1]) / v[2]] as [number, number]));
  }
  return out;
};
const boxOf = (pts: [number, number][]): [number, number, number, number] => [Math.min(...pts.map(q => q[0])), Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[0])), Math.max(...pts.map(q => q[1]))];

/** A word as drawn: its piece, how strongly it shows, how far it has arrived (1: there), its slide along the plane (px) and its corners on the screen. */
export type DrawnWord = { piece: Piece; alpha: number; arrived: number; du: number; quad: [number, number][] };
/**
 * A plane as drawn: its unit, its place before the camera and its words. `matrix` is a three.js object matrix (16
 * numbers, a column after another) in the camera's own space, the camera at the origin looking along -z: it takes a
 * point a px right of the plane's centre and b px ABOVE it (three's y goes up; a piece's `v` goes down) to where it
 * stands before the camera. `role`: the phrase being read or coming (current), the one the camera is leaving until the
 * next reads (leaving), or one left behind.
 */
export type DrawnPlane = { unit: Unit; index: number; role: 'current' | 'leaving' | 'old'; strength: number; matrix: number[]; words: DrawnWord[]; facing: number; depth: number };

type Listed = { index: number; base: number; role: 'current' | 'leaving' | 'old' | 'drop'; exiting: boolean };
/** The phrases drawn at t with their strengths before the camera: the current (or incoming) one first, then those left behind, newest first. */
const strengthsAt = (p: StylePlan, t: number): { list: Listed[]; moving: boolean } => {
  const none = { list: [], moving: false };
  if (!(t >= 0) || t >= p.end) return none;
  const k = currentIndex(p, t);
  if (k < 0) return none;
  const u = p.units[k];
  const exitP = !u.handed && t >= u.leave ? clamp((t - u.leave) / EXIT) : 0;
  if (exitP >= 1) return none;
  const fade = 1 - ease(exitP);
  const moving = t < u.whole;
  // the incoming phrase never shows before `appear`, then comes up quickly; where it is turned too far away it stays down (viewAt)
  const ramp = Math.max(1 / p.fps, Math.min(0.15, 0.35 * u.len));
  const inA = t < u.appear ? 0 : ease((t - u.appear) / ramp);
  const list: Listed[] = [{ index: k, base: (moving ? inA : 1) * fade, role: 'current', exiting: exitP > 0 }];
  const { keep, earlier } = p.o;
  for (let j = k - 1; j >= 0 && p.units[j].run === u.run; j--) {
    const back = k - j;
    if (moving && back === 1) list.push({ index: j, base: fade, role: 'leaving', exiting: false });
    else if (back <= keep) list.push({ index: j, base: earlier * fade, role: 'old', exiting: false });
    else if (moving && back === keep + 1) list.push({ index: j, base: earlier * fade, role: 'drop', exiting: false });
    else break;
  }
  return { list, moving };
};

/** How much of a box (x0, y0, x1, y1) lies inside the region, 0 to 1. */
const shareIn = (r: Region, x0: number, y0: number, x1: number, y1: number) => {
  const a = Math.max(1e-9, (x1 - x0) * (y1 - y0));
  const w = Math.max(0, Math.min(x1, r.x + r.width) - Math.max(x0, r.x));
  const h = Math.max(0, Math.min(y1, r.y + r.height) - Math.max(y0, r.y));
  return clamp((w * h) / a);
};
/** A word left behind shows whole or not at all: full from 97.5 % inside the region's faded edge, gone below 89.5 %. */
const edgeFactor = (share: number) => clamp((share - 0.895) / 0.08);

/**
 * What is drawn at song time t: each plane, newest first, with its words' strength from where the plane is (turned
 * away, too near, too far, over a newer phrase, or a left-behind word crossing the region's edge), not from a clock.
 * The incoming phrase is solid once it faces the camera enough to read; the one the camera leaves stays solid until
 * then, and only then becomes a phrase left behind.
 */
export const viewAt = (p: StylePlan, t: number): DrawnPlane[] => {
  const { list, moving } = strengthsAt(p, t);
  if (!list.length) return [];
  const cam = cameraAt(p, t)!;
  const F = p.F;
  const pad = PAD * p.minSide;
  // (inside means inside the band where RegionClip fades the region's edge)
  const e = edgeOf(p.region);
  const r = { x: p.region.x + e, y: p.region.y + e, width: p.region.width - 2 * e, height: p.region.height - 2 * e };
  // each plane's place before the camera, and its words' corners
  const geo = list.map(({ index }) => {
    const u = p.units[index];
    const c = toCamera(cam, u.P);
    const qm = qMul(qConj(cam.q), u.q);
    const ex = qRot(qm, [1, 0, 0]);
    const ey = qRot(qm, [0, 1, 0]);
    const ez = qRot(qm, [0, 0, 1]);
    const at = (x: number, y: number): V3 => [c[0] + ex[0] * x + ey[0] * y, c[1] + ex[1] * x + ey[1] * y, c[2] + ex[2] * x + ey[2] * y];
    const corners = [at(-u.w / 2, -u.h / 2), at(u.w / 2, -u.h / 2), at(u.w / 2, u.h / 2), at(-u.w / 2, u.h / 2)];
    const minDepth = Math.min(...corners.map(v => v[2]));
    const dist = Math.hypot(c[0], c[1], c[2]) || 1e-9;
    // the plane's face turned to the camera (front: 1 straight at it, 0 edge on, below 0 seen from behind), and how far it
    // is turned from square on, parallel to the picture (facing, the cosine of that angle)
    const front = (ez[0] * c[0] + ez[1] * c[1] + ez[2] * c[2]) / dist;
    const facing = ez[2];
    const proj = (x: number, y: number): [number, number] | null => {
      const v = at(x, y);
      return v[2] > 0.05 * F ? [p.cx + (F * v[0]) / v[2], p.cy + (F * v[1]) / v[2]] : null;
    };
    const words: { piece: Piece; qa: number; du: number; quad: [number, number][]; box: [number, number, number, number]; edge: number }[] = [];
    for (const piece of u.pieces) {
      const qa = piece.len > 0 ? ease((t - piece.from) / piece.len) : t >= piece.from ? 1 : 0;
      const du = piece.len > 0 ? -0.5 * piece.size * (1 - qa) : 0;
      const pts = [proj(piece.u + du, piece.v), proj(piece.u + du + piece.w, piece.v), proj(piece.u + du + piece.w, piece.v + piece.size), proj(piece.u + du, piece.v + piece.size)];
      if (pts.some(x => !x)) continue;
      const quad = pts as [number, number][];
      const xs = quad.map(q => q[0]);
      const ys = quad.map(q => q[1]);
      const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      words.push({ piece, qa, du, quad, box, edge: edgeFactor(shareIn(r, ...box)) });
    }
    // three's camera space is this one with y and z turned round: the plane's x stays x, its y (down) is three's -y
    const matrix = [ex[0], -ex[1], -ex[2], 0, -ey[0], ey[1], ey[2], 0, -ez[0], ez[1], ez[2], 0, c[0], -c[1], -c[2], 1];
    return { u, c, facing, front, minDepth, words, matrix };
  });
  const near = (g: (typeof geo)[number]) => clamp((g.minDepth / F - NEAR) / NEAR);
  // the current phrase: up as it comes to face the camera (solid from READ_ANGLE), and how far it reads (ready, 0 to 1)
  const g0 = geo[0];
  const cur = list[0].role === 'current';
  const curA = cur ? list[0].base * near(g0) * clamp((g0.facing - 0.6) / 0.2) * clamp(g0.front / 0.2) : 0;
  const maxQa = Math.max(0, ...g0.words.map(w => w.qa));
  // (and all its words inside the region: it comes in whole or not at all)
  const within = g0.words.length === g0.u.pieces.length ? Math.min(1, ...g0.words.map(w => w.edge)) : 0;
  // (the words that have arrived, inside: a word still sliding in may yet be over the edge)
  const landed = Math.min(1, ...g0.words.filter(w => w.qa >= 0.9).map(w => w.edge));
  const cosR = Math.cos(READ_ANGLE * DEG);
  // (clear: the one being left is cleared off it, wholly by the time it reads; ready: it reads, its words come, and on
  // to 25°, over which the one being left goes down to a phrase left behind)
  const strong = clamp((curA - 0.45) / 0.15);
  // (full whenever it could read: up to READ_ANGLE, its plane and its words at 0.6 or more)
  const clear = !moving ? 1 : cur ? clamp((g0.facing - Math.cos((READ_ANGLE + 5) * DEG)) / (cosR - Math.cos((READ_ANGLE + 5) * DEG))) * clamp(curA / 0.6) * clamp(landed / 0.6) * clamp((maxQa - 0.6) / 0.15) : 0;
  const ready = !moving ? 1 : cur ? clamp((g0.facing - cosR) / (Math.cos(25 * DEG) - cosR)) * strong * within * clamp((maxQa - 0.75) / 0.15) : 0;
  const { keep, earlier } = p.o;
  const obstacles: { x0: number; y0: number; x1: number; y1: number; wLeave: number; wOld: number }[] = [];
  const out: DrawnPlane[] = [];
  list.forEach((item, order) => {
    const g = geo[order];
    const role = item.role === 'current' ? 'current' : item.role === 'leaving' && ready < 1 ? 'leaving' : 'old';
    let planeA: number;
    if (item.role === 'current') planeA = curA;
    else {
      // (further back, fainter)
      const back = 0.7 ** Math.max(0, order - 1);
      const strength = item.role === 'leaving' ? lerp(1, keep > 0 ? earlier : 0, ready) : item.role === 'drop' ? earlier * back * (1 - ready) : back;
      const side = clamp((g.front - 0.3) / 0.25) * clamp((g.facing - 0.2) / 0.2);
      const far = clamp((5 - g.c[2] / F) / 2);
      planeA = item.base * strength * near(g) * side * far;
    }
    const words: DrawnWord[] = [];
    let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const w of g.words) {
      const [x0, y0, x1, y1] = w.box;
      bx0 = Math.min(bx0, x0);
      by0 = Math.min(by0, y0);
      bx1 = Math.max(bx1, x1);
      by1 = Math.max(by1, y1);
      // a word that would cross a newer phrase's block fades as it comes near it
      let cover = 1;
      for (const ob of obstacles) {
        const gap = Math.max(ob.x0 - x1, x0 - ob.x1, ob.y0 - y1, y0 - ob.y1);
        cover *= 1 - (item.role === 'leaving' ? ob.wLeave : ob.wOld) * (1 - clamp(gap / pad));
      }
      // every word, of every phrase, shows whole inside the region or not at all
      words.push({ piece: w.piece, alpha: planeA * w.qa * cover * w.edge, arrived: w.qa, du: w.du, quad: w.quad });
    }
    if (Number.isFinite(bx0)) {
      // the current phrase pushes the one being left off itself only as it reads; any left behind, as soon as it is 0.6
      const wOld = order === 0 ? clamp(planeA / 0.6) : clamp(planeA / earlier);
      obstacles.push({ x0: bx0, y0: by0, x1: bx1, y1: by1, wLeave: order === 0 ? clear : wOld, wOld });
    }
    out.push({ unit: g.u, index: item.index, role, strength: planeA, matrix: g.matrix, words, facing: g.facing, depth: g.c[2] });
  });
  return out;
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the upright box round its corners as
 * the camera projects them, cut to the region (RegionClip cuts what flies out of it). A word slanted on the screen gives
 * a box a letter instead, as the upright box round a slanted word reaches far past its letters.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const r = p.region;
  const out: TextBox[] = [];
  const push = (pts: [number, number][], text: string) => {
    const xs = pts.map(q => q[0]);
    const ys = pts.map(q => q[1]);
    const x0 = Math.max(Math.min(...xs), r.x);
    const x1 = Math.min(Math.max(...xs), r.x + r.width);
    const y0 = Math.max(Math.min(...ys), r.y);
    const y1 = Math.min(Math.max(...ys), r.y + r.height);
    if (x1 - x0 >= 1 && y1 - y0 >= 1) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, text });
  };
  for (const plane of viewAt(p, t))
    for (const w of plane.words) {
      if (w.alpha <= 0.01) continue;
      const [a, b, c, d] = w.quad;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.sin(2 * ang)) < 0.05) {
        push(w.quad, w.piece.text);
        continue;
      }
      const chars = [...w.piece.text];
      const L = w.piece.letters;
      const W = Math.max(L[L.length - 1], 1e-9);
      const mix = (p0: [number, number], p1: [number, number], f: number): [number, number] => [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
      // letters along the word, between its top edge (a to b) and bottom edge (d to c); straight lines stay straight in a projection
      chars.forEach((ch, i) => push([mix(a, b, L[i] / W), mix(a, b, L[i + 1] / W), mix(d, c, L[i + 1] / W), mix(d, c, L[i] / W)], ch));
    }
  return out;
};

/** Whether a plane as drawn reads: within READ_ANGLE of square, a word there (arrived) at 0.6 or more and every word that has arrived too. */
export const readable = (plane: DrawnPlane): boolean =>
  plane.facing >= Math.cos(READ_ANGLE * DEG) && plane.words.some(w => w.arrived >= 0.9 && w.alpha >= 0.6) && plane.words.every(w => w.arrived < 1 || w.alpha >= 0.6);

/** Whether a unit is whole at t, for the tests and the check of reading: every word drawn at 0.9 or more, within WHOLE_ANGLE of square, inside the region. */
export const wholeAt = (p: StylePlan, index: number, t: number): boolean => {
  const plane = viewAt(p, t).find(x => x.index === index);
  if (!plane) return false;
  const u = plane.unit;
  if (plane.words.length !== u.pieces.length) return false;
  if (plane.facing < Math.cos(WHOLE_ANGLE * DEG)) return false;
  const r = p.region;
  return plane.words.every(w => w.alpha >= 0.9 && w.quad.every(([x, y]) => x >= r.x - 0.5 && x <= r.x + r.width + 0.5 && y >= r.y - 0.5 && y <= r.y + r.height + 0.5));
};

// ---- what three.js draws with, beside the planes

/**
 * The camera's lens for a canvas of width × height px (the whole frame): a three.js projection matrix whose axis meets
 * the picture at the region's centre, so a point lands on the canvas exactly where `viewAt` and `boxesAt` say.
 */
export const lensOf = (p: StylePlan, width: number, height: number): number[] => projectionOf(p.F, p.cx, p.cy, width, height, LENS.near * p.F, LENS.far * p.F);

/** How much of its strength a phrase left behind keeps at `depth` px in front of the camera: all of it near, less `fog` of it far back. */
export const fogOf = (p: StylePlan, depth: number): number => 1 - p.o.fog * clamp((depth / p.F - FOG_FROM) / FOG_OVER);

/** The light crossing a phrase: where its edge is along the plane (px from the plane's centre), how soft that edge is (px), and how strong its glint is now (0 to 1). */
export type Light = { band: number; soft: number; glint: number };
/**
 * The light that sweeps across a phrase as it arrives, left to right, from when it reads: over SWEEP seconds, or over
 * most of its hold when that is shorter, so a phrase is never left unlit. A pure function of the time.
 */
export const lightAt = (p: StylePlan, u: Unit, t: number): Light => {
  const dur = Math.max(2 / p.fps, Math.min(SWEEP, 0.6 * Math.max(0, u.rest - u.ready)));
  const s = clamp((t - u.ready) / dur);
  const soft = Math.max(1, 0.35 * u.w + 0.25 * u.h);
  const reach = u.w / 2 + soft;
  return { band: -reach + 2 * reach * ease(s), soft, glint: Math.sin(Math.PI * s) };
};
/** How bright a word is under that light: 1 once the light has passed it, down to 1 - UNLIT × `light` before. */
export const litOf = (p: StylePlan, light: Light, piece: Piece): number => 1 - UNLIT * p.o.light * (1 - clamp((light.band - (piece.u + piece.w / 2)) / light.soft + 0.5));

