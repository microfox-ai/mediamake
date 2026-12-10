// soft-fade's plan: which words show together (a phrase: a short line, or a few words of a long one), where their
// letters sit, when each word fades up, when the line's end words turn their second colour, and when the phrase
// fades away. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws the pose of
// each letter at the frame.
//
// The timing, in numbers:
// - a phrase is laid out whole from its first frame (the words not yet sung keep their places empty), so it reads as
//   one held line. Each word fades up by its own sung time: the first word starts LEAD (0.2 s) before it is sung and
//   is whole DONE (0.12 s) after it; a later word fades over `fade.in` (0.45 s) at the most, never starting more than
//   MAX_EARLY (0.4 s) before it is sung. So a short phrase fades up as one, and a longer one fills in softly behind
//   the voice; every word is whole by LATE (0.2 s) after it is sung.
// - a phrase holds whole for its reading time (0.3 s and 0.12 s a word; a second for a line's last phrase when nothing
//   follows), then its letters fade and drop, each a little after another, over `fade.out` (0.6 s).
// - the handover fades through dark: when the next phrase comes before this one could fade alone, this one is gone by
//   the time the next one's first word is PASS (0.4) into its fade (about a third of its strength), so two readable
//   phrases are never on screen at once. Its fade shortens first (to two frames), then the next phrase starts late (up
//   to 0.2 s after its word); lateness never grows along a run, except after a line's end, where the next phrase may
//   wait to give the end words their turn.
// - the colour turn (the lead): each end (or marked) word starts to turn as it is sung and is turned TURN (0.1 s)
//   later; it turns only where it then holds its full colour, whole, TURN_HOLD (0.25 s) before its phrase starts to
//   leave. The phrase cut pays dearly for an end word it leaves without that room, so it holds the phrase or lets the
//   next one wait where the song allows; where no cut can, the word keeps its colour rather than flash.
// - words are joined into phrases over the whole song at once (a small search): a short line is one phrase; a long one
//   is cut into two to four phrases (at its commas where it can); a phrase never joins words sung 0.5 s or more apart,
//   and crosses a line break only when a phrase on either side would otherwise be whole for under 0.25 s.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, LAYOUTS, SUSTAINS, TINTS, type Options } from './options.ts';

/** A phrase's first frame is at most this long before its first word is sung. */
export const LEAD = 0.2;
/** A phrase's first frame is at most this long after its first word, and every word is whole by this long after it is sung. */
export const LATE = 0.2;
/** A word is whole this long after it is sung, where the song leaves room. */
export const DONE = 0.12;
/** A word may be whole up to this long before it is sung, to give its phrase its 0.25 s. */
export const AHEAD = 0.2;
/** No word is drawn more than this long before it is sung. */
export const MAX_EARLY = 0.4;
/** A phrase never joins words sung this long or more apart. */
export const MAX_GAP = 0.5;
/** A phrase is whole at least this long where the song allows. */
export const WHOLE = 0.25;
/** The most words in a phrase. */
export const MAX_WORDS = 8;
/** At a handover the old phrase is gone when the next one's first word is this share into its fade. */
export const PASS = 0.4;
/** A fade away (and a fade up) under this long is a cost: the plan buys it with a little lateness where it can. */
export const EXIT_WANT = 0.15;
const UP_WANT = 0.2;
const UP_LEAST = 0.12;
/** A gap to the next phrase under this (beyond a full fade) is bridged: the phrase holds and hands over in one pass. */
export const BRIDGE = 0.3;
/** Seconds a word takes to turn its second colour. */
export const TURN = 0.1;
/** A turned word holds its full second colour, whole, at least this long before its phrase starts to leave (else it does not turn). */
export const TURN_HOLD = 0.25;
/** What a phrase cut pays for each end (or marked) word it leaves no room to turn: the turn is the look's lead. */
const TURN_LOST = 6;
/** The smallest a word may be drawn, as a share of the region's shorter side. */
export const FLOOR_SIZE = 0.045;
/** At most this many colour or brightness changes of a phrase in any one second. */
export const CHANGES = 3;
/** The pulse: one dim and brighten takes this long, down to this brightness. */
export const PULSE_PERIOD = 2.4;
export const PULSE_LOW = 0.72;
/** Rows sit this many times the size apart. */
const PITCH = 1.32;
/** Letters drop this share of the size as they fade away. */
export const DROP = 0.22;
/** A letter's own delay in the exit, at most this share of the exit. */
const STAGGER = 0.45;
/** The drift: a word's letters start at this share of their spacing short of their places, and open up to rest. */
const DRIFT = 0.4;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) && v >= a && v <= b ? v : fallback);
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
export const smooth = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices too, numbers out of range too. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const d = DEFAULTS;
  return {
    size: within(o.size, 0.045, 0.3, d.size),
    font: o.font.trim() ? o.font : d.font,
    weight: within(o.weight, 100, 900, d.weight),
    caps: o.caps,
    tracking: within(o.tracking, 0, 1.5, d.tracking),
    tint: inList(TINTS, o.tint, d.tint),
    turn: { on: o.turn.on, colour: o.turn.colour },
    drift: o.drift,
    sustain: inList(SUSTAINS, o.sustain, d.sustain),
    layout: inList(LAYOUTS, o.layout, d.layout),
    fade: { in: within(o.fade.in, 0.05, 2, d.fade.in), out: within(o.fade.out, 0.05, 3, d.fade.out) },
    hold: within(o.hold, 0, 5, d.hold),
    heroScale: within(o.heroScale, 1, 2, d.heroScale),
  };
};

const bareWord = (w: string) => w.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** One sung word in the song's order. `turns`: one of its line's end words (or a marked word) that turn colour. */
export type Word = {
  text: string;
  start: number;
  end: number;
  lineIx: number;
  lineId: string;
  lineStart: number;
  lineEnd: number;
  lastOfLine: boolean;
  hero: boolean;
  turns: boolean;
};

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b[^>]*>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]+>/g, ' ').split(/\s+/)) if (bareWord(w)) out.add(bareWord(w));
  return out;
};

/** A line's words with their times: its own when they match its text, else spread evenly over the line. */
const timedWords = (line: LyricLine, tokens: string[]): { start: number; end: number }[] => {
  const n = tokens.length;
  const start0 = Number.isFinite(line.start) ? line.start : 0;
  const end = Math.max(Number.isFinite(line.end) ? line.end : start0, start0);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - start0) / n;
  let at = start0;
  return tokens.map((_, i) => {
    const start = Math.max(at, usable ? own[i].start : start0 + i * step);
    const stop = Math.max(start, usable ? own[i].end : start0 + (i + 0.9) * step);
    at = start;
    return { start, end: stop };
  });
};

/** The song's words in sung order, each with its line. A line with no text is left out. */
export const wordsOf = (lines: LyricLine[]): Word[] => {
  const shown = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => typeof l.text === 'string' && l.text.trim())
    .sort((a, b) => a.l.start - b.l.start || a.i - b.i)
    .map(({ l }) => l);
  const words: (Word & { order: number })[] = [];
  shown.forEach((line, lineIx) => {
    const tokens = line.text.split(/\s+/).filter(Boolean);
    const heroes = heroWords(line);
    const times = timedWords(line, tokens);
    const lineEnd = Math.max(Number.isFinite(line.end) ? line.end : 0, times[times.length - 1].end);
    const marked = tokens.map(t => heroes.has(bareWord(t)));
    // the words that turn: the marked ones; with no marks, the last word, and the one before when the last is short
    const n = tokens.length;
    const turns = marked.some(Boolean) ? marked : tokens.map((_, k) => k === n - 1 || (k === n - 2 && [...bareWord(tokens[n - 1])].length <= 3));
    tokens.forEach((text, k) =>
      words.push({
        text,
        start: Math.max(0, times[k].start),
        end: Math.max(0, times[k].end),
        lineIx,
        lineId: line.id,
        lineStart: Math.max(0, times[0].start),
        lineEnd,
        lastOfLine: k === n - 1,
        hero: marked[k],
        turns: turns[k],
        order: words.length,
      }),
    );
  });
  // overlapping lines: every word keeps its place in the order it is sung
  return words.sort((a, b) => a.start - b.start || a.order - b.order).map(({ order: _order, ...w }) => w);
};

/**
 * A phrase's times. Word m fades up from `a[m]` and is whole at `b[m]`; the phrase is first drawn at `from` (= a[0]),
 * is whole (every word) from `whole`, starts to fade away at `end` and is gone at `to`. `turnAt[m]` is when word m
 * starts to turn its second colour (null: it does not). `pulse` is a stretch of the hold where it dims and brightens.
 */
export type Timed = {
  id: string;
  lineIx: number;
  words: Word[];
  a: number[];
  b: number[];
  from: number;
  whole: number;
  end: number;
  to: number;
  /** It leaves in the pass that brings the next phrase. */
  hand: boolean;
  turnAt: (number | null)[];
  pulse: [number, number] | null;
};

/**
 * The phrases and their times, from the lines alone (no measure, no region). `manifest.lyrics` (every line of the
 * song) bounds them: a phrase is gone, its fade included, LATE and a frame before the next line of another part starts
 * (its fade shortened first, then its hold), never before its own last word has been whole 0.25 s.
 */
export const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const w = wordsOf(lines);
  const n = w.length;
  if (!n) return [];
  const frame = 1 / fps;
  const duration = manifest.audio?.duration;
  const songEnd = Number.isFinite(duration) ? (duration as number) - frame : Infinity;
  const sameLine = (a: number, b: number) => w[a].lineIx === w[b].lineIx;
  // the lines of other parts of the score: a phrase is gone before the next one after its line can arrive
  const own = new Set(lines.map(l => l.id));
  const foreign = (manifest.lyrics ?? [])
    .filter(l => !own.has(l.id) && typeof l.text === 'string' && l.text.trim())
    .map(l => Math.min(l.start, l.words?.find(x => x.text.trim())?.start ?? l.start))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const foreignAfter = (j: number) => foreign.find(t => t > w[j].lineStart + 1e-6) ?? Infinity;
  const limitOf = (j: number) => Math.min(songEnd, foreignAfter(j) - LATE - frame);

  /** How long before its first word a phrase starts to fade up (shorter when `fade.in` is short). */
  const lead = Math.min(LEAD, Math.max(0, o.fade.in - DONE));
  /** The latest a phrase may start, after its lead: its first frame at most LATE after its word, less two frames. */
  const maxLate = lead + LATE - 3 * frame;
  const STEP = 1 / 60;
  const lates = Array.from({ length: Math.floor(maxLate / STEP + 1e-9) + 1 }, (_, i) => Math.min(i * STEP, maxLate));
  const fromOf = (i: number, late: number) => Math.max(0, w[i].start - lead + late);
  const readOf = (i: number, j: number) => {
    const r = 0.3 + 0.12 * (j - i + 1);
    return w[j].lastOfLine ? Math.max(r, 1) : r;
  };

  /** Each word's fade (from a[m], whole at b[m]) for words i..j drawn from `from`, whole by `target` where it can be. */
  const formsOf = (i: number, j: number, from: number, target: number) => {
    const a: number[] = [];
    const b: number[] = [];
    let prev = -Infinity;
    for (let m = i; m <= j; m++) {
      const s = w[m].start;
      // a word that turns is whole by the time its turn is done, so its colour holds from there
      let bm = Math.min(s + (o.turn.on && w[m].turns ? Math.min(DONE, TURN) : DONE), target);
      bm = Math.max(bm, s - AHEAD, prev, from + 2 * frame);
      // whole within LATE of being sung, on the frame grid
      bm = Math.min(bm, Math.max(s + LATE - frame, from + 2 * frame));
      let am = m === i ? from : Math.max(from, bm - o.fade.in, s - MAX_EARLY);
      am = Math.min(am, bm - frame);
      a.push(m === i ? from : Math.max(from, am));
      b.push(bm);
      prev = bm;
    }
    return { a, b, whole: Math.max(...b) };
  };
  /** The forms of a phrase that stops being whole at `end`: pulled ahead of the singing (at most AHEAD) to be whole WHOLE. */
  const formsTo = (i: number, j: number, from: number, end: number) => {
    const plain = formsOf(i, j, from, Infinity);
    return end - plain.whole >= WHOLE ? plain : formsOf(i, j, from, end - WHOLE);
  };

  /**
   * When words i..j, first drawn at `from`, stop being whole (`end`) and are gone (`to`), with the next phrase drawn
   * `nextLate` after its lead: at its arrival in one pass when it comes soon or in the same line (a handover), or
   * alone after the reading time.
   */
  const endOf = (i: number, j: number, from: number, nextLate: number): { end: number; to: number; hand: boolean } => {
    const last = w[j];
    const read = readOf(i, j);
    const plain = formsOf(i, j, from, Infinity).whole;
    const lastEnd = last.lastOfLine ? Math.max(last.end, last.lineEnd) : last.end;
    const natural = Math.max(lastEnd, plain + read) + o.hold;
    const next = w[j + 1];
    const limit = limitOf(j);
    const earliest = (end: number) => Math.max(end, from + 2 * frame);
    if (next && !(foreignAfter(j) < next.start - 1e-9)) {
      const fn = fromOf(j + 1, nextLate);
      if ((sameLine(j, j + 1) || fn <= natural + o.fade.out + BRIDGE) && fn <= limit) {
        // gone before the next phrase's first word can be a third up, at its quickest (its fade lengthens this later)
        const to = Math.min(fn + PASS * Math.max(2 * frame, next.start - AHEAD - fn), songEnd);
        // the fade takes what the reading time leaves, a visible one where the words can be whole ahead of the singing
        // for it, else shorter (to two frames) before the phrase is whole under 0.25 s
        const soonest = formsOf(i, j, from, -Infinity).whole;
        let e = Math.min(o.fade.out, Math.max(EXIT_WANT, to - plain - read));
        if (to - e - soonest < WHOLE) e = Math.max(2 * frame, Math.min(e, to - soonest - WHOLE));
        const end = earliest(Math.min(to - e, to - frame));
        return { end, to: Math.max(to, end + frame), hand: true };
      }
    }
    const bound = Math.min(limit, next ? fromOf(j + 1, 0) : Infinity);
    let e = o.fade.out;
    let end = natural;
    if (end + e > bound) {
      e = Math.max(2 * frame, Math.min(e, bound - end));
      // never gone before the last word has been whole 0.25 s (it may be whole ahead of the singing for that)
      if (end + e > bound) end = Math.max(bound - e, formsOf(i, j, from, -Infinity).b[j - i] + WHOLE - e);
    }
    end = earliest(end);
    return { end, to: Math.min(end + e, songEnd), hand: false };
  };

  /** Whether a word sung at s and whole at bm, turning as it is sung, holds its full colour TURN_HOLD before `end`. */
  const roomToTurn = (s: number, bm: number, end: number) => end - Math.max(s + TURN, bm) >= TURN_HOLD + frame - 1e-9;
  const textLength = (i: number, j: number) => w.slice(i, j + 1).reduce((s, x) => s + [...x.text].length, 0) + (j - i);
  const PUNCT = /[,.;:!?\u2014\u2013-]["'\u201d\u2019)]*$/u;
  /**
   * What a phrase costs: under 0.25 s whole is dear; short of its reading time, a fade away or up under EXIT_WANT,
   * lateness, line breaks crossed, cuts inside a line and long phrases cost a little.
   */
  const costOf = (i: number, j: number, whole: number, late: number, exit: number, up: number, end: number, b: number[]) => {
    const k = j - i + 1;
    let c = 0;
    // the turn is the look's lead: an end (or marked) word the cut leaves no room to hold its colour is dear
    // (a phrase that runs on into the next line buys its end word no room: the next line's words would share its time)
    if (o.turn.on) for (let m = i; m <= j; m++) if (w[m].turns && !(roomToTurn(w[m].start, b[m - i], end) && sameLine(m, j))) c += TURN_LOST;
    if (whole < WHOLE - 1e-9) c += 5 + 20 * (WHOLE - whole);
    c += 0.6 * Math.max(0, Math.min(readOf(i, j), 1) - whole);
    c += 2 * Math.max(0, EXIT_WANT - exit) + 5 * Math.max(0, UP_WANT - up) + 10 * Math.max(0, UP_LEAST - up);
    c += late;
    let crossings = 0;
    for (let m = i + 1; m <= j; m++) if (!sameLine(m - 1, m)) crossings++;
    c += 3 * crossings;
    if (crossings && !w[j].lastOfLine) c += 2;
    if (!w[j].lastOfLine) c += PUNCT.test(w[j].text) ? 0.15 : 0.5;
    if (k > 5) c += 1.2 * (k - 5);
    const chars = textLength(i, j);
    if (chars > 26) c += 0.06 * (chars - 26);
    return c;
  };

  // best[i][l]: the least cost of the song from word i on, its phrase first drawn lates[l] after its lead
  type Step = { cost: number; j: number; next: number };
  const best: Step[][] = Array.from({ length: n + 1 }, () => []);
  for (let l = 0; l < lates.length; l++) best[n][l] = { cost: 0, j: n, next: 0 };
  for (let i = n - 1; i >= 0; i--) {
    for (let l = 0; l < lates.length; l++) {
      const from = fromOf(i, lates[l]);
      let out: Step = { cost: Infinity, j: i, next: 0 };
      for (let j = i; j < n && j - i < MAX_WORDS; j++) {
        if (j > i && w[j].start - w[j - 1].start >= MAX_GAP) break;
        // the next phrase may start late to give this one its time and its fade, never later than this one is late
        // (lateness never grows), except after a line's end, where it may wait to give the end words their turn;
        // a later start than one that already gives all that buys nothing
        const most = j + 1 < n ? (l > 0 && !(o.turn.on && w[j].lastOfLine) ? l : lates.length - 1) : 0;
        const want = Math.min(readOf(i, j), 1);
        for (let nl = 0; nl <= most; nl++) {
          const e = endOf(i, j, from, lates[nl]);
          if (nl > 0 && !e.hand) break;
          const forms = formsTo(i, j, from, e.end);
          const whole = e.end - forms.whole;
          const c = costOf(i, j, whole, lates[l], e.to - e.end, forms.b[0] - from, e.end, forms.b) + best[j + 1][nl].cost;
          if (c < out.cost) out = { cost: c, j, next: nl };
          const turned = !o.turn.on || w.slice(i, j + 1).every((x, k) => !x.turns || (roomToTurn(x.start, forms.b[k], e.end) && sameLine(i + k, j)));
          if (!e.hand || (whole >= want - 1e-9 && e.to - e.end >= EXIT_WANT - 1e-9 && turned)) break;
        }
      }
      best[i][l] = out;
    }
  }

  const units: Timed[] = [];
  const lastIx: number[] = [];
  for (let i = 0, l = 0; i < n; ) {
    const step = best[i][l];
    const from = fromOf(i, lates[l]);
    const e = endOf(i, step.j, from, lates[step.next]);
    const forms = formsTo(i, step.j, from, e.end);
    const words = w.slice(i, step.j + 1);
    units.push({
      id: `${words[0].lineId}:${i}`,
      lineIx: words[0].lineIx,
      words,
      a: forms.a,
      b: forms.b,
      from,
      whole: forms.whole,
      end: Math.min(e.end, e.to),
      to: e.to,
      hand: e.hand,
      turnAt: words.map(() => null),
      pulse: null,
    });
    lastIx.push(step.j);
    i = step.j + 1;
    l = step.next;
  }
  // a handover's fade runs on to where the next phrase's first word, as it really fades up, is a third up
  units.forEach((u, k) => {
    const next = units[k + 1];
    if (!u.hand || !next) return;
    u.to = Math.max(u.to, Math.min(next.from + PASS * (next.b[0] - next.from), limitOf(lastIx[k]), songEnd));
  });
  const kept = units.filter(u => u.to - u.from >= frame && u.from < songEnd);

  // the colour turns: each end (or marked) word at its own sung time, when it can hold its full colour TURN_HOLD before
  // its phrase starts to leave (else it does not turn, rather than flash); a phrase changes colour or brightness at most
  // 3 times in a second, and turns start at most 3 times in a second on screen: where a word would break either, the
  // later word turns and the earlier one does not
  const capOk = (times: number[]) => {
    const s = [...new Set(times.map(t => Math.round(t * 1000)))].sort((x, y) => x - y);
    for (let a = 0; a < s.length; a++) if (s.filter(x => x >= s[a] && x < s[a] + 1000).length > CHANGES) return false;
    return true;
  };
  const turnStarts: number[] = [];
  for (const u of kept) {
    u.pulse = null;
    if (o.sustain === 'pulse') {
      const p0 = u.whole + 0.5;
      const periods = Math.floor((u.end - 0.4 - p0) / PULSE_PERIOD);
      if (periods >= 1) u.pulse = [p0, p0 + periods * PULSE_PERIOD];
    }
    const pulseChanges = u.pulse ? Array.from({ length: 2 * Math.round((u.pulse[1] - u.pulse[0]) / PULSE_PERIOD) }, (_, k) => u.pulse![0] + (k * PULSE_PERIOD) / 2) : [];
    if (!o.turn.on) continue;
    const base = [u.from, u.end, ...pulseChanges];
    const chosen: number[] = [];
    for (let m = u.words.length - 1; m >= 0; m--) {
      const x = u.words[m];
      if (!x.turns || !roomToTurn(x.start, u.b[m], u.end)) continue;
      if (!capOk([...base, ...chosen, x.start]) || !capOk([...turnStarts, x.start])) continue;
      chosen.push(x.start);
      turnStarts.push(x.start);
      u.turnAt[m] = x.start;
    }
  }
  return kept;
};

/** A letter (a grapheme), or a word or piece of one kept whole where splitting would break its script, placed in frame pixels. */
export type Piece = { text: string; x: number; y: number; w: number; size: number; word: number; k: number; of: number; lag: number };
export type Unit = Timed & { size: number; pieces: Piece[]; place: 0 | 1 };
export type StylePlan = { units: Unit[]; options: Options; region: Region; fps: number; songEnd: number };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => {
  const short = Math.min(region.width, region.height);
  return Math.min(short * o.size * 0.5, region.width / 8, region.height / 8);
};

const SEGMENTER = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A text's letters as a reader sees them: a Telugu letter keeps its vowel signs. */
export const graphemes = (s: string): string[] => (SEGMENTER ? [...SEGMENTER.segment(s)].map(g => g.segment) : [...s]);
/** Scripts whose letters stand alone, so letter-spacing may part them; a word in any other script is kept whole. */
const SPLITS = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{N}\p{P}\p{S}\p{M}]+$/u;

/** Scripts written with no spaces between words. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** A word of a phrase as laid out: its pieces' texts, and whether it follows the word before with no space (a long word broken over rows). */
type Token = { word: number; pieces: string[]; glued: boolean; hero: boolean };

/** Where a phrase's place is: the box its rows fit in, and how its rows line up in it. */
type Place = { x: number; y: number; width: number; height: number; align: 'centre' | 'left' | 'right' };

const placesOf = (region: Region, o: Options, S: number): [Place, Place] => {
  const edge = edgeOf(region, o);
  const inner = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge - DROP * S) };
  if (o.layout === 'centre') {
    const p: Place = { ...inner, align: 'centre' };
    return [p, p];
  }
  // credits: two places, the upper one against the left, the lower one against the right, taken in turn
  const w = inner.width * 0.82;
  const h = inner.height / 2;
  return [
    { x: inner.x, y: inner.y, width: w, height: h, align: 'left' },
    { x: inner.x + inner.width - w, y: inner.y + h, width: w, height: h, align: 'right' },
  ];
};

/**
 * A phrase's words placed in its place: one row at the size, or letter-spacing given up first, then two or three
 * rows, then smaller (never under the floor unless nothing else fits). A word too wide for the place is broken between
 * its letters.
 */
const layout = (u: Timed, place: Place, o: Options, measure: Measure, S: number, floor: number): { size: number; pieces: Piece[] } => {
  const texts = u.words.map(x => (o.caps ? x.text.toUpperCase() : x.text));
  // widths at any size are the width at size S, scaled: one measure of each text while the size is searched
  const cache = new Map<string, number>();
  const wide = (s: string, size: number) => {
    let v = cache.get(s);
    if (v === undefined) cache.set(s, (v = measure(s, S)));
    return (v * size) / S;
  };
  const baseTokens: Token[] = texts.map((t, m) => {
    const g = graphemes(t);
    return { word: m, pieces: SPLITS.test(t) ? g : [t], glued: false, hero: u.words[m].hero };
  });
  const scaleOf = (tk: Token) => (tk.hero ? o.heroScale : 1);
  const tokenWidth = (tk: Token, size: number, track: number) => {
    const s = size * scaleOf(tk);
    return wide(tk.pieces.join(''), s) + track * s * Math.max(0, tk.pieces.length - 1);
  };
  const gapOf = (size: number, track: number) => wide(' ', size) + track * size;
  /** Tokens that fit `width`: a token wider than it is cut between its letters (graphemes) into glued pieces. */
  const breakTokens = (tokens: Token[], width: number, size: number, track: number): Token[] =>
    tokens.flatMap(tk => {
      if (tokenWidth(tk, size, track) <= width) return [tk];
      const letters = tk.pieces.length > 1 ? tk.pieces : graphemes(tk.pieces[0]);
      const split = tk.pieces.length > 1;
      const out: Token[] = [];
      let cur: string[] = [];
      const piecesOf = (ls: string[]) => (split ? ls : [ls.join('')]);
      for (const ch of letters) {
        const next = [...cur, ch];
        if (cur.length && tokenWidth({ ...tk, pieces: piecesOf(next) }, size, track) > width) {
          out.push({ ...tk, pieces: piecesOf(cur), glued: out.length > 0 });
          cur = [ch];
        } else cur = next;
      }
      if (cur.length) out.push({ ...tk, pieces: piecesOf(cur), glued: out.length > 0 });
      return out;
    });
  const rowWidth = (row: Token[], size: number, track: number) => row.reduce((s, tk, k) => s + tokenWidth(tk, size, track) + (k && !tk.glued ? gapOf(size, track) : 0), 0);
  const greedy = (tokens: Token[], width: number, size: number, track: number): Token[][] => {
    const rows: Token[][] = [];
    for (const tk of tokens) {
      const last = rows[rows.length - 1];
      if (last && rowWidth([...last, tk], size, track) <= width) last.push(tk);
      else rows.push([tk]);
    }
    return rows;
  };
  const rowHeight = (row: Token[], size: number) => size * Math.max(...row.map(scaleOf)) * PITCH;
  /** The tokens in at most n rows as even as can be, or null when they do not fit the place at this size. */
  const rowsIn = (tokens: Token[], n: number, size: number, track: number): Token[][] | null => {
    let rows: Token[][];
    if (n === 1) rows = [tokens];
    else {
      let lo = Math.max(...tokens.map(tk => tokenWidth(tk, size, track)));
      let hi = rowWidth(tokens, size, track);
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (greedy(tokens, mid, size, track).length <= n) hi = mid;
        else lo = mid;
      }
      rows = greedy(tokens, hi, size, track);
    }
    if (rows.length > n || rows.reduce((s, r) => s + rowHeight(r, size), 0) > place.height + 1e-6) return null;
    return Math.max(...rows.map(r => rowWidth(r, size, track))) <= place.width + 1e-6 ? rows : null;
  };
  const tracks = [...new Set([o.tracking, o.tracking * 0.6, o.tracking * 0.3])];
  let chosen: { rows: Token[][]; size: number; track: number } | null = null;
  /** Writing with no spaces between words (Japanese, Chinese) breaks between its letters at any size; other words only when nothing else fits. */
  const unspaced = (tokens: Token[], size: number, track: number) =>
    tokens.flatMap(tk => (NO_SPACES.test(tk.pieces.join('')) ? breakTokens([tk], place.width, size, track) : [tk]));
  // at the size: fewer rows first, each with as much of the letter-spacing as fits
  for (let n = 1; n <= 3 && !chosen; n++)
    for (const track of tracks) {
      const rows = rowsIn(n === 1 ? baseTokens : unspaced(baseTokens, S, track), n, S, track);
      if (rows) {
        chosen = { rows, size: S, track };
        break;
      }
    }
  // smaller, down to the floor, with a little letter-spacing
  if (!chosen) {
    const track = o.tracking * 0.3;
    const fits = (size: number) => [1, 2, 3].some(n => rowsIn(breakTokens(baseTokens, place.width, size, track), n, size, track));
    let lo = floor;
    let hi = S;
    if (fits(lo)) {
      for (let k = 0; k < 16; k++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      const tokens = breakTokens(baseTokens, place.width, lo, track);
      const rows = [1, 2, 3].map(n => rowsIn(tokens, n, lo, track)).find(Boolean)!;
      chosen = { rows, size: lo, track };
    }
  }
  // nothing fits above the floor: no letter-spacing, as many rows as it takes, smaller still only if they will not fit
  if (!chosen) {
    let size = floor;
    let rows = greedy(breakTokens(baseTokens, place.width, size, 0), place.width, size, 0);
    while (rows.reduce((s, r) => s + rowHeight(r, size), 0) > place.height && size > 2) {
      size *= 0.92;
      rows = greedy(breakTokens(baseTokens, place.width, size, 0), place.width, size, 0);
    }
    chosen = { rows, size, track: 0 };
  }
  const { rows, size, track } = chosen;
  const total = rows.reduce((s, r) => s + rowHeight(r, size), 0);
  let top = place.y + (place.height - total) / 2;
  const pieces: Piece[] = [];
  const random = rng(hash(u.id));
  for (const row of rows) {
    const rh = rowHeight(row, size);
    const big = size * Math.max(...row.map(scaleOf));
    const rw = rowWidth(row, size, track);
    let x = place.align === 'left' ? place.x : place.align === 'right' ? place.x + place.width - rw : place.x + (place.width - rw) / 2;
    // the row's letters share a baseline: a bigger word sits on the same line as the rest
    const baseline = top + (rh - big) / 2 + big * 0.8;
    row.forEach((tk, k) => {
      if (k && !tk.glued) x += gapOf(size, track);
      const s = size * scaleOf(tk);
      const word = tk.pieces.join('');
      let at = 0;
      tk.pieces.forEach((p, q) => {
        const px = x + wide(word.slice(0, at), s) + q * track * s;
        const pw = wide(p, s);
        pieces.push({ text: p, x: px, y: baseline - s * 0.8, w: pw, size: s, word: tk.word, k: q, of: tk.pieces.length, lag: random() * STAGGER });
        at += p.length;
      });
      x += tokenWidth(tk, size, track);
    });
    top += rh;
  }
  return { size, pieces };
};

/**
 * The phrases, their letters placed, and their times. A line with no text is left out; word times are not needed (a
 * line's words are spread over its time). An option of the wrong kind or out of range falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const short = Math.min(region.width, region.height);
  const S = o.size * short;
  const floor = Math.min(S, FLOOR_SIZE * short);
  const places = placesOf(region, o, S);
  const frame = 1 / fps;
  const duration = manifest.audio?.duration;
  const songEnd = Number.isFinite(duration) ? (duration as number) - frame : Infinity;
  const units: Unit[] = timeline(lines, o, manifest, fps).map((u, k) => {
    const place = (k % 2) as 0 | 1;
    const laid = layout(u, places[place], o, measure, S, floor);
    return { ...u, size: laid.size, pieces: laid.pieces, place };
  });
  return { units, options: o, region, fps, songEnd };
};

/** How a letter shows at song time t: its strength (0 to 1), its sideways drift and drop (px), how far it has turned colour (0 to 1). */
export type Pose = { alpha: number; dx: number; drop: number; turn: number };

/** A letter's pose at song time t (null when it does not show). */
export const poseAt = (p: StylePlan, u: Unit, piece: Piece, t: number): Pose | null => {
  if (t < u.from || t >= u.to || t < 0 || t >= p.songEnd) return null;
  const m = piece.word;
  const a = u.a[m];
  const b = u.b[m];
  if (t <= a) return null;
  const k = clamp((t - a) / Math.max(1e-6, b - a));
  let alpha = smooth(k);
  // the drift: the word's letters start a little closer together and open up to their places as it fades up
  const track = Math.max(p.options.tracking, 0.08);
  const dx = p.options.drift && piece.of > 1 ? -(piece.k - (piece.of - 1) / 2) * track * piece.size * DRIFT * (1 - smooth(k)) : 0;
  let drop = 0;
  if (t > u.end) {
    // the letters fade and drop unevenly, each from its own moment in the fade
    const e = u.to - u.end;
    const q = clamp((t - u.end - piece.lag * e) / Math.max(1e-6, e * (1 - STAGGER)));
    alpha *= 1 - smooth(q);
    drop = DROP * u.size * q * q;
  }
  const at = u.turnAt[m];
  const turn = at === null ? 0 : smooth((t - at) / TURN);
  if (alpha <= 0.002) return null;
  return { alpha, dx, drop, turn };
};

/** How bright a phrase is at t, 1 = as it is: the pulse dims and brightens it slowly while it holds. */
export const brightnessAt = (u: Unit, t: number): number => {
  if (!u.pulse || t <= u.pulse[0] || t >= u.pulse[1]) return 1;
  return 1 - (1 - PULSE_LOW) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (t - u.pulse[0])) / PULSE_PERIOD));
};

/** The phrases that show at t. */
export const liveAt = (p: StylePlan, t: number): Unit[] => (t < 0 || t >= p.songEnd ? [] : p.units.filter(u => t >= u.from && t < u.to));

/** Every letter that shows at t, with its pose. */
export const piecesAt = (p: StylePlan, t: number): { unit: Unit; piece: Piece; pose: Pose }[] =>
  liveAt(p, t).flatMap(unit =>
    unit.pieces.flatMap(piece => {
      const pose = poseAt(p, unit, piece, t);
      return pose ? [{ unit, piece, pose }] : [];
    }),
  );

/** Whether a word of a phrase is whole at t: every letter at full strength, at its place, not leaving. */
export const wordWhole = (u: Unit, m: number, t: number): boolean => t >= u.b[m] && t <= u.end && t < u.to;
/** Whether the whole phrase is whole at t. */
export const isWhole = (u: Unit, t: number): boolean => u.words.every((_, m) => wordWhole(u, m, t));

/**
 * What the style draws at song time t, in frame pixels: one box a letter (or a word kept whole) that shows at any
 * strength, where it is at that moment (its drift and drop applied), before any glow; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  piecesAt(p, t).map(({ piece, pose }) => ({ x: piece.x + pose.dx, y: piece.y + pose.drop, w: piece.w, h: piece.size, text: piece.text }));

// ---- colours (pure, so the tests can read them)

/** Quiet tints mixed into the word colour, one a line in turn; deep colours of their own; the turn's own red. */
const QUIET = ['', '#a9c8ff', '#ffb3bd', '#ffd38f', '#a8ecc6', '#cdb8ff'];
const DEEP = ['#ece8e1', '#e4474c', '#4da6ff', '#f19d38', '#5bc98a'];
export const TURN_RED = '#e8392f';

const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const hexOf = ([r, g, b]: number[]) => `#${[r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
/** `a` mixed toward `b` by k (0 to 1); a colour that is not a hex colour is taken as it is. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return k < 0.5 ? a : b;
  return hexOf(x.map((v, i) => v + (y[i] - v) * clamp(k)));
};

/** A hex colour as CSS rgba() with strength a; a colour that is not hex is taken as it is. */
export const rgbaOf = (c: string, a: number): string => {
  const x = rgbOf(c);
  return x ? `rgba(${x.join(',')},${clamp(a).toFixed(3)})` : c;
};

/** A phrase's own colour (its line's) and the colour its end words turn, from the options and the video's colours. */
export const coloursOf = (p: StylePlan, u: Unit, colours?: { word?: string; hero?: string; accent?: string }): { base: string; turn: string } => {
  const word = colours?.word && rgbOf(colours.word) ? colours.word : '#ffffff';
  const o = p.options;
  const i = u.lineIx;
  const base = o.tint === 'one' ? word : o.tint === 'deep' ? DEEP[i % DEEP.length] : QUIET[i % QUIET.length] ? mix(word, QUIET[i % QUIET.length], 0.3) : word;
  const hero = colours?.hero && rgbOf(colours.hero) && colours.hero.toLowerCase() !== word.toLowerCase() ? colours.hero : '';
  let turn = (rgbOf(o.turn.colour) ? o.turn.colour : '') || hero || TURN_RED;
  // a deep line already in the turn's colour turns to the word colour instead
  if (rgbOf(turn) && rgbOf(base) && rgbOf(turn)!.reduce((s, v, k) => s + Math.abs(v - rgbOf(base)![k]), 0) < 90) turn = word;
  return { base, turn };
};
