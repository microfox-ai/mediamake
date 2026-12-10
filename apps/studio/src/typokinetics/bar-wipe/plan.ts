// bar-wipe's plan: which line shows when, where its rows sit, and when its bar wipes it on and off. Worked out once
// from the lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx draws `liveAt(plan, t)`.
// The geometry of a wipe at a moment is wipe.ts.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, BAR_KINDS, DEFAULTS, EMPHASES, type BarKind, type Options } from './options.ts';
import { wipeAt, type Rect, type Wipe, type WipeSpec } from './wipe.ts';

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
  // a frame's slab grows past the text: the type is made a little smaller to leave room for it inside the region, never
  // by more than a quarter of the box (a thinner slab takes the rest)
  const room = (sz: number) => (o.bars === 'frame' ? Math.min(2 * Math.max(0, (PAD + 1.75 * BAR.frame * o.barSize) * sz + 2 - edge), 0.25 * Math.min(full.width, full.height)) : 0);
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

const hexOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
/** The bar's colour: the option, else the video's accent, else its hero colour when that can be told from the words (by value), else the look's own gold. */
export const barColourOf = (o: Pick<Options, 'bar'>, colours?: { word: string; hero: string; accent?: string }): string => {
  if (o.bar) return o.bar;
  if (colours?.accent) return colours.accent;
  const a = colours?.hero ? hexOf(colours.hero) : null;
  const b = colours?.word ? hexOf(colours.word) : [255, 255, 255];
  const far = !!a && (!b || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 90);
  return far ? colours!.hero : '#ffc400';
};

type Laid = {
  line: LyricLine;
  raw: string[];
  size: number;
  rows: Row[];
  block: { x: number; y: number; w: number; h: number };
  rect: Rect;
  from: number;
  read: number;
};

/**
 * A unit for each line with text, shown from its start. Its bars wipe it on, it stands whole for as long as it is sung
 * (and never less than long enough to read when the next line allows), and bars wipe it off. With slats or a slanted bar
 * a line that is followed straight by another is taken off by the same pass of bars that puts the next one on: ahead of
 * the bars the old line still stands, behind them the new one does. A line with no text is left out. Word times are
 * not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const enterWanted = clamp(0.5 / o.speed, 3 / fps, 0.95);
  const exitWanted = clamp(0.4 / o.speed, 3 / fps, 0.75);
  const shared = o.bars === 'slats' || o.bars === 'diagonal';
  // the wipe starts a little before the line is sung, so the words are whole as it begins
  const early = o.lead + Math.min(0.25, 0.4 * enterWanted);

  const laid: Laid[] = shown.map(line => {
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
    const rect = { x0: bx - size * PAD, y0: by - size * PAD, x1: bx + bw + size * PAD, y1: by + bh + size * PAD };
    return { line, raw, size, rows, block: { x: bx, y: by, w: bw, h: bh }, rect, from: Math.max(0, line.start - early), read: 0.3 + 0.12 * raw.length };
  });

  // how long the wipe on of each line takes: as long as it can without eating the time to read it (or most of the time
  // before the next line), never under a quarter of a second when the lines allow it
  const enterOf = laid.map((l, k) => {
    const g = laid[k + 1] ? laid[k + 1].from - l.from : Infinity;
    const t = Math.min(enterWanted, 0.4 * g, Math.max(0, g - l.read));
    return Math.max(3 / fps, t, Math.min(0.25, 0.5 * g));
  });
  const units: Unit[] = [];
  const linkedTo: boolean[] = [];
  laid.forEach((l, k) => {
    const next = laid[k + 1];
    const enterT = enterOf[k];
    const enterEnd = l.from + enterT;
    const ideal = Math.max(l.line.end, enterEnd + Math.max(1, l.read) + o.hold);
    // one pass of bars takes this line off and puts the next on, when the next comes while this one is still wanted
    linkedTo[k] = shared && !!next && next.from <= ideal + 0.25;
    let exitFrom: number;
    let to: number;
    if (linkedTo[k]) {
      exitFrom = Math.max(next!.from, Math.min(enterEnd, next!.from));
      to = next!.from + enterOf[k + 1];
    } else {
      const exitT = Math.max(3 / fps, Math.min(exitWanted, next ? 0.3 * (next.from - l.from) : Infinity));
      // only the next line's arrival may cut the stand short (the wipe off still waits for the wipe on to end)
      const forced = next ? next.from - exitT * (1 - o.overlap) : Infinity;
      exitFrom = Math.min(ideal, Math.max(forced, enterEnd + 2 / fps));
      to = exitFrom + exitT;
    }
    to = Math.min(to, songEnd);
    if (to - l.from < 2 / fps) return;
    exitFrom = Math.min(exitFrom, to);
    const prevLinked = k > 0 && linkedTo[k - 1];
    const union = (a: Rect, b: Rect): Rect => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
    const rin = prevLinked ? union(laid[k - 1].rect, l.rect) : l.rect;
    const rout = linkedTo[k] ? union(l.rect, next!.rect) : l.rect;
    // a frame's slab is thinned where the type has no room for it
    let th = Math.max(2, BAR[o.bars] * l.size * o.barSize);
    if (o.bars === 'frame') {
      const avail = Math.min(l.block.x - region.x, region.x + region.width - (l.block.x + l.block.w), l.block.y - region.y, region.y + region.height - (l.block.y + l.block.h));
      th = Math.max(2, Math.min(th, (avail - 2 - PAD * l.size) / 1.75));
    }
    const spec: WipeSpec = {
      kind: o.bars as BarKind,
      ...l.rect,
      rin,
      rout,
      band: clamp(0.4 * Math.sqrt(o.barSize), 0.2, 1),
      gain: 1.6 * Math.sqrt(o.barSize),
      size: l.size,
      th,
      count: o.slats,
      lean: Math.tan((o.slant * Math.PI) / 180),
      rows: l.rows.map(r => ({ x: l.block.x + r.x, y: l.block.y + r.y, w: r.w })),
      from: l.from,
      enterEnd: Math.min(enterEnd, to),
      exitFrom,
      to,
    };
    units.push({ id: l.line.id, lineId: l.line.id, rows: l.rows, size: l.size, block: l.block, from: l.from, to, spec });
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
