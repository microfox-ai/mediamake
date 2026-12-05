// glitch-cut's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { frameAt, isClean } from '../../src/typokinetics/glitch-cut/glitch.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/glitch-cut/options.ts';
import { boxesAt, liveAt, plan, resolve } from '../../src/typokinetics/glitch-cut/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look: every one is a row of the member → setting table in the
// report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 5dc27560922c: a small thin spaced title, the whole line at once
  { show: 'line', font: 'Rajdhani', weight: 500, size: 72, tracking: 0.3, rgb: 0.2, jitter: 0.5 },
  // 4d8f34d501e9: slices in and out, white and yellow words, an outlined echo behind
  { tint: 'cycle', palette: ['#ffffff', '#ffd400'], echo: true, enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, weight: 900, rgb: 0.3 },
  // 53c61a23d432: pixel blocks in, debris out, a colour a word
  { enter: { glitch: 'blocks' }, exit: { glitch: 'debris' }, tint: 'cycle', weight: 900, rgb: 0.6 },
  // 0e739d152911: shards in and out, glowing angular letters
  { enter: { glitch: 'blocks' }, exit: { glitch: 'debris' }, glow: 0.6, font: 'Orbitron', weight: 800 },
  // 0943cc9c0201, 5a846a80381b: a lockup of blocks that slices out
  { show: 'line', enter: { glitch: 'blocks' }, exit: { glitch: 'slice' }, jitter: 0.5, rgb: 0.3, size: 96 },
  // 8e2f95b43b14: vertical bars in and out, stacked words, rounded letters
  { show: 'line', enter: { glitch: 'bars' }, exit: { glitch: 'bars' }, rgb: 0.35, font: 'Fredoka', weight: 700 },
  // de9667e7c701: blocks in, streaks out, white and red words
  { enter: { glitch: 'blocks' }, exit: { glitch: 'bars' }, glow: 0.5, tint: 'cycle', palette: ['#ffffff', '#ff2a3a'] },
  // dfdc5931475e: glowing slices in and out
  { enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, glow: 0.8, rgb: 0.1 },
  // 66219534e120: tall stretched type that shakes hard
  { stretch: 1.5, jitter: 2.5, rgb: 0.6, enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, font: 'Anton', weight: 400 },
  // 8edc61ecca6c: pixel font, a colour a word
  { font: 'Press Start 2P', weight: 400, enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, rgb: 0.5, tint: 'cycle', size: 88 },
  // 191562a33570, 0a6ba824f585: scan lines over tall condensed letters that break into debris
  { scanlines: true, exit: { glitch: 'debris' }, font: 'Anton', weight: 400, stretch: 1.3, rgb: 0.3, jitter: 0.5, glow: 0.3 },
  // cba7ac8fef65: a restless reel of slices and scan lines
  { enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, jitter: 1.5, scanlines: true, rgb: 0.5, tint: 'cycle', palette: ['#ffffff', '#6dff5a'] },
  // 4d5b0c083dd0: blocks in, a hard cut out, tinted
  { enter: { glitch: 'blocks' }, exit: { glitch: 'cut' }, tint: 'cycle', palette: ['#ffffff', '#ffd400', '#ff4fd8'], glow: 0.4, rgb: 0.6 },
  // 343dc4e57239: whole lines, slices in, cut out
  { show: 'line', enter: { glitch: 'slice' }, exit: { glitch: 'cut' }, caps: false, size: 96 },
  // e7ef56bdac04: a colour a word
  { tint: 'cycle', palette: ['#6dff5a', '#ffb000', '#ff4fd8'], enter: { glitch: 'slice' }, exit: { glitch: 'slice' }, rgb: 0.5 },
  // 8d2810bb6cb5, 5e128c6b9ab4, d7ea046d1661: shards or pixels that settle into a glowing wordmark
  { enter: { glitch: 'blocks' }, exit: { glitch: 'debris' }, glow: 0.7, tint: 'cycle', palette: ['#19e6ff', '#b06bff'], rgb: 0.4 },
];

conform('glitch-cut', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step }));
  return { id, start, end, text, words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });

test('glitch-cut: one word a screen, each from its own time until the next word cuts it', () => {
  const p = planOf([line('a', 2, 4, 'one two three four')]);
  const words = p.units.map(u => u.rows[0].text);
  assert.deepEqual(words, ['ONE', 'TWO', 'THREE', 'FOUR']);
  for (let t = 1.9; t < 5; t += 0.02) assert.ok(boxesAt(p, t).length <= 1, `two words at ${t.toFixed(2)} s`);
  assert.equal(boxesAt(p, 2.7)[0].text, 'TWO');
  // the way in starts at the word's start
  assert.equal(boxesAt(p, 1.99).length, 0);
  assert.equal(boxesAt(p, 2.02)[0].text, 'ONE');
});

test('glitch-cut: a word comes in as a thin line and opens to its full height, holds clean, then closes to a line and goes', () => {
  const p = planOf([line('a', 2, 3, 'hold')]);
  const u = p.units[0];
  const first = frameAt(u.spec, u.from + 1 / 30);
  assert.ok(first.sy < 0.1, `starts as a thin line (sy ${first.sy})`);
  const settled = frameAt(u.spec, u.from + u.spec.enterTime + 0.02);
  assert.ok(settled.sy > 0.95 || !isClean(settled));
  // most of the hold is the plain word
  let clean = 0;
  let total = 0;
  for (let t = u.from + u.spec.enterTime + 0.01; t < u.spec.exitFrom - 0.05; t += 1 / 30) {
    total++;
    if (isClean(frameAt(u.spec, t))) clean++;
  }
  assert.ok(total > 5 && clean / total > 0.6, `${clean} of ${total} hold frames are clean`);
  const late = frameAt(u.spec, u.to - 1 / 30);
  assert.ok(late.sy < 0.1 && late.sx < 0.5, `ends as a line that draws in (sx ${late.sx}, sy ${late.sy})`);
  assert.deepEqual(boxesAt(p, u.to + 0.01), []);
});

test('glitch-cut: a frame is the same whatever was drawn before it', () => {
  const p = planOf([line('a', 2, 5, 'same every time')]);
  const u = p.units[1];
  const ts = Array.from({ length: 30 }, (_, i) => u.from + i * 0.03);
  const forwards = ts.map(t => JSON.stringify(frameAt(u.spec, t)));
  const backwards = [...ts].reverse().map(t => JSON.stringify(frameAt(u.spec, t))).reverse();
  assert.deepEqual(backwards, forwards);
  // another seed gives other glitches
  const other = planOf([line('a', 2, 5, 'same every time')], { seed: 'x' }).units[1];
  assert.notEqual(JSON.stringify(ts.map(t => frameAt(other.spec, t))), JSON.stringify(ts.map(t => frameAt(u.spec, t))));
});

test('glitch-cut: a hero word (a <b> mark) glitches longer and harder than the others', () => {
  const p = planOf([line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })]);
  const [we, , harbour] = p.units;
  assert.equal(harbour.hero, true);
  assert.equal(we.hero, false);
  assert.ok(harbour.spec.enterTime > we.spec.enterTime);
  assert.ok(harbour.spec.amp > we.spec.amp);
  // with hero 1 it is no different
  const flat = planOf([line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })], { hero: 1 });
  assert.equal(flat.units[2].spec.enterTime, flat.units[0].spec.enterTime);
});

test('glitch-cut: a fast chant keeps each word for long enough to read it', () => {
  // two-word lines, 0.8 s each: 0.4 s a word
  const lines = Array.from({ length: 6 }, (_, i) => line(`c${i}`, 5 + i * 0.8, 5.8 + i * 0.8, 'hit it'));
  const p = planOf(lines);
  for (const u of p.units) {
    assert.ok(u.to - u.from >= 0.35, `"${u.rows[0].text}" shows for ${(u.to - u.from).toFixed(2)} s`);
    // clean (or nearly) for at least 0.2 s of it
    assert.ok(u.to - (u.from + u.spec.enterTime) >= 0.2);
  }
});

test('glitch-cut: the line before is cut off when the next line starts', () => {
  const p = planOf([line('a', 1, 6, 'one two three four five six'), line('b', 2.5, 4, 'later')]);
  for (const u of p.units.filter(u => u.lineId === 'a')) assert.ok(u.to <= 2.5 + 1e-9, `a word of the first line lasts to ${u.to}`);
  for (let t = 0; t < 6; t += 0.05) assert.ok(new Set(liveAt(p, t).map(l => l.unit.lineId)).size <= 1, `two lines at ${t.toFixed(2)} s`);
});

test("glitch-cut: show 'line' draws the whole line at once, wrapped into rows when it is long", () => {
  const p = planOf([line('a', 1, 5, 'a longer line of words to wrap over rows in the region')], { show: 'line', size: 140 });
  assert.equal(p.units.length, 1);
  assert.ok(p.units[0].rows.length > 1);
  assert.equal(
    boxesAt(p, 3).map(b => b.text).join(' '),
    'A LONGER LINE OF WORDS TO WRAP OVER ROWS IN THE REGION',
  );
});

test('glitch-cut: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })];
  const key = (o: unknown) => JSON.stringify(planOf(lines, o).units.map(u => [u.rows, u.size, u.stretch, u.colourIx, u.spec.enter, u.spec.exit, u.spec.rgb, u.spec.jitter]));
  const base = key({});
  const seen = new Set<string>();
  for (const v of VARIANTS) {
    const k = key(v);
    assert.notEqual(k, base, `${JSON.stringify(v)} plans like the default`);
    seen.add(k);
  }
  assert.ok(seen.size > VARIANTS.length - 3);
});

test('glitch-cut: each way in and each way out draws something broken, then something whole', () => {
  for (const enter of ['sliver', 'slice', 'blocks', 'bars'] as const)
    for (const exit of ['squash', 'slice', 'debris', 'bars', 'cut'] as const) {
      const u = planOf([line('a', 1, 3, 'wordy')], { enter: { glitch: enter }, exit: { glitch: exit } }).units[0];
      const early = frameAt(u.spec, u.from + 0.03);
      assert.ok(!isClean(early), `${enter} in is broken at its start`);
      const mid = frameAt(u.spec, u.spec.exitFrom - 0.2);
      assert.ok(Number.isFinite(mid.alpha));
      if (exit !== 'cut') assert.ok(!isClean(frameAt(u.spec, u.spec.exitFrom + u.spec.exitTime * 0.5)), `${exit} out is broken half way`);
    }
});

test("glitch-cut: a value of the wrong kind or an unknown choice plans the default look", () => {
  const given = { size: 'big', show: 'everything', enter: { glitch: 'melt', time: 'slow' }, exit: 'gone', palette: 3, rgb: -5, stretch: 99 };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.show, 'word');
  assert.equal(o.enter.glitch, 'sliver');
  assert.equal(o.enter.time, DEFAULTS.enter.time);
  assert.deepEqual(o.exit, DEFAULTS.exit);
  assert.deepEqual(o.palette, DEFAULTS.palette);
  assert.equal(o.rgb, 0);
  assert.equal(o.stretch, 2.5);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('glitch-cut: lead starts the way in before the word is sung, never before 0 s', () => {
  const p = planOf([line('a', 0.05, 2, 'early word')], { lead: 0.2 });
  assert.equal(p.units[0].from, 0);
  const q = planOf([line('a', 5, 7, 'late word')], { lead: 0.2 });
  assert.ok(Math.abs(q.units[0].from - 4.8) < 1e-9);
});
