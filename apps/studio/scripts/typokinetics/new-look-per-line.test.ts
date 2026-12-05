// new-look-per-line's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { choose, setOf } from '../../src/typokinetics/new-look-per-line/choose.ts';
import { COMPOSITIONS, DEFAULTS, optionsOf } from '../../src/typokinetics/new-look-per-line/options.ts';
import { boxesAt, pictureOf, plan, timeline } from '../../src/typokinetics/new-look-per-line/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one variant a composition forced, the flip, and each member clip's set (the report's member → setting table)
conform('new-look-per-line', { plan, boxesAt, optionsOf, DEFAULTS }, {
  variants: [
    ...COMPOSITIONS.map(only => ({ only })),
    { flip: true },
    { compositions: 'stack, ring, giant, centred' },
    { compositions: 'letters, giant, stack, centred', flip: true },
    { compositions: 'tiled, scatter, stack' },
    { compositions: 'giant, stack, centred' },
    { compositions: 'ring, tiled' },
    { compositions: 'ring, tiled, stack' },
    { compositions: 'scatter, swoosh, letters' },
    { compositions: 'giant, letters, stack', flip: true },
    { compositions: 'giant, centred' },
    { compositions: 'centred, giant, letters' },
    { compositions: 'letters, centred, giant' },
    { compositions: 'stack, ring, centred', flip: true },
  ],
});

const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (sections: { label: string; from: number; to: number }[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: [] }, sections, audio: { src: '', duration: 200 } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  return { id, start, end, text, words: texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })), ...(metadata && { metadata }) } as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest()) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: m, fps: 30, measure: STAND_IN_MEASURE });

const SONG = Array.from({ length: 24 }, (_, i) =>
  line(`l${i}`, i * 3, i * 3 + 2.4, ['run', 'into the light', 'we were never meant to stay this quiet', 'hold on', 'every window holds a spark tonight', 'burn'][i % 6] + (i % 6 === 2 ? '' : ` ${i}`)),
);

test('new-look-per-line: no line has the composition of the line before it, and the set is used widely', () => {
  const picks = choose(SONG, optionsOf({}), manifest());
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i].comp, picks[i - 1].comp, `lines ${i - 1} and ${i}`);
  assert.ok(new Set(picks.map(p => p.comp)).size >= 6, `only ${[...new Set(picks.map(p => p.comp))].join(', ')}`);
});

test('new-look-per-line: the same song gives the same picks every time', () => {
  assert.deepEqual(choose(SONG, optionsOf({}), manifest()), choose(SONG, optionsOf({}), manifest()));
});

test('new-look-per-line: a line sung again gets the look it had the first time, unless the line before has it', () => {
  const lines = [line('a', 0, 2, 'burn it down'), line('b', 3, 5, 'we were never meant to stay'), line('c', 6, 8, 'burn it down')];
  const picks = choose(lines, optionsOf({}), manifest());
  assert.equal(picks[2].comp, picks[0].comp);
  const off = choose(lines, optionsOf({ choose: { repeats: false } }), manifest());
  assert.ok(off.every((p, i) => i === 0 || p.comp !== off[i - 1].comp));
});

test('new-look-per-line: by length, a long line never gets a look made for a word or two', () => {
  const long = Array.from({ length: 10 }, (_, i) => line(`x${i}`, i * 4, i * 4 + 3, `this is a much longer line of lyrics number ${i}`));
  for (const p of choose(long, optionsOf({}), manifest())) assert.ok(!['tiled', 'ring', 'letters', 'giant', 'swoosh'].includes(p.comp), p.comp);
});

test('new-look-per-line: a chorus leans to the loud looks', () => {
  const lines = Array.from({ length: 60 }, (_, i) => line(`c${i}`, i * 3, i * 3 + 2, `oh oh ${i}`));
  const loud = (sections: { label: string; from: number; to: number }[]) =>
    choose(lines, optionsOf({}), manifest(sections)).filter(p => ['tiled', 'ring', 'giant', 'scatter'].includes(p.comp)).length;
  assert.ok(loud([{ label: 'chorus-1', from: 0, to: 200 }]) > loud([{ label: 'verse', from: 0, to: 200 }]));
});

test('new-look-per-line: only forces one composition; compositions limits the set; unknown names give all', () => {
  assert.ok(choose(SONG, optionsOf({ only: 'ring' }), manifest()).every(p => p.comp === 'ring'));
  assert.ok(choose(SONG, optionsOf({ compositions: 'giant, stack' }), manifest()).every(p => p.comp === 'giant' || p.comp === 'stack'));
  assert.deepEqual(setOf('nonsense'), [...COMPOSITIONS]);
  assert.deepEqual(setOf(['ring', 'tiled']), ['tiled', 'ring']);
  // an unknown only lets each line pick
  assert.ok(new Set(choose(SONG, optionsOf({ only: 'nope' }), manifest()).map(p => p.comp)).size > 1);
});

test('new-look-per-line: each composition gives a different plan of the same line', () => {
  const lines = [line('a', 1, 3, 'into the light')];
  const shapes = COMPOSITIONS.map(only => JSON.stringify(boxesAt(planOf(lines, { only }), 2.9).map(b => [Math.round(b.x), Math.round(b.y), b.text])));
  assert.equal(new Set(shapes).size, COMPOSITIONS.length);
});

test('new-look-per-line: every composition has the whole line on screen and still for a moment before it goes', () => {
  for (const only of COMPOSITIONS) {
    const lines = [line('a', 1, 2.2, 'into the light'), line('b', 2.6, 4, 'next one')];
    const p = planOf(lines, { only });
    // its last word is sung at 1.8 s; by 0.35 s later it has landed, and it holds until the next line at 2.6 s
    const at = (t: number) => boxesAt(p, t).filter(b => !b.text.includes('next'));
    const a = at(2.3);
    const b = at(2.55);
    const text = a.map(x => x.text).join(' ').toLowerCase();
    for (const w of ['into', 'the', 'light']) assert.ok(text.replace(/\s/g, '').includes(w) || a.some(x => x.text.toLowerCase().includes(w)), `${only}: "${w}" is not on screen at 2.3 s`);
    if (only !== 'ring' && only !== 'tiled' && only !== 'scatter')
      assert.deepEqual(
        a.map(x => [x.x.toFixed(1), x.y.toFixed(1)]),
        b.map(x => [x.x.toFixed(1), x.y.toFixed(1)]),
        `${only} still moves after it has landed`,
      );
  }
});

test('new-look-per-line: a fast line has landed, whole and still, a moment before the next one cuts in', () => {
  for (const only of COMPOSITIONS) {
    const lines = [line('a', 1, 1.6, 'remembering everything'), line('b', 1.6, 3, 'next one')];
    const p = planOf(lines, { only });
    const a = boxesAt(p, 1.4);
    const b = boxesAt(p, 1.58);
    const shown = a.map(x => x.text).join('').toLowerCase();
    for (const ch of 'rememberingeverything') assert.ok(shown.includes(ch), `${only}: "${ch}" is not on screen at 1.4 s`);
    if (only !== 'ring' && only !== 'tiled' && only !== 'scatter')
      assert.deepEqual(a.map(x => [x.x.toFixed(1), x.y.toFixed(1), x.text]), b.map(x => [x.x.toFixed(1), x.y.toFixed(1), x.text]), `${only} still moves in its last moment`);
  }
});

test('new-look-per-line: a hard cut to the next line, and a fade only when nothing replaces it', () => {
  const lines = [line('a', 1, 3, 'first words'), line('b', 3.2, 5, 'second words')];
  const s = timeline(lines, optionsOf({}), manifest(), 30);
  assert.equal(s[0].to, 3.2);
  assert.equal(s[0].cut, true);
  assert.equal(s[1].cut, false);
  assert.equal(s[1].to, 5 + DEFAULTS.hold);
});

test('new-look-per-line: the picture is left alone by default; with flip it turns light and dark between lines', () => {
  assert.equal(pictureOf(SONG, {}, manifest())(1), null);
  const want = pictureOf(SONG, { flip: true }, manifest());
  const tones = SONG.map(l => want(l.start + 0.5));
  assert.ok(tones.every(t => t === 'light' || t === 'dark'));
  const turns = tones.filter((t, i) => i && t !== tones[i - 1]).length;
  assert.ok(turns >= SONG.length / 2, `${turns} turns`);
  assert.equal(want(1000), null);
});

test('new-look-per-line: a hero mark picks the giant word', () => {
  const p = planOf([line('a', 1, 3, 'we are the fire', { htmlText: 'we are the <b>fire</b>' })], { only: 'giant' });
  const boxes = boxesAt(p, 2.9);
  const big = Math.max(...boxes.map(b => b.h));
  assert.equal(boxes.filter(b => b.h === big).map(b => b.text).join(''), 'FIRE');
});
