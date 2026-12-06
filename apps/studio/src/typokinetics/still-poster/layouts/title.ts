// The title: the key word first, big, and the rest of the line under it as a small paragraph in even rows, no row
// wider than the key word (a poster's title and its body text).
import { alignX, balance, GAP, HERO_LEAD, REF, type Lockup, type Piece } from './common.ts';

/** The paragraph's size, in REF. */
const BODY = 0.22;
/** Its rows advance this many times their size. */
const LEAD = 1.3;

export const title: Lockup = ({ words, hero, measure, align }) => {
  const [h0, h1] = hero;
  if (h0 !== 0 || words.length - h1 < 3) return null;
  const keyText = words
    .slice(h0, h1)
    .map(w => w.hero)
    .join(' ');
  const keyW = measure('hero', keyText, REF);
  const size = BODY * REF;
  const texts = words.slice(h1).map(w => w.small);
  const k = Math.max(1, Math.ceil(measure('small', texts.join(' '), size) / (keyW * 0.92)));
  // a paragraph of more than four rows is no longer a title's body: the stack sets it
  if (k > 4) return null;
  const rows = balance(texts, k, t => measure('small', t, size));
  const widths = rows.map(r => measure('small', r, size));
  const width = Math.max(keyW, ...widths);
  const pieces: Piece[] = [{ text: keyText, face: 'hero', size: REF, x: alignX(align, width, keyW), y: 0, w: keyW, key: true, row: 0 }];
  const top = REF * HERO_LEAD + GAP * REF * 1.5;
  rows.forEach((text, i) => pieces.push({ text, face: 'small', size, x: alignX(align, width, widths[i]), y: top + i * size * LEAD, w: widths[i], key: false, row: i + 1 }));
  return pieces;
};
