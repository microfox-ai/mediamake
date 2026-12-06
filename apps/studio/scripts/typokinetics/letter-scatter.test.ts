// letter-scatter's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/letter-scatter/options.ts';
import { boxesAt, dwellOf, graphemes, hitsOf, lettersAt, linksAt, plan } from '../../src/typokinetics/letter-scatter/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table in the report (88125c458785, the example, is the default)
export const VARIANTS = [
  { scatter: 'orbit', caps: false, size: 90 }, // 5a4c4b6c133e: small lowercase letters on a slow ring, joined by arcs
  { scatter: 'spin-flip', caps: false, font: 'Inter', weight: 700, hairlines: false }, // 6cf0461473a0: letters spin round half a turn into place
  { scatter: 'orbit', font: 'DM Serif Display', spread: 0.6, hairlines: false }, // 3fc12d7c768d: serif letters drifting and tilted
  { scatter: 'spin-flip', rows: 'stair', hairlines: false }, // 9d1135d421f2: letters tumble into a diagonal stack
  { spread: 0.12, font: 'Anton', rows: 'centre', hairlines: false }, // d545fc04b0bc: a tight block whose letters slip out of line and back
];

conform('letter-scatter', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (beats: number[] = [], duration = 40) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
const timed = (id: string, start: number, end: number, text: string, html?: string): LyricLine => {
  const texts = text.split(' ');
  const step = (end - start) / texts.length;
  return {
    id,
    start,
    end,
    text,
    words: texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })),
    ...(html && { metadata: { htmlText: html } }),
  } as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest()) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: m, fps: 30, measure: STAND_IN_MEASURE });
const still = (p: ReturnType<typeof planOf>, t: number) => lettersAt(p, t).every(l => l.k === 0 && l.opacity === 1);
const key = (p: ReturnType<typeof planOf>, t: number) => JSON.stringify(lettersAt(p, t).map(l => [l.cx.toFixed(1), l.cy.toFixed(1), l.turn.toFixed(1)]));

test('letter-scatter: with no beats, or beat lock off, a line lands in its rows on its start', () => {
  const line = timed('a', 4, 6, 'time is form');
  assert.equal(hitsOf([line], {}, manifest())[0].t, 4);
  assert.equal(hitsOf([line], { beatLock: false }, manifest([3.9, 4.1, 4.4, 4.9]))[0].t, 4);
  const p = planOf([line]);
  assert.ok(still(p, 4.01), 'the letters are in their rows at the line start');
  assert.ok(lettersAt(p, 3.8).some(l => l.k > 0), 'they are still flying just before it');
});

test('letter-scatter: with beat lock on, a line lands on the beat nearest its start, never much later', () => {
  const line = timed('a', 4, 6, 'time is form');
  assert.equal(hitsOf([line], {}, manifest([3.0, 3.5, 3.92, 4.42, 4.92]))[0].t, 3.92);
  assert.equal(hitsOf([line], {}, manifest([3.6, 4.1, 4.6]))[0].t, 4.1);
  // the nearest beat is too late for the reading: it lands on the start instead
  assert.equal(hitsOf([line], {}, manifest([3.4, 4.4, 5.4]))[0].t, 4);
  const p = planOf([line], {}, manifest([3.6, 4.1, 4.6]));
  assert.ok(!still(p, 4.05) && still(p, 4.11), 'the snap is on the beat');
});

test('letter-scatter: a line with no next one stays whole and still for its reading time, and hold lengthens it', () => {
  const line = timed('a', 2, 4, 'we run before the thunder calls');
  const dwell = dwellOf(6, 0);
  const p = planOf([line]);
  assert.ok(still(p, 2.1) && still(p, 4 + dwell - 0.02), 'still in rows from its start to the end of its dwell');
  assert.equal(key(p, 2.1), key(p, 4 + dwell - 0.02), 'it does not move while it is read');
  assert.ok(!still(p, 4 + dwell + 0.1), 'it loosens after');
  assert.deepEqual(boxesAt(p, 4 + dwell + 0.6), [], 'and is gone');
  const held = planOf([line], { hold: 2 });
  assert.ok(still(held, 4 + dwell + 1.9), 'hold keeps it whole longer');
});

test('letter-scatter: at a handover one pass does both, and the old line keeps its reading time', () => {
  // an ordinary song: lines back to back, 0.8 s each
  const a = timed('a', 10, 10.8, 'glasses on');
  const b = timed('b', 10.8, 11.6, 'cape on');
  const p = planOf([a, b]);
  const mid = 10.8 - optionsOf({}).flight / 2;
  const shown = new Set(lettersAt(p, mid).map(l => l.screen));
  assert.deepEqual([...shown].sort(), ['a', 'b'], 'the old line flies out while the new one flies in');
  assert.ok(lettersAt(p, mid).filter(l => l.screen === 'a').every(l => l.k > 0), 'the old letters are scattering');
  assert.ok(still(p, 10.8) && lettersAt(p, 10.8).every(l => l.screen === 'b'), 'the new line lands on its start, the old one gone');
  // a still stretch of the old line at least READ long
  let from = -1;
  let to = -1;
  for (let t = 9.5; t < 10.8; t += 0.01) {
    const own = lettersAt(p, t).filter(l => l.screen === 'a');
    if (own.length && own.every(l => l.k === 0)) {
      if (from < 0) from = t;
      to = t;
    }
  }
  assert.ok(to - from >= 0.35, `the old line is still for ${(to - from).toFixed(2)} s`);
});

test('letter-scatter: lines too close for a whole flight each: the new one lands late rather than wipe out the reading', () => {
  const a = timed('a', 10, 10.3, 'go');
  const b = timed('b', 10.3, 10.6, 'now');
  const [ha, hb] = hitsOf([a, b], {}, manifest());
  assert.ok(hb.t - ha.t >= 0.4 + 0.3, 'the second lands after the first has been read');
});

test('letter-scatter: with room before it, a line idles scattered before it snaps', () => {
  const p = planOf([timed('a', 1, 2, 'first'), timed('b', 8, 9, 'after a gap')]);
  const idle = lettersAt(p, 7.45);
  assert.ok(idle.length && idle.every(l => l.k === 1 && l.screen === 'b'), 'scattered and waiting');
  assert.notEqual(key(p, 7.3), key(p, 7.5), 'drifting while it waits');
});

test('letter-scatter: hairlines join neighbouring letters while scattered, never in the rows', () => {
  const line = timed('a', 4, 6, 'time is form');
  const on = planOf([line]);
  assert.ok(linksAt(on, lettersAt(on, 3.75)).length > 0, 'hairlines while flying in');
  assert.equal(linksAt(on, lettersAt(on, 5)).length, 0, 'none once in rows');
  const off = planOf([line], { hairlines: false });
  assert.equal(linksAt(off, lettersAt(off, 3.75)).length, 0);
});

test('letter-scatter: a hero word stays put while the others scatter', () => {
  const line = timed('a', 4, 6, 'time is form', 'time is <b>form</b>');
  const p = planOf([line]);
  const at = lettersAt(p, 3.7);
  const hero = at.filter(l => l.hero);
  assert.equal(hero.length, 4);
  assert.ok(Math.max(...hero.map(l => l.k)) < Math.max(...at.filter(l => !l.hero).map(l => l.k)));
});

test('letter-scatter: letters are split as a reader sees them (Telugu keeps its vowel signs)', () => {
  assert.deepEqual(graphemes('మనసు'), ['మ', 'న', 'సు']);
  const p = planOf([timed('te', 2, 4, 'మనసు 心')]);
  assert.deepEqual(
    lettersAt(p, 3).map(l => l.ch),
    ['మ', 'న', 'సు', '心'],
  );
});

test('letter-scatter: each scatter and each variant gives its own look', () => {
  const line = timed('a', 4, 6, 'every window holds a spark');
  const looks = [{}, ...VARIANTS].map(v => key(planOf([line], v), 3.75));
  assert.equal(new Set(looks).size, looks.length);
  const rows = ['left', 'centre', 'stair'].map(r => key(planOf([line], { rows: r }), 5));
  assert.equal(new Set(rows).size, 3);
});

test('letter-scatter: the same lines give the same letters on every render, frame order free', () => {
  const lines = [timed('a', 1, 2.5, 'lanterns climb'), timed('b', 2.5, 4, 'the harbour wall')];
  const p = planOf(lines);
  const forward = [3.9, 1.2, 2.3, 0.9].map(t => key(p, t));
  const again = [3.9, 1.2, 2.3, 0.9].map(t => key(planOf(lines), t));
  assert.deepEqual(forward, again);
});
