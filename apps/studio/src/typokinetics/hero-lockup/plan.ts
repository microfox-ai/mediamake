// hero-lockup's plan: each phrase of a line is one lockup, its hero word huge and its small connecting words tucked tiny
// round it, in the line's own reading order. Lockups replace each other with one quick pass (a sideways whip with a
// direction blur, a colour shape that covers the old one and uncovers the new, or a cut). Worked out once from the
// lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx draws `liveAt(plan, t)`.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, HANDOVERS, PICKS, PLACES, SPLITS, type Options } from './options.ts';

/** A piece of text in a lockup, at rest, in frame pixels: the hero word or a row of small words. */
export type Piece = { text: string; x: number; y: number; w: number; size: number; hero: boolean };
/** A handover pass: from `from` to `to`, moving `dir` (1 left to right, -1 right to left). */
export type Pass = { from: number; to: number; dir: 1 | -1 };
/** One lockup: its pieces, its centre (it grows about it), when it arrives and when it is gone. */
export type Lockup = {
  id: string;
  lineId: string;
  pieces: Piece[];
  cx: number;
  cy: number;
  /** When it arrives: its pass in runs from here (its first word, or up to LATITUDE before or after it). */
  at: number;
  /** When its first word is sung. */
  sung: number;
  /** The pass that brings it in, or null (a cut). */
  inPass: Pass | null;
  /** When its exit starts; with no pass out (a cut) it is gone here. */
  exitFrom: number;
  outPass: Pass | null;
  /** When nothing of it shows any more. */
  to: number;
};
export type StylePlan = { lockups: Lockup[]; passes: Pass[]; o: Options; region: Region; fps: number };
/** A plan's input, with the hero's own measure (its own font); the small words' measure is used when there is none. */
export type HeroInput = PlanInput<Options> & { measureHero?: Measure };

/** Where the song is faster than reading, a lockup is still whole at least this long. */
export const MIN_UP = 0.25;
/** How far a lockup may arrive ahead of its first word, or stay into the next one's time (the next arriving late). */
export const LATITUDE = 0.2;
/** A phrase's reading time: 0.3 s and 0.12 s a word. */
export const readOf = (words: number) => 0.3 + 0.12 * words;
/** The pass in for a lockup with `gap` seconds to its next: the option, at most a third of that gap, at least 2 frames. */
const passFor = (o: { pass: number }, gap: number, fps: number) => Math.max(2 / fps, Math.min(o.pass, gap / 3));

/**
 * When a lockup that is whole from `whole` starts to leave: as the next lockup arrives (`nextAt`) when that comes before
 * its solo hold is over, else at the end of its solo hold (its reading time, at least a second, never long after its
 * line's `end`). The join decision and the exit both use it, so a piece is never judged on a time it would not get.
 */
export const leaveAt = (whole: number, read: number, end: number, nextAt: number, o: { hold: number; pass: number }): number => {
  const ideal = Math.min(Math.max(end, whole + Math.max(1, read)) + o.hold, Math.max(end, whole + read) + 1.5 + o.hold);
  return nextAt < ideal + o.pass ? nextAt : ideal;
};
/** Most words in a phrase lockup (a joined one may hold more). */
const MAX_WORDS = 5;
/** Rows of small words sit this many times their size apart. */
const PITCH = 1.1;
/** How far a whip moves a lockup, as a share of the region's width. */
const WHIP = 0.55;
/** A cut's arrival: a quick settle from this scale, over CUT_SETTLE seconds. */
const CUT_POP = 1.06;
const CUT_SETTLE = 0.1;
/** The wipe shape's lean (x per y) and the waves on its edges (a share of the region's height). */
export const WIPE_LEAN = -0.3;
export const WIPE_WAVE = 0.035;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const easeIn = (p: number) => p * p;
const easeOut = (p: number) => 1 - (1 - p) * (1 - p);
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    hero: { ...o.hero, weight: within(o.hero.weight, 100, 900, DEFAULTS.hero.weight) },
    filler: {
      ...o.filler,
      weight: within(o.filler.weight, 100, 900, DEFAULTS.filler.weight),
      ratio: within(o.filler.ratio, 0.25, 0.8, DEFAULTS.filler.ratio),
      opacity: within(o.filler.opacity, 0.4, 1, DEFAULTS.filler.opacity),
    },
    size: within(o.size, 0.1, 0.6, DEFAULTS.size),
    pick: inList(PICKS, o.pick, DEFAULTS.pick),
    split: inList(SPLITS, o.split, DEFAULTS.split),
    place: inList(PLACES, o.place, DEFAULTS.place),
    handover: inList(HANDOVERS, o.handover, DEFAULTS.handover),
    pass: within(o.pass, 0.067, 0.4, DEFAULTS.pass),
    push: within(o.push, 0, 0.15, DEFAULTS.push),
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.05 * Math.min(region.width, region.height), region.width / 6, region.height / 6);

/** The hero's colour: the option, else the video's hero colour, else the style's own warm red (never the words' white). */
export const DEFAULT_HERO = '#ff5a36';
export const heroColourOf = (o: Options, colours?: { hero?: string }): string => o.hero.colour || colours?.hero || DEFAULT_HERO;
/** The wipe shape's colour: the option, else the video's accent, else the hero's colour. */
export const shapeColourOf = (o: Options, colours?: { hero?: string; accent?: string }): string => o.shape || colours?.accent || heroColourOf(o, colours);

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
/** Small connecting words: never picked as the hero while a line has another word. */
const STOP = new Set(
  'a an the and or but nor so yet of to in on at by for from with as into onto over under up down out off i im ive id ill me my mine you youre your yours we our us he him his she her it its they them their is am are was were be been being do does did have has had will would can could shall should may might must not no yes just that this these those there here then than what when where who why how all oh ooh yeah hey la na'.split(
    ' ',
  ),
);
const isContent = (w: string) => !STOP.has(norm(w)) && [...norm(w)].length >= 3;

/** Which of a line's words its htmlText marks with <b>; a line whose words are all marked counts as having none. */
export const marksOf = (line: LyricLine, words: string[]): boolean[] => {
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
  let out: boolean[];
  if (marked.length === words.length) out = marked;
  else {
    // the words of the html differ from the line's: mark the line's words that match a marked word
    const set = new Set<string>();
    for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].replace(/<[^>]*>/g, ' ').split(/\s+/)) if (norm(w)) set.add(norm(w));
    out = words.map(w => set.has(norm(w)));
  }
  return out.every(Boolean) ? none : out;
};

/**
 * The hero among the words from `a` to `b` (exclusive), limited to `allowed` when given: the longest marked word (with
 * `marks`), else the longest word that is not a small connecting word, else the longest. A later word wins a tie.
 */
export const heroIn = (words: string[], marks: boolean[], a: number, b: number, pick: Options['pick'], allowed?: (i: number) => boolean): number => {
  const longest = (ok: (i: number) => boolean) => {
    let best = -1;
    for (let i = a; i < b; i++) if ((!allowed || allowed(i)) && ok(i) && (best < 0 || [...norm(words[i])].length >= [...norm(words[best])].length)) best = i;
    return best;
  };
  if (pick === 'marks') {
    const marked = longest(i => marks[i]);
    if (marked >= 0) return marked;
  }
  const content = longest(i => isContent(words[i]));
  return content >= 0 ? content : longest(() => true);
};

/**
 * A long line cut into phrases of 1 to 5 words, each round one hero: as few as reads well, 3 or 4 words a phrase by
 * choice, a phrase with a word worth making the hero, at most one marked word, and cut after a comma or a stop rather
 * than across one. A line of 5 words or fewer is one phrase.
 */
export const phrasesOf = (words: string[], marks: boolean[]): [number, number][] => {
  const n = words.length;
  if (n <= MAX_WORDS) return [[0, n]];
  const cost = (a: number, b: number) => {
    const len = b - a;
    let c = 1 + (len === 1 ? 0.8 : len === 2 ? 0.3 : len === 5 ? 0.3 : 0);
    let content = false;
    let marked = 0;
    for (let i = a; i < b; i++) {
      if (isContent(words[i])) content = true;
      if (marks[i]) marked++;
      if (i < b - 1 && /[,.;:!?]$/.test(words[i])) c += 0.8;
    }
    if (!content) c += 1.5;
    if (marked > 1) c += 1.2 * (marked - 1);
    if (/[,.;:!?]$/.test(words[b - 1])) c -= 0.3;
    return c;
  };
  const best = Array(n + 1).fill(Infinity);
  const from = Array(n + 1).fill(0);
  best[0] = 0;
  for (let b = 1; b <= n; b++)
    for (let len = 1; len <= MAX_WORDS && len <= b; len++) {
      const c = best[b - len] + cost(b - len, b);
      if (c < best[b] - 1e-9) {
        best[b] = c;
        from[b] = b - len;
      }
    }
  const out: [number, number][] = [];
  for (let b = n; b > 0; b = from[b]) out.unshift([from[b], b]);
  return out;
};

/** A card of a line: its words from `a` to `b` (exclusive) and its hero (an index into the line's words), or -1 for none. */
type Card = { a: number; b: number; hero: number };

/** The cards of a line, by the split: whole phrases, the hero apart from the small words, or a word a card. */
const cardsOf = (words: string[], marks: boolean[], o: Options): Card[] => {
  const phrases = phrasesOf(words, marks).map(([a, b]) => ({ a, b, hero: heroIn(words, marks, a, b, o.pick) }));
  if (o.split === 'phrase') return phrases;
  const out: Card[] = [];
  for (const p of phrases) {
    if (o.split === 'word') for (let i = p.a; i < p.b; i++) out.push({ a: i, b: i + 1, hero: i === p.hero ? i : -1 });
    else {
      if (p.hero > p.a) out.push({ a: p.a, b: p.hero, hero: -1 });
      out.push({ a: p.hero, b: p.hero + 1, hero: p.hero });
      if (p.hero + 1 < p.b) out.push({ a: p.hero + 1, b: p.b, hero: -1 });
    }
  }
  return out;
};

/** The words in rows no wider than `width`, each row as full as it can be (a word wider than `width` is a row alone). */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows;
};

type Laid = { pieces: Piece[]; w: number; h: number };

/**
 * A lockup laid out at hero size H (small words at F), its pieces from the block's top left: the small words before
 * the hero above it or to its left, those after it below it or to its right, so it reads top to bottom, left to right.
 * In `tuck` and `stack` a row of capitals sits a little into the empty room above and below the hero's capitals.
 */
const layAt = (pre: string[], hero: string | null, post: string[], H: number, F: number, o: Options, width: number, measure: Measure, measureHero: Measure): Laid => {
  const g = 0.12 * F;
  const tuck = o.caps && hero !== null && o.place !== 'beside' ? Math.min(0.12 * H, 0.4 * F) : 0;
  const hw = hero !== null ? measureHero(hero, H) : 0;
  const rowWidth = o.place === 'beside' && hero !== null ? Math.max(0.3 * width, ...[...pre, ...post].map(w => measure(w, F))) : width;
  const rowsOf = (ws: string[]) => (ws.length ? wrap(ws, rowWidth, F, measure).map(text => ({ text, w: measure(text, F) })) : []);
  const before = rowsOf(pre);
  const after = rowsOf(post);
  const colH = (rows: unknown[]) => (rows.length ? rows.length * PITCH * F - (PITCH - 1) * F : 0);
  const pieces: Piece[] = [];
  if (hero === null) {
    // only small words: centred rows
    const rows = [...before, ...after];
    const w = Math.max(0, ...rows.map(r => r.w));
    rows.forEach((r, i) => pieces.push({ text: r.text, x: (w - r.w) / 2, y: i * PITCH * F, w: r.w, size: F, hero: false }));
    return { pieces, w, h: colH(rows) };
  }
  if (o.place === 'beside') {
    const gx = 0.3 * F;
    const lw = Math.max(0, ...before.map(r => r.w));
    const rw = Math.max(0, ...after.map(r => r.w));
    const h = Math.max(H, colH(before), colH(after));
    const heroX = lw + (lw ? gx : 0);
    pieces.push({ text: hero, x: heroX, y: (h - H) / 2, w: hw, size: H, hero: true });
    before.forEach((r, i) => pieces.push({ text: r.text, x: lw - r.w, y: (h - colH(before)) / 2 + i * PITCH * F, w: r.w, size: F, hero: false }));
    const rx = heroX + hw + gx;
    after.forEach((r, i) => pieces.push({ text: r.text, x: rx, y: (h - colH(after)) / 2 + i * PITCH * F, w: r.w, size: F, hero: false }));
    return { pieces: pieces.sort((a, b) => a.x - b.x), w: rx - (rw ? 0 : gx) + rw, h };
  }
  const w = Math.max(hw, ...before.map(r => r.w), ...after.map(r => r.w));
  const heroX = (w - hw) / 2;
  let y = 0;
  before.forEach(r => {
    const x = o.place === 'stack' ? (w - r.w) / 2 : clamp(heroX, 0, w - r.w);
    pieces.push({ text: r.text, x, y, w: r.w, size: F, hero: false });
    y += PITCH * F;
  });
  if (before.length) y += g - (PITCH - 1) * F - tuck;
  pieces.push({ text: hero, x: heroX, y, w: hw, size: H, hero: true });
  y += H;
  if (after.length) y += g - tuck;
  after.forEach(r => {
    const x = o.place === 'stack' ? (w - r.w) / 2 : clamp(heroX + hw - r.w, 0, w - r.w);
    pieces.push({ text: r.text, x, y, w: r.w, size: F, hero: false });
    y += PITCH * F;
  });
  if (after.length) y -= (PITCH - 1) * F;
  return { pieces, w, h: y };
};

/**
 * The lockup at the largest hero size that fits the box: the hero as big as `size` allows and no wider than the box,
 * the small words `ratio` of it but never below the floor (0.045 of the region's shorter side, and 0.25 of the
 * hero). When it does not fit, the hero gets smaller first (the lockup loses contrast before the small words get
 * unreadable); only when hero and small words are one size does it all get smaller together.
 */
const fit = (pre: string[], hero: string | null, post: string[], o: Options, box: { width: number; height: number }, floor: number, measure: Measure, measureHero: Measure): Laid => {
  const Hmax = o.size * Math.min(box.width, box.height);
  const fits = (l: Laid) => l.w <= box.width + 1e-6 && l.h <= box.height + 1e-6;
  if (hero === null) {
    let F = Math.max(floor, o.filler.ratio * Hmax);
    let l = layAt(pre, null, post, F, F, o, box.width, measure, measureHero);
    for (let i = 0; i < 200 && !fits(l) && F > 1; i++) l = layAt(pre, null, post, F, (F *= 0.95), o, box.width, measure, measureHero);
    return l;
  }
  let H = Math.min(Hmax, box.height);
  // no wider than the box: start at the size the hero fills it
  const hw = measureHero(hero, H);
  if (hw > box.width) H *= box.width / hw;
  const smallOf = (h: number) => Math.min(h, Math.max(o.filler.ratio * h, floor));
  let l = layAt(pre, hero, post, H, smallOf(H), o, box.width, measure, measureHero);
  for (let i = 0; i < 300 && !fits(l) && H > 1; i++) {
    H *= 0.96;
    // the floor holds while the hero is bigger than it; past that both shrink together
    const F = H > floor ? smallOf(H) : Math.max(o.filler.ratio * H, H);
    l = layAt(pre, hero, post, H, F, o, box.width, measure, measureHero);
  }
  return l;
};

/**
 * A lockup for each phrase of each line with text. A line of 2 to 5 words is one phrase; a longer line is cut into
 * phrases of 1 to 5 words round their heroes, which follow each other at their word times (spread evenly over the line
 * when it has none), and only where each phrase gets its reading time (0.3 s and 0.12 s a word) whole; else the pieces
 * are joined. A lockup arrives at its first word (up to LATITUDE before or after it, to give it or the one before its
 * reading time), is whole once its pass in is over, and holds (growing by `push`) until the next one arrives: then one
 * pass takes it off and brings the next in. Where the song is faster than reading, each is still whole MIN_UP (its pass
 * in gets shorter). With nothing close behind it holds for its reading time (about a second for a short phrase), never
 * long after its line ends, then leaves in a pass of its own. Nothing shows before 0 s or on the song's last frame. An
 * option of the wrong kind falls back to its default.
 */
export const plan = (input: HeroInput): StylePlan => {
  const { lines, region, options, manifest, fps, measure } = input;
  const measureHero = input.measureHero ?? measure;
  const o = resolve(options);
  const edge = edgeOf(region);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  // room for the push: the lockup is laid out to fit the box at its largest
  const grow = 1 + o.push;
  const inner = { width: box.width / grow, height: box.height / grow };
  const floor = 0.045 * Math.min(region.width, region.height);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);

  type Draft = { id: string; lineId: string; laid: Laid; sung: number; end: number; read: number; seed: number };
  const drafts: Draft[] = [];
  /** When a line's first word is sung (its word times, else its start). */
  const firstSung = (l: LyricLine) => Math.max(l.start, Number.isFinite(l.words?.[0]?.start) ? l.words[0].start : l.start);
  shown.forEach((line, li) => {
    // the next line's first lockup comes no earlier than its first word, and may be pushed up to LATITUDE after it
    const nextLine = shown[li + 1];
    const nextLineAt = nextLine ? firstSung(nextLine) + LATITUDE : Infinity;
    const raw = line.text.split(/\s+/).filter(Boolean);
    const n = raw.length;
    const disp = raw.map(w => {
      // a trailing comma or semicolon and straight or curly double quotes are left off; a stop, ! and ? stay
      const clean = w.replace(/["\u201c\u201d]/g, '').replace(/[,;:]+$/, '') || w;
      return o.caps ? clean.toLocaleUpperCase() : clean;
    });
    const marks = marksOf(line, raw);
    const timed = line.words?.length === n && line.words.every(w => Number.isFinite(w.start));
    let last = line.start;
    const sungAt = raw.map((_, i) => {
      const t = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / n;
      last = clamp(Math.max(last, t), line.start, Math.max(line.start, line.end));
      return last;
    });
    let cards = cardsOf(raw, marks, o);
    // a line is cut only where each piece gets its reading time whole: from its first word past its pass in, to where
    // it really leaves (leaveAt: the next piece's first word, or for the last piece the next line's first lockup or its
    // own solo hold); a piece that does not joins its neighbour (the next, or the one before for the last)
    const short = (k: number) => {
      const sung = sungAt[cards[k].a];
      const last = k + 1 >= cards.length;
      const nextAt = last ? nextLineAt : sungAt[cards[k + 1].a];
      const read = readOf(cards[k].b - cards[k].a);
      const whole = sung + (o.handover === 'cut' ? 0 : passFor(o, nextAt - sung, fps));
      return leaveAt(whole, read, last ? line.end : nextAt, nextAt, o) - whole < read - 1e-9;
    };
    for (let guard = 0; guard < 200 && cards.length > 1; guard++) {
      const k = cards.findIndex((_, i) => short(i));
      if (k < 0) break;
      const j = k + 1 < cards.length ? k + 1 : k - 1;
      const [p, q] = [cards[Math.min(k, j)], cards[Math.max(k, j)]];
      const heroes = new Set([p.hero, q.hero].filter(h => h >= 0));
      const hero = o.split === 'phrase' ? heroIn(raw, marks, p.a, q.b, o.pick) : heroes.size ? heroIn(raw, marks, p.a, q.b, o.pick, i => heroes.has(i)) : -1;
      cards = [...cards.slice(0, Math.min(k, j)), { a: p.a, b: q.b, hero }, ...cards.slice(Math.max(k, j) + 1)];
    }
    cards.forEach((c, k) => {
      const words = disp.slice(c.a, c.b);
      const h = c.hero >= c.a && c.hero < c.b ? c.hero - c.a : -1;
      const laid = fit(h >= 0 ? words.slice(0, h) : words, h >= 0 ? words[h] : null, h >= 0 ? words.slice(h + 1) : [], o, inner, floor, measure, measureHero);
      const end = k + 1 < cards.length ? sungAt[cards[k + 1].a] : line.end;
      drafts.push({ id: `${line.id}:${c.a}`, lineId: line.id, laid, sung: Math.max(0, sungAt[c.a]), end, read: readOf(c.b - c.a), seed: hash(`${line.id}|${c.a}|${line.text}`) });
    });
  });
  drafts.sort((a, b) => a.sung - b.sung);
  // two lockups sung together (overlapping lines): the later one in the list stands for both
  const kept = drafts.filter((d, i) => !(drafts[i + 1] && drafts[i + 1].sung - d.sung < 1 / fps));

  // when each arrives (its pass in starts) and how long that pass takes. Each starts at its first word; where one would
  // not be whole for its reading time before the next arrives, it arrives earlier and the next later, half each, each
  // at most LATITUDE from its own first word and never before 0 s. Run over the whole song a few times, so a shortfall
  // is shared with the lockups round it that have time to spare and is never pushed on beyond them.
  const cut = o.handover === 'cut';
  const lens = kept.map((d, i) => (cut ? 0 : passFor(o, (kept[i + 1]?.sung ?? Infinity) - d.sung, fps)));
  const at = kept.map(d => d.sung);
  const lo = kept.map(d => Math.max(0, d.sung - LATITUDE));
  const hi = kept.map(d => Math.max(0, d.sung + LATITUDE));
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i + 1 < kept.length; i++) {
      const short = lens[i] + kept[i].read - (at[i + 1] - at[i]);
      if (short <= 1e-6) continue;
      const back = Math.min(short / 2, at[i] - lo[i]);
      const on = Math.min(short - back, hi[i + 1] - at[i + 1]);
      const back2 = Math.min(short - back - on, at[i] - back - lo[i]);
      if (back + on + back2 < 1e-6) continue;
      at[i] -= back + back2;
      at[i + 1] += on;
      moved = true;
    }
    if (!moved) break;
  }
  // never out of order: each arrives after the one before (by a frame at least)
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 1 / fps);
  // where the song's pace is faster than reading, every lockup is still whole MIN_UP: its pass in gets shorter
  kept.forEach((_, i) => {
    if (i + 1 < kept.length && lens[i] > 0) lens[i] = Math.max(1 / fps, Math.min(lens[i], at[i + 1] - at[i] - MIN_UP));
  });

  const lockups: Lockup[] = [];
  const passes: Pass[] = [];
  const passOf = (from: number, len: number, seed: number): Pass => ({ from, to: from + len, dir: seed % 2 === 0 ? 1 : -1 });
  let handIn: Pass | null = null;
  kept.forEach((d, i) => {
    const a = at[i];
    const whole = a + lens[i];
    const nextAt = i + 1 < kept.length ? at[i + 1] : Infinity;
    let inPass: Pass | null = handIn ?? (cut ? null : passOf(a, lens[i], d.seed));
    if (inPass && inPass.from < 0) inPass = null;
    let exitFrom: number;
    let outPass: Pass | null;
    const leave = leaveAt(whole, d.read, d.end, nextAt, o);
    if (leave === nextAt) {
      exitFrom = Math.max(a + 1 / fps, nextAt);
      outPass = cut ? null : passOf(exitFrom, lens[i + 1], kept[i + 1].seed);
      handIn = outPass;
    } else {
      exitFrom = leave;
      outPass = cut ? null : passOf(exitFrom, o.pass, d.seed + 1);
      handIn = null;
    }
    let to = outPass ? outPass.to : exitFrom;
    to = Math.min(to, songEnd);
    exitFrom = Math.min(exitFrom, to);
    if (to - a < 1 / fps) {
      handIn = null;
      return;
    }
    if (inPass && !passes.includes(inPass)) passes.push(inPass);
    if (outPass) passes.push(outPass);
    const bx = box.x + (box.width - d.laid.w) / 2;
    const by = box.y + (box.height - d.laid.h) / 2;
    lockups.push({
      id: d.id,
      lineId: d.lineId,
      pieces: d.laid.pieces.map(p => ({ ...p, x: bx + p.x, y: by + p.y })),
      cx: bx + d.laid.w / 2,
      cy: by + d.laid.h / 2,
      at: a,
      sung: d.sung,
      inPass,
      exitFrom,
      outPass,
      to,
    });
  });
  return { lockups, passes, o, region, fps };
};

/** The wipe shape's edge at a pass's progress: where it crosses the region's middle row, for its leading or trailing edge. */
const wipeEdge = (region: Region, pass: Pass, p: number, lead: boolean): number => {
  const reach = Math.abs(WIPE_LEAN) * region.height * 0.5 + WIPE_WAVE * region.height + 4;
  const [a, b] = pass.dir === 1 ? [region.x - reach, region.x + region.width + reach] : [region.x + region.width + reach, region.x - reach];
  // a band about a third of the way across: it has covered the old lockup by 0.7 of the pass and uncovers the new from 0.3
  const q = lead ? clamp(p / 0.7) : clamp((p - 0.3) / 0.7);
  return a + (b - a) * easeInOut(q);
};

/** An edge's x at frame height y: leaning, with a few soft waves. */
export const edgeX = (region: Region, c: number, y: number, seed: number): number =>
  c + WIPE_LEAN * (y - (region.y + region.height / 2)) + WIPE_WAVE * region.height * Math.sin((y - region.y) / (0.22 * region.height) + (seed % 7));

/** How much of a lockup the wipe leaves: the side ahead of the leading edge (the old one) or behind the trailing edge (the new). */
export type Keep = { c: number; side: 'ahead' | 'behind'; dir: 1 | -1; seed: number };
/** A lockup as it is at a moment: its sideways move, scale, opacity, the move of the last frame (its blur), and the wipe's cut. */
export type Pose = { dx: number; scale: number; opacity: number; smear: number; keep: Keep | null };

/** A pass's progress at song time t, 0 to 1. */
const progress = (pass: Pass, t: number) => (pass.to > pass.from ? clamp((t - pass.from) / (pass.to - pass.from)) : 1);

/** The whip's sideways move at progress p: coming in it decelerates from `dir` × the reach, going out it speeds off the other way. */
const whipIn = (pass: Pass, reach: number, p: number) => pass.dir * reach * (1 - easeOut(p));
const whipOut = (pass: Pass, reach: number, p: number) => -pass.dir * reach * easeIn(p);

/** A lockup's pose at song time t, or null when it does not show. */
export const poseAt = (p: StylePlan, l: Lockup, t: number): Pose | null => {
  const start = l.inPass ? Math.min(l.at, l.inPass.from) : l.at;
  if (t < start || t >= l.to) return null;
  const o = p.o;
  const reach = WHIP * p.region.width;
  const dt = 1 / p.fps;
  // the hold's slow push, from its arrival to its exit
  const life = Math.max(0.5, l.exitFrom - l.at);
  let scale = 1 + o.push * clamp((t - l.at) / life);
  let dx = 0;
  let smear = 0;
  let opacity = 1;
  let keep: Keep | null = null;
  const moveAt = (s: number) => {
    let x = 0;
    if (l.inPass && s < l.inPass.to) x += whipIn(l.inPass, reach, progress(l.inPass, s));
    if (l.outPass && s > l.outPass.from) x += whipOut(l.outPass, reach, progress(l.outPass, s));
    return x;
  };
  if (o.handover === 'whip') {
    dx = moveAt(t);
    smear = dx - moveAt(t - dt);
    if (l.inPass && t < l.inPass.to) {
      const q = progress(l.inPass, t);
      opacity *= clamp(q / 0.5);
      scale *= 1 + 0.12 * (1 - easeOut(q));
    }
    if (l.outPass && t > l.outPass.from) opacity *= 1 - progress(l.outPass, t);
  } else if (o.handover === 'wipe') {
    if (l.outPass && t >= l.outPass.from) keep = { c: wipeEdge(p.region, l.outPass, progress(l.outPass, t), true), side: 'ahead', dir: l.outPass.dir, seed: hash(`${l.outPass.from}`) };
    else if (l.inPass && t < l.inPass.to) keep = { c: wipeEdge(p.region, l.inPass, progress(l.inPass, t), false), side: 'behind', dir: l.inPass.dir, seed: hash(`${l.inPass.from}`) };
  } else if (t < l.at + CUT_SETTLE) {
    scale *= CUT_POP + (1 - CUT_POP) * easeOut(clamp((t - l.at) / CUT_SETTLE));
  }
  if (opacity <= 0) return null;
  return { dx, scale, opacity, smear, keep };
};

/** The wipe shapes that show at song time t: each pass's band between its trailing and leading edge. */
export const shapesAt = (p: StylePlan, t: number): { trail: number; lead: number; pass: Pass; seed: number }[] =>
  p.o.handover !== 'wipe'
    ? []
    : p.passes
        .filter(s => t >= s.from && t < s.to)
        .map(s => {
          const q = progress(s, t);
          return { trail: wipeEdge(p.region, s, q, false), lead: wipeEdge(p.region, s, q, true), pass: s, seed: hash(`${s.from}`) };
        });

/** The lockups that show at song time t, with their poses. */
export const liveAt = (p: StylePlan, t: number): { lockup: Lockup; pose: Pose }[] =>
  p.lockups.flatMap(lockup => {
    const pose = poseAt(p, lockup, t);
    return pose ? [{ lockup, pose }] : [];
  });

/** A piece as it is drawn at a pose: moved and scaled about the lockup's centre, in frame pixels. */
export const placed = (l: Lockup, pose: Pose, piece: Piece) => ({
  x: l.cx + (piece.x - l.cx) * pose.scale + pose.dx,
  y: l.cy + (piece.y - l.cy) * pose.scale,
  w: piece.w * pose.scale,
  h: piece.size * pose.scale,
});

/**
 * What the style draws at song time t, in frame pixels: one box a piece of text (the hero, or a row of small words) that
 * shows, moved and scaled as it is at that moment, cut to the part the wipe leaves and to the region (RegionClip cuts what
 * is drawn there); the whip's blur and the wipe's shape are not text and have no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const r = p.region;
  return liveAt(p, t).flatMap(({ lockup, pose }) =>
    lockup.pieces.flatMap(piece => {
      const b = placed(lockup, pose, piece);
      let x0 = b.x;
      let x1 = b.x + b.w;
      if (pose.keep) {
        const k = pose.keep;
        const xs = [b.y, b.y + b.h / 2, b.y + b.h].map(y => edgeX(r, k.c, y, k.seed));
        const wave = WIPE_WAVE * r.height;
        const lo = Math.min(...xs) - wave;
        const hi = Math.max(...xs) + wave;
        // the side the wipe leaves: ahead of the leading edge, behind the trailing one, in the pass's direction
        const right = (k.side === 'ahead') === (k.dir === 1);
        if (right) x0 = Math.max(x0, lo);
        else x1 = Math.min(x1, hi);
      }
      x0 = Math.max(x0, r.x);
      x1 = Math.min(x1, r.x + r.width);
      const y0 = Math.max(b.y, r.y);
      const y1 = Math.min(b.y + b.h, r.y + r.height);
      if (x1 - x0 < 1 || y1 - y0 < 1) return [];
      return [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: piece.text }];
    }),
  );
};
