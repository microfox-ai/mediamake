// still-poster's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { beside } from '../../src/typokinetics/still-poster/layouts/beside.ts';
import { choose, fitting } from '../../src/typokinetics/still-poster/layouts/choose.ts';
import { balance, type LockupInput, type Piece } from '../../src/typokinetics/still-poster/layouts/common.ts';
import { stack } from '../../src/typokinetics/still-poster/layouts/stack.ts';
import { title } from '../../src/typokinetics/still-poster/layouts/title.ts';
import { tower } from '../../src/typokinetics/still-poster/layouts/tower.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/still-poster/options.ts';
import { boxesAt, heroSpan, opacityAt, plan, resolve, screensAt, shiftsAt, STILL_FIRST } from '../../src/typokinetics/still-poster/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look: every one is a row of the member → setting table in the
// report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 6144a0c9bb84: a tilted headline of tall condensed capitals, then still
  { pairing: 'condensed-serif', layout: 'tower', tilt: -12, life: 'none', colour: { word: '#f1dcc0', hero: '#f1dcc0' } },
  // d6c7fa8fd159: a Swiss stack lined up on the left whose rows jump sideways now and then
  { pairing: 'swiss', align: 'left', life: 'glitch', tint: 'none' },
  // 5ad2df2003ce: a title over a small paragraph
  { pairing: 'condensed-serif', layout: 'title', life: 'none' },
  // bfc0d35efc22: neon green condensed capitals on the left, turned
  { pairing: 'condensed-serif', align: 'left', tilt: -14, colour: { word: '#ffffff', hero: '#b6ff2e' } },
  // 7b710e541f2a: a quote print, serif capitals with a gold key word, slow dissolves
  { pairing: 'classic', life: 'none', colour: { word: '#e4ddd2', hero: '#c9a45c' }, fade: { in: 0.8, out: 0.8 } },
  // b45222e64fa7: rounded letters, a colour a row
  { pairing: 'rounded', layout: 'stack', tint: 'cycle' },
  // 59ea3bc7ecf2: a wordmark that comes in blurred and sharpens
  { layout: 'tower', life: 'none', fade: { in: 1, blur: 1 } },
  // 156898fbb161: an outlined key word with a slow golden glow
  { pairing: 'condensed-serif', hero: { look: 'outline' }, glow: 0.6, colour: { hero: '#f5c518' } },
  // 62fc8075286f: condensed capitals with the small words in a brush script beside them
  { pairing: 'script', layout: 'beside', glow: 0.3 },
  // a38fc9717097: a heavy key word filled with a hot gradient, over the rest
  { layout: 'title', hero: { fill: 'gradient' }, colour: { hero: '#ffb020' } },
  // f6a7c38b6e03: thin outlined letters that breathe
  { pairing: 'swiss', hero: { look: 'outline' }, colour: { hero: '#b9a8ff' } },
  // 91c12f7b5d8e: brush script and capitals stacked on the left, a yellow key word
  { pairing: 'script', layout: 'stack', align: 'left', colour: { hero: '#ffd400' } },
  // 03a92b91b9ad: a still wordmark in red over its smaller words
  { layout: 'title', life: 'none', colour: { hero: '#e0342b' }, pairing: 'swiss' },
  // 6f6c7f6d373f: pixel letters that glitch
  { pairing: 'pixel', layout: 'stack', life: 'glitch' },
];

conform('still-poster', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / texts.length;
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step }));
  return { id, start, end, text, words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const input = (text: string, hero: [number, number], align: LockupInput['align'] = 'centre'): LockupInput => ({
  words: text.split(' ').map(t => ({ hero: t.toUpperCase(), small: t })),
  hero,
  measure: (_f, t, s) => STAND_IN_MEASURE(t, s),
  align,
});
const overlap = (a: Piece, b: Piece) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.size, b.y + b.size) - Math.max(a.y, b.y));
/** No two pieces share more than an eighth of the smaller one. */
const apart = (pieces: Piece[]) => {
  for (let i = 0; i < pieces.length; i++)
    for (let j = i + 1; j < pieces.length; j++) {
      const [a, b] = [pieces[i], pieces[j]];
      assert.ok(overlap(a, b) <= 0.125 * Math.min(a.w * a.size, b.w * b.size), `"${a.text}" and "${b.text}" overlap`);
    }
};

test('still-poster: the key word is the <b> mark, a run of them, or else the longest word', () => {
  const words = (s: string) => s.split(' ');
  assert.deepEqual(heroSpan(line('a', 0, 1, 'we run before the thunder', { htmlText: 'we run before the <b>thunder</b>' }), words('we run before the thunder')), [4, 5]);
  assert.deepEqual(heroSpan(line('a', 0, 1, 'light it up now', { htmlText: '<b>light it</b> up now' }), words('light it up now')), [0, 2]);
  assert.deepEqual(heroSpan(line('a', 0, 1, 'every window holds a spark'), words('every window holds a spark')), [1, 2]);
});

test('still-poster: balance splits words into even rows, with no word left alone', () => {
  const w = (t: string) => t.length;
  const rows = balance('every window holds a spark tonight'.split(' '), 2, w);
  assert.equal(rows.length, 2);
  const widths = rows.map(w);
  assert.ok(Math.max(...widths) - Math.min(...widths) <= 6, JSON.stringify(rows));
  assert.ok(rows.every(r => r.includes(' ')), `a row of one word: ${JSON.stringify(rows)}`);
});

test('still-poster: the stack puts the key word biggest, its small rows set to the key word’s width', () => {
  const pieces = stack(input('lanterns climb the harbour wall every window holds', [3, 4]))!;
  const key = pieces.find(p => p.key)!;
  assert.equal(key.text, 'HARBOUR');
  for (const p of pieces) if (!p.key) assert.ok(p.size < key.size * 0.5);
  // the small rows either fill the key word's width or are at their largest size
  for (const p of pieces.filter(p => !p.key)) assert.ok(Math.abs(p.w - key.w) < 1 || Math.abs(p.size - 48) < 0.01, `"${p.text}" is ${p.w} wide`);
  // reading order, top to bottom
  assert.deepEqual(
    [...pieces].sort((a, b) => a.y - b.y).map(p => p.text.toLowerCase()).join(' '),
    'lanterns climb the harbour wall every window holds',
  );
  apart(pieces);
});

test('still-poster: the tower sets short lines as headline rows, with little words tucked in small', () => {
  const pieces = tower(input('light of the world', [3, 4]))!;
  assert.deepEqual(pieces.filter(p => p.face === 'hero').map(p => p.text), ['LIGHT', 'WORLD']);
  const tucked = pieces.find(p => p.face === 'small')!;
  assert.equal(tucked.text, 'of the');
  apart(pieces);
  assert.equal(tower(input('one two three four five six seven', [0, 1])), null, 'not for long lines');
});

test('still-poster: beside puts the key word first or last with the rest in a column as tall as it', () => {
  const first = beside(input('thunder rolls over us', [0, 1]))!;
  assert.equal(first[0].text, 'THUNDER');
  for (const p of first.slice(1)) assert.ok(p.x >= first[0].x + first[0].w, 'the column is to the right');
  const last = beside(input('we run before thunder', [3, 4]))!;
  const key = last.find(p => p.key)!;
  for (const p of last.filter(p => !p.key)) assert.ok(p.x + p.w <= key.x, 'the column is to the left');
  apart(first);
  apart(last);
  assert.equal(beside(input('we run thunder before us', [2, 3])), null, 'not with the key word in the middle');
});

test('still-poster: the title sets the key word over a paragraph no wider than it', () => {
  const pieces = title(input('lanterns climb the harbour wall every night', [0, 1]))!;
  const key = pieces[0];
  assert.equal(key.text, 'LANTERNS');
  for (const p of pieces.slice(1)) assert.ok(p.y > key.y && p.w <= key.w * 1.01);
  apart(pieces);
  assert.equal(title(input('we run before the thunder', [4, 5])), null, 'only with the key word first');
});

test('still-poster: the chooser picks by the line’s shape and never the same lockup twice in a row when another fits', () => {
  assert.deepEqual(
    fitting(input('love', [0, 1])).map(f => f.name),
    ['tower', 'stack'],
  );
  assert.ok(fitting(input('lanterns climb the harbour wall every night', [0, 1])).some(f => f.name === 'title'));
  assert.deepEqual(fitting(input('one two three four five six seven eight nine ten', [4, 5])).map(f => f.name), ['stack']);
  const i = input('light of the world', [3, 4]);
  for (const prev of ['tower', 'beside', 'stack'] as const) assert.notEqual(choose(i, 'auto', 7, prev).name, prev);
  assert.equal(choose(i, 'stack', 7).name, 'stack');
  assert.equal(choose(input('one two three four five six', [2, 3]), 'beside', 7).name, 'stack', 'a lockup that does not suit the line gives way');
});

test('still-poster: a poster fades in at its line, stays whole long enough to read, and dissolves into the next', () => {
  const p = planOf([line('a', 2, 2.6, 'Light it!'), line('b', 8, 10, 'and the night is ours')]);
  const [a, b] = p.screens;
  // whole for at least a second after it has come in, though its line is sung in 0.6 s
  let whole = 0;
  for (let t = a.from; t < a.to; t += 0.01) if (opacityAt(a, t) >= 0.999) whole += 0.01;
  assert.ok(whole >= 1, `whole for ${whole.toFixed(2)} s`);
  assert.ok(a.to < b.from, 'gone before the next line comes, when there is time');
  // hold lengthens the dwell
  const longer = planOf([line('a', 2, 2.6, 'Light it!')], { hold: 3 }).screens[0];
  assert.ok(longer.to > a.to + 1.5);
  // close lines: the next fades in over the one before (a dissolve), and the one before is gone soon after
  const q = planOf([line('a', 2, 4, 'one line here'), line('b', 4.2, 6, 'and the next')]);
  const both = Array.from({ length: 200 }, (_, k) => 3 + k * 0.01).filter(t => screensAt(q, t).length === 2);
  assert.ok(both.length > 5 && both.length < 60, `${both.length} hundredths with both`);
  assert.ok(q.screens[0].to <= q.screens[1].from + 0.6 * q.screens[1].fadeIn + 1e-9, 'the one before is gone before the next is whole');
  // it starts to fade only as the next starts in
  assert.ok(Math.abs(q.screens[0].to - q.screens[0].fadeOut - q.screens[1].from) < 1e-9);
});

test('still-poster: a 20-word line in 300 × 200 still makes a lockup: more rows, smaller, none on top of another', () => {
  const region = { x: 810, y: 440, width: 300, height: 200 };
  const text = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  const s = planOf([line('a', 1, 9, text)], {}, region).screens[0];
  assert.ok(s.pieces.length >= 4, `${s.pieces.length} pieces`);
  apart(s.pieces as unknown as Piece[]);
  const key = s.pieces.find(p => p.key)!;
  for (const p of s.pieces) assert.ok(p.size <= key.size + 1e-9);
});

test('still-poster: a tilt turns short lines only, and the turned poster stays in the region', () => {
  const short = planOf([line('a', 1, 3, 'magnific one')], { tilt: -12 }).screens[0];
  assert.equal(short.tilt, -12);
  const long = planOf([line('a', 1, 3, 'one two three four five six seven')], { tilt: -12 }).screens[0];
  assert.equal(long.tilt, 0);
  const p = planOf([line('a', 1, 3, 'magnific one')], { tilt: -30 });
  for (let t = 1; t < 3; t += 0.1)
    for (const b of boxesAt(p, t)) assert.ok(b.x >= REGION.x && b.x + b.w <= REGION.x + REGION.width && b.y >= 0 && b.y + b.h <= 1080);
});

test('still-poster: life breathes, glitches (letters shift inside their own boxes) or stays still', () => {
  const lines = [line('a', 1, 9, 'we run before the thunder calls')];
  const breathe = planOf(lines);
  const still = planOf(lines, { life: 'none' });
  const sizeAt = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).reduce((s, b) => s + b.w, 0);
  assert.notEqual(sizeAt(breathe, 3), sizeAt(breathe, 4.5), 'a breath changes the size');
  assert.equal(sizeAt(still, 3), sizeAt(still, 4.5));
  const glitch = planOf(lines, { life: 'glitch' });
  const s = glitch.screens[0];
  assert.ok(s.bursts.length >= 3, `${s.bursts.length} glitches`);
  const shifted = Array.from({ length: 300 }, (_, k) => 1 + k * 0.03).filter(t => shiftsAt(s, t).size);
  assert.ok(shifted.length > 3 && shifted.length < 100, `${shifted.length} of 300 moments glitch`);
  // the boxes do not move with the glitch
  assert.deepEqual(boxesAt(glitch, shifted[0]), boxesAt(still, shifted[0]));
});

test('still-poster: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'we run before the thunder', { htmlText: 'we run before the <b>thunder</b>' }), line('b', 5, 8, 'lanterns climb the harbour wall every night')];
  const key = (o: unknown) => JSON.stringify({ s: planOf(lines, o).screens, o: resolve(o) });
  const base = key({});
  for (const v of VARIANTS) assert.notEqual(key(v), base, `${JSON.stringify(v)} plans like the default`);
});

test('still-poster: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { size: 'big', pairing: 'comic', layout: 'spiral', life: 'dance', tilt: 'yes', hero: { look: 'gold' }, fade: { in: -3 }, palette: 3, tint: 9 };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.pairing, DEFAULTS.pairing);
  assert.equal(o.layout, 'auto');
  assert.equal(o.life, 'breathe');
  assert.equal(o.tilt, 0);
  assert.equal(o.hero.look, 'solid');
  assert.equal(o.fade.in, 0);
  assert.deepEqual(o.palette, DEFAULTS.palette);
  assert.equal(o.tint, 'hero');
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('still-poster: a glitching poster is left still for its first moments once it is whole', () => {
  const lines = Array.from({ length: 12 }, (_, i) => line(`g${i}`, 1 + i * 3, 3.5 + i * 3, `the words of line ${i} run on here`));
  for (const seed of ['', 'a', 'b', 'c']) {
    const p = planOf(lines, { life: 'glitch', seed });
    for (const s of p.screens) {
      const whole = s.from + s.fadeIn;
      for (const b of s.bursts) assert.ok(b.at >= whole + 0.5, `a glitch ${(b.at - whole).toFixed(2)} s after "${s.lineId}" is whole`);
      for (let t = whole; t < whole + STILL_FIRST - 1e-6; t += 0.02) assert.equal(shiftsAt(s, t).size, 0);
    }
  }
});

test('still-poster: on fast 0.8 s lines no more than two posters show at once, and each is whole long enough to read', () => {
  const lines = Array.from({ length: 12 }, (_, i) => line(`c${i}`, 5 + i * 0.8, 5.7 + i * 0.8, i % 2 ? 'hold it!' : 'draw it now'));
  for (const o of [{}, ...VARIANTS]) {
    const p = planOf(lines, o);
    for (let t = 4; t < 16; t += 0.01) assert.ok(screensAt(p, t).length <= 2, `${screensAt(p, t).length} posters at ${t.toFixed(2)} s with ${JSON.stringify(o)}`);
    for (const s of p.screens.slice(0, -1)) {
      const wholeFor = s.to - s.fadeOut - (s.from + s.fadeIn);
      assert.ok(wholeFor >= 0.3 + 0.12 * 3 - 0.13, `"${s.lineId}" is whole for ${wholeFor.toFixed(2)} s`);
    }
  }
});
