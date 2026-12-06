// static-hold's tests: the conformance tests every style passes, on the default look and on each variant that
// reaches a member clip's look, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { burstAt, frameAt, isClean, type Frame } from '../../src/typokinetics/static-hold/glitch.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/static-hold/options.ts';
import { boxesAt, plan, resolve, unitsAt } from '../../src/typokinetics/static-hold/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

const RED = '#e5252a';
// member clip → setting (the same table is in the report)
const VARIANTS: Record<string, unknown>[] = [
  { font: 'Playfair Display', weight: 900, glitch: 'eaten', rows: 4 }, // bc8289e3d23e
  { font: 'Montserrat', weight: 800, italic: true, case: 'as written', glitch: 'fringe' }, // 9c94c871a2c2
  { font: 'Anton', weight: 400, rows: 3, glitch: 'ghost', burst: { on: true, every: 16, length: 0.6, strength: 1.5 } }, // 59a922fcaa11
  { font: 'Bungee', weight: 400, glitch: 'vhs', intensity: 1.8, colour: RED }, // 6d2a8f7ece31
  { glitch: 'ghost' }, // the catalogue's ghost shift
  { glitch: 'fringe', intensity: 2 },
  { glitch: 'eaten', ends: 'both', intensity: 2 },
  { burst: { on: true } }, // a burst on the default look: with the song's beats, or a steady rhythm
  { intensity: 0 },
];
conform('static-hold', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration = 30, beats: number[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
const MANIFEST = manifestOf();
const line = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = MANIFEST, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });
const texts = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

/** The seconds something shows, counted in small steps. */
const shownTime = (p: ReturnType<typeof planOf>, from: number, to: number) => {
  let n = 0;
  for (let t = from; t < to; t += 0.005) if (boxesAt(p, t).length) n++;
  return n * 0.005;
};

test('static-hold: a line is whole from its first frame, sits still, and is gone once it is sung and its hold is over', () => {
  const o = optionsOf({});
  const p = planOf([line('a', 2, 4, 'hold the line')]);
  assert.deepEqual(texts(p, 1.99), []);
  assert.equal(texts(p, 2).join(' '), 'HOLD THE LINE', 'whole on its first frame (capitals by default)');
  const first = boxesAt(p, 2);
  for (const t of [2.5, 3, 3.9, 4 + o.hold - 0.02]) assert.deepEqual(boxesAt(p, t), first, `the line moved at ${t} s`);
  assert.deepEqual(boxesAt(p, 4 + o.hold + 0.01), []);
  assert.equal(texts(planOf([line('a', 2, 4, 'Hold the line')], { case: 'as written' }), 3).join(' '), 'Hold the line');
});

test('static-hold: a longer hold keeps the line longer; a short line stays about a second; the next line cuts it', () => {
  const longer = planOf([line('a', 2, 4, 'hold the line')], { hold: 1.5 });
  assert.ok(texts(longer, 5.4).length > 0);
  assert.deepEqual(texts(longer, 5.6), []);
  const quick = planOf([line('a', 1, 1.4, 'hold on'), line('b', 20, 22, 'much later')]);
  const whole = shownTime(quick, 0, 10);
  assert.ok(whole >= 0.99 && whole <= 1.05, `a short line shows for ${whole.toFixed(2)} s`);
  // eight words sung in half a second: 0.3 s + 0.12 s a word
  const eight = planOf([line('c', 1, 1.5, 'one two three four five six seven eight')]);
  assert.ok(shownTime(eight, 0, 10) >= 0.3 + 0.12 * 8 - 0.02);
  const cut = planOf([line('a', 1, 1.4, 'hold on'), line('b', 1.6, 3, 'next one')]);
  assert.equal(texts(cut, 1.5).join(' '), 'HOLD ON');
  assert.equal(texts(cut, 1.6).join(' '), 'NEXT ONE', 'the next line cuts it on its first frame');
  assert.ok(unitsAt(cut, 1.7).length === 1);
});

test('static-hold: a line leaves by 2 s after it is sung, whatever the hold', () => {
  const p = planOf([line('a', 1, 3, 'one more time')], { hold: 9 });
  assert.ok(texts(p, 4.9).length > 0);
  assert.deepEqual(texts(p, 5.01), []);
});

test('static-hold: rows cuts a line into a stack of about equal rows; wrapping needs a full region', () => {
  const p = planOf([line('a', 0, 4, 'all good thing i hope')], { rows: 4 });
  assert.deepEqual(texts(p, 1), ['ALL', 'GOOD', 'THING', 'I HOPE']);
  const wrapped = planOf([line('a', 0, 4, 'all good')]);
  assert.equal(texts(wrapped, 1).length, 1, 'a short line is one row in a wide region');
  const rows = boxesAt(p, 1);
  const mid = rows.map(b => b.x + b.w / 2);
  for (const m of mid) assert.ok(Math.abs(m - mid[0]) < 0.5, 'the rows are centred on each other');
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].y > rows[i - 1].y, 'the rows go down');
});

test('static-hold: the noise is the same for a frame whatever was drawn before, and changes from frame to frame', () => {
  for (const glitch of ['vhs', 'ghost', 'fringe', 'eaten']) {
    const p = planOf([line('a', 1, 9, 'sinau sinau')], { glitch, burst: { on: true, every: 2 } });
    const u = p.units[0];
    const at = [1.1, 1.5, 2.2, 3.3, 5, 7.7];
    const forward = at.map(t => JSON.stringify(frameAt(u.spec, t)));
    const backward = [...at].reverse().map(t => JSON.stringify(frameAt(u.spec, t))).reverse();
    assert.deepEqual(backward, forward, `${glitch}: a frame depends on what was drawn before it`);
    const distinct = new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(frameAt(u.spec, 1 + i / 30))));
    assert.ok(distinct.size > 20, `${glitch}: only ${distinct.size} different frames in 2 s`);
  }
  // another seed, another pattern
  const a = planOf([line('a', 1, 9, 'sinau')], { seed: 'one' }).units[0].spec;
  const b = planOf([line('a', 1, 9, 'sinau')], { seed: 'two' }).units[0].spec;
  assert.notEqual(a.seed, b.seed);
});

test('static-hold: each glitch draws its own noise', () => {
  const kinds = (glitch: string) => {
    const u = planOf([line('a', 1, 9, 'all good thing i hope')], { glitch, rows: 4 }).units[0];
    const seen = { fringe: 0, streaks: 0, ghosts: 0, holes: 0, smears: 0, shifts: 0 };
    for (let i = 0; i < 300; i++) {
      const f = frameAt(u.spec, 1 + i / 30);
      if (f.fringe) seen.fringe++;
      if (f.streaks.length) seen.streaks++;
      if (f.ghosts.length) seen.ghosts++;
      if (f.holes.length) seen.holes++;
      if (f.smears.length) seen.smears++;
      if (f.shifts.length) seen.shifts++;
    }
    return seen;
  };
  const vhs = kinds('vhs');
  assert.ok(vhs.streaks > 200 && vhs.fringe > 250 && vhs.ghosts > 5 && vhs.shifts > 20, JSON.stringify(vhs));
  assert.equal(vhs.holes, 0);
  const ghost = kinds('ghost');
  assert.ok(ghost.ghosts > vhs.ghosts, 'ghost shift jumps more often than the tears do');
  const fringe = kinds('fringe');
  assert.ok(fringe.fringe === 300 && fringe.streaks === 0 && fringe.shifts > 10, JSON.stringify(fringe));
  const eaten = kinds('eaten');
  assert.ok(eaten.holes > 250 && eaten.smears > 200 && eaten.streaks === 0 && eaten.ghosts === 0, JSON.stringify(eaten));
});

test('static-hold: the words stay readable: the plain line is always drawn, and the eaten ends are only a share of each row', () => {
  for (const glitch of ['vhs', 'ghost', 'fringe']) {
    const u = planOf([line('a', 1, 9, 'sinau sinau')], { glitch, intensity: 2 }).units[0];
    for (let i = 0; i < 240; i++) {
      const f = frameAt(u.spec, 1 + i / 30);
      assert.equal(f.holes.length, 0, `${glitch} hides nothing of the line`);
      assert.equal(f.scale, 1);
    }
  }
  const u = planOf([line('a', 1, 9, 'all good thing i hope')], { glitch: 'eaten', rows: 4 }).units[0];
  const rowArea = u.spec.rows.reduce((n, r) => n + r.w * u.size, 0);
  let worst = 0;
  for (let i = 0; i < 240; i++) {
    const f = frameAt(u.spec, 1 + i / 30);
    const eaten = f.holes.reduce((n, h) => n + h.w * h.h, 0);
    worst = Math.max(worst, eaten / rowArea);
    // only the right-hand end of a row, and only from its last third
    for (const h of f.holes) {
      const row = u.spec.rows.find(r => h.y >= u.spec.rows.indexOf(r) * u.size * 1.0 - 1e-6 && h.y < (u.spec.rows.indexOf(r) + 1) * u.size * 1.08 + 1e-6)!;
      assert.ok(h.x >= row.x + row.w * 0.6 - 1e-6 && h.x < row.x + row.w, `a hole at x ${h.x.toFixed(1)} is not at the end of its row`);
    }
  }
  assert.ok(worst < 0.12, `${(worst * 100).toFixed(1)} % of the letters' boxes eaten at once`);
  const both = planOf([line('a', 1, 9, 'all good thing')], { glitch: 'eaten', ends: 'both' }).units[0];
  const left = Array.from({ length: 120 }, (_, i) => frameAt(both.spec, 1 + i / 30)).some(f => f.holes.some(h => h.x < both.spec.rows[0].x + both.spec.rows[0].w / 2));
  assert.ok(left, 'both ends: the left end is eaten too');
});

test('static-hold: intensity 0 is the plain line; a higher intensity tears more', () => {
  const clean = planOf([line('a', 1, 9, 'sinau')], { intensity: 0 }).units[0];
  for (let i = 0; i < 60; i++) assert.ok(isClean(frameAt(clean.spec, 1 + i / 30)));
  const count = (intensity: number) => {
    const u = planOf([line('a', 1, 9, 'sinau')], { intensity }).units[0];
    let n = 0;
    for (let i = 0; i < 240; i++) n += frameAt(u.spec, 1 + i / 30).streaks.length;
    return n;
  };
  assert.ok(count(2) > count(1) * 1.3 && count(1) > count(0.4), `${count(0.4)}, ${count(1)}, ${count(2)}`);
});

test('static-hold: bursts land on the song\'s beats, and on a steady rhythm when the song has none', () => {
  const beats = Array.from({ length: 40 }, (_, i) => 0.5 * i);
  const withBeats = planOf([line('a', 2, 12, 'the beat goes on')], { burst: { on: true, every: 4 } }, manifestOf(30, beats)).units[0].spec;
  assert.deepEqual(withBeats.bursts, [2, 4, 6, 8, 10, 12], 'every 4th beat of the grid, while the line shows');
  const none = planOf([line('a', 2, 12, 'the beat goes on')], { burst: { on: true, every: 4 } }).units[0].spec;
  assert.ok(none.bursts.length >= 3, 'a steady rhythm with no beats');
  for (let i = 1; i < none.bursts.length; i++) assert.ok(Math.abs(none.bursts[i] - none.bursts[i - 1] - 2) < 1e-9, 'one every 4 half-seconds');
  const off = planOf([line('a', 2, 12, 'the beat goes on')], {}, manifestOf(30, beats)).units[0].spec;
  assert.deepEqual(off.bursts, []);
  // a burst: stronger glitch, noise blocks, a pulse; then back
  const u = withBeats;
  assert.ok(burstAt(u, 4.05) > 0.5 && burstAt(u, 4.3) === 0 && burstAt(u, 3.9) === 0);
  const during: Frame = frameAt(u, 4.05);
  assert.ok(during.noise.length > 0 && during.scale > 1 && during.fringe, 'a burst flashes noise, pulses and pulls the colours apart');
  assert.equal(frameAt(u, 4.3).scale, 1);
  assert.deepEqual(frameAt(u, 4.3).noise, []);
});

test('static-hold: a burst never pushes the line out of its region', () => {
  const p = planOf([line('a', 1, 9, 'one two three four five six seven eight nine ten')], { burst: { on: true, every: 1, strength: 3, length: 0.5 } });
  for (let t = 1; t < 9; t += 1 / 30) for (const b of boxesAt(p, t)) assert.ok(b.x >= REGION.x && b.y >= REGION.y && b.x + b.w <= REGION.x + REGION.width && b.y + b.h <= REGION.y + REGION.height, `outside at ${t.toFixed(2)} s`);
});

test('static-hold: wrong values in a score give the default look', () => {
  const o = resolve({ glitch: 'plasma', intensity: 'lots', case: 5, burst: { every: 'x', length: 99 }, rows: -3, hold: 50 });
  assert.equal(o.glitch, DEFAULTS.glitch);
  assert.equal(o.intensity, DEFAULTS.intensity);
  assert.equal(o.case, DEFAULTS.case);
  assert.equal(o.burst.every, DEFAULTS.burst.every);
  assert.equal(o.burst.length, 1);
  assert.equal(o.rows, 0);
  assert.equal(o.hold, 2);
  // burst merges field by field over the defaults
  assert.deepEqual(optionsOf({ burst: { on: true } }).burst, { ...DEFAULTS.burst, on: true });
});

test('static-hold: Telugu and Japanese stay as written in a stack', () => {
  const p = planOf([line('a', 1, 4, 'మనసు 心 love')], { rows: 3 });
  assert.equal(texts(p, 2).join(' '), 'మనసు 心 LOVE');
});
