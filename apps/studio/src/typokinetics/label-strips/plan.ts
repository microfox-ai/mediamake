// label-strips's plan: each line as one to three small label strips stacked with a slight stagger and tilt, and its key
// word as a big label below. Worked out once from the lines; pure, with no JSX, so it is tested in node with a stand-in
// measure. index.tsx draws `liveAt(plan, t)`.
//
// A strip slides in from a side, then its words wipe on as they are sung. The big word slams in at its own time. While
// a line holds, its strips jitter a pixel or two on a step. The next line's strips slide over it and, in the same pass,
// tear the old ones away from the side they come from (with `flip`, the next line squashes in over the old in place).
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
  from: number;
  landed: number;
  exitFrom: number;
  exitTo: number;
};
export type Unit = { id: string; lineId: string; from: number; to: number; flip: boolean; labels: Label[] };
export type StylePlan = { units: Unit[]; options: Options; fps: number };
/** A plan's input, with the big word's own measure (its own font); the strips' measure is used when there is none. */
export type StripsInput = PlanInput<Options> & { measureBig?: Measure };

/** The big word starts this much bigger and settles: the slam. Its room is kept for it. */
export const SLAM = 1.16;
/** Seconds a word starts to wipe on before it is sung. */
const LEAD = 0.06;
/** Seconds a staggered line stands whole, at least, before the next layer tears it away (when the next line lets it). */
const WHOLE = 0.3;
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

type Geom = {
  size: number;
  rows: { idx: number[]; tw: number; W: number; H: number; padX: number; padY: number; aw: number; ah: number }[];
  big: { B: number; tw: number; W: number; H: number; padX: number; padY: number; aw: number; ah: number } | null;
  gap: number;
  gapBig: number;
  dec: number;
  stag: number;
  totalH: number;
  fits: boolean;
};

/** Each row and the big word laid out at strip size `s`, with the room each takes (turned, jittering, the big word at its slam). */
const geomAt = (s: number, rest: string[], key: string | null, o: Options, box: { width: number; height: number }, measure: Measure, measureBig: Measure): Geom => {
  const padX = 0.32 * s;
  const padY = 0.22 * s;
  const H = s + 2 * padY;
  const jit = o.jitter + 1;
  // what is drawn past the strip's own rectangle: the tape across an end, or the outline's stroke
  const dec = o.edge === 'tape' ? 0.42 * s : 0.06 * s + 1;
  const stag = o.align === 'stagger' ? 0.12 * box.width : 0;
  const textMax = box.width - stag - 2 * (padX + dec + jit) - 0.12 * H;
  const idx = rest.length ? wrap(rest, Math.max(1, textMax), s, measure) : [];
  let fits = true;
  const rows = idx.map(r => {
    const tw = measure(r.map(k => rest[k]).join(' '), s);
    if (tw > textMax) fits = false;
    const W = tw + 2 * padX;
    const a = turned(W + 2 * dec, H + 2 * dec, tiltCap(W, s, o.tilt) + (o.jitter > 0 ? JITTER_TURN : 0));
    return { idx: r, tw, W, H, padX, padY, aw: a.w + 2 * jit, ah: a.h + 2 * jit };
  });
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
  }
  const gap = 0.12 * s;
  const gapBig = 0.16 * s;
  const totalH = rows.reduce((h, r) => h + r.ah, 0) + gap * Math.max(0, rows.length - 1) + (big ? big.ah + (rows.length ? gapBig : 0) : 0);
  if (totalH > box.height) fits = false;
  for (const r of rows) if (r.aw + stag > box.width + 1e-6) fits = false;
  return { size: s, rows, big, gap, gapBig, dec, stag, totalH, fits };
};

/** The size at which the line fits the box: as big as it can be up to the option, in at most three strips while the strips are not under half the size. */
const fitLine = (rest: string[], key: string | null, o: Options, box: { width: number; height: number }, measure: Measure, measureBig: Measure): Geom => {
  let s = Math.min(o.size, box.height);
  let g = geomAt(s, rest, key, o, box, measure, measureBig);
  for (let i = 0; i < 120 && s > 2; i++) {
    if (g.fits && (g.rows.length <= 3 || s <= 0.5 * o.size)) return g;
    s *= 0.94;
    g = geomAt(s, rest, key, o, box, measure, measureBig);
  }
  return g;
};

const teethOf = (r: () => number, depth: number) => Array.from({ length: 5 }, () => depth * (0.15 + 0.85 * r()));

/**
 * A unit for each line with text. Its strips slide in a little before it is sung (one after another, a few frames
 * apart), its words wipe on as sung (word times) or left to right over the first part of its time (none), its key word
 * slams in below at its own time. It holds, whole, at least long enough to read (and about a second for a short line)
 * when the next line allows; then the next line's strips slide over and tear it away in the same pass, or it is torn
 * away by itself. Nothing is left long after a line ends. Word times are not needed. An option of the wrong kind falls
 * back to its default.
 */
export const plan = (input: StripsInput): StylePlan => {
  const { lines, region, options, manifest, fps, measure } = input;
  const measureBig = input.measureBig ?? measure;
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const slideT = clamp(0.22 / o.speed, 3 / fps, 0.6);
  const rowGap = 0.05 / o.speed;
  const wipeT = Math.max(2 / fps, 0.14 / o.speed);
  const slamT = Math.max(2 / fps, 0.12 / o.speed);
  const exitT = clamp(0.3 / o.speed, 3 / fps, 0.7);

  type Laid = { line: LyricLine; labels: Label[]; from: number; span: number; firstAt: number; fullAt: number; read: number; dir: 1 | -1 };
  const laid: Laid[] = shown.map((line, li) => {
    const seed = hash(`${line.id}|${line.text}`);
    const r = rng(seed);
    const raw = line.text.split(/\s+/).filter(Boolean);
    const disp = raw.map(w => (o.caps ? w.toLocaleUpperCase() : w));
    const k = o.big === 'off' ? -1 : keyWordOf(line, raw);
    const restIdx = raw.map((_, i) => i).filter(i => i !== k);
    const rest = restIdx.map(i => disp[i]);
    const g = fitLine(rest, k >= 0 ? disp[k] : null, o, box, measure, measureBig);
    const s = g.size;

    // when each word is sung: its own time, else the line's words spread over the first part of its time
    const dur = Math.max(0, line.end - line.start);
    const timed = line.words?.length === raw.length && line.words.every(w => Number.isFinite(w.start));
    const step = Math.min(0.35, (0.5 * dur) / Math.max(1, raw.length));
    const at = raw.map((_, i) => (timed ? line.words[i].start : line.start + i * step));
    const firstAt = Math.min(...at);

    const nRows = g.rows.length;
    const span = slideT + Math.max(0, nRows - 1) * rowGap;
    const from = Math.max(0, firstAt - slideT);
    const dir: 1 | -1 = (seed + li) % 2 === 0 ? 1 : -1;

    // the block: rows stacked with their stagger, the big word below; set in the box with a little seeded play
    const offs = g.rows.map(() => (o.align === 'stagger' ? g.stag * r() : 0));
    const blockW = Math.max(0, ...g.rows.map((row, i) => row.aw + offs[i]), g.big ? g.big.aw : 0);
    const x0 = o.align === 'stagger' ? box.x + (box.width - blockW) * (0.15 + 0.7 * r()) : o.align === 'left' ? box.x : box.x + (box.width - blockW) / 2;
    // staggered lines take turns high and low in the box, so a line still standing as the next arrives is not under it
    const y0 = box.y + (box.height - g.totalH) * (o.align === 'stagger' ? (li % 2 === 0 ? 0.05 + 0.25 * r() : 0.7 + 0.25 * r()) : 0.5);
    const sign = r() < 0.5 ? -1 : 1;
    const labels: Label[] = [];
    let y = y0;
    g.rows.forEach((row, i) => {
      const left = o.align === 'center' ? x0 + (blockW - row.aw) / 2 : x0 + offs[i];
      const cap = tiltCap(row.W, s, o.tilt);
      const angle = cap * (i % 2 === 0 ? sign : -sign) * (0.55 + 0.45 * r());
      const words: Word[] = row.idx.map((ri, j) => {
        const wi = restIdx[ri];
        const before = j ? measure(`${row.idx.slice(0, j).map(q => rest[q]).join(' ')} `, s) : 0;
        return { text: disp[wi], x: before, w: measure(disp[wi], s), at: at[wi], wipe: wipeT };
      });
      // a strip slides in just before its own first word (all together when the line flips in place), so no strip
      // waits empty for its words
      const rowAt = Math.min(...row.idx.map(ri => at[restIdx[ri]]));
      const lf = o.flip ? from + i * rowGap : Math.max(from + i * rowGap, rowAt - LEAD - slideT);
      const lr = rng(hash(`${seed}|row|${i}`));
      labels.push({
        key: `${line.id}-r${i}`,
        big: false,
        words,
        size: s,
        W: row.W,
        H: row.H,
        padX: row.padX,
        padY: row.padY,
        cx: left + row.aw / 2,
        cy: y + row.ah / 2,
        angle,
        look: o.flip ? ((li + i) % 2 === 0 ? 'knockout' : 'outline') : o.strip,
        tone: o.mix && !o.flip && (i + seed) % 2 === 1 ? 'word' : 'strip',
        edge: o.edge,
        tapeEnd: lr() < 0.5 ? -1 : 1,
        teeth: { left: teethOf(lr, 0.16 * row.H), right: teethOf(lr, 0.16 * row.H) },
        seed: hash(`${seed}|jit|${i}`),
        dir,
        tearDir: dir,
        dist: Math.min(0.45 * region.width, row.W + 0.1 * region.width),
        from: lf,
        landed: lf + slideT,
        exitFrom: Infinity,
        exitTo: Infinity,
      });
      // a word cannot wipe on before its strip has landed
      // a word wipes on a moment before it is sung, never before its strip has landed; a line that flips in place shows
      // all its words as its strips open, so no strip stands empty
      for (const w of words) {
        w.at = o.flip ? lf + slideT / 2 : Math.max(w.at - LEAD, lf + slideT);
        if (o.flip) w.wipe = 0;
      }
      y += row.ah + g.gap;
    });
    if (g.big && k >= 0) {
      const b = g.big;
      if (nRows) y += g.gapBig - g.gap;
      const left = o.align === 'center' ? x0 + (blockW - b.aw) / 2 : o.align === 'left' ? x0 : x0 + (blockW - b.aw) * r();
      const cap = tiltCap(b.W, b.B, o.tilt * 0.8);
      const lr = rng(hash(`${seed}|big`));
      const slamAt = Math.max(at[k], from + 0.5 * slideT);
      labels.push({
        key: `${line.id}-big`,
        big: true,
        words: [{ text: disp[k], x: 0, w: b.tw, at: slamAt, wipe: 0 }],
        size: b.B,
        W: b.W,
        H: b.H,
        padX: b.padX,
        padY: b.padY,
        cx: left + b.aw / 2,
        cy: y + b.ah / 2,
        angle: cap * -sign * (0.5 + 0.5 * r()),
        look: o.big === 'plain' ? 'plain' : 'knockout',
        tone: 'strip',
        edge: o.edge,
        tapeEnd: lr() < 0.5 ? -1 : 1,
        teeth: { left: teethOf(lr, 0.12 * b.H), right: teethOf(lr, 0.12 * b.H) },
        seed: hash(`${seed}|jit|big`),
        dir,
        tearDir: dir,
        dist: 0,
        from: slamAt,
        landed: slamAt + slamT,
        exitFrom: Infinity,
        exitTo: Infinity,
      });
    }
    const fullAt = Math.max(from, ...labels.map(l => Math.max(l.landed, ...l.words.map(w => w.at + w.wipe))));
    return { line, labels, from, span, firstAt, fullAt, read: 0.3 + 0.12 * raw.length, dir };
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
    if (next && next.from < ideal + exitT) {
      // the next layer slides over this one and tears it away in one pass. A staggered line sits clear of the next
      // (high, then low), so it may stand a little into the next line's arrival: whole for a moment after its last word,
      // and torn as the next line's first word comes on. Stacked in one place (left, center, flip), it goes as the next comes.
      const late = o.align === 'stagger' && !o.flip ? Math.min(l.fullAt + WHOLE, next.firstAt + 0.18) : -Infinity;
      exitFrom = Math.max(next.from + (o.flip ? 0 : 0.35 * slideT), late, l.from + 2 / fps);
      to = exitFrom + Math.max(o.flip ? 3 / fps : 0.2, next.span);
      // never three layers at once: gone by the time the one after next arrives
      const after = laid[i + 2];
      if (after) {
        to = Math.min(to, Math.max(after.from, exitFrom + 3 / fps));
        exitFrom = Math.min(exitFrom, to - 3 / fps);
      }
      tearDir = next.dir;
    } else {
      exitFrom = ideal;
      to = ideal + exitT;
    }
    to = Math.min(to, songEnd);
    if (to - l.from < 2 / fps) return;
    exitFrom = Math.min(exitFrom, to);
    const n = l.labels.length;
    const E = to - exitFrom;
    // labels tear one after another inside the exit, the first first
    const each = n > 1 ? 0.7 * E : E;
    l.labels.forEach((lab, j) => {
      lab.exitFrom = exitFrom + (n > 1 ? (j * (E - each)) / (n - 1) : 0);
      lab.exitTo = Math.min(to, lab.exitFrom + each);
      lab.tearDir = tearDir;
    });
    units.push({ id: l.line.id, lineId: l.line.id, from: l.from, to, flip: o.flip, labels: l.labels });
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

/** A label's state at song time t, or null when it does not show. */
export const labelAt = (lab: Label, t: number, o: Options, fps: number, flip: boolean): LabelState | null => {
  if (t < lab.from || t >= lab.exitTo) return null;
  const j = jitterAt(lab, t, o, fps);
  let dx = j.dx;
  let sy = 1;
  let scale = 1;
  let opacity = 1;
  const inSpan = lab.landed - lab.from;
  if (lab.big) {
    const p = inSpan > 0 ? clamp((t - lab.from) / inSpan) : 1;
    scale = 1 + (SLAM - 1) * (1 - easeOut(p));
    opacity = clamp(p / 0.3);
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
    if (flip && !lab.big) {
      sy *= 1 - easeIn(span > 0 ? clamp((t - lab.exitFrom) / (span / 2)) : 1);
    } else {
      tear = span > 0 ? easeIn(clamp((t - lab.exitFrom) / span)) : 1;
      keep = lab.tearDir === 1 ? [tear, 1] : [0, 1 - tear];
    }
  }
  const reveal = lab.words.map(w => (t < w.at ? 0 : w.wipe > 0 ? clamp((t - w.at) / w.wipe) : 1));
  if (!lab.big && !flip && reveal.some(r => r < 1)) {
    // a strip unrolls with its words: a short tab while it slides in, then as long as the words wiped on so far, so
    // no stretch of strip waits empty for its words
    const end = Math.max(0.3 * lab.size, ...lab.words.map((w, i) => (reveal[i] > 0 ? w.x + w.w * reveal[i] : 0)));
    keep = [keep[0], Math.min(keep[1], (2 * lab.padX + end) / lab.W)];
  }
  if (sy < 0.02 || keep[1] - keep[0] < 0.01 || opacity <= 0) return null;
  return { dx, dy: j.dy, angle: lab.angle + j.da, scale, sy, opacity, reveal, keep, tear };
};

/** What shows at song time t: each live unit's labels with their states. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; labels: { label: Label; state: LabelState }[] }[] =>
  p.units
    .filter(u => t >= u.from && t < u.to)
    .map(unit => ({
      unit,
      labels: unit.labels.flatMap(label => {
        const state = labelAt(label, t, p.options, p.fps, unit.flip);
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
