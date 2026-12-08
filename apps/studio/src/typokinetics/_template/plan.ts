// _template's plan: which line shows where and when, worked out once from the lines. Pure, with no JSX, so it is
// tested in node with a stand-in measure; index.tsx only draws it for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import type { Measure, PlanInput, Region, TextBox } from '../types.ts';
import { likeDefaults } from '../options.ts';
import { PART_LEAD } from '../sections.ts';
import { DEFAULTS, type Options } from './options.ts';

/** One row of a line's words, placed in frame pixels. */
type Row = { text: string; x: number; y: number; w: number };
/** A line as it is drawn: its rows and size, and when it shows (it fades in from `from` and out by `to`). */
export type Screen = { id: string; rows: Row[]; size: number; from: number; to: number; fadeIn: number; fadeOut: number };
export type StylePlan = { screens: Screen[] };

/** Rows sit this many times the size apart. */
const PITCH = 1.15;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The room kept free inside each edge of the region, where RegionClip fades: half the size, at most a quarter of the region. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * 0.5, region.width / 4, region.height / 4);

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

/**
 * A screen a line, its rows centred in the region less its edge. A line too wide wraps into rows; rows too tall or
 * too wide get smaller together (wrapped again at each size). A line fades in from its start and out after its hold;
 * the next line's start cuts it short (it has faded out by then), and so does the song's end (nothing shows on its
 * last frame). A line with no text is left out; word times are not needed. An option of the wrong kind falls back to
 * its default.
 *
 * The two timing rules every style keeps, as this one does:
 * - Lateness never grows. A line starts to show at its own start, whatever the line before it needed: on a run of
 *   lines faster than a style can show whole, the line before gives its time up (here `to` is cut at the next line's
 *   start). A style that holds a line back for the one before it may do so by 0.2 s at most (the cap), on any run.
 * - The part bound. In a score of several styles, `lines` are this part's and `manifest.lyrics` every line of the
 *   song: before the next line of another part, a line has gone 0.2 s and a frame early (`boundOf`). The shelf hides a
 *   part outside its windows whatever its plan says (TypeScore), which is a cut; the exit planned here is the style's
 *   own (a fade).
 */
export const plan = ({ lines, region, options, manifest, fps, measure }: PlanInput<Options>): StylePlan => {
  // a value of the wrong kind in a score draws the default look
  const o = likeDefaults(DEFAULTS, options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: region.width - 2 * edge, height: region.height - 2 * edge };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  // the part bound: a line is gone before the first line of another part that starts after it (less a hair, so a
  // frame that falls on the bound is past it)
  const own = new Set(lines.map(l => l.id));
  const others = [...(manifest.lyrics ?? [])].filter(l => !own.has(l.id) && l.text?.trim() && Number.isFinite(l.start)).sort((a, b) => a.start - b.start);
  const boundOf = (line: LyricLine): number => {
    const next = others.find(l => l.start > line.start + 1e-6);
    return next ? next.start - PART_LEAD - 1 / fps - 1e-6 : Infinity;
  };
  return {
    screens: shown.map((line: LyricLine, i): Screen => {
      const words = line.text.split(/\s+/).filter(Boolean);
      // smaller until the rows fit the box, wrapped again at each size so the rows stay full
      let size = o.size;
      let rows = wrap(words, box.width, size, measure);
      const widest = () => Math.max(...rows.map(r => measure(r, size)));
      while ((rows.length * size * PITCH > box.height || widest() > box.width) && size > 4) {
        size *= 0.92;
        rows = wrap(words, box.width, size, measure);
      }
      size *= Math.min(1, box.width / widest(), box.height / (rows.length * size * PITCH));
      const top = box.y + (box.height - rows.length * size * PITCH) / 2 + (size * (PITCH - 1)) / 2;
      const placed = rows.map((text, r) => {
        const w = measure(text, size);
        return { text, x: box.x + (box.width - w) / 2, y: top + r * size * PITCH, w };
      });
      const next = shown[i + 1];
      const to = Math.min(line.end + o.hold, next ? next.start : Infinity, songEnd, boundOf(line));
      // never later than its own start: no line waits for the one before, so lateness cannot add up over a run
      const from = line.start;
      // a short line or one cut short splits its time between the two fades
      const room = Math.max(0, to - from);
      const fadeIn = Math.min(o.fade.in, room / 2);
      const fadeOut = Math.min(o.fade.out, room / 2);
      return { id: line.id, rows: placed, size, from, to, fadeIn, fadeOut };
    }),
  };
};

/** How much of a screen shows at song time t, 0 to 1. */
export const opacityAt = (s: Screen, t: number): number =>
  t <= s.from || t >= s.to ? 0 : Math.min(s.fadeIn > 0 ? clamp((t - s.from) / s.fadeIn) : 1, s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1);

/** The screens that show at song time t, with how much each shows. */
export const screensAt = (p: StylePlan, t: number): { screen: Screen; opacity: number }[] =>
  p.screens.map(screen => ({ screen, opacity: opacityAt(screen, t) })).filter(s => s.opacity > 0);

/**
 * What the style draws at song time t, in frame pixels: one box a row of a line that shows (any opacity above 0),
 * the upright box its text is laid out in (with any move, turn or scale of that moment: this style has none), before
 * any blur or glow; [] when nothing shows. The conformance tests read this (TextBox in ../types.ts says it exactly).
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(({ screen }) => screen.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: screen.size, text: r.text })));
