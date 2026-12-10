// letter-fall's plan: which words stand together (a unit: a line, or up to four words of one, rarely more), where their letters
// stand (left-aligned rows at the top of the region), when each word stands up as it is sung, when the unit's letters
// let go, how each letter falls, tumbles, bounces and comes to rest in the heap along the region's floor, and how the
// heap sinks through the floor so it never outgrows its zone. Pure, with no JSX, so it is tested in node with a
// stand-in measure; index.tsx draws the frame.
//
// No physics runs over frames: every letter's path is a closed form of the song time and the plan.
// - A letter stands at its place in the line until its release r (one by one, left to right, over the unit's stagger;
//   on a squeezed unit nearly at once). Then it falls under its own share of gravity (AIR_G of g = G × the region's
//   height a second squared × the `gravity` option; G = 4.4: about 0.6 s from the line to the floor) with its own
//   downward push (AIR_V), slides to its resting x (most of the slide early in its fall) and turns toward its resting
//   angle (a time constant of SPIN s: 30° within TONE), so a line that lets go at once is no longer a row in the air.
//   It strikes its resting place and bounces at most twice, keeping KEEP × `bounce` of its speed each time; then it
//   lies still.
// - Its resting place comes from a stacking worked out here in the order letters land: a height map across the floor
//   (columns of a sixteenth of a letter), each letter's upright box at its resting angle laid on the highest column it
//   covers, with its box overlapping the ones below by 1 - NEST of its height (so letters lie on each other), at the
//   lowest spot within SPREAD of a seeded spot up to SCATTER/2 sizes from where it stood, never beside two neighbours
//   of its line in reading order at one height.
// - Neighbouring letters of a line rest turned opposite ways, each at least TURN_MIN off upright.
// - The heap lives in the bottom ZONE of the region (its zone). It sinks through the floor (sinkAt, never faster than
//   SINK sizes a second) just enough that every landed letter stays inside the zone and no more than capOf letters lie
//   in it; a letter that has sunk below the floor is gone. Before a long gap, a part change or the song's end the floor
//   opens: the last unit's letters fall straight through it, and the heap sinks away, so nothing is left.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { BOUNCE_MAX, BOUNCE_MIN, DEFAULTS, ENTERS, GRAVITY_MAX, GRAVITY_MIN, type Enter, type Options } from './options.ts';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) && v >= a && v <= b ? v : fallback);

/** A word stands whole this long before it is sung, where the song leaves room. */
export const LEAD = 0.1;
/** A unit's first letter is drawn no more than this after its first word is sung, nor more than this before it. */
export const LATE = 0.2;
/** No word is drawn more than this before it is sung. */
export const MAX_EARLY = 0.4;
/** A unit stands whole (every letter at rest, at full tone) at least this long where the song allows. */
export const WHOLE = 0.25;
/** A unit's reading time: READ and PER_READ a word; a line's last unit READ_LINE where nothing forces it off. */
export const READ = 0.3;
export const PER_READ = 0.12;
export const READ_LINE = 1;
/** A line's last unit stands this long after the line is sung, where nothing forces it off. */
export const HOLD = 0.2;
/** Across a line break, a unit never takes a word sung this long or more after the word before it. */
export const MAX_GAP = 0.5;
/** The most words a unit takes (more than 4 only when no split gives each unit its whole time). */
export const MAX_WORDS = 6;
/** A unit's letters let go one after another over this long, where the song leaves room (its room: STAGGER + TONE after its reading time). */
export const STAGGER = 0.35;
/** Squeezed by the next unit, a unit still spreads its release over this long, out of its reading time beyond the 0.25 s whole, where it has that. */
export const SPREAD_MIN = 0.3;
/** For that spread the next unit may come up to this long after its first word is sung (inside LATE). */
export const GIVE = 0.1;
/** A letter that has let go is at the heap's tone and turned TURN_MIN × 0.86 (30° at least) within this long. */
export const TONE = 0.08;
/** The heap's tone: a fallen letter is drawn at this opacity of the live colour. */
export const HEAP_TONE = 0.5;
/** A marked word stands up to this much longer than the rest of its unit, until a later unit needs its place. */
export const HERO_HOLD = 0.7;
/** A marked word's letters let go over up to this long, the last at its let-go. */
export const HERO_SPREAD = 0.12;
/** A gap of more than this between one unit's letting go and the next unit clears the floor. */
export const GAP_CLEAR = 2.5;
/** The heap sinks away over about this long when the floor clears. */
export const CLEAR_SINK = 0.9;
/** At a hard end (a part change, the song's end) whatever is still drawn fades out over this long before it. */
export const FADE_END = 0.15;
/** Gravity: G region heights a second squared at `gravity` 1. */
export const G = 4.4;
/** A bounce keeps KEEP × `bounce` of the letter's speed (0.6 at `bounce` 1, 0.21 at the default). */
export const KEEP = 0.6;
/** A letter turns toward its resting angle with this time constant, s (30° of TURN_MIN's 35 within TONE). */
export const SPIN = 0.04;
/** Every fallen letter rests at least this many degrees off upright, at most TURN_MAX. */
export const TURN_MIN = 35;
export const TURN_MAX = 150;
/** A letter's box lies over the topmost box below it by (1 - NEST) of the smaller of their heights. */
export const NEST = 0.78;
/** A resting letter fades as it sinks, from this share of its box above the floor; it is gone at SUNK. */
export const SINK_FADE = 0.8;
export const SUNK = 0.5;
/** A falling letter comes to rest within this many letter sizes of where it stood. */
export const SPREAD = 4.5;
/** Where a letter would like to rest: up to half this many letter sizes either side of where it stood (seeded), so the heap does not keep the line's order. */
export const SCATTER = 5;
/** Each letter falls under its own share of gravity (seeded, AIR_G[0] to AIR_G[1]) and leaves with its own downward push (AIR_V sizes a second), so a line that lets go at once is no longer a row in the air. */
export const AIR_G = [0.75, 1.35] as const;
export const AIR_V = [0, 10] as const;
/** The heap's zone: this share of the region's height, along its floor. */
export const ZONE = 0.24;
/** The heap sinks no faster than this many letter sizes a second (the floor clearing excepted): it starts early and goes slowly. */
export const SINK = 1.5;
/** The words' size, as a share of the region's shorter side, before a long unit or the region makes them smaller. */
export const SIZE = 0.085;
/** The smallest a word is drawn, as a share of the region's shorter side. */
export const FLOOR_SIZE = 0.045;
/**
 * A letter's box: its advance wide and BODY of the size tall, centred in its line box (the band its strokes fill, without
 * the empty room above and below a line of type). Letters stack on these boxes, and boxesAt gives them.
 */
export const BODY = 0.75;
/** Rows sit this many times the size apart. */
export const PITCH = 1.1;
/** With `blast`, a unit's letters let go over this long and fly toward the viewer for BLAST_T (BLAST_MIN at least). */
export const BLAST_STAGGER = 0.08;
export const BLAST_T = 0.45;
export const BLAST_MIN = 0.15;
/** A thrown letter grows to 1 + BLAST_GROW times its size as it leaves. */
export const BLAST_GROW = 5;
/** At most this many blasts start in any one second. */
export const BLAST_CAP = 2;
/** With `enter: 'drop'`, a letter drops in from DROP_H sizes above over DROP_T s; a word's letters land DROP_SPAN apart at most. */
export const DROP_T = 0.12;
export const DROP_H = 1.2;
export const DROP_SPAN = 0.08;
/** A unit with less than this many seconds before the next one comes in with a shorter drop (a cut at the fastest; the full drop 0.3 s above it). */
export const DROP_PACE = 0.45;
/** A beat this close to a unit's letting go takes it, where the reading bars and the bounds allow. */
export const BEAT_SNAP = 0.15;

/** The options as the plan trusts them: wrong kinds, unknown choices and values out of range give the defaults. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    gravity: within(o.gravity, GRAVITY_MIN, GRAVITY_MAX, DEFAULTS.gravity),
    bounce: within(o.bounce, BOUNCE_MIN, BOUNCE_MAX, DEFAULTS.bounce),
    pile: typeof o.pile === 'boolean' ? o.pile : DEFAULTS.pile,
    blast: typeof o.blast === 'boolean' ? o.blast : DEFAULTS.blast,
    enter: (ENTERS as readonly string[]).includes(o.enter) ? (o.enter as Enter) : DEFAULTS.enter,
  };
};

const bare = (w: string) => w.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs, a combined mark stays on its letter. */
export const graphemes = (s: string): string[] => (segmenter ? [...segmenter.segment(s)].map(g => g.segment) : [...s]);

/**
 * Which of a line's words are marked (<b> in its htmlText): by position where the html spells the line's words, else
 * each marked text taking its first unmarked match in order, so an unmarked repeat of a marked word stays unmarked.
 */
export const markedOf = (html: string, tokens: string[]): boolean[] => {
  const out = tokens.map(() => false);
  if (!html) return out;
  const seq: { w: string; b: boolean }[] = [];
  let bold = 0;
  for (const part of html.split(/(<[^>]+>)/)) {
    if (/^<b\b[^>]*>$/i.test(part)) bold++;
    else if (/^<\/b>$/i.test(part)) bold = Math.max(0, bold - 1);
    else if (!part.startsWith('<')) for (const w of part.split(/\s+/)) if (bare(w)) seq.push({ w: bare(w), b: bold > 0 });
  }
  const mine = tokens.map(bare);
  const spelled = mine.filter(Boolean);
  if (spelled.length === seq.length && spelled.every((w, i) => w === seq[i].w)) {
    let i = 0;
    mine.forEach((w, k) => {
      if (w) out[k] = seq[i++].b;
    });
    return out;
  }
  let from = 0;
  for (const m of seq.filter(x => x.b)) {
    const k = mine.findIndex((w, ix) => ix >= from && w === m.w && !out[ix]);
    if (k >= 0) {
      out[k] = true;
      from = k + 1;
    }
  }
  return out;
};

/** One sung word in the song's order. */
export type Word = { text: string; start: number; end: number; lineIx: number; lineId: string; lineEnd: number; lastOfLine: boolean; hero: boolean };

/** The song's words in sung order: a line's own word times when they spell it, else its text spread over its time. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const shown = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => typeof l.text === 'string' && l.text.trim() && Number.isFinite(l.start))
    .sort((a, b) => a.l.start - b.l.start || a.i - b.i)
    .map(({ l }) => l);
  const out: (Word & { order: number })[] = [];
  shown.forEach((line, lineIx) => {
    const html = typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
    const tokens = line.text.split(/\s+/).filter(Boolean);
    const marked = markedOf(html, tokens);
    const own = (line.words ?? []).filter(w => w.text.trim());
    const usable = own.length === tokens.length && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
    const end = Math.max(Number.isFinite(line.end) ? line.end : line.start, line.start + 0.3);
    const step = (end - line.start) / tokens.length;
    let at = -Infinity;
    const timed = tokens.map((text, k) => {
      const start = Math.max(at, usable ? own[k].start : line.start + k * step);
      at = start;
      return { text, start, end: Math.max(start, usable ? own[k].end : line.start + (k + 1) * step) };
    });
    const lineEnd = Math.max(end, timed[timed.length - 1].end);
    timed.forEach((w, k) =>
      out.push({ ...w, start: Math.max(0, w.start), end: Math.max(0, w.end), lineIx, lineId: line.id, lineEnd, lastOfLine: k === tokens.length - 1, hero: marked[k], order: out.length }),
    );
  });
  return out.sort((a, b) => a.start - b.start || a.order - b.order).map(({ order: _order, ...w }) => w);
};

/**
 * Which words stand together: one search over the whole song (so it looks ahead). A unit is a line, or two to four
 * words of one, built word by word as they are sung (so a slow line builds, its first words standing while the rest are
 * sung); it crosses a line break only where the unit stopped at the break could not stand whole for 0.25 s, and never
 * to a word sung 0.5 s or more after the one before; it prefers its reading time, fewer units, and even ones.
 */
export const groupsOf = (w: Word[], frame: number): [number, number][] => {
  const n = w.length;
  const s = (i: number) => w[i].start;
  const lineLen = new Map<number, number>();
  for (const x of w) lineLen.set(x.lineIx, (lineLen.get(x.lineIx) ?? 0) + 1);
  const cost = (i: number, j: number) => {
    const k = j - i + 1;
    const next = j + 1 < n ? s(j + 1) : Infinity;
    let crossings = 0;
    for (let m = i + 1; m <= j; m++) if (w[m].lineIx !== w[m - 1].lineIx) crossings++;
    // the earliest it can stand whole (its last word up to MAX_EARLY ahead), and the most it can stand before the next
    const best = next - LEAD - Math.max(2 * frame, TONE) - Math.max(s(i) - LEAD, s(j) - MAX_EARLY);
    const comfort = next - LEAD - (STAGGER + TONE) - (s(j) - LEAD);
    const read = READ + PER_READ * k;
    let c = 0.3;
    if (best < WHOLE) c += 6 + 30 * (WHOLE - best);
    c += 0.8 * Math.min(2, Math.max(0, read - comfort));
    c += 3 * crossings;
    if (k > 4) c += 2 * (k - 4);
    c += 0.1 * Math.max(0, k - 3);
    if (k === 1 && !crossings && (lineLen.get(w[i].lineIx) ?? 1) > 1) c += 0.3;
    return c;
  };
  const dp = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  dp[0] = 0;
  for (let j = 0; j < n; j++)
    for (let i = j; i >= 0 && j - i < MAX_WORDS; i--) {
      // a line builds word by word as it is sung, however slow; across a line break a unit never takes a word 0.5 s or more on
      if (i < j && s(i + 1) - s(i) >= MAX_GAP && w[i + 1].lineIx !== w[i].lineIx) break;
      const c = dp[i] + cost(i, j);
      if (c < dp[j + 1]) {
        dp[j + 1] = c;
        from[j + 1] = i;
      }
    }
  const groups: [number, number][] = [];
  for (let j = n; j > 0; j = from[j]) groups.unshift([from[j], j - 1]);
  return groups;
};

/** A letter as the plan places and times it. Times are song seconds; places frame pixels (x, y the centre). */
export type Letter = {
  ch: string;
  unit: number;
  /** Its word's index in the song's word list. */
  word: number;
  /** Its index among its line's letters (the turn alternates along a line). */
  k: number;
  hero: boolean;
  /** Drawn in the key colour (a marked word, under the colour cap). */
  key: boolean;
  x: number;
  y: number;
  w: number;
  size: number;
  /** First drawn (the start of a drop) and whole (standing at its place at full tone). */
  appear: number;
  whole: number;
  /** When it lets go, and how long it takes to reach the heap's tone (a thrown letter: how long it flies). */
  r: number;
  tone: number;
  /** 'fall' rests in the heap; 'through' falls through an open floor (or with the pile off); 'blast' flies at the viewer. */
  mode: 'fall' | 'through' | 'blast';
  /** Its resting place and angle, its box at that angle (W × H), its box's bottom in the heap's own height. */
  xr: number;
  turn: number;
  W: number;
  H: number;
  hb: number;
  epoch: number;
  /** The fall: time to strike, then the two bounces (their times and launch speeds). */
  T1: number;
  T2: number;
  T3: number;
  v2: number;
  v3: number;
  /** A thrown letter's direction (unit vector, x and y) and spin. */
  dx: number;
  dy: number;
  spin: number;
  /** A marked letter held on after its unit (it starts its slide slowly). */
  held: boolean;
  /** A falling letter's own gravity (px/s²) and the downward speed it leaves with (px/s). */
  ga: number;
  v0: number;
  /** Nothing of it is drawn from this time on; it fades out over FADE_END before `fadeBy`. */
  gone: number;
  fadeBy: number;
};

/** What stands together: its words (indexes into the song's word list), when it is first drawn, whole, lets go, and has gone from its place. */
export type Unit = { id: string; words: number[]; size: number; first: number; whole: number; r: number; x: number; mode: 'fall' | 'blast'; through: boolean; epoch: number };

/** A heap's sink: how far it has gone down through the floor at a time (sinkAt). */
type Epoch = { times: number[]; prefix: number[]; suffix: number[]; v: number; clear: { t: number; need: number; v: number } | null };

export type StylePlan = {
  region: Region;
  words: Word[];
  units: Unit[];
  letters: Letter[];
  epochs: Epoch[];
  floor: number;
  zoneTop: number;
  /** The live block's lowest edge: no standing letter reaches below it. */
  liveBottom: number;
  size: number;
  g: number;
  cap: number;
  edge: number;
  fps: number;
  pile: boolean;
};

/** The room kept free inside each edge of the region, where RegionClip fades: thin, so the heap lies on the floor. */
export const edgeOf = (region: Region): number => Math.max(2, Math.min(0.012 * Math.min(region.width, region.height), 10));

/** A marked word's place, as a later letter can need it: its box with PLACE_PAD of its size either side and its size below (it turns and starts to fall there). */
export const PLACE_PAD = 0.9;
export const inPlace = (h: { x: number; y: number; w: number; size: number }, o: { x: number; y: number; w: number; size: number }) =>
  Math.abs(o.x - h.x) < (o.w + h.w) / 2 + PLACE_PAD * h.size && o.y - h.y < (BODY * (o.size + h.size)) / 2 + h.size && h.y - o.y < (BODY * (o.size + h.size)) / 2;

/** The heap's zone height for a region. */
export const zoneOf = (region: Region): number => ZONE * region.height;

/** How many letters may lie in the heap at once, for a region and a size: about the zone's area in letter boxes, at most CAP_MAX (the busiest frame's budget). */
export const CAP_MAX = 60;
export const capOf = (region: Region, size: number): number =>
  Math.round(clamp((1.2 * (region.width * zoneOf(region))) / (0.7 * size * size), 8, CAP_MAX));

/**
 * The words in rows no wider than `width`, each row as full as it can be. A word wider than a row by itself breaks
 * between its letters (`breakWords`), so nothing runs off the region's edge. Each row: its tokens and, for a piece of a
 * broken word, which word it is.
 */
const wrap = (words: string[], width: number, size: number, measure: Measure, breakWords = false): { tok: string; word: number }[][] => {
  const rows: { tok: string; word: number }[][] = [];
  const text = (row: { tok: string }[]) => row.map(x => x.tok).join(' ');
  words.forEach((word, wi) => {
    const pieces: string[] = [];
    if (breakWords && measure(word, size) > width) {
      let cur = '';
      for (const ch of graphemes(word)) {
        if (cur && measure(cur + ch, size) > width) {
          pieces.push(cur);
          cur = '';
        }
        cur += ch;
      }
      if (cur) pieces.push(cur);
    } else pieces.push(word);
    pieces.forEach((tok, pi) => {
      const last = rows[rows.length - 1];
      if (pi === 0 && last && measure(`${text(last)} ${tok}`, size) <= width) last.push({ tok, word: wi });
      else rows.push([{ tok, word: wi }]);
    });
  });
  return rows;
};

/** The upright box of a w × h box turned by `deg`. */
export const turnedBox = (w: number, h: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { W: w * c + h * s, H: w * s + h * c };
};

/** A heap's sink at song time t: px it has gone down through the floor. */
const sinkOf = (e: Epoch, t: number): number => {
  let lo = 0;
  let hi = e.times.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (e.times[m] <= t) lo = m + 1;
    else hi = m;
  }
  // the most any landed letter needs, and the least a later landing needs now, sinking at most e.v px a second
  const past = lo > 0 ? e.prefix[lo - 1] : 0;
  const future = lo < e.times.length ? e.suffix[lo] + e.v * t : 0;
  const clear = e.clear ? e.clear.need - e.clear.v * Math.max(0, e.clear.t - t) : 0;
  return Math.max(0, past, future, clear);
};
export const sinkAt = (p: StylePlan, epoch: number, t: number) => (p.epochs[epoch] ? sinkOf(p.epochs[epoch], t) : 0);

export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const frame = 1 / fps;
  const shorter = Math.min(region.width, region.height);
  const edge = edgeOf(region);
  const floor = region.y + region.height;
  const zone = zoneOf(region);
  const zoneTop = floor - zone;
  const pad = Math.max(edge, 0.05 * shorter);
  const base = Math.max(SIZE * shorter, 1);
  const minSize = FLOOR_SIZE * shorter;
  const left = region.x + pad;
  const width = Math.max(1, region.width - 2 * pad);
  const liveTop = region.y + pad;
  const g = G * region.height * o.gravity;
  const keep = KEEP * o.bounce;
  const duration = manifest.audio?.duration;
  const songEnd = Number.isFinite(duration) ? (duration as number) - frame : Infinity;
  const words = wordsOf(lines);
  const empty: StylePlan = { region, words, units: [], letters: [], epochs: [], floor, zoneTop, liveBottom: zoneTop, size: base, g, cap: capOf(region, base), edge, fps, pile: o.pile };
  if (!words.length) return empty;
  const s = (i: number) => words[i].start;

  // the lines of other parts of the score: everything of this part is gone before the next of them can arrive
  const own = new Set(lines.map(l => l.id));
  const foreign = (manifest.lyrics ?? [])
    .filter(l => !own.has(l.id) && typeof l.text === 'string' && l.text.trim())
    .map(l => l.words?.find(x => x.text.trim())?.start ?? l.start)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const foreignAfter = (t: number) => foreign.find(x => x > t + 1e-6) ?? Infinity;

  // ---- what stands together, and where its letters stand
  const groups = groupsOf(words, frame);
  const liveBottomMax = zoneTop - 0.3 * base;
  const liveH = Math.max(1, liveBottomMax - liveTop);
  type Laid = { size: number; letters: { ch: string; word: number; x: number; y: number; w: number }[]; bottom: number };
  const layout = (ix: number[]): Laid => {
    const texts = ix.map(i => words[i].text);
    const fits = (size: number, rowsMax: number) => {
      const rows = wrap(texts, width, size, measure);
      return rows.length <= rowsMax && rows.length * size * PITCH <= liveH && Math.max(...rows.map(r => measure(r.map(x => x.tok).join(' '), size))) <= width ? rows : null;
    };
    // two rows, shrinking to 0.7 of the size; then three, down to the floor; the size kept is the one that fitted
    let size = base;
    let rows = fits(size, 2);
    while (!rows && size * 0.94 > Math.max(0.7 * base, minSize)) rows = fits((size *= 0.94), 2);
    if (!rows) {
      size = base;
      rows = fits(size, 3);
      while (!rows && size * 0.94 > minSize) rows = fits((size *= 0.94), 3);
    }
    if (!rows) {
      // the floor: words too long for a row break between their letters, in as many rows as the live room holds; a
      // unit longer than that is cut at its last row
      size = Math.max(minSize, Math.min(size, liveH / PITCH / 3));
      rows = wrap(texts, width, size, measure, true).slice(0, Math.max(1, Math.floor(liveH / (size * PITCH))));
    }
    const letters: Laid['letters'] = [];
    rows.forEach((row, r) => {
      const top = liveTop + r * size * PITCH;
      row.forEach(({ tok, word }, ti) => {
        const prefix = row.slice(0, ti).map(x => x.tok).join(' ') + (ti ? ' ' : '');
        let at = 0;
        for (const ch of graphemes(tok)) {
          const before = measure(prefix + tok.slice(0, at), size);
          const w = measure(ch, size);
          at += ch.length;
          if (ch.trim()) letters.push({ ch, word: ix[word], x: left + before + w / 2, y: top + size / 2, w });
        }
      });
    });
    return { size, letters, bottom: liveTop + rows.length * size * PITCH };
  };
  const laid = groups.map(([i, j]) => layout(Array.from({ length: j - i + 1 }, (_, k) => i + k)));
  const liveBottom = Math.max(...laid.map(l => l.bottom));

  // a fast stretch drops shorter (down to a cut), so the reading time is never spent on the drop
  const groupOfWord = words.map((_, wi) => groups.findIndex(([a, z]) => wi >= a && wi <= z));
  const dropScale = (wi: number) => {
    const gi = groupOfWord[wi];
    const room = gi + 1 < groups.length ? s(groups[gi + 1][0]) - s(groups[gi][0]) : Infinity;
    return clamp((room - DROP_PACE) / 0.3);
  };
  // the enter's lead: how long before a word stands whole its first letter is drawn
  const spanOf = (wi: number) => {
    if (o.enter !== 'drop') return 0;
    const n = graphemes(words[wi].text).filter(c => c.trim()).length;
    return dropScale(wi) * (DROP_T + (n > 1 ? DROP_SPAN : 0));
  };
  /** When a unit starting with word i would like its first word whole (its target), so its first letter is drawn no more than LATE early. */
  const target = (i: number) => s(i) - LEAD + Math.max(0, spanOf(i) - (LATE - LEAD));

  // ---- the beats a unit may let go on
  const beatList = (manifest.beats?.list ?? []).filter(b => Number.isFinite(b?.t) && Number.isFinite(b?.strength));
  const strongest = Math.max(0, ...beatList.map(b => b.strength));
  const beats = strongest > 0 ? beatList.filter(b => b.strength >= 0.5 * strongest).map(b => b.t) : [];
  const snap = (r: number, lo: number, hi: number) => {
    let best = r;
    let d = BEAT_SNAP + 1e-9;
    for (const b of beats) if (b >= lo && b <= hi && Math.abs(b - r) < d) [best, d] = [b, Math.abs(b - r)];
    return best;
  };

  // ---- the timeline: when each unit is whole, lets go and has gone; where the floor clears
  const units: Unit[] = [];
  const timing: { C: number; R: number; exit: number; heroR: number; tone: number; fadeBy: number; D: number[] }[] = [];
  const blasts: number[] = [];
  let prevX = 0;
  let epoch = 0;
  // the slowest a letter falls out (its own gravity at the least)
  const throughFall = (lay: Laid) => Math.sqrt((2 * Math.max(1, floor + lay.size - Math.min(...lay.letters.map(l => l.y)))) / (g * AIR_G[0]));
  /**
   * Whether unit v, its leading unit gone at `x`, still stands whole WHOLE after its last word comes whole and lets go
   * (its leave at least TONE) by the latest its own next unit may come, so taking GIVE for the unit before costs it nothing.
   */
  const receiverKeeps = (v: number, x: number) => {
    const [a, z] = groups[v];
    const Fv = Math.min(Math.max(target(a), x + spanOf(a), spanOf(a)), s(a) + LATE - frame);
    const Cv = Math.max(Fv, s(z) - LEAD + Math.max(0, spanOf(z) - (LATE - LEAD)));
    const least = Math.max(Cv + WHOLE, s(z));
    if (v + 1 >= groups.length) return true;
    const n2 = groups[v + 1][0];
    // a bound between them clears the floor instead (that branch keeps the bars)
    if (foreign.some(t => t > s(a) + 1e-6 && t < s(n2) + 1e-6)) return true;
    // its own next unit may come up to LATE late for its leave (as any squeezed unit's may), never later
    return least + Math.max(2 * frame, TONE) <= s(n2) + LATE - frame - spanOf(n2) + 1e-9;
  };
  for (let u = 0; u < groups.length; u++) {
    const [i, j] = groups[u];
    const lay = laid[u];
    const ix = Array.from({ length: j - i + 1 }, (_, k) => i + k);
    const n = ix.length;
    const nLetters = lay.letters.length;
    const lastOfLine = words[j].lastOfLine;
    // first word whole: on its target, after the unit before has gone, never more than LATE after it is sung
    // (a frame inside LATE, so it is readable within LATE on any frame grid)
    const F = Math.min(Math.max(target(i), prevX + spanOf(i), spanOf(i)), s(i) + LATE - frame);
    const natural = (k: number) => Math.max(F, s(k) - LEAD + Math.max(0, spanOf(k) - (LATE - LEAD)));
    const C0 = natural(j);
    const Cmin = Math.max(F, s(j) - MAX_EARLY + spanOf(j));
    const read = READ + PER_READ * n;
    const R0 = lastOfLine ? Math.max(C0 + Math.max(read, READ_LINE), words[j].lineEnd + HOLD) : Math.max(C0 + read, words[j].end);
    const hasHero = ix.some(k => words[k].hero);
    const nextI = u + 1 < groups.length ? groups[u + 1][0] : -1;
    const limit = Math.min(songEnd, foreignAfter(s(i)) - LATE - frame);
    const foreignBetween = nextI >= 0 && foreign.some(t => t > s(i) + 1e-6 && t < s(nextI) + 1e-6);
    let mode: 'fall' | 'blast' = o.blast ? 'blast' : 'fall';
    const exitFullOf = (m: 'fall' | 'blast') => (m === 'blast' ? BLAST_STAGGER + BLAST_T : (nLetters > 1 ? STAGGER : 0) + TONE);
    let C = C0;
    let R = R0;
    let exit = exitFullOf(mode);
    let X: number;
    let fadeBy = Infinity;
    let through = false;
    const nT = nextI >= 0 ? target(nextI) - spanOf(nextI) : Infinity;
    const nMax = nextI >= 0 ? s(nextI) + LATE - frame - spanOf(nextI) : Infinity;
    const ends = nextI < 0 || foreignBetween || nT - (R0 + exit) > GAP_CLEAR || nT > limit;
    if (!ends) {
      // the next unit takes this place: this one has let go (at the heap's tone, turned) by its first frame
      const blastFits = (r: number, e: number) => e >= BLAST_MIN - 1e-9 && blasts.filter(b => b > r - 1 && b <= r).length < BLAST_CAP;
      // squeezed, a unit gives up reading time beyond its 0.25 s whole for its leave: a blast for its flight, a fall
      // for a release spread over SPREAD_MIN (its first letters let go while the last still stand); where even the whole
      // leaves less, the release narrows down to TONE (every letter at once, the air then breaking the row)
      const settle = (m: 'fall' | 'blast') => {
        const full = exitFullOf(m);
        if (R0 + full <= nT) return { C: C0, R: R0, exit: full, X: nT, squeezed: false };
        const room = nT - C0;
        const keep = Math.max(WHOLE, Math.min(read, room - (m === 'blast' ? BLAST_MIN + BLAST_STAGGER : SPREAD_MIN + TONE)));
        const floorEx = m === 'blast' ? 2 * frame : Math.max(2 * frame, TONE);
        let ex = clamp(room - keep, floorEx, full);
        let c = C0;
        if (room - ex < keep) c = Math.max(Cmin, Math.min(C0, nT - ex - keep));
        // it lets go no sooner than its 0.25 s whole and its last word sung; the next unit may come late for that, up
        // to LATE; where even that is short, the leave gives way (down to 2 frames)
        let next = nT;
        const least = Math.max(c + WHOLE, s(j));
        if (next - ex < least) next = Math.min(nMax, Math.max(nT, least + ex));
        // a unit with no room for its leave (a fall's spread, a blast's flight) takes up to GIVE of the next unit's lead
        // (its first word then whole up to GIVE after it is sung, inside LATE)
        const want = m === 'blast' ? BLAST_MIN + BLAST_STAGGER : SPREAD_MIN + TONE;
        // (not by a unit that came GIVE late itself, so the lateness never builds up along a run)
        // (nor where the next unit is itself short of time before a bound)
        const nextRoom = nextI >= 0 ? Math.min(songEnd, foreignAfter(s(nextI)) - LATE - frame) - s(groups[u + 1][1]) : 0;
        if (next - least < want && F <= target(i) + 1e-6 && nextRoom > 1) {
          const given = Math.max(next, Math.min(nMax, s(nextI) + GIVE - spanOf(nextI), least + want));
          // (and only where the unit that comes late still stands whole WHOLE and leaves before its own next unit's
          // target: the lateness is never passed on as a short whole, in any look)
          if (given <= next + 1e-9 || receiverKeeps(u + 1, given)) {
            next = given;
            ex = Math.max(ex, Math.min(full, next - least));
          }
        }
        if (next - ex < least) ex = Math.max(2 * frame, next - least);
        return { C: c, R: Math.max(c, next - ex), exit: ex, X: next, squeezed: true };
      };
      let st = settle(mode);
      if (mode === 'blast' && !blastFits(st.R, st.exit)) st = settle((mode = 'fall'));
      ({ C, R, exit, X } = st);
      if (!st.squeezed && beats.length) R = snap(R, C + read, nT - exit);
      X = Math.max(X, R + exit);
    } else {
      // the floor opens: this unit's letters fall through it and the heap sinks away by the deadline
      through = mode === 'fall';
      const fall = mode === 'blast' ? BLAST_T : throughFall(lay);
      const own = nextI < 0 || foreignBetween || nT > limit ? limit : Math.min(limit, nT - 0.3);
      // a marked word stands its hold before the floor opens under it too, where the time allows
      const Dl = Math.min(own, R0 + exit + Math.max(fall, CLEAR_SINK) + 0.05 + (hasHero && mode === 'fall' ? HERO_HOLD : 0));
      if (mode === 'blast' && (Dl - R0 < BLAST_STAGGER + BLAST_MIN || blasts.filter(b => b > R0 - 1 && b <= R0).length >= BLAST_CAP)) {
        mode = 'fall';
        through = true;
        exit = exitFullOf('fall');
      }
      const fallOut = mode === 'blast' ? BLAST_T : throughFall(lay);
      if (R + exit + fallOut > Dl) {
        // short of time (the song's end, a part change): it still lets go only once its last word is sung and it has
        // stood whole, where the bound leaves that; what has not fallen out by the bound fades (FADE_END)
        const Rmin = Math.max(s(j), C0 + WHOLE);
        exit = clamp(Dl - fallOut - Rmin, Math.max(2 * frame, Math.min(TONE, Dl - Rmin - FADE_END - 2 * frame)), exit);
        R = Math.max(Dl - fallOut - exit, Math.min(Rmin, Dl - FADE_END - 2 * frame - exit));
      }
      if (R < C0 + WHOLE) C = Math.max(Cmin, Math.min(C0, R - WHOLE));
      // the bound wins over the whole time; whatever has not fallen out by then fades
      R = Math.max(R, C + Math.min(WHOLE, Math.max(0, Dl - 2 * frame - C - FADE_END)));
      R = Math.min(Math.max(R, C), Math.max(C, Dl - 2 * frame));
      if (!(R + exit + fallOut > Dl) && beats.length) R = snap(R, C + Math.min(read, R - C), Dl - fallOut - exit);
      X = R + exit;
      fadeBy = Dl;
    }
    if (mode === 'blast') blasts.push(R);
    // a thrown letter flies for `tone` (at least BLAST_MIN); a falling one reaches the heap's tone, turned, in `tone`
    const stagger = mode === 'blast' ? clamp(exit - BLAST_T, 0, BLAST_STAGGER) : Math.max(0, exit - TONE);
    const tone = mode === 'blast' ? exit - stagger : Math.min(TONE, exit);
    // a marked word's latest let-go (its place is checked against the later units once their letters are known)
    const heroR = hasHero && mode === 'fall' ? (ends ? Math.max(R + stagger, Math.min(R + stagger + HERO_HOLD, fadeBy - throughFall(lay) - tone)) : R + stagger + HERO_HOLD) : R + stagger;
    const D = ix.map(k => Math.max(F, Math.min(natural(k), C)));
    units.push({ id: `u${u}`, words: ix, size: lay.size, first: F - spanOf(i), whole: C, r: R, x: X, mode, through, epoch });
    timing.push({ C, R, exit: stagger, heroR, tone, fadeBy, D });
    prevX = X;
    if (ends) epoch++;
  }

  // ---- letters: when each stands, lets go, how it falls; nothing of an epoch is drawn past its end
  const epochEnd = units.map(u => timing.find((_, ix) => units[ix].epoch === u.epoch && Number.isFinite(timing[ix].fadeBy))?.fadeBy ?? Infinity);
  const keyTimes: number[] = [];
  const letters: Letter[] = [];
  const lineCount = new Map<number, number>();
  units.forEach((unit, u) => {
    const lay = laid[u];
    const tm = timing[u];
    const order = lay.letters
      .map((l, ix) => ({ ix, key: (words[l.word].hero ? 1e6 : 0) + l.x + (rng(hash(`${unit.id}${ix}`))() - 0.5) * lay.size * 0.8 }))
      .sort((a, b) => a.key - b.key)
      .map(x => x.ix);
    const rank = new Map(order.map((ix, k) => [ix, k]));
    // the key colour: a marked word's arrival, at most 3 a second
    const keyOf = new Map<number, boolean>();
    for (const wi of unit.words)
      if (words[wi].hero) {
        const at = tm.D[unit.words.indexOf(wi)];
        const ok = keyTimes.filter(t => t > at - 1).length < 3;
        if (ok) keyTimes.push(at);
        keyOf.set(wi, ok);
      }
    lay.letters.forEach((l, ix) => {
      const wordPos = unit.words.indexOf(l.word);
      const whole = tm.D[wordPos];
      const hero = words[l.word].hero;
      const rk = rank.get(ix)!;
      const rand = rng(hash(`${unit.id}:${ix}:${l.ch}`));
      // one after another, left to right with a seeded jitter, inside the unit's stagger
      // (a marked word last: where its place stays free it is held on below)
      const all = lay.letters.length;
      const r = tm.R + (all > 1 ? tm.exit * clamp((rk + (rk && rk < all - 1 ? 0.8 * (rand() - 0.5) : 0)) / (all - 1)) : 0);
      const k = lineCount.get(words[l.word].lineIx) ?? 0;
      lineCount.set(words[l.word].lineIx, k + 1);
      const sign = (k + words[l.word].lineIx) % 2 ? 1 : -1;
      const turn = sign * (TURN_MIN + (TURN_MAX - TURN_MIN) * rand() ** 1.6);
      const { W, H } = turnedBox(l.w, BODY * lay.size, turn);
      const ltrs = lay.letters.filter(x => x.word === l.word);
      const pos = ltrs.indexOf(l);
      const ds = o.enter === 'drop' ? dropScale(l.word) : 0;
      const appear = whole - ds * (DROP_T + (ltrs.length > 1 ? (DROP_SPAN * (ltrs.length - 1 - pos)) / (ltrs.length - 1) : 0));
      const mode: Letter['mode'] = unit.mode === 'blast' ? 'blast' : unit.through || !o.pile ? 'through' : 'fall';
      const ang = rand() * Math.PI * 2;
      const cx = lay.letters.reduce((a, x) => a + x.x, 0) / lay.letters.length;
      const cy = lay.letters.reduce((a, x) => a + x.y, 0) / lay.letters.length;
      const ddx = l.x - cx + Math.cos(ang) * lay.size * 1.6;
      const ddy = l.y - cy + Math.sin(ang) * lay.size * 1.6;
      const dl = Math.hypot(ddx, ddy) || 1;
      letters.push({
        ch: l.ch,
        unit: u,
        word: l.word,
        k,
        hero,
        key: keyOf.get(l.word) ?? false,
        x: l.x,
        y: l.y,
        w: l.w,
        size: lay.size,
        appear,
        whole: o.enter === 'drop' ? appear + ds * DROP_T : whole,
        r,
        tone: tm.tone,
        mode,
        xr: l.x,
        turn,
        W,
        H,
        hb: 0,
        epoch: unit.epoch,
        T1: 0,
        T2: 0,
        T3: 0,
        v2: 0,
        v3: 0,
        dx: ddx / dl,
        dy: ddy / dl,
        spin: (rand() < 0.5 ? -1 : 1) * (40 + 80 * rand()),
        held: false,
        ga: g * (AIR_G[0] + (AIR_G[1] - AIR_G[0]) * rand()),
        v0: lay.size * (AIR_V[0] + (AIR_V[1] - AIR_V[0]) * rand()),
        gone: Infinity,
        fadeBy: epochEnd[u],
      });
    });
  });

  // ---- a marked word stands on after its unit's other letters, until HERO_HOLD or until a later unit's letter is
  // drawn in its place (placeNeeded: where it stands and turns as it lets go), which it leaves TONE before; never before the rest
  units.forEach((unit, u) => {
    const heroes = letters.filter(l => l.unit === u && l.hero);
    const rest = letters.filter(l => l.unit === u && !l.hero);
    if (!heroes.length || !rest.length || unit.mode !== 'fall') return;
    const restEnd = Math.max(...rest.map(l => l.r));
    let latest = timing[u].heroR;
    for (const h of heroes)
      for (const o2 of letters) {
        if (o2.unit <= u || o2.appear >= latest + TONE) continue;
        if (inPlace(h, o2)) latest = Math.min(latest, o2.appear - TONE);
      }
    // a later unit's throw flies across the region (not in its place): a marked word is never left standing under it,
    // it lets go when the first letter is thrown
    for (const o2 of letters) if (o2.unit > u && o2.mode === 'blast') latest = Math.min(latest, o2.r);
    // its letters too let go one after another, left to right, over up to HERO_SPREAD (all by the latest)
    if (latest <= Math.max(...heroes.map(h => h.r))) return;
    const r = latest;
    const spread = Math.min(HERO_SPREAD, r - restEnd);
    const order = [...heroes].sort((a, b) => a.x - b.x || a.y - b.y);
    order.forEach((h, i) => {
      h.r = r - spread + (order.length > 1 ? (spread * i) / (order.length - 1) : spread);
      h.held = true;
    });
  });

  // ---- the heap: stack the letters that rest, in the order they land, one heap an epoch
  const floorLeft = region.x + edge;
  const floorRight = region.x + region.width - edge;
  const col = Math.max(0.5, base / 16);
  const cols = Math.max(1, Math.ceil((floorRight - floorLeft) / col));
  const cap = capOf(region, base);
  const sinkSpeed = SINK * base;
  const epochs: Epoch[] = [];
  const fallTime = (l: Letter, d: number) => (-l.v0 + Math.sqrt(l.v0 * l.v0 + 2 * l.ga * Math.max(1, d))) / l.ga;
  const estLand = (l: Letter) => l.r + fallTime(l, floor - zone / 2 - l.y);
  /**
   * Lays letters on the floor in the order they land: each at the lowest spot within SPREAD of where it stood, its box
   * on the topmost box of every column it covers, sunk into it by (1 - NEST) of the smaller of the two heights.
   */
  const stack = (group: Letter[], each: (l: Letter, ix: number) => void) => {
    const top = new Float64Array(cols);
    const hh = new Float64Array(cols);
    const span = (x: number, W: number) => [Math.max(0, Math.floor((x - W / 2 - floorLeft) / col)), Math.min(cols - 1, Math.ceil((x + W / 2 - floorLeft) / col) - 1)];
    // where each landed letter of a line lies (x, its centre's height), so a letter does not lie down in reading order
    // beside two neighbours of its line
    const placed = new Map<string, { x: number; y: number }>();
    const at = (l: Letter, d: number) => placed.get(`${words[l.word].lineIx}:${l.k + d}`);
    const ordered = (a?: { x: number; y: number }, b?: { x: number; y: number }, c?: { x: number; y: number }, size = 1) =>
      !!a && !!b && !!c && a.x < b.x && b.x < c.x && Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) <= 0.6 * size;
    group.sort((a, b) => estLand(a) - estLand(b) || a.k - b.k).forEach((l, ix) => {
      const pref = l.x + (rng(hash(`x${l.unit}:${l.k}:${l.ch}`))() - 0.5) * SCATTER * l.size;
      let best = { x: pref, hb: 0, c: Infinity };
      for (let step = -SPREAD; step <= SPREAD + 1e-9; step += 0.25) {
        const x = clamp(pref + step * l.size, floorLeft + l.W / 2, Math.max(floorLeft + l.W / 2, floorRight - l.W / 2));
        const [a, b] = span(x, l.W);
        let hb = 0;
        for (let c = a; c <= b; c++) if (top[c] > 0) hb = Math.max(hb, top[c] - (1 - NEST) * Math.min(hh[c], l.H));
        const me = { x, y: hb + l.H / 2 };
        const inOrder = ordered(at(l, -2), at(l, -1), me, l.size) || ordered(at(l, -1), me, at(l, 1), l.size) || ordered(me, at(l, 1), at(l, 2), l.size);
        const c = hb + 0.15 * Math.abs(x - pref) + (inOrder ? 10 * l.size : 0);
        if (c < best.c) best = { x, hb, c };
      }
      l.xr = best.x;
      l.hb = best.hb;
      placed.set(`${words[l.word].lineIx}:${l.k}`, { x: best.x, y: best.hb + l.H / 2 });
      const [a, b] = span(best.x, l.W);
      for (let c = a; c <= b; c++) {
        top[c] = best.hb + l.H;
        hh[c] = l.H;
      }
      each(l, ix);
    });
  };
  for (let e = 0; e < epoch; e++) {
    const needs: { t: number; need: number }[] = [];
    const tops: number[] = [];
    stack(
      letters.filter(l => l.mode === 'fall' && l.epoch === e),
      (l, ix) => {
        const top = l.hb + l.H;
        tops.push(top);
        // it lands inside the zone, and the letter `cap` landings before it has sunk out of sight
        needs.push({ t: estLand(l) - 0.12, need: Math.max(top - zone, ix >= cap ? tops[ix - cap] : 0) });
      },
    );
    needs.sort((a, b) => a.t - b.t);
    const times = needs.map(x => x.t);
    const prefix: number[] = [];
    needs.forEach((x, i) => prefix.push(Math.max(i ? prefix[i - 1] : 0, x.need)));
    const suffix = new Array<number>(needs.length);
    for (let i = needs.length - 1; i >= 0; i--) suffix[i] = Math.max(i + 1 < needs.length ? suffix[i + 1] : -Infinity, needs[i].need - sinkSpeed * needs[i].t);
    // the clear: by the epoch's end every letter of its heap is under the floor
    const end = Math.min(...units.filter(u => u.epoch === e).map(u => timing[units.indexOf(u)].fadeBy));
    const highest = Math.max(0, ...tops);
    const clear = Number.isFinite(end) && tops.length ? { t: end - 0.05, need: highest + 1, v: Math.max(sinkSpeed, (zone + base) / CLEAR_SINK) } : null;
    epochs.push({ times, prefix, suffix, v: sinkSpeed, clear });
  }
  while (epochs.length < epoch) epochs.push({ times: [], prefix: [], suffix: [], v: sinkSpeed, clear: null });

  // ---- each letter's fall, exactly: it strikes its resting place as the heap is at that moment
  for (const l of letters) {
    if (l.mode === 'blast') {
      l.gone = l.r + l.tone;
    } else if (l.mode === 'through') {
      // it drifts sideways as it falls out, each letter its own way (seeded), inside the region
      const drift = (rng(hash(`t${l.unit}:${l.k}:${l.ch}`))() - 0.5) * 0.6 * SCATTER * l.size;
      l.xr = clamp(l.x + drift, floorLeft + l.w / 2, Math.max(floorLeft + l.w / 2, floorRight - l.w / 2));
      l.T1 = fallTime(l, floor + l.size - l.y);
      l.gone = l.r + l.T1;
    } else {
      const ep = epochs[l.epoch];
      const restY = (t: number) => floor - (l.hb + l.H / 2 - sinkOf(ep, t));
      let T = fallTime(l, restY(l.r) - l.y);
      for (let it = 0; it < 4; it++) T = fallTime(l, restY(l.r + T) - l.y);
      l.T1 = T;
      const strike = l.v0 + l.ga * T;
      l.v2 = keep * strike;
      l.T2 = l.v2 > 0.02 * strike ? (2 * l.v2) / l.ga : 0;
      l.v3 = keep * l.v2;
      l.T3 = l.T2 && l.v3 > 0.02 * strike ? (2 * l.v3) / l.ga : 0;
      const landed = l.r + l.T1 + l.T2 + l.T3;
      {
        // gone once half its box has sunk under the floor (it fades as it goes)
        const under = (t: number) => l.hb + SUNK * l.H - sinkOf(ep, t) <= 0;
        let lo = landed;
        let hi = Number.isFinite(l.fadeBy) ? Math.max(landed, l.fadeBy) : landed + 3600;
        if (!under(hi)) l.gone = Infinity;
        else {
          for (let it = 0; it < 40; it++) {
            const m = (lo + hi) / 2;
            if (under(m)) hi = m;
            else lo = m;
          }
          l.gone = hi;
        }
      }
    }
    l.gone = Math.min(l.gone, l.fadeBy);
  }
  return { region, words, units, letters, epochs, floor, zoneTop, liveBottom, size: base, g, cap, edge, fps, pile: o.pile };
};

/** How a letter is drawn at a moment: its centre, turn (degrees), scale, opacity (tone included) and what it is doing. */
export type Pose = { cx: number; cy: number; turn: number; scale: number; alpha: number; state: 'drop' | 'stand' | 'fall' | 'rest' | 'blast' };

const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 2;
/** A marked word's letters start their slide slowly, so they turn in their own place before they cross another's. */
const smooth = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k));
const slide = (l: Letter, k: number) => (l.held ? smooth(k) : easeOut(k));

/** A letter's pose at song time t, or null when it is not drawn. */
export const poseAt = (p: StylePlan, l: Letter, t: number): Pose | null => {
  if (t < l.appear || t >= l.gone) return null;
  const fade = Number.isFinite(l.fadeBy) ? clamp((l.fadeBy - t) / FADE_END) : 1;
  if (fade <= 0) return null;
  if (t < l.r) {
    if (t < l.whole) {
      // dropping in from above, accelerating, landing on its place
      const k = clamp((t - l.appear) / Math.max(1e-6, l.whole - l.appear));
      return { cx: l.x, cy: l.y - DROP_H * l.size * (1 - k * k), turn: 0, scale: 1, alpha: Math.min(1, k / 0.3) * fade, state: 'drop' };
    }
    return { cx: l.x, cy: l.y, turn: 0, scale: 1, alpha: fade, state: 'stand' };
  }
  const tau = t - l.r;
  if (l.mode === 'blast') {
    const k = clamp(tau / l.tone);
    const reach = Math.max(p.region.width, p.region.height);
    return {
      cx: l.x + l.dx * reach * k * k,
      cy: l.y + l.dy * reach * k * k,
      turn: l.spin * (1 - Math.exp(-tau / SPIN)),
      scale: 1 + BLAST_GROW * k * k,
      alpha: (1 - k) * HEAP_TONE * fade + (k < 0.05 ? (1 - HEAP_TONE) * (1 - k / 0.05) : 0),
      state: 'blast',
    };
  }
  const toneK = l.tone > 0 ? clamp(tau / l.tone) : 1;
  const alpha = (1 - (1 - HEAP_TONE) * toneK) * fade;
  const total = l.T1 + l.T2 + l.T3;
  const spinTo = (k: number) => l.turn * (1 - Math.exp(-k / SPIN)) / (1 - Math.exp(-Math.max(total, 1e-3) / SPIN));
  if (l.mode === 'through') {
    const turn = l.turn * (1 - Math.exp(-tau / SPIN));
    return { cx: l.x + (l.xr - l.x) * slide(l, tau / l.T1), cy: l.y + l.v0 * tau + 0.5 * l.ga * tau * tau, turn, scale: 1, alpha, state: 'fall' };
  }
  const ep = p.epochs[l.epoch];
  const restY = p.floor - (l.hb + l.H / 2 - (ep ? sinkOf(ep, t) : 0));
  const cx = l.x + (l.xr - l.x) * slide(l, tau / (l.T1 + 0.5 * l.T2));
  if (tau < l.T1) return { cx, cy: l.y + l.v0 * tau + 0.5 * l.ga * tau * tau, turn: spinTo(tau), scale: 1, alpha, state: 'fall' };
  if (tau < l.T1 + l.T2) {
    const b = tau - l.T1;
    return { cx, cy: restY - (l.v2 * b - 0.5 * l.ga * b * b), turn: spinTo(tau), scale: 1, alpha, state: 'fall' };
  }
  if (tau < total) {
    const b = tau - l.T1 - l.T2;
    return { cx, cy: restY - (l.v3 * b - 0.5 * l.ga * b * b), turn: spinTo(tau), scale: 1, alpha, state: 'fall' };
  }
  // sinking through the floor, it fades from SINK_FADE of its box above the floor to SUNK
  const above = (p.floor - (restY - l.H / 2)) / l.H;
  return { cx: l.xr, cy: restY, turn: l.turn, scale: 1, alpha: alpha * clamp((above - SUNK) / (SINK_FADE - SUNK)), state: 'rest' };
};

/** The letters drawn at song time t, with their poses. */
export const drawnAt = (p: StylePlan, t: number): { l: Letter; pose: Pose }[] => {
  const out: { l: Letter; pose: Pose }[] = [];
  for (const l of p.letters) {
    if (t < l.appear || t >= l.gone) continue;
    const pose = poseAt(p, l, t);
    if (pose && pose.alpha > 0) out.push({ l, pose });
  }
  return out;
};

/** A letter's upright box at a pose, cut to the region (RegionClip cuts what it draws there); null when nothing of it is inside. */
export const boxOf = (p: StylePlan, l: Letter, pose: Pose): TextBox | null => {
  const { W, H } = turnedBox(l.w * pose.scale, BODY * l.size * pose.scale, pose.turn);
  const r = p.region;
  const x0 = Math.max(r.x, pose.cx - W / 2);
  const y0 = Math.max(r.y, pose.cy - H / 2);
  const x1 = Math.min(r.x + r.width, pose.cx + W / 2);
  const y1 = Math.min(r.y + r.height, pose.cy + H / 2);
  if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: l.ch };
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows (standing, falling, lying in the
 * heap, or thrown), the upright box around it at its turn and scale, cut to the region; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  drawnAt(p, t)
    .map(({ l, pose }) => boxOf(p, l, pose))
    .filter((b): b is TextBox => b !== null);

/** Whether a word is readable at t: every letter of it standing at its place at full tone. */
export const wordReadable = (p: StylePlan, wordIx: number, t: number): boolean => {
  const ls = p.letters.filter(l => l.word === wordIx);
  return ls.length > 0 && ls.every(l => {
    const pose = poseAt(p, l, t);
    return !!pose && pose.state === 'stand' && pose.alpha >= 0.9;
  });
};

/** The two luminances' contrast ratio (WCAG). */
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** A #rrggbb colour's relative luminance. */
export const luminance = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const v = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
/** The live words' colour, their edge, and the key colour (the style's own when the video gives none). */
export const WORD = '#ffffff';
export const EDGE = '#111111';
export const KEY = '#ffc23a';
export const isHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c.trim());
export const coloursOf = (colours?: { word?: string; hero?: string; accent?: string }) => {
  const word = isHex(colours?.word) ? colours!.word!.trim() : WORD;
  // the key colour is never the words' own colour
  const hero = isHex(colours?.hero) && colours!.hero!.trim().toLowerCase() !== word.toLowerCase() ? colours!.hero!.trim() : KEY;
  // a dark word colour gets a light edge
  const edge = luminance(word) < 0.2 ? '#f2f2f2' : EDGE;
  return { word, hero, edge };
};

