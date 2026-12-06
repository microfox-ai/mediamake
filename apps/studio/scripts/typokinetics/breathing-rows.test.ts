// breathing-rows' tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/breathing-rows/options.ts';
import { boxesAt, FLOOR, plan, readOf, wordsAt } from '../../src/typokinetics/breathing-rows/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one variant a member clip the default does not draw (the report's member → setting table)
const VARIANTS = [{ rows: 'word' }, { scroll: 'wide' }, { breath: { mode: 'block' } }];
conform('breathing-rows', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (beats: number[] = [], duration = 60) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, html?: string): LyricLine =>
  ({ id, start, end, text, words: [], ...(html && { metadata: { htmlText: html } }) }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest()) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: m, fps: 30, measure: STAND_IN_MEASURE });
const widthsAt = (p: ReturnType<typeof planOf>, t: number) => wordsAt(p, t).map(w => w.w);

test('breathing-rows: rows grow from a narrow column to the width as the line arrives', () => {
  const p = planOf([line('a', 1, 4, 'every window holds a spark')]);
  const early = widthsAt(p, 1.04);
  const late = widthsAt(p, 1.6);
  assert.ok(early.length && late.length);
  early.forEach((w, i) => assert.ok(w < late[i] * 0.6, `word ${i} is ${w.toFixed(0)} px at 1.04 s and ${late[i].toFixed(0)} px once in`));
});

test('breathing-rows: the rows fill the region top to bottom in the order of the line', () => {
  const p = planOf([line('a', 1, 4, 'every window holds a spark')]);
  const boxes = boxesAt(p, 1.6);
  assert.equal(boxes.map(b => b.text).join(' '), 'EVERY WINDOW HOLDS A SPARK');
  const rows = [...new Set(boxes.map(b => b.y))];
  assert.ok(rows.length >= 3, `${rows.length} rows`);
  const top = Math.min(...boxes.map(b => b.y));
  const bottom = Math.max(...boxes.map(b => b.y + b.h));
  assert.ok(bottom - top > REGION.height * 0.75, 'the rows fill most of the height');
});

test('breathing-rows: on an ordinary verse line the widths and weights keep breathing through the hold, within the floor', () => {
  // a verse line 1.1 s long; sampled at 15 frames a second while it holds
  const p = planOf([line('a', 2, 3.1, 'we run before the thunder calls'), line('b', 3.1, 4.2, 'next')]);
  const u = p.units[0];
  const frames = Array.from({ length: 12 }, (_, i) => u.arrive + i / 15).filter(t => t < u.exitAt);
  assert.ok(frames.length >= 6, 'it holds for most of a sheet row');
  const poses = frames.map(t => wordsAt(p, t).filter(w => w.text !== 'NEXT'));
  const changes = poses.slice(1).filter((ws, i) => ws.some((w, j) => Math.abs(w.w - poses[i][j].w) > 2 || Math.abs(w.weight - poses[i][j].weight) > 10));
  assert.ok(changes.length >= frames.length - 2, `the breath shows on ${changes.length} of ${frames.length - 1} steps`);
  for (const ws of poses) for (const w of ws) assert.ok(w.scale >= FLOOR - 1e-6, `"${w.text}" drawn at ${w.scale.toFixed(2)} of its width`);
  const weights = poses.flat().map(w => w.weight);
  assert.ok(Math.max(...weights) - Math.min(...weights) > 300, 'heavy and hairline rows at once or in turn');
});

test('breathing-rows: the key word (a hero mark, else the longest) is the heavy row', () => {
  const p = planOf([line('a', 1, 4, 'every window holds a spark', 'every window holds a <b>spark</b>')]);
  for (const t of [1.6, 2.1, 2.7]) {
    const ws = wordsAt(p, t);
    const key = ws.find(w => w.key)!;
    assert.equal(key.text, 'SPARK');
    assert.equal(key.weight, DEFAULTS.weight.bold);
  }
  const q = planOf([line('a', 1, 4, 'every window holds a spark')]);
  assert.equal(wordsAt(q, 1.6).find(w => w.key)!.text, 'WINDOW');
});

test('breathing-rows: a line holds whole for its reading time, then collapses; the next line cuts it', () => {
  const p = planOf([line('a', 1, 1.5, 'hold the line here now')]);
  const u = p.units[0];
  assert.ok(u.exitAt - u.arrive >= readOf(5) - 1e-6, 'it is read before it goes');
  assert.deepEqual(boxesAt(p, u.to + 0.01), []);
  const q = planOf([line('a', 1, 3, 'first line'), line('b', 2.2, 4, 'second line')]);
  assert.ok(q.units[0].to <= 2.2 + 1e-9);
  for (let t = 2.21; t < 4; t += 0.05) assert.ok(!boxesAt(q, t).some(b => b.text === 'FIRST'), `the first line is still there at ${t.toFixed(2)} s`);
});

test('breathing-rows: each variant draws something else than the default', () => {
  const lines = [line('a', 1, 4, 'every window holds a spark')];
  const at = (opts: unknown) => JSON.stringify(wordsAt(planOf(lines, opts), 2.3).map(w => [w.text, Math.round(w.x), Math.round(w.w), Math.round(w.weight)]));
  const base = at({});
  for (const v of VARIANTS) assert.notEqual(at(v), base, JSON.stringify(v));
});

test('breathing-rows: rows word repeats the sung word as a fan; only the middle row is a box', () => {
  const p = planOf([line('a', 1, 4, 'every window holds a spark')], { rows: 'word' });
  const ws = wordsAt(p, 2.0);
  const texts = new Set(ws.map(w => w.text));
  assert.equal(texts.size, 1, `one word at a time: ${[...texts]}`);
  assert.ok(ws.length >= 3, 'repeated in rows');
  assert.equal(boxesAt(p, 2.0).length, 1);
});

test('breathing-rows: with beats about 0.5 s apart the breath follows them; with none it runs on its own period', () => {
  const beats = Array.from({ length: 40 }, (_, i) => 0.3 + i * 0.5);
  const lines = [line('a', 1, 8, 'every window holds a spark')];
  const onBeat = planOf(lines, {}, manifest(beats));
  assert.ok(onBeat.units[0].beats, 'it locks to the beats');
  assert.equal(onBeat.units[0].perBreath, 3);
  const free = planOf(lines, { breath: { onBeat: false } }, manifest(beats));
  assert.equal(free.units[0].beats, null);
  const sparse = planOf(lines, {}, manifest(Array.from({ length: 10 }, (_, i) => i * 1.5)));
  assert.equal(sparse.units[0].beats, null, 'beats 1.5 s apart are not used');
});

test('breathing-rows: wrong option values fall back to the default look', () => {
  const lines = [line('a', 1, 4, 'every window holds a spark')];
  const base = JSON.stringify(boxesAt(planOf(lines), 2.2));
  for (const bad of [{ rows: 'nope' }, { breath: { depth: 7 } }, { weight: { thin: 900, bold: 100 } }, { scroll: 3 }, { breath: { period: -1 } }])
    assert.equal(JSON.stringify(boxesAt(planOf(lines, bad), 2.2)), base, JSON.stringify(bad));
});
