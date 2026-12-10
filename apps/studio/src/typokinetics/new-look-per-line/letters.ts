// letters: the line in capitals spaced wide across the region, a word a row; each letter drops in from the top on a
// thin line, one after another, as its word is sung, and the lines fade once it has landed.
import { enterDur, piece, type Composition, type Deco, type Piece, wordAt } from './pieces.ts';

/** The least and most space between letters, × the size; a gap between words counts as this many letter gaps. */
const MIN = 0.3;
const MOST = 1.3;
const WORD_GAP = 1.6;
const PITCH = 1.9;

export const letters: Composition = ctx => {
  const { box } = ctx;
  const texts = ctx.words.map(w => w.text.toUpperCase());
  const m = (t: string, s: number) => ctx.measure('bold', t, s);
  const width = box.width * 0.92;
  const rowWidth = (row: number[], s: number, track: number) => {
    const chars = row.flatMap(k => [...texts[k]]);
    return chars.reduce((a, ch) => a + m(ch, s), 0) + track * s * (chars.length - 1 + (row.length - 1) * (WORD_GAP - 1));
  };
  const group = (s: number) => {
    // a word a row when the line is short; else as many words a row as fit
    if (texts.length <= 3 && texts.every((_, k) => rowWidth([k], s, MIN) <= width)) return texts.map((_, k) => [k]);
    const rows: number[][] = [];
    texts.forEach((_, k) => {
      const last = rows[rows.length - 1];
      if (last && rowWidth([...last, k], s, MIN) <= width) last.push(k);
      else rows.push([k]);
    });
    return rows;
  };
  let s = Math.min(ctx.max * 0.75, box.height / (Math.min(3, texts.length) * PITCH));
  let rows = group(s);
  while ((rows.length * s * PITCH > box.height || rows.some(r => rowWidth(r, s, MIN) > width)) && s > 1) {
    s *= 0.93;
    rows = group(s);
  }
  const pieces: Piece[] = [];
  const deco: Deco[] = [];
  const top = box.y + (box.height - rows.length * s * PITCH) / 2 + (s * PITCH) / 2;
  rows.forEach((row, r) => {
    const chars = row.flatMap(k => [...texts[k]]);
    const slots = chars.length - 1 + (row.length - 1) * (WORD_GAP - 1);
    const natural = chars.reduce((a, ch) => a + m(ch, s), 0);
    const track = slots > 0 ? Math.min(MOST * s, Math.max(MIN * s, (width - natural) / slots)) : 0;
    let x = box.x + (box.width - (natural + track * slots)) / 2;
    const y = top + r * s * PITCH;
    row.forEach((k, n) => {
      if (n) x += track * (WORD_GAP - 1);
      const at = wordAt(ctx, k);
      [...texts[k]].forEach((ch, c) => {
        const w = m(ch, s);
        pieces.push(piece({ text: ch, font: 'bold', size: s, w, x: x + w / 2, y, at: at + c * 0.025, dur: enterDur(ctx, 0.28), from: { dx: 0, dy: -Math.min(y - box.y - s / 2, 2.5 * s), scale: 1, rot: 0 } }));
        deco.push({ kind: 'drop', piece: pieces.length - 1, len: 1.8 * s, width: Math.max(1, s * 0.025), top: box.y });
        x += w + track;
      });
    });
  });
  return { pieces, deco };
};
