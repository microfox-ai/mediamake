// shape-wipe's colours: the shape's fill and the rim that keeps it seen on the picture it passes over, and the words'
// ink for the picture's tone. Pure, with no JSX, so node tests read them.
import type { TypeColours } from '../types.ts';
import type { Options } from './options.ts';
import type { Tone } from './timing.ts';

/** The look's own shape colour and rim, when the video gives no accent and the score names none. */
export const CORAL = '#ff5a3c';
export const RIM = '#ffd23f';
/** How far apart two lightnesses (0..1) are when one reads against the other. */
export const CONTRAST = 0.25;
/** The picture's lightness on each tone, as the words' ink assumes it. */
const PICTURE = { light: 0.85, dark: 0.1 };

/** A colour's lightness, 0 (black) to 1 (white), from #rgb or #rrggbb; null for any other form. */
export const lightness = (c: string): number | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The shape's colour: the score's, else the video's accent (from the artwork), else coral. */
export const shapeColourOf = (o: Pick<Options, 'colour'>, colours?: TypeColours) => o.colour || colours?.accent || CORAL;

/**
 * The picture's lightness on a tone. On the picture as it is (null), the video's word colour tells: its words are
 * light on a dark picture and dark on a light one (no word colour: a dark picture).
 */
export const pictureLightness = (tone: Tone, colours?: TypeColours): number => {
  if (tone) return PICTURE[tone];
  const w = colours?.word ? lightness(colours.word) : null;
  return w !== null && w < 0.5 ? PICTURE.light : PICTURE.dark;
};

const reads = (c: string | null, against: number) => {
  const l = c ? lightness(c) : null;
  return l === null ? c !== null : Math.abs(l - against) >= CONTRAST;
};

/**
 * The rim a shape is drawn with, over the picture on the tones it passes between (the one before its full cover and
 * the one after): the score's (or the look's yellow, or none), unless the shape's colour would vanish on one of those
 * tones and that rim would too; then the words' ink that shows there (dark on a light picture, light on a dark one),
 * and a little wider.
 */
export const rimOf = (
  fill: string,
  o: Pick<Options, 'rim' | 'ink'>,
  tones: Tone[],
  colours: TypeColours | undefined,
  short: number,
): { colour: string | null; width: number } => {
  const base = o.rim === 'none' ? null : o.rim || RIM;
  const width = Math.max(2, 0.006 * short);
  const vanish = tones.map(t => pictureLightness(t, colours)).filter(l => !reads(fill, l));
  if (!vanish.length || (base && vanish.every(l => reads(base, l)))) return { colour: base, width };
  // the ink that reads on every tone the fill vanishes on (on both, the one that reads best)
  const inks = [o.ink.dark, o.ink.light];
  const score = (c: string) => Math.min(...vanish.map(l => Math.abs((lightness(c) ?? 0.5) - l)));
  const colour = inks.sort((a, b) => score(b) - score(a))[0];
  return { colour, width: Math.max(4, 0.01 * short) };
};

/** Whether a shape (its fill, or its rim) shows on a picture of this lightness. */
export const shapeShows = (fill: string, rim: { colour: string | null; width: number }, against: number) =>
  reads(fill, against) || (rim.colour !== null && rim.width >= 3 && reads(rim.colour, against));
