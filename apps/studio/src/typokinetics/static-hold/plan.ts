// static-hold's plan: which line shows where and when, worked out once from the lines. Pure, with no JSX, so it is
// tested in node with a stand-in measure; index.tsx draws it for the current frame. What the noise on the letters
// looks like at a moment is glitch.ts.
//
// A line is one centred block of rows (the same through its screen). It arrives whole on a hard cut, stays whole and
// still for as long as it is sung and a little longer, and leaves on a hard cut (the next line's arrival, or its own
// end). Only the noise moves.
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import { frameAt, type Spec } from './glitch.ts';
import { DEFAULTS, GLITCHES, type Glitch, type Options } from './options.ts';

/** One row of the block, placed in the block (px from its top left). */
export type Row = { text: string; x: number; y: number; w: number };
/** A line as it is drawn: its block (frame px), its rows, and when it shows. */
export type Unit = { id: string; rows: Row[]; size: number; block: { x: number; y: number; w: number; h: number }; from: number; to: number; spec: Spec };
export type StylePlan = { units: Unit[]; o: Options };

/** Rows sit this many times the size apart. */
const PITCH = 1.08;
/** A burst pulses the block up to this much bigger, so a line that bursts is fitted this much smaller than the region. */
const HEADROOM = 1.1;
/** Seconds a line of `n` words stays whole once it has arrived, so it can be read. */
const readTime = (n: number) => 0.3 + 0.12 * n;
/** A short line (this many words or fewer) stays whole for at least this long when no next line forces it off. */
const SHORT_WORDS = 6;
const SHORT_DWELL = 1;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(v: string, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v) ? (v as T) : d);

/** The options as plan and the scene use them: wrong kinds give the defaults, a choice that is not one gives the default's, numbers stay in range. */
export const resolve = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: clamp(o.size, 4, 400),
    weight: clamp(o.weight, 100, 900),
    tracking: clamp(o.tracking, -0.1, 1),
    case: pick(o.case, ['upper', 'as written'], 'upper'),
    rows: Math.max(0, Math.min(8, Math.round(o.rows))),
    glitch: pick(o.glitch, GLITCHES, DEFAULTS.glitch as Glitch),
    intensity: clamp(o.intensity, 0, 3),
    ends: pick(o.ends, ['right', 'both'], 'right'),
    burst: { ...o.burst, every: clamp(Math.round(o.burst.every), 1, 16), length: clamp(o.burst.length, 0.05, 1), strength: clamp(o.burst.strength, 0, 3) },
    hold: clamp(o.hold, 0, 2),
  };
};

/** The words' size in this region: `size` is for a region 960 wide and 1080 tall, and the type scales with the region. */
export const baseSizeOf = (region: Region, o: Options): number => Math.max(8, o.size * Math.min(region.width / 960, region.height / 1080));

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(baseSizeOf(region, o) * 0.5, region.width / 4, region.height / 4);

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

/** The words cut into `k` rows in order, the widest row as narrow as it can be (so a stack's rows are about as wide as each other). */
const stack = (words: string[], k: number, size: number, measure: Measure): string[] => {
  const n = words.length;
  k = Math.max(1, Math.min(k, n));
  const w = (i: number, j: number) => measure(words.slice(i, j).join(' '), size);
  // best[r][j]: the narrowest widest row for the first j words in r rows
  const best = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let j = r; j <= n; j++)
      for (let i = r - 1; i < j; i++) {
        const v = Math.max(best[r - 1][i], w(i, j));
        if (v < best[r][j]) {
          best[r][j] = v;
          cut[r][j] = i;
        }
      }
  const rows: string[] = [];
  for (let r = k, j = n; r >= 1; r--) {
    const i = cut[r][j];
    rows.unshift(words.slice(i, j).join(' '));
    j = i;
  }
  return rows;
};

/** The times at which this line's bursts start: on the song's beats when it has them, else on a seeded steady rhythm. */
const burstTimes = (from: number, to: number, seed: number, o: Options, beats: number[]): number[] => {
  if (!o.burst.on) return [];
  const last = to - 0.05;
  if (beats.length >= 2) return beats.map((t, i) => ({ t, i })).filter(({ t, i }) => i % o.burst.every === 0 && t >= from && t < last).map(({ t }) => t);
  // no beats: one every `every` half-seconds, begun a little way in
  const period = 0.5 * o.burst.every;
  const out: number[] = [];
  for (let t = from + period * (0.3 + 0.4 * ((seed % 1000) / 1000)); t < last; t += period) out.push(t);
  return out;
};

/**
 * One block a line: its words cut into rows (wrapped to the region, or `rows` of them in a stack), centred in the
 * region less its edge, smaller until it fits. The line shows from its start (whole from its first frame) until it
 * has been sung and `hold` more seconds have passed, and not before its reading time (about a second for a short
 * line); the next line's start cuts it off, and so does the song's last frame. A line with no text is left out; word
 * times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const base = baseSizeOf(region, o);
  const edge = edgeOf(region, o);
  const head = o.burst.on ? HEADROOM : 1;
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, (region.width - 2 * edge) / head), h: Math.max(1, (region.height - 2 * edge) / head) };
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite);
  const shown = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const units: Unit[] = [];

  shown.forEach((line, i) => {
    const words = line.text
      .split(/\s+/)
      .filter(Boolean)
      .map(w => (o.case === 'upper' ? w.toLocaleUpperCase() : w));
    const from = Math.max(0, line.start);
    const next = shown[i + 1];
    const cap = Math.min(next ? next.start : Infinity, songEnd);
    const end = Math.max(line.end, line.start);
    const sung = end + o.hold;
    const dwell = Math.max(readTime(words.length), words.length <= SHORT_WORDS ? SHORT_DWELL : 0);
    const to = Math.min(cap, Math.min(Math.max(sung, from + dwell), Math.max(end + 2, from + 1)));
    if (to - from < 1 / fps) return;

    // smaller until the rows fit the box, wrapped (or stacked) again at each size
    let size = base;
    const rowsOf = (sz: number) => (o.rows > 0 ? stack(words, o.rows, sz, measure) : wrap(words, box.w, sz, measure));
    let rows = rowsOf(size);
    const widest = () => Math.max(...rows.map(r => measure(r, size)));
    const tall = () => (rows.length - 1) * size * PITCH + size;
    while ((widest() > box.w || tall() > box.h) && size > 4) {
      size *= 0.92;
      rows = rowsOf(size);
    }
    size *= Math.min(1, box.w / Math.max(widest(), 1e-6), box.h / Math.max(tall(), 1e-6));
    const widths = rows.map(r => measure(r, size));
    const bw = Math.max(...widths);
    const bh = tall();
    const unitRows: Row[] = rows.map((text, r) => ({ text, x: (bw - widths[r]) / 2, y: r * size * PITCH, w: widths[r] }));
    const seed = hash(`${o.seed}|${line.id}|${line.text}`);
    units.push({
      id: line.id,
      rows: unitRows,
      size,
      block: { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh },
      from,
      to,
      spec: {
        seed,
        size,
        w: bw,
        h: bh,
        rows: unitRows.map(r => ({ x: r.x, y: r.y, w: r.w })),
        fps,
        glitch: o.glitch as Glitch,
        intensity: o.intensity,
        ends: o.ends as 'right' | 'both',
        bursts: burstTimes(from, to, seed, o, beats),
        burstLen: o.burst.length,
        burstStrength: o.burst.strength,
      },
    });
  });
  return { units, o };
};

/** The lines that show at song time t. */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

/**
 * What the style draws at song time t, in frame pixels: one box a row of a line that shows, the upright box its text is
 * laid out in with a burst's pulse and nudge applied, before any copy, fringe or ghost beside it; [] when nothing shows.
 * The conformance tests read this.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  unitsAt(p, t).flatMap(u => {
    const { scale, jolt } = frameAt(u.spec, t);
    const mx = u.block.x + u.block.w / 2;
    const my = u.block.y + u.block.h / 2;
    return u.rows.map(r => {
      const x = u.block.x + r.x;
      const y = u.block.y + r.y;
      return { x: mx + (x - mx) * scale + jolt.dx, y: my + (y - my) * scale + jolt.dy, w: r.w * scale, h: u.size * scale, text: r.text };
    });
  });
