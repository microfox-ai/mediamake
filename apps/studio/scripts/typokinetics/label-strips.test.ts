// label-strips's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/label-strips/options.ts';
import { boxesAt, keyWordOf, labelAt, liveAt, plan, resolve, slamScale, stripColourOf, DEFAULT_STRIP, type Label, type StylePlan } from '../../src/typokinetics/label-strips/plan.ts';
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
  { strip: 'rules', edge: 'tape', big: 'plain', size: 60 },
];

conform('label-strips', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const FPS = 30;
/** A line, its words timed evenly over `share` of its time (or not timed at all). */
const line = (id: string, start: number, end: number, text: string, timed = false, metadata?: Record<string, unknown>, share = 1): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = ((end - start) * share) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
const stateOf = (p: StylePlan, lab: Label, t: number) => {
  const u = p.units.find(x => x.labels.includes(lab))!;
  return labelAt(lab, t, p.options, p.fps, u.flip, u.sweep);
};
/** When a unit is whole (its last word on) and when its tear begins. */
const wholeOf = (p: StylePlan, i: number) => {
  const u = p.units[i];
  const fullAt = Math.max(...u.labels.map(l => Math.max(l.landed, ...l.words.map(w => w.at + w.wipe))));
  return { fullAt, exitFrom: u.labels[0].exitFrom, stands: u.labels[0].exitFrom - fullAt };
};
const steps = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);

test('label-strips: the layer reads in the line\'s own order top to bottom, the big word in its place', () => {
  const order = (text: string, hero: string) => {
    const p = planOf([line('a', 2, 6, text, true, { htmlText: text.replace(hero, `<b>${hero}</b>`) })]);
    const boxes = boxesAt(p, 5.9);
    // top to bottom by row, then left to right
    const rows = [...boxes].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
    const lines: { y: number; texts: { x: number; t: string }[] }[] = [];
    for (const b of rows) {
      const c = b.y + b.h / 2;
      const row = lines.find(r => Math.abs(r.y - c) < 0.4 * b.h);
      if (row) row.texts.push({ x: b.x, t: b.text });
      else lines.push({ y: c, texts: [{ x: b.x, t: b.text }] });
    }
    return lines.flatMap(r => r.texts.sort((a, b) => a.x - b.x).map(x => x.t)).join(' ');
  };
  assert.equal(order('quincy in white', 'quincy'), 'QUINCY IN WHITE');
  assert.equal(order('let me get the mood tonight', 'mood'), 'LET ME GET THE MOOD TONIGHT');
  assert.equal(order('i threw down the bait', 'bait'), 'I THREW DOWN THE BAIT');
  const p = planOf([line('a', 2, 6, 'quincy in white', true, { htmlText: '<b>quincy</b> in white' })]);
  const [big, strip] = [p.units[0].labels.find(l => l.big)!, p.units[0].labels.find(l => !l.big)!];
  assert.ok(big.cy < strip.cy, 'a first key word is the top row');
  assert.ok(big.size > 1.5 * strip.size, 'the big word is much bigger');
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

test('label-strips: a short line\'s strips take most of the region\'s width; a long one still fits', () => {
  const p = planOf([line('a', 2, 5, 'in the middle of the rain', true)]);
  const strips = p.units[0].labels.filter(l => !l.big);
  assert.ok(Math.max(...strips.map(l => l.W)) > 0.55 * REGION.width, `widest strip ${Math.max(...strips.map(l => l.W)).toFixed(0)} px`);
  assert.ok(strips.length <= 2);
});

test('label-strips: a strip comes on with its first word and slides in as it writes; a word is whole by the time it is sung', () => {
  const l = line('a', 3, 6, 'we run before the thunder', true);
  const p = planOf([l]);
  const row = p.units[0].labels.find(x => !x.big)!;
  assert.equal(stateOf(p, row, row.from - 0.01), null, 'no strip before its first word');
  const mid = stateOf(p, row, row.from + 1 / FPS)!;
  assert.ok(Math.abs(mid.dx) > 10 && mid.reveal[0] > 0, 'it slides the last bit of its way in as its first word writes on');
  for (const w of l.words) {
    if (w.text === 'thunder') continue;
    const box = boxesAt(p, w.start).find(b => b.text === w.text.toUpperCase());
    assert.ok(box, `${w.text} shows as it is sung`);
    const lab = p.units[0].labels.find(x => x.words.some(y => y.text === w.text.toUpperCase()))!;
    const word = lab.words.find(y => y.text === w.text.toUpperCase())!;
    assert.equal(stateOf(p, lab, w.start)!.reveal[lab.words.indexOf(word)], 1, `${w.text} is whole at its sung time`);
    assert.ok(w.start - word.at <= 0.11 && w.start - word.at >= 2 / FPS - 1e-9, 'a wipe of a few frames ending as it is sung');
  }
});

test('label-strips: with no word times the whole line is on within its first 35 % or 0.4 s', () => {
  for (const [start, end] of [[2, 3], [2, 6]]) {
    const p = planOf([line('a', start, end, 'one two three four five six', false)], { big: 'off' });
    const { fullAt } = wholeOf(p, 0);
    assert.ok(fullAt <= start + Math.min(0.35 * (end - start), 0.4) + 1e-9, `whole at ${(fullAt - start).toFixed(2)} s in`);
    assert.equal(boxesAt(p, fullAt + 0.01).length, 6);
  }
});

test('label-strips: the big word slams at its sung time, from big down with an overshoot, moving on several frames in a row', () => {
  const p = planOf([line('a', 3, 6, 'we run before the thunder', true)]);
  const big = p.units[0].labels.find(x => x.big)!;
  const sung = 3 + (4 * 3) / 5;
  assert.ok(Math.abs(big.from - sung) < 1e-9, 'it arrives when it is sung');
  assert.ok(big.slamFrom >= 1.3, `it starts at ${big.slamFrom.toFixed(2)}×`);
  const scales = [0, 1, 2, 3, 4, 5].map(f => stateOf(p, big, big.from + f / FPS + 1e-6)!.scale);
  let moving = 0;
  for (let i = 1; i < scales.length; i++) if (Math.abs(scales[i] - scales[i - 1]) > 0.01) moving++;
  assert.ok(moving >= 3, `scales ${scales.map(x => x.toFixed(3)).join(' ')}`);
  assert.ok(Math.min(...[0.7, 0.8, 0.9].map(q => slamScale(1.6, q))) < 1, 'it overshoots below its size');
  assert.equal(stateOf(p, big, big.landed + 0.01)!.scale, 1);
  // and with no word times, at its place in the spread
  const q = planOf([line('a', 3, 6, 'we run before the thunder', false)]);
  const qb = q.units[0].labels.find(x => x.big)!;
  assert.ok(Math.abs(qb.from - (3 + 4 * ((0.4 - 0.08) / 4))) < 1e-9);
});

test('label-strips: one layer at a time: two lines\' words share the screen only for the tear, and nothing of a line is left after it', () => {
  for (const gap of [0.55, 0.9, 1.2]) {
    const lines = Array.from({ length: 6 }, (_, i) => line(`v${i}`, 10 + i * gap, 10 + (i + 1) * gap, 'a lure for the hollows', true));
    const p = planOf(lines);
    let both = 0;
    let longest = 0;
    for (const t of steps(9, 20)) {
      const ids = new Set(liveAt(p, t).filter(u => boxesAt({ ...p, units: [u.unit] }, t).length).map(u => u.unit.id));
      both = ids.size > 1 ? both + 1 / FPS : 0;
      longest = Math.max(longest, both);
      assert.ok(liveAt(p, t).length <= 2, `${liveAt(p, t).length} layers at ${t.toFixed(2)} s`);
    }
    assert.ok(longest <= 0.15 + 1e-6, `${gap}: two lines' words together for ${longest.toFixed(2)} s`);
    for (const u of p.units) {
      const end = u.labels[0].exitTo;
      for (const t of steps(end, 21)) for (const lab of u.labels) assert.equal(stateOf(p, lab, t), null, `${u.id} has a piece left at ${t.toFixed(2)} s`);
    }
  }
});

test('label-strips: the tear crosses the layer from the side the new one comes from, and fades what is left', () => {
  const p = planOf([line('a', 1, 2.2, 'the first line stands here', true), line('b', 2.8, 4.5, 'and the second comes', true)]);
  const [a, b] = p.units;
  const ex = a.labels[0];
  assert.ok(Math.abs(ex.exitFrom - Math.min(...b.labels.flatMap(l => l.words.map(w => w.at)))) < 1e-9, 'it goes as the next first word comes on');
  assert.ok(ex.exitTo - ex.exitFrom <= 0.15);
  const mid = (ex.exitFrom + ex.exitTo) / 2;
  const states = a.labels.map(l => stateOf(p, l, mid)).filter(Boolean);
  const dir = b.labels[0].dir;
  for (const s of states) assert.equal(dir === 1 ? s!.keep[0] >= 0 : s!.keep[1] <= 1, true);
  const late = a.labels.map(l => stateOf(p, l, ex.exitFrom + 0.85 * (ex.exitTo - ex.exitFrom))).filter(Boolean);
  for (const s of late) assert.ok(s!.opacity < 0.5, 'what is left of it fades');
});

test('label-strips: from its last word a line stands whole until the next line\'s first word (at 0.55, 0.9 and 1.2 s apart)', () => {
  // words sung over the first 40 % of each line, as most sung lines leave room at their end
  for (const gap of [0.55, 0.9, 1.2]) {
    const words = 'a lure for the hollows';
    const lines = Array.from({ length: 4 }, (_, i) => line(`v${i}`, 10 + i * gap, 10 + (i + 1) * gap, words, true, undefined, 0.4));
    const p = planOf(lines);
    for (let i = 0; i < 3; i++) {
      const { fullAt, exitFrom, stands } = wholeOf(p, i);
      const lastSung = Math.max(...lines[i].words.map(w => w.start));
      const nextOn = Math.min(...p.units[i + 1].labels.flatMap(l => l.words.map(w => w.at)));
      assert.ok(fullAt <= lastSung + 0.2, 'whole once its last word is sung (and the big word has landed)');
      assert.ok(Math.abs(exitFrom - nextOn) < 1e-9, 'it stands until the next line comes on, not a frame less');
      // the room the next line leaves, less the big word's slam, is all spent standing (0.3 s + 0.12 s a word asks 0.9 s
      // for five words: more than these spacings leave once the words are sung)
      assert.ok(stands >= nextOn - lastSung - 0.2 && stands > 0.1, `${gap}: stands ${stands.toFixed(2)} s`);
    }
  }
});

test('label-strips: alone, a line stands long enough to read; hold lengthens it', () => {
  const u = planOf([line('a', 1, 1.6, 'one two three four five six seven eight')]);
  assert.ok(wholeOf(u, 0).stands >= 0.3 + 0.12 * 8 - 1e-9);
  const stand = (hold: number) => wholeOf(planOf([line('a', 1, 1.2, 'short line')], { hold }), 0).stands;
  assert.ok(stand(0) >= 0.99);
  assert.ok(stand(1) > stand(0) + 0.9);
});

test('label-strips: the strips jitter on a step while they hold, a pixel or two, and not at all with jitter 0', () => {
  const p = planOf([line('a', 1, 4, 'hold it still now')]);
  const row = p.units[0].labels.find(l => !l.big)!;
  const st = [0, 1, 2, 3, 4, 5].map(f => stateOf(p, row, 2 + f / 30)!);
  assert.deepEqual([st[0].dx, st[0].dy], [st[1].dx, st[1].dy], 'the same jitter within a step');
  assert.ok(new Set(st.map(s => `${s.dx.toFixed(3)},${s.dy.toFixed(3)}`)).size >= 2, 'a new jitter on the next step');
  for (const s of st) assert.ok(Math.abs(s.dx) <= 1.5 && Math.abs(s.dy) <= 1.5);
  const still = planOf([line('a', 1, 4, 'hold it still now')], { jitter: 0 });
  assert.equal(stateOf(still, still.units[0].labels.find(l => !l.big)!, 2)!.dx, 0);
});

test('label-strips: flip swaps lines in place with a squash, words all there as it opens, rows cut out and outlined by turns', () => {
  const p = planOf([line('a', 1, 2.5, 'what it is'), line('b', 3, 4.5, 'what it is')], { flip: true, big: 'off', align: 'center', tilt: 0 });
  const [a, b] = p.units;
  assert.notEqual(a.labels[0].look, b.labels[0].look, 'the next line takes the other look');
  const b0 = b.labels[0];
  const half = stateOf(p, b0, b0.from + 0.75 * (b0.landed - b0.from))!;
  assert.ok(half.sy > 0 && half.sy < 1 && half.dx === 0, 'it opens in place');
  assert.ok(half.reveal.every(r => r === 1), 'its words are there as it opens');
  assert.equal(stateOf(p, b0, b0.from + 0.1 * (b0.landed - b0.from)), null, 'shut in the first half');
  // the old one is shut before the new one opens: never both
  for (const t of steps(2, 5)) assert.ok(new Set(boxesAt(p, t).map(() => 1)).size <= 1 && liveAt(p, t).length <= 1, `both lines at ${t.toFixed(2)} s`);
});

test('label-strips: a strip unrolls with its words, never a long stretch of it empty', () => {
  const p = planOf([line('a', 2, 5, 'one two three four five six seven', true)], { big: 'off' });
  for (const lab of p.units[0].labels) {
    for (const t of steps(lab.from, lab.exitFrom)) {
      const s = stateOf(p, lab, t);
      if (!s) continue;
      const end = Math.max(0, ...lab.words.map((w, i) => (s.reveal[i] > 0 ? lab.padX + w.x + w.w * s.reveal[i] : 0)));
      assert.ok(s.keep[1] * lab.W - end <= 2 * lab.padX + 0.3 * lab.size + 1e-6 || s.reveal.every(r => r === 1), `an empty stretch of strip at ${t.toFixed(2)} s`);
    }
    assert.ok(Math.abs(Math.min(...lab.words.map(w => w.at)) - lab.from) < 1e-9, 'a strip comes on as its first word starts');
  }
});

test('label-strips: in a small region a long line takes more, smaller strips, inside and not piled', () => {
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const words = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  const p = planOf([line('a', 1, 9, words, true)], {}, small);
  const rows = p.units[0].labels.filter(l => !l.big);
  assert.ok(rows.length >= 3, `${rows.length} strips`);
  const boxes = boxesAt(p, 8.9);
  assert.equal(boxes.length, 20);
  for (const b of boxes) assert.ok(b.x >= 810 && b.y >= 440 && b.x + b.w <= 1110 && b.y + b.h <= 640, `${b.text} outside`);
});

test('label-strips: the strip colour is the option, else the accent, else its own red; wrong values plan the default look', () => {
  assert.equal(stripColourOf({ colour: '' }, {}), DEFAULT_STRIP);
  assert.equal(stripColourOf({ colour: '' }, { accent: '#00ff87' }), '#00ff87');
  assert.equal(stripColourOf({ colour: '#123456' }, { accent: '#00ff87' }), '#123456');
  assert.notEqual(DEFAULT_STRIP.toLowerCase(), '#ffffff');
  assert.ok(planOf([line('a', 1, 4, 'every strip one colour now please')]).units[0].labels.every(l => l.tone === 'strip'), 'every strip in the strip colour by default');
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
