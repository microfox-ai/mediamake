// spotlight-stack's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/spotlight-stack/options.ts';
import { boxesAt, plan, settle, spotlightAt, stacksAt } from '../../src/typokinetics/spotlight-stack/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// the member clips each variant reaches (see the report's member → setting table)
const VARIANTS: Record<string, unknown>[] = [
  { texture: 'grain' }, // bc2a6606bb56: grain on the letters
  { spotlight: 'focus' },
  { spotlight: 'fill' },
  { rows: 'repeat' },
  { rows: 'repeat', spotlight: 'focus', align: 'centre' }, // 6a7bb4468c8c
  { rows: 'repeat', spotlight: 'fill' }, // 6e9a04fe5ef8
  { rows: 'repeat', spotlight: 'fill', repeat: { count: 3 }, align: 'centre', texture: 'stripes' }, // 7c5406827dcb
  { spotlight: 'scale', grow: 2.4, align: 'right', maxRows: 3 }, // 1c7e74527101
];
conform('spotlight-stack', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 0, y: 0, width: 300, height: 200 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const timed = (id: string, start: number, text: string, step = 0.5, html?: string): LyricLine => {
  const words = text.split(/\s+/).map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step }));
  return { id, start, end: start + words.length * step, text, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const bare = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const SHIFT = 0.11;

test('spotlight-stack: the whole stack is on screen from the line start, a row a word, in the line order', () => {
  const p = planOf([timed('a', 2, 'one two three four')]);
  const boxes = boxesAt(p, 2.02);
  assert.deepEqual(boxes.map(b => b.text), ['ONE', 'TWO', 'THREE', 'FOUR']);
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].y >= boxes[i - 1].y + boxes[i - 1].h - 0.01, 'rows run top to bottom without overlap');
});

test('spotlight-stack: the spotlight reaches a row at its word time over about 3 frames, and the weights add up to 1 once the first row has come', () => {
  const line = timed('a', 2, 'one two three four');
  const p = planOf([line]);
  const s = p.screens[0];
  const at = (t: number) => spotlightAt(s, t, p.o.shift);
  assert.ok(at(2.0)[0] < 0.05 && at(2.0 + SHIFT)[0] > 0.99, 'first row swells over the shift');
  // row 2 (word 3, sung at 3.0) takes it over 0.11 s: before 3.0 nothing, after 3.0 + shift all
  assert.ok(at(2.99)[2] < 0.01);
  assert.ok(at(3.0 + SHIFT + 0.01)[2] > 0.99);
  assert.ok(at(3.0 + SHIFT + 0.01)[1] < 0.01, 'the row it leaves has settled back in the same pass');
  for (let t = 2 + SHIFT; t < 4.5; t += 0.013) assert.ok(Math.abs(at(t).reduce((a, b) => a + b, 0) - 1) < 1e-9, `weights at ${t}`);
  // the last row keeps it until the handover
  assert.ok(at(4.2)[3] > 0.99);
});

test('spotlight-stack: the sung row is 1.4-1.8 times the others, and every row stays legible at every moment', () => {
  for (const options of [{}, { spotlight: 'focus' }, { spotlight: 'fill' }, { rows: 'repeat' }]) {
    const o = settle(options);
    const p = planOf([timed('a', 2, 'one two three four five'), timed('b', 6, 'hold on to the light now')], options);
    for (let t = 2; t < 9; t += 0.02)
      for (const d of stacksAt(p, t)) {
        const stack = d.rows.filter(r => !r.caption);
        const top = Math.max(...stack.map(r => r.size));
        for (const r of stack) {
          assert.ok(r.size >= 0.5 * top - 1e-6, `${JSON.stringify(options)}: a row is ${r.size} of ${top} at ${t.toFixed(2)}`);
          assert.ok(r.opacity >= Math.min(0.45, o.quiet) - 1e-9, 'its strength stays above the floor');
          assert.ok(r.blur <= 3, 'its blur stays within 3 px');
        }
      }
    // settled on a row: the sung one is the biggest by the swell asked for
    const d = stacksAt(p, 2.5 + 0.0)[0];
    const lit = d.rows.filter(r => !r.caption);
    const sung = lit.reduce((a, b) => (a.lit > b.lit ? a : b));
    const others = lit.filter(r => r !== sung);
    const ratio = sung.size / Math.max(...others.map(r => r.size));
    if (o.spotlight === 'scale') assert.ok(ratio >= 1.4 && ratio <= 1.9, `scale swell ${ratio}`);
    if (o.spotlight === 'fill') assert.ok(sung.sy >= 2, 'the sung row stretches tall');
  }
});

test('spotlight-stack: a hero word row grows a little more and takes the hero colour', () => {
  const p = planOf([timed('a', 1, 'we hold the light', 0.6, 'we hold the <b>light</b>')]);
  const s = p.screens[0];
  assert.deepEqual(s.rows.map(r => r.hero), [false, false, false, true]);
  assert.ok(s.rows[3].ratio > s.rows[2].ratio);
  const none = planOf([timed('a', 1, 'we hold the light', 0.6, 'we hold the <b>light</b>')], { hero: false });
  assert.equal(none.screens[0].rows[3].ratio, none.screens[0].rows[2].ratio);
});

test('spotlight-stack: a long line puts neighbouring words in a row, six rows at most, and every row fits the box', () => {
  const text = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
  for (const region of [REGION, SMALL]) {
    const p = planOf([timed('a', 1, text, 0.3)], {}, region);
    const s = p.screens[0];
    assert.ok(s.rows.length <= 6 && s.rows.length >= 3, `${s.rows.length} rows`);
    assert.equal(s.rows.map(r => r.text.toLowerCase()).join(' '), text);
    for (let t = 1; t < 7; t += 0.1)
      for (const b of boxesAt(p, t)) {
        assert.ok(b.x >= s.box.x - 0.5 && b.x + b.w <= s.box.x + s.box.w + 0.5, 'inside the box across');
        assert.ok(b.y >= s.box.y - 0.5 && b.y + b.h <= s.box.y + s.box.h + 0.5, 'inside the box down');
      }
  }
});

test('spotlight-stack: with no word times the spotlight steps evenly through the line', () => {
  const p = planOf([bare('a', 4, 8, 'one two three four')]);
  assert.deepEqual(p.screens[0].rows.map(r => +r.start.toFixed(2)), [4, 5, 6, 7]);
});

test('spotlight-stack: the next line replaces the stack in one pass, nothing of the old stays beside the new', () => {
  const a = timed('a', 1, 'first line here', 0.6);
  const b = timed('b', 2.2, 'second line now', 0.6);
  const p = planOf([a, b]);
  for (let t = 1; t < 5; t += 1 / 30) {
    const ids = new Set(stacksAt(p, t).map(d => d.id));
    assert.ok(ids.size <= 1, `two stacks at ${t.toFixed(2)}`);
  }
  assert.ok(boxesAt(p, 2.19).some(x => x.text === 'FIRST'));
  assert.ok(boxesAt(p, 2.2).some(x => x.text === 'SECOND'));
  assert.ok(!boxesAt(p, 2.2).some(x => x.text === 'FIRST'));
});

test('spotlight-stack: a stack stays long enough to read, and a longer hold lengthens it', () => {
  const line = timed('a', 1, 'go go', 0.2);
  const p = planOf([line]);
  assert.ok(boxesAt(p, 1 + 0.3 + 0.12 * 2 - 0.01).length > 0, 'a short line is read for 0.3 s plus 0.12 s a word');
  const long = planOf([line], { hold: 3 });
  assert.ok(boxesAt(long, 1.4 + 2.9).length > 0 && boxesAt(p, 1.4 + 2.9).length === 0);
});

test('spotlight-stack: the repeat kind stacks the hero (or last) word, with the line small above, and runs down it on the word times', () => {
  const marked = timed('a', 1, 'carry the fire forward', 0.5, 'carry the <b>fire</b> forward');
  const p = planOf([marked], { rows: 'repeat' });
  const s = p.screens[0];
  assert.deepEqual(s.rows.map(r => r.text), ['CARRY THE FIRE FORWARD', 'FIRE', 'FIRE', 'FIRE', 'FIRE', 'FIRE']);
  assert.ok(s.rows[0].caption && s.caption < s.size);
  const last = planOf([timed('a', 1, 'carry the fire', 0.5)], { rows: 'repeat', repeat: { count: 3 } }).screens[0];
  assert.deepEqual(last.rows.slice(1).map(r => r.text), ['FIRE', 'FIRE', 'FIRE']);
  assert.deepEqual(last.rows.slice(1).map(r => +r.start.toFixed(2)), [1, 1.5, 2]);
  // a verse (more than 8 words) stacks its words instead
  const verse = planOf([timed('a', 1, 'one two three four five six seven eight nine', 0.3)], { rows: 'repeat' }).screens[0];
  assert.ok(verse.rows.every(r => r.text !== 'NINE' || verse.rows.filter(x => x.text === 'NINE').length === 1));
});

test('spotlight-stack: each look gives a different plan, and a wrong value gives the default look', () => {
  const line = [timed('a', 1, 'one two three four')];
  const draw = (o: unknown) => JSON.stringify(Array.from({ length: 8 }, (_, i) => stacksAt(planOf(line, o), 1.3 + i * 0.3)));
  const base = draw({});
  for (const o of [{ spotlight: 'focus' }, { spotlight: 'fill' }, { rows: 'repeat' }, { align: 'right' }, { align: 'centre' }]) assert.notEqual(draw(o), base, JSON.stringify(o));
  for (const o of [{ spotlight: 'nope' }, { rows: 7 }, { align: null }, { grow: 'big' }, { repeat: 'x' }, { texture: 'x' }]) assert.equal(draw(o), base, JSON.stringify(o));
});

test('spotlight-stack: optionsOf merges repeat one level deep', () => {
  assert.deepEqual(optionsOf({ repeat: { count: 3 } }).repeat, { count: 3 });
  assert.equal(optionsOf({ spotlight: 'fill' }).hold, DEFAULTS.hold);
});
