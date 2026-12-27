// strike-impact's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/strike-impact/options.ts';
import { boxesAt, hitsOf, plan, posesAt, punchRows } from '../../src/typokinetics/strike-impact/plan.ts';
import { conform, partBound, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// variants: the block in the middle and at the top, the words as written, a harder and a softer strike
conform(
  'strike-impact',
  { plan, boxesAt, optionsOf, DEFAULTS },
  { variants: [{ place: 'middle' }, { place: 'top' }, { caps: false, small: 0.6 }, { strike: { from: 2.4, small: 1.6, time: 0.3 } }, { strike: { from: 1, squash: 0, settle: 0, blur: 0, flash: 0 }, lead: 0 }] },
);

// the style's own cases
const REGION = { x: 0, y: 0, width: 1920, height: 1080 };
/** The big words' size in this region, px. */
const BIG = DEFAULTS.size * 1080;
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
/** A line with its words `gap` seconds apart from `start`. */
const line = (id: string, start: number, text: string, htmlText?: string, gap = 0.3): LyricLine => {
  const texts = text.split(/\s+/);
  const words = texts.map((word, i) => ({ text: word, start: +(start + i * gap).toFixed(3), end: +(start + i * gap + 0.25).toFixed(3) }));
  return { id, start, end: words.at(-1)!.end, text, words, ...(htmlText && { metadata: { htmlText } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest: Manifest = MANIFEST) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });
const texts = (rows: { words: { text: string }[]; big: boolean }[]) => rows.map(row => `${row.big ? 'BIG' : 'small'}: ${row.words.map(word => word.text).join(' ')}`);
const words = (text: string) => text.split(' ').map(word => ({ text: word }));

test('strike-impact: a clause with no marks is a lead-in and its punch: the end phrase, a strong word in the middle, or all of a short one', () => {
  assert.deepEqual(texts(punchRows(words('so we can find you at the door'))), ['small: so we can find you', 'BIG: at the door']);
  assert.deepEqual(texts(punchRows(words('I want to see you run to me'))), ['small: I want to see you', 'BIG: run to me']);
  assert.deepEqual(texts(punchRows(words('we gave them everything we had'))), ['small: we gave them', 'BIG: everything', 'small: we had']);
  assert.deepEqual(texts(punchRows(words('light it'))), ['BIG: light it']);
  assert.deepEqual(texts(punchRows(words('now'))), ['BIG: now']);
  // a lone one-letter word never stands as a row
  assert.deepEqual(texts(punchRows(words('I am the one'))), ['small: I am', 'BIG: the one']);
});

test('strike-impact: a line that marks its rows and its big words is drawn as written, small above, big under it, on one centre', () => {
  const p = planOf([line('a', 2, 'we ring the bells across our bay', 'we ring the<br/><b>bells</b><br/>across our bay')]);
  const [screen] = p.screens;
  assert.equal(p.screens.length, 1);
  assert.deepEqual(screen.words.map(word => `${word.big ? 'BIG' : 'small'} ${word.text}`), ['small ACROSS', 'small OUR', 'small BAY', 'BIG BELLS', 'small WE', 'small RING', 'small THE']);
  const bells = screen.words.find(word => word.text === 'BELLS')!;
  const small = screen.words.find(word => word.text === 'RING')!;
  assert.ok(Math.abs(bells.size - BIG) < 1e-6 && Math.abs(small.size - BIG * DEFAULTS.small) < 1e-6, 'the two sizes');
  // three rows, each centred on the region's middle, stacked upward from the bottom
  const rows = [['WE', 'RING', 'THE'], ['BELLS'], ['ACROSS', 'OUR', 'BAY']].map(row => row.map(text => screen.words.find(word => word.text === text)!));
  for (const row of rows) assert.ok(Math.abs((row[0].x + row.at(-1)!.x + row.at(-1)!.w) / 2 - 960) < 1, `row ${row.map(word => word.text).join(' ')} is centred`);
  assert.ok(rows[0][0].y + rows[0][0].h < rows[1][0].y && rows[1][0].y + rows[1][0].h < rows[2][0].y, 'the rows stand one under another');
  assert.ok(rows[2][0].y + rows[2][0].h > REGION.height * 0.85, 'the last row stands at the bottom');
});

test('strike-impact: with only <b> marks a row starts at each change between small and big; with only breaks the last row is the punch', () => {
  const marks = planOf([line('a', 2, 'Lanterns climb the harbour wall', 'Lanterns climb the <b>harbour</b> wall')]).screens[0].words;
  const ys = (list: typeof marks, ...names: string[]) => names.map(name => Math.round(list.find(word => word.text === name)!.y + list.find(word => word.text === name)!.h));
  const [top, mid, low] = ys(marks, 'CLIMB', 'HARBOUR', 'WALL');
  assert.ok(top < mid && mid < low, 'three rows');
  const breaks = planOf([line('a', 2, 'hear the bells', 'hear the<br/>bells')]).screens[0].words;
  assert.deepEqual(breaks.filter(word => word.big).map(word => word.text), ['BELLS']);
});

test('strike-impact: a word slams in from bigger than it is, squashes on the landing and settles; a big word flashes on the hit, a small one does not', () => {
  const o = optionsOf({ lead: 0 });
  const p = planOf([line('a', 2, 'hear the bells', 'hear the<br/><b>bells</b>')], { lead: 0 });
  const at = (t: number, text: string) => posesAt(p, t).find(pose => pose.word.text === text);
  const bells = p.screens[0].words.find(word => word.text === 'BELLS')!;
  assert.equal(at(bells.at, 'BELLS'), undefined, 'not before its slam starts');
  const early = at(bells.at + 0.01, 'BELLS')!;
  assert.ok(early.scale > 1.4 && early.opacity < 0.5 && early.blur > 0, 'big, faint and blurred as it starts');
  const landed = at(bells.at + o.strike.time + 1e-6, 'BELLS')!;
  assert.ok(Math.abs(landed.scale - (1 - o.strike.squash)) < 1e-3 && landed.opacity === 1 && landed.flash > 0.99, `squashed and lit on the hit (${JSON.stringify({ ...landed, word: 0, screen: 0 })})`);
  const settled = at(bells.at + o.strike.time + o.strike.settle + 0.3, 'BELLS')!;
  assert.ok(Math.abs(settled.scale - 1) < 1e-6 && settled.flash === 0 && settled.blur === 0, 'at rest');
  // the slam speeds up into the landing: it covers less of the way in its first half than in its second
  const half = at(bells.at + o.strike.time / 2, 'BELLS')!;
  assert.ok(early.scale - half.scale < half.scale - landed.scale, 'faster into the landing');
  const hear = p.screens[0].words.find(word => word.text === 'HEAR')!;
  const small = at(hear.at + 0.01, 'HEAR')!;
  assert.ok(small.scale < 1.25 && small.flash === 0, 'a small word starts nearer its size and never flashes');
});

test('strike-impact: a word never moves: its box at rest is the same whenever it is read', () => {
  const p = planOf([line('a', 2, 'so we can find you at the door'), line('b', 5, 'I keep a light above my bed')]);
  const rest = (t: number) => boxesAt(p, t).map(box => `${box.text}@${box.x.toFixed(1)},${box.y.toFixed(1)}`);
  const whole = rest(4.2);
  assert.equal(whole.length, 8, 'the whole clause stands');
  for (const entry of rest(4.4)) assert.ok(whole.includes(entry), `${entry} moved`);
});

test('strike-impact: words come in ahead of the singing, and a screen hands over with a cut once its last word has started to be sung', () => {
  const lines = [line('a', 2, 'so we can find you at the door'), line('b', 4.4, 'I keep a light above my bed')];
  const p = planOf(lines);
  const [a, b] = p.screens;
  assert.ok(Math.abs(a.words.find(word => word.text === 'SO')!.at - (2 - DEFAULTS.lead)) < 1e-6, 'the first word comes `lead` early');
  // the last word of a starts at 2 + 7 * 0.3 = 4.1; b would come at 4.4 - 0.52 = 3.88, but waits for it
  assert.ok(Math.abs(b.from - 4.15) < 1e-6 && Math.abs(a.to - 4.15) < 1e-6, `a goes and b comes at 4.15 s (a.to ${a.to}, b.from ${b.from})`);
  for (let t = 1; t < 8; t += 1 / 60) {
    const shown = new Set(posesAt(p, t).map(pose => pose.screen.lineId));
    assert.ok(shown.size <= 1, `two screens at ${t.toFixed(2)} s`);
  }
  // b's first words were held to the handover: they come one after another, not all at once
  const held = b.words.filter(word => !word.big).map(word => word.at).sort((x, y) => x - y);
  for (let i = 1; i < held.length; i++) assert.ok(held[i] - held[i - 1] >= 0.07 - 1e-9, 'at least 0.07 s apart');
});

test('strike-impact: before a gap a screen holds, then clears; a long line with no marks is cut into screens of at most eight words', () => {
  const p = planOf([line('a', 2, 'light it', undefined, 0.3)]);
  assert.equal(boxesAt(p, 2.55 + DEFAULTS.hold - 0.2).length, 2, 'held');
  assert.deepEqual(boxesAt(p, 2.55 + DEFAULTS.hold + 0.01), [], 'gone after its hold');
  const long = planOf([line('a', 2, 'one two three four five six seven eight nine ten eleven twelve thirteen')]);
  assert.equal(long.screens.length, 2);
  for (const screen of long.screens) assert.ok(screen.words.length <= 8);
  assert.equal(long.screens.flatMap(screen => screen.words).length, 13, 'every word once');
});

test('strike-impact: a row too wide shrinks the whole screen, the two sizes keeping their ratio', () => {
  const p = planOf([line('a', 2, 'a very long lead in row of words extraordinarily', 'a very long lead in row of words<br/><b>extraordinarily unbelievable</b>')]);
  const [screen] = p.screens;
  const big = screen.words.find(word => word.big)!;
  const small = screen.words.find(word => !word.big)!;
  assert.ok(big.size < BIG, 'smaller than asked');
  assert.ok(Math.abs(small.size / big.size - DEFAULTS.small) < 1e-6, 'the ratio is kept');
  const right = Math.max(...screen.words.map(word => word.x + word.w));
  const left = Math.min(...screen.words.map(word => word.x));
  assert.ok(right - left <= REGION.width * DEFAULTS.width + 0.5, 'no wider than the widest a row may be');
});

test('strike-impact: the sizes follow the region, so a screen looks the same in a frame of any size', () => {
  const lines = [line('a', 2, 'hear the bells', 'hear the<br/><b>bells</b>')];
  const at = (width: number, height: number) => plan({ lines, region: { x: 0, y: 0, width, height }, options: optionsOf({}), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE }).screens[0].words;
  const [full, quarter] = [at(1920, 1080), at(480, 270)];
  full.forEach((word, i) => {
    for (const key of ['x', 'y', 'w', 'h', 'size'] as const) assert.ok(Math.abs(word[key] / 4 - quarter[i][key]) < 1e-6, `${word.text} ${key}`);
  });
});

test('strike-impact: commas and full stops are not drawn, a sung "!" is; every big word is a hit', () => {
  const lines = [line('a', 2, 'if you run, I call you home.', 'if you run,<br/><b>home.</b>'), line('b', 6, 'now!', '<b>now!</b>')];
  const p = planOf(lines);
  assert.deepEqual(p.screens.flatMap(screen => screen.words.map(word => word.text)).sort(), ['HOME', 'IF', 'NOW!', 'RUN', 'YOU'].sort());
  const hits = hitsOf(lines, optionsOf({}), MANIFEST);
  assert.equal(hits.length, 2);
  assert.deepEqual(hits.map(hit => hit.lineId), ['a', 'b']);
  assert.ok(hits.every(hit => hit.strength === 1));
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
