// jigsaw-cluster's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/jigsaw-cluster/options.ts';
import { arrange, aspect, layout, order, readsInOrder, turned, type Node } from '../../src/typokinetics/jigsaw-cluster/pack.ts';
import { arrivals, blockReadsInOrder, boxesAt, hitsOf, LEAD, plan, snapTo, wordsAt, type StylePlan } from '../../src/typokinetics/jigsaw-cluster/plan.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table in the report (b5adde8c2182, an example, is the default)
export const VARIANTS = [
  // 1a0b8302287d (the other example): white serif words, outlined red hero words in a slab face, a rule by each sideways word, the block fades
  { font: 'Playfair Display', weight: 700, caps: 'hero', heroFont: 'Alfa Slab One', hero: 'outline', enter: 'pop', handover: 'fade', tilt: { most: 0, step: 0 }, glow: 0.5, rule: true, colour: { hero: '#ff2b2b' } },
  // 2833910e0646: a flat explainer cluster, condensed capitals, the key word in a second face, a circle wipe between screens
  { font: 'Oswald', weight: 700, heroFont: 'Anton', hero: 'face', enter: 'slam', handover: 'circle', contrast: 2.5, tilt: { most: 0, step: 0 }, rule: true },
  // eef838686529: words fly in blurred at mixed sizes, many turned sideways, cyan key words, a circle wipe
  { font: 'Oswald', weight: 600, heroFont: 'Anton', enter: 'smear', handover: 'circle', rotate: { often: 0.9, most: 2 }, colour: { hero: '#5fd8e6' } },
  // e718cb65b581: huge key words against tiny filler, tilted, magenta glow, whipped off
  { font: 'Poppins', weight: 800, caps: 'none', heroFont: 'Anton', contrast: 4.5, enter: 'smear', handover: 'whip', tilt: { most: 8, step: 3 }, glow: 0.4, rotate: { often: 0.8 }, colour: { hero: '#ff4fa8' } },
];

conform('jigsaw-cluster', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (beats: number[] = [], duration = 200) =>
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
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest(), region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: m, fps: FPS, measure: STAND_IN_MEASURE });
const WORDS = ['you', 'will', 'always', 'be', 'by', 'my', 'side', 'the', 'nights', 'that', 'never', 'die', 'remember', 'me', 'i', 'knew', 'it'];
/** A verse: `count` lines back to back, `gap` seconds apart, each of `words` words. */
const verse = (count: number, gap: number, words: number, from = 10) =>
  Array.from({ length: count }, (_, i) =>
    timed(
      `v${i}`,
      from + i * gap,
      from + (i + 1) * gap - 0.1,
      Array.from({ length: words }, (_, w) => WORDS[(i * 3 + w) % WORDS.length]).join(' '),
    ),
  );
const area = (b: { w: number; h: number }) => b.w * b.h;
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

test('jigsaw-cluster: every arrangement packs its words as cells that touch and never overlap, in the line order', () => {
  for (let n = 1; n <= 20; n++)
    for (let s = 0; s < 40; s++) {
      const r = rng(n * 1000 + s);
      const node = arrange(n, s % n, r, s % 3);
      assert.deepEqual(order(node), Array.from({ length: n }, (_, i) => i), `${n} words, seed ${s}: the tree is not in word order`);
      const words = { m: Array.from({ length: n }, (_, i) => 0.55 * (2 + ((i * 7 + s) % 9))), lh: 0.84 };
      const cells = layout(node, words, 1000);
      assert.equal(cells.length, n);
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) assert.ok(overlap(cells[i], cells[j]) < 1e-6, `${n} words, seed ${s}: cells ${i} and ${j} overlap`);
      // the block's height is the width over its aspect, and every cell is inside it
      const height = 1000 / aspect(node, words);
      for (const c of cells) assert.ok(c.x >= -1e-6 && c.y >= -1e-6 && c.x + c.w <= 1000 + 1e-6 && c.y + c.h <= height + 1e-6, `${n} words, seed ${s}: a cell leaves the block`);
      // the rule of reading order: each word starts to the right of the one before it, or below it
      assert.ok(readsInOrder(cells), `${n} words, seed ${s}: the cells do not read in order`);
      // a sideways word is never the first word, and never more than the budget
      assert.ok(!cells.find(c => c.i === 0)!.rot, `${n} words, seed ${s}: the first word is sideways`);
      assert.ok(turned(node) <= s % 3, `${n} words, seed ${s}: more sideways words than asked`);
    }
});

test('jigsaw-cluster: the reading-order rule catches a block that reads out of order', () => {
  // two words side by side the wrong way round
  assert.equal(readsInOrder([{ i: 0, x: 100, y: 0, w: 50, h: 20 }, { i: 1, x: 0, y: 0, w: 50, h: 20 }]), false);
  // a word above the one before it, to its left
  assert.equal(readsInOrder([{ i: 0, x: 0, y: 30, w: 50, h: 20 }, { i: 1, x: 0, y: 0, w: 50, h: 20 }]), false);
  // the right way: beside, then below
  assert.equal(readsInOrder([{ i: 0, x: 0, y: 0, w: 50, h: 20 }, { i: 1, x: 60, y: 0, w: 50, h: 20 }, { i: 2, x: 0, y: 25, w: 110, h: 30 }]), true);
  const bad: Node = { k: 'h', kids: [{ k: 'w', i: 1, rot: false }, { k: 'w', i: 0, rot: false }] };
  assert.equal(readsInOrder(layout(bad, { m: [1, 1], lh: 1 }, 100)), false);
});

test('jigsaw-cluster: every block of a song reads in order, has words of different sizes, and the hero word has one of the biggest cells (by area or by size)', () => {
  const lines = verse(24, 2.2, 5).map((l, i) => (i % 3 ? l : { ...l, metadata: { htmlText: l.text.split(' ').map((w, j) => (j === 2 ? `<b>${w}</b>` : w)).join(' ') } }));
  const p = planOf(lines);
  assert.equal(p.blocks.length, 24);
  let sideways = 0;
  let contrasted = 0;
  for (const b of p.blocks) {
    assert.ok(blockReadsInOrder(b), `${b.id} does not read in order (${b.arrangement})`);
    const sizes = b.cells.map(c => c.size);
    const ratio = Math.max(...sizes) / Math.min(...sizes);
    assert.ok(ratio <= 6, `${b.id}: sizes ${ratio.toFixed(2)}× apart`);
    if (ratio >= 1.8) contrasted += 1;
    const hero = b.cells.find(c => c.hero);
    const areas = b.cells.map(c => c.w * c.h);
    if (hero) assert.ok(hero.w * hero.h >= Math.max(...areas) * 0.7 || hero.size >= Math.max(...sizes) * 0.6, `${b.id}: the hero word "${hero.text}" does not have one of the biggest cells`);
    if (b.cells.some(c => c.rot)) sideways += 1;
    assert.ok(b.cells.filter(c => c.rot).length <= 1, `${b.id}: more than one sideways word by default`);
    assert.ok(!b.cells.find(c => c.index === 0)!.rot, `${b.id}: the first word is sideways`);
  }
  // most blocks have big and small words (a line of like words whose key word is its longest may not)
  assert.ok(contrasted >= 0.8 * p.blocks.length, `only ${contrasted} of ${p.blocks.length} blocks have sizes 1.8× apart or more`);
  // about half the lines get one (rotate.often 0.5)
  assert.ok(sideways >= 5 && sideways <= 19, `${sideways} of 24 blocks have a sideways word`);
  assert.equal(planOf(lines, { rotate: { on: false } }).blocks.filter(b => b.cells.some(c => c.rot)).length, 0, 'rotate.on false still turns words');
});

test('jigsaw-cluster: a new arrangement each line, the same one on every render', () => {
  const lines = verse(12, 2, 5);
  const p = planOf(lines);
  const sigs = p.blocks.map(b => b.arrangement);
  for (let i = 1; i < sigs.length; i++) assert.notEqual(sigs[i], sigs[i - 1], `lines ${i - 1} and ${i} have the same arrangement`);
  assert.deepEqual(planOf(lines).blocks.map(b => b.cells), p.blocks.map(b => b.cells));
  assert.notDeepEqual(planOf(lines, { seed: 'other' }).blocks.map(b => b.arrangement), sigs);
});

test('jigsaw-cluster: the block never reflows as its words arrive; each word comes in at its sung time', () => {
  const line = timed('a', 10, 13, 'from the day that i met you', '<b>from</b> the day that i met you'.replace('<b>from</b>', 'from').replace('you', '<b>you</b>'));
  const p = planOf([line]);
  const b = p.blocks[0];
  let seen = 0;
  for (let t = 9.9; t < 14; t += 1 / FPS) {
    const shown = wordsAt(p, t);
    // the words shown are the ones whose entrance has started, each at its own cell
    for (const d of shown) {
      assert.ok(t >= d.cell.in - 1e-9, `"${d.cell.text}" shows before its entrance`);
      assert.equal(d.cell, b.cells.find(c => c.index === d.cell.index));
    }
    seen = Math.max(seen, shown.length);
  }
  assert.equal(seen, 7);
  for (const c of b.cells) {
    const sung = line.words![c.index].start;
    // its entrance ends at its sung time or just after (half of 4 frames)
    assert.ok(Math.abs(c.arrive - sung) < 1e-9, `"${c.text}" arrives at ${c.arrive}, sung at ${sung}`);
    assert.ok(c.in + p.enter - sung <= 2 / FPS + 1e-9 && c.in + p.enter >= sung, `"${c.text}" entrance ends ${(c.in + p.enter - sung).toFixed(3)} s from its sung time`);
    // before its entrance it is not drawn; after it, it is whole and still
    assert.ok(!wordsAt(p, c.in - 0.01).some(d => d.cell.index === c.index));
    const after = wordsAt(p, c.in + p.enter + 0.001).find(d => d.cell.index === c.index)!;
    assert.deepEqual([after.state.sx, after.state.sy, after.state.dx, after.state.opacity], [1, 1, 0, 1]);
  }
});

test('jigsaw-cluster: with no word times the words arrive evenly over the first half of the line', () => {
  const line = { id: 'n', start: 4, end: 8, text: 'one two three four five', words: [] } as LyricLine;
  assert.deepEqual(
    arrivals(line, 5, [], 0.1, 1 / FPS).map(t => +t.toFixed(6)),
    [4, 4.5, 5, 5.5, 6],
  );
});

test('jigsaw-cluster: once whole, the block stands still to be read (only one small step of tilt), then clears for the next', () => {
  // a fast verse: lines 0.8 s apart, three words each
  const lines = verse(6, 0.8, 3);
  for (const given of [{}, ...VARIANTS]) {
    const p = planOf(lines, given);
    for (const [i, b] of p.blocks.entries()) {
      const next = p.blocks[i + 1];
      // the old block is gone once the new block's first word is in (its clear and that entrance are one pass)
      if (next) assert.ok(b.to <= next.from + p.enter + 1e-9, `${b.id} still stands after ${next.id}'s first word is in (${JSON.stringify(given)})`);
      // the clear never starts before the block is whole (a next line that comes sooner shortens the clear)
      if (b.whole <= b.to) assert.ok(b.out >= b.whole - 1e-9, `${b.id} starts to clear before its last word is in (${JSON.stringify(given)})`);
      // still between whole and the clear: no word moves, the turn changes only in its step
      for (let t = b.whole + 0.001; t < b.out; t += 1 / FPS / 2) {
        const ws = wordsAt(p, t).filter(d => d.block === b);
        assert.equal(ws.length, b.cells.length);
        for (const d of ws) assert.deepEqual([d.state.sx, d.state.dx, d.state.opacity], [1, 0, 1]);
        // the turn is its tilt, then (after a step of a few frames) its stepped tilt
        const step = t >= b.stepAt && t < b.stepAt + p.enter;
        if (!step) assert.ok([b.tilt, b.stepTilt].some(v => Math.abs(ws[0].tilt - v) < 1e-9), `${b.id}: the block turns at ${t.toFixed(3)} outside its step`);
      }
    }
  }
  // a line with room is whole for at least its reading time, and `hold` lengthens it
  const alone = [timed('x', 10, 11, 'by my side')];
  const p = planOf(alone);
  const b = p.blocks[0];
  assert.ok(b.out - b.whole >= 1 - 1e-9, `whole for ${(b.out - b.whole).toFixed(2)} s`);
  const longer = planOf(alone, { hold: 3 }).blocks[0];
  assert.ok(longer.out - longer.whole > b.out - b.whole + 1.5, 'hold does not lengthen the block');
});

test('jigsaw-cluster: each handover clears the old block in one pass as the new one starts, nothing of it left beside the new', () => {
  const lines = [timed('a', 10, 11.6, 'these are the nights'), timed('b', 11.7, 13, 'that never die')];
  for (const handover of ['flash', 'fade', 'whip', 'circle']) {
    const p = planOf(lines, { handover });
    const [a, b] = p.blocks;
    assert.ok(a.to >= b.from - 1e-9 && a.to <= b.from + p.enter + 1e-9, `${handover}: the old block ends ${a.to}, the new one starts ${b.from}`);
    for (let t = b.from + p.enter; t < b.from + 0.5; t += 1 / FPS) assert.ok(!wordsAt(p, t).some(d => d.block === a), `${handover}: the old block shows at ${t.toFixed(3)}`);
    // the clear is seen: flash is two frames of the accent, the others change the block over frames before the cut
    const during = wordsAt(p, (a.out + a.to) / 2).filter(d => d.block === a);
    assert.ok(during.length, `${handover}: nothing of the old block shows while it clears`);
    if (handover === 'flash') assert.ok(during.every(d => d.flash) && a.to - a.out <= 2 / FPS + 1e-9);
    if (handover === 'fade') assert.ok(during.every(d => d.state.opacity < 1));
    if (handover === 'whip') assert.ok(during.every(d => d.ox !== 0 || a.room === 0));
    if (handover === 'circle') assert.ok(during.every(d => d.radius < Infinity));
  }
});

test('jigsaw-cluster: entrances differ (smear stretches and shifts, pop and slam scale) and stay inside the region', () => {
  const lines = [timed('a', 10, 12, 'i will never forget you')];
  const kinds: Record<string, StylePlan> = {};
  for (const enter of ['smear', 'pop', 'slam']) kinds[enter] = planOf(lines, { enter });
  const at = (p: StylePlan) => {
    const c = p.blocks[0].cells[2];
    return wordsAt(p, c.in + p.enter * 0.25).find(d => d.cell.index === 2)!.state;
  };
  const smear = at(kinds.smear);
  assert.ok(smear.sx > 1.1 && smear.sy === 1 && smear.dx !== 0 && smear.blur > 0);
  const pop = at(kinds.pop);
  assert.ok(pop.sx > 1.05 && pop.sx === pop.sy && pop.dx === 0);
  const slam = at(kinds.slam);
  assert.ok(slam.sx > pop.sx);
  // in a small region every entrance is held inside it
  const small = { x: 810, y: 440, width: 300, height: 200 };
  for (const enter of ['smear', 'pop', 'slam']) {
    const p = planOf(lines, { enter }, manifest(), small);
    for (let t = 9.8; t < 13; t += 1 / FPS / 2)
      for (const b of boxesAt(p, t)) assert.ok(b.x >= small.x - 0.5 && b.x + b.w <= small.x + small.width + 0.5 && b.y >= small.y - 0.5 && b.y + b.h <= small.y + small.height + 0.5, `${enter}: "${b.text}" leaves the region at ${t.toFixed(3)}`);
  }
});

test('jigsaw-cluster: with beats, a word lands on a beat near its sung time; never far from it, never out of order', () => {
  const line = timed('a', 10, 12, 'live a life you will remember');
  const sung = line.words!.map(w => w.start);
  const beats = [9.95, 10.36, 10.75, 11.06, 11.4, 11.71];
  const p = planOf([line], {}, manifest(beats));
  const got = p.blocks[0].cells.sort((a, b) => a.index - b.index).map(c => c.arrive);
  got.forEach((t, i) => {
    assert.ok(Math.abs(t - sung[i]) <= 0.1 + 1e-9, `word ${i} lands ${t}, sung ${sung[i]}`);
    if (i) assert.ok(t > got[i - 1], 'out of order');
  });
  assert.ok(got.some((t, i) => t !== sung[i] && beats.includes(t)), 'no word snapped to a beat');
  // with none (or snap 0), the sung times
  assert.deepEqual(planOf([line]).blocks[0].cells.sort((a, b) => a.index - b.index).map(c => c.arrive), sung);
  assert.deepEqual(planOf([line], { snap: 0 }, manifest(beats)).blocks[0].cells.sort((a, b) => a.index - b.index).map(c => c.arrive), sung);
  assert.equal(snapTo(5, [4.5, 5.04, 6], 0.1), 5.04);
  assert.equal(snapTo(5, [4.5, 6], 0.1), 5);
});

test('jigsaw-cluster: the variants give other looks; a 20-word line in 300 × 200 gets more, smaller cells that do not overlap', () => {
  const lines = verse(4, 2, 5);
  const base = JSON.stringify(planOf(lines).blocks.map(b => b.cells));
  for (const v of VARIANTS) assert.notEqual(JSON.stringify(planOf(lines, v).blocks.map(b => b.cells)), base, `${JSON.stringify(v)} plans the same`);
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const twenty = timed('t', 1, 9, Array.from({ length: 20 }, (_, i) => WORDS[i % WORDS.length]).join(' '));
  const five = timed('f', 1, 9, 'you will always be mine');
  const big = planOf([twenty], {}, manifest(), small).blocks[0];
  const few = planOf([five], {}, manifest(), small).blocks[0];
  assert.equal(big.cells.length, 20);
  const mean = (b: typeof big) => b.cells.reduce((s, c) => s + c.size, 0) / b.cells.length;
  assert.ok(mean(big) < mean(few), 'the long line is not smaller');
  const shown = boxesAt(planOf([twenty], {}, manifest(), small), 8.8);
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) assert.ok(overlap(shown[i], shown[j]) <= 0.05 * Math.min(area(shown[i]), area(shown[j])));
});

test('jigsaw-cluster: its hits are each block\'s first word and its hero words', () => {
  const lines = [timed('a', 10, 12, 'i will never forget you', 'i will never <b>forget</b> you'), timed('b', 13, 14, 'by my side', 'by my <b>side</b>')];
  const hits = hitsOf(planOf(lines));
  assert.deepEqual(
    hits.map(h => [+h.t.toFixed(3), h.strength, h.lineId]),
    [
      [10, 0.5, 'a'],
      [11.2, 1, 'a'],
      [13, 0.5, 'b'],
      [13.667, 1, 'b'],
    ],
  );
});

/** A back-to-back verse: lines `gap` s apart, each next line starting 0.03 s after the last word's end. */
const backToBack = (gap: number, sizes: number[], from = 10) =>
  sizes.map((n, i) => {
    const start = from + i * gap;
    const step = (gap - 0.03) / n;
    const texts = Array.from({ length: n }, (_, w) => WORDS[(i * 5 + w) % WORDS.length]);
    return {
      id: `b${i}`,
      start,
      end: start + gap - 0.03,
      text: texts.join(' '),
      words: texts.map((w, j) => ({ text: w, start: start + j * step, end: start + (j + 1) * step })),
    } as LyricLine;
  });

test('jigsaw-cluster: on a back-to-back verse every block is whole long enough to read, and the type stays within 0.2 s of the voice', () => {
  const sizes = [2, 3, 4, 5, 3, 2, 5, 4, 3, 2];
  for (const gap of [0.55, 0.9, 1.2])
    for (const given of [{}, ...VARIANTS]) {
      const lines = backToBack(gap, sizes);
      const p = planOf(lines, given);
      assert.equal(p.blocks.length, lines.length);
      p.blocks.forEach((b, i) => {
        const line = lines[i];
        const last = i === p.blocks.length - 1;
        // whole (every word in, before its clear) for at least 0.25 s; 0.4 s on the slower lines; its full dwell when nothing follows
        const whole = b.out - b.whole;
        const need = last ? Math.max(1, 0.3 + 0.12 * b.cells.length) : gap >= 0.9 ? 0.4 : 0.25;
        assert.ok(whole >= need - 1e-9, `gap ${gap}, ${b.id}: whole for ${whole.toFixed(3)} s (${JSON.stringify(given)})`);
        for (const c of b.cells) {
          const sungAt = line.words![c.index].start;
          assert.ok(c.arrive >= sungAt - LEAD - 1e-9, `gap ${gap}, "${c.text}" arrives ${(sungAt - c.arrive).toFixed(3)} s before it is sung`);
          assert.ok(c.arrive <= sungAt + LEAD + 1e-9, `gap ${gap}, "${c.text}" arrives ${(c.arrive - sungAt).toFixed(3)} s after it is sung`);
        }
        assert.ok(b.from <= line.start + LEAD + 1e-9, `gap ${gap}, ${b.id} starts ${(b.from - line.start).toFixed(3)} s after its line`);
        // nothing of the old block once the new block's first word is in
        const next = p.blocks[i + 1];
        if (next) assert.ok(b.to <= next.from + p.enter + 1e-9);
      });
    }
});

test('jigsaw-cluster: the smallest word keeps a floor (0.05 of the region, 0.3 of the biggest word) in lines of 3, 12 and 20 words', () => {
  const regions = { full: { x: 0, y: 0, width: 1920, height: 1080 }, half: REGION, small: { x: 810, y: 440, width: 300, height: 200 } };
  for (const [name, region] of Object.entries(regions))
    for (const n of [3, 12, 20])
      for (let s = 0; s < 6; s++) {
        const line = timed('f', 1, 9, Array.from({ length: n }, (_, i) => WORDS[(i + s * 4) % WORDS.length]).join(' '));
        const b = planOf([line], { seed: `s${s}` }, manifest(), region).blocks[0];
        const sizes = b.cells.map(c => c.size);
        const least = Math.min(...sizes);
        assert.ok(least >= 0.3 * Math.max(...sizes) - 1e-6, `${name}, ${n} words: smallest ${least.toFixed(1)} under 0.3 of the biggest`);
        assert.ok(least >= 0.05 * Math.min(region.width, region.height) - 1e-6, `${name}, ${n} words: smallest ${least.toFixed(1)} under the region floor`);
      }
});

test('jigsaw-cluster: a line of 2 or 3 words always shows contrast: the key word 1.6 times the smallest, small words beside it, in order', () => {
  for (const n of [2, 3])
    for (let s = 0; s < 30; s++) {
      const texts = Array.from({ length: n }, (_, i) => WORDS[(s * 3 + i * 5) % WORDS.length]);
      const marked = s % 3 === 0;
      const html = marked ? texts.map((w, i) => (i === s % n ? `<b>${w}</b>` : w)).join(' ') : undefined;
      const line = timed('s', 10, 11.5, texts.join(' '), html);
      const p = planOf([line], { seed: `${s}` });
      const b = p.blocks[0];
      const sizes = b.cells.map(c => c.size);
      // the key word: the marked one, else the longest (the later one on a tie)
      let key = marked ? s % n : 0;
      if (!marked) texts.forEach((w, i) => w.length >= texts[key].length && (key = i));
      const keySize = b.cells.find(c => c.index === key)!.size;
      assert.ok(keySize >= 1.6 * Math.min(...sizes) - 1e-6, `${texts.join(' ')}: key "${texts[key]}" ${keySize.toFixed(0)}, sizes ${sizes.map(x => x.toFixed(0))}`);
      assert.ok(blockReadsInOrder(b), `${texts.join(' ')} (${b.arrangement}) does not read in order`);
      // the cells as laid out (the drawn boxes are these, turned by the block's small tilt)
      assert.equal(boxesAt(p, 11.4).length, n);
      const cells = b.cells;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(overlap(cells[i], cells[j]) < 1e-6, `${texts.join(' ')}: cells overlap`);
    }
});

test('jigsaw-cluster: a line with no mark (or every word marked) has its biggest word as its hero; a marked line its marks', () => {
  const plain = planOf([timed('a', 10, 12, 'a lure for the hollows')]).blocks[0];
  const heroes = plain.cells.filter(c => c.hero);
  assert.equal(heroes.length, 1);
  assert.equal(heroes[0].size, Math.max(...plain.cells.map(c => c.size)));
  const all = planOf([timed('a', 10, 12, 'a lure', '<b>a lure</b>')]).blocks[0];
  assert.equal(all.cells.filter(c => c.hero).length, 1);
  const marked = planOf([timed('a', 10, 12, 'a lure for the hollows', 'a lure for the <b>hollows</b>')]).blocks[0];
  assert.deepEqual(marked.cells.filter(c => c.hero).map(c => c.text), ['HOLLOWS']);
});
