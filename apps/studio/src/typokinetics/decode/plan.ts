// decode's plan: which line shows when, where each letter sits, and when each letter scrambles, lands and (when the
// line leaves) scrambles away. Worked out once from the lines; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx draws `letterStateAt` for each letter at the frame.
//
// A line decodes in place: a front crosses it (from the left, the right, the middle or in a scattered order) and each
// letter flips through glyphs for a moment, then lands as itself. When the next line comes while this one is still
// wanted, one pass does both: the old letter at each place scrambles as the front reaches it and lands as the new
// line's letter there (a letter with no partner scrambles away, a new one with no partner scrambles in).
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ALIGNS, DEFAULTS, EXITS, FOLLOWS, GLYPH_SETS, SCRAMBLES, WAVES, type Options } from './options.ts';

/** What kind of letter it is, so a scrambling letter shows glyphs of its own kind. `keep` (spaces, marks) never scrambles. */
export type Kind = 'upper' | 'lower' | 'digit' | 'other' | 'keep';
export type Letter = {
  /** The letter as it is drawn when it has landed (after capitals). */
  ch: string;
  kind: Kind;
  row: number;
  /** Its slot in frame pixels: the width the real letter takes, which a scrambling glyph is centred in. */
  x: number;
  y: number;
  w: number;
  seed: number;
  /** For an `other` letter (Telugu, Japanese ...): the line's own letters of that kind, shuffled, to scramble with. */
  pool: string[];
  /** The scramble starts, and it has landed as itself. */
  inFrom: number;
  inLand: number;
  /** The real letter turns into a scramble (the line leaves, or the next line decodes here), and it is gone. */
  outAt: number;
  outEnd: number;
};
export type Row = { text: string; x: number; y: number; w: number; first: number; last: number };
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  letters: Letter[];
  size: number;
  /** The front's crossing time and a letter's scramble time of this line's decode. */
  front: number;
  scrambleFor: number;
  from: number;
  to: number;
  /** When the line is whole and settled, and when it starts to leave (or to be decoded over). */
  settled: number;
  leaves: number;
};
export type StylePlan = { units: Unit[]; options: Options; fps: number };

/** Rows sit this many times the size apart. */
const PITCH = 1.15;
/** Glyphs change on a step of 2 frames at 30 fps, each letter a half step apart from its neighbour. */
const STEP = 1 / 15;
/** The glyphs in a column that a roll or a reel slides through before the real letter. */
const COLUMN = { roll: 4, reels: 8 } as const;
/** The least time a decode (front plus a letter's scramble) takes. */
const MIN_DECODE = 0.32;
/** The shortest the front takes, even when lines come close. */
const MIN_FRONT = 0.15;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 16, 400, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    tracking: within(o.tracking, -0.1, 1, DEFAULTS.tracking),
    align: inList(ALIGNS, o.align, DEFAULTS.align),
    scramble: inList(SCRAMBLES, o.scramble, DEFAULTS.scramble),
    glyphs: inList(GLYPH_SETS, o.glyphs, DEFAULTS.glyphs),
    wave: inList(WAVES, o.wave, DEFAULTS.wave),
    speed: within(o.speed, 0.3, 4, DEFAULTS.speed),
    follow: inList(FOLLOWS, o.follow, DEFAULTS.follow),
    exit: inList(EXITS, o.exit, DEFAULTS.exit),
    hold: within(o.hold, 0, 3, DEFAULTS.hold),
    lead: within(o.lead, 0, 1, DEFAULTS.lead),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

/** The colour of a letter that is changing: the option, else the video's accent, else the style's own violet. */
export const scrambleColourOf = (o: Pick<Options, 'scrambleColour'>, colours?: { accent?: string }): string => o.scrambleColour || colours?.accent || '#8b6bff';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '#@$%&*+=?<>/\\|~^!;:';
const BLOCKS = '█▓▒░▚▞▌▐▀▄■▪';

const segments = (text: string): string[] =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(s => s.segment) : [...text];

export const kindOf = (ch: string): Kind =>
  /^\s/.test(ch)
    ? 'keep'
    : /^\p{Script=Latin}/u.test(ch) && /^\p{Lu}/u.test(ch)
      ? 'upper'
      : /^\p{Script=Latin}/u.test(ch) && /^\p{Ll}/u.test(ch)
        ? 'lower'
        : /^\p{Nd}/u.test(ch)
          ? 'digit'
          : /^[\p{L}\p{M}]/u.test(ch)
            ? 'other'
            : 'keep';

/**
 * The glyph a letter shows on step `step` of its scramble: seeded by the line, the letter and the step, so every
 * render of a frame gives the same one. Like the letter by default (capitals for capitals, digits for digits, the
 * line's own letters for other scripts), or neutral symbols or blocks. Never the real letter.
 */
export const glyphFor = (letter: Pick<Letter, 'ch' | 'kind' | 'seed' | 'pool'>, step: number, set: Options['glyphs']): string => {
  const r = rng(hash(`${letter.seed}|${step}`))();
  const r2 = rng(hash(`${letter.seed}|${step}|b`))();
  const pick = (chars: string | string[]) => {
    const list = typeof chars === 'string' ? [...chars] : chars;
    let i = Math.floor(r * list.length) % list.length;
    if (list[i] === letter.ch) i = (i + 1) % list.length;
    return list[i];
  };
  if (letter.kind === 'keep') return letter.ch;
  if (set === 'blocks') return pick(BLOCKS);
  if (set === 'symbols') return pick(SYMBOLS);
  if (letter.kind === 'other') return letter.pool.length > 1 ? pick(letter.pool) : pick(SYMBOLS);
  // a letter or two in six is a symbol, as in the decoding it is made after
  if (r2 < 0.17) return pick(SYMBOLS);
  return pick(letter.kind === 'upper' ? UPPER : letter.kind === 'lower' ? LOWER : DIGITS);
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

/**
 * How far along the front a letter is, 0 to 1: across its row (from the left, the right or the middle), the rows one
 * after the other from the top, or its own seed for a scattered order.
 */
const fracOf = (wave: Options['wave'], c: Pick<Letter, 'x' | 'w' | 'row' | 'seed'>, rows: Pick<Row, 'x' | 'w'>[]): number => {
  if (wave === 'random') return rng(hash(`front|${c.seed}`))();
  const r = clamp(c.row, 0, rows.length - 1);
  const x0 = rows[r].x;
  const span = Math.max(1, rows[r].w);
  const cx = c.x + c.w / 2;
  const f = wave === 'right' ? 1 - (cx - x0) / span : wave === 'centre' ? Math.abs(cx - (x0 + span / 2)) / (span / 2) : (cx - x0) / span;
  return clamp((r + clamp(f)) / rows.length);
};

type Laid = { line: LyricLine; words: string[]; size: number; rows: Row[]; letters: Letter[]; wordOf: number[]; from: number; read: number };

/**
 * A unit for each line with text. The decode starts a little before the line is sung; the front crosses the line over
 * a quarter to half a second (shorter when the lines come close), each letter scrambling for a few frames before it
 * lands, and the whole line stands settled for at least about 0.3 s and 0.12 s a word when the next line allows. The
 * next line then decodes over it in the same pass (when it comes while this line is still wanted), or the line
 * scrambles away. Word times are used by `follow: 'words'` and never needed. An option of the wrong kind falls back
 * to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const minScramble = 5 / fps;
  // the decode starts `lead` before the line is sung, less when a neighbouring line is close: the spacing between lines
  // is what the reading time comes out of, so the start is not moved earlier than the spacing allows
  const leadOf = (k: number, read: number) => {
    const gaps = [shown[k + 1] && shown[k + 1].start - shown[k].start, k > 0 ? shown[k].start - shown[k - 1].start : undefined].filter((g): g is number => g !== undefined);
    return gaps.length ? o.lead * clamp((Math.min(...gaps) - MIN_DECODE - 0.15) / read) : o.lead;
  };

  const laid: Laid[] = shown.map((line, k) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const words = raw.map(w => (o.caps ? w.toLocaleUpperCase() : w));
    // smaller until the rows fit the box, wrapped again at each size so the rows stay full
    let size = Math.min(o.size, box.height);
    let idx = wrap(words, box.width, size, measure);
    const textOf = (r: number[]) => r.map(k => words[k]).join(' ');
    const widthOf = (r: number[], sz: number) => measure(textOf(r), sz);
    while ((Math.max(...idx.map(r => widthOf(r, size))) > box.width || (idx.length - 1) * size * PITCH + size > box.height) && size > 4) {
      size *= 0.92;
      idx = wrap(words, box.width, size, measure);
    }
    const rowW = idx.map(r => widthOf(r, size));
    const bw = Math.max(...rowW);
    const bh = (idx.length - 1) * size * PITCH + size;
    const by = box.y + (box.height - bh) / 2;
    const lineSeed = hash(`${line.id}|${line.text}`);
    const rows: Row[] = [];
    const letters: Letter[] = [];
    const wordOf: number[] = [];
    // the line's own letters of other scripts, for scrambling them
    const own = [...new Set(segments(words.join(' ')).filter(c => kindOf(c) === 'other'))];
    idx.forEach((r, ri) => {
      const rx = o.align === 'left' ? box.x : box.x + (box.width - rowW[ri]) / 2;
      const ry = by + ri * size * PITCH;
      const first = letters.length;
      let prefix = '';
      r.forEach((k, wi) => {
        const clusters = segments(words[k] + (wi < r.length - 1 ? ' ' : ''));
        for (const ch of clusters) {
          const x0 = measure(prefix, size);
          prefix += ch;
          const w = measure(prefix, size) - x0;
          const i = letters.length;
          const seed = hash(`${lineSeed}|${i}`);
          const pool = kindOf(ch) === 'other' ? own.map(c => [c, rng(hash(`${seed}|${c}`))()] as const).sort((a, b) => a[1] - b[1]).map(c => c[0]) : [];
          letters.push({ ch, kind: kindOf(ch), row: ri, x: rx + x0, y: ry, w, seed, pool, inFrom: 0, inLand: 0, outAt: Infinity, outEnd: Infinity });
          wordOf.push(k);
        }
      });
      rows.push({ text: textOf(r), x: rx, y: ry, w: rowW[ri], first, last: letters.length - 1 });
    });
    return {
      line,
      words,
      size,
      rows,
      letters,
      wordOf,
      from: Math.max(0, line.start - leadOf(k, 0.3 + 0.12 * raw.length)),
      read: 0.3 + 0.12 * raw.length,
    };
  });

  // the decode in: when each letter starts to scramble and when it has landed
  const units: Unit[] = laid.map((l, k) => {
    const next = laid[k + 1];
    const n = Math.max(1, l.letters.filter(c => c.kind !== 'keep').length);
    const wanted0 = { front: clamp(0.22 + 0.008 * n, 0.25, 0.5) / o.speed, scr: 0.26 / o.speed };
    const room = next ? next.from - l.from - l.read : Infinity;
    const target = Math.max(MIN_DECODE, Math.min(wanted0.front + wanted0.scr, room));
    const shrink = Math.min(1, target / (wanted0.front + wanted0.scr));
    const scrambleFor = Math.max(minScramble, wanted0.scr * shrink);
    const front = Math.max(MIN_FRONT, Math.min(wanted0.front * shrink, target - scrambleFor));
    let begins = l.letters.map(c => (c.kind === 'keep' ? -1 : l.from + front * fracOf(o.wave, c, l.rows)));
    let lands = begins.map(b => b + scrambleFor);
    const wt = l.line.words;
    if (o.follow === 'words' && wt.length === l.words.length && wt.length > 0) {
      // each word decodes as it is sung: its letters land across the start of its word
      const raw = l.letters.map((c, i) => {
        const w = wt[l.wordOf[i]];
        const inWord = l.letters.filter((d, j) => l.wordOf[j] === l.wordOf[i] && d.kind !== 'keep');
        const at = inWord.indexOf(c);
        return w.start + 0.12 + (Math.max(0, at) / Math.max(1, inWord.length)) * Math.min(0.3, 0.6 * Math.max(0, w.end - w.start));
      });
      const limit = Math.max(l.from + MIN_DECODE, next ? next.from - l.read : Infinity);
      const last = Math.max(...raw);
      const k2 = last > limit ? (limit - l.from) / Math.max(1e-6, last - l.from) : 1;
      lands = raw.map(r => l.from + Math.max(0, r - l.from) * k2);
      begins = lands.map(t => Math.max(l.from, t - scrambleFor));
      lands = lands.map((t, i) => Math.max(t, begins[i] + 3 / fps));
    }
    l.letters.forEach((c, i) => {
      if (c.kind === 'keep') {
        // a space or a mark is not scrambled: it shows with the next letter (a mark at the end, when the letter before it has landed)
        const nearest = l.letters.findIndex((d, j) => j > i && d.kind !== 'keep');
        const before = l.letters.map((d, j) => (j < i && d.kind !== 'keep' ? j : -1)).filter(j => j >= 0).pop() ?? -1;
        const at = nearest >= 0 ? begins[nearest] : before >= 0 ? lands[before] : l.from;
        c.inFrom = c.inLand = Math.max(l.from, at);
      } else {
        c.inFrom = begins[i];
        c.inLand = lands[i];
      }
    });
    const settled = Math.max(l.from, ...l.letters.map(c => c.inLand));
    return { id: l.line.id, lineId: l.line.id, rows: l.rows, letters: l.letters, size: l.size, front, scrambleFor, from: l.from, to: songEnd, settled, leaves: Infinity };
  });

  // the way out: the next line decodes over it, or it scrambles away on its own
  units.forEach((u, k) => {
    const l = laid[k];
    const next = units[k + 1];
    const ideal = Math.max(l.line.end, u.settled + l.read) + o.hold;
    const handover = !!next && next.from <= ideal + 0.25;
    if (handover) {
      u.leaves = next.from;
      const taken = new Set<number>();
      // the new line's letters take their place over the old: the old one at the same spot stays until the new one starts
      next.letters.forEach(nl => {
        if (nl.kind === 'keep') return;
        let best = -1;
        let bestCost = Infinity;
        u.letters.forEach((ol, i) => {
          if (ol.kind === 'keep' || taken.has(i)) return;
          const dx = Math.abs(ol.x + ol.w / 2 - (nl.x + nl.w / 2));
          const dy = Math.abs(ol.y - nl.y);
          if (dy <= 0.3 * Math.max(u.size, next.size) && dx <= 0.5 * Math.max(ol.w, nl.w) && dx + dy < bestCost) {
            best = i;
            bestCost = dx + dy;
          }
        });
        if (best >= 0) {
          taken.add(best);
          u.letters[best].outAt = u.letters[best].outEnd = nl.inFrom;
        }
      });
      u.letters.forEach((ol, i) => {
        if (taken.has(i)) return;
        // a row of the old line with no row of the new line at its height is gone as the new decode starts, so the two
        // never share a place at different heights; a row at the same height is cut as the front reaches it
        const sameHeight = next.rows.some(r => Math.abs(r.y - ol.y) <= 0.3 * Math.max(u.size, next.size));
        const at = sameHeight ? next.from + next.front * fracOf(o.wave, ol, next.rows) : next.from;
        ol.outAt = at;
        // an old letter with no place in the new line is cut where it stands as the front reaches its row, so it is never
        // drawn off its own row or over a landed letter of the new line
        ol.outEnd = at;
      });
    } else if (o.exit === 'cut') {
      const at = Math.max(u.settled, Math.min(ideal, songEnd));
      u.leaves = at;
      u.letters.forEach(c => (c.outAt = c.outEnd = at));
    } else {
      const front = Math.min(0.3 / o.speed, u.front);
      const scr = Math.max(minScramble, 0.2 / o.speed);
      const exitFrom = Math.max(u.settled, Math.min(ideal, songEnd - front - scr));
      u.leaves = exitFrom;
      u.letters.forEach(c => {
        const at = exitFrom + front * fracOf(o.wave, c, u.rows);
        c.outAt = at;
        c.outEnd = c.kind === 'keep' ? at : at + scr;
      });
    }
    u.to = Math.min(songEnd, Math.max(...u.letters.map(c => c.outEnd), u.from));
  });
  return { units: units.filter(u => u.to - u.from >= 2 / fps), options: o, fps };
};

/** What a letter is at song time t: not there, itself, or changing (`dir` in while it decodes, out while it goes; `p` 0 to 1 through the change). */
export type LetterState = { kind: 'blank' } | { kind: 'real' } | { kind: 'scramble'; dir: 'in' | 'out'; p: number };
export const letterStateAt = (c: Letter, t: number): LetterState =>
  t < c.inFrom
    ? { kind: 'blank' }
    : t < c.inLand
      ? { kind: 'scramble', dir: 'in', p: (t - c.inFrom) / (c.inLand - c.inFrom) }
      : t < c.outAt
        ? { kind: 'real' }
        : t < c.outEnd
          ? { kind: 'scramble', dir: 'out', p: (t - c.outAt) / (c.outEnd - c.outAt) }
          : { kind: 'blank' };

/** The glyph a letter shows at song time t while it changes on a step (the same step, so the same glyph, for every render of a frame). */
export const stepGlyph = (c: Letter, t: number, set: Options['glyphs'], dir: 'in' | 'out'): string => glyphFor(c, Math.floor(t / STEP + (c.seed % 2) * 0.5) * 2 + (dir === 'in' ? 0 : 1), set);

/** A roll or a reel at progress p: the glyphs in view (within 1.3 slot heights; the edges fade), `y` in slot heights from the slot's own place (negative above), and how much shows. */
export type Strip = { items: { ch: string; y: number; real: boolean }[]; alpha: number };
export const stripAt = (c: Letter, p: number, dir: 'in' | 'out', kind: 'roll' | 'reels', set: Options['glyphs']): Strip => {
  const n = COLUMN[kind];
  const e = dir === 'in' ? 1 - (1 - p) ** 3 : p * p;
  const q = dir === 'in' ? n * (1 - e) : n * e;
  const sign = kind === 'roll' ? 1 : -1;
  const items: Strip['items'] = [];
  for (let k = 0; k <= n; k++) {
    const y = sign * (k - n + q);
    if (Math.abs(y) >= 1.3) continue;
    items.push({ ch: k === n ? c.ch : glyphFor(c, 100 + k, set), y, real: k === n });
  }
  return { items, alpha: dir === 'in' ? 1 : clamp(1 - p * p, 0, 1) };
};

/** The units that show at song time t. */
export const liveAt = (p: StylePlan, t: number): Unit[] => p.units.filter(u => t >= u.from && t < u.to);

/**
 * What the style draws at song time t, in frame pixels: one box a row of text that shows at least one letter, the
 * upright box the row is laid out in, carrying the row's real text (the glyphs a letter shows while it changes are how
 * it is drawn, not text of the line).
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(u =>
    u.rows
      .filter(r => u.letters.slice(r.first, r.last + 1).some(c => c.kind !== 'keep' && letterStateAt(c, t).kind !== 'blank'))
      .map(r => ({ x: r.x, y: r.y, w: r.w, h: u.size, text: r.text })),
  );
