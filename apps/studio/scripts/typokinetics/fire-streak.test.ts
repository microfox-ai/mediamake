// fire-streak's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (unitPose, piecesAt, flameAt, copiesAt, burnAt) at the frames a render draws, at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/fire-streak/options.ts';
import {
  boxesAt,
  burnAt,
  contrast,
  copiesAt,
  COVER,
  EARLY,
  FLAME,
  flameAt,
  flicker,
  FLICKER,
  FLICKER_RATE,
  FAN_WIDTH,
  FLOOR,
  MARGIN,
  MIN_BURN,
  MOST_WORDS,
  VISIBLE,
  CAP_TOP,
  BASE,
  copyBlurOf,
  edgeOf,
  PALETTES,
  PASSES,
  piecesAt,
  plan,
  posesAt,
  smoulderAt,
  trusted,
  unitPose,
  WHOLE,
  emberAt,
  faceStops,
  heatAt,
  luminance,
  reachOf,
  RIM,
  sparksAt,
  TONGUE,
  tonguesAt,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/fire-streak/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the full table): flames licking up from the top edge, the default (28301b34a061); the
// burn in and out (14ce4e13a1fe, bb9449e45162, 669c107e1f5d); the long shadow fanning down (9bdc37f44a80); the radial
// streaks (076ccaa23944); the streaked trails recoloured blue (c1b94fbea4de, approximated: radial, not diagonal)
const VARIANTS: Record<string, unknown>[] = [{ effect: 'burn' }, { effect: 'shadow' }, { effect: 'streak' }, { effect: 'streak', colours: 'blue' }];
conform('fire-streak', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const MID: Region = { x: 100, y: 100, width: 500, height: 300 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const EFFECTS = ['flame', 'burn', 'streak', 'shadow'];
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats: number[] = []) =>
  ({ lyrics, beats: { bpm: beats.length ? 120 : null, list: beats.map(t => ({ t, strength: 0.5 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames drawn from `from` to `to` at `fps`, `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, fps = 30, phase = 0) => {
  const first = Math.ceil((from - phase) * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * fps - 1e-6) - first) }, (_, i) => (first + i) / fps + phase);
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');

/** Whole at t, from what is drawn: every word of it drawn, at 0.9 strength or more, sharp, at rest, no burn edge on it. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const pose = unitPose(p, u, t);
  if (!pose) return false;
  const words = new Set(piecesAt(p, t).filter(d => d.unit === u.id).map(d => d.word));
  return words.size === u.words.length && pose.opacity >= 0.9 && Math.abs(pose.scale - 1) <= 0.01 && burnAt(p, pose, t) === null;
};
/** When a screen is first drawn, first whole, and how long it stands whole, frame by frame. */
const measured = (p: StylePlan, u: Unit, fps = 30, phase = 0) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of drawnFrames(Math.max(0, u.start - 0.3), u.gone + 0.2, fps, phase)) {
    if (first === undefined && unitPose(p, u, t)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += 1 / fps;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
};

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times));
    t = times[words - 1] + gap;
  }
  return out;
};
const SONGS: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'a chant of two-word lines 2 s apart': run(8, 2, 0.4, 1.6),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a line of 12 words at 0.3 s a word': run(2, 12, 0.3, 0.6),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line with 2 s gaps': run(4, 3, 2, 2),
};

/** The reading bars, from what is drawn. */
const readingBars = (name: string, p: StylePlan, words: number[], fps: number) => {
  const shown = new Set(p.units.flatMap(u => u.words.map(w => w.sung.toFixed(4))));
  for (const w of words) assert.ok(shown.has(w.toFixed(4)), `${name}: the word sung at ${w} is never drawn`);
  const late: number[] = [];
  for (const u of p.units) {
    for (const phase of [0, 1 / fps / 3]) {
      const m = measured(p, u, fps, phase);
      const lateness = m.first - u.words[0].sung;
      // lateness is how late a screen comes: one drawn early (a burn-in may start up to 0.2 s before its word) is not late
      if (phase === 0) late.push(Math.max(0, lateness));
      assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name}: "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
      for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `${name}: "${w.text}" (sung ${w.sung}) readable only at ${m.wholeFrom.toFixed(3)} s`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name} at ${fps} fps: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
    }
    for (const w of u.words) assert.ok(u.start >= w.sung - EARLY - 1e-6, `${name}: "${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
  }
  if (late.length > 3) assert.ok(late[late.length - 1] <= late[2] + 1 / fps + 1e-6, `${name}: lateness grows along the run`);
};
/** At most one screen whole at a time, and never two screens drawn at once (the handover is a cut). */
const oneAtATime = (name: string, p: StylePlan, to: number, fps: number) => {
  for (const t of drawnFrames(0, to, fps)) {
    assert.ok(p.units.filter(u => isWhole(p, u, t)).length <= 1, `${name}: two readable screens at ${t.toFixed(2)} s`);
    assert.ok(posesAt(p, t).length <= 1, `${name}: two screens drawn at once at ${t.toFixed(2)} s`);
  }
};

for (const given of LOOKS)
  test(`fire-streak (${JSON.stringify(given)}): on every fast and slow case, drawn within 0.2 s of its first word, readable within 0.2 s of each word, whole 0.25 s with the burn off it, no word over 0.4 s early, one screen at a time`, () => {
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      readingBars(name, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), 30);
      oneAtATime(name, p, lines[lines.length - 1].end + 3, 30);
    }
  });

test('fire-streak: the same bars at 24 and 60 fps, in every effect', () => {
  for (const fps of [24, 60])
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        readingBars(`${name} @${fps}`, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), fps);
        oneAtATime(`${name} @${fps}`, p, lines[lines.length - 1].end + 3, fps);
      }
});

/** Whether a point is inside a closed outline (even-odd). */
const inPoly = (pt: { x: number; y: number }, poly: { x: number; y: number }[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
/** The capitals' boxes of a screen (from the capitals' top to the baseline), and points spread over them (their corners too). */
const lettersOf = (u: Unit) => {
  const boxes = u.words.flatMap(w => w.pieces.map(pc => ({ x0: pc.x, y0: pc.y + CAP_TOP * pc.size, x1: pc.x + pc.w, y1: pc.y + BASE * pc.size })));
  // a grid over each box and its four corners
  const points = boxes.flatMap(b => [
    ...Array.from({ length: 24 * 6 }, (_, i) => ({ x: b.x0 + ((b.x1 - b.x0) * ((i % 24) + 0.5)) / 24, y: b.y0 + ((b.y1 - b.y0) * (Math.floor(i / 24) + 0.5)) / 6 })),
    ...[b.x0 + 0.5, b.x1 - 0.5].flatMap(x => [b.y0 + 0.5, b.y1 - 0.5].map(y => ({ x, y }))),
  ]);
  return { boxes, points };
};
/** Whether the burn's ragged edge is on the letters: part of them inside its holes and part outside, or the edge itself crossing a capital's box. */
const edgeOnLetters = (u: Unit, edges: { x: number; y: number }[][]) => {
  const { boxes, points } = lettersOf(u);
  const inside = points.filter(q => edges.some(e => inPoly(q, e))).length;
  if (inside > 0 && inside < points.length) return true;
  return edges.some(e => e.some(q => boxes.some(b => q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1)));
};
/** Every run of frames a screen burns in or away: its kind and its frames. */
const burnsOf = (p: StylePlan, u: Unit, fps: number) => {
  const out: { kind: 'in' | 'out'; frames: number[] }[] = [];
  for (const t of drawnFrames(u.start - 0.1, u.gone + 0.1, fps)) {
    const pose = unitPose(p, u, t);
    const b = pose && burnAt(p, pose, t);
    if (!b) continue;
    const last = out[out.length - 1];
    if (last && last.kind === b.kind && Math.abs(last.frames[last.frames.length - 1] + 1 / fps - t) < 1e-6) last.frames.push(t);
    else out.push({ kind: b.kind, frames: [t] });
  }
  return out;
};

test('fire-streak: a burn is seen for as long as it runs: on every frame of every burn in and away the ragged edge is on the letters, every burn runs at least 0.2 s (less a frame), the fire dies with a burn-away, and nothing is left after it, in `burn` and the default, on the cases and the demo, at 24, 30 and 60 fps (need: the fix base\'s holes, sized to the fire\'s reach and eased, leave the letters early)', () => {
  const plans: [string, StylePlan, number][] = [];
  for (const fps of [24, 30, 60])
    for (const given of [{}, { effect: 'burn' }]) {
      for (const [name, lines] of Object.entries(SONGS)) plans.push([`${name} ${JSON.stringify(given)} @${fps}`, planOf(lines, given, REGION, manifestOf(), fps), fps]);
      if (demo) plans.push([`demo ${JSON.stringify(given)} @${fps}`, plan({ lines: demo.lyrics, region: REGION, options: optionsOf(given), manifest: demo, fps, measure: STAND_IN_MEASURE }), fps]);
    }
  let burns = 0;
  for (const [name, p, fps] of plans)
    for (const u of p.units) {
      if (u.enter === 'burn') assert.ok(u.whole - u.start >= MIN_BURN - 1e-6, `${name}: "${textOf(u)}" burns in for ${(u.whole - u.start).toFixed(3)} s`);
      if (u.leave === 'burn') assert.ok(u.gone - u.exit >= MIN_BURN - 1e-6, `${name}: "${textOf(u)}" burns away for ${(u.gone - u.exit).toFixed(3)} s`);
      for (const run of burnsOf(p, u, fps)) {
        burns++;
        assert.ok(run.frames.length / fps >= MIN_BURN - 1 / fps - 1e-6, `${name}: "${textOf(u)}" burns ${run.kind} on ${run.frames.length} frames`);
        for (const t of run.frames) assert.ok(edgeOnLetters(u, burnAt(p, unitPose(p, u, t)!, t)!.edges), `${name}: "${textOf(u)}" burning ${run.kind} at ${t.toFixed(3)}: the edge is off the letters`);
        if (run.kind === 'out') {
          const t = run.frames[run.frames.length - 1];
          const f = flameAt(p, unitPose(p, u, t)!, t);
          if (f) assert.ok(f.height <= 0.15 * FLAME.height * p.o.strength * u.size, `${name}: "${textOf(u)}": flames of ${f.height.toFixed(0)} px stand on the last frame of its burn-away`);
          assert.equal(unitPose(p, u, t + 1 / fps), null, `${name}: "${textOf(u)}" left standing after its burn-away`);
        }
      }
    }
  assert.ok(burns > 100, `only ${burns} burns`);
  // need: the fix base's burn-away holes (from the top and bottom of the fire's reach, sized to it, eased) eat the
  // default's letters well before the burn ends: on its later frames the edge is off the letters
  const p = planOf([line('a', 'ember', 1, 1.5, [1])], {}, REGION, manifestOf(20));
  const u = p.units[0];
  assert.equal(u.leave, 'burn');
  // the fix base's holes: rings from the reach's top and bottom, at k = 1 past its farthest corner, the bands' width and
  // the raggedness, eased (1 - (1 - q)^1.6)
  const r = u.reach;
  const oldEdges = (q: number) =>
    [
      { x: r.x + r.w / 2, y: r.y },
      { x: r.x + r.w / 2, y: r.y + r.h },
    ].map(o => {
      const far = Math.max(...[r.x, r.x + r.w].flatMap(x => [r.y, r.y + r.h].map(y => Math.hypot(x - o.x, y - o.y))));
      const radius = (1 - (1 - q) ** 1.6) * ((far + 0.15 * u.size + 2) / (1 - 0.16));
      return Array.from({ length: 64 }, (_, i) => {
        const th = (i / 64) * 2 * Math.PI;
        const rr = radius * (1 + 0.16 * Math.sin(5 * th));
        return { x: o.x + Math.cos(th) * rr, y: o.y + Math.sin(th) * rr };
      });
    });
  const off = drawnFrames(u.exit, u.gone).filter(t => !edgeOnLetters(u, oldEdges((t - u.exit) / (u.gone - u.exit))));
  assert.ok(off.length >= 3, `the fix base's holes stay on the letters (${off.length} frames off)`);
});

test('fire-streak: a screen planned to stand whole 0.25 s is whole on that many drawn frames even where its times are sums of seconds that land a hair past a frame (need: read strictly, the frame on its whole time is lost: 7 frames at 30 fps)', () => {
  const p = planOf([line('a', 'a thousand', 1, 1.6, [1, 1.3]), line('b', 'more', 1.6, 2.5, [1.6])], { effect: 'burn' }, REGION, manifestOf(), 30);
  const u = { ...p.units[0] };
  // whole and exit 8 frames apart, each a hair past its frame, as a sum of song seconds gives
  u.whole = 29 / 30 + 1e-12;
  u.exit = u.gone = 37 / 30 + 1e-12;
  u.leave = 'cut';
  const q = { ...p, units: [u] };
  const frames = drawnFrames(u.start, u.gone + 0.1).filter(t => isWhole(q, u, t));
  assert.equal(frames.length, 8, `whole on ${frames.length} frames`);
  // need: read strictly (t < whole is still arriving), the first of those frames is lost
  assert.equal(frames.filter(t => t >= u.whole && t < u.exit).length, 7);
});

test('fire-streak: a burn-in finishes on its last frame: at most 5 % of the letters still hidden on it, in `burn`, on the cases and the demo, at 24, 30 and 60 fps (need: the fix base\'s hole, a step short of the farthest corner, hides more)', () => {
  let worst = 0;
  let shown = 0;
  for (const fps of [24, 30, 60]) {
    const plans: [string, StylePlan][] = Object.entries(SONGS).map(([n, l]) => [n, planOf(l, { effect: 'burn' }, REGION, manifestOf(), fps)]);
    if (demo) plans.push(['demo', plan({ lines: demo.lyrics, region: REGION, options: optionsOf({ effect: 'burn' }), manifest: demo, fps, measure: STAND_IN_MEASURE })]);
    for (const [name, p] of plans)
      for (const u of p.units)
        for (const run of burnsOf(p, u, fps).filter(r => r.kind === 'in')) {
          const t = run.frames[run.frames.length - 1];
          const { points } = lettersOf(u);
          const edges = burnAt(p, unitPose(p, u, t)!, t)!.edges;
          const hidden = points.filter(q => !edges.some(e => inPoly(q, e))).length / points.length;
          worst = Math.max(worst, hidden);
          shown++;
          assert.ok(hidden <= 0.05, `${name} @${fps}: "${textOf(u)}" has ${(100 * hidden).toFixed(0)} % still hidden on its last burn-in frame`);
        }
  }
  console.log(`# fire-streak: ${shown} burn-ins; on the last frame at most ${(100 * worst).toFixed(1)} % of the letters still hidden`);
  // need: the fix base's last burn-in frame was a step short (k = n/(n+1)) of a hole whose edge less its raggedness
  // reached the farthest corner: an ellipse at n/(n+1) · √2 / 1.16 of the half-width leaves the ends of the word hidden
  const n = 6;
  const span = ((n / (n + 1)) * Math.SQRT2) / 1.16;
  const grid = Array.from({ length: 24 * 6 }, (_, i) => ({ x: ((i % 24) + 0.5) / 12 - 1, y: (Math.floor(i / 24) + 0.5) / 3 - 1 }));
  assert.ok(grid.filter(q => Math.hypot(q.x, q.y) > span).length / grid.length > 0.05);
  // the edge is on a letter of every row on every burn-in frame (one hole a row; the burn test checks every frame).
  // need: the fix base opened one hole on the middle piece; on a two-row screen whose middle piece is a short upper row
  // ("A / BREATH,"), that hole swallows the upper row while it has not reached the lower one: its edge is on no letter
  if (demo) {
    const p = plan({ lines: demo.lyrics, region: REGION, options: optionsOf({ effect: 'burn' }), manifest: demo, fps: 30, measure: STAND_IN_MEASURE });
    const u = p.units.find(x => textOf(x).toLowerCase() === 'a breath,' && new Set(x.words.flatMap(w => w.pieces.map(pc => Math.round(pc.y)))).size === 2)!;
    assert.ok(u, 'no two-row screen with a short upper row');
    const pcs = u.words.flatMap(w => w.pieces);
    const mid = pcs[(pcs.length - 1) >> 1];
    const o = { x: mid.x + mid.w / 2, y: mid.y + ((CAP_TOP + BASE) / 2) * mid.size };
    const top = u.block.y + CAP_TOP * u.size;
    const foot = u.block.y + u.block.h - (1 - BASE) * u.size;
    const dx = Math.max(o.x - u.block.x, u.block.x + u.block.w - o.x);
    const dy = Math.max(o.y - top, foot - o.y);
    const { points } = lettersOf(u);
    const upper = points.filter(q => q.y < mid.y + mid.size);
    const lower = points.filter(q => q.y >= mid.y + mid.size);
    const norm = (q: { x: number; y: number }) => Math.hypot((q.x - o.x) / dx, (q.y - o.y) / dy);
    // a radius (in the ellipse's own units) past every upper letter and short of every lower one
    assert.ok(Math.max(...upper.map(norm)) < Math.min(...lower.map(norm)), `"${textOf(u)}": the fix base's hole is always on a letter`);
  }
});

// ---------------------------------------------------------------- the word's own change cap and the flames' flicker

/** The most screens that arrive (first drawn frame) in any one second of a plan, read from what is drawn at `fps`, and where. */
const screensASecond = (p: StylePlan, fps: number): { most: number; at: number } => {
  const arrivals = p.units
    .map(u => drawnFrames(u.start - 0.1, u.gone + 0.1, fps).find(t => unitPose(p, u, t)))
    .filter((t): t is number => t !== undefined)
    .sort((a, b) => a - b);
  let most = 0;
  let at = 0;
  arrivals.forEach((a, i) => {
    let j = i;
    while (j < arrivals.length && arrivals[j] < a + 1 - 1e-9) j++;
    if (j - i > most) [most, at] = [j - i, a];
  });
  return { most, at };
};

test('fire-streak: brightness changes at most 3 times a second: no more than 3 screens arrive in any one second, on the cases and the demo, in every look, at 24, 30 and 60 fps (need: a plan cut a screen a word breaks it)', () => {
  let worst = { most: 0, where: '' };
  const songs: [string, LyricLine[], Manifest][] = [...Object.entries(SONGS).map(([name, lines]) => [name, lines, manifestOf()] as [string, LyricLine[], Manifest]), ...(demo ? [['the demo', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : [])];
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [name, lines, manifest] of songs) {
        const p = planOf(lines, given, REGION, manifest, fps);
        const { most, at } = screensASecond(p, fps);
        if (most > worst.most) worst = { most, where: `${JSON.stringify(given)} ${name} @${fps} from ${at.toFixed(2)} s` };
        assert.ok(most <= 3, `${JSON.stringify(given)} ${name} @${fps}: ${most} screens arrive in the second from ${at.toFixed(2)} s`);
      }
  console.log(`# fire-streak: at most ${worst.most} screens arrive in one second (${worst.where})`);
  // need: the same count on a plan cut a screen a word, where words come 0.3 s apart, is over the bar
  for (const fps of [24, 30, 60]) {
    const lines = SONGS['one-word lines 0.3 s apart'];
    const each = lines.map((_, i) => [i, i] as [number, number]);
    const p = plan({ lines, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps, measure: STAND_IN_MEASURE }, { cut: each });
    assert.ok(screensASecond(p, fps).most > 3, `@${fps}: a screen a word 0.3 s apart counts ${screensASecond(p, fps).most}`);
  }
});

test("fire-streak: a screen's own brightness changes twice in its life (it arrives once, it leaves once; its face never flickers at rest); the flames' strength swings at most 0.06 a frame at 24 fps (need: a flicker 4 times as fast breaks it)", () => {
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      for (const u of p.units) {
        // the word's strength: changes only while it arrives and leaves; constant 1 at rest
        const ev: number[] = [];
        let prev: number | null = null;
        for (const t of drawnFrames(u.start - 0.1, u.gone + 0.1, 30)) {
          const pose = unitPose(p, u, t);
          const now = pose ? (pose.phase === 'rest' ? 1 : -1) : 0;
          if (prev !== null && now !== prev) ev.push(t);
          prev = now;
        }
        // one arrival (none to moving, moving to rest) and one leaving (rest to moving, moving to none): 4 steps at the
        // most in its whole life, so the screens' arrivals are the brightness changes (3 a second: the test above)
        assert.ok(ev.length <= 4, `${JSON.stringify(given)} ${name}: "${textOf(u)}" changes state ${ev.length} times: it arrives or leaves more than once`);
        for (const t of drawnFrames(u.whole, u.exit)) assert.equal(unitPose(p, u, t)?.opacity, 1, `${name}: the face dims at rest at ${t}`);
      }
    }
  let worst = 0;
  const p = planOf([line('a', 'forever', 1, 6, [1])]);
  const u = p.units[0];
  const frames = drawnFrames(u.whole, u.exit, 24);
  for (let i = 1; i < frames.length; i++) {
    const a = flameAt(p, unitPose(p, u, frames[i - 1])!, frames[i - 1])!;
    const b = flameAt(p, unitPose(p, u, frames[i])!, frames[i])!;
    worst = Math.max(worst, Math.abs(a.opacity - b.opacity));
  }
  console.log(`# fire-streak: the flames' strength ${(FLICKER.base - FLICKER.swing).toFixed(2)} to ${(FLICKER.base + FLICKER.swing).toFixed(2)}; the most it changes in one frame at 24 fps ${worst.toFixed(3)} (bound ${((FLICKER.swing * FLICKER_RATE) / 24).toFixed(3)}); the face is constant`);
  assert.ok(worst <= 0.06, `the flames swing ${worst.toFixed(3)} in a frame`);
  assert.ok((FLICKER.swing * FLICKER_RATE) / 24 <= 0.06);
  // need: the same flicker four times as fast swings more than the bound
  let fast = 0;
  for (let i = 1; i < frames.length; i++) fast = Math.max(fast, FLICKER.swing * Math.abs(flicker(u.seed, 4 * frames[i]) - flicker(u.seed, 4 * frames[i - 1])));
  assert.ok(fast > 0.06, `a fast flicker swings only ${fast.toFixed(3)}`);
});

test('fire-streak: the face holds on any picture: the face on black, the rim on white, and on mid-grey the rim and the face each against the grey', () => {
  for (const [name, pal] of Object.entries(PALETTES)) {
    const faceBlack = contrast(pal.face, '#000000');
    const rimWhite = contrast(pal.rim, '#ffffff');
    const faceGrey = contrast(pal.face, '#808080');
    const rimGrey = contrast(pal.rim, '#808080');
    const faceRim = contrast(pal.face, pal.rim);
    console.log(`# fire-streak ${name}: face on black ${faceBlack.toFixed(1)}, rim on white ${rimWhite.toFixed(1)}, on mid-grey face ${faceGrey.toFixed(1)} / rim ${rimGrey.toFixed(1)}, face against its rim ${faceRim.toFixed(1)}`);
    assert.ok(faceBlack >= 15 && rimWhite >= 15 && faceRim >= 15 && Math.max(faceGrey, rimGrey) >= 4.5, name);
  }
});

// ---------------------------------------------------------------- the burn's edge: an opaque graphic with a cap

/** The burn passes from what is drawn: [first frame with a burn edge, last + a frame] per run of frames. */
const passesOf = (p: StylePlan, to: number, fps = 30) => {
  const out: [number, number][] = [];
  for (const u of p.units) {
    let open: number | null = null;
    for (const t of drawnFrames(u.start - 0.1, u.gone + 0.1, fps)) {
      const pose = unitPose(p, u, t);
      const on = !!(pose && burnAt(p, pose, t));
      if (on && open === null) open = t;
      if (!on && open !== null) {
        out.push([open, t]);
        open = null;
      }
    }
  }
  return out.filter(([a]) => a < to).sort((a, b) => a[0] - b[0]);
};
const capBroken = (passes: [number, number][]) => {
  const starts = passes.map(p => p[0]);
  const most = Math.max(0, ...starts.map(a => starts.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));
  const cover = (w0: number) => passes.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, w0 + 2) - Math.max(x, w0)), 0);
  const worst = Math.max(0, ...passes.flatMap(([x, y]) => [cover(x), cover(y - 2)]));
  return { most, worst };
};

test('fire-streak: the burn edge passes at most twice a second and covers the words at most 40 % of any 2 s (counted on the frames drawn, with no allowance), on every case and effect at 24, 30 and 60 fps; a screen carries at most 3 words (need: every screen burning in breaks the cap)', () => {
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const { most, worst } = capBroken(passesOf(p, 60, fps));
        assert.ok(most <= PASSES, `${JSON.stringify(given)} ${name} @${fps}: ${most} burn passes start in a second`);
        assert.ok(Math.max(...p.units.map(u => u.words.length)) <= MOST_WORDS, `${JSON.stringify(given)} ${name} @${fps}: a screen of more than ${MOST_WORDS} words`);
        assert.ok(worst <= 2 * COVER + 1e-6, `${JSON.stringify(given)} ${name} @${fps}: the burn covers ${worst.toFixed(3)} s of 2 s`);
      }
  // the burn effect does burn on an ordinary verse
  const ord = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], { effect: 'burn' });
  assert.ok(ord.units.filter(u => u.enter === 'burn').length >= ord.units.length / 3, 'the burn effect rarely burns in');
  // need: one word a screen 0.3 s apart, every screen given a burn-in, breaks the cap
  const lines = SONGS['one-word lines 0.3 s apart'];
  const p = plan({ lines, region: REGION, options: optionsOf({ effect: 'burn' }), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, { cut: lines.map((_, i) => [i, i] as [number, number]) });
  for (const u of p.units) if (u.enter === 'fade') ((u.enter = 'burn'), (u.whole = u.start + 0.15));
  assert.ok(capBroken(passesOf(p, 60)).most > PASSES);
});

// ---------------------------------------------------------------- the effects

/** A plain record of what the fire draws round a screen at t. */
const fireOf = (p: StylePlan, t: number) =>
  posesAt(p, t).map(pose => ({
    flame: flameAt(p, pose, t) && { h: Math.round(flameAt(p, pose, t)!.height) },
    copies: copiesAt(p, pose, t).map(c => [c.cx, c.cy, c.sx, c.sy].map(v => v.toFixed(2)).join(',')),
    burn: burnAt(p, pose, t)?.kind ?? null,
    smoulder: smoulderAt(p, pose, t) !== null,
    block: pose.unit.block,
  }));

test('fire-streak: every effect draws something different round the same word (flames above, a burn edge and smoulder, tapering copies out sideways, copies fanned below); the words stay put', () => {
  const lines = [line('a', 'ignite', 1, 4, [1])];
  const at = [1.05, 1.5, 3];
  const drawn = EFFECTS.map(effect => JSON.stringify(at.map(t => fireOf(planOf(lines, { effect }), t).map(f => ({ ...f, block: undefined })))));
  assert.equal(new Set(drawn).size, EFFECTS.length, 'two effects draw the same');
  const t = 2;
  const flame = planOf(lines, { effect: 'flame' });
  const fp = posesAt(flame, t)[0];
  assert.ok(flameAt(flame, fp, t)!.height > 0.4 * fp.unit.size && copiesAt(flame, fp, t).length === 0);
  const streak = planOf(lines, { effect: 'streak' });
  const sp = posesAt(streak, t)[0];
  const sc = copiesAt(streak, sp, t);
  const cs = { x: sp.unit.block.x + sp.unit.block.w / 2, y: sp.unit.block.y + sp.unit.block.h / 2 };
  assert.ok(sc.length >= 10 && sc.every(c => Math.abs(c.cx - cs.x) < 1e-6 && Math.abs(c.cy - cs.y) < 1e-6), 'streaks fan from the word\'s centre');
  assert.ok(sc[0].sx > 1.4 && sc[0].sy < 0.5, 'the longest streak reaches well out sideways, tapering');
  const shadow = planOf(lines, { effect: 'shadow' });
  const hp = posesAt(shadow, t)[0];
  const hc = copiesAt(shadow, hp, t);
  assert.ok(hc.length >= 10 && hc.every(c => c.cy < hp.unit.block.y), 'the shadow fans from a point above the word, so it falls below it');
  assert.ok(hc[0].sx > 1.6, 'the shadow is long');
  const burn = planOf(lines, { effect: 'burn' });
  assert.ok(smoulderAt(burn, posesAt(burn, t)[0], t));
  // the fire grows as the word arrives
  for (const effect of ['flame', 'streak', 'shadow']) {
    const p = planOf(lines, { effect });
    const early = posesAt(p, p.units[0].start)[0];
    const later = posesAt(p, p.units[0].start + 0.35)[0];
    assert.ok(early.grow < 0.5 && later.grow > 0.95, `${effect}: the fire does not grow in`);
  }
});

/** The streaks' or shadow's copies at t that are seen (VISIBLE or stronger), each as the box it covers with its blur. */
const seenCopies = (p: StylePlan, t: number) =>
  posesAt(p, t).flatMap(pose => {
    const b = pose.unit.block;
    const blur = 2 * copyBlurOf(p, pose.unit);
    return copiesAt(p, pose, t)
      .filter(c => c.alpha >= VISIBLE)
      .map(c => ({ pose, x0: c.cx + (b.x - c.cx) * c.sx - blur, x1: c.cx + (b.x + b.w - c.cx) * c.sx + blur, y0: c.cy + (b.y - c.cy) * c.sy - blur, y1: c.cy + (b.y + b.h - c.cy) * c.sy + blur }));
  });
/** The share of the words' width the fan reaches beyond them at its shorter side, at t (null when it is not at rest and grown). */
const fanShare = (p: StylePlan, t: number) => {
  const seen = seenCopies(p, t);
  const pose = seen[0]?.pose;
  if (!pose || pose.phase !== 'rest' || pose.grow < 0.999) return null;
  const b = pose.unit.block;
  return Math.min(b.x - Math.min(...seen.map(c => c.x0)), Math.max(...seen.map(c => c.x1)) - b.x - b.w) / b.w;
};
/** The fan reaches at least this share of the words' width beyond them on each side, at rest and grown, at the default strength. */
const FAN_SHARE = 0.2;

test(`fire-streak: in \`streak\` and \`shadow\` the fan fits the room it has: on every drawn frame at 24, 30 and 60 fps, in the demo region, 300×200 and 500×300, every copy seen (alpha ${VISIBLE} or more, with its blur) lies inside the region, the words take at most ${FAN_WIDTH} of its width and the fan reaches at least ${FAN_SHARE} of their width beyond them on each side (need: the fix base's fan, uncapped, crosses the region's edge)`, () => {
  const songs: [string, LyricLine[], Manifest][] = [
    ...Object.entries(SONGS).map(([n, l]) => [n, l, manifestOf()] as [string, LyricLine[], Manifest]),
    ['long words', [line('a', 'Unforgettables!', 1, 3, [1]), line('b', 'I', 4, 5, [4]), line('c', 'extraordinary thunderstorms', 6, 8, [6, 7])], manifestOf(10)],
    ...(demo ? [['demo', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
  ];
  let least = Infinity;
  for (const fps of [24, 30, 60])
    for (const region of [REGION, SMALL, MID])
      for (const given of [{ effect: 'streak' }, { effect: 'shadow' }])
        for (const [name, lines, manifest] of songs) {
          const p = planOf(lines, given, region, manifest, fps);
          const box = region.width - 2 * edgeOf(region);
          const floor = FLOOR * Math.min(region.width, region.height);
          for (const u of p.units) assert.ok(u.block.w <= FAN_WIDTH * box + 1e-6 || u.size <= floor + 1e-6, `${name}: "${textOf(u)}" takes ${(u.block.w / box).toFixed(2)} of the width`);
          const to = name === 'demo' ? demo!.audio.duration : lines[lines.length - 1].end + 3;
          for (const t of drawnFrames(0, to, fps)) {
            for (const c of seenCopies(p, t))
              assert.ok(c.x0 >= region.x - 1e-6 && c.x1 <= region.x + region.width + 1e-6 && c.y0 >= region.y - 1e-6 && c.y1 <= region.y + region.height + 1e-6, `${JSON.stringify(given)} ${name} ${JSON.stringify(region)} @${fps}: a copy of "${textOf(c.pose.unit)}" reaches past the region at ${t.toFixed(3)}`);
            const share = fanShare(p, t);
            if (share !== null) {
              least = Math.min(least, share);
              assert.ok(share >= FAN_SHARE, `${JSON.stringify(given)} ${name} ${JSON.stringify(region)} @${fps}: the fan of "${textOf(posesAt(p, t)[0].unit)}" reaches only ${share.toFixed(2)} of its width at ${t.toFixed(3)}`);
            }
          }
        }
  console.log(`# fire-streak: the fan reaches at least ${least.toFixed(2)} of the words' width beyond them on each side (bound ${FAN_SHARE})`);
  // need: the fix base's fan (its full length whatever the room, the words the region's full width) crosses the edge
  if (demo)
    for (const effect of ['streak', 'shadow']) {
      const p = plan({ lines: demo.lyrics, region: REGION, options: optionsOf({ effect }), manifest: demo, fps: 30, measure: STAND_IN_MEASURE });
      for (const u of p.units) {
        const cx = u.block.x + u.block.w / 2;
        const wide = Math.min(1, (REGION.width - 2 * edgeOf(REGION)) / u.block.w) / FAN_WIDTH;
        u.block = { ...u.block, x: cx - (u.block.w * wide) / 2, w: u.block.w * wide };
        u.fan = 1;
      }
      const outside = drawnFrames(0, demo.audio.duration, 10).filter(t => seenCopies(p, t).some(c => c.x0 < REGION.x || c.x1 > REGION.x + REGION.width || c.y1 > REGION.y + REGION.height)).length;
      assert.ok(outside > 100, `${effect}: the uncapped fan stays inside (${outside} frames out)`);
    }
});

test('fire-streak: a one-row streak tapers: on every drawn frame at 24, 30 and 60 fps, in three regions, the farthest copy seen on a one-row screen is at most half as tall as the letters, and the seen copies fall off in strength along the fan (need: the fix base\'s copies, taller as they go out, fail it)', () => {
  const songs: [string, LyricLine[], Manifest][] = [
    ...Object.entries(SONGS).map(([n, l]) => [n, l, manifestOf()] as [string, LyricLine[], Manifest]),
    ...(demo ? [['demo', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
  ];
  let rows = 0;
  for (const fps of [24, 30, 60])
    for (const region of [REGION, SMALL, MID])
      for (const [name, lines, manifest] of songs) {
        const p = planOf(lines, { effect: 'streak' }, region, manifest, fps);
        const to = name === 'demo' ? demo!.audio.duration : lines[lines.length - 1].end + 3;
        for (const t of drawnFrames(0, to, name === 'demo' ? fps / 3 : fps))
          for (const pose of posesAt(p, t)) {
            const u = pose.unit;
            if (new Set(u.words.flatMap(w => w.pieces.map(pc => Math.round(pc.y)))).size !== 1) continue;
            const seen = copiesAt(p, pose, t).filter(c => c.alpha >= VISIBLE);
            if (!seen.length) continue;
            rows++;
            // far to near: the farthest seen first
            assert.ok(seen[0].sy <= 0.5 + 1e-9, `${name} @${fps}: the farthest streak of "${textOf(u)}" is ${seen[0].sy.toFixed(2)} of its height at ${t.toFixed(3)}`);
            for (let i = 1; i < seen.length; i++) assert.ok(seen[i].alpha >= seen[i - 1].alpha - 1e-9 && seen[i].sy >= seen[i - 1].sy, `${name}: the streaks of "${textOf(u)}" do not taper`);
          }
      }
  assert.ok(rows > 1000, `only ${rows} one-row frames`);
  // need: the fix base drew each copy 1 + k·len·0.42 tall (taller going out): its farthest seen copy at full growth
  const len = 0.025 * 1;
  const k = Array.from({ length: 24 }, (_, i) => 24 - i).find(k => 0.36 * (1 - (k - 1) / 24) ** 1.3 >= VISIBLE)!;
  assert.ok(1 + k * len * 0.42 > 0.5);
});

test('fire-streak: the streaks pulse on the beat at most twice a second, or every 0.6 s with no beats; the flames rise with the time alone', () => {
  const lines = [line('a', 'ignite', 1, 5, [1])];
  const beats = Array.from({ length: 40 }, (_, i) => 0.1 + i * 0.25);
  const withBeats = planOf(lines, { effect: 'streak' }, REGION, manifestOf(30, [], beats)).units[0];
  for (let k = 1; k < withBeats.pulses.length; k++) assert.ok(withBeats.pulses[k] - withBeats.pulses[k - 1] >= 0.5 - 1e-9);
  assert.ok(withBeats.pulses.every(t => beats.some(b => Math.abs(b - t) < 1e-9)), 'a pulse off the beat');
  const steady = planOf(lines, { effect: 'streak' }).units[0];
  assert.ok(steady.pulses.length >= 3);
  for (let k = 1; k < steady.pulses.length; k++) assert.ok(Math.abs(steady.pulses[k] - steady.pulses[k - 1] - 0.6) < 1e-9);
  // the flame noise's rise is a function of the time: the same at a frame however it is reached
  const p = planOf(lines);
  const pose = posesAt(p, 2.5)[0];
  assert.deepEqual(flameAt(p, pose, 2.5), flameAt(planOf(lines), posesAt(planOf(lines), 2.5)[0], 2.5));
  assert.ok(flameAt(p, posesAt(p, 3)[0], 3)!.scroll > flameAt(p, pose, 2.5)!.scroll);
});

test('fire-streak: options out of bounds fall back to the default: effect, colours, strength (0.4 to 1.8), size, hold', () => {
  const d = trusted(optionsOf({}));
  for (const bad of [{ effect: 'smoke' }, { colours: 'green' }, { strength: 0.1 }, { strength: 5 }, { strength: 'big' }, { size: -3 }, { hold: 99 }, { effect: 3 }])
    assert.deepEqual(trusted(optionsOf(bad)), d, JSON.stringify(bad));
  assert.equal(trusted(optionsOf({ strength: 1.8 })).strength, 1.8);
  // a stronger fire really is bigger, a weaker one smaller
  const lines = [line('a', 'ignite', 1, 4, [1])];
  const h = (s: number) => {
    const p = planOf(lines, { strength: s });
    return flameAt(p, posesAt(p, 2)[0], 2)!.height / posesAt(p, 2)[0].unit.size;
  };
  assert.ok(h(1.8) > h(1) && h(1) > h(0.4));
});

// ---------------------------------------------------------------- the fire's shape: tongues, sparks, the ember glow, the hot face

test('fire-streak: tongues of flame rise from the letters: each grows, sways and breaks away; none stands higher than the flames, wider than its room or outside the fire\'s reach; the same frame draws the same fire', () => {
  for (const fps of [24, 30, 60])
    for (const [region, given] of [[REGION, {}], [SMALL, {}], [MID, { strength: 1.8 }], [REGION, { strength: 0.4 }], [REGION, { colours: 'blue' }]] as [Region, Record<string, unknown>][]) {
      const lines = [line('a', 'ignite', 1, 5, [1]), line('b', 'we run now', 6, 7.2, [6, 6.25, 6.5])];
      const p = planOf(lines, given, region, manifestOf(), fps);
      for (const u of p.units) {
        let seen = 0;
        let away = 0;
        for (const t of drawnFrames(u.start, u.gone, fps)) {
          const pose = unitPose(p, u, t)!;
          const flame = flameAt(p, pose, t)!;
          const tongues = tonguesAt(p, pose, t);
          assert.deepEqual(tonguesAt(p, unitPose(p, u, t)!, t), tongues, 'the same frame, another fire');
          assert.ok(tongues.length <= TONGUE.most + u.words.reduce((n, w) => n + w.pieces.length, 0), `${tongues.length} tongues on "${textOf(u)}"`);
          const reach = reachOf(p.o, u);
          for (const g of tongues) {
            seen++;
            if (g.pinch > 0.5) away++;
            for (const v of [g.x, g.y, g.w, g.h, g.lean, g.lift, g.pinch, g.alpha]) assert.ok(Number.isFinite(v));
            assert.ok(g.alpha >= 0 && g.alpha <= 1 && g.pinch >= 0 && g.pinch <= 1 && g.h >= 0 && g.w > 0 && g.lift >= 0);
            // its tip over the capitals' top: never past the flames' own height
            const top = g.y - TONGUE.sink * u.size;
            assert.ok(top - (g.y - g.lift - g.h) <= flame.height + 1e-6, `a tongue ${((top - (g.y - g.lift - g.h)) / u.size).toFixed(2)} sizes tall over flames of ${(flame.height / u.size).toFixed(2)}`);
            // its foot on the letters, its whole shape (with its lean) inside the fire's reach
            assert.ok(g.x >= u.block.x - 1e-6 && g.x <= u.block.x + u.block.w + 1e-6, 'a tongue off the word');
            assert.ok(g.x - g.w / 2 - Math.abs(g.lean) >= reach.x - 1e-6 && g.x + g.w / 2 + Math.abs(g.lean) <= reach.x + reach.w + 1e-6 && g.y - g.lift - g.h >= reach.y - 1e-6, 'a tongue outside the reach');
          }
        }
        assert.ok(seen > 0, `no tongue on "${textOf(u)}"`);
        // a screen that stands a while sees tongues break away
        if (u.gone - u.start > 1.2) assert.ok(away > 0, `no tongue breaks away from "${textOf(u)}" in ${(u.gone - u.start).toFixed(1)} s`);
      }
    }
  // only the flame effect has them, and they die with the fire
  for (const effect of ['burn', 'streak', 'shadow']) {
    const p = planOf([line('a', 'ignite', 1, 5, [1])], { effect });
    assert.deepEqual(tonguesAt(p, posesAt(p, 2)[0], 2), []);
    assert.deepEqual(sparksAt(p, posesAt(p, 2)[0], 2), []);
    assert.equal(emberAt(p, posesAt(p, 2)[0], 2), null);
  }
});

test('fire-streak: a tongue\'s life: its strength rises from nothing, it holds on the letters while it grows, then lifts off with its foot closed and fades to nothing before it is born again', () => {
  const p = planOf([line('a', 'ignite', 1, 9, [1])]);
  const u = p.units[0];
  // follow the first tongue, frame by frame, once the fire has grown
  const life: { alpha: number; pinch: number; lift: number; h: number }[] = [];
  for (const t of drawnFrames(u.whole + 0.5, u.whole + 3, 60)) life.push(tonguesAt(p, unitPose(p, u, t)!, t)[0]);
  assert.ok(life.some(g => g.pinch === 0 && g.lift === 0 && g.alpha === 1), 'never whole on the letters');
  assert.ok(life.some(g => g.pinch === 1 && g.lift > 0), 'never breaks away');
  for (let i = 1; i < life.length; i++) {
    const [a, b] = [life[i - 1], life[i]];
    // while it holds on it only grows; once away it only rises, shrinks and fades; a rebirth starts from nothing
    if (b.pinch === 0 && a.pinch === 0 && b.alpha >= a.alpha) assert.ok(b.h >= a.h - 0.2 * u.size, 'a tongue on the letters shrinks');
    if (a.pinch > 0 && b.pinch > 0 && b.lift >= a.lift) assert.ok(b.alpha <= a.alpha + 1e-9, 'a tongue that broke away grows stronger');
    if (b.lift < a.lift) assert.ok(a.alpha < 0.12 && b.alpha < 0.3, `a tongue is born again at strength ${a.alpha.toFixed(2)} → ${b.alpha.toFixed(2)}`);
  }
});

test('fire-streak: sparks rise off the word and die: a few a screen, each inside the flames\' height and the word\'s sides (with its drift), small, and gone at its top; the ember glow sits on the baseline and breathes', () => {
  for (const region of [REGION, SMALL, MID]) {
    const p = planOf([line('a', 'ignite', 1, 5, [1])], {}, region);
    const u = p.units[0];
    const top = u.block.y + CAP_TOP * u.size;
    const strengths = new Set<string>();
    let lit = 0;
    for (const t of drawnFrames(u.whole + 0.4, u.exit, 30)) {
      const pose = unitPose(p, u, t)!;
      const sparks = sparksAt(p, pose, t);
      assert.deepEqual(sparksAt(p, unitPose(p, u, t)!, t), sparks);
      assert.ok(sparks.length >= 5 && sparks.length <= 16, `${sparks.length} sparks`);
      for (const s of sparks) {
        assert.ok(s.alpha >= 0 && s.alpha <= 1 && s.r > 0 && s.r <= 0.03 * u.size);
        assert.ok(s.y <= top + 1e-6 && top - s.y <= FLAME.height * p.o.strength * u.size + 1e-6, 'a spark outside the flames');
        assert.ok(s.x >= u.block.x - 0.15 * u.size && s.x <= u.block.x + u.block.w + 0.15 * u.size, 'a spark off to the side');
        if (s.alpha > 0.5) lit++;
        // near its top a spark has all but died
        if (top - s.y > 0.9 * FLAME.height * p.o.strength * u.size) assert.ok(s.alpha < 0.2, `a spark at its top still at ${s.alpha.toFixed(2)}`);
      }
      const ember = emberAt(p, pose, t)!;
      assert.ok(Math.abs(ember.cy - (u.block.y + u.block.h - (1 - BASE) * u.size)) < 1e-6, 'the ember glow is not on the baseline');
      assert.ok(ember.rx > u.block.w / 2 && ember.ry < u.size && ember.opacity > 0.3 && ember.opacity < 0.7);
      strengths.add(ember.opacity.toFixed(3));
    }
    assert.ok(lit > 0, 'no spark is ever bright');
    assert.ok(strengths.size > 3, 'the ember glow never breathes');
  }
  // as the fire grows from nothing, so do the sparks and the glow
  const p = planOf([line('a', 'ignite', 1, 5, [1])]);
  const u = p.units[0];
  const first = unitPose(p, u, u.start)!;
  const later = unitPose(p, u, u.whole + 1)!;
  assert.ok(emberAt(p, first, u.start)!.opacity < emberAt(p, later, u.whole + 1)!.opacity);
  assert.ok(heatAt(p, first, u.start).strength < heatAt(p, later, u.whole + 1).strength);
});

test('fire-streak: the letters are hot themselves: every tone of the face is light (it reads on black), hotter towards the top, in every colour set; the dark edge is thin; the heat round them is the flame\'s, less for the streaks and the shadow, none for the burn (it smoulders)', () => {
  for (const [name, pal] of Object.entries(PALETTES)) {
    const stops = faceStops(pal);
    assert.ok(stops.length >= 3 && stops.every((stop, i) => stop.at > 0 && stop.at < 1 && (!i || stop.at > stops[i - 1].at)), `${name}: the stops run top to bottom`);
    assert.equal(stops.at(-1)!.colour, pal.face, `${name}: the feet are the face`);
    for (const stop of stops) assert.ok(contrast(stop.colour, '#000000') >= 9, `${name}: ${stop.colour} at ${stop.at} is too dark to read on black (${contrast(stop.colour, '#000000').toFixed(1)})`);
    // lighter towards the feet (the top is the hotter, deeper tone)
    for (let i = 1; i < stops.length; i++) assert.ok(luminance(stops[i].colour)! >= luminance(stops[i - 1].colour)! - 1e-9, `${name}: the face darkens towards the feet`);
    console.log(`# fire-streak ${name}: the face ${stops.map(stop => `${stop.colour} at ${stop.at}`).join(', ')}`);
  }
  assert.ok(RIM <= 0.02, 'the dark edge is a cartoon rim again');
  const at = (effect: string) => {
    const p = planOf([line('a', 'ignite', 1, 5, [1])], { effect });
    return heatAt(p, posesAt(p, 3)[0], 3);
  };
  assert.ok(at('flame').strength > 0.8 && at('flame').strength > at('streak').strength && at('streak').strength > at('shadow').strength && at('shadow').strength > 0.3);
  assert.equal(at('burn').strength, 0);
  for (const effect of ['flame', 'streak', 'shadow', 'burn']) assert.ok(at(effect).halo > 0 && at(effect).near > at(effect).halo && at(effect).far > at(effect).near);
});

test('fire-streak: big by default: in the demo region a short word is about half the region wide and its capitals over a seventh of its height; in a wide frame a three-letter word is over a quarter of the region wide', () => {
  const p = planOf([line('a', 'ignite', 1, 3, [1]), line('b', 'run', 5, 7, [5])]);
  const [ignite, run] = p.units;
  assert.ok(ignite.block.w / REGION.width > 0.45, `"ignite" takes ${(ignite.block.w / REGION.width).toFixed(2)} of the width`);
  assert.ok(((BASE - CAP_TOP) * ignite.size) / REGION.height > 0.15, `its capitals are ${(((BASE - CAP_TOP) * ignite.size) / REGION.height).toFixed(2)} of the height`);
  assert.ok(run.size >= ignite.size, 'a shorter word is set smaller');
  const wide = planOf([line('b', 'run', 5, 7, [5])], {}, { x: 154, y: 86, width: 1612, height: 908 });
  assert.ok(wide.units[0].block.w / 1612 > 0.25, `"run" takes ${(wide.units[0].block.w / 1612).toFixed(2)} of a wide region`);
  // and the flames still have their room above it: no tongue's tip, nor a spark, passes the region's top
  for (const [q, region] of [[p, REGION], [wide, { x: 154, y: 86, width: 1612, height: 908 }]] as [StylePlan, Region][])
    for (const u of q.units)
      for (const t of drawnFrames(u.start, u.gone, 30)) {
        const pose = unitPose(q, u, t)!;
        for (const g of tonguesAt(q, pose, t)) assert.ok(g.y - g.lift - g.h >= region.y, `a tongue over "${textOf(u)}" passes the region's top`);
        for (const spark of sparksAt(q, pose, t)) assert.ok(spark.y - spark.r >= region.y, `a spark over "${textOf(u)}" passes the region's top`);
      }
});

// ---------------------------------------------------------------- edge cases

test('fire-streak: edge cases: a one-letter word, a 15-letter word, punctuation, no word times, Telugu and Japanese, the first and last word of the song, a long gap', () => {
  for (const region of [REGION, SMALL, MID])
    for (const given of LOOKS) {
      const lines = [line('a', 'I', 0, 0.6, [0]), line('b', 'Unforgettables!', 3, 5, [3]), line('c', '— fire, (now)!', 6, 8.5, [6, 6.6, 7.2]), line('d', 'with no word times', 9, 11), line('e', 'మనసు 心', 12, 14, [12, 13]), line('f', 'end', 15.4, 16, [15.4])];
      const p = planOf(lines, given, region, manifestOf(16));
      const inside = (b: { x: number; y: number; w: number; h: number }) => b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5;
      for (const t of drawnFrames(0, 16, 15)) for (const b of boxesAt(p, t)) assert.ok(inside(b), `${JSON.stringify(given)} ${JSON.stringify(region)}: "${b.text}" outside at ${t.toFixed(2)}`);
      for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) assert.ok(p.units.some(u => u.lineIds.includes(id)), `line ${id} is never drawn`);
      const short = Math.min(region.width, region.height);
      for (const u of p.units) for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * short - 1e-6, `"${pc.text}" under the floor`);
      assert.deepEqual(boxesAt(p, 16 - 1 / 30), [], 'something on the last frame');
      assert.ok(boxesAt(p, 0).length > 0 || boxesAt(p, 1 / 30).length > 0, 'the first word is not drawn at the start');
    }
  // a long gap: the word burns away and nothing is left, fire included
  for (const effect of EFFECTS) {
    const p = planOf([line('a', 'ember', 1, 2, [1]), line('b', 'again', 30, 31, [30])], { effect }, REGION, manifestOf(40));
    for (const t of drawnFrames(4, 29.5, 10)) assert.deepEqual(posesAt(p, t), [], `${effect}: something drawn in the gap at ${t}`);
    assert.equal(p.units[0].leave, 'burn');
  }
  // a part of one line
  const p = planOf([line('a', 'alone', 2, 3, [2])], {}, REGION, manifestOf(10, [line('a', 'alone', 2, 3, [2]), line('z', 'other part', 3.5, 5, [3.5, 4])]));
  assert.ok(p.units[0].gone <= 3.5 - MARGIN - 1 / 30 + 1e-9);
});

// ---------------------------------------------------------------- the demo song

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const demoWords = () => demo!.lyrics.flatMap(l => (l.words ?? []).filter(w => w.start < (demo!.lyrics.find(n => n.start > l.start)?.words?.[0]?.start ?? Infinity)).map(w => w.start));

test('fire-streak: on the whole demo song, frame by frame at 24, 30 and 60 fps, in every effect: the reading bars, the early bound, one screen at a time, the burn cap, the size floor', { skip: !demo }, () => {
  for (const fps of [24, 30, 60])
    for (const given of LOOKS) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      const name = `demo ${JSON.stringify(given)} @${fps}`;
      readingBars(name, p, demoWords(), fps);
      oneAtATime(name, p, demo!.audio.duration, fps);
      const { most, worst } = capBroken(passesOf(p, demo!.audio.duration, fps));
      assert.ok(most <= PASSES && worst <= 2 * COVER + 1e-6, `${name}: burn cap ${most} / ${worst.toFixed(3)}`);
      assert.ok(Math.max(...p.units.map(u => u.words.length)) <= MOST_WORDS, `${name}: a screen of more than ${MOST_WORDS} words`);
      for (const u of p.units) for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * 960 - 1e-6, `${name}: "${pc.text}" under the floor`);
    }
});

test("fire-streak: in a score, a part is gone before another part's next line (less 0.2 s and a frame), at 24, 30 and 60 fps and three region sizes", { skip: !demo }, () => {
  const scores = [
    { default: ['fire-streak', {}], chorus: ['fire-streak', { effect: 'burn' }] },
    { default: ['fire-streak', { effect: 'streak' }], verse: ['fire-streak', { effect: 'shadow' }], chant: ['fire-streak', { effect: 'burn' }] },
  ] as unknown as Parameters<typeof splitByScore>[2][];
  for (const fps of [24, 30, 60])
    for (const region of [REGION, SMALL, MID])
      for (const score of scores) {
        const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['fire-streak']);
        assert.ok(parts.length >= 2);
        const plans = parts.map(part => plan({ lines: part.lines, region, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE }));
        plans.forEach((p, i) => {
          const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start));
          for (const u of p.units) {
            const lastStart = Math.max(...u.lineIds.map(id => demo!.lyrics.find(l => l.id === id)!.start));
            const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
            const own = Math.min(...p.units.filter(x => x.start > u.start).map(x => x.start));
            if (Number.isFinite(next) && next < own) assert.ok(u.gone <= next - MARGIN - 1 / fps + 1e-6 || u.exit - u.whole <= 0.25 + 2 / fps, `part ${i} @${fps}: "${textOf(u)}" stays to ${u.gone.toFixed(3)}; another part starts ${next.toFixed(3)}`);
          }
        });
        let both = 0;
        for (const t of drawnFrames(0, demo!.audio.duration, fps)) {
          both = plans.filter(p => boxesAt(p, t).length).length > 1 ? both + 1 : 0;
          assert.ok(both <= 2, `two parts drawn at once at ${t.toFixed(3)} s`);
        }
      }
  // need: without the bound (an empty manifest.lyrics) the parts overlap more
  const parts = splitByScore(demo!.lyrics, demo!.sections, scores[0], ['fire-streak']);
  const overlap = (m: Manifest) => {
    const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: m, fps: 30, measure: STAND_IN_MEASURE }));
    return drawnFrames(0, demo!.audio.duration).filter(t => plans.filter(p => boxesAt(p, t).length).length > 1).length;
  };
  assert.ok(overlap({ ...demo!, lyrics: [] }) > overlap(demo!));
});

test('fire-streak: on the demo song, its numbers (screens, words a screen, letter size, burns, the busiest frame\'s filters, elements and copies)', { skip: !demo }, () => {
  for (const given of LOOKS) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
    const words = p.units.map(u => u.words.length).sort((a, b) => a - b);
    const whole = p.units.map(u => u.exit - u.whole).sort((a, b) => a - b);
    const sizes = p.units.map(u => u.size / 960).sort((a, b) => a - b);
    // the busiest frame: the most text elements drawn (each copy of each piece is one), with its one filter's area
    let busiest = { t: 0, elements: 0, copies: 0, area: 0 };
    for (const t of drawnFrames(0, demo!.audio.duration, 10))
      for (const pose of posesAt(p, t)) {
        const pieces = pose.unit.words.reduce((s, w) => s + w.pieces.length, 0);
        const f = flameAt(p, pose, t);
        const copies = f ? f.copies + 1 : copiesAt(p, pose, t).length + (smoulderAt(p, pose, t) ? 1 : 0);
        const burn = burnAt(p, pose, t);
        const elements = pieces * (copies + 1 + (burn ? 1 : 0)) + (burn ? 5 : 0);
        const r = pose.unit.reach;
        if (elements > busiest.elements) busiest = { t, elements, copies, area: f || copies ? r.w * r.h : 0 };
      }
    console.log(
      `# fire-streak demo ${JSON.stringify(given)}: ${p.units.length} screens (${p.units.filter(u => u.words.length === 1).length} of one word, median ${words[words.length >> 1]}, max ${words[words.length - 1]}); whole median ${whole[whole.length >> 1].toFixed(2)} s; size median ${sizes[sizes.length >> 1].toFixed(3)} of the region's width (least ${sizes[0].toFixed(3)}); ${p.units.filter(u => u.enter === 'burn').length} burn-ins, ${p.units.filter(u => u.leave === 'burn').length} burn-aways, ${p.units.filter(u => u.leave === 'fade').length} fade-outs, ${p.units.filter(u => u.leave === 'cut').length} cuts; busiest frame ${busiest.t.toFixed(1)} s: 1 filter at most, over ${Math.round(busiest.area / 1000)} k px², ${busiest.elements} text elements, ${busiest.copies} copies of the word`,
    );
  }
});
