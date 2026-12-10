// glitch-cut's plan: which word (or line) shows when, and where, worked out once from the lines. Pure, with no JSX, so
// it is tested in node with a stand-in measure; index.tsx draws it for the current frame. How a word looks at a moment
// is glitch.ts.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import { frameAt, type Frame, type Spec } from './glitch.ts';
import { DEFAULTS, EXIT_KINDS, GLITCH_KINDS, type ExitKind, type GlitchKind, type Options } from './options.ts';

/** One row of a word's or line's text, placed in its block (px from the block's top left). */
export type Row = { text: string; x: number; y: number; w: number };
/**
 * What shows at once: a word, or a whole line. Its block is where its rows sit before any glitch moves them; the
 * block is drawn from `from` until `to`, the glitch of its way in and out is `spec`.
 */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  size: number;
  block: { x: number; y: number; w: number; h: number };
  stretch: number;
  hero: boolean;
  /** Which of the palette's colours, or -1 for the video's word colour. */
  colourIx: number;
  from: number;
  to: number;
  spec: Spec;
};
export type StylePlan = { units: Unit[]; options: Options };

/** Rows sit this many times the size apart. */
const PITCH = 1.15;
/** A word is held clean for at least this long (after it has come in) unless the next word cuts it. */
const MIN_CLEAN = 0.3;
/** A word whose next word comes this much after it is over leaves by its own way out instead of being cut. */
const BIG_GAP = 0.8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const palette = Array.isArray(o.palette) ? o.palette.filter(c => typeof c === 'string' && c) : [];
  return {
    ...o,
    size: within(o.size, 24, 400, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    tracking: within(o.tracking, -0.1, 1, DEFAULTS.tracking),
    stretch: within(o.stretch, 0.5, 2.5, DEFAULTS.stretch),
    show: inList(['word', 'line'] as const, o.show, DEFAULTS.show),
    tint: inList(['none', 'cycle'] as const, o.tint, DEFAULTS.tint),
    enter: { glitch: inList(GLITCH_KINDS, o.enter.glitch, DEFAULTS.enter.glitch), time: within(o.enter.time, 0, 2, DEFAULTS.enter.time) },
    exit: { glitch: inList(EXIT_KINDS, o.exit.glitch, DEFAULTS.exit.glitch), time: within(o.exit.time, 0, 2, DEFAULTS.exit.time) },
    rgb: within(o.rgb, 0, 2, DEFAULTS.rgb),
    jitter: within(o.jitter, 0, 4, DEFAULTS.jitter),
    hero: within(o.hero, 1, 3, DEFAULTS.hero),
    glow: within(o.glow, 0, 1, DEFAULTS.glow),
    lead: within(o.lead, 0, 0.5, DEFAULTS.lead),
    palette: palette.length ? palette : DEFAULTS.palette,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].split(/\s+/)) if (w) out.add(w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''));
  return out;
};

/** The words in rows no wider than `width`, each row as full as it can be. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows;
};

/** The size at which `texts` (each a row, or wrapped to rows when `wrapped`) fit a box, and the rows they make. */
const fit = (texts: string[], box: { width: number; height: number }, o: Options, measure: Measure, wrapped: boolean) => {
  let size = Math.min(o.size, box.height / o.stretch);
  const rowsOf = (sz: number) => (wrapped ? wrap(texts, box.width, sz, measure) : texts);
  let rows = rowsOf(size);
  const tooBig = () => Math.max(...rows.map(r => measure(r, size))) > box.width || (rows.length - 1) * size * PITCH * o.stretch + size * o.stretch > box.height;
  while (tooBig() && size > 4) {
    size *= 0.92;
    rows = rowsOf(size);
  }
  return { size, rows };
};

/** A line's words with their start and end times: the words' own when they match the text, else spread evenly over the line. */
const timedWords = (line: LyricLine, tokens: string[]): { start: number; end: number }[] => {
  const n = tokens.length;
  const end = Math.max(line.end, line.start + 0.4);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - line.start) / n;
  let at = line.start;
  return tokens.map((_, i) => {
    const start = Math.max(at, usable ? own[i].start : line.start + i * step);
    const stop = Math.max(start, usable ? own[i].end : line.start + (i + 1) * step);
    at = start;
    return { start, end: stop };
  });
};

/**
 * A unit for each word of a line (or one for the whole line), each shown from its time until the next one's (a hard
 * cut with a short glitch), the last until its line is sung and then by the way out. A line cuts off the line before
 * it. A line with no text is left out; word times are not needed (a line with none gets its words spread over it).
 * An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const lineFrom = (l: LyricLine) => Math.max(0, l.start - o.lead);
  const units: Unit[] = [];
  let colourCount = 0;

  shown.forEach((line, li) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const tokens = raw.map(w => (o.caps ? w.toLocaleUpperCase() : w));
    const heroes = heroWords(line);
    const cutoff = shown[li + 1] ? lineFrom(shown[li + 1]) : Infinity;
    const times = timedWords(line, raw);
    // what shows at once: its text, when it starts and ends being sung
    const parts =
      o.show === 'word'
        ? tokens.map((t, i) => ({ texts: [t], start: times[i].start, end: times[i].end, hero: heroes.has(raw[i].toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')) }))
        : [{ texts: tokens, start: times[0].start, end: times[times.length - 1].end, hero: tokens.some((_, i) => heroes.has(raw[i].toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''))) }];
    // one size for the line, so words of a line do not change size from one to the next
    const { size, rows } = o.show === 'word' ? fit(tokens, box, o, measure, false) : fit(tokens, box, o, measure, true);
    const lastEnd = Math.max(line.end, parts[parts.length - 1].end);

    parts.forEach((part, k) => {
      const from = k === 0 ? lineFrom(line) : Math.max(0, part.start - o.lead);
      if (from >= cutoff) return;
      const next = parts[k + 1];
      const nextFrom = next ? Math.max(0, next.start - o.lead) : Infinity;
      const amp = part.hero ? o.hero : 1;
      const enterWanted = o.enter.time * (1 + 0.5 * (amp - 1));
      let exitFrom: number;
      let exit: ExitKind = o.exit.glitch;
      let to: number;
      if (next && nextFrom - Math.max(part.end, from + enterWanted + MIN_CLEAN) <= BIG_GAP) {
        // the next word comes soon: it cuts this one
        to = nextFrom;
        exitFrom = to;
        exit = 'cut';
      } else {
        exitFrom = Math.max(next ? part.end + 0.1 : lastEnd, from + enterWanted + MIN_CLEAN);
        to = o.exit.glitch === 'cut' ? exitFrom : exitFrom + o.exit.time;
      }
      to = Math.min(to, cutoff, songEnd, nextFrom);
      if (to - from < 2 / fps) return;
      if (exitFrom >= to) {
        exitFrom = to;
        exit = 'cut';
      }
      const enterTime = Math.min(enterWanted, 0.4 * (to - from));
      // the text of this unit, in rows, centred in the box (a block stretched scales about its own middle)
      const rowTexts = o.show === 'word' ? part.texts : rows;
      const rowW = rowTexts.map(r => measure(r, size));
      const bw = Math.max(...rowW);
      const bh = (rowTexts.length - 1) * size * PITCH + size;
      const block = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
      const unitRows: Row[] = rowTexts.map((text, r) => ({ text, x: (bw - rowW[r]) / 2, y: r * size * PITCH, w: rowW[r] }));
      const id = `${line.id}:${o.show === 'word' ? k : 'line'}`;
      units.push({
        id,
        lineId: line.id,
        rows: unitRows,
        size,
        block,
        stretch: o.stretch,
        hero: part.hero,
        colourIx: o.tint === 'cycle' ? colourCount++ % o.palette.length : -1,
        from,
        to,
        spec: { seed: hash(`${o.seed}|${id}`), size, w: bw, h: bh, from, to, enter: o.enter.glitch as GlitchKind, enterTime, exit, exitFrom, exitTime: o.exit.time, amp, jitter: o.jitter, rgb: o.rgb, fps },
      });
    });
  });
  return { units, options: o };
};

/** What shows at song time t: each unit with its glitch at that moment. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; frame: Frame }[] =>
  p.units.filter(u => t >= u.from && t < u.to).map(unit => ({ unit, frame: frameAt(unit.spec, t) }));

/**
 * What the style draws at song time t, in frame pixels: one box a row of what shows, the upright box its text is laid
 * out in with the block's scale of that moment (the squash of a word coming in or going out, and the stretch) applied,
 * before the slices, the colour copies and the flecks that are drawn around it; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, frame }) => {
    const { block, size, stretch } = unit;
    const mx = block.x + block.w / 2;
    const my = block.y + block.h / 2;
    const sy = frame.sy * stretch;
    return unit.rows.map(r => {
      const x = block.x + r.x;
      const y = block.y + r.y;
      return { x: mx + (x - mx) * frame.sx, y: my + (y - my) * sy, w: r.w * frame.sx, h: size * sy, text: r.text };
    });
  });
