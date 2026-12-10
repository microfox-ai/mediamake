// colour-cycle's colours. Pure, so they are tested in node.
import { hash } from '../random.ts';
import type { TypeColours } from '../types.ts';

/** The style's own palettes: every colour stays light enough to read on a dark picture. */
export const PALETTES: Record<string, string[]> = {
  hot: ['#ff3b5c', '#ffd60a', '#35f08a', '#ff8a1f', '#ff4fa3', '#c06bff'],
  sunset: ['#ff5e5b', '#ffb347', '#ffe66d', '#ff7eb6', '#ffd1a9', '#ff8f5a'],
  ice: ['#4fa6ff', '#35e0ff', '#8f9bff', '#5dffd6', '#c7e6ff', '#7ab8ff'],
  acid: ['#c6ff3d', '#ff3df2', '#3dfff0', '#fff23d', '#ff8a3d'],
  pastel: ['#ffd6e0', '#c7ceff', '#ffe9a8', '#b8f2d0', '#ffc9a3', '#e0c3ff'],
  glow: ['#ff2a4d', '#ffffff', '#ff5fa8'],
  mono: ['#ffffff'],
};
/** The palettes a line may be given when the palette is `mixed`. */
export const MIXED = ['hot', 'sunset', 'ice', 'acid'] as const;
/** What the `palette` option can be: a palette of the style's own, `mixed` (one per line), or the video's own colours. */
export const PALETTE_NAMES = ['mixed', 'hot', 'sunset', 'ice', 'acid', 'pastel', 'glow', 'mono', 'video'] as const;
/** The colours the offset ghost layers take (the colour separation look). */
export const GHOSTS = ['#ff3b3b', '#2f7bff', '#ffd23f'];

/** A colour as red, green and blue (0 to 255) when it is written as #rgb or #rrggbb. */
export const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** `a` mixed with `b`, `k` of the way (0 gives a, 1 gives b), as #rrggbb. A colour that is not #hex switches at the half. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return k >= 0.5 ? b : a;
  const q = Math.max(0, Math.min(1, k));
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * q).toString(16).padStart(2, '0')).join('')}`;
};

/** How bright a colour is, 0 (black) to 1 (white): its relative luminance. A colour that is not #hex counts as 1. */
export const luminance = (c: string): number => {
  const rgb = rgbOf(c);
  if (!rgb) return 1;
  const [r, g, b] = rgb.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The least brightness a colour of the video may have here: darker ones are mixed toward white until they read on a dark picture. */
export const MIN_LUMINANCE = 0.2;
export const lifted = (c: string): string => {
  if (!rgbOf(c)) return '#ffffff';
  let out = c;
  for (let k = 0.1; luminance(out) < MIN_LUMINANCE && k <= 1; k += 0.1) out = mix(c, '#ffffff', k);
  return out;
};

/** The video's own colours as a palette (accent, hero, word), lifted to read; empty when the video gives none. */
export const videoPalette = (colours?: TypeColours): string[] => [...new Set([colours?.accent, colours?.hero, colours?.word].filter((c): c is string => !!c && !!rgbOf(c)).map(lifted))];

/**
 * The colours one line steps through: the palette named (`mixed` picks one of the style's own for each line from
 * the line's seed, and the video's colours join the pool when the video gives any), turned so each line starts at a
 * colour of its own. The same seed always gives the same colours.
 */
export const paletteFor = (name: string, colours: TypeColours | undefined, seed: number): string[] => {
  const own = videoPalette(colours);
  let list: string[];
  if (name === 'video') list = own.length ? own : PALETTES.hot;
  else if (name === 'mixed') {
    const pool = [...MIXED.map(n => PALETTES[n]), ...(own.length > 1 ? [own] : [])];
    list = pool[(seed >>> 8) % pool.length];
  } else list = PALETTES[name] ?? PALETTES.hot;
  if (name === 'mono') return [colours?.word && rgbOf(colours.word) ? lifted(colours.word) : '#ffffff'];
  const at = seed % list.length;
  return [...list.slice(at), ...list.slice(0, at)];
};

/** The seed of a line: the same text (and the score's seed text) always gives the same number. */
export const seedOf = (key: string, text: string) => hash(`${text}|${key}`);
