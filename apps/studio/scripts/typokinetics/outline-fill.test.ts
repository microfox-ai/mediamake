// outline-fill's tests: the conformance tests every style passes, then the style's own, read from what is drawn on the
// video's frames (unitAt / drawAt / boxesAt at each frame time).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/outline-fill/options.ts';
import {
  aimOf,
  boxesAt,
  changesOf,
  coloursOf,
  drawAt,
  EARLY,
  FILL_MAX,
  inkBoxOf,
  KEY_CAP,
  keyCapped,
  LEAD,
  leadOf,
  MOST_WORDS,
  OWN,
  PART_MARGIN,
  plan,
  STROKE_FLOOR,
  trusted,
  unitAt,
  WHOLE,
  wholeIn,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/outline-fill/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: 112502629b4b (bold italic words drawn on as outlines that fill to solid, lime key word) is the
// default; 3417cfe7dee2 (hollow upright outlines, one word filled in colour) is { fill: false, font: 'Archivo' }; and a
// thick outline in lower case, the other way the options reach.
const VARIANTS = [{ fill: false, font: 'Archivo' }, { stroke: 0.1, caps: false }];
conform('outline-fill', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next, or until `ends`), or none when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string, ends?: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: ends?.[i] ?? times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, fps = 30, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The drawn frames from `from` to `to` at fps. */
const frames = (from: number, to: number, fps: number) => {
  const first = Math.ceil(from * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil(to * fps - 1e-6) - first) }, (_, i) => (first + i) / fps);
};
/** A unit is whole at t: shown, every letter's outline in at its full width. */
const wholeAt = (u: Unit, t: number) => {
  const pose = unitAt(u, t);
  return !!pose && pose.whole && pose.words.every(w => w.pieces.every(x => x.outline));
};
/** When a unit is first drawn, when it is first whole, and how long it stands whole, from the drawn frames. */
const measured = (u: Unit, fps: number) => {
  let first = Infinity;
  let wholeFrom = Infinity;
  let wholeFor = 0;
  for (const t of frames(Math.max(0, u.from - 0.3), u.gone + 0.3, fps)) {
    if (first === Infinity && unitAt(u, t)) first = t;
    if (wholeAt(u, t)) {
      wholeFrom = Math.min(wholeFrom, t);
      wholeFor += 1 / fps;
    }
  }
  return { first, wholeFrom, wholeFor };
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, marked = false) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, marked ? texts.map((w, k) => (k === 0 ? `<b>${w}</b>` : w)).join(' ') : undefined));
    t = times[words - 1] + gap;
  }
  return out;
};

/** Verse 1 of the demo song (15.5-47.6 s): each line's start, end, word starts, word ends and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[], number[]][] = [[16.04,16.56,[16.04,16.4],[16.4,16.56],[0]],[16.56,17.04,[16.56,16.84],[16.84,17.04],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[17.34,17.44,17.52,17.82],[0]],[18.04,18.84,[18.04,18.26,18.54],[18.26,18.54,18.84],[0,2]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[18.92,19.04,19.34,19.42,19.56,19.82],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[20.3,20.44,20.54,20.7,20.86],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[20.96,21.28,21.42,21.54,21.76],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[22.04,22.24,22.44,22.56,22.86],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[22.96,23.26,23.4,23.98],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[24.06,24.34,24.45,24.57,24.82],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[24.94,25.04,25.32,25.4,25.48,25.96],[2]],[26.04,26.82,[26.04,26.46],[26.46,26.82],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[26.9,27,27.22,27.4,27.5,27.88],[2]],[27.88,28.32,[27.88],[28.32],[0]],[28.32,28.94,[28.32,28.44,28.57],[28.44,28.57,28.94],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[29.04,29.34,29.44,29.54,29.82],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[29.92,30.02,30.13,30.5,30.82],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[30.9,31.02,31.2,31.3,31.54,31.74],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[31.94,32.06,32.54,32.84],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[32.9,33.08,33.34],[2]],[33.34,33.88,[33.34,33.4,33.5],[33.4,33.5,33.88],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[34.04,34.34,34.47,34.86],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[34.94,35.02,35.22,35.33,35.56,35.83],[5]],[36.04,36.83,[36.04,36.34],[36.34,36.83],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[37.04,37.59,37.94],[1]],[37.94,38.83,[37.94,38.2,38.46],[38.2,38.46,38.83],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[39.04,39.3,39.44,39.52,39.83],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[39.96,40.28,40.4,40.72],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[40.94,41.08,41.45,41.94],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[42.04,42.28,42.4,42.54,42.78],[4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[42.92,43.02,43.28,43.4,43.5,43.78],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[44.1,44.32,44.42,44.78],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[44.9,45.08,45.26,45.38,45.84],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[45.92,46.06,46.14,46.26,46.43,46.71],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[46.9,47.02,47.2,47.82],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, ends, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow', 'I'][(i + k) % 9]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '), ends);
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
  'a chant of two-word lines 0.25 s apart': run(20, 2, 0.125, 0.125),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
  'the demo verse': verse(),
};
/** Songs where a line is shorter than a unit's 0.25 s whole: units never cross a line, so the whole time gives way there (and only there). */
const GIVES_WAY = new Set(['one-word lines 0.2 s apart', 'a chant of two-word lines 0.25 s apart']);

for (const fps of [24, 30, 60])
  for (const given of fps === 30 ? LOOKS : [{}])
    for (const [name, lines] of Object.entries(SONGS))
      test(`outline-fill (${JSON.stringify(given)}, ${fps} fps): ${name}: each unit first drawn within 0.2 s of its first word, whole (outline drawn) within 0.2 s of it, whole 0.25 s, at most 3 words of one line, one unit at a time`, () => {
        const p = planOf(lines, given, fps);
        const drawn = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
        for (const l of lines) for (const w of l.words ?? []) assert.ok(drawn.has(`${w.start}`), `the word sung at ${w.start} is never drawn`);
        const late: number[] = [];
        for (const u of p.units) {
          const m = measured(u, fps);
          const lateness = m.first - u.words[0].sung;
          late.push(lateness);
          assert.ok(u.words.length <= MOST_WORDS, `unit "${textOf(u)}" has ${u.words.length} words`);
          assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `unit "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
          assert.ok(m.wholeFrom <= u.words[0].sung + 0.2 + 1e-6, `unit "${textOf(u)}" readable only at ${m.wholeFrom.toFixed(3)} s, sung ${u.words[0].sung}`);
          for (const w of u.words) assert.ok(m.first >= w.sung - EARLY - 1e-6, `"${w.text}" drawn ${(w.sung - m.first).toFixed(2)} s before it is sung`);
          if (GIVES_WAY.has(name)) assert.ok(m.wholeFor >= 0.125 - 1e-6, `${name}: unit "${textOf(u)}" whole for ${m.wholeFor.toFixed(3)} s`);
          else assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name}: unit "${textOf(u)}" at ${u.words[0].sung} whole for ${m.wholeFor.toFixed(3)} s`);
        }
        // the words of a unit are of one line
        for (const u of p.units) for (const w of u.words) assert.ok(lines.find(l => l.id === u.lineId)!.words!.some(x => x.start === w.sung));
        // lateness never grows along a run: no unit comes in after its first word is sung (a frame allowed for where the
        // frames fall), so the last unit of a run is no later than the third
        for (const [k, l] of late.entries()) assert.ok(l <= 1 / fps + 1e-6, `unit ${k} of the run is ${l.toFixed(3)} s late`);
        assert.ok(late[late.length - 1] <= Math.max(0, late[Math.min(2, late.length - 1)]) + 1 / fps + 1e-6);
        for (const u of p.units) assert.ok(u.from <= u.words[0].sung + 1e-9);
        for (const t of frames(0, lines[lines.length - 1].end + 3, fps)) assert.ok(drawAt(p, t).length <= 1, `two units drawn at ${t.toFixed(2)} s`);
      });

test('outline-fill: the units of the demo verse (needs: a plan of one word a screen leaves units under 0.25 s whole there; the join takes only what it must)', () => {
  for (const fps of [24, 30, 60]) {
    const p = planOf(verse(), {}, fps);
    const sizes = [1, 2, 3].map(n => p.units.filter(u => u.words.length === n).length);
    // words share a screen on the fast lines, and the slower ones still get a word a screen
    assert.ok(sizes[0] >= 8 && sizes[1] + sizes[2] > 5, `${fps} fps: units of 1, 2, 3 words: ${sizes}`);
    // the naive plan (a word a screen, each cut as the next comes in) leaves words under 0.25 s on screen
    const singles = verse().flatMap(l => l.words!.map((w, k) => ({ w, next: l.words![k + 1]?.start })));
    assert.ok(singles.filter(s => s.next !== undefined && s.next - s.w.start < WHOLE).length > 20);
    // each shared screen is needed: splitting its first or its last word off as a screen of its own leaves a screen
    // under its 0.25 s whole (each screen coming in LEAD before its word, at most 0.4 s before its last word)
    const frame = 1 / fps;
    const wholeOf = (ws: { sung: number }[], end: number) => wholeIn(end - Math.max(0, ws[0].sung - leadOf(ws.map(w => ({ start: w.sung })), 0, ws.length - 1)), frame);
    for (const u of p.units.filter(x => x.words.length > 1)) {
      const ws = u.words;
      const n = ws.length;
      const lastOff = Math.min(wholeOf(ws.slice(0, n - 1), ws[n - 1].sung - LEAD), wholeOf(ws.slice(n - 1), u.gone));
      const firstOff = Math.min(wholeOf(ws.slice(0, 1), ws[1].sung - LEAD), wholeOf(ws.slice(1), u.gone));
      assert.ok(Math.max(lastOff, firstOff) < aimOf(frame) - 1e-9, `${fps} fps: "${textOf(u)}" shares a screen it need not (${lastOff.toFixed(3)}, ${firstOff.toFixed(3)})`);
    }
  }
});

test('outline-fill: a held word fills over its sung length (not in its first frames), is solid by 1.2 s, and is readable as an outline from the start', () => {
  const p = planOf([line('h', 'standing', 2, 4.2, [2], undefined, [4])], {});
  const u = p.units[0];
  const w = u.words[0];
  const fillAt = (t: number) => unitAt(u, t)!.words[0].pieces.reduce((s, x) => s + x.fill * x.piece.w, 0) / w.w;
  assert.ok(measured(u, 30).wholeFrom <= 2 + 1e-6, 'the outline is whole as the word is sung');
  assert.ok(fillAt(2.2) > 0.05 && fillAt(2.2) < 0.3, `filled ${fillAt(2.2).toFixed(2)} at 0.2 s`);
  assert.ok(fillAt(2.6) > fillAt(2.4) && fillAt(2.4) > fillAt(2.2), 'the fill goes on');
  assert.ok(fillAt(2 + FILL_MAX + 0.01) >= 1 - 1e-9, 'solid by 1.2 s');
  // it stays until the line is over
  assert.ok(unitAt(u, 4.15));
  // needs: a fill over the sung length is not a flip in a frame
  assert.ok(fillAt(2 + 2 / 30) < 0.2);
});

test("outline-fill: the fill is a sweep with the singing: in a unit of several words each word fills from when it is sung, the sweep running on into the next", () => {
  const p = planOf([line('a', 'in the middle', 1, 2, [1, 1.08, 1.2], undefined, [1.08, 1.2, 1.6])], {});
  const u = p.units[0];
  assert.equal(u.words.length, 3);
  const at = (t: number) => unitAt(u, t)!.words.map(w => w.pieces.reduce((s, x) => s + x.fill * x.piece.w, 0) / w.word.w);
  assert.deepEqual(at(0.99).map(x => x > 0), [false, false, false], 'nothing filled before it is sung');
  assert.ok(at(1.1)[0] >= 1 - 1e-9 && at(1.1)[1] > 0 && at(1.1)[2] === 0, `at 1.1 s: ${at(1.1)}`);
  assert.ok(at(1.65).every(x => x >= 1 - 1e-9));
  // the letters fill in order, left to right
  const pieces = unitAt(u, 1.4)!.words[2].pieces.map(x => x.fill);
  for (let i = 1; i < pieces.length; i++) assert.ok(pieces[i] <= pieces[i - 1] + 1e-9);
});

test('outline-fill: at most 3 changes of a unit in any second (arrival, fill sweep, cut), on drawn frames, over the demo verse and the fast songs; the counter catches a fill that stops and starts again', () => {
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      const byUnit = new Map<string, number[]>();
      for (const c of changesOf(p)) byUnit.set(c.unit, [...(byUnit.get(c.unit) ?? []), c.t]);
      for (const [unit, ts] of byUnit)
        for (let a = 0; a < ts.length; a++) assert.ok(ts.filter(t => t >= ts[a] - 1e-9 && t < ts[a] + 1 - 1e-9).length <= 3, `${name} ${JSON.stringify(given)}: unit ${unit} changes ${ts.map(t => t.toFixed(2))}`);
    }
  // needs: a unit whose words fill one by one with pauses between them is counted once a fill
  const p = planOf([line('a', 'I do not', 1, 3, [1, 1.15, 1.3], undefined, [1.1, 1.25, 3])], {});
  const u = p.units[0];
  assert.equal(u.words.length, 3);
  const stop: StylePlan = { ...p, units: [{ ...u, words: u.words.map((w, k) => ({ ...w, fillFrom: 1 + 0.4 * k, fillTo: 1.02 + 0.4 * k })) }] };
  assert.ok(changesOf(stop).filter(c => c.what === 'fill').length >= 3);
});

test('outline-fill: only a marked word takes the key colour, at most 3 arriving in any second on drawn frames; a fourth fills in the type colour', () => {
  for (const [name, lines] of Object.entries({ ...SONGS, 'every line marked, 0.25 s apart': run(30, 2, 0.12, 0.13, true) })) {
    const p = planOf(lines);
    const keys = p.units.filter(u => u.words.some(w => w.key)).map(u => Math.floor(u.from * 30 + 1e-9) + 1);
    for (let a = 0; a < keys.length; a++) assert.ok(keys.filter(f => f >= keys[a] && f < keys[a] + 30).length <= KEY_CAP, `${name}: key colour arrivals from frame ${keys[a]}`);
    for (const u of p.units) for (const w of u.words) assert.ok(!w.key || w.marked, `${name}: an unmarked word "${w.text}" takes the key colour`);
  }
  // needs: the uncapped plan would have more than 3 a second
  const lines = run(30, 2, 0.12, 0.13, true);
  const p = planOf(lines);
  const raw: StylePlan = { ...p, units: p.units.map(u => ({ ...u, words: u.words.map(w => ({ ...w, key: w.marked })) })) };
  assert.ok(raw.units.filter(u => u.from >= 2 && u.from < 3 && u.words.some(w => w.key)).length > KEY_CAP);
  assert.ok(keyCapped(raw).units.filter(u => u.words.some(w => w.key)).length < raw.units.length);
  // the key colour is never the words' own
  assert.notEqual(coloursOf(trusted({}), { word: OWN.key, hero: OWN.key }).key, OWN.key);
  assert.equal(coloursOf(trusted({}), {}).key, OWN.key);
});

test('outline-fill: with fill on every word fills; with fill off (member 3417) words stay hollow and only the marked word fills', () => {
  const lines = [line('a', 'hollow text here', 1, 3, [1, 1.6, 2.2], 'hollow <b>text</b> here')];
  for (const [given, filled] of [
    [{}, ['HOLLOW', 'TEXT', 'HERE']],
    [{ fill: false }, ['TEXT']],
    [{ fill: false, caps: false }, ['text']],
  ] as const) {
    const p = planOf(lines, given);
    const shown = new Set<string>();
    for (const t of frames(0, 4, 30)) for (const pose of drawAt(p, t)) for (const w of pose.words) if (w.pieces.some(x => x.fill > 0)) shown.add(w.word.text);
    assert.deepEqual([...shown].sort(), [...filled].sort(), JSON.stringify(given));
  }
});

test('outline-fill: the outline reads: its width is the option\'s share of the size, kept between 0.02 and 0.1, never under 2 px; it thickens from a hairline as it draws on', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 300, height: 200 }, { x: 0, y: 0, width: 500, height: 300 }])
    for (const stroke of [0.001, 0.045, 0.5, 'nonsense']) {
      const p = planOf(run(3, 2, 0.4, 0.6), { stroke }, 30, region);
      for (const u of p.units) {
        assert.ok(u.stroke >= STROKE_FLOOR - 1e-9 && u.stroke >= 0.02 * u.size - 1e-9 && u.stroke <= Math.max(STROKE_FLOOR, 0.1 * u.size) + 1e-9, `stroke ${u.stroke} at size ${u.size}`);
        const early = unitAt(u, u.from + 1e-3)!;
        assert.ok(early.stroke < u.stroke);
        assert.equal(unitAt(u, u.wholeAt + 1e-3)!.stroke, u.stroke);
      }
    }
  // at the demo's size the outline is several pixels wide
  const p = planOf(verse());
  assert.ok(Math.min(...p.units.map(u => u.stroke)) >= 3);
});

test('outline-fill: nothing it draws (letters leaning past their advance, the stroke, the shadow) leaves the region: the demo region, 300 × 200 and 500 × 300', () => {
  const regions: Region[] = [REGION, { x: 810, y: 440, width: 300, height: 200 }, { x: 100, y: 50, width: 500, height: 300 }];
  const songs = [verse(), run(4, 8, 0.12, 0.3), [line('w', 'grandfather\'s unbelievably wonderful', 1, 3, [1, 1.5, 2.2])], [line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]];
  for (const given of LOOKS)
    for (const region of regions)
      for (const lines of songs) {
        const p = planOf(lines, given, 30, region);
        for (const u of p.units)
          for (const w of u.words) {
            const b = inkBoxOf(p, u, w);
            assert.ok(
              b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
              `${JSON.stringify(given)} "${w.text}" ink at ${b.x.toFixed(1)},${b.y.toFixed(1)} ${b.w.toFixed(1)}×${b.h.toFixed(1)} leaves ${JSON.stringify(region)}`,
            );
          }
      }
  // needs: a real italic's overhang that is wider than the stand-in still stays inside, because the plan keeps it free
  const wide = (_: string, size: number) => ({ left: 0.1 * size, right: 0.35 * size });
  const region = { x: 810, y: 440, width: 300, height: 200 };
  const p = plan({ lines: [line('w', 'WONDERFUL', 1, 3, [1])], region, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE, ink: wide });
  const u = p.units[0];
  const b = inkBoxOf(p, u, u.words[0], wide);
  assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5);
});

test("outline-fill: a part's last unit is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, at three room sizes; with an empty manifest.lyrics it is not bound", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + PART_MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'outline-fill', chorus: 'other' } as never, ['outline-fill', 'other']);
      const mine = parts.find(x => x.id === 'outline-fill')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: 30, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineId === 'v1').at(-1)!;
      const bound = chorus - PART_MARGIN - 1 / 30;
      const m = measured(last, 30);
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 / 30, `room ${room}: drawn until ${last.gone.toFixed(2)} s, past ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room}: whole ${m.wholeFor.toFixed(2)} s`);
      for (const t of frames(chorus - PART_MARGIN + 1e-3, chorus + 1.2, 30)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      const free = planOf(mine.lines, given, 30, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineId === 'v1').at(-1)!.gone > bound, 'unbound with an empty manifest.lyrics');
    }
});

test('outline-fill: edge cases: a one-word line, a one-letter word, an empty line, a 20-word line, no word times, Telugu and Japanese whole, overlapping lines, a long gap', () => {
  // a one-word line and a one-letter word
  let p = planOf([line('a', 'go', 1, 1.6, [1]), line('b', 'I', 3, 3.3, [3])]);
  assert.deepEqual(p.units.map(textOf), ['GO', 'I']);
  assert.equal(p.units[1].words[0].pieces.length, 1);
  assert.ok(measured(p.units[1], 30).wholeFor >= 0.9, 'a lone short line stays its reading time');
  // an empty line is left out
  p = planOf([line('a', 'one', 1, 2, [1]), line('e', '', 2.5, 3), line('b', 'two', 4, 5, [4])]);
  assert.deepEqual(p.units.map(u => u.lineId), ['a', 'b']);
  // a 20-word line: every word drawn, at most 3 a screen
  const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  p = planOf([line('l', twenty, 1, 7, Array.from({ length: 20 }, (_, k) => 1 + 0.3 * k))]);
  assert.equal(p.units.flatMap(u => u.words).length, 20);
  // no word times: the line's time is shared evenly, and something of it shows to its end
  p = planOf([line('n', 'every window holds a spark', 2, 4)]);
  assert.deepEqual(p.units.flatMap(u => u.words.map(w => w.sung)), [2, 2.4, 2.8, 3.2, 3.6].map(x => +x.toFixed(10)).map(x => x));
  for (const t of frames(2.1, 4, 30)) assert.ok(boxesAt(p, t).length, `nothing at ${t.toFixed(2)}`);
  // Telugu and Japanese: whole words, no letter flick
  p = planOf([line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]);
  const pieces = p.units.flatMap(u => u.words).map(w => w.pieces.length);
  assert.deepEqual(pieces, [1, 1, 4]);
  // overlapping lines: one unit at a time, every word of the later line drawn
  p = planOf([line('a', 'the first of two', 1, 4, [1, 1.6, 2.2, 2.8]), line('b', 'the second one', 2.5, 5, [2.5, 3.2, 4])]);
  for (const t of frames(0, 6, 30)) assert.ok(drawAt(p, t).length <= 1);
  assert.equal(p.units.filter(u => u.lineId === 'b').flatMap(u => u.words).length, 3);
  // a long gap: nothing left after the line's time; a slow line keeps something on screen while it is sung
  p = planOf([line('a', 'slow words here', 1, 7, [1, 3, 5], undefined, [2.9, 4.9, 7]), line('c', 'after', 30, 31, [30])], {}, 30, REGION, manifestOf(40));
  for (const t of frames(1.05, 7, 30)) assert.ok(boxesAt(p, t).length, `the slow line shows nothing at ${t.toFixed(2)}`);
  for (const t of frames(7 + 1.6, 29.8, 30)) assert.deepEqual(boxesAt(p, t), [], `left over at ${t.toFixed(2)}`);
});

test('outline-fill: a hold option lengthens the last unit of a line when the song leaves room, and an option of the wrong kind draws the default look', () => {
  const lines = [line('a', 'go now', 1, 1.6, [1, 1.3]), line('b', 'later', 8, 9, [8])];
  const base = planOf(lines).units.filter(u => u.lineId === 'a').at(-1)!;
  const held = planOf(lines, { hold: 2 }).units.filter(u => u.lineId === 'a').at(-1)!;
  assert.ok(held.gone > base.gone + 1.9);
  assert.deepEqual(planOf(lines, { font: 'Comic', stroke: 'x', size: -1, fill: 'yes', hold: 'long', colour: 5 }).units, planOf(lines).units);
});

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('outline-fill: over the whole demo song: every word reads within 0.2 s, every unit is whole 0.25 s, at most 3 changes of a unit in any second, the busiest frame', { skip: !demo }, () => {
  const lines = demo!.lyrics;
  for (const fps of [24, 30, 60])
    for (const given of fps === 30 ? LOOKS : [{}]) {
      const p = plan({ lines, region: REGION, options: optionsOf(given), manifest: { ...demo!, lyrics: [] } as Manifest, fps, measure: STAND_IN_MEASURE });
      let shortest = Infinity;
      for (const u of p.units) {
        const m = measured(u, fps);
        shortest = Math.min(shortest, m.wholeFor);
        assert.ok(m.wholeFrom <= u.words[0].sung + 0.2 + 1e-6, `"${textOf(u)}" readable late`);
        assert.ok(Math.abs(m.first - u.words[0].sung) <= 0.2 + 1e-6);
      }
      assert.ok(shortest >= WHOLE - 1e-6, `${fps} fps ${JSON.stringify(given)}: shortest whole ${shortest.toFixed(3)} s`);
      const byUnit = new Map<string, number[]>();
      for (const c of changesOf(p)) byUnit.set(c.unit, [...(byUnit.get(c.unit) ?? []), c.t]);
      let worst = 0;
      for (const ts of byUnit.values()) for (const a of ts) worst = Math.max(worst, ts.filter(t => t >= a - 1e-9 && t < a + 1 - 1e-9).length);
      assert.ok(worst <= 3, `worst second: ${worst} changes of a unit`);
      // the busiest frame: a few dozen elements at most (a div a word, a span a letter)
      let most = 0;
      for (const u of p.units) most = Math.max(most, u.words.length + u.words.reduce((s, w) => s + w.pieces.length, 0));
      assert.ok(most <= 60, `${most} elements`);
    }
});

// ---------------------------------------------------------------- fix round 1

/** The pairs of units where one is cut exactly as the next comes in (its gone is the next one's from). */
const touching = (p: StylePlan) => p.units.slice(1).map((u, i) => [p.units[i], u] as const).filter(([a, b]) => Math.abs(a.gone - b.from) < 1e-9);
/** The drawn frames from a touching pair's first unit coming in to its second one's cut that show neither of them, or both. */
const handoverProblems = (p: StylePlan, fps: number) => {
  const bad: string[] = [];
  for (const [a, b] of touching(p))
    for (const t of frames(a.from, b.gone, fps)) {
      if (t <= a.from + 1e-9) continue;
      const shown = [unitAt(a, t), unitAt(b, t)].filter(Boolean).length;
      if (shown !== 1) bad.push(`${t.toFixed(3)} s shows ${shown} of "${textOf(a)}" / "${textOf(b)}"`);
    }
  return bad;
};

test('outline-fill (fix 1): where one unit is cut as the next comes in, every drawn frame shows exactly one of the two, also when the handover lies on a frame (needs: a cut that hides both at that frame leaves it empty)', () => {
  for (const fps of [24, 30, 60]) {
    // a pair whose handover lies exactly on a frame: the second unit comes in LEAD before its word, at frame 30
    const on = 1 + 30 / fps;
    const p = planOf([line('a', 'hold', 0.6, on + 0.1, [0.6]), line('b', 'fast', on + LEAD, on + 1, [on + LEAD])], {}, fps);
    const pairs = touching(p);
    assert.ok(pairs.length >= 1 && pairs.some(([, b]) => Math.abs(b.from * fps - Math.round(b.from * fps)) < 1e-6), `${fps} fps: no handover on a frame (${p.units.map(u => `${u.from}-${u.gone}`)})`);
    assert.deepEqual(handoverProblems(p, fps), [], `${fps} fps`);
    // the outgoing unit is not cut shorter, and the incoming one shows no earlier than its from
    for (const [a, b] of pairs) {
      assert.ok(!unitAt(b, b.from), 'the incoming unit shows at its own from');
      assert.ok(measured(a, fps).wholeFor >= WHOLE - 1e-6);
    }
  }
});

test('outline-fill (fix 1): over the whole demo song at 24, 30 and 60 fps no drawn frame of a touching handover is empty or shows both units', { skip: !demo }, () => {
  for (const fps of [24, 30, 60]) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: { ...demo!, lyrics: [] } as Manifest, fps, measure: STAND_IN_MEASURE });
    assert.ok(touching(p).length > 0, `${fps} fps: no touching handovers to check`);
    assert.deepEqual(handoverProblems(p, fps), [], `${fps} fps`);
    for (const t of frames(0, 200, fps)) assert.ok(drawAt(p, t).length <= 1, `two units at ${t.toFixed(3)} s`);
  }
});

test('outline-fill (fix 1): a word joined to others in a unit is filled by its own sung end plus at most 0.2 s (needs: a fill that runs on to the next word\'s start ends late on a wide gap)', () => {
  // three words in one unit with a wide gap after the first (sung 1.0-1.05, the next at 1.3)
  const lines = [line('a', 'I do not', 1, 3, [1, 1.3, 1.35], undefined, [1.05, 1.34, 3])];
  const p = planOf(lines);
  const u = p.units[0];
  assert.equal(u.words.length, 3);
  const words = lines[0].words!;
  for (const [k, w] of u.words.slice(0, -1).entries()) assert.ok(w.fillTo <= Math.max(words[k].end + 0.2, w.fillFrom + 2 / 30) + 1e-9, `"${w.text}" fills until ${w.fillTo.toFixed(2)} s, sung until ${words[k].end}`);
  // and on every song, every look
  for (const given of LOOKS)
    for (const [name, ls] of Object.entries(SONGS)) {
      const q = planOf(ls, given);
      const ends = new Map(ls.flatMap(l => (l.words ?? []).map(w => [w.start, w.end] as const)));
      for (const x of q.units) for (const w of x.words.slice(0, -1)) assert.ok(w.fillTo <= Math.max(ends.get(w.sung)! + 0.2, w.fillFrom + 2 / 30) + 1e-9, `${name}: "${w.text}" at ${w.sung} fills until ${w.fillTo.toFixed(2)}`);
    }
});
