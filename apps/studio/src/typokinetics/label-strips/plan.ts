// label-strips's plan: each line as one to three label strips stacked with a slight stagger and tilt, and its key word
// as a big label, all in the line's own order top to bottom. Worked out once from the lines; pure, with no JSX, so it is
// tested in node with a stand-in measure. index.tsx draws `liveAt(plan, t)`.
//
// A strip slides in from a side and its words wipe on, each done by the time it is sung. The big word slams in at its
// own time. While a line holds, its strips jitter a pixel or two on a step. One layer is on screen: as the next line's
// first word comes on, the old layer is torn away whole in a few frames from the side the new one slides in from (with
// `flip`, the old squashes shut and the new opens in its place).
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, BIGS, DEFAULTS, EDGES, STRIPS, type EdgeKind, type Options } from './options.ts';

/** How a label is drawn: a strip kind, or `plain` (only the letters, in the strip colour). */
export type Look = 'outline' | 'rules' | 'ticks' | 'knockout' | 'plain';
/** A word on a label: its text, where it starts on the label's text line (px from the text's left), its width, and when it wipes on. */
export type Word = { text: string; x: number; w: number; at: number; wipe: number };
/**
 * A label: a strip (one row of a line) or the big word. Local coordinates run from the strip's top left corner
 * (0, 0) to (W, H); its text line starts at (padX, padY) and is `size` tall. It rests centred on (cx, cy), turned by
 * `angle` degrees.
 */
export type Label = {
  key: string;
  big: boolean;
  words: Word[];
  size: number;
  W: number;
  H: number;
  padX: number;
  padY: number;
  cx: number;
  cy: number;
  angle: number;
  look: Look;
  /** The strip's colour: the strip colour, or the words' colour (strips take turns with `mix`). */
  tone: 'strip' | 'word';
  edge: EdgeKind;
  /** The end the tape sits across: -1 the left, 1 the right. */
  tapeEnd: -1 | 1;
  /** How far in each tooth of the torn ends reaches, px: five a side, top to bottom. */
  teeth: { left: number[]; right: number[] };
  seed: number;
  /** The side it slides in from: 1 from the left (moving right), -1 from the right. */
  dir: 1 | -1;
  /** The side it is torn away from: 1 from the left, -1 from the right. */
  tearDir: 1 | -1;
  /** How far it slides in, px. */
  dist: number;
  /** The big word's scale as its slam begins (as much as its room in the region allows, up to SLAM_FROM). */
  slamFrom: number;
  from: number;
  landed: number;
  exitFrom: number;
  exitTo: number;
};
/** A line as it is drawn: its labels, and the frame-x span its tear sweeps across. */
export type Unit = { id: string; lineId: string; from: number; to: number; flip: boolean; labels: Label[]; sweep: { x0: number; x1: number } };
export type StylePlan = { units: Unit[]; options: Options; fps: number };
/** A plan's input, with the big word's own measure (its own font); the strips' measure is used when there is none. */
export type StripsInput = PlanInput<Options> & { measureBig?: Measure };

/** The room kept round the big word for its slam, as a scale; it slams from as much as SLAM_FROM where it has the room. */
export const SLAM = 1.35;
export const SLAM_FROM = 1.6;
/** The big word overshoots to this scale before it settles. */
const SLAM_DIP = 0.94;
/** Degrees of extra turn the big word settles out of as it slams. */
const SLAM_TURN = 2;
/** How far a strip slides in as it writes on, as a share of its size. */
const SLIDE = 0.45;
/** Frames between two jitter steps. */
const JITTER_STEP = 3;
/** Most turn of a strip while it jitters, degrees, at the default jitter. */
const JITTER_TURN = 0.3;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeIn = (p: number) => p * p;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 16, 240, DEFAULTS.size),
    bigScale: within(o.bigScale, 1, 5, DEFAULTS.bigScale),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    bigWeight: within(o.bigWeight, 100, 900, DEFAULTS.bigWeight),
    strip: inList(STRIPS, o.strip, DEFAULTS.strip),
    edge: inList(EDGES, o.edge, DEFAULTS.edge),
    big: inList(BIGS, o.big, DEFAULTS.big),
    align: inList(ALIGNS, o.align, DEFAULTS.align),
    tilt: within(o.tilt, 0, 12, DEFAULTS.tilt),
    jitter: within(o.jitter, 0, 8, DEFAULTS.jitter),
    speed: within(o.speed, 0.4, 3, DEFAULTS.speed),
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.4, region.width / 5, region.height / 5);

/** The strip colour: the option, else the video's accent, else the style's own red. */
export const DEFAULT_STRIP = '#ff4433';
export const stripColourOf = (o: Pick<Options, 'colour'>, colours?: { accent?: string }): string => o.colour || colours?.accent || DEFAULT_STRIP;

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const STOP = new Set(
  'a an the and or but nor so yet of to in on at by for from with as into onto over under up down out off i im ive id ill me my mine you youre your yours we our us he him his she her it its they them their is am are was were be been being do does did have has had will would can could shall should may might must not no yes just that this these those there here then than what when where who why how all oh ooh yeah hey la na'.split(
    ' ',
  ),
);

/** The index of a line's key word: the longest marked hero word, else its longest word that is not a small common word, else its longest word. A later word wins a tie. */
export const keyWordOf = (line: LyricLine, raw: string[]): number => {
  if (!raw.length) return -1;
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const marked = new Set<string>();
  if (typeof html === 'string') for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].split(/\s+/)) if (norm(w)) marked.add(norm(w));
  const longest = (ok: (i: number) => boolean) => {
    let best = -1;
    raw.forEach((w, i) => {
      if (ok(i) && (best < 0 || [...norm(w)].length >= [...norm(raw[best])].length)) best = i;
    });
    return best;
  };
  const hero = longest(i => marked.has(norm(raw[i])));
  if (hero >= 0) return hero;
  const content = longest(i => !STOP.has(norm(raw[i])) && [...norm(raw[i])].length >= 3);
  return content >= 0 ? content : longest(() => true);
};

/** The words (by index into `words`) in rows no wider than `width`, each row as full as it can be. */
const wrap = (words: string[], width: number, size: number, measure: Measure): number[][] => {
  const rows: number[][] = [];
  words.forEach((word, i) => {
    const last = rows[rows.length - 1];
    if (last && measure(`${last.map(k => words[k]).join(' ')} ${word}`, size) <= width) last.push(i);
    else rows.push([i]);
  });
  return rows;
};

/** The upright box around a W × H rectangle turned by `deg`. */
const turned = (W: number, H: number, deg: number) => {
  const c = Math.cos(rad(deg));
  const s = Math.abs(Math.sin(rad(deg)));
  return { w: W * c + H * s, h: W * s + H * c };
};

/** The most a strip W wide with words `size` tall is tilted: never so much that its ends rise or fall more than 0.6 × the size. */
const tiltCap = (W: number, size: number, tilt: number) => Math.min(tilt, (Math.asin(clamp((0.6 * size) / Math.max(1, W))) * 180) / Math.PI);

type RowGeom = { idx: number[]; tw: number; W: number; H: number; padX: number; padY: number; aw: number; ah: number };
type Geom = {
  size: number;
  /** The strips before the key word and after it (indices into their own word lists). */
  before: RowGeom[];
  after: RowGeom[];
  big: { B: number; tw: number; W: number; H: number; padX: number; padY: number; aw: number; ah: number } | null;
  gap: number;
  dec: number;
  stag: number;
  totalH: number;
  fits: boolean;
};

/**
 * The strips (the words before the key word, and those after it, each wrapped on their own) and the big word laid
 * out at strip size `s`, with the room each takes (turned, jittering, the big word with room for its slam).
 */
const geomAt = (s: number, pre: string[], post: string[], key: string | null, o: Options, box: { width: number; height: number }, measure: Measure, measureBig: Measure): Geom => {
  const padX = 0.32 * s;
  const padY = 0.22 * s;
  const H = s + 2 * padY;
  const jit = o.jitter + 1;
  // what is drawn past the strip's own rectangle: the tape across an end, or the outline's stroke
  const dec = o.edge === 'tape' ? 0.42 * s : 0.06 * s + 1;
  const stag = o.align === 'stagger' ? 0.1 * box.width : 0;
  // a strip slides in by SLIDE × its size as it writes on: room is kept for that at each side
  const slide = SLIDE * s;
  const textMax = box.width - stag - 2 * (padX + dec + jit + slide) - 0.12 * H;
  let fits = true;
  const rowsOf = (words: string[]): RowGeom[] =>
    (words.length ? wrap(words, Math.max(1, textMax), s, measure) : []).map(r => {
      const tw = measure(r.map(k => words[k]).join(' '), s);
      if (tw > textMax) fits = false;
      const W = tw + 2 * padX;
      const a = turned(W + 2 * dec, H + 2 * dec, tiltCap(W, s, o.tilt) + (o.jitter > 0 ? JITTER_TURN : 0));
      return { idx: r, tw, W, H, padX, padY, aw: a.w + 2 * (jit + slide), ah: a.h + 2 * jit };
    });
  const before = rowsOf(pre);
  const after = rowsOf(post);
  let big: Geom['big'] = null;
  if (key !== null) {
    const bigAt = (B: number) => {
      const bpx = 0.1 * B;
      const bpy = 0.05 * B;
      const tw = measureBig(key, B);
      const W = tw + 2 * bpx;
      const BH = B + 2 * bpy;
      const a = turned(W + 2 * dec, BH + 2 * dec, tiltCap(W, B, o.tilt * 0.8) + (o.jitter > 0 ? JITTER_TURN : 0));
      return { B, tw, W, H: BH, padX: bpx, padY: bpy, aw: SLAM * a.w + 2 * jit, ah: SLAM * a.h + 2 * jit };
    };
    big = bigAt(s * o.bigScale);
    // a long big word is made smaller until it fits the width
    for (let i = 0; i < 40 && big.aw > box.width && big.B > 2; i++) big = bigAt(big.B * Math.min(0.97, (0.99 * box.width) / big.aw));
    if (big.aw > box.width) fits = false;
    // the big word stays plainly the big one: a long key word that had to shrink makes the strips smaller too
    if (big.B < Math.min(o.bigScale, 1.6) * s - 1e-9) fits = false;
  }
  const gap = 0.14 * s;
  const parts = [...before.map(r => r.ah), ...(big ? [big.ah] : []), ...after.map(r => r.ah)];
  const totalH = parts.reduce((h, v) => h + v, 0) + gap * Math.max(0, parts.length - 1);
  if (totalH > box.height) fits = false;
  for (const r of [...before, ...after]) if (r.aw + stag > box.width + 1e-6) fits = false;
  return { size: s, before, after, big, gap, dec, stag, totalH, fits };
};

/**
 * The size at which the line fits the box: as big as it can be up to the option, in at most two strips while the strips
 * are over 0.6 of the size, three while over 0.4, then as many as it takes.
 */
const fitLine = (pre: string[], post: string[], key: string | null, o: Options, box: { width: number; height: number }, measure: Measure, measureBig: Measure): Geom => {
  let s = Math.min(o.size, box.height);
  let g = geomAt(s, pre, post, key, o, box, measure, measureBig);
  for (let i = 0; i < 160 && s > 2; i++) {
    const n = g.before.length + g.after.length;
    if (g.fits && (n <= 2 || (n <= 3 && s <= 0.6 * o.size) || s <= 0.4 * o.size)) return g;
    s *= 0.95;
    g = geomAt(s, pre, post, key, o, box, measure, measureBig);
  }
  return g;
};

const teethOf = (r: () => number, depth: number) => Array.from({ length: 5 }, () => depth * (0.15 + 0.85 * r()));

/** The timing constants of a plan, from the options and the frame rate. */
const timesOf = (o: Options, fps: number) => ({
  slideT: clamp(0.15 / o.speed, 3 / fps, 0.5),
  wipeT: Math.max(2 / fps, 0.1 / o.speed),
  slamT: Math.max(4 / fps, 0.16 / o.speed),
  tearT: clamp(0.13 / o.speed, 3 / fps, 0.4),
});

/**
 * A unit for each line with text, read top to bottom in its own order: the strips before its key word, the key word as a
 * big label, the strips after it. Each strip slides in just before its own first word; each word wipes on in a few frames
 * that end as it is sung (word times), or the line's words wipe on left to right within its first 35 % or 0.4 s (none).
 * The key word slams in at its own time. From its last word the line stands whole and still (bar the jitter) until the
 * next line's first word comes on, then it is torn away whole in a few frames, from the side the new strips come from,
 * as they write on: one layer at a time. With no line close behind it stands long enough to read (about a second for a
 * short line), never long after it ends. Word times are not needed. An option of the wrong kind falls back to its default.
 */
export const plan = (input: StripsInput): StylePlan => {
  const { lines, region, options, manifest, fps, measure } = input;
  const measureBig = input.measureBig ?? measure;
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const { slideT, wipeT, slamT, tearT } = timesOf(o, fps);

  type Laid = { line: LyricLine; labels: Label[]; from: number; textAt: number; fullAt: number; read: number; dir: 1 | -1 };
  const laid: Laid[] = shown.map((line, li) => {
    const seed = hash(`${line.id}|${line.text}`);
    const r = rng(seed);
    const raw = line.text.split(/\s+/).filter(Boolean);
    const n = raw.length;
    const disp = raw.map(w => (o.caps ? w.toLocaleUpperCase() : w));
    const k = o.big === 'off' ? -1 : keyWordOf(line, raw);
    const preIdx = raw.map((_, i) => i).filter(i => k < 0 || i < k);
    const postIdx = k < 0 ? [] : raw.map((_, i) => i).filter(i => i > k);
    const g = fitLine(
      preIdx.map(i => disp[i]),
      postIdx.map(i => disp[i]),
      k >= 0 ? disp[k] : null,
      o,
      box,
      measure,
      measureBig,
    );
    const s = g.size;

    // when each word wipes on and for how long: done as it is sung (word times), else the line's words one after another
    // within its first 35 % or 0.4 s
    const dur = Math.max(0, line.end - line.start);
    const timed = line.words?.length === n && line.words.every(w => Number.isFinite(w.start));
    const span = Math.min(0.35 * dur, 0.4);
    const wipe = timed ? wipeT : Math.max(2 / fps, span / Math.max(1, n));
    const step = n > 1 ? Math.max(0, span - wipe) / (n - 1) : 0;
    const sungAt = raw.map((_, i) => (timed ? line.words[i].start : line.start + i * step));
    const at = sungAt.map(t => (timed ? t - wipe : t));
    const dir: 1 | -1 = (seed + li) % 2 === 0 ? 1 : -1;

    // the block, top to bottom in the line's order; set in the box with a little seeded play
    type Part = { kind: 'row'; row: RowGeom; idx: number[] } | { kind: 'big' };
    const parts: Part[] = [
      ...g.before.map(row => ({ kind: 'row' as const, row, idx: row.idx.map(q => preIdx[q]) })),
      ...(g.big && k >= 0 ? [{ kind: 'big' as const }] : []),
      ...g.after.map(row => ({ kind: 'row' as const, row, idx: row.idx.map(q => postIdx[q]) })),
    ];
    const offs = parts.map(() => (o.align === 'stagger' ? g.stag * r() : 0));
    const awOf = (p: Part) => (p.kind === 'row' ? p.row.aw : g.big!.aw);
    const ahOf = (p: Part) => (p.kind === 'row' ? p.row.ah : g.big!.ah);
    const blockW = Math.max(0, ...parts.map((p, i) => awOf(p) + (p.kind === 'row' ? offs[i] : 0)));
    const x0 = o.align === 'stagger' ? box.x + (box.width - blockW) * (0.15 + 0.7 * r()) : o.align === 'left' ? box.x : box.x + (box.width - blockW) / 2;
    const y0 = box.y + (box.height - g.totalH) * (o.align === 'stagger' ? 0.3 + 0.4 * r() : 0.5);
    const sign = r() < 0.5 ? -1 : 1;
    const labels: Label[] = [];
    let y = y0;
    parts.forEach((part, pi) => {
      const aw = awOf(part);
      const ah = ahOf(part);
      if (part.kind === 'row') {
        const { row, idx } = part;
        const left = o.align === 'center' ? x0 + (blockW - aw) / 2 : x0 + offs[pi];
        const angle = tiltCap(row.W, s, o.tilt) * (pi % 2 === 0 ? sign : -sign) * (0.55 + 0.45 * r());
        const words: Word[] = idx.map((wi, j) => {
          const xBefore = j ? measure(`${idx.slice(0, j).map(q => disp[q]).join(' ')} `, s) : 0;
          return { text: disp[wi], x: xBefore, w: measure(disp[wi], s), at: at[wi], wipe };
        });
        // a strip comes on with its first word and slides the last bit of its way in as it writes on, so there is never
        // a strip with nothing on it (all of a flipping line's strips open together, words and all)
        const lf = o.flip ? Math.max(0, Math.min(...at) - slideT) : Math.max(0, Math.min(...words.map(w => w.at)));
        for (const w of words) {
          w.at = o.flip ? lf + slideT / 2 : Math.max(w.at, lf);
          if (o.flip) w.wipe = 0;
        }
        const lr = rng(hash(`${seed}|row|${pi}`));
        labels.push({
          key: `${line.id}-r${pi}`,
          big: false,
          words,
          size: s,
          W: row.W,
          H: row.H,
          padX: row.padX,
          padY: row.padY,
          cx: left + aw / 2,
          cy: y + ah / 2,
          angle,
          look: o.flip ? ((li + pi) % 2 === 0 ? 'knockout' : 'outline') : o.strip,
          tone: o.mix && !o.flip && (pi + seed) % 2 === 1 ? 'word' : 'strip',
          edge: o.edge,
          tapeEnd: lr() < 0.5 ? -1 : 1,
          teeth: { left: teethOf(lr, 0.16 * row.H), right: teethOf(lr, 0.16 * row.H) },
          seed: hash(`${seed}|jit|${pi}`),
          dir,
          tearDir: dir,
          dist: SLIDE * s,
          slamFrom: 1,
          from: lf,
          landed: lf + slideT,
          exitFrom: Infinity,
          exitTo: Infinity,
        });
      } else {
        const b = g.big!;
        const left = o.align === 'center' ? x0 + (blockW - aw) / 2 : o.align === 'left' ? x0 : x0 + (blockW - aw) * r();
        const angle = tiltCap(b.W, b.B, o.tilt * 0.8) * -sign * (0.5 + 0.5 * r());
        const cx = left + aw / 2;
        const cy = y + ah / 2;
        // it slams from as big as its room in the box allows (turned a little more as it starts), up to SLAM_FROM
        const rest = turned(b.W + 2 * g.dec, b.H + 2 * g.dec, Math.abs(angle) + SLAM_TURN + JITTER_TURN);
        const jit = o.jitter + 1;
        const room = Math.min((Math.min(cx - box.x, box.x + box.width - cx) - jit) / (rest.w / 2), (Math.min(cy - box.y, box.y + box.height - cy) - jit) / (rest.h / 2));
        const slamAt = Math.max(0, sungAt[k]);
        const lr = rng(hash(`${seed}|big`));
        labels.push({
          key: `${line.id}-big`,
          big: true,
          words: [{ text: disp[k], x: 0, w: b.tw, at: slamAt, wipe: 0 }],
          size: b.B,
          W: b.W,
          H: b.H,
          padX: b.padX,
          padY: b.padY,
          cx,
          cy,
          angle,
          look: o.big === 'plain' ? 'plain' : 'knockout',
          tone: 'strip',
          edge: o.edge,
          tapeEnd: lr() < 0.5 ? -1 : 1,
          teeth: { left: teethOf(lr, 0.12 * b.H), right: teethOf(lr, 0.12 * b.H) },
          seed: hash(`${seed}|jit|big`),
          dir,
          tearDir: dir,
          dist: 0,
          slamFrom: clamp(room, 1, SLAM_FROM),
          from: slamAt,
          landed: slamAt + slamT,
          exitFrom: Infinity,
          exitTo: Infinity,
        });
      }
      y += ah + g.gap;
    });
    const from = Math.min(...labels.map(l => l.from));
    const textAt = Math.min(...labels.map(l => Math.min(...l.words.map(w => w.at))));
    const fullAt = Math.max(from, ...labels.map(l => Math.max(l.landed, ...l.words.map(w => w.at + w.wipe))));
    return { line, labels, from, textAt, fullAt, read: 0.3 + 0.12 * n, dir };
  });

  const units: Unit[] = [];
  laid.forEach((l, i) => {
    const next = laid[i + 1];
    const sung = Math.max(l.line.end, l.fullAt);
    // whole and still long enough to read (about a second for a short line), never long after the line ends
    const ideal = Math.min(Math.max(l.line.end, l.fullAt + Math.max(1, l.read) + o.hold), sung + 1.5 + o.hold);
    let exitFrom: number;
    let to: number;
    let tearDir = l.dir;
    if (o.flip && next && next.textAt < ideal + tearT) {
      // flipping: it squashes shut in the first half of the next line's opening
      exitFrom = Math.max(l.from + 2 / fps, next.textAt - slideT / 2);
      to = Math.max(exitFrom + 2 / fps, next.textAt);
    } else if (next && next.textAt < ideal + tearT) {
      // the next line's first word comes on: this layer is torn away whole, in a few frames
      exitFrom = Math.max(l.from + 2 / fps, next.textAt);
      to = exitFrom + tearT;
      tearDir = next.dir;
    } else {
      exitFrom = ideal;
      to = ideal + 1.5 * tearT;
    }
    to = Math.min(to, songEnd);
    if (to - l.from < 2 / fps) return;
    exitFrom = Math.min(exitFrom, to);
    const x0 = Math.min(...l.labels.map(b => b.cx - b.W / 2));
    const x1 = Math.max(...l.labels.map(b => b.cx + b.W / 2));
    for (const lab of l.labels) {
      lab.exitFrom = exitFrom;
      lab.exitTo = to;
      lab.tearDir = tearDir;
    }
    units.push({ id: l.line.id, lineId: l.line.id, from: l.from, to, flip: o.flip, labels: l.labels, sweep: { x0, x1 } });
  });
  return { units, options: o, fps };
};

/** A label as it is at a moment: its move, turn and scale, how much of each word has wiped on, and the part of it there (0 to 1 across its width): less while it unrolls with its words, or as it is torn away. */
export type LabelState = { dx: number; dy: number; angle: number; scale: number; sy: number; opacity: number; reveal: number[]; keep: [number, number]; tear: number };

/** The jitter of a label at song time t: a pixel or two and a fraction of a degree, a new one every few frames. */
const jitterAt = (lab: Label, t: number, o: Options, fps: number) => {
  if (o.jitter <= 0 || t < lab.landed) return { dx: 0, dy: 0, da: 0 };
  const step = Math.floor((t * fps) / JITTER_STEP);
  const r = rng(hash(`${lab.seed}|${step}`));
  return { dx: (2 * r() - 1) * o.jitter, dy: (2 * r() - 1) * o.jitter, da: (2 * r() - 1) * JITTER_TURN * Math.min(1, o.jitter / 1.5) };
};

/** The big word's scale through its slam (p from 0 to 1): from its start down past 1 to a small overshoot, then settled. */
export const slamScale = (from: number, p: number): number =>
  p >= 1 ? 1 : p < 0.65 ? from + (SLAM_DIP - from) * easeOut(p / 0.65) : SLAM_DIP + (1 - SLAM_DIP) * easeOut((p - 0.65) / 0.35);

/** A label's state at song time t, or null when it does not show. `sweep` is its line's span that the tear crosses. */
export const labelAt = (lab: Label, t: number, o: Options, fps: number, flip: boolean, sweep?: { x0: number; x1: number }): LabelState | null => {
  if (t < lab.from || t >= lab.exitTo) return null;
  const j = jitterAt(lab, t, o, fps);
  let dx = j.dx;
  let angle = lab.angle + j.da;
  let sy = 1;
  let scale = 1;
  let opacity = 1;
  const inSpan = lab.landed - lab.from;
  if (lab.big) {
    const p = inSpan > 0 ? clamp((t - lab.from) / inSpan) : 1;
    scale = slamScale(lab.slamFrom, p);
    angle += (lab.angle >= 0 ? 1 : -1) * SLAM_TURN * (1 - easeOut(p));
    opacity = clamp(p / 0.25);
  } else if (flip) {
    // squashes open in the second half of its arrival, as the line before squashes shut in the first half
    const p = inSpan > 0 ? clamp((t - lab.from - inSpan / 2) / (inSpan / 2)) : 1;
    sy = easeOut(p);
  } else {
    const p = inSpan > 0 ? clamp((t - lab.from) / inSpan) : 1;
    dx += -lab.dir * lab.dist * (1 - easeOut(p));
    opacity = clamp(p / 0.35);
  }
  let keep: [number, number] = [0, 1];
  let tear = 0;
  if (t >= lab.exitFrom) {
    const span = lab.exitTo - lab.exitFrom;
    const q = span > 0 ? clamp((t - lab.exitFrom) / span) : 1;
    if (flip && !lab.big) {
      sy *= 1 - easeIn(q);
    } else {
      // one tear front crosses the whole layer from its side; what is left fades out from the start of the pass, so no piece
      // of a strip is left standing
      tear = q;
      const x0 = sweep?.x0 ?? lab.cx - lab.W / 2;
      const x1 = sweep?.x1 ?? lab.cx + lab.W / 2;
      const front = lab.tearDir === 1 ? x0 + q * (x1 - x0) : x1 - q * (x1 - x0);
      const cut = clamp((front - (lab.cx - lab.W / 2)) / lab.W);
      keep = lab.tearDir === 1 ? [cut, 1] : [0, cut];
      opacity *= 1 - easeOut(q);
    }
  }
  const reveal = lab.words.map(w => (t < w.at ? 0 : w.wipe > 0 && t < w.at + w.wipe - 1e-9 ? clamp((t - w.at) / w.wipe) : 1));
  if (!lab.big && !flip && reveal.some(r => r < 1)) {
    // a strip unrolls with its words: as long as the words wiped on so far, so no stretch of strip waits empty
    if (reveal.every(r => r <= 0)) return null;
    const end = Math.max(...lab.words.map((w, i) => (reveal[i] > 0 ? w.x + w.w * reveal[i] : 0)));
    keep = [keep[0], Math.min(keep[1], (2 * lab.padX + end) / lab.W)];
  }
  if (sy < 0.02 || keep[1] - keep[0] < 0.01 || opacity <= 0) return null;
  return { dx, dy: j.dy, angle, scale, sy, opacity, reveal, keep, tear };
};

/** What shows at song time t: each live unit's labels with their states. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; labels: { label: Label; state: LabelState }[] }[] =>
  p.units
    .filter(u => t >= u.from && t < u.to)
    .map(unit => ({
      unit,
      labels: unit.labels.flatMap(label => {
        const state = labelAt(label, t, p.options, p.fps, unit.flip, unit.sweep);
        return state ? [{ label, state }] : [];
      }),
    }))
    .filter(u => u.labels.length);

/** A point of a label (local px) in frame px, at its state. */
export const toFrame = (lab: Label, s: LabelState, x: number, y: number): [number, number] => {
  const lx = (x - lab.W / 2) * s.scale;
  const ly = (y - lab.H / 2) * s.scale * s.sy;
  const a = rad(s.angle);
  return [lab.cx + s.dx + lx * Math.cos(a) - ly * Math.sin(a), lab.cy + s.dy + lx * Math.sin(a) + ly * Math.cos(a)];
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows (wiped on, or partly), the upright box
 * around the part of it that shows, turned, scaled and jittered as it is at that moment. The strips, their ticks and
 * tape are decoration, not text, so they have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ labels }) =>
    labels.flatMap(({ label: lab, state: s }) =>
      lab.words.flatMap((w, i) => {
        const shown = s.reveal[i];
        if (shown <= 0) return [];
        const x0 = Math.max(lab.padX + w.x, s.keep[0] * lab.W);
        const x1 = Math.min(lab.padX + w.x + w.w * shown, s.keep[1] * lab.W);
        if (x1 - x0 < 1) return [];
        const corners = [
          toFrame(lab, s, x0, lab.padY),
          toFrame(lab, s, x1, lab.padY),
          toFrame(lab, s, x0, lab.padY + lab.size),
          toFrame(lab, s, x1, lab.padY + lab.size),
        ];
        const xs = corners.map(c => c[0]);
        const ys = corners.map(c => c[1]);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return [{ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, text: w.text }];
      }),
    ),
  );
