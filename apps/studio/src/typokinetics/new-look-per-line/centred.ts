// centred: the line small and plain in the middle, each word popping in as it is sung. The quiet one between the
// loud ones.
import { fitRows, type Composition, wordPieces } from './pieces.ts';

const PITCH = 1.2;

export const centred: Composition = ctx => {
  const texts = ctx.words.map(w => w.text);
  const m = (t: string, s: number) => ctx.measure('round', t, s);
  const { size, rows } = fitRows(texts, ctx.box, ctx.max * 0.7, PITCH, m);
  const pieces = wordPieces(ctx, texts, rows, size, PITCH, 'round', () => ({ from: { dx: 0, dy: 0, scale: 0.6, rot: 0 } }));
  return { pieces, deco: [] };
};
