// colour-cycle's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/colour-cycle/options.ts';
import { luminance, MIN_LUMINANCE, PALETTES, paletteFor } from '../../src/typokinetics/colour-cycle/palette.ts';
import { boxesAt, colourAt, plan, screensAt } from '../../src/typokinetics/colour-cycle/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// the member clips' looks: the default is the sentence flipping colour (3ad03c44622f); the others are reached by these
const PASTEL = { palette: 'pastel', step: { seconds: 0 }, slide: 'up', exit: 'fade' }; // cb937a127ded: a pastel screen a line
const GLOW_PULSE = { mode: 'pulse', palette: 'glow', glow: { on: true }, slide: 'none', enter: 'fade' }; // b6d2641a8027
const GHOSTS = { palette: 'mono', step: { seconds: 0 }, enter: 'ghosts', enterTime: 0.5, exit: 'ghosts', exitTime: 0.5, slide: 'none' }; // 67d6c2577654
const BEAT = { step: { on: 'beat' } };
conform('colour-cycle', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: [PASTEL, GLOW_PULSE, GHOSTS, BEAT] });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (beats: number[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration: 30 } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(), region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });
const coloursAtT = (p: ReturnType<typeof planOf>, t: number, name = 'hot') => {
  const s = p.screens[0];
  return colourAt(s, p.options, paletteFor(name, undefined, s.seed), t).colour;
};

test('colour-cycle: the whole line shows at once, as soon as it starts, with every word in it', () => {
  const p = planOf([line('a', 2, 5, 'the score is only half the story')]);
  assert.deepEqual(boxesAt(p, 1.9), []);
  const boxes = boxesAt(p, 2.1);
  assert.equal(boxes.map(b => b.text).join(' '), 'THE SCORE IS ONLY HALF THE STORY');
  assert.ok(boxes.length >= 2, 'a sentence is set in more than one row');
});

test('colour-cycle: rows are fitted to the width, centred, and a long line is smaller than a short one', () => {
  const short = boxesAt(planOf([line('a', 0, 3, 'hold')]), 1.5);
  const long = boxesAt(planOf([line('a', 0, 3, 'every window holds a spark that we carry home')]), 1.5);
  assert.ok(Math.max(...short.map(b => b.h)) >= Math.min(...long.map(b => b.h)));
  assert.ok(Math.min(...long.map(b => b.h)) < 250, 'a long line has smaller rows than the biggest');
  for (const b of long) {
    const mid = b.x + b.w / 2;
    assert.ok(Math.abs(mid - (REGION.x + REGION.width / 2)) < 2, 'a row is centred in the region');
  }
  // every row of a two-row sentence nearly fills the width
  const two = boxesAt(planOf([line('a', 0, 3, 'the score is only half the story')]), 1.5);
  const widest = Math.max(...two.map(b => b.w));
  for (const b of two) assert.ok(b.w > widest * 0.6, `"${b.text}" is much narrower than the widest row`);
});

/** The colours seen, and the times they change, over [from, to) of a line, at each frame of 30 fps. */
const watch = (p: ReturnType<typeof planOf>, from: number, to: number) => {
  const s = p.screens[0];
  const cols = paletteFor(p.options.palette, undefined, s.seed);
  const seen: string[] = [];
  const changes: number[] = [];
  for (let t = from; t < to; t += 1 / 30) {
    const c = colourAt(s, p.options, cols, t).colour;
    if (seen.length && c !== seen[seen.length - 1]) changes.push(t);
    seen.push(c);
  }
  return { colours: new Set(seen).size, changes };
};

test('colour-cycle: at the default the colour steps through a verse line, a hard change about twice a second', () => {
  for (const [len, least] of [[0.6, 2], [0.9, 2], [1.2, 3]] as const) {
    const p = planOf([line('a', 1, 1 + len, 'a verse line')]);
    assert.ok(watch(p, 1.01, 1 + len).colours >= least, `${len} s line shows fewer than ${least} colours`);
  }
  const held = watch(planOf([line('a', 1, 4, 'whole line')]), 1.01, 3.9);
  assert.ok(held.colours >= 5, 'a long line steps through several colours');
  for (let i = 1; i < held.changes.length; i++) assert.ok(held.changes[i] - held.changes[i - 1] >= 0.33, 'two changes closer than 0.33 s');
  assert.ok(held.changes[0] - 1 < 0.35, 'the first change comes about 0.3 s after the line arrives');
});

test('colour-cycle: the fast step is still there as an option', () => {
  const fast = watch(planOf([line('a', 1, 4, 'whole line')], { step: { seconds: 0.1 } }), 1.01, 3.9);
  assert.ok(fast.changes.length >= 15);
});

test('colour-cycle: on the beat no two changes are closer than 0.33 s, whatever the beats; a line with no beat in it still changes colour', () => {
  for (const gap of [0.25, 0.3, 0.5]) {
    const beats = Array.from({ length: 80 }, (_, i) => 0.2 + i * gap);
    const w = watch(planOf([line('a', 1, 5, 'on the beat')], BEAT, manifestOf(beats)), 1.01, 4.9);
    assert.ok(w.changes.length >= 3, `beats ${gap} s apart: the colour barely changes`);
    for (let i = 1; i < w.changes.length; i++) assert.ok(w.changes[i] - w.changes[i - 1] >= 0.33, `beats ${gap} s apart: changes ${(w.changes[i] - w.changes[i - 1]).toFixed(2)} s apart`);
  }
  const none = watch(planOf([line('a', 20, 24, 'on the beat')], BEAT, manifestOf(Array.from({ length: 30 }, (_, i) => i * 0.5))), 20.01, 23.9);
  assert.ok(none.colours >= 3, 'a line with close beats elsewhere but none inside its time never changes colour');
  assert.ok(watch(planOf([line('a', 1, 4, 'x')], BEAT), 1.01, 3.9).colours >= 3);
});

test('colour-cycle: step.seconds 0 holds one colour a line; a slower step changes less often', () => {
  const still = planOf([line('a', 1, 4, 'whole line')], { step: { seconds: 0 } });
  assert.equal(new Set([1.2, 2, 3, 3.8].map(t => coloursAtT(still, t))).size, 1);
  const slow = planOf([line('a', 1, 4, 'whole line')], { step: { seconds: 1 } });
  assert.equal(new Set([1.2, 2.2, 3.2].map(t => coloursAtT(slow, t))).size, 3);
});

test('colour-cycle: on the beat the colour steps at each beat when they are close; sparse beats keep the steady speed', () => {
  const beats = Array.from({ length: 20 }, (_, i) => 1.3 + i * 0.5);
  const p = planOf([line('a', 1, 6, 'on the beat')], BEAT, manifestOf(beats));
  assert.ok(p.screens[0].beats);
  assert.equal(coloursAtT(p, 1.4), coloursAtT(p, 1.7));
  assert.notEqual(coloursAtT(p, 1.7), coloursAtT(p, 1.9));
  const slow = planOf([line('a', 1, 6, 'on the beat')], BEAT, manifestOf(Array.from({ length: 10 }, (_, i) => i * 1.5)));
  assert.equal(slow.screens[0].beats, null, 'beats 1.5 s apart are too far apart');
  assert.notEqual(coloursAtT(slow, 1.2), coloursAtT(slow, 1.35));
  const none = planOf([line('a', 1, 6, 'on the beat')], BEAT);
  assert.equal(none.screens[0].beats, null);
});

test('colour-cycle: the same line always gets the same palette; other lines get other ones', () => {
  const a = (text: string) => planOf([line('a', 0, 3, text)]).screens[0].seed;
  assert.equal(a('same words'), a('same words'));
  const palettes = new Set(Array.from({ length: 20 }, (_, i) => paletteFor('mixed', undefined, a(`line number ${i}`)).join()));
  assert.ok(palettes.size >= 6, `${palettes.size} different palettes in 20 lines`);
  assert.notEqual(planOf([line('a', 0, 3, 'same')], { seed: 'x' }).screens[0].seed, planOf([line('a', 0, 3, 'same')], { seed: 'y' }).screens[0].seed);
});

test('colour-cycle: every colour of every palette reads on a dark picture, and the video\'s dark colours are lifted', () => {
  for (const [name, list] of Object.entries(PALETTES)) for (const c of list) assert.ok(luminance(c) >= MIN_LUMINANCE, `${name} ${c} is too dark (${luminance(c).toFixed(2)})`);
  for (let seed = 0; seed < 30; seed++)
    for (const c of paletteFor('mixed', { word: '#202020', accent: '#330044', hero: '#002266' }, seed * 7919)) assert.ok(luminance(c) >= MIN_LUMINANCE, `${c} is too dark`);
  assert.deepEqual(paletteFor('video', { word: '#ffffff', accent: '#ff3b5c', hero: '#35f08a' }, 0).sort(), ['#35f08a', '#ff3b5c', '#ffffff']);
});

test('colour-cycle: a pulse blends smoothly between the palette\'s colours, and its glow breathes', () => {
  const p = planOf([line('a', 1, 4, 'pulse')], GLOW_PULSE);
  const s = p.screens[0];
  const cols = paletteFor('glow', undefined, s.seed);
  const seen = new Set<string>();
  const glows: number[] = [];
  for (let t = 1.1; t < 3.8; t += 1 / 30) {
    const c = colourAt(s, p.options, cols, t);
    seen.add(c.colour);
    glows.push(c.glow);
  }
  assert.ok(seen.size > 12, 'a blend passes through many colours');
  assert.ok(Math.max(...glows) - Math.min(...glows) > 0.4);
});

test('colour-cycle: a short line holds about a second, hold lengthens it, and the next line cuts it', () => {
  const alone = planOf([line('a', 2, 2.4, 'go')]);
  assert.equal(boxesAt(alone, 3.1).length, 1, 'still there 1.1 s in');
  assert.deepEqual(boxesAt(alone, 3.5), []);
  const held = planOf([line('a', 2, 2.4, 'go')], { hold: 0.9 });
  assert.equal(boxesAt(held, 3.5).length, 1);
  const two = planOf([line('a', 1, 2, 'first'), line('b', 1.5, 3, 'second')]);
  for (let t = 0; t < 5; t += 0.05) assert.ok(new Set(boxesAt(two, t).map(b => b.text)).size <= 1, `two lines at ${t.toFixed(2)} s`);
  assert.equal(boxesAt(two, 1.4)[0].text, 'FIRST');
  assert.equal(boxesAt(two, 1.6)[0].text, 'SECOND');
});

test('colour-cycle: it arrives with a slight slide that ends before the line is read', () => {
  const p = planOf([line('a', 2, 5, 'slide in')]);
  const early = boxesAt(p, 2.03)[0];
  const late = boxesAt(p, 3)[0];
  assert.ok(early.x < late.x, 'it starts to the left and moves right');
  assert.ok(late.x - early.x < 40, 'a slight slide');
  const up = planOf([line('a', 2, 5, 'slide in')], { slide: 'up' });
  assert.ok(boxesAt(up, 2.03)[0].y > boxesAt(up, 3)[0].y);
  const none = planOf([line('a', 2, 5, 'slide in')], { slide: 'none' });
  assert.equal(boxesAt(none, 2.03)[0].x, boxesAt(none, 3)[0].x);
});

test('colour-cycle: the ghosts look and the fade each leave the line over their time, after it has been read', () => {
  for (const exit of ['fade', 'ghosts']) {
    const p = planOf([line('a', 1, 2, 'read me')], { exit, exitTime: 0.4 });
    const s = p.screens[0];
    assert.ok(s.end > s.until, 'it leaves after its dwell, not out of it');
    assert.equal(screensAt(p, s.until - 0.01)[0].presence, 1);
    assert.ok(screensAt(p, s.until + 0.2)[0].presence < 1);
    assert.deepEqual(screensAt(p, s.end + 0.01), []);
  }
});

test('colour-cycle: a 20-word line fits a 300 x 200 region, in rows no smaller than a few pixels', () => {
  const words = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ');
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const boxes = boxesAt(planOf([line('a', 0, 9, words)], {}, manifestOf(), small), 4);
  assert.ok(boxes.length >= 2);
  assert.ok(Math.min(...boxes.map(b => b.h)) >= 6, 'rows are readable');
});

test('colour-cycle: every look is a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'one sentence for each look')];
  const colourAtMid = (opts: unknown) => {
    const p = planOf(lines, opts);
    return colourAt(p.screens[0], p.options, paletteFor(p.options.palette, undefined, p.screens[0].seed), 2.05).colour + JSON.stringify(boxesAt(p, 1.05));
  };
  const base = colourAtMid({});
  for (const v of [PASTEL, GLOW_PULSE, GHOSTS]) assert.notEqual(colourAtMid(v), base);
});
