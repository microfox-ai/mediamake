// peel-off's colours: the sticker's face, its rim and the dark keyline round it, its back. Pure, so the contrasts are
// tested in node. A sticker reads on any picture without the picture being read: the light rim holds it on a dark
// picture, the dark keyline outside the rim on a light one, and a face too light for the rim gets a thin dark line
// between the two.
import type { Underside } from './options.ts';

/** The sticker's own colour when the video gives none, and the key colour of a marked word. */
export const STICKER = '#ef3e36';
export const KEY = '#ffc531';
/** The rim: light round a coloured or dark sticker, dark round a near-white one. */
export const RIM_LIGHT = '#fbf7ee';
export const RIM_DARK = '#1c1b20';
/** The keyline outside the rim (and the line between a light face and the rim), and their widths as parts of the size. */
export const KEYLINE = RIM_DARK;
export const KEYLINE_WIDTH = 0.035;
export const INNER_WIDTH = 0.025;
/** The back colours: a shade of the sticker's colour, near black, or brown paper. */
export const BACKS: Record<Exclude<Underside, 'shade'>, string> = { black: '#17171a', kraft: '#b89a6a' };
/** How dark the shade is (its share of black). */
export const SHADE = 0.55;

const hexOf = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** A colour mixed toward another by k (0 to 1). */
export const mix = (a: string, b: string, k: number): string => {
  const x = hexOf(a);
  const y = hexOf(b);
  if (!x || !y) return k > 0.5 ? b : a;
  return toHex(x.map((v, i) => v + (y[i] - v) * k));
};
/** A colour's relative luminance (WCAG), 0 to 1; 0.5 for a colour it cannot read. */
export const luminance = (c: string): number => {
  const x = hexOf(c);
  if (!x) return 0.5;
  const [r, g, b] = x.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The contrast ratio of two colours (WCAG), 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** The rim for a sticker colour. */
export const rimFor = (fill: string) => (luminance(fill) > 0.75 ? RIM_DARK : RIM_LIGHT);
/** The keyline outside the rim; none where the rim is already dark. */
export const keylineFor = (rim: string): string | null => (rim === RIM_DARK ? null : KEYLINE);
/** The thin line between the face and the rim, where the face is too close to the rim to stand out from it (under 3:1). */
export const innerFor = (fill: string, rim: string): string | null => (contrast(fill, rim) < 3 ? (rim === RIM_DARK ? RIM_LIGHT : KEYLINE) : null);
/** The back colour for a sticker colour and the underside option. */
export const backFor = (fill: string, underside: Underside) => (underside === 'shade' ? mix(hexOf(fill) ? fill : '#808080', '#000000', SHADE) : BACKS[underside]);
