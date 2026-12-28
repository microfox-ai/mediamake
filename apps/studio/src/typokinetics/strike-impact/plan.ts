// strike-impact's plan: which words stand where, when each comes in and when a screen goes. Worked out once from the
// lines; pure, with no JSX, so it is tested in node with a stand-in measure. index.tsx only draws `posesAt(plan, t)`.
//
// The effect is the hero word's. A screen is a sung clause set as running text: small words in a leaning face, and
// its hero words (the marked ones, or its end phrase) big in a metal face on the same baseline. The whole screen is
// laid out first, so a word never moves. A running word fades in at its place as it is sung; a hero word slams in at
// its own (from bigger than it is, faster and faster, so it hits), squashes a little on the landing, settles, and
// flashes on the hit. Screens hand over with a cut, never an overlap and never a wait.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { PART_LEAD } from '../sections.ts';
import type { Hit, Measure, PlanInput, Region, TextBox } from '../types.ts';
import { DEFAULTS, PLACES, type Options } from './options.ts';

/** A zero-width mark in front of a text asks the measure for the hero face; index.tsx's measure strips it. */
export const BIG_MARK = '⁠';

/** A word standing in its place (`big`: a hero word): its capitals' box in frame pixels, when it starts to come in (`at`) and how far it may swell and stay in the region (`most`). */
export type PWord = { text: string; big: boolean; x: number; y: number; w: number; h: number; size: number; tracking: number; at: number; most: number };
/** A screen as it is drawn: its words come in from `from`; it starts to go at `outFrom` and has gone by `to`. */
export type Screen = { id: string; lineId: string; words: PWord[]; from: number; outFrom: number; to: number };
export type StylePlan = { screens: Screen[]; options: Options };
/** How a word stands at a moment: how much it shows, its scale about its middle, its blur (px), and how bright its flash is (0 to 1). */
export type Pose = { word: PWord; screen: Screen; opacity: number; scale: number; blur: number; flash: number };

/** Seconds a screen stays after its last word starts to be sung before the next screen takes over. */
const KEEP = 0.05;
/** Seconds a screen takes to go when the next one takes over: a cut. */
const HANDOVER_EXIT = 0.06;
/** The least time between two words of a screen coming in, s: words held back to a handover come one after another. */
const STAGGER = 0.07;
/** A word starts its slam this long after it is sung at the latest, whatever holds it back (under the shelf's 0.2 s cap). */
const LATE = 0.1;
/** Seconds a big word's flash takes to fade after the hit. */
const FLASH = 0.25;
/** How far a screen swells as it goes. */
const SWELL_OUT = 0.08;
/** The height of a capital, as a part of the size. */
const CAP = 0.72;
/** Room kept above and below the block for the slam, as a part of the tallest capital. */
const PAD = 0.25;
/** Letter spacing of the small words, em. */
const SMALL_TRACKING = 0.01;
/** The most words a screen holds when the line says nothing about its rows. */
const MOST_WORDS = 8;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (p: number) => p * p * (3 - 2 * p);
const num = (v: number, a: number, b: number) => clamp(Number.isFinite(v) ? v : a, a, b);

/** The options as plan can trust them: a value of the wrong kind or a place the style lacks gives the default, a number is kept in range. */
export const checked = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  return {
    ...o,
    size: num(o.size, 0.03, 0.6),
    small: num(o.small, 0.15, 1),
    tracking: num(o.tracking, -0.05, 0.4),
    place: (PLACES as readonly string[]).includes(o.place) ? o.place : DEFAULTS.place,
    width: num(o.width, 0.3, 1),
    rowGap: num(o.rowGap, 0, 2),
    lead: num(o.lead, 0, 1.5),
    fade: num(o.fade, 0, 1),
    strike: {
      from: num(o.strike.from, 1, 3),
      time: num(o.strike.time, 0.03, 0.6),
      squash: num(o.strike.squash, 0, 0.3),
      settle: num(o.strike.settle, 0, 0.6),
      blur: num(o.strike.blur, 0, 0.5),
      flash: num(o.strike.flash, 0, 1),
    },
    exit: num(o.exit, 0.02, 1),
    hold: num(o.hold, 0, 5),
    glow: num(o.glow, 0, 1),
    shade: num(o.shade, 0, 1),
  };
};

/** The hero words' size in px: a part of the region's shorter side, so a screen looks the same in a frame of any size. */
export const bigOf = (region: Region, o: Options): number => o.size * Math.min(region.width, region.height);

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(bigOf(region, o) * 0.15, region.width / 8, region.height / 8);

/* ---------- A line's screens and rows ---------- */

/** A sung word: its text as drawn, whether it stands big, and when it is sung. */
type Sung = { text: string; big: boolean; start: number };
/** A screen before it is timed or placed: its rows, and until when it must stay (`keep`). */
type Clause = { id: string; lineId: string; lineStart: number; rows: Sung[][]; first: number; last: number; keep: number; end: number };

/** How many letters and digits a text has: marks don't count. */
const letters = (text: string) => [...text.replace(/[^\p{L}\p{M}\p{N}]/gu, '')].length;

/** A word as it is drawn: no comma or full stop after it (a stop beside a big word reads as a stray dot); a sung "!" or "?" stays. */
const shown = (text: string, caps: boolean): string => {
  const bare = text.replace(/[.,;:]+$/u, '') || text;
  return caps ? bare.toUpperCase() : bare;
};

/** As few parts as hold at most `most` words each, as even as they go. */
const parts = <T>(list: T[], most: number): T[][] => {
  const count = Math.ceil(list.length / most);
  const each = Math.ceil(list.length / count);
  return Array.from({ length: count }, (_, i) => list.slice(i * each, (i + 1) * each)).filter(part => part.length);
};

/**
 * The hero of a clause that marks none: a long word in its middle that outweighs its last word, else its last word
 * (the one the voice lands on). One word, so the strike stays an event.
 */
export const heroOf = (words: { text: string }[]): number => {
  const n = words.length;
  const size = words.map(word => letters(word.text));
  const strong = size.reduce((best, count, i) => (count > size[best] ? i : best), 0);
  return strong > 0 && strong < n - 1 && size[strong] >= 7 && size[strong] >= size[n - 1] + 3 ? strong : n - 1;
};

/**
 * A line's screens. A line that says its own rows (<br/>) or its own hero words (<b>) in `metadata.htmlText` is one
 * screen, as written: rows at the breaks, the marked words the heroes, in line with the others. With no hero marked,
 * the hero is the line's last word, or a strong long word in its middle (`heroOf`). A line that marks nothing is cut
 * into screens of at most eight words, each one running row with one hero. Words with no
 * times are spread evenly over the line.
 */
const clausesOf = (line: LyricLine, o: Options): Clause[] => {
  const html = ((line.metadata ?? {}) as { htmlText?: unknown }).htmlText;
  const marked = typeof html === 'string' && /<br\s*\/?>|<b>/i.test(html) ? html : null;
  const timed = (line.words ?? []).filter(word => word.text?.trim() && Number.isFinite(word.start));
  const texts = marked ? marked.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean) : timed.length ? timed.map(word => word.text.trim()) : line.text.split(/\s+/).filter(Boolean);
  if (!texts.length) return [];
  const step = Math.max(0, line.end - line.start) / texts.length;
  // a marked line's words are matched to its timed words in order; one with no word times is spread over its time
  const startOf = (i: number) => (timed.length ? (timed[Math.min(i, timed.length - 1)].start ?? line.start) : line.start + i * step);
  const untimed = !timed.length;

  let screens: Sung[][][];
  if (marked) {
    let i = 0;
    const hasBig = /<b>/i.test(marked);
    const written = marked.split(/<br\s*\/?>/i).map(row => {
      const words: Sung[] = [];
      let big = false;
      for (const part of row.split(/(<\/?b>)/i)) {
        if (/^<b>$/i.test(part)) big = true;
        else if (/^<\/b>$/i.test(part)) big = false;
        else for (const text of part.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean)) words.push({ text: shown(text, o.caps), big, start: startOf(i++) });
      }
      return words;
    });
    let rows = written.filter(row => row.length);
    if (!hasBig) {
      // no hero marked: the line's last word (or a strong word in its middle) is
      const flat = rows.flat();
      const hero = flat[heroOf(flat)];
      rows = rows.map(row => row.map(word => ({ ...word, big: word === hero })));
    }
    screens = [rows];
  } else {
    const words = texts.map((text, i) => ({ text, start: startOf(i) }));
    screens = parts(words, MOST_WORDS).map(part => {
      const hero = heroOf(part);
      return [part.map((word, i) => ({ text: shown(word.text, o.caps), big: i === hero, start: word.start }))];
    });
  }
  return screens
    .filter(rows => rows.length)
    .map((rows, n, all) => {
      const starts = rows.flat().map(word => word.start);
      const [first, last] = [Math.min(...starts), Math.max(...starts)];
      const lastOfLine = n === all.length - 1;
      const end = lastOfLine ? Math.max(line.end, last) : last;
      // a screen stays until its last word has started to be sung; the last screen of a line with no word times
      // (so no word to wait for) stays for the line's whole time
      return { id: all.length > 1 ? `${line.id}:${n}` : line.id, lineId: line.id, lineStart: line.start, rows, first, last, keep: untimed && lastOfLine ? end : last + KEEP, end };
    });
};

/* ---------- When ---------- */

/** A screen with its times: when it comes, when each word starts to come in, when it starts to go and when it has gone. */
type Timed = Clause & { from: number; at: number[][]; outFrom: number; to: number };

/**
 * Every screen timed. A word starts to come in `lead` before it is sung wherever there is room. Screens hand over with
 * a cut: the handover is `lead` before the next screen's first word, but never before this screen's last word has
 * started to be sung (its big word is on screen as it is sung), and never later than the next screen's own first
 * word, so lateness cannot add up over a run. Words held back to the handover come one after another in reading
 * order, and none starts later than 0.1 s after it is sung. Before a gap a screen holds `hold` past its end and
 * clears. Nothing shows before the song starts, on its last frame, or in the time of another part of the score.
 */
const timeline = (lines: LyricLine[], o: Options, manifest: Manifest, fps: number): Timed[] => {
  const all = [...lines]
    .filter(line => line.text?.trim() && Number.isFinite(line.start) && Number.isFinite(line.end))
    .flatMap(line => clausesOf(line, o))
    .sort((a, b) => a.first - b.first);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps - 1e-6;
  // the part bound: a line is gone before the first line of another part that starts after it
  const own = new Set(lines.map(line => line.id));
  const others = [...(manifest.lyrics ?? [])].filter(line => !own.has(line.id) && line.text?.trim() && Number.isFinite(line.start)).sort((a, b) => a.start - b.start);
  const boundOf = (first: number): number => {
    const next = others.find(line => line.start > first + 1e-6);
    return next ? next.start - PART_LEAD - 1 / fps - 1e-6 : Infinity;
  };
  // and it does not come before its part's turn: after a line of another part, a line's words wait for that part's
  // time to be over (0.2 s and a frame before this line), however early they would like to come
  const ownStarts = lines.map(line => line.start);
  const openOf = (lineStart: number): number => {
    const before = others.filter(line => line.start <= lineStart + 1e-6).at(-1);
    if (!before || ownStarts.some(start => start > before.start + 1e-6 && start < lineStart - 1e-6)) return -Infinity;
    return lineStart - PART_LEAD - 1 / fps + 1e-6;
  };
  const froms = all.map((clause, i) => Math.max(0, openOf(clause.lineStart), Math.min(clause.first, Math.max(clause.first - o.lead, i ? all[i - 1].keep : -Infinity))));
  return all.map((clause, i): Timed => {
    const from = froms[i];
    let before = -Infinity;
    const at = clause.rows.map(row =>
      row.map(word => {
        const start = Math.max(from, Math.min(word.start + LATE, Math.max(word.start - o.lead, from, before + STAGGER)));
        before = start;
        return start;
      }),
    );
    let to = clause.end + o.hold;
    let exit = o.exit;
    if (i + 1 < all.length && froms[i + 1] <= to) {
      to = froms[i + 1];
      exit = HANDOVER_EXIT;
    }
    to = Math.min(to, songEnd, boundOf(clause.first));
    return { ...clause, from, at, outFrom: Math.max(from, to - exit), to };
  });
};

/** The moments the style lands: every hero word's hit. */
export const hitsOf = (lines: LyricLine[], options: unknown, manifest: Manifest, fps = 30): Hit[] => {
  const o = checked(options);
  return timeline(lines, o, manifest, fps)
    .flatMap(screen => screen.rows.flatMap((row, r) => row.flatMap((word, k) => (word.big && screen.at[r][k] < screen.to ? [{ t: screen.at[r][k] + o.strike.time, strength: 1, lineId: screen.lineId }] : []))))
    .sort((a, b) => a.t - b.t);
};

/* ---------- Where ---------- */

/** A word's width at a size: the big face is asked for with the mark, and its tracking is added to every letter. */
const widthOf = (word: Sung, size: number, tracking: number, measure: Measure): number =>
  Math.max(0, word.big ? measure(BIG_MARK + word.text, size) - measure(BIG_MARK, size) : measure(word.text, size)) + tracking * size * [...word.text].length;

/**
 * Every screen laid out: rows centred, words of both sizes on one baseline, the block in the middle of the region (or
 * standing on its bottom, or at its top). A row longer than `width` of the region wraps onto the next row; a word
 * wider than that, or a block taller than the region, shrinks the whole screen together, so the two sizes keep
 * their ratio.
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  const o = checked(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const most = Math.min(o.width * region.width, box.width);
  const big = bigOf(region, o);
  const small = big * o.small;
  const screens = timeline(lines, o, manifest, fps).flatMap((screen): Screen[] => {
    if (screen.to <= screen.from) return [];
    const sizeOf = (word: Sung) => (word.big ? big : small);
    const trackOf = (word: Sung) => (word.big ? o.tracking : SMALL_TRACKING);
    // the gap between two words: a third of the big size between two big ones, a little more than a small space
    // where a small word meets a big one
    const spaceOf = (a: Sung, b: Sung) => (a.big && b.big ? 0.3 * big : a.big || b.big ? 0.4 * small : 0.28 * small);
    // a row as written, wrapped where it would pass the widest a row may be (a word a row at the least)
    const rows: Sung[][] = [];
    const ats: number[][] = [];
    const widths: number[][] = [];
    screen.rows.forEach((written, r) => {
      let wide = 0;
      written.forEach((word, n) => {
        const w = widthOf(word, sizeOf(word), trackOf(word), measure);
        const last = rows.length - 1;
        const gap = n && rows[last].length ? spaceOf(rows[last][rows[last].length - 1], word) : 0;
        if (!n || wide + gap + w > most) {
          rows.push([word]);
          ats.push([screen.at[r][n]]);
          widths.push([w]);
          wide = w;
        } else {
          rows[last].push(word);
          ats[last].push(screen.at[r][n]);
          widths[last].push(w);
          wide += gap + w;
        }
      });
    });
    const rowWidth = (r: number) => widths[r].reduce((sum, w, k) => sum + w + (k ? spaceOf(rows[r][k - 1], rows[r][k]) : 0), 0);
    const caps = rows.map(row => CAP * Math.max(...row.map(sizeOf)));
    const widest = Math.max(...rows.map((_, r) => rowWidth(r)));
    const tall = caps.reduce((sum, cap) => sum + cap, 0) + (rows.length - 1) * o.rowGap * small;
    const pad = PAD * Math.max(...caps);
    if (!(widest > 0) || !(tall > 0)) return [];
    const k = Math.min(1, most / widest, box.height / (tall + 2 * pad));
    const bottom = o.place === 'top' ? box.y + (pad + tall) * k : o.place === 'middle' ? box.y + (box.height + tall * k) / 2 : box.y + box.height - pad * k;
    const words: PWord[] = [];
    let baseline = bottom;
    for (let r = rows.length - 1; r >= 0; r--) {
      let x = box.x + (box.width - rowWidth(r) * k) / 2;
      rows[r].forEach((word, n) => {
        if (n) x += spaceOf(rows[r][n - 1], word) * k;
        const size = sizeOf(word) * k;
        const [w, h] = [widths[r][n] * k, CAP * size];
        const y = baseline - h;
        // how far it may swell about its middle and stay inside the region
        const [cx, cy] = [x + w / 2, y + h / 2];
        const room = Math.min((cx - region.x) / (w / 2 || 1), (region.x + region.width - cx) / (w / 2 || 1), (cy - region.y) / (h / 2 || 1), (region.y + region.height - cy) / (h / 2 || 1));
        words.push({ text: word.text, big: word.big, x, y, w, h, size, tracking: trackOf(word), at: ats[r][n], most: Math.max(1, room) });
        x += w;
      });
      baseline -= (caps[r] + o.rowGap * small) * k;
    }
    return [{ id: screen.id, lineId: screen.lineId, words, from: screen.from, outFrom: screen.outFrom, to: screen.to }];
  });
  return { screens, options: o };
};

/* ---------- At a moment ---------- */

/** How a word stands at song time t, or null when it does not show: a running word fades in, a hero word strikes. */
export const poseOf = (word: PWord, screen: Screen, t: number, o: Options): Pose | null => {
  const since = t - word.at;
  if (since <= 0 || t >= screen.to || t < screen.from) return null;
  const { strike } = o;
  const out = screen.to > screen.outFrom ? smooth(clamp((t - screen.outFrom) / (screen.to - screen.outFrom))) : 0;
  const swell = 1 + SWELL_OUT * out;
  if (!word.big) {
    const opacity = (o.fade > 0 ? clamp(since / o.fade) : 1) * (1 - out);
    return opacity > 0 ? { word, screen, opacity, scale: Math.min(swell, word.most), blur: out * 0.06 * word.size, flash: 0 } : null;
  }
  const p = clamp(since / strike.time);
  const q = strike.settle > 0 ? clamp((since - strike.time) / strike.settle) : 1;
  // the slam speeds up into the landing, so it hits; then a small squash and back
  const landed = p < 1 ? strike.from + (1 - strike.squash - strike.from) * p * p : 1 - strike.squash + strike.squash * (1 - (1 - q) * (1 - q));
  const opacity = clamp(p * 2.5) * (1 - out);
  if (opacity <= 0) return null;
  return {
    word,
    screen,
    opacity,
    scale: Math.min(landed * swell, word.most),
    blur: strike.blur * word.size * (1 - p) + out * 0.06 * word.size,
    flash: strike.flash * Math.max(0, 1 - Math.max(0, since - strike.time) / FLASH),
  };
};

/** Every word that shows at song time t, as it stands then. */
export const posesAt = (p: StylePlan, t: number): Pose[] =>
  p.screens.flatMap(screen => (t > screen.from && t < screen.to ? screen.words.flatMap(word => poseOf(word, screen, t, p.options) ?? []) : []));

/**
 * What the style draws at song time t, in frame pixels: one box a word that shows, the box of its capitals with the
 * scale of that moment about its middle, before any blur or glow; [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  posesAt(p, t).map(({ word, scale }) => ({ x: word.x - (word.w * (scale - 1)) / 2, y: word.y - (word.h * (scale - 1)) / 2, w: word.w * scale, h: word.h * scale, text: word.text }));
