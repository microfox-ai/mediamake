// particle-form's particles: where every particle of a unit is at a moment, worked out in closed form from the plan,
// the unit's targets (points on its letters) and the time. No particle depends on an earlier frame: each flies on a
// fixed path from a seeded start to its target (the gather), or from its target to a seeded end (the break), so any
// frame can be drawn first. Pure, with no JSX and no DOM, so it is tested in node.
import { hash, rng } from '../random.ts';
import type { Count } from './options.ts';
import { lagged, letterPoseAt, pushOf, smooth, sweepPointAt, type StylePlan, type Unit } from './plan.ts';

/** A point a particle lands on, in frame px, and the letter (index into the unit's letters) it belongs to. */
export type Target = { x: number; y: number; letter: number };
/** A particle as drawn: its middle, how strongly it shows (0..1), its radius, and the way it points (radians). */
export type Particle = { x: number; y: number; alpha: number; r: number; angle: number; stretch: number; k: number };
/** The unit before, with its targets: the one whose particles fly on into this one. */
export type Before = { unit: Unit; targets: Target[] };

/** Particles a letter at each count, and the fewest and most a unit gets. */
export const PER_LETTER: Record<Count, { each: number; least: number; most: number }> = {
  light: { each: 14, least: 40, most: 220 },
  medium: { each: 28, least: 80, most: 420 },
  heavy: { each: 56, least: 160, most: 840 },
};
/** Specks that drift round a held word. */
export const SPECKS = 7;

export const countOf = (count: Count, letters: number): number => {
  const c = PER_LETTER[count] ?? PER_LETTER.medium;
  return Math.max(c.least, Math.min(c.most, Math.round(c.each * Math.max(1, letters))));
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k: number) => clamp(k) ** 2.2;
const easeInOut = (k: number) => {
  const x = clamp(k);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/**
 * Points spread over each letter's box (its middle band, where a letter's strokes are), in proportion to the letters'
 * widths: the targets when the letters' own shapes cannot be read (in node, or before a canvas is there).
 */
export const boxTargets = (u: Unit, n: number): Target[] => {
  const r = rng(hash(`box|${u.id}`));
  const total = u.letters.reduce((a, l) => a + Math.max(1e-6, l.w), 0);
  const out: Target[] = [];
  if (!u.letters.length) return out;
  let acc = 0;
  let li = 0;
  for (let k = 0; k < n; k++) {
    // the k-th point's share of the widths picks its letter: every letter gets points in proportion to its width
    const at = ((k + 0.5) / n) * total;
    while (li < u.letters.length - 1 && acc + Math.max(1e-6, u.letters[li].w) < at) acc += Math.max(1e-6, u.letters[li++].w);
    const l = u.letters[li];
    out.push({ x: l.x + l.w * (0.1 + 0.8 * r()), y: l.y + u.size * (0.22 + 0.58 * r()), letter: li });
  }
  return out;
};

/**
 * n targets from points read off the unit's own letters (frame px), each given to the letter it lies in: a seeded
 * pick, so the same word gives the same targets on every frame. With no points (a script the canvas could not draw,
 * or nothing read), the letters' boxes.
 */
export const targetsFromPoints = (u: Unit, points: { x: number; y: number }[], n: number): Target[] => {
  if (!points.length || !u.letters.length) return boxTargets(u, n);
  const r = rng(hash(`pts|${u.id}`));
  const order = points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const letterAt = (x: number, y: number) => {
    let best = 0;
    let bestD = Infinity;
    u.letters.forEach((l, i) => {
      const dy = y < l.y ? l.y - y : y > l.y + u.size ? y - l.y - u.size : 0;
      const dx = x < l.x ? l.x - x : x > l.x + l.w ? x - l.x - l.w : 0;
      const d = dx + 4 * dy;
      if (d < bestD) ((bestD = d), (best = i));
    });
    return best;
  };
  const out: Target[] = [];
  for (let k = 0; k < n; k++) {
    const p = points[order[k % order.length]];
    // past the number of points, the same points again a hair apart
    const jitter = k >= order.length ? u.size * 0.01 : 0;
    const x = p.x + (r() - 0.5) * jitter;
    const y = p.y + (r() - 0.5) * jitter;
    out.push({ x, y, letter: letterAt(x, y) });
  }
  // in the order of the letters, so the particle k of one word flies to the particle k of the next across the word
  return out;
};

type Seeds = { r: number[] };
const seedsOf = (u: Unit, k: number): Seeds => {
  const g = rng(hash(`${u.id}|${k}`));
  return { r: Array.from({ length: 9 }, () => g()) };
};

/** Where a particle comes from (the gather) or goes to (the break), for its target, by the direction. */
const farOf = (p: StylePlan, u: Unit, tx: number, ty: number, s: Seeds, leaving: boolean): { x: number; y: number } => {
  const R = p.region;
  const W = R.width;
  const H = R.height;
  const [a, b] = leaving ? [s.r[2], s.r[3]] : [s.r[0], s.r[1]];
  const far = 0.3 + 0.6 * a;
  const side = (b - 0.5) * 0.5;
  const sign = leaving ? 1 : -1;
  switch (p.options.direction) {
    case 'right':
      return { x: tx + sign * far * W, y: ty + side * H };
    case 'left':
      return { x: tx - sign * far * W, y: ty + side * H };
    case 'down':
      return { x: tx + side * W, y: ty + sign * far * H };
    case 'up':
      return { x: tx + side * W, y: ty - sign * far * H };
    case 'scatter':
      return { x: R.x + a * W, y: R.y + b * H };
    default: {
      // in from all round: from a ring about the letter (leaving, out away from the word's middle)
      const cx = u.block.x + u.block.w / 2;
      const cy = u.block.y + u.block.h / 2;
      const reach = (0.18 + 0.45 * a) * Math.max(W, H) * 0.6;
      if (leaving) {
        const dx = tx - cx;
        const dy = ty - cy;
        const d = Math.hypot(dx, dy) || 1;
        const turn = (b - 0.5) * 1.2;
        const ang = Math.atan2(dy / d, dx / d) + turn;
        return { x: tx + Math.cos(ang) * reach, y: ty + Math.sin(ang) * reach };
      }
      const ang = b * Math.PI * 2;
      return { x: tx + Math.cos(ang) * reach, y: ty + Math.sin(ang) * reach };
    }
  }
};

/** The unit vector the particles drift along between two words (the handover's arc bows this way). */
const driftOf = (p: StylePlan, s: Seeds, from: { x: number; y: number }, to: { x: number; y: number }, mid: { x: number; y: number }) => {
  switch (p.options.direction) {
    case 'right':
      return { x: 1, y: 0 };
    case 'left':
      return { x: -1, y: 0 };
    case 'down':
      return { x: 0, y: 1 };
    case 'up':
      return { x: 0, y: -1 };
    case 'scatter': {
      const a = s.r[7] * Math.PI * 2;
      return { x: Math.cos(a), y: Math.sin(a) };
    }
    default: {
      const x = (from.x + to.x) / 2 - mid.x;
      const y = (from.y + to.y) / 2 - mid.y;
      const d = Math.hypot(x, y) || 1;
      return { x: x / d, y: y / d };
    }
  }
};

/** The radius of a particle of a unit. */
const radiusOf = (p: StylePlan, u: Unit, s: Seeds) => u.size * 0.015 * p.options.particles.scale * (0.55 + 0.9 * s.r[6]);

/** How strongly a letter of a unit shows at t (0 when it does not show). */
const strengthOf = (u: Unit, li: number, t: number) => {
  const l = u.letters[li];
  return l ? (letterPoseAt(u, l, t)?.strength ?? 0) : 0;
};

/** Each unit's particles (by index) in the order they set out: by their letter's place in the gather, then their seed. */
const departures = new WeakMap<Target[], Map<number, number>>();
/** The before-unit's targets in the order their letters break up. */
const breakups = new WeakMap<Target[], number[]>();
/**
 * Which of the word before's particles this one is: the first to set out takes the first to break loose, and so on, so
 * a particle leaves its old letter as that letter breaks up and the cloud is never seen to start from a solid word.
 */
const sourceOf = (u: Unit, targets: Target[], k: number, before: Before): number => {
  let rank = departures.get(targets);
  if (!rank) {
    // (only the first word's particles come from the word before)
    const ids = targets.map((_, i) => i).filter(i => u.letters[targets[i].letter]?.word === 0);
    const start = (i: number) => (u.letters[targets[i].letter]?.lagIn ?? 0) * 0.7 + seedsOf(u, i).r[8] * 0.3;
    ids.sort((x, y) => start(x) - start(y) || x - y);
    rank = new Map(ids.map((id, r) => [id, r]));
    departures.set(targets, rank);
  }
  let order = breakups.get(before.targets);
  if (!order) {
    order = before.targets.map((_, i) => i);
    const lag = (i: number) => before.unit.letters[before.targets[i].letter]?.lagOut ?? 0;
    order.sort((x, y) => lag(x) - lag(y) || x - y);
    breakups.set(before.targets, order);
  }
  const r = rank.get(k) ?? k;
  return order[Math.min(order.length - 1, Math.floor((r * order.length) / Math.max(1, rank.size)))];
};

/** A particle's place at t on its path, or null when it does not show. */
const placeAt = (p: StylePlan, u: Unit, targets: Target[], k: number, T: Target, s: Seeds, before: Before | null, t: number): { x: number; y: number; alpha: number; spin: number } | null => {
  const letter = u.letters[T.letter];
  if (!letter) return null;
  const a = u.a[letter.word] ?? u.from;
  const b = u.b[letter.word] ?? u.whole;
  if (t >= a && t < b) {
    const U = (t - a) / Math.max(1e-6, b - a);
    const uk = lagged(U, letter.lagIn * 0.7 + s.r[8] * 0.3);
    // the letter's text comes up as its particles land: they show only as much as it does not yet
    const strength = smooth((lagged(U, letter.lagIn) - 0.45) / 0.55);
    if (before && letter.word === 0 && before.targets.length) {
      // the particles of the word before fly on into this one, bowing along the way they travel; each shows as its
      // own letter there breaks up
      const S = before.targets[sourceOf(u, targets, k, before)];
      const e = easeInOut(uk);
      const mid = { x: u.block.x + u.block.w / 2, y: u.block.y + u.block.h / 2 };
      const d = driftOf(p, s, S, T, mid);
      const bow = Math.sin(Math.PI * e) * u.size * (0.4 + 1.2 * s.r[4]);
      const loose = 1 - strengthOf(before.unit, S.letter, t);
      return { x: S.x + (T.x - S.x) * e + d.x * bow, y: S.y + (T.y - S.y) * e + d.y * bow, alpha: loose * (1 - strength), spin: 1 - e };
    }
    const S = farOf(p, u, T.x, T.y, s, false);
    const e = easeOut(uk);
    const swirl = (s.r[5] - 0.5) * 0.35 * Math.sin(Math.PI * e);
    const dx = T.x - S.x;
    const dy = T.y - S.y;
    return { x: S.x + dx * e - dy * swirl, y: S.y + dy * e + dx * swirl, alpha: smooth(uk / 0.2) * (1 - strength), spin: 1 - e };
  }
  if (t >= u.end && t < u.to && u.out === 'break') {
    const V = (t - u.end) / Math.max(1e-6, u.to - u.end);
    const vk = lagged(V, letter.lagOut * 0.7 + s.r[8] * 0.3);
    if (vk <= 0) return null;
    const X = farOf(p, u, T.x, T.y, s, true);
    const e = easeIn(vk);
    const swirl = (s.r[5] - 0.5) * 0.3 * Math.sin(Math.PI * e);
    const dx = X.x - T.x;
    const dy = X.y - T.y;
    // each shows as its letter breaks up, and fades as it flies off
    const loose = 1 - strengthOf(u, T.letter, t);
    return { x: T.x + dx * e - dy * swirl, y: T.y + dy * e + dx * swirl, alpha: loose * (1 - smooth((vk - 0.45) / 0.55)), spin: e };
  }
  return null;
};

/**
 * Every particle of a unit at song time t: flying in to its target in the gather (from afar, or from the targets of the
 * unit before it when that one hands its particles on), flying off in a break, and, while the unit holds, only the
 * few specks round it and the bits a sweeping point knocks loose. `prev` is the unit before with its targets (used only
 * when this one gathers from it).
 */
export const particlesAt = (p: StylePlan, u: Unit, targets: Target[], prev: Before | null, t: number): Particle[] => {
  if (t < u.from || t >= u.to) return [];
  const out: Particle[] = [];
  const from = u.fromPrev ? prev : null;
  const dt = 1 / 120;
  const shape = p.options.particles.shape;
  targets.forEach((T, k) => {
    const s = seedsOf(u, k);
    const now = placeAt(p, u, targets, k, T, s, from, t);
    if (!now || now.alpha <= 0.01) return;
    const r = radiusOf(p, u, s);
    let angle = s.r[7] * Math.PI * 2 + now.spin * (s.r[4] - 0.5) * 12;
    let stretch = 1;
    if (shape === 'spark') {
      const was = placeAt(p, u, targets, k, T, s, from, t - dt) ?? now;
      const vx = (now.x - was.x) / dt;
      const vy = (now.y - was.y) / dt;
      const speed = Math.hypot(vx, vy);
      angle = speed > 1e-3 ? Math.atan2(vy, vx) : angle;
      stretch = clamp(1 + (speed * 0.035) / Math.max(0.5, r), 1, 9);
    }
    out.push({ x: now.x, y: now.y, alpha: now.alpha, r, angle, stretch, k });
  });
  // the bits a sweeping point knocks loose from the letters near it
  const pt = sweepPointAt(u, t);
  if (pt)
    targets.forEach((T, k) => {
      const l = u.letters[T.letter];
      if (!l) return;
      const push = pushOf(u, l, t);
      if (push.k <= 0.02) return;
      const s = seedsOf(u, k);
      const dx = T.x - pt.x;
      const dy = T.y - pt.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = push.k * u.size * (0.3 + 0.9 * s.r[2]);
      const side = (s.r[3] - 0.5) * push.k * u.size * 0.5;
      out.push({ x: T.x + (dx / d) * reach - (dy / d) * side, y: T.y + (dy / d) * reach + (dx / d) * side, alpha: clamp(push.k * 1.6) * 0.9, r: radiusOf(p, u, s), angle: s.r[7] * Math.PI * 2, stretch: 1, k });
    });
  return out;
};

/**
 * The specks that drift round a held word: on an oval round the word wide enough that they never cross its letters,
 * turning slowly; they show once the word is whole and are gone as it starts to leave.
 */
export const specksAt = (p: StylePlan, u: Unit, t: number): Particle[] => {
  if (!p.options.specks) return [];
  const whole = u.whole;
  if (t < whole || t >= u.end) return [];
  const show = 0.5 * smooth((t - whole) / 0.3) * smooth((u.end - t) / 0.15);
  if (show <= 0.01) return [];
  const cx = u.block.x + u.block.w / 2;
  const cy = u.block.y + u.block.h / 2;
  // an oval round the block with its corners inside: (w/2)/a and (h/2)/b each under 1/√2
  const a = (u.block.w / 2) * 1.45 + u.size * 0.15;
  const b = (u.block.h / 2) * 1.45 + u.size * 0.15;
  const g = rng(hash(`specks|${u.id}`));
  return Array.from({ length: SPECKS }, (_, m) => {
    const phase = g();
    const speed = 0.18 + 0.2 * g();
    const ang = ((m + phase * 0.6) / SPECKS) * Math.PI * 2 + (t - whole) * speed * (m % 2 ? 1 : -1);
    const breathe = 1 + 0.08 * Math.sin((t - whole) * 1.7 + phase * 6);
    return { x: cx + Math.cos(ang) * a * breathe, y: cy + Math.sin(ang) * b * breathe, alpha: show * (0.6 + 0.4 * g()), r: u.size * 0.012 * p.options.particles.scale, angle: 0, stretch: 1, k: -1 - m };
  });
};

/**
 * The particles with none drawn over a word that is whole: one flying past a held word passes behind it. `words` are
 * the boxes of the words whole at that moment (plan's wholeWordsAt).
 */
export const behindWords = (particles: Particle[], words: { x: number; y: number; w: number; h: number }[]): Particle[] =>
  words.length ? particles.filter(q => !words.some(b => q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.h)) : particles;
