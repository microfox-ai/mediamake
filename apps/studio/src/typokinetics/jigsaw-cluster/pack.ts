// jigsaw-cluster's packing: a line's words as one block of cells that touch, each word fitted to its cell's width.
// Pure, with no JSX.
//
// A block is a tree of splits. A leaf is a word (upright, or turned sideways). A side-by-side split sets its parts at
// one height, next to each other; a stacked split sets its parts at one width, one over the other. So every cell is
// known exactly from the block's width, there is no gap but a small gutter, and the words' sizes differ as much as
// their lengths and places make them.
//
// Reading order: the words are laid out in order, a tree's parts left to right and top to bottom, so the block
// reads in the line's order. Each word starts to the right of the one before it or below it (`readsInOrder`). In
// the arrangements of longer lines a stack sits only at the right end of a row; in a line of two or three words the
// small words may stand stacked on either side of the key word, or set small at its top beside it (a small leaf: its
// letters a share of the row's height, the rest of its slot left empty). A sideways word is never the first, and
// always the last part of a side-by-side split: it runs down (or up) the right side of the words before it.

/** A word as a cell of the block; `s` (upright only, in a side-by-side split) sets it at that share of its row's height, at the top. */
export type Leaf = { k: 'w'; i: number; rot: boolean; s?: number };
/** Parts side by side (`h`, one height) or stacked (`v`, one width). */
export type Split = { k: 'h' | 'v'; kids: Node[] };
export type Node = Leaf | Split;

/** A cell laid out at a block width: its word, its box (x, y from the block's top-left) and its font size. */
export type Cell = { i: number; rot: boolean; x: number; y: number; w: number; h: number; size: number };

/** The gutter between side-by-side parts, a share of their height. */
export const GH = 0.12;
/** The gutter between stacked parts, a share of their width. */
export const GV = 0.022;

/**
 * What the packing needs of the words: each one's width at size 1 (`m`), and the cell height a size-1 word takes
 * (`lh`: tight for capitals, more for lower case with its ascenders and descenders).
 */
export type Words = { m: number[]; lh: number };

/** A part's width over its height. */
export const aspect = (n: Node, w: Words): number => {
  if (n.k === 'w') {
    const m = Math.max(1e-3, w.m[n.i]);
    return n.rot ? w.lh / m : ((n.s ?? 1) * m) / w.lh;
  }
  if (n.k === 'h') return n.kids.reduce((s, k) => s + aspect(k, w), 0) + GH * (n.kids.length - 1);
  return 1 / (n.kids.reduce((s, k) => s + 1 / aspect(k, w), 0) + GV * (n.kids.length - 1));
};

/** The cells of a tree laid out at block width `width`, from (x, y). */
export const layout = (n: Node, w: Words, width: number, x = 0, y = 0, out: Cell[] = []): Cell[] => {
  if (n.k === 'w') {
    // a small word's slot is the row's height; the word takes the top `s` of it
    const h = (width / aspect(n, w)) * (n.rot ? 1 : (n.s ?? 1));
    out.push({ i: n.i, rot: n.rot, x, y, w: width, h, size: (n.rot ? width : h) / w.lh });
    return out;
  }
  if (n.k === 'h') {
    const H = width / aspect(n, w);
    let cx = x;
    for (const k of n.kids) {
      const kw = aspect(k, w) * H;
      layout(k, w, kw, cx, y, out);
      cx += kw + GH * H;
    }
    return out;
  }
  let cy = y;
  for (const k of n.kids) {
    layout(k, w, width, x, cy, out);
    cy += width / aspect(k, w) + GV * width;
  }
  return out;
};

/** The tree as a short text, to tell one arrangement from another. */
export const signature = (n: Node): string => (n.k === 'w' ? (n.rot ? 'R' : n.s ? 's' : 'w') : `${n.k}(${n.kids.map(signature).join(',')})`);

/** How many words are sideways. */
export const turned = (n: Node): number => (n.k === 'w' ? (n.rot ? 1 : 0) : n.kids.reduce((s, k) => s + turned(k), 0));

/** The words in the order the tree lays them out. */
export const order = (n: Node): number[] => (n.k === 'w' ? [n.i] : n.kids.flatMap(order));

const leaf = (i: number, rot = false): Leaf => ({ k: 'w', i, rot });
/** A split of `kids`; one kid is itself, and a kid split the same way is opened into this one. */
const split = (k: 'h' | 'v', kids: Node[]): Node => {
  const flat = kids.flatMap(c => (c.k === k ? c.kids : [c]));
  return flat.length === 1 ? flat[0] : { k, kids: flat };
};

/**
 * A seeded arrangement of `n` words in order. `hero` is the word that should get a big cell (it tends to stand
 * alone in its row); `sideways` is how many words may be turned (never the first, always the last of its part).
 */
export const arrange = (n: number, hero: number, r: () => number, sideways: number): Node => {
  let budget = n >= 3 ? sideways : 0;
  const rows = Math.max(1, Math.min(n, Math.round(Math.sqrt(n) * 0.9 + r() * 1.2)));
  const most = Math.max(2, Math.ceil(n / rows) + 1);

  /** Words a..b-1 as one row: side by side, sometimes with its last words stacked small at its right end. */
  const row = (a: number, b: number): Node => {
    const len = b - a;
    if (len === 1) return leaf(a);
    // the key word leading its row, the rest stacked small beside it, makes it big
    const keyFirst = a === hero && len >= 3 && r() < 0.7;
    if (keyFirst || (len >= 3 && r() < 0.45)) {
      // a stack of the last 2 to 3 words (all but the key word when it leads), a word or a pair a part
      const tail = keyFirst ? len - 1 : Math.min(len - 1, 2 + Math.floor(r() * 2));
      const kids: Node[] = [];
      for (let i = b - tail; i < b; ) {
        const take = i + 1 < b && r() < 0.35 ? 2 : 1;
        kids.push(split('h', Array.from({ length: take }, (_, j) => leaf(i + j))));
        i += take;
      }
      return split('h', [...Array.from({ length: len - tail }, (_, j) => leaf(a + j)), split('v', kids)]);
    }
    return split('h', Array.from({ length: len }, (_, j) => leaf(a + j)));
  };

  /** Words a..b-1 with their last word sideways down the right side of the others. */
  const panel = (a: number, b: number): Node => {
    if (b - a < 3) return row(a, b);
    budget -= 1;
    // the words beside it in two rows at least, so it runs down the side of a block, not the end of a row
    return split('h', [stack(a, b - 1, 2), leaf(b - 1, true)]);
  };

  /** Words a..b-1 as rows one over the other, at least `rows` of them when there are the words. */
  const stack = (a: number, b: number, rows = 1): Node => {
    const chunks: [number, number][] = [];
    for (let i = a; i < b; ) {
      let size = Math.min(b - i, 1 + Math.floor(r() * most));
      if (i === hero) size = r() < 0.5 ? 1 : Math.min(b - i, 3 + Math.floor(r() * 2));
      else if (hero > i && hero < i + size && r() < 0.8) size = hero - i;
      chunks.push([i, i + size]);
      i += size;
    }
    while (chunks.length < Math.min(rows, b - a)) {
      // split the longest row in two
      const at = chunks.reduce((best, c, j) => (c[1] - c[0] > chunks[best][1] - chunks[best][0] ? j : best), 0);
      const [x, y] = chunks[at];
      const mid = x + Math.ceil((y - x) / 2);
      chunks.splice(at, 1, [x, mid], [mid, y]);
    }
    return split(
      'v',
      chunks.map(([x, y]) => (budget > 0 && y - x >= 3 && r() < 0.4 ? panel(x, y) : row(x, y))),
    );
  };

  if (budget > 0 && r() < 0.5) return panel(0, n);
  return stack(0, n);
};

/**
 * The forms a line of two or three words is tried in, each with its key word big and the others small beside it:
 * set small at its top on either side, stacked beside it, the last word sideways down its right, or the key word in
 * a row of its own between the rows of the others.
 */
export const shortForms = (n: number, key: number): Node[] => {
  if (n < 2 || n > 3) return [];
  const ids = Array.from({ length: n }, (_, i) => i);
  const before = ids.filter(i => i < key);
  const after = ids.filter(i => i > key);
  const out: Node[] = [];
  for (const s of [0.36, 0.5]) out.push(split('h', ids.map(i => (i === key ? leaf(i) : { ...leaf(i), s }))));
  // the small words stacked (two of them) or set small (one) on each side
  const beside = (g: number[]): Node[] => (g.length >= 2 ? [split('v', g.map(i => leaf(i)))] : g.map(i => ({ ...leaf(i), s: 0.45 })));
  out.push(split('h', [...beside(before), leaf(key), ...beside(after)]));
  // the last word sideways down the right of the others
  if (key < n - 1) out.push(split('h', [...ids.slice(0, n - 1).map(i => (i === key ? leaf(i) : { ...leaf(i), s: 0.45 })), leaf(n - 1, true)]));
  // the key word in a row of its own
  const row = (g: number[]): Node[] => (g.length ? [split('h', g.map(i => leaf(i)))] : []);
  out.push(split('v', [...row(before), leaf(key), ...row(after)]));
  return out;
};

/** Plain rows, words in order, `rows` of them about equally long: the arrangement with the most even sizes. */
export const rowsOf = (m: number[], rows: number): Node => {
  const n = m.length;
  const total = m.reduce((a, b) => a + b, 0);
  const kids: Node[] = [];
  let i = 0;
  for (let r = 0; r < rows && i < n; r++) {
    const target = (total * (r + 1)) / rows;
    const start = i;
    let sum = m.slice(0, i).reduce((a, b) => a + b, 0);
    // at least one word a row, and leave a word for each row still to come
    do sum += m[i++];
    while (i < n - (rows - r - 1) && sum + m[i] / 2 <= target);
    kids.push(split('h', Array.from({ length: i - start }, (_, j) => leaf(start + j))));
  }
  if (i < n) kids.push(split('h', Array.from({ length: n - i }, (_, j) => leaf(i + j))));
  return split('v', kids);
};

/**
 * Whether cells read in the line's order: each word (by index) starts to the right of the one before it, or below
 * it (a little slack for rounding).
 */
export const readsInOrder = (cells: { i: number; x: number; y: number; w: number; h: number }[]): boolean => {
  const byWord = [...cells].sort((a, b) => a.i - b.i);
  const e = 1e-6 + 1e-6 * Math.max(1, ...cells.map(c => c.w + c.h));
  return byWord.every((c, j) => {
    if (j === 0) return true;
    const p = byWord[j - 1];
    return c.x >= p.x + p.w - e || c.y >= p.y + p.h - e;
  });
};
