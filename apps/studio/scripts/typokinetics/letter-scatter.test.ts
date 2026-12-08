// letter-scatter's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/letter-scatter/options.ts';
import { boxesAt, dwellOf, graphemes, hitsOf, lettersAt, linksAt, plan } from '../../src/typokinetics/letter-scatter/plan.ts';
import { conform, held, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table in the report (88125c458785, the example, is the default)
export const VARIANTS = [
  { scatter: 'orbit', assemble: false, caps: false, size: 90 }, // 5a4c4b6c133e: small lowercase letters held on a slow ring in reading order, joined by arcs
  { scatter: 'flip', caps: false, font: 'Inter', weight: 700 }, // 6cf0461473a0: the block flips edge-on and back as one
  { scatter: 'orbit', font: 'DM Serif Display', spread: 0.6, hairlines: false }, // 3fc12d7c768d: serif letters drifting and tilted
  { scatter: 'flip', rows: 'stair' }, // 9d1135d421f2: a stepped block that turns as one
  { spread: 0.12, font: 'Anton', rows: 'centre', hairlines: false }, // d545fc04b0bc: a tight block whose letters slip out of line and back
  { assemble: false }, // the held scatter on the grid, in reading order
];

conform('letter-scatter', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (beats: number[] = [], duration = 60) =>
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
type Plan = ReturnType<typeof plan>;
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest()) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: m, fps: 30, measure: STAND_IN_MEASURE });
/** Whether the line `id` is whole and still in its rows at t. */
const still = (p: Plan, t: number, id: string) => {
  const own = lettersAt(p, t).filter(l => l.screen === id);
  return own.length > 0 && own.every(l => l.k === 0 && l.opacity === 1 && l.sx === 1);
};
const key = (p: Plan, t: number) => JSON.stringify(lettersAt(p, t).map(l => [l.cx.toFixed(1), l.cy.toFixed(1), l.turn.toFixed(1), l.sx.toFixed(2)]));
/** The seconds the line `id` is whole and still, sampled every 10 ms. */
const stillFor = (p: Plan, id: string, from: number, to: number) => {
  let n = 0;
  for (let t = from; t < to; t += 0.01) if (still(p, t, id)) n += 1;
  return n * 0.01;
};
/** A verse: `count` lines back to back, `gap` seconds apart, each of `words` words. */
const verse = (count: number, gap: number, words: number, from = 10) =>
  Array.from({ length: count }, (_, i) =>
    timed(
      `v${i}`,
      from + i * gap,
      from + (i + 1) * gap,
      Array.from({ length: words }, (_, w) => ['time', 'is', 'form', 'by', 'night', 'we', 'run'][(i + w) % 7]).join(' '),
    ),
  );

test('letter-scatter: with no beats, or beat lock off, a line lands in its rows on its start', () => {
  const line = timed('a', 4, 6, 'time is form');
  assert.equal(hitsOf([line], {}, manifest())[0].t, 4);
  assert.equal(hitsOf([line], { beatLock: false }, manifest([3.9, 4.1, 4.4, 4.9]))[0].t, 4);
  const p = planOf([line]);
  assert.ok(still(p, 4.01, 'a'), 'the letters are in their rows at the line start');
  assert.ok(lettersAt(p, 3.9).some(l => l.k > 0), 'they are still flying just before it');
});

test('letter-scatter: with beat lock on, a line lands on the beat nearest its start, never much later', () => {
  const line = timed('a', 4, 6, 'time is form');
  assert.equal(hitsOf([line], {}, manifest([3.0, 3.5, 3.92, 4.42, 4.92]))[0].t, 3.92);
  assert.equal(hitsOf([line], {}, manifest([3.6, 4.1, 4.6]))[0].t, 4.1);
  // the nearest beat is too late for the reading: it lands on the start instead
  assert.equal(hitsOf([line], {}, manifest([3.4, 4.4, 5.4]))[0].t, 4);
  const late = planOf([line], {}, manifest([3.6, 4.1, 4.6]));
  assert.ok(!still(late, 4.05, 'a') && still(late, 4.11, 'a'), 'the snap is on the later beat');
  const early = planOf([line], {}, manifest([3.0, 3.5, 3.92, 4.42, 4.92]));
  assert.ok(!still(early, 3.88, 'a') && still(early, 3.93, 'a'), 'the snap is on the earlier beat');
});

test('letter-scatter: a line with no next one stays whole and still for its reading time, hold lengthens it, and it is gone within 2 s', () => {
  const line = timed('a', 2, 4, 'we run before the thunder calls');
  const dwell = dwellOf(6, 0);
  const p = planOf([line]);
  assert.ok(still(p, 2.01, 'a') && still(p, 4 + dwell - 0.02, 'a'), 'still in rows from its start to the end of its dwell');
  assert.equal(key(p, 2.1), key(p, 4 + dwell - 0.02), 'it does not move while it is read');
  assert.ok(!still(p, 4 + dwell + 0.1, 'a'), 'it loosens after');
  assert.deepEqual(boxesAt(p, 4 + 1.95), [], 'and is gone 2 s after the line ends');
  const held = planOf([line], { hold: 2 });
  assert.ok(still(held, 4 + dwell + 1.9, 'a'), 'hold keeps it whole longer');
});

test('letter-scatter: on a verse the old line is still until the next one flies in, for its reading time at 0.9 s and 1.2 s apart', () => {
  // 0.9 s apart, three words a line: 0.3 + 0.12 × 3 = 0.66 s
  const a = planOf(verse(5, 0.9, 3));
  for (let i = 0; i < 4; i++) {
    const s = stillFor(a, `v${i}`, 9, 16);
    assert.ok(s >= 0.3 + 0.12 * 3 - 0.01, `v${i} 0.9 s apart is still ${s.toFixed(2)} s`);
  }
  // 1.2 s apart, five words a line: 0.3 + 0.12 × 5 = 0.9 s
  const b = planOf(verse(5, 1.2, 5));
  for (let i = 0; i < 4; i++) {
    const s = stillFor(b, `v${i}`, 9, 17);
    assert.ok(s >= 0.3 + 0.12 * 5 - 0.01, `v${i} 1.2 s apart is still ${s.toFixed(2)} s`);
  }
  // 0.55 s apart (a fast verse): the gap less the flight, 0.33 s; the landings keep in step with the lines
  const c = planOf(verse(8, 0.55, 3));
  const s = stillFor(c, 'v3', 9, 16);
  assert.ok(Math.abs(s - 0.33) < 0.03, `0.55 s apart is still ${s.toFixed(2)} s`);
  const hits = hitsOf(verse(8, 0.55, 3), {}, manifest());
  assert.ok(Math.abs(hits[7].t - (10 + 7 * 0.55)) < 0.02, 'the eighth line still lands on its start');
});

test('letter-scatter: at a handover one pass does both, and the old letters linger dim and scattered behind the new line', () => {
  const p = planOf(verse(4, 0.9, 3));
  const start = 10.9;
  const mid = start - optionsOf({}).flight / 2;
  assert.deepEqual([...new Set(lettersAt(p, mid).map(l => l.screen))].sort(), ['v0', 'v1'], 'the old line flies out while the new one flies in');
  assert.ok(lettersAt(p, mid).filter(l => l.screen === 'v0').every(l => l.k > 0), 'the old letters are loosening');
  assert.ok(still(p, start + 0.01, 'v1'), 'the new line lands on its start');
  const lingering = lettersAt(p, start + 0.3).filter(l => l.screen === 'v0');
  assert.ok(lingering.length && lingering.every(l => l.k === 1 && l.opacity <= 0.33), 'the old letters stay out, dim');
});

test('letter-scatter: on a verse scattered letters are on screen at least half the time between two handovers, and none outlives the next one', () => {
  const lines = verse(6, 0.9, 3);
  const p = planOf(lines);
  const hits = hitsOf(lines, {}, manifest());
  // from the third line's landing to the fourth's
  let scattered = 0;
  let n = 0;
  for (let t = hits[2].t; t < hits[3].t; t += 0.01, n++) if (lettersAt(p, t).some(l => l.k > 0.5)) scattered += 1;
  assert.ok(scattered / n >= 0.5, `scattered letters on ${((100 * scattered) / n).toFixed(0)}% of the time`);
  // a line's letters are gone once the line two after it starts to fly in, and at most 1.2 s after they are out
  for (let i = 0; i + 2 < lines.length; i++) {
    const after = hits[i + 2].t - optionsOf({}).flight;
    assert.ok(!lettersAt(p, after + 0.01).some(l => l.screen === `v${i}`), `v${i} is left at the second handover after it`);
    assert.ok(!lettersAt(p, hits[i + 1].t + 1.21).some(l => l.screen === `v${i}`), `v${i} lingers more than 1.2 s`);
  }
});

test('letter-scatter: lingering letters keep clear of the new rows where the region has room', () => {
  const p = planOf([timed('a', 10, 11, 'time is form'), timed('b', 11, 13, 'us by night')]);
  const rows = lettersAt(p, 11.3).filter(l => l.screen === 'b');
  const top = Math.min(...rows.map(l => l.cy - l.size / 2));
  const bottom = Math.max(...rows.map(l => l.cy + l.size / 2));
  const out = lettersAt(p, 11.3).filter(l => l.screen === 'a');
  const crossing = out.filter(l => l.cy > top && l.cy < bottom);
  assert.ok(out.length && crossing.length <= out.length * 0.2, `${crossing.length} of ${out.length} lingering letters sit on the new rows`);
});

test('letter-scatter: lines too close for a whole flight each: the new one lands within 0.2 s of its start (the reading before it gives way), on a run as on a pair', () => {
  const [ha, hb] = hitsOf([timed('a', 10, 10.3, 'go'), timed('b', 10.3, 10.6, 'now')], {}, manifest());
  assert.ok(hb.t > ha.t, 'in order');
  assert.ok(hb.t <= 10.3 + 0.2 + 1e-9, `the second lands ${(hb.t - 10.3).toFixed(3)} s after its start`);
  // the wait never adds up: of twelve such lines each lands within the cap, the last as the second
  const run = Array.from({ length: 12 }, (_, i) => timed(`r${i}`, 10 + 0.3 * i, 10.3 + 0.3 * i, i % 2 ? 'now' : 'go'));
  const hits = hitsOf(run, {}, manifest());
  assert.equal(hits.length, run.length);
  hits.forEach((h, i) => assert.ok(h.t <= run[i].start + 0.2 + 1e-9, `r${i} lands ${(h.t - run[i].start).toFixed(3)} s after its start`));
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
  assert.ok(linksAt(on, lettersAt(on, 3.85)).length > 0, 'hairlines while flying in');
  assert.equal(linksAt(on, lettersAt(on, 5)).length, 0, 'none once in rows');
  const off = planOf([line], { hairlines: false });
  assert.equal(linksAt(off, lettersAt(off, 3.85)).length, 0);
});

test('letter-scatter: a hero word is in place first while the others gather round it', () => {
  const p = planOf([timed('a', 4, 6, 'time is form', 'time is <b>form</b>')]);
  const at = lettersAt(p, 3.85);
  const hero = at.filter(l => l.hero);
  assert.equal(hero.length, 4);
  assert.ok(Math.max(...hero.map(l => l.k)) < Math.max(...at.filter(l => !l.hero).map(l => l.k)));
});

test('letter-scatter: held scatter never forms rows; its letters keep reading order on the grid and clockwise on the ring', () => {
  const line = timed('a', 4, 7, 'every window holds a spark');
  const grid = planOf([line], { assemble: false });
  for (const t of [4.5, 5.5, 6.5]) {
    const ls = lettersAt(grid, t);
    assert.ok(ls.length && ls.every(l => l.k === 1), `scattered at ${t} s`);
    for (let i = 1; i < ls.length; i++) {
      const [a, b] = [ls[i - 1], ls[i]];
      assert.ok(b.cx > a.cx || b.cy > a.cy + a.size * 0.2, `"${a.ch}" then "${b.ch}" out of reading order at ${t} s`);
    }
  }
  const ring = planOf([line], { assemble: false, scatter: 'orbit' });
  const ls = lettersAt(ring, 5.5);
  const cx = REGION.x + REGION.width / 2;
  const cy = REGION.y + REGION.height / 2;
  const angles = ls.map(l => Math.atan2(l.cy - cy, l.cx - cx));
  for (let i = 1; i < angles.length; i++) {
    const d = (angles[i] - angles[i - 1] + 4 * Math.PI) % (2 * Math.PI);
    assert.ok(d > 0 && d < Math.PI / 2, `"${ls[i].ch}" is not clockwise after "${ls[i - 1].ch}"`);
  }
  assert.ok(linksAt(ring, ls).length > 0, 'joined by arcs');
  const first = lettersAt(ring, 4.1)[0];
  assert.ok(first.cy < cy && Math.abs(first.cx - cx) < REGION.width * 0.2, 'the line starts at the top of the ring');
});

test('letter-scatter: the flip turns the whole block edge-on and back, the next line on its other side', () => {
  const p = planOf(verse(3, 1, 3), { scatter: 'flip' });
  const flight = optionsOf({}).flight;
  const outT = 11 - flight * 0.75;
  const old = lettersAt(p, outT);
  assert.ok(old.length && old.every(l => l.screen === 'v0' && l.sx < 1 && l.sx > 0), 'the old block is turning away as one');
  assert.equal(new Set(old.map(l => l.sx.toFixed(4))).size, 1, 'all its letters turn together');
  const inT = 11 - flight * 0.25;
  const next = lettersAt(p, inT);
  assert.ok(next.length && next.every(l => l.screen === 'v1' && l.sx < 1), 'the new block turns in');
  assert.ok(still(p, 11.01, 'v1'), 'face on at its start');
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
  const looks = [{}, ...VARIANTS, { scatter: 'tumble' }].map(v => key(planOf([line], v), 3.95));
  assert.equal(new Set(looks).size, looks.length);
  const rows = ['left', 'centre', 'stair'].map(r => key(planOf([line], { rows: r }), 5));
  assert.equal(new Set(rows).size, 3);
});

test('letter-scatter: the same lines give the same letters on every render, frame order free', () => {
  const lines = [timed('a', 1, 2.5, 'lanterns climb'), timed('b', 2.5, 4, 'the harbour wall')];
  const p = planOf(lines);
  const ts = [3.9, 1.2, 2.3, 0.9, 2.7];
  assert.deepEqual(
    ts.map(t => key(p, t)),
    ts.map(t => key(planOf(lines), t)),
  );
});

test('letter-scatter: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is drawn within 0.2 s and a frame, and nothing stays longer after the run than after its last line alone', () => {
  const style = { plan, boxesAt, optionsOf };
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(style, {}, fps), [], `${fps} fps`);
  // the check sees a queue: with every line held 0.4 s behind the one before, both runs fail it
  const queued = runProblems(held(style, 0.4));
  assert.ok(queued.some(x => x.startsWith('20 one-word')) && queued.some(x => x.startsWith('20 two-word')), queued.join(' | '));
});
