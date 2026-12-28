// strike-impact's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/strike-impact/options.ts';
import { boxesAt, hitsOf, plan, posesAt } from '../../src/typokinetics/strike-impact/plan.ts';
import { conform, partBound, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// variants: the block at the bottom and at the top, the words as written, a harder strike, no strike at all
conform(
  'strike-impact',
  { plan, boxesAt, optionsOf, DEFAULTS },
  { variants: [{ place: 'bottom' }, { place: 'top' }, { caps: false, small: 0.6 }, { strike: { from: 2.4, time: 0.3 }, fade: 0.4 }, { strike: { from: 1, squash: 0, settle: 0, blur: 0, flash: 0 }, fade: 0, lead: 0 }] },
);

// the style's own cases
const REGION = { x: 0, y: 0, width: 1920, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
/** A line with its words `gap` seconds apart from `start`. */
const line = (id: string, start: number, text: string, htmlText?: string, gap = 0.3): LyricLine => {
  const texts = text.split(/\s+/);
  const words = texts.map((word, i) => ({ text: word, start: +(start + i * gap).toFixed(3), end: +(start + i * gap + 0.25).toFixed(3) }));
  return { id, start, end: words.at(-1)!.end, text, words, ...(htmlText && { metadata: { htmlText } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest: Manifest = MANIFEST) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });

test('strike-impact: the marked words are the heroes, big and in line with the small running words, on one baseline', () => {
  // a hero small enough for the stand-in measure to keep the clause on one row
  const p = planOf([line('a', 2, 'hear the thunder call', 'hear the <b>thunder</b> call')], { size: 0.2 });
  const [screen] = p.screens;
  assert.deepEqual(screen.words.map(word => `${word.big ? 'HERO' : 'small'} ${word.text}`), ['small HEAR', 'small THE', 'HERO THUNDER', 'small CALL']);
  const baselines = new Set(screen.words.map(word => Math.round(word.y + word.h)));
  assert.equal(baselines.size, 1, 'one row, one baseline');
  const hero = screen.words.find(word => word.big)!;
  const small = screen.words.find(word => !word.big)!;
  assert.ok(Math.abs(small.size / hero.size - DEFAULTS.small) < 1e-6, 'the two sizes');
  // in reading order, never on each other, the row centred
  for (let i = 1; i < screen.words.length; i++) assert.ok(screen.words[i].x >= screen.words[i - 1].x + screen.words[i - 1].w, 'left to right');
  assert.ok(Math.abs((screen.words[0].x + screen.words.at(-1)!.x + screen.words.at(-1)!.w) / 2 - 960) < 1, 'centred');
});

test('strike-impact: a line that marks no hero gets one: its last word, or a strong word in its middle', () => {
  const heroes = (text: string) => planOf([line('a', 2, text)]).screens.flatMap(screen => screen.words.filter(word => word.big).map(word => word.text));
  assert.deepEqual(heroes('so we can find you at the door'), ['DOOR']);
  assert.deepEqual(heroes('we gave them everything we had'), ['EVERYTHING']);
  assert.deepEqual(heroes('light it'), ['IT']);
  assert.deepEqual(heroes('louder'), ['LOUDER']);
});

test('strike-impact: only a hero word strikes: it slams in from bigger, squashes and flashes; a running word fades in at its size', () => {
  const o = optionsOf({ lead: 0 });
  const p = planOf([line('a', 2, 'hear the thunder call', 'hear the <b>thunder</b> call')], { lead: 0, size: 0.2 });
  const at = (t: number, text: string) => posesAt(p, t).find(pose => pose.word.text === text);
  const hero = p.screens[0].words.find(word => word.big)!;
  const early = at(hero.at + 0.01, 'THUNDER')!;
  assert.ok(early.scale > 1.5 && early.opacity < 0.5 && early.blur > 0, 'big, faint and blurred as it starts');
  const landed = at(hero.at + o.strike.time + 1e-6, 'THUNDER')!;
  assert.ok(Math.abs(landed.scale - (1 - o.strike.squash)) < 1e-3 && landed.flash > 0.99, 'squashed and lit on the hit');
  const rest = at(hero.at + 1, 'THUNDER')!;
  assert.ok(Math.abs(rest.scale - 1) < 1e-6 && rest.flash === 0 && rest.blur === 0, 'at rest');
  const small = p.screens[0].words.find(word => word.text === 'HEAR')!;
  const fading = at(small.at + o.fade / 2, 'HEAR')!;
  assert.ok(fading.scale === 1 && fading.flash === 0 && fading.blur === 0 && Math.abs(fading.opacity - 0.5) < 1e-6, 'half faded in, at its size, no flash');
  assert.equal(at(small.at + o.fade + 0.01, 'HEAR')!.opacity, 1);
  // and every hero word is a hit
  assert.deepEqual(hitsOf([line('a', 2, 'hear the thunder call', 'hear the <b>thunder</b> call')], optionsOf({}), MANIFEST).map(hit => hit.lineId), ['a']);
});

test('strike-impact: a long line wraps onto more rows, each no wider than a row may be, and no word moves', () => {
  const text = 'every single word we ever said comes back around tonight';
  const p = planOf([line('a', 2, text, `every single word we ever said comes back around <b>tonight</b>`)]);
  const [screen] = p.screens;
  const rows = [...new Set(screen.words.map(word => Math.round(word.y + word.h)))];
  assert.ok(rows.length > 1, 'more than one row');
  for (const baseline of rows) {
    const row = screen.words.filter(word => Math.round(word.y + word.h) === baseline);
    assert.ok(Math.max(...row.map(word => word.x + word.w)) - Math.min(...row.map(word => word.x)) <= REGION.width * DEFAULTS.width + 0.5, 'a row is no wider than it may be');
  }
  assert.equal(screen.words.map(word => word.text).length, text.split(' ').length, 'every word once');
  const rest = (t: number) => boxesAt(p, t).map(box => `${box.text}@${box.x.toFixed(1)},${box.y.toFixed(1)}`);
  const whole = rest(5.4);
  for (const entry of rest(5.6)) assert.ok(whole.includes(entry), `${entry} moved`);
});

test('strike-impact: screens hand over with a cut, never two at once', () => {
  const p = planOf([line('a', 2, 'so we can find you at the door'), line('b', 4.4, 'I keep a light above my bed')]);
  for (let t = 1; t < 8; t += 1 / 60) assert.ok(new Set(posesAt(p, t).map(pose => pose.screen.lineId)).size <= 1, `two screens at ${t.toFixed(2)} s`);
});

// the two timing rules: conform checks both on its made-up songs; these are the style's own cases
test('strike-impact: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is on time and the run ends as a lone line does', () => {
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems({ plan, boxesAt, optionsOf }, {}, fps), [], `${fps} fps`);
});

test("strike-impact: the part bound: a screen has gone 0.2 s and a frame before another part's next line, by the plan's own exit", () => {
  const lines = [line('a', 1, 'held by this part'), line('b', 3.5, 'sung by the other part'), line('c', 6, 'this part again')];
  const own = [lines[0], lines[2]];
  const p = planOf(own, { hold: 3 }, { ...MANIFEST, lyrics: lines } as Manifest);
  assert.ok(boxesAt(p, 3.2).length > 0, 'still there 0.3 s before the other line');
  for (let f = Math.ceil((3.5 - 0.2 - 1 / 30) * 30); f < 5 * 30; f++) assert.deepEqual(boxesAt(p, f / 30), [], `${(f / 30).toFixed(2)} s`);
  assert.deepEqual(partBound({ plan, boxesAt, optionsOf }, {}, true).problems, []);
});
