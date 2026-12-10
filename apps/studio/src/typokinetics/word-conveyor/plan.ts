// word-conveyor's plan: the song's words as a vertical list that rolls one step per unit, the sung unit resting sharp
// in the focus line while the rows around it are blurred, turned and grey. Pure, with no JSX, so it is tested in node
// with a stand-in measure; index.tsx only draws what `rowsAt` gives for the current frame.
//
// The song is cut into runs (stretches of singing with no long gap). A run is a list of entries (its units, in order);
// a scroll position moves from one entry to the next in a short roll that lands on the entry's sung time, and holds
// still between rolls. Each entry's pose (place, turn, blur, strength) comes from how far it is from the scroll
// position, so the same moment always draws the same frame.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { DEFAULTS, DIRECTIONS, MARKERS, UNITS, type Options } from './options.ts';

/** The shortest time a unit rests sharp in the focus line, seconds: faster words join until they get it. */
export const FLOOR = 0.25;
/** A unit's focus line is never more than this late on its first word's time, seconds. */
export const LATE = 0.2;
/** A unit's reading time: this, plus 0.12 s a word. */
const readTime = (words: number) => 0.3 + 0.12 * words;
/** The last unit of a stretch rests at least this long before the hold, seconds. */
const SOLO = 0.5;
/** The list empties when the next line comes this much after the last unit's natural end, seconds. */
const BREAK = 1.5;
/** Rows of a block sit this many times the size apart. */
export const ROW = 1.1;
/** The room between two entries of the list, a share of the size. */
const GAP = 0.22;
/** Rows away from the focus move this much to the left a step, a share of the size (the fan). */
const FAN = 0.05;
/** Rows away from the focus are this much smaller a step (up to 3 steps). */
const SHRINK = 0.05;
/** Each further row out is this much weaker than the one before it. */
const FALL = 0.7;
/** The most rows a unit wraps into in the focus line. */
const MOST_ROWS = 3;
/** Neighbouring units' sizes stay within this ratio. */
const NEIGHBOUR = 1.15;
/** The size floor, a share of the region's shorter side. */
const FLOOR_SIZE = 0.045;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const within = (v: number, a: number, b: number) => clamp(v, a, b);
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** The options as the plan trusts them: wrong kinds give the defaults, unknown choices the default's, numbers held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  return {
    ...o,
    size: within(o.size, 16, 400),
    weight: within(o.weight, 100, 900),
    font: o.font || DEFAULTS.font,
    unit: pick(UNITS, o.unit, DEFAULTS.unit),
    direction: pick(DIRECTIONS, o.direction, DEFAULTS.direction),
    marker: pick(MARKERS, o.marker, DEFAULTS.marker),
    context: {
      before: Math.round(within(o.context.before, 0, 6)),
      after: Math.round(within(o.context.after, 0, 6)),
      blur: within(o.context.blur, 0, 4),
      tilt: within(o.context.tilt, 0, 15),
      colour: o.context.colour || DEFAULTS.context.colour,
      strength: within(o.context.strength, 0, 1),
    },
    roll: within(o.roll, 1 / 60, 1.5),
    hold: within(o.hold, 0, 5),
  };
};

/** The shortest roll a unit that can join more words gets, frames: shorter, a step reads as a cut. */
export const SHORT_ROLL = 4;
/** A joined word (or a joined line's row) is sung at most this long after its unit's first word, seconds. */
export const EARLY_JOIN = 0.4;
/** A unit's roll starts at most this long before its first word is sung, seconds. */
export const EARLY = 0.2;
/** The most words a unit of one line takes (a unit joining two lines takes at most twice this). */
const MOST_WORDS = 4;

/**
 * The one rule for a step's time, used both to group words and to draw: a unit up for `time` seconds (from its landing
 * to the next landing) rolls in for at most `wanted` seconds and about a third of its time, but not under 4 frames;
 * when that would leave it under its 0.25 s at rest the roll shortens smoothly (keeping the rest at 0.25 s), down to 2
 * frames, and only then does the rest give way. `rest` is what is left: its time sharp at rest.
 */
export const stepOf = (time: number, wanted: number, fps: number): { roll: number; rest: number } => {
  let roll = Math.min(wanted, Math.max(time / 3, SHORT_ROLL / fps));
  if (time - roll < FLOOR) roll = Math.min(roll, Math.max(2 / fps, time - FLOOR));
  return { roll, rest: time - roll };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * sizeScale(region) * 0.5, region.width / 4, region.height / 4);
/** How the size scales with the region: 1 for a region 960 × 1080 or bigger. */
const sizeScale = (region: Region) => Math.min(1, region.width / 960, region.height / 1080);

/** A text's graphemes (letters as they are drawn: a Telugu letter with its marks is one). */
const graphemes = (s: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s];
};

/** The words in rows no wider than `width`, each row as full as it can be; a word wider than a row is cut between its letters. */
const wrap = (words: string[], width: number, size: number, measure: Measure): string[] => {
  const rows: string[] = [];
  for (const word of words) {
    const last = rows[rows.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, size) <= width) rows[rows.length - 1] = `${last} ${word}`;
    else if (measure(word, size) <= width) rows.push(word);
    else {
      let piece = '';
      for (const g of graphemes(word)) {
        if (piece && measure(piece + g, size) > width) {
          rows.push(piece);
          piece = g;
        } else piece += g;
      }
      if (piece) rows.push(piece);
    }
  }
  return rows;
};

/**
 * A unit's rows and size in a column `width` wide: one row at the size, shrunk to fit down to the floor; past that it
 * wraps (2 rows, then 3) at the biggest size that fits; a unit that fits no way is shrunk below the floor to fit.
 */
const layout = (parts: string[][], base: number, floor: number, width: number, height: number, measure: Measure): { rows: string[]; size: number } => {
  const words = parts.flat();
  const one = words.join(' ');
  const fitsHeight = (rows: string[], size: number) => (rows.length - 1) * size * ROW + size <= height;
  if (measure(one, base) <= width) return { rows: [one], size: base };
  // at the size: a row a line (a unit joining two lines), or two rows
  const byLine = parts.map(p => p.join(' '));
  if (parts.length > 1 && byLine.length <= 2 && byLine.every(r => measure(r, base) <= width) && fitsHeight(byLine, base)) return { rows: byLine, size: base };
  const two = wrap(words, width, base, measure);
  if (two.length <= 2 && fitsHeight(two, base)) return { rows: two, size: base };
  const w1 = measure(one, base);
  const shrunk = (base * width) / w1;
  if (shrunk >= floor && parts.length === 1) return { rows: [one], size: shrunk };
  for (let n = 2; n <= MOST_ROWS; n++) {
    for (let size = base; size >= floor - 1e-9; size *= 0.94) {
      const rows = wrap(words, width, size, measure);
      if (rows.length <= n && (rows.length - 1) * size * ROW + size <= height) return { rows, size };
    }
  }
  let size = floor;
  let rows = wrap(words, width, size, measure);
  while ((rows.length > MOST_ROWS || (rows.length - 1) * size * ROW + size > height || rows.some(r => measure(r, size) > width)) && size > 2) {
    size *= 0.92;
    rows = wrap(words, width, size, measure);
  }
  return { rows, size };
};

/** A line's words with their start times: the words' own when they match the text, else spread evenly over the line. */
const wordTimes = (line: LyricLine, n: number): number[] => {
  const own = line.words ?? [];
  const usable = own.length === n && own.every(w => Number.isFinite(w.start));
  const end = Math.max(line.end, line.start + 0.1 * n);
  let at = -Infinity;
  return Array.from({ length: n }, (_, i) => (at = Math.max(at, usable ? own[i].start : line.start + (i * (end - line.start)) / n)));
};

/** One step of the list: a unit of a line, laid out once. */
export type Entry = {
  id: string;
  lineId: string;
  /** Which shown line it is in (0 for the song's first). */
  lineOrd: number;
  rows: string[];
  rowW: number[];
  size: number;
  /** The block's width (its widest row) and height. */
  w: number;
  h: number;
  /** When its first word is sung, when each of its words is, and how many it has. */
  at: number;
  times: number[];
  words: number;
  /** The last shown line it holds words of (a unit can join a second line). */
  lastLine: number;
};
/** A stretch of singing: its entries, when each lands in the focus line and the roll that brings it there. */
export type Run = {
  entries: Entry[];
  /** When entry k rests in the focus line. */
  lands: number[];
  /** The roll that brings entry k into the focus line, seconds (it ends at lands[k]); rolls[0] brings the list in. */
  rolls: number[];
  /** When the last entry stops resting, and how long the roll that takes the list away lasts. */
  restEnd: number;
  exitRoll: number;
  /** Each entry's centre down the list, px from the first's. */
  centres: number[];
  /** When a row to come may show, and over how long it comes in (it shows only once the focus is on its line or the one before). */
  shownFrom: number[];
  shownOver: number[];
  /** When the run starts to show and when it is gone. */
  from: number;
  to: number;
};
export type Geometry = {
  region: Region;
  /** The column's left edge and the focus line's middle, frame px. */
  x0: number;
  focusY: number;
  /** The base size, and the marker's place and size. */
  base: number;
  marker: { x: number; y: number; size: number } | null;
  /** +1 when the list rolls up (the rows to come wait below), -1 when it rolls down. */
  sign: number;
  /** The fade at the region's edge, px. */
  ramp: number;
};
export type StylePlan = { runs: Run[]; o: Options; geo: Geometry };

/** The words of a line split into `count` runs of neighbours, the longest (in characters) as short as it can be. */
const evenSplit = (words: string[], count: number): [number, number][] => {
  const n = words.length;
  const prefix = [0];
  for (const w of words) prefix.push(prefix[prefix.length - 1] + [...w].length + 1);
  const cost = (a: number, b: number) => prefix[b] - prefix[a];
  const best: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let r = 1; r <= count; r++)
    for (let i = r; i <= n; i++)
      for (let j = r - 1; j < i; j++) {
        const c = Math.max(best[r - 1][j], cost(j, i));
        if (c < best[r][i]) ((best[r][i] = c), (cut[r][i] = j));
      }
  const out: [number, number][] = [];
  for (let r = count, i = n; r >= 1; r--) {
    const j = cut[r][i];
    out.unshift([j, i - 1]);
    i = j;
  }
  return out;
};

/**
 * The plan. Each line is cut into units: in the `word` kind a word a unit, words joined (up to 4, sung within 0.4 s of
 * the unit's first) while a unit would otherwise rest under 0.25 s or roll in over less than 4 frames, or while it is
 * under a small target and the next word brings it closer; in the `line` kind a line a unit, a long one in the fewest
 * even phrases that fit. Lines too fast for a unit each share one: the next line joins as a second row of the focus
 * slot. Each unit lands in the focus line on its first word's time (later only to keep the one before it 0.25 s at rest
 * with a 4-frame roll, never more than 0.2 s late; a roll never starts more than 0.2 s before the word), after a roll of
 * at most `roll` seconds and about a third of its time. A line cuts off the line before it (its words still to come
 * join that line's last unit). The list empties after the last line, and wherever the next line comes more than 1.5 s
 * after a stretch's natural end (its reading time and hold). A line with no text is left out; word times are not
 * needed. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = resolve(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, w: Math.max(1, region.width - 2 * edge), h: Math.max(1, region.height - 2 * edge) };
  const base = o.size * sizeScale(region);
  const floor = Math.min(base, FLOOR_SIZE * Math.min(region.width, region.height));
  const markerSize = o.marker === 'arrow' ? base * 0.6 : 0;
  const markerGap = o.marker === 'arrow' ? base * 0.28 : 0;
  const x0 = box.x + markerSize + markerGap + FAN * base * Math.max(o.context.before, o.context.after, 1);
  const width = Math.max(1, box.x + box.w - x0);
  const sign = o.direction === 'down' ? -1 : 1;
  const focusY = box.y + box.h * (sign > 0 ? 0.45 : 0.55);
  const geo: Geometry = {
    region,
    x0,
    focusY,
    base,
    // the marker sits just left of the column, placed from the region alone
    marker: o.marker === 'arrow' ? { x: x0 - markerGap - markerSize, y: focusY, size: markerSize } : null,
    sign,
    ramp: Math.max(1, edge * 0.8),
  };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const r4 = Math.min(o.roll, SHORT_ROLL / fps);
  /** Whether a unit up for `time` seconds both rests its floor and rolls in over 4 frames: if not, it joins more words. */
  const enough = (time: number) => {
    const s = stepOf(time, o.roll, fps);
    return s.rest >= FLOOR - 1e-9 && s.roll >= r4 - 1e-9;
  };
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const lineWords = shown.map(l => l.text.split(/\s+/).filter(Boolean));
  const lineTimes = shown.map((l, i) => wordTimes(l, lineWords[i].length));

  // 1. each line's units, with when each is sung
  type Unit = { lines: number[]; parts: string[][]; times: number[]; at: number; lineEnd: number; nextAt: number; lastOfLine: boolean };
  const units: Unit[] = [];
  shown.forEach((line, li) => {
    const raw = lineWords[li];
    const times = lineTimes[li];
    const nextFirst = li + 1 < shown.length ? lineTimes[li + 1][0] : Infinity;
    // the words sung before the next line comes; the rest join the last unit
    const kept = times.filter(t => t < nextFirst).length;
    if (!kept) return;
    const lineEnd = Math.max(line.end, times[kept - 1]);
    // where the line's last unit really stays: until the next line, unless the list empties first
    const nextAt = nextFirst - (lineEnd + o.hold) > BREAK ? Infinity : nextFirst;
    const timeOf = (i: number, j: number) => (j + 1 < kept ? times[j + 1] : nextAt) - times[i];
    const ok = (i: number, j: number) => enough(timeOf(i, j));
    /** A word may join a unit only when it is sung at most 0.4 s after the unit's first word. */
    const near = (i: number, j: number) => times[j] - times[i] <= EARLY_JOIN + 1e-9;
    let groups: { i: number; j: number }[] = [];
    if (o.unit === 'line') {
      // the fewest even phrases that each fit two rows of the column at the base size
      let count = 1;
      while (count < kept && evenSplit(raw.slice(0, kept), count).some(([a, b]) => measure(raw.slice(a, b + 1).join(' '), base) > 2 * width)) count++;
      groups = evenSplit(raw.slice(0, kept), count).map(([i, j]) => ({ i, j }));
      // a phrase that cannot rest 0.25 s joins the next one
      for (let g = 0; g + 1 < groups.length; ) {
        if (!ok(groups[g].i, groups[g].j)) {
          groups[g].j = groups[g + 1].j;
          groups.splice(g + 1, 1);
        } else g++;
      }
    } else {
      /** The words from `from` on in units that each just reach the floor; null when some cannot. */
      const floorGroups = (from: number) => {
        const out: { i: number; j: number }[] = [];
        let i = from;
        while (i < kept) {
          let j = i;
          while (j + 1 < kept && !ok(i, j)) j++;
          out.push({ i, j });
          i = j + 1;
        }
        while (out.length > 1 && !ok(out[out.length - 1].i, out[out.length - 1].j)) out[out.length - 2].j = out.pop()!.j;
        return out.every(g => ok(g.i, g.j)) ? out : null;
      };
      /** The small target a unit of n words is joined toward: its floor and 0.1 s a word. */
      const target = (n: number) => FLOOR + 0.1 * n;
      let i = 0;
      while (i < kept) {
        let j = i;
        while (j + 1 < kept && j - i + 1 < MOST_WORDS) {
          // too short to rest its floor or roll in over 4 frames: it takes the next word
          if (!ok(i, j)) {
            j++;
            continue;
          }
          // under its small target (stopping at 3 words), the next word brings it closer (overshooting counts as far),
          // it is sung within 0.4 s of the first, and the rest of the line still forms its own units
          const n = j - i + 1;
          const sharp = stepOf(timeOf(i, j), o.roll, fps).rest;
          const deficit = target(n) - sharp;
          if (n < 3 && deficit > 0 && near(i, j + 1) && Math.abs(target(n + 1) - stepOf(timeOf(i, j + 1), o.roll, fps).rest) < deficit && (j + 2 >= kept || floorGroups(j + 1))) {
            j++;
            continue;
          }
          break;
        }
        groups.push({ i, j });
        i = j + 1;
      }
    }
    // as many units, of more even sizes (3 + 1 becomes 2 + 2), when that leaves none too short where one was, and each
    // unit's words are sung within 0.4 s of its first
    const size = (g: { i: number; j: number }) => g.j - g.i + 1;
    if (o.unit === 'word' && groups.length > 1) {
      const counts = groups.map(size);
      const failing = groups.some(g => !ok(g.i, g.j));
      if (failing || Math.max(...counts) - Math.min(...counts) > 1) {
        const m = groups.length;
        const small = Math.floor(kept / m);
        const big = kept % m;
        for (const arrangement of [true, false]) {
          const sizes = Array.from({ length: m }, (_, k) => small + ((arrangement ? k < big : k >= m - big) ? 1 : 0));
          let i = 0;
          const even = sizes.map(n => ({ i, j: (i += n) - 1 }));
          if (even.every(g => ok(g.i, g.j) && near(g.i, g.j))) {
            groups = even;
            break;
          }
        }
      }
    }
    // a last unit still too short joins the one before it while that stays a short unit sung within 0.4 s (else the
    // next line joins it, below)
    while (
      groups.length > 1 &&
      !ok(groups[groups.length - 1].i, groups[groups.length - 1].j) &&
      (o.unit === 'line' || (size(groups[groups.length - 1]) + size(groups[groups.length - 2]) <= MOST_WORDS && near(groups[groups.length - 2].i, groups[groups.length - 1].j)))
    )
      groups[groups.length - 2].j = groups.pop()!.j;
    groups.forEach(({ i, j }, k) => {
      const last = k === groups.length - 1;
      units.push({ lines: [li], parts: [raw.slice(i, last ? raw.length : j + 1)], times: times.slice(i, last ? raw.length : j + 1), at: times[i], lineEnd, nextAt, lastOfLine: last });
    });
  });
  // lines that come too fast for even one unit each: the next line's first words join the unit in the focus slot (as
  // a second row of it), word by word, while the unit would otherwise be too short, it holds at most 2 lines and 8
  // words, and each joined word is sung within 0.4 s of the unit's first
  for (let k = 0; k < units.length; k++) {
    const u = units[k];
    for (;;) {
      const v = units[k + 1];
      if (!v || (u.lastOfLine && !Number.isFinite(u.nextAt)) || enough(v.at - u.at)) break;
      const line = v.lines[0];
      const spans = new Set([...u.lines, line]).size;
      if (spans > 2 || u.times.length + 1 > 2 * MOST_WORDS || v.times[0] - u.at > EARLY_JOIN + 1e-9) break;
      // the next word moves from v to u
      const word = v.parts[0].shift()!;
      const time = v.times.shift()!;
      if (!v.parts[0].length) {
        v.parts.shift();
        v.lines.shift();
      }
      if (u.lines[u.lines.length - 1] === line) u.parts[u.parts.length - 1].push(word);
      else {
        u.parts.push([word]);
        u.lines.push(line);
      }
      u.times.push(time);
      if (!v.times.length) {
        u.lineEnd = v.lineEnd;
        u.nextAt = v.nextAt;
        u.lastOfLine = v.lastOfLine;
        units.splice(k + 1, 1);
      } else {
        v.at = v.times[0];
        u.lastOfLine = false;
      }
    }
  }
  type Draft = { lineOrd: number; lastLine: number; lineId: string; parts: string[][]; texts: string[]; times: number[]; at: number; lineEnd: number };
  const drafts: Draft[] = units.map(u => ({ lineOrd: u.lines[0], lastLine: u.lines[u.lines.length - 1], lineId: shown[u.lines[0]].id, parts: u.parts, texts: u.parts.flat(), times: u.times, at: u.at, lineEnd: u.lineEnd }));

  // 2. stretches of singing: the list empties when the next line comes long after this one's natural end
  const naturalEnd = (d: Draft, land: number) => Math.max(d.lineEnd, land + Math.max(SOLO, readTime(d.texts.length))) + o.hold;
  const groupsOfRuns: Draft[][] = [];
  drafts.forEach((d, k) => {
    const prev = drafts[k - 1];
    if (!prev || (d.lineOrd !== prev.lastLine && d.at - naturalEnd(prev, prev.at) > BREAK)) groupsOfRuns.push([d]);
    else groupsOfRuns[groupsOfRuns.length - 1].push(d);
  });

  // 3. when each entry lands, and the rolls
  const runs: Run[] = [];
  let prevEnd = 0;
  for (const group of groupsOfRuns) {
    const lands: number[] = [];
    // a roll longer than 0.2 s lands that much after the word, so it never starts more than 0.2 s before it
    const shift = Math.max(0, Math.min(o.roll, EARLY + LATE) - EARLY);
    group.forEach((d, k) => {
      if (k === 0) {
        // the list comes in by a roll that starts no earlier than the song or the stretch before
        lands.push(Math.max(d.at + shift, Math.min(d.at + LATE, prevEnd + o.roll), prevEnd + 1 / fps));
        return;
      }
      const prev = lands[k - 1];
      // later only to give the one before its floor at rest and a 4-frame roll, never more than 0.2 s late (unless the times leave no room at all)
      const wanted = Math.max(d.at + shift, prev + FLOOR + r4);
      lands.push(Math.max(Math.min(wanted, d.at + LATE), prev + 3 / fps));
    });
    const K = group.length;
    const last = group[K - 1];
    let restEnd = naturalEnd(last, lands[K - 1]);
    let exitRoll = o.roll;
    if (restEnd + exitRoll > songEnd) {
      const end = songEnd;
      restEnd = Math.max(lands[K - 1], end - exitRoll);
      exitRoll = Math.max(0, end - restEnd);
    }
    if (lands[0] >= songEnd) break;
    const timeOf = (k: number) => (k + 1 < K ? lands[k + 1] - lands[k] : Infinity);
    const rolls = lands.map((land, k) => {
      if (k === 0) return Math.max(1 / fps, Math.min(stepOf(timeOf(0), o.roll, fps).roll, land - prevEnd));
      const r = Math.min(stepOf(lands[k] - lands[k - 1], o.roll, fps).roll, stepOf(timeOf(k), o.roll, fps).roll);
      return Math.min(r, lands[k] - lands[k - 1]);
    });
    // lay out each entry at the base size (a unit too wide wraps to two rows before it shrinks), then keep
    // neighbours within 15 % of each other's size, so one long unit eases the sizes around it instead of jumping
    const laid = group.map(d => layout(d.parts, base, floor, width, box.h, measure));
    const sizes = laid.map(l => l.size);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < sizes.length; k++) sizes[k] = Math.min(sizes[k], sizes[k - 1] * NEIGHBOUR);
      for (let k = sizes.length - 2; k >= 0; k--) sizes[k] = Math.min(sizes[k], sizes[k + 1] * NEIGHBOUR);
    }
    const entries: Entry[] = group.map((d, k) => {
      const { rows, size } = sizes[k] < laid[k].size - 1e-9 ? layout(d.parts, sizes[k], Math.min(floor, sizes[k]), width, box.h, measure) : laid[k];
      const rowW = rows.map(r => measure(r, size));
      return {
        id: `${d.lineId}:${k}`,
        lineId: d.lineId,
        lineOrd: d.lineOrd,
        rows,
        rowW,
        size,
        w: Math.max(...rowW),
        h: (rows.length - 1) * size * ROW + size,
        at: d.at,
        times: d.times,
        words: d.texts.length,
        lastLine: d.lastLine,
      };
    });
    entries.forEach((e, k) => (e.id = `${e.lineId}:${k - entries.findIndex(x => x.lineId === e.lineId)}`));
    const centres: number[] = [0];
    for (let k = 1; k < K; k++) centres.push(centres[k - 1] + (entries[k - 1].h + entries[k].h) / 2 + GAP * base);
    // a row to come shows once the focus is on its line or the line before: it comes in with that line's first roll
    const firstOf = new Map<number, number>();
    entries.forEach((e, k) => {
      for (let l = e.lineOrd; l <= e.lastLine; l++) if (!firstOf.has(l)) firstOf.set(l, k);
    });
    const shownFrom: number[] = [];
    const shownOver: number[] = [];
    entries.forEach(e => {
      const f = firstOf.get(e.lineOrd - 1);
      if (f === undefined || f === 0 || firstOf.get(e.lineOrd) === 0) {
        shownFrom.push(-Infinity);
        shownOver.push(1);
      } else {
        shownFrom.push(lands[f] - rolls[f]);
        shownOver.push(rolls[f]);
      }
    });
    const from = lands[0] - rolls[0];
    const to = restEnd + exitRoll;
    runs.push({ entries, lands, rolls, restEnd, exitRoll, centres, shownFrom, shownOver, from, to });
    prevEnd = to;
  }
  return { runs, o, geo };
};

/** Eases a step in and out. */
const ease = (x: number) => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

/** Where a run's list is at time t: k when entry k rests in the focus line, between two during a roll; -1 before, K after. */
export const scrollAt = (run: Run, t: number): number => {
  const K = run.entries.length;
  if (t >= run.restEnd) return run.exitRoll > 0 ? K - 1 + ease((t - run.restEnd) / run.exitRoll) : K;
  let lo = 0;
  let hi = K - 1;
  // the last entry whose roll has begun
  if (t < run.lands[0] - run.rolls[0]) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (run.lands[mid] - run.rolls[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const k = lo;
  return t >= run.lands[k] ? k : k - 1 + ease((t - (run.lands[k] - run.rolls[k])) / run.rolls[k]);
};

/** How much of the run shows at t: it comes in with its first roll and goes with its last. */
const runAlpha = (run: Run, t: number): number => {
  if (t < run.from || t >= run.to) return 0;
  if (t < run.lands[0]) return ease((t - run.from) / run.rolls[0]);
  if (t > run.restEnd) return 1 - ease((t - run.restEnd) / Math.max(1e-9, run.exitRoll));
  return 1;
};

/** A row of the list as it is drawn at a moment. */
export type Pose = {
  entry: Entry;
  /** Steps from the focus line: 0 at rest in it, below 0 for rows already sung. */
  d: number;
  /** The block's left edge and middle, frame px, and its turn (degrees, about its left middle) and scale. */
  x: number;
  y: number;
  rot: number;
  scale: number;
  /** How strong (0 to 1), how blurred (px) and how far from the grey to the word colour (1 in the focus line). */
  alpha: number;
  blur: number;
  lit: number;
  /** The upright box around each of its rows as drawn (turn and scale applied). */
  boxes: TextBox[];
};

/** The upright box around a rectangle turned by `rot` degrees and scaled by `scale` about the point (px, py). */
const turnedBox = (x: number, y: number, w: number, h: number, px: number, py: number, rot: number, scale: number) => {
  const a = (rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [cx, cy] of [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ]) {
    const dx = (cx - px) * scale;
    const dy = (cy - py) * scale;
    xs.push(px + dx * c - dy * s);
    ys.push(py + dx * s + dy * c);
  }
  const x1 = Math.min(...xs);
  const y1 = Math.min(...ys);
  return { x: x1, y: y1, w: Math.max(...xs) - x1, h: Math.max(...ys) - y1 };
};

/** Every row of the list drawn at song time t, with its pose; [] when the list is empty. */
export const rowsAt = (p: StylePlan, t: number): Pose[] => {
  const run = p.runs.find(r => t >= r.from && t < r.to);
  if (!run) return [];
  const { o, geo } = p;
  const K = run.entries.length;
  const s = scrollAt(run, t);
  const runA = runAlpha(run, t);
  // the list's place: between two entries' centres during a roll, a step past either end before and after
  const centreAt = (x: number) => {
    const ext = GAP * geo.base + geo.base;
    if (x <= 0) return run.centres[0] + x * ext;
    if (x >= K - 1) return run.centres[K - 1] + (x - (K - 1)) * ext;
    const k = Math.floor(x);
    return run.centres[k] + (x - k) * (run.centres[k + 1] - run.centres[k]);
  };
  const at = centreAt(s);
  const { before, after, blur, tilt, strength } = o.context;
  const out: Pose[] = [];
  const lo = Math.max(0, Math.floor(s) - before - 1);
  const hi = Math.min(K - 1, Math.ceil(s) + after + 1);
  for (let j = lo; j <= hi; j++) {
    const e = run.entries[j];
    const d = j - s;
    const ad = Math.abs(d);
    // how many rows show either side: a row comes in and goes out at the window's ends as the list rolls
    const win = d < 0 ? clamp(before + 1 + d) : clamp(after + 1 - d);
    if (win <= 0) continue;
    const ctx = ad >= 1 ? strength * Math.pow(FALL, ad - 1) : 1 - (1 - strength) * ad;
    const shown = d > 0 && Number.isFinite(run.shownFrom[j]) ? clamp((t - run.shownFrom[j]) / run.shownOver[j]) : 1;
    const e2 = geo.sign * d;
    const rot = tilt * e2;
    const scale = 1 - SHRINK * Math.min(ad, 3);
    const x = geo.x0 - FAN * geo.base * ad;
    const y = geo.focusY + geo.sign * (run.centres[j] - at);
    const top = y - e.h / 2;
    const boxes = e.rows.map((text, r) => ({ text, ...turnedBox(x, top + r * e.size * ROW, e.rowW[r], e.size, x, y, rot, scale) }));
    // a row fades as it nears the region's edge, and is not drawn past it
    const R = geo.region;
    const room = Math.min(...boxes.map(b => Math.min(b.x - R.x, b.y - R.y, R.x + R.width - (b.x + b.w), R.y + R.height - (b.y + b.h))));
    const edgeA = clamp(room / geo.ramp);
    const alpha = win * ctx * shown * runA * edgeA;
    if (alpha <= 0.004) continue;
    out.push({
      entry: e,
      d,
      x,
      y,
      rot,
      scale,
      alpha,
      blur: blur * geo.base * (0.06 * Math.min(ad, 1) + 0.025 * Math.max(0, Math.min(ad, 4) - 1)),
      lit: clamp(1 - ad),
      boxes,
    });
  }
  return out;
};

/** How strong the marker is at t: it comes and goes with the list. */
export const markerAt = (p: StylePlan, t: number): number => {
  const run = p.runs.find(r => t >= r.from && t < r.to);
  return run && p.geo.marker ? runAlpha(run, t) : 0;
};

/**
 * What the style draws at song time t, in frame pixels: one box a row of the units in or rolling through the focus
 * line (the rows around them are blurred decoration and have none), turned and scaled as drawn; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => rowsAt(p, t).flatMap(r => (Math.abs(r.d) < 1 ? r.boxes : []));
