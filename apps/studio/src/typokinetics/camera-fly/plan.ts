// camera-fly's plan: every phrase is set once on a flat plane in one 3D space (where and at what angle from a seeded
// rule of the camera path), and the camera is a pure function of time: at rest it faces the current phrase square on,
// the phrase filling the region, drifting a little; between phrases it travels (moving, turning the short way round,
// pulling back a little) from the pose that faces one phrase to the pose that faces the next. Phrases left behind stay
// on their planes, fainter, and never over the current one. Worked out once from the lines; pure, with no JSX, so it
// is tested in node with a stand-in measure. index.tsx draws `viewAt(plan, t)` with CSS 3D transforms.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, ENTRANCES, LAYOUTS, PATHS, type Options, type Path } from './options.ts';
import { add, type Camera, DEG, IDENTITY, lerp3, type Q, qAngle, qAxis, qConj, qFromTo, qMul, qRot, qSlerp, scale, sub, toCamera, type V3 } from './space.ts';

/** Where the song is faster than reading, a phrase is still whole at least this long. */
export const MIN_UP = 0.25;
/** How far a phrase may show before its first word is sung, or come to rest after it. */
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
/** While a phrase is read the camera turns at most this many degrees and pushes in this share (at drift 1). */
export const DRIFT_TURN = 1.5;
export const DRIFT_PUSH = 0.03;
/** A later row (or a word, in `slide`) arrives this long before it is sung, sliding along its plane for ENTER. */
export const AHEAD = 0.1;
export const ENTER = 0.15;
/** The camera's focal length, times the region's longer side (the CSS perspective). */
const FOCAL = 1.25;
/** How far the camera pulls back halfway through a travel, by path. */
const PULL: Record<Path, number> = { tumble: 0.35, corridor: 0.25, drift: 0.3 };
/** Planes nearer the camera than this many focal lengths fade out before they reach it. */
const NEAR = 0.25;
/** In a corridor, how far the camera glances down it halfway through a travel, degrees. */
const GLANCE = 28;
/** Most words in a phrase cut from a long line; a line of up to ONE_PHRASE words is one phrase. */
const MAX_WORDS = 5;
const ONE_PHRASE = 6;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Gentle in and out. */
export const ease = (p: number) => (1 - Math.cos(Math.PI * clamp(p))) / 2;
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
    },
    earlier: within(o.earlier, 0.15, 0.7, DEFAULTS.earlier),
    keep: Math.round(within(o.keep, 0, 3, DEFAULTS.keep)),
    words: inList(ENTRANCES, o.words, DEFAULTS.words),
    accent: isColour(o.accent) ? o.accent : DEFAULTS.accent,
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
  /** When its first word is sung; when the camera sets off towards it (start), how long it travels (len) and comes to rest (whole). */
  sung: number;
  start: number;
  len: number;
  whole: number;
  /** When it begins to show (no earlier than LATITUDE before its first word), and when all its words have arrived. */
  appear: number;
  complete: number;
  /** When the camera leaves it: the next travel (handed), or the start of its fade where it is (not handed). */
  leave: number;
  handed: boolean;
  /** Its stretch of singing: the phrases of one run are drawn together, the earlier ones left behind. */
  run: number;
  /** Its plane: centre and turn in the space. */
  P: V3;
  q: Q;
  /** Which way the camera drifts while it is read. */
  turn: 1 | -1;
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
    const from = words.map(w => Math.max(appear, w.sung - AHEAD - shift));
    return { from, len: from.map(() => enter) };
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
 * under 0.25 s, never across a gap of 0.5 s. Each phrase comes to rest within LATITUDE of its first word (at it, unless
 * the phrase before needs the time), shows no earlier than LATITUDE before it, and the travel to it is one function of
 * the time there is: up to `camera.travel`, less where the phrase before must still be read, down to 2 frames (a cut).
 * Then the planes: placed one after another by the path's seeded rule, at most 2 full tumbles starting in a second.
 * An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region);
  const inset = edge * 1.5;
  const minSide = Math.min(region.width, region.height);
  // the phrase being read fills most of the region, leaving a margin where the planes left behind show round it
  const box = { width: Math.max(1, 0.86 * (region.width - 2 * inset)), height: Math.max(1, 0.72 * (region.height - 2 * inset)) };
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

  // ---- timing
  const N = drafts.length;
  const s = drafts.map(d => d.words[0].sung);
  const read = drafts.map(d => readOf(d.words.length));
  const lineEnd = drafts.map(d => d.items[d.items.length - 1].end);
  const off0 = drafts.map(d => completeOf(arrivals(d.words, d.words[0].sung, d.words[0].sung, slide, 0), d.words[0].sung) - d.words[0].sung);
  // each comes to rest at its first word, or up to LATITUDE later where the one before needs the time and it has that
  // much to spare (never to rescue a phrase that has no time: lateness does not give way, the whole time does, last)
  const delta = s.map(() => 0);
  for (let k = 1; k < N; k++) {
    const avail = s[k] - cut - (s[k - 1] + delta[k - 1] + off0[k - 1]);
    const need = read[k - 1] - avail;
    if (need <= 0) continue;
    // (the last one counts as if the next came at the same pace)
    const spare = (k + 1 < N ? s[k + 1] : s[k] + (s[k] - s[k - 1])) - cut - (s[k] + off0[k]) - read[k];
    delta[k] = clamp(Math.min(need, spare), 0, LATITUDE);
  }
  const whole = s.map((x, k) => x + delta[k]);
  for (let k = 1; k < N; k++) whole[k] = Math.max(whole[k], whole[k - 1] + 3 / fps);
  const len: number[] = [];
  const start: number[] = [];
  const appear: number[] = [];
  const complete: number[] = [];
  const arr: { from: number[]; len: number[] }[] = [];
  for (let k = 0; k < N; k++) {
    let l = o.camera.travel;
    if (k > 0) {
      const avail = whole[k] - complete[k - 1];
      // the travel is one function of the time there is: what the phrase before leaves after its reading time, but at
      // least a third of the time when that still leaves it whole MIN_UP; never under a cut of 2 frames
      l = clamp(Math.min(o.camera.travel, Math.max(avail - read[k - 1], Math.min(avail / 3, avail - MIN_UP)), 0.45 * (whole[k] - whole[k - 1])), cut, o.camera.travel);
      if (whole[k] - l < complete[k - 1] + MIN_UP) l = Math.max(cut, avail - MIN_UP);
      l = Math.max(1 / fps, Math.min(l, whole[k] - whole[k - 1] - 1 / fps));
    }
    len.push(l);
    start.push(whole[k] - l);
    appear.push(Math.max(start[k], s[k] - LATITUDE, 0));
    let shift = 0;
    let enter = ENTER;
    if (slide && k + 1 < N) {
      // words that would still be sliding when the next must come go earlier (up to LATITUDE ahead), then slide quicker (to 2 frames)
      const by = whole[k + 1] - cut - MIN_UP;
      const done = completeOf(arrivals(drafts[k].words, whole[k], appear[k], true, 0), whole[k]);
      shift = clamp(done - by, 0, LATITUDE - AHEAD);
      const after = completeOf(arrivals(drafts[k].words, whole[k], appear[k], true, shift), whole[k]);
      enter = clamp(ENTER - (after - by), cut, ENTER);
    }
    arr.push(arrivals(drafts[k].words, whole[k], appear[k], slide, shift, enter));
    complete.push(completeOf(arr[k], whole[k]));
  }
  // the camera leaves a phrase as it sets off to the next when that comes soon; else the phrase fades where it is
  const leave: number[] = [];
  const handed: boolean[] = [];
  const run: number[] = [];
  for (let k = 0; k < N; k++) {
    const X = Math.max(lineEnd[k], complete[k] + read[k]);
    const next = k + 1 < N ? start[k + 1] : Infinity;
    const h = next <= X + RUN_GAP;
    handed.push(h);
    leave.push(h ? next : Math.max(complete[k], Math.min(Math.max(lineEnd[k], complete[k] + Math.max(1, read[k])), X + 1)));
    if (!h) leave[k] = Math.min(leave[k], songEnd - EXIT - 1 / fps);
    run.push(k === 0 || !handed[k - 1] ? (run.at(-1) ?? -1) + 1 : run[k - 1]);
  }

  // ---- the planes: laid out, then placed by the path's rule
  const units: Unit[] = [];
  const bigStarts: number[] = [];
  let lastDir = -1;
  let face = 0;
  let axial = 0;
  let lastAccent = -Infinity;
  const path = o.camera.path;
  const W = F;
  const faceNormals: V3[] = [
    [0, 0, 1],
    [0, -1, 0],
    [0, 0, -1],
    [0, 1, 0],
  ];
  drafts.forEach((d, k) => {
    const r = rng(hash(`${d.items.map(it => it.lineId).join('|')}|${d.words.map(w => w.text).join(' ')}|${k}`));
    const laid = fitBlock(d.words, box, maxRow, floor, measure);
    const pieces: Piece[] = laid.pieces.map((p, i) => ({ ...p, from: arr[k].from[i], len: arr[k].len[i] }));
    const prev = units[k - 1];
    let P: V3 = [0, 0, 0];
    let q: Q = IDENTITY;
    if (path === 'corridor' && !prev) P = [0, 0, W];
    if (prev) {
      const canBig = bigStarts.filter(t => t > start[k] - 1).length < 2;
      const avgW = (prev.w + laid.W) / 2;
      if (path === 'tumble') {
        // fold the next plane off an edge of the one before, away from the camera, like the next face of a box
        const reverse = [1, 0, 3, 2];
        const weights = [3, 3, 1.2, 1.2].map((w, i) => (lastDir >= 0 && i === reverse[lastDir] ? 0 : w));
        let pick = r() * weights.reduce((a, b) => a + b, 0);
        const dir = Math.max(0, weights.findIndex(w => (pick -= w) < 0));
        lastDir = dir;
        const angles = canBig ? [90, 55, 35] : [20, 30];
        const aw = canBig ? [0.3, 0.4, 0.3] : [0.5, 0.5];
        let pa = r();
        const theta = angles[aw.findIndex(w => (pa -= w) < 0)] ?? angles[0];
        const joined = o.layout === 'joined';
        const gap = joined ? 0.04 * minSide : (0.35 + 0.3 * r()) * avgW;
        const along = joined ? 0 : (r() - 0.5) * 0.6 * Math.max(prev.h, laid.H);
        const roll = joined ? 0 : (r() - 0.5) * 30;
        let pivot: V3;
        let step: Q;
        let offset: V3;
        if (dir === 0) {
          pivot = [prev.w / 2 + gap, along, 0];
          step = qAxis([0, 1, 0], -theta);
          offset = [laid.W / 2, 0, 0];
        } else if (dir === 1) {
          pivot = [-prev.w / 2 - gap, along, 0];
          step = qAxis([0, 1, 0], theta);
          offset = [-laid.W / 2, 0, 0];
        } else if (dir === 2) {
          pivot = [along, -prev.h / 2 - gap, 0];
          step = qAxis([1, 0, 0], -theta);
          offset = [0, -laid.H / 2, 0];
        } else {
          pivot = [along, prev.h / 2 + gap, 0];
          step = qAxis([1, 0, 0], theta);
          offset = [0, laid.H / 2, 0];
        }
        q = qMul(qMul(prev.q, step), qAxis([0, 0, 1], roll));
        P = add(add(prev.P, qRot(prev.q, pivot)), qRot(qMul(prev.q, step), offset));
      } else if (path === 'corridor') {
        // along a corridor (its axis is the first phrase's reading direction): the next on the same wall, or on the next wall round
        const turn = canBig && r() < 0.7 ? (r() < 0.5 ? 1 : 3) : 0;
        const nf = (face + turn) % 4;
        q = turn ? qMul(qFromTo(faceNormals[face], faceNormals[nf]), prev.q) : prev.q;
        face = nf;
        axial += 0.5 * (prev.w + laid.W) + (o.layout === 'joined' ? 0.06 : 0.35) * F;
        P = add(scale(faceNormals[face], W), [axial, 0, 0]);
      } else if (o.layout === 'joined') {
        // one wall: the next below the one before (or beside it), the camera gliding across
        const below = r() < 0.7;
        const gap = 0.15 * minSide;
        const off: V3 = below ? [(r() - 0.5) * 0.4 * avgW, (prev.h + laid.H) / 2 + gap, 0] : [(prev.w + laid.W) / 2 + gap, (r() - 0.5) * 0.4 * Math.max(prev.h, laid.H), 0];
        q = prev.q;
        P = add(prev.P, qRot(prev.q, off));
      } else {
        // floating planes at different depths, each lower, deeper and to the side: the camera pushes in, the old ones fly past
        const side = k % 2 ? 1 : -1;
        const off: V3 = [side * (0.15 + 0.2 * r()) * avgW, (prev.h + laid.H) / 2 + 0.05 * minSide, 0.25 * F];
        q = qMul(qMul(prev.q, qAxis([0, 1, 0], (r() - 0.5) * 12)), qAxis([0, 0, 1], (r() - 0.5) * 8));
        P = add(prev.P, qRot(prev.q, off));
      }
    }
    const big = !!prev && qAngle(prev.q, q) > BIG_TURN;
    if (big) bigStarts.push(start[k]);
    const hasHero = pieces.some(p => p.hero);
    // the accent colour changes at most 3 times a second: a phrase too soon after the last coloured one keeps only its size
    const accent = hasHero && whole[k] - lastAccent >= 2 / 3;
    if (accent) lastAccent = whole[k];
    units.push({
      id: `${d.items[0].lineId}:${k}`,
      lineIds: d.items.map(it => it.lineId),
      pieces,
      w: laid.W,
      h: laid.H,
      sung: s[k],
      start: start[k],
      len: len[k],
      whole: whole[k],
      appear: appear[k],
      complete: complete[k],
      leave: leave[k],
      handed: handed[k],
      run: run[k],
      P,
      q,
      turn: r() < 0.5 ? 1 : -1,
      big,
      accent,
    });
  });

  return { units, o, region, cx: region.x + region.width / 2, cy: region.y + region.height / 2, F, fps, end: songEnd, minSide };
};

/** A camera pose aimed at a target: the target, the turn, and how far in front of the camera the target is. */
type Aim = { target: V3; q: Q; dist: number };
const fromAim = (a: Aim): Camera => ({ q: a.q, pos: sub(a.target, scale(qRot(a.q, [0, 0, 1]), a.dist)) });

/** The camera at rest on a unit at song time t: square on to it, drifting slowly (pushing in and turning a little) from when it is whole. */
export const restAim = (p: StylePlan, u: Unit, t: number): Aim => {
  const g = p.o.camera.drift * (1 - Math.exp(-Math.max(0, t - u.whole) / 1.6));
  return { target: u.P, q: qMul(u.q, qAxis([0, 1, 0], u.turn * DRIFT_TURN * g)), dist: p.F * (1 - DRIFT_PUSH * g) };
};

/** The unit whose travel has begun last by song time t, or -1. */
const currentIndex = (p: StylePlan, t: number): number => {
  let lo = -1;
  for (let k = 0; k < p.units.length; k++) if (p.units[k].start <= t) lo = k;
  return lo;
};

/** The camera at song time t: a pure function of t (resting on a phrase, or travelling between two). */
export const cameraAt = (p: StylePlan, t: number): Camera | null => {
  const k = currentIndex(p, t);
  if (k < 0) return p.units.length ? fromAim(restAim(p, p.units[0], p.units[0].whole)) : null;
  const u = p.units[k];
  if (t >= u.whole) return fromAim(restAim(p, u, t));
  const prog = u.len > 0 ? clamp((t - u.start) / u.len) : 1;
  const e = ease(prog);
  const from: Aim = k > 0 ? restAim(p, p.units[k - 1], u.start) : { target: u.P, q: qMul(u.q, qAxis([0, 1, 0], 22 * u.turn)), dist: 1.8 * p.F };
  const to = restAim(p, u, u.whole);
  const bump = Math.sin(Math.PI * prog);
  let q = qSlerp(from.q, to.q, e);
  const path = p.o.camera.path;
  if (path === 'corridor') q = qMul(q, qAxis([0, 1, 0], GLANCE * bump));
  else if (path === 'drift' && p.o.layout === 'joined') q = qMul(q, qAxis([0, 1, 0], 12 * u.turn * bump));
  return fromAim({ target: lerp3(from.target, to.target, e), q, dist: lerp(from.dist, to.dist, e) * (1 + PULL[path] * bump) });
};

/** A word as drawn: its piece, how strongly it shows, its slide along the plane (px) and its corners on the screen. */
export type DrawnWord = { piece: Piece; alpha: number; du: number; quad: [number, number][] };
/** A plane as drawn: its unit, its CSS matrix3d (the plane's own px to the camera's space) and its words. */
export type DrawnPlane = { unit: Unit; index: number; strength: number; matrix: number[]; words: DrawnWord[]; facing: number; depth: number };

/** The phrases drawn at t with their strengths: the current (or incoming) one first, then those left behind, newest first. */
const strengthsAt = (p: StylePlan, t: number): { index: number; strength: number }[] => {
  if (!(t >= 0) || t >= p.end) return [];
  const k = currentIndex(p, t);
  if (k < 0) return [];
  const u = p.units[k];
  const exitP = !u.handed && t >= u.leave ? clamp((t - u.leave) / EXIT) : 0;
  if (exitP >= 1) return [];
  const fade = 1 - ease(exitP);
  const moving = t < u.whole;
  const e = moving ? ease(u.len > 0 ? (t - u.start) / u.len : 1) : 1;
  const inA = t < u.appear ? 0 : u.whole - u.appear < 1e-6 ? 1 : ease((t - u.appear) / (u.whole - u.appear));
  const out = [{ index: k, strength: (moving ? inA : 1) * fade }];
  const { keep, earlier } = p.o;
  for (let j = k - 1; j >= 0 && p.units[j].run === u.run; j--) {
    const back = k - j;
    let st: number;
    if (moving && back === 1) st = lerp(1, keep > 0 ? earlier : 0, e);
    else if (back <= keep) st = earlier;
    else if (moving && back === keep + 1) st = earlier * (1 - e);
    else break;
    out.push({ index: j, strength: st * fade });
  }
  return out;
};

/** What is drawn at song time t: each plane, newest first, with its words' strength after the camera, the distance and the current phrase's room. */
export const viewAt = (p: StylePlan, t: number): DrawnPlane[] => {
  const list = strengthsAt(p, t);
  if (!list.length) return [];
  const cam = cameraAt(p, t)!;
  const F = p.F;
  const pad = 0.08 * p.minSide;
  const obstacles: { x0: number; y0: number; x1: number; y1: number; weight: number }[] = [];
  const out: DrawnPlane[] = [];
  list.forEach(({ index, strength }, order) => {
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
    // the plane's face turned to the camera: 1 square on, 0 edge on, below 0 seen from behind
    const facing = (ez[0] * c[0] + ez[1] * c[1] + ez[2] * c[2]) / dist;
    const old = order > 0;
    const near = clamp((minDepth / F - NEAR) / NEAR);
    const side = clamp((facing - 0.3) / 0.25);
    const far = order === 0 ? 1 : clamp((4 - c[2] / F) / 2);
    const planeA = strength * near * side * (old ? far : 1);
    const proj = (x: number, y: number): [number, number] | null => {
      const v = at(x, y);
      return v[2] > 0.05 * F ? [p.cx + (F * v[0]) / v[2], p.cy + (F * v[1]) / v[2]] : null;
    };
    const words: DrawnWord[] = [];
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    for (const piece of u.pieces) {
      const qa = piece.len > 0 ? ease((t - piece.from) / piece.len) : t >= piece.from ? 1 : 0;
      const du = piece.len > 0 ? -0.5 * piece.size * (1 - qa) : 0;
      const pts = [proj(piece.u + du, piece.v), proj(piece.u + du + piece.w, piece.v), proj(piece.u + du + piece.w, piece.v + piece.size), proj(piece.u + du, piece.v + piece.size)];
      if (pts.some(x => !x)) continue;
      const quad = pts as [number, number][];
      const xs = quad.map(q => q[0]);
      const ys = quad.map(q => q[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      bx0 = Math.min(bx0, x0);
      by0 = Math.min(by0, y0);
      bx1 = Math.max(bx1, x1);
      by1 = Math.max(by1, y1);
      // a word that would cross a newer phrase's block fades as it comes near it
      let cover = 1;
      for (const ob of obstacles) {
        const gap = Math.max(ob.x0 - x1, x0 - ob.x1, ob.y0 - y1, y0 - ob.y1);
        cover *= 1 - ob.weight * (1 - clamp(gap / pad));
      }
      words.push({ piece, alpha: planeA * qa * cover, du, quad });
    }
    if (Number.isFinite(bx0)) obstacles.push({ x0: bx0, y0: by0, x1: bx1, y1: by1, weight: order === 0 ? planeA : clamp(planeA / p.o.earlier) });
    const matrix = [ex[0], ex[1], -ex[2], 0, ey[0], ey[1], -ey[2], 0, ez[0], ez[1], -ez[2], 0, c[0], c[1], F - c[2], 1];
    out.push({ unit: u, index, strength: planeA, matrix, words, facing, depth: c[2] });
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

/** How a unit is drawn at t, for the tests and the check of reading: whether every word shows at 0.9 or more, square on within 5°, at its resting size within 5 %, inside the region. */
export const wholeAt = (p: StylePlan, index: number, t: number): boolean => {
  const plane = viewAt(p, t).find(x => x.index === index);
  if (!plane) return false;
  const u = plane.unit;
  if (plane.words.length !== u.pieces.length) return false;
  if (plane.facing < Math.cos(5 * DEG)) return false;
  const sc = p.F / plane.depth;
  if (Math.abs(sc - 1) > 0.05) return false;
  const r = p.region;
  return plane.words.every(w => w.alpha >= 0.9 && w.quad.every(([x, y]) => x >= r.x - 0.5 && x <= r.x + r.width + 0.5 && y >= r.y - 0.5 && y <= r.y + r.height + 0.5));
};
