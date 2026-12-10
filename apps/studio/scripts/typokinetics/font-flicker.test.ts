// font-flicker's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (each letter's face, slot and pose at frames on the video's grid).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf, SETS, type Face } from '../../src/typokinetics/font-flicker/options.ts';
import {
  boxesAt,
  CAP,
  FAST_CAP,
  FLOOR,
  MARGIN,
  plan,
  poseAt,
  SCRAP_PASSES,
  SCRAP_SHARE,
  shadowOf,
  STAND_IN_WIDTH,
  SYMBOL_FOR,
  trusted,
  WHOLE,
  type Drawn,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/font-flicker/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default is 3d36488dfc68 (each letter its own face, size and slant, swapping on the beat); its
// symbol is { symbol: true }; 4248143e53b8 is one word flicking thin to black at its entrance and holding thin; 0c7c1304f5c3
// is the clean black word swapping with ransom cut-out letters on the beat; and the other reaches of the options (the
// heavy faces only, every other beat, the fast rate that flickers)
const VARIANTS = [
  { symbol: true },
  { flick: 'word', faces: 'thin-black', rate: 'still' },
  { ransom: true },
  { faces: 'heavy', rate: 'slow', caps: false },
  { rate: 'fast' },
];
conform('font-flicker', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const beatsEvery = (step: number, until = 60) => Array.from({ length: Math.floor(until / step) }, (_, k) => ({ t: k * step, strength: 0.5 }));
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats = beatsEvery(0.5, duration)) =>
  ({ lyrics, beats: { bpm: null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames drawn from `from` to `to` at `fps`, the frames falling `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, fps = FPS, phase = 0) => {
  const first = Math.ceil((from - phase) * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * fps - 1e-6) - first) }, (_, i) => (first + i) / fps + phase);
};
const mine = (p: StylePlan, u: Unit, t: number) => poseAt(p, t).filter(d => d.unit === u.id);
/** A unit is whole at t: every letter drawn, as itself (no symbol), its entrance over. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const d = mine(p, u, t);
  return d.length === u.letters.length && d.every(x => x.settled && !x.symbol);
};
/** When a unit is first drawn, when it is first whole, and how long it stands whole, counted in frames drawn. */
const measured = (p: StylePlan, u: Unit, fps = FPS, phase = 0) => {
  let first = Infinity;
  let wholeFrom = Infinity;
  let frames = 0;
  for (const t of drawnFrames(Math.max(0, u.start - 0.3), u.gone + 0.2, fps, phase)) {
    const d = mine(p, u, t);
    if (first === Infinity && d.length) first = t;
    if (isWhole(p, u, t)) {
      if (wholeFrom === Infinity) wholeFrom = t;
      frames++;
    }
  }
  return { first, wholeFrom, wholeFor: frames / fps };
};
/** What a unit's letters look like at a frame: face, size, slant, scrap and symbol of each letter shown. */
const lookOf = (ds: Drawn[]) => ds.map(d => `${d.letter}:${d.face}:${d.size.toFixed(2)}:${d.skew.toFixed(2)}:${d.tile?.paper ?? ''}:${d.symbol}`).join('|');
/**
 * The moments the look changes, read frame by frame from what is drawn: a frame whose letters (the same letters, of
 * the same unit) are drawn differently from the frame before. Letters appearing, dropping out, or a unit cut to the
 * next are not changes of the look.
 */
const lookChanges = (p: StylePlan, from: number, to: number, fps = FPS, phase = 0) => {
  const out: { t: number; unit: string }[] = [];
  let prev: { unit: string; letters: string; look: string } | null = null;
  for (const t of drawnFrames(from, to, fps, phase)) {
    const ds = poseAt(p, t);
    const units = [...new Set(ds.map(d => d.unit))];
    if (units.length !== 1) {
      prev = null;
      continue;
    }
    const now = { unit: units[0], letters: ds.map(d => d.letter).join(), look: lookOf(ds) };
    if (prev && prev.unit === now.unit && prev.letters === now.letters && prev.look !== now.look) out.push({ t, unit: now.unit });
    prev = now;
  }
  return out;
};
/** Over `cap` changes in any one second: the first second that has them, or null. */
const overCap = (times: number[], cap: number) => {
  for (let a = 0, b = 0; a < times.length; a++) {
    while (b < times.length && times[b] < times[a] + 1 - 1e-9) b++;
    if (b - a > cap) return times[a];
  }
  return null;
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
  'the demo pace (a word every 0.1 to 0.45 s)': (() => {
    const gaps = [0.22, 0.1, 0.45, 0.3, 0.12, 0.28, 0.1, 0.36, 0.2, 0.42, 0.14];
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 6; i++) {
      const g = gaps.slice(i, i + 4);
      const times = [t, t + g[0], t + g[0] + g[1], t + g[0] + g[1] + g[2]];
      lines.push(line(`d${i}`, 'cross on a chain', t, times[3] + 0.3, times));
      t = times[3] + 0.55;
    }
    return lines;
  })(),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};

/** Every bar a unit is held to, read from what is drawn; [] when it holds them all. */
const barProblems = (p: StylePlan, name: string, fps = FPS, phase = 0) => {
  const problems: string[] = [];
  const late: number[] = [];
  for (const u of p.units) {
    const m = measured(p, u, fps, phase);
    const text = u.words.map(w => w.text).join(' ');
    const lateness = m.first - u.words[0].sung;
    late.push(lateness);
    if (lateness > 0.2 + 1e-6 || lateness < -0.2 - 1e-6) problems.push(`${name}: "${text}" first drawn ${lateness.toFixed(3)} s from its first word`);
    if (m.wholeFrom > u.words[u.words.length - 1].sung + 0.2 + 1e-6) problems.push(`${name}: "${text}" readable only at ${m.wholeFrom.toFixed(3)} s`);
    if (m.wholeFor < WHOLE - 1e-6) problems.push(`${name}: "${text}" whole for ${m.wholeFor.toFixed(3)} s in drawn frames`);
    for (const w of u.words) if (u.start < w.sung - 0.4 - 1e-6) problems.push(`${name}: "${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
  }
  // the last unit is no later than the third (within the frame the grid rounds each first frame up to)
  if (late.length > 3 && late[late.length - 1] > late[2] + 1 / fps + 1e-6) problems.push(`${name}: lateness grows along the run`);
  return problems;
};

for (const given of LOOKS)
  for (const [name, lines] of Object.entries(SONGS))
    test(`font-flicker (${JSON.stringify(given)}): ${name}: every unit drawn within 0.2 s of its first word, readable by 0.2 s after its last, whole 0.25 s in drawn frames, one unit at a time`, () => {
      for (const fps of [24, 30, 60])
        for (const phase of [0, 0.37 / fps]) {
          const p = planOf(lines, given, REGION, manifestOf(), fps);
          const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
          for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${name}: the word sung at ${w.start} is never drawn`);
          assert.deepEqual(barProblems(p, `${name} at ${fps} fps, phase ${phase.toFixed(3)}`, fps, phase), []);
          for (const t of drawnFrames(0, lines[lines.length - 1].end + 3, fps, phase))
            assert.ok(new Set(poseAt(p, t).map(d => d.unit)).size <= 1, `two units drawn at ${t.toFixed(3)} s`);
        }
    });

test('font-flicker: at most 3 changes of the look in any second (across the screen and per unit), with beats every 0.1 s; the fast rate at most 8', () => {
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries({ ...SONGS, 'one long held word': [line('h', 'forever', 1, 9, [1])] })) {
      const cap = trusted(optionsOf(given)).rate === 'fast' ? FAST_CAP : CAP;
      for (const beats of [beatsEvery(0.1), beatsEvery(0.5), []]) {
        const p = planOf(lines, given, REGION, manifestOf(60, [], beats));
        for (const phase of [0, 0.013]) {
          const changes = lookChanges(p, 0, 60, FPS, phase);
          const all = changes.map(c => c.t);
          assert.equal(overCap(all, cap), null, `${JSON.stringify(given)} ${name}, ${beats.length} beats: over ${cap} changes across the screen in the second from ${overCap(all, cap)}`);
          for (const u of p.units) assert.equal(overCap(changes.filter(c => c.unit === u.id).map(c => c.t), cap), null, `unit ${u.id}`);
        }
      }
    }
});

test('font-flicker: the flicker shows: a held word swaps on the beat (on a steady 0.5 s grid with no beats); the still rate holds after its entrance flick', () => {
  const held = [line('h', 'forever', 1, 7, [1])];
  for (const beats of [beatsEvery(0.5), []]) {
    const p = planOf(held, {}, REGION, manifestOf(20, [], beats));
    const changes = lookChanges(p, 0, 10).map(c => c.t);
    assert.ok(changes.length >= 8, `${beats.length} beats: only ${changes.length} changes over a 6 s word`);
    const gaps = changes.slice(1).map((t, i) => t - changes[i]);
    assert.ok(Math.min(...gaps) >= 0.3 - 1e-6, `swaps ${gaps.map(g => g.toFixed(2)).join(', ')} apart`);
  }
  const still = planOf(held, { flick: 'word', faces: 'thin-black', rate: 'still' });
  const changes = lookChanges(still, 0, 10).map(c => c.t);
  assert.equal(changes.length, 1, `the still rate changed ${changes.length} times`);
  const u = still.units[0];
  // it flicks in black and holds thin
  assert.ok(mine(still, u, u.start).every(d => d.face === 'black'));
  assert.ok(mine(still, u, u.whole + 1).every(d => d.face === 'thin'));
  // the entrance itself is about 0.15 s, letters appearing one by one over its first half
  assert.ok(u.whole - u.start <= 0.15 + 1e-9 && u.whole - u.start >= 0.1);
  const appear = u.letters.map(l => l.appear);
  assert.ok(new Set(appear).size > 1 && Math.max(...appear) <= u.start + (u.whole - u.start) / 2 + 1e-9);
});

test('font-flicker: every face is the word: in every drawn frame each letter is its own letter, in a face of the set, and keeps its slot', () => {
  for (const given of LOOKS) {
    const o = trusted(optionsOf(given));
    const allowed = new Set<Face | null>(o.ransom ? SETS.mixed : SETS[o.faces]);
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      const centres = new Map<string, number>();
      for (const t of drawnFrames(0, 40)) {
        for (const d of poseAt(p, t)) {
          const u = p.units.find(x => x.id === d.unit)!;
          const word = u.words[d.word].text;
          assert.ok(word.includes(d.text), `${name}: "${d.text}" drawn for the word "${word}"`);
          assert.equal(u.letters[d.letter].text, d.text);
          assert.ok(allowed.has(d.face), `${JSON.stringify(given)}: face ${d.face}`);
          const key = `${d.unit}:${d.letter}`;
          // the slot's centre never moves, whatever face, size or slant the letter takes
          const c = d.x + d.w / 2;
          if (!centres.has(key)) centres.set(key, c);
          assert.ok(Math.abs(centres.get(key)! - c) < 1e-6, `${name}: letter ${key} moved from ${centres.get(key)!.toFixed(2)} to ${c.toFixed(2)} at ${t.toFixed(2)} s`);
        }
      }
    }
  }
});

test('font-flicker: inside the region with the widest face, in a narrow region, a wide one and 300 × 200; a very long word and an 8-word line', () => {
  const regions: Region[] = [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 700, y: 100, width: 360, height: 900 }, { x: 0, y: 700, width: 1920, height: 300 }, { x: 810, y: 440, width: 300, height: 200 }];
  const lines = [
    line('a', 'I', 1, 1.8, [1]),
    line('b', 'Pneumonoultramicroscopicsilicovolcanoconiosis', 2, 4, [2]),
    line('c', 'one two three four five six seven eight nine', 4.5, 7, [4.5, 4.62, 4.74, 4.86, 4.98, 5.1, 5.22, 5.34, 5.46]),
    line('d', 'WWWWMMMM mmmm', 7.5, 10, [7.5, 8.5]),
  ];
  for (const given of LOOKS)
    for (const region of regions) {
      const p = planOf(lines, given, region);
      for (const t of drawnFrames(0, 12)) {
        for (const d of poseAt(p, t)) {
          for (const b of [d, ...(d.tile ? [d.tile] : [])])
            assert.ok(
              b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
              `${JSON.stringify(given)} ${JSON.stringify(region)}: "${d.text}" in ${d.face} at ${t.toFixed(2)} s outside`,
            );
        }
        // whatever face each letter is in, no two letters of a row lie on top of each other
        const ds = poseAt(p, t);
        for (let i = 0; i < ds.length; i++)
          for (let j = i + 1; j < ds.length; j++) {
            const [a, b] = [ds[i], ds[j]];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            assert.ok(ox <= 0.35 * Math.min(a.w, b.w) + 0.5 || oy <= 0.2 * Math.min(a.h, b.h), `"${a.text}" and "${b.text}" pile up at ${t.toFixed(2)} s`);
          }
      }
      // never under the floor, except a word that fits nowhere else
      for (const u of p.units) if (!u.words.some(w => w.text.length > 20)) assert.ok(u.size >= FLOOR * Math.min(region.width, region.height) - 1e-6, `${u.id} at ${u.size}`);
    }
});

test('font-flicker: a wide face is drawn smaller than its own size, so the slots stay close and each face is still the word', () => {
  const p = planOf([line('a', 'thunder', 1, 3, [1])]);
  const u = p.units[0];
  assert.ok(u.faceScale.black! < 1 && u.faceScale.condensed === 1, JSON.stringify(u.faceScale));
  // the slot fits the letter in every face it can take
  for (const l of u.letters) for (const f of p.faces) assert.ok(l.widths[f]! * u.faceScale[f]! <= l.slot + 1e-6);
  assert.ok(STAND_IN_WIDTH.black > STAND_IN_WIDTH.condensed);
});

test("font-flicker: a part's last unit is gone before the next line of another part, less 0.2 s and a frame, checked with splitByScore on drawn frames", () => {
  const F = 1 / FPS;
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'font-flicker', chorus: 'other' } as never, ['font-flicker', 'other']);
      const own = parts.find(x => x.id === 'font-flicker')!;
      const p = plan({ lines: own.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      const lastDrawn = drawnFrames(0, chorus + 2).filter(t => mine(p, last, t).length).at(-1)!;
      assert.ok(lastDrawn < bound + 1e-6 || lastDrawn <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${JSON.stringify(given)}: drawn until ${lastDrawn.toFixed(2)} s, past the bound ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room}: whole for ${m.wholeFor.toFixed(2)} s`);
      for (const t of drawnFrames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(lastDrawn < bound + 1e-6);
      const free = plan({ lines: own.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20), fps: FPS, measure: STAND_IN_MEASURE });
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound, 'with no other part it stays longer');
    }
});

test('font-flicker: a slow line keeps something on screen until it ends; a line ending in a gap drops its letters out one by one', () => {
  for (const given of LOOKS) {
    const lines = [line('s', 'hold this slowly', 1, 8, [1, 3.5, 6]), line('n', 'next', 12, 13, [12])];
    const p = planOf(lines, given);
    for (const t of drawnFrames(1.2, 8)) assert.ok(boxesAt(p, t).length, `${JSON.stringify(given)}: nothing at ${t.toFixed(2)} s of the slow line`);
    const last = p.units.find(u => u.lineIds.includes('s') && u.words.some(w => w.text.toLowerCase() === 'slowly'))!;
    assert.ok(last.gone > last.exit, 'the letters drop out over time');
    const counts = drawnFrames(last.exit - 0.05, last.gone + 0.05).map(t => mine(p, last, t).length);
    assert.ok(new Set(counts).size > 2, `letters drop one by one: ${counts.join(',')}`);
    assert.ok(last.gone - last.exit <= 0.2 + 1e-9);
  }
});

test('font-flicker: edge cases: no word times, one word a line, an empty line, overlapping lines, 24 and 60 fps, no beats, a tiny region', () => {
  const lines = [line('a', 'go', 1, 1.6), line('b', '', 1.7, 1.8), line('c', 'the first of two lines', 2, 5), line('d', 'comes early', 4, 6)];
  for (const given of LOOKS)
    for (const fps of [24, 60])
      for (const region of [REGION, { x: 810, y: 440, width: 300, height: 200 }]) {
        const p = planOf(lines, given, region, manifestOf(10, [], []), fps);
        assert.ok(p.units.length >= 4);
        for (const t of drawnFrames(0, 10, fps)) boxesAt(p, t);
        assert.deepEqual(boxesAt(p, 10 - 1 / fps), []);
      }
});

test('font-flicker: a word in a script the faces lack is one piece in the fallback face and never swaps', () => {
  const p = planOf([line('t', 'మనసు love 心', 1, 6, [1, 2.5, 4])]);
  const te = p.units.flatMap(u => u.letters).filter(l => !l.native);
  assert.deepEqual(te.map(l => l.text), ['మనసు', '心']);
  for (const t of drawnFrames(0, 8)) for (const d of poseAt(p, t)) if (d.text === 'మనసు' || d.text === '心') assert.equal(d.face, null);
  const lat = p.units.find(u => u.words[0].text === 'LOVE')!;
  assert.ok(lat.letters.every(l => l.native));
});

test('font-flicker: the symbol comes only with the option, on a marked word, after the word has been whole, for a moment, then the letter is back', () => {
  const lines = [line('a', 'the word loud', 1, 6, [1, 1.6, 2.2], 'the word <b>loud</b>'), line('b', 'plain words here', 7, 11, [7, 8, 9])];
  const off = planOf(lines);
  for (const t of drawnFrames(0, 12)) assert.ok(poseAt(off, t).every(d => !d.symbol));
  const on = planOf(lines, { symbol: true });
  const shown = drawnFrames(0, 12).flatMap(t => poseAt(on, t).filter(d => d.symbol).map(d => ({ t, d })));
  assert.ok(shown.length, 'the symbol never shows');
  for (const { t, d } of shown) {
    const u = on.units.find(x => x.id === d.unit)!;
    assert.ok(u.words[d.word].key, 'only on a marked word');
    assert.equal(d.text, 'O', 'the round letter takes it');
    assert.ok(t >= u.whole + 0.3 - 1e-6);
  }
  const times = shown.map(s => s.t);
  assert.ok(Math.max(...times) - Math.min(...times) <= SYMBOL_FOR + 1e-6);
  const u = on.units.find(x => x.id === shown[0].d.unit)!;
  const after = drawnFrames(Math.max(...times) + 0.05, u.exit - 0.01).filter(t => isWhole(on, u, t));
  assert.ok(after.length / FPS >= WHOLE - 1e-6, 'the word is whole again afterwards');
});

test('font-flicker: ransom letters each sit on their own paper scrap, only with the option, and swap with the clean word', () => {
  const lines = [line('a', 'mixed one', 1, 5, [1, 2.5])];
  const plain = planOf(lines);
  for (const t of drawnFrames(0, 6)) assert.ok(poseAt(plain, t).every(d => !d.tile));
  const p = planOf(lines, { ransom: true });
  const states = drawnFrames(0, 6).map(t => poseAt(p, t)).filter(ds => ds.length);
  assert.ok(states.some(ds => ds.every(d => d.tile)), 'never all cut-out');
  assert.ok(states.some(ds => ds.every(d => !d.tile && d.face === 'black')), 'never the clean black word');
  for (const ds of states) for (const d of ds) if (d.tile) assert.ok(d.tile.x <= d.x + d.w && d.tile.x + d.tile.w >= d.x, 'a scrap sits behind its own letter');
});

test('font-flicker: only a marked word takes the key colour, at most 3 colour changes a second', () => {
  const marked = run(20, 2, 0.25, 0.25).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS) {
    const p = planOf(marked, given);
    const changes: number[] = [];
    let prev = '';
    for (const t of drawnFrames(0, 22)) {
      const ds = poseAt(p, t);
      for (const d of ds) if (d.key) assert.ok(p.units.find(u => u.id === d.unit)!.words[d.word].key);
      const now = [...new Set(ds.filter(d => d.key).map(d => d.unit))].join();
      if (now !== prev) changes.push(t);
      prev = now;
    }
    assert.equal(overCap(changes, 3), null);
    assert.ok(p.units.some(u => u.keyColour));
  }
});

test('font-flicker: each look draws differently (faces, scraps, symbol, rate)', () => {
  const lines = [line('a', 'the word loud', 1, 6, [1, 1.6, 2.2], 'the word <b>loud</b>')];
  const sig = (given: unknown) =>
    drawnFrames(0, 7)
      .map(t => lookOf(poseAt(planOf(lines, given), t)))
      .join('/');
  const seen = LOOKS.map(sig);
  assert.equal(new Set(seen).size, seen.length, 'two looks draw the same');
});

/** What is wrong with the scraps as drawn, frame by frame: passes starting in any second, and their share of any 2 s. */
const scrapProblems = (p: StylePlan, from: number, to: number, fps = FPS) => {
  const frames = drawnFrames(from, to, fps);
  const on = frames.map(t => poseAt(p, t).some(d => d.tile));
  const starts = frames.filter((_, i) => on[i] && !(i > 0 && on[i - 1]));
  const problems: string[] = [];
  const over = overCap(starts, SCRAP_PASSES);
  if (over !== null) problems.push(`over ${SCRAP_PASSES} scrap passes start in the second from ${over.toFixed(2)} s`);
  const win = Math.round(2 * fps);
  for (let i = 0, sum = 0; i < on.length; i++) {
    sum += on[i] ? 1 : 0;
    if (i >= win) sum -= on[i - win] ? 1 : 0;
    if (i >= win - 1 && sum > SCRAP_SHARE * win + 1e-9) {
      problems.push(`scraps drawn ${((100 * sum) / win).toFixed(0)} % of the 2 s up to ${frames[i].toFixed(2)} s`);
      break;
    }
  }
  return problems;
};

test('font-flicker: ransom scraps are a passing graphic: at most 2 passes start a second, drawn at most 40 % of any 2 s; none on the hairline face, none on an entrance, no bigger than the letter needs', () => {
  for (const [name, lines] of Object.entries({ ...SONGS, 'held words': run(6, 1, 3, 3), 'one long held word': [line('h', 'forever', 1, 12, [1])] }))
    for (const beats of [beatsEvery(0.5), beatsEvery(0.1), []])
      for (const fps of [24, 30, 60]) {
        const p = planOf(lines, { ransom: true }, REGION, manifestOf(60, [], beats), fps);
        assert.deepEqual(scrapProblems(p, 0, 60, fps), [], `${name}, ${beats.length} beats, ${fps} fps`);
        for (const t of drawnFrames(0, 60, fps))
          for (const d of poseAt(p, t)) {
            if (!d.tile) continue;
            assert.notEqual(d.face, 'thin', 'a scrap under the hairline face');
            assert.ok(d.settled, 'a scrap on an entrance');
            assert.ok(d.tile.w * d.tile.h <= 1.3 * d.w * d.h, `a scrap ${((d.tile.w * d.tile.h) / (d.w * d.h)).toFixed(2)} times its letter's box`);
          }
      }
  // held words do get their passes
  const held = planOf([line('h', 'forever', 1, 12, [1])], { ransom: true });
  const shown = drawnFrames(0, 13).filter(t => poseAt(held, t).some(d => d.tile));
  assert.ok(shown.length > 0, 'no scrap pass on a held word');
});

test('font-flicker: a swap while a word holds changes about half its letters, the first on the next beat after the entrance, within 3 changes a second', () => {
  const lines = [line('h', 'thunderous', 1, 8, [1])];
  const p = planOf(lines);
  const u = p.units[0];
  const changes = lookChanges(p, 0, 9);
  assert.equal(overCap(changes.map(c => c.t), CAP), null);
  const holding = changes.filter(c => c.t > u.whole + 1 / FPS + 1e-6);
  assert.ok(holding.length >= 6, `${holding.length} swaps over a 7 s word`);
  // the first beat after the entrance (beats every 0.5 s) brings the first swap
  const nextBeat = Math.ceil((u.whole + 0.05) / 0.5) * 0.5;
  assert.ok(holding[0].t <= nextBeat + 1 / FPS + 1e-6, `first swap at ${holding[0].t.toFixed(2)} s, the next beat is ${nextBeat}`);
  const n = u.letters.length;
  for (const c of holding) {
    const before = poseAt(p, c.t - 1 / FPS);
    const after = poseAt(p, c.t);
    const changed = after.filter(d => lookOf([d]) !== lookOf(before.filter(x => x.letter === d.letter))).length;
    assert.ok(changed >= Math.floor(n / 2) - 1 && changed <= Math.ceil(n / 2) + 1, `${changed} of ${n} letters changed at ${c.t.toFixed(2)} s`);
  }
});

test('font-flicker: the shadow is valid CSS for every colour the style accepts (hex, rgb(), hsl(), named)', () => {
  for (const colour of ['#fff', '#ff4f8b', '#ff4f8b80', 'rgb(255, 79, 139)', 'rgba(255,79,139,0.5)', 'hsl(330 100% 65%)', 'white', 'hotpink']) {
    const shadow = shadowOf(colour);
    // no colour with two hex digits glued on (which the browser drops with the whole shadow), except a full hex colour
    for (const part of shadow.split(/,(?![^(]*\))/)) {
      const c = part.trim().split(/\s+(?![^(]*\))/).at(-1)!;
      assert.ok(/^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|color-mix\(in srgb, .+ \d+%, transparent\))$/i.test(c), `${colour}: "${c}" in ${shadow}`);
    }
    assert.ok(!shadow.includes(`${colour}66`) && !shadow.includes(`${colour}33`));
  }
});

// need tests: each bar's check fails when the bar is broken

test('font-flicker (need): the scrap check catches scraps drawn too often and too long', () => {
  const tile = { paper: '#fff', ink: '#000', turn: 0 };
  const long = planOf(run(6, 1, 0.6, 0.6), { ransom: true });
  for (const u of long.units) for (const l of u.letters) l.states = l.states.map(x => ({ ...x, tile }));
  assert.ok(scrapProblems(long, 0, 6).some(x => x.includes('% of the 2 s')));
  // a scrap blinking on every 0.2 s
  const blink = planOf([line('h', 'forever', 1, 6, [1])], { ransom: true });
  for (const l of blink.units[0].letters) {
    const first = l.states[0];
    l.states = Array.from({ length: 25 }, (_, k) => ({ ...first, at: 1 + k * 0.2, tile: k % 2 ? null : tile }));
    l.states[0].at = first.at;
  }
  assert.ok(scrapProblems(blink, 0, 7).some(x => x.includes('passes start')));
});

test('font-flicker (need): the change cap check catches a swap on every beat', () => {
  const p = planOf([line('h', 'forever', 1, 9, [1])], {}, REGION, manifestOf(20, [], beatsEvery(0.1, 20)));
  const u = p.units[0];
  const l = u.letters[0];
  for (let t = u.whole + 0.2; t < u.exit; t += 0.1) l.states.push({ ...l.states[l.states.length - 1], at: t, face: l.states.length % 2 ? 'black' : 'thin' });
  l.states.sort((a, b) => a.at - b.at);
  assert.notEqual(overCap(lookChanges(p, 0, 10).map(c => c.t), CAP), null);
});

test('font-flicker (need): the lateness, readability and whole-time checks catch a late unit and a unit cut too soon', () => {
  const lines = run(10, 4, 0.3, 0.9);
  const late = planOf(lines);
  late.units[3].start += 0.3;
  for (const l of late.units[3].letters) l.appear += 0.3;
  assert.ok(barProblems(late, 'late').some(s => s.includes('first drawn')));
  const short = planOf(lines);
  short.units[2].gone = short.units[2].exit = short.units[2].whole + 0.1;
  assert.ok(barProblems(short, 'short').some(s => s.includes('whole for')));
  const slow = planOf(lines);
  slow.units[4].whole += 0.4;
  assert.ok(barProblems(slow, 'slow').some(s => s.includes('readable only')));
});

test('font-flicker (need): the slot and identity checks catch a letter that moves or changes character', () => {
  const p = planOf([line('a', 'thunder', 1, 3, [1])]);
  const u = p.units[0];
  const before = poseAt(p, 2).find(d => d.letter === 2)!;
  u.letters[2].cx += 20;
  const after = poseAt(p, 2).find(d => d.letter === 2)!;
  assert.notEqual(before.x + before.w / 2, after.x + after.w / 2);
  u.letters[2].text = 'Z';
  const d = poseAt(p, 2).find(x => x.letter === 2)!;
  assert.ok(!u.words[d.word].text.includes(d.text));
});

test('font-flicker (need): the region check catches a letter pushed outside, and the bound check a unit left over another part', () => {
  const p = planOf([line('a', 'thunder', 1, 3, [1])], {}, { x: 810, y: 440, width: 300, height: 200 });
  p.units[0].letters[0].cx -= 400;
  const d = poseAt(p, 2)[0];
  assert.ok(d.x < 810);
  const q = planOf([line('a', 'thunder', 1, 2, [1])], {}, REGION, manifestOf(20, [line('a', 'thunder', 1, 2, [1]), line('x', 'other', 2.6, 3, [2.6])]));
  assert.ok(q.units[0].gone <= 2.6 - MARGIN);
  q.units[0].gone = q.units[0].exit = 2.7;
  assert.ok(boxesAt(q, 2.62).length > 0);
});
