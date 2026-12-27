// node --experimental-strip-types --test scripts/typokinetics.test.ts (npm run test:engine -w studio)
// The typokinetics shelf (src/typokinetics): its card format and its vocabulary of traits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { parseCard, type Traits } from '../src/typokinetics/card.ts';
import { TYPOKINETIC_IDS } from '../src/typokinetics/list.ts';
import { baseLabel, inWindows, partOf, partRuns, partWindows, sectionOf, splitByScore, withHeroEffect, type PartWindow } from '../src/typokinetics/sections.ts';
import { pickType } from '../src/typokinetics/storyboard.ts';
import { COMET_DEFAULTS, cometHits, cometOptions, edgeMargin, innerBox, planScreens, type Measure } from '../src/typokinetics/comet-streak/timing.ts';
import { RUMBLE_DEFAULTS, buildRumble, glyphOf, iconSlot, iconSlots, rumbleHits, rumbleOptions, rumblePicture, rumbleState, stateAt } from '../src/typokinetics/rumble/build.ts';
import { PICTURE_HOLD, scoreHits, scorePicture, scoreWantsPicture, styleIds, type StyleTable } from '../src/typokinetics/score.ts';
import { allowsProblems, drawnInWindows, held, latenessOf, latenessProblems, partBound, pictureProblems, runProblems, RUNS, timingSongs, type Drawn } from './typokinetics/conformance.ts';
import * as templateOptions from '../src/typokinetics/_template/options.ts';
import * as templatePlan from '../src/typokinetics/_template/plan.ts';
import { styleLoader } from '../src/typokinetics/load.ts';
import { storyboardLook } from '../src/mediamake/look.ts';
import { checkShelf, importAllowed, keepBeside, newStyle, readShelf, sampleFrames, shelfIndex, writeShelfIndex } from './typo-lib.ts';
import { makeDemo, NO_COVER_NOTE, plainSlug, repointDemo } from './typo-demo.ts';
import { burstFrame, busiestSecond, contactFrames, frameDiffs, songTimeLabel } from './typo-contact.ts';
import { mergeOptions } from '../src/typokinetics/options.ts';
import { KINETIC_DEFAULTS, kineticOptions } from '../src/typokinetics/kinetic/options.ts';
import { ICON_CHARS, type Box } from '../src/typokinetics/rumble/styles.ts';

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

// a made-up song for the part windows: n lines `step` apart, each 0.8 of a step long, the section of each from `pattern`
const windowSong = (pattern: string, n: number, step = 2, from = 10) =>
  Array.from({ length: n }, (_, i) => ({ id: `w${i}`, text: `w${i}`, start: from + i * step, end: from + i * step + step * 0.8, words: [], metadata: { section: pattern[i % pattern.length] } as { section?: string } }));
const TWO = ['kinetic', 'rumble'];
const twoParts = (lines: ReturnType<typeof windowSong>, sections: typeof SECTIONS = []) =>
  splitByScore(lines, sections, { default: 'kinetic', b: 'rumble', chorus: 'rumble' }, TWO);
/**
 * What is wrong with a score's windows: a part's windows out of order or empty, two windows that share time, time no
 * window holds, a line that starts outside its own part's windows or inside another's. [] when they tile the song.
 */
const windowProblems = (windows: PartWindow[][], parts: { lines: { id: string; start: number }[] }[]): string[] => {
  const out: string[] = [];
  const all = windows.flatMap((ws, part) => ws.map(w => ({ ...w, part }))).sort((a, b) => a.from - b.from);
  if (!all.length) return parts.some(p => p.lines.length) ? ['no window at all'] : [];
  if (all[0].from !== -Infinity) out.push(`nothing may draw before ${all[0].from} s`);
  if (all.at(-1)!.to !== Infinity) out.push(`nothing may draw after ${all.at(-1)!.to} s`);
  for (const w of all) if (!(w.to > w.from)) out.push(`an empty window at ${w.from} s`);
  for (let i = 0; i + 1 < all.length; i++) {
    if (all[i].to > all[i + 1].from) out.push(`two windows share ${all[i + 1].from}-${all[i].to} s`);
    if (all[i].to < all[i + 1].from) out.push(`no window holds ${all[i].to}-${all[i + 1].from} s`);
    if (all[i].part === all[i + 1].part) out.push(`a part's window is cut in two at ${all[i].to} s`);
  }
  parts.forEach((part, i) =>
    part.lines.forEach(l => {
      if (!inWindows(windows[i], l.start)) out.push(`line ${l.id} starts outside its part's windows`);
      windows.forEach((ws, j) => j !== i && inWindows(ws, l.start) && out.push(`line ${l.id} starts inside another part's window`));
    }));
  return out;
};

test('partWindows: a score with one part has one window, the whole song', () => {
  const lines = windowSong('a', 6);
  const parts = splitByScore(lines, [], { default: 'kinetic' }, TWO);
  assert.deepEqual(partWindows(parts, lines, 30), [[{ from: -Infinity, to: Infinity }]]);
  assert.deepEqual(partRuns(parts, lines, 30), [{ part: 0, from: -Infinity, to: Infinity, start: 10, end: 21.6 }]);
  for (const t of [-5, 0, 10, 1e6]) assert.ok(inWindows(partWindows(parts, lines, 30)[0], t), String(t));
  // no line, no window
  assert.deepEqual(partWindows(splitByScore([], [], { default: 'kinetic' }, TWO), [], 30), []);
});

test("partWindows: parts that take every other line change 0.2 s and a frame before each line of the other part", () => {
  for (const fps of [24, 30, 60]) {
    const lines = windowSong('ab', 6);
    const parts = twoParts(lines);
    const m = 0.2 + 1 / fps;
    const [a, b] = partWindows(parts, lines, fps);
    assert.deepEqual(a, [{ from: -Infinity, to: 12 - m }, { from: 14 - m, to: 16 - m }, { from: 18 - m, to: 20 - m }]);
    assert.deepEqual(b, [{ from: 12 - m, to: 14 - m }, { from: 16 - m, to: 18 - m }, { from: 20 - m, to: Infinity }]);
    assert.deepEqual(windowProblems([a, b], parts), []);
    // the frame at the change belongs to the part that comes, the one before to the part that leaves
    const change = Math.ceil((12 - m) * fps - 1e-6) / fps;
    assert.ok(inWindows(b, change) && !inWindows(a, change), `${fps} fps: the frame at the change`);
    assert.ok(inWindows(a, change - 1 / fps) && !inWindows(b, change - 1 / fps), `${fps} fps: the frame before the change`);
  }
});

test("partWindows: a part's own lines in a row share one window (every two lines, and by the manifest's sections)", () => {
  const lines = windowSong('aabb', 8);
  const parts = twoParts(lines);
  const m = 0.2 + 1 / 30;
  assert.deepEqual(partWindows(parts, lines, 30), [
    [{ from: -Infinity, to: 14 - m }, { from: 18 - m, to: 22 - m }],
    [{ from: 14 - m, to: 18 - m }, { from: 22 - m, to: Infinity }],
  ]);
  assert.deepEqual(windowProblems(partWindows(parts, lines, 30), parts), []);
  // sections of the manifest: a verse of 5 lines, then a chorus; the lines carry no section of their own
  const plain = windowSong('a', 8, 2, 1).map(l => ({ ...l, metadata: {} }));
  const bySection = twoParts(plain, SECTIONS);
  assert.deepEqual(bySection.map(p => p.lines.length), [5, 3]);
  assert.deepEqual(partWindows(bySection, plain, 30), [[{ from: -Infinity, to: 11 - m }], [{ from: 11 - m, to: Infinity }]]);
  // lines given out of song order give the same windows
  assert.deepEqual(partWindows(parts, [...lines].reverse(), 30), partWindows(parts, lines, 30));
});

test('partWindows: the windows tile the song on fast and uneven songs, three parts too; lines that start together leave no empty window', () => {
  const songs = [windowSong('ab', 40, 0.3), windowSong('abb', 30, 0.5), windowSong('aabab', 25, 1.1), windowSong('ab', 12, 0.1)];
  for (const lines of songs)
    for (const fps of [24, 30, 60]) {
      const parts = twoParts(lines);
      assert.deepEqual(windowProblems(partWindows(parts, lines, fps), parts).filter(p => !/starts (outside|inside)/.test(p)), [], `${lines.length} lines at ${fps} fps`);
    }
  const three = windowSong('abc', 12);
  const parts3 = splitByScore(three, [], { default: 'kinetic', b: 'rumble', c: 'comet-streak' }, [...TWO, 'comet-streak']);
  assert.equal(parts3.length, 3);
  assert.deepEqual(windowProblems(partWindows(parts3, three, 30), parts3), []);
  // two lines of two parts with one start: the later one in the list has the time. When that is the part already
  // drawing, the other part gets no window there and the two stretches close up into one
  const [a0, a1] = windowSong('a', 2);
  const same = { ...a1, id: 'same', metadata: { section: 'b' } };
  const m = 0.2 + 1 / 30;
  assert.deepEqual(partWindows(twoParts([a0, same, a1]), [a0, same, a1], 30), [[{ from: -Infinity, to: Infinity }], []]);
  assert.deepEqual(partWindows(twoParts([a0, a1, same]), [a0, a1, same], 30), [[{ from: -Infinity, to: 12 - m }], [{ from: 12 - m, to: Infinity }]]);
});

test('partWindows need check: windows that overlap, leave a gap, split a part or shut a line out are each named', () => {
  const lines = windowSong('ab', 4);
  const parts = twoParts(lines);
  const good = partWindows(parts, lines, 30);
  assert.deepEqual(windowProblems(good, parts), []);
  const edit = (f: (w: PartWindow[][]) => void) => {
    const copy = good.map(ws => ws.map(w => ({ ...w })));
    f(copy);
    return windowProblems(copy, parts).join('; ');
  };
  assert.match(edit(w => { w[0][0].to += 0.5; }), /two windows share/);
  assert.match(edit(w => { w[0][0].to -= 0.5; }), /no window holds/);
  assert.match(edit(w => { w[1][0].from = 12.5; w[0][0].to = 12.5; }), /line w1 starts outside its part's windows; line w1 starts inside another part's window/);
  assert.match(edit(w => { w[0][0].from = 0; }), /nothing may draw before 0 s/);
  assert.match(edit(w => { w[1].pop(); w[0][1].to = Infinity; }), /starts outside/);
  // every line of a part every style used to draw over the whole song: the old behaviour is what the check refuses
  assert.match(windowProblems([[{ from: -Infinity, to: Infinity }], [{ from: -Infinity, to: Infinity }]], parts).join('; '), /two windows share/);
});

test('every style folder has a valid card with its own id, a sample, and is on the list', () => {
  const dir = path.join(STUDIO, 'src', 'typokinetics');
  const folders = fs.readdirSync(dir).filter(f => !f.startsWith('_') && fs.existsSync(path.join(dir, f, 'card.json')));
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

// rumble: screens worked out from the lines, on any song (no beats, no sections, no hero marks)
const BARE = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 30 } };
test('rumble: a screen for every word, no beats needed', () => {
  const lines = [line('a', 1, ['pump', 'it', 'up'], 'pump'), line('b', 4, ['one', 'more', 'rep'])];
  const r = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  const shown = new Set(r.screens.flatMap(s => s.words ?? []));
  for (const w of ['PUMP', 'IT', 'UP', 'ONE', 'MORE', 'REP']) assert.ok(shown.has(w), w);
});
test('rumble: no state lasts under 5 frames', () => {
  const lines = Array.from({ length: 12 }, (_, i) => line(`l${i}`, 1 + i * 0.5, ['go', 'now'], 'go'));
  const r = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  let run = 1;
  for (let f = 1; f < r.inv.length; f++) {
    if (r.inv[f] === r.inv[f - 1]) run++;
    else { assert.ok(run >= 5, `a ${run}-frame state before frame ${f}`); run = 1; }
  }
});
test('rumble: neighbours never share a hand, and the same input gives the same screens', () => {
  const lines = [line('a', 1, ['yeah', 'yeah', 'yeah', 'yeah'])];
  const a = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  const b = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  assert.deepEqual(a.screens, b.screens);
  for (let i = 1; i < a.screens.length; i++) assert.notEqual(a.screens[i].style, a.screens[i - 1].style);
});
test('rumble: direction overrides one screen and adds a title', () => {
  const lines = [line('a', 6, ['pump', 'it'])];
  const r = buildRumble(lines, BARE as never, REGION, { ...RUMBLE_DEFAULTS, direction: { title: { text: 'PUMP IT UP', from: 0, to: 5 }, screens: { 'a:0': { style: 'graffiti' } } } });
  assert.ok(r.screens[0].from < 5);
  assert.equal(r.screens.find(s => (s.words ?? []).includes('PUMP') && s.from >= 5)!.style, 'graffiti');
});
test('rumble glyphs: 26 Latin fonts and the icon set; "?" stands in for a missing letter, a missing icon draws nothing', () => {
  const G = JSON.parse(fs.readFileSync(path.join(STUDIO, 'src/typokinetics/rumble/glyphs.json'), 'utf8'));
  assert.equal(Object.keys(G).length, 27);
  const latin = Object.entries<any>(G).filter(([k]) => k !== 'icons').map(([, f]) => f);
  assert.equal(latin.length, 26);
  for (const f of latin) for (const ch of 'AZaz09?') assert.ok(f.glyphs[ch], ch);
  for (const ch of ICON_CHARS) assert.ok(G.icons.glyphs[ch], ch);
  assert.equal(glyphOf(latin[0], 'త', G.icons), latin[0].glyphs['?']);
  assert.equal(glyphOf(latin[0], ICON_CHARS[0], G.icons), G.icons.glyphs[ICON_CHARS[0]]);
  assert.equal(glyphOf(latin[0], ICON_CHARS[0], { unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: {} }), undefined);
});
test('rumble icons: a row under a long screen, beside the words for a quick one, never one of the last two again', () => {
  const lines = [
    line('a', 0, ['fire', 'burns']), // a quick fire: beside the words
    line('b', 4, ['big', 'fire']), // fire again, too soon
    line('c', 8, ['dark', 'night']),
    line('d', 11, ['hot', 'fire']), // still one of the last two
    line('e', 14, ['old', 'wall']),
    line('f', 17, ['more', 'fire']), // the last two are wall and night: fire comes back
  ];
  const r = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  const rows = r.screens.filter(s => /[\u{1F300}-\u{1FAFF}]/u.test(s.text ?? '')).map(s => [s.line, [...(s.text ?? '')].pop()]);
  assert.deepEqual(rows, [['c', '\u{1F319}'], ['e', '\u{1F9F1}'], ['f', '\u{1F525}']]);
  assert.deepEqual(r.sideIcons.map(s => [s.line, s.text]), [['a', '\u{1F525}']]);
  assert.equal(r.sideIcons[0].to - r.sideIcons[0].from, 0.7);
});
test('rumble: no direction, no chains: a repeated word keeps the inversion worked out for it', () => {
  const lines = [line('a', 0, ['fear', 'fear', 'fear', 'fear'])];
  const plain = buildRumble(lines, BARE as never, REGION, RUMBLE_DEFAULTS);
  const chained = buildRumble(lines, BARE as never, REGION, { ...RUMBLE_DEFAULTS, direction: { chains: ['fear'] } });
  assert.ok(plain.inv.every(v => v === 0));
  const states = chained.screens.filter(s => s.words?.[0] === 'FEAR').map(s => stateAt(chained, (s.from + s.to) / 2));
  assert.deepEqual(states.slice(0, 2), [1, 0]);
});
const SONG = {
  ...BARE,
  sections: [{ label: 'verse-1', from: 0, to: 4 }, { label: 'chorus-1', from: 4, to: 8 }],
  beats: { bpm: 120, list: Array.from({ length: 16 }, (_, i) => ({ t: i * 0.5 })), downbeats: [0, 2, 4, 6] },
};
const songLines = () => [
  line('v', 0.5, ['we', 'carried', 'the', 'night'], 'night'),
  line('c', 4.2, ['rise', 'up', 'now'], 'rise'),
  line('x', 6.4, ['é', 'త', 'ok']),
];
const insideRegion = (b: Box, region: typeof REGION) => {
  const [cx, cy, w, h] = b;
  const x0 = region.x + (cx - w / 2) * region.width, x1 = region.x + (cx + w / 2) * region.width;
  const y0 = region.y + (cy - h / 2) * region.height, y1 = region.y + (cy + h / 2) * region.height;
  return x0 >= region.x - 1e-6 && x1 <= region.x + region.width + 1e-6 && y0 >= region.y - 1e-6 && y1 <= region.y + region.height + 1e-6;
};
test('rumble: every box of every screen is inside the region, a small region too', () => {
  for (const region of [REGION, { x: 40, y: 900, width: 300, height: 120 }]) {
    const r = buildRumble(songLines(), SONG as never, region, { ...RUMBLE_DEFAULTS, direction: { title: { text: 'RISE UP', from: 0, to: 0.45 }, devices: [{ at: 7.6, to: 8.2, doodle: 'holes' }, { at: 8.3, to: 8.9, doodle: 'ring' }] } });
    for (const s of [...r.screens, ...r.sideIcons]) {
      const boxes = s.box === undefined ? [] : Array.isArray(s.box[0]) ? (s.box as Box[]) : [s.box as Box];
      for (const b of boxes) assert.ok(insideRegion(b, region), `${s.id} ${b}`);
      for (const [px, py] of s.pts ?? []) assert.ok(px >= 0 && px <= 1 && py >= 0 && py <= 1, s.id);
    }
  }
});
test('rumble: a word with characters the outlines lack still gets its screen; chorus lines hold black', () => {
  const r = buildRumble(songLines(), SONG as never, REGION, RUMBLE_DEFAULTS);
  assert.ok(r.screens.some(s => (s.words ?? []).includes('త')));
  const chorus = r.screens.find(s => (s.words ?? []).includes('UP'))!;
  assert.equal(stateAt(r, (chorus.from + chorus.to) / 2), 1);
  assert.equal(stateAt(r, 0.2), 0);
});
test('rumble: allCaps off keeps the words as written', () => {
  const r = buildRumble([line('a', 1, ['Rise', 'up'])], BARE as never, REGION, { ...RUMBLE_DEFAULTS, allCaps: false });
  assert.ok(r.screens.some(s => (s.words ?? []).includes('Rise')));
});
test('rumble: a strobe the direction gives runs its loop; outside it no state is under 5 frames', () => {
  const o = { ...RUMBLE_DEFAULTS, direction: { strobe: { from: 2, to: 3, loop: [1, 1, 0, 0, 2, 2] }, black: [{ from: 5, to: 6 }] } };
  const r = buildRumble(songLines(), SONG as never, REGION, o);
  assert.deepEqual([...r.inv.slice(60, 66)], [1, 1, 0, 0, 2, 2]);
  assert.equal(stateAt(r, 5.5), 1);
  assert.equal(stateAt(r, 4.5), 0); // the given black replaces the chorus's
});
test('rumbleHits: a hit at each hero screen, or the impacts the direction gives', () => {
  const hits = rumbleHits(songLines(), RUMBLE_DEFAULTS, SONG as never);
  assert.deepEqual(hits.map(h => h.lineId), ['v', 'c']);
  assert.ok(hits.every(h => h.strength === 1));
  assert.ok(hits[1].t <= 4.2 && hits[1].t > 4.1);
  const given = rumbleHits(songLines(), { ...RUMBLE_DEFAULTS, direction: { impacts: [4.3, 0.6] } }, SONG as never);
  assert.deepEqual(given.map(h => [h.t, h.lineId]), [[0.6, 'v'], [4.3, 'c']]);
});
test('rumbleOptions: given fields replace the defaults, and direction is taken whole', () => {
  const direction = { impacts: [1] };
  const o = rumbleOptions({ ink: '#111111', direction } as never);
  assert.equal(o.ink, '#111111');
  assert.equal(o.paper, RUMBLE_DEFAULTS.paper);
  assert.equal(o.allCaps, true);
  assert.equal(o.direction, direction);
  assert.deepEqual(rumbleOptions(undefined), RUMBLE_DEFAULTS);
});
test('rumbleOptions: a direction given as JSON text builds the same as the object; empty text is none, bad JSON says so', () => {
  const direction = { title: { text: 'PUMP IT UP', from: 0, to: 0.45 }, impacts: [4.3], icons: { from: 0, to: 8 } };
  const a = buildRumble(songLines(), SONG as never, REGION, rumbleOptions({ direction } as never));
  const b = buildRumble(songLines(), SONG as never, REGION, rumbleOptions({ direction: JSON.stringify(direction) } as never));
  assert.deepEqual(b, a);
  assert.equal(rumbleOptions({ direction: '' } as never).direction, undefined);
  assert.deepEqual(rumbleOptions({ direction: '  ' } as never), RUMBLE_DEFAULTS);
  assert.throws(() => rumbleOptions({ direction: '{ title: ' } as never), /direction option is not valid JSON/);
});
test('rumble: a chorus hero advances the hero count, so the next verse hero (not ending its line) keeps paper', () => {
  const sections = [{ label: 'verse-1', from: 0, to: 4 }, { label: 'chorus-1', from: 4, to: 8 }, { label: 'verse-2', from: 8, to: 12 }];
  const m = { ...BARE, sections };
  const storm = (chorusHero?: string) => {
    const lines = [line('v1', 0.5, ['night', 'falls'], 'night'), line('c', 4.2, ['rise', 'again'], chorusHero), line('v2', 8.5, ['storm', 'comes'], 'storm')];
    const r = buildRumble(lines, m as never, REGION, RUMBLE_DEFAULTS);
    const sc = r.screens.find(s => (s.words ?? []).includes('STORM'))!;
    return stateAt(r, (sc.from + sc.to) / 2);
  };
  assert.equal(storm(undefined), 1); // second hero counted: it inverts
  assert.equal(storm('rise'), 0); // the chorus hero made it the third
});
test('rumbleState: the state the scene draws, from the same options', () => {
  const o = { ink: '#222222', direction: JSON.stringify({ strobe: { from: 2, to: 3, loop: [1, 1, 0, 0, 2, 2] } }) };
  const state = rumbleState(songLines(), o as never, SONG as never);
  const r = buildRumble(songLines(), SONG as never, REGION, rumbleOptions(o as never));
  for (const t of [0.2, 2.05, 2.1, 2.15, 4.5, 6.6, 7.9]) assert.equal(state(t), stateAt(r, t), String(t));
});
test('rumble icon slots: 2 bars when the bpm is known, else 3.2 s; edges are multiples of the slot from 0; direction.icons bounds them', () => {
  assert.equal(iconSlot(null), 3.2);
  assert.equal(iconSlot(150), 3.2);
  assert.equal(iconSlot(120), 4);
  const slots = iconSlots(3.2, { from: 12.8, to: 197.6 });
  assert.equal(slots[0], 12.8);
  assert.ok(slots.at(-1)! < 197.6 && slots.at(-1)! + 3.2 >= 197.6);
  for (const s of slots) assert.ok(Math.abs(s / 3.2 - Math.round(s / 3.2)) < 1e-9, String(s));
  assert.deepEqual(iconSlots(4, { from: 5, to: 13 }), [4, 8, 12]);
  const lines = [line('a', 0, ['fire', 'burns']), line('c', 8, ['dark', 'night']), line('e', 14, ['old', 'wall'])];
  const bounded = buildRumble(lines, BARE as never, REGION, { ...RUMBLE_DEFAULTS, direction: { icons: { from: 6.4, to: 12.8 } } });
  const iconAt = [...bounded.screens.filter(s => /[\u{1F300}-\u{1FAFF}]/u.test(s.text ?? '')), ...bounded.sideIcons].map(s => s.line);
  assert.deepEqual(iconAt, ['c']);
});
test("rumble's card names real options: each name is a (dotted) path into its defaults, with that default", () => {
  const card = parseCard(JSON.parse(fs.readFileSync(path.join(STUDIO, 'src/typokinetics/rumble/card.json'), 'utf8')), TRAITS);
  assert.ok((card.options ?? []).some(o => o.name === 'direction' && o.type === 'text'));
  for (const opt of card.options ?? []) {
    const value = opt.name.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], RUMBLE_DEFAULTS);
    // a text option with no default (direction) is the empty text
    assert.equal(value ?? '', opt.default, opt.name);
  }
});

test('checkShelf: the real shelf has no errors', () => {
  assert.deepEqual(checkShelf(STUDIO).errors, []);
  assert.deepEqual(readShelf(STUDIO).map(s => s.card.id).sort(), [...TYPOKINETIC_IDS].sort());
});

test('checkShelf: names a folder off the list, a wrong id, a banned import and missing licences', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-typo-'));
  const put = (rel: string, text: string) => {
    const p = path.join(tmp, 'src/typokinetics', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  put('traits.json', fs.readFileSync(path.join(STUDIO, 'src/typokinetics/traits.json'), 'utf8'));
  put('list.ts', 'export const TYPOKINETIC_IDS = [] as const;\n');
  put('ghost/card.json', JSON.stringify({ id: 'other', name: 'G', about: 'g' }));
  put('ghost/sample.json', '{"lines":[]}');
  put('ghost/index.tsx', "import x from '../../remix/measure';\n");
  put('ghost/glyphs.json', '{}');
  const { errors } = checkShelf(tmp);
  for (const re of [/ghost.*list/, /ghost.*id/, /ghost.*remix\/measure/, /ghost.*LICENSES/]) assert.ok(errors.some(e => re.test(e)), String(re));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('parts: comet-streak offers heroEffect, kinetic and rumble do not', () => {
  const cards = readShelf(STUDIO).map(s => s.card);
  assert.equal(partOf('comet-streak', 'heroEffect', cards), true);
  assert.equal(partOf('kinetic', 'heroEffect', cards), false);
  assert.equal(partOf('rumble', 'heroEffect', cards), false);
});

test('withHeroEffect: an id with the part gives it as heroEffectPart; none or empty leaves the options; an id without it says so', () => {
  const find = (id: string) => (id === 'comet-streak' ? 'the comet' : undefined);
  assert.deepEqual(withHeroEffect({ size: 1, heroEffect: 'comet-streak' }, find), { size: 1, heroEffect: 'comet-streak', heroEffectPart: 'the comet' });
  assert.deepEqual(withHeroEffect({ size: 1 }, find), { size: 1 });
  assert.deepEqual(withHeroEffect({ heroEffect: '' }, find), { heroEffect: '' });
  assert.throws(() => withHeroEffect({ heroEffect: 'rumble' }, find), { message: 'The typokinetic "rumble" has no heroEffect part' });
});

test('checkShelf: a card that lists a part its index.tsx never mentions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-typo-'));
  const put = (rel: string, text: string) => {
    const p = path.join(tmp, 'src/typokinetics', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  put('traits.json', fs.readFileSync(path.join(STUDIO, 'src/typokinetics/traits.json'), 'utf8'));
  put('lone/card.json', JSON.stringify({ id: 'lone', name: 'L', about: 'l', parts: ['heroEffect'] }));
  put('lone/sample.json', '{"lines":[]}');
  put('lone/index.tsx', 'export default { Scene: () => null, defaults: {} };\n');
  writeShelfIndex(tmp);
  assert.ok(checkShelf(tmp).errors.some(e => /lone.*heroEffect/.test(e)));
  put('lone/index.tsx', 'export default { Scene: () => null, defaults: {}, parts: { heroEffect: () => null } };\n');
  assert.deepEqual(checkShelf(tmp).errors, []);
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A shelf in a temp folder: the traits and the given style folders (card, sample, index). */
const tempShelf = (ids: string[]) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-typo-'));
  const put = (rel: string, text: string) => {
    const p = path.join(tmp, 'src/typokinetics', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  put('traits.json', fs.readFileSync(path.join(STUDIO, 'src/typokinetics/traits.json'), 'utf8'));
  for (const id of ids) {
    put(`${id}/card.json`, JSON.stringify({ id, name: id, about: id }));
    put(`${id}/sample.json`, '{"lines":[]}');
    put(`${id}/index.tsx`, 'export default { Scene: () => null, defaults: {} };\n');
  }
  const read = (rel: string) => fs.readFileSync(path.join(tmp, 'src/typokinetics', rel), 'utf8');
  return { tmp, put, read, done: () => fs.rmSync(tmp, { recursive: true, force: true }) };
};

test('mm typo index: writes list.ts and registry.ts from the folders, sorted, the same bytes on every run; skips _ folders', () => {
  const shelf = tempShelf(['zeta', 'alpha', 'mid-one']);
  shelf.put('_template/card.json', JSON.stringify({ id: '_template', name: 't', about: 't' }));
  shelf.put('no-card/index.tsx', 'export default {};\n');
  assert.deepEqual(writeShelfIndex(shelf.tmp), ['list.ts', 'registry.ts']);
  const list = shelf.read('list.ts');
  const registry = shelf.read('registry.ts');
  for (const text of [list, registry]) assert.match(text.split('\n')[0], /^\/\/ Generated by `mm typo index`.*not edited by hand/i);
  assert.match(list, /TYPOKINETIC_IDS = \[\n  'alpha',\n  'mid-one',\n  'zeta',\n\] as const;/);
  assert.match(list, /export type TypokineticId = \(typeof TYPOKINETIC_IDS\)\[number\];/);
  assert.match(registry, /'alpha': \(\) => import\('\.\/alpha\/index\.tsx'\),\n  'mid-one': \(\) => import\('\.\/mid-one\/index\.tsx'\),\n  'zeta': /);
  assert.match(registry, /export const LOADERS: Record<TypokineticId, \(\) => Promise<\{ default: Typokinetic<any> \}>>/);
  assert.doesNotMatch(list + registry, /_template|no-card/);
  // a second run changes nothing, byte for byte
  assert.deepEqual(writeShelfIndex(shelf.tmp), []);
  assert.equal(shelf.read('list.ts'), list);
  assert.equal(shelf.read('registry.ts'), registry);
  assert.deepEqual(shelfIndex(shelf.tmp), { 'list.ts': list, 'registry.ts': registry });
  assert.deepEqual(checkShelf(shelf.tmp).errors, []);
  shelf.done();
});

test('checkShelf: a list or registry the folders no longer match says to run mm typo index', () => {
  const shelf = tempShelf(['alpha']);
  writeShelfIndex(shelf.tmp);
  shelf.put('beta/card.json', JSON.stringify({ id: 'beta', name: 'b', about: 'b' }));
  shelf.put('beta/sample.json', '{"lines":[]}');
  shelf.put('beta/index.tsx', 'export default { Scene: () => null, defaults: {} };\n');
  const stale = checkShelf(shelf.tmp).errors;
  assert.ok(stale.some(e => /beta.*list\.ts.*mm typo index/.test(e)), stale.join('\n'));
  assert.ok(stale.some(e => /registry\.ts.*mm typo index/.test(e)), stale.join('\n'));
  writeShelfIndex(shelf.tmp);
  assert.deepEqual(checkShelf(shelf.tmp).errors, []);
  // a hand edit to a generated file is caught too
  shelf.put('registry.ts', shelf.read('registry.ts').replace("'beta'", "'gamma'"));
  assert.ok(checkShelf(shelf.tmp).errors.some(e => /registry\.ts.*mm typo index/.test(e)));
  shelf.done();
});

test('sampleFrames: 9 seconds from 42 s at 30 fps', () => {
  assert.deepEqual(sampleFrames(42, 9, 30), { from: 1260, to: 1529 });
});

test("kineticOptions: a score's partial size, tracking, colours and fonts keep the other defaults; top-level fields replace", () => {
  const o = kineticOptions({ size: { hero: 90 } } as never);
  assert.deepEqual(o.size, { caps: KINETIC_DEFAULTS.size!.caps, hero: 90 });
  assert.deepEqual(kineticOptions({ tracking: { caps: 0.1 } } as never).tracking, { caps: 0.1, hero: KINETIC_DEFAULTS.tracking!.hero });
  const c = kineticOptions({ colors: { caps: '#000000' } } as never).colors!;
  assert.equal(c.caps, '#000000');
  assert.deepEqual(c.metal, KINETIC_DEFAULTS.colors!.metal);
  const f = kineticOptions({ fonts: { hero: { family: 'X', file: 'x.ttf' } } } as never).fonts!;
  assert.deepEqual(f.caps, KINETIC_DEFAULTS.fonts!.caps);
  assert.equal(f.hero.family, 'X');
  assert.equal(kineticOptions({ wordSpace: 1 }).wordSpace, 1);
  assert.deepEqual(kineticOptions(undefined), KINETIC_DEFAULTS);
  const part = () => null;
  const h = kineticOptions({ heroEffect: 'comet-streak', heroEffectPart: part });
  assert.equal(h.heroEffect, 'comet-streak');
  assert.equal(h.heroEffectPart, part);
});

// the score's hits and picture, with the shelf's pure parts of each style (index.ts passes the shelf's own)
const STYLES: StyleTable = {
  kinetic: { defaults: {} },
  'comet-streak': { defaults: COMET_DEFAULTS, hits: cometHits as never },
  rumble: { defaults: RUMBLE_DEFAULTS, hits: rumbleHits, picture: rumblePicture },
};
const MIXED = { default: 'rumble', chorus: 'comet-streak' };
const mixedSong = () => ({ ...SONG, lyrics: songLines() });

test("scoreHits: every part's hits from its own lines, merged in time order, with the loaded styles", () => {
  const m = mixedSong();
  const [v, c, x] = m.lyrics;
  const want = [...rumbleHits([v], RUMBLE_DEFAULTS, m as never), ...cometHits([c, x], COMET_DEFAULTS)].sort((a, b) => a.t - b.t);
  assert.ok(want.length >= 2);
  assert.deepEqual(scoreHits(m.lyrics, MIXED, m as never, STYLES), want);
  assert.deepEqual(scoreHits(m.lyrics, { default: 'kinetic' }, m as never, STYLES), []);
  // only the lines given are scored
  assert.deepEqual(scoreHits([c, x], MIXED, m as never, STYLES), cometHits([c, x], COMET_DEFAULTS));
});

test("scorePicture: rumble's stretch follows its state (paper light, ink dark); comet-streak's and the gaps are null", () => {
  const m = mixedSong();
  const [v, c, x] = m.lyrics;
  const picture = scorePicture(m.lyrics, MIXED, m as never, STYLES);
  const state = rumbleState([v], {}, m as never);
  const seen = new Set<string>();
  for (let t = v.start; t < v.end; t += 1 / 30) {
    const want = state(t) === 0 ? 'light' : 'dark';
    assert.equal(picture(t), want, String(t));
    seen.add(want);
  }
  assert.deepEqual([...seen].sort(), ['dark', 'light']);
  for (const t of [0, v.end + 0.01, c.start + 0.1, x.start + 0.1, 20]) assert.equal(picture(t), null, String(t));
  // a score with no style that has a picture wants none anywhere
  assert.equal(scorePicture(m.lyrics, { default: 'comet-streak' }, m as never, STYLES)(v.start + 0.1), null);
  assert.equal(scoreWantsPicture(MIXED, m.lyrics, STYLES), true);
  assert.equal(scoreWantsPicture({ default: 'kinetic', chorus: ['comet-streak', {}] }, m.lyrics, STYLES), false);
});

test("scoreWantsPicture: a line whose metadata.type names a style with a picture wants one, though the score never names it", () => {
  const m = mixedSong();
  const [v, c, x] = m.lyrics;
  const typed = [{ ...v, metadata: { ...v.metadata, type: 'rumble' } }, c, x];
  const score = { default: 'comet-streak' };
  assert.equal(scoreWantsPicture(score, m.lyrics, STYLES), false);
  assert.equal(scoreWantsPicture(score, typed, STYLES), true);
  const picture = scorePicture(typed, score, m as never, STYLES);
  const state = rumbleState([typed[0]], {}, m as never);
  for (let t = v.start; t < v.end; t += 0.25) assert.equal(picture(t), state(t) === 0 ? 'light' : 'dark', String(t));
});

// two stand-in styles that each ask for one tone over the whole song, as the shelf's dark styles do
const TONE_STYLES: StyleTable = {
  kinetic: { defaults: {}, picture: () => () => 'dark' },
  rumble: { defaults: {}, picture: () => () => 'dark' },
  'comet-streak': { defaults: {}, picture: () => () => 'light' },
  plain: { defaults: {} },
};
const gapSong = (gap: number, length = 1) => {
  const lines = [0, 1, 2, 3].map(i => ({ id: `g${i}`, text: `g${i}`, start: 10 + i * (length + gap), end: 10 + i * (length + gap) + length, words: [], metadata: { section: 'ab'[i % 2] } }));
  return { lines, manifest: { ...BARE, lyrics: lines, audio: { src: '', duration: 40 } } as never };
};

test('scorePicture: two parts that ask for the same picture keep it across a gap under 0.5 s between their lines; a longer gap shows the picture as it is', () => {
  assert.equal(PICTURE_HOLD, 0.5);
  const fps = 30;
  const held = gapSong(0.3);
  const both = scorePicture(held.lines, { default: 'kinetic', b: 'rumble' }, held.manifest, TONE_STYLES, fps);
  for (let t = held.lines[0].start; t < held.lines[3].end - 1e-9; t += 1 / fps) assert.equal(both(t), 'dark', `at ${t.toFixed(2)} s`);
  assert.equal(both(held.lines[0].start - 0.01), null, 'before the first line');
  assert.equal(both(held.lines[3].end + 0.01), null, 'after the last line');
  assert.deepEqual(pictureProblems(both, 0, 30, fps), []);
  // need check: the picture as it is for each gap, as a run that ends with its line gives, breaks the 3-a-second cap
  const fast = gapSong(0.1, 0.4);
  const gapped = (t: number) => (fast.lines.some(l => l.start <= t && t < l.end) ? 'dark' : null);
  assert.match(pictureProblems(gapped, 0, 30, fps).join('; '), /picture changes in the second/);
  assert.deepEqual(pictureProblems(scorePicture(fast.lines, { default: 'kinetic', b: 'rumble' }, fast.manifest, TONE_STYLES, fps), 0, 30, fps), []);
  // a gap of 0.5 s or more: null from the line's end to the next line's start, as before
  const apart = gapSong(0.6);
  const wide = scorePicture(apart.lines, { default: 'kinetic', b: 'rumble' }, apart.manifest, TONE_STYLES, fps);
  assert.equal(wide(apart.lines[0].end - 0.01), 'dark');
  for (const t of [apart.lines[0].end + 0.01, apart.lines[1].start - 0.3, apart.lines[1].start - 0.01]) assert.equal(wide(t), null, `at ${t.toFixed(2)} s`);
  assert.equal(wide(apart.lines[1].start), 'dark');
});

test("scorePicture: each part answers only inside its windows: the picture changes with the part, 0.2 s and a frame before the other part's line", () => {
  for (const fps of [24, 30, 60]) {
    const { lines, manifest } = gapSong(0.3);
    const score = { default: 'kinetic', b: 'comet-streak' };
    const want = scorePicture(lines, score, manifest, TONE_STYLES, fps);
    const windows = partWindows(splitByScore(lines, [], score, Object.keys(TONE_STYLES)), lines, fps);
    for (let f = Math.round(lines[0].start * fps); f / fps < lines[3].end - 1e-9; f++) {
      const t = f / fps;
      assert.equal(want(t), inWindows(windows[0], t) ? 'dark' : 'light', `${fps} fps, at ${t.toFixed(3)} s`);
    }
    // lines that overlap: the part that leaves stops answering where its window closes, though its line is still sung
    const [a, b] = lines;
    const over = [a, { ...b, start: a.end - 0.5 }];
    const lapped = scorePicture(over, score, { ...BARE, lyrics: over } as never, TONE_STYLES, fps);
    const change = over[1].start - 0.2 - 1 / fps;
    assert.equal(lapped(change - 0.01), 'dark');
    assert.equal(lapped(change + 0.01), 'light');
    assert.equal(lapped(a.end - 0.01), 'light', "the first part's line is still sung, in the other part's window");
    // beside a style with no picture wish, the wish ends where the window does and the gap is the picture as it is
    const alone = scorePicture(lines, { default: 'kinetic', b: 'plain' }, manifest, TONE_STYLES, fps);
    assert.equal(alone(lines[0].end + 0.01), 'dark', 'held to the end of its window');
    assert.equal(alone(lines[1].start - 0.2 - 1 / fps + 0.001), null);
    assert.equal(alone(lines[1].start + 0.1), null);
  }
});

test("scorePicture over pairs of the shelf's picture styles: no pair that keeps its own picture steady breaks the picture cap, on verses and a chant", async () => {
  const shelf = path.join(STUDIO, 'src/typokinetics');
  // the styles whose index.tsx gives `picture: () => () => 'dark'`
  const table: StyleTable = Object.fromEntries(['colour-cycle', 'glow-on', 'smear-in', 'word-conveyor'].map(id => [id, { defaults: {}, picture: () => () => 'dark' as const }]));
  const OWN = { 'beat-flip': 'plan', 'ink-splash': 'plan', 'letter-mosaic': 'plan', 'new-look-per-line': 'plan', 'picture-cuts': 'plan', 'picture-in-letters': 'timing', 'scene-captions': 'plan', 'shape-wipe': 'timing', 'stretch-morph': 'plan' };
  for (const [id, file] of Object.entries(OWN)) {
    const { pictureOf } = await import(path.join(shelf, id, `${file}.ts`));
    assert.equal(typeof pictureOf, 'function', `${id}/${file}.ts has no pictureOf`);
    table[id] = { defaults: {}, picture: pictureOf };
  }
  // These two change the picture by themselves on their own lines (a flip, a new cut a line). Beside another picture
  // style every change of part adds its own change to theirs: that sum is the screen's rate, which no part can keep
  // alone, and is not held here.
  const OWN_CHANGES = ['beat-flip', 'picture-cuts'];
  const WORDS = 'amber birch cedar delta ember fjord grove haven inlet jade kelp lumen marsh north opal pine quartz reef stone tidal'.split(' ');
  const song = (pattern: string, n: number, wordsPer: number, step: number, dur: number, gap: number) => {
    const lines: { id: string; text: string; start: number; end: number; words: { text: string; start: number; end: number }[]; metadata: { section: string } }[] = [];
    let t = 2;
    for (let i = 0; i < n; i++) {
      const words = Array.from({ length: wordsPer }, (_, k) => ({ text: WORDS[(i * wordsPer + k) % WORDS.length], start: +(t + k * step).toFixed(3), end: +(t + k * step + dur).toFixed(3) }));
      lines.push({ id: `l-${i}`, text: words.map(w => w.text).join(' '), start: words[0].start, end: words.at(-1)!.end, words, metadata: { section: pattern[i % pattern.length] } });
      t = words.at(-1)!.end + gap;
    }
    return lines;
  };
  const SONGS = { 'sections of 4 lines': song('aaaabbbb', 24, 4, 0.45, 0.35, 0.15), 'every line': song('ab', 24, 4, 0.45, 0.35, 0.15), 'a chant, every line': song('ab', 32, 2, 0.22, 0.18, 0.1) };
  const problems = (a: string, b: string, lines: ReturnType<typeof song>, gaps = false) => {
    const end = lines.at(-1)!.end + 3;
    const manifest = { ...BARE, lyrics: lines, audio: { src: '', duration: end } } as never;
    const want = scorePicture(lines, { default: a, b }, manifest, { [a]: table[a], [b]: table[b] }, 30);
    // `gaps`: the picture as it is between any two lines, as a run that ended with its line gave
    return pictureProblems(gaps ? t => (lines.some(l => l.start <= t && t < l.end) ? want(t) : null) : want, 0, end - 0.1, 30);
  };
  const ids = Object.keys(table);
  let pairs = 0;
  let needed = 0;
  for (const [name, lines] of Object.entries(SONGS))
    for (const a of ids)
      for (const b of ids) {
        if (a === b) continue;
        const found = problems(a, b, lines);
        // whatever the pair, every answer is a picture want and no flash outstays its 0.2 s
        assert.deepEqual(found.filter(p => !/picture changes in the second/.test(p)), [], `${a} + ${b}, ${name}`);
        if (OWN_CHANGES.includes(a) || OWN_CHANGES.includes(b)) continue;
        pairs++;
        assert.deepEqual(found, [], `${a} + ${b}, ${name}`);
        if (problems(a, b, lines, true).length) needed++;
      }
  assert.equal(pairs, 3 * 11 * 10);
  // need check: with the gaps back, pairs of these same styles break the cap (on the chant, where a gap comes every half second)
  assert.ok(needed >= 20, `only ${needed} pairs break the cap when the gaps show the picture as it is`);
  // each of the two alone, and beside a style with no picture wish, keeps the cap
  table.plain = { defaults: {} };
  for (const [name, lines] of Object.entries(SONGS))
    for (const id of ids) {
      assert.deepEqual(problems(id, id, lines), [], `${id} alone, ${name}`);
      assert.deepEqual(problems('plain', id, lines), [], `${id} beside a style with no picture, ${name}`);
      assert.deepEqual(problems(id, 'plain', lines), [], `${id} before a style with no picture, ${name}`);
    }
});

test('styleIds: every style a score can reach: its sections, its default, a heroEffect it names, and the type of its lines', () => {
  const score = { default: 'kinetic', chorus: ['comet-streak', { size: 90 }], chant: ['kinetic', { heroEffect: 'comet-streak' }] } as never;
  assert.deepEqual(styleIds({ default: 'kinetic', chant: ['kinetic', { heroEffect: 'comet-streak' }] } as never), ['comet-streak', 'kinetic']);
  assert.deepEqual(styleIds(score), ['comet-streak', 'kinetic']);
  // a line's metadata.type counts when it is a style on the shelf (as splitByScore routes it), not otherwise
  assert.deepEqual(styleIds(score, [L('a', 1, 'verse', 'rumble'), L('b', 2, 'verse', 'not-a-style'), L('c', 3)]), ['comet-streak', 'kinetic', 'rumble']);
  // an id the shelf lacks stays in, so loading it names it
  assert.deepEqual(styleIds({ default: 'nope' }), ['nope']);
  assert.deepEqual(styleIds({ default: 'rumble', verse: 'rumble' }), ['rumble']);
});

// a stand-in for the generated registry: one loader a style, counting its calls
const fakeLoaders = () => {
  const calls: string[] = [];
  const loaders = Object.fromEntries(['comet-streak', 'kinetic', 'rumble'].map(id => [id, async () => {
    calls.push(id);
    return { default: { Scene: () => null, defaults: { id } } };
  }]));
  return { calls, loaders };
};

test('loadStyles: loads only the styles named, once each; a style already loaded is there at once', async () => {
  const { calls, loaders } = fakeLoaders();
  const { loadStyles, loadedStyles } = styleLoader(loaders as never);
  assert.equal(loadedStyles(['kinetic']), null);
  const one = await loadStyles(['kinetic']);
  assert.deepEqual(Object.keys(one), ['kinetic']);
  assert.deepEqual(one.kinetic.defaults, { id: 'kinetic' });
  assert.deepEqual(calls, ['kinetic']);
  const two = await loadStyles(['rumble', 'kinetic', 'kinetic']);
  assert.deepEqual(Object.keys(two).sort(), ['kinetic', 'rumble']);
  assert.deepEqual(calls, ['kinetic', 'rumble']);
  assert.equal(loadedStyles(['kinetic', 'rumble'])?.rumble, two.rumble);
  // the same ids give the same object, so a scene's memo keeps
  assert.equal(loadedStyles(['kinetic', 'rumble']), loadedStyles(['kinetic', 'rumble']));
  assert.equal(loadedStyles(['comet-streak']), null);
  assert.deepEqual(loadedStyles([]), {});
});

test("loadStyles: an id the shelf lacks rejects, naming the shelf's ids", async () => {
  const { calls, loaders } = fakeLoaders();
  const { loadStyles } = styleLoader(loaders as never);
  await assert.rejects(loadStyles(['nope']), { message: 'No typokinetic "nope" on the shelf. There are: comet-streak, kinetic, rumble' });
  await assert.rejects(loadStyles(['kinetic', 'toString']), /No typokinetic "toString"/);
  assert.deepEqual(calls, []);
});

test('loadStyles: a loader that fails rejects, and the next call tries again', async () => {
  let fail = true;
  const { loadStyles } = styleLoader({ kinetic: async () => {
    if (fail) throw new Error('offline');
    return { default: { Scene: () => null, defaults: {} } };
  } } as never);
  await assert.rejects(loadStyles(['kinetic']), /offline/);
  fail = false;
  assert.deepEqual(Object.keys(await loadStyles(['kinetic'])), ['kinetic']);
});

test('storyboardLook: a picked type replaces the captions and keeps base.typeRegion and base.picture; no type step leaves no type key', () => {
  const region = { x: 100, y: 50, width: 800, height: 600 };
  const sb = {
    base: { typeRegion: region, picture: 'light' as const },
    fonts: { F1: 'bebas-roboto' },
    type: { T1: { default: 'kinetic' }, T2: null },
    pick: { fonts: 'F1', type: 'T1' },
  };
  const look = storyboardLook(sb);
  assert.deepEqual(look.type, { default: 'kinetic' });
  assert.equal(look.captions, null);
  assert.deepEqual(look.typeRegion, region);
  assert.equal(look.picture, 'light');
  // the T2 candidate (null) draws no type, and the captions come back
  const none = storyboardLook(sb, { step: 'type', id: 'T2' });
  assert.equal(none.type, null);
  assert.notEqual(none.captions, null);
  // a storyboard with no type step has no type key at all
  assert.equal('type' in storyboardLook({ fonts: { F1: 'bebas-roboto' }, pick: { fonts: 'F1' } }), false);
});

test('mergeOptions: given fields replace, a nested object of the defaults merges field by field, undefined is skipped', () => {
  const defaults = { size: 10, fade: { in: 1, out: 2 }, tags: ['a'], deep: { a: { b: 1 } } };
  assert.deepEqual(mergeOptions(defaults, { fade: { in: 5 }, tags: [], size: undefined }), { size: 10, fade: { in: 5, out: 2 }, tags: [], deep: { a: { b: 1 } } });
  assert.deepEqual(mergeOptions(defaults, { deep: { a: { c: 2 } } }).deep, { a: { c: 2 } });
  assert.deepEqual(mergeOptions(defaults, 'not an object'), defaults);
  assert.deepEqual(defaults.fade, { in: 1, out: 2 });
});

/** A temp studio with the real traits, the real _template folder and its test, and an index. */
const templateShelf = () => {
  const shelf = tempShelf(['alpha']);
  fs.cpSync(path.join(STUDIO, 'src/typokinetics/_template'), path.join(shelf.tmp, 'src/typokinetics/_template'), { recursive: true });
  fs.mkdirSync(path.join(shelf.tmp, 'scripts/typokinetics'), { recursive: true });
  fs.copyFileSync(path.join(STUDIO, 'scripts/typokinetics/_template.test.ts'), path.join(shelf.tmp, 'scripts/typokinetics/_template.test.ts'));
  writeShelfIndex(shelf.tmp);
  return shelf;
};

test('mm typo new: copies _template with the id and name filled in; after mm typo index the shelf has no errors', () => {
  const shelf = templateShelf();
  const made = newStyle(shelf.tmp, 'my-style', 'My Style');
  assert.ok(made.includes('src/typokinetics/my-style/card.json'), made.join(', '));
  assert.ok(made.includes('scripts/typokinetics/my-style.test.ts'), made.join(', '));
  for (const f of ['index.tsx', 'plan.ts', 'options.ts', 'sample.json', 'LICENSES.md']) assert.ok(fs.existsSync(path.join(shelf.tmp, 'src/typokinetics/my-style', f)), f);
  const card = JSON.parse(shelf.read('my-style/card.json'));
  assert.equal(card.id, 'my-style');
  assert.equal(card.name, 'My Style');
  const testFile = fs.readFileSync(path.join(shelf.tmp, 'scripts/typokinetics/my-style.test.ts'), 'utf8');
  assert.match(testFile, /conform\('my-style'/);
  assert.match(testFile, /src\/typokinetics\/my-style\/plan\.ts/);
  for (const rel of made) assert.doesNotMatch(fs.readFileSync(path.join(shelf.tmp, rel), 'utf8'), /_template/, rel);
  // not on the list until mm typo index
  assert.ok(checkShelf(shelf.tmp).errors.some(e => /my-style.*mm typo index/.test(e)));
  writeShelfIndex(shelf.tmp);
  assert.deepEqual(checkShelf(shelf.tmp).errors, []);
  shelf.done();
});

test("checkShelf: a style imports the shelf's own files by name (../types, ../sections, ../region, ../random, ../options, ../artwork) and, for a 3D scene, three and @react-three/fiber; never another style's folder, the shelf's player or a path that climbs out of its folder", () => {
  for (const spec of ['react', 'remotion', '@remotion/paths', '@remotion/three', 'three', '@react-three/fiber', '@mediamake/engine', './plan.ts', './parts/glyphs', '../../kit/hooks', '../types', '../types.ts', '../region', '../artwork.ts', '../sections.ts', '../random', '../options.ts'])
    assert.equal(importAllowed('my-style', spec), true, spec);
  for (const spec of ['../rumble', '../rumble/build.ts', '../comet-streak', '../score.ts', '../TypeScore', '../index', './../rumble/build.ts', './../../mediamake/look', '../../mediamake/KineticLyrics', 'lodash', '@react-three/drei', 'three/examples/jsm/controls/OrbitControls.js', 'three-stdlib'])
    assert.equal(importAllowed('my-style', spec), false, spec);
  assert.equal(importAllowed('kinetic', '../../mediamake/KineticLyrics'), true);
  // through the check: the template (which imports ../sections.ts) is clean; an import of another style is an error that names it
  const shelf = templateShelf();
  newStyle(shelf.tmp, 'my-style', 'My Style');
  writeShelfIndex(shelf.tmp);
  assert.deepEqual(checkShelf(shelf.tmp).errors, []);
  const file = path.join(shelf.tmp, 'src/typokinetics/my-style/plan.ts');
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, `import { something } from '../alpha';\nimport type { Other } from '../alpha/plan.ts';\n${text}`);
  const errors = checkShelf(shelf.tmp).errors;
  assert.equal(errors.length, 1, errors.join(' | '));
  assert.match(errors[0], /my-style\/plan\.ts imports \.\.\/alpha: a style may import only .*\.\.\/types, \.\.\/sections, \.\.\/region, \.\.\/random, \.\.\/options, \.\.\/artwork/);
  shelf.done();
});

test('mm typo new: refuses an id that is there, an id that is not lower case letters, digits and dashes, and no name', () => {
  const shelf = templateShelf();
  assert.throws(() => newStyle(shelf.tmp, 'alpha', 'A'), /alpha.*already/);
  for (const bad of ['Bad', 'a_b', '_x', 'a b', '', '-x', '9x']) assert.throws(() => newStyle(shelf.tmp, bad, 'X'), /not a style id/, bad);
  for (const name of ['', '   ', undefined]) assert.throws(() => newStyle(shelf.tmp, 'fine-id', name as string), /needs a name/);
  // a test file already there is refused too, and nothing is half made
  fs.writeFileSync(path.join(shelf.tmp, 'scripts/typokinetics/lonely.test.ts'), '');
  assert.throws(() => newStyle(shelf.tmp, 'lonely', 'L'), /lonely\.test\.ts.*already/);
  assert.equal(fs.existsSync(path.join(shelf.tmp, 'src/typokinetics/lonely')), false);
  shelf.done();
});

test('keepBeside: an earlier file moves to the next free numbered name beside it; none there, nothing moves', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-typo-'));
  const file = path.join(tmp, 'sheet.jpg');
  assert.equal(keepBeside(file), null);
  fs.writeFileSync(file, 'one');
  assert.equal(keepBeside(file), path.join(tmp, 'sheet.v1.jpg'));
  fs.writeFileSync(file, 'two');
  assert.equal(keepBeside(file), path.join(tmp, 'sheet.v2.jpg'));
  assert.equal(fs.readFileSync(path.join(tmp, 'sheet.v1.jpg'), 'utf8'), 'one');
  assert.equal(fs.existsSync(file), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

const DEMO_INDEX = `import { TypeScore } from '@mediamake/engine/typokinetics';
const SLUG = 'typo-base';
const SCORE: TypeScore = {
  default: [
    'comet-streak',
    { font: 'X', keepCase: ['I', "I'm"], comet: { speed: 1 } },
  ],
};
const TypeScoreFor: SceneComponent = props => <TypeScore {...props} score={SCORE} region={REGION} />;
export default defineProject({
  id: SLUG,
  layers: [
    layer({ scene: Cover, at: 'all', props: {} }),
    layer({
      scene: withCameraType(TypeScoreFor, CAMERA),
      at: 'all',
      props: {},
    }),
  ],
});
`;

test('repointDemo: the slug, a score of the style alone, and a picture layer under the lyrics; JSON paths follow the slug', () => {
  const out = repointDemo(
    { index: DEMO_INDEX, manifest: '{"slug":"typo-base","audio":{"src":"typo-base/input/a.wav"},"other":"typo-base-x"}', mediamake: '{"slug": "typo-base"}' },
    { base: 'typo-base', slug: 'typo-new-one', id: 'new-one', picture: 'light' },
  );
  assert.match(out.index, /const SLUG = 'typo-new-one';/);
  assert.match(out.index, /const SCORE: TypeScore = \{ default: 'new-one' \};\nconst TypeScoreFor/);
  assert.doesNotMatch(out.index, /comet-streak/);
  assert.match(out.index, /import \{ TypePicture, TypeScore \} from '@mediamake\/engine\/typokinetics';/);
  const picture = out.index.indexOf('scene: TypePicture');
  assert.ok(picture > out.index.indexOf('scene: Cover') && picture < out.index.indexOf('TypeScoreFor, CAMERA'));
  assert.match(out.index, /props: \{ score: SCORE, picture: 'light' \}/);
  assert.equal(out.manifest, '{"slug":"typo-new-one","audio":{"src":"typo-new-one/input/a.wav"},"other":"typo-base-x"}');
  assert.equal(out.mediamake, '{"slug": "typo-new-one"}');
  // a demo made this way is a base too: its picture layer is set again, not added twice
  const again = repointDemo({ index: out.index, manifest: out.manifest }, { base: 'typo-new-one', slug: 'typo-other', id: 'other', picture: 'dark' });
  assert.equal(again.index.match(/scene: TypePicture/g)?.length, 1);
  assert.match(again.index, /picture: 'dark'/);
  assert.match(again.index, /default: 'other'/);
});

test('repointDemo: a base without the slug, the score or the lyrics layer is refused, naming what is missing', () => {
  const o = { base: 'typo-base', slug: 'typo-x', id: 'x', picture: 'dark' as const };
  assert.throws(() => repointDemo({ index: DEMO_INDEX.replace("const SLUG = 'typo-base';", ''), manifest: '{}' }, o), /SLUG/);
  assert.throws(() => repointDemo({ index: DEMO_INDEX.replace('const SCORE: TypeScore', 'const S'), manifest: '{}' }, o), /SCORE/);
  assert.throws(() => repointDemo({ index: DEMO_INDEX.replace(/TypeScoreFor, CAMERA/, 'Other, CAMERA').replace('const TypeScoreFor', 'const Q'), manifest: '{}' }, o), /layer/);
});

test('contact sheet: the busiest second is the one-second window with the most change between frames', () => {
  // 4 × 1 px frames: still, then a burst of change in frames 40-49, then still
  const frames = 90;
  const gray = new Uint8Array(frames * 4);
  for (let f = 40; f < 50; f++) gray.fill(f % 2 ? 255 : 0, f * 4, f * 4 + 4);
  const diffs = frameDiffs(gray, 4, 1);
  assert.equal(diffs.length, frames);
  assert.equal(diffs[0], 0);
  assert.equal(diffs[41], 255 * 4);
  const start = busiestSecond(diffs, 30);
  assert.ok(start <= 40 && start + 30 > 49, String(start));
  // the earliest of equal windows; a clip shorter than a second starts at 0
  assert.equal(busiestSecond(new Array(90).fill(0), 30), 0);
  assert.equal(busiestSecond([0, 5, 5], 30), 0);
});

test('contact sheet: 12 frames spread over the clip, first and last included, then 12 at 15 fps from the busiest second', () => {
  const { spread, run } = contactFrames(300, 30, 100);
  assert.equal(spread.length, 12);
  assert.equal(spread[0], 0);
  assert.equal(spread[11], 299);
  assert.deepEqual(run, [100, 102, 104, 106, 108, 110, 112, 114, 116, 118, 120, 122]);
  // near the end the run moves back so it fits
  assert.equal(contactFrames(300, 30, 295).run.at(-1), 299);
  // at 12 fps every frame is taken
  assert.deepEqual(contactFrames(120, 12, 0).run, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // song time of a frame: the clip's first frame is the song's frame 1905 at 30 fps
  assert.equal(songTimeLabel(1905 + 15, 30), '64.00 s');
});

/** Runs conform on the template with parts swapped (each a TS expression); gives each test's ok, by its name after "_template". */
const conformRun = (swap: { boxesAt?: string; plan?: string; optionsOf?: string; options?: string } = {}): Record<string, boolean> => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-conform-'));
  const at = (rel: string) => JSON.stringify(path.join(STUDIO, rel));
  const file = path.join(tmp, 'broken.test.ts');
  fs.writeFileSync(
    file,
    [
      `import { conform } from ${at('scripts/typokinetics/conformance.ts')};`,
      `import { DEFAULTS, optionsOf } from ${at('src/typokinetics/_template/options.ts')};`,
      `import { boxesAt as real, plan as realPlan, screensAt } from ${at('src/typokinetics/_template/plan.ts')};`,
      // a box a word or a letter of a row, at the stand-in measure's widths (0.55 × the size a character)
      `const split = (p: any, t: number, unit: 'word' | 'letter') => screensAt(p, t).flatMap(({ screen: s }: any) => s.rows.flatMap((r: any) => {`,
      `  const cw = s.size * 0.55; let x = r.x; const out: any[] = [];`,
      `  for (const piece of unit === 'word' ? r.text.split(/( )/) : [...r.text]) { const w = [...piece].length * cw; if (piece.trim()) out.push({ x, y: r.y, w, h: s.size, text: piece }); x += w; }`,
      `  return out; }));`,
      `void split; void real; void screensAt;`,
      `conform('_template', { plan: ${swap.plan ?? 'realPlan'}, DEFAULTS, optionsOf: ${swap.optionsOf ?? 'optionsOf'}, boxesAt: ${swap.boxesAt ?? 'real'} }, ${swap.options ?? '{}'});`,
    ].join('\n'),
  );
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--test', '--test-reporter=tap', file], {
    encoding: 'utf8',
    // a test runner started from a test reports to its parent, not as text, unless told it is on its own
    env: { ...process.env, NODE_TEST_CONTEXT: undefined },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  return Object.fromEntries([...r.stdout.matchAll(/^(not ok|ok) \d+ - _template(.*)$/gm)].map(m => [m[2], m[1] === 'ok']));
};
const failedOf = (results: Record<string, boolean>) => Object.entries(results).filter(([, ok]) => !ok).map(([name]) => name);

test('conform fails a style that draws outside its region, leaves words in a gap, drops a script, or merges options flat', () => {
  // 400 px to the right, the first line from 1 s early to forever, letters outside ASCII dropped; options not merged one level deep
  const results = conformRun({
    boxesAt: '(p, t) => { const s = p.screens.find(s => t >= s.from - 1) ?? p.screens[0]; return s ? s.rows.map(r => ({ x: r.x + 400, y: r.y, w: r.w, h: s.size, text: r.text.replace(/[^\\x00-\\x7f]/g, "") })) : []; }',
    optionsOf: '(o: unknown) => ({ ...DEFAULTS, ...(o as object) })',
  });
  const failed = failedOf(results);
  for (const re of [/inside the region \(the right half\)/, /300 × 200 region/, /no word left over/, /script the font may lack/, /first frame/, /one level deep/, /whole time/])
    assert.ok(failed.some(n => re.test(n)), `${re} did not fail; failed: ${failed.join(' | ')}`);
  assert.ok(results[": the card parses, its id is its folder's, and every option is a real path into DEFAULTS with that default"]);
});

test('conform: bleeds: true lets a style draw past its region and checks the rest as before', () => {
  const shifted = '(p, t) => real(p, t).map(b => ({ ...b, x: b.x + 4000 }))';
  const strict = conformRun({ boxesAt: shifted });
  const bleeds = conformRun({ boxesAt: shifted, options: '{ bleeds: true }' });
  assert.equal(strict[': every box is inside the region (the right half) at 40 times'], false);
  assert.ok(Object.keys(bleeds).length >= 12, Object.keys(bleeds).join(', '));
  assert.ok(Object.values(bleeds).every(Boolean), JSON.stringify(bleeds));
});

test('conform "whole time": a style drawing rows, words or letters passes; one that shows a line only in part fails', () => {
  const whole = ': a song with no word times shows every line for its whole time, all of its letters';
  for (const unit of ['word', 'letter']) {
    const results = conformRun({ boxesAt: `(p, t) => split(p, t, '${unit}')` });
    assert.ok(Object.values(results).length >= 12 && Object.values(results).every(Boolean), `${unit}: ${failedOf(results).join(' | ')}`);
  }
  assert.ok(conformRun()[whole]);
  // "Light it!" shown only as its short word "it": something of it shows the whole time, but not all of it
  const partial = conformRun({ boxesAt: "(p, t) => split(p, t, 'word').flatMap(b => (b.text === 'Light' ? [] : [b]))" });
  assert.equal(partial[whole], false);
});

test('conform runs the Review Focus again for each variant, named by it: a variant that leaves words in the gap fails, the default passes', () => {
  const results = conformRun({ options: '{ variants: [{ hold: 30 }, { size: 40 }] }' });
  assert.equal(results[': two lines whose times overlap, then 20 seconds with no line: no crash, no word left over in the gap'], true);
  assert.equal(results[' (variant 1 {"hold":30}): two lines whose times overlap, then 20 seconds with no line: no crash, no word left over in the gap'], false);
  assert.ok(Object.entries(results).filter(([n]) => n.startsWith(' (variant 2 {"size":40})')).every(([, ok]) => ok));
  assert.equal(Object.keys(results).filter(n => n.startsWith(' (variant 2')).length, 11);
});

test('conform: an option of the wrong kind must not make the plan throw; a throwing optionsOf fails tests by name, not the file', () => {
  const strictPlan = conformRun({ plan: "(i: any) => { if (typeof i.options.size !== 'number') throw new Error('size'); return realPlan(i); }" });
  assert.equal(strictPlan[': every choice of every card option plans and draws, and a value of the wrong kind falls back without a throw'], false);
  assert.ok(conformRun()[': every choice of every card option plans and draws, and a value of the wrong kind falls back without a throw']);
  const throwing = conformRun({ optionsOf: "() => { throw new Error('bad'); }" });
  assert.ok(Object.keys(throwing).length >= 12 && failedOf(throwing).length >= 10, JSON.stringify(throwing));
});

/** The template as the timing checks read a style. */
const TEMPLATE: Drawn = { plan: templatePlan.plan, boxesAt: templatePlan.boxesAt, optionsOf: templateOptions.optionsOf };

test('conform "lateness never grows": the template passes; a style that draws late fails on every song, one that gives each line a least time only on the two runs', () => {
  assert.deepEqual(latenessProblems(TEMPLATE), []);
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(TEMPLATE, {}, fps), [], `${fps} fps`);
  // every box 0.28 s late: over the cap on each of the five songs, and inside the room a named exception gives
  const lagging: Drawn = { ...TEMPLATE, boxesAt: (p, t) => TEMPLATE.boxesAt(p, t - 0.28) };
  const lag = latenessProblems(lagging);
  assert.equal(lag.length, Object.keys(timingSongs()).length, lag.join(' | '));
  // the template boxes a row at a time, so a line's later words are boxed with its first: one late word a line
  assert.match(lag[0], /a tight verse: 8 of 32 words are first drawn over 0\.233 s after they are sung/);
  assert.deepEqual(latenessProblems(lagging, {}, 0.1), []);
  // each line waits for 0.4 s of the line before: on time on the verses and the chant, later and later on the runs
  const queued = held(TEMPLATE, 0.4);
  const grown = latenessProblems(queued);
  assert.deepEqual(grown.map(g => g.split(':')[0]), [...RUNS], grown.join(' | '));
  assert.ok(latenessOf(queued, {}, timingSongs()[RUNS[0]]).last > 3, 'the last of 20 lines 0.2 s apart is over 3 s late');
  for (const fps of [24, 30, 60]) {
    const problems = runProblems(queued, {}, fps);
    assert.ok(problems.some(x => x.startsWith(RUNS[0]) && /the last word is first drawn/.test(x)), problems.join(' | '));
    assert.ok(problems.some(x => x.startsWith(RUNS[1]) && /the last word is first drawn/.test(x)), problems.join(' | '));
    assert.ok(problems.some(x => /still drawn .* after the singing ends/.test(x)), problems.join(' | '));
  }
  // a style that never draws the run's last word does not pass for being on time with the others
  const dropped: Drawn = { ...TEMPLATE, boxesAt: (p, t) => TEMPLATE.boxesAt(p, t).filter(b => !/yonder|zenith/i.test(b.text)) };
  assert.ok(runProblems(dropped).some(x => /the last word is never drawn/.test(x)));
});

test('conform runs the lateness check on a style and on each variant; a named exception gives its room and must say why', () => {
  const lateness = ': lateness never grows: every word is first drawn by its start + 0.2 s and a frame, on a verse, a fast verse, a chant and two runs of 20 lines';
  assert.equal(conformRun()[lateness], true);
  const lagging = '(p, t) => real(p, t - 0.28)';
  assert.equal(conformRun({ boxesAt: lagging })[lateness], false);
  const why = 'every box of this stand-in is drawn 0.28 s late';
  const allowed = conformRun({ boxesAt: lagging, options: `{ allows: { late: { why: '${why}', by: 0.1 } } }` });
  assert.equal(allowed[`: lateness never grows: every word is first drawn by its start + 0.2 s and a frame (+ 0.1 s: ${why}), on a verse, a fast verse, a chant and two runs of 20 lines`], true, Object.keys(allowed).join(' | '));
  assert.equal(allowed[': each named exception says why'], true);
  // the room is the exception's, no more; and an exception with no reason is refused
  const tooLate = conformRun({ boxesAt: '(p, t) => real(p, t - 0.5)', options: `{ allows: { late: { why: '${why}', by: 0.1 } } }` });
  assert.ok(failedOf(tooLate).some(n => n.includes('lateness never grows')), failedOf(tooLate).join(' | '));
  assert.equal(conformRun({ options: "{ allows: { late: { why: '', by: 1 } } }" })[': each named exception says why'], false);
  assert.deepEqual(allowsProblems('x', { late: { why: 'short', by: 1 } }), ['x: the lateness exception needs its reason (allows.late.why)']);
  assert.deepEqual(allowsProblems('x', undefined), []);
});

test("conform \"the part bound, through the shelf\": inside its windows a part draws as planned, outside nothing; a plan blind to the song's other lines breaks the bound without the windows", () => {
  assert.deepEqual(partBound(TEMPLATE).problems, []);
  // the template's own exit keeps the bound before the shelf's windows are applied
  assert.deepEqual(partBound(TEMPLATE, {}, true).problems, []);
  // a plan that does not look at manifest.lyrics holds its line into the other part's time
  const blind: Drawn = { ...TEMPLATE, plan: input => TEMPLATE.plan({ ...input, manifest: { ...input.manifest, lyrics: [] } }) };
  const ungated = partBound(blind, {}, true);
  assert.ok(ungated.problems.length >= 6, ungated.problems.join(' | '));
  assert.ok(ungated.over > 0.2, `${ungated.over}`);
  assert.match(ungated.problems.join(' | '), /a chant, every line: boxed on \d+ frames of the other part's windows/);
  // the shelf's windows cut it: the same plan, drawn only inside its part's windows
  assert.deepEqual(partBound(blind).problems, []);
  for (const fps of [24, 60]) assert.deepEqual(partBound(blind, {}, false, fps).problems, [], `${fps} fps`);
  const boxes = [{ x: 0, y: 0, w: 10, h: 10, text: 'a' }];
  const always: Drawn = { ...TEMPLATE, boxesAt: () => boxes };
  assert.deepEqual(drawnInWindows(always, null, [{ from: 1, to: 2 }], 1.5), boxes);
  assert.deepEqual(drawnInWindows(always, null, [{ from: 1, to: 2 }], 2.5), []);
  assert.deepEqual(drawnInWindows(always, null, [], 1.5), []);
});

test('contact sheet: --burst starts the run at that song second, kept inside the clip', () => {
  // the clip is song frames 1905-2204 at 30 fps
  assert.equal(burstFrame(70, 1905, 30), 195);
  assert.deepEqual(contactFrames(300, 30, burstFrame(70, 1905, 30)).run.slice(0, 2), [195, 197]);
  assert.equal(contactFrames(300, 30, burstFrame(90, 1905, 30)).run.at(-1), 299);
  assert.equal(contactFrames(300, 30, burstFrame(10, 1905, 30)).run[0], 0);
});

test('mm typo demo: --base is a plain slug; a demo is made whole or not at all, and one already there is left alone', () => {
  for (const bad of ['../x', 'a/b', '.hidden', '', '~']) assert.equal(plainSlug(bad), false, bad);
  assert.ok(plainSlug('typo-comet-streak'));
  const projects = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-demo-'));
  const base = path.join(projects, 'typo-base');
  fs.mkdirSync(path.join(base, 'video'), { recursive: true });
  fs.writeFileSync(path.join(base, 'video/index.tsx'), DEMO_INDEX);
  fs.writeFileSync(path.join(base, 'manifest.json'), '{"slug":"typo-base"}');
  assert.throws(() => makeDemo({ projects, base: '../typo-base', id: 'x', picture: 'dark' }), /slug/);
  // a clone that fails partway leaves nothing behind
  const locked = path.join(base, 'video', 'locked.bin');
  fs.writeFileSync(locked, 'x');
  fs.chmodSync(locked, 0o000);
  assert.throws(() => makeDemo({ projects, base: 'typo-base', id: 'one', picture: 'dark' }), /clone/);
  assert.deepEqual(fs.readdirSync(projects), ['typo-base']);
  fs.chmodSync(locked, 0o644);
  fs.rmSync(locked);
  const made = makeDemo({ projects, base: 'typo-base', id: 'one', picture: 'light' });
  // the base has no COVER: the demo is made, with a note that a cut will not show
  assert.deepEqual(made, { dir: path.join(projects, 'typo-one'), made: true, notes: [NO_COVER_NOTE] });
  assert.match(fs.readFileSync(path.join(made.dir, 'video/index.tsx'), 'utf8'), /default: 'one'/);
  assert.deepEqual(fs.readdirSync(projects).sort(), ['typo-base', 'typo-one']);
  fs.writeFileSync(path.join(made.dir, 'mine.txt'), 'kept');
  assert.deepEqual(makeDemo({ projects, base: 'typo-base', id: 'one', picture: 'dark' }), { dir: made.dir, made: false });
  assert.equal(fs.readFileSync(path.join(made.dir, 'mine.txt'), 'utf8'), 'kept');
  fs.rmSync(projects, { recursive: true, force: true });
});
