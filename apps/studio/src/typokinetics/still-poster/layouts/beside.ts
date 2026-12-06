// Beside: the key word big, and the other words in a small column next to it, as tall as the key word's capitals.
// The key word comes first (the column on its right) or last (the column on its left), so the line reads in order.
import { balance, GAP, REF, type Lockup, type Piece } from './common.ts';

/** The column's rows advance this many times their size. */
const LEAD = 1.04;
/** The height the column fills, in REF: about the key word's capitals. */
const FILL = 0.86;
/** The column's type is at most this size, and at least this (else the lockup does not suit the line), in REF. */
const MOST = 0.42;
const LEAST = 0.2;
/** The column is at most this many times as wide as the key word. */
const WIDEST = 0.9;
/** The capitals start this far down the key word's box, in REF. */
const CAP_TOP = 0.1;

export const beside: Lockup = ({ words, hero, measure }) => {
  const [h0, h1] = hero;
  const first = h0 === 0;
  const last = h1 === words.length;
  const rest = first ? words.slice(h1) : last ? words.slice(0, h0) : [];
  if (!rest.length || rest.length > 6 || (!first && !last)) return null;
  const keyText = words
    .slice(h0, h1)
    .map(w => w.hero)
    .join(' ');
  const keyW = measure('hero', keyText, REF);
  const texts = rest.map(w => w.small);
  // the number of rows that sets the column biggest while it stays narrower than the key word (more rows, filling
  // the key word's height, when they are about as big)
  let best: { rows: string[]; size: number; widths: number[]; colW: number } | null = null;
  for (let k = 1; k <= Math.min(3, texts.length); k++) {
    const rows = balance(texts, k, t => measure('small', t, REF));
    let size = Math.min(MOST * REF, (FILL * REF) / (rows.length * LEAD - (LEAD - 1)));
    const natural = Math.max(...rows.map(r => measure('small', r, size)));
    if (natural > WIDEST * keyW) size *= (WIDEST * keyW) / natural;
    const widths = rows.map(r => measure('small', r, size));
    if (!best || size >= best.size * 0.96) best = { rows, size, widths, colW: Math.max(...widths) };
  }
  const { rows, size, widths, colW } = best!;
  // a column too small to read beside the key word is not this lockup
  if (size < LEAST * REF) return null;
  const colH = rows.length * size * LEAD - (LEAD - 1) * size;
  const top = CAP_TOP * REF + (FILL * REF - colH) / 2;
  const gap = GAP * REF * 1.2;
  const pieces: Piece[] = [];
  const keyX = first ? 0 : colW + gap;
  const colX = first ? keyW + gap : 0;
  if (last) rows.forEach((text, i) => pieces.push({ text, face: 'small', size, x: colX + colW - widths[i], y: top + i * size * LEAD, w: widths[i], key: false, row: i }));
  pieces.push({ text: keyText, face: 'hero', size: REF, x: keyX, y: 0, w: keyW, key: true, row: 0 });
  if (first) rows.forEach((text, i) => pieces.push({ text, face: 'small', size, x: colX, y: top + i * size * LEAD, w: widths[i], key: false, row: i }));
  return pieces;
};
