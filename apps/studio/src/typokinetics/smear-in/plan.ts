// smear-in's plan: which word (or line) shows when and where, worked out once from the lines. Pure, with no JSX, so it
// is tested in node with a stand-in measure; index.tsx draws it for the current frame. How a word looks at a moment is
// smear.ts.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import { DIRECTIONS, DEFAULTS, type Options } from './options.ts';
import { phaseAt, type Phase, type Spec } from './smear.ts';

/** One row of a unit's text, placed in its block (px from the block's top left). */
export type Row = { text: string; x: number; y: number; w: number; /** Which of the row's words are marked (hero) words. */ marks: boolean[] };
/** What shows at once: a word (or 2 or 3 short ones), or a whole line. */
export type Unit = {
  id: string;
  lineId: string;
  rows: Row[];
  size: number;
  /** The unit's text before any move, centred in the region. */
  block: { x: number; y: number; w: number; h: number };
  hero: boolean;
  /** Whether its marked words take the hero colour: they do, unless that would make gold appear or leave more than 3 times a second. */
  gold: boolean;
  /** How far the word itself slides while it smears, px. */
  slide: number;
  /** How long the trail of copies is, px. */
  trail: number;
  spec: Spec;
};
export type StylePlan = { units: Unit[]; options: Options };

/** Rows sit this many times the size apart. */
const PITCH = 1.15;
/** A beat this close to a word's time moves its arrival onto the beat. */
const BEAT_SNAP = 0.08;
/** A word whose next word comes this much after it has been read leaves by its own smear instead of being cut. */
const BIG_GAP = 0.8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 24, 400, DEFAULTS.size),
    weight: within(o.weight, 100, 900, DEFAULTS.weight),
    tracking: within(o.tracking, -0.1, 1, DEFAULTS.tracking),
    slant: within(o.slant, 0, 25, DEFAULTS.slant),
    show: o.show === 'line' ? 'line' : 'word',
    smear: {
      direction: (DIRECTIONS as readonly string[]).includes(o.smear.direction) ? o.smear.direction : DEFAULTS.smear.direction,
      length: within(o.smear.length, 0, 3, DEFAULTS.smear.length),
      frames: within(o.smear.frames, 1, 12, DEFAULTS.smear.frames),
      exitFrames: within(o.smear.exitFrames, 1, 12, DEFAULTS.smear.exitFrames),
      copies: Math.round(within(o.smear.copies, 2, 14, DEFAULTS.smear.copies)),
    },
    glow: { colour: o.glow.colour || DEFAULTS.glow.colour, strength: within(o.glow.strength, 0, 3, DEFAULTS.glow.strength) },
    wobble: within(o.wobble, 0, 4, DEFAULTS.wobble),
    hold: within(o.hold, 0, 5, DEFAULTS.hold),
    join: within(o.join, 0, 1, DEFAULTS.join),
    hero: within(o.hero, 1, 3, DEFAULTS.hero),
    heroColour: o.heroColour || DEFAULTS.heroColour,
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

const bareWord = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The words of a line that its htmlText marks with <b>, lower case without marks. */
const heroWords = (line: LyricLine): Set<string> => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  const out = new Set<string>();
  if (typeof html !== 'string') return out;
  for (const m of html.matchAll(/<b>([\s\S]*?)<\/b>/gi)) for (const w of m[1].split(/\s+/)) if (w) out.add(bareWord(w));
  return out;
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

/** A line's words with their start and end times: the words' own when they match the text, else spread evenly over the line. */
const timedWords = (line: LyricLine, n: number): { start: number; end: number }[] => {
  const end = Math.max(line.end, line.start + 0.4);
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start) && Number.isFinite(w.end));
  const step = (end - line.start) / n;
  let at = line.start;
  return Array.from({ length: n }, (_, i) => {
    const start = Math.max(at, usable ? own[i].start : line.start + i * step);
    const stop = Math.max(start, usable ? own[i].end : line.start + (i + 1) * step);
    at = start;
    return { start, end: stop };
  });
};

type Draft = { id: string; lineId: string; texts: string[]; hero: boolean; marks: boolean[]; at: number; end: number; words: number; avail: number };

/** The smear-in's time for a unit that is up for `time` seconds: the wanted frames, at most a third of it, never under a frame. */
const enterOf = (wanted: number, time: number, fps: number) => Math.max(1 / fps, Math.min(wanted, time / 3));

/**
 * A unit for each word of a line, or one for the whole line. Words join (more than 3 when the song is that fast, up to
 * the line) until the unit is sharp for at least `join` seconds after its smear-in, and for its reading time (0.3 s
 * and 0.12 s a word) when the song allows. Each shows from its own time (moved onto a beat within 0.08 s) until the
 * next unit arrives and cuts it (a hard cut: no two words show at once). A unit with no next one soon holds for its
 * reading time and then smears away. A line cuts off the line before it. A line with no text is left out; word times
 * are not needed (a line with none gets its words spread over it). An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const beats = o.beats ? (manifest.beats?.list ?? []).map(b => b.t).filter(Number.isFinite) : [];
  const snap = (t: number) => {
    let best = t;
    let d = BEAT_SNAP;
    for (const b of beats) if (Math.abs(b - t) <= d) ((d = Math.abs(b - t)), (best = b));
    return Math.max(0, best);
  };
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const wantedEnter = o.smear.frames / fps;
  /** The least sharp time, joining or not: the smear-in drops to 2 frames to get it. */
  const floor = o.join <= 0 ? 0 : Math.min(o.join, 0.25);
  /** The small target a unit is joined toward when it is under it: the sharp floor and 0.1 s a word. */
  const target = (n: number) => (o.join <= 0 ? 0 : o.join + 0.1 * n);
  /** The smear-in of a unit that is up for `time`, and its sharp time: the grouping and the drawing both use this. */
  const smearIn = (wanted: number, time: number) => {
    let enter = enterOf(wanted, time, fps);
    // a unit that would miss its sharp floor smears in over 2 frames at most
    if (time - enter < floor) enter = Math.min(enter, 2 / fps);
    return { enter, sharp: time - enter };
  };
  const sharpOf = (time: number) => smearIn(wantedEnter, time).sharp;

  // 1. what shows at once, and when it arrives
  const drafts: Draft[] = [];
  const sizes = new Map<string, number>();
  const rowsOf = new Map<string, string[][]>();
  shown.forEach((line, li) => {
    const raw = line.text.split(/\s+/).filter(Boolean);
    const times = timedWords(line, raw.length);
    const heroes = heroWords(line);
    const marked = raw.map(w => heroes.has(bareWord(w)));
    // a line whose words are all marked has no hero
    const anyHero = marked.some(Boolean) && !marked.every(Boolean);
    const caps = (s: string) => (o.caps ? s.toLocaleUpperCase() : s);
    // when the next line's first word arrives: it cuts this line's last unit
    const nextLine = shown[li + 1];
    const nextLineAt = nextLine ? snap(timedWords(nextLine, nextLine.text.split(/\s+/).filter(Boolean).length)[0].start) : Infinity;
    /** How long the unit of words i..j can be up: until the next unit, the last until the next line cuts it. */
    const timeOf = (i: number, j: number) => (j + 1 < raw.length ? times[j + 1].start - times[i].start : nextLineAt - times[i].start);
    /** How sharp the unit of words i..j can be. */
    const sharpAt = (i: number, j: number) => sharpOf(timeOf(i, j));
    /** The words from i to the end in units that each just get their sharp floor, the last merged back when it cannot; null when some unit cannot. */
    const floorGroups = (from: number) => {
      const out: { i: number; j: number }[] = [];
      let i = from;
      while (i < raw.length) {
        let j = i;
        while (j + 1 < raw.length && sharpAt(i, j) < floor - 1e-9) j++;
        out.push({ i, j });
        i = j + 1;
      }
      while (out.length > 1 && sharpAt(out[out.length - 1].i, out[out.length - 1].j) < floor - 1e-9) {
        const last = out.pop()!;
        out[out.length - 1].j = last.j;
      }
      return out.every(g => sharpAt(g.i, g.j) >= floor - 1e-9) ? out : null;
    };
    const groups: { i: number; j: number }[] = [];
    if (o.show === 'line') groups.push({ i: 0, j: raw.length - 1 });
    else {
      let i = 0;
      while (i < raw.length) {
        let j = i;
        while (j + 1 < raw.length) {
          const sharp = sharpAt(i, j);
          const n = j - i + 1;
          // (a) too short to be sharp for its floor: it takes the next word
          if (sharp < floor - 1e-9) {
            j++;
            continue;
          }
          // (b) under its small target (units joined this way stop at 3 words), and the next word brings it closer, and the rest of the line still forms its own units
          const deficit = target(n) - sharp;
          if (n < 3 && deficit > 0 && Math.max(0, target(n + 1) - sharpAt(i, j + 1)) < deficit && (j + 2 >= raw.length || floorGroups(j + 1))) {
            j++;
            continue;
          }
          break;
        }
        groups.push({ i, j });
        i = j + 1;
      }
      // a last unit too short for its sharp floor joins the one before it
      while (groups.length > 1) {
        const last = groups[groups.length - 1];
        if (sharpAt(last.i, last.j) >= floor - 1e-9) break;
        groups.pop();
        groups[groups.length - 1].j = last.j;
      }
    }
    const made: Draft[] = groups.map(({ i, j }, k) => ({
      id: `${line.id}:${k}`,
      lineId: line.id,
      texts: raw.slice(i, j + 1).map(caps),
      hero: anyHero && marked.slice(i, j + 1).some(Boolean),
      marks: marked.slice(i, j + 1).map(m => anyHero && m),
      at: times[i].start,
      end: j === raw.length - 1 ? Math.max(line.end, times[j].end) : times[j].end,
      words: j - i + 1,
      avail: timeOf(i, j),
    }));
    // arrivals move onto beats, but never so that a unit loses the time it was given
    made.forEach((d, k) => {
      const s = snap(d.at);
      const prev = made[k - 1]?.at ?? -Infinity;
      const next = made[k + 1]?.at ?? (nextLineAt === Infinity ? Infinity : nextLineAt);
      const margin = 0.375;
      if (s !== d.at && s - prev >= Math.min(margin, d.at - prev) && next - s >= Math.min(margin, next - d.at)) d.at = s;
      else d.at = Math.max(0, d.at);
    });
    // one size for the line: every unit of it fits the box at that size (a long unit wraps into rows)
    let size = Math.min(o.size, box.height * 0.8);
    const unitRows = (sz: number) => made.map(d => wrap(d.texts, box.width, sz, measure));
    let rows = unitRows(size);
    const tooBig = () => rows.some(r => Math.max(...r.map(x => measure(x, size))) > box.width || (r.length - 1) * size * PITCH + size > box.height);
    while (tooBig() && size > 4) {
      size *= 0.92;
      rows = unitRows(size);
    }
    sizes.set(line.id, size);
    rowsOf.set(line.id, rows);
    drafts.push(...made);
  });

  // 2. a line cuts off the line before it
  const firstAt = new Map<string, number>();
  for (const d of drafts) if (!firstAt.has(d.lineId)) firstAt.set(d.lineId, d.at);
  const order = shown.map(l => l.id);
  const cutoffOf = (lineId: string) => {
    const k = order.indexOf(lineId);
    for (let n = k + 1; n < order.length; n++) {
      const at = firstAt.get(order[n]);
      if (at !== undefined) return at;
    }
    return Infinity;
  };
  const kept = drafts.filter(d => d.at < cutoffOf(d.lineId)).sort((a, b) => a.at - b.at);

  // 3. when each one is up: from its arrival until the next arrives (a hard cut), or by its own smear-off
  const units: Unit[] = [];
  let side = 1;
  kept.forEach((d, k) => {
    const next = kept[k + 1];
    const cutoff = cutoffOf(d.lineId);
    const hero = d.hero;
    const amp = hero ? o.hero : 1;
    const nextAt = next ? next.at : Infinity;
    const room = Math.min(nextAt, cutoff) - d.at;
    const enterTime = smearIn((o.smear.frames * amp) / fps, room).enter;
    const own = Math.max(d.end, d.at + enterTime + Math.max(0.3 + 0.12 * d.words, o.hold));
    let exitFrom: number;
    let to: number;
    if (nextAt <= own + BIG_GAP) {
      // the next one arrives and cuts this one
      exitFrom = nextAt;
      to = nextAt;
    } else {
      exitFrom = own;
      to = own + o.smear.exitFrames / fps;
    }
    to = Math.min(to, cutoff, songEnd);
    exitFrom = Math.min(exitFrom, to);
    if (to - d.at < 2 / fps) return;
    const sz = sizes.get(d.lineId) ?? o.size;
    const lineUnits = rowsOf.get(d.lineId)!;
    const lineKept = drafts.filter(x => x.lineId === d.lineId);
    const rowTexts = lineUnits[lineKept.indexOf(d)];
    const rowW = rowTexts.map(r => measure(r, sz));
    const bw = Math.max(...rowW);
    const bh = (rowTexts.length - 1) * sz * PITCH + sz;
    const block = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
    // the word may slide only as far as the room it has beside it in the region
    const margin = Math.max(0, (region.width - bw) / 2 - 0.02 * sz - 1);
    const reach = sz * 0.55 * o.smear.length * (hero ? 1 + 0.4 * (amp - 1) : 1);
    const dirSide = o.smear.direction === 'left' ? -1 : o.smear.direction === 'right' ? 1 : (side = -side);
    units.push({
      id: d.id,
      lineId: d.lineId,
      rows: rowTexts.map((text, r) => {
        const before = rowTexts.slice(0, r).reduce((n, t) => n + t.split(' ').length, 0);
        return { text, x: (bw - rowW[r]) / 2, y: r * sz * PITCH, w: rowW[r], marks: d.marks.slice(before, before + text.split(' ').length) };
      }),
      size: sz,
      block,
      hero,
      gold: false,
      slide: Math.min(reach, margin),
      trail: Math.min(sz * 1.2 * o.smear.length * amp, region.width / 2),
      spec: { from: d.at, to, enterTime, exitFrom, exitTime: Math.max(1 / fps, to - exitFrom), side: dirSide as 1 | -1, seed: hash(d.id) },
    });
  });

  // 4. which hero words take the hero colour: no more than 3 whole-word colour changes in any second
  const changes: number[] = [];
  const valid = (c: number[]) => c.every((t, m) => m + 3 >= c.length || c[m + 3] - t >= 1);
  let prevGold = false;
  units.forEach((u, k) => {
    let gold = false;
    if (u.hero) {
      const tentative = [...changes];
      if (!prevGold) tentative.push(u.spec.from);
      const following = units[k + 1];
      if (following && !following.hero) tentative.push(following.spec.from);
      gold = valid(tentative);
    }
    if (gold !== prevGold) changes.push(u.spec.from);
    u.gold = gold;
    prevGold = gold;
  });
  return { units, options: o };
};

/** What shows at song time t: each unit with how it looks at that moment. */
export const liveAt = (p: StylePlan, t: number): { unit: Unit; phase: Phase }[] =>
  p.units.flatMap(unit => {
    const phase = phaseAt(unit.spec, t, p.options.wobble);
    return phase ? [{ unit, phase }] : [];
  });

/**
 * What the style draws at song time t, in frame pixels: one box a row of what shows, the upright box its sharp text is
 * laid out in with the word's slide and wobble of that moment applied, before the trail of copies, the blur and the
 * glow around it; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  liveAt(p, t).flatMap(({ unit, phase }) => {
    const dx = phase.slide * unit.slide + phase.wx * unit.size;
    const dy = phase.wy * unit.size;
    return unit.rows.map(r => ({ x: unit.block.x + r.x + dx, y: unit.block.y + r.y + dy, w: r.w, h: unit.size, text: r.text }));
  });
