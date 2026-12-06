// text-ring's plan: the phrases are set one after another round a shape (a drum, a ring, a ball, a climbing ring or a
// square path), and the shape turns all the time, in steps tied to the song: each step brings the phrase being sung round
// to the front by the time it is sung, the shape slows there and keeps turning slowly while the phrase is read (level at
// the middle of its hold), then speeds on into the next step, never stopping between. The front phrase is white and the
// biggest; the phrases already sung stay grey and smaller beside it as they turn away (round the back of the ring, ball and
// helix, mirrored, as a real ring of text shows them; over the top of the drum, flatter and dimmer the further round they
// are); a phrase never comes round again. Worked out once from the lines; pure,
// with no JSX, so it is tested in node with a stand-in measure. index.tsx draws `viewAt(plan, t)` with CSS 3D transforms.
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, DIRECTIONS, PATHS, type Options } from './options.ts';
import { apply, FACE, scale, type Geometry, type M4, mul, outline, poseOf, project, scaled, STEP, tiltOf, translate, unitGeometry, visOf } from './shape.ts';

/** How far a phrase may show before its first word is sung, or come whole after it. */
export const LATITUDE = 0.2;
/** Where the song is faster than reading, a phrase is still whole at least this long. */
export const MIN_UP = 0.25;
/** A phrase's reading time: 0.3 s and 0.12 s a word. */
export const readOf = (words: number) => 0.3 + 0.12 * words;
/** Words this far apart or more are never in one phrase on screen. */
export const FAR = 0.5;
/** A phrase never takes a later line's words that would then show more than this long before they are sung. */
export const EARLY = 0.4;
/** A turn shortens to this (each half) for a phrase's reading time, and below it only for its 0.25 s whole. */
const VISIBLE_HALF = 0.12;
/** Seconds the last phrase before a gap takes to turn away round the back. */
export const EXIT = 0.5;
/** The next phrase turns to the front only when it comes within this long of the end of the line before; else the shape clears and starts again. */
export const RUN_GAP = 1.6;
/** Through a hold the shape turns at most this many degrees each side of facing (the drum less: DRUM_DRIFT of a step). */
export const DRIFT_MAX = 24;
const DRUM_DRIFT = 0.38;
/** Between two holds the shape still turns at least this share of the way from one phrase to the next. */
const MIN_ROLL = 0.24;
/** The phrases already sung are drawn at this share of their size (the drum's rows; the ring's, ball's and helix's phrases). */
export const GREY_SCALE = { cylinder: 0.75, ring: 0.88, sphere: 0.88, helix: 0.88, square: 1 } as const;
/** One phrase's size is at most this many times the one before or after it. */
export const SIZE_STEP = 1.25;
/** At most this many phrases already sung are drawn behind the front one. */
export const KEEP = 3;
/** How far round the shape a phrase starts when it comes from behind (and goes when it leaves), degrees. */
const ENTRY = 70;

const DEG = Math.PI / 180;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Gentle in and out. */
export const smooth = (p0: number) => {
  const p = clamp(p0);
  return p * p * (3 - 2 * p);
};
const smoother = (p0: number) => {
  const p = clamp(p0);
  return p * p * p * (p * (6 * p - 15) + 10);
};

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    font: o.font.trim() || DEFAULTS.font,
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    size: within(o.size, 0.05, 0.3, DEFAULTS.size),
    path: inList(PATHS, o.path, DEFAULTS.path),
    tilt: within(o.tilt, 0, 40, DEFAULTS.tilt),
    speed: within(o.speed, 0, 40, DEFAULTS.speed),
    turn: within(o.turn, 0.07, 1, DEFAULTS.turn),
    others: within(o.others, 0, 0.6, DEFAULTS.others),
    direction: inList(DIRECTIONS, o.direction, DEFAULTS.direction),
    hold: within(o.hold, 0, 3, DEFAULTS.hold),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region): number => Math.min(0.04 * Math.min(region.width, region.height), region.width / 6, region.height / 6);

/** A letter (or a whole word, in a script that joins its letters) on its row: its text, centre from the row's middle, width. */
export type Letter = { text: string; u: number; w: number };
export type Row = { letters: Letter[]; width: number; y: number };
/** One phrase on the shape, and when the shape turns to it and away. */
export type Unit = {
  id: string;
  lineIds: string[];
  text: string;
  size: number;
  rows: Row[];
  /** Half its extent round the shape, in the shape's turning measure. */
  half: number;
  /** When its first word is sung, its last word, and the end of its last line. */
  sung: number;
  lastSung: number;
  end: number;
  /** Where it faces the viewer, in the shape's turning measure. */
  slot: number;
  /** Its turn to the front: from `start` (no earlier than LATITUDE before its first word) to `ready`. */
  start: number;
  ready: number;
  /** When the turn away from it starts (the next phrase's start, or its run's exit). */
  leave: number;
  /** Its drift while held: from −A to +A at `rate`, in the shape's turning measure. */
  A: number;
  rate: number;
  run: number;
};
/** A stretch of singing: its phrases turn round one shape; after its last, the shape turns on and clears. */
export type Run = { units: number[]; exitFrom: number; gone: number };
export type StylePlan = { units: Unit[]; runs: Run[]; o: Options; g: Geometry; cx: number; cy: number; sign: 1 | -1; enter: number; fps: number };

const graphemes = (s: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s];
};
/** Marks a piece of a word in a script written without spaces (Chinese, Japanese): it sits on its row with no space before it. */
const GLUE = '\u0001';
/** Words as one text: a glued piece follows the word before with no space. */
const joinWords = (ws: string[]) => ws.join(' ').replace(new RegExp(` ${GLUE}`, 'g'), '').replace(new RegExp(GLUE, 'g'), '');
/** Han, kana: written without spaces, so a line of them breaks between any two letters. */
const unspaced = (w: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w);
/** A word in a script whose letters join (Indic, Arabic, Hebrew, Thai...) is drawn whole, never letter by letter. */
const joins = (w: string) => /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Common}\p{Script=Inherited}]/u.test(w);

/** A row's words as letters at a size, centred on the row's middle. */
const rowOf = (words: string[], size: number, y: number, measure: Measure): Row => {
  const text = joinWords(words);
  const width = measure(text, size);
  const letters: Letter[] = [];
  let before = '';
  words.forEach((w0, i) => {
    const glued = w0.startsWith(GLUE);
    const w = glued ? w0.slice(1) : w0;
    if (i && !glued) before += ' ';
    const pieces = joins(w) ? [w] : graphemes(w);
    let inWord = '';
    for (const piece of pieces) {
      const left = measure(before + inWord, size);
      const right = measure(before + inWord + piece, size);
      if (piece.trim()) letters.push({ text: piece, u: (left + right) / 2 - width / 2, w: Math.max(0, right - left) });
      inWord += piece;
    }
    before += w;
  });
  return { letters, width, y };
};

/** How a phrase's words sit at the biggest size the shape allows: one row, or on the sphere two when that keeps them big. */
const layoutOf = (words: string[], g: Geometry, measure: Measure): { lines: string[][]; size: number } => {
  const at100 = (ws: string[]) => Math.max(1e-6, measure(joinWords(ws), 100));
  const one = Math.min(g.S, (g.W * 100) / at100(words));
  if (g.path !== 'sphere' || words.length < 2) return { lines: [words], size: one };
  // two rows on the sphere, each at its own latitude (a little narrower than the equator)
  const narrow = Math.cos(Math.asin(Math.min(0.95, g.rows / 2 / g.R)));
  let best = { lines: [words], size: one };
  for (let c = 1; c < words.length; c++) {
    const size = Math.min(g.S, (g.W * narrow * 100) / Math.max(at100(words.slice(0, c)), at100(words.slice(c))));
    if (size > best.size * (words.length >= 3 ? 0.85 : 1.05) && (best.lines.length === 1 || size > best.size)) best = { lines: [words.slice(0, c), words.slice(c)], size };
  }
  return best;
};

/** Cuts of n words into k pieces, as even as can be by length, a cut moved by one to sit after a comma or a stop. */
const cutsOf = (words: string[], k: number): [number, number][] => {
  const n = words.length;
  const lens = words.map(w => [...w].length + (w.startsWith(GLUE) ? -1 : 1));
  const total = lens.reduce((a, b) => a + b, 0);
  const cuts: number[] = [];
  let acc = 0;
  let i = 0;
  for (let p = 1; p < k; p++) {
    while (i < n && acc + lens[i] / 2 < (p * total) / k) acc += lens[i++];
    let c = Math.max((cuts.at(-1) ?? 0) + 1, Math.min(n - (k - p), i));
    const stop = (j: number) => j > 0 && j < n && /[,.;:!?]$/.test(words[j - 1]);
    if (!stop(c)) {
      if (stop(c + 1) && c + 1 <= n - (k - p)) c += 1;
      else if (stop(c - 1) && c - 1 > (cuts.at(-1) ?? 0)) c -= 1;
    }
    cuts.push(c);
  }
  const edges = [0, ...cuts, n];
  return edges
    .slice(1)
    .map((b, j) => [edges[j], b] as [number, number])
    .filter(([a, b]) => b > a);
};

/** A line, or a piece of a long one: its words as drawn, when each is sung, and when its singing ends. */
type Atom = { lineId: string; words: string[]; sung: number[]; end: number };

/**
 * The phrases, the shape's turns and the runs for the whole song. Each line with text is a phrase, or, where it would be
 * too small to read on its row or arc, phrases cut at a comma or its middle (joined back where a piece would not have its
 * reading time and the whole still fits). Lines that come faster than a phrase can be turned to and read are joined on one
 * row, but only where a phrase would otherwise be whole for under 0.25 s, never across a gap of 0.5 s and never so that a
 * later line's words show more than 0.4 s before they are sung. Each phrase's turn runs from up to LATITUDE before its
 * first word to up to LATITUDE after it, shorter where the phrase before must still be read (its exit first, then its own
 * entrance), down to 2 frames. Parts of a score: a run ends before the next line another part draws, by LATITUDE and a
 * frame. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region);
  const inner = { width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const minSide = Math.min(region.width, region.height);
  const floor = 0.045 * minSide;
  const cap = Math.max(floor, o.size * minSide);
  const sign: 1 | -1 = o.direction === 'back' ? -1 : 1;
  const cut = 2 / fps;

  // ---- the shape, sized so that every letter it can show is inside the region at any turn
  let g = unitGeometry(o.path, o.tilt);
  let k = 1;
  for (let i = 0; i < 6; i++) {
    const b = outline(g, sign);
    k = Math.min(inner.width / (b.x1 - b.x0), inner.height / (b.y1 - b.y0), cap / g.S);
    if (g.path !== 'cylinder') break;
    // the drum's rows as wide as the region allows at that scale
    g = { ...g, W: clamp((g.W * inner.width) / k / (b.x1 - b.x0), 0.3, 5) };
  }
  const box = outline(g, sign);
  k = Math.min(inner.width / (box.x1 - box.x0), inner.height / (box.y1 - box.y0), cap / g.S);
  const cx = region.x + region.width / 2 - (k * (box.x0 + box.x1)) / 2;
  const cy = region.y + region.height / 2 - (k * (box.y0 + box.y1)) / 2;
  g = scaled(g, k);
  // a phrase is cut where it would be smaller than this on its row (never smaller than the floor if it can help it)
  const smallest = Math.min(g.S, Math.max(1.2 * floor, 0.4 * g.S));
  const sizeOf = (words: string[]) => layoutOf(words, g, measure).size;

  // ---- lines into atoms (a line, or the pieces of a long one)
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const atoms: Atom[] = [];
  for (const line of shown) {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const nw = raw.length;
    const timed = line.words?.length === nw && line.words.every(w => Number.isFinite(w.start));
    let last = Math.max(0, line.start);
    const wordAt = raw.map((_, i) => {
      const t = timed ? line.words[i].start : line.start + (i * (line.end - line.start)) / nw;
      last = clamp(Math.max(last, t), Math.max(0, line.start), Math.max(0, line.start, line.end));
      return last;
    });
    // the words as drawn; a word in a script written without spaces is cut into its letters (glued, punctuation kept
    // with the letter before), each sung in turn through the word's time, so a long line of it can break
    const disp: string[] = [];
    const sungAt: number[] = [];
    raw.forEach((w, i) => {
      const clean0 = w.replace(/["“”]/g, '').replace(/[,;:]+$/, '') || w;
      const clean = o.caps ? clean0.toLocaleUpperCase() : clean0;
      const until = i + 1 < nw ? wordAt[i + 1] : Math.max(wordAt[i], line.end);
      const pieces: string[] = [];
      if (unspaced(clean) && !joins(clean)) for (const gr of graphemes(clean)) pieces.length && /^\p{P}+$/u.test(gr) ? (pieces[pieces.length - 1] += gr) : pieces.push(gr);
      else pieces.push(clean);
      pieces.forEach((pc, j) => {
        disp.push(j ? GLUE + pc : pc);
        sungAt.push(wordAt[i] + ((until - wordAt[i]) * j) / pieces.length);
      });
    });
    const n = disp.length;
    let pieces: [number, number][] = [[0, n]];
    for (let parts = 1; parts <= n; parts++) {
      pieces = cutsOf(disp, parts);
      if (pieces.every(([a, b]) => sizeOf(disp.slice(a, b)) >= smallest - 1e-9)) break;
    }
    // a piece too quick to read joins the next where the two still fit above the floor
    for (let guard = 0; guard < 50 && pieces.length > 1; guard++) {
      const j = pieces.findIndex(
        ([a, b], i) => i + 1 < pieces.length && sungAt[pieces[i + 1][0]] - sungAt[a] - 2 * VISIBLE_HALF < readOf(b - a) && sizeOf(disp.slice(a, pieces[i + 1][1])) >= floor,
      );
      if (j < 0) break;
      pieces = [...pieces.slice(0, j), [pieces[j][0], pieces[j + 1][1]], ...pieces.slice(j + 2)];
    }
    pieces.forEach(([a, b], i) =>
      atoms.push({
        lineId: line.id,
        words: disp.slice(a, b),
        sung: sungAt.slice(a, b),
        end: i + 1 < pieces.length ? sungAt[pieces[i + 1][0]] : Math.max(line.end, sungAt[b - 1]),
      }),
    );
  }
  atoms.sort((a, b) => a.sung[0] - b.sung[0]);

  // ---- atoms into phrases on screen: a phrase takes the next atom only while it would otherwise be whole for under
  // MIN_UP (with its turns at their shortest visible), never across FAR, never a word shown over EARLY before it is sung
  type Draft = { atoms: Atom[]; aCap: number };
  const drafts: Draft[] = [];
  for (let i = 0; i < atoms.length; ) {
    const d: Draft = { atoms: [atoms[i]], aCap: LATITUDE };
    let j = i + 1;
    while (j < atoms.length) {
      const first = d.atoms[0].sung[0];
      const next = atoms[j];
      const lastSung = d.atoms.at(-1)!.sung.at(-1)!;
      if (next.sung[0] - first - 2 * VISIBLE_HALF >= MIN_UP) break;
      if (next.sung[0] - lastSung >= FAR) break;
      const x = next.sung[0] - first;
      if (x > EARLY - 1 / fps) break;
      if (sizeOf([...d.atoms.flatMap(a => a.words), ...next.words]) < smallest - 1e-9) break;
      d.atoms.push(next);
      d.aCap = Math.min(LATITUDE, EARLY - x);
      j++;
    }
    drafts.push(d);
    i = j;
  }

  // ---- parts of a score: a phrase's run ends by the next line of the song (any part's) after its last line when that line
  // is another part's; with no song lines (manifest.lyrics empty) there is no bound
  const ownIds = new Set(lines.map(l => l.id));
  const song = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim()).sort((a, b) => a.start - b.start);
  const boundOf = (lineId: string): number => {
    const own = lines.find(l => l.id === lineId);
    if (!own || !song.length) return Infinity;
    const next = song.find(l => l.start > own.start + 1e-9 && l.id !== lineId);
    return next && !ownIds.has(next.id) ? next.start - LATITUDE - 1 / fps : Infinity;
  };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;

  // ---- the units, laid out: each at the biggest size it fits, then held to SIZE_STEP of the ones either side, so the
  // front phrase never jumps from small to big (a size only ever shrinks here, so every phrase still fits)
  const lays = drafts.map(d => layoutOf(d.atoms.flatMap(a => a.words), g, measure));
  const sizes = lays.map(l => l.size);
  for (let i = 1; i < sizes.length; i++) sizes[i] = Math.min(sizes[i], SIZE_STEP * sizes[i - 1]);
  for (let i = sizes.length - 2; i >= 0; i--) sizes[i] = Math.min(sizes[i], SIZE_STEP * sizes[i + 1]);
  const units: Unit[] = drafts.map((d, i) => {
    const words = d.atoms.flatMap(a => a.words);
    const lay = { ...lays[i], size: sizes[i] };
    const rowsY = lay.lines.length === 2 ? [-g.rows / 2, g.rows / 2] : [0];
    const rows = lay.lines.map((ws, r) => rowOf(ws, lay.size, rowsY[r], measure));
    const width = Math.max(...rows.map(r => r.width));
    const half =
      g.path === 'cylinder'
        ? STEP / 2
        : g.path === 'square'
          ? width / 2
          : Math.max(...rows.map(r => r.width / 2 / (g.R * Math.cos(Math.asin(clamp(r.y / g.R, -0.95, 0.95)))))) / DEG;
    const sung = d.atoms.map(a => a.sung).flat();
    return {
      id: `u${i}`,
      lineIds: [...new Set(d.atoms.map(a => a.lineId))],
      text: joinWords(words),
      size: lay.size,
      rows,
      half,
      sung: sung[0],
      lastSung: sung.at(-1)!,
      end: d.atoms.at(-1)!.end,
      slot: 0,
      start: 0,
      ready: 0,
      leave: 0,
      A: 0,
      rate: 0,
      run: 0,
    };
  });

  // ---- runs: the next phrase turns to the front when it comes soon after the line before and no other part's line is between
  const runs: Run[] = [];
  units.forEach((u, i) => {
    const prev = units[i - 1];
    const fresh = !prev || u.sung - prev.end > RUN_GAP || boundOf(prev.lineIds.at(-1)!) < u.sung;
    if (fresh) runs.push({ units: [], exitFrom: 0, gone: 0 });
    u.run = runs.length - 1;
    runs[runs.length - 1].units.push(i);
  });

  // ---- each run's turns: up to half the turn before the first word and half after, shortened where the phrase before
  // must be read (its exit first, then its entrance): to VISIBLE_HALF for its reading time, to a frame for its MIN_UP
  const half = Math.min(LATITUDE, o.turn / 2);
  const aOf = units.map((u, i) => Math.min(half, drafts[i].aCap, u.sung));
  const bOf = units.map(() => half);
  const shrink = (k: number, target: number, floorTo: number) => {
    const whole = () => units[k].sung - aOf[k] - (units[k - 1].sung + bOf[k - 1]);
    if (whole() < target) aOf[k] = Math.max(Math.min(aOf[k], floorTo), aOf[k] - (target - whole()));
    if (whole() < target) bOf[k - 1] = Math.max(Math.min(bOf[k - 1], floorTo), bOf[k - 1] - (target - whole()));
  };
  for (const run of runs)
    for (let q = 1; q < run.units.length; q++) {
      const k = run.units[q];
      shrink(k, readOf(units[k - 1].text.split(' ').length), VISIBLE_HALF);
      shrink(k, MIN_UP, 1 / fps);
      // faster than two frames: no time whole, but never late and never two turns at once
      if (units[k].sung - aOf[k] < units[k - 1].sung + bOf[k - 1]) bOf[k - 1] = Math.max(0, units[k].sung - aOf[k] - units[k - 1].sung);
      if (units[k].sung - aOf[k] < units[k - 1].sung + bOf[k - 1]) aOf[k] = Math.max(0, units[k].sung - units[k - 1].sung - bOf[k - 1]);
    }
  // a run that must be gone by another part's line: its last phrase comes whole sooner, so it is whole MIN_UP and turns
  // away before that line (counted on the frames drawn)
  runs.forEach(run => {
    const k = run.units.at(-1)!;
    const bound = boundOf(units[k].lineIds.at(-1)!);
    if (Number.isFinite(bound)) bOf[k] = clamp(bound - cut - MIN_UP - units[k].sung, 1 / fps, bOf[k]);
  });
  units.forEach((u, i) => {
    u.start = Math.max(0, u.sung - aOf[i]);
    u.ready = Math.max(u.start, u.sung + bOf[i]);
  });

  // ---- each run's end: the last phrase stays its reading time (a second at least) and `hold` after it is sung, then
  // turns away; never past the song's end, another part's next line or the next run's first turn
  runs.forEach((run, r) => {
    const last = units[run.units.at(-1)!];
    const nextStart = runs[r + 1] ? units[runs[r + 1].units[0]].start : Infinity;
    const bound = Math.min(songEnd, boundOf(last.lineIds.at(-1)!), nextStart);
    let exitFrom = Math.max(last.ready + Math.max(readOf(last.text.split(' ').length), 1), last.end + o.hold);
    let len = EXIT;
    if (exitFrom + len > bound) len = Math.max(cut, bound - exitFrom);
    if (exitFrom + len > bound) {
      // the hold gives way (its last phrase was made whole MIN_UP before this where the song allows); the bound is never
      // passed: nothing of the run is drawn on a frame at or after it
      exitFrom = Math.max(0, bound - cut);
      len = Math.max(0, bound - exitFrom);
    }
    run.exitFrom = exitFrom;
    run.gone = exitFrom + len;
  });

  // ---- places round the shape and the drift of each hold
  const gap = (a: Unit, b: Unit) => {
    if (g.path === 'square') return a.half + 1.1 * (a.size + b.size) + b.half;
    return a.half + b.half + (0.6 * (a.size + b.size)) / g.R / DEG;
  };
  const enter = g.path === 'cylinder' ? STEP : g.path === 'square' ? 2 * g.R : ENTRY;
  // degrees of drift in the shape's turning measure (the square's is px along its path)
  const perDeg = g.path === 'square' ? (8 * g.R) / 360 : 1;
  const spacing = (i: number) => (g.path === 'cylinder' ? STEP : gap(units[i - 1], units[i]));
  for (const run of runs) {
    run.units.forEach((i, q) => {
      const u = units[i];
      u.slot = q === 0 ? 0 : units[i - 1].slot + sign * spacing(i);
      u.leave = q + 1 < run.units.length ? units[i + 1].start : run.exitFrom;
      const hold = Math.max(0, u.leave - u.ready);
      // how far it may turn either side of facing and stay whole: the square's phrase never round its corners, the
      // drum's row less than half a step, the others' every letter within FACE
      const room =
        g.path === 'square'
          ? Math.max(0, g.R - u.half - 0.6 * u.size)
          : g.path === 'cylinder'
            ? DRUM_DRIFT * STEP
            : Math.max(0, FACE - 2 - (g.path === 'sphere' && u.rows.length > 1 ? 9 : 0) - u.half);
      // and the turn between two holds is still a step of at least MIN_ROLL
      const roll = Math.min(q > 0 ? spacing(i) : Infinity, q + 1 < run.units.length ? spacing(i + 1) : Infinity) * (0.5 - MIN_ROLL / 2);
      u.A = Math.min(DRIFT_MAX * perDeg, (o.speed * perDeg * hold) / 2, room, roll);
      u.rate = hold > 0 ? (2 * u.A) / hold : 0;
    });
  }
  return { units, runs, o, g, cx, cy, sign, enter, fps };
};

/** A place the shape's turn passes through: at time t it is at x, turning at v (both in its turning measure). */
type Key = { t: number; x: number; v: number };
const keysOf = new WeakMap<Run, Key[]>();
/**
 * The turn's keys for a run: it comes in from `enter` before the first phrase's place; through each hold it turns steadily
 * from A before the phrase's place to A after it (level at the hold's middle), at the hold's rate; it leaves the last
 * phrase on to `enter` past it. Between two holds it speeds up and slows again, starting at the rate it held at, so it
 * never stops between phrases.
 */
const keys = (p: StylePlan, run: Run): Key[] => {
  const known = keysOf.get(run);
  if (known) return known;
  const { sign } = p;
  const first = p.units[run.units[0]];
  const ks: Key[] = [{ t: first.start, x: first.slot - sign * p.enter, v: 0 }];
  const push = (k: Key) => {
    const last = ks.at(-1)!;
    if (k.t > last.t + 1e-9) ks.push(k);
    else ks[ks.length - 1] = { ...k, t: last.t };
  };
  for (const i of run.units) {
    const u = p.units[i];
    const leave = Math.min(u.leave, run.gone);
    if (leave > u.ready + 1e-9) {
      push({ t: u.ready, x: u.slot - sign * u.A, v: sign * u.rate });
      push({ t: leave, x: u.slot - sign * u.A + sign * u.rate * (leave - u.ready), v: sign * u.rate });
    } else push({ t: u.ready, x: u.slot, v: 0 });
  }
  const last = p.units[run.units.at(-1)!];
  if (run.gone > ks.at(-1)!.t + 1e-9) push({ t: run.gone, x: last.slot + sign * p.enter, v: 0 });
  // a key's speed is never so high that the curve would overshoot the next key (or the one before)
  for (let i = 0; i + 1 < ks.length; i++) {
    const d = (ks[i + 1].x - ks[i].x) / (ks[i + 1].t - ks[i].t);
    const cap = (v: number) => (Math.sign(v) === Math.sign(d) || v === 0 ? Math.sign(d) * Math.min(Math.abs(v), 3 * Math.abs(d)) : 0);
    ks[i] = { ...ks[i], v: i === 0 ? ks[i].v : Math.abs(cap(ks[i].v)) < Math.abs(ks[i].v) ? cap(ks[i].v) : ks[i].v };
    ks[i + 1] = { ...ks[i + 1], v: cap(ks[i + 1].v) };
  }
  // the exit leaves at the speed it reached, easing on as it fades
  if (ks.length >= 2 && run.gone > run.exitFrom) {
    const e = ks.at(-1)!;
    const b = ks.at(-2)!;
    e.v = (e.x - b.x) / (e.t - b.t);
  }
  keysOf.set(run, ks);
  return ks;
};
/** Where the shape has turned to at song time t, in its turning measure, for a run: a smooth curve through its keys. */
export const turnAt = (p: StylePlan, run: Run, t: number): number => {
  const ks = keys(p, run);
  if (t <= ks[0].t) return ks[0].x;
  if (t >= ks.at(-1)!.t) return ks.at(-1)!.x;
  let i = 0;
  while (i + 2 < ks.length && ks[i + 1].t <= t) i++;
  const [a, b] = [ks[i], ks[i + 1]];
  const h = b.t - a.t;
  const s = (t - a.t) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * a.x + (s3 - 2 * s2 + s) * h * a.v + (-2 * s3 + 3 * s2) * b.x + (s3 - s2) * h * b.v;
};

/** How much a phrase is the front one at t, 0 to 1: rising as it turns in, falling as the next turns in. */
const frontAt = (p: StylePlan, run: Run, q: number, t: number): number => {
  const u = p.units[run.units[q]];
  if (t < u.start) return 0;
  let f = u.ready > u.start ? smooth((t - u.start) / (u.ready - u.start)) : 1;
  const next = run.units[q + 1] !== undefined ? p.units[run.units[q + 1]] : undefined;
  if (next && t >= next.start) f *= 1 - (next.ready > next.start ? smooth((t - next.start) / (next.ready - next.start)) : 1);
  return f;
};

/** How strongly a phrase shows at t, before where it sits on the shape: rising as it turns in, white while it is the front one, grey once the next has turned in. */
export const strengthAt = (p: StylePlan, run: Run, q: number, t: number): number => {
  const u = p.units[run.units[q]];
  if (t < u.start || t >= run.gone) return 0;
  let s = u.ready > u.start ? smooth((t - u.start) / (u.ready - u.start)) : 1;
  const next = run.units[q + 1] !== undefined ? p.units[run.units[q + 1]] : undefined;
  if (next && t >= next.start) s = lerp(1, p.o.others, next.ready > next.start ? smooth((t - next.start) / (next.ready - next.start)) : 1);
  if (t >= run.exitFrom) s *= 1 - (run.gone > run.exitFrom ? smooth((t - run.exitFrom) / (run.gone - run.exitFrom)) : 1);
  return s;
};

/** A letter as drawn: its transform from the stage's centre (its box's top left at the origin), size, strength and the angle it faces at. */
export type Glyph = { text: string; m: M4; w: number; h: number; alpha: number; facing: number };
export type Drawn = { unit: Unit; glyphs: Glyph[] };

/** What shows at song time t: each phrase that shows, oldest first, with its letters that show. */
export const viewAt = (p: StylePlan, t: number): Drawn[] => {
  const out: Drawn[] = [];
  const { g } = p;
  const tilt = tiltOf(g);
  for (const run of p.runs) {
    const first = p.units[run.units[0]];
    if (t < first.start || t >= run.gone) continue;
    const at0 = turnAt(p, run, t);
    let c = 0;
    run.units.forEach((i, q) => {
      if (p.units[i].start <= t) c = q;
    });
    run.units.forEach((i, q) => {
      if (q > c || q < c - KEEP) return;
      const u = p.units[i];
      const s = strengthAt(p, run, q, t);
      if (s <= 0) return;
      // the front phrase at its size, the ones before it smaller (it grows as it turns in)
      const k = lerp(GREY_SCALE[g.path], 1, frontAt(p, run, q, t));
      const glyphs: Glyph[] = [];
      for (const row of u.rows) {
        const lat = Math.asin(clamp(row.y / g.R, -0.95, 0.95));
        for (const l of row.letters) {
          const lu = k * l.u;
          let at = u.slot - at0;
          if (g.path === 'ring' || g.path === 'helix') at += lu / g.R / DEG;
          else if (g.path === 'sphere') at += lu / (g.R * Math.cos(lat)) / DEG;
          else if (g.path === 'square') at += lu;
          const pose = poseOf(g, at, g.path === 'cylinder' ? lu : 0, row.y);
          const alpha = s * visOf(g, p.sign * at, pose.facing, pose.corner, u.size);
          // too faint to see: not drawn
          if (alpha < 0.04) continue;
          const m = mul(mul(mul(tilt, pose.m), scale(k)), translate(-l.w / 2, -u.size / 2, 0));
          glyphs.push({ text: l.text, m, w: l.w, h: u.size, alpha, facing: pose.facing });
        }
      }
      if (glyphs.length) out.push({ unit: u, glyphs });
    });
  }
  return out;
};

/** A letter's box on the screen, in frame pixels. */
export const boxOf = (p: StylePlan, gl: Glyph): TextBox => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [a, b] of [
    [0, 0],
    [gl.w, 0],
    [0, gl.h],
    [gl.w, gl.h],
  ]) {
    const [x, y] = project(apply(gl.m, a, b, 0), p.g.F);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x: p.cx + x0, y: p.cy + y0, w: x1 - x0, h: y1 - y0, text: gl.text };
};

/**
 * Whether a phrase is whole at t, read from what is drawn: every one of its letters shows at 0.9 of full strength or more
 * and faces within FACE degrees of the viewer.
 */
export const wholeAt = (p: StylePlan, u: Unit, t: number): boolean => {
  const d = viewAt(p, t).find(x => x.unit === u);
  const count = u.rows.reduce((n, r) => n + r.letters.length, 0);
  return !!d && d.glyphs.length === count && d.glyphs.every(gl => gl.alpha >= 0.9 && gl.facing <= FACE);
};

/**
 * What the style draws at song time t, in frame pixels: one box a letter that shows (a whole word in a script that joins
 * its letters), the upright box round it as it sits on the turned shape in perspective; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => viewAt(p, t).flatMap(d => d.glyphs.map(gl => boxOf(p, gl)));

