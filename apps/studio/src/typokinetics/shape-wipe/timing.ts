// shape-wipe's timing: which lines share a screen, when each shape passes, which passes keep their shape, and which
// palette the picture takes after each. Worked out from the lines and the options alone (no measure, no region), so
// the scene (plan.ts) and the picture state the video reads (`pictureOf`) come from the same plan and the palette swap
// lands on the moment the shape covers the whole region. Pure, with no JSX.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { sectionOf } from '../sections.ts';
import type { PictureState } from '../types.ts';
import { DEFAULTS, ORIGINS, SHAPES, SWAPS, TONES, type Options } from './options.ts';
import { MID } from './shapes.ts';

/** The shortest a pass is, s: two frames at 30 fps, where the shape becomes a cut. */
export const DMIN = 2 / 30;
/** The longest a pass is, s. */
export const DMAX = 0.8;
/**
 * A pass takes at most this share of the time between the screens it hands over: a big wipe (the one that brings a
 * new palette, every `swap.gap` s or so) takes a large share, the passes between take a small one, so the big move
 * reads plainly (grow, cover, open) while the shapes stay over the words under 40 % of the time.
 */
const SHARE = { big: 0.7, small: 0.22, exit: 0.3 };
/** The share a screen's wipe would take when lines are joined as rows (kept as it was, so joining is unchanged). */
const JOIN_SHARE = 0.45;
/** The frame the timing is set to (the shelf renders at 30 fps): a tone turn lands on a frame boundary. */
export const FRAME = 1 / 30;
/** The shape holds its full cover this long either side of a pass's middle, s, so a frame always falls inside it. */
export const HOLD = 0.6 * FRAME;
/** A tolerance on frame times: a frame at c (give or take this) already shows what comes at c. */
export const EPS = 1e-4;
/** Wipes longer than this get shorter before the shapes would lie over the words too long; shorter ones lose their shape instead. */
const GIVE = 0.3;
/** A new palette eases in over its wipe, but never faster than this, s. */
const GRADE_MIN = 0.3;
/** With the tone on 'sections', two turns are at least this far apart, s; with no sections in the song, this far. */
const TONE_GAP = { sections: 4, none: 8 };
/** A screen first shows no earlier than this before its first word is sung, and no later than this after. */
const EARLY = 0.2;
const LATE = 0.2;
/** The full cover comes this long before a screen's first word is sung: its words show just after, whole soon after. */
const AHEAD = 0.17;
/** How far into a pass the new words may first show (the shape opens from the middle of the pass). */
const APPEAR = 0.6;
/** The least time a screen stands whole, s. */
export const MIN_WHOLE = 0.25;
/** A line joins the screen before it only when its first word is sung at most this long after the screen's first. */
const JOIN_AHEAD = 0.35;
/** ...and less than this after the last word before it. */
const JOIN_GAP = 0.5;
const MOST_ROWS = 4;
const MOST_WORDS = 16;
/** A screen waits for the next one (one pass hands over) when the next comes within this long of its hold's end. */
const BRIDGE = 0.8;
/** A gap this long between lines ends a run: the picture goes back to as it is. */
export const RUN_GAP = 2;
/** The caps on a passing opaque shape: passes starting in one second, and the share of any 2 s it lies over words. */
export const PASS_CAP = { perSecond: 2, cover: 0.4 };

/**
 * The palettes the picture steps through under the shape (hue turned a third of the way round each time, a little more
 * saturation); the first is the picture as it is. A step eases from one to the next over its wipe, the short way round.
 */
export type Grade = { hue: number; saturate: number };
export const GRADES: Grade[] = [
  { hue: 0, saturate: 1 },
  { hue: 120, saturate: 1.3 },
  { hue: -120, saturate: 1.25 },
];
export type Tone = 'light' | 'dark' | null;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const isColour = (v: string) => v === '' || v === 'none' || /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v.trim());

/** The options as the plan trusts them: a value of the wrong kind or an unknown choice gives the default, numbers stay in range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    shape: pick(SHAPES, o.shape, DEFAULTS.shape),
    origin: pick(ORIGINS, o.origin, DEFAULTS.origin),
    colour: isColour(o.colour) ? o.colour : DEFAULTS.colour,
    rim: isColour(o.rim) ? o.rim : DEFAULTS.rim,
    wipe: within(o.wipe, DMIN, DMAX, DEFAULTS.wipe),
    swap: {
      when: pick(SWAPS, o.swap.when, DEFAULTS.swap.when),
      // never more than 2 swaps a second, so the picture keeps under its 3 changes a second
      gap: within(o.swap.gap, 1, 60, DEFAULTS.swap.gap),
      tone: toneOption((given as { swap?: { tone?: unknown } } | null)?.swap?.tone),
    },
    size: within(o.size, 0.03, 0.4, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    ink: { light: isColour(o.ink.light) && o.ink.light ? o.ink.light : DEFAULTS.ink.light, dark: isColour(o.ink.dark) && o.ink.dark ? o.ink.dark : DEFAULTS.ink.dark },
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
  };
};

/** The tone option: one of TONES; `true` (as it was) is 'sections', `false` is 'never'. */
const toneOption = (v: unknown): Options['swap']['tone'] => (v === true ? 'sections' : v === false ? 'never' : pick(TONES, v, DEFAULTS.swap.tone));

type Sung = { text: string; start: number; end: number };
/** A line's words with their sung times; a line with no word times has its words spread evenly over its time. */
const sungWords = (line: LyricLine): Sung[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = (line.words ?? []).filter(w => w.text?.trim() && Number.isFinite(w.start));
  if (timed.length === texts.length && timed.length) return timed.map(w => ({ text: w.text.trim(), start: w.start, end: Number.isFinite(w.end) ? w.end : w.start }));
  const step = Math.max(0, line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

const markedOf = (line: LyricLine): boolean => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  return typeof html === 'string' && /<b>[\s\S]*?\S[\s\S]*?<\/b>/i.test(html);
};

/** A screen: one line, or 2 to 4 short lines sung close together shown as rows of one screen. */
export type ScreenTime = {
  id: string;
  /** Each line's words as shown, one entry a line. */
  lines: { id: string; words: string[]; first: number }[];
  /** When its first word is sung, when its last line's first word is, and when its last word ends. */
  first: number;
  lastFirst: number;
  sungEnd: number;
  /** When its last line ends (line.end): the screen is gone within 2 s of it. */
  lineEnd: number;
  /** How long it wants to stand whole to be read, s. */
  read: number;
  marked: boolean;
  section: string | null;
  run: number;
  /** The tone of the picture it is shown on (null: the picture as it is), set with the passes. */
  tone: Tone;
};
/**
 * A pass of the shape: it starts at `s`, covers the whole region at `c` (MID of the way through; where the old screen is swapped for the new one
 * and the palette swaps) and is gone at `s + d`. `shape: false` is a cut: no shape, the old screen goes and the new
 * one comes in by itself (a quick rise). `old`/`neu` are screen indices (null: nothing goes, or nothing comes).
 * `tone` is the picture's tone from `c` on and `before` the one it had (null: as it is); a turn is a hard change at `c`,
 * which is on a frame boundary, under the shape's full cover. `grade` is the palette (an index into GRADES) the
 * picture eases to over `ease` ([from, to], s; null: no new palette), from `gradeFrom`.
 */
export type Pass = {
  key: string;
  s: number;
  c: number;
  d: number;
  shape: boolean;
  old: number | null;
  neu: number | null;
  tone: Tone;
  before: Tone;
  grade: number;
  gradeFrom: number;
  ease: [number, number] | null;
  seed: string;
};
export type Timing = { screens: ScreenTime[]; passes: Pass[]; options: Options; songEnd: number };

/** How long a screen of `n` words wants to stand whole: about 0.3 s and 0.12 s a word, a second at least. */
const readOf = (n: number) => Math.max(1, 0.3 + 0.12 * n);

/**
 * The timing of a song: the screens, the passes in time order, which keep their shape, the tone and the palettes.
 * - Lines that come faster than a screen can be read (the next line's first word under 0.35 s after the screen's
 *   first, and under 0.5 s after the word before it) join the screen as rows, up to 4 lines.
 * - A screen arrives in a pass whose full cover comes 0.17 s before its first word (never more than 0.2 s early, and
 *   early enough that its words are clear by 0.2 s after). A big wipe (every `swap.gap` s) takes up to 0.6 of the
 *   time on each side, the others 0.22, up to `wipe`; wipes get shorter (to 2 frames) while a screen would stand whole
 *   under 0.25 s, and long ones shorter before the shapes would lie over the words more than 40 % of any 2 s.
 * - A screen stays until the next arrives when that comes soon after its hold; else a pass takes it off alone.
 * - At most 2 passes start in any second and the shapes lie over the words for at most 40 % of any 2 s: the passes
 *   that would break this lose their shape (the longest keep theirs), and their screens hand over by a cut.
 * - Palettes and tone: see the palettes step below. The picture is as it is before each run of lines, and goes back
 *   under the pass that takes the run's last screen off.
 */
export const timingOf = (lines: LyricLine[], given: unknown, manifest: Pick<Manifest, 'audio' | 'sections'> | undefined): Timing => {
  const o = resolve(given);
  const songEnd = (manifest?.audio?.duration ?? Infinity) - 0.07;
  const sections = manifest?.sections ?? [];
  const sung = [...lines]
    .filter(l => l.text?.trim())
    .sort((a, b) => a.start - b.start)
    .map(line => {
      const words = sungWords(line);
      return { line, words, first: words[0].start, lastStart: words[words.length - 1].start, sungEnd: Math.max(line.end, ...words.map(w => w.end)) };
    })
    .filter(s => s.words.length);

  // ---- screens: join fast lines as rows
  const wholeAlone = (g: number) => g - Math.min(o.wipe, JOIN_SHARE * g);
  const screens: ScreenTime[] = [];
  for (let i = 0; i < sung.length; ) {
    let j = i;
    let words = sung[i].words.length;
    while (
      j + 1 < sung.length &&
      j + 1 - i + 1 <= MOST_ROWS &&
      words + sung[j + 1].words.length <= MOST_WORDS &&
      sung[j + 1].first - sung[i].first <= JOIN_AHEAD &&
      sung[j + 1].first - sung[j].lastStart < JOIN_GAP &&
      wholeAlone(sung[j + 1].first - sung[i].first) < MIN_WHOLE
    ) {
      j++;
      words += sung[j].words.length;
    }
    const group = sung.slice(i, j + 1);
    const prevEnd = screens.length ? screens[screens.length - 1].lineEnd : -Infinity;
    const run = screens.length === 0 ? 0 : group[0].line.start - prevEnd >= RUN_GAP ? screens[screens.length - 1].run + 1 : screens[screens.length - 1].run;
    screens.push({
      id: group.length > 1 ? `${group[0].line.id}+${group.length - 1}` : group[0].line.id,
      lines: group.map(s => ({ id: s.line.id, words: s.words.map(w => (o.caps ? w.text.toLocaleUpperCase() : w.text)), first: s.first })),
      first: group[0].first,
      lastFirst: group[group.length - 1].first,
      sungEnd: Math.max(...group.map(s => s.sungEnd)),
      lineEnd: Math.max(...group.map(s => s.line.end)),
      read: readOf(words),
      marked: group.some(s => markedOf(s.line)),
      section: sectionOf(group[0].line, sections),
      run,
      tone: null,
    });
    i = j + 1;
  }

  // ---- passes: an arrival for each screen, and an exit alone where a screen is not handed straight to the next
  const holdEnd = (k: number) => Math.max(screens[k].sungEnd, screens[k].first + screens[k].read) + o.hold;
  const linked = screens.map((sc, k) => k + 1 < screens.length && screens[k + 1].run === sc.run && screens[k + 1].first - EARLY <= holdEnd(k) + BRIDGE);
  type Draft = { key: string; old: number | null; neu: number | null; d: number; s: number; c: number };
  const drafts: Draft[] = [];
  screens.forEach((sc, k) => {
    const prevLinked = k > 0 && linked[k - 1];
    if (k > 0 && !prevLinked) drafts.push({ key: `x${k - 1}`, old: k - 1, neu: null, d: 0, s: 0, c: 0 });
    drafts.push({ key: `a${k}`, old: prevLinked ? k - 1 : null, neu: k, d: 0, s: 0, c: 0 });
  });
  if (screens.length) drafts.push({ key: `x${screens.length - 1}`, old: screens.length - 1, neu: null, d: 0, s: 0, c: 0 });
  // the time a screen has on screen, from its first word to the next screen's (or to its hold's end)
  const own = (k: number) => (linked[k] ? screens[k + 1].first - screens[k].first : holdEnd(k) - screens[k].first);
  const limitOf = (k: number) => Math.min(screens[k].lineEnd + RUN_GAP - 0.1, songEnd);
  // the big wipes: a screen's arrival at least `swap.gap` after the last big one in its run (the first of a run is
  // one), and that the swap rule wants; with the swap off, the same rhythm without the palette
  const big = new Set<number>();
  {
    let last = -Infinity;
    screens.forEach((sc, k) => {
      const firstOfRun = k === 0 || screens[k - 1].run !== sc.run;
      const want = o.swap.when === 'off' || o.swap.when === 'lines' || (o.swap.when === 'sections' ? sc.section !== screens[k - 1]?.section : sc.marked);
      if (firstOfRun || (want && sc.first - last >= o.swap.gap - 1e-9)) {
        big.add(k);
        last = sc.first;
      }
    });
  }
  const scale = drafts.map(() => 1);
  const place = () =>
    drafts.forEach((p, i) => {
      if (p.neu !== null) {
        const k = p.neu;
        const prevG = p.old !== null ? screens[k].first - screens[p.old].first : Infinity;
        const share = big.has(k) ? SHARE.big : SHARE.small;
        let d = Math.max(DMIN, Math.min(o.wipe, share * prevG, share * own(k)) * scale[i]);
        // the full cover AHEAD s before the first word is sung, whatever the wipe's length (so lateness is the same on
        // every screen), never more than 0.2 s early, and early enough that the new words are clear by 0.2 s after
        // (and a joined line never more than 0.4 s before it is sung)
        const lo = Math.max(screens[k].first - EARLY, screens[k].lastFirst - 0.38);
        const cOf = (dd: number) => Math.max(lo, Math.min(screens[k].first + LATE - APPEAR * dd, screens[k].first - AHEAD));
        let c = cOf(d);
        // never before the song starts: a line sung at its very start gets a wipe short enough to have opened by then
        // (or none, a cut), never a late one
        if (c < MID * d) {
          d = Math.max(DMIN, Math.min(d, Math.max(0, screens[k].first - 0.05) / (MID + 0.55)));
          c = cOf(d);
        }
        c = Math.max(c, d > DMIN + 1e-9 ? MID * d : 0);
        Object.assign(p, { d, c, s: c - MID * d });
      } else {
        const k = p.old!;
        const d = Math.max(DMIN, Math.min(o.wipe, SHARE.exit * own(k)) * scale[i]);
        const arrive = drafts.find(x => x.neu === k)!;
        // after its hold, gone within 2 s of its line's end and before the song's end, never before it has arrived
        let s = Math.min(holdEnd(k), limitOf(k) - d);
        s = Math.max(s, arrive.s + arrive.d + Math.min(MIN_WHOLE, Math.max(0, limitOf(k) - d - arrive.s - arrive.d)));
        // its full cover on a frame boundary (the tone may turn back there)
        const c = Math.round((s + MID * d) / FRAME) * FRAME;
        Object.assign(p, { d, s: c - MID * d, c });
      }
    });
  place();
  // a screen between two passes stands whole at least 0.25 s: shorten both passes (to 2 frames) while it would not
  for (let n = 0; n < 60; n++) {
    let changed = false;
    for (let i = 0; i + 1 < drafts.length; i++) {
      const a = drafts[i];
      const b = drafts[i + 1];
      const need = a.neu !== null ? MIN_WHOLE : 0;
      if (b.s - (a.s + a.d) < need - 1e-9) {
        for (const k of [i, i + 1]) if (drafts[k].d > DMIN + 1e-9) {
          scale[k] *= 0.85;
          changed = true;
        }
      }
    }
    // and the long wipes give way (shorter, never under GIVE s) before any 2 s would have the shapes over 40 % of it
    for (const x of drafts.flatMap(q => [q.s, q.s + q.d - 2])) {
      const over = drafts.filter(q => q.s < x + 2 && q.s + q.d > x);
      const sum = over.reduce((n, q) => n + Math.min(x + 2, q.s + q.d) - Math.max(x, q.s), 0);
      if (sum > 2 * PASS_CAP.cover + 1e-9)
        for (const q of over)
          if (q.d > GIVE) {
            scale[drafts.indexOf(q)] *= 0.93;
            changed = true;
          }
    }
    if (!changed) break;
    place();
  }

  // ---- which passes keep their shape: run ends first (they carry the picture back), then the longest
  const runEnd = (p: Draft) => p.neu === null && (p.old === screens.length - 1 || screens[p.old! + 1].run !== screens[p.old!].run);
  const broken = (ps: Draft[]): boolean => {
    const starts = ps.map(p => p.s).sort((a, b) => a - b);
    for (let i = 0; i + PASS_CAP.perSecond < starts.length; i++) if (starts[i + PASS_CAP.perSecond] - starts[i] < 1 + FRAME / 2 + 1e-6) return true;
    for (const p of ps)
      for (const x of [p.s, p.s + p.d - 2]) {
        const sum = ps.reduce((n, q) => n + Math.max(0, Math.min(x + 2, q.s + q.d) - Math.max(x, q.s)), 0);
        if (sum > 2 * PASS_CAP.cover + 1e-9) return true;
      }
    return false;
  };
  const kept: Draft[] = [];
  const order = drafts
    .map((p, i) => ({ p, i }))
    .sort((x, y) => Number(runEnd(y.p)) - Number(runEnd(x.p)) || y.p.d - x.p.d || x.p.s - y.p.s);
  for (const { p } of order) if (p.d > DMIN + 1e-9 && !broken([...kept, p])) kept.push(p);
  const shaped = new Set(kept);

  // ---- the palettes and the tone
  // A big wipe that kept its shape eases the picture to the next palette over its own time (as `swap.when` says, at
  // least `swap.gap` apart). The tone turns, a hard change, only at a shaped pass's full cover (a frame boundary inside
  // the shape's hold): with 'sections' at the first shaped arrival of a new section (at least 4 s after the last turn),
  // or every 8 s or more when the song has no sections; with 'lines' with every new palette. The run's last pass takes
  // the picture back to as it is.
  const hasSections = screens.some(sc => sc.section !== null);
  let tone: Tone = null;
  let grade = 0;
  let lastSwap = -Infinity;
  let lastTurn = -Infinity;
  let pending = false;
  const passes: Pass[] = drafts.map(p => {
    const shape = shaped.has(p);
    const before = tone;
    const gradeFrom = grade;
    let ease: [number, number] | null = null;
    const easeTo = (g: number) => {
      if (g === grade) return;
      grade = g;
      ease = [p.s, p.s + Math.max(p.d, GRADE_MIN)];
    };
    if (p.neu !== null) {
      const k = p.neu;
      const firstOfRun = k === 0 || screens[k - 1].run !== screens[k].run;
      if (hasSections && k > 0 && screens[k].section !== screens[k - 1].section) pending = true;
      if (firstOfRun) {
        // a run starts on the picture as it is; it may turn at once when a section starts here
        tone = null;
        easeTo(0);
        lastSwap = p.c;
        lastTurn = pending ? -Infinity : p.c;
      }
      {
        const swaps = !firstOfRun && shape && o.swap.when !== 'off' && big.has(k) && p.c - lastSwap >= o.swap.gap - 2 * EARLY - 1e-9;
        if (swaps) {
          easeTo((grade + 1) % GRADES.length);
          lastSwap = p.c;
        }
        const turns =
          shape &&
          (o.swap.tone === 'lines'
            ? swaps
            : o.swap.tone === 'sections' && (hasSections ? pending && p.c - lastTurn >= TONE_GAP.sections : !firstOfRun && big.has(k) && p.c - lastTurn >= TONE_GAP.none));
        if (turns) {
          // the turn lands on a frame: the full cover moves to the nearest frame boundary (at most half a frame)
          p.c = Math.round(p.c / FRAME) * FRAME;
          p.s = p.c - MID * p.d;
          tone = tone === 'light' ? 'dark' : 'light';
          lastTurn = p.c;
          pending = false;
        }
      }
      screens[k].tone = tone;
    } else if (runEnd(p)) {
      tone = null;
      easeTo(0);
    }
    const seed = `${p.old === null ? '' : screens[p.old].id}|${p.neu === null ? '' : screens[p.neu].id}`;
    return { key: p.key, s: p.s, c: p.c, d: p.d, shape, old: p.old, neu: p.neu, tone, before, grade, gradeFrom, ease, seed };
  });
  return { screens, passes, options: o, songEnd };
};

const smoothstep = (u: number) => {
  const x = clamp(u);
  return x * x * (3 - 2 * x);
};
/** The palette between two, `e` of the way: the hue the short way round, the saturation straight. */
export const gradeBetween = (a: Grade, b: Grade, e: number): Grade => {
  const dh = ((((b.hue - a.hue) % 360) + 540) % 360) - 180;
  return { hue: a.hue + dh * e, saturate: a.saturate + (b.saturate - a.saturate) * e };
};
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The picture's tone at t: the tone of the last pass whose full cover has come (a frame at c already shows it). */
export const toneAt = (timing: Timing, t: number): Tone => {
  let at: Tone = null;
  for (const p of timing.passes) {
    if (p.c > t + EPS) break;
    at = p.tone;
  }
  return at;
};
/** The picture's palette at t: eased over the wipe that brings it, held until the next. */
export const gradeAt = (timing: Timing, t: number): Grade => {
  let g: Grade = GRADES[0];
  for (const p of timing.passes) {
    if (!p.ease) continue;
    if (p.ease[0] > t) break;
    const e = smoothstep((t - p.ease[0]) / (p.ease[1] - p.ease[0]));
    g = e >= 1 ? GRADES[p.grade] : gradeBetween(GRADES[p.gradeFrom], GRADES[p.grade], e);
  }
  return g;
};

/** The picture's state at song time t: its tone and its palette; null when both leave it as it is (before, between and after the runs). */
export const pictureAt = (timing: Timing, t: number): PictureState | null => {
  const tone = toneAt(timing, t);
  const g = gradeAt(timing, t);
  const hue = r2(((g.hue % 360) + 540) % 360 - 180);
  const saturate = r2(g.saturate);
  const graded = hue !== 0 || saturate !== 1;
  if (!tone && !graded) return null;
  return { ...(tone && { tone }), ...(graded && { grade: { hue, saturate } }) };
};

/**
 * The style's `picture`: what the video does to the picture at song time t, from the same timing as the words. The
 * tone turns only at a shaped pass's full cover; the palette eases with the wipes; null before the first line, after
 * the last and across gaps of 2 s or more.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const timing = timingOf(lines, options, manifest);
  return (t: number): PictureState | null => pictureAt(timing, t);
};
