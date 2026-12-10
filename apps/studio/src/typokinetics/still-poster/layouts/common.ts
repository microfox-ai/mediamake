// What every lockup shares: its input, the pieces it places, and the helpers to split words into even rows.
// Pure, no JSX. A lockup is laid out at REF px for the key word; plan.ts scales the whole of it to the region.

/** The key word's size, px, in a lockup's own units. */
export const REF = 100;
/** Rows of the hero face advance this many times their size (capitals sit tight). */
export const HERO_LEAD = 0.9;
/** Rows of the small face advance this many times their size. */
export const SMALL_LEAD = 1.12;
/** Room between the key word and the rows around it, in REF. */
export const GAP = 0.07;

export type FaceName = 'hero' | 'small';
/** A word as each face shows it (the hero face may set it in capitals). */
export type Word = { hero: string; small: string };
/** A text's width in px at a size, in one face. */
export type FaceMeasure = (face: FaceName, text: string, size: number) => number;
export type Align = 'left' | 'centre' | 'right';

/** The line's words, the key word's span (words[hero[0]] up to, not with, words[hero[1]]), the faces' measure, the alignment. */
export type LockupInput = { words: Word[]; hero: [number, number]; measure: FaceMeasure; align: Align };

/**
 * One piece of a lockup: a text in one face, its box top-left at (x, y) and `size` tall (one line of type), `w` wide.
 * `key` marks the key word; `row` counts the rows from the top (for a colour a row).
 */
export type Piece = { text: string; face: FaceName; size: number; x: number; y: number; w: number; key: boolean; row: number };

/** A lockup's pieces, or null when the line's shape does not suit it. */
export type Lockup = (input: LockupInput) => Piece[] | null;

/** The words from..to (not to) as one text in a face. */
export const join = (words: Word[], face: FaceName, from = 0, to = words.length) =>
  words
    .slice(from, to)
    .map(w => w[face])
    .join(' ');

/**
 * The words split into `k` rows in reading order, each row as close to the others' width as can be (the widest row as
 * narrow as it can be), so no row is far wider than the rest and no word is left alone at the end.
 */
export const balance = (texts: string[], k: number, width: (text: string) => number): string[] => {
  const n = texts.length;
  if (!n) return [];
  k = Math.max(1, Math.min(k, n));
  const rowWidth = (a: number, b: number) => width(texts.slice(a, b).join(' '));
  // best[j][i]: the narrowest widest row for the first i words in j rows
  const best: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let j = 1; j <= k; j++)
    for (let i = j; i <= n; i++)
      for (let a = j - 1; a < i; a++) {
        const v = Math.max(best[j - 1][a], rowWidth(a, i));
        // ties go to the later cut, so the top rows are the shorter ones
        if (v < best[j][i] - 1e-9 || (Math.abs(v - best[j][i]) <= 1e-9 && a > cut[j][i])) {
          best[j][i] = v;
          cut[j][i] = a;
        }
      }
  const rows: string[] = [];
  for (let j = k, i = n; j > 0; j--) {
    const a = cut[j][i];
    rows.unshift(texts.slice(a, i).join(' '));
    i = a;
  }
  return rows;
};

/** The x of a piece `w` wide in a column `width` wide. */
export const alignX = (align: Align, width: number, w: number) => (align === 'left' ? 0 : align === 'right' ? width - w : (width - w) / 2);

/** The bounds of a lockup's pieces. */
export const boundsOf = (pieces: Piece[]) => {
  const x0 = Math.min(...pieces.map(p => p.x));
  const y0 = Math.min(...pieces.map(p => p.y));
  const x1 = Math.max(...pieces.map(p => p.x + p.w));
  const y1 = Math.max(...pieces.map(p => p.y + p.size));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** A word counts as a small joining word (a, the, of, to …) when it has three letters or fewer. */
export const isLittle = (w: Word) => w.small.replace(/[^\p{L}\p{N}]/gu, '').length <= 3;
