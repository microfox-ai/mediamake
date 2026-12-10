// scene-captions' plan: small captions set by places in the picture, a new place for each caption, like film credits.
// Pure, with no JSX, so it is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
//
// The plan is worked out in two passes. The timeline (which words make a caption, which captions share a place, which
// place each takes and when it comes and goes) needs no measure: it estimates the text's width, so the video's picture
// (the optional camera, `pictureOf`, which is given only the lines) works out the same places as the drawing. The
// layout then sets each caption's rows with the real measure on the side of its place that has room.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import { PART_LEAD } from '../sections.ts';
import type { Measure, PictureState, PlanInput, Region, TextBox } from '../types.ts';
import { CASES, DEFAULTS, DEFAULT_PLACES, ENTERS, type Options } from './options.ts';

/** A word is never sung this long after the one before it in the same caption; a pause this long starts a new caption. */
export const PAUSE = 0.5;
/** Lines starting less than this apart are a fast run: they stack as rows at one place instead of each taking a new place. */
export const FAST = 0.6;
/** At most this many captions stack at one place, and in at most this many rows. */
export const MAX_STACK = 3;
export const MAX_ROWS = 4;
/** A caption is set in at most this many rows. */
export const CAPTION_ROWS = 3;
/** No word is drawn more than this long before it is sung: a caption builds in place in beats (Beat). */
export const EARLY = 0.4;
/** A caption may stay whole this far into the next caption's time, so its last beat is read. */
const STAY = 0.2;
/** The least time a caption is whole, and its reading time: 0.3 s and 0.12 s a word. */
export const MIN_WHOLE = 0.25;
export const readTime = (n: number) => 0.3 + 0.12 * n;
/** A short caption (this many words or fewer) stays whole about a second when nothing comes after it. */
const SHORT_WORDS = 6;
const SHORT_DWELL = 1;
/** No letter is smaller than this share of the region's shorter side, unless the region cannot hold the words otherwise. */
export const FLOOR = 0.045;
/** Rows sit this many times the size apart; captions stacked at one place are this much further apart. */
const PITCH = 1.28;
const STACK_GAP = 0.45;
/** A caption keeps this many times the size from its point. */
const GAP = 0.7;
/** A new screen's block keeps at least this many times the size from the last one's when a place allows. */
const APART = 2.5;
/** A row is at most this share of the region's inner width (credits are short rows). */
const ROW_SHARE = 0.46;
/** A caption keeps this many times the size clear of the subject's box. */
const CLEAR = 0.65;
/** At most this many marked words take the accent colour in any second; others keep the words' colour. */
export const KEY_CAP = 3;
/** Another part's style may start its line this much early: a part's caption is gone that long (and a frame) before. */
export const PART_MARGIN = 0.2;
/** The camera: seconds a move from place to place takes, the gap that ends a run, and the return to the whole picture. */
export const MOVE = 1;
const RUN_GAP = 1.5;
const RETURN = 1;
/** The frame size the subject's box and the camera's region are read against when the video gives none. */
export const FRAME = { width: 1920, height: 1080 };
/** The estimated width of a character in ems before the letter spacing (the timeline's measure; the drawing measures). */
const EM = 0.52;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

/** A list of points 'x, y; x, y' (each clamped to 0..1), or null when the text is not one. */
export const pointsOf = (text: unknown): [number, number][] | null => {
  if (typeof text !== 'string') return null;
  const parts = text.split(';').map(s => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  const out: [number, number][] = [];
  for (const p of parts) {
    const n = p.split(',').map(s => Number(s.trim()));
    if (n.length !== 2 || n.some(v => !Number.isFinite(v)) || p.split(',').some(s => !s.trim())) return null;
    out.push([clamp(n[0]), clamp(n[1])]);
  }
  return out;
};

/** A box 'x0, y0, x1, y1' in shares (each clamped to 0..1, x0 < x1 and y0 < y1), or null when the text is not one. */
export const boxOf = (text: unknown): [number, number, number, number] | null => {
  if (typeof text !== 'string') return null;
  const s = text.split(',');
  if (s.length !== 4 || s.some(v => !v.trim())) return null;
  const n = s.map(v => Number(v.trim()));
  if (n.some(v => !Number.isFinite(v))) return null;
  const [x0, y0, x1, y1] = n.map(v => clamp(v));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
};

const isNone = (v: unknown) => typeof v === 'string' && ['none', ''].includes(v.trim().toLowerCase());

/** The options as the plan and the scene use them: wrong kinds give the defaults, an unknown choice the default's, numbers kept in range. */
export const resolve = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: clamp(o.size, FLOOR, 0.3),
    weight: clamp(Math.round(o.weight), 100, 900),
    keyWeight: clamp(Math.round(o.keyWeight), 100, 900),
    case: pick(o.case, CASES, DEFAULTS.case),
    tracking: clamp(o.tracking, -0.05, 0.6),
    places: pointsOf(o.places) ? o.places : DEFAULT_PLACES,
    subject: isNone(o.subject) ? 'none' : boxOf(o.subject) ? o.subject : DEFAULTS.subject,
    words: clamp(Math.round(o.words), 1, 12),
    enter: { kind: pick(o.enter.kind, ENTERS, DEFAULTS.enter.kind), time: clamp(o.enter.time, 0, 0.2) },
    exit: clamp(o.exit, 0, 1.5),
    hold: clamp(o.hold, 0, 5),
    camera: { on: o.camera.on, zoom: clamp(o.camera.zoom, 0, 0.25), region: boxOf(o.camera.region) ? o.camera.region : DEFAULTS.camera.region },
  };
};

/** The letters' size in this region at the default: `size` × the region's shorter side. */
export const baseSizeOf = (region: Region, o: Options) => o.size * Math.min(region.width, region.height);
/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a sixth of the region. */
export const edgeOf = (region: Region, o: Options) => Math.min(baseSizeOf(region, o) * 0.6, region.width / 6, region.height / 6);

// ---- words and captions

/** A word as shown (case applied), when it is sung, and whether it is marked (a `<b>` in the line's htmlText). */
export type Word = { text: string; at: number; end: number; marked: boolean };

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Which of the line's words are inside a `<b>` (or `<strong>`) of its htmlText; all false without marks. */
export const markedOf = (line: LyricLine, words: string[]): boolean[] => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const flags = words.map(() => false);
  if (typeof html !== 'string') return flags;
  const tokens: { text: string; bold: boolean }[] = [];
  let depth = 0;
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      if (/^<(b|strong)\b/i.test(part)) depth++;
      else if (/^<\/(b|strong)\s*>/i.test(part)) depth = Math.max(0, depth - 1);
      continue;
    }
    const text = part.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
    // a mark may start or end inside a word: the word is marked when any of it is
    const pieces = text.split(/(\s+)/);
    pieces.forEach((p, i) => {
      if (!p || /^\s+$/.test(p)) return;
      const glued = i === 0 && tokens.length && !/\s$/.test(tokens[tokens.length - 1].text) && !/^\s/.test(text);
      if (glued) {
        tokens[tokens.length - 1].text += p;
        tokens[tokens.length - 1].bold ||= depth > 0;
      } else tokens.push({ text: p, bold: depth > 0 });
    });
    if (/\s$/.test(text) && tokens.length) tokens[tokens.length - 1].text += ' ';
  }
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

const caseOf = (text: string, o: Options) => (o.case === 'upper' ? text.toLocaleUpperCase() : o.case === 'lower' ? text.toLocaleLowerCase() : text);

/** The line's words with when each is sung: its word times when it has them for every word, else the line's time shared evenly. */
export const wordsOf = (line: LyricLine, o: Options): { words: Word[]; timed: boolean } => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const n = texts.length;
  const end = Math.max(line.start, line.end);
  const timed = line.words.length === n && n > 0 && line.words.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const marks = markedOf(line, texts);
  let last = line.start;
  const step = (end - line.start) / Math.max(1, n);
  return {
    timed,
    words: texts.map((text, i) => {
      const raw = timed ? line.words[i].start : line.start + i * step;
      last = Math.max(last, Math.min(raw, end));
      const wEnd = timed ? Math.max(last, line.words[i].end) : line.start + (i + 1) * step;
      return { text: caseOf(text, o), at: last, end: wEnd, marked: marks[i] };
    }),
  };
};

/** A caption: some words of one line, shown together; when its first and last words are sung, and when it is sung out. */
export type Piece = { id: string; lineId: string; words: Word[]; at0: number; last: number; end: number; lineEnd: number };

/**
 * A line cut into captions. A pause of PAUSE or more between two timed words starts a new caption; a part longer than
 * `words` is cut into even captions of at most that many; a caption that would be whole for under MIN_WHOLE (sung
 * faster than it can be read) joins the next of its line (or the one before, for the last), up to twice `words`.
 */
export const piecesOf = (line: LyricLine, o: Options): Piece[] => {
  const { words, timed } = wordsOf(line, o);
  if (!words.length) return [];
  const runs: Word[][] = [[]];
  words.forEach((w, i) => {
    if (i && timed && w.at - words[i - 1].at >= PAUSE - 1e-9) runs.push([]);
    runs[runs.length - 1].push(w);
  });
  let chunks: Word[][] = [];
  for (const run of runs) {
    const k = Math.ceil(run.length / o.words);
    let at = 0;
    for (let i = 0; i < k; i++) {
      const size = Math.floor(run.length / k) + (i < run.length % k ? 1 : 0);
      chunks.push(run.slice(at, at + size));
      at += size;
    }
  }
  const lineEnd = Math.max(line.end, words[words.length - 1].end);
  const span = (i: number) => (i + 1 < chunks.length ? chunks[i + 1][0].at : lineEnd) - chunks[i][0].at;
  for (let i = 0; i < chunks.length && chunks.length > 1; ) {
    const paused = (a: number) => a + 1 < chunks.length && timed && chunks[a + 1][0].at - chunks[a][chunks[a].length - 1].at >= PAUSE - 1e-9;
    if (span(i) >= MIN_WHOLE) i++;
    else if (i + 1 < chunks.length && !paused(i) && chunks[i].length + chunks[i + 1].length <= 2 * o.words) chunks.splice(i, 2, [...chunks[i], ...chunks[i + 1]]);
    else if (i + 1 === chunks.length && !paused(i - 1) && chunks[i - 1].length + chunks[i].length <= 2 * o.words) {
      chunks.splice(i - 1, 2, [...chunks[i - 1], ...chunks[i]]);
      i = Math.max(0, i - 1);
    } else i++;
  }
  chunks = chunks.filter(c => c.length);
  return chunks.map((c, j) => ({
    id: `${line.id}.${j}`,
    lineId: line.id,
    words: c,
    at0: c[0].at,
    last: c[c.length - 1].at,
    end: j + 1 < chunks.length ? c[c.length - 1].end : lineEnd,
    lineEnd,
  }));
};

// ---- the timeline: screens (captions at one place), their times and places

/** A caption on a screen: when it starts to come in, when it is whole, and whether its marked word takes the accent. */
export type Slot = { piece: Piece; from: number; whole: number; enter: number; accent: boolean; beats: Beat[] };
/**
 * A part of a caption that comes in at once, in place, as it is sung: words `start` to `end` (exclusive) of its caption,
 * none of them drawn more than EARLY before it is sung. It fades in from `from` and is whole at `whole`.
 */
export type Beat = { start: number; end: number; from: number; whole: number; enter: number };
/** Captions at one place, stacked as they come: when the place is first drawn, when it starts to fade and is gone. */
export type Screen = { id: string; slots: Slot[]; from: number; fadeAt: number; to: number; place: number };

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlapArea = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** The region less its edge margin: where every caption lies. */
export const innerOf = (region: Region, o: Options): Box => {
  const e = edgeOf(region, o);
  return { x0: region.x + e, y0: region.y + e, x1: region.x + region.width - e, y1: region.y + region.height - e };
};

/** The subject's box in frame pixels, grown by the clear margin; null without one. */
const subjectOf = (o: Options, frame: { width: number; height: number }, size: number): Box | null => {
  const b = o.subject === 'none' ? null : boxOf(o.subject);
  const m = CLEAR * size;
  return b && { x0: b[0] * frame.width - m, y0: b[1] * frame.height - m, x1: b[2] * frame.width + m, y1: b[3] * frame.height + m };
};

/** The place points in frame pixels. */
const placePoints = (region: Region, o: Options): [number, number][] =>
  (pointsOf(o.places) ?? pointsOf(DEFAULT_PLACES)!).map(([x, y]) => [region.x + x * region.width, region.y + y * region.height]);

/** Which side of its point a caption is set on: right of it (left-aligned), left of it (right-aligned), below or above it (centred). */
export type Side = 'right' | 'left' | 'below' | 'above' | 'free';

/**
 * Where a block w × h goes at point (px, py): the first side, in an order that faces the region's middle, where it fits
 * inside `inner` and clear of the subject; it slides along that side to stay inside. Null when no side has room.
 */
export const sideAt = (px: number, py: number, w: number, h: number, size: number, inner: Box, subject: Box | null): { side: Side; x: number; y: number } | null => {
  const g = GAP * size;
  const cx = (inner.x0 + inner.x1) / 2;
  const cy = (inner.y0 + inner.y1) / 2;
  const across: Side[] = px <= cx ? ['right', 'left'] : ['left', 'right'];
  const down: Side[] = py <= cy ? ['below', 'above'] : ['above', 'below'];
  if (w > inner.x1 - inner.x0 + 1e-6 || h > inner.y1 - inner.y0 + 1e-6) return null;
  const fitY = (y: number) => clamp(y, inner.y0, inner.y1 - h);
  const fitX = (x: number) => clamp(x, inner.x0, inner.x1 - w);
  for (const side of [...across, ...down]) {
    let x: number;
    let y: number;
    if (side === 'right') {
      x = px + g;
      if (x + w > inner.x1 + 1e-6) continue;
      x = Math.max(x, inner.x0);
      y = fitY(py - h / 2);
    } else if (side === 'left') {
      x = px - g - w;
      if (x < inner.x0 - 1e-6) continue;
      x = Math.min(x, inner.x1 - w);
      y = fitY(py - h / 2);
    } else if (side === 'below') {
      y = py + g;
      if (y + h > inner.y1 + 1e-6) continue;
      y = Math.max(y, inner.y0);
      x = fitX(px - w / 2);
    } else {
      y = py - g - h;
      if (y < inner.y0 - 1e-6) continue;
      y = Math.min(y, inner.y1 - h);
      x = fitX(px - w / 2);
    }
    if (subject && overlapArea({ x0: x, y0: y, x1: x + w, y1: y + h }, subject) > 0) continue;
    return { side, x, y };
  }
  return null;
};

/**
 * The freest spot for a block w × h when no place has room: of a 9 × 9 grid of spots inside `inner`, the one that
 * covers least of the subject's box, then the one furthest from its middle.
 */
export const freestAt = (w: number, h: number, inner: Box, subject: Box | null): { x: number; y: number } => {
  const W = Math.max(0, inner.x1 - inner.x0 - w);
  const H = Math.max(0, inner.y1 - inner.y0 - h);
  let best = { x: inner.x0, y: inner.y0, cover: Infinity, far: -Infinity };
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 8; j++) {
      const x = inner.x0 + (W * i) / 8;
      const y = inner.y0 + (H * j) / 8;
      const b = { x0: x, y0: y, x1: x + w, y1: y + h };
      const cover = subject ? overlapArea(b, subject) : 0;
      const far = subject ? Math.hypot(x + w / 2 - (subject.x0 + subject.x1) / 2, y + h / 2 - (subject.y0 + subject.y1) / 2) : -Math.hypot(i - 4, j - 4);
      if (cover < best.cover - 1e-6 || (Math.abs(cover - best.cover) <= 1e-6 && far > best.far + 1e-6)) best = { x, y, cover, far };
    }
  return { x: best.x, y: best.y };
};

/** Greedy rows of the words no wider than `max` (a word wider than it has a row of its own). */
const wrap = (texts: string[], width: (s: string) => number, max: number): string[][] => {
  const rows: string[][] = [];
  for (const t of texts) {
    const row = rows[rows.length - 1];
    if (row && width([...row, t].join(' ')) <= max) row.push(t);
    else rows.push([t]);
  }
  return rows;
};

/** The words' rows for the captions of a screen at a size: each caption wrapped on its own, at most `max` wide. */
const rowsOf = (pieces: Piece[], size: number, max: number, width: (s: string, size: number) => number) =>
  pieces.map(p =>
    wrap(
      p.words.map(w => w.text),
      s => width(s, size),
      max,
    ),
  );

/** A block's width and height for the captions' rows. */
const blockOf = (rows: string[][][], size: number, width: (s: string, size: number) => number) => {
  const n = rows.reduce((a, r) => a + r.length, 0);
  const w = Math.max(0, ...rows.flat().map(r => width(r.join(' '), size)));
  const h = (n - 1) * PITCH * size + size + (rows.length - 1) * STACK_GAP * size;
  return { w, h, n };
};

/** The timeline's measure: an estimate of a text's width (EM a character plus the letter spacing), the same in node and the page. */
const estimate = (o: Options) => (text: string, size: number) => [...text].length * size * (EM + o.tracking);

type Timeline = { screens: Screen[]; o: Options };

/**
 * The screens: captions in the order they are sung, each coming in whole by its first word (its entrance ends there,
 * at most `enter.time`, never under 2 frames, never more than a third of its time). A caption stacks under the one
 * before at the same place when the two are of one line, or are lines starting under FAST apart with no PAUSE between
 * them (a fast run), while the place holds at most MAX_STACK captions in MAX_ROWS rows; otherwise it starts a new
 * screen at a new place. A screen stays whole until the next screen's first caption is whole (one fades as the next
 * arrives), or until its last words are sung, `hold` whole and read (its reading time; about a second for a short
 * caption), then fades over `exit`. It is gone before another part's next line (less PART_MARGIN and a frame) and the
 * song's last frame, never before its last caption has been whole MIN_WHOLE. Places: each screen takes the next place
 * by a rule seeded by its first line, never the place before, skipping places without room for its block (estimated).
 */
export const timeline = (lines: LyricLine[], region: Region, o: Options, manifest: Manifest, fps: number, frame = FRAME): Timeline => {
  const frameT = 1 / fps;
  const songEnd = (manifest.audio?.duration ?? Infinity) - frameT;
  const own = new Set(lines.map(l => l.id));
  const others = (manifest.lyrics ?? []).filter(l => l.text?.trim() && !own.has(l.id)).map(l => l.start);
  const shown = lines.filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const lineStart = new Map(shown.map(l => [l.id, l.start]));
  const pieces = shown.flatMap(l => piecesOf(l, o)).sort((a, b) => a.at0 - b.at0);

  const size = baseSizeOf(region, o);
  const inner = innerOf(region, o);
  const est = estimate(o);
  const max = ROW_SHARE * (inner.x1 - inner.x0);
  const points = placePoints(region, o);
  const floorSize = Math.min(size, FLOOR * Math.min(region.width, region.height));
  /** The captions' block (estimated) by place i at size sz, or null when it has no room there. */
  const boxAt = (ps: Piece[], i: number, sz: number): Box | null => {
    const b = blockOf(rowsOf(ps, sz, ROW_SHARE * (inner.x1 - inner.x0), est), sz, est);
    const at = sideAt(points[i][0], points[i][1], b.w, b.h, sz, inner, subjectOf(o, frame, sz));
    return at && { x0: at.x, y0: at.y, x1: at.x + b.w, y1: at.y + b.h };
  };
  const fitsAt = (ps: Piece[], i: number, sz: number) => !!boxAt(ps, i, sz);
  // a stack is made only where its rows fit and some place still has room for it
  const rowsFit = (ps: Piece[]) => {
    const rows = rowsOf(ps, size, max, est);
    if (!rows.every(r => r.length <= CAPTION_ROWS) || rows.reduce((a, r) => a + r.length, 0) > MAX_ROWS) return false;
    return points.some((_, i) => fitsAt(ps, i, floorSize));
  };

  // captions into screens
  const groups: Piece[][] = [];
  for (const q of pieces) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    const stack =
      g &&
      g.length < MAX_STACK &&
      rowsFit([...g, q]) &&
      (q.lineId === prev!.lineId ? q.at0 - prev!.end < PAUSE * 2 : q.at0 - prev!.last < PAUSE - 1e-9 && q.at0 - prev!.at0 < FAST - 1e-9);
    if (stack) g.push(q);
    else groups.push([q]);
  }

  // when each beat of each caption comes in and is whole: a beat takes the next word of its caption while that word
  // is sung within EARLY of the beat's first drawn frame (its entrance is at most enter.time long)
  const screens: Screen[] = [];
  let lastFrom = -Infinity;
  groups.forEach((g, gi) => {
    const slots = g.map((piece, k): Slot => {
      const ws = piece.words;
      const cuts: number[] = [0];
      for (let j = 1; j < ws.length; j++) if (ws[j].at - ws[cuts[cuts.length - 1]].at > EARLY - o.enter.time + 1e-9) cuts.push(j);
      const after = g[k + 1]?.at0 ?? groups[gi + 1]?.[0].at0 ?? Infinity;
      const beats = cuts.map((start, b): Beat => {
        const end = cuts[b + 1] ?? ws.length;
        const at = ws[start].at;
        const next = b + 1 < cuts.length ? ws[cuts[b + 1]].at : after;
        const enter = Math.max(2 * frameT, Math.min(o.enter.time, Math.max(0, next - at) / 3));
        const from = Math.max(0, at - enter, lastFrom);
        lastFrom = from;
        return { start, end, from, whole: Math.max(at, from + enter), enter };
      });
      return { piece, from: beats[0].from, whole: beats[0].whole, enter: beats[0].enter, accent: false, beats };
    });
    screens.push({ id: g[0].id, slots, from: slots[0].from, fadeAt: Infinity, to: Infinity, place: -1 });
  });

  // when each screen leaves
  screens.forEach((s, i) => {
    const last = s.slots[s.slots.length - 1];
    const lastBeat = last.beats[last.beats.length - 1];
    const n = last.piece.words.length;
    const sung = last.piece.end + o.hold;
    const read = Math.max(last.whole + readTime(n), lastBeat.whole + readTime(lastBeat.end - lastBeat.start));
    const dwell = s.slots.reduce((a, x) => a + x.piece.words.length, 0) <= SHORT_WORDS ? s.slots[0].whole + SHORT_DWELL : -Infinity;
    let fadeAt = Math.max(sung, read, dwell);
    const next = screens[i + 1];
    // the next caption's arrival cuts it short, but its last beat stays whole MIN_WHOLE, up to STAY into the next one
    if (next && fadeAt > next.slots[0].whole) fadeAt = Math.max(next.slots[0].whole, Math.min(lastBeat.whole + MIN_WHOLE, next.slots[0].whole + STAY));
    let exit = o.exit;
    let to = fadeAt + exit;
    // another part's next line, and the song's end, bound it: the exit gives way first, then the hold
    const lastLine = Math.max(...s.slots.map(x => lineStart.get(x.piece.lineId) ?? x.piece.at0));
    const other = Math.min(Infinity, ...others.filter(t => t > lastLine + 1e-6));
    const bound = Math.min(other - PART_MARGIN - frameT, songEnd);
    const floor = Math.min(lastBeat.whole + MIN_WHOLE, songEnd);
    if (to > bound) {
      to = Math.max(bound, floor);
      exit = Math.min(exit, Math.max(0, to - Math.max(floor, Math.min(fadeAt, to))));
      fadeAt = to - exit;
    }
    s.fadeAt = fadeAt;
    s.to = Math.max(to, s.from + frameT);
  });

  // places, seeded by each screen's first line, never the one before, only where the block has room
  let prev = -1;
  let before = -1;
  let prevBox: Box | null = null;
  /** How far apart two blocks are, px (0 when they touch or overlap). */
  const apart = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
  for (const s of screens) {
    const order = points.map((_, i) => i);
    const r = rng(hash(`${s.slots[0].piece.lineId}|${s.slots[0].piece.words.map(w => w.text).join(' ')}`));
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const candidates = points.length > 1 ? order.filter(i => i !== prev) : order;
    const ps = s.slots.map(x => x.piece);
    // a place whose block would sit right by the last one (it is still fading there) reads as one stack: kept for last
    const clear = (i: number, sz: number) => {
      const b = boxAt(ps, i, sz);
      return !!b && (!prevBox || apart(b, prevBox) >= APART * sz);
    };
    const fits = (i: number, sz: number) => fitsAt(ps, i, sz);
    // and the place two screens back is kept for after the others, so the captions travel over the picture
    s.place =
      candidates.find(i => i !== before && clear(i, size)) ??
      candidates.find(i => clear(i, size)) ??
      candidates.find(i => fits(i, size)) ?? candidates.find(i => fits(i, floorSize)) ?? -1;
    if (s.place >= 0) {
      before = prev;
      prev = s.place;
      prevBox = boxAt(ps, s.place, fits(s.place, size) ? size : floorSize);
    } else prevBox = null;
  }

  // the accent: at most KEY_CAP marked words a second take it, in the order they come in
  const lit: number[] = [];
  for (const s of screens)
    for (const slot of s.slots) {
      if (!slot.piece.words.some(w => w.marked)) continue;
      // the marked word arrives with its beat
      const k = slot.piece.words.findIndex(w => w.marked);
      const arrives = slot.beats.find(b => k >= b.start && k < b.end)!.from;
      if (lit.filter(t => t > arrives - 1 + 1e-9).length < KEY_CAP) {
        slot.accent = true;
        lit.push(arrives);
      }
    }
  return { screens, o };
};

// ---- the layout

/** A piece of a row in one look: a word (with the space before it) and whether it is the accented, bold, marked word. */
export type Seg = { text: string; key: boolean; x: number; w: number; pad: number; word: number; beat: number };
/** One row of a caption, in frame pixels. */
export type Row = { text: string; segs: Seg[]; x: number; y: number; w: number };
/** A caption as it is drawn: its rows, and from when it shows (its entrance) and is whole. */
export type Drawn = { slot: Slot; rows: Row[] };
/** A screen as it is drawn: its captions, the size, the side of its point, and the direction a slide comes from. */
export type DrawnScreen = Screen & { drawn: Drawn[]; size: number; side: Side; slide: [number, number]; box: Box };
export type StylePlan = { screens: DrawnScreen[]; o: Options };

/** A plan's input: the frame's size (to place the subject's box) and the marked word's own measure (its weight). */
export type SceneInput = PlanInput<Options> & { frame?: { width: number; height: number }; measureKey?: Measure };

/**
 * The captions laid out: each screen's rows at its place, on the side with room (sideAt), at the default size, or
 * smaller down to FLOOR when the place needs it, or at the freest spot (freestAt) when no place has room. A block
 * still too big for the region shrinks below the floor to fit (inside the region is the hard rule). Rows of a
 * caption set to the right of its point are left-aligned, to the left right-aligned, above or below centred. The
 * marked word (its first marked run, a name) is bold, and in the accent when its slot has it.
 */
export const plan = (input: SceneInput): StylePlan => {
  const { lines, region, options, manifest, fps, measure } = input;
  const o = resolve(options);
  const frame = input.frame ?? FRAME;
  const keyMeasure = input.measureKey ?? measure;
  const tl = timeline(lines, region, o, manifest, fps, frame);
  const inner = innerOf(region, o);
  const points = placePoints(region, o);
  const base = baseSizeOf(region, o);
  const floor = Math.min(base, FLOOR * Math.min(region.width, region.height));
  const innerW = inner.x1 - inner.x0;

  const screens: DrawnScreen[] = tl.screens.map(s => {
    const ps = s.slots.map(x => x.piece);
    // which words are bold: the first marked run of each caption
    const keys = ps.map(p => {
      const i = p.words.findIndex(w => w.marked);
      if (i < 0) return new Set<number>();
      let j = i;
      while (j + 1 < p.words.length && p.words[j + 1].marked) j++;
      return new Set(Array.from({ length: j - i + 1 }, (_, k) => i + k));
    });
    // a row's width with its key words in their own weight
    const rowWidth = (p: number, idx: number[], size: number) =>
      idx.reduce((a, wi, k) => a + (k ? measure(' ', size) : 0) + (keys[p].has(wi) ? keyMeasure : measure)(ps[p].words[wi].text, size), 0);
    // the same number of rows as the greedy wrap, split so the longest row is shortest (no word left alone on a row)
    const balanced = (pi: number, k: number, size: number, max: number): number[][] | null => {
      const n = ps[pi].words.length;
      const idx = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
      let best: number[][] | null = null;
      let bestW = Infinity;
      const cuts = k === 2 ? Array.from({ length: n - 1 }, (_, i) => [i + 1]) : Array.from({ length: n - 1 }, (_, i) => i + 1).flatMap(a => Array.from({ length: n - a - 1 }, (_, j) => [a, a + j + 1]));
      for (const c of cuts) {
        const rows = [0, ...c].map((a, i) => idx(a, [...c, n][i]));
        const w = Math.max(...rows.map(r => rowWidth(pi, r, size)));
        if (w <= max + 1e-6 && w < bestW - 1e-6) {
          bestW = w;
          best = rows;
        }
      }
      return best;
    };
    const wrapAt = (size: number, max: number) => {
      const rows = ps.map((p, pi) => {
        const out: number[][] = [];
        p.words.forEach((_, wi) => {
          const row = out[out.length - 1];
          if (row && rowWidth(pi, [...row, wi], size) <= max) row.push(wi);
          else out.push([wi]);
        });
        return out.length === 2 || out.length === 3 ? balanced(pi, out.length, size, max) ?? out : out;
      });
      const n = rows.reduce((a, r) => a + r.length, 0);
      const w = Math.max(0, ...rows.flatMap((r, pi) => r.map(idx => rowWidth(pi, idx, size))));
      const h = (n - 1) * PITCH * size + size + (rows.length - 1) * STACK_GAP * size;
      return { rows, w, h };
    };
    // rows at most `max` wide, widened (up to the inner width) where a caption would need more than CAPTION_ROWS
    const layoutAt = (size: number, max: number) => {
      let m = max;
      let lay = wrapAt(size, m);
      while (lay.rows.some(r => r.length > CAPTION_ROWS) && m < innerW - 1e-6) {
        m = Math.min(innerW, m * 1.15);
        lay = wrapAt(size, m);
      }
      return lay;
    };
    const innerH = inner.y1 - inner.y0;
    const subjectAt = (size: number) => subjectOf(o, frame, size);
    let size = base;
    let lay = layoutAt(size, ROW_SHARE * innerW);
    let at: { side: Side; x: number; y: number } | null = null;
    const tryPlace = () => {
      if (s.place < 0) return null;
      const [px, py] = points[s.place];
      return sideAt(px, py, lay.w, lay.h, size, inner, subjectAt(size));
    };
    at = tryPlace();
    while (!at && size > floor + 1e-6) {
      size = Math.max(floor, size * 0.94);
      lay = layoutAt(size, ROW_SHARE * innerW);
      at = tryPlace();
    }
    if (!at) {
      // no room by its place: of a few row widths, the block that covers least of the subject at its freest spot
      // (then the one in fewest rows), smaller below the floor only where the region cannot hold it otherwise
      let best: { lay: typeof lay; size: number; x: number; y: number; cover: number; rows: number } | null = null;
      for (const share of [ROW_SHARE, 0.34, 0.24, 0.16, 1]) {
        let sz = size;
        let l = layoutAt(sz, share * innerW);
        while ((l.w > innerW + 1e-6 || l.h > innerH + 1e-6) && sz > 2) {
          sz *= 0.94;
          l = layoutAt(sz, share * innerW);
        }
        const k = Math.min(1, innerW / Math.max(l.w, 1e-6), innerH / Math.max(l.h, 1e-6));
        if (k < 1) {
          sz *= k;
          l = layoutAt(sz, share * innerW);
        }
        const subj = subjectAt(sz);
        const f = freestAt(l.w, l.h, inner, subj);
        const cover = subj ? overlapArea({ x0: f.x, y0: f.y, x1: f.x + l.w, y1: f.y + l.h }, subj) : 0;
        const rows = Math.max(...l.rows.map(r => r.length));
        const better = !best || cover < best.cover - 1e-6 || (Math.abs(cover - best.cover) <= 1e-6 && (rows <= CAPTION_ROWS ? 0 : rows) < (best.rows <= CAPTION_ROWS ? 0 : best.rows));
        if (better) best = { lay: l, size: sz, x: f.x, y: f.y, cover, rows };
      }
      lay = best!.lay;
      size = best!.size;
      at = { side: 'free', x: best!.x, y: best!.y };
    }
    const { side, x: bx, y: by } = at;
    let y = by;
    const drawn: Drawn[] = s.slots.map((slot, pi) => {
      const rows = lay.rows[pi].map((idx): Row => {
        const w = rowWidth(pi, idx, size);
        const x = side === 'left' ? bx + lay.w - w : side === 'right' || side === 'free' ? bx : bx + (lay.w - w) / 2;
        let cx = x;
        const segs = idx.map((wi, k): Seg => {
          const word = ps[pi].words[wi];
          const key = keys[pi].has(wi);
          const text = (k ? ' ' : '') + word.text;
          const sw = (k ? measure(' ', size) : 0) + (key ? keyMeasure : measure)(word.text, size);
          const seg = { text, key, x: cx, w: sw, pad: k ? measure(' ', size) : 0, word: wi, beat: slot.beats.findIndex(b => wi >= b.start && wi < b.end) };
          cx += sw;
          return seg;
        });
        const row = { text: idx.map(wi => ps[pi].words[wi].text).join(' '), segs, x, y, w };
        y += PITCH * size;
        return row;
      });
      y += STACK_GAP * size;
      return { slot, rows };
    });
    const dir: [number, number] = side === 'right' ? [-1, 0] : side === 'left' ? [1, 0] : side === 'below' ? [0, -1] : side === 'above' ? [0, 1] : [0, 1];
    return { ...s, drawn, size, side, slide: dir, box: { x0: bx, y0: by, x1: bx + lay.w, y1: by + lay.h } };
  });

  // a screen whose block meets the next one's (one place, or two places close together) is gone as the next comes in;
  // the next one waits (its entrance shortened, down to 2 frames, never later than 0.2 s after its first word) so the
  // last piece of this one still stays whole MIN_WHOLE
  screens.forEach((s, i) => {
    const n = screens[i + 1];
    if (!n || n.from >= s.to) return;
    if (overlapArea(s.box, n.box) > 0) {
      const last = s.slots[s.slots.length - 1];
      const need = last.beats[last.beats.length - 1].whole + MIN_WHOLE;
      const first = n.slots[0];
      const latest = first.piece.words[first.beats[0].start].at + 0.2 - 2 / fps;
      const from = Math.min(need, latest);
      if (from > n.from) {
        for (const slot of n.slots) {
          for (const b of slot.beats)
            if (b.from < from) {
              b.whole = Math.max(b.whole, from + 2 / fps);
              b.from = from;
              b.enter = b.whole - b.from;
            }
          slot.from = slot.beats[0].from;
          slot.whole = slot.beats[0].whole;
          slot.enter = slot.beats[0].enter;
        }
        n.from = n.slots[0].from;
      }
      s.to = Math.max(n.from, s.from + 1 / fps);
      s.fadeAt = Math.min(s.fadeAt, s.to);
    }
  });
  return { screens, o };
};

// ---- what shows at a moment

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

/** A beat's pose at song time t: how much it shows (0 to 1) and how far it still has to slide, px. */
export const poseAt = (s: DrawnScreen, b: Beat, t: number, o: Options): { opacity: number; dx: number; dy: number } => {
  if (t < b.from || t >= s.to) return { opacity: 0, dx: 0, dy: 0 };
  const p = clamp((t - b.from) / Math.max(1e-6, b.whole - b.from));
  const out = s.to - s.fadeAt > 1e-9 ? clamp((s.to - t) / (s.to - s.fadeAt)) : 1;
  const travel = o.enter.kind === 'slide' ? (1 - easeOut(p)) * 0.6 * s.size : 0;
  return { opacity: Math.min(p, out), dx: s.slide[0] * travel, dy: s.slide[1] * travel };
};

type Pose = { opacity: number; dx: number; dy: number };

/** The beats that show at song time t, each with its caption and pose. */
export const liveAt = (p: StylePlan, t: number): { screen: DrawnScreen; d: Drawn; beat: number; pose: Pose }[] =>
  p.screens.flatMap(screen =>
    screen.drawn.flatMap(d => d.slot.beats.map((b, beat) => ({ screen, d, beat, pose: poseAt(screen, b, t, p.o) }))).filter(x => x.pose.opacity > 0),
  );

/**
 * What the style draws at song time t, in frame pixels: one box a run of words of one beat in one row that shows (any
 * opacity above 0), moved by its slide, before its shadow; [] when nothing shows. The conformance tests read this.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ screen, d, beat, pose }) =>
    d.rows.flatMap(r => {
      const segs = r.segs.filter(g => g.beat === beat);
      if (!segs.length) return [];
      const x = segs[0].x + segs[0].pad;
      const end = segs[segs.length - 1].x + segs[segs.length - 1].w;
      return [{ x: x + pose.dx, y: r.y + pose.dy, w: end - x, h: screen.size, text: segs.map(g => g.text).join('').trim() }];
    }),
  );

// ---- the camera (the video's picture)

/** The part of the picture in view, in shares of the frame: its left, top and width (= height share); [0, 0, 1] is all of it. */
export type Window = { x: number; y: number; w: number };
const WHOLE: Window = { x: 0, y: 0, w: 1 };

/** The view closer by `zoom` about the frame point (fx, fy), as close as keeps the subject's box (shares) in view. */
export const windowAt = (fx: number, fy: number, zoom: number, subject: [number, number, number, number] | null): Window => {
  let s = 1 + zoom;
  if (subject) {
    const [x0, y0, x1, y1] = subject;
    const bound = (f: number, a: number, b: number) => Math.min(a < f ? f / (f - a) : Infinity, b > f ? (1 - f) / (b - f) : Infinity);
    s = Math.max(1, Math.min(s, bound(fx, x0, x1), bound(fy, y0, y1)));
  }
  const w = 1 / s;
  return { x: fx * (1 - w), y: fy * (1 - w), w };
};

/** The picture state for a view: no cut for the whole picture, else the scale about the point it keeps still. */
export const cutOf = (v: Window): PictureState['cut'] | null =>
  v.w >= 1 - 1e-6 ? null : { scale: 1 / v.w, x: clamp(v.x / (1 - v.w)), y: clamp(v.y / (1 - v.w)) };

const smooth = (p: number) => p * p * (3 - 2 * p);
const mix = (a: Window, b: Window, k: number): Window => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k });

/**
 * A stretch of the song the video asks this style for its picture: a run of its own lines in a row, which ends where
 * the part's window closes before another part's line (score.ts, scorePicture; sections.ts, partWindows).
 */
export type Run = { from: number; to: number };
/** A frame of the slowest video the camera is worked out for: the picture is given no frame rate, and a window closes a frame early. */
const SLOWEST_FRAME = 1 / 24;
/** A run shorter than this keeps the whole picture (no room to move in and back out gently). */
const MIN_RUN = 1.2;
/** The camera is back on the whole picture this long before the song's end. */
const END_MARGIN = 0.1;

/**
 * The camera over song time: at each screen's arrival the view eases (MOVE seconds, smoothstep) from where it is to a
 * little closer about the screen's place; after a gap (nothing for RUN_GAP) it eases back to the whole picture as the
 * last screen goes. With `runs` (the stretches the video asks this style about), each run starts from the whole picture
 * and is back on it by the run's end (a move home of RETURN seconds, half the run at most), so the picture never jumps
 * where the video hands it to another part; a run under MIN_RUN does not move. Views are blended as rectangles, so every
 * view between two that keep the subject's box keeps it too. A pure function of time.
 */
export const cameraOf = (screens: Screen[], region: Region, o: Options, runs?: Run[], frame = FRAME): ((t: number) => Window) => {
  const points = placePoints(region, o);
  const subject = o.subject === 'none' ? null : boxOf(o.subject);
  type Leg = { t0: number; t1: number; to: Window; from: Window };
  const legs: Leg[] = [];
  const valueAt = (t: number): Window => {
    let leg: Leg | undefined;
    for (const l of legs) if (l.t0 <= t) leg = l;
    if (!leg) return WHOLE;
    return mix(leg.from, leg.to, smooth(clamp((t - leg.t0) / Math.max(1e-6, leg.t1 - leg.t0))));
  };
  const push = (t0: number, dur: number, to: Window) => {
    const from = valueAt(t0);
    legs.push({ t0, t1: t0 + dur, to, from });
  };
  const viewOf = (s: Screen) => {
    const pt = s.place >= 0 ? points[s.place] : [region.x + region.width / 2, region.y + region.height / 2];
    return windowAt(clamp(pt[0] / frame.width), clamp(pt[1] / frame.height), o.camera.zoom, subject);
  };
  const stretches: (Run | null)[] = runs ?? [null];
  for (const run of stretches) {
    if (run && run.to - run.from < MIN_RUN) continue;
    const ret = run ? Math.min(RETURN, (run.to - run.from) / 2) : 0;
    const home = run ? run.to - ret : Infinity;
    const inside = screens.filter(s => !run || (s.from < home && s.to > run.from));
    inside.forEach((s, i) => {
      const t0 = run ? Math.max(s.from, run.from) : s.from;
      if (legs.length && t0 < legs[legs.length - 1].t0) return;
      push(t0, MOVE, viewOf(s));
      const next = inside[i + 1];
      if ((!next || next.from - s.to >= RUN_GAP) && s.fadeAt < home) push(s.fadeAt, Math.max(RETURN, s.to - s.fadeAt), WHOLE);
    });
    if (run && inside.length) push(home, ret, WHOLE);
  }
  return valueAt;
};

/**
 * The runs of `lines` among the song's lines (manifest.lyrics) as the video's picture asks for them, each ending before
 * the song's end, and 0.2 s and a frame before the next line of another part when that comes first (the part bound: the
 * video stops asking there, so the camera is home by then).
 */
export const runsOf = (lines: LyricLine[], manifest: Manifest): Run[] => {
  const own = new Set(lines.map(l => l.id));
  const all = [...(manifest.lyrics ?? [])].sort((a, b) => a.start - b.start);
  const runs: Run[] = [];
  if (all.some(l => own.has(l.id))) {
    let open = false;
    for (const l of all) {
      if (!own.has(l.id)) {
        if (open) runs[runs.length - 1].to = Math.min(runs[runs.length - 1].to, l.start - PART_LEAD - SLOWEST_FRAME);
        open = false;
        continue;
      }
      if (open) runs[runs.length - 1].to = Math.max(runs[runs.length - 1].to, l.end);
      else runs.push({ from: l.start, to: l.end });
      open = true;
    }
  } else if (lines.length) runs.push({ from: Math.min(...lines.map(l => l.start)), to: Math.max(...lines.map(l => l.end)) });
  const end = (manifest.audio?.duration ?? Infinity) - END_MARGIN;
  return runs.map(r => ({ from: r.from, to: Math.min(r.to, end) })).filter(r => r.to > r.from);
};

/**
 * What the style asks of the video's picture (`picture` in index.tsx): nothing at the default; with `camera.on`, a
 * gentle re-crop toward each caption's place (cameraOf), worked out from the same timeline as the captions with the
 * type region read from `camera.region`, starting from and ending on the whole picture in each run of its lines.
 * `perRun` false is the camera without its runs (for a test that shows why they are needed).
 */
export const cameraWant = (lines: LyricLine[], options: unknown, manifest: Manifest, perRun = true): ((t: number) => PictureState | null) => {
  const o = resolve(options);
  if (!o.camera.on || o.camera.zoom <= 0) return () => null;
  const [x0, y0, x1, y1] = boxOf(o.camera.region)!;
  const region = { x: x0 * FRAME.width, y: y0 * FRAME.height, width: (x1 - x0) * FRAME.width, height: (y1 - y0) * FRAME.height };
  const tl = timeline(lines, region, o, manifest, 30);
  const view = cameraOf(tl.screens, region, o, perRun ? runsOf(lines, manifest) : undefined);
  return t => {
    const cut = cutOf(view(t));
    return cut ? { cut } : null;
  };
};
export const pictureOf = (lines: LyricLine[], options: unknown, manifest: Manifest) => cameraWant(lines, options, manifest);
