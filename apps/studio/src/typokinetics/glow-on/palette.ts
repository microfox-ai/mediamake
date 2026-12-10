// glow-on's colours. Pure, so they are tested in node.
import type { TypeColours } from '../types.ts';
import type { Options } from './options.ts';

/** The style's own palettes: bright and distinct on a dark picture. */
export const PALETTE: Record<string, string[]> = {
  bright: ['#ff4f9a', '#35e0ff', '#ffd23f', '#7dff6b', '#b57bff', '#ff8a3d'],
  hot: ['#ff7ab8', '#ff6f61', '#ff1fa3', '#6be8ff', '#ff3d6e'],
  cool: ['#4fa6ff', '#35e0ff', '#8f7bff', '#5dffd6', '#c7e6ff'],
};

/** A colour as red, green and blue (0 to 255) when it is written as #rgb or #rrggbb. */
export const rgbOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** `a` mixed with `b`, `k` of the way (0 gives a, 1 gives b). A colour that is not #hex switches at the half. */
export const mix = (a: string, b: string, k: number): string => {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return k >= 0.5 ? b : a;
  const q = Math.max(0, Math.min(1, k));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * q)).join(',')})`;
};

/** The grey a piece shows in before it lights and after it dims: `level` of white. */
export const greyOf = (level: number): string => {
  const v = Math.round(255 * Math.max(0, Math.min(1, level)));
  return `rgb(${v},${v},${v})`;
};

/** The colours a piece can take: the palette for a colour per word, the one colour for a fixed one, the artwork's for its own. `o` is resolved. */
export const coloursOf = (o: Options, colours?: TypeColours): string[] => {
  const palette = PALETTE[o.colour.palette] ?? PALETTE.bright;
  if (o.colour.mode === 'fixed') return [o.colour.fixed || colours?.accent || palette[0]];
  if (o.colour.mode === 'from the artwork') {
    const own = [colours?.accent, colours?.hero, colours?.word].filter((c): c is string => !!c);
    return own.length ? [...new Set(own)] : palette;
  }
  return palette;
};
