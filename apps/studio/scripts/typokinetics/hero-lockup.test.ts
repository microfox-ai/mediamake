// hero-lockup's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/hero-lockup/options.ts';
import { boxesAt, heroColourOf, heroIn, liveAt, marksOf, MIN_UP, phrasesOf, plan, resolve, shapesAt, DEFAULT_HERO, type StylePlan } from '../../src/typokinetics/hero-lockup/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (25f8a6f4033e is the default): one a row of the member →
// setting table in the report; the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // e2726e18535f: the key word alone, the small words on cards of their own, quieter, condensed italic
  { split: 'apart', hero: { font: 'Barlow Condensed', weight: 800, italic: true }, filler: { font: 'Barlow Condensed', weight: 600, italic: true, opacity: 0.7 } },
  // ace7771a91d9: a word a card, the key word huge and glowing, cut to the next, a stronger creeping zoom
  { split: 'word', handover: 'cut', push: 0.1, hero: { font: 'Montserrat', weight: 900, colour: '#ffd21f', glow: true }, filler: { font: 'Montserrat', weight: 700 } },
  // b3de9e5906f2: a small line on top of one big word, centred, a colour shape wipes to the next
  { place: 'stack', handover: 'wipe', hero: { font: 'Anton', weight: 400 }, filler: { font: 'Archivo Black', weight: 400, ratio: 0.3 } },
  // 25f8a6f4033e's other moments: small words beside the key word (HARD TO beside its word)
  { place: 'beside' },
];

conform('hero-lockup', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const FPS = 30;
/** A line, its words timed evenly over its time (or not timed at all). */
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
const steps = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
const heroBox = (p: StylePlan, t: number) => {
  const live = liveAt(p, t);
  return live.flatMap(({ lockup }) => lockup.pieces.filter(x => x.hero).map(x => x.text));
};

test('hero-lockup: the hero is the marked word, else the longest word that is not a small one (a later one on a tie)', () => {
  const words = 'I get so overwhelmed by it'.split(' ');
  assert.equal(heroIn(words, words.map(() => false), 0, words.length, 'marks'), 3);
  const marked = marksOf(line('a', 0, 2, words.join(' '), true, { htmlText: 'I <b>get</b> so overwhelmed by it' }), words);
  assert.equal(heroIn(words, marked, 0, words.length, 'marks'), 1);
  assert.equal(heroIn(words, marked, 0, words.length, 'longest'), 3);
  // a line whose words are all marked counts as having none
  const all = marksOf(line('b', 0, 2, 'go now', true, { htmlText: '<b>go now</b>' }), ['go', 'now']);
  assert.deepEqual(all, [false, false]);
  // a tie: the later word
  assert.equal(heroIn(['make', 'take'], [false, false], 0, 2, 'marks'), 1);
  // only small words: the longest of them
  assert.equal(heroIn(['in', 'the'], [false, false], 0, 2, 'marks'), 1);
});

test('hero-lockup: a line of up to five words is one lockup; a longer one is cut into phrases of 1 to 5', () => {
  assert.deepEqual(phrasesOf('makes it hard to breathe'.split(' '), [false, false, false, false, false]), [[0, 5]]);
  const long = 'and I keep on running through the burning night until the morning finds me here'.split(' ');
  const cut = phrasesOf(long, long.map(() => false));
  assert.ok(cut.length >= 3, `${cut.length} phrases`);
  for (const [a, b] of cut) assert.ok(b - a >= 1 && b - a <= 5, `a phrase of ${b - a}`);
  assert.equal(cut[0][0], 0);
  assert.equal(cut.at(-1)![1], long.length);
  // a comma is a place to cut, not to cross
  const comma = 'hold me close, never let me go tonight'.split(' ');
  assert.ok(phrasesOf(comma, comma.map(() => false)).some(([, b]) => b === 3), JSON.stringify(phrasesOf(comma, comma.map(() => false))));
});

test('hero-lockup: the hero is huge and the small words tiny, never under the floor, in reading order round it', () => {
  const p = planOf([line('a', 1, 3, 'I get overwhelmed')]);
  const [l] = p.lockups;
  const hero = l.pieces.find(x => x.hero)!;
  const small = l.pieces.filter(x => !x.hero);
  assert.equal(hero.text, 'OVERWHELMED');
  assert.equal(small.map(x => x.text).join(' '), 'I GET');
  for (const s of small) {
    assert.ok(s.size >= 0.045 * Math.min(REGION.width, REGION.height) - 1e-6, `small words ${s.size} px`);
    assert.ok(s.size >= 0.22 * hero.size - 1e-6);
    assert.ok(s.size <= 0.5 * hero.size, 'the small words are plainly small');
    // before the hero: above it, starting at its left edge
    assert.ok(s.y + s.size <= hero.y + 0.5 * hero.size);
    assert.ok(Math.abs(s.x - hero.x) < 1);
  }
  // after the hero: below it, ending at its right edge
  const q = planOf([line('b', 1, 3, 'breathe with me')]).lockups[0];
  const h2 = q.pieces.find(x => x.hero)!;
  assert.equal(h2.text, 'BREATHE');
  const after = q.pieces.find(x => !x.hero)!;
  assert.ok(after.y >= h2.y + 0.5 * h2.size);
  assert.ok(Math.abs(after.x + after.w - (h2.x + h2.w)) < 1);
  // a long hero gets smaller to fit the width, and the small words keep their floor
  const longHero = planOf([line('c', 1, 3, 'so incomprehensibilities')]).lockups[0].pieces;
  const lh = longHero.find(x => x.hero)!;
  assert.ok(lh.x >= REGION.x && lh.x + lh.w <= REGION.x + REGION.width);
  assert.ok(longHero.find(x => !x.hero)!.size >= 0.045 * 960 - 1e-6);
});

test('hero-lockup: beside and stack place the small words to the sides, or centred above and below', () => {
  const beside = planOf([line('a', 1, 3, 'hard to breathe again')], { place: 'beside' }).lockups[0].pieces;
  const h = beside.find(x => x.hero)!;
  assert.equal(h.text, 'BREATHE');
  assert.ok(beside.filter(x => !x.hero && x.text === 'HARD TO').every(x => x.x + x.w <= h.x));
  assert.ok(beside.filter(x => !x.hero && x.text === 'AGAIN').every(x => x.x >= h.x + h.w));
  const stack = planOf([line('b', 1, 3, 'show up for yourself')], { place: 'stack' }).lockups[0].pieces;
  const sh = stack.find(x => x.hero)!;
  const row = stack.find(x => !x.hero)!;
  assert.equal(row.text, 'SHOW UP FOR');
  assert.ok(Math.abs(row.x + row.w / 2 - (sh.x + sh.w / 2)) < 1, 'centred above');
  assert.ok(row.y < sh.y);
});

test('hero-lockup: each lockup appears whole as its first word is sung and holds until the next arrives', () => {
  const l = line('a', 2, 6, 'and I keep on running through the burning night until the morning finds me');
  const p = planOf([l]);
  assert.ok(p.lockups.length >= 3);
  for (let i = 0; i < p.lockups.length; i++) {
    const k = p.lockups[i];
    // whole (every piece) once its pass in is over, until the next one's pass begins
    const settled = k.inPass ? k.inPass.to : k.at;
    for (const t of steps(settled + 1e-6, k.exitFrom)) {
      const texts = boxesAt(p, t).map(b => b.text);
      assert.deepEqual(texts.sort(), k.pieces.map(x => x.text).sort(), `lockup ${i} at ${t.toFixed(2)} s`);
    }
    if (i + 1 < p.lockups.length) assert.equal(k.exitFrom, p.lockups[i + 1].at, 'it holds until the next arrives');
    assert.ok(k.to - k.at >= MIN_UP - 1e-9, `lockup ${i} is up ${(k.to - k.at).toFixed(2)} s`);
  }
});

test('hero-lockup: a short phrase with no lockup after it holds for its reading time (about a second)', () => {
  const p = planOf([line('a', 2, 2.4, 'light it')]);
  const [k] = p.lockups;
  assert.ok(k.exitFrom - k.at >= 1 - 1e-9, `held ${(k.exitFrom - k.at).toFixed(2)} s`);
  assert.ok(boxesAt(p, 2.9).length);
  assert.deepEqual(boxesAt(p, 4.2), []);
});

test('hero-lockup: pieces too quick to be read on their own are joined', () => {
  // six words in 0.9 s: two phrases would be up under MIN_UP each... joined into one
  const p = planOf([line('a', 1, 1.4, 'we run before the thunder calls')]);
  assert.equal(p.lockups.length, 1);
  const w = planOf([line('b', 1, 1.6, 'we run before the thunder calls')], { split: 'word' });
  for (let i = 0; i + 1 < w.lockups.length; i++) assert.ok(w.lockups[i + 1].at - w.lockups[i].at >= MIN_UP - 1e-9);
});

test('hero-lockup: the handover is one pass of a few frames; nothing of the old lockup is left after it', () => {
  for (const handover of ['whip', 'wipe', 'cut'] as const) {
    const p = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')], { handover });
    const [a, b] = p.lockups;
    if (handover === 'cut') {
      assert.equal(a.to, b.at);
      assert.equal(b.inPass, null);
    } else {
      assert.ok(a.outPass && b.inPass === a.outPass, 'one pass takes the old off and brings the new in');
      const len = a.outPass!.to - a.outPass!.from;
      assert.ok(len >= 2 / FPS - 1e-9 && len <= 5 / FPS + 1e-9, `${handover}: a pass of ${(len * FPS).toFixed(1)} frames`);
    }
    for (const t of steps(a.to, b.to)) assert.ok(!boxesAt(p, t).some(x => /OVERWHELMED|GET/.test(x.text)), `${handover}: the old lockup at ${t.toFixed(3)} s`);
  }
});

test('hero-lockup: the whip moves sideways with a blur and the wipe shape shows only in its pass', () => {
  const p = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')]);
  const pass = p.lockups[0].outPass!;
  const mid = (pass.from + pass.to) / 2;
  const live = liveAt(p, mid);
  assert.equal(live.length, 2, 'both mid-pass');
  for (const { pose } of live) {
    assert.ok(Math.abs(pose.dx) > 10, 'moved sideways');
    assert.ok(Math.abs(pose.smear) > 5, 'with a blur');
  }
  const w = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')], { handover: 'wipe' });
  const wp = w.lockups[0].outPass!;
  assert.ok(shapesAt(w, (wp.from + wp.to) / 2).length, 'the shape in the pass');
  assert.deepEqual(shapesAt(w, 1.5), [], 'no shape while it holds');
  assert.deepEqual(shapesAt(planOf([line('a', 1, 2, 'x y')]), 1.01), [], 'the whip draws no shape');
});

test('hero-lockup: it grows slowly while it holds, a few percent', () => {
  const p = planOf([line('a', 1, 4, 'makes it hard')]);
  const [k] = p.lockups;
  const early = liveAt(p, k.inPass!.to + 0.01)[0].pose.scale;
  const late = liveAt(p, k.exitFrom - 0.01)[0].pose.scale;
  assert.ok(late > early && late - early <= 0.05 + 1e-9, `${early} to ${late}`);
  const still = planOf([line('a', 1, 4, 'makes it hard')], { push: 0 });
  assert.equal(liveAt(still, 3)[0].pose.scale, 1);
});

test('hero-lockup: each variant plans differently from the default', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed tonight'), line('b', 3.5, 6, 'makes it hard to breathe')];
  const base = JSON.stringify(planOf(lines).lockups.map(k => k.pieces));
  for (const v of VARIANTS) {
    const p = planOf(lines, v);
    assert.notEqual(JSON.stringify(p.lockups.map(k => k.pieces)) + JSON.stringify(resolve(v)), base + JSON.stringify(resolve({})), JSON.stringify(v));
  }
  // word: one card a word; apart: the hero alone
  assert.equal(planOf([line('a', 1, 3, 'I get overwhelmed')], { split: 'word' }).lockups.length, 3);
  const apart = planOf([line('a', 1, 3, 'I get overwhelmed tonight')], { split: 'apart' });
  assert.deepEqual(
    apart.lockups.map(k => k.pieces.map(x => x.text).join('|')),
    ['I GET', 'OVERWHELMED', 'TONIGHT'],
  );
  assert.equal(heroBox(apart, apart.lockups[1].at + 0.3)[0], 'OVERWHELMED');
});

test("hero-lockup: the hero has a colour of the style's own when the video passes none", () => {
  const o = resolve({});
  assert.equal(heroColourOf(o), DEFAULT_HERO);
  assert.notEqual(DEFAULT_HERO.toLowerCase(), '#ffffff');
  assert.equal(heroColourOf(o, { hero: '#00ff88' }), '#00ff88');
  assert.equal(heroColourOf(resolve({ hero: { colour: '#123456' } }), { hero: '#00ff88' }), '#123456');
});

test('hero-lockup: a wrong value falls back to the default look', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed')];
  const base = JSON.stringify(planOf(lines).lockups);
  assert.equal(JSON.stringify(planOf(lines, { split: 'nope', place: 7, handover: null, filler: { ratio: 'x' } }).lockups), base);
  // a ratio below the floor is held at it
  assert.equal(resolve({ filler: { ratio: 0.05 } }).filler.ratio, 0.22);
});
