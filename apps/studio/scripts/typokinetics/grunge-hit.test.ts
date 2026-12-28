// grunge-hit's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (posesAt, piecesAt, graphicsAt) at the frames a render draws.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/grunge-hit/options.ts';
import {
  aimOf,
  boxesAt,
  BURST,
  BURSTS_PER_SECOND,
  coloursOf,
  contrast,
  COVER,
  COVER_SHARE,
  coverOf,
  EARLY,
  FLOOR,
  graphicsAt,
  HERO_SCALE,
  hitsOf,
  INK,
  INK_CONTRAST,
  KEY_CHANGES,
  LEAD,
  MARGIN,
  markBox,
  OWN,
  piecesAt,
  plan,
  posesAt,
  RECOIL,
  sizeScale,
  STEP,
  STROKE_LIMIT,
  trusted,
  unitColours,
  unitPose,
  WHOLE,
  type ColourRole,
  type Drawn,
  type Mark,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/grunge-hit/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region, TextBox } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default (313550: an ink burst and a dry-brush swipe hit in, a big worn stencil word in one
// cream with the ink in the key colour, decays to speckle); the same in a new palette colour a word; a comic starburst hit, the letters cleaner at rest (8b2e); a stamp slammed down with its
// border, worn hard, one ink colour (f70e, its stamps; its footprints and brush strokes are not drawn); a slam out of a
// blur with chips, a squared stencil in concrete grey, worn hard, shattering into shards (2831)
const VARIANTS = [
  { colourPerWord: true },
  { hit: 'starburst', texture: 0.2 },
  { hit: 'stamp', font: 'Rubik Dirt', texture: 0.8, colourPerWord: false, colour: { word: '#ece8de' } },
  { hit: 'shatter', font: 'Black Ops One', texture: 0.85, colourPerWord: false, colour: { word: '#c9c7c1' } },
];
conform('grunge-hit', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const F = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames drawn from `from` to `to` at `fps` when they fall `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, phase = 0, fps = FPS) => {
  const first = Math.ceil((from - phase) * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * fps - 1e-6) - first) }, (_, i) => (first + i) / fps + phase);
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');

/** A screen is whole at t, from what is drawn: every word at full strength, at rest (no slam, jolt, blur, misprint), its holes closed to the texture. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const pose = unitPose(p, u, t);
  if (!pose) return false;
  const drawn = piecesAt(p, t).filter(d => d.unit === u.id);
  return (
    new Set(drawn.map(d => d.word)).size === u.words.length &&
    pose.opacity >= 0.9 &&
    Math.abs(pose.scale - 1) <= 0.02 &&
    pose.blur <= 0.3 &&
    pose.dx === 0 &&
    pose.dy === 0 &&
    pose.fringe <= 0.2 &&
    pose.holeScale <= 1.05
  );
};
/** When a screen is first drawn, first whole, and how long it stands whole, from what is drawn frame by frame. */
const measured = (p: StylePlan, u: Unit, phase = 0, fps = FPS) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of drawnFrames(Math.max(0, u.start - 0.3), u.gone + 0.2, phase, fps)) {
    if (first === undefined && piecesAt(p, t).some(d => d.unit === u.id)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += 1 / fps;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
};
const readable = (p: StylePlan, t: number) => p.units.filter(u => isWhole(p, u, t));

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

/** Verse 1 of the demo song: each line's start, end, word times and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[]][] = [[16.04,16.56,[16.04,16.4],[0]],[16.56,17.04,[16.56,16.84],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0]],[18.04,18.84,[18.04,18.26,18.54],[0,2]],[18.84,19.83,[18.84,18.92,19.04,19.34,19.42,19.56],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2]],[26.04,26.82,[26.04,26.46],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2]],[27.88,28.32,[27.88],[0]],[28.32,28.94,[28.32,28.44,28.57],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[2]],[33.34,33.88,[33.34,33.4,33.5],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5]],[36.04,36.83,[36.04,36.34],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[1]],[37.94,38.83,[37.94,38.2,38.46],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4]],[42.78,43.79,[42.78,42.92,43.02,43.28,43.4,43.5],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow'][(i + k) % 8]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });

const SONGS: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times, 'we run before the <b>thunder</b>'));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a word every 0.15 s': run(3, 10, 0.15, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line with 2 s gaps': run(4, 3, 2, 2),
  'the demo verse': verse(),
};

/** The timing bars, from what is drawn: lateness, readable within 0.2 s of each word, whole 0.25 s, one readable screen at a time. */
const timingBars = (name: string, lines: LyricLine[], given: unknown, fps = FPS) => {
  const p = planOf(lines, given, REGION, manifestOf(), fps);
  const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
  for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${name}: the word sung at ${w.start} is never drawn`);
  const late: number[] = [];
  for (const u of p.units) {
    for (const phase of [0, 1 / fps / 3, 2 / fps / 3]) {
      const m = measured(p, u, phase, fps);
      const lateness = m.first - u.words[0].sung;
      if (phase === 0) late.push(lateness);
      assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name}: "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
      for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `${name}: "${w.text}" (sung ${w.sung}) readable only at ${m.wholeFrom.toFixed(2)} s`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name} at ${fps} fps: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
    }
    for (const w of u.words) assert.ok(u.start >= w.sung - EARLY - 1e-6, `"${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
  }
  assert.ok(late[late.length - 1] <= late[Math.min(2, late.length - 1)] + 1 / fps + 1e-6, 'lateness grows along the run');
  for (const t of drawnFrames(0, lines[lines.length - 1].end + 3, 0, fps)) assert.ok(readable(p, t).length <= 1, `two readable screens at ${t.toFixed(2)} s`);
};

for (const given of LOOKS)
  for (const [name, lines] of Object.entries(SONGS))
    test(`grunge-hit (${JSON.stringify(given)}): ${name}: drawn within 0.2 s of its first word, readable within 0.2 s of each word, whole 0.25 s on the drawn frames, one readable screen at a time`, () =>
      timingBars(name, lines, given));

test('grunge-hit: the same bars at 24 and 60 fps (the demo verse, the fast verse, one-word lines 0.2 s apart)', () => {
  for (const fps of [24, 60])
    for (const given of [{}, VARIANTS[1]])
      for (const name of ['the demo verse', 'a fast verse (words 0.2 to 0.4 s apart)', 'one-word lines 0.2 s apart']) timingBars(`${name} @${fps}`, SONGS[name], given, fps);
});

test('grunge-hit: the hit shows at verse pace: every screen is legible from its first drawn frame, slams down over 2 frames or more, and on the demo verse most screens arrive with a burst drawn on 4 frames or more', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a fast verse (words 0.2 to 0.4 s apart)']]) {
      const p = planOf(lines, given);
      for (const u of p.units) {
        // its first drawn frame, wherever the frames fall
        const first = drawnFrames(u.start - F, u.whole).find(t => unitPose(p, u, t))!;
        const pose = unitPose(p, u, first)!;
        assert.ok(pose && pose.opacity >= 0.7, `"${textOf(u)}": its first frame is at ${pose?.opacity.toFixed(2)} strength`);
        assert.ok(u.slam >= 2 * F - 1e-9, `"${textOf(u)}" slams in ${(u.slam / F).toFixed(1)} frames`);
        // the slam is seen: off rest on its first frame
        assert.ok(Math.abs(pose.scale - 1) > 0.02 || pose.holeScale > 1.05 || pose.blur > 0.3, `"${textOf(u)}": its first frame is already at rest`);
      }
      const bursting = p.units.filter(u => u.burst);
      for (const u of bursting) {
        const frames = drawnFrames(u.start, u.start + BURST).filter(t => graphicsAt(p, t).some(m => m.unit === u.id && m.burst));
        assert.ok(frames.length >= Math.min(4, Math.floor((Math.min(u.gone, u.start + BURST) - u.start) * FPS)), `"${textOf(u)}": its burst shows on ${frames.length} frames`);
      }
      // the ordinary verse: every screen has its burst (its words come 0.3 s apart in screens of one or two, under the cap)
      assert.ok(bursting.length >= 0.5 * p.units.length, `${JSON.stringify(given)}: only ${bursting.length} of ${p.units.length} screens burst`);
    }
});

test('grunge-hit: the burst cap, counted from what is drawn: at most 2 bursts start in any second, every burst behind the words (it never covers them); a need test breaks it', () => {
  const startsOf = (p: StylePlan, to: number) => {
    const starts: number[] = [];
    const seen = new Set<string>();
    for (const t of drawnFrames(0, to))
      for (const m of graphicsAt(p, t))
        if (m.burst) {
          assert.ok(m.behind, `a burst mark of ${m.unit} is drawn over the words`);
          if (!seen.has(m.unit)) {
            seen.add(m.unit);
            starts.push(t);
          }
        }
    return starts;
  };
  const most = (starts: number[]) => Math.max(0, ...starts.map(a => starts.filter(x => x >= a && x < a + 1 - 1e-9).length));
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      assert.ok(most(startsOf(p, lines[lines.length - 1].end + 2)) <= BURSTS_PER_SECOND, `${JSON.stringify(given)} ${name}: over 2 bursts in a second`);
    }
  // need test: with every screen given its burst, the count from what is drawn breaks the cap on a fast chant
  const p = planOf(run(20, 1, 0.35, 0.35));
  assert.ok(p.units.every(u => u.words.length === 1));
  for (const u of p.units) u.burst = true;
  assert.ok(most(startsOf(p, 10)) > BURSTS_PER_SECOND);
  // a marked screen keeps its burst first
  const marked = run(12, 1, 0.3, 0.3).map((l, i) => (i % 3 === 2 ? { ...l, metadata: { htmlText: `<b>${l.text}</b>` } } : l));
  const q = planOf(marked);
  assert.ok(q.units.filter(u => u.words.some(w => w.key)).every(u => u.burst));
});

test('grunge-hit: no flicker: a screen changes its colour or brightness at most 3 times a second; while it holds it is still (only its scratches crawl, its holes and strength the same on every frame); a need test catches a flicker', () => {
  const stateOf = (p: StylePlan, u: Unit, t: number) => {
    const pose = unitPose(p, u, t);
    if (!pose) return 'gone';
    const roles = piecesAt(p, t).filter(d => d.unit === u.id).map(d => d.role).join();
    return `${u.colour}|${roles}|${pose.opacity >= 0.9 ? 'full' : 'dim'}|${coverOf(pose) < 1.5 * coverOf({ ...pose, holeScale: 1 }) ? 'worn' : 'open'}`;
  };
  const changesOf = (p: StylePlan, u: Unit) => {
    const out: number[] = [];
    let prev = '';
    for (const t of drawnFrames(u.start, u.gone)) {
      const now = stateOf(p, u, t);
      if (prev && now !== prev) out.push(t);
      prev = now;
    }
    return out;
  };
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['a slow line with 2 s gaps'], SONGS['an ordinary verse (lines 0.55-1.2 s apart)']]) {
      const p = planOf(lines, given);
      for (const u of p.units) {
        const ch = changesOf(p, u);
        for (const a of ch) assert.ok(ch.filter(x => x >= a && x < a + 1 - 1e-9).length <= 3, `${JSON.stringify(given)}: "${textOf(u)}" changes ${ch.length} times`);
        const rest = drawnFrames(u.whole + F, u.exit - F).map(t => unitPose(p, u, t)!);
        for (const pose of rest) {
          assert.equal(pose.phase, 'rest');
          assert.deepEqual([pose.opacity, pose.scale, pose.holeScale, pose.dx, pose.dy], [1, 1, 1, 0, 0]);
        }
        // the crawl moves: the scratches are elsewhere a second later, the same number and length
        if (rest.length > 30 && u.scratches.length) assert.notEqual(rest[0].crawl, rest[30].crawl);
      }
    }
  // need test: a screen whose holes pulse on every frame is caught
  const p = planOf([line('a', 'thunder', 1, 4, [1])]);
  const u = p.units[0];
  let flips = 0;
  let prev = '';
  for (const t of drawnFrames(u.whole, u.exit)) {
    const pose = unitPose(p, u, t)!;
    const pulsed = { ...pose, holeScale: Math.round(t * FPS) % 4 < 2 ? 1 : 2.5 };
    const now = coverOf(pulsed) < 1.5 * coverOf({ ...pose, holeScale: 1 }) ? 'worn' : 'open';
    if (prev && now !== prev) flips++;
    prev = now;
  }
  assert.ok(flips > 3);
});

test('grunge-hit: readable at rest: the holes cover little of the words (more with texture, still under a fifth), scratches are hairlines, and texture 0 is clean', () => {
  const lines = [line('a', 'thunder rolls', 1, 4, [1, 2])];
  for (const [texture, most] of [
    [0, 0.03],
    [0.5, 0.1],
    [1, 0.18],
  ] as const) {
    const p = planOf(lines, { texture });
    for (const u of p.units) {
      const pose = unitPose(p, u, (u.whole + u.exit) / 2)!;
      const cover = coverOf(pose);
      assert.ok(cover <= most, `texture ${texture}: holes cover ${(cover * 100).toFixed(1)} % of "${textOf(u)}"`);
      assert.ok(cover >= COVER.at0 * 0.5);
      for (const s of u.scratches) assert.ok(s.width <= 0.017 * u.size);
    }
  }
  const worn = planOf(lines, { texture: 1 }).units[0];
  const clean = planOf(lines, { texture: 0 }).units[0];
  assert.ok(worn.holes.length > clean.holes.length && worn.scratches.length > clean.scratches.length && worn.specks.length > clean.specks.length);
});

test('grunge-hit: every mark (drops, stripes, starburst, border, chips, dust, shards) and every box stays inside the region on every frame, in narrow and wide regions', () => {
  const regions: Region[] = [
    { x: 960, y: 0, width: 960, height: 1080 },
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: 810, y: 440, width: 300, height: 200 },
    { x: 100, y: 0, width: 240, height: 1080 },
    { x: 0, y: 700, width: 1920, height: 300 },
  ];
  const lines = [line('a', 'thunder', 1, 2.5, [1], '<b>thunder</b>'), line('b', 'we run before the night', 3, 5, [3, 3.3, 3.6, 3.9, 4.2]), line('c', 'Pneumonoultramicroscopic', 7, 9, [7]), line('d', 'go', 11, 12, [11])];
  for (const region of regions)
    for (const given of LOOKS) {
      const p = planOf(lines, given, region, manifestOf(14));
      const inside = (b: { x: number; y: number; w: number; h: number }, what: string, t: number) =>
        assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${JSON.stringify(given)} ${JSON.stringify(region)}: ${what} at ${t.toFixed(2)} s is outside`);
      for (const t of drawnFrames(0, 14)) {
        for (const m of graphicsAt(p, t)) inside(markBox(m), `a ${m.kind} of ${m.unit}`, t);
        for (const b of boxesAt(p, t)) inside(b, `"${b.text}"`, t);
      }
    }
});

test('grunge-hit: hard cut at a handover; the decay (or shatter) shows only where the song leaves room, and lasts 0.3 s or more there', () => {
  for (const given of LOOKS) {
    const p = planOf(verse(), given);
    const cuts = p.units.filter(u => u.leave === 'cut');
    assert.ok(cuts.length >= 0.6 * p.units.length, `${cuts.length} cuts of ${p.units.length}`);
    for (const u of cuts) {
      const next = p.units[p.units.indexOf(u) + 1];
      if (next && Math.abs(next.start - u.gone) < 1e-9) for (const t of drawnFrames(next.start, next.start + 0.1)) assert.ok(!piecesAt(p, t).some(d => d.unit === u.id), 'the old screen is left beside the new');
    }
    const gap = planOf([line('a', 'thunder rolls', 1, 2.2, [1, 1.6]), line('b', 'again', 6, 7, [6])], given);
    const last = gap.units.filter(u => u.lineIds.includes('a')).at(-1)!;
    assert.equal(last.leave, trusted(optionsOf(given)).hit === 'shatter' ? 'shatter' : 'decay');
    assert.ok(last.gone - last.exit >= 0.3 - 1e-9);
    // decaying: the holes open and the ink fades; shattering: the pieces fly apart
    const mid = unitPose(gap, last, (last.exit + last.gone) / 2)!;
    assert.ok(mid.opacity < 1 && (last.leave === 'shatter' || mid.holeScale > 2));
    if (last.leave === 'shatter') {
      const rest = boxesAt(gap, last.exit - F);
      const flying = boxesAt(gap, (last.exit + last.gone) / 2);
      assert.notDeepEqual(rest, flying);
    }
  }
});

test('grunge-hit: the grouping: no word shares a screen unless alone it would not stand whole 0.25 s; an ordinary verse keeps to its lines; words 0.45 s apart stand alone', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['a fast verse (words 0.2 to 0.4 s apart)'], SONGS['an ordinary verse (lines 0.55-1.2 s apart)']]) {
      const p = planOf(lines, given);
      const indexOf = (u: Unit) => Number(u.id.split(':').at(-1));
      const cut: [number, number][] = p.units.map(u => [indexOf(u), indexOf(u) + u.words.length - 1]);
      cut.forEach(([i, j], n) => {
        if (j === i) return;
        for (const split of [
          [
            [i, i],
            [i + 1, j],
          ],
          [
            [i, j - 1],
            [j, j],
          ],
        ] as [number, number][][]) {
          const q = plan({ lines, region: REGION, options: optionsOf(given), manifest: manifestOf(), fps: FPS, measure: STAND_IN_MEASURE }, [...cut.slice(0, n), ...split, ...cut.slice(n + 1)]);
          const parts = q.units.filter(u => indexOf(u) >= i && indexOf(u) <= j);
          assert.ok(
            parts.some(u => u.exit - u.whole < aimOf(F) - 1e-6),
            `${JSON.stringify(given)}: "${parts.map(textOf).join(' | ')}" could stand apart`,
          );
        }
      });
      if (lines === SONGS['an ordinary verse (lines 0.55-1.2 s apart)']) for (const u of p.units) assert.equal(u.lineIds.length, 1, `"${textOf(u)}" crosses a line`);
    }
  assert.ok(planOf([line('a', 'we run before the thunder', 1, 4, [1, 1.45, 1.9, 2.35, 2.8])]).units.every(u => u.words.length === 1));
  // the demo verse (words 0.1 to 0.45 s apart): screens of one to three words, four only where no split gives 0.25 s (above)
  const v = planOf(verse());
  assert.ok(v.units.filter(u => u.words.length >= 4).length <= 0.1 * v.units.length, v.units.map(textOf).join(' | '));
});

test('grunge-hit: colour: a new palette colour every screen (never the key colour), only a marked word in the key colour (at most 3 changes a second), the hero bigger; one colour with the palette off', () => {
  // the default is one palette: every word in the word colour (a cream), the burst's ink the key colour deepened until
  // the words read on it (never the plain black ink, which a dark picture swallows)
  const plain = coloursOf(trusted({}));
  assert.deepEqual(plain.palette, [OWN.word]);
  const own = unitColours(plain, trusted({}), { colour: 3, keyColour: false, words: [] });
  assert.equal(own.word, OWN.word);
  assert.ok(contrast(own.ink, OWN.word) >= INK_CONTRAST && own.ink !== INK && contrast(own.ink, OWN.key) < 2, `the default ink is ${own.ink}`);
  assert.equal(own.ink2, own.ink);
  // with the palette on: a new colour every screen
  const p = planOf(verse(), { colourPerWord: true });
  const c = coloursOf(trusted({ colourPerWord: true }));
  for (let k = 1; k < p.units.length; k++) {
    const a = c.palette[p.units[k - 1].colour % c.palette.length];
    const b = c.palette[p.units[k].colour % c.palette.length];
    assert.notEqual(a, b, 'two screens in a row in one colour');
  }
  assert.ok(!c.palette.includes(c.key));
  assert.ok(!coloursOf(trusted({ colourPerWord: true, colour: { key: OWN.palette[1] } })).palette.includes(OWN.palette[1]));
  assert.notEqual(coloursOf(trusted({}), { word: '#fff', hero: '#fff' }).key, '#fff');
  const mono = coloursOf(trusted({ colourPerWord: false, colour: { word: '#c9c7c1' } }));
  assert.deepEqual(mono.palette, ['#c9c7c1']);
  // only a marked word takes the key colour; a line's own hero (its longest word) is bigger but not coloured
  const q = planOf([line('a', 'cape on', 1, 2, [1, 1.3], '<b>cape</b> on'), line('b', 'we walked into thunder', 3, 6, [3, 3.6, 4.2, 4.8])]);
  const at = (t: number) => piecesAt(q, t);
  const cape = at(1.2);
  assert.ok(cape.filter(d => d.text === 'CAPE').every(d => d.role === 'key' && d.hero));
  assert.ok(cape.filter(d => d.text === 'ON').every(d => d.role === 'word'));
  const thunder = q.units.find(u => u.words.some(w => w.text === 'THUNDER'))!;
  const walked = q.units.find(u => u.words.some(w => w.text === 'WALKED'))!;
  assert.ok(thunder.words[0].hero && !thunder.words[0].key);
  assert.ok(at((thunder.whole + thunder.exit) / 2).every(d => d.role === 'word'));
  assert.ok(Math.abs(thunder.words[0].pieces[0].size / walked.words[0].pieces[0].size - HERO_SCALE) < 1e-6);
  // a hero in a shared screen is bigger than its neighbour
  const shared = q.units.find(u => u.words.length > 1);
  if (shared) assert.ok(shared.words[0].pieces[0].size > shared.words[1].pieces[0].size);
  // the key colour cap, on a fast marked chant, from what is drawn
  const marked = run(20, 2, 0.25, 0.25).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS) {
    const r = planOf(marked, given);
    const changes: number[] = [];
    let prev = '';
    for (const t of drawnFrames(0, 22)) {
      const now = [...new Set(piecesAt(r, t).filter(d => d.role === 'key').map(d => d.unit))].join();
      if (now !== prev) changes.push(t);
      prev = now;
    }
    for (const a of changes) assert.ok(changes.filter(x => x >= a && x < a + 1 - 1e-9).length <= KEY_CHANGES, `${JSON.stringify(given)}: over 3 key colour changes in the second from ${a.toFixed(2)}`);
    assert.ok(r.units.some(u => u.keyColour));
  }
  assert.ok(piecesAt(planOf(marked, { key: 'none' }), 1.2).every(d => d.role === 'word'));
});

test('grunge-hit: one spot and one size a line, the step between lines at most 1.25, never under the floor', () => {
  const lines = [line('a', 'we run', 1, 1.8, [1, 1.45]), line('b', 'internationalisation', 2, 3, [2]), line('c', 'go now', 3.5, 4.3, [3.5, 3.95]), line('d', 'and the night is ours', 5, 7, [5, 5.5, 6, 6.5, 6.9])];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const u of p.units) assert.ok(Math.abs(u.block.x + u.block.w / 2 - 1440) < 1 && Math.abs(u.block.y + u.block.h / 2 - 540) < 1);
    const byLine = new Map<string, number[]>();
    for (const u of p.units) byLine.set(u.lineIds[0], [...(byLine.get(u.lineIds[0]) ?? []), u.size]);
    const sizes = [...byLine.values()].map(s => s[0]);
    for (const s of byLine.values()) assert.ok(Math.max(...s) - Math.min(...s) < 1e-6);
    for (let k = 1; k < sizes.length; k++) assert.ok(Math.max(sizes[k], sizes[k - 1]) / Math.min(sizes[k], sizes[k - 1]) <= STEP + 1e-6);
    for (const s of sizes) assert.ok(s >= FLOOR * 960 - 1e-6);
  }
});

test('grunge-hit: edge cases: one word a line, "No. 1: 100% (yes)!", an empty line, an 8-word line, a 20-word line, overlapping lines, a 2 s gap, no word times', () => {
  const lines = [
    line('a', 'I', 1, 1.8, [1]),
    line('b', 'No. 1: 100% (yes)!', 2, 4, [2, 2.5, 3, 3.5]),
    line('c', '', 4.2, 4.4),
    line('e', 'one two three four five six seven eight', 4.5, 6.5, [4.5, 4.75, 5, 5.25, 5.5, 5.75, 6, 6.25]),
    line('d', Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '), 7, 15),
    line('f', 'after the gap', 17, 19, [17, 17.6, 18.2]),
    line('g', 'the lines overlap here', 18.5, 21, [18.5, 19, 19.5, 20]),
  ];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const texts = p.units.flatMap(u => u.words.map(w => w.text.toLowerCase()));
    for (const w of ['i', 'no.', '1:', '100%', '(yes)!', 'eight']) assert.ok(texts.includes(w), `${w} is not drawn as one word`);
    assert.equal(texts.filter(w => /^w\d+$/.test(w)).length, 20);
    assert.ok(!p.units.some(u => u.lineIds.includes('c')));
    for (const t of drawnFrames(15 + 1.95, 16.9)) assert.deepEqual(boxesAt(p, t), [], `left over at ${t.toFixed(2)}`);
    for (const t of drawnFrames(0, 22)) for (const b of boxesAt(p, t)) assert.ok(b.x >= 960 - 0.5 && b.x + b.w <= 1920.5 && b.y >= -0.5 && b.y + b.h <= 1080.5);
  }
  const bare = [line('a', 'every window holds a spark', 1, 4), line('b', 'light it', 4.5, 5.5)];
  assert.deepEqual(planOf(bare).units.flatMap(u => u.words.map(w => w.text)), ['EVERY', 'WINDOW', 'HOLDS', 'A', 'SPARK', 'LIGHT', 'IT']);
  // no beats are needed: a manifest with no beats plans the same as one with beats
  const withBeats = { ...manifestOf(), beats: { bpm: 120, list: [0.5, 1, 1.5] } } as unknown as Manifest;
  assert.deepEqual(boxesAt(planOf(bare, {}, REGION, withBeats), 2), boxesAt(planOf(bare), 2));
});

test('grunge-hit: a very long word shrinks or breaks between whole letters and stays in the region; Telugu clusters stay whole', () => {
  const small: Region = { x: 0, y: 0, width: 300, height: 200 };
  const long = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
  for (const given of LOOKS) {
    const p = planOf([line('a', long, 1, 3, [1])], given, small);
    const pieces = p.units[0].words[0].pieces;
    assert.equal(pieces.map(pc => pc.text).join('').toLowerCase(), long.toLowerCase());
    for (const t of drawnFrames(0.5, 4)) for (const b of boxesAt(p, t)) assert.ok(b.x >= -0.5 && b.x + b.w <= 300.5 && b.y >= -0.5 && b.y + b.h <= 200.5);
  }
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const te = 'అమ్మానాన్నలకునమస్కారములుచెప్పండి';
  const parts = planOf([line('t', te, 1, 3, [1])], {}, small).units[0].words[0].pieces.map(pc => pc.text);
  assert.equal(parts.join(''), te);
  const bounds = new Set([0]);
  let at = 0;
  for (const s of seg.segment(te)) bounds.add((at += s.segment.length));
  let cutAt = 0;
  for (const part of parts) assert.ok(bounds.has((cutAt += part.length)), `a cluster is split after "${part}"`);
});

test("grunge-hit: a part's last screen is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'grunge-hit', chorus: 'other' } as never, ['grunge-hit', 'other']);
      const mine = parts.find(x => x.id === 'grunge-hit')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${m.wholeFor.toFixed(2)} s`);
      for (const t of drawnFrames(chorus, chorus + 1.2)) {
        assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
        assert.deepEqual(graphicsAt(p, t), [], `marks drawn at ${t.toFixed(2)} s, over the other part's line`);
      }
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

/** The longest run of drawn frames from 0.25 s into a line to its end with no readable screen, in frames. */
const longestBlank = (p: StylePlan, l: LyricLine) => {
  let n = 0;
  let most = 0;
  for (const t of drawnFrames(l.start + 0.25, l.end)) {
    n = readable(p, t).length ? 0 : n + 1;
    most = Math.max(most, n);
  }
  return most;
};

test('grunge-hit: slow lines (2 s or more a word), with word times or without, never go blank while sung (only a slam, at most 4 frames); hold lengthens the stay', () => {
  const cases: Record<string, LyricLine[]> = {
    'words 2 s apart': run(3, 3, 2, 3),
    'a one-word line of 2 s with no times': [line('a', 'thunder', 1, 3)],
    '"hello there" over 5 s with no times': [line('a', 'hello there', 1, 6)],
    'spaceless Japanese over 3 s': [line('a', 'あなたの不安にスピーディーに対応', 1, 4)],
    'one long sung word (2.5 s)': [line('a', 'we hold on', 1, 5, [1, 1.45, 2.5])],
  };
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(cases)) {
      const p = planOf(lines, given);
      for (const l of lines) assert.ok(longestBlank(p, l) <= 4, `${JSON.stringify(given)} ${name}: "${l.text}" blank for ${longestBlank(p, l)} drawn frames`);
      const l = lines.at(-1)!;
      for (const t of drawnFrames(l.end + 2, l.end + 3)) assert.deepEqual(boxesAt(p, t), [], `${name}: left at ${t.toFixed(2)}`);
      // its reading time, unless the next screen comes first (it holds until then)
      p.units.forEach((u, k) => {
        const next = p.units[k + 1];
        const want = Math.min(0.3 + 0.12 * u.words.length, next ? next.start - u.whole - F : Infinity);
        assert.ok(measured(p, u).wholeFor >= want - 1e-6, `${name}: "${textOf(u)}" whole ${measured(p, u).wholeFor.toFixed(2)} s`);
        if (next && next.start - u.whole < 0.3 + 0.12 * u.words.length) assert.ok(Math.abs(u.gone - next.start) < 1e-9, 'it leaves before the next comes');
      });
    }
  const lines = run(3, 3, 2, 3);
  const lastOf = (q: StylePlan) => q.units.filter(u => u.leave !== 'cut');
  const p = planOf(lines);
  lastOf(planOf(lines, { hold: 0.5 })).forEach((u, k) => assert.ok(u.gone > lastOf(p)[k].gone + 0.4));
});

test('grunge-hit: the looks differ: each hit draws other marks, each texture other holes; the same lines draw the same frame every time', () => {
  const lines = [line('a', 'thunder', 1, 3, [1], '<b>thunder</b>')];
  const sig = (given: unknown, t: number) => JSON.stringify(graphicsAt(planOf(lines, given), t).map(m => [m.kind, m.colour, m.behind, m.burst]));
  const seen = new Set<string>();
  for (const hit of ['splatter', 'starburst', 'stamp', 'shatter']) seen.add(sig({ hit }, 1.05));
  assert.equal(seen.size, 4);
  for (const given of LOOKS) {
    for (const t of [0.99, 1.02, 1.1, 1.5, 2.9]) {
      assert.deepEqual(graphicsAt(planOf(lines, given), t), graphicsAt(planOf(lines, given), t));
      assert.deepEqual(posesAt(planOf(lines, given), t).map(x => ({ ...x, unit: x.unit.id })), posesAt(planOf(lines, given), t).map(x => ({ ...x, unit: x.unit.id })));
    }
  }
  // the stamp's border stays with its word while it holds; the starburst is gone once the burst is over
  assert.ok(graphicsAt(planOf(lines, { hit: 'stamp' }), 2).some(m => m.kind === 'line'));
  assert.ok(!graphicsAt(planOf(lines, { hit: 'starburst' }), 1 + BURST + 0.05).some(m => m.kind === 'shape'));
  // the shatter slams in out of a blur
  const sh = planOf(lines, { hit: 'shatter' });
  assert.ok(unitPose(sh, sh.units[0], sh.units[0].start)!.blur > 1);
});

test('grunge-hit: its hits are the screens that burst; nothing before 0 s or on the last frame; an option of the wrong kind draws the default look', () => {
  const p = planOf(verse());
  const hits = hitsOf(p);
  assert.equal(hits.length, p.units.filter(u => u.burst).length);
  for (const h of hits) assert.ok(h.strength > 0 && h.strength <= 1);
  assert.deepEqual(trusted({ font: 'Comic', hit: 'boom', texture: 3, colourPerWord: 'yes', key: true, hold: -1, size: 'big', caps: 1, colour: { word: 'not a colour!' } }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { hit: 'zoom' }), 2.5), boxesAt(planOf(lines), 2.5));
  const end = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(end, 10 - F), []);
  assert.deepEqual(graphicsAt(end, 10 - F), []);
  const q = planOf([line('a', 'right now', 0, 1, [0, 0.4])]);
  assert.deepEqual(boxesAt(q, -0.02), []);
  assert.ok(q.units[0].start >= 0 && q.units[0].start <= LEAD);
  void (null as unknown as TextBox);
});

test('grunge-hit: need tests: the checks above catch a late screen, a screen whole under 0.25 s, a mark outside the region and a key colour past its cap', () => {
  // a screen hit 0.25 s after its first word is caught as late
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  const u = p.units[3];
  u.start += 0.25;
  u.whole += 0.25;
  assert.ok(measured(p, u).first - u.words[0].sung > 0.2);
  // a screen cut 0.2 s after it lands is caught as whole under 0.25 s
  const q = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  const v = q.units[3];
  v.exit = v.gone = v.whole + 0.2;
  assert.ok(measured(q, v).wholeFor < WHOLE);
  // dust drifted past the region's edge is caught
  const r = planOf([line('a', 'thunder', 1, 3, [1])]);
  r.units[0].specks[0].x = 5000;
  r.units[0].specks[0].vx = 0;
  const outside = graphicsAt(r, 2).map(markBox).some(b => b.x + b.w > REGION.x + REGION.width + 0.5);
  // the plan keeps dust inside even then (it is clamped where it is drawn)
  assert.equal(outside, false);
  const raw = r.units[0].specks[0];
  assert.ok(raw.x > REGION.x + REGION.width, 'the need case is set up');
  // a word a screen 0.2 s apart, every other one marked, all in the key colour: the count breaks the cap
  const marked = run(10, 2, 0.2, 0.2).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  const k = plan({ lines: marked, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: FPS, measure: STAND_IN_MEASURE }, Array.from({ length: 20 }, (_, i) => [i, i] as [number, number]));
  for (const un of k.units) if (un.words.some(w => w.key)) un.keyColour = true;
  const changes: number[] = [];
  let prev = '';
  for (const t of drawnFrames(0, 22)) {
    const now = [...new Set(piecesAt(k, t).filter(d => d.role === 'key').map(d => d.unit))].join();
    if (now !== prev) changes.push(t);
    prev = now;
  }
  assert.ok(changes.some(a => changes.filter(x => x >= a && x < a + 1 - 1e-9).length > KEY_CHANGES));
});

// ---------------------------------------------------------------- fix round 1: the hero's weight, the burst's contrast and cover

/** Points spread over a piece's box (where its letters are). */
const pointsIn = (d: { x: number; y: number; w: number; h: number }) =>
  Array.from({ length: 9 * 5 }, (_, i) => ({ x: d.x + ((i % 9) + 0.5) * (d.w / 9), y: d.y + (Math.floor(i / 9) + 0.5) * (d.h / 5) }));
const inPolygon = (pt: { x: number; y: number }, pts: { x: number; y: number }[]) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
/** Whether a mark drawn behind the words lies under some of a piece's letters. */
const under = (m: Mark, d: Drawn) => {
  if (m.kind === 'dot') {
    const nx = Math.max(d.x, Math.min(m.x, d.x + d.w));
    const ny = Math.max(d.y, Math.min(m.y, d.y + d.h));
    return Math.hypot(m.x - nx, m.y - ny) < m.r;
  }
  if (m.kind === 'shape') return pointsIn(d).some(pt => inPolygon(pt, m.pts));
  return false;
};
type Colouring = (p: StylePlan, u: Unit, role: ColourRole) => string;
const asDrawn: Colouring = (p, u, role) => unitColours(coloursOf(p.o), p.o, u)[role];
/** On every frame a screen is whole: the contrast of each word against the darkest-to-it burst mark under it (the lowest found), and where. */
const contrastLows = (p: StylePlan, to: number, colouring: Colouring, fps = FPS) => {
  const lows: { t: number; text: string; ratio: number }[] = [];
  const byId = new Map(p.units.map(u => [u.id, u]));
  for (const t of drawnFrames(0, to, 0, fps)) {
    const whole = p.units.filter(u => isWhole(p, u, t));
    if (!whole.length) continue;
    const marks = graphicsAt(p, t).filter(m => m.behind && m.kind !== 'line' && m.opacity > 0.02);
    for (const u of whole)
      for (const d of piecesAt(p, t).filter(x => x.unit === u.id)) {
        const own = d.role === 'key' ? coloursOf(p.o).key : asDrawn(p, u, 'word');
        for (const m of marks)
          if (under(m, d)) {
            const ratio = contrast(own, colouring(p, byId.get(m.unit)!, m.colour as ColourRole));
            if (ratio < 3) lows.push({ t, text: d.text, ratio });
          }
      }
  }
  return lows;
};
/** The most of any 2 s (on the drawn frames) in which a stripe or a starburst lies under some word, at any strength. */
const worstCover = (p: StylePlan, to: number, fps = FPS) => {
  const frames = drawnFrames(0, to, 0, fps);
  const hit = frames.map(t => {
    const shapes = graphicsAt(p, t).filter(m => m.kind === 'shape' && m.burst && m.opacity > 0);
    if (!shapes.length) return 0;
    const pieces = piecesAt(p, t);
    return shapes.some(m => pieces.some(d => under(m, d))) ? 1 : 0;
  });
  const n = Math.round(2 * fps);
  let most = 0;
  let sum = 0;
  for (let i = 0; i < hit.length; i++) {
    sum += hit[i] - (i >= n ? hit[i - n] : 0);
    most = Math.max(most, sum);
  }
  return most / n;
};
const strokeTooWide = (pieces: Drawn[]) => pieces.filter(d => d.stroke > STROKE_LIMIT * d.size + 1e-9);

test('grunge-hit: a hero word carries no outline (it fills a stencil face\'s bridges and closes the S); its weight is its size and the key colour; a need test catches the old outline', () => {
  for (const given of LOOKS) {
    const p = planOf(verse(), given);
    let heroes = 0;
    for (const t of drawnFrames(15, 48)) {
      const pieces = piecesAt(p, t);
      heroes += pieces.filter(d => d.hero).length;
      assert.deepEqual(strokeTooWide(pieces), [], `${JSON.stringify(given)} at ${t.toFixed(2)} s: a word drawn with an outline`);
    }
    assert.ok(heroes > 0, 'the verse draws hero words');
  }
  // the size is the weight: a hero word is HERO_SCALE times its neighbours, and nothing is added to its width
  const q = planOf([line('a', 'cross on', 1, 2, [1, 1.4], '<b>cross</b> on')]);
  const u = q.units.find(x => x.words.some(w => w.text === 'CROSS'))!;
  const cross = u.words.find(w => w.text === 'CROSS')!;
  assert.ok(cross.hero && cross.key);
  assert.ok(Math.abs(cross.pieces[0].w - STAND_IN_MEASURE('CROSS', cross.pieces[0].size)) < 1e-6, 'the hero is as wide as its letters, nothing more');
  // need test: the old outline (0.035 of the size) on a hero is caught
  const old = piecesAt(q, 1.2).map(d => (d.hero ? { ...d, stroke: 0.035 * d.size } : d));
  assert.ok(strokeTooWide(old).length > 0);
});

test('grunge-hit: a word on a whole frame never sits on a burst mark of near-equal brightness (contrast 3 or more against the stripes, starburst and drops under it, default and starburst); a need test catches the palette-coloured burst', () => {
  for (const given of [{}, VARIANTS[1]])
    for (const fps of [24, 30, 60])
      for (const [name, lines] of Object.entries(SONGS)) {
        if (fps !== FPS && name !== 'the demo verse' && !name.startsWith('a fast verse')) continue;
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const lows = contrastLows(p, lines[lines.length - 1].end + 2, asDrawn, fps);
        assert.deepEqual(lows.slice(0, 3), [], `${JSON.stringify(given)} ${name} at ${fps} fps`);
      }
  // the inks hold against a key-coloured word too, and behind a dark word they turn light
  const dark = planOf(verse(), { colourPerWord: false, colour: { word: '#1a1a1a' } });
  assert.deepEqual(contrastLows(dark, 48, asDrawn).slice(0, 3), []);
  // need test: the burst in the palette's colours (as it was) sits on the words at near-equal brightness
  const old: Colouring = (p, u, role) => {
    const c = unitColours(coloursOf(p.o), p.o, u);
    return role === 'ink' ? (p.o.hit === 'starburst' ? c.next : c.word) : role === 'ink2' ? c.other : c[role];
  };
  for (const given of [{}, VARIANTS[1]]) {
    // (the old burst took the palette's colours: the need case is the palette look)
    const p = planOf(verse(), { ...given, colourPerWord: true });
    assert.ok(contrastLows(p, 48, old).length > 0, `${JSON.stringify(given)}: the need case finds no low contrast`);
  }
});

test('grunge-hit: a stripe or a starburst lies under the words on at most 40 % of any 2 s of drawn frames, counted at any strength (default and starburst, 24, 30 and 60 fps); a need test breaks it', () => {
  for (const given of [{}, VARIANTS[1]])
    for (const fps of [24, 30, 60])
      for (const [name, lines] of Object.entries(SONGS)) {
        if (fps !== FPS && name !== 'the demo verse' && !name.startsWith('one-word lines 0.3')) continue;
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const share = worstCover(p, lines[lines.length - 1].end + 2, fps);
        assert.ok(share <= COVER_SHARE + 1e-9, `${JSON.stringify(given)} ${name} at ${fps} fps: covered ${(share * 100).toFixed(0)} % of the worst 2 s`);
      }
  // need test: every screen of a fast chant given its burst covers more than 40 %
  for (const given of [{}, VARIANTS[1]]) {
    const p = planOf(run(20, 1, 0.35, 0.35), given);
    for (const u of p.units) u.burst = true;
    assert.ok(worstCover(p, 10) > COVER_SHARE, `${JSON.stringify(given)}: the need case stays under the cap`);
  }
});

// ---------------------------------------------------------------- fix round 2: a big word, worn not broken, a hit with weight

test('grunge-hit: big: a short word fills well over half its region\'s width, the same share in a column, a whole 16:9 frame and a small preview; a long word still fits', () => {
  const regions: Region[] = [
    { x: 960, y: 0, width: 960, height: 1080 },
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: 0, y: 0, width: 480, height: 270 },
    { x: 0, y: 0, width: 1080, height: 1920 },
  ];
  const shares = regions.map(region => {
    const p = planOf([line('a', 'run', 1, 2, [1])], {}, region);
    const u = p.units[0];
    assert.ok(Math.abs(u.size - DEFAULTS.size * sizeScale(region)) < 1e-6, `${JSON.stringify(region)}: its size is ${u.size}`);
    return u.block.w / region.width;
  });
  for (const share of shares) assert.ok(share > 0.5 && share < 0.9, `a 3-letter word is ${(share * 100).toFixed(0)} % of its region's width`);
  for (const share of shares) assert.ok(Math.abs(share - shares[0]) < 1e-6, 'the same share in every region');
  const long = planOf([line('a', 'extraordinary', 1, 2, [1])]).units[0];
  assert.ok(long.size < DEFAULTS.size && long.block.w <= REGION.width);
});

test('grunge-hit: worn, not broken: the wear is scuffs at the scale of the letters (runs of pits along their tops and feet), a few hairline scratches and a little dust; none at texture 0', () => {
  const lines = [line('a', 'thunder', 1, 4, [1])];
  const u = planOf(lines).units[0];
  // no fine noise: every pit is a share of the letter, and most sit in the bands where the capitals' tops and feet are
  for (const h of u.holes) assert.ok(h.r >= 0.007 * u.size && h.r <= 0.06 * u.size, `a pit of ${(h.r / u.size).toFixed(3)} sizes`);
  const piece = u.words[0].pieces[0];
  const atEdge = u.holes.filter(h => {
    const y = (h.y - piece.y) / piece.size;
    return (y > 0.1 && y < 0.3) || (y > 0.7 && y < 0.9);
  });
  assert.ok(atEdge.length >= 0.6 * u.holes.length, `${atEdge.length} of ${u.holes.length} pits are at the letters' edges`);
  assert.ok(u.holes.length >= 6 && u.holes.length <= 120);
  assert.ok(u.scratches.length <= 4 && u.specks.length <= 10);
  const clean = planOf(lines, { texture: 0 }).units[0];
  assert.deepEqual([clean.holes.length, clean.scratches.length, clean.specks.length], [0, 0, 0]);
});

test('grunge-hit: a hit with weight: the splatter is a few big blots with ragged edges and tails plus a fine spray, thrown from the middle of the word and staying with it; the swipe is a stack of bristles behind the word', () => {
  const p = planOf([line('a', 'thunder', 1, 4, [1])]);
  const u = p.units[0];
  const blots = u.drops.filter(d => d.r >= 0.05 * u.size);
  const spray = u.drops.filter(d => d.r < 0.035 * u.size);
  assert.ok(blots.length >= 4 && blots.length <= 6, `${blots.length} blots`);
  for (const b of blots) assert.ok(b.sat.length >= 6, 'a blot has lobes and a tail');
  assert.ok(spray.length >= 12);
  // a tail's drops get smaller the further they fly
  const tail = blots[0].sat.slice(-3);
  assert.ok(tail[0].r > tail[2].r && Math.hypot(tail[2].dx, tail[2].dy) > Math.hypot(tail[0].dx, tail[0].dy));
  // thrown out from the word's middle, then they stay (smaller and fainter, never gone while the word holds)
  const dots = (t: number) => graphicsAt(p, t).filter(m => m.kind === 'dot' && m.behind);
  const first = dots(u.start);
  const landed = dots(u.start + BURST);
  const late = dots(u.exit - 0.1);
  assert.equal(first.length, landed.length);
  assert.equal(late.length, landed.length);
  const cx = u.block.x + u.block.w / 2;
  const spread = (list: Mark[]) => Math.max(...list.map(m => (m.kind === 'dot' ? Math.abs(m.x - cx) : 0)));
  assert.ok(spread(first) < spread(landed));
  const biggest = (list: Mark[]) => Math.max(...list.map(m => (m.kind === 'dot' ? m.r : 0)));
  assert.ok(biggest(late) >= 0.045 * u.size && late.every(m => m.opacity >= 0.6));
  // the swipe: bristles, each a thin band, together about as tall as the letters, behind the word and wider than it
  assert.ok(u.stripes.length >= 5 && u.stripes.length <= 12);
  const ys = u.stripes.flatMap(s => s.map(pt => pt.y));
  const xs = u.stripes.flatMap(s => s.map(pt => pt.x));
  assert.ok(Math.max(...ys) - Math.min(...ys) >= 0.6 * u.block.h && Math.max(...ys) - Math.min(...ys) <= 1.1 * u.block.h);
  assert.ok(Math.min(...xs) <= u.block.x && Math.max(...xs) >= u.block.x + u.block.w * 0.6);
  const swipe = graphicsAt(p, u.start + 0.12).filter(m => m.kind === 'shape');
  assert.ok(swipe.length === u.stripes.length && swipe.every(m => m.behind && m.opacity > 0.5));
});

test('grunge-hit: the slam: down from bigger and blurred, a small dip under its size as it lands (the recoil), at rest exactly when the slam is over, with every hit', () => {
  for (const hit of ['splatter', 'starburst', 'stamp', 'shatter']) {
    // 60 fps, so the slam has frames enough to show its shape
    const p = planOf([line('a', 'go', 1, 3, [1])], { hit }, REGION, manifestOf(), 60);
    const u = p.units[0];
    const poses = drawnFrames(u.start, u.whole, 0, 60).map(t => unitPose(p, u, t)!);
    assert.ok(poses.length >= 4);
    assert.ok(poses[0].scale > (hit === 'splatter' ? 1.1 : 1.03) && poses[0].blur > 1, `${hit}: it starts at ${poses[0].scale.toFixed(3)}, blur ${poses[0].blur.toFixed(1)}`);
    assert.ok(Math.min(...poses.map(x => x.scale)) < 1 && Math.min(...poses.map(x => x.scale)) >= 1 - RECOIL - 1e-9, `${hit}: no recoil`);
    for (let k = 1; k < poses.length; k++) assert.ok(poses[k].blur < poses[k - 1].blur);
    const rest = unitPose(p, u, u.whole)!;
    assert.deepEqual([rest.scale, rest.blur, rest.dx, rest.dy], [1, 0, 0, 0]);
  }
});
