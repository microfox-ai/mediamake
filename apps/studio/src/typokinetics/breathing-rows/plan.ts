// breathing-rows' plan: the line as stacked rows, each fitted to the width, and how wide and how heavy each row and
// each word is at a moment. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws
// `wordsAt` for the current frame.
//
// The layout is decided once, from the measure at the heavy weight: which words go in which row, each row's size and
// its fitted width. While the line holds, only the drawn width of each word (a horizontal scale) and its weight change,
// so a word never moves to another row. The breath: a row grows from a narrow column to its fitted width as the line
// arrives, then narrows and widens again and again (narrow rows heavy, wide rows hairline), rows one after another like
// a fan, words in a row trading width, sliding sideways in the room the breath leaves. It collapses back to a narrow
// column as it leaves, in the pass that brings the next line in.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options } from './options.ts';

/** A word of a row: its width per px of size at the heavy weight, its place and width when the row is fitted. */
export type Word = { text: string; nat: number; x0: number; w0: number; key: boolean };
/** A row at rest: its top, size and box height, its fitted width and words; a copy is a repeat of the word (decoration, no box). */
export type Row = { y: number; size: number; h: number; fitW: number; gap0: number; words: Word[]; lag: number; dir: number; copy: boolean };
/** One screen: a line (or, with rows `word`, a word or two sung close together, repeated as a fan). */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  from: number;
  /** When the last row has grown to its width. */
  arrive: number;
  /** When it starts to collapse, and when it is gone. */
  exitAt: number;
  to: number;
  /** Seconds each row starts growing after the one above. */
  stagger: number;
  enter: number;
  /** Beat times its breath follows and beats a breath, or null for a steady period. */
  beats: number[] | null;
  perBreath: number;
  beatStep: number;
};
export type StylePlan = { units: Unit[]; o: Options; box: { x: number; y: number; w: number; h: number } };

/** A word as it is drawn at a moment. */
export type WordPose = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  /** Its drawn width over its fitted width. */
  scale: number;
  weight: number;
  opacity: number;
  key: boolean;
  copy: boolean;
};

/** Rows sit this many times their size apart (capitals stack tighter). */
const pitchOf = (o: Options) => (o.caps ? 0.9 : 1.12);
/** A row grows from this share of its width (condensed, still readable) and collapses to the narrow column. */
export const COLUMN_IN = 0.42;
export const COLUMN = 0.12;
/** Seconds a row takes to grow in, a word repeated as a fan a little less; the most the rows' stagger adds up to. */
const ENTER = 0.16;
const ENTER_WORD = 0.14;
const STAGGER_TOTAL = 0.04;
/** Seconds the new screen takes to show fully (from 40%). */
const FADE_IN = 0.06;
/** Seconds the collapse takes when the line leaves on its own; the pass at a handover, the old line collapsing while the next grows in. */
const EXIT = 0.35;
export const PASS = 0.16;
const PASS_WORD = 0.08;
/** While a line holds, no word is drawn narrower than this share of its fitted width. */
export const FLOOR = 0.55;
/** The key word stays condensed and heavy: never wider than this share. */
const KEY_MAX = 0.86;
/** How much words in a row trade width with each other. */
const TRADE = 0.16;
/** A row lags the one above by this share of a breath (a fan); in word rows less, so the repeats spread as a funnel. */
const LAG = 0.22;
const LAG_WORD = 0.07;
/** The repeats of a word (decoration) breathe deeper than a row that is read: down to 35% of their width. */
const COPY_DEPTH = 0.65;
/** A row too short for the width is stretched at most this much (at the heavy weight). */
const STRETCH = 2.2;
/** Words sung closer together than this share a screen, with rows `word`. */
const TOGETHER = 0.28;
const MOST_TOGETHER = 3;
/** Rows of a repeated word. */
const FAN_MIN = 3;
const FAN_MAX = 9;
/** A breath on the beat when the beats come at most this far apart. */
const BEAT_MAX = 0.75;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
const inRange = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const bare = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  if (!inRange(o.size, 20, 800)) o.size = d.size;
  if (!o.font.trim()) o.font = d.font;
  o.rows = oneOf(o.rows, ['line', 'word'], d.rows);
  o.scroll = oneOf(o.scroll, ['drift', 'off', 'wide'], d.scroll);
  if (!inRange(o.hold, 0, 5)) o.hold = d.hold;
  const weight = { ...o.weight };
  if (!inRange(weight.thin, 100, 900)) weight.thin = d.weight.thin;
  if (!inRange(weight.bold, 100, 1000)) weight.bold = d.weight.bold;
  if (weight.bold <= weight.thin) Object.assign(weight, d.weight);
  o.weight = weight;
  const b = { ...o.breath };
  if (!inRange(b.period, 0.4, 20)) b.period = d.breath.period;
  // never narrower than FLOOR while the line holds
  if (!inRange(b.depth, 0, 1)) b.depth = d.breath.depth;
  b.depth = Math.min(b.depth, 1 - FLOOR);
  b.mode = oneOf(b.mode, ['fan', 'block'], d.breath.mode);
  o.breath = b;
  return o;
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(region.width, region.height) * 0.04;

/** The biggest size in this region: `size` is for a region 960 × 1080. */
const capOf = (region: Region, o: Options) => Math.max(6, o.size * Math.min(region.width / 960, region.height / 1080));

/** Seconds a line of n words stays whole after it has arrived, before it starts to go. */
export const readOf = (words: number) => 0.3 + 0.12 * words;

type W = { text: string; start: number; hero: boolean };

/** Which words of a line its htmlText marks with <b>. */
const heroMarks = (line: LyricLine, words: string[]): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
  const heroes = new Set<string>();
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (bare(w)) heroes.add(bare(w));
  return words.map(w => heroes.has(bare(w)));
};

/** A line's words with the time each is sung: its own word times when they match its text, else spread evenly over the line. */
const wordsOf = (line: LyricLine): W[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = line.words?.length === texts.length && line.words.every(w => Number.isFinite(w.start));
  const marks = heroMarks(line, texts);
  let last = -Infinity;
  return texts.map((text, i) => {
    const raw = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / texts.length;
    last = Math.max(last, raw);
    return { text, start: last, hero: marks[i] };
  });
};

/** The key word: the first hero mark, else the longest word (most letters), the first of equals. */
const keyOf = (words: W[]): number => {
  const hero = words.findIndex(w => w.hero);
  if (hero >= 0) return hero;
  let best = 0;
  words.forEach((w, i) => {
    if (bare(w.text).length > bare(words[best].text).length) best = i;
  });
  return best;
};

/** Cuts widths into `n` rows in order, the widest row as narrow as it can be: each row's [first, end). */
const balanced = (widths: number[], space: number, n: number): [number, number][] => {
  const m = widths.length;
  const rowW = (a: number, b: number) => widths.slice(a, b).reduce((s, w) => s + w, 0) + space * (b - a - 1);
  // best[k][i]: the narrowest widest row cutting the first i words into k rows
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const cut = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= n; k++)
    for (let i = k; i <= m; i++)
      for (let j = k - 1; j < i; j++) {
        const v = Math.max(best[k - 1][j], rowW(j, i));
        if (v < best[k][i]) {
          best[k][i] = v;
          cut[k][i] = j;
        }
      }
  const out: [number, number][] = [];
  for (let k = n, i = m; k > 0; k--) {
    out.unshift([cut[k][i], i]);
    i = cut[k][i];
  }
  return out;
};

type Box = { x: number; y: number; w: number; h: number };

/** A row's words placed in its fitted width at a size, left to right. */
const placeRow = (texts: string[], nats: number[], keys: boolean[], size: number, space: number, box: Box): { fitW: number; gap0: number; words: Word[] } => {
  const natW = (nats.reduce((s, n) => s + n, 0) + space * (texts.length - 1)) * size;
  // a row capped by height is stretched toward the width, up to STRETCH
  const stretch = clamp(box.w / Math.max(1e-6, natW), 1, STRETCH);
  const fitW = Math.min(box.w, natW * stretch);
  const gap0 = space * size * stretch;
  let x = box.x + (box.w - fitW) / 2;
  const words = texts.map((text, i) => {
    const w0 = nats[i] * size * stretch;
    const word = { text, nat: nats[i], x0: x, w0, key: keys[i] };
    x += w0 + gap0;
    return word;
  });
  return { fitW, gap0, words };
};

/** A line's words as width-fitted rows filling the box: the row count that fills it best, words in reading order. */
const lineRows = (texts: string[], keys: boolean[], box: Box, cap: number, pitch: number, measure: Measure): Row[] => {
  const nats = texts.map(t => Math.max(1e-6, measure(t, 100) / 100));
  const space = measure(' ', 100) / 100 || 0.25;
  let best: { score: number; rows: Row[] } | null = null;
  for (let n = 1; n <= Math.min(texts.length, 14); n++) {
    const cuts = balanced(nats, space, n);
    let sizes = cuts.map(([a, b]) => Math.min(cap, box.w / ((nats.slice(a, b).reduce((s, v) => s + v, 0) + space * (b - a - 1)) || 1e-6)));
    const tall = sizes.reduce((s, v) => s + v * pitch, 0);
    if (tall > box.h) sizes = sizes.map(s => (s * box.h) / tall);
    const rows: Row[] = [];
    let y = box.y + (box.h - Math.min(tall, box.h)) / 2;
    cuts.forEach(([a, b], r) => {
      const size = sizes[r];
      const placed = placeRow(texts.slice(a, b), nats.slice(a, b), keys.slice(a, b), size, space, box);
      rows.push({ y, size, h: size * pitch, ...placed, lag: 0, dir: 1, copy: false });
      y += size * pitch;
    });
    const filledH = Math.min(tall, box.h) / box.h;
    const filledW = rows.reduce((s, r) => s + (r.fitW / box.w) * r.h, 0) / Math.max(1e-6, rows.reduce((s, r) => s + r.h, 0));
    const score = filledH * filledW - 0.02 * n;
    if (!best || score > best.score + 1e-9) best = { score, rows };
  }
  return best ? best.rows : [];
};

/** A word (or two or three) repeated as a fan of rows, the middle one the real one. */
const fanRows = (text: string, box: Box, cap: number, pitch: number, measure: Measure): Row[] => {
  const nat = Math.max(1e-6, measure(text, 100) / 100);
  let size = Math.min(cap, box.w / nat);
  const n = Math.round(clamp(Math.floor(box.h / (size * pitch)), FAN_MIN, FAN_MAX));
  size = Math.min(size, box.h / (n * pitch));
  const y0 = box.y + (box.h - n * size * pitch) / 2;
  const mid = Math.floor(n / 2);
  return Array.from({ length: n }, (_, r) => ({
    y: y0 + r * size * pitch,
    size,
    h: size * pitch,
    ...placeRow([text], [nat], [r === mid], size, 0, box),
    lag: 0,
    dir: 1,
    copy: r !== mid,
  }));
};

/** Beat times a stretch of the song breathes on, with how many beats a breath: null when its beats are missing or too far apart. */
const beatsFor = (manifest: Manifest, from: number, to: number, o: Options): { beats: number[]; perBreath: number; step: number } | null => {
  if (!o.breath.onBeat) return null;
  const all = (manifest.beats?.list ?? [])
    .map(b => b.t)
    .filter(t => Number.isFinite(t))
    .sort((a, b) => a - b);
  const beats = all.filter(t => t >= from - 1.5 && t <= to + 1.5);
  if (beats.length < 3) return null;
  const steps = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b);
  const step = steps[Math.floor(steps.length / 2)];
  if (!(step > 0.05 && step <= BEAT_MAX)) return null;
  // the breath on the beat lies between the steady period's half and twice it
  return { beats, perBreath: Math.max(1, Math.round(o.breath.period / step)), step };
};

/**
 * One unit a line (or, with rows `word`, a word or a few sung close together). A line arrives at its start, its rows
 * growing one after another from a narrow column to their width; it holds until its last word has been sung and it
 * has been read (0.3 s and 0.12 s a word, about a second for a short line, plus `hold`), then collapses back to a
 * column. The next line's arrival cuts it short: it collapses just before, in the same pass. Nothing stays past the
 * song's last frame. A line with no text is left out; word times are not needed.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const cap = capOf(region, o);
  const pitch = pitchOf(o);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const upper = (s: string) => (o.caps ? s.toLocaleUpperCase() : s);

  type Raw = { id: string; lineId: string; texts: string[]; keys: boolean[]; from: number; natural: number; enter: number; fan: boolean };
  const raw: Raw[] = [];
  [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .forEach(line => {
      const words = wordsOf(line);
      const key = keyOf(words);
      const keys = words.map((_, i) => i === key);
      if (o.rows === 'line') {
        const arrive = line.start + ENTER + STAGGER_TOTAL;
        const natural = Math.max(line.end, arrive + readOf(words.length), words.length <= 2 ? line.start + 1 : 0) + o.hold + EXIT;
        raw.push({ id: line.id, lineId: line.id, texts: words.map(w => upper(w.text)), keys, from: line.start, natural, enter: ENTER, fan: false });
        return;
      }
      // rows `word`: the words in groups sung close together, each held until the next
      const groups: W[][] = [];
      for (const w of words) {
        const g = groups[groups.length - 1];
        if (g && g.length < MOST_TOGETHER && w.start - g[0].start < TOGETHER) g.push(w);
        else groups.push([w]);
      }
      groups.forEach((g, i) => {
        const from = Math.max(line.start, g[0].start);
        const next = groups[i + 1];
        const arrive = from + ENTER_WORD;
        const natural = next
          ? next[0].start
          : Math.max(line.end, arrive + readOf(g.length), groups.length <= 2 ? line.start + 1 : 0) + o.hold + EXIT;
        raw.push({ id: `${line.id}-${i}`, lineId: line.id, texts: [g.map(w => upper(w.text)).join(' ')], keys: [true], from, natural, enter: ENTER_WORD, fan: true });
      });
    });
  raw.sort((a, b) => a.from - b.from);

  const units: Unit[] = [];
  raw.forEach((r, i) => {
    const nextFrom = raw[i + 1]?.from ?? Infinity;
    if (!(Math.min(nextFrom, songEnd) - r.from > 0.02)) return;
    // a screen the next one arrives on stays whole until then and collapses in the pass that grows the next in; one
    // that leaves on its own collapses after its dwell; nothing stays past the song's last frame
    const pass = raw[i + 1]?.lineId === r.lineId ? PASS_WORD : PASS;
    const dwellEnd = r.natural - (r.fan && raw[i + 1]?.lineId === r.lineId ? 0 : EXIT);
    const cut = nextFrom <= dwellEnd;
    let exitAt = cut ? nextFrom : dwellEnd;
    let to = cut ? nextFrom + pass : Math.min(r.natural, nextFrom + pass);
    if (to > songEnd) {
      to = songEnd;
      exitAt = Math.min(exitAt, Math.max(r.from, to - PASS));
    }
    if (!(to - r.from > 0.02)) return;
    const span = Math.min(to, nextFrom) - r.from;
    const rows = r.fan ? fanRows(r.texts[0], box, cap, pitch, measure) : lineRows(r.texts, r.keys, box, cap, pitch, measure);
    const seed = hash(`${r.id}|${r.texts.join(' ')}`);
    rows.forEach((row, k) => {
      row.lag = k * (r.fan ? LAG_WORD : LAG);
      row.dir = (k + seed) % 2 ? 1 : -1;
    });
    const enter = Math.min(r.enter, span * 0.4);
    const stagger = rows.length > 1 ? Math.min(STAGGER_TOTAL, span * 0.1) / (rows.length - 1) : 0;
    const beat = beatsFor(manifest, r.from, to, o);
    units.push({
      id: r.id,
      lineId: r.lineId,
      rows,
      from: r.from,
      arrive: r.from + enter + stagger * Math.max(0, rows.length - 1),
      exitAt: Math.max(r.from, exitAt),
      to,
      stagger,
      enter,
      beats: beat?.beats ?? null,
      perBreath: beat?.perBreath ?? 1,
      beatStep: beat?.step ?? 0,
    });
  });
  return { units, o, box };
};

/** How many beats have passed at t, counting between beats and on past the ends at their usual step. */
const beatCount = (beats: number[], step: number, t: number): number => {
  const n = beats.length;
  if (t <= beats[0]) return (t - beats[0]) / step;
  if (t >= beats[n - 1]) return n - 1 + (t - beats[n - 1]) / step;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
};

/** Breaths since the unit arrived at song time t (on the beat or on the steady period). */
export const breathsAt = (p: StylePlan, u: Unit, t: number): number =>
  u.beats ? (beatCount(u.beats, u.beatStep, t) - beatCount(u.beats, u.beatStep, u.arrive)) / u.perBreath : (t - u.arrive) / p.o.breath.period;

/** The hairline end as it can be read at this size: small type is never drawn thinner than a regular weight. */
const thinAt = (o: Options, size: number) => {
  const floor = Math.min(o.weight.bold, 500);
  return Math.max(o.weight.thin, lerp(floor, o.weight.thin, clamp((size - 50) / 90)));
};

/** The units that show at song time t. */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t > u.from && t < u.to);

/** Every word of a unit as it is drawn at song time t: rows growing, breathing, trading, sliding, collapsing. */
export const posesOf = (p: StylePlan, u: Unit, t: number): WordPose[] => {
  const { o, box } = p;
  const block = o.breath.mode === 'block';
  const phase = breathsAt(p, u, t);
  // a new screen shows at once (condensed), and fully before it is grown to a readable width
  const opacityIn = clamp(0.4 + (0.6 * (t - u.from)) / Math.min(FADE_IN, u.enter));
  const out = u.to - u.exitAt > 0 ? smooth((t - u.exitAt) / (u.to - u.exitAt)) : 0;
  // at a handover the old screen fades fast, so the two are not read on top of each other; leaving on its own, slower
  const len = u.to - u.exitAt;
  const opacityOut = len <= 0 ? 1 : len <= PASS + 1e-9 ? (1 - clamp((t - u.exitAt) / len)) ** 2.5 : clamp((u.to - t) / (len * 0.7));
  const slideShare = o.scroll === 'off' ? 0 : o.scroll === 'wide' ? 1 : 0.45;
  const poses: WordPose[] = [];
  u.rows.forEach((row, k) => {
    const grow = smooth((t - u.from - k * u.stagger) / u.enter);
    // the breath: 1 wide, 0 narrow; a row lags the one above (a fan), or the block breathes as one
    const b = 0.5 + 0.5 * Math.cos(2 * Math.PI * (phase - (block ? 0 : row.lag)));
    const lo = 1 - (row.copy ? Math.max(o.breath.depth, COPY_DEPTH) : o.breath.depth);
    const held = lo + (1 - lo) * b;
    const frac = lerp(lerp(COLUMN_IN, held, grow), COLUMN, out);
    // words trade width with each other in a row (fan only), the row's width kept
    const m = row.words.map((_, j) => (block || row.words.length < 2 ? 1 : 1 + TRADE * Math.sin(2 * Math.PI * phase * 0.62 + j * 2.1 + k)));
    const sum0 = row.words.reduce((s, w) => s + w.w0, 0);
    const mean = row.words.reduce((s, w, j) => s + w.w0 * m[j], 0) / Math.max(1e-6, sum0);
    const floor = Math.min(frac, FLOOR);
    let scales = row.words.map((w, j) => {
      const s = Math.max(floor, (frac * m[j]) / mean);
      return w.key && !block ? Math.min(s, Math.max(floor, KEY_MAX)) : s;
    });
    const gap = row.gap0 * frac;
    const room = row.fitW - gap * (row.words.length - 1);
    const total = row.words.reduce((s, w, j) => s + w.w0 * scales[j], 0);
    if (total > room) scales = scales.map(s => (s * room) / total);
    const width = row.words.reduce((s, w, j) => s + w.w0 * scales[j], 0) + gap * (row.words.length - 1);
    // sideways, in the room the breath leaves inside the box
    const free = Math.max(0, (box.w - width) / 2);
    const slide = slideShare * free * row.dir * Math.sin(2 * Math.PI * phase * 0.5 + k * 1.3);
    let x = box.x + (box.w - width) / 2 + slide;
    const thin = thinAt(o, row.size);
    row.words.forEach((w, j) => {
      const s = scales[j];
      const ww = w.w0 * s;
      // fan: narrow heavy, wide hairline; block: narrow light, wide bold; the key word stays heavy
      const k01 = block ? b : smooth((s - 0.62) / (1.0 - 0.62));
      let weight = block ? lerp(thin, o.weight.bold, lerp(0, k01, grow)) : lerp(o.weight.bold, thin, k01);
      if (w.key) weight = block ? Math.max(weight, lerp(thin, o.weight.bold, 0.75)) : o.weight.bold;
      poses.push({
        text: w.text,
        x,
        y: row.y,
        w: ww,
        h: row.h,
        size: row.size,
        scale: s,
        weight,
        opacity: Math.min(opacityIn, opacityOut) * (row.copy ? 0.82 : 1),
        key: w.key,
        copy: row.copy,
      });
      x += ww + gap;
    });
  });
  return poses;
};

/** Every word drawn at song time t, the old line's and the new one's at a handover. */
export const wordsAt = (p: StylePlan, t: number): WordPose[] => unitsAt(p, t).flatMap(u => posesOf(p, u, t).filter(w => w.opacity > 0.001));

/**
 * What the style draws at song time t as lyric text, in frame pixels: one box a word of a row as it is drawn at that
 * moment (its horizontal scale and slide applied); the repeats of a word in a fan are decoration and have no box.
 * [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  wordsAt(p, t)
    .filter(w => !w.copy)
    .map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, text: w.text }));
