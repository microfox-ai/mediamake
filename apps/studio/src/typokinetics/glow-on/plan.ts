// glow-on's plan: which piece of a line shows where and when, and what stage of its light it is in, worked out once
// from the lines. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it.
//
// A line is cut into pieces of one to three words. A piece shows in dim grey, lights up to its colour over a few
// frames, glows and holds still enough to be read, dims back to grey and is replaced by the next piece (or goes, when
// it is the line's last). Between two lines the handover leaves a short dark gap of a couple of frames.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { COLOUR_MODES, DEFAULTS, ENTERS, PALETTES, type ColourMode, type Enter, type Options, type PaletteName } from './options.ts';

/** One row of a piece, placed in frame pixels (before any slide or tremble). */
export type Row = { text: string; x: number; y: number; w: number };
/**
 * A piece as it is drawn: its rows and size, and its stages in song seconds. It shows from `from` in grey, lights
 * from `lightFrom` to `lightTo`, glows until `dimFrom`, dims to grey by `greyFrom` and is gone at `to`.
 */
export type Piece = {
  id: string;
  rows: Row[];
  size: number;
  hero: boolean;
  /** A number from the piece's words, which picks its colour from a palette. */
  seed: number;
  from: number;
  lightFrom: number;
  lightTo: number;
  dimFrom: number;
  greyFrom: number;
  to: number;
  /** How far left (negative) or right the piece starts, px, before sliding into place; 0 with no slide. */
  slide: number;
};
export type StylePlan = { pieces: Piece[]; o: Options; fps: number };

/** Rows sit this many times the size apart. */
const PITCH = 1.12;
/** A piece has at most this many words and, when it has more than one, at most this many letters. */
const MAX_WORDS = 3;
const MAX_LETTERS = 14;
/** A gap this long (seconds) between one word's end and the next one's start begins a new piece. */
const BREAK_GAP = 0.35;
/** The dark gap left when one line hands over to the next, in frames. */
const GAP_FRAMES = 2;
/** The lit, still part of a piece is never shorter than this (seconds), and is its reading time whenever the piece lasts long enough. */
const HOLD_FLOOR = 0.25;
/** A piece of at least this long (seconds) keeps a visible dim-down of at least DIM_SHOWN. */
const DIM_MIN_SPAN = 0.7;
const DIM_SHOWN = 0.12;
/** A piece handed on that would show under MIN_SPAN takes one more word, up to MERGE_WORDS; a line's last piece with under LAST_MIN before the next line joins the one before it. */
const MIN_SPAN = 0.3;
const LAST_MIN = 0.35;
const MERGE_WORDS = 4;
/** Seconds a piece of `n` words stays glowing once lit, so it can be read. */
const readTime = (n: number) => 0.3 + 0.12 * n;
/** A short line that is one piece glows at least this long when no next line forces it off. */
const SHORT_WORDS = 6;
const SHORT_GLOW = 0.7;
/** The share of the dim stage in which the colour fades; the rest of it is held grey. */
const FADE_SHARE = 0.7;
/** A flickering entrance lasts at least this long (seconds). */
const FLICKER_LIGHT = 0.3;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(v: string, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v) ? (v as T) : d);
const smooth = (x: number) => x * x * (3 - 2 * x);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const letters = (s: string) => [...s].length;

/** The options as plan and the scene use them: wrong kinds give the defaults, a choice that is not one gives the default's, numbers stay in range. */
export const resolve = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: clamp(o.size, 4, 400),
    weight: clamp(o.weight, 100, 900),
    tracking: clamp(o.tracking, -0.1, 1.5),
    case: pick(o.case, ['upper', 'lower', 'as written'], 'upper'),
    colour: { ...o.colour, mode: pick(o.colour.mode, COLOUR_MODES, DEFAULTS.colour.mode as ColourMode), palette: pick(o.colour.palette, PALETTES, DEFAULTS.colour.palette as PaletteName) },
    glow: clamp(o.glow, 0, 4),
    hero: { scale: clamp(o.hero.scale, 0.5, 3) },
    enter: pick(o.enter, ENTERS, DEFAULTS.enter as Enter),
    blur: { ...o.blur, px: clamp(o.blur.px, 0, 80), slide: clamp(o.blur.slide, 0, 400), time: clamp(o.blur.time, 0.02, 1) },
    light: clamp(o.light, 0, 1.5),
    dim: { in: clamp(o.dim.in, 0, 1.5), out: clamp(o.dim.out, 0, 2), level: clamp(o.dim.level, 0, 1) },
    hold: clamp(o.hold, 0, 3),
    wobble: clamp(o.wobble, 0, 12),
    nudge: clamp(o.nudge, 0, 0.4),
    led: { ...o.led, cell: clamp(o.led.cell, 0.02, 0.2) },
  };
};

/** The words' size in this region: `size` is for a region 960 wide and 1080 tall, and the type scales with the region. */
export const baseSizeOf = (region: Region, o: Options): number => Math.max(8, o.size * Math.min(region.width / 960, region.height / 1080));

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(baseSizeOf(region, o) * 0.5, region.width / 4, region.height / 4);

/** The seconds the light-up takes: the option, or at least a flicker's length for a flickering entrance, none for a cut. */
const lightOf = (o: Options): number => (o.enter === 'cut' ? 0 : o.enter === 'flicker' ? Math.max(o.light, FLICKER_LIGHT) : o.light);

/**
 * The three stage lengths of a piece of `n` words shown for `span` seconds: the grey before it lights, the light-up and
 * the dim back to grey. The lit, still part between them is protected: it is the reading time (0.3 s and 0.12 s a word)
 * when the span allows it, never under HOLD_FLOOR. When time is short the stages give way in this order: the grey
 * lead-in goes, then the light-up shrinks to 2 frames, then the dim-down shrinks (to DIM_SHOWN when the piece lasts at
 * least DIM_MIN_SPAN, so the dim stays on 3 or 4 frames, else to 2 frames), then the lit part shrinks to its floor.
 */
export const stagesOf = (span: number, o: Options, n: number, fps = 30): { d1: number; l: number; d2: number } => {
  const two = 2 / fps;
  let d1 = o.dim.in;
  let l = lightOf(o);
  let d2 = o.dim.out;
  let need = Math.max(HOLD_FLOOR, readTime(n));
  let over = d1 + l + d2 + need - span;
  const cut = (v: number, floor: number) => {
    const c = Math.min(Math.max(0, over), Math.max(0, v - floor));
    over -= c;
    return v - c;
  };
  d1 = cut(d1, 0);
  l = cut(l, Math.min(l, two));
  d2 = cut(d2, Math.min(d2, span >= DIM_MIN_SPAN ? DIM_SHOWN : two));
  if (over > 1e-9) {
    const give = Math.min(over, need - HOLD_FLOOR);
    need -= give;
    over -= give;
  }
  if (over > 1e-9) {
    d2 = cut(d2, 0);
    l = cut(l, 0);
  }
  return { d1, l, d2 };
};

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Which of the line's words are in bold in its htmlText (the hero marks). Empty when the line has no marks. */
const heroFlags = (line: LyricLine, words: string[]): boolean[] => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string') return [];
  const tokens: { text: string; bold: boolean }[] = [];
  let bold = 0;
  let cur = { text: '', bold: false };
  const flush = () => {
    if (cur.text) tokens.push(cur);
    cur = { text: '', bold: false };
  };
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      if (/^<(b|strong)\b/i.test(part)) bold++;
      else if (/^<\/(b|strong)\s*>/i.test(part)) bold = Math.max(0, bold - 1);
      else if (/^<br\b/i.test(part)) flush();
      continue;
    }
    for (const ch of part.replace(/&nbsp;/g, ' ')) {
      if (/\s/.test(ch)) flush();
      else {
        cur.text += ch;
        cur.bold ||= bold > 0;
      }
    }
  }
  flush();
  if (tokens.length === words.length) return tokens.map(t => t.bold);
  const flags = words.map(() => false);
  let j = 0;
  words.forEach((w, i) => {
    for (let k = j; k < tokens.length; k++)
      if (bare(tokens[k].text) === bare(w)) {
        flags[i] = tokens[k].bold;
        j = k + 1;
        break;
      }
  });
  return flags;
};

type Word = { text: string; start: number; end: number; hero: boolean };
type Group = { words: Word[]; at: number };

/** The line's words with their times: the word times when every word has one, else none (start and end are NaN). */
const wordsOf = (line: LyricLine): { words: Word[]; timed: boolean } => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const flags = heroFlags(line, texts);
  const timed = texts.length > 0 && line.words.length === texts.length && line.words.every(w => Number.isFinite(w.start));
  return {
    timed,
    words: texts.map((text, i) => ({ text, start: timed ? line.words[i].start : NaN, end: timed ? (Number.isFinite(line.words[i].end) ? line.words[i].end : line.words[i].start) : NaN, hero: flags[i] ?? false })),
  };
};

/**
 * The words cut into pieces of one to three words, at most about 12 letters, and a new piece wherever the singing
 * pauses. With word times a piece begins when its first word is sung; with none the pieces share the line's time evenly.
 */
export const groupsOf = (line: LyricLine): Group[] => {
  const { words, timed } = wordsOf(line);
  const groups: Word[][] = [];
  words.forEach((w, i) => {
    const g = groups[groups.length - 1];
    const prev = words[i - 1];
    const fits = g && g.length < MAX_WORDS && letters([...g.map(x => x.text), w.text].join(' ')) <= MAX_LETTERS;
    const paused = timed && prev && w.start - prev.end > BREAK_GAP;
    if (fits && !paused) g.push(w);
    else groups.push([w]);
  });
  const end = Math.max(line.start, line.end);
  return groups.map((g, k) => ({ words: g, at: timed ? Math.max(line.start, Math.min(g[0].start, end)) : line.start + (k * (end - line.start)) / groups.length }));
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

/**
 * The pieces, one block each, centred in the region less its edge (nudged left or right when `nudge` says), the words
 * smaller until they fit. A piece shows from its first word's time (a line's first from its start, and a couple of
 * frames after it when the line before is still on screen) until the next piece begins; a line's last piece glows for
 * its reading time and dims, and never shows past the next line's start or the song's last frame. A line with no text
 * is left out; word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const base = baseSizeOf(region, o);
  const scale = Math.min(region.width / 960, region.height / 1080);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const cx = region.x + region.width / 2;
  const cy = region.y + region.height / 2;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const pieces: Piece[] = [];
  let lastTo = -Infinity;

  const casing = (s: string) => (o.case === 'upper' ? s.toLocaleUpperCase() : o.case === 'lower' ? s.toLocaleLowerCase() : s);

  const layout = (id: string, words: Word[], times: { from: number; to: number }, lineSeed: number): Piece => {
    const hero = words.some(w => w.hero);
    const texts = words.map(w => casing(w.text));
    const seed = hash(`${o.seed}|${bare(texts.join(' '))}`);
    let size = base * (hero ? o.hero.scale : 1);
    let rows = wrap(texts, box.w, size, measure);
    const widest = () => Math.max(...rows.map(r => measure(r, size)));
    const tall = () => (rows.length - 1) * size * PITCH + size;
    while ((widest() > box.w || tall() > box.h) && size > 4) {
      size *= 0.92;
      rows = wrap(texts, box.w, size, measure);
    }
    size *= Math.min(1, box.w / Math.max(widest(), 1e-6), box.h / Math.max(tall(), 1e-6));
    const widths = rows.map(r => measure(r, size));
    const bw = Math.max(...widths);
    const bh = tall();
    // a nudge to one side, seeded from the piece, kept inside the box
    const r = rng(hash(`${o.seed}|${lineSeed}|${id}|nudge`));
    const side = r() < 0.5 ? -1 : 1;
    const want = o.nudge * region.width * (0.4 + 0.6 * r()) * side;
    const left = box.x + (box.w - bw) / 2;
    const shift = clamp(want, box.x - left, box.x + box.w - bw - left);
    const x0 = left + shift;
    const y0 = cy - bh / 2;
    const placed: Row[] = rows.map((text, i) => ({ text, x: x0 + (bw - widths[i]) / 2, y: y0 + i * size * PITCH, w: widths[i] }));
    // slide in from the side that has more room
    let slide = 0;
    if (o.blur.on && o.blur.slide > 0) {
      const roomL = x0 - box.x;
      const roomR = box.x + box.w - (x0 + bw);
      const s = Math.min(o.blur.slide * scale, Math.max(roomL, roomR));
      slide = roomL >= roomR ? -s : s;
    }
    const { d1, l, d2 } = stagesOf(times.to - times.from, o, words.length);
    const lightFrom = times.from + d1;
    const lightTo = lightFrom + l;
    const dimFrom = times.to - d2;
    return { id, rows: placed, size, hero, seed, from: times.from, lightFrom, lightTo, dimFrom, greyFrom: dimFrom + d2 * FADE_SHARE, to: times.to, slide };
  };

  shown.forEach((line, i) => {
    const next = shown[i + 1];
    const start = Math.max(0, line.start);
    const end = Math.max(line.end, line.start);
    const cap = Math.min(next ? next.start : Infinity, songEnd);
    // a line that follows one still on screen waits a couple of frames: the dark gap of the handover
    const first = Math.max(start + (lastTo >= start - 1e-6 ? GAP_FRAMES / fps : 0), 0);
    const groups = groupsOf(line);
    const froms = groups.map((g, k) => Math.min(Math.max(g.at, k === 0 ? first : start), cap));
    froms[0] = Math.max(froms[0], Math.min(first, cap));
    for (let k = 1; k < froms.length; k++) froms[k] = Math.max(froms[k], froms[k - 1]);
    const join = (k: number) => {
      groups.splice(k, 2, { words: [...groups[k].words, ...groups[k + 1].words], at: groups[k].at });
      froms.splice(k + 1, 1);
    };
    const nw = (k: number) => groups[k].words.length;
    // a piece handed on with no time joins the next; one that would flash (under MIN_SPAN) takes one more word, 4 at most
    for (let k = 0; k + 1 < groups.length; ) {
      const span = froms[k + 1] - froms[k];
      if (span < 1 / fps || (span < MIN_SPAN && nw(k) + nw(k + 1) <= MERGE_WORDS)) join(k);
      else k++;
    }
    // a line's last piece with little room before the next line joins the piece before it (when the cap, plus one, allows)
    while (groups.length > 1) {
      const room = cap - froms[groups.length - 1];
      if (room < 1 / fps || (room < LAST_MIN && nw(groups.length - 2) + nw(groups.length - 1) <= MERGE_WORDS)) join(groups.length - 2);
      else break;
    }
    const total = line.text.split(/\s+/).filter(Boolean).length;
    const last = groups.length - 1;
    const lastWords = groups[last].words.length;
    const glow = Math.max(readTime(lastWords), groups.length === 1 && total <= SHORT_WORDS ? SHORT_GLOW : 0);
    const st = stagesOf(Infinity, o, lastWords);
    const lastTo0 = Math.min(cap, Math.max(end + o.hold, froms[last] + st.d1 + st.l + glow + st.d2), Math.max(end + 2, froms[last] + 1));
    groups.forEach((g, k) => {
      const to = k === last ? lastTo0 : froms[k + 1];
      if (to - froms[k] < 1 / fps) return;
      pieces.push(layout(`${line.id}.${k}`, g.words, { from: froms[k], to }, hash(line.id)));
    });
    if (lastTo0 - froms[last] >= 1 / fps) lastTo = lastTo0;
  });
  return { pieces, o, fps };
};

/** The pieces that show at song time t. */
export const piecesAt = (p: StylePlan, t: number): Piece[] => p.pieces.filter(pc => t >= pc.from && t < pc.to);

/** How lit a piece is at song time t: 0 dim grey, 1 its full colour. */
export const litAt = (pc: Piece, t: number): number => {
  if (t < pc.lightFrom) return 0;
  if (t < pc.lightTo) return smooth(clamp((t - pc.lightFrom) / (pc.lightTo - pc.lightFrom)));
  if (t < pc.dimFrom) return 1;
  if (t < pc.greyFrom) return 1 - smooth(clamp((t - pc.dimFrom) / (pc.greyFrom - pc.dimFrom)));
  return 0;
};

/** How lit letter `i` of a flickering piece is at t: unevenly, some letters on and off before the whole word holds. */
export const letterLitAt = (p: StylePlan, pc: Piece, i: number, t: number): number => {
  const lit = litAt(pc, t);
  if (p.o.enter !== 'flicker' || t < pc.lightFrom || t >= pc.lightTo) return lit;
  const k = clamp((t - pc.lightFrom) / (pc.lightTo - pc.lightFrom));
  const own = rng(hash(`${pc.id}|${i}|${p.o.seed}`))();
  if (k < 0.1 + 0.6 * own) return 0;
  const step = Math.floor((t * p.fps) / 2);
  return rng(hash(`${pc.id}|${i}|${step}`))() < 0.35 * (1 - k) ? 0 : 1;
};

export type Motion = { lit: number; blur: number; dx: number; wobble: { x: number; y: number } };

/** What a piece does at song time t besides its colour: its blur, how far it still has to slide in, and its tremble. */
export const motionAt = (p: StylePlan, pc: Piece, t: number): Motion => {
  const { o } = p;
  const lit = litAt(pc, t);
  const scale = pc.size / 100;
  const come = 1 - easeOut(clamp((t - pc.from) / o.blur.time));
  const go = pc.to > pc.dimFrom ? smooth(clamp((t - pc.dimFrom) / (pc.to - pc.dimFrom))) : 0;
  const blur = o.blur.on ? Math.max(o.blur.px * scale * come, o.blur.out ? o.blur.px * scale * 0.6 * go : 0) : 0;
  // the tremble steps every three frames, a pixel or two, and only while the piece glows
  const step = Math.floor((t * p.fps) / 3);
  const amp = o.wobble * scale;
  const r = rng(hash(`${pc.id}|${step}|${o.seed}`));
  const wobble = lit >= 0.5 && amp > 0 ? { x: Math.round((r() - 0.5) * 2 * amp), y: Math.round((r() - 0.5) * 2 * amp) } : { x: 0, y: 0 };
  return { lit, blur, dx: o.blur.on ? pc.slide * come || 0 : 0, wobble };
};

/** The index into a palette of `n` colours of each piece (by id): its words pick one, and two pieces in a row never share one. */
export const colourIndices = (p: StylePlan, n: number): Map<string, number> => {
  const out = new Map<string, number>();
  let prev = -1;
  p.pieces.forEach(pc => {
    let k = n > 0 ? pc.seed % n : 0;
    if (n > 1 && k === prev) k = (k + 1) % n;
    out.set(pc.id, k);
    prev = k;
  });
  return out;
};

/**
 * What the style draws at song time t, in frame pixels: one box a row of a piece that shows, the upright box its text is
 * laid out in with its slide and tremble applied, before any halo or blur; [] when nothing shows. The conformance tests
 * read this.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  piecesAt(p, t).flatMap(pc => {
    const m = motionAt(p, pc, t);
    return pc.rows.map(r => ({ x: r.x + m.dx + m.wobble.x, y: r.y + m.wobble.y, w: r.w, h: pc.size, text: r.text }));
  });
