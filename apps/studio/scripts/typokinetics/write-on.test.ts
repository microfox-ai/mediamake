// write-on's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/write-on/options.ts';
import { LINGER, boxesAt, dwellOf, frameAt, plan } from '../../src/typokinetics/write-on/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one entry a row of the member → setting table (the report has it); the default look is ced3e9840c3a's
export const VARIANTS: Record<string, unknown>[] = [
  { unit: 'word', exit: { style: 'cut' } }, // a261004b32e1
  { pen: 'marker', unit: 'word' }, // 95340394f473
  { pen: 'hairline' }, // bd3f1f93cfc0, bc732f0304dd, dd9ebba3f7cb
  { pen: 'brush' }, // e90f1ff231a5, 149069bd9f3f, 885dc44348e4
  { pen: 'hairline', underline: 'line' }, // ce594a43fbe2
  { pen: 'neon' }, // 01c8e167023f
  { unit: 'word', exit: { style: 'flash' }, font: 'Comfortaa' }, // 1ea102195c29
  { pen: 'neon', ghost: true, sustain: 'glow' }, // 4d53ad5ed2e9
  { unit: 'stack', pen: 'hairline' }, // 0fd5f69f8757, ef3ddce609fe
  { pen: 'hairline', drift: true }, // 2bf827ff52a2
  { pen: 'brush', underline: 'line' }, // 511a46c5155e
  { pen: 'hairline', exit: { style: 'erase' } }, // 608642b5551b
  { pen: 'marker', exit: { style: 'erase' } }, // 6e508accb75c
  { font: 'Cinzel', sustain: 'glow' }, // 14777ce04d88
  { pen: 'marker', sustain: 'cycle' }, // 426ac87e02af
];

// a word is written letter by letter through its sung time: its first stroke comes on time (tested below), and the
// lateness check, which reads a word as arrived once it is boxed whole, reads it near the word's end
const LATE = { why: 'a word is written through its sung time: its first letter is on time, the whole word is boxed only near its end', by: 0.1 };
conform('write-on', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS, allows: { late: LATE } });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const timed = (id: string, words: [string, number, number][], html?: string): LyricLine =>
  ({
    id,
    text: words.map(w => w[0]).join(' '),
    start: words[0][1],
    end: words[words.length - 1][2],
    words: words.map(([text, start, end]) => ({ text, start, end })),
    ...(html && { metadata: { htmlText: html } }),
  }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const texts = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

const SONG = [
  timed('a', [['written', 2, 2.6], ['slowly', 2.7, 3.4], ['here', 3.5, 4.2]], 'written slowly <b>here</b>'),
  timed('b', [['then', 6, 6.3], ['gone', 6.4, 7]]),
];

test('write-on: a word is written letter by letter across its sung time, from its first letter', () => {
  const p = planOf(SONG);
  assert.deepEqual(texts(p, 1.99), []);
  const seen: string[] = [];
  for (let t = 2.001; t < 2.7; t += 0.01) {
    const first = texts(p, t)[0];
    if (first && seen[seen.length - 1] !== first) seen.push(first);
  }
  // it grows one letter at a time, each step a longer start of the word
  assert.ok(seen.length >= 5, `few steps: ${seen.join(', ')}`);
  seen.forEach((s, i) => {
    assert.ok('written'.startsWith(s), `"${s}" is not a start of "written"`);
    if (i) assert.equal(s.length, seen[i - 1].length + 1);
  });
  assert.equal(seen[seen.length - 1], 'written');
  // the next word starts only when it is sung
  assert.deepEqual(texts(p, 2.69), ['written']);
  assert.equal(texts(p, 2.75).length, 2);
});

test('write-on: a long held word is not written slower than the slowest pace', () => {
  const p = planOf([timed('h', [['hold', 1, 6]])]);
  const all = 1 + 4 * DEFAULTS.pace.max + 0.01;
  assert.deepEqual(texts(p, all), ['hold']);
  assert.ok(texts(p, 1.3)[0].length < 4);
});

test('write-on: the line holds, the pen runs back over it from its end, and it has gone before the next line', () => {
  const p = planOf(SONG);
  assert.deepEqual(texts(p, 4.4), ['written', 'slowly', 'here']);
  const s = p.screens[0];
  assert.ok(s.exit === 'unwrite');
  // whole for its dwell once written, then its exit
  assert.ok(Math.abs(s.exitFrom - (s.written + dwellOf(DEFAULTS, 3))) < 1e-9);
  assert.ok(Math.abs(s.to - (s.exitFrom + DEFAULTS.exit.seconds)) < 1e-9);
  assert.deepEqual(texts(p, s.exitFrom - 0.01), ['written', 'slowly', 'here']);
  // while it leaves, what shows is always a start of the line, getting shorter
  let last = Infinity;
  for (let t = s.exitFrom + 0.01; t < s.to; t += 0.02) {
    const shown = texts(p, t).join(' ');
    assert.ok('written slowly here'.startsWith(shown), `"${shown}"`);
    assert.ok(shown.length <= last);
    last = shown.length;
  }
  assert.deepEqual(texts(p, s.to), []);
  assert.deepEqual(texts(p, 5.99), []);
});

test('write-on: a written line stays whole long enough to read: a second or more, longer for more words', () => {
  const two = planOf([timed('a', [['draw', 1, 1.3], ['it', 1.35, 1.6]])]).screens[0];
  const six = planOf([timed('b', [['in', 1, 1.1], ['the', 1.1, 1.2], ['middle', 1.2, 1.4], ['of', 1.4, 1.5], ['the', 1.5, 1.6], ['rain', 1.6, 2]])]).screens[0];
  assert.ok(two.exitFrom - two.written >= 1, `two words: ${(two.exitFrom - two.written).toFixed(2)} s`);
  assert.ok(six.exitFrom - six.written > two.exitFrom - two.written);
  // and has left within LINGER of its end when nothing follows, however long the hold
  const long = planOf([timed('c', [['stay', 1, 1.5]])], { hold: 5 }).screens[0];
  assert.ok(long.to <= 1.5 + LINGER + 1e-9);
  // the next line still cuts it short
  const cut = planOf([timed('d', [['quick', 1, 1.4]]), timed('e', [['next', 1.6, 2]])]).screens[0];
  assert.ok(cut.to <= 1.6);
});

test('write-on: the next line replaces the one before, never on top of it', () => {
  const p = planOf([timed('a', [['first', 1, 1.5], ['line', 1.6, 3]]), timed('b', [['second', 3, 3.5], ['line', 3.6, 5]])]);
  for (let t = 0; t < 7; t += 0.02) assert.ok(frameAt(p, t).length <= 1, `two screens at ${t.toFixed(2)} s`);
  assert.equal(texts(p, 3.8)[0], 'second');
});

test('write-on: erase rubs the line out from its first letter', () => {
  const p = planOf(SONG, { exit: { style: 'erase' } });
  const s = p.screens[0];
  for (let t = s.exitFrom + 0.02; t < s.to; t += 0.02) assert.ok('written slowly here'.endsWith(texts(p, t).join(' ')), texts(p, t).join(' '));
});

test('write-on: fade, flash and cut leave it whole until it goes', () => {
  for (const style of ['fade', 'flash', 'cut']) {
    const p = planOf(SONG, { exit: { style } });
    const s = p.screens[0];
    assert.deepEqual(texts(p, s.to - 0.05), ['written', 'slowly', 'here'], style);
    assert.deepEqual(texts(p, s.to), [], style);
  }
  const flash = planOf(SONG, { exit: { style: 'flash' } });
  assert.ok(frameAt(flash, flash.screens[0].to - 0.25)[0].flash > 0.9);
});

test('write-on: the word unit writes one word a screen, each holding until the next', () => {
  const p = planOf(SONG, { unit: 'word' });
  assert.equal(p.screens.length, 5);
  for (let t = 2.1; t < 4.2; t += 0.02) assert.equal(boxesAt(p, t).length, 1, `at ${t.toFixed(2)} s`);
  assert.ok(p.screens[0].size > planOf(SONG).screens[0].size);
});

test('write-on: the stack unit piles lines up and clears them together when the singing stops', () => {
  const lines = [
    timed('a', [['one', 1, 1.5], ['line', 1.6, 2]]),
    timed('b', [['two', 2.5, 3], ['lines', 3.1, 3.6]]),
    timed('c', [['later', 9, 9.5]]),
  ];
  const p = planOf(lines, { unit: 'stack' });
  assert.deepEqual(texts(p, 3.7), ['one', 'line', 'two', 'lines']);
  const [a, b] = p.screens;
  assert.equal(a.to, b.to);
  assert.equal(a.exitFrom, b.exitFrom);
  assert.ok(a.rows[0].y < b.rows[0].y);
  assert.deepEqual(texts(p, 6), []);
});

test('write-on: a hero word gets a swash under it once written; underline none or line changes that', () => {
  const p = planOf(SONG);
  const [swash] = p.screens[0].swashes;
  assert.ok(swash);
  const here = p.screens[0].words[2];
  assert.ok(swash.x0 <= here.x && swash.x1 >= here.x + here.edges.at(-1)!);
  assert.ok(swash.from >= here.to - 1e-9);
  assert.equal(frameAt(p, swash.from - 0.01)[0].swashes.length, 0);
  assert.equal(frameAt(planOf(SONG, { hold: 2 }), swash.to)[0].swashes[0].b, 1);
  assert.equal(planOf(SONG, { underline: 'none' }).screens[0].swashes.length, 0);
  assert.equal(planOf(SONG, { underline: 'line' }).screens[1].swashes.length, 1);
  assert.equal(planOf(SONG).screens[1].swashes.length, 0);
});

test('write-on: the pen tip shows while a word is written and not while the line holds', () => {
  const p = planOf(SONG);
  assert.ok(frameAt(p, 2.3)[0].tip);
  assert.equal(frameAt(p, 4.4)[0].tip, null);
});

test('write-on: drift slides the line left over its life; ghost shows every word whole', () => {
  const p = planOf(SONG, { drift: true });
  const early = boxesAt(p, 2.5)[0].x;
  const late = boxesAt(p, 4.4)[0].x;
  assert.ok(late < early);
  assert.deepEqual(texts(planOf(SONG, { ghost: true }), 2.05), ['written', 'slowly', 'here']);
});

test('write-on: each variant gives a plan of its own, and an unknown choice draws the default', () => {
  const key = (o: unknown) => JSON.stringify(planOf(SONG, o).screens) + JSON.stringify(boxesAt(planOf(SONG, o), 4.5));
  const plain = key({});
  const differs = [{ unit: 'word' }, { unit: 'stack' }, { exit: { style: 'erase' } }, { underline: 'none' }, { drift: true }];
  for (const v of differs) assert.notEqual(key(v), plain, JSON.stringify(v));
  assert.equal(key({ unit: 'sideways', exit: { style: 'explode' }, pen: 'quill', size: 'big' }), plain);
});
