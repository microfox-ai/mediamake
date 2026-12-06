// shape-wipe's timing: which lines share a screen, when each shape passes, which passes keep their shape, and which
// palette the picture takes after each. Worked out from the lines and the options alone (no measure, no region), so
// the scene (plan.ts) and the picture state the video reads (`pictureOf`) come from the same plan and the palette swap
// lands on the moment the shape covers the whole region. Pure, with no JSX.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { sectionOf } from '../sections.ts';
import type { PictureState } from '../types.ts';
import { DEFAULTS, ORIGINS, SHAPES, SWAPS, type Options } from './options.ts';
import { MID } from './shapes.ts';

/** The shortest a pass is, s: two frames at 30 fps, where the shape becomes a cut. */
export const DMIN = 2 / 30;
/** The longest a pass is, s: longer would show the line later than 0.2 s after it is sung. */
export const DMAX = 0.65;
/**
 * A pass takes at most this share of the time between the screens it hands over: a big wipe (the one that swaps the
 * palette, every `swap.gap` s or so) takes a large share, the passes between take a small one, so the big move reads
 * plainly while the shapes stay over the words under 40 % of the time.
 */
const SHARE = { big: 0.45, small: 0.22, exit: 0.28 };
/** A screen first shows no earlier than this before its first word is sung, and no later than this after. */
const EARLY = 0.2;
const LATE = 0.2;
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

/** The palettes the picture cycles through under the shape; the first is the picture as it is. */
const PALETTES_TONED: (PictureState | null)[] = [
  null,
  { tone: 'light' },
  { tone: 'dark', grade: { hue: 150, saturate: 1.35 } },
  { tone: 'light', grade: { hue: -110, saturate: 1.2 } },
];
const PALETTES_GRADED: (PictureState | null)[] = [null, { grade: { hue: 130, saturate: 1.35 } }, { grade: { hue: -120, saturate: 1.3 } }];
export const palettesOf = (o: Pick<Options, 'swap'>): (PictureState | null)[] => (o.swap.tone ? PALETTES_TONED : PALETTES_GRADED);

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
      tone: o.swap.tone,
    },
    size: within(o.size, 0.03, 0.4, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    ink: { light: isColour(o.ink.light) && o.ink.light ? o.ink.light : DEFAULTS.ink.light, dark: isColour(o.ink.dark) && o.ink.dark ? o.ink.dark : DEFAULTS.ink.dark },
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
  };
};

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
  /** The palette it is shown on (an index into palettesOf), set with the passes. */
  palette: number;
};
/**
 * A pass of the shape: it starts at `s`, covers the whole region at `c` (MID of the way through; where the old screen is swapped for the new one
 * and the palette swaps) and is gone at `s + d`. `shape: false` is a cut: no shape, the old screen goes and the new
 * one comes in by itself (a quick rise). `old`/`neu` are screen indices (null: nothing goes, or nothing comes).
 * `palette` is the picture's palette from `c` on (null: the picture as it is, between runs).
 */
export type Pass = { key: string; s: number; c: number; d: number; shape: boolean; old: number | null; neu: number | null; palette: number | null; seed: string };
export type Timing = { screens: ScreenTime[]; passes: Pass[]; options: Options; songEnd: number };

/** How long a screen of `n` words wants to stand whole: about 0.3 s and 0.12 s a word, a second at least. */
const readOf = (n: number) => Math.max(1, 0.3 + 0.12 * n);

/**
 * The timing of a song: the screens, the passes in time order, which keep their shape and the palettes.
 * - Lines that come faster than a screen can be read (the next line's first word under 0.35 s after the screen's
 *   first, and under 0.5 s after the word before it) join the screen as rows, up to 4 lines.
 * - A screen arrives in a pass whose full cover comes just before its first word, so its words show from about 0.05 s
 *   before it is sung (never more than 0.2 s early or late). A big wipe (every `swap.gap` s) takes at most 0.45 of the time on each side, the others 0.22,
 *   up to `wipe`, and gets shorter (down to 2 frames) while a screen would stand whole under 0.25 s.
 * - A screen stays until the next arrives when that comes soon after its hold; else a pass takes it off alone.
 * - At most 2 passes start in any second and the shapes lie over the words for at most 40 % of any 2 s: the passes
 *   that would break this lose their shape (the longest keep theirs), and their screens hand over by a cut.
 * - The palette swaps under a pass that keeps its shape, as `swap.when` says, at least `swap.gap` s apart; the picture
 *   is as it is before each run of lines, and goes back under the pass that takes the run's last screen off.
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
  const wholeAlone = (g: number) => g - Math.min(o.wipe, SHARE.big * g);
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
      palette: 0,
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
        const d = Math.max(DMIN, Math.min(o.wipe, share * prevG, share * own(k)) * scale[i]);
        // the new words first show about 0.05 s before they are sung, never more than 0.2 s either side
        // (and a joined line never more than 0.4 s before it is sung)
        const lo = Math.max(screens[k].first - EARLY, screens[k].lastFirst - 0.38);
        const hi = screens[k].first + LATE - APPEAR * d;
        let c = Math.max(lo, Math.min(hi, screens[k].first - 0.05 - 0.55 * d));
        // never before the song starts
        c = Math.max(c, MID * d);
        Object.assign(p, { d, c, s: c - MID * d });
      } else {
        const k = p.old!;
        const d = Math.max(DMIN, Math.min(o.wipe, SHARE.exit * own(k)) * scale[i]);
        const arrive = drafts.find(x => x.neu === k)!;
        // after its hold, gone within 2 s of its line's end and before the song's end, never before it has arrived
        let s = Math.min(holdEnd(k), limitOf(k) - d);
        s = Math.max(s, arrive.s + arrive.d + Math.min(MIN_WHOLE, Math.max(0, limitOf(k) - d - arrive.s - arrive.d)));
        Object.assign(p, { d, s, c: s + MID * d });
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
    if (!changed) break;
    place();
  }

  // ---- which passes keep their shape: run ends first (they carry the picture back), then the longest
  const runEnd = (p: Draft) => p.neu === null && (p.old === screens.length - 1 || screens[p.old! + 1].run !== screens[p.old!].run);
  const broken = (ps: Draft[]): boolean => {
    const starts = ps.map(p => p.s).sort((a, b) => a - b);
    for (let i = 0; i + PASS_CAP.perSecond < starts.length; i++) if (starts[i + PASS_CAP.perSecond] - starts[i] < 1 - 1e-6) return true;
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

  // ---- the palettes
  const pals = palettesOf(o).length;
  let pal: number | null = null;
  let lastSwap = -Infinity;
  const passes: Pass[] = drafts.map(p => {
    let palette: number | null = pal;
    const shape = shaped.has(p);
    if (p.neu !== null) {
      const k = p.neu;
      const firstOfRun = k === 0 || screens[k - 1].run !== screens[k].run;
      if (firstOfRun || pal === null) {
        palette = 0;
        lastSwap = p.c;
      } else if (shape && o.swap.when !== 'off' && big.has(k) && p.c - lastSwap >= o.swap.gap - 2 * EARLY - 1e-9) {
        // a big wipe that kept its shape swaps the palette (its full covers are never under 0.6 s apart)
        palette = ((pal ?? 0) + 1) % pals;
        lastSwap = p.c;
      }
      screens[k].palette = palette ?? 0;
    } else if (runEnd(p)) palette = null;
    pal = palette;
    const seed = `${p.old === null ? '' : screens[p.old].id}|${p.neu === null ? '' : screens[p.neu].id}`;
    return { key: p.key, s: p.s, c: p.c, d: p.d, shape, old: p.old, neu: p.neu, palette, seed };
  });
  return { screens, passes, options: o, songEnd };
};

/** The picture's state at song time t: the palette of the last pass whose full cover has come; null before and between runs. */
export const pictureAt = (timing: Timing, t: number): PictureState | null => {
  const pals = palettesOf(timing.options);
  let at: number | null = null;
  for (const p of timing.passes) {
    if (p.c > t) break;
    at = p.palette;
  }
  return at === null ? null : (pals[at] ?? null);
};

/**
 * The style's `picture`: what the video does to the picture at song time t, from the same timing as the words. The
 * palette changes only at a pass's full cover, at most twice a second; null before the first line, after the last and
 * across gaps of 2 s or more.
 */
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => {
  const timing = timingOf(lines, options, manifest);
  return (t: number): PictureState | null => pictureAt(timing, t);
};
