// label-strips's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/label-strips/options.ts';
import { boxesAt, keyWordOf, labelAt, liveAt, plan, resolve, stripColourOf, DEFAULT_STRIP } from '../../src/typokinetics/label-strips/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (f603e5f133cf is the default): every one is a row of the
// member → setting table in the report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 2cb1de981d3e: sentence lines on bars, left-aligned, straight, no big word
  { strip: 'knockout', colour: '#ffffff', edge: 'clean', big: 'off', align: 'left', tilt: 0, jitter: 0, weight: 700 },
  // bf900704b53d: three centred boxed rows flipping in place, cut out and outlined by turns
  { flip: true, edge: 'clean', big: 'off', align: 'center', tilt: 0, jitter: 0, size: 90 },
  // 483acc577c91: a skewed name plate cut out of a solid strip, a huge word beside it
  { strip: 'knockout', edge: 'clean', tilt: 6, bigScale: 3.2 },
  // d471c14e3826: a centred line on a highlight strip, words revealed on it
  { strip: 'knockout', edge: 'clean', big: 'off', align: 'center', tilt: 0, jitter: 0, size: 54 },
  // e1ede031a22c: a big headline in colour over small bars that write on, offset
  { strip: 'knockout', colour: '#ffffff', edge: 'clean', big: 'plain', tilt: 0, jitter: 0, size: 44, bigScale: 3 },
  // d63c00ec5113: small tape labels, the title bigger
  { strip: 'rules', edge: 'tape', big: 'plain', size: 46 },
];

conform('label-strips', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = false, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });

test('label-strips: a line is one to three strips and its key word as a big label below them', () => {
  const p = planOf([line('a', 2, 5, 'let me get the mood tonight', false, { htmlText: 'let me get the <b>mood</b> tonight' })]);
  const labs = p.units[0].labels;
  const big = labs.filter(l => l.big);
  assert.equal(big.length, 1);
  assert.equal(big[0].words[0].text, 'MOOD');
  assert.ok(big[0].size > 1.5 * labs[0].size, 'the big word is much bigger');
  const rows = labs.filter(l => !l.big);
  assert.ok(rows.length >= 1 && rows.length <= 3);
  assert.deepEqual(rows.flatMap(r => r.words.map(w => w.text)), ['LET', 'ME', 'GET', 'THE', 'TONIGHT']);
  for (const r of rows) assert.ok(big[0].cy > r.cy, 'the big word is below the strips');
  // tilted a little, each strip its own way, the same on every plan
  assert.ok(rows.every(r => Math.abs(r.angle) > 0 && Math.abs(r.angle) <= DEFAULTS.tilt + 1e-9));
  assert.deepEqual(planOf([line('a', 2, 5, 'let me get the mood tonight')]).units[0].labels.map(l => l.angle), planOf([line('a', 2, 5, 'let me get the mood tonight')]).units[0].labels.map(l => l.angle));
});

test('label-strips: with no hero mark the key word is the longest word that is not a small common one', () => {
  const k = (text: string) => {
    const raw = text.split(' ');
    return raw[keyWordOf(line('x', 0, 1, text), raw)];
  };
  assert.equal(k('i just wanna tell you sorry'), 'sorry');
  assert.equal(k('all over my body'), 'body');
  assert.equal(k('oh oh oh'), 'oh');
  assert.equal(k('hit it'), 'hit');
});

test('label-strips: a strip slides in first, then its words wipe on as they are sung, the big word slams in at its time', () => {
  const l = line('a', 3, 6, 'we run before the thunder', true);
  const p = planOf([l]);
  const u = p.units[0];
  const row = u.labels.find(x => !x.big)!;
  // landed by the time the first word is sung, after a slide of a few frames
  assert.ok(row.landed <= 3 + 1e-9 && row.landed - row.from >= 0.15 && row.landed - row.from <= 0.3);
  const mid = labelAt(row, (row.from + row.landed) / 2, p.options, 30, false)!;
  assert.ok(Math.abs(mid.dx) > 20, 'it is sliding half way through its arrival');
  assert.ok(mid.reveal.every(r => r === 0), 'no word is on while it slides');
  // the words come on one by one at their times
  const shown = (t: number) => boxesAt(p, t).map(b => b.text);
  assert.deepEqual(shown(3.1), ['WE']);
  assert.ok(shown(4.3).includes('BEFORE') && !shown(4.3).includes('THE'));
  const big = u.labels.find(x => x.big)!;
  assert.equal(big.words[0].text, 'THUNDER');
  assert.ok(Math.abs(big.from - 5.4) < 1e-9, 'it slams in when it is sung');
  const slam = labelAt(big, big.from + 0.01, p.options, 30, false)!;
  assert.ok(slam.scale > 1.1, 'it starts big and settles');
  assert.equal(labelAt(big, big.landed + 0.01, p.options, 30, false)!.scale, 1);
});

test('label-strips: with no word times the words wipe on left to right over the first part of the line', () => {
  const p = planOf([line('a', 2, 6, 'one two three four five six', false)], { big: 'off' });
  const ats = p.units[0].labels.flatMap(l => l.words.map(w => w.at));
  for (let i = 1; i < ats.length; i++) assert.ok(ats[i] > ats[i - 1]);
  assert.ok(ats.at(-1)! < 2 + 0.6 * 4, 'all on in the first part of the line');
  assert.equal(boxesAt(p, 4.5).length, 6);
});

test('label-strips: a line stands whole long enough to read; hold lengthens it; only the next line cuts it short', () => {
  const words = 'one two three four five six seven eight';
  const u = planOf([line('a', 1, 1.6, words)]).units[0];
  const fullAt = Math.max(...u.labels.map(l => Math.max(l.landed, ...l.words.map(w => w.at + w.wipe))));
  const exitFrom = Math.min(...u.labels.map(l => l.exitFrom));
  assert.ok(exitFrom - fullAt >= 0.3 + 0.12 * 8 - 1e-9, `stands ${(exitFrom - fullAt).toFixed(2)} s`);
  const stand = (hold: number) => Math.min(...planOf([line('a', 1, 1.2, 'short line')], { hold }).units[0].labels.map(l => l.exitFrom));
  assert.ok(stand(0) - 1.2 >= 0.99 - 0.3, 'a short line stands about a second');
  assert.ok(stand(1) > stand(0) + 0.9);
});

test('label-strips: the next layer slides over the old one and tears it away in the same pass', () => {
  for (const align of ['stagger', 'left'] as const) {
    const p = planOf([line('a', 1, 2.2, 'the first line stands here', true), line('b', 2.8, 4.5, 'and the second comes', true)], { align });
    const [a, b] = p.units;
    const exitFrom = Math.min(...a.labels.map(l => l.exitFrom));
    const bLanded = b.labels.filter(l => !l.big).at(-1)!.landed;
    assert.ok(exitFrom > b.from && exitFrom < bLanded + 0.2, `${align}: the old layer starts to go while the new one comes`);
    assert.ok(a.to <= bLanded + 0.45, `${align}: and is gone soon after it lands`);
    // half way: the old one is partly torn from the side the new one comes from
    const t = (a.to + exitFrom) / 2;
    const live = liveAt(p, t);
    assert.equal(live.length, 2);
    const old = live[0].labels[0].state;
    assert.ok(old.tear > 0 && old.tear < 1);
    const dir = b.labels[0].dir;
    assert.equal(dir === 1 ? old.keep[0] > 0 : old.keep[1] < 1, true, 'torn from the side the new layer comes from');
  }
});

test('label-strips: on an ordinary song (lines about 0.9 s, back to back) every line stands whole before it is torn, and each word shows long enough', () => {
  const starts = [0, 0.9, 1.6, 2.15, 3.35, 4.1, 5.2, 6.1];
  const lines = starts.slice(0, -1).map((g, i) => line(`v${i}`, 10 + g, 10 + starts[i + 1], 'a lure for the hollows', true));
  const p = planOf(lines);
  for (const u of p.units.slice(0, -1)) {
    const fullAt = Math.max(...u.labels.map(l => Math.max(l.landed, ...l.words.map(w => w.at + w.wipe))));
    const exitFrom = Math.min(...u.labels.map(l => l.exitFrom));
    assert.ok(exitFrom - fullAt >= 0.15, `${u.id} stands whole ${(exitFrom - fullAt).toFixed(2)} s`);
    for (const l of u.labels) for (const w of l.words) assert.ok(l.exitFrom - w.at >= 0.3, `${u.id}: ${w.text} shows ${(l.exitFrom - w.at).toFixed(2)} s`);
    // the handover is plainly visible: several frames
    assert.ok(u.to - exitFrom >= 0.13, `${u.id}: the tear takes ${(u.to - exitFrom).toFixed(2)} s`);
  }
  // never more than two layers at once
  for (let t = 9; t < 18; t += 0.02) assert.ok(liveAt(p, t).length <= 2, `${liveAt(p, t).length} layers at ${t.toFixed(2)} s`);
});

test('label-strips: the strips jitter on a step while they hold, a pixel or two, and not at all with jitter 0', () => {
  const p = planOf([line('a', 1, 4, 'hold it still now')]);
  const row = p.units[0].labels[0];
  const at = (t: number) => labelAt(row, t, p.options, 30, false)!;
  const t0 = 2.0;
  const steps = [0, 1, 2, 3, 4, 5].map(f => at(t0 + f / 30));
  assert.deepEqual([steps[0].dx, steps[0].dy], [steps[1].dx, steps[1].dy], 'the same jitter within a step');
  const moves = new Set(steps.map(s => `${s.dx.toFixed(3)},${s.dy.toFixed(3)}`));
  assert.ok(moves.size >= 2, 'a new jitter on the next step');
  for (const s of steps) assert.ok(Math.abs(s.dx) <= 1.5 && Math.abs(s.dy) <= 1.5);
  const still = planOf([line('a', 1, 4, 'hold it still now')], { jitter: 0 });
  const r2 = still.units[0].labels[0];
  assert.equal(labelAt(r2, 2, still.options, 30, false)!.dx, 0);
});

test('label-strips: flip swaps lines in place with a squash, rows cut out and outlined by turns', () => {
  const p = planOf([line('a', 1, 2.5, 'what it is'), line('b', 3, 4.5, 'what it is')], { flip: true, big: 'off', align: 'center', tilt: 0 });
  const [a, b] = p.units;
  assert.notEqual(a.labels[0].look, b.labels[0].look, 'the next line takes the other look');
  const b0 = b.labels[0];
  const half = labelAt(b0, b0.from + 0.75 * (b0.landed - b0.from), p.options, 30, true)!;
  assert.ok(half.sy > 0 && half.sy < 1 && half.dx === 0, 'it opens in place');
  assert.equal(labelAt(b0, b0.from + 0.1 * (b0.landed - b0.from), p.options, 30, true), null, 'shut in the first half');
  // its words are all there as it opens: no strip stands empty
  assert.ok(half.reveal.every(r => r === 1));
});

test('label-strips: a strip unrolls with its words, never a long stretch of it empty', () => {
  const p = planOf([line('a', 2, 5, 'one two three four five six seven', true)], { big: 'off' });
  for (const lab of p.units[0].labels) {
    for (let t = lab.from; t < lab.exitFrom; t += 1 / 30) {
      const s = labelAt(lab, t, p.options, 30, false);
      if (!s) continue;
      const end = Math.max(0, ...lab.words.map((w, i) => (s.reveal[i] > 0 ? lab.padX + w.x + w.w * s.reveal[i] : 0)));
      assert.ok(s.keep[1] * lab.W - end <= 2 * lab.padX + 0.3 * lab.size + 1e-6 || s.reveal.every(r => r === 1), `an empty stretch of strip at ${t.toFixed(2)} s`);
    }
    // a strip arrives just before its own first word
    assert.ok(Math.min(...lab.words.map(w => w.at)) - lab.landed < 0.05);
  }
});

test('label-strips: in a small region a long line takes more, smaller strips, inside and not piled', () => {
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const words = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  const p = planOf([line('a', 1, 9, words, true)], {}, small);
  const rows = p.units[0].labels.filter(l => !l.big);
  assert.ok(rows.length >= 3, `${rows.length} strips`);
  assert.ok(rows[0].size < DEFAULTS.size / 2);
  const boxes = boxesAt(p, 8.9);
  assert.equal(boxes.length, 20);
  for (const b of boxes) assert.ok(b.x >= 810 && b.y >= 440 && b.x + b.w <= 1110 && b.y + b.h <= 640, `${b.text} outside`);
});

test('label-strips: the strip colour is the option, else the accent, else its own red; wrong values plan the default look', () => {
  assert.equal(stripColourOf({ colour: '' }, {}), DEFAULT_STRIP);
  assert.equal(stripColourOf({ colour: '' }, { accent: '#00ff87' }), '#00ff87');
  assert.equal(stripColourOf({ colour: '#123456' }, { accent: '#00ff87' }), '#123456');
  assert.notEqual(DEFAULT_STRIP.toLowerCase(), '#ffffff');
  const given = { strip: 'paper', edge: 'zigzag', big: 'huge', align: 'middle', tilt: 'lots', jitter: -4, speed: 99, size: 'big' };
  const o = resolve(given);
  assert.deepEqual([o.strip, o.edge, o.big, o.align, o.tilt, o.jitter, o.speed, o.size], ['knockout', 'torn', 'knockout', 'stagger', DEFAULTS.tilt, 0, 3, DEFAULTS.size]);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('label-strips: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 5, 'we run the harbour tonight', true, { htmlText: 'we run the <b>harbour</b> tonight' }), line('b', 5.5, 8, 'and again here', true)];
  const key = (o: unknown) => {
    const p = planOf(lines, o);
    return JSON.stringify([p.options.flip, p.units.map(u => u.labels.map(l => [l.look, l.edge, l.size, l.angle, l.cx, l.cy, l.W]))]);
  };
  const base = key({});
  const seen = new Set<string>();
  for (const v of VARIANTS) {
    const k = key(v);
    assert.notEqual(k, base, `${JSON.stringify(v)} plans like the default`);
    seen.add(k);
  }
  assert.equal(seen.size, VARIANTS.length);
});

test('label-strips: a frame is the same whatever was drawn before it', () => {
  const p = planOf([line('a', 1, 3, 'same every time', true), line('b', 3.4, 5, 'and the next', true)]);
  const ts = Array.from({ length: 60 }, (_, i) => 0.8 + i * 0.07);
  const forwards = ts.map(t => JSON.stringify(boxesAt(p, t)));
  const backwards = [...ts].reverse().map(t => JSON.stringify(boxesAt(p, t))).reverse();
  assert.deepEqual(backwards, forwards);
});
