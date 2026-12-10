// doodle-punch's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/doodle-punch/options.ts';
import { boxesAt, coloursOf, HERO_RED, hitsOf, plan, POP, SNAP, unitsAt, type StylePlan } from '../../src/typokinetics/doodle-punch/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table: the diagonal layout (8277b60db4b9's diagonal words), the bloom look
// (dd19d7a69590) and the stickers look (dab9f2e55759)
const VARIANTS = [
  { layout: 'diagonal' },
  { doodles: 'bloom', font: 'Pacifico', case: 'as written' },
  {
    doodles: 'stickers',
    drift: true,
    font: 'Fredoka',
    weight: 600,
    case: 'as written',
  },
];
conform('doodle-punch', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (beats: number[] = [], duration = 40) =>
  ({
    lyrics: [],
    beats: { bpm: null, list: beats.map(t => ({ t })) },
    sections: [],
    audio: { src: '', duration },
  }) as unknown as Manifest;
/** A line with its words timed evenly (or with no word times), and an htmlText when given. */
const line = (id: string, start: number, end: number, text: string, timed = true, html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  const words = timed
    ? texts.map((w, i) => ({
        text: w,
        start: start + i * step,
        end: start + (i + 0.9) * step,
      }))
    : [];
  return {
    id,
    start,
    end,
    text,
    words,
    ...(html && { metadata: { htmlText: html } }),
  } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({
    lines,
    region,
    options: optionsOf(options),
    manifest,
    fps: 30,
    measure: STAND_IN_MEASURE,
  });
const at = (p: StylePlan, t: number) =>
  boxesAt(p, t)
    .map(b => b.text)
    .join(' ');
const inside = (b: { x: number; y: number; w: number; h: number }, r: { x: number; y: number; width: number; height: number }) =>
  b.x >= r.x - 0.5 && b.y >= r.y - 0.5 && b.x + b.w <= r.x + r.width + 0.5 && b.y + b.h <= r.y + r.height + 0.5;
const meets = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('doodle-punch: one word at a time, each held until the next lands, never an empty screen inside a line', () => {
  const p = planOf([line('a', 1, 4, 'hold the line here')]);
  assert.equal(at(p, 1.2), 'HOLD');
  assert.equal(at(p, 2.0), 'THE');
  assert.equal(at(p, 3.8), 'HERE');
  for (let t = 1; t < 4; t += 0.02) assert.equal(boxesAt(p, t).length, 1, `one word at ${t.toFixed(2)} s`);
});

test('doodle-punch: a word up for under a quarter second joins its neighbour, two words, three at most', () => {
  // five words in 0.75 s: 0.15 s each
  const p = planOf([line('a', 1, 1.75, 'we run so far away')]);
  const sizes = p.units.map(u => u.words.length);
  // every unit but the last (which has the line's hold after it) is two or three words
  assert.ok(sizes.slice(0, -1).every(n => n >= 2 && n <= 3) && sizes.at(-1)! <= 3, `units of ${JSON.stringify(sizes)} words`);
  assert.equal(p.units.flatMap(u => u.words.map(w => w.text)).join(' '), 'WE RUN SO FAR AWAY');
  // a slow line keeps one word a unit
  assert.ok(planOf([line('b', 1, 4, 'we run so far')]).units.every(u => u.words.length === 1));
});

test('doodle-punch: the last word of a line stays its reading time and the hold, then leaves before a long gap', () => {
  const p = planOf([line('a', 1, 2, 'go'), line('b', 20, 21, 'again')]);
  const u = p.units[0];
  assert.ok(u.to - u.from >= 0.3 + 0.12 - 1e-9);
  assert.ok(Math.abs(u.to - (2 + DEFAULTS.hold)) < 1e-9, `to ${u.to}`);
  assert.ok(u.leaves);
  assert.equal(at(p, 2.4), 'GO');
  assert.equal(at(p, 2.6), '');
  // a longer hold really lengthens it
  assert.ok(planOf([line('a', 1, 2, 'go')], { hold: 1.2 }).units[0].to > u.to + 0.5);
});

test('doodle-punch: the word snaps in: POP times its size for its first frame, its size within SNAP', () => {
  const p = planOf([line('a', 1, 3, 'punch')]);
  const u = p.units[0];
  const first = boxesAt(p, u.from)[0];
  const settled = boxesAt(p, u.from + SNAP + 0.01)[0];
  assert.ok(Math.abs(first.w / settled.w - POP) < 1e-6);
  assert.ok(SNAP * 30 <= 3, 'the snap is 3 frames or fewer');
});

test('doodle-punch: a word lands on a beat within 0.08 s of its time, never one further off', () => {
  const lines = [line('a', 1, 3, 'one two')];
  // the second word is sung at 2.0 s
  assert.ok(Math.abs(planOf(lines, {}, REGION, manifestOf([0.2, 1.95, 3.5])).units[1].from - 1.95) < 1e-9);
  assert.ok(Math.abs(planOf(lines, {}, REGION, manifestOf([0.2, 2.06, 3.5])).units[1].from - 2.06) < 1e-9);
  assert.ok(Math.abs(planOf(lines, {}, REGION, manifestOf([0.2, 1.85, 2.15])).units[1].from - 2.0) < 1e-9);
  assert.ok(Math.abs(planOf(lines, { beat: false }, REGION, manifestOf([1.95])).units[1].from - 2.0) < 1e-9);
});

test('doodle-punch: every word gets 2 to 4 doodles, inside the region and off its letters', () => {
  const lines = [line('a', 1, 4, 'lanterns climb the harbour'), line('b', 4.5, 7, 'every window holds a spark', true, 'every window holds a <b>spark</b>')];
  for (const options of [{}, ...VARIANTS])
    for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }]) {
      const p = planOf(lines, options, region);
      for (const u of p.units) {
        assert.ok(u.doodles.length >= 2 && u.doodles.length <= 4, `${JSON.stringify(options)}: ${u.doodles.length} doodles on ${u.id}`);
        const settled = boxesAt(p, u.from + SNAP + 0.02).concat(boxesAt(p, u.from));
        for (const d of u.doodles) {
          assert.ok(inside(d.box, region), `${d.kind} of ${u.id} outside the region`);
          if (d.kind === 'ring') continue;
          for (const b of settled) assert.ok(!meets(d.box, b), `${JSON.stringify(options)}: ${d.kind} of ${u.id} lies on "${b.text}"`);
        }
      }
    }
});

test('doodle-punch: in a 300 × 200 region the doodles stay inside and off the word, fewer when there is no room', () => {
  const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  for (const options of [{}, ...VARIANTS]) {
    const p = planOf([line('a', 1, 9, twenty, true, 'one two <b>three</b> four')], options, SMALL);
    for (const u of p.units) {
      const boxes = boxesAt(p, u.from);
      for (const d of u.doodles) {
        assert.ok(inside(d.box, SMALL), `${d.kind} of ${u.id} outside the small region`);
        if (d.kind !== 'ring') for (const b of boxes) assert.ok(!meets(d.box, b), `${d.kind} lies on "${b.text}"`);
      }
    }
  }
});

test('doodle-punch: a hero word is red with a ring, and a line marked all over has no hero', () => {
  const p = planOf([line('a', 1, 4, 'light the fire', true, 'light the <b>fire</b>')]);
  const fire = p.units.find(u => u.words.some(w => w.text === 'FIRE'))!;
  assert.ok(fire.words[0].hero);
  assert.equal(fire.doodles[0].kind, 'ring');
  assert.ok(p.units.filter(u => u !== fire).every(u => !u.doodles.some(d => d.kind === 'ring')));
  assert.equal(coloursOf(optionsOf({}), {}).hero, HERO_RED);
  assert.equal(coloursOf(optionsOf({}), { word: '#eeeeee', hero: '#ffcc00' }).hero, '#ffcc00');
  assert.notEqual(coloursOf(optionsOf({}), {}).hero, coloursOf(optionsOf({}), {}).word);
  const all = planOf([line('b', 1, 4, 'all of it', true, '<b>all of it</b>')]);
  assert.ok(all.units.every(u => u.words.every(w => !w.hero) && !u.doodles.some(d => d.kind === 'ring')));
});

test('doodle-punch: a streak sweeps across at a handover between lines, quick, and gone two frames after the new word', () => {
  const p = planOf([line('a', 1, 2.5, 'first line'), line('b', 2.6, 4, 'second line'), line('c', 30, 31, 'after a gap')]);
  assert.equal(p.streaks.length, 1);
  const s = p.streaks[0];
  const second = p.units.find(u => u.lineId === 'b')!;
  assert.ok(s.to - s.from >= 0.1 && s.to - s.from <= 0.15, `${(s.to - s.from).toFixed(3)} s`);
  assert.ok(s.to <= second.from + 2 / 30 + 1e-9);
  assert.equal(planOf([line('a', 1, 2.5, 'first line'), line('b', 2.6, 4, 'second line')], { streak: false }).streaks.length, 0);
});

test('doodle-punch: the doodles draw on over about 0.2 s from the word, one after another', () => {
  const p = planOf([line('a', 1, 3, 'scribble')]);
  const u = p.units[0];
  for (const d of u.doodles) {
    assert.ok(d.start >= u.from && d.start <= u.from + 0.2);
    assert.ok(Math.abs(d.time - 0.2) < 1e-9);
  }
});

test('doodle-punch: each look gives a different plan', () => {
  const lines = [line('a', 1, 4, 'lanterns climb the harbour')];
  const looks = [{}, ...VARIANTS].map(o => planOf(lines, o));
  const sig = (p: StylePlan) => JSON.stringify(p.units.map(u => [u.angle, u.cx, u.doodles.map(d => d.kind), u.drift]));
  assert.equal(new Set(looks.map(sig)).size, looks.length);
  assert.ok(looks[1].units.every(u => u.angle !== 0));
  assert.ok(looks[2].units.every(u => u.doodles.every(d => d.motion === 'bloom')));
  assert.ok(looks[3].units.every(u => u.doodles.some(d => d.motion === 'float') && Math.hypot(...u.drift) > 0));
});

test('doodle-punch: the same lines give the same doodles; unitsAt shows one unit at a time', () => {
  const lines = [line('a', 1, 4, 'lanterns climb the harbour')];
  assert.deepEqual(planOf(lines), planOf(lines));
  const p = planOf(lines);
  for (let t = 0; t < 6; t += 0.05) assert.ok(unitsAt(p, t).length <= 1);
});

test("doodle-punch: hits are each line's landing and each hero word", () => {
  const hits = hitsOf([line('a', 1, 3, 'light the fire', true, 'light the <b>fire</b>'), line('b', 4, 5, 'go')], {}, manifestOf());
  assert.deepEqual(
    hits.map(h => [h.lineId, h.strength]),
    [
      ['a', 0.6],
      ['a', 1],
      ['b', 0.6],
    ],
  );
});

test('doodle-punch: a hero ring never runs through the letters of the words beside it, nor the hero itself', () => {
  // fast lines, so hero words share a unit with their neighbours
  const lines = [
    line('a', 1, 1.6, 'quincy in white', true, '<b>quincy</b> in white'),
    line('b', 2, 2.5, 'a lure for', true, 'a <b>lure</b> for'),
    line('c', 3, 3.5, 'remember everything tonight', true, 'remember <b>everything</b> tonight'),
  ];
  for (const options of [{}, ...VARIANTS]) {
    const p = planOf(lines, options);
    assert.ok(
      p.units.some(u => u.words.length > 1 && new Set(u.words.map(w => w.dy)).size > 1 && u.words.some(w => w.hero)),
      'a hero unit in rows',
    );
    for (const u of p.units) {
      const ring = u.doodles.find(d => d.kind === 'ring');
      if (!ring) continue;
      // in the unit's own frame (turned back), against each word's box at rest
      const c = Math.cos((-u.angle * Math.PI) / 180);
      const sn = Math.sin((-u.angle * Math.PI) / 180);
      const back = ring.strokes[0].pts.map(([x, y]) => [(x - u.cx) * c - (y - u.cy) * sn, (x - u.cx) * sn + (y - u.cy) * c]);
      for (const w of u.words) {
        // the letters fill about the middle of a word's box
        const core = {
          x: w.dx + w.w * 0.04,
          y: w.dy + u.size * 0.12,
          w: w.w * 0.92,
          h: u.size * 0.76,
        };
        for (const [x, y] of back)
          assert.ok(
            !(x > core.x && x < core.x + core.w && y > core.y && y < core.y + core.h),
            `${JSON.stringify(options)}: the ring of ${u.id} runs through "${w.text}"`,
          );
      }
    }
  }
});

/** Back-to-back lines of six words, each word sung for `d` seconds. */
const verse = (d: number) => [0, 1, 2].map(k => line(`v${k}`, 1 + k * 6 * d, 1 + (k + 1) * 6 * d, 'we run before the thunder calls'));
/** The units that are not last in their line, with how long each is up. */
const inner = (p: StylePlan) => p.units.filter((u, i) => p.units[i + 1]?.lineId === u.lineId).map(u => ({ n: u.words.length, up: u.to - u.from }));

test('doodle-punch: a unit aims at its reading time; a word that has its time alone stays alone', () => {
  // 0.3 s a word: one word a unit (the song's own pace), never under 0.25 s
  const slow = inner(planOf(verse(0.3)));
  assert.ok(
    slow.every(u => u.up >= 0.35 - 1e-9 || (u.n === 1 && u.up >= 0.25 - 1e-9)),
    JSON.stringify(slow),
  );
  assert.ok(
    slow.every(u => u.n === 1),
    JSON.stringify(slow),
  );
  // 0.2 s a word: two-word units up for 0.4 s, no word alone under 0.25 s
  const mid = inner(planOf(verse(0.2)));
  assert.ok(
    mid.every(u => u.n > 1 || u.up >= 0.25 - 1e-9),
    JSON.stringify(mid),
  );
  assert.ok(mid.filter(u => u.n === 2).every(u => u.up >= 0.4 - 1e-9) && mid.some(u => u.n === 2), JSON.stringify(mid));
  // 0.12 s a word: three words a unit, the cap; the song's pace stands
  const fast = inner(planOf(verse(0.12)));
  assert.ok(
    fast.every(u => u.n === 3),
    JSON.stringify(fast),
  );
  // 0.5 s a word: one word a screen
  assert.ok(planOf(verse(0.5)).units.every(u => u.words.length === 1));
});

test('doodle-punch: a hero sharing a unit sits in rows at most 1.5 rows apart', () => {
  const lines = [
    line('a', 1, 1.5, 'remember everything tonight', true, 'remember <b>everything</b> tonight'),
    line('b', 2, 2.5, 'quincy in white', true, '<b>quincy</b> in white'),
  ];
  let seen = 0;
  for (const options of [{}, ...VARIANTS])
    for (const u of planOf(lines, options).units) {
      const rows = [...new Set(u.words.map(w => w.dy))].sort((a, b) => a - b);
      if (!u.words.some(w => w.hero) || rows.length < 2) continue;
      seen++;
      for (let i = 1; i < rows.length; i++) assert.ok(rows[i] - rows[i - 1] <= 1.5 * u.size + 1e-6, `${u.id}: rows ${(rows[i] - rows[i - 1]) / u.size} apart`);
    }
  assert.ok(seen > 0, 'no hero unit in rows');
});

test('doodle-punch: doodles are about as big as the word is tall where there is room', () => {
  const lines = [line('a', 1, 4, 'lanterns climb the harbour'), line('b', 4.5, 7, 'every window holds a spark', true, 'every window holds a <b>spark</b>')];
  for (const options of [{}, ...VARIANTS]) {
    const ds = planOf(lines, options).units.flatMap(u => u.doodles.filter(d => d.kind !== 'ring').map(d => Math.max(d.box.w, d.box.h) / u.size));
    const big = ds.filter(k => k >= 0.6 - 1e-9).length;
    assert.ok(
      big >= ds.length * 0.75,
      `${JSON.stringify(options)}: ${big} of ${ds.length} doodles are at least 0.6 of the word's height (${ds.map(k => k.toFixed(2)).join(' ')})`,
    );
  }
});
