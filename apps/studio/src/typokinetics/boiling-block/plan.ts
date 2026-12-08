// boiling-block's plan: which line shows where and when, and how its drawing boils at each frame. Pure, with no JSX,
// so it is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, DEFAULTS, ENTERS, EXITS, LAYOUTS, TEXTURES, TEXTURE_FONTS, type Options, type Texture } from './options.ts';

/** One row of a line, placed in frame pixels: its top-left corner, its width and its own size. */
export type Row = { text: string; x: number; y: number; w: number; size: number };
/**
 * A line as it is drawn. It is whole from `from` (a hard cut in) to `to` (a hard cut out). Until `scrambleTo` it is a
 * scrambled drawing; from `scribbleFrom` it is scribbled over until `to`.
 */
export type Screen = {
  id: string;
  seed: number;
  rows: Row[];
  /** The block round all the rows. */
  block: { x: number; y: number; w: number; h: number };
  /** The largest row size: the boil's moves are a share of it. */
  size: number;
  from: number;
  to: number;
  scrambleTo: number;
  scribbleFrom: number;
};
export type StylePlan = {
  screens: Screen[];
  fps: number;
  /** Frames a drawing is held. */
  rate: number;
  strength: number;
  skew: number;
  texture: Texture;
  /** The font family to draw with (the texture's own when the option is 'auto'). */
  font: string;
  align: 'centre' | 'left';
};

/** Rows sit this many times their size apart. */
const PITCH = 1.04;
/** The most a short row of a fitted stack is enlarged to match the widest. */
const FIT_MOST = 1.6;
/** Drawings a scrambled entrance lasts. */
const SCRAMBLE_DRAWINGS = 2;
/** Seconds a scribbled exit lasts. */
const SCRIBBLE = 0.3;
/** The time a line is given before the next takes its place, when lines come faster than that. */
const LEAST = 0.4;
/** A line is never cut in later than this after it starts to be sung, however fast the lines come: LEAST gives way. */
export const LATE = 0.2;
/** The most seconds a line stays after it is sung because of its length (a `hold` longer than this still wins). */
const TAIL = 2;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const oneOf = <T extends string>(value: string, list: readonly T[], fallback: T): T => ((list as readonly string[]).includes(value) ? (value as T) : fallback);

/** Options as the plan trusts them: a value of the wrong kind, an unknown choice or one out of range gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  if (!(o.size >= 20 && o.size <= 400)) o.size = DEFAULTS.size;
  if (!(o.hold >= 0 && o.hold <= 30)) o.hold = DEFAULTS.hold;
  o.layout = oneOf(o.layout, LAYOUTS, 'fill');
  o.align = oneOf(o.align, ALIGNS, 'centre');
  o.texture = oneOf(o.texture, TEXTURES, 'marker');
  o.enter = oneOf(o.enter, ENTERS, 'scramble');
  o.exit = oneOf(o.exit, EXITS, 'cut');
  if (!o.font.trim()) o.font = 'auto';
  o.boil = {
    rate: o.boil.rate >= 1 && o.boil.rate <= 24 ? Math.round(o.boil.rate) : DEFAULTS.boil.rate,
    strength: o.boil.strength >= 0 && o.boil.strength <= 5 ? o.boil.strength : DEFAULTS.boil.strength,
    skew: o.boil.skew >= 0 && o.boil.skew <= 8 ? o.boil.skew : DEFAULTS.boil.skew,
  };
  return o;
};

/** The font family a texture draws with: the option's, or the texture's own when it is 'auto'. */
export const fontOf = (o: Options): string => (o.font === 'auto' ? TEXTURE_FONTS[o.texture as Texture] ?? TEXTURE_FONTS.marker : o.font);

/** How much a region scales the type: 1 for a region 960 × 540 or larger. */
const scaleOf = (region: Region) => Math.min(1, region.width / 960, region.height / 540);

/** The largest size a line may be drawn at in this region. */
export const capOf = (region: Region, o: Options) => o.size * scaleOf(region) * (o.layout === 'line' ? 0.38 : 1);

/** The room kept free inside each edge of the region, where RegionClip fades and where the boil may wander. */
export const edgeOf = (region: Region, o: Options): number => Math.min(capOf(region, o) * 0.25, region.width / 10, region.height / 10);

/** Seconds a line of n words needs to be read once it is whole: about 1 s for a word or two, 0.3 s + 0.12 s a word for more. */
export const dwellOf = (words: number) => (words <= 2 ? 1 : 0.3 + 0.12 * words);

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

/**
 * A line's rows in the box: the largest size (up to `cap`) at which its words, wrapped, fit the box, so a short line is
 * one big row and a long one stacks into rows that fill it. With `fit`, every row of a stack is enlarged to the widest
 * row's width (at most FIT_MOST times), and the stack made smaller again if it grew too tall.
 */
export const layout = (text: string, box: { x: number; y: number; width: number; height: number }, cap: number, o: Options, measure: Measure): Row[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const width = o.layout === 'line' ? box.width * 0.85 : box.width;
  const fits = (s: number) => {
    const rows = wrap(words, width, s, measure);
    return rows.length * s * PITCH <= box.height && rows.every(r => measure(r, s) <= width);
  };
  let size = cap;
  // the line layout keeps one row while it can stay at half its size or more
  const one = Math.min(cap, width / Math.max(1e-6, measure(words.join(' '), 1)), box.height / PITCH);
  if (o.layout === 'line' && one >= cap * 0.5) size = one;
  else if (!fits(size)) {
    let lo = 0.5;
    let hi = cap;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    size = lo;
  }
  const texts = wrap(words, width, size, measure);
  let sizes = texts.map(() => size);
  if (o.fit && o.layout === 'fill' && texts.length > 1) {
    const widest = Math.max(...texts.map(r => measure(r, size)));
    sizes = texts.map(r => size * Math.min(FIT_MOST, widest / Math.max(1e-6, measure(r, size))));
  }
  // smaller together until the rows fit the box (a single word too wide for the box, or a fitted stack too tall)
  const tall = sizes.reduce((a, s) => a + s * PITCH, 0);
  const wide = Math.max(...texts.map((r, i) => measure(r, sizes[i])));
  const k = Math.min(1, box.height / Math.max(1e-6, tall), width / Math.max(1e-6, wide));
  sizes = sizes.map(s => s * k);
  const total = sizes.reduce((a, s) => a + s * PITCH, 0);
  let y = box.y + (box.height - total) / 2;
  return texts.map((t, i) => {
    const s = sizes[i];
    const w = measure(t, s);
    const x = o.align === 'left' && o.layout === 'fill' ? box.x : box.x + (box.width - w) / 2;
    const row = { text: t, x, y: y + (s * (PITCH - 1)) / 2, w, size: s };
    y += s * PITCH;
    return row;
  });
};

/**
 * A screen a line. A line is whole from its start, or up to LATE after it so the line before has its LEAST (lines that
 * come faster than that each show for less: lateness never adds up over a run), and stays until it has been read: its
 * dwell after its scrambled entrance, and `hold` after it is sung, but no more than
 * TAIL seconds after it is sung for its length alone. A scribbled exit comes after that. The next line's start cuts it
 * (a hard cut), and so does the song's end. A line with no text is left out; word times are not needed.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = trusted(options);
  const rate = o.boil.rate;
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cap = capOf(region, o);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const froms: number[] = [];
  shown.forEach((line, i) => froms.push(Math.max(0, line.start, i ? Math.min(froms[i - 1] + LEAST, line.start + LATE) : 0)));
  const screens = shown.map((line: LyricLine, i): Screen => {
    const text = o.allCaps ? line.text.toUpperCase() : line.text;
    const rows = layout(text.trim(), box, cap, o, measure);
    const from = froms[i];
    const words = line.text.split(/\s+/).filter(Boolean).length;
    const scramble = o.enter === 'scramble' ? (SCRAMBLE_DRAWINGS * rate) / fps : 0;
    const readFrom = from + scramble;
    const end = Math.max(line.end, from);
    const held = Math.max(end + o.hold, Math.min(readFrom + dwellOf(words), end + TAIL));
    const natural = held + (o.exit === 'scribble' ? SCRIBBLE : 0);
    const nextFrom = i + 1 < shown.length ? froms[i + 1] : Infinity;
    const to = Math.min(nextFrom, natural, songEnd);
    const left = Math.min(...rows.map(r => r.x));
    const top = rows[0].y;
    const last = rows[rows.length - 1];
    return {
      id: line.id,
      seed: hash(`${line.id}|${line.text}`) % 997,
      rows,
      block: { x: left, y: top, w: Math.max(...rows.map(r => r.x + r.w)) - left, h: last.y + last.size - top },
      size: Math.max(...rows.map(r => r.size)),
      from,
      to,
      // the scramble takes at most a quarter of a short screen
      scrambleTo: from + Math.min(scramble, (to - from) / 4),
      scribbleFrom: o.exit === 'scribble' && nextFrom > held ? held : Infinity,
    };
  });
  return { screens: screens.filter(s => s.to > s.from), fps, rate, strength: o.boil.strength, skew: o.boil.skew, texture: o.texture as Texture, font: fontOf(o), align: o.align as 'centre' | 'left' };
};

/** The screens that show at song time t: all of a screen, from its first frame to its last. */
export const screensAt = (p: StylePlan, t: number): Screen[] => p.screens.filter(s => t >= s.from && t < s.to);

/**
 * The drawing of a screen at song time t: which drawing it is (`step`, the same for `rate` frames, then the next),
 * how far its letters and outlines move (`move`: the boil's strength while it holds, much more while it is scrambled or
 * scribbled over), how much the block skews, and whether a second, offset copy is drawn over it (the scramble).
 */
export type Drawing = { step: number; move: number; skew: number; phase: 'scramble' | 'boil' | 'scribble'; scribble: number };
export const drawingAt = (p: StylePlan, s: Screen, t: number): Drawing => {
  const frame = Math.floor((t - s.from) * p.fps + 1e-6);
  const step = Math.floor(frame / p.rate);
  if (t < s.scrambleTo) return { step, move: 6 + p.strength, skew: 3 + p.skew, phase: 'scramble', scribble: 0 };
  if (t >= s.scribbleFrom) {
    const k = clamp((t - s.scribbleFrom) / SCRIBBLE);
    return { step, move: p.strength + 8 * k, skew: p.skew + 3 * k, phase: 'scribble', scribble: k };
  }
  return { step, move: p.strength, skew: p.skew, phase: 'boil', scribble: 0 };
};

/** A letter's (or a word's) small move in one drawing: offsets as a share of the size, turn and skew in degrees. */
export type Jitter = { dx: number; dy: number; rot: number; skew: number };
/** How far a letter moves at `move` 1: a share of the size, and degrees. Cut paper letters turn more. */
const LETTER = { shift: 0.016, rot: 2.2, skew: 3 };
export const jitterOf = (seed: number, step: number, index: number, move: number, texture: Texture): Jitter => {
  const r = rng(hash(`${seed}|${step}|${index}`));
  const turn = texture === 'cut paper' ? 2.2 : 1;
  const u = () => r() * 2 - 1;
  return { dx: u() * LETTER.shift * move, dy: u() * LETTER.shift * move, rot: u() * LETTER.rot * turn * move, skew: u() * LETTER.skew * move };
};

/** The whole block's skew and tilt in one drawing, in degrees, and its small shift as a share of the size. */
export const blockOf = (seed: number, step: number, d: Drawing): Jitter => {
  const r = rng(hash(`${seed}|${step}|block`));
  const u = () => r() * 2 - 1;
  return { dx: u() * 0.006 * d.move, dy: u() * 0.006 * d.move, rot: u() * 0.5 * d.skew, skew: u() * 1.6 * d.skew };
};

/** The pieces a row is drawn in: a Latin word letter by letter (each letter boils on its own), other scripts word by word so their letters stay joined. */
export const piecesOf = (text: string): string[] =>
  text.split(/(\s+)/).flatMap(part => (!part ? [] : /^[\p{Script=Latin}\p{N}\p{P}\p{S}]+$/u.test(part) ? [...part] : [part]));

/**
 * What the style draws at song time t, in frame pixels: one box a row of the line that shows, at its resting place
 * (the boil's jitter is a few pixels of decoration and is not counted); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => screensAt(p, t).flatMap(s => s.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.size, text: r.text })));
