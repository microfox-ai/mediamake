// lens's plan: the line laid out faint in rows over the region (a field), a drawn lens that glides from word to word
// as they are sung, the word under it glowing, and the sung words collecting in a small line at the top. Pure, with no
// JSX, so it is tested in node with a stand-in measure; index.tsx only draws what `poseAt` gives for the frame.
//
// How the times are worked out:
// - The lens stops on a word as it is sung (on time; never more than 0.2 s early or late). Where words come faster than
//   the lens may move, a stop takes the next word too (the lens then sits over two or three words), so the glow never
//   arrives more than 3 times in any second: stops are at least SEP apart.
// - A field is one line (a long line splits into screens). When lines come so fast that the next line's first word
//   cannot get a stop in time, the next line joins the field as more rows (a few short lines stacked).
// - A field shows from a little before its first stop until its line is sung and read, then hands over to the next
//   field. Each field brings its own lens: it comes in with the field, already on the first stop, and leaves with it;
//   it never travels from one field's line across the next. Words keep a middle brightness once sung.
// - The glow belongs to the lens: a word rises to it only as the lens reaches it and falls to the sung level as soon as
//   the lens leaves. The lens glides quickly (at most GLIDE, less for a short way) and rests on each stop the rest of
//   the time, leaving a stop only once its last word is sung where the pace allows.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, LENSES, type Options } from './options.ts';

/** Seconds between two arrivals of the lens, at least: 3 arrivals at most in any second. */
export const SEP = 0.34;
/** Most arrivals of the glow (and of the key colour) in any one second. */
export const CHANGES = 3;
/** How far the lens may arrive before or after a word is sung, s. */
export const LATENESS = 0.2;
/** A stop takes the next word rather than arrive later than this after it is sung. */
const LATE_OK = 0.05;
/** A stop never takes a word sung this long or longer after the word before it, s. */
const JOIN_GAP = 0.5;
/** A word is never lit more than this before it is sung, s. */
const EARLY_MAX = 0.4;
/** A late stop first moves the ones before it at most this much earlier than their words, s. */
const PULL = 0.1;
/** The most words a field holds when short lines are stacked in it. */
const STACK_MAX = 8;
/** The most words a screen of a long line holds. */
const SCREEN_MAX = 9;
/** Seconds the lens takes to glide to the next stop of its field: GLIDE_BASE plus GLIDE_PER a region's shorter side
 * of the way, at most GLIDE. */
const GLIDE = 0.18;
const GLIDE_BASE = 0.07;
const GLIDE_PER = 0.22;
/** A glide sets off once its stop's last word is sung, unless that leaves it less than GLIDE_MIN. */
const GLIDE_MIN = 0.12;
/** The glow's rise as the lens arrives and its fall as the lens leaves, s: quick, so a word is at glow only while the
 * lens is on it; the same for every stop, so the glow's arrivals keep the stops' spacing on the drawn frames. */
const RISE = 0.04;
const FALL = 0.04;
/** The lens shows only beside a word drawn brighter than LENS_SEEN: in full from LENS_SEEN + LENS_RAMP. */
const LENS_SEEN = 0.35;
const LENS_RAMP = 0.3;
/** A field's lens is at most half strength until LATENESS before its first word is sung, in over LENS_IN. */
const LENS_IN = 0.1;
/** A field shows this long before its first stop, when nothing comes before it. */
const FIELD_LEAD = 0.35;
/** At a handover the next field shows this long before its first stop. */
const SWITCH_LEAD = 0.18;
/** At a handover a field stays at least this long after its last word is sung, where the next field allows, s. */
const SEEN = 0.1;
/** A field's fades at a handover, s, at most (kept short: one field at a time); and before a gap. */
const FADE = 0.08;
const GAP_FADE = 0.3;
/** Every word stays readable (sung level or brighter, the field whole) at least this long, s. */
export const WHOLE = 0.25;
/** A word in the built line fades in over this, s. */
const BUILT_FADE = 0.12;
/** How strongly the built line shows. */
export const BUILT_LEVEL = 0.82;
/** A text box is this many times its size tall. */
export const LH = 1.05;
/** Words are never drawn smaller than this share of the region's shorter side. */
export const FLOOR = 0.045;
/** A screen of a long line aims to keep its words at least this share of the region's shorter side. */
const READ = 0.07;
/** The built line's size, a share of the region's shorter side (never under FLOOR). */
const BUILT = 0.05;
/** The glow around a lit word reaches this many times its size past its box. */
export const GLOW_REACH = 0.32;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};

/** The options as the plan trusts them: kinds, choices and ranges checked, a wrong one giving the default's. */
export type Settled = Options & { lens: (typeof LENSES)[number] };
export const settle = (options: unknown): Settled => {
  const o = likeDefaults(DEFAULTS, options);
  const faint = clamp(o.faint, 0.15, 0.5);
  return {
    ...o,
    lens: LENSES.includes(o.lens as (typeof LENSES)[number]) ? (o.lens as (typeof LENSES)[number]) : 'magnifier',
    size: clamp(o.size, 16, 400),
    weight: clamp(o.weight, 100, 900),
    faint,
    sung: clamp(o.sung, Math.max(0.45, faint + 0.2), 0.85),
    hold: clamp(o.hold, 0, 5),
  };
};

/** The most a field's word may be, px, for a region. */
export const sizeCapOf = (region: Region, o: Settled) => o.size * Math.min(1, Math.min(region.width, region.height) / 960);
/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, options: unknown): number => {
  const o = settle(options);
  return Math.min(0.4 * sizeCapOf(region, o), region.width / 8, region.height / 8);
};

// ---------------------------------------------------------------------------------------------------------------
// The lens's outline

export type LensKind = (typeof LENSES)[number];
/**
 * A lens fitted to a text box (half width X and half height Y with padding): an ellipse (ring, magnifier) or a rounded
 * box (pill) with half-axes a and b, its stroke width, and for the magnifier a handle from the ring's lower right.
 * `ext` is how far it all reaches from the box's centre: left, right, up, down.
 */
export type LensGeom = {
  a: number;
  b: number;
  sw: number;
  handle?: { x0: number; y0: number; x1: number; y1: number; hw: number };
  ext: { l: number; r: number; t: number; b: number };
};
/** The handle leaves the ring at this angle below the horizontal, toward the lower right. */
const HANDLE_ANGLE = (52 * Math.PI) / 180;

export const lensGeom = (kind: LensKind, tw: number, th: number, size: number): LensGeom => {
  const pad = 0.3 * size;
  const sw = Math.max(1.5, 0.06 * size);
  const X = tw / 2 + pad;
  const Y = th / 2 + pad * 0.75;
  if (kind === 'pill') {
    const a = Math.max(X, Y);
    const out = sw / 2;
    return { a, b: Y, sw, ext: { l: a + out, r: a + out, t: Y + out, b: Y + out } };
  }
  // the ellipse through the padded box's corners, as round as a long word allows (never flatter than 2.4 : 1)
  const r = clamp(X / Y, 1, 2.4);
  const a = Math.sqrt(X * X + Y * Y * r * r);
  const b = a / r;
  const out = sw / 2;
  const ext = { l: a + out, r: a + out, t: b + out, b: b + out };
  if (kind === 'ring') return { a, b, sw, ext };
  const x0 = a * Math.SQRT1_2;
  const y0 = b * Math.SQRT1_2;
  const len = 0.55 * b + 0.5 * size;
  const hw = Math.max(3, 0.28 * size);
  const x1 = x0 + len * Math.cos(HANDLE_ANGLE);
  const y1 = y0 + len * Math.sin(HANDLE_ANGLE);
  return { a, b, sw, handle: { x0, y0, x1, y1, hw }, ext: { ...ext, r: Math.max(ext.r, x1 + hw / 2 + out), b: Math.max(ext.b, y1 + hw / 2 + out) } };
};

// ---------------------------------------------------------------------------------------------------------------
// Words and their times

/** A word of the part's lines, with the time it is sung (never before the word before it). */
type W = { text: string; s: number; hero: boolean; lineId: string; line: number };

/** Which words of a line its htmlText marks with <b>. */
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
  return marked.length === words.length ? marked : none;
};

/** A line's words with the times they are sung: its word times when they match its words, else spread evenly. */
const wordsOf = (line: LyricLine, index: number): W[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const timed = line.words?.length === texts.length && line.words.every(w => Number.isFinite(w.start));
  const marks = heroMarks(line, texts);
  return texts.map((text, i) => ({
    text,
    s: timed ? line.words[i].start : line.start + (i * Math.max(0, line.end - line.start)) / texts.length,
    hero: marks[i],
    lineId: line.id,
    line: index,
  }));
};

// ---------------------------------------------------------------------------------------------------------------
// Layout of a field

type Box = { x: number; y: number; w: number; h: number };
/** A stop as laid out: its words' boxes, its text box and the lens's centre (the text box's centre). */
type Placed = { cx: number; cy: number; tw: number; th: number; words: { text: string; x: number; y: number; w: number }[] };

/** The stops (each a run of words) in rows that fill `box`, at the biggest size up to `cap` that fits. */
const layoutField = (stops: string[][], box: Box, cap: number, kind: LensKind, measure: Measure): { size: number; placed: Placed[] } => {
  const textOf = (ws: string[]) => ws.join(' ');
  const rowsAt = (size: number) => {
    const gx = 0.18 * size;
    const slots = stops.map(ws => {
      const tw = measure(textOf(ws), size);
      const th = size * LH;
      return { tw, th, g: lensGeom(kind, tw, th, size) };
    });
    const rows: number[][] = [];
    let width = 0;
    slots.forEach((sl, i) => {
      const w = sl.g.ext.l + sl.g.ext.r;
      if (rows.length && width + gx + w <= box.w) {
        rows[rows.length - 1].push(i);
        width += gx + w;
      } else {
        rows.push([i]);
        width = w;
      }
    });
    const gy = 0.2 * size;
    const heights = rows.map(r => ({ t: Math.max(...r.map(i => slots[i].g.ext.t)), b: Math.max(...r.map(i => slots[i].g.ext.b)) }));
    const total = heights.reduce((s, h) => s + h.t + h.b, 0) + gy * (rows.length - 1);
    const widest = Math.max(...slots.map(sl => sl.g.ext.l + sl.g.ext.r));
    return { slots, rows, heights, total, gx, gy, fits: total <= box.h && widest <= box.w };
  };
  // the biggest size that fits, found by halving
  let lo = 1;
  let hi = Math.max(1, cap);
  if (rowsAt(hi).fits) lo = hi;
  else
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2;
      if (rowsAt(mid).fits) lo = mid;
      else hi = mid;
    }
  const size = lo;
  const { slots, rows, heights, total, gx, gy } = rowsAt(size);
  // rows spread over the height, words over each row's width, within limits, so the field fills the region
  const spareY = Math.max(0, box.h - total);
  const addY = Math.min(spareY / (rows.length + 1), 1.6 * size);
  let y = box.y + (box.h - total - addY * (rows.length - 1)) / 2;
  const placed: Placed[] = [];
  rows.forEach((row, r) => {
    const widths = row.map(i => slots[i].g.ext.l + slots[i].g.ext.r);
    const used = widths.reduce((a, b) => a + b, 0) + gx * (row.length - 1);
    const addX = Math.min(Math.max(0, box.w - used) / (row.length + 1), 1.2 * size);
    let x = box.x + (box.w - used - addX * (row.length - 1)) / 2;
    const cy = y + heights[r].t;
    row.forEach((i, k) => {
      const sl = slots[i];
      const cx = x + sl.g.ext.l;
      let wx = cx - sl.tw / 2;
      const words = stops[i].map((text, j) => {
        const start = j === 0 ? 0 : measure(`${stops[i].slice(0, j).join(' ')} `, size);
        wx = cx - sl.tw / 2 + start;
        return { text, x: wx, y: cy - sl.th / 2, w: measure(text, size) };
      });
      placed[i] = { cx, cy, tw: sl.tw, th: sl.th, words };
      x += widths[k] + gx + addX;
    });
    y += heights[r].t + heights[r].b + gy + addY;
  });
  return { size, placed };
};

/** The words in rows at size `size` no wider than `width`: each row's word indices. */
const wrap = (words: string[], width: number, size: number, measure: Measure): number[][] => {
  const rows: number[][] = [];
  let text = '';
  words.forEach((w, i) => {
    const next = text ? `${text} ${w}` : w;
    if (rows.length && measure(next, size) <= width) {
      rows[rows.length - 1].push(i);
      text = next;
    } else {
      rows.push([i]);
      text = w;
    }
  });
  return rows;
};

// ---------------------------------------------------------------------------------------------------------------
// The plan

/** A word of a field, placed: its box at rest (words never move), its stop, and whether it glows in the key colour. */
export type FieldWord = { text: string; x: number; y: number; w: number; h: number; stop: number; key: boolean; lineId: string };
/** A word of the built line: its box, and the stop whose arrival brings it. */
export type BuiltWord = { text: string; x: number; y: number; w: number; h: number; stop: number };
/** A stop of the lens: when it arrives (glow full), how long its glide in takes, where the lens sits, which words. */
export type Stop = {
  field: number;
  /** The song time the lens is on it and its words glow fully. */
  arrive: number;
  /** When its first word is sung. */
  sung: number;
  /** Seconds the lens takes to glide here from the stop before (0 for the first stop of a field). */
  glide: number;
  /** The song time the lens starts to leave (Infinity when it stays until its field is gone). */
  depart: number;
  /** Seconds the glow takes to rise as the lens arrives. */
  rise: number;
  /** The glow's fall to the sung level as the lens leaves, s. */
  fall: number;
  /** When its last word is sung. */
  end: number;
  cx: number;
  cy: number;
  tw: number;
  th: number;
  size: number;
  words: number[];
};
export type Field = {
  id: string;
  lineIds: string[];
  words: FieldWord[];
  built: BuiltWord[];
  builtSize: number;
  size: number;
  from: number;
  to: number;
  fadeIn: number;
  fadeOut: number;
  /** The field's stops, indices into the plan's stops. */
  stops: number[];
  first: boolean;
  last: boolean;
};
export type StylePlan = { fields: Field[]; stops: Stop[]; o: Settled; region: Region; fps: number; floor: number };

type Draft = { words: W[]; stops: { w: number[]; a: number; s: number }[]; lineIds: string[] };

/** Split a line's words into `k` screens of near even counts, each cut moved to the widest pause within a word of it. */
const splitLine = (words: W[], k: number): W[][] => {
  const n = words.length;
  const cuts: number[] = [];
  for (let j = 1; j < k; j++) {
    const even = Math.round((j * n) / k);
    let best = even;
    for (const c of [even - 1, even, even + 1])
      if (c > (cuts.at(-1) ?? 0) && c < n && words[c].s - words[c - 1].s > words[best].s - words[best - 1].s + 1e-9) best = c;
    cuts.push(Math.max((cuts.at(-1) ?? 0) + 1, Math.min(n - 1, best)));
  }
  const out: W[][] = [];
  let from = 0;
  for (const c of [...cuts, n]) {
    out.push(words.slice(from, c));
    from = c;
  }
  return out.filter(s => s.length);
};

/** A screen's words cut into stops: each stop's word indices and arrival, and the latest any stop comes after its word. */
type Cut = { stops: { w: number[]; a: number }[]; late: number };

/**
 * The best way to cut a screen's words into stops for the lens, the first no earlier than `from` (the stop before plus
 * SEP). Each stop arrives as its first word is sung, or SEP after the stop before when that is later. A stop never takes
 * a word sung 0.5 s or more after the word before it, nor one sung more than 0.4 s after the stop arrives. Of the cuts
 * the rules allow, the best is, in order: the least lateness past 0.05 s; the most room for the next screen's first word
 * (sung at `next`); the fewest stops over 3 words; the fewest stops whose last word is sung too close to the next stop
 * for the lens to rest on it; the most stops (the lens moves word by word where the pace allows);
 * the most even. A screen has at most 9 words, so every cut is tried.
 */
const partition = (words: W[], from: number, next: number | undefined, frame: number): Cut => {
  const n = words.length;
  let best: { cut: Cut; cost: number[] } | undefined;
  for (let mask = 0; mask < 1 << Math.max(0, n - 1); mask++) {
    const stops: { w: number[]; a: number }[] = [];
    let ok = true;
    let late = 0;
    for (let i = 0; i < n && ok; i++) {
      if (i === 0 || mask & (1 << (i - 1))) {
        const prev = stops[stops.length - 1];
        const a = Math.max(words[i].s, 2 * frame, prev ? prev.a + SEP : from);
        late = Math.max(late, a - words[i].s);
        stops.push({ w: [i], a });
      } else {
        const st = stops[stops.length - 1];
        ok = words[i].s - words[i - 1].s < JOIN_GAP - 1e-9 && words[i].s <= st.a + EARLY_MAX + 1e-9;
        st.w.push(i);
      }
    }
    if (!ok) continue;
    const room = next === undefined ? 0 : Math.max(0, stops[stops.length - 1].a + SEP - next - LATE_OK);
    const big = stops.reduce((k, st) => k + Math.max(0, st.w.length - 3), 0);
    // a stop whose last word is sung too close to the next stop for the lens to rest on it before it glides on
    const squeezed = stops.reduce((k, st, j) => k + (j + 1 < stops.length && stops[j + 1].a - words[st.w.at(-1)!].s - frame < GLIDE_MIN - 1e-9 ? 1 : 0), 0);
    const even = stops.reduce((k, st) => k + st.w.length * st.w.length, 0);
    const cost = [Math.round(Math.max(0, late - LATE_OK) * 1000), Math.round(room * 1000), big, squeezed, -stops.length, even];
    const k = best ? cost.findIndex((c, i) => c !== best!.cost[i]) : -1;
    if (!best || (k >= 0 && cost[k] < best.cost[k])) best = { cut: { stops, late }, cost };
  }
  return best!.cut;
};

/**
 * The plan for a part's lines. Each line is a field of its words in rows (a long line in screens, short lines that come
 * too fast stacked); the lens stops on the words as they are sung, two or three at once when they come too fast; the
 * sung words collect in a small line at the top (`line`). A line with no word times has its words spread over its time.
 * A field is gone before the next line of another part (manifest.lyrics) less 0.2 s and a frame, and by the song's last
 * frame. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = settle(options);
  const short = Math.min(region.width, region.height);
  const cap = sizeCapOf(region, o);
  const floor = FLOOR * short;
  const edge = edgeOf(region, o);
  const box: Box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const frame = 1 / fps;

  // the built line's band at the top, two rows of small type
  const builtSize = o.line ? Math.max(floor, Math.min(BUILT * short, 0.6 * cap)) : 0;
  const bandH = o.line ? builtSize * LH * 2 + builtSize * 0.2 + Math.max(builtSize * 0.6, 0.25 * cap) : 0;
  const fieldBox: Box = { x: box.x, y: box.y + bandH, w: box.w, h: Math.max(1, box.h - bandH) };

  // the lines, each in screens of words that keep a readable size
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  let last = -Infinity;
  const screens: { words: W[]; line: LyricLine }[] = [];
  shown.forEach((line, li) => {
    const words = wordsOf(line, li).map(w => ({ ...w, s: (last = Math.max(last, w.s)) }));
    const target = Math.min(cap, Math.max(floor, READ * short));
    let parts = [words];
    for (let k = 1; k <= words.length; k++) {
      parts = splitLine(words, k);
      if (parts.every(p => p.length <= SCREEN_MAX && layoutField(p.map(w => [w.text]), fieldBox, cap, o.lens, measure).size >= target - 1e-6)) break;
    }
    for (const p of parts) screens.push({ words: p, line });
  });

  // the stops, screen after screen: each screen's words cut into stops the best way the bars allow (see `partition`);
  // when its first stop would come late, the stops before move a little earlier, or the screen joins the field before
  const drafts: Draft[] = [];
  const all: { a: number; s: number; lo: number; draft: number; stop: number }[] = [];
  const pullBack = (latest: number, early: number): boolean => {
    // the arrivals before can move earlier (each at most `early` before its word) so the next comes at `latest`
    const moved: [number, number][] = [];
    let limit = latest - SEP;
    for (let j = all.length - 1; j >= 0 && all[j].a > limit + 1e-9; j--) {
      // at most the two stops before move: a run that comes too fast for the lens is joined, not pulled ever earlier
      if (limit < Math.max(all[j].lo, all[j].s - early) - 1e-9 || all.length - j > 2) {
        for (const [k, a] of moved) all[k].a = a;
        return false;
      }
      moved.push([j, all[j].a]);
      all[j].a = limit;
      limit -= SEP;
    }
    for (const st of all) drafts[st.draft].stops[st.stop].a = st.a;
    return true;
  };
  const earliest = () => (all.length ? all[all.length - 1].a + SEP : -Infinity);
  const commit = (draft: number, words: W[], cut: Cut) => {
    const d = drafts[draft];
    d.words = words;
    d.stops = cut.stops.map(st => ({ w: st.w, a: st.a, s: words[st.w[0]].s }));
    d.lineIds = [...new Set(words.map(w => w.lineId))];
    while (all.length && all[all.length - 1].draft === draft) all.pop();
    d.stops.forEach((st, k) => all.push({ a: st.a, s: st.s, lo: Math.max(st.s - LATENESS, 2 * frame), draft, stop: k }));
  };
  screens.forEach((screen, si) => {
    const sNext = screens[si + 1]?.words[0].s;
    const s0 = screen.words[0].s;
    let cut = partition(screen.words, earliest(), sNext, frame);
    const fresh = () => {
      drafts.push({ words: [], stops: [], lineIds: [] });
      commit(drafts.length - 1, screen.words, cut);
    };
    if (cut.late <= LATE_OK + 1e-9) return fresh();
    // the stops before move a little earlier (0.1 s at most, two of them)
    for (const late of [0, LATE_OK])
      if (pullBack(s0 + late, PULL)) {
        cut = partition(screen.words, earliest(), sNext, frame);
        return fresh();
      }
    // the screen joins the field before as more rows, its stops cut again with the field's
    const field = drafts.at(-1);
    if (field && field.words.length + screen.words.length <= STACK_MAX && s0 - field.words[field.words.length - 1].s < JOIN_GAP - 1e-9) {
      const index = drafts.length - 1;
      const before = all.filter(st => st.draft !== index);
      const merged = [...field.words, ...screen.words];
      const again = partition(merged, before.length ? before[before.length - 1].a + SEP : -Infinity, sNext, frame);
      if (again.late <= LATENESS - frame + 1e-9 && again.late < cut.late) return commit(index, merged, again);
    }
    // else a little late within the 0.2 s, or the stops before moved earlier as far as 0.2 s
    if (cut.late > LATENESS - frame + 1e-9)
      for (const late of [0, 0.05, 0.1, 0.15, LATENESS - frame])
        if (pullBack(s0 + late, LATENESS)) {
          cut = partition(screen.words, earliest(), sNext, frame);
          break;
        }
    fresh();
  });

  // the fields laid out, and their stops in time order
  const stops: Stop[] = [];
  const fields: Field[] = drafts.map((d, fi) => {
    const { size, placed } = layoutField(
      d.stops.map(st => st.w.map(i => d.words[i].text)),
      fieldBox,
      cap,
      o.lens,
      measure,
    );
    const words: FieldWord[] = [];
    const ids: number[] = [];
    d.stops.forEach((st, k) => {
      const pl = placed[k];
      const index = stops.length;
      ids.push(index);
      stops.push({ field: fi, arrive: st.a, sung: st.s, end: d.words[st.w.at(-1)!].s, glide: 0, depart: Infinity, rise: 0, fall: 0, cx: pl.cx, cy: pl.cy, tw: pl.tw, th: pl.th, size, words: [] });
      st.w.forEach((wi, j) => {
        stops[index].words.push(words.length);
        words.push({ text: d.words[wi].text, x: pl.words[j].x, y: pl.words[j].y, w: pl.words[j].w, h: size * LH, stop: index, key: false, lineId: d.words[wi].lineId });
      });
    });
    // the built line: the field's words in their final places, small, in up to two centred rows
    const built: BuiltWord[] = [];
    if (o.line) {
      const texts = words.map(w => w.text);
      let bs = builtSize;
      let rows = wrap(texts, box.w, bs, measure);
      while (rows.length > 2 && bs > floor + 1e-6) {
        bs = Math.max(floor, bs * 0.92);
        rows = wrap(texts, box.w, bs, measure);
      }
      rows.slice(0, 2).forEach((row, r) => {
        const text = row.map(i => texts[i]).join(' ');
        const rw = measure(text, bs);
        let x = box.x + (box.w - rw) / 2;
        const y = box.y + r * bs * LH * 1.1;
        row.forEach((i, j) => {
          const offset = j === 0 ? 0 : measure(`${row.slice(0, j).map(k => texts[k]).join(' ')} `, bs);
          x = box.x + (box.w - rw) / 2 + offset;
          built.push({ text: texts[i], x, y, w: measure(texts[i], bs), h: bs * LH, stop: words[i].stop });
        });
      });
    }
    const lineIds = d.lineIds;
    return { id: lineIds.join('+'), lineIds, words, built, builtSize: o.line ? builtSize : 0, size, from: 0, to: 0, fadeIn: 0, fadeOut: 0, stops: ids, first: true, last: true };
  });

  // the key colour: a marked word glows in it, at most 3 key arrivals in any second
  const keyed: number[] = [];
  for (const st of stops) {
    const f = fields[st.field];
    const marked = st.words.filter(i => drafts[st.field].words[i]?.hero);
    if (!marked.length) continue;
    if (keyed.filter(t => t > st.arrive - 1 + 1e-9).length >= CHANGES) continue;
    keyed.push(st.arrive);
    for (const i of marked) f.words[i].key = true;
  }

  // when each field shows: handed over to the next a little before its first stop, or held after its line and faded
  const lyrics = [...(manifest.lyrics ?? [])].sort((a, b) => a.start - b.start);
  const mine = new Set(shown.map(l => l.id));
  const lineEnd = new Map(shown.map(l => [l.id, l.end]));
  const lineStart = new Map(shown.map(l => [l.id, l.start]));
  fields.forEach((f, fi) => {
    const fs = f.stops.map(i => stops[i]);
    const first = fs[0];
    const lastStop = fs.at(-1)!;
    const next = fields[fi + 1];
    const nextFirst = next ? stops[next.stops[0]] : undefined;
    const prev = fields[fi - 1];
    const end = Math.max(...f.lineIds.map(id => lineEnd.get(id) ?? lastStop.sung));
    const n = f.words.length;
    const natural = Math.max(end + o.hold, lastStop.arrive + 0.3 + 0.12 * n);
    // the next line of any part after this field's last line: this field is gone 0.2 s and a frame before it
    const lastLine = f.lineIds.at(-1)!;
    const lastLineStart = lineStart.get(lastLine) ?? first.sung;
    const after = lyrics.find(l => l.start > lastLineStart + 1e-9 && l.id !== lastLine);
    const handsOver = !!nextFirst && natural >= nextFirst.arrive - FIELD_LEAD - 1e-9;
    const bound = after && !mine.has(after.id) ? after.start - LATENESS - frame : Infinity;
    // its last word readable for WHOLE on the drawn frames, whatever the frame rate
    const readBy = lastStop.arrive + WHOLE + frame;
    if (handsOver) {
      // the next field shows SWITCH_LEAD before its first stop, its lens on that stop (seen as its first word lights)
      // and never before the last word has been sung under the lens a moment (SEEN), where the next field allows
      const seen = Math.min(lastStop.end + SEEN + frame, nextFirst.arrive - frame);
      const x = Math.max(seen, clamp(nextFirst.arrive - SWITCH_LEAD, readBy, nextFirst.arrive - frame));
      f.to = Math.max(readBy, Math.min(x, bound, songEnd));
      f.last = false;
      next.first = false;
    } else f.to = Math.max(Math.min(readBy, songEnd), Math.min(natural, bound, songEnd));
    f.fadeOut = Math.min(f.last ? GAP_FADE : FADE, Math.max(0, f.to - readBy));
    // from: a little before the first stop, after the field before, never before 0 nor (another part's line before) 0.2 s before its line
    const firstLineStart = lineStart.get(f.lineIds[0]) ?? first.sung;
    const before = [...lyrics].reverse().find(l => l.start < firstLineStart - 1e-9);
    const floorFrom = before && !mine.has(before.id) ? firstLineStart - LATENESS : -Infinity;
    f.from = !f.first && prev ? prev.to : Math.min(first.arrive, Math.max(0, floorFrom, prev ? prev.to : -Infinity, first.arrive - FIELD_LEAD));
    f.fadeIn = Math.min(f.first ? 0.25 : FADE, Math.max(0, first.arrive - f.from));
  });
  // the lens's glide between stops of a field, scaled to the way; it sets off once the stop's last word is sung where
  // the pace allows. The glow rises as the lens reaches the stop and falls as it leaves
  stops.forEach((st, k) => {
    const prev = stops[k - 1];
    if (!prev || prev.field !== st.field) {
      st.rise = Math.min(RISE, Math.max(0, st.arrive - fields[st.field].from));
      return;
    }
    const way = Math.hypot(st.cx - prev.cx, st.cy - prev.cy) / short;
    const g = clamp(GLIDE_BASE + GLIDE_PER * way, 2 * frame, GLIDE);
    st.glide = Math.min(g, Math.max(GLIDE_MIN, st.arrive - prev.end - frame));
    st.rise = RISE;
    prev.depart = st.arrive - st.glide;
    prev.fall = FALL;
  });
  return { fields, stops, o, region, fps, floor };
};

// ---------------------------------------------------------------------------------------------------------------
// What shows at a moment

/** How much of a field shows at song time t, 0 to 1. */
export const fieldOpacity = (f: Field, t: number): number => {
  if (t < f.from || t >= f.to) return 0;
  const inn = f.fadeIn > 0 ? clamp((t - f.from) / f.fadeIn) : 1;
  const out = f.fadeOut > 0 ? clamp((f.to - t) / f.fadeOut) : 1;
  return Math.min(inn, out);
};

/** A word's brightness at t, before its field's fade: faint, rising to full as the lens arrives, then the sung level. */
export const levelOf = (p: StylePlan, st: Stop, t: number): { level: number; glow: number } => {
  const { faint, sung } = p.o;
  if (t < st.arrive - st.rise) return { level: faint, glow: 0 };
  if (t < st.arrive) {
    const k = st.rise > 0 ? ease((t - (st.arrive - st.rise)) / st.rise) : 1;
    return { level: faint + (1 - faint) * k, glow: k };
  }
  if (t < st.depart) return { level: 1, glow: 1 };
  const k = st.fall > 0 ? ease((t - st.depart) / st.fall) : 1;
  return { level: 1 - (1 - sung) * k, glow: 1 - k };
};

export type WordPose = { key: string; stop: number; text: string; x: number; y: number; w: number; h: number; size: number; opacity: number; level: number; glow: number; keyed: boolean };
export type BuiltPose = { key: string; text: string; x: number; y: number; w: number; h: number; size: number; opacity: number };
export type LensPose = { kind: LensKind; cx: number; cy: number; geom: LensGeom; size: number; opacity: number; moving: boolean };
export type Pose = { field: Field | null; words: WordPose[]; built: BuiltPose[]; lens: LensPose | null };

/** The field that shows at t: one at a time. */
const fieldAt = (p: StylePlan, t: number): Field | null => p.fields.find(f => t >= f.from && t < f.to && fieldOpacity(f, t) > 0) ?? null;

/**
 * The lens at t: on its field's stop, gliding from stop to stop within the field; null when no field shows. It shows
 * with its field and only beside a word drawn brighter than LENS_SEEN, and is at most half strength until LATENESS
 * before the field's first word is sung.
 */
export const lensAt = (p: StylePlan, t: number): LensPose | null => {
  const f = fieldAt(p, t);
  if (!f) return null;
  let k = f.stops[0];
  for (const j of f.stops) if (p.stops[j].arrive - p.stops[j].glide <= t) k = j;
  const st = p.stops[k];
  const fo = fieldOpacity(f, t);
  let brightest = 0;
  for (const w of f.words) brightest = Math.max(brightest, levelOf(p, p.stops[w.stop], t).level * fo);
  const first = p.stops[f.stops[0]];
  const opacity = Math.min(fo, clamp((brightest - LENS_SEEN) / LENS_RAMP), clamp(0.5 + (t - (first.sung - LATENESS)) / LENS_IN));
  const at = (s: Stop) => ({ cx: s.cx, cy: s.cy, tw: s.tw, th: s.th, size: s.size });
  let pos = at(st);
  let moving = false;
  if (t < st.arrive && st.glide > 0 && k !== f.stops[0]) {
    const u = ease((t - (st.arrive - st.glide)) / st.glide);
    const a = at(p.stops[k - 1]);
    const mix = (x: number, y: number) => x + (y - x) * u;
    pos = { cx: mix(a.cx, pos.cx), cy: mix(a.cy, pos.cy), tw: mix(a.tw, pos.tw), th: mix(a.th, pos.th), size: mix(a.size, pos.size) };
    moving = u > 0 && u < 1;
  }
  return { kind: p.o.lens, cx: pos.cx, cy: pos.cy, geom: lensGeom(p.o.lens, pos.tw, pos.th, pos.size), size: pos.size, opacity, moving };
};

/** Everything drawn at song time t: the field's words with their brightness, the built line, the lens. */
export const poseAt = (p: StylePlan, t: number): Pose => {
  const f = fieldAt(p, t);
  if (!f) return { field: null, words: [], built: [], lens: null };
  const fo = fieldOpacity(f, t);
  const words: WordPose[] = f.words.map((w, i) => {
    const { level, glow } = levelOf(p, p.stops[w.stop], t);
    return { key: `${f.id}-${i}`, stop: w.stop, text: w.text, x: w.x, y: w.y, w: w.w, h: w.h, size: f.size, opacity: level * fo, level, glow, keyed: w.key };
  });
  const built: BuiltPose[] = f.built.flatMap((b, i) => {
    const k = clamp((t - p.stops[b.stop].arrive) / BUILT_FADE);
    return k > 0 ? [{ key: `${f.id}-b${i}`, text: b.text, x: b.x, y: b.y, w: b.w, h: b.h, size: f.builtSize, opacity: BUILT_LEVEL * k * fo }] : [];
  });
  return { field: f, words: words.filter(w => w.opacity > 1e-4), built: built.filter(b => b.opacity > 1e-4), lens: lensAt(p, t) };
};

/**
 * What the style draws at song time t, in frame pixels: one box a word of the field that shows (faint, lit or sung) and
 * one a word of the built line that has arrived; [] when nothing shows. The lens is a drawing, not text: no box.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const pose = poseAt(p, t);
  return [...pose.words, ...pose.built].map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, text: w.text }));
};
