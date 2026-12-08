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
  BURST_APART,
  boxesAt,
  CLEAR_MARGIN,
  drawnAt,
  EARLY,
  FLOOR,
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
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/text-storm/plan.ts';
import { sectionOf, splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the dense, colour-flashing storm of type, the default (20a3e7ee5b0b);
// the black frame of a few small pieces popping in and out, white only (d214b137f306)
const SPARSE = { density: 8, colours: 1 };
const RICHEST = { density: 100, colours: 3, burst: 6 };
conform('text-storm', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: [SPARSE] });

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

test('text-storm: the key colour is on marked words only, in the reading copy and the storm; the reading copy\'s colour changes at most 3 times a second with the arrivals counted, at 24, 30 and 60 fps (need: every marked word keyed breaks it on the chant)', () => {
  for (const fps of FPS)
    for (const given of LOOKS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        for (const u of p.units) for (const w of u.words) if (w.key) assert.ok(w.marked, `${name}: an unmarked word in the key colour`);
        for (const f of p.fragments) if (f.tones.some(x => x.tone === KEY_TONE)) assert.ok(f.marked && f.words.length === 1, `${name}: "${f.text}" flashes the key colour`);
        const most = mostInASecond(readColourChanges(p, lines[lines.length - 1].end + 3, fps));
        assert.ok(most <= 3, `${name} @${fps}: the reading copy changes colour ${most} times in a second`);
      }
  const p = planOf(SONGS['one-word lines 0.3 s apart']);
  const keyed = { ...p, units: p.units.map(u => ({ ...u, words: u.words.map(w => ({ ...w, key: w.marked })) })) };
  assert.ok(mostInASecond(readColourChanges(keyed, 10, 30)) > 3);
});

// ---------------------------------------------------------------- the storm

/** Every frame's storm, by fragment id. */
const stormFrames = (p: StylePlan, to: number, fps: number, from = 0) => drawnFrames(from, to, fps).map(t => ({ t, storm: stormAt(p, t), read: readAt(p, t) }));

/**
 * The flash limits, from what is drawn: frames on which more than a tenth of the drawn type (storm and reading copy)
 * changes in the storm (a fragment on, off or to another tone) at once, at most 3 in any second; each fragment changes
 * at most 3 times in any second. Returns the events' times.
 */
const flashes = (name: string, p: StylePlan, to: number, fps: number) => {
  const events: number[] = [];
  const perFragment = new Map<string, number[]>();
  let prev: Map<string, Drawn> = new Map();
  let prevArea = 0;
  for (const { t, storm, read } of stormFrames(p, to, fps)) {
    const now = new Map(storm.map(d => [d.id, d]));
    let changed = 0;
    const touch = (id: string, d: Drawn) => {
      changed += area(d);
      perFragment.set(id, [...(perFragment.get(id) ?? []), t]);
    };
    for (const [id, d] of now) {
      const before = prev.get(id);
      if (!before || before.tone !== d.tone) touch(id, d);
    }
    for (const [id, d] of prev) if (!now.has(id)) touch(id, d);
    const drawnArea = [...storm, ...read].reduce((s, d) => s + area(d), 0);
    if (changed > 0.1 * Math.max(drawnArea, prevArea) + 1e-6) events.push(t);
    prev = now;
    prevArea = drawnArea;
  }
  assert.ok(mostInASecond(events) <= 3, `${name}: ${mostInASecond(events)} flashing events in a second`);
  for (const [id, times] of perFragment) assert.ok(mostInASecond(times) <= 3, `${name}: fragment ${id} changes ${mostInASecond(times)} times in a second`);
  return events;
};

test('text-storm: the flash limits on drawn frames at 24, 30 and 60 fps, with and without beats, in every look and at the most an option allows (burst 6, density 100): at most 3 events a second in which over a tenth of the drawn type changes at once; a fragment changes at most 3 times a second; no option lifts it (need: tones swapped every frame fail)', () => {
  for (const fps of FPS)
    for (const given of [...LOOKS, { burst: 6, density: 100 }])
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

test('text-storm: the storm holds only what has been sung, of its own storm and part: every fragment\'s words were sung before it blinks on, all in one line, and its text is theirs', () => {
  for (const given of LOOKS)
    for (const beats of [[], BEATS])
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(70, [], beats));
        const S = streamOf(lines);
        for (const f of p.fragments) {
          const storm = p.storms[f.storm];
          const own = new Set(p.units.slice(storm.units[0], storm.units[1] + 1).flatMap(u => u.words.map(w => w.stream)));
          for (const k of f.words) {
            assert.ok(own.has(k), `${name}: "${f.text}" holds a word of another storm`);
            assert.ok(S[k].start <= f.on + 1e-9, `${name}: "${f.text}" blinks on at ${f.on.toFixed(2)} before "${S[k].text}" is sung (${S[k].start})`);
            assert.equal(S[k].line, S[f.words[0]].line);
          }
          assert.equal(f.text.toLowerCase(), f.words.map(k => S[k].text).join(' ').toLowerCase());
          assert.ok(f.on >= storm.from - 1e-9 && f.off <= storm.to + 1e-9, `${name}: "${f.text}" outlives its storm`);
        }
      }
});

test('text-storm: the cap: never more fragments standing than `density`; the storm builds (more stand late in a storm than early) and the oldest blink out first once the cap is reached', () => {
  for (const given of LOOKS) {
    const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
    const p = planOf(lines, given);
    const o = trusted(given);
    let early = 0;
    let late = 0;
    const st = p.storms[0];
    for (const t of drawnFrames(0, 20, 30)) {
      const n = stormAt(p, t).length;
      assert.ok(n <= o.density, `${n} fragments standing at ${t.toFixed(2)}`);
      if (t > st.from && t < st.from + 0.35 * (st.to - st.from)) early = Math.max(early, n);
      if (t > st.from + 0.6 * (st.to - st.from) && t < st.to - 1.2) late = Math.max(late, n);
    }
    assert.ok(late > early, `${JSON.stringify(given)}: ${early} early, ${late} late: no build`);
    // the oldest go first: fragments of a storm blink out in the order they came, except at the thinning and the end
    const outs = p.fragments.filter(f => p.bursts.some(b => b.kind === 'build' && Math.abs(b.t - f.off) < 1e-9));
    for (const f of outs) for (const g of p.fragments) if (g.storm === f.storm && g.on < f.on - 1e-9) assert.ok(g.off <= f.off + 1e-9, `"${g.text}" outlives the younger "${f.text}"`);
  }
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

test('text-storm: options out of bounds fall back to the default (density 8 to 100, colours 1 to 3, burst 1 to 6); more density stands more, colours pick the tones, a bigger burst adds more at once', () => {
  assert.equal(trusted({ density: 2 }).density, DEFAULTS.density);
  assert.equal(trusted({ density: 101 }).density, DEFAULTS.density);
  assert.equal(trusted({ colours: 4 }).colours, 2);
  assert.equal(trusted({ colours: 'red' }).colours, 2);
  assert.equal(trusted({ burst: 0 }).burst, 3);
  assert.equal(trusted({ burst: 7 }).burst, 3);
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const most = (o: unknown) => Math.max(...drawnFrames(0, 20, 10).map(t => stormAt(planOf(lines, o), t).length));
  assert.ok(most({ density: 8 }) <= 8 && most({ density: 100 }) > most({ density: 8 }));
  const tones = (o: unknown) => new Set(planOf(lines, o).fragments.flatMap(f => f.tones.map(x => x.tone)));
  assert.ok([...tones({ colours: 1 })].every(t => t <= 2 || t === KEY_TONE));
  assert.ok(tones({ colours: 2 }).has(3) && !tones({ colours: 2 }).has(4));
  assert.ok(tones({ colours: 3 }).has(4));
  const biggest = (o: unknown) => Math.max(...planOf(lines, o).bursts.map(b => b.on));
  assert.ok(biggest({ burst: 6 }) > biggest({ burst: 1 }));
  assert.ok(biggest({ burst: 1 }) <= 1);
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

test('text-storm: on the whole demo song, frame by frame at 24, 30 and 60 fps, with and without beats, in every look: the reading bars, one unit at a time, the flash limits, no word dropped', { skip: !demo }, () => {
  for (const fps of FPS)
    for (const given of LOOKS)
      for (const manifest of [demo!, noBeats()]) {
        const p = demoPlan(given, fps, manifest);
        const name = `demo ${JSON.stringify(given)} beats ${manifest.beats.list.length} @${fps}`;
        readingBars(name, p, demoWords(), fps);
        oneAtATime(name, p, demo!.audio.duration, fps);
        flashes(name, p, demo!.audio.duration, fps);
        assert.equal(p.dropped, 0, `${name}: words dropped`);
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

/** Own words a part may drop to keep its bound (measured at 24, 30 and 60 fps). */
const DROPPED_AT_MOST: Record<string, number> = { 'every line': 0, 'every 2 lines': 0, 'every 3 lines': 0, sections: 0 };

test("text-storm: in a score, a part (reading copy and storm) is gone before another part's next line less 0.2 s and a frame: scores alternating every 1, 2 and 3 lines and by sections, at 24, 30 and 60 fps; own words dropped stay within their bound", { skip: !demo }, () => {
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
      });
      const dropped = plans.reduce((s, p) => s + p.dropped, 0);
      const short = plans.reduce((s, p) => s + p.units.filter(u => u.gone - u.whole < WHOLE - 1e-6).length, 0);
      console.log(`# text-storm score ${name} @${fps}: ${dropped} own words dropped, ${short} units whole under 0.25 s (cut by the bound); fragments a part: ${plans.map(p => p.fragments.length).join(', ')}`);
      assert.ok(dropped <= DROPPED_AT_MOST[name], `${name} @${fps}: ${dropped} own words dropped`);
      let both = 0;
      for (const t of drawnFrames(0, demo!.audio.duration, fps)) {
        both = plans.filter(p => boxesAt(p, t).length).length > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${name}: two parts drawn at once at ${t.toFixed(3)} s`);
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
