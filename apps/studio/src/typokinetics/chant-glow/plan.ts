// chant-glow's plan: which line shows where and when, and how lit each word is at a moment. Pure, with no JSX, so it is
// tested in node with a stand-in measure; index.tsx draws it for the current frame (and dust.ts the dust).
//
// A line is a screen, its words set whole in rows (the rows of its htmlText's <br/>, else as many as fit), centred in
// the region. The screen stands at half opacity (`rest`) a moment before its first word; as each word is sung it
// fades up to full with a warm glow that swells and settles, and the dust condenses into its letters. After its last
// word the screen stays lit a moment and eases back to rest, so the next line starts as this one did. A line the same
// as the one before (a chant's next cycle) takes over with a cut that does not show; another line replaces it with a
// short fade out and in; a line with a gap after it stays at rest for `hold`, then fades away.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { PART_LEAD } from '../sections.ts';
import { DEFAULTS, type Options } from './options.ts';

/** A word as it is drawn: its text, when it is sung, and its box in frame pixels (top-left, its row's size high). */
export type Word = { text: string; start: number; x: number; y: number; w: number };
/**
 * A line as it is drawn. It shows from `from` (coming up to rest over `fadeIn`) to `to` (going over `fadeOut`); its
 * lit words ease back to rest from `dimAt`. `key` is what it shows: two screens with the same key look the same.
 */
export type Screen = { id: string; key: string; words: Word[]; size: number; from: number; to: number; fadeIn: number; fadeOut: number; dimAt: number };
export type StylePlan = { screens: Screen[]; options: Options };
/** How a word shows at a moment: its opacity, its glow (0 to 1) and how far it is lit (0 to 1), and its screen's. */
export type WordState = { opacity: number; glow: number; lit: number; screen: number };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
export const easeInOut = (k: number) => {
  const x = clamp(k);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

/** A word as it is shown: quotes and the punctuation at its ends taken off (a word that is only punctuation stays). */
const shownText = (word: string): string => word.replace(/^["“‘(]+/u, '').replace(/[।॥|.,!?;:"”’)]+$/u, '') || word;

/** How many words each row holds, from the <br/> of the line's htmlText; null with no <br/> or when they do not add up. */
const rowCounts = (line: LyricLine, count: number): number[] | null => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html !== 'string' || !/<br\s*\/?>/i.test(html)) return null;
  const counts = html
    .split(/<br\s*\/?>/i)
    .map(part => part.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length)
    .filter(n => n > 0);
  return counts.reduce((a, b) => a + b, 0) === count ? counts : null;
};

/** The line's words with their times: its own when they match its text, else spread evenly over the line. */
const timedWords = (line: LyricLine): { text: string; start: number }[] => {
  const texts = line.text.split(/\s+/).filter(Boolean);
  const own = line.words ?? [];
  if (own.length === texts.length && own.every(w => Number.isFinite(w.start))) return texts.map((text, i) => ({ text, start: own[i].start }));
  const step = Math.max(0, line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step }));
};

/** The words in rows (each a list of word indices) no wider than `width`, each row as full as it can be. */
const wrap = (widths: number[], space: number, width: number): number[][] => {
  const rows: number[][] = [];
  let used = 0;
  widths.forEach((w, i) => {
    const row = rows[rows.length - 1];
    if (row && used + space + w <= width) {
      row.push(i);
      used += space + w;
    } else {
      rows.push([i]);
      used = w;
    }
  });
  return rows;
};

/**
 * Every line a screen, laid out and timed (the file's head says how it looks). A line with no text is left out; word
 * times are not needed (a line without them lights its words evenly over its time). An option of the wrong kind falls
 * back to its default.
 *
 * The two timing rules every style keeps, as this one does:
 * - Lateness never grows. A screen is up by its first word less a tenth of a second (less `screen.lead`, when that is
 *   shorter), whatever the line before it needed: the line before gives its time up.
 * - The part bound. In a score of several styles, `lines` are this part's and `manifest.lyrics` every line of the
 *   song: a screen has gone 0.2 s and a frame before the next line of another part (`boundOf`), and one that follows a
 *   line of another part comes up only once its part's window opens (`openOf`), so its own fades are seen.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  // a value of the wrong kind in a score draws the default look
  const o = likeDefaults(DEFAULTS, options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const leading = Math.max(0.5, o.leading);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const lead = Math.max(0, o.screen.lead);
  // a screen is up this long before its first word, at the least
  const ahead = Math.min(0.1, lead);

  const own = new Set(lines.map(l => l.id));
  const song = [...(manifest.lyrics ?? [])].filter(l => l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine): number => {
    const next = song.find(l => !own.has(l.id) && l.start > line.start + 1e-6);
    return next ? next.start - PART_LEAD - 1 / fps - 1e-6 : Infinity;
  };
  const openOf = (line: LyricLine): number => {
    const before = song.filter(l => l.id !== line.id && l.start < line.start - 1e-6).at(-1);
    return before && !own.has(before.id) ? line.start - PART_LEAD - 1 / fps : -Infinity;
  };

  const laid = lines
    .filter(l => l.text?.trim())
    .map(line => {
      const words = timedWords(line);
      const texts = words.map(w => shownText(w.text));
      const counts = rowCounts(line, words.length);
      const rowsAt = (size: number): number[][] => {
        if (!counts) return wrap(texts.map(t => measure(t, size)), measure(' ', size), box.width);
        let k = 0;
        return counts.map(n => Array.from({ length: n }, () => k++));
      };
      const rowWidth = (row: number[], size: number) => row.reduce((s, i) => s + measure(texts[i], size), 0) + measure(' ', size) * (row.length - 1);
      const heightOf = (n: number, size: number) => size + (n - 1) * size * leading;
      const widest = (rows: number[][], size: number) => Math.max(...rows.map(r => rowWidth(r, size)));
      // smaller until the rows fit the box, wrapped again at each size so the rows stay full
      let size = o.size;
      let rows = rowsAt(size);
      while ((widest(rows, size) > box.width || heightOf(rows.length, size) > box.height) && size > 4) {
        size *= 0.92;
        rows = rowsAt(size);
      }
      size *= Math.min(1, box.width / widest(rows, size), box.height / heightOf(rows.length, size));
      const top = box.y + (box.height - heightOf(rows.length, size)) / 2;
      const space = measure(' ', size);
      const placed: Word[] = new Array(words.length);
      rows.forEach((row, r) => {
        let x = box.x + (box.width - rowWidth(row, size)) / 2;
        const y = top + r * size * leading;
        for (const i of row) {
          const w = measure(texts[i], size);
          placed[i] = { text: texts[i], start: words[i].start, x, y, w };
          x += w + space;
        }
      });
      const first = Math.min(...words.map(w => w.start));
      const last = Math.max(...words.map(w => w.start));
      const key = `${size.toFixed(2)}|${placed.map(w => `${w.text}@${w.x.toFixed(1)},${w.y.toFixed(1)}`).join(' ')}`;
      return { line, words: placed, size, key, first, last };
    })
    .sort((a, b) => a.first - b.first || a.line.start - b.line.start);

  const screens: (Screen & { first: number; last: number })[] = laid.map(({ line, words, size, key, first, last }) => ({
    id: line.id,
    key,
    words,
    size,
    first,
    last,
    // never later than its first word less `ahead`: no line waits for the one before, so lateness cannot add up
    from: Math.max(0, first - lead, Math.min(openOf(line), first - ahead)),
    to: Math.min(Math.max(line.end, last) + Math.max(0, o.screen.hold), songEnd, boundOf(line)),
    fadeIn: Math.max(0, o.screen.fadeIn),
    fadeOut: Math.max(0, o.screen.fadeOut),
    dimAt: Infinity,
  }));

  // the handovers: a screen that would still be up when the next one comes gives way just before the next one's first
  // word, with a cut when the two look the same, else a short fade out and in
  for (let i = 0; i + 1 < screens.length; i++) {
    const [a, b] = [screens[i], screens[i + 1]];
    if (b.from >= a.to) continue;
    const at = Math.max(a.from, b.from, Math.min(b.first - ahead, a.to));
    a.to = at;
    b.from = at;
    const swap = a.key === b.key ? 0 : Math.max(0, o.screen.swap);
    a.fadeOut = swap;
    b.fadeIn = swap;
  }

  const dim = Math.max(0, o.dim.time);
  return {
    options: o,
    screens: screens.map((s): Screen => {
      // a short screen splits its time between the two fades
      const room = Math.max(0, s.to - s.from);
      return {
        id: s.id,
        key: s.key,
        words: s.words,
        size: s.size,
        from: s.from,
        to: s.to,
        fadeIn: Math.min(s.fadeIn, room / 2),
        fadeOut: Math.min(s.fadeOut, room / 2),
        // lit for `dim.after` past its last word, and back at rest by the time it goes
        dimAt: Math.min(s.last + Math.max(0, o.dim.after), s.to - dim),
      };
    }),
  };
};

/** How much of a screen shows at song time t, 0 to 1. */
export const screenAt = (s: Screen, t: number): number =>
  t <= s.from || t >= s.to ? 0 : Math.min(s.fadeIn > 0 ? clamp((t - s.from) / s.fadeIn) : 1, s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1);

/** The screens that show at song time t. */
export const screensAt = (p: StylePlan, t: number): Screen[] => p.screens.filter(s => screenAt(s, t) > 0);

/**
 * How a word of a screen shows at song time t. Before it is sung it stands at `rest`; from a moment before its start
 * it lights to full over `fade` with the glow, which swells over its first 0.14 s and settles over 0.6 s to the lit
 * glow; from the screen's `dimAt` it eases back to rest, its glow going with it. The screen's own fades lie over all.
 */
export const wordAt = (p: StylePlan, s: Screen, w: Word, t: number): WordState => {
  const o = p.options;
  const screen = screenAt(s, t);
  if (screen <= 0) return { opacity: 0, glow: 0, lit: 0, screen: 0 };
  const age = t - w.start;
  const lit = age < -0.06 ? 0 : o.fade > 0 ? easeOut((age + 0.06) / o.fade) : 1;
  const swell = age < 0 ? 0 : age < 0.14 ? age / 0.14 : clamp(1 - (age - 0.14) / 0.6);
  const dim = o.dim.time > 0 ? easeInOut((t - s.dimAt) / o.dim.time) : t >= s.dimAt ? 1 : 0;
  const rest = clamp(o.rest);
  return {
    opacity: screen * (rest + (1 - rest) * lit * (1 - dim)),
    glow: screen * clamp((o.glow.lit * lit + o.glow.swell * swell) * (1 - dim)),
    lit: lit * (1 - dim),
    screen,
  };
};

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows (any opacity above 0), its row's
 * size high, before any glow or dust; [] when nothing shows. The conformance tests read this (TextBox in ../types.ts).
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(s => s.words.filter(w => wordAt(p, s, w, t).opacity > 0).map(w => ({ x: w.x, y: w.y, w: w.w, h: s.size, text: w.text })));
