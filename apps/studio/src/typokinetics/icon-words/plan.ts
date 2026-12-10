// icon-words' plan: which words stand where, when each comes in, where each icon sits and when it draws on and gives
// way, and when the line clears. Worked out once from the lines; pure, with no JSX, so it is tested in node with a
// stand-in measure. index.tsx only draws `drawAt(plan, t)`.
//
// A line is laid out first, a slot a word (and a slot of its own for an icon that sits beside its word), so nothing
// moves when an icon comes or goes. Words come in at their places as they are sung and stay; the line clears in one
// pass as the next line comes. An icon in place draws on in its word's slot just before the word is sung and gives
// way to the word as it is sung; where the song leaves no room for that, it sits beside the word instead.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash } from '../random.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { ICONS, iconFor, iconMapOf, type IconName, type Motion } from './icons.ts';
import { DEFAULTS, PLACES, type Options } from './options.ts';

/** Seconds a word comes in before it is sung (an icon's word comes in as it is sung). */
export const LEAD = 0.1;
/** The earliest an icon (or a word's letter shapes) shows before its word is sung, s. */
export const ICON_EARLY = 0.4;
/** The least time an icon needs in its word's slot to be drawn and seen, s; with less it sits beside the word. */
export const PLACE_MIN = 0.3;
/** The earliest letter shapes (and the word's other letters, dimmed) show before their word is sung, s. */
export const SYMBOL_EARLY = 0.2;
/** The least time letter shapes need before their word, s; with less there are none. */
export const SYMBOL_MIN = 0.15;
/** An icon that drew in its word's slot settles beside the word this long before the word is sung, s. */
export const SETTLE = 0.12;
/** A word whose icon drew in its slot pops in this long before it is sung, as the icon slides out (no empty slot). */
export const OVERLAP = 0.05;
/** An icon settled beside its word is this share of its height in the word's slot. */
export const REST = 0.7;
/** The word's other letters show this strongly while letter shapes stand in its slot. */
export const GHOST = 0.55;
/** At most this many marked words arrive in the key colour in any one second. */
export const KEY_CAP = 3;
/** The most an icon takes to draw on, s. */
export const DRAW = 0.2;
/** The most a line stays into the next line's first word, s (that word, coming in then, still reads within 0.2 s, a frame included). */
export const LATE = 0.08;
/** The least a built line stays whole (every word at 0.9 strength or more), s. */
export const WHOLE = 0.25;
/** In a score: a line has gone this long (and a frame) before the next line of another part starts. */
export const PART_MARGIN = 0.2;
/** At most this many changes of the line's look in any one second. */
export const CAP = 3;
/** One slow cycle of an icon's motion in place, s. */
export const MOTION_PERIOD = 1.25;
/** An icon's height beside a word of size 1. */
export const ICON_H = 1.45;
/** A line is held until the next one comes (one pass) when that comes within this many seconds of its reading time. */
const BRIDGE = 0.8;
/** Words that arrive together come one after another this many seconds apart. */
const STAGGER = 0.03;
/** A word's pop and the line's fade, s (upper bounds: a short line shortens them). */
const ENTER = 0.3;
const EXIT = 0.12;
/** How far through its pop a word is at 0.9 strength, a share of the pop's time. */
const POP_09 = 0.18;
/** Rows sit this many times their size apart; a word's baseline sits this far down its box. */
const PITCH = 1.2;
export const BASELINE = 0.84;
/** Room kept for a word that swells past its place as it pops, and for an icon's sway. */
const SWELL = 1.1;
const MAX_ROWS = 3;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const num = (v: number, a: number, b: number) => clamp(Number.isFinite(v) ? v : a, a, b);
/** A line stays whole this long once built: about 0.3 s plus 0.12 s a word, at least 0.9 s, and the hold. */
const readOf = (words: number, hold: number): number => Math.max(0.9, 0.3 + 0.12 * words) + hold;

/** The options as plan can trust them, with the caller's icon map read (as given: an object or text). */
export type Checked = Omit<Options, 'icons'> & { iconMap: Map<string, IconName | null> };

/** The options as plan can trust them: a value of the wrong kind or a choice the style lacks gives the default, a number is kept in range. */
export const checked = (options: unknown): Checked => {
  const raw = options && typeof options === 'object' ? (options as { icons?: unknown }).icons : undefined;
  const o = likeDefaults(DEFAULTS, options);
  const { icons: _icons, ...rest } = o;
  return {
    ...rest,
    size: num(o.size, 0.04, 0.25),
    weight: num(o.weight, 100, 900),
    most: Math.round(num(o.most, 1, 3)),
    place: (PLACES as readonly string[]).includes(o.place) ? o.place : DEFAULTS.place,
    colour: /^#[0-9a-f]{3,8}$|^rgba?\(/i.test(o.colour.trim()) ? o.colour.trim() : '',
    hold: num(o.hold, 0, 10),
    iconMap: iconMapOf(raw),
  };
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number =>
  Math.min(num(o.size, 0.04, 0.25) * Math.min(region.width, region.height) * 0.5, region.width / 4, region.height / 4);

export type ShapeKind = 'circle' | 'triangle' | 'square';
/** A word standing in its slot: its box (top left, width, size) in frame pixels, when it comes in and when it is sung. */
export type PWord = { text: string; x: number; y: number; w: number; size: number; hero: boolean; row: number; from: number; start: number; key: boolean };
export type Box = { x: number; y: number; w: number; h: number };
/**
 * An icon: its first box in frame pixels (x, y, w, h), when it starts to draw on, when it is drawn, and when it has gone
 * (with its line). In place ('swap') it draws in its word's slot, then from `leave - SETTLE` slides and shrinks into its
 * `rest` box beside the word, there by `leave` (when the word is sung), and stays with the line. Beside its word
 * ('beside') it draws in its own slot after the word as the word comes in, and stays with the line.
 */
export type PIcon = Box & { name: IconName; motion: Motion; word: number; mode: 'swap' | 'beside'; from: number; drawn: number; leave: number; to: number; rest: Box | null; seed: number; key: string };
/** A plain shape standing in a letter's slot: its centre and size in frame pixels. */
export type PShape = { kind: ShapeKind; x: number; y: number; s: number };
/** A piece of a word drawn dimmed beside its letter shapes: its text and its left edge and width in frame pixels. */
export type PPiece = { text: string; x: number; w: number };
/** The shapes of a marked word and its other letters (dimmed), from `from` until the word comes in at `to`. */
export type PSymbols = { word: number; shapes: PShape[]; pieces: PPiece[]; from: number; to: number; key: string };
/** A line as it is drawn: it shows from `from`, holds whole until `clearFrom` and has gone by `to`. */
export type Screen = {
  id: string;
  words: PWord[];
  rows: number;
  size: number;
  from: number;
  clearFrom: number;
  to: number;
  enterSeconds: number;
  icons: PIcon[];
  symbols: PSymbols | null;
  timed: boolean;
};
export type StylePlan = { screens: Screen[]; options: Checked; fps: number; dropped: string[] };

type SungWord = { text: string; start: number; end: number; hero: boolean };

/** Which words are marked: the <b>…</b> spans of the line's htmlText, in word order. */
const heroFlags = (line: LyricLine): boolean[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: string }).htmlText ?? '';
  const flags: boolean[] = [];
  let bold = false;
  for (const part of html.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(part)) bold = true;
    else if (/^<\/b>$/i.test(part)) bold = false;
    else for (const _ of part.split(/\s+/).filter(Boolean)) flags.push(bold);
  }
  return flags;
};

/** A line's words with their sung times. A line with no word times has every word at the line's start (it shows whole). */
const sungWords = (line: LyricLine): { words: SungWord[]; timed: boolean } => {
  const flags = heroFlags(line);
  const timed = (line.words ?? []).filter(w => w.text.trim());
  const base = timed.length
    ? timed.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }))
    : line.text
        .split(/\s+/)
        .filter(Boolean)
        .map(text => ({ text, start: line.start, end: line.end }));
  // a line whose words are all marked has no marked word
  const some = flags.slice(0, base.length).some(Boolean) && !base.every((_, i) => flags[i]);
  return { words: base.map((w, i) => ({ ...w, hero: some && !!flags[i] })), timed: timed.length > 0 };
};

/** The line's icon words: marked words first, then the others in order, at most `most`, none the cap left out. */
export const pickIcons = (lineId: string, words: { text: string; hero: boolean }[], o: Checked, dropped: ReadonlySet<string>): { k: number; name: IconName }[] => {
  const found = words.map((w, k) => ({ k, name: iconFor(w.text, o.iconMap), hero: w.hero })).filter((c): c is { k: number; name: IconName; hero: boolean } => !!c.name);
  const order = [...found.filter(c => c.hero), ...found.filter(c => !c.hero)].filter(c => !dropped.has(`${lineId}:${c.k}`));
  return order
    .slice(0, o.most)
    .map(({ k, name }) => ({ k, name }))
    .sort((a, b) => a.k - b.k);
};

/** The words (as widths, in order) in rows no wider than `width`, as even as the fewest rows allow. */
const balanced = (widths: number[], space: number, width: number): number[][] => {
  const fill = (limit: number) => {
    const rows: number[][] = [];
    let used = 0;
    widths.forEach((w, i) => {
      const last = rows[rows.length - 1];
      if (last && used + space + w <= limit) {
        last.push(i);
        used += space + w;
      } else {
        rows.push([i]);
        used = w;
      }
    });
    return rows;
  };
  const first = fill(width);
  if (first.length < 2) return first;
  let lo = Math.max(...widths);
  let hi = width;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fill(mid).length <= first.length) hi = mid;
    else lo = mid;
  }
  return fill(hi);
};

/** Which letters of a word get a shape, and which shape: round letters a circle, pointed ones a triangle, others a square. */
export const shapeLetters = (text: string): { j: number; kind: ShapeKind }[] => {
  const letters = [...text].map((ch, j) => ({ ch, j })).filter(({ ch }) => /\p{L}/u.test(ch));
  const kindOf = (ch: string): ShapeKind => (/[oOqQ0cCgG]/.test(ch) ? 'circle' : /[aAvVwWyYkKxX]/.test(ch) ? 'triangle' : 'square');
  const most = Math.min(3, Math.ceil(letters.length / 2));
  const chosen: { j: number; kind: ShapeKind }[] = [];
  const take = (list: typeof letters) => {
    for (const { ch, j } of list)
      if (chosen.length < most && !chosen.some(c => Math.abs(c.j - j) < 2)) chosen.push({ j, kind: kindOf(ch) });
  };
  take(letters.filter(({ ch }) => kindOf(ch) !== 'square'));
  take(letters.filter((_, i) => i % 2 === 0));
  take(letters);
  return chosen.sort((a, b) => a.j - b.j);
};

type Line = { line: LyricLine; words: SungWord[]; timed: boolean };

/** One plan with the icons in `dropped` left out (the cap's choice). */
const planOnce = ({ lines, region, options: o, manifest, fps, measure }: PlanInput<Checked>, dropped: ReadonlySet<string>): StylePlan => {
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const short = Math.min(region.width, region.height);
  const floor = 0.05 * short;
  const room = { w: box.width / SWELL, h: box.height / SWELL };
  const frame = 1 / fps;
  const songEnd = (manifest.audio?.duration ?? Infinity) - frame;
  // in a score: the next line of any other part after a line, by the line's start
  const own = new Set(lines.map(l => l.id));
  const others = (manifest.lyrics ?? []).filter(l => !own.has(l.id) && l.text?.trim()).map(l => l.start);
  const otherAfter = (t: number) => Math.min(Infinity, ...others.filter(s => s > t + 1e-6));
  // ...and a line that follows another part's line shows no earlier than that part allows a style to start (0.2 s ahead)
  const afterOther = (line: LyricLine) => {
    const before = (manifest.lyrics ?? []).filter(l => l.text?.trim() && l.start < line.start - 1e-6).reduce<LyricLine | null>((a, l) => (!a || l.start >= a.start ? l : a), null);
    return before && !own.has(before.id) ? line.start - PART_MARGIN : -Infinity;
  };

  const sung: Line[] = [...lines]
    .filter(l => l.text.trim())
    .sort((a, b) => a.start - b.start)
    .map(line => ({ line, ...sungWords(line) }))
    .filter(s => s.words.length);
  const cands = sung.map(s => pickIcons(s.line.id, s.words, o, dropped));
  /** The earliest a line would like to show: its first word's arrival, or an icon's in place, never before 0 s. */
  const wantFrom = (i: number): number => {
    const { line, words, timed } = sung[i];
    let w = Math.max(0, words[0].start - LEAD);
    if (timed && o.place === 'swap') for (const c of cands[i]) w = Math.min(w, Math.max(0, words[c.k].start - ICON_EARLY, afterOther(line)));
    return w;
  };

  const screens: Screen[] = [];
  let handover = -Infinity;
  sung.forEach(({ line, words, timed }, i) => {
    const n = words.length;
    const earliest = Math.max(handover, afterOther(line));
    // ---- where each icon goes: in place when the slot has room before the word is sung, else beside it
    const decided = cands[i].map(c => {
      if (!timed || o.place !== 'swap') return { ...c, mode: 'beside' as const, from: 0 };
      const from = Math.max(0, words[c.k].start - ICON_EARLY, earliest);
      return words[c.k].start - from >= PLACE_MIN - 1e-9 ? { ...c, mode: 'swap' as const, from } : { ...c, mode: 'beside' as const, from: 0 };
    });
    // letter shapes: a line with no icon, on its first marked word, when there is room before it is sung
    let symbolWord = -1;
    let symbolFrom = 0;
    const symbolKey = `${line.id}:s`;
    if (o.symbols && timed && !decided.length && !dropped.has(symbolKey)) {
      const k = words.findIndex(w => w.hero && shapeLetters(w.text).length);
      if (k >= 0) {
        const from = Math.max(0, words[k].start - SYMBOL_EARLY, earliest);
        if (words[k].start - from >= SYMBOL_MIN - 1e-9) {
          symbolWord = k;
          symbolFrom = from;
        }
      }
    }

    // ---- the layout: a slot a word, and an icon beside its word in a slot of its own
    const texts = words.map(w => w.text);
    const layoutAt = (size: number) => {
      const space = Math.max(measure(' ', size), 0.26 * size) + 0.08 * size;
      const widths = texts.map(t => measure(t, size));
      const iconBoxes = decided.map(d => {
        const aspect = ICONS[d.name].aspect;
        let h = ICON_H * size;
        let w = aspect * h;
        const maxW = d.mode === 'beside' ? 2.4 * size : widths[d.k] + 0.9 * space;
        if (w > maxW) {
          const f = d.mode === 'beside' ? maxW / w : Math.max(0.6, maxW / w);
          w *= f;
          h *= f;
        }
        return { w, h };
      });
      // the slot beside its word: the icon itself when it sits beside, its settled (smaller) self after the swap
      const sideBoxes = decided.map((d, i) => {
        if (d.mode === 'beside') return iconBoxes[i];
        let h = REST * ICON_H * size;
        let w = ICONS[d.name].aspect * h;
        if (w > 1.8 * size) {
          h *= (1.8 * size) / w;
          w = 1.8 * size;
        }
        return { w, h };
      });
      const items = widths.map((w, k) => {
        const d = decided.findIndex(x => x.k === k);
        return d >= 0 ? w + 0.6 * space + sideBoxes[d].w : w;
      });
      const rows = balanced(items, space, room.w);
      const rowW = rows.map(r => r.reduce((s, k) => s + items[k], 0) + space * (r.length - 1));
      return { space, widths, iconBoxes, sideBoxes, rows, rowW, height: rows.length * size * PITCH };
    };
    let size = Math.max(o.size * short, floor);
    let L = layoutAt(size);
    while ((Math.max(...L.rowW) > room.w || L.height > room.h || (L.rows.length > MAX_ROWS && size > floor)) && size > 2) {
      size *= 0.94;
      L = layoutAt(size);
    }
    const cx = box.x + box.width / 2;
    const top = box.y + (box.height - L.height) / 2;
    const placed: PWord[] = new Array(n);
    L.rows.forEach((r, ri) => {
      let x = cx - L.rowW[ri] / 2;
      for (const k of r) {
        placed[k] = { text: texts[k], x, y: top + ri * size * PITCH + ((PITCH - 1) * size) / 2, w: L.widths[k], size, hero: words[k].hero, row: ri, from: 0, start: words[k].start, key: words[k].hero };
        const d = decided.findIndex(q => q.k === k);
        x += (d >= 0 ? L.widths[k] + 0.6 * L.space + L.sideBoxes[d].w : L.widths[k]) + L.space;
      }
    });

    // ---- the times
    const swapped = new Set(decided.filter(d => d.mode === 'swap').map(d => d.k));
    let prev = -Infinity;
    placed.forEach((w, k) => {
      const nominal = !timed
        ? Math.max(0, line.start - LEAD)
        : swapped.has(k)
          ? words[k].start - OVERLAP
          : k === symbolWord
            ? words[k].start
            : Math.max(0, words[k].start - LEAD);
      w.from = Math.max(nominal, handover, prev + STAGGER);
      prev = w.from;
    });
    const froms = placed.map(w => w.from);
    const graphicFroms = [...decided.filter(d => d.mode === 'swap').map(d => d.from), ...(symbolWord >= 0 ? [symbolFrom] : [])];
    const first = Math.min(...froms, ...graphicFroms);
    const last = Math.max(...froms);
    const sungEnd = Math.max(line.end, ...words.map(w => w.end));
    const next = sung[i + 1];
    const bound = otherAfter(line.start) - PART_MARGIN - frame;
    const whole = WHOLE + frame;
    const seconds = (e: number, f: number) => {
      const settled = last + POP_09 * e;
      let to = Math.max(last + readOf(n, o.hold), sungEnd) + f;
      if (next) {
        const comes = wantFrom(i + 1);
        // the next line is close: hold until it comes, so one pass clears this line and brings that one
        if (comes > to && comes - to <= BRIDGE) to = comes;
        to = Math.min(Math.max(to, settled + whole + 0.9 * f), next.words[0].start + LATE);
      }
      let fade = f;
      if (to > bound) {
        // another part's line comes: the exit goes first, then the hold, never under WHOLE
        fade = Math.min(f, 2 * frame);
        to = Math.max(bound, settled + whole + 0.9 * fade);
      }
      to = Math.min(Math.max(to, last + 0.05 + fade), songEnd);
      return { e, f: fade, to, whole: to - 0.9 * fade - settled };
    };
    const tries = [
      [ENTER, EXIT],
      [ENTER, EXIT / 2],
      [ENTER, 0],
      [0.18, 0],
      [0.1, 0],
      [2 * frame, 0],
    ].map(([e, f]) => seconds(e, f));
    const pick = tries.find(t => t.whole >= whole) ?? tries[tries.length - 1];
    const to = pick.to;

    const icons: PIcon[] = decided.map((d, i) => {
      const { motion } = ICONS[d.name];
      const word = placed[d.k];
      const { w, h } = L.iconBoxes[i];
      const y = word.y + size / 2 - h / 2;
      const key = `${line.id}:${d.k}`;
      const seed = hash(key) % 1000;
      const side = L.sideBoxes[i];
      const sideBox = { x: word.x + word.w + 0.6 * L.space, y: word.y + size / 2 - side.h / 2, w: side.w, h: side.h };
      if (d.mode === 'swap') {
        const x = clamp(word.x + word.w / 2 - w / 2, box.x, box.x + box.width - w);
        const leave = Math.min(words[d.k].start, to);
        const inSlot = Math.max(0, leave - SETTLE - d.from);
        return { name: d.name, motion, word: d.k, mode: 'swap', x, y, w, h, from: d.from, drawn: d.from + Math.max(2 * frame, Math.min(DRAW, 0.6 * inSlot)), leave, to, rest: sideBox, seed, key };
      }
      return { name: d.name, motion, word: d.k, mode: 'beside', ...sideBox, from: word.from, drawn: word.from + Math.min(DRAW, Math.max(2 * frame, (to - word.from) / 3)), leave: word.from, to, rest: null, seed, key };
    });
    let symbols: PSymbols | null = null;
    if (symbolWord >= 0) {
      const word = placed[symbolWord];
      const chars = [...word.text];
      const at = (j: number) => measure(chars.slice(0, j).join(''), size);
      const letters = shapeLetters(word.text);
      const shapes = letters.map(({ j, kind }) => {
        const lw = Math.max(at(j + 1) - at(j), 0.3 * size);
        return { kind, x: word.x + at(j) + lw / 2, y: word.y + (BASELINE - 0.3) * size, s: Math.min(1.15 * lw, 0.72 * size) };
      });
      // the word's other letters, in runs between the shapes, at their own places
      const pieces: PPiece[] = [];
      let a = 0;
      for (const j of [...letters.map(l => l.j), chars.length]) {
        if (j > a) pieces.push({ text: chars.slice(a, j).join(''), x: word.x + at(a), w: at(j) - at(a) });
        a = j + 1;
      }
      symbols = { word: symbolWord, shapes, pieces, from: symbolFrom, to: Math.min(word.from, to), key: symbolKey };
    }
    handover = to;
    screens.push({ id: line.id, words: placed, rows: L.rows.length, size, from: first, clearFrom: Math.max(first, to - pick.f), to, enterSeconds: pick.e, icons, symbols, timed });
  });
  return { screens: screens.filter(s => s.to > s.from), options: o, fps, dropped: [...dropped] };
};

/** A change of the line's look in a drawn frame: `line` when a line arrives or clears then, else the icons (or letter shapes) that change. */
export type Change = { t: number; line: boolean; keys: string[] };

/**
 * Every change of the line's look, read from the drawn frames at the plan's fps and counted as the report says: a line
 * arriving (the handover pass), a line clearing with nothing coming within 0.3 s, an icon arriving, an icon giving way
 * in its word's slot (it starts to slide out to its place beside the word; the word popping in is the same moment), letter
 * shapes arriving and giving way. The words joining a built
 * line are its build, not changes; changes in one frame are one. The icons' motion in place is not counted (see
 * `motionOf`: it changes no brightness and the ink's area by under 5 %).
 */
export const changesOf = (p: StylePlan): Change[] => {
  const fps = p.fps;
  const screens = p.screens;
  if (!screens.length) return [];
  const end = Math.max(...screens.map(s => s.to));
  type Frame = { t: number; screens: Set<string>; icons: Map<string, IconPose['phase']>; shapes: Set<string> };
  const frames: Frame[] = [];
  let first = 0;
  for (let f = Math.max(0, Math.floor(Math.min(...screens.map(s => s.from)) * fps)); f / fps <= end + 1 / fps; f++) {
    const t = f / fps;
    while (first < screens.length && screens[first].to < t - 2) first++;
    const live: Screen[] = [];
    for (let j = first; j < screens.length && screens[j].from < t; j++) if (screens[j].to > t) live.push(screens[j]);
    const d = drawAt({ ...p, screens: live }, t);
    frames.push({
      t,
      screens: new Set([...d.words, ...d.icons, ...d.shapes].map(x => x.screen.id)),
      icons: new Map(d.icons.map(x => [x.icon.key, x.phase])),
      shapes: new Set(d.shapes.map(x => x.screen.id)),
    });
  }
  const arrivals = frames.filter((fr, i) => i > 0 && [...fr.screens].some(id => !frames[i - 1].screens.has(id))).map(fr => fr.t);
  const out: Change[] = [];
  frames.forEach((fr, i) => {
    const before = i > 0 ? frames[i - 1] : { screens: new Set<string>(), icons: new Map<string, IconPose['phase']>(), shapes: new Set<string>() };
    let line = [...fr.screens].some(id => !before.screens.has(id));
    // a line gone with nothing coming within 0.3 s is a change of its own
    if ([...before.screens].some(id => !fr.screens.has(id)) && !arrivals.some(a => Math.abs(a - fr.t) <= 0.3 + 1e-9)) line = true;
    const keys: string[] = [];
    for (const [k, ph] of fr.icons) if (!before.icons.has(k) || (before.icons.get(k) === 'slot' && ph !== 'slot')) keys.push(k);
    // an icon gone while its line stays (not with the line) is a change of its own
    for (const [k] of before.icons) if (!fr.icons.has(k) && fr.screens.has(k.slice(0, k.lastIndexOf(':')))) keys.push(k);
    for (const id of fr.shapes) if (!before.shapes.has(id)) keys.push(`${id}:s`);
    for (const id of before.shapes) if (!fr.shapes.has(id)) keys.push(`${id}:s`);
    if (line || keys.length) out.push({ t: fr.t, line, keys });
  });
  return out;
};

/** The most changes in any one second, and the icon to leave out when that is over the cap (the latest in the window). */
export const overCap = (changes: Change[]): { most: number; drop: string | null } => {
  let most = 0;
  let drop: string | null = null;
  for (let a = 0, b = 0; a < changes.length; a++) {
    while (b < changes.length && changes[b].t < changes[a].t + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
    if (b - a > CAP && drop === null) drop = changes.slice(a, b).reverse().find(c => !c.line && c.keys.length)?.keys[0] ?? null;
  }
  return { most, drop };
};

/**
 * Every line's screen. The line is laid out first, centred in the region less its edge, in balanced rows (up to three
 * while the words can stay at their size), smaller together until it fits, a slot a word and a slot for an icon that
 * sits beside its word. Words come in 0.1 s before they are sung (an icon's word as it is sung), never before the old
 * line has gone. A line stays whole for its reading time, held to the next line's arrival when that comes soon (never
 * more than 0.1 s into the next line's first word), whole at least 0.25 s; then it clears in a quick fade. In a score
 * it has gone 0.2 s and a frame before another part's next line. An icon that would make the line's look change more
 * than 3 times in a second is left out, and the line builds plain.
 */
export const plan = (input: PlanInput<Options>): StylePlan => {
  const o = checked(input.options);
  const withChecked = { ...input, options: o };
  const dropped = new Set<string>();
  for (let pass = 0; pass < 200; pass++) {
    const p = planOnce(withChecked, dropped);
    const { drop } = overCap(changesOf(p));
    if (!drop) return keyCapped(p);
    dropped.add(drop);
  }
  return keyCapped(planOnce({ ...withChecked, options: { ...o, most: 0 } as Checked }, dropped));
};

/** The first drawn frame a word shows in at fps (wordAt shows it only after its arrival). */
export const firstFrameOf = (w: PWord, fps: number): number => Math.floor(w.from * fps + 1e-9) + 1;

/**
 * The key colour kept to KEY_CAP arrivals in any second, read on drawn frames: marked words in the order they first
 * show, each keeping the key colour only while fewer than KEY_CAP kept ones showed in the second before it; the rest
 * are drawn in the plain colour.
 */
export const keyCapped = (p: StylePlan): StylePlan => {
  const marked = p.screens.flatMap((s, si) => s.words.map((w, k) => ({ si, k, f: firstFrameOf(w, p.fps), w })).filter(x => x.w.hero));
  marked.sort((a, b) => a.f - b.f || a.si - b.si || a.k - b.k);
  const kept: number[] = [];
  const plain = new Set<string>();
  for (const m of marked) {
    while (kept.length && kept[0] <= m.f - p.fps) kept.shift();
    if (kept.length < KEY_CAP) kept.push(m.f);
    else plain.add(`${m.si}:${m.k}`);
  }
  return {
    ...p,
    screens: p.screens.map((s, si) => ({ ...s, words: s.words.map((w, k) => ({ ...w, key: w.hero && !plain.has(`${si}:${k}`) })) })),
  };
};

// ---- drawing at a moment

const easeOut = (k: number) => 1 - (1 - k) * (1 - k) * (1 - k);
/** A word's scale as it pops: from 0.6 up past its size (about 1.1) and back. */
const popScale = (k: number): number => {
  const x = k - 1;
  return 0.6 + 0.4 * (1 + 4 * x * x * x + 3 * x * x);
};

export type WordPose = { word: PWord; screen: Screen; opacity: number; scale: number };
/** An icon at a moment: how much of its strokes are drawn (0 to 1), how strongly it shows, and its pop and motion. */
export type IconPose = {
  icon: PIcon;
  screen: Screen;
  /** Where it stands now before its pop and motion: its word's slot, on its way out, or settled beside the word. */
  box: Box;
  phase: 'slot' | 'settling' | 'rest';
  drawn: number;
  opacity: number;
  scale: number;
  rotate: number;
  sx: number;
  sy: number;
  skew: number;
  dy: number;
};
export type ShapePose = { shape: PShape; screen: Screen; opacity: number; scale: number };
/** A piece of a word (its letters beside the shapes), dimmed while its letter shapes stand in its slot. */
export type PiecePose = { piece: PPiece; word: PWord; screen: Screen; opacity: number };
export type Drawn = { words: WordPose[]; icons: IconPose[]; shapes: ShapePose[]; pieces: PiecePose[] };

/** How a word stands at song time t, or null while it has not come in or the line has gone. */
export const wordAt = (s: Screen, w: PWord, t: number): WordPose | null => {
  if (t <= w.from || t >= s.to) return null;
  const k = s.enterSeconds > 0 ? clamp((t - w.from) / s.enterSeconds) : 1;
  let opacity = Math.min(1, k / 0.2);
  if (t > s.clearFrom) opacity *= 1 - (t - s.clearFrom) / Math.max(1e-6, s.to - s.clearFrom);
  if (opacity <= 0.002) return null;
  return { word: w, screen: s, opacity, scale: popScale(k) };
};

/**
 * An icon's motion in place at song time t: slow (one cycle each MOTION_PERIOD), small, easing in once it is drawn.
 * None changes the ink's area by more than 4 % (the scales multiply to at most 1.04) or its brightness at all.
 */
export const motionOf = (c: PIcon, t: number): { rotate: number; sx: number; sy: number; skew: number; dy: number } => {
  const a = clamp((t - c.drawn) / 0.25);
  const wave = Math.sin((2 * Math.PI * (t - c.drawn)) / MOTION_PERIOD + c.seed);
  const out = { rotate: 0, sx: 1, sy: 1, skew: 0, dy: 0 };
  if (a <= 0) return out;
  if (c.motion === 'flicker') {
    out.sy = 1 + 0.04 * a * wave;
    out.skew = 4 * a * Math.sin((2 * Math.PI * (t - c.drawn)) / MOTION_PERIOD + c.seed + 1.3);
  } else if (c.motion === 'pulse') {
    out.sx = out.sy = 1 + 0.02 * a * wave;
  } else if (c.motion === 'twinkle') out.rotate = 7 * a * wave;
  else if (c.motion === 'sway') out.rotate = 4 * a * wave;
  else out.dy = 0.04 * a * wave;
  return out;
};

const mix = (a: Box, b: Box, k: number): Box => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k });
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/**
 * How an icon stands at song time t, or null while it has not started or has gone. In place it draws on in its word's
 * slot, slides and shrinks into its place beside the word over the SETTLE before the word is sung (out of the slot by
 * then), and stays there with its motion until the line clears, fading with it. Beside its word it stays the same way.
 */
export const iconAt = (s: Screen, c: PIcon, t: number): IconPose | null => {
  if (t <= c.from || t >= c.to) return null;
  const drawn = c.drawn > c.from ? easeOut(clamp((t - c.from) / (c.drawn - c.from))) : 1;
  const scale = 0.8 + 0.2 * drawn;
  let opacity = 1;
  let box: Box = { x: c.x, y: c.y, w: c.w, h: c.h };
  let phase: IconPose['phase'] = c.mode === 'swap' ? 'slot' : 'rest';
  if (c.rest && t > c.leave - SETTLE) {
    const k = clamp((t - (c.leave - SETTLE)) / SETTLE);
    box = mix(box, c.rest, easeInOut(k));
    phase = k >= 1 ? 'rest' : 'settling';
  }
  if (t > s.clearFrom) opacity *= 1 - (t - s.clearFrom) / Math.max(1e-6, s.to - s.clearFrom);
  if (opacity <= 0.002 || drawn <= 0.001) return null;
  const m = motionOf(c, t);
  return { icon: c, screen: s, box, phase, drawn, opacity, scale, ...m, dy: m.dy * box.h };
};

/** Letter shapes and the word's other letters leave over this, centred on the word's arrival, s. */
const SHAPES_OUT = 0.06;

/**
 * How the letter shapes stand at song time t, with the word's other letters dimmed at their own places: they pop in,
 * stand, and give way as the word comes in whole (from `to`).
 */
const shapesAt = (s: Screen, t: number): { shapes: ShapePose[]; pieces: PiecePose[] } => {
  const q = s.symbols;
  const none = { shapes: [], pieces: [] };
  if (!q || t <= q.from || t >= q.to + SHAPES_OUT / 2) return none;
  const k = clamp((t - q.from) / 0.1);
  const g = clamp((q.to + SHAPES_OUT / 2 - t) / SHAPES_OUT);
  const scale = (0.5 + 0.5 * easeOut(k)) * (0.4 + 0.6 * g);
  const opacity = Math.min(clamp(k / 0.4), g);
  if (opacity <= 0.002) return none;
  const word = s.words[q.word];
  // the dimmed letters go as the word itself pops in over them
  const ghost = GHOST * Math.min(clamp(k / 0.4), clamp((q.to - t) / (SHAPES_OUT / 2)));
  return {
    shapes: q.shapes.map(shape => ({ shape, screen: s, opacity, scale })),
    pieces: ghost > 0.002 ? q.pieces.map(piece => ({ piece, word, screen: s, opacity: ghost })) : [],
  };
};

/** Everything the style draws at song time t: the words that show, the icons, the letter shapes and dimmed letters. */
export const drawAt = (p: StylePlan, t: number): Drawn => {
  const out: Drawn = { words: [], icons: [], shapes: [], pieces: [] };
  for (const s of p.screens) {
    if (t <= s.from || t >= s.to) continue;
    for (const w of s.words) {
      const pose = wordAt(s, w, t);
      if (pose) out.words.push(pose);
    }
    for (const c of s.icons) {
      const pose = iconAt(s, c, t);
      if (pose) out.icons.push(pose);
    }
    const q = shapesAt(s, t);
    out.shapes.push(...q.shapes);
    out.pieces.push(...q.pieces);
  }
  return out;
};

/** A word's box at a moment, its pop applied (scaled about its centre). */
export const wordBox = ({ word: w, scale }: WordPose): TextBox => {
  const bw = w.w * scale;
  const bh = w.size * scale;
  return { x: w.x + w.w / 2 - bw / 2, y: w.y + w.size / 2 - bh / 2, w: bw, h: bh, text: w.text };
};

/** The upright box round an icon at a moment, its pop, motion and turn applied (about its centre), in frame pixels. */
export const iconBox = (pose: IconPose): { x: number; y: number; w: number; h: number } => {
  const { box: c, scale, sx, sy, rotate, dy, skew } = pose;
  const w0 = c.w * scale * sx + Math.abs(Math.tan((skew * Math.PI) / 180)) * c.h * scale * sy;
  const h0 = c.h * scale * sy;
  const r = (Math.abs(rotate) * Math.PI) / 180;
  const w = w0 * Math.cos(r) + h0 * Math.sin(r);
  const h = w0 * Math.sin(r) + h0 * Math.cos(r);
  return { x: c.x + c.w / 2 - w / 2, y: c.y + c.h / 2 - h / 2 + dy, w, h };
};

/** A dimmed piece of a word's box, at its place in the word. */
export const pieceBox = ({ piece, word }: PiecePose): TextBox => ({ x: piece.x, y: word.y, w: piece.w, h: word.size, text: piece.text });

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, around the word as it is laid out
 * at that moment (its pop applied), and one a dimmed piece of a word beside its letter shapes, before any shadow; []
 * when nothing shows. The icons and shapes are not lyric text and have no box (drawAt gives them).
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] => {
  const d = drawAt(p, t);
  return [...d.words.map(wordBox), ...d.pieces.map(pieceBox)];
};
