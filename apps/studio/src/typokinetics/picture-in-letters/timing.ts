// picture-in-letters' timing: which phrases share a row set, when each set shows, how it leaves (a cut, or a circle
// opening onto the full picture) and how dark the picture behind is at each moment. Worked out from the lines and the
// options alone (no region, no measure), so the scene (plan.ts) and the picture state the video reads (`pictureOf`) come
// from one plan. Pure, with no JSX.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { PictureState } from '../types.ts';
import { DEFAULTS, EXITS, INSIDES, WINDOWS, type Box, type Options } from './options.ts';

/** The timing is worked out at this rate whatever the video's, so the picture and the drawing always agree. */
export const TIMING_FPS = 30;
/** The shortest entrance: two frames. */
export const MIN_ENTER = 2 / TIMING_FPS;
/** The longest entrance: a row fades in over this, at most a third of its set's time. */
const ENTER = 0.15;
/** A set stands whole (every row in, at rest) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** A phrase sung this long or more after the word before it never joins the set before it. */
export const NEVER_JOIN = 0.5;
/** No row is drawn more than this long before its first word is sung. */
export const EARLY = 0.4;
/** Rows run ahead of the singing up to this before a set stays into the next one's time. */
const SOFT_AHEAD = 0.2;
/** A set may stay this long into the next set's time (the next one then comes that much late). */
export const STAY = 0.2;
/** A line longer than this many words is cut into phrases of about even length. */
const PHRASE_WORDS = 7;
/** A set takes at most this many phrases and this many words. */
const SET_PHRASES = 4;
const SET_WORDS = 12;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.8;
/** A set with nothing after it stays at least this long from its start. */
const SOLO = 1;
/** The circle: the longest it takes to open over the region, and the least (with less room the set is cut). */
export const CIRCLE = { most: 0.55, least: 0.35 };
/** With the exit 'cut', a set holds on to the next one when that comes within this long of its dwell's end. */
const BRIDGE = 0.6;
/** The caps on a passing graphic (the circle): starts in one second, and the share of any 2 s it lies over words. */
export const PASS_CAP = { perSecond: 2, cover: 0.4 };
/** A gap between lines this long ends a run: the picture is as it is. */
export const RUN_GAP = 2;
/** The picture starts to darken this long before a run's first row comes, and is dark this long after it starts. */
const PRE = 0.15;
const ARRIVE = 0.4;
/** After a set is cut with nothing soon after it, the picture comes back over this long. */
const EASE_BACK = 0.4;
/** No ease of the picture is shorter than this, so its brightness never jumps (at most about 0.12 a frame). */
export const EASE_LEAST = 0.3;
/** A cut set keeps the picture dark when the next set comes within this long. */
const KEEP_DARK = 0.8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) && v >= a && v <= b ? v : d);
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const isColour = (v: string) => v === '' || /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/**
 * The `from` box as the plan trusts it: a side left out or not a number is the default's, each held to 0..1; a box
 * under 0.05 of the frame wide or high, or turned inside out, is the whole frame.
 */
export const boxOf = (given: unknown): Box => {
  const d = DEFAULTS.inside.from;
  const g = (given && typeof given === 'object' ? given : {}) as Record<string, unknown>;
  const side = (k: keyof Box) => (typeof g[k] === 'number' && Number.isFinite(g[k]) ? clamp(g[k] as number) : d[k]);
  const box = { x0: side('x0'), y0: side('y0'), x1: side('x1'), y1: side('y1') };
  return box.x1 - box.x0 >= 0.05 && box.y1 - box.y0 >= 0.05 ? box : { ...d };
};

/** The options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (given: unknown): Options => {
  // the inside given as a word alone is its move
  const g = given && typeof given === 'object' ? (given as Record<string, unknown>) : {};
  const o = likeDefaults(DEFAULTS, typeof g.inside === 'string' ? { ...g, inside: { move: g.inside } } : given);
  const d = DEFAULTS;
  return {
    ...o,
    font: o.font.trim() ? o.font : d.font,
    weight: within(o.weight, 100, 900, d.weight),
    windows: pick(WINDOWS, o.windows, d.windows),
    inside: { move: pick(INSIDES, o.inside.move, d.inside.move), from: boxOf(o.inside.from) },
    floor: isColour(o.floor) ? o.floor.trim() : d.floor,
    exit: pick(EXITS, o.exit, d.exit),
    perRow: Math.round(within(o.perRow, 1, 3, d.perRow)),
    dim: { brightness: within(o.dim.brightness, 0.1, 1, d.dim.brightness), saturate: within(o.dim.saturate, 0, 1.5, d.dim.saturate) },
    lift: within(o.lift, 0.5, 2, d.lift),
    outline: within(o.outline, 0, 0.08, d.outline),
    colour: isColour(o.colour) ? o.colour.trim() : d.colour,
    hold: within(o.hold, 0, AFTER_LINE, d.hold),
  };
};

/** A sung word: its text, times, whether it is marked, and its line. */
export type Word = { text: string; start: number; end: number; hero: boolean; lineId: string; lineEnd: number };
/** A line, or a piece of a long one: the words that make one block of rows. */
export type Phrase = { words: Word[]; first: number; lastStart: number; lastEnd: number; lineEnd: number };

/** Which of a line's words sit inside a <b> mark of its htmlText; none when the marks cannot be lined up with the words. */
export const marksOf = (line: LyricLine, texts: string[]): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? (line.metadata.htmlText as string) : '';
  if (!/<b>/i.test(html)) return texts.map(() => false);
  const tokens: boolean[] = [];
  let bold = false;
  let open = false;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (part.startsWith('<')) continue;
    else
      for (const ch of part) {
        if (/\s/.test(ch)) open = false;
        else if (open) tokens[tokens.length - 1] ||= bold;
        else {
          tokens.push(bold);
          open = true;
        }
      }
  }
  return tokens.length === texts.length ? tokens : texts.map(() => false);
};

/** A line's words with their sung times: its word times, or its text spread evenly over its time. */
const wordsOf = (line: LyricLine): Word[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  const useTimes = timed.length === texts.length && timed.length > 0;
  const shown = useTimes ? timed.map(w => w.text.trim()) : texts;
  const marks = marksOf(line, shown);
  const step = Math.max(0, line.end - line.start) / Math.max(1, shown.length);
  let last = -Infinity;
  return shown.map((text, i) => {
    const raw = useTimes ? timed[i].start : line.start + i * step;
    const start = Math.max(0, raw, last);
    last = start;
    const end = Math.max(start, useTimes && Number.isFinite(timed[i].end) ? timed[i].end : line.start + (i + 1) * step);
    return { text, start, end, hero: marks[i], lineId: line.id, lineEnd: Math.max(line.end, end) };
  });
};

/** A line cut into phrases of at most PHRASE_WORDS words, of about even length, a cut moved onto a nearby comma or stop. */
const phrasesOf = (words: Word[]): Phrase[] => {
  const n = words.length;
  const k = Math.ceil(n / PHRASE_WORDS);
  const cuts = [0];
  for (let c = 1; c < k; c++) {
    let at = Math.round((c * n) / k);
    for (const d of [0, -1, 1]) {
      const e = at + d;
      if (e > cuts[cuts.length - 1] && e < n && e - cuts[cuts.length - 1] <= PHRASE_WORDS && /[,;:.!?]$/.test(words[e - 1].text)) {
        at = e;
        break;
      }
    }
    cuts.push(at);
  }
  cuts.push(n);
  const out: Phrase[] = [];
  for (let c = 0; c + 1 < cuts.length; c++) {
    const ws = words.slice(cuts[c], cuts[c + 1]);
    if (!ws.length) continue;
    out.push({ words: ws, first: ws[0].start, lastStart: ws[ws.length - 1].start, lastEnd: Math.max(...ws.map(w => w.end)), lineEnd: ws[0].lineEnd });
  }
  return out;
};

/** A row set as timed. */
export type SetTime = {
  id: string;
  phrases: Phrase[];
  words: Word[];
  /** Its first row shows at `from` (its first word's start, or up to STAY late); its rows leave at `to`. */
  from: number;
  to: number;
  /** How long a row takes to fade in, and how far ahead of its first word a row may show (never past `from`). */
  enter: number;
  ahead: number;
  /** The circle that takes it off: it starts at `to` and covers the region `d` later. Null: the set is cut. */
  circle: { s: number; d: number } | null;
};
/** The picture's darkening over a stretch of sets: eased in over [inA, inB], held, eased back over [outA, outB]. */
export type Run = { inA: number; inB: number; outA: number; outB: number };
export type Timing = { sets: SetTime[]; runs: Run[]; options: Options; songEnd: number };

/** An entrance's length for a set on screen `time` s: ENTER at most, a third of its time, never under two frames. */
export const enterOf = (time: number) => clamp(Math.min(ENTER, time / 3), MIN_ENTER, ENTER);

/**
 * The timing of a song:
 * - Each line is a phrase (a long one is cut into phrases of up to 7 words); a phrase is a row set.
 * - A row shows when its first word is sung. A set stays until the next set comes (a cut), or, with nothing soon after
 *   it, for its reading time (0.3 s and 0.12 s a word after its last row, at least 1 s from its start, its hold after
 *   its last word), never past 1.8 s after its line ends nor on the song's last frame.
 * - Where a set would be whole for under 0.25 s, its rows show ahead of their words (up to 0.2 s), it stays up to 0.2 s
 *   into the next set's time (that one comes as late), and its rows show up to 0.4 s ahead; only then does it take
 *   the next phrase as more rows (up to 4 phrases and 12 words), never one sung 0.5 s or more after the word before
 *   it. A line break stays the boundary unless the set before it, or the one after, could not be whole for 0.25 s.
 * - With the exit 'circle', a set with room after its reading time (0.35 s or more) leaves by a circle opening over
 *   the region (up to 0.55 s), as long as at most 2 circles start in any second and the circles lie over words at most
 *   40 % of any 2 s; else it holds on to the next set or is cut.
 * - The picture darkens as a run of sets arrives and comes back as the run leaves (with its circle): eased, never a
 *   jump. A run ends at a circle, or where the next set is 0.8 s or more away. The picture is as it is before the first
 *   line starts and again by the time the last line ends (the video asks for it only between those).
 */
export const timingOf = (lines: LyricLine[], given: unknown, manifest: Pick<Manifest, 'audio'> | undefined): Timing => {
  const o = trusted(given);
  const songEnd = (manifest?.audio?.duration ?? Infinity) - 1.5 / TIMING_FPS;
  const sung = [...lines].filter(l => l.text?.trim()).sort((a, b) => a.start - b.start);
  const phrases = sung
    .flatMap(line => phrasesOf(wordsOf(line)))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.first - b.p.first || a.i - b.i)
    .map(x => x.p)
    .filter(p => p.first < songEnd);
  const n = phrases.length;
  const flat = (i: number, j: number) => phrases.slice(i, j).flatMap(p => p.words);

  type Eval = { to: number; whole: number; ahead: number; stay: number; enter: number; next: boolean; dwellEnd: number };
  /** The set of phrases [i, j) shown from `from`: when it stops, how whole it is, how far ahead and how long it stays. */
  const evaluate = (i: number, j: number, from: number): Eval => {
    const ws = flat(i, j);
    const lastStart = Math.max(...ws.map(w => w.start));
    const lastEnd = Math.max(...ws.map(w => w.end));
    const lineEnd = Math.max(...ws.map(w => w.lineEnd));
    const read = 0.3 + 0.12 * ws.length;
    const arrive = Math.max(from, lastStart);
    const dwellEnd = Math.min(Math.max(arrive + ENTER + read, lastEnd + o.hold, from + SOLO), lineEnd + AFTER_LINE, songEnd);
    const nextAt = j < n ? phrases[j].first : Infinity;
    const bridge = o.exit === 'circle' ? CIRCLE.least : BRIDGE;
    if (nextAt < dwellEnd + bridge) {
      // handed over by a cut to the next set; rows run ahead and the set stays a little where it would not be whole
      let ahead = 0;
      let stay = 0;
      const gain = Math.max(0, lastStart - from);
      const wholeWith = (a: number, s: number) => {
        const to = Math.min(nextAt + s, songEnd);
        return to - Math.max(from, lastStart - a) - enterOf(to - from);
      };
      if (wholeWith(0, 0) < WHOLE) {
        ahead = Math.min(SOFT_AHEAD, gain, WHOLE - wholeWith(0, 0));
        if (wholeWith(ahead, 0) < WHOLE) stay = clamp(WHOLE - wholeWith(ahead, 0), 0, STAY);
        if (wholeWith(ahead, stay) < WHOLE) ahead = Math.min(EARLY, gain, ahead + WHOLE - wholeWith(ahead, stay));
      }
      const to = Math.min(nextAt + stay, songEnd);
      return { to, whole: wholeWith(ahead, stay), ahead, stay: to - nextAt > 0 ? to - nextAt : 0, enter: enterOf(to - from), next: true, dwellEnd };
    }
    const to = dwellEnd;
    return { to, whole: to - arrive - enterOf(to - from), ahead: 0, stay: 0, enter: enterOf(to - from), next: false, dwellEnd };
  };
  /** Whether phrase j may join the set [i, j): the set's limits and the 0.5 s bound. */
  const mayTake = (i: number, j: number) =>
    j < n && j - i < SET_PHRASES && flat(i, j + 1).length <= SET_WORDS && phrases[j].first - Math.max(...flat(i, j).map(w => w.start)) < NEVER_JOIN;
  /** Whether a set starting at phrase j, on time, can be whole for WHOLE with the phrases it may take. */
  const canStand = (j: number) => {
    for (let k = j + 1; k <= n; k++) {
      if (evaluate(j, k, phrases[j].first).whole >= WHOLE - 1e-9) return true;
      if (!mayTake(j, k)) return false;
    }
    return false;
  };

  const sets: SetTime[] = [];
  let late = 0;
  for (let i = 0; i < n; ) {
    const from = Math.min(phrases[i].first + late, songEnd);
    let j = i + 1;
    while (mayTake(i, j) && (evaluate(i, j, from).whole < WHOLE - 1e-9 || !canStand(j))) j++;
    // phrases sung at the very moment the set starts (or before it shows) come with it, so no word is lost
    while (j < n && phrases[j].first <= from + 1e-6) j++;
    const e = evaluate(i, j, from);
    if (e.to > from + 1e-6) {
      const words = flat(i, j);
      sets.push({ id: `${words[0].lineId}-${i}`, phrases: phrases.slice(i, j), words, from, to: e.to, enter: e.enter, ahead: e.ahead, circle: null });
      late = e.stay;
    } else if (sets.length) {
      // no time of its own (at the song's end): its words join the set before
      const last = sets[sets.length - 1];
      last.phrases.push(...phrases.slice(i, j));
      last.words.push(...flat(i, j));
      late = 0;
    }
    i = j;
  }

  // circles, within the passing-graphic caps; a set refused one holds on to the next set or is cut
  const passes: { s: number; e: number }[] = [];
  const fits = (s: number, e: number) => {
    const all = [...passes, { s, e }];
    if (all.filter(p => p.s > s - 1 + 1e-9 && p.s <= s + 1e-9).length > PASS_CAP.perSecond) return false;
    if (all.filter(p => p.s >= s - 1e-9 && p.s < s + 1 - 1e-9).length > PASS_CAP.perSecond) return false;
    const starts = all.flatMap(p => [p.s, p.e - 2, p.s - 2, p.e]);
    return starts.every(w => all.reduce((sum, p) => sum + Math.max(0, Math.min(p.e, w + 2) - Math.max(p.s, w)), 0) <= PASS_CAP.cover * 2 + 1e-9);
  };
  sets.forEach((s, k) => {
    const next = sets[k + 1];
    if (next && next.from <= s.to + 1e-6) return;
    const room = (next ? next.from - 0.04 : Infinity) - s.to;
    let d = Math.round(Math.min(CIRCLE.most, room, songEnd - s.to) * 1000) / 1000;
    if (o.exit === 'circle') {
      while (d >= CIRCLE.least - 1e-9 && !fits(s.to, s.to + d)) d -= 0.05;
      if (d >= CIRCLE.least - 1e-9) {
        s.circle = { s: s.to, d };
        passes.push({ s: s.to, e: s.to + d });
        return;
      }
    }
    // no circle: hold on to a next set that comes soon, else leave by a cut
    if (next && next.from - s.to < BRIDGE) s.to = next.from;
  });

  // the picture: dark over runs of sets, eased in as a run arrives and back as it leaves
  const runs: Run[] = [];
  if (o.windows !== 'none' && sets.length) {
    const firstLine = Math.min(...sung.map(l => l.start));
    const lastLine = Math.max(...sung.map(l => l.end));
    let start = 0;
    for (let k = 0; k < sets.length; k++) {
      const s = sets[k];
      const next = sets[k + 1];
      const gone = s.circle ? s.circle.s + s.circle.d : s.to;
      const ends = !next || !!s.circle || next.from - gone >= KEEP_DARK;
      if (!ends) continue;
      const prev = runs[runs.length - 1];
      const inA = Math.max(sets[start].from - PRE, prev ? prev.outB : -Infinity, firstLine);
      const inB = inA + ARRIVE;
      let outA = s.circle ? s.circle.s : s.to;
      let outB = s.circle ? s.circle.s + Math.max(s.circle.d, EASE_LEAST) : s.to + EASE_BACK;
      // the video asks for the picture only until the last line ends: be as it is by then
      if (outB > lastLine) {
        const len = Math.max(outB - outA, EASE_LEAST);
        outB = lastLine;
        outA = lastLine - len;
      }
      // and before the next run's first row comes
      if (next) {
        const cap = Math.max(next.from - PRE, outA + EASE_LEAST);
        if (outB > cap) outB = cap;
      }
      runs.push({ inA, inB, outA, outB: Math.max(outB, outA + EASE_LEAST) });
      start = k + 1;
    }
  }
  return { sets, runs, options: o, songEnd };
};

const smoothstep = (u: number) => {
  const x = clamp(u);
  return x * x * (3 - 2 * x);
};

/** How dark the picture is at t, 0 (as it is) to 1 (fully dimmed). */
export const darkAt = (timing: Timing, t: number): number => {
  for (const r of timing.runs) {
    if (t < r.inA || t >= r.outB) continue;
    const up = r.inB > r.inA ? smoothstep((t - r.inA) / (r.inB - r.inA)) : 1;
    const down = 1 - (r.outB > r.outA ? smoothstep((t - r.outA) / (r.outB - r.outA)) : 1);
    return Math.min(up, down);
  }
  return 0;
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The picture's state at song time t: dimmed and calmer while rows are up; null (as it is) otherwise. */
export const pictureAt = (timing: Timing, t: number): PictureState | null => {
  const d = darkAt(timing, t);
  if (d < 0.002) return null;
  const { brightness, saturate } = timing.options.dim;
  return { grade: { brightness: r3(1 - (1 - brightness) * d), saturate: r3(1 - (1 - saturate) * d) } };
};

/**
 * The style's `picture`: what the video does to the picture at song time t, from the same timing as the words. The
 * picture is dimmed while window rows are up (eased in and out), so the letters, which show it at full brightness,
 * read as windows; null before the first line, after the last and across gaps of 2 s or more.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const timing = timingOf(lines, options, manifest);
  return (t: number): PictureState | null => pictureAt(timing, t);
};
