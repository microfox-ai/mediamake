// beat-flip's plan: one heavy word at a time stomps in, cut to the next, and on the beat the picture turns between
// dark and light, the words' ink turning with it. Pure, with no JSX, so it is tested in node with a stand-in measure;
// index.tsx only draws it for the current frame.
//
// The timing half (`timeline`: which words share a screen, when each screen shows, what picture it wants, which word
// takes the accent) needs no region and no measure, so `picture` and `hits` give exactly what the scene draws.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Hit, Measure, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Entrance, type FlipOn, type Options, type Stack } from './options.ts';

/** The timing is worked out at this rate whatever the video's, so the picture and the drawing always agree. */
const TIMING_FPS = 30;
/** The shortest landing: two frames. */
export const MIN_ENTER = 2 / TIMING_FPS;
/** A screen is whole (landed, sharp, still) for at least this long when the song allows. */
export const WHOLE = 0.25;
/** Words this far apart or more are never put on one screen. */
export const NEVER_JOIN = 0.5;
/** A word never shows more than this long before it is sung (it starts the next screen instead). */
export const EARLY = 0.4;
/** The most words a screen takes, and only when fewer cannot be whole for WHOLE. */
const MAX_WORDS = 4;
/** A stretch with no word longer than this leaves the picture as it is. */
export const QUIET = 2;
/** Nothing stays longer than this after its line ends. */
const AFTER_LINE = 1.8;
/** A screen with nothing after it stays at least this long from its start. */
const DWELL = 1;
/** The least time between two turns of the picture: never more than 3 in a second. */
export const MIN_TURN = 0.35;
/** The least time between two turns on the beat (the calm default): about every other beat at 120 bpm. */
export const BEAT_TURN = 0.75;
/** A beat this close after a screen's start still counts as its own. */
const BEAT_NEAR = 0.09;
/** At most this many changes of the picture, or of the accent, in any second. */
export const MAX_A_SECOND = 3;
/** Rows of a screen sit this many sizes apart; a stack's repeats too. */
const PITCH = 0.9;
/** A word fills at most this part of the region's inner width, so the stomp has room to land from bigger. */
const FILL = 0.84;
/** A stack: at most this many repeats above the word and below it, and how strongly each shows. */
const ABOVE = [0.35];
const BELOW = [0.6, 0.25];
/** A word that stays this long (whole) is held: it gets a stack in the 'held' setting. */
const HELD = 0.9;

const FLIPS: FlipOn[] = ['beats', 'words', 'hero'];
const ENTRANCES: Entrance[] = ['fixed', 'varied'];
const STACKS: Stack[] = ['held', 'every', 'off'];
/** The landings a word can have; 'fixed' is always the stomp. */
export const MOVES = ['stomp', 'drop', 'rise', 'left', 'right', 'grow'] as const;
export type Move = (typeof MOVES)[number];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const inRange = (v: number, a: number, b: number) => v >= a && v <= b;

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const d = DEFAULTS;
  return {
    ...o,
    flip: FLIPS.includes(o.flip) ? o.flip : d.flip,
    entrance: ENTRANCES.includes(o.entrance) ? o.entrance : d.entrance,
    stack: STACKS.includes(o.stack) ? o.stack : d.stack,
    size: inRange(o.size, 0.03, 0.6) ? o.size : d.size,
    weight: inRange(o.weight, 100, 900) ? o.weight : d.weight,
    hold: inRange(o.hold, 0, AFTER_LINE) ? o.hold : d.hold,
    font: o.font.trim() ? o.font : d.font,
    stomp: {
      scale: inRange(o.stomp.scale, 1, 2.5) ? o.stomp.scale : d.stomp.scale,
      blur: inRange(o.stomp.blur, 0, 0.5) ? o.stomp.blur : d.stomp.blur,
      time: inRange(o.stomp.time, MIN_ENTER, 0.6) ? o.stomp.time : d.stomp.time,
    },
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.05 * Math.min(region.width, region.height), region.width / 4, region.height / 4);

/**
 * The one rule for a landing's length: the stomp's time, at most a third of the screen's time, and short enough to
 * leave the screen WHOLE; never under two frames.
 */
export const enterTime = (time: number, most: number): number => clamp(Math.min(most, time / 3, time - WHOLE), MIN_ENTER, Math.max(MIN_ENTER, most));

/** A sung word, its line's end and whether it is marked. */
type Word = { text: string; start: number; end: number; hero: boolean; lineId: string; lineEnd: number; lineTo: number; first: boolean };

/** Which of a line's words are inside a <b> mark of its htmlText; none when the marks cannot be lined up with the words. */
export const marksOf = (line: LyricLine, texts: string[]): boolean[] => {
  const html = typeof line.metadata?.htmlText === 'string' ? (line.metadata.htmlText as string) : '';
  if (!html.includes('<b>')) return texts.map(() => false);
  // each character with whether a mark is open over it; a word is marked when any of it is
  const tokens: { text: string; hero: boolean }[] = [];
  let bold = false;
  let word: { text: string; hero: boolean } | null = null;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else if (part.startsWith('<')) continue;
    else
      for (const ch of part) {
        if (/\s/.test(ch)) word = null;
        else if (word) {
          word.text += ch;
          word.hero ||= bold;
        } else tokens.push((word = { text: ch, hero: bold }));
      }
  }
  if (tokens.length === texts.length) return tokens.map(t => t.hero);
  return texts.map(() => false);
};

/** Every sung word of the lines in time order: its word times, or the line's text spread evenly over its time. */
const wordsOf = (lines: LyricLine[]): Word[] => {
  const out: Word[] = [];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    const timed = line.words.filter(w => w.text.trim());
    const texts = timed.length ? timed.map(w => w.text.trim()) : line.text.split(/\s+/).filter(Boolean);
    const marks = marksOf(line, texts);
    const step = (line.end - line.start) / Math.max(1, texts.length);
    texts.forEach((text, i) => {
      const start = timed.length ? timed[i].start : line.start + i * step;
      const end = timed.length ? timed[i].end : line.start + (i + 1) * step;
      out.push({ text, start: Math.max(0, start), end: Math.max(start, end), hero: marks[i], lineId: line.id, lineEnd: Math.max(line.end, end), lineTo: line.end, first: i === 0 });
    });
  }
  // a stable sort: words of overlapping lines take their turns by time
  return out.map((w, i) => ({ w, i })).sort((a, b) => a.w.start - b.w.start || a.i - b.i).map(x => x.w);
};

/** A screen as timed: its words, when it shows, its landing, the picture it wants and whether its marked word takes the accent. */
export type Timed = {
  id: string;
  words: Word[];
  from: number;
  to: number;
  enter: number;
  tone: PictureWant;
  /** The picture turns as this screen lands. */
  turns: boolean;
  accent: boolean;
};
export type Timeline = { screens: Timed[]; changes: { t: number; tone: PictureWant }[] };

/** Times in a list that fall in [a, b]. */
const countIn = (list: number[], a: number, b: number) => list.filter(t => t >= a - 1e-9 && t <= b + 1e-9).length;

/**
 * Which words share a screen and when each screen shows; what the picture is under each; which marked word takes the
 * accent. A screen shows from its first word's start (never late, never early) to the next screen's start, or, with
 * nothing after it, for its hold (at least DWELL from its start), never past AFTER_LINE after its line ends nor on the
 * song's last frame. Words join a screen only while it would otherwise be whole for under WHOLE (or while it is under a
 * small target and the word brings it closer), never across NEVER_JOIN, never taking a word EARLY or more before it
 * is sung. Joining crosses line breaks only where a screen on either side would otherwise be whole for under WHOLE.
 */
export const timeline = (lines: LyricLine[], options: unknown, manifest: Manifest): Timeline => {
  const o = trusted(options);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1.5 / TIMING_FPS;
  const words = wordsOf(lines);
  const n = words.length;
  /** When the screen of words [i, j) stops: the next word's start, or its hold. */
  const endOf = (i: number, j: number) => {
    const last = words[j - 1];
    const hold = Math.min(Math.max(last.end + o.hold, words[i].start + DWELL), last.lineEnd + AFTER_LINE, songEnd);
    return Math.min(j < n ? words[j].start : Infinity, hold);
  };
  const wholeOf = (i: number, j: number) => {
    const time = endOf(i, j) - words[i].start;
    return time - enterTime(time, o.stomp.time);
  };
  const target = (count: number) => WHOLE + 0.1 * count;
  /** Whether a screen starting at word j can be whole for WHOLE with the words it may take. */
  const canStand = (j: number) => {
    for (let k = j + 1; k <= n && k - j <= MAX_WORDS; k++) {
      if (wholeOf(j, k) >= WHOLE) return true;
      if (k < n && (words[k].start - words[k - 1].start >= NEVER_JOIN || words[k].start - words[j].start > EARLY + 1e-9)) return false;
    }
    return false;
  };
  /** The first word of the line after word j's (n at the end). */
  const lineStop = (j: number) => {
    let k = j + 1;
    while (k < n && !words[k].first) k++;
    return k;
  };
  /** Whether word k may join the screen that starts at word i and ends at word k - 1 (the three bounds and the 4 words). */
  const mayTake = (i: number, k: number) =>
    k < n && k - i < MAX_WORDS && words[k].start - words[k - 1].start < NEVER_JOIN && words[k].start - words[i].start <= EARLY + 1e-9;
  /** Whether words [j, e) of one line can be cut into screens of their own, each whole for WHOLE within the bounds. */
  const memo = new Map<number, boolean>();
  const canSplit = (j: number, e: number): boolean => {
    if (j >= e) return true;
    const hit = memo.get(j);
    if (hit !== undefined) return hit;
    let ok = false;
    for (let k = j + 1; k <= e && !ok; k++) {
      if (k > j + 1 && !mayTake(j, k - 1)) break;
      ok = wholeOf(j, k) >= WHOLE && canSplit(k, e);
    }
    memo.set(j, ok);
    return ok;
  };
  const groups: [number, number][] = [];
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (mayTake(i, j)) {
      const now = wholeOf(i, j);
      if (now >= WHOLE) {
        // a line break stays the boundary once the screen is whole for WHOLE, unless the next line's first screen
        // could not be whole for WHOLE on its own; never crossed to reach the small target
        if (words[j].first) {
          if (canStand(j)) break;
          j++;
          continue;
        }
        // inside a line, look one step ahead: if the rest of the line cannot stand on its own, take its next word
        const stranded = !canSplit(j, lineStop(j - 1));
        if (!stranded) {
          // past the floor: take the next word only while the screen is under its small target and it brings it closer
          if (now >= target(j - i)) break;
          if (!(Math.abs(wholeOf(i, j + 1) - target(j - i + 1)) < Math.abs(now - target(j - i)))) break;
          // never take a word that would leave the rest of the line stranded
          if (j + 1 < lineStop(j - 1) && !canSplit(j + 1, lineStop(j - 1))) break;
        }
      }
      j++;
    }
    // a screen with no time at all (its words start at the song's last drawable moment, or together with the next
    // screen's) joins the screen before it, so no sung word is lost; one past the song's end cannot be drawn
    // words sung at the very same moment as the next ones share their screen whatever its size
    while (j < n && !(endOf(i, j) > words[i].start)) j++;
    const last = groups.at(-1);
    if (!(endOf(i, j) > words[i].start) && last && endOf(last[0], j) > words[last[0]].start) last[1] = j;
    else groups.push([i, j]);
    i = j;
  }

  const timed: Timed[] = [];
  for (const [i, j] of groups) {
    const from = words[i].start;
    const to = endOf(i, j);
    if (!(to > from)) continue;
    const ws = words.slice(i, j);
    timed.push({ id: `${ws[0].lineId}-${i}`, words: ws, from, to, enter: enterTime(to - from, o.stomp.time), tone: null, turns: false, accent: false });
  }

  // the picture: null (as it is) before the first screen, after the last and across a quiet stretch; within a run of
  // screens it starts light (the first stomp turns it) and turns on the beat, a word or a marked word, never more than
  // MAX_A_SECOND times a second, never twice within MIN_TURN
  const beats = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite);
  // a screen is on a beat when a beat has fallen since the screen before it started (or falls as it lands)
  const onBeat = (s: Timed, prev: Timed | undefined) => beats.some(b => b > (prev ? prev.from : -Infinity) + BEAT_NEAR && b <= s.from + BEAT_NEAR);
  const anyHero = timed.some(s => s.words.some(w => w.hero));
  const eligible = (s: Timed, prev: Timed | undefined): boolean =>
    o.flip === 'words' ? true : o.flip === 'hero' ? (anyHero ? s.words.some(w => w.hero) : s.words[0].first) : beats.length ? onBeat(s, prev) : true;
  const turnGap = o.flip === 'beats' ? BEAT_TURN : MIN_TURN;
  const changes: { t: number; tone: PictureWant }[] = [];
  const times = () => changes.map(c => c.t);
  const free = (t: number, gap: number) => {
    const last = changes.at(-1)?.t ?? -Infinity;
    return t - last >= gap - 1e-9 && countIn(times(), t - 1, t) < MAX_A_SECOND;
  };
  let tone: PictureWant = null;
  const set = (t: number, next: PictureWant) => {
    if (next === tone) return;
    changes.push({ t, tone: next });
    tone = next;
  };
  timed.forEach((s, k) => {
    const prev = timed[k - 1];
    const next = timed[k + 1];
    const starts = !prev || s.from - prev.to > QUIET;
    const ends = !next || next.from - s.to > QUIET;
    // the last screen before a quiet stretch that stays past its line's end shows on the picture as it is: the video
    // reads a style's picture only while its lines are sung
    const lineTo = Math.max(...s.words.map(w => w.lineTo));
    const tail = ends && s.to > lineTo + 1e-6;
    if (starts && tail) set(s.from, null);
    else if (starts) {
      set(s.from, 'light');
      s.turns = true;
    } else if (tail && free(s.from, MIN_TURN)) {
      s.turns = tone !== null;
      set(s.from, null);
    } else if (tail) {
      // too soon after the last turn to turn back: the word leaves with its line, so its ink and the picture the video
      // shows (it reads the style only while its lines are sung) never disagree
      s.to = Math.max(lineTo, s.from + MIN_ENTER);
      s.enter = enterTime(s.to - s.from, o.stomp.time);
    } else if (!tail && eligible(s, prev) && free(s.from, turnGap) && (!ends || s.to - s.from >= MIN_TURN)) {
      set(s.from, tone === 'light' ? 'dark' : 'light');
      s.turns = true;
    }
    s.tone = tone;
    if (ends) set(s.to, null);
  });

  // the accent: only a marked word takes it, and only while the accent comes and goes at most MAX_A_SECOND times a second
  const accentTimes: number[] = [];
  for (const s of timed) {
    if (!s.words.some(w => w.hero)) continue;
    const add = [s.from, s.to];
    const ok = add.every(t => countIn([...accentTimes, ...add], t - 1, t) <= MAX_A_SECOND);
    if (ok) {
      accentTimes.push(...add);
      s.accent = true;
    }
  }
  return { screens: timed, changes };
};

/** The picture the style wants at song time t, from a timeline's changes. */
export const toneAt = (changes: Timeline['changes'], t: number): PictureWant => {
  let tone: PictureWant = null;
  for (const c of changes) {
    if (c.t > t) break;
    tone = c.tone;
  }
  return tone;
};

/** A row of a screen or one of its stack's repeats, placed in frame pixels. `at`: when a repeat shows; `alpha`: how strongly. */
export type Row = { text: string; x: number; y: number; w: number; h: number; size: number; hero: boolean; alpha: number; at: number };
/** A screen as drawn. */
export type Screen = Timed & {
  rows: Row[];
  repeats: Row[];
  move: Move;
  /** The centre the screen scales round, the most it may scale and how far it may travel, all keeping it inside the region. */
  cx: number;
  cy: number;
  most: number;
  travel: number;
};
export type StylePlan = { screens: Screen[]; changes: Timeline['changes']; o: Options };

/**
 * The plan: the timeline's screens, each laid out in the region. A screen's words are one row when that keeps them
 * near the size they would have in rows, else a row a word, centred, as big as the size option allows; a held or
 * marked lone word gets repeats above and below at its own size (the word never moves or shrinks for them; they are
 * only as many as fit). An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const { screens, changes } = timeline(lines, o, manifest);
  const edge = edgeOf(region);
  const inner = { x: region.x + edge, y: region.y + edge, w: region.width - 2 * edge, h: region.height - 2 * edge };
  const most = o.size * Math.min(region.width, region.height);
  const unit = (text: string) => measure(text, 100) / 100;
  const show = (text: string) => (o.allCaps ? text.toUpperCase() : text);
  return {
    o,
    changes,
    screens: screens.map((s, k): Screen => {
      const texts = s.words.map(w => show(w.text));
      const heights = (count: number) => 1 + (count - 1) * PITCH;
      const one = texts.join(' ');
      const sizeOne = Math.min(most, (FILL * inner.w) / Math.max(1e-6, unit(one)), inner.h);
      const sizeRows = Math.min(most, (FILL * inner.w) / Math.max(1e-6, ...texts.map(unit)), inner.h / heights(texts.length));
      // a screen with a marked word keeps a row a word, so only that word takes the accent
      const inOne = texts.length === 1 || (!s.words.some(w => w.hero) && sizeOne >= 0.8 * sizeRows);
      const size = inOne ? sizeOne : sizeRows;
      const pieces = inOne ? [{ text: one, hero: s.words[0].hero }] : texts.map((text, i) => ({ text, hero: s.words[i].hero }));
      const total = size * heights(pieces.length);
      const top = inner.y + (inner.h - total) / 2;
      const rows: Row[] = pieces.map((p, i) => {
        const w = measure(p.text, size);
        return { text: p.text, x: inner.x + (inner.w - w) / 2, y: top + i * size * PITCH, w, h: size, size, hero: p.hero, alpha: 1, at: s.from };
      });
      // a stack of repeats: a lone word that is held (or marked), at its own size, as many as fit
      const whole = s.to - s.from - s.enter;
      const stacked =
        texts.length === 1 && (o.stack === 'every' ? whole >= 0.4 : o.stack === 'held' ? whole >= HELD || (s.words[0].hero && whole >= 0.4) : false);
      const repeats: Row[] = [];
      if (stacked) {
        const [main] = rows;
        const step = size * PITCH;
        const land = s.from + s.enter;
        const order: { dir: -1 | 1; i: number }[] = [
          { dir: 1, i: 0 },
          { dir: -1, i: 0 },
          { dir: 1, i: 1 },
        ];
        order.forEach(({ dir, i }, n) => {
          const y = main.y + dir * (i + 1) * step;
          if (y < inner.y - 1e-6 || y + size > inner.y + inner.h + 1e-6) return;
          const alpha = (dir < 0 ? ABOVE : BELOW)[i];
          if (alpha === undefined) return;
          const at = land + 0.05 * (n + 1);
          if (at >= s.to) return;
          repeats.push({ ...main, y, alpha, at });
        });
      }
      // the landing, kept inside the region
      const x0 = Math.min(...rows.map(r => r.x));
      const x1 = Math.max(...rows.map(r => r.x + r.w));
      const y0 = Math.min(...rows.map(r => r.y));
      const y1 = Math.max(...rows.map(r => r.y + r.h));
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const roomOf = (room: number, half: number) => (half > 0 ? (half + room) / half : Infinity);
      const fit = Math.min(
        roomOf(x0 - region.x, cx - x0),
        roomOf(region.x + region.width - x1, x1 - cx),
        roomOf(y0 - region.y, cy - y0),
        roomOf(region.y + region.height - y1, y1 - cy),
      );
      const move: Move = o.entrance === 'varied' ? MOVES[Math.floor(rng(hash(`${one}|${k}`))() * MOVES.length)] : 'stomp';
      const roomX = Math.min(x0 - region.x, region.x + region.width - x1);
      const roomY = Math.min(y0 - region.y, region.y + region.height - y1);
      const travel = Math.max(0, Math.min(0.45 * size, (move === 'left' || move === 'right' ? roomX : roomY) / 1.0));
      return { ...s, rows, repeats, move, cx, cy, most: Math.max(1, fit), travel };
    }),
  };
};

/** How a screen is posed at song time t: its scale (round its centre), travel, blur in px and strength (0 to 1). */
export type Pose = { scale: number; dx: number; dy: number; blur: number; alpha: number; rest: boolean };

const easeIn = (k: number) => k * k;
const easeOut = (k: number) => 1 - (1 - k) * (1 - k);
/** The landing's turn point: blurred and travelling until here, then a small settle back. */
const SETTLE = 0.6;

/**
 * The landing: a stomp starts big and blurred and falls fast past its size, then settles back; a drop, rise or slide
 * travels in past its place and back; a grow swells from small past its size. By the end of the landing it is at rest:
 * scale 1, no travel, no blur, at full strength. A screen scales only as far as keeps it inside the region.
 */
export const poseAt = (s: Screen, o: Options, t: number): Pose => {
  const k = s.enter > 0 ? clamp((t - s.from) / s.enter) : 1;
  if (k >= 1 - 1e-9) return { scale: 1, dx: 0, dy: 0, blur: 0, alpha: 1, rest: true };
  const a = k < SETTLE ? easeIn(k / SETTLE) : 0;
  const b = k < SETTLE ? 0 : easeOut((k - SETTLE) / (1 - SETTLE));
  const size = s.rows[0]?.size ?? 0;
  const blur = o.stomp.blur * size * (1 - clamp(k / SETTLE));
  const alpha = Math.min(1, 0.3 + k / 0.35);
  let scale = 1;
  let travel = 0;
  if (s.move === 'stomp') scale = k < SETTLE ? lerp(o.stomp.scale, 0.94, a) : lerp(0.94, 1, b);
  else if (s.move === 'grow') scale = k < SETTLE ? lerp(0.55, 1.06, easeOut(k / SETTLE)) : lerp(1.06, 1, b);
  else travel = k < SETTLE ? lerp(1, -0.08, a) : lerp(-0.08, 0, b);
  scale = Math.min(scale, s.most);
  const d = travel * s.travel;
  // a drop comes from above, a rise from below, a slide from its side; the overshoot is kept inside the region too
  const dx = s.move === 'left' ? -d : s.move === 'right' ? d : 0;
  const dy = s.move === 'drop' ? -d : s.move === 'rise' ? d : 0;
  return { scale, dx, dy, blur, alpha, rest: false };
};

/** The screen that shows at song time t (one at a time: each is cut by the next), or none. */
export const screenAt = (p: StylePlan, t: number): Screen | undefined => p.screens.find(s => t >= s.from && t < s.to);

/** A row's box at a pose, scaled round the screen's centre and moved. */
const posed = (s: Screen, r: Row, pose: Pose): TextBox => ({
  x: s.cx + (r.x - s.cx) * pose.scale + pose.dx,
  y: s.cy + (r.y - s.cy) * pose.scale + pose.dy,
  w: r.w * pose.scale,
  h: r.h * pose.scale,
  text: r.text,
});

/**
 * What the style draws at song time t, in frame pixels: a box a row of the screen that shows (its landing applied)
 * and a box a repeat of its stack that has come; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const s = screenAt(p, t);
  if (!s) return [];
  const pose = poseAt(s, p.o, t);
  return [...s.rows.map(r => posed(s, r, pose)), ...s.repeats.filter(r => t >= r.at).map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h, text: r.text }))];
};

/** The style's picture: what it wants under its words at song time t. */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const { changes } = timeline(lines, options, manifest);
  return (t: number): PictureWant => toneAt(changes, t);
};

/** The moments the picture turns, as each turning screen lands. */
export const hitsOf = (lines: LyricLine[], options: unknown, manifest: Manifest): Hit[] =>
  timeline(lines, options, manifest)
    .screens.filter(s => s.turns)
    .map(s => ({ t: s.from + s.enter, strength: 1, lineId: s.words[0].lineId }));

/** The words' colour for a picture: dark ink on a light one, light on a dark one, the video's word colour on it as it is. */
export const inkFor = (tone: PictureWant, o: Options, word?: string): string => (tone === 'light' ? o.ink : tone === 'dark' ? o.paper : (word ?? o.paper));

/** The measure the scene and the tests share the shape of. */
export type { Measure };
