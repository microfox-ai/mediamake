// line-build's plan: which words stand where, when each comes in and when the line clears. Worked out once from the
// lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx only draws `posesAt(plan, t)`.
//
// The whole line is laid out first, so every word has its place from the start and a later word never moves an
// earlier one (a hero word's bigger size is part of that layout). Words then come in at their places as they are
// sung, a little ahead of the singing, and stay until the line clears in one pass as the next line's first word comes.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { BUILDS, DEFAULTS, ENTERS, EXITS, ROWS, type Options } from './options.ts';

/** A zero-width mark in front of a text asks the measure for the hero face; index.tsx's measure strips it. */
export const HERO_MARK = '⁠';

/** A word standing in its place: its box (top left, width, size) in frame pixels and when it comes in. */
export type PWord = { text: string; x: number; y: number; w: number; size: number; hero: boolean; row: number; from: number };
/** A row of a line: where its words sit as a block (centre x) and how tall it is. */
export type Row = { cx: number; y: number; h: number; words: number[] };
/** A line as it is drawn: its words come in from `from`; it holds whole until `clearFrom` and has gone by `to`. */
export type Screen = { id: string; words: PWord[]; rows: Row[]; size: number; from: number; clearFrom: number; to: number; enterSeconds: number };
export type StylePlan = { screens: Screen[]; options: Options };

/** How a word stands at a moment: how much it shows, its scale, its blur (px), how far its row has swelled it out. */
export type Pose = { word: PWord; screen: Screen; opacity: number; scale: number; blur: number; dx: number; bloom: number };

/** How far through its entrance a word is at 0.9 strength, a share of the entrance's time, for each enter. */
const HALF_LIFE: Record<string, number> = { pop: 0.27, fade: 0.81, blur: 0.45 };
/** Rows sit this many times their size apart. */
const PITCH = 1.2;
/** Where a word's baseline sits in its box (a share of its size), so words of two sizes in a row share one baseline. */
const BASELINE = 0.84;
/** Room kept for a word that swells past its place as it pops: the layout fits the region less this much. */
const SWELL = 1.1;
/** The most rows a line is stacked in while its words can stay at their size. */
const MAX_ROWS = 3;
/** The least a built line stays whole, s, whatever the next line does. */
const MIN_WHOLE = 0.25;
/** A line stays whole this long (about 0.3 s plus a word's time each), at least about a second for a short one. */
const readOf = (words: number, hold: number): number => Math.max(0.9, 0.3 + 0.12 * words) + hold;
/** Words that arrive together come one after another this many seconds apart. */
const STAGGER = 0.03;
/** A line is held until the next one comes (one pass) when the next comes within this many seconds of its reading time. */
const BRIDGE = 0.8;
/** The most a line stays into the next line's time, s. */
const LATE = 0.2;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v: number, a: number, b: number) => clamp(Number.isFinite(v) ? v : a, a, b);

/** The options as plan can trust them: a value of the wrong kind or a choice the style lacks gives the default, a number is kept in range. */
export const checked = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  const pick = (value: string, list: readonly string[], fallback: string) => (list.includes(value) ? value : fallback);
  return {
    ...o,
    size: num(o.size, 0.05, 0.25),
    weight: num(o.weight, 100, 900),
    build: pick(o.build, BUILDS, DEFAULTS.build),
    rows: pick(o.rows, ROWS, DEFAULTS.rows),
    enter: pick(o.enter, ENTERS, DEFAULTS.enter),
    enterSeconds: num(o.enterSeconds, 0, 2),
    lead: num(o.lead, 0, 0.2),
    hold: num(o.hold, 0, 10),
    exit: pick(o.exit, EXITS, DEFAULTS.exit),
    exitSeconds: num(o.exitSeconds, 0, 1),
    glow: num(o.glow, 0, 1),
    shade: num(o.shade, 0, 1),
    hero: { ...o.hero, size: num(o.hero.size, 1, 2), glow: num(o.hero.glow, 0, 1), weight: num(o.hero.weight, 100, 900) },
    bulge: { ...o.bulge, amount: num(o.bulge.amount, 0, 0.1), seconds: num(o.bulge.seconds, 0.5, 20) },
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * Math.min(region.width, region.height) * 0.5, region.width / 4, region.height / 4);

/** Which words are heroes: the <b>…</b> spans of the line's htmlText, in word order. */
const heroFlags = (line: LyricLine): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: string }).htmlText ?? '';
  const flags: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
  }
  return flags;
};

type SungWord = { text: string; start: number; end: number; hero: boolean };

/** A line's words with their sung times; a line with no word times has its words spread evenly over its own time. */
const sungWords = (line: LyricLine): SungWord[] => {
  const flags = heroFlags(line);
  const timed = (line.words ?? []).filter(w => w.text.trim());
  const base = timed.length
    ? timed.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }))
    : (() => {
        const texts = line.text.split(/\s+/).filter(Boolean);
        const step = (line.end - line.start) / Math.max(1, texts.length);
        return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
      })();
  // a line whose words are all marked has no hero
  const some = flags.slice(0, base.length).some(Boolean) && !(base.length > 0 && base.every((_, i) => flags[i]));
  return base.map((w, i) => ({ ...w, hero: some && !!flags[i] }));
};

/** The words in rows no wider than `width` (word indices), each row as full as it can be. */
const greedy = (widths: number[], space: number, width: number): number[][] => {
  const rows: number[][] = [];
  let used = 0;
  widths.forEach((w, i) => {
    const last = rows[rows.length - 1];
    if (last && used + space + w <= width) {
      last.push(i);
      used += space + w;
    } else {
      rows.push([i]);
      used = w;
    }
  });
  return rows;
};

/** The same number of rows as `greedy`, but as even as can be, so a two or three row stack is not a long row and a stub. */
const balanced = (widths: number[], space: number, width: number): number[][] => {
  const first = greedy(widths, space, width);
  if (first.length < 2) return first;
  let lo = Math.max(...widths);
  let hi = width;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (greedy(widths, space, mid).length <= first.length) hi = mid;
    else lo = mid;
  }
  return greedy(widths, space, hi);
};

/**
 * The words (in order) in 2 or 3 rows (3 from 7 words; one row for a single word) whose widest row is as narrow as it
 * can be, with 2 or more words a row when the line has the words for it.
 */
const stacked = (widths: number[], space: number): number[][] => {
  const n = widths.length;
  const k = n < 2 ? 1 : Math.min(n < 7 ? 2 : 3, n);
  const minWords = n >= 2 * k ? 2 : 1;
  const width = (a: number, b: number) => widths.slice(a, b).reduce((s, w) => s + w, 0) + space * (b - a - 1);
  // best[r][i]: the narrowest widest-row for the first i words in r rows; cut[r][i]: where the last row starts
  const best: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let i = r * minWords; i <= n; i++)
      for (let j = (r - 1) * minWords; j <= i - minWords; j++) {
        const v = Math.max(best[r - 1][j], width(j, i));
        if (v < best[r][i]) {
          best[r][i] = v;
          cut[r][i] = j;
        }
      }
  const rows: number[][] = [];
  for (let r = k, i = n; r >= 1; r--) {
    const j = cut[r][i];
    rows.unshift(Array.from({ length: i - j }, (_, x) => j + x));
    i = j;
  }
  return rows;
};

/** A word's width: in the hero face when it has one, else in the line's. */
const widthOf = (text: string, size: number, heroFace: boolean, measure: Measure): number =>
  heroFace ? Math.max(0, measure(HERO_MARK + text, size) - measure(HERO_MARK, size)) : measure(text, size);

/**
 * Every line's screen. A line's words are laid out first, centred in the region less its edge: in one row, or in
 * balanced rows (up to three while the words can stay at their size), smaller together until the rows fit. Words
 * come in up to `lead` before they are sung (never before 0 s); with `build: 'row'` a row comes in together when its
 * first word is sung. A line stays whole for its reading time (about 0.3 s plus 0.12 s a word, at least 0.9 s, and
 * `hold` more) after its last word is in, then clears in a quick fade or a cut. When the next line comes soon after, it
 * holds until that line's first word comes and the pass clears it (never more than 0.2 s, less a frame, into the next line's time:
 * the next line's first word then comes late, with the words already sung by then); it is whole at least 0.25 s
 * when the next line allows. It has gone by the song's last frame. A line with no text is left out; word times are
 * used when the line has them, else its words are spread evenly over its time.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = checked(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const short = Math.min(region.width, region.height);
  const floor = 0.05 * short;
  const fit = SWELL + (o.bulge.on ? o.bulge.amount : 0);
  const room = { w: box.width / fit, h: box.height / fit };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const fade = o.exit === 'cut' ? 0 : o.exitSeconds;
  const heroFace = !!o.hero.font;

  const sung = [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .map(line => ({ line, words: sungWords(line) }))
    .filter(s => s.words.length);

  const screens: Screen[] = [];
  let handover = -Infinity;
  sung.forEach(({ line, words }, i) => {
    // ---- the layout
    const ratio = words.some(w => w.hero) ? o.hero.size : 1;
    const texts = words.map(w => (o.upper ? w.text.toUpperCase() : w.text));
    const sizeOf = (size: number, k: number) => size * (words[k].hero ? ratio : 1);
    const layoutAt = (size: number) => {
      const widths = texts.map((t, k) => widthOf(t, sizeOf(size, k), words[k].hero && heroFace, measure));
      // a word gap the pop of a neighbour does not close: a quarter of the size at least, and the font's own space on top
      const space = Math.max(measure(' ', size), 0.26 * size) + 0.1 * size;
      const rows = o.rows === 'stack' ? stacked(widths, space) : balanced(widths, space, room.w);
      const rowW = rows.map(r => r.reduce((s, k) => s + widths[k], 0) + space * (r.length - 1));
      const rowSize = rows.map(r => Math.max(...r.map(k => sizeOf(size, k))));
      const height = rowSize.reduce((s, h) => s + h * PITCH, 0);
      return { widths, space, rows, rowW, rowSize, height };
    };
    let size = Math.max(o.size * short, floor);
    let l = layoutAt(size);
    // smaller until it fits (never past three rows while the words are above the size floor)
    while ((Math.max(...l.rowW) > room.w || l.height > room.h || (o.rows === 'wrap' && l.rows.length > MAX_ROWS && size > floor)) && size > 2) {
      size *= 0.94;
      l = layoutAt(size);
    }
    const cx = box.x + box.width / 2;
    let top = box.y + (box.height - l.height) / 2;
    const placed: PWord[] = new Array(words.length);
    const rows: Row[] = l.rows.map((r, ri) => {
      const rowH = l.rowSize[ri] * PITCH;
      let x = cx - l.rowW[ri] / 2;
      for (const k of r) {
        const s = sizeOf(size, k);
        placed[k] = { text: texts[k], x, y: top + (rowH - l.rowSize[ri]) / 2 + BASELINE * (l.rowSize[ri] - s), w: l.widths[k], size: s, hero: words[k].hero, row: ri, from: 0 };
        x += l.widths[k] + l.space;
      }
      const out = { cx, y: top, h: rowH, words: r };
      top += rowH;
      return out;
    });

    // ---- the times
    const rowStart = new Map<number, number>();
    rows.forEach((r, ri) => rowStart.set(ri, words[r.words[0]].start));
    let prev = -Infinity;
    placed.forEach((w, k) => {
      const sungAt = o.build === 'row' ? rowStart.get(w.row)! : words[k].start;
      const nominal = Math.max(0, sungAt - o.lead);
      const together = o.build === 'row' && k > 0 && placed[k - 1].row === w.row;
      w.from = Math.max(nominal, handover, together ? prev : prev + STAGGER);
      prev = w.from;
    });
    const first = placed[0].from;
    const baseFrom = placed.map(w => w.from);
    const sungEnd = Math.max(line.end, ...words.map(w => w.end));
    const next = sung[i + 1];
    const seconds = (e: number, f: number, g: number) => {
      // g pulls the later arrivals toward the first (1: as sung, 0: all together)
      const froms = baseFrom.map(a => first + g * (a - first));
      const last = Math.max(...froms);
      // every word is at 0.9 strength or more from `settled` until the exit has taken a tenth
      const settled = last + HALF_LIFE[o.enter] * e;
      let to = Math.max(last + readOf(words.length, o.hold), sungEnd) + f;
      if (next) {
        const nextAt = next.words[0].start;
        const comes = Math.max(0, nextAt - o.lead);
        // the next line is close: hold to its first word, so one pass clears this line and brings that one
        if (comes > to && comes - to <= BRIDGE) to = comes;
        // a frame short of the cap: the next line's first word is drawn on the frame after this one clears
        to = Math.min(Math.max(to, settled + MIN_WHOLE + 0.9 * f), nextAt + LATE - 1 / fps);
      }
      to = Math.min(Math.max(to, last + 0.05 + f), songEnd);
      return { froms, e, f, to, whole: to - 0.9 * f - settled };
    };
    // the fades and the gap between rows are upper bounds: a short line shortens its exit first, then its entrance
    // fade, then the gap between rows, until it is whole (every word at 0.9 or more) for MIN_WHOLE
    const eMin = Math.min(o.enterSeconds, 0.12);
    const tries = [
      [o.enterSeconds, fade, 1],
      [o.enterSeconds, fade / 2, 1],
      [o.enterSeconds, 0, 1],
      [Math.max(eMin, o.enterSeconds * 0.6), 0, 1],
      [Math.max(eMin, o.enterSeconds * 0.35), 0, 1],
      [eMin, 0, 1],
      ...(o.build === 'row' ? [[eMin, 0, 0.5], [eMin, 0, 0]] : []),
    ].map(([e, f, g]) => seconds(e, f, g));
    const pick = tries.find(t => t.whole >= MIN_WHOLE) ?? tries[tries.length - 1];
    pick.froms.forEach((a, k) => (placed[k].from = a));
    handover = pick.to;
    screens.push({ id: line.id, words: placed, rows, size, from: first, clearFrom: Math.max(first, pick.to - pick.f), to: pick.to, enterSeconds: pick.e });
  });
  return { screens: screens.filter(s => s.to > s.from), options: o };
};

/** A word's scale as it pops: from 0.6 up past its size (about 1.1) and back. */
const popScale = (p: number): number => {
  const x = p - 1;
  return 0.6 + 0.4 * (1 + 4 * x * x * x + 3 * x * x);
};

/** How a word stands at song time t, or null while it has not come in or the line has gone. */
export const poseAt = (p: StylePlan, s: Screen, w: PWord, t: number): Pose | null => {
  const o = p.options;
  if (t <= w.from || t >= s.to) return null;
  const k = s.enterSeconds > 0 ? clamp((t - w.from) / s.enterSeconds) : 1;
  let opacity = 1;
  let scale = 1;
  let blur = 0;
  if (o.enter === 'pop') {
    scale = popScale(k);
    opacity = Math.min(1, k / 0.3);
  } else if (o.enter === 'fade') {
    opacity = k * k * (3 - 2 * k);
    scale = 0.97 + 0.03 * k;
  } else {
    blur = (1 - k) * (1 - k) * w.size * 0.3;
    opacity = Math.min(1, k / 0.5);
  }
  if (t > s.clearFrom) opacity *= 1 - (t - s.clearFrom) / Math.max(1e-6, s.to - s.clearFrom);
  if (opacity <= 0.002) return null;
  // the rows swell a little out of step, each about its own centre
  let dx = 0;
  if (o.bulge.on) {
    const swell = 1 + o.bulge.amount * Math.sin((2 * Math.PI * t) / o.bulge.seconds + w.row * 0.9);
    dx = (w.x + w.w / 2 - s.rows[w.row].cx) * (swell - 1);
    scale *= swell;
  }
  const bloom = clamp((t - w.from) / Math.max(0.05, s.enterSeconds * 1.5));
  return { word: w, screen: s, opacity, scale, blur, dx, bloom: bloom * bloom * (3 - 2 * bloom) };
};

/** The words that show at song time t, with how each stands. */
export const posesAt = (p: StylePlan, t: number): Pose[] =>
  p.screens.flatMap(s => s.words.map(w => poseAt(p, s, w, t)).filter((x): x is Pose => !!x));

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, around the word as it is laid out
 * at that moment (its pop or its row's swell applied), before any blur or glow; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  posesAt(p, t).map(({ word: w, scale, dx }) => {
    const bw = w.w * scale;
    const bh = w.size * scale;
    return { x: w.x + w.w / 2 + dx - bw / 2, y: w.y + w.size / 2 - bh / 2, w: bw, h: bh, text: w.text };
  });
