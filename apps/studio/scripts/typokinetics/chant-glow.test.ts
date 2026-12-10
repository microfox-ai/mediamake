// chant-glow's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/chant-glow/options.ts';
import { boxesAt, plan, screenAt, wordAt, type StylePlan } from '../../src/typokinetics/chant-glow/plan.ts';
import { DUST_EARLY, DUST_TAIL, dustAt, dustLive, grainsOf } from '../../src/typokinetics/chant-glow/dust.ts';
import { conform, partBound, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// variants: the looks other than the default. Words that only light as they are sung (nothing at rest), a long lead
// with no dust and no hold, and fades and swaps of nothing (every handover a cut).
conform('chant-glow', { plan, boxesAt, optionsOf, DEFAULTS }, {
  variants: [{ rest: 0 }, { screen: { lead: 1.5, hold: 0 }, dust: { on: false } }, { screen: { fadeIn: 0, fadeOut: 0, swap: 0 }, fade: 0 }],
});

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
/** A line with its words `step` apart from `start`, or with the given word times. */
const line = (id: string, start: number, text: string, step = 0.4, metadata?: Record<string, unknown>): LyricLine => {
  const words = text.split(/\s+/).map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + step * 0.85 }));
  return { id, text, start, end: words.at(-1)!.end, words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest: Manifest = MANIFEST) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });
/** Each word's opacity on the screen that shows it at t (0 when none does), by the word's text. */
const shown = (p: StylePlan, t: number) =>
  Object.fromEntries(p.screens.flatMap(s => (screenAt(s, t) > 0 ? s.words.map(w => [w.text, wordAt(p, s, w, t).opacity] as const) : [])));

test('chant-glow: a word stands at half before it is sung, lights to full as it is sung and glows, then the line eases back to half', () => {
  const p = planOf([line('a', 2, 'shri ram jai ram')]);
  const s = p.screens[0];
  const [w0, , , w3] = s.words;
  assert.ok(s.from <= 2 - 0.1 && s.from >= 0, 'up before its first word');
  // fully up to rest by its first word, and the last word still at rest
  assert.ok(Math.abs(wordAt(p, s, w3, 1.95).opacity - 0.5) < 1e-9);
  assert.ok(Math.abs(wordAt(p, s, w0, 1.9).opacity - 0.5) < 1e-9, 'at rest a moment before it is sung');
  assert.ok(wordAt(p, s, w0, 2.3).opacity > 0.99, 'lit once its fade is over');
  assert.ok(wordAt(p, s, w3, 2.3).opacity < 0.51, 'a later word still at rest');
  // the glow swells as it is sung and settles to the lit glow
  const swell = wordAt(p, s, w0, 2.14).glow;
  const settled = wordAt(p, s, w0, 3).glow;
  assert.ok(swell > settled && Math.abs(settled - DEFAULTS.glow.lit) < 0.02, `swell ${swell}, settled ${settled}`);
  // the last word is sung at 3.2: lit until 3.2 + dim.after, back at half 0.4 s later
  assert.ok(wordAt(p, s, w0, 4.5).opacity > 0.99);
  assert.ok(Math.abs(wordAt(p, s, w0, 3.2 + 1.4 + 0.41).opacity - 0.5) < 1e-6);
  assert.equal(wordAt(p, s, w0, 3.2 + 1.4 + 0.41).glow, 0);
});

test('chant-glow: the same line again takes over with a cut that does not show: it is back at half just before, and never dips', () => {
  const a = line('a', 2, 'shri ram jai ram jai jai ram', 0.35, { htmlText: 'shri ram jai ram<br/>jai jai ram' });
  const b = line('b', a.end + 0.35, 'shri ram jai ram jai jai ram', 0.35, { htmlText: 'shri ram jai ram<br/>jai jai ram' });
  const p = planOf([a, b]);
  const [sa, sb] = p.screens;
  assert.equal(sa.key, sb.key, 'the two screens look the same');
  assert.equal(sa.to, sb.from, 'one hands over to the other');
  assert.ok(Math.abs(sa.to - (b.start - 0.1)) < 1e-9, 'a tenth of a second before the next first word');
  assert.equal(sa.fadeOut, 0);
  assert.equal(sb.fadeIn, 0);
  // around the cut, every word shows at half or more on one screen or the other, and just before it all are at half
  for (let t = sa.to - 0.6; t < sa.to + 0.3; t += 1 / 30) for (const [text, op] of Object.entries(shown(p, t))) assert.ok(op >= 0.5 - 1e-9, `${text} at ${op} at ${t.toFixed(3)} s`);
  for (const op of Object.values(shown(p, sa.to - 0.01))) assert.ok(Math.abs(op - 0.5) < 1e-3, `${op} just before the cut`);
  // two rows, as the htmlText breaks them
  assert.equal(new Set(sa.words.map(w => w.y)).size, 2);
  assert.deepEqual(
    sa.words.filter(w => w.y === sa.words[0].y).map(w => w.text),
    ['shri', 'ram', 'jai', 'ram'],
  );
});

test('chant-glow: another line replaces the one before with a short fade, never both at once', () => {
  const p = planOf([line('a', 2, 'carry the flame'), line('b', 3.6, 'across the night')]);
  const [sa, sb] = p.screens;
  assert.notEqual(sa.key, sb.key);
  assert.equal(sa.to, sb.from);
  assert.equal(sa.fadeOut, DEFAULTS.screen.swap);
  assert.equal(sb.fadeIn, DEFAULTS.screen.swap);
  for (let t = 1; t < 7; t += 1 / 30) assert.ok(!(screenAt(sa, t) > 0 && screenAt(sb, t) > 0), `both at ${t.toFixed(2)} s`);
});

test('chant-glow: with a gap after it, a line stays at half for its hold and fades away; the next comes up out of the gap by its first word', () => {
  const p = planOf([line('a', 2, 'light the lamp'), line('b', 12, 'and let it glow')]);
  const [sa, sb] = p.screens;
  const aEnd = 2 + 0.8 + 0.34;
  assert.ok(Math.abs(sa.to - (aEnd + DEFAULTS.screen.hold)) < 1e-9);
  assert.ok(Math.abs(sa.fadeOut - DEFAULTS.screen.fadeOut) < 1e-9);
  assert.deepEqual(boxesAt(p, 7), [], 'nothing in the gap');
  assert.ok(Math.abs(sb.from - (12 - DEFAULTS.screen.lead)) < 1e-9);
  assert.equal(screenAt(sb, 12 - 0.1), 1, 'fully up a tenth of a second before its first word');
});

test('chant-glow: a word drawn is the word, without the punctuation at its ends', () => {
  const p = planOf([line('a', 1, '"Light it!" श्री राम।')]);
  assert.deepEqual(
    p.screens[0].words.map(w => w.text),
    ['Light', 'it', 'श्री', 'राम'],
  );
});

test('chant-glow: the dust condenses into its letters as the word is sung, a few grains drift off, and it is gone after', () => {
  const points = Array.from({ length: 40 }, (_, i) => ({ x: (i % 10) * 8, y: Math.floor(i / 10) * 8 }));
  const grains = grainsOf(points, 'seed', 92, 0.2);
  assert.deepEqual(grainsOf(points, 'seed', 92, 0.2), grains, 'the same seed gives the same grains');
  const word = { x: 100, y: 200, w: 80, start: 5 };
  const dust = DEFAULTS.dust;
  assert.deepEqual(dustAt(grains, word, dust, 5 - DUST_EARLY - 0.01), [], 'nothing before it sets off');
  // mid-sweep: the left grains set off before the right ones
  const mid = dustAt(grains, word, dust, 5 - DUST_EARLY + 0.12);
  assert.ok(mid.length > 0 && mid.length < grains.length);
  // once every grain has landed: only the strays show, drifting off
  const after = dustAt(grains, word, dust, 5 - DUST_EARLY + dust.sweep + 0.05 + dust.settle + 0.05);
  assert.equal(after.length, grains.filter(g => g.stray).length);
  assert.ok(after.every(d => d.warm));
  assert.equal(dustLive(5, dust, 5 - DUST_EARLY + dust.sweep + dust.settle + DUST_TAIL), false);
  assert.deepEqual(dustAt(grains, word, dust, 5 - DUST_EARLY + dust.sweep + 0.05 + dust.settle + DUST_TAIL), []);
  assert.equal(dustLive(5, { ...dust, on: false }, 5), false, 'no dust when it is off');
});

// the two timing rules (plan.ts says them): conform checks both on its made-up songs; these are the style's own cases
test('chant-glow: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is on time and the run ends as a lone line does', () => {
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems({ plan, boxesAt, optionsOf }, {}, fps), [], `${fps} fps`);
});

test("chant-glow: the part bound: a line has gone 0.2 s and a frame before another part's next line, and comes up only once its part's window opens", () => {
  const lines = [line('a', 1, 'held by this part'), line('b', 3.5, 'sung by the other part'), line('c', 6, 'this part again')];
  const own = [lines[0], lines[2]];
  const p = planOf(own, { screen: { hold: 2, lead: 1 } }, { ...MANIFEST, lyrics: lines });
  assert.equal(boxesAt(p, 3.2).length, 4, 'still there 0.3 s before the other line');
  for (let f = Math.ceil((3.5 - 0.2 - 1 / 30) * 30); f < (6 - 0.2 - 1 / 30) * 30 - 1e-6; f++) assert.deepEqual(boxesAt(p, f / 30), [], `${(f / 30).toFixed(2)} s`);
  assert.ok(boxesAt(p, 5.95).length > 0, 'this part again, before its first word');
  // with no other part (the song's lines are its own), the hold runs its time
  const alone = planOf(own, { screen: { hold: 2 } }, { ...MANIFEST, lyrics: own });
  assert.equal(boxesAt(alone, 4).length, 4);
  // and on the made-up songs split every line and every two lines, before the shelf's windows are applied
  assert.deepEqual(partBound({ plan, boxesAt, optionsOf }, {}, true).problems, []);
});
