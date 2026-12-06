// _template's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/_template/options.ts';
import { boxesAt, plan } from '../../src/typokinetics/_template/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// variants: the score options that reach each look other than the default, one entry a row of your member → setting
// table (e.g. { variant: 'stack' }). The Review Focus tests run again on each. The template has none.
// A style with a `picture` gives it here too (`picture: pictureOf`): its answers are then checked against the cap.
conform('_template', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: [] });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 30 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });

test('_template: a line fades in from its start and is gone once its hold and fade are over', () => {
  const o = optionsOf({});
  const p = planOf([line('a', 2, 4, 'hold the line')]);
  assert.deepEqual(boxesAt(p, 1.9), []);
  assert.deepEqual(boxesAt(p, 2), []);
  assert.equal(boxesAt(p, 3).map(b => b.text).join(' '), 'hold the line');
  assert.deepEqual(boxesAt(p, 4 + o.hold + 0.01), []);
});

test('_template: the next line replaces the one before, never on top of it', () => {
  const p = planOf([line('a', 1, 4, 'first line'), line('b', 3, 6, 'second line')]);
  for (let t = 0; t < 7; t += 0.05) {
    const texts = new Set(boxesAt(p, t).map(b => b.text));
    assert.ok(!(texts.has('first line') && texts.has('second line')), `both lines at ${t.toFixed(2)} s`);
  }
  assert.equal(boxesAt(p, 3.5)[0]?.text, 'second line');
});

test('_template: a long line wraps into rows and gets smaller to fit a small region', () => {
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const words = Array.from({ length: 12 }, (_, i) => `word${i}`).join(' ');
  const p = plan({ lines: [line('a', 0, 5, words)], region: small, options: optionsOf({}), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
  const boxes = boxesAt(p, 2.5);
  assert.ok(boxes.length > 1, 'more than one row');
  assert.equal(boxes.map(b => b.text).join(' '), words);
  assert.ok(boxes[0].h < optionsOf({}).size);
});
