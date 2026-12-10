// new-look-per-line's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { choose, setOf } from '../../src/typokinetics/new-look-per-line/choose.ts';
import { COMPOSITIONS, DEFAULTS, optionsOf } from '../../src/typokinetics/new-look-per-line/options.ts';
import { boxesAt, dwellOf, pictureOf, plan, timeline, type StylePlan } from '../../src/typokinetics/new-look-per-line/plan.ts';
import { conform, held, runProblems, STAND_IN_MEASURE } from './conformance.ts';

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
    assert.deepEqual(a.map(x => [x.x.toFixed(1), x.y.toFixed(1), x.text]), b.map(x => [x.x.toFixed(1), x.y.toFixed(1), x.text]), `${only} still moves in its last moment`);
  }
});

test('new-look-per-line: a hard cut to the next line, and a fade only when nothing replaces it', () => {
  const lines = [line('a', 1, 3, 'first words'), line('b', 3.2, 5, 'second words')];
  const s = timeline(lines, optionsOf({}), manifest(), 30);
  assert.equal(s[0].to, 3.2);
  assert.equal(s[0].cut, true);
  assert.equal(s[1].cut, false);
  // its last word is sung at 4.1 s: it lands, stays still for its dwell (1 s for two words) after the line's end, then fades
  assert.equal(s[1].to, 5 + dwellOf(2, DEFAULTS.hold) + 0.15);
});

/** Bare letters, for checking a line's letters are all on screen. */
const letters = (s: string) => new Set([...s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]);
const shape = (p: StylePlan, t: number) => JSON.stringify(boxesAt(p, t).map(b => [b.x.toFixed(1), b.y.toFixed(1), b.w.toFixed(1), b.h.toFixed(1), b.text]));

/**
 * How long the first screen stands whole and still: from the moment its boxes stop changing (every letter of the line
 * on screen) to its fade or its cut.
 */
const dwellOfPlan = (p: StylePlan, text: string) => {
  const s = p.screens[0];
  const end = s.to - s.fadeOut - 1e-3;
  const last = shape(p, end);
  const shown = new Set(boxesAt(p, end).flatMap(b => [...letters(b.text)]));
  for (const ch of letters(text)) assert.ok(shown.has(ch), `"${ch}" of "${text}" is not on screen as the screen ends (${s.comp})`);
  let t = end;
  while (t - 0.01 > s.from && shape(p, t - 0.01) === last) t -= 0.01;
  return end - t;
};

const RULE = (n: number) => (n <= 2 ? 1 : 0.3 + 0.12 * n);
const CASES: [number, number, string][] = [
  [0.5, 1, 'burn'],
  [0.6, 2, 'draw it'],
  [1.5, 3, 'into the light'],
  [3, 6, 'every window holds a spark tonight'],
];

test('new-look-per-line: with a gap after it, every composition holds a line whole and still for 0.3 s + 0.12 s a word (about 1 s for a word or two)', () => {
  for (const only of COMPOSITIONS)
    for (const [dur, n, text] of CASES) {
      const p = planOf([line('a', 1, 1 + dur, text), line('b', 20, 22, 'much later')], { only });
      const d = dwellOfPlan(p, text);
      assert.ok(d >= RULE(n) - 0.02, `${only}, ${n} words in ${dur} s: whole and still ${d.toFixed(2)} s, wants ${RULE(n).toFixed(2)} s`);
    }
});

test('new-look-per-line: with the next line straight after, a line stands still for its dwell or half its screen, whichever is less', () => {
  for (const only of COMPOSITIONS)
    for (const [dur, n, text] of CASES) {
      const p = planOf([line('a', 1, 1 + dur, text), line('b', 1 + dur, 3 + dur, 'right after')], { only });
      const want = Math.min(RULE(n), 0.5 * dur);
      const d = dwellOfPlan(p, text);
      assert.ok(d >= want - 0.02, `${only}, ${n} words in ${dur} s: whole and still ${d.toFixed(2)} s, wants ${want.toFixed(2)} s`);
    }
});

test('new-look-per-line: a longer hold keeps a line whole and still longer', () => {
  for (const only of COMPOSITIONS) {
    const lines = [line('a', 1, 2.5, 'into the light'), line('b', 20, 22, 'much later')];
    const short = dwellOfPlan(planOf(lines, { only }), 'into the light');
    const long = dwellOfPlan(planOf(lines, { only, hold: 2 }), 'into the light');
    assert.ok(long >= 1.98 && long > short + 1, `${only}: hold 2 gives ${long.toFixed(2)} s (default ${short.toFixed(2)} s)`);
  }
});

test('new-look-per-line: lines that start together both show, one after the other', () => {
  const p = planOf([line('a', 2, 3, 'first one'), line('b', 2, 3.5, 'second one')]);
  const seen = new Set<string>();
  for (let t = 2; t < 5; t += 0.02) for (const b of boxesAt(p, t)) seen.add(b.text.toLowerCase());
  assert.ok([...seen].some(x => x.includes('first') || 'first'.includes(x)), 'the first line never shows');
  assert.ok([...seen].some(x => x.includes('second') || 'second'.includes(x)), 'the second line never shows');
});

test('new-look-per-line: with flip, the picture keeps a line\'s tone until its words have gone', () => {
  const lines = [line('a', 1, 2, 'hold on'), line('b', 10, 11, 'later')];
  const want = pictureOf(lines, { flip: true }, manifest());
  const s = timeline(lines, optionsOf({ flip: true }), manifest(), 30)[0];
  for (const t of [s.to - 0.1, s.to - 0.01, s.to + 0.05]) assert.equal(want(t), s.tone, `at ${t.toFixed(2)} s, the screen goes at ${s.to.toFixed(2)} s`);
  assert.equal(want(s.to + 1), null);
});

test('new-look-per-line: a short line is tiled at least two copies across', () => {
  for (const text of ['hold it', 'into the light']) {
    const p = planOf([line('a', 1, 2, text), line('b', 20, 22, 'much later')], { only: 'tiled' });
    const rows = new Map<string, number>();
    for (const b of boxesAt(p, 2.5)) if (b.text === text) rows.set((b.y + b.h / 2).toFixed(0), (rows.get((b.y + b.h / 2).toFixed(0)) ?? 0) + 1);
    assert.ok([...rows.values()].some(n => n >= 2), `"${text}": no row with two copies (${JSON.stringify([...rows])})`);
  }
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

test('new-look-per-line: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is drawn within 0.2 s and a frame, and nothing stays longer after the run than after its last line alone', () => {
  const style = { plan, boxesAt, optionsOf };
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(style, {}, fps), [], `${fps} fps`);
  // the check sees a queue: with every line held 0.4 s behind the one before, both runs fail it
  const queued = runProblems(held(style, 0.4));
  assert.ok(queued.some(x => x.startsWith('20 one-word')) && queued.some(x => x.startsWith('20 two-word')), queued.join(' | '));
});
