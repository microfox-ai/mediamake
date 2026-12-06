// The stack: the key word big on its own row, the words before it in small rows above and the words after it in
// small rows below, each small row set to the key word's width (justified) unless that would make it too big.
import { alignX, balance, GAP, HERO_LEAD, join, REF, SMALL_LEAD, type Lockup, type Piece } from './common.ts';

/** A small row is set this size (in REF) to count how many rows a group needs. */
const NATURAL = 0.3;
/** A small row is never set bigger than this (in REF), so the key word stays the biggest. */
const MOST = 0.48;
/** The rows are at least this wide (in REF), so a short key word does not squeeze the rest into many rows. */
const LEAST_WIDTH = 2.4;

export const stack: Lockup = ({ words, hero, measure, align }) => {
  const [h0, h1] = hero;
  const keyText = join(words, 'hero', h0, h1);
  const keyW = measure('hero', keyText, REF);
  const width = Math.max(keyW, LEAST_WIDTH * REF);
  const small = (text: string) => measure('small', text, REF);

  /** A group of small words as rows, each with its size (justified to `width` where it can be). */
  const group = (from: number, to: number) => {
    const texts = words.slice(from, to).map(w => w.small);
    if (!texts.length) return [];
    const k = Math.ceil((small(texts.join(' ')) * NATURAL) / width);
    return balance(texts, k, small).map(text => {
      const size = Math.min(MOST * REF, (width * REF) / Math.max(1, small(text)));
      return { text, size, w: measure('small', text, size) };
    });
  };

  const above = group(0, h0);
  const below = group(h1, words.length);
  const pieces: Piece[] = [];
  let y = 0;
  let row = 0;
  for (const r of above) {
    pieces.push({ text: r.text, face: 'small', size: r.size, x: alignX(align, width, r.w), y, w: r.w, key: false, row: row++ });
    y += r.size * SMALL_LEAD;
  }
  if (above.length) y += GAP * REF - (SMALL_LEAD - 1) * above[above.length - 1].size;
  pieces.push({ text: keyText, face: 'hero', size: REF, x: alignX(align, width, keyW), y, w: keyW, key: true, row: row++ });
  y += REF * HERO_LEAD + GAP * REF;
  for (const r of below) {
    pieces.push({ text: r.text, face: 'small', size: r.size, x: alignX(align, width, r.w), y, w: r.w, key: false, row: row++ });
    y += r.size * SMALL_LEAD;
  }
  return pieces;
};
