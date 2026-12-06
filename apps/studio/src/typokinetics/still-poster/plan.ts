// still-poster's plan: each line set as a poster lockup (layouts/), scaled to the region, with when it fades in and
// out and what it does while it holds. Pure, with no JSX, so it is tested in node with a stand-in measure;
// index.tsx only draws it for the current frame.
import type { LyricLine } from '../../kit/manifest.ts';
import { likeDefaults } from '../options.ts';
import { hash, rng } from '../random.ts';
import type { PlanInput, Region, TextBox } from '../types.ts';
import { choose } from './layouts/choose.ts';
import { boundsOf, REF, type Align, type FaceMeasure, type FaceName, type Piece, type Word } from './layouts/common.ts';
import { DEFAULTS, LAYOUT_NAMES, PAIRING_NAMES, PAIRINGS, type LayoutName, type Options, type Pairing } from './options.ts';

/** A piece of a poster in frame pixels, before the poster's turn and breath: its box top-left, width and size. */
export type Placed = { text: string; face: FaceName; size: number; x: number; y: number; w: number; key: boolean; row: number };
/** A short glitch: from `at` for `len` seconds, some pieces shift sideways inside their own box (dx in px, two steps). */
export type Burst = { at: number; len: number; shifts: { piece: number; dx: [number, number] }[] };
/**
 * A line as it is drawn: its pieces, the poster's centre and turn (degrees), and when it shows: it fades in from
 * `from` (over `fadeIn`) and out by `to` (over `fadeOut`).
 */
export type Screen = {
  id: string;
  lineId: string;
  layout: LayoutName;
  pieces: Placed[];
  cx: number;
  cy: number;
  tilt: number;
  from: number;
  to: number;
  fadeIn: number;
  fadeOut: number;
  bursts: Burst[];
};
export type StylePlan = { screens: Screen[]; options: Options };
/** A plan's input; `measureFace` measures in each face (the scene's), else `measure` stands in for both (the tests). */
export type PosterInput = PlanInput<Options> & { measureFace?: FaceMeasure };

/** A slow breath: the poster grows by this much at most… */
export const BREATH = 0.015;
/** …over this many seconds a breath. */
export const BREATH_TIME = 3.6;
/** A line of more words than this is set straight, whatever the tilt. */
const MOST_TILTED = 5;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const inList = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : fallback);
const within = (v: number, a: number, b: number, fallback: number) => (Number.isFinite(v) ? clamp(v, a, b) : fallback);

/** The options as plan trusts them: wrong kinds give the defaults (likeDefaults), unknown choices too, numbers are held to a sane range. */
export const resolve = (given: unknown): Options => {
  const o = likeDefaults(DEFAULTS, given);
  const palette = Array.isArray(o.palette) ? o.palette.filter(c => typeof c === 'string' && c) : [];
  return {
    ...o,
    size: within(o.size, 24, 600, DEFAULTS.size),
    pairing: inList(PAIRING_NAMES, o.pairing, DEFAULTS.pairing),
    layout: inList(['auto', ...LAYOUT_NAMES] as const, o.layout, DEFAULTS.layout),
    align: inList(['auto', 'left', 'centre', 'right'] as const, o.align, DEFAULTS.align),
    life: inList(['breathe', 'glitch', 'none'] as const, o.life, DEFAULTS.life),
    tilt: within(o.tilt, -45, 45, DEFAULTS.tilt),
    hero: { look: inList(['solid', 'outline'] as const, o.hero.look, DEFAULTS.hero.look), fill: inList(['flat', 'gradient'] as const, o.hero.fill, DEFAULTS.hero.fill) },
    tint: inList(['hero', 'none', 'cycle'] as const, o.tint, DEFAULTS.tint),
    glow: within(o.glow, 0, 1, DEFAULTS.glow),
    fade: { in: within(o.fade.in, 0, 3, DEFAULTS.fade.in), out: within(o.fade.out, 0, 3, DEFAULTS.fade.out), blur: within(o.fade.blur, 0, 1, DEFAULTS.fade.blur) },
    hold: within(o.hold, 0, 10, DEFAULTS.hold),
    palette: palette.length ? palette : DEFAULTS.palette,
  };
};

/** The pairing the options name. */
export const pairingOf = (o: Pick<Options, 'pairing'>): Pairing => PAIRINGS[o.pairing] ?? PAIRINGS[DEFAULTS.pairing];

/** The room kept free inside each edge of the region, where RegionClip fades. */
export const edgeOf = (region: Region, o: Pick<Options, 'size'>): number => Math.min(o.size * 0.2, region.width * 0.07, region.height * 0.07);

/** Lower case letters and digits of a word, to find it again whatever its marks. */
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/**
 * The key word's span in the line's words: the first run of words its htmlText marks with <b> (the longest of them
 * when the run is longer than three words), else the line's longest word.
 */
export const heroSpan = (line: LyricLine, words: string[]): [number, number] => {
  const html = (line.metadata as { htmlText?: unknown } | undefined)?.htmlText;
  if (typeof html === 'string' && /<b>/i.test(html)) {
    // each word of the html with whether it is inside a <b>
    const marked: boolean[] = [];
    let bold = false;
    for (const part of html.split(/(<\/?b>)/i)) {
      if (/^<b>$/i.test(part)) bold = true;
      else if (/^<\/b>$/i.test(part)) bold = false;
      else for (const w of part.replace(/<[^>]*>/g, ' ').split(/\s+/)) if (w) marked.push(bold);
    }
    if (marked.length === words.length) {
      const a = marked.indexOf(true);
      if (a >= 0) {
        let b = a;
        while (b < marked.length && marked[b]) b++;
        if (b - a <= 3) return [a, b];
        const longest = words.slice(a, b).reduce((best, w, i) => (bare(w).length > bare(words[a + best]).length ? i + a : best), a);
        return [longest, longest + 1];
      }
    } else {
      // the html splits differently from the text: find its first bold word in the text
      const first = html.match(/<b>([\s\S]*?)<\/b>/i)?.[1].replace(/<[^>]*>/g, ' ').split(/\s+/).find(Boolean);
      const at = first ? words.findIndex(w => bare(w) === bare(first)) : -1;
      if (at >= 0) return [at, at + 1];
    }
  }
  let best = 0;
  words.forEach((w, i) => {
    if ([...bare(w)].length > [...bare(words[best])].length) best = i;
  });
  return [best, best + 1];
};

/** The upright box around a rectangle turned by `deg` about (cx, cy) and scaled by `s` about it. */
const turnedBox = (x: number, y: number, w: number, h: number, cx: number, cy: number, deg: number, s: number) => {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [px, py] of [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ]) {
    const dx = (px - cx) * s;
    const dy = (py - cy) * s;
    xs.push(cx + dx * cos - dy * sin);
    ys.push(cy + dx * sin + dy * cos);
  }
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
};

/**
 * The scale that fits a lockup of bounds `b`, turned by `tilt` degrees and grown by `breath`, in `box`, with its key
 * word no bigger than `size` px; and its turned width and height (before the scale).
 */
const fit = (b: { w: number; h: number }, tilt: number, box: { width: number; height: number }, breath: number, size: number) => {
  const a = (Math.abs(tilt) * Math.PI) / 180;
  const tw = b.w * Math.cos(a) + b.h * Math.sin(a);
  const th = b.w * Math.sin(a) + b.h * Math.cos(a);
  return { s: Math.min(box.width / (tw * breath), box.height / (th * breath), size / REF), tw, th };
};

/** A poster is left still for at least this long once it is whole, before its first glitch, so it is read whole first. */
export const STILL_FIRST = 0.6;

/** The glitches of a screen while it holds: the first 0.6 to 1 s after it is whole, then one every 1.4 to 2.8 s. */
const burstsOf = (pieces: Placed[], from: number, to: number, settle: number, seed: string): Burst[] => {
  const r = rng(hash(seed));
  const out: Burst[] = [];
  // the big pieces glitch; a poster of only small ones lets its widest glitch
  const big = pieces.map((p, i) => ({ p, i })).filter(({ p }) => p.face === 'hero');
  const pool = big.length ? big : pieces.map((p, i) => ({ p, i }));
  for (let at = settle + STILL_FIRST + r() * 0.4; at < to - 0.35; at += 1.4 + r() * 1.4) {
    const len = 0.1 + r() * 0.1;
    const count = Math.min(pool.length, 1 + Math.floor(r() * 2));
    const picked = [...pool].sort(() => r() - 0.5).slice(0, count);
    const shift = (w: number) => (r() < 0.5 ? -1 : 1) * w * (0.12 + r() * 0.4);
    out.push({ at, len, shifts: picked.map(({ p, i }) => ({ piece: i, dx: [shift(p.w), shift(p.w)] as [number, number] })) });
  }
  return out.filter(b => b.at >= from);
};

/**
 * A screen a line: the line's words set as a lockup (the chooser's or the one asked for), scaled as one to fit the
 * region less its edge and to make its key word no bigger than `size`, then placed by the alignment and turned by
 * `tilt` (short lines only). It fades in a little before its start and holds after it is sung (long enough to read
 * it), then fades out; the next line fades in over it (a dissolve) and cuts that hold short. The song's end cuts it
 * too (nothing shows on its last frame). A line with no text is left out; word times are not needed. An option of the
 * wrong kind falls back to its default.
 */
export const plan = ({ lines, region, options, manifest, fps, measure, measureFace }: PosterInput): StylePlan => {
  const o = resolve(options);
  const pairing = pairingOf(o);
  const faceMeasure: FaceMeasure = measureFace ?? ((_face, text, size) => measure(text, size));
  const edge = edgeOf(region, o);
  const box = { x: region.x + edge, y: region.y + edge, width: Math.max(1, region.width - 2 * edge), height: Math.max(1, region.height - 2 * edge) };
  const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / fps;
  const shown = [...lines].filter(l => l.text.trim()).sort((a, b) => a.start - b.start);
  const breath = o.life === 'breathe' ? 1 + BREATH : 1;

  // fades: a fast line gets short ones, so it is whole for most of its time
  const spans = shown.map((l, i) => Math.max(0.1, (shown[i + 1]?.start ?? l.end + o.hold) - l.start));
  // (a line right after a fast one comes in fast too, so the fast one before it keeps its time to be read)
  const fadeIns = spans.map((s, i) => Math.min(o.fade.in, s * 0.3, i > 0 ? spans[i - 1] * 0.3 : Infinity));
  const froms = shown.map((l, i) => Math.max(0, l.start - 0.4 * fadeIns[i]));

  const screens: Screen[] = [];
  let previous: LayoutName | undefined;
  shown.forEach((line, i) => {
    const texts = line.text.split(/\s+/).filter(Boolean);
    const words: Word[] = texts.map(t => ({ hero: pairing.hero.caps ? t.toLocaleUpperCase() : t, small: pairing.small.caps ? t.toLocaleUpperCase() : t }));
    const hero = heroSpan(line, texts);
    const seed = `${o.seed}|${line.text}`;
    const tilt = texts.length <= MOST_TILTED ? o.tilt : 0;
    const fitOf = (pieces: Piece[]) => fit(boundsOf(pieces), tilt, box, breath, o.size);
    const askedAlign: Align | undefined = o.align === 'auto' ? undefined : o.align;
    let align: Align = askedAlign ?? 'centre';
    const lockupInput = (a: Align) => ({ words, hero, measure: faceMeasure, align: a });
    let chosen = choose(lockupInput(align), o.layout, hash(seed), previous, pieces => fitOf(pieces).s);
    // a tower lines up on the left or in the middle, by the seed, unless the options say
    if (!askedAlign && chosen.name === 'tower' && hash(`${seed}|align`) % 2) {
      align = 'left';
      chosen = choose(lockupInput(align), 'tower', 0);
    }
    previous = chosen.name;

    // the whole lockup scaled to fit (turned, and at the top of its breath)
    const b = boundsOf(chosen.pieces);
    const { s, tw } = fitOf(chosen.pieces);
    const half = (tw * s * breath) / 2;
    const cx = align === 'left' ? box.x + half : align === 'right' ? box.x + box.width - half : box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const pieces: Placed[] = chosen.pieces.map(p => ({
      ...p,
      size: p.size * s,
      w: p.w * s,
      x: cx + (p.x - (b.x + b.w / 2)) * s,
      y: cy + (p.y - (b.y + b.h / 2)) * s,
    }));

    // when it shows: in from a little before its start, whole long enough to read, out as the next fades in
    const from = froms[i];
    const fadeIn = fadeIns[i];
    const ownFadeOut = Math.min(o.fade.out, spans[i] * 0.3);
    const whole = from + fadeIn;
    const read = Math.max(1, 0.3 + 0.12 * texts.length);
    const natural = Math.max(line.end + o.hold, whole + read) + ownFadeOut;
    // the next poster cuts it short: this one starts fading as the next starts in, and fades faster than the next
    // comes in (0.6 of its fade-in), so it is gone before the next is whole and two readable posters never stack
    const next = froms[i + 1];
    const cutFade = next !== undefined ? Math.min(ownFadeOut, 0.6 * fadeIns[i + 1]) : ownFadeOut;
    const cut = next !== undefined ? next + cutFade : Infinity;
    const fadeOut = natural <= cut ? ownFadeOut : cutFade;
    const to = Math.min(natural, cut, songEnd);
    if (!(to > from)) return;
    const bursts = o.life === 'glitch' ? burstsOf(pieces, from, to, whole, `${seed}|glitch`) : [];
    screens.push({ id: `${line.id}`, lineId: line.id, layout: chosen.name, pieces, cx, cy, tilt, from, to, fadeIn, fadeOut: Math.min(fadeOut, to - from), bursts });
  });
  return { screens, options: o };
};

/** How much of a screen shows at song time t, 0 to 1. */
export const opacityAt = (s: Screen, t: number): number =>
  t <= s.from || t >= s.to ? 0 : Math.min(s.fadeIn > 0 ? clamp((t - s.from) / s.fadeIn) : 1, s.fadeOut > 0 ? clamp((s.to - t) / s.fadeOut) : 1);

/** How far into its fade-in a screen is at t, 0 to 1 (for the blur-to-sharp way in). */
export const arrivedAt = (s: Screen, t: number): number => (s.fadeIn > 0 ? clamp((t - s.from) / s.fadeIn) : 1);

/** The poster's breath at t: its scale about its centre (1 when it does not breathe). */
export const breathAt = (p: StylePlan, s: Screen, t: number): number =>
  p.options.life === 'breathe' ? 1 + BREATH * 0.5 * (1 - Math.cos((2 * Math.PI * Math.max(0, t - s.from)) / BREATH_TIME)) : 1;

/** How far each piece is shifted sideways inside its own box at t (px; the glitch), by piece index. */
export const shiftsAt = (s: Screen, t: number): Map<number, number> => {
  const out = new Map<number, number>();
  const b = s.bursts.find(b => t >= b.at && t < b.at + b.len);
  if (b) for (const sh of b.shifts) out.set(sh.piece, sh.dx[t < b.at + b.len / 2 ? 0 : 1]);
  return out;
};

/** The screens that show at song time t, with how much each shows. */
export const screensAt = (p: StylePlan, t: number): { screen: Screen; opacity: number }[] =>
  p.screens.map(screen => ({ screen, opacity: opacityAt(screen, t) })).filter(s => s.opacity > 0);

/**
 * What the style draws at song time t, in frame pixels: one box a piece of a poster that shows (any opacity above 0),
 * the upright box around it with the poster's turn and breath of that moment; a glitch shifts letters inside the
 * piece's own box, so it does not move the box. [] when nothing shows.
 */
export const boxesAt = (p: StylePlan, t: number): TextBox[] =>
  screensAt(p, t).flatMap(({ screen }) => {
    const s = breathAt(p, screen, t);
    return screen.pieces.map(pc => ({ ...turnedBox(pc.x, pc.y, pc.w, pc.size, screen.cx, screen.cy, screen.tilt, s), text: pc.text }));
  });
