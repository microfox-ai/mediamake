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
  flameAt,
  flicker,
  FLICKER,
  FLICKER_RATE,
  FLOOR,
  MARGIN,
  PALETTES,
  PASSES,
  piecesAt,
  plan,
  posesAt,
  smoulderAt,
  trusted,
  unitPose,
  WHOLE,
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
      if (phase === 0) late.push(lateness);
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

test('fire-streak: a burn-in really hides part of the word until it is whole (need: "whole" would fail if the edge were still on it)', () => {
  const p = planOf([line('a', 'ember', 1, 3, [1])], { effect: 'burn' });
  const u = p.units[0];
  assert.equal(u.enter, 'burn');
  const inFrames = drawnFrames(u.start, u.whole);
  assert.ok(inFrames.length >= 3, 'the burn-in is seen on several frames');
  for (const t of inFrames) {
    const pose = unitPose(p, u, t)!;
    assert.ok(burnAt(p, pose, t), `no burn edge at ${t}`);
    assert.ok(!isWhole(p, u, t), `counted whole while burning in at ${t}`);
  }
  // halfway through the burn-in the edge is still crossing the letters: some of the block is inside it, some outside
  const mid = inFrames[Math.floor(inFrames.length / 2)];
  const b = burnAt(p, unitPose(p, u, mid)!, mid)!;
  const bl = u.block;
  const o = { x: u.reach.x + u.reach.w / 2, y: u.reach.y + u.reach.h / 2 };
  const corner = Math.max(...[bl.x, bl.x + bl.w].flatMap(x => [bl.y, bl.y + bl.h].map(y => Math.hypot(x - o.x, y - o.y))));
  const nearest = Math.min(...b.edges[0].map(pt => Math.hypot(pt.x - o.x, pt.y - o.y)));
  assert.ok(nearest < corner, 'halfway through, the edge has already passed the whole word');
  // burning away: the holes start at the reach's top and bottom and the word under them is hidden; nothing at the end
  const p2 = planOf([line('a', 'ember', 1, 1.5, [1])], { effect: 'burn' }, REGION, manifestOf(20));
  const u2 = p2.units[0];
  assert.equal(u2.leave, 'burn');
  for (const t of drawnFrames(u2.exit, u2.gone)) assert.ok(burnAt(p2, unitPose(p2, u2, t)!, t)?.kind === 'out');
  assert.deepEqual(boxesAt(p2, u2.gone + 0.01), []);
});

// ---------------------------------------------------------------- the word's own change cap and the flames' flicker

test("fire-streak: the word's own brightness changes at most 3 times a second (it arrives, it leaves; its face never flickers); the flames' strength swings at most 0.06 a frame at 24 fps (need: a flicker 4 times as fast breaks it)", () => {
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
        const most = Math.max(0, ...ev.map(a => ev.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));
        // arriving (none to moving, moving to rest) and leaving (rest to moving, moving to none) are two changes each
        assert.ok(most <= 2 * 3, `${JSON.stringify(given)} ${name}: "${textOf(u)}" changes ${most} times in a second`);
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

test('fire-streak: the burn edge passes at most twice a second and covers the words at most 40 % of any 2 s, on every case and effect at 24, 30 and 60 fps (need: every screen burning in breaks it)', () => {
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const { most, worst } = capBroken(passesOf(p, 60, fps));
        assert.ok(most <= PASSES, `${JSON.stringify(given)} ${name} @${fps}: ${most} burn passes start in a second`);
        assert.ok(worst <= 2 * COVER + 2 / fps + 1e-6, `${JSON.stringify(given)} ${name} @${fps}: the burn covers ${worst.toFixed(2)} s of 2 s`);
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

test('fire-streak: every effect draws something different round the same word (flames above, a burn edge and smoulder, copies on every side, copies fanned below); the words stay put', () => {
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
  assert.ok(sc[0].sx > 1.4 && sc[0].sy > 1.1, 'the longest streak reaches well out on every side');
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
      assert.ok(most <= PASSES && worst <= 2 * COVER + 2 / fps + 1e-6, `${name}: burn cap ${most} / ${worst.toFixed(2)}`);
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
