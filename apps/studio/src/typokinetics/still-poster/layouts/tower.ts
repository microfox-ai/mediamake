// The tower: a short line set as a headline, every word big in the hero face on its own row, the same size; a small
// joining word (a, the, of …) is tucked in small italic before the big word that follows it, up at its cap line.
import { alignX, GAP, HERO_LEAD, isLittle, REF, type Lockup, type Piece } from './common.ts';

/** At most this many big rows. */
const MOST_ROWS = 4;
/** A tucked word's size, in REF. */
const TUCK = 0.34;
/** It sits this far down from the row's top, in REF (near the top of the capitals). */
const TUCK_DROP = 0.12;

export const tower: Lockup = ({ words, hero, measure, align }) => {
  const [h0, h1] = hero;
  // the rows: each a big text (a word, or the key word's span) with the little words tucked before it
  type Row = { tuck: string[]; text: string; key: boolean };
  const rows: Row[] = [];
  let tuck: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (i === h0) {
      // each word of the key word's span is a big row of its own
      for (let j = h0; j < h1; j++) {
        rows.push({ tuck: j === h0 ? tuck : [], text: words[j].hero, key: true });
      }
      tuck = [];
      i = h1 - 1;
    } else if (isLittle(words[i]) && i < words.length - 1) tuck.push(words[i].small); // a last word is never tucked
    else {
      rows.push({ tuck, text: words[i].hero, key: false });
      tuck = [];
    }
  }
  if (rows.length > MOST_ROWS || !rows.length) return null;

  const tuckSize = TUCK * REF;
  const laid = rows.map(r => {
    const t = r.tuck.join(' ');
    const tw = t ? measure('small', t, tuckSize) : 0;
    const bw = measure('hero', r.text, REF);
    return { ...r, t, tw, bw, w: (t ? tw + GAP * REF : 0) + bw };
  });
  const width = Math.max(...laid.map(r => r.w));
  // a row of big type wider than three times the narrowest is not a tower
  if (width > 3.2 * Math.min(...laid.map(r => r.w)) && laid.length > 1) return null;

  const pieces: Piece[] = [];
  laid.forEach((r, i) => {
    const y = i * REF * HERO_LEAD;
    const x = alignX(align, width, r.w);
    if (r.t) pieces.push({ text: r.t, face: 'small', size: tuckSize, x, y: y + TUCK_DROP * REF, w: r.tw, key: false, row: i });
    pieces.push({ text: r.text, face: 'hero', size: REF, x: x + (r.t ? r.tw + GAP * REF : 0), y, w: r.bw, key: r.key, row: i });
  });
  return pieces;
};
