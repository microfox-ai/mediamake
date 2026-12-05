// new-look-per-line's plan: each line its own composition, worked out once from the lines. Pure, with no JSX, so it
// is tested in node with a stand-in measure; index.tsx only draws it for the current frame.
import type { LyricLine, Manifest } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../types.ts';
import { centred } from './centred.ts';
import { choose } from './choose.ts';
import { giant } from './giant.ts';
import { letters } from './letters.ts';
import { DEFAULTS, type CompositionName, type Options } from './options.ts';
import { clamp, inside, turnedBox, type Composition, type Ctx, type Deco, type FontKey, type Piece, type Word } from './pieces.ts';
import { ring } from './ring.ts';
import { scatter } from './scatter.ts';
import { stack } from './stack.ts';
import { swoosh } from './swoosh.ts';
import { tiled } from './tiled.ts';

const LAYOUTS: Record<CompositionName, Composition> = { centred, stack, swoosh, tiled, ring, scatter, giant, letters };

/** A line as it is drawn: its composition, its tone, when it shows, its pieces and its decoration. */
export type Screen = {
  id: string;
  comp: CompositionName;
  tone: 'dark' | 'light';
  from: number;
  to: number;
  /** Replaced by the next line (a hard cut), or fading out on its own over `fadeOut` seconds. */
  cut: boolean;
  fadeOut: number;
  pieces: Piece[];
  deco: Deco[];
};
export type StylePlan = { screens: Screen[] };

/** The plan's input: a second measure for the condensed face may be given; without one, the first measures both. */
export type NewLookPlanInput = PlanInput<Options> & { measureBold?: Measure };

/** Seconds a line fades out over when no line replaces it. */
const FADE = 0.15;

/** Options as the plan trusts them: a value of the wrong kind, or a size out of range, gives the default. */
export const trusted = (options: unknown): Options => {
  const o = likeDefaults(DEFAULTS, options);
  if (!(o.size >= 20 && o.size <= 400)) o.size = DEFAULTS.size;
  if (!(o.hold >= 0 && o.hold <= 5)) o.hold = DEFAULTS.hold;
  return o;
};

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Options): number => Math.min(o.size * 0.3, region.width / 10, region.height / 10);

/** The lines that are drawn, in order, with when each shows: from its start, until its hold is over, the next line comes, or the song ends. */
export const timeline = (lines: LyricLine[], options: Options, manifest: Manifest, fps: number) => {
  const o = trusted(options);
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const picks = choose(shown, o, manifest);
  return shown
    .map((line, i) => {
      const next = shown[i + 1];
      const from = Math.max(0, line.start);
      const held = line.end + o.hold;
      const to = Math.min(held, next ? next.start : Infinity, songEnd);
      return { line, from, to, cut: !!next && next.start <= held, ...picks[i] };
    })
    .filter(s => s.to > s.from);
};

const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The line's words with their times: its own when they spell the line, else its text spread evenly over its time. */
export const wordsOf = (line: LyricLine): Word[] => {
  const own = (line.words ?? []).filter(w => w.text.trim());
  if (own.length && bare(own.map(w => w.text).join('')) === bare(line.text)) return own.map(w => ({ text: w.text.trim(), start: w.start, end: w.end }));
  const texts = line.text.split(/\s+/).filter(Boolean);
  const step = (line.end - line.start) / Math.max(1, texts.length);
  return texts.map((text, i) => ({ text, start: line.start + i * step, end: line.start + (i + 1) * step }));
};

/** The hero word: the first word inside the line's <b> mark, else its longest word. */
export const heroOf = (line: LyricLine, words: Word[]): number => {
  const html = typeof line.metadata?.htmlText === 'string' ? line.metadata.htmlText : '';
  const marked = /<b>(.*?)<\/b>/i.exec(html)?.[1];
  const first = marked ? bare(marked.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean)[0] ?? '') : '';
  const found = first ? words.findIndex(w => bare(w.text) === first) : -1;
  if (found >= 0) return found;
  return words.reduce((best, w, i) => ([...bare(w.text)].length > [...bare(words[best].text)].length ? i : best), 0);
};

const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);

/** Where a piece is at song time t on its screen, and how much it shows; null before it enters. */
export const poseAt = (p: Piece, screenFrom: number, t: number) => {
  if (t <= p.at) return null;
  const k = ease((t - p.at) / Math.max(1e-6, p.dur));
  let x = p.x + p.from.dx * (1 - k);
  let y = p.y + p.from.dy * (1 - k);
  let rot = p.rot + p.from.rot * (1 - k);
  const scale = p.from.scale + (1 - p.from.scale) * k;
  const opacity = p.dim * clamp((t - p.at) / Math.max(0.04, p.dur * 0.5));
  if (p.sway) {
    const wave = Math.sin((2 * Math.PI * (t - screenFrom)) / p.sway.period + p.sway.phase);
    x += p.sway.ax * wave;
    y += p.sway.ay * wave;
  }
  if (p.spin) {
    const a = (p.spin.speed * (t - screenFrom) * Math.PI) / 180;
    const dx = x - p.spin.cx;
    const dy = y - p.spin.cy;
    x = p.spin.cx + dx * Math.cos(a) - dy * Math.sin(a);
    y = p.spin.cy + dx * Math.sin(a) + dy * Math.cos(a);
    rot += (p.spin.speed * (t - screenFrom));
  }
  return { x, y, rot, scale, opacity };
};

/** The box a pose of a piece fills. */
const boxOf = (p: Piece, pose: { x: number; y: number; rot: number; scale: number }) => turnedBox(pose.x, pose.y, p.w * pose.scale, p.size * pose.scale, pose.rot);

/**
 * Lands every piece a short hold before its screen goes, so the whole line is on screen and still for a moment before
 * the next replaces it: a piece that would land later enters sooner and quicker (never before the screen starts).
 */
export const landBy = (p: Piece, from: number, to: number): Piece => {
  const latest = to - Math.min(0.3, 0.35 * (to - from));
  if (p.at + p.dur <= latest) return p;
  const dur = Math.max(0.05, Math.min(p.dur, latest - p.at));
  return { ...p, dur, at: Math.max(from, Math.min(p.at, latest - dur)) };
};

/**
 * Keeps a piece inside the region while it moves: its sway is cut to the room it has, and its entrance is shortened
 * (moved less far, turned less) until it starts inside. A spinning piece is left as its composition placed it (a ring
 * keeps clear of the edge at every turn).
 */
const settle = (p: Piece, region: Region): Piece => {
  if (p.spin) return p;
  const rest = turnedBox(p.x, p.y, p.w, p.size, p.rot);
  let out = p;
  if (p.sway) {
    const ax = Math.max(0, Math.min(Math.abs(p.sway.ax), rest.x - region.x, region.x + region.width - rest.x - rest.w));
    const ay = Math.max(0, Math.min(Math.abs(p.sway.ay), rest.y - region.y, region.y + region.height - rest.y - rest.h));
    out = { ...out, sway: { ...p.sway, ax: Math.sign(p.sway.ax) * ax, ay: Math.sign(p.sway.ay) * ay } };
  }
  const sx = out.sway ? Math.abs(out.sway.ax) : 0;
  const sy = out.sway ? Math.abs(out.sway.ay) : 0;
  const fits = (f: number) =>
    [0, 0.5].every(k => {
      const b = turnedBox(p.x + p.from.dx * f * (1 - k), p.y + p.from.dy * f * (1 - k), p.w * Math.min(1, p.from.scale + (1 - p.from.scale) * ease(k)), p.size * Math.min(1, p.from.scale + (1 - p.from.scale) * ease(k)), p.rot + p.from.rot * f * (1 - k));
      return inside({ x: b.x - sx, y: b.y - sy, w: b.w + 2 * sx, h: b.h + 2 * sy }, region);
    });
  if (!fits(1)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    out = { ...out, from: { ...p.from, dx: p.from.dx * lo, dy: p.from.dy * lo, rot: p.from.rot * lo, scale: Math.min(1, p.from.scale) } };
  }
  return out;
};

/**
 * A screen a line, each with the composition the chooser gave it, laid out in the region less its edge. A line shows
 * from its start until its hold is over, the next line comes (a hard cut) or the song ends; a line with no text is
 * left out. An option of the wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure, measureBold }: NewLookPlanInput): StylePlan => {
  const o = trusted(options);
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const max = Math.min(o.size * Math.min(1, region.width / 960, region.height / 540), Math.min(box.width, box.height) * 0.35);
  const m = (font: FontKey, text: string, size: number) => (font === 'bold' && measureBold ? measureBold(text, size) : measure(text, size));
  return {
    screens: timeline(lines, o, manifest, fps).map(({ line, from, to, cut, comp, tone }): Screen => {
      const words = wordsOf(line);
      const ctx: Ctx = { text: line.text, words, hero: heroOf(line, words), box, from, to, max, measure: m, rand: rng(hash(`${line.text}|${comp}`)) };
      const { pieces, deco } = LAYOUTS[comp](ctx);
      return { id: line.id, comp, tone, from, to, cut, fadeOut: cut ? 0 : Math.min(FADE, (to - from) / 3), pieces: pieces.map(p => settle(landBy(p, from, to), region)), deco };
    }),
  };
};

/** How much of a screen shows at song time t, 0 to 1: all of it from its start, fading only when nothing replaces it. */
export const screenOpacity = (s: Screen, t: number): number => (t <= s.from || t >= s.to ? 0 : s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1);

/** The screens that show at song time t, with how much each shows. */
export const screensAt = (p: StylePlan, t: number) => p.screens.map(screen => ({ screen, opacity: screenOpacity(screen, t) })).filter(s => s.opacity > 0);

/**
 * What the style draws at song time t, in frame pixels: one box a piece that shows (a word, a letter, an echo copy of
 * the line), the upright box round it as it is posed then (moved, turned, scaled); [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(({ screen }) =>
    screen.pieces.flatMap(piece => {
      const pose = poseAt(piece, screen.from, t);
      return pose && pose.opacity > 0 ? [{ ...boxOf(piece, pose), text: piece.text }] : [];
    }),
  );

/**
 * The picture the style wants under each line: with `flip`, light or dark by the line's tone while it shows; without
 * it, or between lines, the picture as it is.
 */
export const pictureOf = (lines: LyricLine[], options: Partial<Options> | Record<string, unknown>, manifest: Manifest) => {
  const o = trusted(options);
  if (!o.flip) return (): PictureWant => null;
  const spans = timeline(lines, o, manifest, 30);
  return (t: number): PictureWant => spans.find(s => t >= s.from && t < s.to)?.tone ?? null;
};
