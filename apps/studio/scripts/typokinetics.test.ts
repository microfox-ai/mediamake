// node --experimental-strip-types --test scripts/typokinetics.test.ts (npm run test:engine -w studio)
// The typokinetics shelf (src/typokinetics): its card format and its vocabulary of traits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCard, type Traits } from '../src/typokinetics/card.ts';
import { TYPOKINETIC_IDS } from '../src/typokinetics/list.ts';
import { baseLabel, sectionOf, splitByScore } from '../src/typokinetics/sections.ts';
import { pickType } from '../src/typokinetics/storyboard.ts';
import { COMET_DEFAULTS, cometHits, cometOptions, edgeMargin, innerBox, planScreens, type Measure } from '../src/typokinetics/comet-streak/timing.ts';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRAITS: Traits = JSON.parse(fs.readFileSync(path.join(STUDIO, 'src/typokinetics/traits.json'), 'utf8'));

test('parseCard: a minimal card passes and gets scripts ["latin"]', () => {
  const c = parseCard({ id: 'x', name: 'X', about: 'a' }, TRAITS);
  assert.deepEqual(c.scripts, ['latin']);
});

test('parseCard: a trait word outside the vocabulary is refused, naming it', () => {
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', traits: { unit: 'paragraph' } }, TRAITS), /unit.*paragraph/);
});

test('parseCard: an unknown key, a bad id and an http sample link are refused', () => {
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', colour: 'red' }, TRAITS));
  assert.throws(() => parseCard({ id: 'Bad Id', name: 'X', about: 'a' }, TRAITS), /id/);
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', sample: { video: 'http://a/b.mp4' } }, TRAITS), /sample/);
});

test('traits.json has the fifteen groups and the fixed lists', () => {
  assert.deepEqual(Object.keys(TRAITS).sort(), ['build', 'drivenBy', 'emphasis', 'enter', 'exit', 'frame', 'graphics', 'handover', 'layout', 'lead', 'letterforms', 'material', 'picture', 'sustain', 'unit']);
  assert.deepEqual(TRAITS.build, ['replace', 'accumulate', 'world']);
});

const L = (id: string, start: number, section?: string, type?: string) =>
  ({ id, text: id, start, end: start + 1, words: [], metadata: { ...(section && { section }), ...(type && { type }) } });
const SECTIONS = [{ label: 'verse-1', from: 0, to: 10 }, { label: 'chorus-1', from: 10, to: 20 }];
test('baseLabel drops a trailing number and the case', () => {
  assert.equal(baseLabel('chorus-2'), 'chorus'); assert.equal(baseLabel('Verse'), 'verse'); assert.equal(baseLabel('post'), 'post');
});
test('sectionOf: the line first, then the manifest, then null', () => {
  assert.equal(sectionOf(L('a', 12, 'chant'), SECTIONS), 'chant');
  assert.equal(sectionOf(L('a', 12), SECTIONS), 'chorus');
  assert.equal(sectionOf(L('a', 99), SECTIONS), null);
});
test('splitByScore gives each style its lines, in song order', () => {
  const parts = splitByScore([L('a', 1), L('b', 11), L('c', 3)], SECTIONS, { default: 'kinetic', chorus: 'rumble' }, ['kinetic', 'rumble']);
  assert.deepEqual(parts.map(p => [p.id, p.lines.map(l => l.id)]), [['kinetic', ['a', 'c']], ['rumble', ['b']]]);
});
test('a line with no section in a song with no sections goes to default; none is dropped', () => {
  const parts = splitByScore([L('a', 1), L('b', 2)], [], { default: 'kinetic', chorus: 'rumble' }, ['kinetic', 'rumble']);
  assert.deepEqual(parts.map(p => [p.id, p.lines.length]), [['kinetic', 2]]);
});
test("a line's metadata.type wins, and options split a style into two parts", () => {
  const parts = splitByScore([L('a', 1, 'verse', 'rumble'), L('b', 2, 'verse'), L('c', 12)], SECTIONS,
    { default: 'kinetic', chorus: ['kinetic', { size: 90 }] }, ['kinetic', 'rumble']);
  assert.deepEqual(parts.map(p => p.key), ['rumble', 'kinetic', 'kinetic:{"size":90}']);
});
test('options given in another key order share one part', () => {
  const parts = splitByScore([L('a', 1, 'x'), L('b', 2, 'y')], [], { default: 'kinetic', x: ['kinetic', { a: 1, b: 2 }], y: ['kinetic', { b: 2, a: 1 }] }, ['kinetic']);
  assert.deepEqual(parts.map(p => [p.key, p.lines.length]), [['kinetic:{"a":1,"b":2}', 2]]);
});
test('an unknown style id is named with the ids there are; a score needs a default', () => {
  assert.throws(() => splitByScore([L('a', 1)], [], { default: 'nope' }, ['kinetic']), /No typokinetic "nope".*kinetic/);
  assert.throws(() => splitByScore([L('a', 1)], [], {} as never, ['kinetic']), /default/);
});

test('every style folder has a valid card with its own id, a sample, and is on the list', () => {
  const dir = path.join(STUDIO, 'src', 'typokinetics');
  const folders = fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'card.json')));
  assert.deepEqual(folders.sort(), [...TYPOKINETIC_IDS].sort());
  for (const f of folders) {
    const card = parseCard(JSON.parse(fs.readFileSync(path.join(dir, f, 'card.json'), 'utf8')), TRAITS);
    assert.equal(card.id, f);
    const sample = JSON.parse(fs.readFileSync(path.join(dir, f, 'sample.json'), 'utf8'));
    assert.ok(sample.lines.length >= 4 && sample.lines.every((l: any) => l.words.length && l.end > l.start), f);
    assert.ok(fs.existsSync(path.join(dir, f, 'index.tsx')), f);
  }
});

const TABLE = { T1: { default: 'kinetic' }, T2: { default: 'kinetic', chorus: 'rumble' }, T0: null };
test('pickType: the candidate of the type step, else the pick, else nothing', () => {
  assert.deepEqual(pickType(TABLE, 'T1', { step: 'type', id: 'T2' }), TABLE.T2);
  assert.deepEqual(pickType(TABLE, 'T1', { step: 'waves', id: 'W1' }), TABLE.T1);
  assert.equal(pickType(TABLE, undefined), undefined);
  assert.equal(pickType(TABLE, 'T0'), null);
});
test('pickType names a candidate the storyboard lacks', () => {
  assert.throws(() => pickType(TABLE, 'T9'), /no type candidate "T9"/);
});

// comet-streak: its screens and its hits, with a fake measure (half the size a letter)
const W = (text: string, start: number) => ({ text, start, end: start + 0.3 });
const line = (id: string, start: number, words: string[], hero?: string) => ({
  id, text: words.join(' '), start, end: start + words.length * 0.4,
  words: words.map((w, i) => W(w, start + i * 0.4)),
  metadata: { htmlText: words.map(w => (w === hero ? `<b>${w}</b>` : w)).join(' ') },
});
const REGION = { x: 960, y: 200, width: 800, height: 600 };
const fake: Measure = (text, size) => text.length * size * 0.5;
test('cometHits: one hit per hero word, at or just before the word, strength 1', () => {
  const hits = cometHits([line('a', 10, ['draw', 'the', 'bow'], 'bow'), line('b', 14, ['hold', 'it'])], COMET_DEFAULTS);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].lineId, 'a');
  assert.ok(hits[0].t <= 10.8 && hits[0].t > 10.5);
  assert.equal(hits[0].strength, 1);
});
test('no hero marks: plain screens, no hits, nothing thrown', () => {
  const lines = [line('a', 1, ['one', 'two']), line('b', 3, ['three'])];
  assert.deepEqual(cometHits(lines, COMET_DEFAULTS), []);
  assert.equal(planScreens(lines, REGION, COMET_DEFAULTS, fake).length, 2);
});
test('every placed unit is inside the region, also when a word is wider than it', () => {
  const screens = planScreens([line('a', 1, ['a', 'supercalifragilistic', 'word'], 'supercalifragilistic')], REGION, COMET_DEFAULTS, fake);
  for (const u of screens.flatMap(s => s.units)) {
    assert.ok(u.x >= REGION.x - 0.5 && u.x + u.width <= REGION.x + REGION.width + 0.5, u.text);
  }
});
test('a song with no lines gives no screens', () => {
  assert.deepEqual(planScreens([], REGION, COMET_DEFAULTS, fake), []);
});
test("cometOptions: a score's partial comet and colours keep the other defaults; top-level fields replace", () => {
  const o = cometOptions({ comet: { speed: 9000 }, colours: { tail: '#ff0000' }, size: 90 } as never);
  assert.deepEqual(o.comet, { ...COMET_DEFAULTS.comet, speed: 9000 });
  assert.deepEqual(o.colours, { ...COMET_DEFAULTS.colours, tail: '#ff0000' });
  assert.equal(o.size, 90);
  assert.equal(o.heroScale, COMET_DEFAULTS.heroScale);
  assert.deepEqual(cometOptions(undefined), COMET_DEFAULTS);
});
const insideBox = (u: { x: number; width: number; baseline: number; size: number }, b: { x: number; y: number; width: number; height: number }) =>
  u.x >= b.x - 0.5 && u.x + u.width <= b.x + b.width + 0.5 &&
  u.baseline - u.size * 0.75 >= b.y - 0.5 && u.baseline + u.size * 0.25 <= b.y + b.height + 0.5;
test('every placed unit sits inside the region less its edge margin, wide words too', () => {
  const box = innerBox(REGION, COMET_DEFAULTS);
  assert.equal(box.x, REGION.x + edgeMargin(REGION, COMET_DEFAULTS));
  assert.ok(edgeMargin(REGION, COMET_DEFAULTS) > 0);
  const screens = planScreens([line('a', 1, ['a', 'supercalifragilistic', 'word'], 'supercalifragilistic'), line('b', 3, ['draw', 'the', 'bow'], 'bow')], REGION, COMET_DEFAULTS, fake);
  for (const u of screens.flatMap(s => s.units)) assert.ok(insideBox(u, box), u.text);
});
test('many rows in a short region still fit inside its edge margin', () => {
  const short = { x: 100, y: 100, width: 400, height: 220 };
  const box = innerBox(short, COMET_DEFAULTS);
  const words = 'we carried the long night over every hill and river'.split(' ');
  const [screen] = planScreens([line('a', 1, words, 'river')], short, COMET_DEFAULTS, fake);
  assert.ok(new Set(screen.units.map(u => u.row)).size > 1);
  for (const u of screen.units) assert.ok(insideBox(u, box), u.text);
});
test("comet-streak's card names real options: each name is a (dotted) path into its defaults, with that default", () => {
  const card = parseCard(JSON.parse(fs.readFileSync(path.join(STUDIO, 'src/typokinetics/comet-streak/card.json'), 'utf8')), TRAITS);
  for (const opt of card.options ?? []) {
    const value = opt.name.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], COMET_DEFAULTS);
    assert.equal(value, opt.default, opt.name);
  }
});
