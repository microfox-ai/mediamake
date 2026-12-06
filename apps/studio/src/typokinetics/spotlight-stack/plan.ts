// spotlight-stack's plan: for each line, a fixed stack of rows (its words, or its hero word repeated) and a spotlight
// that passes down it word by word. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only
// draws what `rowsAt` gives for the current frame.
//
// The stack is on screen from the line's start, every row legible. All rows share one size (the biggest that lets the
// sung row, swollen or stretched, fit the box), so the stack is the same arrangement for the whole line; as the
// spotlight passes, the weights of the rows trade places (they always add up to 1) and the stack makes room for the
// row that grows.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, DEFAULTS, ROWS, SPOTLIGHTS, TEXTURES, type Options } from './options.ts';

/** A row's box is this many times its font size tall (capitals with a little air between rows). */
export const LINE_HEIGHT = 0.88;
/** A hero word's row swells this much more than the others'. */
const HERO_BOOST = 1.12;
/** The small caption row of a repeated word is this fraction of a row's size. */
const CAPTION = 0.4;
/** Focus swells the sung row by this part of what scale does. */
const FOCUS_SWELL = 0.35;
/** Seconds a line stays whole to be read: this, plus a little for each word. */
const readTime = (words: number) => 0.3 + 0.12 * words;
/** More words than this in a line: a repeated word no longer suits it, and its words stack instead. */
const REPEAT_MOST = 8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** The options as the plan trusts them: every kind and range checked, a wrong choice giving the default's. */
export type Settled = Options & { spotlight: (typeof SPOTLIGHTS)[number]; rows: (typeof ROWS)[number]; align: (typeof ALIGNS)[number]; texture: (typeof TEXTURES)[number] };
export const settle = (options: unknown): Settled => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    spotlight: pick(SPOTLIGHTS, o.spotlight, 'scale'),
    rows: pick(ROWS, o.rows, 'words'),
    align: pick(ALIGNS, o.align, 'left'),
    texture: pick(TEXTURES, o.texture, 'none'),
    size: clamp(o.size, 20, 600),
    weight: clamp(o.weight, 100, 900),
    grow: clamp(o.grow, 1, 3),
    stretch: clamp(o.stretch, 1, 4),
    blur: clamp(o.blur, 0, 8),
    quiet: clamp(o.quiet, 0.2, 1),
    maxRows: Math.round(clamp(o.maxRows, 2, 8)),
    shift: clamp(o.shift, 0.03, 0.6),
    hold: clamp(o.hold, 0, 5),
    fadeOut: clamp(o.fadeOut, 0, 2),
    repeat: { count: Math.round(clamp(o.repeat.count, 2, 8)) },
  };
};

/** One row of a stack, laid out at rest. */
export type Row = {
  text: string;
  hero: boolean;
  /** The small row of a repeated word's line: it is never the one singled out. */
  caption: boolean;
  /** Width of the row's text at a font size of 1 px. */
  unit: number;
  /** When the spotlight reaches it, song seconds. */
  start: number;
  /** Its size when it is the sung row, as a multiple of the stack's size, and how many times taller it is then. */
  ratio: number;
  stretch: number;
};
/** A line's stack and when it shows (until `to`, fading from `to - fadeOut` unless the next line cuts it). */
export type Screen = {
  id: string;
  rows: Row[];
  /** The room the rows share, frame pixels. */
  box: { x: number; y: number; w: number; h: number };
  /** The font size of every row at rest, and of the caption row. */
  size: number;
  caption: number;
  from: number;
  to: number;
  fadeOut: number;
};
export type StylePlan = { screens: Screen[]; o: Settled; region: Region };

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, options: unknown): number => Math.min(settle(options).size * 0.4, region.width / 4, region.height / 4);

type W = { text: string; start: number; hero: boolean };

/** Which words of a line its htmlText marks with <b>. */
const heroMarks = (line: LyricLine, words: string[]): boolean[] => {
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
  if (marked.length === words.length) return marked;
  const first = html.match(/<b>([\s\S]*?)<\/b>/i)?.[1].replace(/<[^>]*>/g, ' ').split(/\s+/).find(Boolean);
  const at = first ? words.findIndex(w => w.toLowerCase() === first.toLowerCase()) : -1;
  return words.map((_, i) => i === at);
};

/** A line's words with the time each is sung: its own word times when it has them, else spread evenly over the line. */
const wordsOf = (line: LyricLine): W[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = line.words?.length === texts.length && line.words.every(w => Number.isFinite(w.start));
  const marks = heroMarks(line, texts);
  let last = line.start;
  return texts.map((text, i) => {
    const raw = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / texts.length;
    last = Math.max(last, raw);
    return { text, start: last, hero: marks[i] };
  });
};

/** The words cut into `count` runs of neighbours, the longest run (in characters) as short as it can be. */
const groupsOf = (words: W[], count: number): W[][] => {
  const n = words.length;
  const len = words.map(w => [...w.text].length);
  const prefix = [0];
  for (const l of len) prefix.push(prefix[prefix.length - 1] + l);
  const cost = (a: number, b: number) => prefix[b] - prefix[a] + (b - a - 1);
  // best[r][i]: the words before i in r runs, the least their longest run can be
  const best: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= count; r++)
    for (let i = r; i <= n; i++)
      for (let j = r - 1; j < i; j++) {
        const c = Math.max(best[r - 1][j], cost(j, i));
        if (c < best[r][i]) {
          best[r][i] = c;
          cut[r][i] = j;
        }
      }
  const runs: W[][] = [];
  for (let r = count, i = n; r >= 1; r--) {
    const j = cut[r][i];
    runs.unshift(words.slice(j, i));
    i = j;
  }
  return runs;
};

/** The swell of the sung row (a multiple of the size) and its stretch, by the spotlight. */
const swellOf = (o: Settled, hero: boolean) => {
  const base = o.spotlight === 'scale' ? o.grow : o.spotlight === 'focus' ? 1 + (o.grow - 1) * FOCUS_SWELL : 1;
  return { ratio: base * (hero && o.hero ? HERO_BOOST : 1), stretch: o.spotlight === 'fill' ? o.stretch : 1 };
};

type Draft = { rows: Row[]; size: number; caption: number };

/** The biggest size that lets every row fit, for these rows, and the size of the caption row; with the rows given their ratio. */
const fit = (rows: Row[], box: { w: number; h: number }): { size: number; caption: number } => {
  const stack = rows.filter(r => !r.caption);
  const cap = rows.find(r => r.caption);
  const reach = Math.max(...stack.map(r => r.ratio * r.stretch));
  const byHeight = box.h / (LINE_HEIGHT * (stack.length - 1 + reach + (cap ? CAPTION : 0)));
  const byWidth = Math.min(...stack.map(r => box.w / Math.max(1e-6, r.unit * r.ratio)));
  const size = Math.max(2, Math.min(byHeight, byWidth));
  return { size, caption: cap ? Math.max(2, Math.min(size * CAPTION, box.w / Math.max(1e-6, cap.unit))) : 0 };
};

/**
 * A stack a line. Its rows are the line's words, one a row (neighbouring words share a row when the line has more
 * than the most rows, or when more rows would only make the type smaller), each row's spotlight starting at its
 * first word's time; or, in the repeat kind, the hero or last word repeated with the line itself small above. A line
 * with no word times has its words spread evenly over its time. The stack shows from the line's start to its end plus
 * the hold (at least long enough to read), is cut at the next line's start, and is gone by the song's last frame. An
 * option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = settle(options);
  const edge = edgeOf(region, o);
  const scale = Math.min(1, region.width / 960);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const show = (s: string) => (o.caps ? s.toUpperCase() : s);
  const unitOf = (s: string) => measure(show(s), 100) / 100;
  const sizeCap = o.size * scale;

  const screens = shown.map((line, i): Screen => {
    const words = wordsOf(line);
    const from = Math.max(0, line.start);
    const next = shown[i + 1];
    let draft: Draft;
    if (o.rows === 'repeat' && words.length <= REPEAT_MOST) {
      const heroAt = words.findIndex(w => w.hero);
      const word = words[heroAt >= 0 ? heroAt : words.length - 1];
      const count = o.repeat.count;
      const marked = heroAt >= 0;
      // the spotlight runs down the rows along the word times; a line of one word (no times to follow) spreads over its time
      const timeOf = (k: number): number => {
        if (k === 0) return from;
        if (words.length < 2) return from + (k * Math.max(0, line.end - from)) / count;
        const at = (k * (words.length - 1)) / (count - 1);
        const a = Math.floor(at);
        const b = Math.min(words.length - 1, a + 1);
        return words[a].start + (at - a) * (words[b].start - words[a].start);
      };
      const { ratio, stretch } = swellOf(o, marked);
      const rows: Row[] = [];
      if (words.length > 1) rows.push({ text: show(line.text), hero: false, caption: true, unit: unitOf(line.text), start: from, ratio: 1, stretch: 1 });
      for (let k = 0; k < count; k++) rows.push({ text: show(word.text), hero: marked, caption: false, unit: unitOf(word.text), start: Math.max(from, timeOf(k)), ratio, stretch });
      draft = { rows, ...fit(rows, box) };
    } else {
      // the most rows that do not shrink the type much: a short line gets a row a word
      const most = Math.min(words.length, o.maxRows);
      const tries = Array.from({ length: most }, (_, k) => k + 1).map(count => {
        const rows: Row[] = groupsOf(words, count).map((run, k) => {
          const text = run.map(w => w.text).join(' ');
          const hero = run.some(w => w.hero);
          return { text: show(text), hero, caption: false, unit: unitOf(text), start: k === 0 ? from : run[0].start, ...swellOf(o, hero) };
        });
        return { rows, ...fit(rows, box) };
      });
      const top = Math.max(...tries.map(t => t.size));
      draft = [...tries].reverse().find(t => t.size >= 0.8 * top) ?? tries[0];
    }
    // rows keep the order of their times
    let last = from;
    for (const r of draft.rows) r.start = last = Math.max(last, r.start);
    const size = Math.min(draft.size, sizeCap);
    const caption = Math.min(draft.caption, size * CAPTION);
    // the stack is whole for its line, long enough to read, then holds; the next line cuts it
    const natural = Math.max(line.end + o.hold, from + readTime(words.length));
    const cutAt = next ? Math.max(from, next.start) : Infinity;
    const to = Math.min(natural, cutAt, songEnd);
    const cut = cutAt <= natural || songEnd <= natural;
    const fadeOut = cut ? 0 : Math.min(o.fadeOut, Math.max(0, to - from) / 2);
    return { id: line.id, rows: draft.rows, box, size, caption, from, to, fadeOut };
  });
  return { screens, o, region };
};

/** How much of a stack shows at song time t, 0 to 1: whole from its start, fading at its end. */
export const opacityAt = (s: Screen, t: number): number => (t < s.from || t >= s.to ? 0 : s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1);

/** The spotlight's pass over a row: 0 before it, 1 once it has come, easing out. */
const arrive = (x: number) => {
  const k = clamp(x);
  return 1 - (1 - k) * (1 - k) * (1 - k);
};

/** How much of the spotlight each row has at time t. The weights always add up to 1: a baton passed down the rows. */
export const spotlightAt = (s: Screen, t: number, shift: number): number[] => {
  const stack = s.rows.filter(r => !r.caption);
  const weights = stack.map((r, k) => {
    const up = arrive((t - r.start) / shift);
    const down = k + 1 < stack.length ? arrive((t - stack[k + 1].start) / shift) : 0;
    return clamp(up - down);
  });
  let c = 0;
  return s.rows.map(r => (r.caption ? 0 : weights[c++]));
};

/** A row as it is drawn at a moment, in frame pixels. `fill` is how solid its letters are (fill kind), `opacity` its strength. */
export type RowPose = {
  key: string;
  text: string;
  hero: boolean;
  caption: boolean;
  x: number;
  y: number;
  /** The text's width at its size; the box's height, stretch included. */
  w: number;
  h: number;
  size: number;
  /** How many times the letters are stretched taller than their size makes them. */
  sy: number;
  opacity: number;
  /** px */
  blur: number;
  fill: number;
  /** The spotlight on the row, 0 to 1. */
  lit: number;
};
export type Drawn = { id: string; opacity: number; rows: RowPose[] };

/** The stacks that show at song time t, each with its rows at their size, strength and place for that moment. */
export const stacksAt = (p: StylePlan, t: number): Drawn[] =>
  p.screens.flatMap((s): Drawn[] => {
    const opacity = opacityAt(s, t);
    if (opacity <= 0) return [];
    const o = p.o;
    const lit = spotlightAt(s, t, o.shift);
    const scale = Math.min(1, p.region.width / 960);
    const poses = s.rows.map((r, k) => {
      const w = lit[k];
      const size = r.caption ? s.caption : s.size * (1 + (r.ratio - 1) * w);
      const sy = r.caption ? 1 : 1 + (r.stretch - 1) * w;
      const strength = o.spotlight === 'fill' ? Math.min(1, o.quiet + 0.35) : o.quiet;
      return {
        r,
        k,
        w,
        size,
        sy,
        h: size * LINE_HEIGHT * sy,
        opacity: r.caption ? o.quiet : strength + (1 - strength) * w,
        blur: !r.caption && o.spotlight === 'focus' ? o.blur * scale * (1 - w) : 0,
      };
    });
    const total = poses.reduce((sum, q) => sum + q.h, 0);
    let y = s.box.y + (s.box.h - total) / 2;
    const rows = poses.map((q): RowPose => {
      const width = Math.min(s.box.w, q.r.unit * q.size);
      const x = o.align === 'left' ? s.box.x : o.align === 'right' ? s.box.x + s.box.w - width : s.box.x + (s.box.w - width) / 2;
      const pose: RowPose = {
        key: `${s.id}-${q.k}`,
        text: q.r.text,
        hero: q.r.hero,
        caption: q.r.caption,
        x,
        y,
        w: width,
        h: q.h,
        size: q.size,
        sy: q.sy,
        opacity: q.opacity,
        blur: q.blur,
        fill: q.r.caption ? 1 : o.spotlight === 'fill' ? q.w : 1,
        lit: q.w,
      };
      y += q.h;
      return pose;
    });
    return [{ id: s.id, opacity, rows }];
  });

/**
 * What the style draws at song time t, in frame pixels: one box a row of a stack that shows, the box that row's text
 * fills at its size and stretch of that moment (the stack makes room for the swollen row); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  stacksAt(p, t).flatMap(d => d.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h, text: r.text })));
