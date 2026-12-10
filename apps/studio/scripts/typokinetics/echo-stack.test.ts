// echo-stack's tests: the conformance tests every style passes, on the default look and on each variant that reaches a
// member clip's look, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/echo-stack/options.ts';
import { boxesAt, echoAt, ghostAt, plan, poseAt, resolve, unitsAt } from '../../src/typokinetics/echo-stack/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member clip → setting (the same table is in the report)
const VARIANTS: Record<string, unknown>[] = [
  { exit: 'smear' }, // 70addb13ac8b: the default rows, words smeared into streaks before the cut
  { font: 'Montserrat', weight: 900, slant: 0, echo: { rows: 1 }, exit: 'smear' }, // b1da057c585e: triple stack, one outline row each side
  { echo: { mode: 'both', rows: 2, drift: 'sideways' }, slant: 0 }, // 0f5261f1c55f: ghost sliding behind a repeated word
  { font: 'Roboto', weight: 900, slant: 12, echo: { mode: 'ghost' } }, // 05f05eadd711: giant outline ghost behind an italic word
  { font: 'Roboto', weight: 900, slant: 12, echo: { rows: 2 }, exit: 'smear' }, // 40d550762625: stack with the word in the middle, smeared exit
  { font: 'Montserrat', weight: 800, slant: 0, fill: true, echo: { rows: 2, drift: 'none' } }, // 5ec64a0fa7f0: outlines fill into solid
  { font: 'Montserrat', weight: 800, slant: 0, echo: { rows: 4, style: 'dimmed', drift: 'sideways' } }, // a29c40ec7cbb: many dimmed rows
  { font: 'Montserrat', weight: 800, slant: 0, echo: { rows: 6, style: 'dimmed', drift: 'none', strength: 0.9 } }, // a7c5da020ef2: the word repeated in rows filling the frame
  { echo: { mode: 'ghost', style: 'dimmed' } },
  { echo: { rows: 0 } },
  { case: 'as written', together: false },
];
conform('echo-stack', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, times?: number[], metadata?: Record<string, unknown>): LyricLine =>
  ({
    id,
    start,
    end,
    text,
    words: times ? text.split(/\s+/).map((w, i) => ({ text: w, start: times[i], end: times[i] + 0.2 })) : [],
    ...(metadata && { metadata }),
  }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const texts = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

test('echo-stack: each sung word takes the screen and holds until the next arrives, with no blank between', () => {
  const p = planOf([line('a', 1, 4, 'one two three four', [1, 1.8, 2.7, 3.5])]);
  assert.deepEqual(texts(p, 0.99), []);
  assert.deepEqual(texts(p, 1.0), ['ONE']);
  assert.deepEqual(texts(p, 1.79), ['ONE']);
  assert.deepEqual(texts(p, 1.8), ['TWO']);
  assert.deepEqual(texts(p, 2.69), ['TWO']);
  assert.deepEqual(texts(p, 2.7), ['THREE']);
  assert.deepEqual(texts(p, 3.5), ['FOUR']);
  for (let t = 1; t < 3.5; t += 0.01) assert.equal(boxesAt(p, t).length, 1, `a blank or two words at ${t.toFixed(2)} s`);
});

test('echo-stack: with no word times the words are spread evenly over the line', () => {
  const p = planOf([line('a', 2, 6, 'one two three four')]);
  assert.deepEqual(texts(p, 2.5), ['ONE']);
  assert.deepEqual(texts(p, 3.5), ['TWO']);
  assert.deepEqual(texts(p, 4.5), ['THREE']);
  assert.deepEqual(texts(p, 5.5), ['FOUR']);
});

test('echo-stack: words sung closer than 0.3 s apart share a screen, and a function word rides with the next', () => {
  const fast = planOf([line('a', 1, 3, 'one two three four five', [1, 1.15, 1.3, 2, 2.6])]);
  assert.equal(texts(fast, 1.5).join(' '), 'ONE TWO THREE', 'three words sung 0.15 s apart show together');
  assert.deepEqual(texts(fast, 2.2), ['FOUR']);
  const rides = planOf([line('a', 1, 4, 'run to the night alone', [1, 1.8, 2.5, 3.1, 3.7])]);
  assert.deepEqual(texts(rides, 1.5), ['RUN']);
  assert.equal(texts(rides, 2).join(' '), 'TO THE NIGHT', 'to and the are function words and ride with the next word');
  assert.deepEqual(texts(rides, 3.8), ['ALONE']);
  const apart = planOf([line('a', 1, 3, 'one two three four five', [1, 1.15, 1.3, 2, 2.6])], { together: false });
  assert.deepEqual(texts(apart, 1.2), ['TWO'], 'together: false shows one word at a time');
});

test('echo-stack: words that do not fit the width side by side are stacked as rows', () => {
  const tight = { x: 0, y: 0, width: 400, height: 900 };
  const p = planOf([line('a', 1, 3, 'EXTRAORDINARY MOMENTS', [1, 1.1])], {}, tight);
  const rows = boxesAt(p, 2);
  assert.equal(rows.length, 2, 'one row a word');
  assert.ok(rows[1].y > rows[0].y + rows[0].h * 0.99, 'the rows do not overlap');
});

test('echo-stack: the last word stays for its reading time, a short line for about a second, and goes 2 s after the line at latest', () => {
  const quick = planOf([line('a', 1, 1.1, 'go', [1])]);
  assert.ok(texts(quick, 1.95).length > 0 && texts(quick, 2.1).length === 0, 'a short line shows for about a second');
  const read = planOf([line('a', 1, 2, 'one two three four five six seven eight', [1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35])]);
  const shownTo = (p: typeof read) => {
    let last = 0;
    for (let t = 0; t < 8; t += 0.01) if (boxesAt(p, t).length) last = t;
    return last;
  };
  assert.ok(shownTo(read) >= 1.35 + 0.3 + 0.12 - 0.03);
  const long = planOf([line('a', 1, 3, 'one more time', [1, 1.5, 2.0])], { hold: 9 });
  assert.ok(texts(long, 4.4).length > 0 && texts(long, 4.6).length === 0, 'the hold is capped at 1.5 s');
  const held = planOf([line('a', 1, 3, 'one more time', [1, 1.5, 2.0])], { hold: 1.2 });
  assert.ok(texts(held, 4.1).length > 0 && texts(held, 4.3).length === 0, 'a longer hold keeps the word longer');
  assert.ok(texts(planOf([line('a', 1, 3, 'one more time', [1, 1.5, 2.0])]), 3.6).length === 0, 'and the default hold leaves sooner');
});

test('echo-stack: the next line cuts the last word on its first frame', () => {
  const p = planOf([line('a', 1, 2, 'first', [1]), line('b', 1.5, 3, 'second', [1.5])]);
  assert.deepEqual(texts(p, 1.49), ['FIRST']);
  assert.deepEqual(texts(p, 1.5), ['SECOND']);
});

test('echo-stack: the word slams in over a few frames, then sits still', () => {
  const p = planOf([line('a', 2, 5, 'slam', [2])]);
  const u = p.units[0];
  const first = poseAt(p, u, 2);
  assert.ok(first.sx > 1.05 && Math.abs(first.dx) > 1 && first.blur > 1, 'bigger, to one side and blurred on its first frame');
  const frames = 4 / 30;
  const done = poseAt(p, u, 2 + frames + 0.001);
  assert.deepEqual([done.sx, done.sy, done.dx, done.blur], [1, 1, 0, 0]);
  for (const t of [2.5, 3, 4.5]) assert.deepEqual(poseAt(p, u, t), { ...poseAt(p, u, t), sx: 1, dx: 0, blur: 0 });
  // a word after the first slams in from its own side
  assert.ok(first.sx > poseAt(p, u, 2 + 2 / 30).sx);
});

test('echo-stack: the copies fade up after the word is in, row by row, and drift while it holds', () => {
  const p = planOf([line('a', 2, 6, 'echo', [2])]);
  const u = p.units[0];
  assert.deepEqual(echoAt(p, u, 2), [], 'no copies as the word slams in');
  const early = echoAt(p, u, 2.2);
  assert.ok(early.length > 0 && early.every(r => r.opacity < 0.6 * 0.76), 'they are fading up');
  const inner = (t: number) => echoAt(p, u, t).find(r => r.k === 1 && r.above)!;
  assert.ok(inner(2.5).opacity > inner(2.2).opacity);
  assert.ok(inner(2.45).opacity >= echoAt(p, u, 2.45).find(r => r.k === 2 && r.above)!.opacity, 'the outer row is dimmer');
  // vertical drift: the rows move apart over the first second, and always away from the word
  assert.ok(inner(3.0).dy > inner(2.5).dy && inner(2.5).dy > inner(2.2).dy);
  for (let t = 2.2; t < 6; t += 0.1) assert.ok(inner(t).dy >= 0);
  const sideways = planOf([line('a', 2, 6, 'echo', [2])], { echo: { drift: 'sideways' } });
  const row = (k: number, above: boolean, t: number) => echoAt(sideways, sideways.units[0], t).find(r => r.k === k && r.above === above)!;
  assert.equal(row(1, true, 2.6).dy, 0);
  assert.ok(row(1, true, 2.6).dx !== row(1, true, 3.2).dx, 'the copies slide');
  assert.equal(Math.sign(row(1, true, 3.2).dx), -Math.sign(row(1, false, 3.2).dx), 'opposite ways above and below');
  const still = planOf([line('a', 2, 6, 'echo', [2])], { echo: { drift: 'none' } });
  assert.deepEqual(echoAt(still, still.units[0], 3), echoAt(still, still.units[0], 3).map(r => ({ ...r, dx: 0, dy: 0 })));
  assert.equal(echoAt(still, still.units[0], 3)[0].opacity, echoAt(still, still.units[0], 4)[0].opacity);
});

test('echo-stack: a copy has no box; only the solid word is lyric text', () => {
  for (const options of [{}, { echo: { mode: 'ghost' } }, { echo: { mode: 'both', rows: 5 } }]) {
    const p = planOf([line('a', 2, 6, 'echo', [2])], options);
    for (let t = 2; t < 6; t += 0.1) assert.deepEqual(texts(p, t), ['ECHO']);
  }
});

test('echo-stack: the number of rows is the option, and fewer when the region has no room', () => {
  const rows = (options: unknown, region = REGION) => planOf([line('a', 2, 6, 'echo', [2])], options, region).units[0].echoRows;
  assert.equal(rows({ echo: { rows: 2 } }), 2);
  assert.equal(rows({ echo: { rows: 0 } }), 0);
  assert.equal(rows({ echo: { mode: 'ghost' } }), 0);
  assert.ok(rows({ echo: { rows: 6 } }, { x: 0, y: 0, width: 300, height: 200 }) < 6);
  // the word does not shrink for the rows
  const word = (options: unknown) => planOf([line('a', 2, 6, 'echo', [2])], options).units[0].size;
  assert.equal(word({ echo: { rows: 6 } }), word({ echo: { rows: 0 } }));
});

test('echo-stack: the ghost is bigger than the word, drifts sideways, and fades up after it', () => {
  const p = planOf([line('a', 2, 6, 'ghost', [2])], { echo: { mode: 'ghost', drift: 'sideways' } });
  const u = p.units[0];
  assert.ok(u.ghostScale >= 1.4);
  assert.equal(ghostAt(p, u, 2), null);
  const a = ghostAt(p, u, 2.5)!;
  const b = ghostAt(p, u, 3.5)!;
  assert.ok(a.dx !== b.dx && a.opacity > 0);
  assert.equal(ghostAt(planOf([line('a', 2, 6, 'ghost', [2])]), planOf([line('a', 2, 6, 'ghost', [2])]).units[0], 3), null, 'rows mode has no ghost');
});

test('echo-stack: the smear exit stretches and fades the word in its last frames, after its reading time; the cut does not', () => {
  const smear = planOf([line('a', 1, 2, 'smear', [1]), line('b', 6, 7, 'next', [6])], { exit: 'smear' });
  const u = smear.units[0];
  assert.ok(u.smearAt !== null);
  const before = poseAt(smear, u, u.smearAt! - 0.01);
  assert.deepEqual([before.sx, before.opacity], [1, 1]);
  const late = poseAt(smear, u, u.to - 0.01);
  assert.ok(late.sx > 1.25 && late.opacity < 0.4 && late.blur > 5);
  assert.ok(u.smearAt! - u.from >= 0.3 + 0.12, 'the reading time comes first');
  assert.ok(u.to - 2 < 0.5 + 0.4, 'it still leaves soon after the line');
  const cut = planOf([line('a', 1, 2, 'smear', [1])]);
  assert.equal(cut.units[0].smearAt, null);
  assert.deepEqual(poseAt(cut, cut.units[0], cut.units[0].to - 0.01).opacity, 1);
  // a word cut short by the next word gets no smear when it has not been read
  const quick = planOf([line('a', 1, 2, 'one two', [1, 1.35])], { exit: 'smear' });
  assert.equal(quick.units[0].smearAt, null);
});

test('echo-stack: the key word marked in the line is its own colour only when hero is on', () => {
  const l = line('a', 1, 3, 'light the fire', [1, 1.8, 2.4], { htmlText: 'light the <b>fire</b>' });
  const heroes = (options: unknown) => planOf([l], options).units.flatMap(u => u.rows.filter(r => r.hero).map(r => r.text));
  assert.deepEqual(heroes({}), ['THE FIRE'], 'a row that holds the key word is in its colour whole');
  assert.deepEqual(heroes({ hero: false }), []);
  assert.deepEqual(heroes({ together: false }), ['FIRE']);
});

test('echo-stack: a variant gives a different plan from the default', () => {
  const l = [line('a', 1, 5, 'one two three four', [1, 2, 3, 4])];
  const mine = (options: unknown) => JSON.stringify(planOf(l, options));
  const base = mine({});
  for (const v of VARIANTS) assert.notEqual(mine(v), base, `${JSON.stringify(v)} plans the same as the default`);
});

test('echo-stack: options of the wrong kind or range give the default look', () => {
  const l = [line('a', 1, 5, 'one two three four', [1, 2, 3, 4])];
  const same = (a: unknown, b: unknown) => assert.deepEqual(JSON.stringify(planOf(l, a)), JSON.stringify(planOf(l, b)));
  same({ exit: 'nope', echo: { mode: 'nope', style: 3, drift: 'sideways-ish' }, case: 'x' }, {});
  same({ size: 'big', echo: { rows: 'many' }, hold: 'long', fill: 'yes' }, {});
  assert.equal(resolve({ echo: { rows: 99 } }).echo.rows, 6);
  assert.equal(resolve({ size: -4 }).size, 24);
});

test('echo-stack: the word is sized from the region and fits it, slam and smear included', () => {
  const l = [line('a', 1, 3, 'ANOTHER', [1])];
  const size = (r: { x: number; y: number; width: number; height: number }) => planOf(l, { exit: 'smear' }, r).units[0].size;
  const small = size({ x: 0, y: 0, width: 480, height: 540 });
  const big = size({ x: 0, y: 0, width: 960, height: 1080 });
  assert.ok(small < big, 'a smaller region gives smaller type');
  assert.ok(planOf(l, { exit: 'smear' }).units[0].size < optionsOf({}).size, 'a wide word is smaller than the size');
  // a short word is as big as the size says
  assert.equal(planOf([line('a', 1, 3, 'go', [1])]).units[0].size, optionsOf({}).size);
});

test('echo-stack: a unit lists no copies after it has gone', () => {
  const p = planOf([line('a', 1, 2, 'bye', [1])]);
  assert.deepEqual(unitsAt(p, p.units[0].to + 0.01), []);
});
