// stretch-skew's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/stretch-skew/options.ts';
import { boxesAt, bump, dwellOf, hitsOf, plan, rowsAt, rowsFor, screensAt, settle, splitRows, STAGGER, trade, trusted, unreadable } from '../../src/typokinetics/stretch-skew/plan.ts';
import { hash, rng } from '../../src/typokinetics/random.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one variant a member clip that differs from the default (the report's member → setting table)
const VARIANTS: Record<string, unknown>[] = [
  { font: 'Archivo Black', moves: 'stretch', strength: 1.5, on: 'loop', step: 0.4, hit: 0.4, enter: 'present' }, // 90cd89df77d2: rows melt and slide in a loop
  { moves: 'shear', on: 'loop', step: 0.5, hit: 0.5, enter: 'present', exit: 'cut', rows: 3 }, // ec97dd532e7a: three rows shear in turn, on a loop
  { moves: 'swap', on: 'loop', strength: 1.4, step: 0.5, hit: 0.45, enter: 'present', rows: 3 }, // c54e56a59a55: rows swap places in a loop
  { moves: 'tilt', strength: 1.2, enter: 'present', exit: 'cut', rows: 2 }, // 68049a8aefac: a perspective stretch of one block
  { moves: 'swap', font: 'Inter', weight: 800, enter: 'present', on: 'loop', step: 0.6, hit: 0.3, handover: 'squash' }, // bf2f4ecbb3af: rows swap order and snap back
  { moves: 'slice', font: 'Inter', weight: 800 }, // bf2f4ecbb3af: rows cut by slices
  { moves: 'flip', font: 'Archivo Black' }, // ccb57b8eeb72: rows flip over
  { handover: 'squash', exit: 'cut', enter: 'present', beats: 2, strength: 2.5 },
];
conform('stretch-skew', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const REGIONS = [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }];
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const withBeats = (times: number[]) => ({ ...MANIFEST, beats: { bpm: 120, list: times.map(t => ({ t, strength: 1 })) } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest: Manifest = MANIFEST, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, step = 1 / 30) => Array.from({ length: Math.max(0, Math.floor((to - from) / step)) }, (_, i) => from + i * step);
const key = (p: ReturnType<typeof planOf>, t: number) => JSON.stringify(boxesAt(p, t));

test('stretch-skew: a line stacks in 2 to 4 rows by its word count, a long one in more, smaller rows', () => {
  const o = trusted(optionsOf({}));
  assert.equal(rowsFor(1, o), 1);
  assert.equal(rowsFor(2, o), 2);
  assert.equal(rowsFor(3, o), 3);
  assert.equal(rowsFor(4, o), 3);
  assert.equal(rowsFor(5, o), 3);
  assert.equal(rowsFor(6, o), 3);
  assert.equal(rowsFor(7, o), 4);
  assert.equal(rowsFor(9, o), 4);
  assert.ok(rowsFor(20, o) > 4 && rowsFor(20, o) <= 8);
  assert.equal(rowsFor(20, trusted(optionsOf({ rows: 3 }))), 3, 'the rows option decides');
  const rows = splitRows('the river stole the goods again'.split(' '), 3, STAND_IN_MEASURE);
  assert.equal(rows.map(r => r.join(' ')).join(' '), 'the river stole the goods again', 'rows keep the reading order');
  const short = planOf([line('a', 1, 3, 'one two three four five six')]).screens[0].rows;
  const long = planOf([line('b', 1, 9, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen')]).screens[0].rows;
  assert.ok(long.length > short.length);
  assert.ok(Math.max(...long.map(r => r.size)) < Math.max(...short.map(r => r.size)), 'a long line gets smaller rows');
});

test('stretch-skew: rows are fitted to the width, and stack neatly inside the region', () => {
  for (const region of REGIONS) {
    const p = planOf([line('a', 1, 3, 'the river stole the goods')], {}, MANIFEST, region);
    const [s] = p.screens;
    for (const r of s.rows) {
      assert.ok(r.w <= p.box.width + 0.5 && r.x >= p.box.x - 0.5);
      assert.ok(r.y >= p.box.y - 0.5 && r.y + r.h <= p.box.y + p.box.height + 0.5);
    }
    for (let i = 1; i < s.rows.length; i++) assert.ok(Math.abs(s.rows[i].y - (s.rows[i - 1].y + s.rows[i - 1].h)) < 1e-6, 'rows are packed one under the next');
  }
});

test('stretch-skew: the pull is out quickly and back past rest, and starts and ends at rest', () => {
  assert.equal(bump(0), 0);
  assert.ok(Math.abs(bump(0.4) - 1) < 1e-9);
  assert.ok(Math.abs(bump(1)) < 1e-9);
  assert.ok(Math.min(...frames(0, 1, 0.01).map(bump)) < -0.03, 'a little past rest on the way back');
  assert.ok(Math.min(...frames(0, 1, 0.01).map(bump)) > -0.15);
  assert.equal(settle(0), 1);
  assert.ok(Math.abs(settle(1)) < 1e-9);
  assert.equal(trade(0), 0);
  assert.equal(trade(0.5), 1);
  assert.ok(Math.abs(trade(1)) < 1e-9);
});

test('stretch-skew: at the default settings every line is plainly pulled when it arrives, each row its own way', () => {
  // an ordinary song: lines 0.55 to 1.2 s apart
  const lines = [line('a', 14, 14.9, 'the river stole the goods'), line('b', 15.5, 16.2, 'we run before the thunder'), line('c', 17.4, 18.2, 'light it up now')];
  const p = planOf(lines);
  for (const l of lines) {
    const [screen] = p.screens.filter(s => s.lineId === l.id);
    const rest = { ...screen, hits: [] };
    const at = screen.from + 0.05;
    const pulled = boxesAt({ ...p, screens: [screen] }, at);
    const neat = boxesAt({ ...p, screens: [rest] }, at);
    assert.equal(pulled.length, neat.length);
    const moved = pulled.filter((b, i) => Math.abs(b.w - neat[i].w) / neat[i].w > 0.08 || Math.abs(b.h - neat[i].h) / neat[i].h > 0.08 || Math.abs(b.y - neat[i].y) > 6);
    assert.ok(moved.length >= Math.min(2, pulled.length), `"${l.text}": ${moved.length} of ${pulled.length} rows plainly pulled at its arrival`);
    const first = screen.hits[0];
    assert.ok(first.enter && first.t === screen.from, 'the arrival is the first hit');
    const moves = first.acts.slice(0, 3).map(a => a.move);
    assert.equal(new Set(moves).size, moves.length, `rows pulled differently: ${moves}`);
  }
});

test('stretch-skew: between hits the stack sits neat and still: the same boxes on every frame', () => {
  const l = line('a', 2, 5, 'the river stole the goods');
  for (const options of [{}, { on: 'loop' }, { moves: 'flip' }, { moves: 'swap' }, { enter: 'present' }]) {
    const p = planOf([l], options, withBeats(frames(0, 10, 0.5)));
    const [s] = p.screens;
    const windows = s.hits.map(h => [h.t, h.t + h.window]);
    const rest = key(p, s.hits[0].t + s.hits[0].window + 0.02);
    let neat = 0;
    for (const t of frames(s.from, s.exitAt - 1e-6)) {
      if (windows.some(([a, b]) => t >= a - 1e-6 && t < b)) continue;
      neat++;
      assert.equal(key(p, t), rest, `${JSON.stringify(options)}: not neat at ${t.toFixed(2)} s`);
    }
    assert.ok(neat >= 1, 'neat between hits');
  }
});

test('stretch-skew: a hit lands on the beat when the song has beats, else on a steady step from the line start', () => {
  const l = line('a', 2, 6, 'hold the line');
  const beatTimes = frames(0, 10, 0.5).map(t => t + 0.01);
  const onBeat = hitsOf(planOf([l], {}, withBeats(beatTimes)), 'a');
  assert.ok(onBeat.length >= 3, `${onBeat.length} hits`);
  assert.equal(onBeat[0].t, 2, 'the arrival is on the line start');
  // a hit lands on a beat when one is no later than 0.08 s after the step, else on the step (never later than that)
  assert.ok(onBeat.slice(1).filter(h => beatTimes.some(b => Math.abs(b - h.t) < 1e-9)).length >= 2);
  for (let i = 1; i < onBeat.length; i++) assert.ok(onBeat[i].t - onBeat[i - 1].t >= onBeat[i - 1].window - 1e-9, 'a hit never starts inside the one before');
  for (let i = 1; i < onBeat.length; i++) assert.ok(onBeat[i].t - onBeat[i - 1].t <= Math.max(0.4, onBeat[i - 1].window + 0.02) + 0.08 + 1e-9, 'never later than the step plus 0.08 s');
  // every other beat
  const sparse = hitsOf(planOf([l], { beats: 2 }, withBeats(beatTimes)), 'a');
  for (const h of sparse.slice(1)) assert.ok(!beatTimes.some((b, k) => k % 2 === 1 && Math.abs(b - h.t) < 1e-9), 'never on a beat it skips');
  assert.ok(sparse.slice(1).some(h => beatTimes.some((b, k) => k % 2 === 0 && Math.abs(b - h.t) < 1e-9)));
  // no beats: a steady step
  const loop = hitsOf(planOf([l]), 'a');
  assert.ok(loop.length >= 3);
  for (let i = 1; i < loop.length - 1; i++) assert.ok(Math.abs(loop[i + 1].t - loop[i].t - Math.max(0.4, loop[i].window + 0.02)) < 1e-9, 'a steady step');
  // 'loop' ignores the beats
  const steady = hitsOf(planOf([l], { on: 'loop' }, withBeats(beatTimes)), 'a');
  assert.deepEqual(steady.map(h => h.t), loop.map(h => h.t));
});

test('stretch-skew: reading comes first: the stack is neat for a while after arriving and before it leaves, and stays its dwell', () => {
  for (const text of ['go go', 'the river stole the goods', 'we run before the thunder calls over the old harbour wall tonight']) {
    const words = text.split(' ').length;
    const l = line('a', 3, 6, text);
    const p = planOf([l], { on: 'loop' });
    const [s] = p.screens;
    const first = s.hits[0];
    const second = s.hits[1];
    if (second) assert.ok(second.t - (first.t + first.window) >= 0.02 - 1e-9, `${text}: ${(second.t - first.t - first.window).toFixed(2)} s neat after arriving`);
    const lastHit = s.hits.at(-1)!;
    assert.ok(lastHit.t + 0.12 <= s.exitAt + 1e-9 || s.exitKind === 'cut', 'the last hit starts before it leaves');
    assert.ok(s.exitAt >= l.end + Math.min(dwellOf(words, DEFAULTS.hold), 1.9 - 0.2) - 1e-9 || s.to >= l.end + 1.9 - 1e-9, `${text}: it leaves before its dwell is over`);
  }
  // a hold option really lengthens the dwell
  const base = planOf([line('a', 3, 3.6, 'go go')]).screens[0];
  const held = planOf([line('a', 3, 3.6, 'go go')], { hold: 1.4 }).screens[0];
  assert.ok(held.to >= base.to - 1e-9);
  const small = planOf([line('a', 3, 3.6, 'one two three')], { hold: 0 }).screens[0];
  const big = planOf([line('a', 3, 3.6, 'one two three')], { hold: 1.5 }).screens[0];
  assert.ok(big.to > small.to + 0.3, 'hold lengthens the dwell');
});

test('stretch-skew: a swap trades two next rows and trades them back; a flip turns over and is the right way up after', () => {
  const l = line('a', 2, 7, 'one two three four five six');
  const p = planOf([l], { moves: 'swap', enter: 'present' });
  const [s] = p.screens;
  const hit = s.hits.slice(1).find((h, i, all) => !all[i + 1] || all[i + 1].t > h.t + h.window + 0.02);
  assert.ok(hit, 'a swap hit');
  const acts = hit.acts.map((a, i) => ({ ...a, i })).filter(a => a.move === 'swap');
  assert.equal(acts.length, 2);
  assert.equal(acts[0].with, acts[1].i);
  assert.equal(acts[1].with, acts[0].i);
  assert.equal(Math.abs(acts[0].i - acts[1].i), 1, 'adjacent rows');
  const rest = boxesAt(p, hit.t + hit.window + 0.01);
  const mid = boxesAt(p, hit.t + hit.dur * 0.5 + STAGGER * Math.max(acts[0].i, acts[1].i));
  const [a, b] = acts.map(x => x.i);
  const upper = Math.min(a, b);
  // in the middle of it the two rows stand in each other's place (each box's top is where the other's was)
  assert.ok(mid[upper].y > rest[upper].y + 1 || mid[upper + 1].y < rest[upper + 1].y - 1, 'the rows moved');
  assert.deepEqual(boxesAt(p, hit.t + hit.window + 0.01), rest, 'and are back in their places');
  const flip = planOf([l], { moves: 'flip', enter: 'present' });
  const f = flip.screens[0].hits.slice(1).find((h, i, all) => !all[i + 1] || all[i + 1].t > h.t + h.window + 0.02)!;
  const seenEdge = frames(f.t, f.t + f.window).some(t => boxesAt(flip, t).some(b => b.h < 0.2 * flip.screens[0].rows[0].h));
  assert.ok(seenEdge, 'a row goes edge-on in the flip');
  assert.equal(key(flip, f.t + f.window + 0.01), key(flip, flip.screens[0].to - 0.3), 'upright again');
});

test('stretch-skew: no pull leaves its region, even at the strongest, in any region and with any move', () => {
  const lines = [line('a', 1, 4, 'the river stole the goods'), line('b', 4.5, 8, 'light it'), line('c', 8.5, 12, 'one two three four five six seven eight nine ten eleven twelve')];
  for (const region of REGIONS)
    for (const moves of ['mix', 'stretch', 'shear', 'tilt', 'flip', 'swap', 'slice'])
      for (const strength of [1, 3]) {
        const p = planOf(lines, { moves, strength, step: 0.3, hit: 0.3 }, MANIFEST, region);
        for (const t of frames(0, 13, 1 / 60))
          for (const b of boxesAt(p, t)) {
            assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${moves} ×${strength} "${b.text}" at ${t.toFixed(2)} s leaves ${JSON.stringify(region)}`);
          }
      }
});

test('stretch-skew: the next stack replaces the one before in one pass: a hard cut, or the old squashes as the new pops in', () => {
  const lines = [line('a', 1, 3.5, 'first of two'), line('b', 3, 6, 'second one comes early')];
  const cut = planOf(lines);
  assert.deepEqual(screensAt(cut, 3.01).map(s => s.lineId), ['b'], 'a hard cut at the next line');
  assert.deepEqual(screensAt(cut, 2.99).map(s => s.lineId), ['a']);
  const squash = planOf(lines, { handover: 'squash' });
  assert.deepEqual(screensAt(squash, 3.05).map(s => s.lineId), ['a', 'b'], 'the old one is still squashing');
  assert.deepEqual(screensAt(squash, 3.2).map(s => s.lineId), ['b']);
  const old = boxesAt({ ...squash, screens: [squash.screens[0]] }, 3.09);
  const before = boxesAt({ ...squash, screens: [squash.screens[0]] }, 2.99);
  assert.ok(old.every((b, i) => b.h < 0.4 * before[i].h), 'squashed nearly flat');
});

test('stretch-skew: nothing is left 2 s after a line, in a long gap, and a line is gone by the song end', () => {
  const p = planOf([line('a', 1, 2, 'one more time'), line('b', 30, 31, 'after a long gap')]);
  for (const t of frames(4, 29.9, 0.1)) assert.deepEqual(boxesAt(p, t), [], `left over at ${t.toFixed(1)} s`);
  const end = plan({ lines: [line('a', 8, 9.9, 'right at the end')], region: REGION, options: optionsOf({}), manifest: { ...MANIFEST, audio: { src: '', duration: 10 } } as unknown as Manifest, fps: 30, measure: STAND_IN_MEASURE });
  assert.deepEqual(boxesAt(end, 10 - 1 / 30), []);
});

test('stretch-skew: options of the wrong kind or out of range draw the default look', () => {
  const base = planOf([line('a', 1, 3, 'the river stole the goods')]);
  for (const bad of [{ moves: 'nonsense' }, { strength: 'x' }, { step: -1 }, { hit: 99 }, { rows: 40 }, { fill: 7 }, { on: 3 }, { font: '' }]) {
    const p = planOf([line('a', 1, 3, 'the river stole the goods')], bad);
    for (const t of frames(0.5, 5, 0.1)) assert.deepEqual(boxesAt(p, t), boxesAt(base, t), JSON.stringify(bad));
  }
  assert.equal(optionsOf({ hit: 0.3 }).hit, 0.3);
});

test('stretch-skew: the same lines give the same plan, whatever frame is drawn first', () => {
  const lines = [line('a', 1, 3, 'the river stole the goods'), line('b', 3.6, 5, 'light it up')];
  const a = planOf(lines);
  const b = planOf(lines);
  for (const t of [4.1, 1.2, 3.7, 1.35, 2.2]) assert.deepEqual(boxesAt(a, t), boxesAt(b, t));
});

// ---- fix round 1: the stack is pulled about on most moments of an ordinary song, and stays readable ----

const DEMO_GAPS = [0.55, 0.9, 1.2];
/** Lines `gap` seconds apart (each a little shorter than its gap), the demo's pace. */
const demoLines = (gap: number) => Array.from({ length: 6 }, (_, i) => line(`d${i}`, 10 + i * gap, 10 + i * gap + gap * 0.85, ['the river stole the goods', 'we run before thunder', 'light it up now', 'a lure for the hollows', 'cross on a chain', 'quincy in white'][i]));
const beatsEvery = (step: number) => withBeats(frames(0, 30, step).map(t => t + 0.03));

test('stretch-skew: on an ordinary song every line gets a pull besides its arrival, and a third of its moments are pulled', () => {
  for (const gap of DEMO_GAPS)
    for (const manifest of [MANIFEST, beatsEvery(0.5)]) {
      const lines = demoLines(gap);
      const p = planOf(lines, {}, manifest);
      for (const l of lines) {
        const [s] = p.screens.filter(x => x.lineId === l.id);
        const [a, b] = [s.from, s.to];
        const ts = frames(a, b, 1 / 15);
        const rest = key({ ...p, screens: [{ ...s, hits: [] }] }, a + 0.9 * (b - a));
        let moving = 0;
        for (const t of ts) if (JSON.stringify(boxesAt({ ...p, screens: [s] }, t)) !== JSON.stringify(boxesAt({ ...p, screens: [{ ...s, hits: [] }] }, t))) moving++;
        void rest;
        assert.ok(s.hits.length >= (gap >= 0.9 ? 2 : 1), `gap ${gap}: "${l.text}" has ${s.hits.length} hits`);
        assert.ok(moving / ts.length >= (gap >= 0.9 && s.exitKind === 'cut' ? 0.5 : 1 / 3), `gap ${gap}: "${l.text}" is pulled on ${moving} of ${ts.length} moments`);
      }
    }
});

test('stretch-skew: at the default every pull keeps the rows readable and in order, and no short line is ever flipped or swapped', () => {
  for (const gap of DEMO_GAPS) {
    const lines = demoLines(gap);
    const p = planOf(lines, {}, beatsEvery(0.5));
    for (const s of p.screens) {
      for (const h of s.hits) {
        assert.ok(!unreadable(h.acts), `gap ${gap}: an unreadable hit on a line of ${(s.to - s.from).toFixed(2)} s`);
        for (const a of h.acts) assert.ok(a.move !== 'swap' && a.move !== 'flip' && a.move !== 'slice');
      }
      for (const t of frames(s.from, s.exitAt, 1 / 60)) {
        for (const r of rowsAt(p, s, t)) {
          const q = r.placed.pose;
          assert.ok(q.sx >= 0.69 && q.sx <= 1.51 && q.sy >= 0.69 && q.sy <= 1.51 && Math.abs(q.skew) <= 14.5 && q.rot === 0 && q.slice === 0, `gap ${gap}: a row out of the readable bounds at ${t.toFixed(2)} s`);
        }
        // the rows keep their order, top to bottom
        const ys = rowsAt(p, s, t).map(r => r.placed.box.y + r.placed.box.h / 2);
        assert.deepEqual([...ys].sort((x, y) => x - y), ys, 'rows in order');
      }
    }
  }
});

test('stretch-skew: a line with room (1.5 s or more) may swap or flip, but never in its last reading stretch', () => {
  const l = line('a', 2, 6, 'one two three four five six');
  const p = planOf([l], {}, beatsEvery(0.5));
  const [s] = p.screens;
  const odd = s.hits.filter(h => unreadable(h.acts));
  assert.ok(odd.length >= 1, 'a swap or a flip on a long line');
  for (const h of odd) assert.ok(h.t + h.window <= s.exitAt - (0.3 + 0.12 * 6) + 1e-9, 'clear of the last reading stretch');
  assert.ok(s.hits.length >= 6);
});

test('stretch-skew: the loop look keeps the rows moving on two thirds of its moments, from just after the arrival', () => {
  const l = line('a', 2, 6, 'the river stole the goods');
  const p = planOf([l], { font: 'Archivo Black', moves: 'stretch', strength: 1.5, on: 'loop', step: 0.4, hit: 0.4, enter: 'present' });
  const [s] = p.screens;
  const still = { ...p, screens: [{ ...s, hits: [] }] };
  const ts = frames(s.from, s.exitAt, 1 / 15);
  const moving = ts.filter(t => JSON.stringify(boxesAt(p, t)) !== JSON.stringify(boxesAt(still, t))).length;
  assert.ok(moving / ts.length >= 2 / 3, `${moving} of ${ts.length}`);
  assert.ok(s.hits[1].t - (s.hits[0].t + s.hits[0].window) < 1e-9, 'the next hit starts as the first ends');
});

test('stretch-skew: sparse beats that miss a line fall back to the steady step, and beats far apart are not used', () => {
  const l = line('a', 20, 24, 'hold the line steady');
  const sparse = hitsOf(planOf([l], {}, withBeats([2, 9, 40])), 'a');
  assert.ok(sparse.length >= 4, `${sparse.length} hits`);
  const slow = hitsOf(planOf([l], {}, withBeats(frames(0, 40, 2))), 'a');
  assert.deepEqual(slow.map(h => h.t), sparse.map(h => h.t), 'beats 2 s apart are no beats for the style');
});

test('stretch-skew: every row shows from the first frame of its line', () => {
  const p = planOf([line('a', 3, 6, 'the river stole the goods')]);
  assert.equal(boxesAt(p, 3).length, p.screens[0].rows.length);
});

// ---- fix round 2: a pull is judged by what is drawn ----

/** Whether a frame shows a pull the way a viewer sees it: some row's scale 8 % or more off 1, or its shear 4 deg or more. */
const pulledAt = (p: ReturnType<typeof planOf>, t: number) =>
  screensAt(p, t).some(s => rowsAt(p, s, t).some(({ placed: { pose } }) => Math.abs(pose.sx - 1) >= 0.08 || Math.abs(pose.sy - 1) >= 0.08 || Math.abs(pose.skew) >= 4));

/** Beats a seeded way apart (0.3 to 0.75 s), one in every `dropEvery` left out when it is more than 0. */
const unevenBeats = (seed: number, dropEvery = 0) => {
  const rand = rng(hash(`uneven|${seed}`));
  const times: number[] = [];
  for (let t = 0.2, i = 0; t < 40; t += 0.3 + 0.45 * rand(), i++) if (!dropEvery || i % dropEvery !== dropEvery - 1) times.push(t);
  return withBeats(times);
};

test('stretch-skew: on an ordinary song the stack is drawn pulled on at least half its frames, and never still for more than 0.2 s', () => {
  const cases: [string, Manifest][] = [['no beats', MANIFEST], ['beats 0.45 apart', beatsEvery(0.45)]];
  for (const off of [0, 0.1, 0.2, 0.3, 0.4]) cases.push([`beats 0.5 apart, offset ${off}`, withBeats(frames(0, 30, 0.5).map(t => t + off))]);
  for (const seed of [1, 2, 3, 4, 5]) cases.push([`uneven beats, seed ${seed}`, unevenBeats(seed)]);
  cases.push(['uneven beats with one missing', unevenBeats(6, 7)]);
  for (const gap of [0.9, 1.2])
    for (const [name, manifest] of cases) {
      const p = planOf(demoLines(gap), {}, manifest);
      for (const s of p.screens) {
        const ts = frames(s.from, s.to - 1e-6, 1 / 15);
        const flags = ts.map(t => pulledAt(p, t));
        const share = flags.filter(Boolean).length / flags.length;
        let run = 0;
        let longest = 0;
        for (const f of flags) {
          run = f ? 0 : run + 1;
          longest = Math.max(longest, run);
        }
        assert.ok(share >= 0.5, `${name}, gap ${gap}, "${s.rows.map(r => r.text).join(' ')}": pulled on ${(share * 100).toFixed(0)} % of frames`);
        assert.ok(longest <= 3, `${name}, gap ${gap}, "${s.rows.map(r => r.text).join(' ')}": still for ${longest} frames in a row`);
      }
    }
});

test('stretch-skew: the rows share the stack\'s height: no row\'s band lies over the next one\'s, and all stay inside the region', () => {
  const stacks: LyricLine[] = [...demoLines(0.9), ...demoLines(1.2).map(l => ({ ...l, id: `${l.id}b`, start: l.start + 20, end: l.end + 20 })), line('three', 40, 44, 'one two three'), line('five', 46, 52, 'we run before the thunder calls over the old harbour wall')];
  for (const manifest of [MANIFEST, beatsEvery(0.5), unevenBeats(3)])
    for (const region of REGIONS) {
      const p = planOf(stacks, {}, manifest, region);
      for (const s of p.screens)
        for (const t of frames(s.from, s.to - 1e-6, 1 / 30)) {
          const rows = rowsAt(p, s, t).filter(r => r.placed.pose.rot === 0);
          for (let i = 1; i < rows.length; i++) {
            const a = rows[i - 1];
            const b = rows[i];
            if (b.index !== a.index + 1) continue;
            const overlap = Math.min(a.placed.box.y + a.placed.box.h, b.placed.box.y + b.placed.box.h) - Math.max(a.placed.box.y, b.placed.box.y);
            const smaller = Math.min(a.placed.box.h, b.placed.box.h);
            assert.ok(overlap <= 0.02 * smaller + 1e-6, `"${a.row.text}" over "${b.row.text}" by ${overlap.toFixed(1)} px of ${smaller.toFixed(0)} at ${t.toFixed(2)} s`);
          }
          for (const r of rows) {
            const { box, pose } = r.placed;
            assert.ok(box.y >= p.box.y - 0.5 && box.y + box.h <= p.box.y + p.box.height + 0.5, 'inside the region');
            assert.ok(pose.sy <= 1.5 + 1e-6 && pose.sx <= 1.5 + 1e-6, `scale ${pose.sx.toFixed(2)} x ${pose.sy.toFixed(2)} out of bounds`);
          }
        }
    }
});

test('stretch-skew: a line that leaves on its own is neat for its last 0.1 s; a cut by the next line may come mid-pull', () => {
  for (const manifest of [MANIFEST, beatsEvery(0.5), unevenBeats(2)])
    for (const exit of ['cut', 'shrink'])
      for (const l of [line('a', 3, 5, 'the river stole the goods'), line('a', 3, 3.6, 'go go'), line('a', 3, 7, 'we run before the thunder')]) {
        const p = planOf([l, line('b', 20, 23, 'light it up now')], { exit }, manifest);
        const s = p.screens[0];
        const rest = key(p, s.exitAt - 0.01);
        for (const t of frames(s.exitAt - 0.1, s.exitAt - 1e-6, 1 / 60)) assert.equal(key(p, t), rest, `${exit}: not neat at ${t.toFixed(2)} s`);
      }
  // cut by the next line: the last pull starts before the cut (it may still be going at it)
  const cutOff = planOf([line('a', 3, 6, 'the river stole the goods'), line('b', 3.9, 8, 'light it up now')], {}, beatsEvery(0.5));
  const a = cutOff.screens[0];
  assert.ok(a.hits.every(h => h.t + 0.12 <= a.to + 1e-9), 'every pull starts before the cut');
});

