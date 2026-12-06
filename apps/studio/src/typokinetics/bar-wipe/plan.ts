// bar-wipe's plan: which line shows when, where its rows sit, and when its bar wipes it on and off. Worked out once
// from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx draws `liveAt(plan, t)`.
// The geometry of a wipe at a moment is wipe.ts.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, BAR_KINDS, DEFAULTS, EMPHASES, type BarKind, type Options } from './options.ts';
import { wipeAt, type Wipe, type WipeSpec } from './wipe.ts';

/** A word of a row, and whether it takes the bar's colour. */
export type Part = { text: string; hero: boolean };
/** A row of a line: its text, its words, and where it sits in its block (px from the block's top left). */
export type Row = { text: string; parts: Part[]; x: number; y: number; w: number };
/** A line as it is shown: its rows, and the times of its wipe on, its stand and its wipe off. */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  size: number;
  block: { x: number; y: number; w: number; h: number };
  from: number;
  to: number;
  spec: WipeSpec;
};
export type StylePlan = { units: Unit[]; options: Options };

/** Rows sit this many times the size apart. */
const PITCH = 1.08;
/** The room around the block that the bars cross, as a share of the size. */
const PAD = 0.2;
/** A bar's thickness for each kind, as a share of the size. */
const BAR = { slats: 0.4, diagonal: 0.5, frame: 0.5, single: 0.08 } as const;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 24, 400, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    tracking: within(o.tracking, -0.1, 1, DEFAULTS.tracking),
    align: inList(ALIGNS, o.align, DEFAULTS.align),
    bars: inList(BAR_KINDS, o.bars, DEFAULTS.bars),
    slats: Math.round(within(o.slats, 1, 24, DEFAULTS.slats)),
    slant: within(o.slant, -60, 60, DEFAULTS.slant),
    barSize: within(o.barSize, 0.3, 6, DEFAULTS.barSize),
    emphasis: inList(EMPHASES, o.emphasis, DEFAULTS.emphasis),
    speed: within(o.speed, 0.4, 3, DEFAULTS.speed),
    overlap: within(o.overlap, 0, 1, DEFAULTS.overlap),
    hold: within(o.hold, 0, 3, DEFAULTS.hold),
    lead: within(o.lead, 0, 0.5, DEFAULTS.lead),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].split(/\s+/)) if (w) out.add(norm(w));
  return out;
};

/** The words (by index) in rows no wider than `width`, each row as full as it can be. */
const wrap = (words: string[], width: number, size: number, measure: Measure): number[][] => {
  const rows: number[][] = [];
  words.forEach((word, i) => {
    const last = rows[rows.length - 1];
    if (last && measure(`${last.map(k => words[k]).join(' ')} ${word}`, size) <= width) last.push(i);
    else rows.push([i]);
  });
  return rows;
};

/** The size at which the words fit the box, wrapped to rows, and the rows they make. */
const fit = (words: string[], full: { width: number; height: number }, o: Options, measure: Measure, edge: number) => {
  // a frame's slab grows past the text by its thickness: the type is made smaller to leave room for it inside the region
  const room = (sz: number) => (o.bars === 'frame' ? 2 * Math.max(0, (PAD + 1.75 * BAR.frame * o.barSize) * sz + 2 - edge) : 0);
  let box = full;
  let size = Math.min(o.size, full.height);
  const setBox = () => (box = { width: Math.max(1, full.width - room(size)), height: Math.max(1, full.height - room(size)) });
  setBox();
  let rows = wrap(words, box.width, size, measure);
  const width = (r: number[], sz: number) => measure(r.map(k => words[k]).join(' '), sz);
  const tooBig = () => Math.max(...rows.map(r => width(r, size))) > box.width || (rows.length - 1) * size * PITCH + size > box.height;
  while (tooBig() && size > 4) {
    size *= 0.92;
    setBox();
    rows = wrap(words, box.width, size, measure);
  }
  return { size, rows, width, inset: room(size) / 2 };
};

/**
 * A unit for each line with text, shown from its start. Its bar wipes it on in a few frames, it stands whole for as
 * long as it is sung (and never less than long enough to read), and its bar wipes it off as the next line's wipes on.
 * A line with no text is left out. Word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const enterWanted = clamp(0.5 / o.speed, 3 / fps, 0.95);
  const exitWanted = clamp(0.4 / o.speed, 3 / fps, 0.75);
  const units: Unit[] = [];

  shown.forEach((line, li) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const words = raw.map(w => (o.caps ? w.toLocaleUpperCase() : w));
    const heroes = heroWords(line);
    const isHero = (i: number) => (o.emphasis === 'hero' ? heroes.has(norm(raw[i])) : o.emphasis === 'last' ? raw.length > 1 && i === raw.length - 1 : false);
    const { size, rows: idx, width, inset } = fit(words, box, o, measure, edge);
    const rowW = idx.map(r => width(r, size));
    const bw = Math.max(...rowW);
    const bh = (idx.length - 1) * size * PITCH + size;
    const bx = o.align === 'left' ? box.x + inset : box.x + (box.width - bw) / 2;
    const by = box.y + (box.height - bh) / 2;
    const rows: Row[] = idx.map((r, i) => ({
      text: r.map(k => words[k]).join(' '),
      parts: r.map(k => ({ text: words[k], hero: isHero(k) })),
      x: o.align === 'left' ? 0 : (bw - rowW[i]) / 2,
      y: i * size * PITCH,
      w: rowW[i],
    }));

    // the wipe starts a little before the line is sung, so the words are whole as it begins
    const early = o.lead + Math.min(0.25, 0.4 * enterWanted);
    const from = Math.max(0, line.start - early);
    const next = shown[li + 1];
    const nextFrom = next ? Math.max(0, next.start - early) : Infinity;
    // when the next line comes soon (a chant) the wipes are quicker, so there is still time to read
    const room = nextFrom - from;
    const enterT = Math.max(3 / fps, Math.min(enterWanted, 0.2 * room));
    const exitT = Math.max(3 / fps, Math.min(exitWanted, 0.16 * room));
    const enterEnd = from + enterT;
    // standing whole: at least the time to read it, and about a second for a short line unless the next line comes
    const read = 0.3 + 0.12 * raw.length;
    const stand = Math.max(1, read) + o.hold;
    const ideal = Math.max(line.end, enterEnd + stand);
    // the next line arrives as this one wipes off, a share of the wipe (`overlap`) running together
    const forced = nextFrom - exitT * (1 - o.overlap);
    // only the next line's arrival may cut the stand short (the wipe off still waits for the wipe on to end)
    let exitFrom = Math.min(ideal, Math.max(forced, enterEnd + 2 / fps));
    let to = Math.min(exitFrom + exitT, songEnd);
    if (to - from < 2 / fps) return;
    exitFrom = Math.min(exitFrom, to);
    const spec: WipeSpec = {
      kind: o.bars as BarKind,
      x0: bx - size * PAD,
      y0: by - size * PAD,
      x1: bx + bw + size * PAD,
      y1: by + bh + size * PAD,
      size,
      th: Math.max(2, BAR[o.bars] * size * o.barSize),
      count: o.slats,
      lean: Math.tan((o.slant * Math.PI) / 180),
      rows: rows.map(r => ({ x: bx + r.x, y: by + r.y, w: r.w })),
      from,
      enterEnd: Math.min(enterEnd, to),
      exitFrom,
      to,
    };
    units.push({ id: line.id, lineId: line.id, rows, size, block: { x: bx, y: by, w: bw, h: bh }, from, to, spec });
  });
  return { units, options: o };
};

/** What shows at song time t: each unit with the state of its wipe. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; wipe: Wipe }[] =>
  p.units.filter(u => t >= u.from && t < u.to).map(unit => ({ unit, wipe: wipeAt(unit.spec, t) }));

/**
 * What the style draws at song time t, in frame pixels: one box a row of text that shows, the upright box the row is
 * laid out in. A row sliding out of a single bar is boxed to the part above the bar. The bars are not text, so they have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, wipe }) => {
    if (!wipe.shown) return [];
    return unit.rows.flatMap((r, i) => {
      const x = unit.block.x + r.x;
      const y = unit.block.y + r.y;
      const rw = wipe.rows?.[i];
      if (!rw) return [{ x, y, w: r.w, h: unit.size, text: r.text }];
      const dy = Math.max(0, rw.dy);
      return rw.hidden || unit.size - dy < 1 ? [] : [{ x, y: y + dy, w: r.w, h: unit.size - dy, text: r.text }];
    });
  });
