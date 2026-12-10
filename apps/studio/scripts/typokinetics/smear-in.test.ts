// smear-in's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/smear-in/options.ts';
import { boxesAt, liveAt, plan, resolve } from '../../src/typokinetics/smear-in/plan.ts';
import { phaseAt } from '../../src/typokinetics/smear-in/smear.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default is 653cbceeac7b): every one is a row of the
// member → setting table in the report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 484c6ba07521: small plain caps, a white blurred bar flashing across each word, no glow or streaks
  { font: 'Inter', weight: 500, size: 72, tracking: 0.08, bar: true, rays: false, glow: { strength: 0 }, smear: { length: 0.5, frames: 3 }, wobble: 0 },
  // ba9c069a8287: italic condensed words whipped in from the side, a green glow, no streaks
  { font: 'Barlow Condensed', weight: 700, slant: 12, glow: { colour: '#7dff3a', strength: 0.35 }, rays: false, smear: { direction: 'left', length: 1.6, frames: 4, exitFrames: 4 } },
  // 6e0b16567ade: a whole title at once, neon, strong glow and streaks
  { show: 'line', font: 'Orbitron', weight: 800, size: 120, glow: { colour: '#ff3cac', strength: 1.6 }, smear: { direction: 'alternate', length: 1.2 } },
];

conform('smear-in', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step }));
  return { id, start, end, text, words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = MANIFEST, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });

test('smear-in: one word a screen, held until the next arrives (a hard cut in the same spot)', () => {
  const p = planOf([line('a', 2, 8, 'one two three four')]);
  assert.deepEqual(p.units.map(u => u.rows[0].text), ['ONE', 'TWO', 'THREE', 'FOUR']);
  for (let t = 2; t < 8; t += 0.02) assert.ok(boxesAt(p, t).length >= 1, `nothing at ${t.toFixed(2)} s`);
  const a = boxesAt(p, 2.4)[0];
  const b = boxesAt(p, 4.0)[0];
  // the same spot (the middle of the region), whatever the word
  assert.ok(Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) < 40);
  assert.equal(boxesAt(p, 1.99).length, 0);
});

test('smear-in: the smear sharpens over several frames, then the word holds sharp', () => {
  const p = planOf([line('a', 2, 4, 'one two three')]);
  const u = p.units[0];
  assert.ok(u.spec.enterTime >= 3 / 30 - 1e-9 && u.spec.enterTime <= 6 / 30, `the smear takes ${u.spec.enterTime} s`);
  const smears = Array.from({ length: 6 }, (_, i) => phaseAt(u.spec, u.spec.from + i / 30, 1)!.s);
  assert.ok(smears[0] > 0.9);
  for (let i = 1; i < 5; i++) assert.ok(smears[i] < smears[i - 1], `frame ${i} is not sharper than frame ${i - 1}`);
  assert.ok(smears[4] < 0.1);
  // sharp and still enough through the hold
  for (let t = u.spec.from + u.spec.enterTime; t < u.spec.exitFrom - 0.01; t += 0.02) assert.ok(phaseAt(u.spec, t, 1)!.s < 1e-6);
});

/** What is drawn: the units with their sharp time (from the end of the smear-in to the cut or the smear-off). */
const sharpOf = (p: ReturnType<typeof planOf>) => p.units.map(u => ({ u, sharp: u.spec.exitFrom - u.spec.from - u.spec.enterTime, time: u.spec.to - u.spec.from }));

const fastVerse = () => [
  line('v1', 1, 4.6, 'walking down the street at night under glass and chrome'),
  line('v2', 4.7, 7.8, 'every window holds a spark and the city sings alone'),
];

test('smear-in: a fast verse (0.2 to 0.4 s a word) gives every unit its smear-in plus 0.25 s sharp, at most a third smeared', () => {
  const p = planOf(fastVerse());
  for (const { u, sharp, time } of sharpOf(p)) {
    assert.ok(sharp >= 0.25 - 1e-9, `"${u.rows.map(r => r.text).join(' ')}" is sharp for ${sharp.toFixed(2)} s`);
    assert.ok(u.spec.enterTime <= time / 3 + 1e-9, 'the smear-in is more than a third of the unit');
  }
  const all = p.units.flatMap(u => u.rows.map(r => r.text)).join(' ').replace(/\s+/g, ' ');
  assert.equal(all, 'WALKING DOWN THE STREET AT NIGHT UNDER GLASS AND CHROME EVERY WINDOW HOLDS A SPARK AND THE CITY SINGS ALONE');
});

test('smear-in: a line at 0.12 s a word, back to back, still gives each unit 0.25 s sharp; words join, even more than 3', () => {
  const words = Array.from({ length: 16 }, (_, i) => `w${i}`).join(' ');
  const p = planOf([line('a', 1, 1 + 16 * 0.12, words), line('b', 1 + 16 * 0.12 + 0.03, 6, 'and then the next line starts at once')]);
  assert.ok(p.units.some(u => u.rows.map(r => r.text).join(' ').split(' ').length > 3), 'no unit joins more than 3 words');
  for (const { u, sharp } of sharpOf(p)) assert.ok(sharp >= 0.25 - 1e-9, `"${u.rows.map(r => r.text).join(' ')}" is sharp for ${sharp.toFixed(3)} s`);
});

test('smear-in: at any time only one unit has boxes (a hard cut at each handover, no word smears off under the next)', () => {
  const p = planOf(fastVerse());
  for (let t = 0.5; t < 9; t += 1 / 60) {
    const live = liveAt(p, t);
    assert.ok(live.length <= 1, `${live.length} units at ${t.toFixed(3)} s`);
  }
  const [a, b] = p.units;
  assert.equal(a.spec.to, b.spec.from);
  assert.equal(boxesAt(p, a.spec.to - 1e-6).length > 0, true);
  assert.equal(phaseAt(a.spec, a.spec.to, 1), null);
});

test('smear-in: a slow word keeps its reading time sharp, and a word is read for 0.3 s plus 0.12 s a word when the song allows', () => {
  const p = planOf([line('a', 1, 5, 'one two three four')]);
  for (const { u, sharp } of sharpOf(p)) assert.ok(sharp >= 0.3 + 0.12 * u.rows[0].text.split(' ').length - 1e-9, `"${u.rows[0].text}" sharp ${sharp.toFixed(2)} s`);
});

test('smear-in: a unit with no next one holds for its reading time, then smears away', () => {
  const p = planOf([line('a', 2, 2.5, 'solo')]);
  const u = p.units[0];
  assert.ok(u.spec.exitFrom - u.spec.from - u.spec.enterTime >= 0.9 - 1e-9, `holds ${u.spec.exitFrom - u.spec.from} s`);
  assert.ok(u.spec.to > u.spec.exitFrom);
  assert.deepEqual(boxesAt(p, u.spec.to + 0.01), []);
  const longer = planOf([line('a', 2, 2.5, 'solo')], { hold: 2 }).units[0];
  assert.ok(longer.spec.exitFrom > u.spec.exitFrom + 0.9, 'a longer hold really holds longer');
});

test('smear-in: the glow is steady: the word shows at the same strength all through its hold', () => {
  const p = planOf([line('a', 2, 5, 'steady')]);
  const u = p.units[0];
  const alphas = new Set<number>();
  for (let t = u.spec.from + u.spec.enterTime + 0.01; t < u.spec.exitFrom; t += 0.03) alphas.add(phaseAt(u.spec, t, 1)!.alpha);
  assert.deepEqual([...alphas], [1]);
  // the wobble is small
  for (let t = u.spec.from; t < u.spec.exitFrom; t += 0.02) {
    const ph = phaseAt(u.spec, t, 1)!;
    assert.ok(Math.abs(ph.wx) < 0.02 && Math.abs(ph.wy) < 0.02 && Math.abs(ph.rot) < 1);
  }
});

test('smear-in: a frame is the same whatever was drawn before it', () => {
  const p = planOf([line('a', 2, 5, 'same every time')]);
  const u = p.units[1];
  const ts = Array.from({ length: 30 }, (_, i) => u.spec.from + i * 0.03);
  const forwards = ts.map(t => JSON.stringify(phaseAt(u.spec, t, 1)));
  const backwards = [...ts].reverse().map(t => JSON.stringify(phaseAt(u.spec, t, 1))).reverse();
  assert.deepEqual(backwards, forwards);
});

test('smear-in: a hero word (a <b> mark) smears longer; a line whose words are all marked has no hero', () => {
  const p = planOf([line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })]);
  const [we, , harbour] = p.units;
  assert.equal(harbour.hero, true);
  assert.equal(we.hero, false);
  assert.ok(harbour.spec.enterTime > we.spec.enterTime);
  assert.ok(harbour.trail > we.trail);
  const all = planOf([line('b', 1, 3, 'all marked', { htmlText: '<b>all</b> <b>marked</b>' })]);
  assert.ok(all.units.every(u => !u.hero));
});

test('smear-in: a word arrives on a beat within 0.08 s of its time, and on its own time otherwise', () => {
  const beats = { ...MANIFEST, beats: { bpm: 120, list: [{ t: 2.05, strength: 1 }, { t: 3.2, strength: 1 }] } } as unknown as Manifest;
  const p = planOf([line('a', 2, 4, 'one two')], {}, beats);
  assert.equal(p.units[0].spec.from, 2.05);
  assert.equal(p.units[1].spec.from, 3);
  const off = planOf([line('a', 2, 4, 'one two')], { beats: false }, beats);
  assert.equal(off.units[0].spec.from, 2);
});

test('smear-in: the line before is cut off when the next line starts, and the direction sets the side', () => {
  const p = planOf([line('a', 1, 6, 'one two three four five six'), line('b', 2.5, 4, 'later')]);
  for (const { unit } of liveAt(p, 3)) assert.equal(unit.lineId, 'b');
  const left = planOf([line('a', 1, 3, 'one two three')], { smear: { direction: 'left' } });
  assert.ok(left.units.every(u => u.spec.side === -1));
  const alt = planOf([line('a', 1, 3, 'one two three')], { smear: { direction: 'alternate' } });
  assert.deepEqual(alt.units.map(u => u.spec.side), [-1, 1, -1]);
});

test("smear-in: show 'line' draws the whole line at once", () => {
  const p = planOf([line('a', 1, 5, 'a longer line of words to wrap over rows in the region')], { show: 'line', size: 140 });
  assert.equal(p.units.length, 1);
  assert.equal(boxesAt(p, 3).map(b => b.text).join(' '), 'A LONGER LINE OF WORDS TO WRAP OVER ROWS IN THE REGION');
});

test('smear-in: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })];
  const key = (o: unknown) => JSON.stringify(planOf(lines, o).units.map(u => [u.rows, u.size, u.spec, u.slide, u.trail]) .concat([[JSON.stringify(resolve(o))]] as never));
  const base = key({});
  for (const v of VARIANTS) assert.notEqual(key(v), base, `${JSON.stringify(v)} plans like the default`);
});

test('smear-in: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { size: 'big', show: 'everything', smear: { direction: 'up', length: 'long', frames: -3 }, glow: 4, rays: 'yes', hold: -1 };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.show, 'word');
  assert.equal(o.smear.direction, 'right');
  assert.equal(o.smear.length, DEFAULTS.smear.length);
  assert.equal(o.smear.frames, 1);
  assert.deepEqual(o.glow, DEFAULTS.glow);
  assert.equal(o.rays, true);
  assert.equal(o.hold, 0);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('smear-in: with every other word marked at 0.3 s a word, no second holds more than 3 colour changes; a slow stretch keeps the gold', () => {
  const texts = Array.from({ length: 24 }, (_, i) => `w${i}`);
  const html = texts.map((w, i) => (i % 2 ? `<b>${w}</b>` : w)).join(' ');
  const lines = [line('a', 1, 1 + 24 * 0.3, texts.join(' '), { htmlText: html })];
  for (const options of [{ join: 0 }, {}]) {
    const p = planOf(lines, options);
    const changes: number[] = [];
    p.units.forEach((u, k) => {
      if (k > 0 && u.gold !== p.units[k - 1].gold) changes.push(u.spec.from);
    });
    for (let t = 0; t < 10; t += 0.05) assert.ok(changes.filter(c => c > t && c <= t + 1).length <= 3, `more than 3 colour changes from ${t.toFixed(2)} s (${JSON.stringify(options)})`);
    // the hero's longer smear stays whether or not it is gold
    const plain = p.units.find(x => !x.hero);
    if (plain) for (const u of p.units) if (u.hero) assert.ok(u.trail > plain.trail);
  }
  const fast = planOf(lines, { join: 0 });
  assert.ok(fast.units.some(u => u.hero && !u.gold), 'the cap never held a hero word back');
  const slow = planOf([line('s', 1, 9, 'a b c d e f g h', { htmlText: 'a <b>b</b> c d <b>e</b> f g h' })]);
  assert.ok(slow.units.filter(u => u.hero).every(u => u.gold), 'a slow stretch keeps its gold: a marked word was held back');
});

const demoVerse = () =>
  [
    ['CROSS ON A CHAIN, FIRST', 16.1, 17.0],
    ['in the middle of rain', 17.4, 18.3],
    ['first day I met him', 19.4, 20.3],
    ['I threw down the bait', 20.8, 21.7],
  ].map(([text, a, b], i) => line(`d${i}`, a as number, b as number, text as string));

test('smear-in: on a demo-like verse (5 words in 0.9 s) a line is 2 or 3 units, never the whole line, each sharp for 0.25 s', () => {
  const p = planOf(demoVerse());
  for (const id of ['d0', 'd1', 'd2', 'd3']) {
    const mine = p.units.filter(u => u.lineId === id);
    assert.ok(mine.length >= 2 && mine.length <= 3, `${id} is ${mine.length} units: ${mine.map(u => u.rows.map(r => r.text).join(' ')).join(' | ')}`);
  }
  for (const { u, sharp } of sharpOf(p)) assert.ok(sharp >= 0.25 - 1e-9, `"${u.rows[0].text}" sharp ${sharp.toFixed(2)} s`);
});

test('smear-in: a line at 0.12 s a word has only as many units as the sharp floor needs (or one more); a slow line is a word a unit', () => {
  const n = 12;
  const fast = planOf([line('a', 1, 1 + n * 0.12, Array.from({ length: n }, (_, i) => `w${i}`).join(' ')), line('z', 4, 6, 'later line')]);
  const mine = fast.units.filter(u => u.lineId === 'a');
  // the fewest words a unit needs to be sharp 0.25 s at a 2-frame smear-in, and so the fewest units
  let m = 1;
  while (m * 0.12 - 2 / 30 < 0.25 - 1e-9) m++;
  const need = Math.ceil(n / m);
  assert.ok(mine.length >= need && mine.length <= need + 1, `${mine.length} units, the floor needs ${need}`);
  for (const { u, sharp } of sharpOf(fast).filter(x => x.u.lineId === 'a').slice(0, -1)) assert.ok(sharp >= 0.25 - 1e-9, `"${u.rows[0].text}" sharp ${sharp.toFixed(2)}`);
  const slow = planOf([line('s', 1, 7, 'one two three four five six')]);
  assert.equal(slow.units.length, 6);
});

test('smear-in: 5 words over 0.84 s with a line following are 2 units, each sharp 0.25 s as drawn', () => {
  const p = planOf([line('a', 1, 1.84, 'w0 w1 w2 w3 w4'), line('b', 1.84, 4, 'the next line')]);
  const mine = sharpOf(p).filter(x => x.u.lineId === 'a');
  assert.equal(mine.length, 2, mine.map(x => x.u.rows.map(r => r.text).join(' ')).join(' | '));
  for (const { sharp } of mine) assert.ok(sharp >= 0.25 - 1e-9, `sharp ${sharp.toFixed(3)}`);
});

test('smear-in: a 5-word line from 0.6 s to 1.2 s long is never one whole unit when a split of 2 or 3 units gives each 0.25 s sharp', () => {
  for (let len = 0.6; len <= 1.2001; len += 0.04) {
    const p = planOf([line('a', 1, 1 + len, 'w0 w1 w2 w3 w4'), line('b', 1 + len, 4, 'the next line')]);
    const units = p.units.filter(u => u.lineId === 'a').length;
    const step = len / 5;
    // a split (sizes of the units) in which each unit is up long enough: time - 2 frames >= 0.25
    const splits = [[2, 3], [3, 2], [1, 4], [4, 1], [1, 2, 2], [2, 1, 2], [2, 2, 1], [1, 1, 3], [1, 3, 1], [3, 1, 1]].filter(sp => sp.every(k => k * step - 2 / 30 >= 0.25 - 1e-9));
    if (splits.length) assert.ok(units >= 2, `${len.toFixed(2)} s: a whole-line unit though ${JSON.stringify(splits[0])} works`);
  }
});

test('smear-in: in a unit of 3 words with one marked, only the marked word takes the hero colour', () => {
  const p = planOf([line('a', 1, 2, 'in the harbour tonight', { htmlText: 'in the <b>harbour</b> tonight' })]);
  const u = p.units.find(x => x.hero)!;
  assert.ok(u && u.gold);
  const words = u.rows.flatMap(r => r.text.split(' ').map((w, k) => [w, r.marks[k]] as const));
  assert.ok(words.length >= 2);
  assert.deepEqual(words.filter(([, m]) => m).map(([w]) => w), ['HARBOUR']);
});

test('smear-in: gold appears or leaves no more than 3 times in any second', () => {
  const texts = Array.from({ length: 30 }, (_, i) => `w${i}`);
  const html = texts.map((w, i) => (i % 2 ? `<b>${w}</b>` : w)).join(' ');
  const p = planOf([line('a', 1, 1 + 30 * 0.25, texts.join(' '), { htmlText: html })], { join: 0 });
  const gold = p.units.map(u => u.gold && u.rows.some(r => r.marks.some(Boolean)));
  const at: number[] = [];
  p.units.forEach((u, k) => {
    if (k > 0 && gold[k] !== gold[k - 1]) at.push(u.spec.from);
  });
  for (let t = 0; t < 10; t += 0.05) assert.ok(at.filter(c => c > t && c <= t + 1).length <= 3);
  assert.ok(at.length > 0 && p.units.some(u => u.hero && !u.gold));
});
