// torn-paper's strips: the torn edges, where the paper is at a moment of a pass, what part of a word it leaves showing,
// and the paths index.tsx draws. Pure, with no JSX.
//
// A pass travels across the region one way (down or up). Its geometry is worked out in travel coordinates: `s` is the
// distance into the region along the way the strip travels (0 at the edge it comes in from), `x` is across. A torn
// edge is a line across the region at s = base + tilt × (x - cx) + jag(x), where jag is a seeded ragged polyline.
// Ahead of the pass's leading edge the old phrase still stands; behind the paper the new one shows.
import { hash, rng } from '../random.ts';

export type Pt = [number, number];
/** A torn edge: its offset from a straight line at each of its points ([x, offset], x rising). */
export type Jag = Pt[];
/** A torn edge at a moment, in travel coordinates. */
export type Edge = { base: number; tilt: number; cx: number; jag: Jag };
/** A piece of paper at a moment: the band between its back edge and its front edge (back < front in s). */
export type Piece = { back: Edge; front: Edge };

/** Where a pass travels and how its paper is cut. Everything a pass's state at a moment is worked out from. */
export type PassSpec = {
  kind: 'through' | 'tear';
  /** 1: the strip travels down the region; -1: up. */
  dir: 1 | -1;
  /** The region, in frame pixels. */
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  /** Across the region the edges are drawn from x0 to x1 (a little past the region's sides). */
  x0: number;
  x1: number;
  cx: number;
  tilt: number;
  /** How far past the region the paper starts and ends, so it comes in and leaves whole. */
  margin: number;
  /** A crossing strip's height, px (through). */
  height: number;
  /** A tear's scrap at rest: its back and front, and the middle it rips along. */
  backRest: number;
  frontRest: number;
  mid: number;
  front: Jag;
  back: Jag;
  tear: Jag;
  /** The ragged white edge of the torn paper: how wide it is at each point of each edge. */
  fibre: { front: Jag; back: Jag; tearUp: Jag; tearDown: Jag };
  /** Specks of grain: where across, how far between its edges, how big. Empty for none. */
  specks: { x: number; at: number; r: number }[];
  /** The torn ends at the left and right: points [share of the way from back to front, px across (+ outwards)]. */
  ends: { left: Pt[]; right: Pt[] };
};

/** A tear: the share of its time the scrap comes in, rests over the phrase, and rips apart. */
export const TEAR = { in: 0.32, rest: 0.2, rip: 0.48 } as const;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** The jag's offset at x (straight lines between its points; flat past its ends). */
export const jagAt = (j: Jag, x: number): number => {
  if (!j.length) return 0;
  if (x <= j[0][0]) return j[0][1];
  const last = j[j.length - 1];
  if (x >= last[0]) return last[1];
  let lo = 0;
  let hi = j.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (j[m][0] <= x) lo = m;
    else hi = m;
  }
  const [xa, ya] = j[lo];
  const [xb, yb] = j[hi];
  return ya + ((yb - ya) * (x - xa)) / Math.max(1e-9, xb - xa);
};

/** An edge's s at x. */
export const edgeAt = (e: Edge, x: number): number => e.base + e.tilt * (x - e.cx) + jagAt(e.jag, x);

/** The least and the most s an edge takes between x0 and x1 (bounds: never inside the true range). */
export const edgeRange = (e: Edge, x0: number, x1: number): [number, number] => {
  const ta = e.tilt * (x0 - e.cx);
  const tb = e.tilt * (x1 - e.cx);
  let lo = jagAt(e.jag, x0);
  let hi = lo;
  const end = jagAt(e.jag, x1);
  lo = Math.min(lo, end);
  hi = Math.max(hi, end);
  for (const [x, y] of e.jag)
    if (x > x0 && x < x1) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  return [e.base + Math.min(ta, tb) + lo, e.base + Math.max(ta, tb) + hi];
};

/**
 * A torn edge from x0 to x1: a point every `step` px or so, each off a straight line by up to `amp` px: a slow wave
 * and a quick ragged jitter, with now and then a deeper tooth, as paper tears. The same seed gives the same edge.
 */
export const tornJag = (seed: number, x0: number, x1: number, amp: number, step: number): Jag => {
  const r = rng(seed);
  const f1 = (2 * Math.PI) / ((x1 - x0) * (0.45 + 0.4 * r()));
  const f2 = (2 * Math.PI) / ((x1 - x0) * (0.12 + 0.1 * r()));
  const p1 = r() * 6.3;
  const p2 = r() * 6.3;
  const out: Jag = [];
  for (let x = x0; ; ) {
    const tooth = r() < 0.18 ? (r() - 0.5) * 1.3 : 0;
    const v = 0.3 * Math.sin(x * f1 + p1) + 0.2 * Math.sin(x * f2 + p2) + 0.6 * (r() - 0.5) + tooth;
    out.push([x, amp * clamp(v, -1, 1)]);
    if (x >= x1) break;
    x = Math.min(x1, x + step * (0.45 + 1.1 * r()));
  }
  return out;
};

/** Widths of the white torn edge along an edge: 1 to `amp` px, a value at each of `j`'s points. */
const fibreOf = (seed: number, j: Jag, amp: number): Jag => {
  const r = rng(seed);
  return j.map(([x]) => [x, 1 + (amp - 1) * r() * r()] as Pt);
};

/** A torn end: a few points from the back edge to the front, each off a straight line across by up to `amp` px. */
const endOf = (seed: number, amp: number): Pt[] => {
  const r = rng(seed);
  const n = 5 + Math.floor(r() * 4);
  return Array.from({ length: n }, (_, k) => [(k + 0.3 + 0.4 * r()) / n, amp * (0.25 - r())] as Pt);
};

/** Everything about a pass's paper, worked out from the region and the blocks it covers (in travel coordinates). */
export const passSpec = (input: {
  kind: 'through' | 'tear';
  dir: 1 | -1;
  region: { x: number; y: number; width: number; height: number };
  /** The s range the phrases it covers fill (both of them), for a tear's scrap to rest over. */
  block: [number, number] | null;
  seedText: string;
  grain: boolean;
  /** How far inside the region's sides the strip's torn ends sit (clear of the region's soft edge). */
  inset: number;
}): PassSpec => {
  const { region: R, dir, kind } = input;
  const seed = hash(`torn|${input.seedText}|${dir}`);
  const r = rng(seed);
  const inset = Math.max(0, Math.min(input.inset, R.width / 4));
  const x0 = R.x + inset;
  const x1 = R.x + R.width - inset;
  const cx = R.x + R.width / 2;
  const short = Math.min(R.width, R.height);
  const amp = 0.03 * R.height + 3;
  const step = Math.max(3, 0.008 * R.width + 2);
  const tilt = (r() - 0.5) * 0.12;
  const tearAmp = Math.max(amp * 1.6, 0.04 * R.height);
  const margin = tearAmp + Math.abs(tilt) * (R.width / 2 + 10) + 6;
  const height = 0.3 * R.height + 2 * amp;
  const pad = 0.05 * R.height + amp;
  const [b0, b1] = input.block ?? [R.height * 0.4, R.height * 0.6];
  const backRest = b0 - pad - tearAmp;
  const frontRest = b1 + pad + tearAmp;
  const front = tornJag(seed + 1, x0, x1, amp, step);
  const back = tornJag(seed + 2, x0, x1, amp, step);
  const tear = tornJag(seed + 3, x0, x1, tearAmp, step * 1.4);
  const fw = Math.max(2.5, 0.012 * short + 2);
  const endAmp = Math.max(3, Math.min(0.02 * R.width + 3, 0.6 * inset + 3));
  const specks: PassSpec['specks'] = [];
  if (input.grain) {
    const n = 26 + Math.floor(r() * 14);
    for (let i = 0; i < n; i++) specks.push({ x: x0 + r() * (x1 - x0), at: 0.12 + 0.76 * r(), r: 0.6 + Math.max(0.6, 0.0022 * short) * r() * 1.6 });
  }
  return {
    kind,
    dir,
    rx: R.x,
    ry: R.y,
    rw: R.width,
    rh: R.height,
    x0,
    x1,
    cx,
    tilt,
    margin,
    height,
    backRest,
    frontRest,
    mid: (b0 + b1) / 2,
    front,
    back,
    tear,
    fibre: { front: fibreOf(seed + 4, front, fw), back: fibreOf(seed + 5, back, fw), tearUp: fibreOf(seed + 6, tear, fw * 1.3), tearDown: fibreOf(seed + 7, tear, fw * 1.3) },
    specks,
    ends: { left: endOf(seed + 8, endAmp), right: endOf(seed + 9, endAmp) },
  };
};

const edge = (s: PassSpec, base: number, jag: Jag): Edge => ({ base, tilt: s.tilt, cx: s.cx, jag });

/** The paper of a pass at u (0 to 1 through its time), and its leading edge: ahead of it the old phrase stands. */
export const stateAt = (s: PassSpec, u: number): { pieces: Piece[]; lead: Edge } => {
  if (s.kind === 'through') {
    const f = -s.margin + clamp(u) * (s.rh + s.height + 2 * s.margin);
    const front = edge(s, f, s.front);
    return { pieces: [{ back: edge(s, f - s.height, s.back), front }], lead: front };
  }
  const { backRest, frontRest, mid } = s;
  const comeIn = clamp(u / TEAR.in);
  // the scrap slams in and slows to a stop over the phrase
  const q = 1 - (1 - comeIn) * (1 - comeIn);
  const shift = (1 - q) * -(frontRest + s.margin);
  if (u < TEAR.in + TEAR.rest) {
    const front = edge(s, frontRest + shift, s.front);
    return { pieces: [{ back: edge(s, backRest + shift, s.back), front }], lead: front };
  }
  // then it rips along its middle, and the two halves are pulled apart, faster and faster, out of the region
  const v = clamp((u - TEAR.in - TEAR.rest) / TEAR.rip);
  const k = v * v * (1.6 - 0.6 * v);
  const up = k * (mid + s.margin + (frontRest - mid));
  const down = k * (s.rh - mid + s.margin + (mid - backRest));
  const front = edge(s, frontRest + down, s.front);
  return {
    pieces: [
      { back: edge(s, backRest - up, s.back), front: edge(s, mid - up, s.tear) },
      { back: edge(s, mid + down, s.tear), front },
    ],
    lead: front,
  };
};

/** A box's s range (its near and far side along the travel) from its y range. */
export const sRange = (s: PassSpec, y0: number, y1: number): [number, number] => (s.dir > 0 ? [y0 - s.ry, y1 - s.ry] : [s.ry + s.rh - y1, s.ry + s.rh - y0]);
/** The y range of an s range. */
export const yRange = (s: PassSpec, a: number, b: number): [number, number] => (s.dir > 0 ? [s.ry + a, s.ry + b] : [s.ry + s.rh - b, s.ry + s.rh - a]);

/** A word's box: x range and s range. */
export type SBox = { x0: number; x1: number; s0: number; s1: number };

/** The part of an old word still showing ahead of the leading edge (its s range), or null when it is all covered. */
export const oldShows = (st: { lead: Edge }, b: SBox): [number, number] | null => {
  const [lo] = edgeRange(st.lead, b.x0, b.x1);
  return lo < b.s1 ? [Math.max(b.s0, lo), b.s1] : null;
};

/** The part of a new word showing behind the paper (the s range round all of it that shows), or null. */
export const newShows = (st: { pieces: Piece[]; lead: Edge }, b: SBox): [number, number] | null => {
  const [, hi] = edgeRange(st.lead, b.x0, b.x1);
  let parts: [number, number][] = [[b.s0, Math.min(b.s1, hi)]];
  for (const p of st.pieces) {
    // the band every point across the word is under
    const [, backHi] = edgeRange(p.back, b.x0, b.x1);
    const [frontLo] = edgeRange(p.front, b.x0, b.x1);
    if (frontLo <= backHi) continue;
    parts = parts.flatMap(([a, c]): [number, number][] => [
      [a, Math.min(c, backHi)],
      [Math.max(a, frontLo), c],
    ]);
    parts = parts.filter(([a, c]) => c > a);
  }
  parts = parts.filter(([a, c]) => c > a + 0.01);
  if (!parts.length) return null;
  return [Math.min(...parts.map(p => p[0])), Math.max(...parts.map(p => p[1]))];
};

/** Whether an old word is still all there: the leading edge has not reached any of it. */
export const oldUntouched = (st: { lead: Edge }, b: SBox): boolean => edgeRange(st.lead, b.x0, b.x1)[1] <= b.s0;
/** Whether an old word is all covered. */
export const oldGone = (st: { lead: Edge }, b: SBox): boolean => edgeRange(st.lead, b.x0, b.x1)[0] >= b.s1;
/** Whether a new word is all uncovered: behind the leading edge and under no piece of paper. */
export const newWhole = (st: { pieces: Piece[]; lead: Edge }, b: SBox): boolean =>
  edgeRange(st.lead, b.x0, b.x1)[0] >= b.s1 && st.pieces.every(p => edgeRange(p.back, b.x0, b.x1)[0] >= b.s1 || edgeRange(p.front, b.x0, b.x1)[1] <= b.s0);

/**
 * When, as a share of a pass's time, it first touches the old words, has covered them all, and has left every new word
 * whole. Worked out by stepping through the pass (its geometry, not its length, sets these shares).
 */
export const sharesOf = (s: PassSpec, olds: SBox[], news: SBox[]): { touch: number; gone: number; whole: number; appear: number } => {
  const N = 240;
  let appear = 1;
  let touch = 1;
  let gone = 1;
  let whole = 0;
  let touched = false;
  let allGone = false;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const st = stateAt(s, u);
    if (!touched && olds.some(b => !oldUntouched(st, b))) {
      touch = u;
      touched = true;
    }
    if (!allGone && olds.every(b => oldGone(st, b))) {
      gone = u;
      allGone = true;
    }
    if (!news.every(b => newWhole(st, b))) whole = Math.min(1, u + 1 / N);
    if (appear === 1 && news.some(b => newShows(st, b))) appear = Math.max(0, u - 1 / N);
  }
  if (!olds.length) {
    touch = 0;
    gone = 0;
  }
  return { touch, gone, whole, appear: news.length ? appear : 0 };
};

// ---- the paths index.tsx draws, in frame pixels

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** An edge's points across the region, in frame pixels, x rising. */
const edgePts = (s: PassSpec, e: Edge, extra: Jag | null = null, sign = 0): Pt[] => {
  const xs = e.jag.map(p => p[0]);
  return xs.map((x, i) => {
    const sv = edgeAt(e, x) + (extra ? sign * extra[i][1] : 0);
    return [x, s.dir > 0 ? s.ry + sv : s.ry + s.rh - sv] as Pt;
  });
};

const polyPath = (pts: Pt[]) => (pts.length < 3 ? '' : `M${pts.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L')}Z`);

/** The paper of a pass at u: each piece's outline, its white torn edges, and its specks, as SVG paths. */
export const paperAt = (s: PassSpec, u: number): { paper: string; fibre: string; specks: string } => {
  const st = stateAt(s, u);
  const paper: string[] = [];
  const fibre: string[] = [];
  const specks: string[] = [];
  st.pieces.forEach((p, k) => {
    const back = edgePts(s, p.back);
    const front = edgePts(s, p.front);
    // the torn ends: from the back edge to the front at the right, and back again at the left
    const endPts = (x: number, side: Pt[], out: number): Pt[] =>
      side.map(([f, dx]) => {
        const sv = edgeAt(p.back, x) + f * (edgeAt(p.front, x) - edgeAt(p.back, x));
        return [x + out * dx, s.dir > 0 ? s.ry + sv : s.ry + s.rh - sv] as Pt;
      });
    paper.push(polyPath([...back, ...endPts(s.x1, s.ends.right, 1), ...front.reverse(), ...endPts(s.x0, s.ends.left, -1).reverse()]));
    // the torn white edge: a thin band just inside each edge
    const tear = s.kind === 'tear' && st.pieces.length > 1;
    const backFibre = tear && k === 1 ? s.fibre.tearDown : s.fibre.back;
    const frontFibre = tear && k === 0 ? s.fibre.tearUp : s.fibre.front;
    fibre.push(polyPath([...edgePts(s, p.back), ...edgePts(s, p.back, backFibre, 1).reverse()]));
    fibre.push(polyPath([...edgePts(s, p.front), ...edgePts(s, p.front, frontFibre, -1).reverse()]));
    for (const sp of s.specks) {
      const a = edgeAt(p.back, sp.x);
      const b = edgeAt(p.front, sp.x);
      if (b - a < 6 * sp.r) continue;
      const sv = a + sp.at * (b - a);
      const y = s.dir > 0 ? s.ry + sv : s.ry + s.rh - sv;
      specks.push(`M${f1(sp.x - sp.r)} ${f1(y)}a${f1(sp.r)} ${f1(sp.r)} 0 1 0 ${f1(2 * sp.r)} 0a${f1(sp.r)} ${f1(sp.r)} 0 1 0 ${f1(-2 * sp.r)} 0Z`);
    }
  });
  return { paper: paper.join(''), fibre: fibre.join(''), specks: specks.join('') };
};

/**
 * The clip for a phrase in a pass at u: `old` keeps what is ahead of the leading edge, `new` what is behind it (the
 * paper is drawn over the new phrase, so the part under it is hidden by the paper).
 */
export const clipAt = (s: PassSpec, u: number, which: 'old' | 'new'): string => {
  const { lead } = stateAt(s, u);
  const pts = edgePts(s, lead);
  const far = s.rh + s.margin * 4 + 4000;
  const capS = which === 'old' ? far : -far;
  const capY = s.dir > 0 ? s.ry + capS : s.ry + s.rh - capS;
  // past the strip's ends the edge runs on flat to well beyond the region, so nothing beside the strip is cut
  const atX = (x: number, y: number): Pt => [x, y];
  const side = s.rw + 400;
  return polyPath([atX(s.x0 - side, pts[0][1]), ...pts, atX(s.x1 + side, pts[pts.length - 1][1]), [s.x1 + side, capY], [s.x0 - side, capY]]);
};

/** The y range each piece of paper spans at u (its lowest and highest point across the strip), in frame pixels. */
export const bandsAt = (s: PassSpec, u: number): { x0: number; x1: number; y0: number; y1: number }[] =>
  stateAt(s, u).pieces.map(p => {
    const [a] = edgeRange(p.back, s.x0, s.x1);
    const [, b] = edgeRange(p.front, s.x0, s.x1);
    const [y0, y1] = yRange(s, a, b);
    return { x0: s.x0, x1: s.x1, y0, y1 };
  });

/**
 * The share of a pass's time (from, to) its paper lies over a block (a box in frame pixels): any piece's band crossing
 * the block's height while the strip's ends reach across it. Null when it never does.
 */
export const coverOf = (s: PassSpec, block: { x0: number; x1: number; y0: number; y1: number } | null): [number, number] | null => {
  if (!block || block.x1 < s.x0 || block.x0 > s.x1) return null;
  const N = 240;
  let from = -1;
  let to = -1;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    if (bandsAt(s, u).some(b => b.y0 < block.y1 && b.y1 > block.y0)) {
      if (from < 0) from = Math.max(0, u - 1 / N);
      to = Math.min(1, u + 1 / N);
    }
  }
  return from < 0 ? null : [from, to];
};
