// boiling-block's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/boiling-block/options.ts';
import { blockOf, boxesAt, drawingAt, dwellOf, fontOf, jitterOf, piecesOf, plan, screensAt, trusted } from '../../src/typokinetics/boiling-block/plan.ts';
import { conform, held, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// one variant a member clip that differs from the default (the report's member → setting table)
const MEMBERS: Record<string, Record<string, unknown>> = {
  fb63d7743a22: { layout: 'line', font: 'Caveat Brush', allCaps: false },
  '9bca33358109': { texture: 'cut paper', boil: { skew: 2.5 }, enter: 'cut' },
  '961f0dcf15e3': { font: 'Caveat Brush', boil: { strength: 0.5 }, enter: 'cut' },
  '71d59f9dbc5b': { boil: { rate: 4, strength: 0.4, skew: 0 }, enter: 'cut' },
  baa25d8d566d: { texture: 'sketch', align: 'left', enter: 'cut' },
  '6339550ecf5f': { texture: 'torn', boil: { strength: 0.5 }, enter: 'cut' },
  fbf6702962f3: { texture: 'torn', layout: 'line', boil: { strength: 0.7, rate: 2 }, enter: 'cut' },
  cf6181e84196: { texture: 'ink smear', exit: 'scribble' },
};
conform('boiling-block', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: Object.values(MEMBERS) });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });

test('boiling-block: a line is whole from its first frame, and gone after it has been read', () => {
  const p = planOf([line('a', 2, 4, 'hold the line')]);
  assert.deepEqual(boxesAt(p, 1.99), []);
  assert.equal(boxesAt(p, 2).map(b => b.text).join(' '), 'HOLD THE LINE');
  assert.equal(boxesAt(p, 3.9).map(b => b.text).join(' '), 'HOLD THE LINE');
  assert.ok(boxesAt(p, 4 + DEFAULTS.hold - 0.02).length, 'it stays its hold after it is sung');
  assert.deepEqual(boxesAt(p, 4 + DEFAULTS.hold + 0.01), []);
});

test('boiling-block: the next line cuts the one before; they are never on screen together', () => {
  const p = planOf([line('a', 1, 4, 'first line'), line('b', 3, 6, 'second line')]);
  for (let t = 0; t < 8; t += 1 / 30) assert.ok(screensAt(p, t).length <= 1, `two lines at ${t.toFixed(2)} s`);
  assert.equal(boxesAt(p, 2.99).map(b => b.text).join(' '), 'FIRST LINE');
  assert.equal(boxesAt(p, 3).map(b => b.text).join(' '), 'SECOND LINE');
});

test('boiling-block: a short line stays about a second, a long one its reading time, and hold lengthens it', () => {
  const short = planOf([line('a', 1, 1.3, 'go')]).screens[0];
  assert.ok(short.to - short.from >= 1, `a short line shows ${(short.to - short.from).toFixed(2)} s`);
  const long = planOf([line('a', 1, 2, 'one two three four five six seven eight nine ten')]).screens[0];
  assert.ok(long.to - long.scrambleTo >= dwellOf(10) - 1e-9, 'a long line sung fast still stays to be read');
  const held = planOf([line('a', 1, 3, 'hold on')], { hold: 3 }).screens[0];
  assert.ok(Math.abs(held.to - 6) < 1e-9, `hold 3 keeps it to 6 s, not ${held.to}`);
});

test('boiling-block: in a long gap a line leaves within 2 s of its end', () => {
  const p = planOf([line('a', 1, 2, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty')]);
  assert.ok(p.screens[0].to <= 4 + 1e-9);
});

test('boiling-block: the drawing changes every `rate` frames, never in between, and is the same on every render', () => {
  const p = planOf([line('a', 1, 5, 'boil me')], { boil: { rate: 3 } });
  const s = p.screens[0];
  const at = (f: number) => drawingAt(p, s, s.from + f / 30);
  assert.equal(at(7).step, at(8).step);
  assert.notEqual(at(8).step, at(9).step);
  const j = (f: number) => jitterOf(s.seed, at(f).step, 0, at(f).move, p.texture);
  assert.deepEqual(j(30), j(31));
  assert.notDeepEqual(j(30), j(33));
  assert.deepEqual(j(30), jitterOf(planOf([line('a', 1, 5, 'boil me')]).screens[0].seed, at(30).step, 0, at(30).move, p.texture));
  const twos = planOf([line('a', 1, 5, 'boil me')], { boil: { rate: 2 } });
  assert.notEqual(drawingAt(twos, twos.screens[0], s.from + 7 / 30).step, drawingAt(twos, twos.screens[0], s.from + 8 / 30).step);
});

test('boiling-block: at the default strength the boil moves a letter only a few pixels; the scramble moves it more, and only at the start', () => {
  const p = planOf([line('a', 1, 5, 'read me')]);
  const s = p.screens[0];
  for (let f = 10; f < 100; f++) {
    const d = drawingAt(p, s, s.from + f / 30);
    assert.equal(d.phase, 'boil');
    for (let i = 0; i < 7; i++) {
      const j = jitterOf(s.seed, d.step, i, d.move, p.texture);
      assert.ok(Math.abs(j.dx) <= 0.02 && Math.abs(j.dy) <= 0.02, `letter ${i} moves ${(j.dx * s.size).toFixed(1)}, ${(j.dy * s.size).toFixed(1)} px`);
      assert.ok(Math.abs(j.rot) <= 2.5);
    }
    const b = blockOf(s.seed, d.step, d);
    assert.ok(Math.abs(b.skew) <= 1.6 && Math.abs(b.rot) <= 0.5);
  }
  assert.equal(drawingAt(p, s, s.from).phase, 'scramble');
  assert.ok(drawingAt(p, s, s.from).move > 5);
  const cut = planOf([line('a', 1, 5, 'read me')], { enter: 'cut' });
  assert.equal(drawingAt(cut, cut.screens[0], 1).phase, 'boil');
});

test('boiling-block: a scribbled exit comes after the hold, and only when no line replaces it', () => {
  const p = planOf([line('a', 1, 3, 'scribble me out'), line('b', 20, 22, 'next')], { exit: 'scribble' });
  const s = p.screens[0];
  assert.ok(s.scribbleFrom >= 3 + DEFAULTS.hold - 1e-9);
  assert.equal(drawingAt(p, s, s.scribbleFrom - 0.01).phase, 'boil');
  assert.equal(drawingAt(p, s, s.scribbleFrom + 0.05).phase, 'scribble');
  const cut = planOf([line('a', 1, 3, 'scribble me out'), line('b', 3.2, 5, 'next')], { exit: 'scribble' });
  assert.equal(cut.screens[0].scribbleFrom, Infinity);
});

test('boiling-block: a short line is one big row, a long line stacks into rows that fill the region', () => {
  const short = planOf([line('a', 1, 3, 'fire')]).screens[0];
  assert.equal(short.rows.length, 1);
  assert.ok(short.rows[0].size >= DEFAULTS.size - 1e-9);
  const long = planOf([line('a', 1, 5, 'we were never meant to stay this quiet tonight')]).screens[0];
  assert.ok(long.rows.length >= 3, `${long.rows.length} rows`);
  assert.ok(long.block.h > REGION.height * 0.6, `the stack is only ${long.block.h.toFixed(0)} px tall`);
  // fitted: the rows are about as wide as each other
  const widths = long.rows.map(r => r.w);
  assert.ok(Math.min(...widths) > 0.6 * Math.max(...widths));
});

test('boiling-block: the line layout is one small row in the middle', () => {
  const s = planOf([line('a', 1, 3, 'ki meri ankhon par')], { layout: 'line', allCaps: false }).screens[0];
  assert.equal(s.rows.length, 1);
  assert.ok(s.size < DEFAULTS.size * 0.5);
  assert.ok(Math.abs(s.rows[0].x + s.rows[0].w / 2 - (REGION.x + REGION.width / 2)) < 1);
  assert.equal(s.rows[0].text, 'ki meri ankhon par');
});

test('boiling-block: left alignment sets every row at the same left edge', () => {
  const s = planOf([line('a', 1, 5, 'hand drawn title for you')], { align: 'left' }).screens[0];
  assert.ok(s.rows.length > 1);
  assert.ok(s.rows.every(r => Math.abs(r.x - s.rows[0].x) < 1e-9));
});

test('boiling-block: each member setting gives a plan of its own', () => {
  const lines = [line('a', 1, 4, 'every now and then'), line('b', 6, 8, 'never')];
  const key = (o: unknown) => {
    const p = planOf(lines, o);
    const s = p.screens[0];
    return JSON.stringify({ p: { ...p, screens: undefined }, rows: s.rows, to: s.to, scr: s.scrambleTo, sc: s.scribbleFrom, d: drawingAt(p, s, 2) });
  };
  const keys = [key({}), ...Object.values(MEMBERS).map(key)];
  assert.equal(new Set(keys).size, keys.length);
});

test('boiling-block: the texture picks its own font unless one is named; wrong values fall back', () => {
  assert.equal(fontOf(trusted({})), 'Permanent Marker');
  assert.equal(fontOf(trusted({ texture: 'cut paper' })), 'Anton');
  assert.equal(fontOf(trusted({ font: 'Caveat Brush', texture: 'torn' })), 'Caveat Brush');
  const o = trusted({ texture: 'velvet', boil: { rate: -2, strength: 'x' }, layout: 3, enter: 'fly' });
  assert.equal(o.texture, 'marker');
  assert.deepEqual(o.boil, DEFAULTS.boil);
  assert.equal(o.layout, 'fill');
  assert.equal(o.enter, 'scramble');
});

test('boiling-block: Latin words boil letter by letter, other scripts word by word', () => {
  assert.deepEqual(piecesOf('GO ON'), ['G', 'O', ' ', 'O', 'N']);
  assert.deepEqual(piecesOf('మనసు 心'), ['మనసు', ' ', '心']);
});

test('boiling-block: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is drawn within 0.2 s and a frame, and nothing stays longer after the run than after its last line alone', () => {
  const style = { plan, boxesAt, optionsOf };
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(style, {}, fps), [], `${fps} fps`);
  // the check sees a queue: with every line held 0.4 s behind the one before, both runs fail it
  const queued = runProblems(held(style, 0.4));
  assert.ok(queued.some(x => x.startsWith('20 one-word')) && queued.some(x => x.startsWith('20 two-word')), queued.join(' | '));
});
