// peel-off's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (letterAt for every letter, frame by frame, at 24, 30 and 60 fps): when each letter lays down, lies flat, lifts and
// peels off, and how much of it a fold hides.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { areaOf, clipBox, cornerFold, hiddenShare, mirrorMatrix, pieces, reflect, sweepFold, type Box, type Fold, type Pt } from '../../src/typokinetics/peel-off/fold.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/peel-off/options.ts';
import { backFor, contrast, innerFor, KEY, keylineFor, RIM_DARK, rimFor, STICKER } from '../../src/typokinetics/peel-off/paint.ts';
import {
  boxesAt,
  EARLY,
  FLOOR,
  LATE,
  letterAt,
  liftProfile,
  liftTimes,
  LIFTS_PER_SECOND,
  NEIGHBOUR,
  PEAK,
  plan,
  settle,
  STAY,
  TILT_MAX,
  unitsAt,
  WHOLE,
  type StylePlan,
} from '../../src/typokinetics/peel-off/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: 7607ca394d2b (a word lying in perspective, its letters peeling up like stickers at a point that runs
// through it and laying down again) is the default. The other settings are the card's options, each a look of its own:
// no lift while a phrase holds, the block flat, the block at its largest tilt, half speed, and a brown paper back.
const VARIANTS = [{ peel: 'none' }, { tilt: 0 }, { tilt: TILT_MAX }, { speed: 0.5 }, { underside: 'kraft' }];
conform('peel-off', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const ALL_FPS = [24, 30, 60];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const REGIONS: Region[] = [{ x: 0, y: 0, width: 1920, height: 1080 }, REGION, { x: 810, y: 440, width: 300, height: 200 }];
const name = (g: unknown) => JSON.stringify(g);
const manifestOf = (duration = 220, lyrics: LyricLine[] = []) => ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times, or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], section?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(section && { metadata: { section } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['peel', 'stick', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${from}-${i}`, texts.join(' '), t, times[words - 1] + step, times));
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
  'a chant of two-word lines 2 s apart': run(12, 2, 0.62, 1.38),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a back-to-back line at 0.12 s a word': run(6, 5, 0.12, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.25, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

// ---------------------------------------------------------------------------------------------------------------
// What the frames show

type Sweep = {
  /** Per word (index in the plan's words): its first drawn frame, and the first frame every letter of it lies flat. */
  drawn: Map<number, number>;
  readable: Map<number, number>;
  /** Per phrase: its first and last drawn frames, and its longest stretch with every letter flat, s. */
  first: Map<number, number>;
  last: Map<number, number>;
  whole: Map<number, number>;
  /** Per phrase: the longest a lifted letter showed at least a quarter of its box folded over, s. */
  seen: Map<number, number>;
  /** Per phrase: the frames each of its letters showed laying down and peeling off (the least of its letters). */
  layFrames: Map<number, number>;
  peelFrames: Map<number, number>;
  /** Problems found on the frames. */
  problems: string[];
  /** Per phrase, the frames a lift started; per word, the first frame it showed a lift. */
  liftStarts: Map<number, number[]>;
  wordLift: Map<number, number>;
};

const sweep = (p: StylePlan, fps: number, to: number, from = 0): Sweep => {
  const s: Sweep = { drawn: new Map(), readable: new Map(), first: new Map(), last: new Map(), whole: new Map(), seen: new Map(), layFrames: new Map(), peelFrames: new Map(), problems: [], liftStarts: new Map(), wordLift: new Map() };
  const flatRun = new Map<number, number>();
  const seenRun = new Map<string, number>();
  const lays = new Map<string, number>();
  const peels = new Map<string, number>();
  const lifted = new Map<string, boolean>();
  for (let f = Math.round(from * fps); f <= Math.round(to * fps); f++) {
    const t = f / fps;
    const live = unitsAt(p, t);
    const drawing = live.filter(u => u.letters.some((_, m) => letterAt(p, u, m, t)));
    if (drawing.length > 1) s.problems.push(`${t.toFixed(3)} s: two phrases drawn at once (${drawing.map(u => u.id).join(', ')})`);
    for (const u of live) {
      const poses = u.letters.map((_, m) => letterAt(p, u, m, t));
      if (!poses.some(Boolean)) continue;
      if (!s.first.has(u.index)) s.first.set(u.index, t);
      s.last.set(u.index, t);
      const allFlat = poses.every(q => q?.kind === 'flat');
      flatRun.set(u.index, allFlat ? (flatRun.get(u.index) ?? 0) + 1 : 0);
      s.whole.set(u.index, Math.max(s.whole.get(u.index) ?? 0, (flatRun.get(u.index) ?? 0) / fps));
      // words: drawn, and readable once every letter lies flat (a lifted letter has been flat)
      for (let k = u.first; k <= u.last; k++) {
        const own = poses.filter((_, m) => u.letters[m].word === k - u.first);
        if (own.some(Boolean) && !s.drawn.has(k)) s.drawn.set(k, t);
        if (own.length && own.every(q => q && (q.kind === 'flat' || q.kind === 'lift')) && !s.readable.has(k)) s.readable.set(k, t);
      }
      let liftedNow = 0;
      poses.forEach((q, m) => {
        const key = `${u.index}/${m}`;
        const l = u.letters[m];
        if (q?.kind === 'lay') lays.set(key, (lays.get(key) ?? 0) + 1);
        if (q?.kind === 'peel') peels.set(key, (peels.get(key) ?? 0) + 1);
        const isLift = q?.kind === 'lift';
        if (isLift && !lifted.get(key)) {
          s.liftStarts.set(u.index, [...(s.liftStarts.get(u.index) ?? []), t]);
          const k = u.first + l.word;
          if (!s.wordLift.has(k)) s.wordLift.set(k, t);
        }
        lifted.set(key, isLift);
        if (!isLift || !q.fold) {
          seenRun.set(key, 0);
          return;
        }
        liftedNow++;
        const share = hiddenShare(l.sticker, q.fold);
        if (share > 0.35 + 1e-6) s.problems.push(`${t.toFixed(3)} s: "${l.ch}" hides ${(share * 100).toFixed(1)} % of its box`);
        const { flap } = pieces(l.sticker, q.fold);
        for (const nb of [u.letters[m - 1], u.letters[m + 1]]) {
          if (!nb || nb.row !== l.row) continue;
          const cover = flap.length ? areaOf(clipBox(flap, nb.sticker)) / (nb.sticker.w * nb.sticker.h) : 0;
          if (cover > NEIGHBOUR + 1e-6) s.problems.push(`${t.toFixed(3)} s: the flap of "${l.ch}" covers ${(cover * 100).toFixed(1)} % of "${nb.ch}"`);
        }
        const run = share >= 0.25 - 1e-9 ? (seenRun.get(key) ?? 0) + 1 : 0;
        seenRun.set(key, run);
        s.seen.set(u.index, Math.max(s.seen.get(u.index) ?? 0, run / fps));
      });
      if (liftedNow > 1) s.problems.push(`${t.toFixed(3)} s: ${liftedNow} letters of one phrase lifted at once`);
    }
  }
  for (const u of p.units) {
    const keys = u.letters.map((_, m) => `${u.index}/${m}`);
    s.layFrames.set(u.index, Math.min(...keys.map(k => lays.get(k) ?? 0)));
    s.peelFrames.set(u.index, Math.min(...keys.map(k => peels.get(k) ?? 0)));
  }
  return s;
};

const words = (p: StylePlan) => p.words;

// ---------------------------------------------------------------------------------------------------------------
// The fold

test('peel-off: the flap is the lifted part mirrored across the fold, at every fold position', () => {
  const boxes: Box[] = [
    { x: 10, y: 20, w: 60, h: 80 },
    { x: 0, y: 0, w: 18, h: 90 },
    { x: 5, y: 5, w: 120, h: 70 },
  ];
  for (const b of boxes)
    for (const fold of [0.05, 0.2, 0.5, 0.8, 0.97].flatMap(k => [sweepFold(b, k), cornerFold(b, k * 0.35)])) {
      const { face, hidden, flap } = pieces(b, fold);
      // the two parts make the box; the flap has the lifted part's area and lies on the far side of the line
      assert.ok(Math.abs(areaOf(face) + areaOf(hidden) - b.w * b.h) < 1e-6, 'face and lifted part make the box');
      assert.ok(Math.abs(areaOf(flap) - areaOf(hidden)) < 1e-6, 'the flap has the area of what it lifts');
      const side = (q: Pt) => (q[0] - fold.c[0]) * fold.n[0] + (q[1] - fold.c[1]) * fold.n[1] - fold.d;
      hidden.forEach((q, i) => {
        assert.ok(side(q) <= 1e-6, 'the lifted part is on the near side');
        assert.ok(Math.abs(side(flap[i]) + side(q)) < 1e-6, 'each flap point is as far past the line as its point is short of it');
        const back = reflect(flap[i], fold);
        assert.ok(Math.hypot(back[0] - q[0], back[1] - q[1]) < 1e-6, 'mirroring twice gives the point back');
        const [a, bb, c, d, e, f] = mirrorMatrix(fold);
        const m: Pt = [a * q[0] + c * q[1] + e, bb * q[0] + d * q[1] + f];
        assert.ok(Math.hypot(m[0] - flap[i][0], m[1] - flap[i][1]) < 1e-6, 'the drawn matrix is the same mirror');
      });
    }
});

test('peel-off: a corner lift hides the share it asks for, and a sweep runs from nothing to all of the box', () => {
  const b: Box = { x: 0, y: 0, w: 50, h: 70 };
  for (const share of [0.05, 0.15, 0.25, 0.33]) assert.ok(Math.abs(hiddenShare(b, cornerFold(b, share)) - share) < 1e-4, `share ${share}`);
  assert.equal(hiddenShare(b, sweepFold(b, 0)), 0);
  assert.ok(Math.abs(hiddenShare(b, sweepFold(b, 1)) - 1) < 1e-9);
  let last = 0;
  for (let k = 0.05; k <= 1; k += 0.05) {
    const h = hiddenShare(b, sweepFold(b, k));
    assert.ok(h >= last - 1e-9, 'a sweep only ever lifts more');
    last = h;
  }
});

test('peel-off: a lift rises, stays up at least 0.15 s past a quarter, and lays back; at speed 0.5 it takes twice as long', () => {
  for (const speed of [1, 0.5]) {
    const { length, every } = liftTimes(speed);
    assert.ok(every >= length - 1e-9, 'a lift ends before the next may start');
    assert.ok(every >= 1 / LIFTS_PER_SECOND - 1e-9, 'at most 3 lifts a second');
    for (const fps of ALL_FPS) {
      let above = 0;
      for (let f = 0; f / fps < length; f++) if (PEAK * liftProfile(f / fps, speed) >= 0.25) above++;
      assert.ok(above / fps >= 0.15, `at ${fps} fps, speed ${speed}: a full lift shows a quarter folded for ${(above / fps).toFixed(3)} s`);
    }
    assert.equal(liftProfile(0, speed), 0);
    assert.equal(liftProfile(length, speed), 0);
  }
  assert.ok(PEAK <= 0.35);
});

// ---------------------------------------------------------------------------------------------------------------
// The reading bars, on drawn frames

for (const look of LOOKS)
  test(`peel-off ${name(look)}: each word is readable (every letter flat) within 0.2 s of being sung, never more than 0.4 s before; a phrase starts within 0.2 s of its first word`, () => {
    for (const [title, lines] of Object.entries(SONGS))
      for (const fps of ALL_FPS) {
        const p = planOf(lines, look, REGION, manifestOf(), fps);
        const sw = sweep(p, fps, endOf(lines));
        for (const u of p.units)
          for (let k = u.first; k <= u.last; k++) {
            const w = words(p)[k];
            const at = sw.readable.get(k);
            assert.ok(at !== undefined, `${title} @${fps}: "${w.text}" is never readable`);
            assert.ok(at! <= w.s + LATE + 1 / fps + 1e-6, `${title} @${fps}: "${w.text}" (sung ${w.s.toFixed(2)}) is readable only at ${at!.toFixed(3)}`);
            assert.ok(at! >= w.s - EARLY - 1e-6, `${title} @${fps}: "${w.text}" (sung ${w.s.toFixed(2)}) is readable at ${at!.toFixed(3)}`);
            assert.ok(sw.drawn.get(k)! >= w.s - EARLY - 1e-6, `${title} @${fps}: "${w.text}" is drawn more than 0.4 s early`);
          }
        for (const u of p.units) {
          const s0 = words(p)[u.first].s;
          const at = sw.first.get(u.index)!;
          assert.ok(at >= s0 - LATE - 1e-6 && at <= s0 + LATE + 1 / fps + 1e-6, `${title} @${fps}: the phrase from "${words(p)[u.first].text}" (sung ${s0.toFixed(2)}) is first drawn at ${at.toFixed(3)}`);
        }
      }
  });

for (const look of LOOKS)
  test(`peel-off ${name(look)}: every phrase stands whole (every letter flat) for 0.25 s; one at a time; at a direct handover at most one blank frame`, () => {
    for (const [title, lines] of Object.entries(SONGS))
      for (const fps of ALL_FPS) {
        const p = planOf(lines, look, REGION, manifestOf(), fps);
        const sw = sweep(p, fps, endOf(lines));
        assert.deepEqual(sw.problems.filter(x => x.includes('two phrases')), [], title);
        for (const u of p.units) assert.ok(sw.whole.get(u.index)! >= WHOLE - 1 / fps - 1e-6, `${title} @${fps}: "${words(p).slice(u.first, u.last + 1).map(w => w.text).join(' ')}" is whole for ${sw.whole.get(u.index)!.toFixed(3)} s`);
        for (let k = 1; k < p.units.length; k++) {
          const [a, b] = [p.units[k - 1], p.units[k]];
          assert.ok(a.to <= b.from + 1e-9, `${title}: a phrase lays down before the one before is off`);
          if (b.from - a.to < 1e-6) {
            const blank = Math.round((sw.first.get(b.index)! - sw.last.get(a.index)!) * fps) - 1;
            assert.ok(blank <= 1, `${title} @${fps}: ${blank} blank frames between "${a.id}" and "${b.id}"`);
          }
        }
      }
  });

for (const look of LOOKS)
  test(`peel-off ${name(look)}: lateness never grows over runs of 20 fast lines`, () => {
    const runs = [run(20, 2, 0.125, 0.125), run(20, 2, 0.15, 0.15), run(20, 1, 0.2, 0.2), run(20, 1, 0.3, 0.3), run(20, 5, 0.12, 0.12)];
    for (const lines of runs)
      for (const fps of ALL_FPS) {
        const p = planOf(lines, look, REGION, manifestOf(), fps);
        const sw = sweep(p, fps, endOf(lines));
        const late = p.units.map(u => sw.first.get(u.index)! - words(p)[u.first].s);
        for (const l of late) assert.ok(l <= LATE + 1 / fps + 1e-6, `a phrase is ${l.toFixed(3)} s late`);
        // a phrase after a direct handover starts on a frame: lateness moves by up to two frames, it does not grow
        if (late.length >= 3) assert.ok(late[late.length - 1] <= late[2] + 2 / fps + 1e-6, `the last phrase is later (${late.at(-1)!.toFixed(3)}) than the third (${late[2].toFixed(3)})`);
      }
  });

// ---------------------------------------------------------------------------------------------------------------
// The reading bars on the whole demo song, on drawn frames

/** A word is readable on a frame when every letter of it is drawn flat or lifted. */
const reading = (p: StylePlan, fps: number, to: number) => {
  const W = p.words;
  const F = Math.round(to * fps);
  const readable = W.map(() => new Uint8Array(F + 1));
  const any = new Uint8Array(F + 1);
  const unitFrames = new Map<number, number[]>();
  let twoAtOnce = 0;
  for (let f = 0; f <= F; f++) {
    const t = f / fps;
    let drawing = 0;
    for (const u of unitsAt(p, t)) {
      const poses = u.letters.map((_, m) => letterAt(p, u, m, t));
      if (poses.some(Boolean)) drawing++;
      for (let k = u.first; k <= u.last; k++) {
        const own = poses.filter((_, m) => u.letters[m].word === k - u.first);
        if (!own.every(q => q && (q.kind === 'flat' || q.kind === 'lift'))) continue;
        readable[k][f] = 1;
        any[f] = 1;
        const list = unitFrames.get(u.index) ?? [];
        if (list.at(-1) !== f) list.push(f);
        unitFrames.set(u.index, list);
      }
    }
    if (drawing > 1) twoAtOnce++;
  }
  // at each direct handover, the frames between the old phrase's last readable word and the new one's first
  const runs: number[] = [];
  for (let k = 1; k < p.units.length; k++) {
    const [a, b] = [p.units[k - 1], p.units[k]];
    const ra = unitFrames.get(a.index);
    const rb = unitFrames.get(b.index);
    if (b.from - a.to > 1e-6 || !ra || !rb) continue;
    runs.push((rb[0] - ra[ra.length - 1] - 1) / fps);
  }
  runs.sort((x, y) => x - y);
  // each word: first readable, and readable until (its last readable frame's end)
  const first: number[] = [];
  const until: number[] = [];
  W.forEach((_, k) => {
    const r = readable[k];
    first[k] = r.indexOf(1) / fps;
    until[k] = (r.lastIndexOf(1) + 1) / fps;
  });
  // sung frames (a word from its start to its end, at most 1 s) with no readable word
  let sung = 0;
  let none = 0;
  for (let f = 0; f <= F; f++) {
    const t = f / fps;
    if (!W.some(w => t >= w.s && t < Math.min(w.e, w.s + 1))) continue;
    sung++;
    if (!any[f]) none++;
  }
  /** Words readable for less than STAY after they are sung (or to their sung end, if sooner). */
  const short = W.filter((w, k) => until[k] < w.s + Math.min(STAY, w.e - w.s) - 1e-6).length;
  /** Phrases peeling off over a frame before their last word's sung end. */
  const leaving = p.units.filter(u => u.exit < W[u.last].e - 1 / fps - 1e-6).length;
  return { runs, median: runs[Math.floor(runs.length / 2)] ?? 0, worst: runs.at(-1) ?? 0, first, until, short, leaving, none: none / Math.max(1, sung), twoAtOnce };
};

test('peel-off: on the whole demo song every word is readable within 0.2 s and drawn at most 0.4 s early, every phrase whole 0.25 s, one at a time', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of ALL_FPS) {
    const p = planOf(demo!.lyrics, {}, REGION, manifestOf(demo!.audio.duration), fps);
    const sw = sweep(p, fps, demo!.audio.duration);
    const r = reading(p, fps, demo!.audio.duration);
    assert.equal(p.dropped, 0);
    assert.equal(r.twoAtOnce, 0, `@${fps}: two phrases in one frame`);
    p.words.forEach((w, k) => {
      // one frame of tolerance: a word flat between two frames is readable on the next one
      assert.ok(r.first[k] >= 0 && r.first[k] <= w.s + LATE + 1 / fps + 1e-6, `@${fps}: "${w.text}" (sung ${w.s.toFixed(2)}) readable at ${r.first[k].toFixed(3)}`);
      assert.ok(sw.drawn.get(k)! >= w.s - EARLY - 1e-6, `@${fps}: "${w.text}" drawn over 0.4 s early`);
    });
    for (const u of p.units) assert.ok(sw.whole.get(u.index)! >= WHOLE - 1 / fps - 1e-6, `@${fps}: "${u.id}" whole ${sw.whole.get(u.index)!.toFixed(3)} s`);
  }
});

test('peel-off: on the whole demo song a line change keeps a word on screen (no readable word for at most 0.2 s, median 0.13 s), and words stay while they are sung', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of ALL_FPS) {
    const p = planOf(demo!.lyrics, {}, REGION, manifestOf(demo!.audio.duration), fps);
    const r = reading(p, fps, demo!.audio.duration);
    assert.ok(r.runs.length > 100, `@${fps}: ${r.runs.length} direct handovers`);
    assert.ok(r.worst <= 0.2 + 1e-6, `@${fps}: a line change with no readable word for ${r.worst.toFixed(3)} s`);
    assert.ok(r.median <= 0.13 + 1e-6, `@${fps}: median line change with no readable word ${r.median.toFixed(3)} s`);
    assert.ok(r.short <= 0.1 * p.words.length, `@${fps}: ${r.short} of ${p.words.length} words readable under 0.25 s (or to their end) after they are sung`);
    assert.ok(r.leaving <= 0.05 * p.units.length, `@${fps}: ${r.leaving} of ${p.units.length} phrases peel off over a frame before their last word's sung end`);
    assert.ok(r.none <= 0.2, `@${fps}: ${(r.none * 100).toFixed(1)} % of sung frames with no readable word`);
  }
});

/** Kept for the report: the reading measures on the demo song (`PEEL_OFF_REPORT=1`). */
if (process.env.PEEL_OFF_REPORT && demo)
  test('peel-off: report the reading measures', () => {
    for (const fps of ALL_FPS) {
      const p = planOf(demo!.lyrics, {}, REGION, manifestOf(demo!.audio.duration), fps);
      const r = reading(p, fps, demo!.audio.duration);
      const late = Math.max(...p.words.map((w, k) => r.first[k] - w.s));
      const early = Math.min(...p.words.map((w, k) => r.first[k] - w.s));
      console.log(fps, `handovers ${r.runs.length} median ${r.median.toFixed(3)} worst ${r.worst.toFixed(3)}; short ${r.short}/${p.words.length}; leaving ${r.leaving}/${p.units.length}; none ${(r.none * 100).toFixed(1)} %; first readable ${early.toFixed(3)}..+${late.toFixed(3)}`);
    }
  });

// ---------------------------------------------------------------------------------------------------------------
// The lifts

for (const look of LOOKS)
  test(`peel-off ${name(look)}: a lift comes only after its word stood flat 0.25 s; one letter lifted at a time, hiding at most 35 %, its flap over a neighbour at most ${NEIGHBOUR * 100} %; at most 3 lifts a second`, () => {
    const songs = { ...SONGS, ...(demo ? { 'the demo song': demo.lyrics } : {}) };
    for (const [title, lines] of Object.entries(songs))
      for (const fps of ALL_FPS) {
        const p = planOf(lines, look, REGION, manifestOf(endOf(lines)), fps);
        const sw = sweep(p, fps, endOf(lines));
        assert.deepEqual(sw.problems, [], `${title} @${fps}`);
        for (const [k, at] of sw.wordLift) assert.ok(at >= sw.readable.get(k)! + WHOLE - 1e-6, `${title} @${fps}: "${words(p)[k].text}" lifts ${(at - sw.readable.get(k)!).toFixed(3)} s after it lay flat`);
        for (const u of p.units) {
          const starts = sw.liftStarts.get(u.index) ?? [];
          for (let a = 0; a < starts.length; a++) assert.ok(starts.filter(x => x >= starts[a] - 1e-9 && x < starts[a] + 1 - 1e-9).length <= LIFTS_PER_SECOND, `${title} @${fps}: more than 3 lifts in a second`);
          // the phrase stands flat for its first 0.25 s whole: no lift then
          for (const lf of u.lifts) assert.ok(lf.t1 <= u.whole + 1e-9 || lf.t0 >= u.whole + WHOLE - 1e-9, `${title}: a lift in the phrase's first 0.25 s whole`);
        }
        if ((look as { peel?: string }).peel === 'none') assert.equal(p.units.reduce((n, u) => n + u.lifts.length, 0), 0, 'peel none lifts nothing');
      }
  });

test('peel-off: a held phrase shows a seen lift (a quarter of a letter folded over for 0.15 s) at 24, 30 and 60 fps', () => {
  for (const fps of ALL_FPS)
    for (const lines of [SONGS['a chant of two-word lines 2 s apart'], SONGS['a slow line (words 2 s apart)']]) {
      const p = planOf(lines, {}, REGION, manifestOf(), fps);
      const sw = sweep(p, fps, endOf(lines));
      const seen = p.units.filter(u => (sw.seen.get(u.index) ?? 0) >= 0.15 - 1e-9).length;
      assert.ok(seen >= 0.9 * p.units.length, `@${fps}: ${seen} of ${p.units.length} phrases show a seen lift`);
    }
});

// the demo song: the share of phrases with a seen lift, by section, and of phrases whose lay-down and peel-off show on two
// drawn frames a letter; a floor for the chant
const SECTION = (l: LyricLine | undefined) => String(l?.metadata?.section ?? 'none').replace(/-\d+$/, '');
const demoShares = (fps: number, look: unknown = {}) => {
  const lines = demo!.lyrics;
  const p = planOf(lines, look, REGION, manifestOf(demo!.audio.duration), fps);
  const sw = sweep(p, fps, demo!.audio.duration);
  const byId = new Map(lines.map(l => [l.id, l]));
  const out: Record<string, { units: number; seen: number; lay: number; peel: number }> = {};
  for (const u of p.units) {
    const kind = SECTION(byId.get(u.lineIds[0]));
    out[kind] ??= { units: 0, seen: 0, lay: 0, peel: 0 };
    out[kind].units++;
    if ((sw.seen.get(u.index) ?? 0) >= 0.15 - 1e-9) out[kind].seen++;
    if ((sw.layFrames.get(u.index) ?? 0) >= 2) out[kind].lay++;
    if ((sw.peelFrames.get(u.index) ?? 0) >= 2) out[kind].peel++;
  }
  return { out, p };
};
test('peel-off: on the demo song, most chant phrases show a seen lift, and lay-downs show on two frames a letter', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of ALL_FPS) {
    const { out } = demoShares(fps);
    assert.ok(out.chant.seen / out.chant.units >= 0.6, `@${fps}: chant ${out.chant.seen}/${out.chant.units}`);
    for (const [kind, v] of Object.entries(out)) assert.ok(v.lay / v.units >= 0.6, `@${fps}: ${kind} lay-downs on two frames ${v.lay}/${v.units}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Frames in any order, parts of a score, gaps and the song's end

test('peel-off: the same frame gives the same picture whatever frame was drawn before, and the same plan every time', () => {
  const lines = SONGS['a chant of two-word lines 2 s apart'];
  const p = planOf(lines);
  const at = (q: StylePlan, t: number) => JSON.stringify(unitsAt(q, t).map(u => u.letters.map((_, m) => letterAt(q, u, m, t))));
  const times = Array.from({ length: 400 }, (_, i) => (i * 7919) % 900 / 30);
  const first = times.map(t => at(p, t));
  const again = [...times].reverse().map(t => at(planOf(lines), t)).reverse();
  assert.deepEqual(again, first);
});

const SPLITS: [string, (i: number) => string][] = [
  ['every line', i => (i % 2 ? 'b' : 'a')],
  ['every 2 lines', i => (Math.floor(i / 2) % 2 ? 'b' : 'a')],
  ['every 3 lines', i => (Math.floor(i / 3) % 2 ? 'b' : 'a')],
];
test('peel-off: nothing of a part is drawn after its bound (another part\'s next line less 0.2 s and a frame), at 24, 30 and 60 fps', { skip: !demo && 'no demo song on this computer' }, () => {
  const all = demo!.lyrics;
  const scores: [string, LyricLine[][]][] = SPLITS.map(([title, side]) => {
    const tagged = all.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: side(i) } }) as LyricLine);
    return [title, ['a', 'b'].map(k => tagged.filter(l => l.metadata?.section === k))];
  });
  const parts = splitByScore(all, demo!.sections ?? [], { default: 'peel-off', chorus: 'peel-off-b' } as never, ['peel-off', 'peel-off-b']);
  scores.push(['chorus apart', parts.map(x => x.lines)]);
  for (const [title, groups] of scores)
    for (const fps of ALL_FPS)
      for (const own of groups) {
        const p = planOf(own, {}, REGION, manifestOf(demo!.audio.duration, all), fps);
        const mine = new Set(own.map(l => l.id));
        const sorted = [...all].sort((a, b) => a.start - b.start);
        for (const u of p.units) {
          const last = own.find(l => l.id === u.lineIds[u.lineIds.length - 1])!;
          const after = sorted.find(l => l.start > last.start + 1e-9 && l.id !== last.id);
          if (!after || mine.has(after.id)) continue;
          const bound = after.start - 0.2 - 1 / fps;
          for (let f = Math.ceil(bound * fps - 1e-9); f / fps <= u.to + 1 / fps; f++)
            assert.ok(!u.letters.some((_, m) => letterAt(p, u, m, f / fps)), `${title} @${fps}: "${u.id}" drawn at ${(f / fps).toFixed(3)}, past its bound ${bound.toFixed(3)}`);
        }
        // its own words: none dropped where the whole score keeps them
        assert.equal(p.dropped, 0, `${title} @${fps}: ${p.dropped} own words dropped`);
      }
});

// Units drawn whole under 0.25 s less a frame under each split, at most as many as the plan before staying while sung
// was added (ecfc6d7e); those left are cut by the part bound or the 0.2 s cap, which come before WHOLE.
const SPLIT_SHORT: Record<string, number[]> = { 'every line': [14, 13, 1], 'every 2 lines': [6, 5, 0], 'every 3 lines': [4, 4, 0], 'chorus apart': [0, 0, 0], 'chant apart': [0, 0, 0], 'verse apart': [0, 0, 0] };
test('peel-off: under a part split staying while sung never costs a phrase its 0.25 s whole, at 24, 30 and 60 fps', { skip: !demo && 'no demo song on this computer' }, () => {
  const all = demo!.lyrics;
  const scores: [string, LyricLine[][]][] = SPLITS.map(([title, side]) => {
    const tagged = all.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: side(i) } }) as LyricLine);
    return [title, ['a', 'b'].map(k => tagged.filter(l => l.metadata?.section === k))];
  });
  for (const kind of ['chorus', 'chant', 'verse'])
    scores.push([`${kind} apart`, splitByScore(all, demo!.sections ?? [], { default: 'peel-off', [kind]: 'peel-off-b' } as never, ['peel-off', 'peel-off-b']).map(x => x.lines)]);
  for (const [title, groups] of scores)
    ALL_FPS.forEach((fps, n) => {
      let short = 0;
      for (const own of groups) {
        const p = planOf(own, {}, REGION, manifestOf(demo!.audio.duration, all), fps);
        for (const u of p.units) {
          let run = 0;
          let best = 0;
          for (let f = Math.floor(u.from * fps); f <= Math.ceil(u.to * fps); f++) {
            run = u.letters.every((_, m) => letterAt(p, u, m, f / fps)?.kind === 'flat') ? run + 1 : 0;
            best = Math.max(best, run);
          }
          if (best / fps < WHOLE - 1 / fps - 1e-6) short++;
        }
      }
      assert.ok(short <= SPLIT_SHORT[title][n], `${title} @${fps}: ${short} phrases whole under 0.25 s (at most ${SPLIT_SHORT[title][n]})`);
    });
});

test('peel-off: nothing in a long gap, nothing on the last frame of the demo song', () => {
  const lines = [...run(3, 4, 0.3, 1, 1), ...run(3, 4, 0.3, 1, 30)];
  const p = planOf(lines, {}, REGION, manifestOf(40));
  const lastEnd = Math.max(...lines.filter(l => l.start < 10).map(l => l.end));
  for (let t = lastEnd + 2; t < 29.5; t += 0.1) assert.deepEqual(boxesAt(p, t), [], `left at ${t.toFixed(2)}`);
  if (demo) {
    const q = planOf(demo.lyrics, {}, REGION, manifestOf(demo.audio.duration));
    assert.deepEqual(boxesAt(q, demo.audio.duration - 1 / 30), []);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Size, colour of key words, options

test('peel-off: the smallest drawn letter keeps the floor (0.045 of the shorter side) at the largest tilt, in three regions', () => {
  const lines = [...SONGS['a line at 0.12 s a word'], ...run(3, 12, 0.3, 1, 30), line('one', 'Unbelievable', 40, 42, [40])];
  for (const region of REGIONS) {
    const p = planOf(lines, { tilt: TILT_MAX }, region, manifestOf(50));
    const floor = FLOOR * Math.min(region.width, region.height);
    for (let t = 0; t < 50; t += 0.05) for (const b of boxesAt(p, t)) assert.ok(b.h >= floor - 1e-6, `"${b.text}" is ${b.h.toFixed(1)} px tall in ${name(region)}`);
    assert.ok(p.units.some(u => u.tilt > 0) || region.height < 300, 'the block lies back');
  }
});

test('peel-off: a marked word takes the key colour, only it, at most 3 arrivals a second', () => {
  const marked = (id: string, t: number) => ({ ...line(id, 'peel it now', t, t + 0.9, [t, t + 0.3, t + 0.6]), metadata: { htmlText: 'peel <b>it</b> now' } }) as unknown as LyricLine;
  const lines = Array.from({ length: 12 }, (_, i) => marked(`m${i}`, 1 + i * 0.25));
  const p = planOf(lines);
  const arrivals: number[] = [];
  for (const u of p.units) {
    for (const l of u.letters) if (l.hero) assert.equal(words(p)[u.first + l.word].text, 'it');
    const heroWords = [...new Set(u.letters.filter(l => l.hero).map(l => l.word))];
    // marked words that land together are one arrival
    for (const w of heroWords) if (!arrivals.some(a => Math.abs(a - u.flats[w]) < 0.02)) arrivals.push(u.flats[w]);
  }
  arrivals.sort((a, b) => a - b);
  for (const a of arrivals) assert.ok(arrivals.filter(x => x >= a && x < a + 1 - 1e-9).length <= 3, 'more than 3 key-colour arrivals in a second');
  const slow = planOf([marked('s', 1)]);
  assert.ok(slow.units[0].letters.some(l => l.hero), 'a marked word takes the key colour');
});

test('peel-off: a sticker reads on any picture: its outer edge 3:1 on white and light grey, its light rim 3:1 on black and a dark picture, its face 3:1 against the line next to it', () => {
  const out: string[] = [];
  for (const fill of [STICKER, KEY, '#ffffff', '#2a6df4', '#111111', '#8a8a8a']) {
    const rim = rimFor(fill);
    const keyline = keylineFor(rim);
    const inner = innerFor(fill, rim);
    // the outermost edge: the keyline, or a dark rim
    const outer = keyline ?? rim;
    for (const picture of ['#ffffff', '#e6e6e6']) assert.ok(contrast(outer, picture) >= 3, `${fill}: its edge ${outer} on ${picture} ${contrast(outer, picture).toFixed(2)}:1`);
    // a light rim on black and a dark picture; a dark rim round a near-white face, whose face holds there itself
    const onDark = rim === RIM_DARK ? fill : rim;
    for (const picture of ['#000000', '#1e1e24']) assert.ok(contrast(onDark, picture) >= 3, `${fill}: ${onDark} on ${picture} ${contrast(onDark, picture).toFixed(2)}:1`);
    // the face against what is next to it
    assert.ok(contrast(fill, inner ?? rim) >= 3, `${fill}: face against ${inner ?? rim} ${contrast(fill, inner ?? rim).toFixed(2)}:1`);
    out.push(`${fill}: edge ${contrast(outer, '#ffffff').toFixed(1)}/${contrast(outer, '#e6e6e6').toFixed(1)}, rim on black ${contrast(rim, '#000000').toFixed(1)}, face ${contrast(fill, inner ?? rim).toFixed(1)}${inner ? ' (inner line)' : ''}`);
  }
  // the default red: its light rim takes the face (no inner line); the yellow key colour gets the inner line
  assert.equal(innerFor(STICKER, rimFor(STICKER)), null);
  assert.notEqual(innerFor(KEY, rimFor(KEY)), null);
  if (process.env.PEEL_OFF_REPORT) {
    console.log(out.join('\n'));
    for (const u of ['shade', 'black', 'kraft'] as const) console.log(u, 'back against the red face', contrast(backFor(STICKER, u), STICKER).toFixed(2), 'against the yellow', contrast(backFor(KEY, u), KEY).toFixed(2));
  }
});

test('peel-off: options out of range or of the wrong kind fall back to the default; each option changes the plan', () => {
  for (const [k, v] of [['speed', 2], ['speed', 0.1], ['tilt', 60], ['tilt', -5], ['underside', 'gold'], ['peel', 'all'], ['size', 5], ['hold', 9]] as const)
    assert.deepEqual((settle(optionsOf({ [k]: v })) as Record<string, unknown>)[k], (DEFAULTS as Record<string, unknown>)[k], `${k}: ${v}`);
  const lines = SONGS['a chant of two-word lines 2 s apart'];
  const base = planOf(lines);
  const lifts = (p: StylePlan) => p.units.reduce((n, u) => n + u.lifts.length, 0);
  assert.ok(lifts(base) > 0 && lifts(planOf(lines, { peel: 'none' })) === 0, 'peel');
  assert.ok(planOf(lines, { tilt: 0 }).units.every(u => u.tilt === 0) && base.units.every(u => u.tilt > 0), 'tilt');
  const slow = planOf(lines, { speed: 0.5 });
  assert.ok(slow.units[0].letters[0].lay1 - slow.units[0].letters[0].lay0 > base.units[0].letters[0].lay1 - base.units[0].letters[0].lay0 + 0.05, 'speed');
  assert.ok(lifts(slow) < lifts(base), 'speed slows the front');
});

/** Kept for the report: the shares on the demo song (`PEEL_OFF_REPORT=1`). */
if (process.env.PEEL_OFF_REPORT && demo)
  test('peel-off: report the demo shares', () => {
    for (const fps of ALL_FPS) {
      const { out, p } = demoShares(fps);
      console.log(fps, JSON.stringify(out), 'units', p.units.length, 'dropped', p.dropped);
    }
  });

export type { Fold };
