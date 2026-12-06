// echo-stack's plan: one word (or two or three sung close together) a screen, solid and centred, and when each
// arrives and leaves; the copies around it (rows above and below, or a giant ghost behind) are decoration worked out
// from the same unit. Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it.
//
// A word arrives on a hard cut with a short slam (a few frames: bigger, off to one side, blurred along the way), holds
// until the next word arrives, and after a line's last word stays for its reading time and `hold`, then leaves (a hard
// cut, or a short horizontal smear). The copies fade up after the word is in and drift while it holds.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, type Options } from './options.ts';

/** A row of the word's block, placed in frame pixels (its box's top left, its width). */
export type Row = { text: string; x: number; y: number; w: number; hero: boolean };
/** One screen: a word, or the two or three sung close together, set as one row or as a stack of rows. */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  size: number;
  /** The block's centre. */
  cx: number;
  cy: number;
  blockW: number;
  blockH: number;
  from: number;
  to: number;
  /** When the smear exit starts (null: the word is cut). */
  smearAt: number | null;
  /** -1 or 1: the side the word slams in from, and the way its copies lean. */
  side: number;
  /** Rows of copies above and below that fit the region. */
  echoRows: number;
  /** How much bigger the ghost is than the word, and how far it travels sideways, px. */
  ghostScale: number;
  ghostTravel: number;
  /** The inner box the word is fitted in (the region less its edge). */
  boxW: number;
};
export type StylePlan = { units: Unit[]; o: Options; fps: number };

/** The slam is this many frames long. */
export const ENTER_FRAMES = 4;
/** The word arrives this much bigger and this far to one side (a share of the box's width), and a hard slam smears it by this much of its size. */
export const ENTER_SCALE = 1.12;
export const SLIDE = 0.08;
export const BLUR = 0.08;
/** The smear exit takes this many frames; the word stretches this much wider. */
export const SMEAR_FRAMES = 4;
export const SMEAR_STRETCH = 0.35;
/** The word fits in this share of the box's width, which leaves room for its slam and its smear. */
const FIT_WIDTH = 0.72;
/** Rows of a stacked block sit this many times the size apart. */
const ROW_PITCH = 1.02;
/** Words sung closer together than this share a screen. */
const FAST_GAP = 0.3;
const MOST_TOGETHER = 3;
/** Seconds a word is filled in over, with the `fill` option. */
export const FILL_TIME = 0.24;

const FUNCTION_WORDS = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'by', 'as', 'is', 'it', 'i', 'or', 'and', 'my', 'me', 'we', 'be', 'so', 'if', 'up', 'no']);
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const within = (v: number, a: number, b: number, d: number) => (Number.isFinite(v) ? clamp(v, a, b) : d);

/** The options as plan and the scene use them: wrong kinds give the defaults, an unknown choice gives the default's, numbers stay in range. */
export const resolve = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: within(o.size, 24, 600, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    slant: within(o.slant, 0, 30, DEFAULTS.slant),
    case: pick(o.case, ['upper', 'as written'], DEFAULTS.case),
    echo: {
      mode: pick(o.echo.mode, ['rows', 'ghost', 'both'], DEFAULTS.echo.mode),
      rows: Math.round(within(o.echo.rows, 0, 6, DEFAULTS.echo.rows)),
      style: pick(o.echo.style, ['outline', 'dimmed'], DEFAULTS.echo.style),
      drift: pick(o.echo.drift, ['vertical', 'sideways', 'none'], DEFAULTS.echo.drift),
      strength: within(o.echo.strength, 0, 1, DEFAULTS.echo.strength),
    },
    exit: pick(o.exit, ['cut', 'smear'], DEFAULTS.exit),
    hold: within(o.hold, 0, 1.5, DEFAULTS.hold),
  };
};

/** The word's size in this region: `size` is for a region 960 wide and 1080 tall, and the type scales with the region. */
export const baseSizeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.max(6, o.size * Math.min(region.width / 960, region.height / 1080));

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(baseSizeOf(region, o) * 0.15, region.width * 0.06, region.height * 0.06);

/** Seconds the last word of a line stays whole once it has arrived, so it can be read. */
const readTime = (words: number) => 0.3 + 0.12 * words;
/** A line of this many screens or fewer stays up for about a second whatever its words' times. */
const SHORT_SCREENS = 3;

type W = { text: string; start: number; hero: boolean };

/** Which words of a line its htmlText marks with <b>: none when it has no mark. */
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
  // the html splits differently from the text: its first bold word, found in the text
  const first = html.match(/<b>([\s\S]*?)<\/b>/i)?.[1].replace(/<[^>]*>/g, ' ').split(/\s+/).find(Boolean);
  const at = first ? words.findIndex(w => bare(w) === bare(first)) : -1;
  return words.map((_, i) => i === at);
};

/** A line's words with the time each is sung: its own word times when it has them, else spread evenly over the line. */
const wordsOf = (line: LyricLine): W[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = line.words?.length === texts.length && line.words.every(w => Number.isFinite(w.start));
  const marks = heroMarks(line, texts);
  let last = 0;
  return texts.map((text, i) => {
    const raw = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / texts.length;
    last = Math.max(last, raw, 0);
    return { text, start: last, hero: marks[i] };
  });
};

/** The words of a line cut into screens: runs of words sung close together, and a short function word with its next word. */
const screensOf = (words: W[], together: boolean): W[][] => {
  const out: W[][] = [];
  for (let i = 0; i < words.length; ) {
    const group = [words[i++]];
    while (together && i < words.length && group.length < MOST_TOGETHER) {
      const last = group[group.length - 1];
      if (words[i].start - last.start < FAST_GAP || FUNCTION_WORDS.has(bare(last.text))) group.push(words[i++]);
      else break;
    }
    out.push(group);
  }
  return out;
};

/**
 * One unit a screen. Each word (or group) arrives at its own time and holds until the next arrives, so a line has no
 * blank between its words; after a line's last word it stays for its reading time (about a second for a short line)
 * and `hold`, and a later line's first word cuts it off. A line with no word times has its words spread evenly over
 * its time. A word is fitted so that its slam and its smear stay inside the region less its edge; the copies are only
 * as many as the region has room for. A line with no text is left out. An option of the wrong kind falls back to its
 * default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const base = baseSizeOf(region, o);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const smear = SMEAR_FRAMES / fps;
  const upper = (s: string) => (o.case === 'upper' ? s.toLocaleUpperCase() : s);

  type Raw = { id: string; lineId: string; words: W[]; from: number; to: number };
  const raw: Raw[] = [];
  [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .forEach(line => {
      const screens = screensOf(wordsOf(line), o.together);
      screens.forEach((group, i) => {
        const from = group[0].start;
        const next = screens[i + 1];
        let to: number;
        if (next) to = next[0].start;
        else {
          to = Math.max(line.end + o.hold, from + readTime(group.length), screens.length <= SHORT_SCREENS ? line.start + 1 : 0);
          // a smear takes its few frames after the reading time, not out of it
          if (o.exit === 'smear') to += smear;
        }
        raw.push({ id: `${line.id}-${i}`, lineId: line.id, words: group, from, to });
      });
    });
  raw.sort((a, b) => a.from - b.from);

  const units: Unit[] = [];
  raw.forEach((r, i) => {
    const to = Math.min(r.to, raw[i + 1]?.from ?? Infinity, songEnd);
    if (!(to - r.from > 0.02)) return;
    const texts = r.words.map(w => upper(w.text));
    const heroOf = (w: W) => o.hero && w.hero;
    // one row, or (when that is much smaller) a stack of one row a word
    const perPx = (s: string) => measure(s, 100) / 100;
    const maxW = box.w * FIT_WIDTH;
    const maxH = box.h / ENTER_SCALE;
    const single = Math.min(base, maxW / Math.max(1e-6, perPx(texts.join(' '))), maxH);
    const n = texts.length;
    const stacked = n > 1 ? Math.min(base, maxW / Math.max(1e-6, Math.max(...texts.map(perPx))), maxH / (1 + (n - 1) * ROW_PITCH)) : 0;
    const asStack = n > 1 && stacked > single * 1.6;
    const size = Math.max(4, asStack ? stacked : single);
    const rowTexts = asStack ? texts : [texts.join(' ')];
    const rowHero = asStack ? r.words.map(heroOf) : [r.words.some(heroOf)];
    const blockH = size * (1 + (rowTexts.length - 1) * ROW_PITCH);
    const rows: Row[] = rowTexts.map((text, k) => {
      const w = measure(text, size);
      return { text, x: cx - w / 2, y: cy - blockH / 2 + k * ROW_PITCH * size, w, hero: rowHero[k] };
    });
    const blockW = Math.max(...rows.map(row => row.w));
    // copies above and below: only those with some of them inside the region
    const pitch = blockH + 0.06 * size;
    let echoRows = 0;
    if (o.echo.mode !== 'ghost') while (echoRows < o.echo.rows && (echoRows + 1) * pitch - blockH / 2 < region.height / 2) echoRows++;
    const ghostScale = clamp(Math.min((region.width * 1.3) / Math.max(1, blockW), (region.height * 1.1) / Math.max(1, blockH)), 1.4, 6);
    // a smear needs the reading time first: otherwise the word is cut
    const smearAt = o.exit === 'smear' && to - smear - r.from >= ENTER_FRAMES / fps + readTime(n) - 1e-6 ? to - smear : null;
    units.push({
      id: r.id,
      lineId: r.lineId,
      rows,
      size,
      cx,
      cy,
      blockW,
      blockH,
      from: r.from,
      to,
      smearAt,
      side: hash(`${r.id}|${texts.join(' ')}`) % 2 ? 1 : -1,
      echoRows,
      ghostScale,
      ghostTravel: region.width * 0.14,
      boxW: box.w,
    });
  });
  return { units, o, fps };
};

/** How the word is posed at song time t: scale, sideways move, blur along the line, and opacity. */
export type Pose = { sx: number; sy: number; dx: number; blur: number; opacity: number; age: number; settled: number; smear: number };

const tri = (x: number) => {
  const u = ((x % 2) + 2) % 2;
  return u < 1 ? u : 2 - u;
};

export const poseAt = (p: StylePlan, u: Unit, t: number): Pose => {
  const age = t - u.from;
  const enterT = Math.min(ENTER_FRAMES / p.fps, 0.4 * (u.to - u.from));
  const e = enterT > 0 ? clamp(age / enterT) : 1;
  const settled = 1 - (1 - e) ** 3;
  const m = u.smearAt !== null && t > u.smearAt ? clamp((t - u.smearAt) / Math.max(1e-6, u.to - u.smearAt)) : 0;
  return {
    sx: (1 + (ENTER_SCALE - 1) * (1 - settled)) * (1 + SMEAR_STRETCH * m * m),
    sy: 1 + (ENTER_SCALE - 1) * (1 - settled),
    dx: u.side * SLIDE * u.boxW * (1 - settled) + 0,
    blur: u.size * (BLUR * (1 - settled) + 0.25 * m),
    opacity: 1 - 0.8 * m,
    age,
    settled,
    smear: m,
  };
};

/** How far the word is filled in with the `fill` option, 0 (only its outline) to 1 (solid). */
export const fillAt = (p: StylePlan, u: Unit, t: number): number => {
  if (!p.o.fill) return 1;
  return clamp((t - u.from) / Math.min(FILL_TIME, 0.5 * (u.to - u.from)));
};

/**
 * Where the copies of a word are at t. Row k (1 up to echoRows) sits k blocks above and below the word; `dy` is how far
 * further out it has drifted (vertical drift), `dx` its sideways slide (sideways drift, opposite ways above and below),
 * and `opacity` how much of it shows (it fades up after the word is in, row by row, and goes with a smear).
 */
export type EchoRow = { k: number; above: boolean; dy: number; dx: number; opacity: number };
export const echoAt = (p: StylePlan, u: Unit, t: number): EchoRow[] => {
  const { o } = p;
  if (o.echo.mode === 'ghost' || u.echoRows === 0) return [];
  const pose = poseAt(p, u, t);
  const enterT = Math.min(ENTER_FRAMES / p.fps, 0.4 * (u.to - u.from));
  const out: EchoRow[] = [];
  const drift = tri(pose.age / 1.2);
  for (let k = 1; k <= u.echoRows; k++) {
    const opacity = clamp((pose.age - enterT - 0.035 * (k - 1)) / 0.14) * 0.75 ** (k - 1) * (1 - pose.smear) * o.echo.strength;
    for (const above of [true, false]) {
      const dy = o.echo.drift === 'vertical' ? 0.3 * u.size * drift * k : 0;
      const dx = o.echo.drift === 'sideways' ? (above === (k % 2 === 1) ? 1 : -1) * 0.5 * u.size * (drift * 2 - 1) : 0;
      if (opacity > 0.004) out.push({ k, above, dy, dx, opacity });
    }
  }
  return out;
};

/** The giant ghost behind the word at t: its sideways place (px from the centre) and how much of it shows. */
export const ghostAt = (p: StylePlan, u: Unit, t: number): { dx: number; opacity: number } | null => {
  if (p.o.echo.mode === 'rows') return null;
  const pose = poseAt(p, u, t);
  const enterT = Math.min(ENTER_FRAMES / p.fps, 0.4 * (u.to - u.from));
  const opacity = clamp((pose.age - enterT) / 0.18) * (1 - pose.smear) * p.o.echo.strength;
  if (opacity <= 0.004) return null;
  const travel = p.o.echo.drift === 'none' ? 0 : p.o.echo.drift === 'sideways' ? u.ghostTravel : u.ghostTravel * 0.4;
  return { dx: u.side * travel * (tri(pose.age / 2.4) * 2 - 1), opacity };
};

/** The units that show at song time t. */
export const unitsAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

/**
 * What the style draws at song time t as lyric text, in frame pixels: one box a row of the solid word, its slam and its
 * smear applied (the copies and the ghost are decoration and have no box); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  unitsAt(p, t).flatMap(u => {
    const pose = poseAt(p, u, t);
    return u.rows.map(row => ({
      x: u.cx + (row.x - u.cx) * pose.sx + pose.dx,
      y: u.cy + (row.y - u.cy) * pose.sy,
      w: row.w * pose.sx,
      h: u.size * pose.sy,
      text: row.text,
    }));
  });
