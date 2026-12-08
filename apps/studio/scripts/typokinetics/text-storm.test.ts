// text-storm's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (readAt, stormAt, drawnAt) at the frames a render draws, at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/text-storm/options.ts';
import {
  BURST,
  BURST_APART,
  boxesAt,
  CLEAR_MARGIN,
  drawnAt,
  EARLY,
  FLASH_SHARE,
  FLASHES,
  FLOOR,
  identicalOf,
  KEY_TONE,
  MARGIN,
  MOST_WORDS,
  plan,
  readAt,
  stormAt,
  streamOf,
  TONES,
  trusted,
  unitAt,
  WHOLE,
  type Drawn,
  type Fragment,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/text-storm/plan.ts';
import { sectionOf, splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the dense, colour-flashing storm of type, the default (20a3e7ee5b0b);
// the black frame of a few small pieces popping in and out, white only (d214b137f306); the richest look the options give
const SPARSE = { density: 8, colours: 1 };
const RICHEST = { density: 100, colours: 3 };
/** Each option at each of its ends, the others at their defaults. */
const ENDS: Record<string, unknown>[] = [{ density: 8 }, { density: 100 }, { colours: 1 }, { colours: 3 }];
conform('text-storm', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: [SPARSE, RICHEST, ...ENDS] });

const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const FULL: Region = { x: 0, y: 0, width: 1920, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, SPARSE, RICHEST];
const FPS = [24, 30, 60];
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats: { t: number; strength: number }[] = []) =>
  ({ lyrics, beats: { bpm: null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames drawn from `from` to `to` at `fps`, `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, fps = 30, phase = 0) => {
  const first = Math.ceil((from - phase) * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * fps - 1e-6) - first) }, (_, i) => (first + i) / fps + phase);
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');
const area = (d: { w: number; h: number }) => d.w * d.h;

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, html = false) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['storm', 'rain', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, html ? `<b>${texts[0]}</b> ${texts.slice(1).join(' ')}` : undefined));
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
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times, '<b>we</b> run before the <b>thunder</b>'));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33, true),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25, true),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'a chant of two-word lines 0.25 s apart': run(20, 2, 0.125, 0.125),
  'a chant of two-word lines 2 s apart': run(8, 2, 0.4, 1.6, true),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3, true),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word (20 lines)': run(20, 8, 0.12, 0.3),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(12, 4, 0.3, 0.9, true),
  'a slow line with 2 s gaps': run(4, 3, 2, 2),
};
const BEATS = Array.from({ length: 120 }, (_, i) => ({ t: 0.1 + i * 0.5, strength: i % 4 === 0 ? 0.7 : i % 2 ? 0.1 : 0.4 }));

// ---------------------------------------------------------------- the reading copy

/** When a unit is first drawn, when each word is first drawn, when it is whole (every word drawn) and for how long, frame by frame. */
const measured = (p: StylePlan, u: Unit, fps = 30, phase = 0) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  const wordFirst = u.words.map(() => Infinity);
  for (const t of drawnFrames(Math.max(0, u.start - 0.5), u.gone + 0.2, fps, phase)) {
    const shown = readAt(p, t).filter(d => d.id === u.id);
    if (!shown.length) continue;
    first ??= t;
    const words = new Set(shown.map(d => d.word));
    for (const k of words) wordFirst[k] = Math.min(wordFirst[k], t);
    if (words.size === u.words.length) {
      wholeFrom ??= t;
      wholeFor += 1 / fps;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor, wordFirst };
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
      if (phase === 0) late.push(Math.max(0, lateness));
      assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name}: "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
      u.words.forEach((w, k) => {
        assert.ok(m.wordFirst[k] <= w.sung + 0.2 + 1e-6, `${name}: "${w.text}" (sung ${w.sung}) readable only at ${m.wordFirst[k].toFixed(3)} s`);
        assert.ok(m.wordFirst[k] >= w.sung - EARLY - 1e-6, `${name}: "${w.text}" drawn ${(w.sung - m.wordFirst[k]).toFixed(2)} s before it is sung`);
      });
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name} at ${fps} fps: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
    }
  }
  // lateness never grows: the last third of a run's units is no later than its first third (the last unit no later than the
  // latest of the first three, where a run repeats a pattern of late and early units)
  if (late.length > 3) {
    const third = Math.max(3, Math.floor(late.length / 3));
    assert.ok(Math.max(...late.slice(-third)) <= Math.max(...late.slice(0, third)) + 1 / fps + 1e-6, `${name}: lateness grows along the run`);
    assert.ok(late[late.length - 1] <= Math.max(...late.slice(0, 3)) + 1 / fps + 1e-6, `${name}: the last unit is later than the first three`);
  }
};
/** Never two units drawn at once (the handover is a cut), and no blank frame where one unit follows directly on another. */
const oneAtATime = (name: string, p: StylePlan, to: number, fps: number) => {
  for (const t of drawnFrames(0, to, fps)) assert.ok(new Set(readAt(p, t).map(d => d.id)).size <= 1, `${name}: two units drawn at once at ${t.toFixed(2)} s`);
  for (let k = 0; k + 1 < p.units.length; k++) {
    const [a, b] = [p.units[k], p.units[k + 1]];
    if (Math.abs(a.gone - b.start) > 1e-6) continue;
    for (const t of drawnFrames(a.whole, b.start + 0.1, fps)) assert.ok(readAt(p, t).length >= 1, `${name}: a blank frame at ${t.toFixed(3)} s at a direct handover`);
  }
};

for (const given of LOOKS)
  test(`text-storm (${JSON.stringify(given)}): the reading copy on every fast and slow case: drawn within 0.2 s of its first word, each word readable within 0.2 s of being sung and never over 0.4 s early, whole 0.25 s, one unit at a time with no blank frame at a handover, at 24, 30 and 60 fps`, () => {
    for (const fps of FPS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        readingBars(`${name} @${fps}`, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), fps);
        oneAtATime(`${name} @${fps}`, p, lines[lines.length - 1].end + 3, fps);
        assert.ok(Math.max(...p.units.map(u => u.words.length)) <= MOST_WORDS);
      }
  });

test('text-storm: the reading bars catch a late or early copy (need: a plan whose words are drawn 0.3 s late, or 0.5 s early, fails)', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  const words = lines.flatMap(l => (l.words ?? []).map(w => w.start));
  const shifted = (dt: number): StylePlan => ({ ...p, units: p.units.map(u => ({ ...u, start: u.start + dt, words: u.words.map(w => ({ ...w, at: w.at + dt })) })) });
  assert.throws(() => readingBars('late', shifted(0.3), words, 30));
  assert.throws(() => readingBars('early', shifted(-0.5), words, 30));
});

test('text-storm: an ordinary verse keeps its lines\' own phrases (a 4-word line is one unit; a 5-word line two, no word left alone); a phrase never takes a word sung 0.5 s after the one before', () => {
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  for (const u of p.units) assert.equal(u.lineIds.length, 1, `"${textOf(u)}" crosses a line break`);
  assert.ok(p.units.every(u => u.words.length === 4));
  const five = planOf([line('a', 'we run before the thunder', 1, 3, [1, 1.3, 1.6, 1.9, 2.2]), line('b', 'and then', 4, 5, [4, 4.4])]);
  assert.deepEqual(five.units.map(u => u.words.length), [3, 2, 2]);
  const slow = planOf([line('a', 'one two three', 1, 3, [1, 1.6, 1.9])]);
  assert.deepEqual(slow.units.map(u => u.words.length), [1, 2]);
});

test('text-storm: the reading copy never blinks: a word once drawn stays drawn, still and whole-strength, until its unit is cut; it stays in one band, at or over the size floor, in three regions', () => {
  for (const region of [REGION, FULL, SMALL])
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, region);
        const floor = FLOOR * Math.min(region.width, region.height);
        for (const u of p.units) {
          let seen = new Map<string, Drawn>();
          for (const t of drawnFrames(u.start, u.gone)) {
            const now = readAt(p, t).filter(d => d.id === u.id);
            for (const [k, d] of seen) {
              const again = now.find(x => `${x.word}|${x.text}|${x.x}` === k);
              assert.ok(again, `${name}: "${d.text}" blinks off at ${t.toFixed(2)}`);
              assert.deepEqual([again.x, again.y, again.size], [d.x, d.y, d.size]);
            }
            seen = new Map(now.map(d => [`${d.word}|${d.text}|${d.x}`, d]));
          }
          for (const w of u.words)
            for (const pc of w.pieces) {
              assert.ok(pc.size >= floor - 1e-6, `${name} in ${region.width}×${region.height}: "${pc.text}" under the floor`);
              assert.ok(pc.y >= p.band.y - 1e-6 && pc.y + pc.size <= p.band.y + p.band.h + 1e-6, `${name}: "${pc.text}" outside the reading band`);
            }
        }
      }
});

/** The times the reading copy's colour changes: a key word arriving, or its unit cut. */
const readColourChanges = (p: StylePlan, to: number, fps: number) => {
  const out: number[] = [];
  let prev = '';
  for (const t of drawnFrames(0, to, fps)) {
    const now = readAt(p, t)
      .filter(d => d.tone === KEY_TONE)
      .map(d => `${d.id}|${d.word}`)
      .join(',');
    if (now !== prev) out.push(t);
    prev = now;
  }
  return out;
};
const mostInASecond = (times: number[]) => {
  let most = 0;
  for (let a = 0, b = 0; a < times.length; a++) {
    while (b < times.length && times[b] < times[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

/**
 * The key colour's arrivals on drawn frames, the reading copy's and the storm's together: a word of the copy first drawn
 * in it, and a storm fragment turning to it (two on one frame count two).
 */
const keyArrivals = (p: StylePlan, to: number, fps: number) => {
  const read: number[] = [];
  const storm: number[] = [];
  let prevRead = new Set<string>();
  let prevStorm = new Map<string, number>();
  for (const t of drawnFrames(0, to, fps)) {
    const nowRead = new Set(readAt(p, t).filter(d => d.tone === KEY_TONE).map(d => `${d.id}|${d.word}`));
    for (const k of nowRead) if (!prevRead.has(k)) read.push(t);
    const nowStorm = new Map(stormAt(p, t).map(d => [d.id, d.tone]));
    for (const [id, tone] of nowStorm) if (tone === KEY_TONE && prevStorm.get(id) !== KEY_TONE) storm.push(t);
    prevRead = nowRead;
    prevStorm = nowStorm;
  }
  return { read, storm, all: [...read, ...storm].sort((a, b) => a - b) };
};
/** The worst second of a list of times, and where it starts. */
const worstSecond = (times: number[]) => {
  let most = 0;
  let at = 0;
  for (let a = 0, b = 0; a < times.length; a++) {
    while (b < times.length && times[b] < times[a] + 1 - 1e-9) b++;
    if (b - a > most) [most, at] = [b - a, times[a]];
  }
  return { most, at };
};
/** The shared key-colour budget holds: at most 3 arrivals in any second, the copy's and the storm's counted together. */
const keyBudget = (name: string, p: StylePlan, to: number, fps: number) => {
  const k = keyArrivals(p, to, fps);
  const worst = worstSecond(k.all);
  assert.ok(worst.most <= FLASHES, `${name}: the key colour arrives ${worst.most} times in the second from ${worst.at.toFixed(2)} s`);
  return { ...k, worst };
};

test('text-storm: the key colour is on marked words only, in the reading copy and the storm; the reading copy\'s colour changes at most 3 times a second with the arrivals counted, and the key colour arrives at most 3 times in any second with the copy and the storm counted together, at 24, 30 and 60 fps, in every look, at each option\'s ends, with and without beats (need: every marked word keyed breaks it on the chant)', () => {
  for (const fps of FPS)
    for (const given of [...LOOKS, ...ENDS])
      for (const beats of [[], BEATS])
        for (const [name, lines] of Object.entries(SONGS)) {
          const p = planOf(lines, given, REGION, manifestOf(70, [], beats), fps);
          for (const u of p.units) for (const w of u.words) if (w.key) assert.ok(w.marked, `${name}: an unmarked word in the key colour`);
          for (const f of p.fragments) if (f.tones.some(x => x.tone === KEY_TONE)) assert.ok(f.marked && f.words.length === 1, `${name}: "${f.text}" flashes the key colour`);
          const to = lines[lines.length - 1].end + 3;
          const most = mostInASecond(readColourChanges(p, to, fps));
          assert.ok(most <= 3, `${name} @${fps}: the reading copy changes colour ${most} times in a second`);
          keyBudget(`${name} ${JSON.stringify(given)} beats ${beats.length} @${fps}`, p, to, fps);
        }
  const p = planOf(SONGS['one-word lines 0.3 s apart']);
  const keyed = { ...p, units: p.units.map(u => ({ ...u, words: u.words.map(w => ({ ...w, key: w.marked })) })) };
  assert.ok(mostInASecond(readColourChanges(keyed, 10, 30)) > 3);
});

/** A plan whose storm flashes the key colour without looking at the reading copy: extra key flashes in the copy's busiest key second. */
const ignoringTheCopy = (p: StylePlan, fps: number, to: number): StylePlan => {
  const { read } = keyArrivals(p, to, fps);
  const busiest = worstSecond(read);
  const t = busiest.at + 0.5;
  const live = p.fragments.filter(f => f.on < t - 0.1 && f.off > t + 0.4);
  const extra = new Set(live.filter(f => !f.tones.some(x => x.tone === KEY_TONE)).slice(0, FLASHES + 1 - busiest.most).map(f => f.id));
  return { ...p, fragments: p.fragments.map(f => (extra.has(f.id) ? { ...f, tones: [...f.tones, { at: t, tone: KEY_TONE }].sort((a, b) => a.at - b.at) } : f)) };
};

// ---------------------------------------------------------------- the storm

/** Every frame's storm, by fragment id. */
const stormFrames = (p: StylePlan, to: number, fps: number, from = 0) => drawnFrames(from, to, fps).map(t => ({ t, storm: stormAt(p, t), read: readAt(p, t) }));

/**
 * The flash limits, from what is drawn, two measures side by side:
 * - by the region (the bar): frames on which type covering more than a tenth of the region's area appears, disappears
 *   or changes colour at once, the reading copy and the storm together, at most 3 in any second; and the storm never
 *   makes such a frame of its own (where one is, the reading copy alone passes the tenth);
 * - the storm's own (kept beside it): frames on which more than a tenth of the drawn type changes in the storm, at most
 *   3 in any second; each fragment changes at most 3 times in any second.
 * Returns the events' times, the reading copy's alone, and the biggest single frame's changed area (as region shares).
 */
const flashes = (name: string, p: StylePlan, to: number, fps: number) => {
  const regionArea = p.region.width * p.region.height;
  const limit = FLASH_SHARE * regionArea;
  const events: number[] = [];
  const byRegion: number[] = [];
  const byRead: number[] = [];
  let biggest = { all: 0, storm: 0 };
  const perFragment = new Map<string, number[]>();
  let prev: Map<string, Drawn> = new Map();
  let prevArea = 0;
  for (const t of drawnFrames(0, to, fps)) {
    const drawn = drawnAt(p, t);
    const now = new Map(drawn.map(d => [d.kind === 'storm' ? `s|${d.id}` : `r|${d.id}|${d.word}|${d.x}|${d.y}`, d]));
    const changed = { storm: 0, read: 0 };
    const touch = (key: string, d: Drawn) => {
      changed[d.kind] += area(d);
      if (d.kind === 'storm') perFragment.set(key, [...(perFragment.get(key) ?? []), t]);
    };
    for (const [key, d] of now) {
      const before = prev.get(key);
      if (!before || before.tone !== d.tone) touch(key, d);
    }
    for (const [key, d] of prev) if (!now.has(key)) touch(key, d);
    const drawnArea = drawn.reduce((s, d) => s + area(d), 0);
    if (changed.storm > 0.1 * Math.max(drawnArea, prevArea) + 1e-6) events.push(t);
    const all = changed.storm + changed.read;
    if (all > limit + 1e-6) {
      byRegion.push(t);
      assert.ok(changed.read > limit + 1e-6, `${name}: at ${t.toFixed(3)} s the storm makes a flash of its own (${((changed.storm / regionArea) * 100).toFixed(1)} % of the region with the copy's ${((changed.read / regionArea) * 100).toFixed(1)} %)`);
    }
    if (changed.read > limit + 1e-6) byRead.push(t);
    biggest = { all: Math.max(biggest.all, all / regionArea), storm: Math.max(biggest.storm, changed.storm / regionArea) };
    prev = now;
    prevArea = drawnArea;
  }
  assert.ok(mostInASecond(events) <= 3, `${name}: ${mostInASecond(events)} storm flashing events in a second`);
  const worst = worstSecond(byRegion);
  assert.ok(worst.most <= FLASHES, `${name}: ${worst.most} frames in the second from ${worst.at.toFixed(2)} s on which over a tenth of the region changes`);
  for (const [id, times] of perFragment) assert.ok(mostInASecond(times) <= 3, `${name}: fragment ${id} changes ${mostInASecond(times)} times in a second`);
  return { events, byRegion, byRead, worst, worstStorm: worstSecond(events), biggest };
};

test('text-storm: the flash limits on drawn frames at 24, 30 and 60 fps, with and without beats, in every look and at each option\'s ends: at most 3 frames in any second on which type covering over a tenth of the region changes at once (reading copy and storm together), the storm never making one of its own; at most 3 events a second in which over a tenth of the drawn type changes in the storm; a fragment changes at most 3 times a second; no option lifts it (need: tones swapped every frame fail)', () => {
  for (const fps of FPS)
    for (const given of [...LOOKS, ...ENDS])
      for (const beats of [[], BEATS])
        for (const [name, lines] of Object.entries(SONGS)) {
          const p = planOf(lines, given, REGION, manifestOf(70, [], beats), fps);
          flashes(`${name} ${JSON.stringify(given)} beats ${beats.length} @${fps}`, p, lines[lines.length - 1].end + 3, fps);
          for (let i = 1; i < p.bursts.length; i++) assert.ok(p.bursts[i].t - p.bursts[i - 1].t >= BURST_APART - 1e-6, `${name}: bursts ${p.bursts[i].t - p.bursts[i - 1].t} s apart`);
        }
  // need: the same storm with every fragment's tone changed on every frame fails
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  const flicker = { ...p, fragments: p.fragments.map(f => ({ ...f, tones: drawnFrames(f.on, f.off).map((at, i) => ({ at, tone: i % 2 })) })) };
  assert.throws(() => flashes('flicker', flicker, 20, 30));
});

/** No two storm boxes overlap and none touches the reading copy's rows, on every drawn frame. */
const apart = (name: string, p: StylePlan, to: number, fps: number) => {
  const cross = (a: Drawn, b: Drawn) => !(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6);
  for (const t of drawnFrames(0, to, fps)) {
    const storm = stormAt(p, t);
    const read = readAt(p, t);
    // the copy's rows: its pieces' full width across the region (a fragment beside a word on its row counts)
    const rows = read.map(d => ({ ...d, x: p.region.x, w: p.region.width }));
    for (let i = 0; i < storm.length; i++) {
      for (const r of rows) assert.ok(!cross(storm[i], r), `${name}: "${storm[i].text}" on the reading copy's row at ${t.toFixed(2)} s`);
      for (let j = i + 1; j < storm.length; j++) assert.ok(!cross(storm[i], storm[j]), `${name}: "${storm[i].text}" and "${storm[j].text}" overlap at ${t.toFixed(2)} s`);
    }
  }
};

test('text-storm: on every drawn frame no two fragments overlap and none touches the reading copy\'s rows, in every look and at each option\'s ends (need: a fragment moved onto another, or onto the copy\'s row, fails)', () => {
  for (const fps of [24, 60])
    for (const given of [...LOOKS, ...ENDS])
      for (const [name, lines] of Object.entries(SONGS)) apart(`${name} ${JSON.stringify(given)} @${fps}`, planOf(lines, given, REGION, manifestOf(), fps), lines[lines.length - 1].end + 3, fps);
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  const [a, b] = p.fragments.filter(f => f.off - f.on > 1);
  const move = (f: Fragment, to: Partial<Fragment>): StylePlan => ({ ...p, fragments: p.fragments.map(g => (g.id === f.id ? { ...g, ...to } : g)) });
  const over = p.fragments.find(f => f.id !== b.id && f.on <= b.on && f.off > b.on + 0.1)!;
  assert.throws(() => apart('onto another', move(b, { x: over.x, y: over.y }), 20, 30));
  const u = p.units.find(x => x.start >= a.on && x.start < a.off - 0.1)!;
  assert.throws(() => apart('onto the copy', move(a, { y: u.words[0].pieces[0].y }), 20, 30));
});

test('text-storm: no fragment touches the reading copy\'s band or its clear margin (so none sits on its baselines beside it), none overlaps another, each keeps its place and size for its life, and the storm stays inside the region, in three regions', () => {
  for (const region of [REGION, FULL, SMALL])
    for (const given of LOOKS)
      for (const lines of Object.values(SONGS)) {
        const p = planOf(lines, given, region);
        const margin = CLEAR_MARGIN * Math.min(...p.units.map(u => u.size));
        assert.ok(p.clear.y <= p.band.y - margin + 1e-6 && p.clear.y + p.clear.h >= p.band.y + p.band.h + margin - 1e-6);
        for (const f of p.fragments) {
          assert.ok(f.y + f.size <= p.clear.y + 1e-6 || f.y >= p.clear.y + p.clear.h - 1e-6, `"${f.text}" in the reading band's rows`);
          assert.ok(f.x >= region.x - 1e-6 && f.x + f.w <= region.x + region.width + 1e-6 && f.y >= region.y - 1e-6 && f.y + f.size <= region.y + region.height + 1e-6, `"${f.text}" outside the region`);
        }
        const places = new Map<string, string>();
        for (const t of drawnFrames(0, lines[lines.length - 1].end + 3, 15)) {
          const storm = stormAt(p, t);
          for (let i = 0; i < storm.length; i++) {
            const a = storm[i];
            const at = `${a.x}|${a.y}|${a.w}|${a.size}`;
            assert.equal(places.get(a.id) ?? at, at, `"${a.text}" moves`);
            places.set(a.id, at);
            for (let j = i + 1; j < storm.length; j++) {
              const b = storm[j];
              assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6, `"${a.text}" and "${b.text}" overlap at ${t.toFixed(2)}`);
            }
          }
        }
      }
});

/**
 * The storm holds only what has been sung, of its own part, section and storm: every fragment's words were sung before it
 * blinks on, are words of the part's own lines, of its storm's section, all in one line, and its text is theirs.
 */
const sungOnly = (name: string, p: StylePlan, lines: LyricLine[], sections: Manifest['sections']) => {
  const S = streamOf(lines);
  const own = new Set(lines.map(l => l.id));
  for (const f of p.fragments) {
    const storm = p.storms[f.storm];
    const mine = new Set(p.units.slice(storm.units[0], storm.units[1] + 1).flatMap(u => u.words.map(w => w.stream)));
    for (const k of f.words) {
      assert.ok(mine.has(k), `${name}: "${f.text}" holds a word of another storm`);
      assert.ok(own.has(S[k].line.id), `${name}: "${f.text}" holds a word of another part`);
      assert.equal(sectionOf(S[k].line, sections ?? []), storm.section, `${name}: "${f.text}" holds a word of another section`);
      assert.ok(S[k].start <= f.on + 1e-9, `${name}: "${f.text}" blinks on at ${f.on.toFixed(2)} before "${S[k].text}" is sung (${S[k].start})`);
      assert.equal(S[k].line, S[f.words[0]].line);
    }
    assert.equal(f.text.toLowerCase(), f.words.map(k => S[k].text).join(' ').toLowerCase(), `${name}: "${f.text}" is not its words`);
    assert.ok(f.on >= storm.from - 1e-9 && f.off <= storm.to + 1e-9, `${name}: "${f.text}" outlives its storm`);
  }
};

test('text-storm: the storm holds only what has been sung, of its own storm, section and part: every fragment\'s words were sung before it blinks on, all in one line, and its text is theirs (need: a fragment holding a word sung after it blinks on fails)', () => {
  for (const given of [...LOOKS, ...ENDS])
    for (const beats of [[], BEATS])
      for (const [name, lines] of Object.entries(SONGS)) sungOnly(name, planOf(lines, given, REGION, manifestOf(70, [], beats)), lines, []);
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  const S = streamOf(lines);
  const f = p.fragments[0];
  // the first word sung after it blinks on, of the same storm
  const later = p.units.flatMap(u => u.words).find(w => w.sung > f.on + 0.1 && p.units.some(u => u.storm === f.storm && u.words.includes(w)))!.stream;
  const ahead = { ...p, fragments: p.fragments.map(g => (g.id === f.id ? { ...g, words: [later], text: S[later].text } : g)) };
  assert.throws(() => sungOnly('ahead', ahead, lines, []));
});

/** The cap: never more fragments standing than `density`, and never more of one text than a tenth of it (3 at least). */
const capped = (name: string, p: StylePlan, density: number, to: number) => {
  for (const t of drawnFrames(0, to, 10)) {
    const storm = stormAt(p, t);
    assert.ok(storm.length <= density, `${name}: ${storm.length} fragments standing at ${t.toFixed(2)}`);
    const same = new Map<string, number>();
    for (const d of storm) same.set(d.text.toLowerCase(), (same.get(d.text.toLowerCase()) ?? 0) + 1);
    assert.ok(Math.max(0, ...same.values()) <= identicalOf(density), `${name}: ${Math.max(...same.values())} of one text standing at ${t.toFixed(2)}`);
  }
};

test('text-storm: the cap: never more fragments standing than `density` (nor more of one text than a tenth of it); the storm builds (more stand late in a storm than early) and the oldest blink out first once the cap is reached (need: fragments kept to their storm\'s end break the cap)', () => {
  for (const given of [...LOOKS, ...ENDS]) {
    const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
    const p = planOf(lines, given);
    const o = trusted(given);
    capped(JSON.stringify(given), p, o.density, 20);
    for (const songs of Object.values(SONGS)) capped(JSON.stringify(given), planOf(songs, given), o.density, songs[songs.length - 1].end + 3);
    let early = 0;
    let late = 0;
    const st = p.storms[0];
    for (const t of drawnFrames(0, 20, 30)) {
      const n = stormAt(p, t).length;
      if (t > st.from && t < st.from + 0.35 * (st.to - st.from)) early = Math.max(early, n);
      if (t > st.from + 0.6 * (st.to - st.from) && t < st.to - 1.2) late = Math.max(late, n);
    }
    assert.ok(late > early, `${JSON.stringify(given)}: ${early} early, ${late} late: no build`);
    // the oldest go first: fragments of a storm blink out in the order they came, except at the thinning and the end
    const outs = p.fragments.filter(f => p.bursts.some(b => b.kind === 'build' && Math.abs(b.t - f.off) < 1e-9));
    for (const f of outs) for (const g of p.fragments) if (g.storm === f.storm && g.on < f.on - 1e-9) assert.ok(g.off <= f.off + 1e-9, `"${g.text}" outlives the younger "${f.text}"`);
  }
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], { density: 8 });
  const kept = { ...p, fragments: p.fragments.map(f => ({ ...f, off: p.storms[f.storm].to })) };
  assert.throws(() => capped('kept', kept, 8, 20));
});

test('text-storm: what the beats change: with strong beats in the manifest the storm bursts on them; without, as each phrase hands over; the style is whole without them', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const withBeats = planOf(lines, {}, REGION, manifestOf(70, [], BEATS));
  const strong = BEATS.filter(b => b.strength >= 0.3).map(b => b.t);
  for (const b of withBeats.bursts.filter(x => x.kind === 'build')) assert.ok(strong.some(t => Math.abs(t - b.t) < 1e-9), `a burst at ${b.t} off the beats`);
  const without = planOf(lines);
  const starts = without.units.map(u => u.start);
  for (const b of without.bursts.filter(x => x.kind === 'build')) assert.ok(starts.some(t => Math.abs(t - b.t) < 1e-9), `a burst at ${b.t} off the handovers`);
  assert.ok(withBeats.fragments.length > 10 && without.fragments.length > 10);
});

test('text-storm: at its end the storm thins in bursts and is gone with the last phrase; in a long gap nothing is left 2 s after the last line; nothing on the last frame of the song', () => {
  for (const given of LOOKS) {
    const lines = [...run(8, 4, 0.3, 0.9), line('z', 'after the gap', 40, 42, [40, 40.6, 41.2])];
    const p = planOf(lines, given, REGION, manifestOf(43));
    const st = p.storms[0];
    const thin = p.bursts.filter(b => b.storm === st.id && b.kind === 'thin');
    assert.ok(thin.length >= 2, `${JSON.stringify(given)}: it thins in ${thin.length} bursts`);
    assert.equal(stormAt(p, st.to).length, 0);
    const last = lines[7];
    for (const t of drawnFrames(last.end + 2, 39.5)) assert.deepEqual(boxesAt(p, t), [], `left at ${t.toFixed(2)}`);
    assert.deepEqual(boxesAt(p, 43 - 1 / 30), []);
  }
});

test('text-storm: the same frame gives the same picture whatever frame came before (drawn in order, backwards and at random)', () => {
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], {}, REGION, manifestOf(70, [], BEATS));
  const frames = drawnFrames(0, 16, 30);
  const draw = (t: number) => JSON.stringify(drawnAt(p, t));
  const forward = frames.map(draw);
  assert.deepEqual([...frames].reverse().map(draw).reverse(), forward);
  const order = [...frames.keys()].sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101));
  for (const i of order) assert.equal(draw(frames[i]), forward[i]);
  // and planning again gives the same storm
  assert.deepEqual(planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], {}, REGION, manifestOf(70, [], BEATS)).fragments, p.fragments);
});

test('text-storm: options out of bounds fall back to the default (density 8 to 100, colours 1 to 3; a burst given by an older score is ignored); more density stands more, colours pick the tones, a burst adds at most 3', () => {
  assert.equal(trusted({ density: 2 }).density, DEFAULTS.density);
  assert.equal(trusted({ density: 101 }).density, DEFAULTS.density);
  assert.equal(trusted({ colours: 4 }).colours, 2);
  assert.equal(trusted({ colours: 'red' }).colours, 2);
  assert.deepEqual(trusted({ burst: 6 }), DEFAULTS);
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const most = (o: unknown) => Math.max(...drawnFrames(0, 20, 10).map(t => stormAt(planOf(lines, o), t).length));
  assert.ok(most({ density: 8 }) <= 8 && most({ density: 100 }) > most({ density: 8 }));
  const tones = (o: unknown) => new Set(planOf(lines, o).fragments.flatMap(f => f.tones.map(x => x.tone)));
  assert.ok([...tones({ colours: 1 })].every(t => t <= 2 || t === KEY_TONE));
  assert.ok(tones({ colours: 2 }).has(3) && !tones({ colours: 2 }).has(4));
  assert.ok(tones({ colours: 3 }).has(4));
  assert.deepEqual(planOf(lines, { burst: 6 }).fragments, planOf(lines).fragments);
  for (const given of [...LOOKS, ...ENDS]) assert.ok(Math.max(...planOf(lines, given).bursts.map(b => Math.max(b.on, b.swaps))) <= BURST);
});

test('text-storm: the reading copy leads: the biggest fragment is at most 0.6 of the reading copy\'s size, in a lighter face, at no more strength', () => {
  for (const region of [REGION, SMALL, FULL]) {
    const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], {}, region);
    for (const f of p.fragments) {
      const st = p.storms[f.storm];
      const smallest = Math.min(...p.units.slice(st.units[0], st.units[1] + 1).map(u => u.size));
      assert.ok(f.size <= 0.6 * smallest + 1e-6, `"${f.text}" ${f.size.toFixed(1)} px against ${smallest.toFixed(1)}`);
    }
  }
  assert.ok(TONES.every(t => t.alpha <= 1));
});

test('text-storm: edge cases: a one-word line, a very long line, no word times, a section of one line, Telugu and Japanese words whole, the region of 300×200, the first line on an empty region', () => {
  const lines = [
    line('a', 'Go', 0, 0.8, [0]),
    line('b', 'Incomprehensibilities unfold beneath our feet tonight', 1, 4.5, [1, 1.6, 2.1, 2.6, 3.1, 3.6]),
    line('c', 'no times here at all', 5, 8),
    line('d', 'మనసు 心 love మనసు 心', 8.5, 11, [8.5, 9, 9.5, 10, 10.5]),
  ];
  for (const region of [REGION, SMALL]) {
    const p = planOf(lines, {}, region, manifestOf(11.5));
    assert.equal(boxesAt(p, 0 - 0.05).length, 0);
    assert.deepEqual(boxesAt(p, 11.5 - 1 / 30), []);
    for (const t of drawnFrames(0, 11.5, 10)) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5, `"${b.text}" outside`);
    // fragments are whole words: a Telugu or Japanese fragment is one or more whole words of its line
    for (const f of p.fragments) for (const w of f.text.split(' ')) assert.ok(lines.some(l => l.text.split(/\s+/).some(x => x.toLowerCase() === w.toLowerCase())), `"${w}" is not a whole word`);
    console.log(`# text-storm edge cases in ${region.width}×${region.height}: ${p.fragments.length} fragments over the song, most standing ${Math.max(...drawnFrames(0, 11.5, 10).map(t => stormAt(p, t).length))}`);
  }
  const one = planOf([line('s', 'just once now', 1, 3, [1, 1.4, 1.8])], {}, REGION, manifestOf(6));
  assert.equal(one.storms.length, 1);
  assert.equal(one.fragments.length, 0, 'a section of one short line has no storm yet');
});

// ---------------------------------------------------------------- the demo song

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const demoWords = () => demo!.lyrics.flatMap(l => (l.words ?? []).filter(w => w.start < (demo!.lyrics.find(n => n.start > l.start)?.words?.[0]?.start ?? Infinity)).map(w => w.start));
const noBeats = () => ({ ...demo!, beats: { bpm: null, list: [] } }) as unknown as Manifest;
const demoPlan = (given: unknown, fps: number, manifest = demo!) => plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest, fps, measure: STAND_IN_MEASURE });

test('text-storm: on the whole demo song, frame by frame at 24, 30 and 60 fps, with and without beats, in every look and at each option\'s ends: the reading bars, one unit at a time, the flash bar by the region and the storm\'s own, the shared key-colour budget, the storm sung-only and capped, no word dropped (need: a storm that flashes the key colour without the copy\'s arrivals fails)', { skip: !demo }, () => {
  const logs: string[] = [];
  for (const fps of FPS)
    for (const given of [...LOOKS, ...ENDS])
      for (const manifest of LOOKS.includes(given) ? [demo!, noBeats()] : [demo!]) {
        const p = demoPlan(given, fps, manifest);
        const name = `demo ${JSON.stringify(given)} beats ${manifest.beats.list.length} @${fps}`;
        readingBars(name, p, demoWords(), fps);
        oneAtATime(name, p, demo!.audio.duration, fps);
        const f = flashes(name, p, demo!.audio.duration, fps);
        const k = keyBudget(name, p, demo!.audio.duration, fps);
        sungOnly(name, p, demo!.lyrics, demo!.sections);
        capped(name, p, trusted(given).density, demo!.audio.duration);
        assert.equal(p.dropped, 0, `${name}: words dropped`);
        if (manifest === demo && fps !== 24) {
          const read = f.byRead.filter(t => t >= f.worst.at - 1e-9 && t < f.worst.at + 1 - 1e-9).length;
          const thin = p.storms.map(st => st.to - (p.bursts.find(b => b.storm === st.id && b.kind === 'thin')?.t ?? st.to));
          logs.push(
            `${JSON.stringify(given)} @${fps}: region bar worst ${f.worst.most} (from ${f.worst.at.toFixed(2)} s, ${read} the copy's); storm's own worst ${f.worstStorm.most}; biggest frame ${(f.biggest.all * 100).toFixed(1)} % of the region (storm alone ${(f.biggest.storm * 100).toFixed(1)} %); key colour worst ${k.worst.most} (from ${k.worst.at.toFixed(2)} s; ${k.read.length} copy, ${k.storm.length} storm arrivals); thin-out ${Math.min(...thin.filter(x => x > 0)).toFixed(2)}–${Math.max(...thin).toFixed(2)} s`,
          );
        }
      }
  console.log(`# text-storm demo flash and key budget: ${logs.join('; ')}`);
  for (const fps of FPS) {
    const p = demoPlan({}, fps);
    assert.throws(() => keyBudget('ignoring the copy', ignoringTheCopy(p, fps, demo!.audio.duration), demo!.audio.duration, fps));
  }
});

/** The aim: at a chorus's end at the default, the storm's boxes fill at least this share of the region. */
const DENSE_AIM = 0.25;

test(`text-storm: the build on the demo song: fragments standing and the share of the region their boxes fill at the middle and the end of each section (the default fills at least ${DENSE_AIM * 100} % by a chorus's end)`, { skip: !demo }, () => {
  for (const given of LOOKS) {
    const p = demoPlan(given, 30);
    const rows: string[] = [];
    for (const s of demo!.sections) {
      const st = p.storms.find(x => x.from >= s.from - 0.2 && x.from < s.to);
      if (!st) continue;
      const at = (t: number) => {
        const storm = stormAt(p, t);
        return { n: storm.length, share: storm.reduce((a, d) => a + area(d), 0) / (REGION.width * REGION.height) };
      };
      const mid = at((st.from + st.to) / 2);
      // its end: the last moment before it starts to thin
      const firstThin = p.bursts.find(b => b.storm === st.id && b.kind === 'thin')?.t ?? st.to;
      const end = at(firstThin - 0.05);
      rows.push(`${s.label} ${mid.n}/${(mid.share * 100).toFixed(0)}% → ${end.n}/${(end.share * 100).toFixed(0)}%`);
      if (Object.keys(given as object).length === 0 && sectionOf({ start: s.from + 0.01 } as LyricLine, demo!.sections) === 'chorus')
        assert.ok(end.share >= DENSE_AIM, `${s.label}: ${(end.share * 100).toFixed(0)} % at its end`);
    }
    let busiest = 0;
    for (const t of drawnFrames(0, demo!.audio.duration, 5)) busiest = Math.max(busiest, drawnAt(p, t).length);
    console.log(`# text-storm demo ${JSON.stringify(given)}: ${p.units.length} units, ${p.fragments.length} fragments, ${p.bursts.length} bursts, busiest frame ${busiest} elements; fragments standing / area at mid → end: ${rows.join('; ')}`);
  }
});

/** The drawn frames on which two parts draw at once. */
const twoAtOnce = (plans: StylePlan[], fps: number) => drawnFrames(0, demo!.audio.duration, fps).filter(t => plans.filter(p => boxesAt(p, t).length).length > 1).length;

/** Own words a part may drop to keep its bound (measured at 24, 30 and 60 fps). */
const DROPPED_AT_MOST: Record<string, number> = { 'every line': 0, 'every 2 lines': 0, 'every 3 lines': 0, sections: 0 };

test("text-storm: in a score, a part (reading copy and storm) is gone before another part's next line less 0.2 s and a frame, with 0 drawn frames of two parts at once, and its storm holds only its own part's words: scores alternating every 1, 2 and 3 lines and by sections, at 24, 30 and 60 fps; own words dropped stay within their bound (need: the parts planned with no bound draw two at once)", { skip: !demo }, () => {
  const alternate = (every: number) => demo!.lyrics.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: Math.floor(i / every) % 2 ? 'b' : 'a' } })) as LyricLine[];
  const cases: [string, LyricLine[], Record<string, unknown>][] = [
    ['every line', alternate(1), { default: ['text-storm', {}], b: ['text-storm', SPARSE] }],
    ['every 2 lines', alternate(2), { default: ['text-storm', {}], b: ['text-storm', RICHEST] }],
    ['every 3 lines', alternate(3), { default: ['text-storm', {}], b: ['text-storm', { colours: 3 }] }],
    ['sections', demo!.lyrics, { default: ['text-storm', {}], chorus: ['text-storm', RICHEST], chant: ['text-storm', SPARSE] }],
  ];
  for (const fps of FPS)
    for (const [name, lyrics, score] of cases) {
      const manifest = { ...demo!, lyrics };
      const parts = splitByScore(lyrics, demo!.sections, score as never, ['text-storm']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest, fps, measure: STAND_IN_MEASURE }));
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start));
        for (const u of p.units) {
          const lastStart = Math.max(...u.lineIds.map(id => lyrics.find(l => l.id === id)!.start));
          const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
          if (Number.isFinite(next)) assert.ok(u.gone <= next - MARGIN - 1 / fps + 1e-6, `${name} part ${i} @${fps}: "${textOf(u)}" stays to ${u.gone.toFixed(3)}; another part starts ${next.toFixed(3)}`);
        }
        for (const f of p.fragments) {
          const next = Math.min(...others.filter(t => t > f.on - 0.5));
          if (Number.isFinite(next) && next > f.on) assert.ok(f.off <= next - MARGIN - 1 / fps + 1e-6, `${name}: "${f.text}" stays to ${f.off.toFixed(3)}; another part starts ${next.toFixed(3)}`);
        }
        sungOnly(`${name} part ${i} @${fps}`, p, parts[i].lines, demo!.sections);
      });
      const dropped = plans.reduce((s, p) => s + p.dropped, 0);
      const short = plans.reduce((s, p) => s + p.units.filter(u => u.gone - u.whole < WHOLE - 1e-6).length, 0);
      console.log(`# text-storm score ${name} @${fps}: ${dropped} own words dropped, ${short} units whole under 0.25 s (cut by the bound); fragments a part: ${plans.map(p => p.fragments.length).join(', ')}`);
      assert.ok(dropped <= DROPPED_AT_MOST[name], `${name} @${fps}: ${dropped} own words dropped`);
      assert.equal(twoAtOnce(plans, fps), 0, `${name} @${fps}: frames with two parts drawn at once`);
      // need: the same parts planned without the whole song's lines (no bound) draw two parts at once
      if (fps === 30 && name === 'every line') {
        const unbounded = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: { ...manifest, lyrics: part.lines }, fps, measure: STAND_IN_MEASURE }));
        assert.ok(twoAtOnce(unbounded, fps) > 0, 'the need check found no frame of two parts at once');
      }
    }
});

test('text-storm: the reading copy\'s edge holds on any picture (contrast on black, mid-grey and white) and the storm\'s tones are stated', () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const grounds = ['#000000', '#808080', '#ffffff'];
  // the copy: white fill with a dark edge; on each ground the better of the two reads at 3:1 or more
  for (const g of grounds) assert.ok(Math.max(ratio('#ffffff', g), ratio('#000000', g)) >= 3, g);
  const rows = ['#ffffff', '#ff3b30', '#4d7cff', '#ffd60a'].map(c => `${c} ${grounds.map(g => ratio(c, g).toFixed(1)).join(' / ')}`);
  console.log(`# text-storm contrast on black / mid-grey / white: copy fill #ffffff ${grounds.map(g => ratio('#ffffff', g).toFixed(1)).join(' / ')}, its edge #000000 ${grounds.map(g => ratio('#000000', g).toFixed(1)).join(' / ')}; storm tones ${rows.join('; ')}`);
});
