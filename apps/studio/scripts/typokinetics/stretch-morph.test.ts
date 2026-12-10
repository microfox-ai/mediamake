// stretch-morph's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/stretch-morph/options.ts';
import { APART, bandsAt, boxesAt, EARLY, liveAt, MAX_LETTER, pictureOf, plan, poseAt, resolve, SMALL, timingOf, type StylePlan, type Unit } from '../../src/typokinetics/stretch-morph/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The looks besides the default (the default is a5b7b648bdad): every one is a row of the member → setting table in
// the report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 94939ffcd7eb: the word breaks into thin upright slices that smear sideways and snap back sharp, one colour
  { slices: 28, echoes: 2, swap: 'off', font: 'Bebas Neue', tall: 1.6, morph: { in: 0.35, out: 0.25, stretch: 0.45 } },
  // the stretch axis turned: the letters stretch into tall columns between words
  { axis: 'vertical' },
  // the colours swap through the picture: every other word is dark ink on the picture flipped light
  { swap: 'picture' },
];

// the look crops giant stretched letters at the region's edge on purpose; at rest every word is inside (tested below)
conform('stretch-morph', { plan, boxesAt, optionsOf, DEFAULTS }, { bleeds: true, variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const REGIONS: Region[] = [{ x: 0, y: 0, width: 1920, height: 1080 }, REGION, { x: 810, y: 440, width: 300, height: 200 }];
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 120 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = true): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  const words = timed ? texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [];
  return { id, start, end, text, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = MANIFEST, region: Region = REGION): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const textOf = (u: Unit) => u.rows.map(r => r.text).join(' ');
const LOOKS: [string, Record<string, unknown>][] = [['the default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];

/**
 * What is drawn, measured from the poses: for each unit, how long it is whole (at rest: no stretch, no blur, full
 * strength) from the end of its entrance to the start of its exit or its cut, and how long its entrance takes.
 */
const drawn = (p: StylePlan) =>
  p.units.map(u => {
    const step = 1 / 600;
    let first = -1;
    let last = -1;
    for (let t = u.from; t < u.to; t += step) {
      const pose = poseAt(u, p.options, t)!;
      const whole = pose.m === 0 && pose.sx === 1 && pose.sy === 1 && pose.blur === 0 && pose.alpha >= 0.9;
      if (whole) {
        if (first < 0) first = t;
        last = t + step;
      } else if (first >= 0) break;
    }
    return { u, whole: first < 0 ? 0 : last - first, entrance: first < 0 ? u.to - u.from : first - u.from, time: u.to - u.from };
  });

const fastVerse = () => [
  line('v1', 1, 4.6, 'walking down the street at night under glass and chrome'),
  line('v2', 4.7, 7.8, 'every window holds a spark and the city sings alone'),
];
const backToBack = () => {
  const words = Array.from({ length: 16 }, (_, i) => `w${i}`).join(' ');
  return [line('a', 1, 1 + 16 * 0.12, words), line('b', 1 + 16 * 0.12 + 0.03, 6, 'and then the next line starts at once')];
};
const chant = () => Array.from({ length: 16 }, (_, i) => line(`c${i}`, 2 + i * 0.5, 2 + i * 0.5 + 0.45, i % 2 ? 'go now' : 'hey you'));

for (const [label, options] of LOOKS) {
  for (const [name, lines] of [['a fast verse (0.2 to 0.4 s a word)', fastVerse()], ['a back-to-back line at 0.12 s a word', backToBack()], ['a chant of two-word lines 0.5 s apart', chant()]] as const) {
    test(`stretch-morph (${label}): on ${name} every unit is drawn whole for 0.25 s, its entrance at most a third of it`, () => {
      const p = planOf(lines as LyricLine[], options);
      assert.ok(p.units.length > 0);
      for (const { u, whole, entrance, time } of drawn(p)) {
        assert.ok(whole >= 0.25 - 2 / 600, `"${textOf(u)}" is whole for ${whole.toFixed(3)} s`);
        assert.ok(entrance <= Math.max(time / 3, 2 / FPS) + 2 / 600, `"${textOf(u)}" takes ${entrance.toFixed(3)} s of ${time.toFixed(3)} s to come in`);
      }
      // every word is drawn, in order
      const all = p.units.map(textOf).join(' ');
      assert.equal(all, (lines as LyricLine[]).map(l => l.text.toUpperCase()).join(' '));
    });
  }
}

test('stretch-morph: one word fills the region at a time, held until the handover, all in the same spot', () => {
  const p = planOf([line('a', 2, 8, 'one two three four')]);
  assert.deepEqual(p.units.map(textOf), ['ONE', 'TWO', 'THREE', 'FOUR']);
  for (let t = 2; t < 8; t += 0.02) assert.equal(liveAt(p, t).length, 1, `not one word at ${t.toFixed(2)} s`);
  const mids = p.units.map(u => u.block.x + u.block.w / 2);
  for (const m of mids) assert.ok(Math.abs(m - mids[0]) < 1);
  // a word fills the region's width (less its edge) or its height
  for (const u of p.units) assert.ok(u.block.w >= 0.85 * (REGION.width * 0.92) || u.block.h >= 0.85 * REGION.height, `"${textOf(u)}" is ${u.block.w.toFixed(0)} × ${u.block.h.toFixed(0)}`);
  assert.equal(boxesAt(p, 1.99).length, 0);
});

test('stretch-morph: the handover: the word flattens into a band, the next arrives blown up into bands and unstretches into place', () => {
  const p = planOf([line('a', 2, 6, 'one two')]);
  const [a, b] = p.units;
  assert.equal(a.to, b.from);
  assert.ok(b.reachIn === 1 && a.reachOut === 1, 'the handover is not full');
  // the old word stretches away in the frames just before the next arrives: its letters stretch and bands take over
  const going = poseAt(a, p.options, a.to - 1 / FPS)!;
  assert.equal(going.phase, 'out');
  assert.ok(going.sx > 1.05 && going.sx <= MAX_LETTER && going.bands > 0.3, `it leaves as ${going.sx.toFixed(2)} × ${going.sy.toFixed(2)}, bands ${going.bands.toFixed(2)}`);
  // the new one arrives as bands spanning the region, its letters faint, and they shrink onto the word frame by frame
  const first = poseAt(b, p.options, b.from)!;
  assert.ok(first.bands > 0.95 && first.span > 0.95 && first.letters < 0.3, JSON.stringify(first));
  const span = Array.from({ length: 8 }, (_, i) => poseAt(b, p.options, b.from + i / FPS)?.span ?? 0);
  for (let i = 1; i < span.length; i++) assert.ok(span[i] <= span[i - 1], `frame ${i} reaches further than frame ${i - 1}`);
  const moving = Array.from({ length: 12 }, (_, i) => a.exitFrom - 2 / FPS + i / FPS).filter(t => liveAt(p, t).some(x => x.pose.m > 0.02)).length;
  assert.ok(moving >= 7, `only ${moving} of 12 frames at the handover move`);
  // the stretch axis turns the bands upright
  const v = planOf([line('a', 2, 6, 'one two three four')], { axis: 'vertical' });
  const vb = bandsAt(v, v.units[0], v.units[0].from);
  assert.ok(vb.length >= 3 && vb.every(x => x.h > x.w * 4), 'the vertical axis gives no upright bars');
});

test('stretch-morph: no frame shows giant letters: they stretch at most 2.5 times, and the bands carry the rest across the region', () => {
  for (const [label, options] of LOOKS) {
    const p = planOf(demoLike(), options);
    for (let t = 15; t < 29; t += 1 / 60)
      for (const { unit, pose } of liveAt(p, t)) {
        assert.ok(Math.max(pose.sx, pose.sy) <= MAX_LETTER + 1e-9, `${label}: letters ${pose.sx.toFixed(2)} × ${pose.sy.toFixed(2)} at ${t.toFixed(2)} s`);
        if (pose.letters < 0.5) assert.ok(pose.bands > 0.8, `${label}: faint letters with no bands at ${t.toFixed(2)} s`);
        void unit;
      }
    // at the peak of a full morph the bands span the region along the axis
    const u = p.units.find(x => x.reachIn === 1 && x.enter > 0)!;
    const peak = bandsAt(p, u, u.from);
    const r = p.region;
    if (p.options.axis === 'horizontal') assert.ok(peak.some(b => b.x <= r.x && b.x + b.w >= r.x + r.width), `${label}: no band spans the region`);
    else assert.ok(peak.some(b => b.y <= r.y && b.y + b.h >= r.y + r.height), `${label}: no bar spans the region`);
    // mid-morph the bands are shorter than at the peak: shrinking onto the word
    const mid = bandsAt(p, u, u.from + u.enter * 0.45);
    const longest = (bs: typeof peak) => Math.max(...bs.map(b => (p.options.axis === 'horizontal' ? b.w : b.h)));
    if (mid.length) assert.ok(longest(mid) < longest(peak), `${label}: ${longest(mid).toFixed(0)} mid, ${longest(peak).toFixed(0)} at the peak`);
    // none while whole, none on a short handover
    assert.deepEqual(bandsAt(p, u, u.from + u.enter + 0.01), []);
    const small = p.units.find(x => x.reachIn === SMALL);
    if (small) assert.deepEqual(bandsAt(p, small, small.from), []);
  }
  const none = planOf([line('a', 2, 6, 'one two three four')], { echoes: 0 });
  const some = planOf([line('a', 2, 6, 'one two three four')]);
  assert.ok(bandsAt(some, some.units[0], some.units[0].from).length > bandsAt(none, none.units[0], none.units[0].from).length, 'the stripes do not follow echoes');
});

test('stretch-morph: whole means at rest: no stretch, no blur and full strength from the end of the entrance to the exit', () => {
  const p = planOf([line('a', 2, 5, 'steady words')]);
  for (const u of p.units)
    for (let t = u.from + u.enter + 1e-4; t < u.exitFrom; t += 0.01) assert.deepEqual(poseAt(u, p.options, t), { sx: 1, sy: 1, blur: 0, slice: 0, alpha: 1, phase: 'hold', m: 0, letters: 1, bands: 0, span: 0, thick: 0 });
});

test('stretch-morph: a slow word keeps its reading time whole, and a longer morph is really longer', () => {
  const p = planOf([line('a', 1, 5, 'one two three four')]);
  for (const { u, whole } of drawn(p)) assert.ok(whole >= 0.3 + 0.12 * u.words - 0.01, `"${textOf(u)}" whole ${whole.toFixed(2)} s`);
  // a shorter morph than the default is really shorter (the default is already as long as a unit may take to be whole)
  const fast = planOf([line('a', 1, 5, 'one two')], { morph: { in: 0.15, out: 0.1 } });
  const slow = planOf([line('a', 1, 5, 'one two')]);
  assert.ok(slow.units[1].enter > fast.units[1].enter && slow.units[0].to - slow.units[0].exitFrom > fast.units[0].to - fast.units[0].exitFrom);
});

test('stretch-morph: on a fast line the exit gives way first, then the entrance; a full leaving keeps 2 frames when it can', () => {
  const o = resolve({});
  const full = { in: true, out: true };
  // room for the entrance and the floor, little for the exit
  const a = timingOf(0.5, 1, full, o, FPS, 0.25);
  assert.ok(a.enter >= 0.14 && a.exit >= 2 / FPS - 1e-9 && a.whole >= 0.25 - 1e-9, JSON.stringify(a));
  // tighter: the exit shrinks before the entrance does
  const b = timingOf(0.44, 1, full, o, FPS, 0.25);
  assert.ok(b.exit < 2 / FPS && b.enter >= 0.13 && b.whole >= 0.25 - 1e-9, JSON.stringify(b));
  // tighter still: no exit, the entrance down to the floor's leftover, never under 2 frames
  const c = timingOf(0.3, 1, full, o, FPS, 0.25);
  assert.equal(c.exit, 0);
  assert.ok(c.enter <= 0.1 + 1e-9 && c.enter >= 2 / FPS - 1e-9 && c.whole >= 0.2, JSON.stringify(c));
  // a short handover has no exit and a short squash in
  const d = timingOf(1, 1, { in: false, out: false }, o, FPS, 0.25);
  assert.equal(d.exit, 0);
  assert.ok(d.enter <= o.morph.in * 0.4 + 1e-9);
});

test('stretch-morph: a line with no usable end or start does not break the plan', () => {
  const bad = { id: 'n', start: 2, end: Number.NaN, text: 'no end here', words: [] } as unknown as LyricLine;
  const worse = { id: 'm', start: Number.NaN, end: 3, text: 'no start', words: [] } as unknown as LyricLine;
  const p = planOf([bad, worse, line('z', 6, 7, 'fine')]);
  for (const u of p.units) for (const k of ['from', 'enter', 'exitFrom', 'to'] as const) assert.ok(Number.isFinite(u[k]), `${u.id} ${k} is ${u[k]}`);
  assert.ok(p.units.some(u => textOf(u).includes('END')) && p.units.some(u => textOf(u) === 'FINE'));
});

test('stretch-morph: a unit with no next one soon holds for its reading time, then stretches away; a 20 s gap is empty', () => {
  const p = planOf([line('a', 2, 2.5, 'solo'), line('b', 25, 26, 'after')]);
  const u = p.units[0];
  assert.ok(u.exitFrom - u.from - u.enter >= 0.9 - 1e-9, `holds ${(u.exitFrom - u.from - u.enter).toFixed(2)} s`);
  assert.ok(u.to - u.exitFrom >= DEFAULTS.morph.out - 1e-9);
  for (let t = u.to; t < 25; t += 0.05) assert.deepEqual(liveAt(p, t), [], `something sits on screen at ${t.toFixed(2)} s`);
  const longer = planOf([line('a', 2, 2.5, 'solo')], { hold: 2 }).units[0];
  assert.ok(longer.exitFrom > u.exitFrom + 0.9, 'a longer hold really holds longer');
});

const demoVerse = () =>
  [
    ['CROSS ON A CHAIN, FIRST', 16.1, 17.0],
    ['in the middle of rain', 17.4, 18.3],
    ['first day I met him', 19.4, 20.3],
    ['I threw down the bait', 20.8, 21.7],
  ].map(([text, a, b], i) => line(`d${i}`, a as number, b as number, text as string));

test('stretch-morph: on a demo-like verse (5 words in 0.9 s) a line is 2 or 3 units, never the whole line', () => {
  for (const [label, options] of LOOKS) {
    const p = planOf(demoVerse(), options);
    for (const id of ['d0', 'd1', 'd2', 'd3']) {
      const mine = p.units.filter(u => u.lineId === id);
      assert.ok(mine.length >= 2 && mine.length <= 3, `${label}: ${id} is ${mine.length} units: ${mine.map(textOf).join(' | ')}`);
    }
  }
});

test('stretch-morph: a 5-word line 0.6 to 1.2 s long is never one whole unit when a split of 2 or 3 gives each 0.25 s whole', () => {
  for (let len = 0.6; len <= 1.2001; len += 0.04) {
    const p = planOf([line('a', 1, 1 + len, 'w0 w1 w2 w3 w4'), line('b', 1 + len, 4, 'the next line')]);
    const units = p.units.filter(u => u.lineId === 'a').length;
    const step = len / 5;
    const splits = [[2, 3], [3, 2], [1, 4], [4, 1], [1, 2, 2], [2, 1, 2], [2, 2, 1], [1, 1, 3], [1, 3, 1], [3, 1, 1]].filter(sp => sp.every(k => k * step - 2 / FPS >= 0.25 - 1e-9));
    if (splits.length) assert.ok(units >= 2, `${len.toFixed(2)} s: a whole-line unit though ${JSON.stringify(splits[0])} works`);
  }
});

test('stretch-morph: at rest every word is inside the region, never under the small-word floor, a joined unit stacked in rows', () => {
  for (const [label, options] of LOOKS)
    for (const region of REGIONS) {
      const p = planOf([...fastVerse(), ...backToBack().map(l => ({ ...l, start: l.start + 10, end: l.end + 10, words: l.words.map(w => ({ ...w, start: w.start + 10, end: w.end + 10 })) }))], options, MANIFEST, region);
      const floor = 0.045 * Math.min(region.width, region.height);
      for (const u of p.units) {
        const t = u.from + u.enter + 1e-4;
        if (t >= u.exitFrom) continue;
        for (const b of boxesAt(p, t)) {
          assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${label}: "${b.text}" at rest is outside ${JSON.stringify(region)}`);
          assert.ok(b.h >= floor - 1e-6, `${label}: "${b.text}" is ${b.h.toFixed(1)} px tall, under the floor ${floor.toFixed(1)}`);
        }
        // in a region taller than wide, a joined unit stacks into rows (in a wide one a row may fill it best)
        if (u.words >= 3 && region.height > region.width) assert.ok(u.rows.length >= 2, `${label}: "${textOf(u)}" is one row`);
      }
    }
});

test('stretch-morph: Telugu and Japanese words are whole words in the boxes, never cut inside a letter', () => {
  const p = planOf([line('te', 1, 4, 'మనసు 心 love'), line('te2', 4.5, 7, 'పాట కల', false)]);
  const texts = new Set(p.units.flatMap(u => u.rows.flatMap(r => r.text.split(' '))));
  for (const w of ['మనసు', '心', 'LOVE', 'పాట', 'కల']) assert.ok(texts.has(w), `"${w}" is not drawn whole`);
});

test('stretch-morph: a frame is the same whatever was drawn before it', () => {
  const p = planOf(fastVerse());
  const ts = Array.from({ length: 60 }, (_, i) => 1 + i * 0.05);
  const forwards = ts.map(t => JSON.stringify([boxesAt(p, t), liveAt(p, t).map(x => bandsAt(p, x.unit, t))]));
  const backwards = [...ts].reverse().map(t => JSON.stringify([boxesAt(p, t), liveAt(p, t).map(x => bandsAt(p, x.unit, t))])).reverse();
  assert.deepEqual(backwards, forwards);
});

/** The moments the colour changes on screen: a unit whose ink differs from the one before it. */
const inkChanges = (p: StylePlan) => p.units.flatMap((u, k) => (k > 0 && u.ink !== p.units[k - 1].ink ? [u.from] : []));
const atMost3ASecond = (changes: number[], what: string) => {
  for (let t = 0; t < 30; t += 0.05) assert.ok(changes.filter(c => c > t && c <= t + 1).length <= 3, `${what}: more than 3 colour changes from ${t.toFixed(2)} s`);
};

test('stretch-morph: the inks take turns on every word, never more than 3 changes a second', () => {
  const slow = planOf([line('a', 1, 7, 'one two three four five six')]);
  assert.deepEqual(slow.units.map(u => u.ink), [0, 1, 0, 1, 0, 1]);
  for (const [label, lines] of [['fast verse', fastVerse()], ['back to back', backToBack()], ['chant', chant()]] as const) {
    const p = planOf(lines as LyricLine[], { join: 0 });
    atMost3ASecond(inkChanges(p), label);
    atMost3ASecond(inkChanges(planOf(lines as LyricLine[])), `${label}, joined`);
  }
  // the cap really holds some swaps back on a fast line, and keeps the rest
  const fast = planOf([line('a', 1, 1 + 20 * 0.2, Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '))], { join: 0 });
  const changes = inkChanges(fast);
  assert.ok(changes.length > 0 && changes.length < fast.units.length - 1);
  assert.ok(planOf(fastVerse(), { swap: 'off' }).units.every(u => u.ink === 0));
});

test('stretch-morph: the picture swap flips the picture light under every other word, never more than 3 times a second', () => {
  const lines = [line('a', 1, 7, 'one two three four five six'), line('b', 12, 13, 'alone')];
  const p = planOf(lines, { swap: 'picture' });
  const want = pictureOf(lines, { swap: 'picture' }, MANIFEST);
  for (const u of p.units) assert.equal(want(u.from + u.enter + 0.01), u.ink === 1 ? 'light' : 'dark');
  assert.equal(want(10), 'dark');
  assert.ok(p.units.some(u => u.ink === 1));
  // on a fast chant, the flips of the picture (both ways, a gap counts) stay under the cap
  const c = chant();
  const pc = pictureOf(c, { swap: 'picture', join: 0 }, MANIFEST);
  const flips: number[] = [];
  let last = pc(0);
  for (let t = 0; t < 12; t += 1 / 120) {
    const now = pc(t);
    if (now !== last) flips.push(t);
    last = now;
  }
  atMost3ASecond(flips, 'picture flips');
  // the other swaps want a dark picture under their light ink
  assert.equal(pictureOf(lines, {}, MANIFEST)(3), 'dark');
});

test('stretch-morph: the slices are pulled apart only while the word stretches, each its own way, and snap back sharp', () => {
  const p = planOf([line('a', 2, 6, 'one two three four')], VARIANTS[0]);
  const b = p.units[1];
  assert.equal(b.slices.length, 28);
  assert.ok(new Set(b.slices.map(s => s.toFixed(3))).size > 20);
  const moving = boxesAt(p, b.from + 1 / FPS)[0];
  const still = boxesAt(p, b.from + b.enter + 0.05)[0];
  const rest = (moving.w - still.w * poseAt(b, p.options, b.from + 1 / FPS)!.sx) / 2;
  assert.ok(rest > 1, 'the slices are not pulled apart');
  assert.equal(poseAt(b, p.options, b.from + b.enter + 0.05)!.slice, 0);
  // the same slices every time for the same words
  assert.deepEqual(planOf([line('a', 2, 6, 'one two three four')], VARIANTS[0]).units[1].slices, b.slices);
});

test('stretch-morph: overlapping lines: the later line cuts the earlier one off', () => {
  const p = planOf([line('a', 1, 6, 'one two three four five six'), line('b', 2.5, 4, 'later')]);
  for (const { unit } of liveAt(p, 3)) assert.equal(unit.lineId, 'b');
  for (let t = 0; t < 7; t += 0.02) assert.ok(liveAt(p, t).length <= 1);
});

test("stretch-morph: the song's last line stretches away before its last frame", () => {
  const m = { ...MANIFEST, audio: { src: '', duration: 10 } } as unknown as Manifest;
  const p = planOf([line('a', 8, 9.8, 'the very end')], {}, m);
  assert.ok(p.units.at(-1)!.to <= 10 - 1 / FPS + 1e-9);
  assert.deepEqual(boxesAt(p, 10 - 1 / FPS), []);
});

test('stretch-morph: a word arrives on a beat within 0.08 s of its time, and on its own time otherwise', () => {
  const beats = { ...MANIFEST, beats: { bpm: 120, list: [{ t: 2.05, strength: 1 }, { t: 3.2, strength: 1 }] } } as unknown as Manifest;
  const p = planOf([line('a', 2, 4, 'one two')], {}, beats);
  assert.equal(p.units[0].from, 2.05);
  assert.equal(p.units[1].from, 3);
  assert.equal(planOf([line('a', 2, 4, 'one two')], { beats: false }, beats).units[0].from, 2);
});

test('stretch-morph: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'we run the harbour tonight')];
  const key = (o: unknown) => JSON.stringify([planOf(lines, o).units, resolve(o), boxesAt(planOf(lines, o), planOf(lines, o).units[1].from + 0.02)]);
  const base = key({});
  for (const v of VARIANTS) assert.notEqual(key(v), base, `${JSON.stringify(v)} plans like the default`);
});

test('stretch-morph: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { fill: 'big', axis: 'sideways', swap: 'rainbow', morph: { in: 'slow', out: -3, stretch: 99 }, echoes: 'many', slices: -4, inkB: 'not a colour!', tall: 0 };
  const o = resolve(given);
  assert.equal(o.fill, DEFAULTS.fill);
  assert.equal(o.axis, 'horizontal');
  assert.equal(o.swap, 'ink');
  assert.equal(o.morph.in, DEFAULTS.morph.in);
  assert.equal(o.morph.out, 0);
  assert.equal(o.morph.stretch, 3);
  assert.equal(o.echoes, DEFAULTS.echoes);
  assert.equal(o.slices, 0);
  assert.equal(o.inkB, DEFAULTS.inkB);
  assert.equal(o.tall, 1);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

/** The stretch drawn at every 1/60 s from 0 to `end`: the most stretched unit's m (0 when nothing moves). */
const stretchTrack = (p: StylePlan, end: number) =>
  Array.from({ length: Math.ceil(end * 60) }, (_, i) => {
    const t = i / 60;
    return { t, m: Math.max(0, ...liveAt(p, t).map(x => x.pose.m)) };
  });

const demoLike = () =>
  [
    ['cross on a chain first', 16.1, 17.0],
    ['in the middle of rain', 17.4, 18.3],
    ['first day I met him', 19.4, 20.3],
    ['I threw down the bait', 20.8, 21.7],
    ['a lure for the hollows', 22.0, 22.85],
    ['I said lets compete', 23.4, 24.2],
    ['a hundred of them', 25.0, 25.9],
    ['and the night is ours', 26.5, 27.6],
  ].map(([text, a, b], i) => line(`d${i}`, a as number, b as number, text as string));

for (const [label, options] of LOOKS) {
  for (const [name, lines] of [['a fast verse', fastVerse()], ['a line at 0.12 s a word', backToBack()], ['a chant', chant()], ['a demo-like verse', demoLike()]] as const) {
    test(`stretch-morph (${label}): on ${name} at most 2 passes start in any second, and they cover at most 40 % of any 2 seconds`, () => {
      const p = planOf(lines as LyricLine[], options);
      const end = Math.max(...p.units.map(u => u.to)) + 1;
      const track = stretchTrack(p, end);
      const starts = track.filter((s, i) => s.m > 0.3 && (i === 0 || track[i - 1].m <= 0.3)).map(s => s.t);
      for (let t = 0; t < end; t += 1 / 60) assert.ok(starts.filter(x => x >= t && x < t + 1).length <= 2, `more than 2 passes start from ${t.toFixed(2)} s: ${starts.filter(x => x >= t && x < t + 1).map(x => x.toFixed(2))}`);
      for (let i = 0; i + 120 <= track.length; i++) {
        const covered = track.slice(i, i + 120).filter(s => s.m > 0.05).length / 120;
        assert.ok(covered <= 0.4, `${(covered * 100).toFixed(0)} % of the 2 s from ${track[i].t.toFixed(2)} s is stretched`);
      }
      // an ink change lands with a full morph at most twice a second
      const both = p.units.filter((u, k) => k > 0 && u.reachIn === 1 && u.ink !== p.units[k - 1].ink).map(u => u.from);
      for (const t of both) assert.ok(both.filter(x => x >= t && x < t + 1).length <= 2);
    });
  }

  test(`stretch-morph (${label}): on a demo-like verse a handover in every 2 lines is a full morph, shown on 5 frames or more, 2 of them mid-morph`, () => {
    const p = planOf(demoLike(), options);
    const fullAt = (id: string) => p.units.some(u => u.lineId === id && u.reachIn === 1);
    for (let i = 0; i + 1 < 8; i += 2) assert.ok(fullAt(`d${i}`) || fullAt(`d${i + 1}`), `no full morph in lines ${i} and ${i + 1}`);
    let checked = 0;
    let bothHalves = 0;
    p.units.forEach((u, k) => {
      const prev = p.units[k - 1];
      if (u.reachIn !== 1 || !prev || prev.to !== u.from) return;
      // the frames of the handover at 30 fps: the old unit's stretch-away and the new one's unstretch
      const frames: number[] = [];
      for (let f = Math.ceil(prev.exitFrom * FPS - 1e-6); f / FPS < u.from + u.enter; f++) {
        const t = f / FPS;
        const live = liveAt(p, t);
        if (live.length) frames.push(live[0].pose.m);
      }
      const shown = frames.filter(m => m >= 0.05 && m <= 1).length;
      const mid = frames.filter(m => m >= 0.15 && m <= 0.6).length;
      assert.ok(shown >= 5, `the full morph at ${u.from.toFixed(2)} s shows on ${shown} frames (${frames.map(m => m.toFixed(2))})`);
      assert.ok(mid >= 2, `the full morph at ${u.from.toFixed(2)} s has ${mid} frames mid-morph`);
      // both halves: the old unit stretches away over 2 frames, unless it is too short to and the unstretch takes 6
      assert.ok(prev.to - prev.exitFrom >= 2 / FPS - 1e-6 || u.enter >= 6 / FPS - 1e-6, `the old unit stretches away over ${((prev.to - prev.exitFrom) * FPS).toFixed(1)} frames`);
      if (prev.to - prev.exitFrom >= 2 / FPS - 1e-6) bothHalves++;
      checked++;
    });
    assert.ok(checked >= 2, `only ${checked} full handovers`);
    assert.ok(bothHalves >= 1, 'no full handover has both halves');
  });
}

test('stretch-morph: a short handover squashes the word along the axis inside its own box and eases back over 3 or 4 frames, under the pass threshold', () => {
  const p = planOf(demoLike());
  const small = p.units.filter(u => u.reachIn === SMALL);
  assert.ok(small.length > 0, 'every handover is full on a demo-like verse');
  for (const u of small) {
    const first = poseAt(u, p.options, u.from)!;
    assert.ok(first.sx <= 0.75 && first.sy === 1, `it starts at ${first.sx.toFixed(2)} × ${first.sy.toFixed(2)}`);
    assert.ok(first.m < 0.3, 'a short handover counts as a pass');
    const frames = Math.round(u.enter * FPS);
    assert.ok(frames >= 3 && frames <= 4, `it eases back over ${frames} frames`);
    for (let t = u.from; t < u.from + u.enter; t += 1 / 120) {
      const pose = poseAt(u, p.options, t)!;
      assert.ok(pose.sx <= 1 + 1e-9 && pose.sy <= 1 + 1e-9);
      assert.deepEqual(bandsAt(p, u, t), []);
      for (const b of boxesAt(p, t)) assert.ok(b.x >= u.block.x - 0.5 && b.x + b.w <= u.block.x + u.block.w + 0.5);
    }
  }
});

test('stretch-morph: words 0.68 s apart are a unit each; THE VICTOR DECIDES! is 2 units; no demo-like line is one unit while a 2 or 3 split gives each 0.25 s', () => {
  for (const [label, options] of LOOKS) {
    const draw = planOf([line('a', 1, 1 + 0.68 * 2, 'draw it!'), line('b', 5, 6, 'later')], options);
    assert.deepEqual(draw.units.filter(u => u.lineId === 'a').map(textOf), ['DRAW', 'IT!'], label);
    // the demo's times: THE 13.78, VICTOR 14.0, DECIDES! 14.56, the next line at 16.09
    const victor = { id: 'v', start: 13.78, end: 15.2, text: 'The victor decides!', words: [{ text: 'The', start: 13.78, end: 13.95 }, { text: 'victor', start: 14.0, end: 14.5 }, { text: 'decides!', start: 14.56, end: 15.2 }] } as unknown as LyricLine;
    const vp = planOf([victor, line('n', 16.09, 17, 'glasses on')], options);
    assert.equal(vp.units.filter(u => u.lineId === 'v').length, 2, `${label}: ${vp.units.map(textOf).join(' | ')}`);
    const o = resolve(options);
    const whole = (time: number, n: number) => timingOf(time, n, { in: true, out: true }, o, FPS, 0.25).whole;
    const lines = demoLike();
    const p = planOf(lines, options);
    lines.forEach((l, li) => {
      if (p.units.filter(u => u.lineId === l.id).length !== 1) return;
      const starts = l.words.map(w => w.start);
      const nextAt = lines[li + 1]?.start ?? Infinity;
      const n = starts.length;
      const unitOk = (i: number, j: number) => whole((j + 1 < n ? starts[j + 1] : nextAt) - starts[i], j - i + 1) >= 0.25;
      for (let a = 1; a < n; a++) {
        assert.ok(!(unitOk(0, a - 1) && unitOk(a, n - 1)), `${label}: ${l.text} is one unit though a split at ${a} works`);
        for (let b = a + 1; b < n; b++) assert.ok(!(unitOk(0, a - 1) && unitOk(a, b - 1) && unitOk(b, n - 1)), `${label}: ${l.text} is one unit though a 3-split works`);
      }
    });
  }
});

/** 20 lines of a run: chants of two-word lines every `gap` s, or one-word lines `gap` s apart. */
const run = (gap: number, words: number) => Array.from({ length: 20 }, (_, i) => line(`r${i}`, 1 + i * gap, 1 + i * gap + gap * 0.95, words === 2 ? (i % 2 ? 'go now' : 'hey you') : `w${i}`));

for (const [label, options] of LOOKS) {
  for (const [name, lines] of [['a chant at 0.25 s', run(0.25, 2)], ['a chant at 0.3 s', run(0.3, 2)], ['one-word lines 0.2 s apart', run(0.2, 1)], ['one-word lines 0.3 s apart', run(0.3, 1)], ['the 0.12 s line', backToBack()]] as const) {
    test(`stretch-morph (${label}): on ${name} no unit comes more than 0.2 s late or early, is whole within 0.35 s, and the run does not drift`, () => {
      const p = planOf(lines as LyricLine[], options);
      const late: number[] = [];
      for (const u of p.units) {
        const at = u.sung[0];
        // the first drawn and the first whole frame, read from the pose at 30 fps
        let drawn = -1;
        let whole = -1;
        for (let f = Math.floor((at - 0.5) * FPS); f < (at + 1) * FPS; f++) {
          const pose = poseAt(u, p.options, f / FPS);
          if (pose && drawn < 0) drawn = f / FPS;
          if (pose && pose.m === 0 && whole < 0) whole = f / FPS;
        }
        assert.ok(drawn >= 0, `"${textOf(u)}" is never drawn`);
        assert.ok(drawn <= at + 0.2 + 1 / FPS + 1e-9 && drawn >= at - 0.2 - 1 / FPS - 1e-9, `"${textOf(u)}" sung at ${at.toFixed(2)} s is first drawn at ${drawn.toFixed(2)} s`);
        // a short unit (under 1.2 s in all) is whole by 0.35 s; a longer one may run its full arrival
        if (whole >= 0 && u.to - u.from < 1.2) assert.ok(whole <= at + 0.35 + 1e-9, `"${textOf(u)}" sung at ${at.toFixed(2)} s is whole at ${whole.toFixed(2)} s`);
        late.push(drawn - at);
      }
      if (late.length >= 3) assert.ok(late[late.length - 1] <= late[2] + 1 / FPS + 1e-9, `the run drifts: ${late[2].toFixed(3)} then ${late[late.length - 1].toFixed(3)}`);
    });
  }
}

// ---- fix round 3: units over the whole word stream, the three bounds, longer arrivals ----

/** The demo song on this computer, when its project is in the workspace (the tests that need it skip without it). */
const DEMO = path.join(os.homedir(), 'MediaMake/projects/typo-stretch-morph/manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const demoPlan = (options: Record<string, unknown>) => plan({ lines: demo!.lyrics, region: { x: 960, y: 0, width: 960, height: 1080 }, options: optionsOf(options), manifest: demo!, fps: FPS, measure: STAND_IN_MEASURE });
const firstDrawn = (p: StylePlan, u: Unit) => {
  for (let f = Math.floor(u.from * FPS) - 1; f < u.to * FPS; f++) if (poseAt(u, p.options, f / FPS)) return f / FPS;
  return Infinity;
};
const bounded = (label: string, p: StylePlan) => {
  for (const u of p.units) {
    const at = firstDrawn(p, u);
    u.sung.forEach((s, k) => {
      assert.ok(s - at <= EARLY + 1 / FPS + 1e-9, `${label}: "${textOf(u)}" draws a word ${(s - at).toFixed(2)} s before it is sung`);
      if (k) assert.ok(s - u.sung[k - 1] < APART, `${label}: "${textOf(u)}" holds words ${(s - u.sung[k - 1]).toFixed(2)} s apart`);
    });
  }
};

for (const [label, options] of LOOKS) {
  test(`stretch-morph (${label}): no word is drawn more than 0.4 s before it is sung and no unit holds words 0.5 s apart, on the fast verse and the demo song`, { skip: false }, () => {
    bounded(`${label}, fast verse`, planOf(fastVerse(), options));
    bounded(`${label}, demo-like`, planOf(demoLike(), options));
    if (demo) bounded(`${label}, demo song`, demoPlan(options));
  });

  test(`stretch-morph (${label}): on fast chants and one-word lines every unit is whole 0.25 s unless it is marked as the last lever`, () => {
    for (const [name, lines] of [['chant 0.25', run(0.25, 2)], ['chant 0.3', run(0.3, 2)], ['one word 0.2', run(0.2, 1)], ['one word 0.3', run(0.3, 1)]] as const) {
      const p = planOf(lines as LyricLine[], options);
      for (const { u, whole } of drawn(p)) assert.ok(whole >= 0.25 - 2 / 600 || u.short, `${label}, ${name}: "${textOf(u)}" whole ${whole.toFixed(3)} s`);
      assert.equal(p.units.filter(u => u.short).length, 0, `${label}, ${name}: some units used the last lever`);
    }
  });

  test(`stretch-morph (${label}): the band caps hold with the longer arrivals, on the demo song and on a slow input`, () => {
    const slow = Array.from({ length: 20 }, (_, i) => line(`s${i}`, 1 + i * 3, 3.5 + i * 3, i % 2 ? 'slow words here' : 'one more'));
    const inputs: [string, StylePlan][] = [['slow', planOf(slow, options)], ['demo-like', planOf(demoLike(), options)]];
    if (demo) inputs.push(['demo song', demoPlan(options)]);
    for (const [name, p] of inputs) {
      const end = Math.max(...p.units.map(u => u.to));
      const dt = 1 / 120;
      const ms: number[] = [];
      for (let t = 0; t < end; t += dt) ms.push(Math.max(0, ...liveAt(p, t).map(x => x.pose.m)));
      const starts = ms.flatMap((m, k) => (m > 0.3 && (k === 0 || ms[k - 1] <= 0.3) ? [k * dt] : []));
      for (let k = 0; k + 2 < starts.length; k++) assert.ok(starts[k + 2] - starts[k] > 1, `${label}, ${name}: 3 passes start within 1 s at ${starts[k].toFixed(2)}`);
      const win = Math.round(2 / dt);
      let sum = 0;
      for (let k = 0; k < ms.length; k++) {
        sum += ms[k] > 0.05 ? 1 : 0;
        if (k >= win) sum -= ms[k - win] > 0.05 ? 1 : 0;
        assert.ok(sum <= 0.4 * win + 1, `${label}, ${name}: ${((sum / win) * 100).toFixed(0)} % under bands in the 2 s to ${(k * dt).toFixed(2)}`);
      }
    }
    // on the slow input a full arrival runs its whole 0.5 s
    const p = planOf(slow, options);
    const o = resolve(options);
    assert.ok(p.units.some(u => u.reachIn === 1 && Math.abs(u.enter - o.morph.in) < 1e-9), `${label}: no full-length arrival on a slow input`);
  });
}

test('stretch-morph: THE VICTOR DECIDES! is two units and WHO CHOOSES LIFE? never holds words 0.5 s apart (the demo song\'s times)', () => {
  const at = (id: string, words: [string, number, number][], end: number) =>
    ({ id, start: words[0][1], end, text: words.map(w => w[0]).join(' '), words: words.map(([text, start, e]) => ({ text, start, end: e })) }) as unknown as LyricLine;
  const victorA = [at('v1', [['The', 141.8, 141.93], ['victor', 142.04, 142.5], ['decides!', 142.5, 143.9]], 143.9), at('v2', [['You', 143.9, 143.96], ['can', 143.96, 144.02], ['shout', 144.02, 144.36]], 144.8)];
  const victorB = [at('w1', [['The', 191.76, 191.9], ['victor', 192.02, 192.44], ['decides!', 192.48, 198.53]], 198.53), at('w2', [['Be', 199.56, 199.8], ['the', 199.8, 199.95], ['Victor.', 200.04, 200.49]], 200.49)];
  const who = [
    at('a', [['when', 46.71, 46.9], ['the', 46.9, 47.02], ['battle', 47.02, 47.2], ['subsides.', 47.2, 47.82]], 47.82),
    at('b', [['Who', 47.82, 48.0], ['chooses', 48.0, 48.54], ['life?', 48.54, 48.84]], 48.84),
    at('c', [['Who', 48.84, 49.01], ['chooses', 49.01, 49.54], ['death?', 49.54, 49.82]], 49.82),
    at('d', [["Who's", 49.82, 49.98], ['standing', 49.98, 50.46], ['still', 50.46, 50.82]], 50.82),
  ];
  const long = { ...MANIFEST, audio: { src: '', duration: 260 } } as unknown as Manifest;
  for (const [label, options] of LOOKS) {
    for (const lines of [victorA, victorB]) {
      const p = planOf(lines, options, long);
      assert.equal(p.units.filter(u => u.lineId === lines[0].id).length, 2, `${label}: ${p.units.map(textOf).join(' | ')}`);
      bounded(label, p);
    }
    const p = planOf(who, options, long);
    bounded(label, p);
    assert.ok(!p.units.some(u => textOf(u).startsWith('WHO CHOOSES LIFE')), `${label}: ${p.units.map(textOf).join(' | ')}`);
  }
});

test('stretch-morph: a line\'s last short word joins the next line\'s first word across the break, laid out as one block', () => {
  const p = planOf(run(0.2, 1));
  const two = p.units.find(u => u.words === 2)!;
  assert.ok(two, p.units.map(textOf).join(' | '));
  assert.ok(two.rows.length >= 1 && two.block.w > 0);
});

test('stretch-morph: a long arrival shows the letters stretched and readable through its middle third, thin bands over them', () => {
  const slow = [line('s', 1, 4, 'slow'), line('t', 6, 8, 'words')];
  const p = planOf(slow);
  const u = p.units[0];
  assert.ok(u.enter >= 0.45, `the arrival is ${u.enter.toFixed(2)} s`);
  for (let e = 1 / 3; e <= 2 / 3; e += 1 / 30) {
    const pose = poseAt(u, p.options, u.from + u.enter * e)!;
    assert.ok(pose.letters >= 0.9 && pose.sx > 1.08, `at ${e.toFixed(2)} of the arrival: letters ${pose.letters.toFixed(2)}, ${pose.sx.toFixed(2)} wide`);
    assert.ok(pose.thick < 0.75, `at ${e.toFixed(2)} the bands are ${pose.thick.toFixed(2)} thick`);
  }
  const moving = Array.from({ length: 12 }, (_, k) => u.from + k / FPS).filter(t => poseAt(u, p.options, t)!.m > 0.02).length;
  assert.ok(moving >= 12, `${moving} of 12 frames move`);
});
