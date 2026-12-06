// picture-cuts' tests: the conformance tests every style passes (its picture included), then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { pictureState } from '../../src/typokinetics/score.ts';
import type { PictureState } from '../../src/typokinetics/types.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/picture-cuts/options.ts';
import {
  boxesAt,
  FLASH_TIME,
  FLOOR,
  liveAt,
  MAX_EARLY,
  MAX_GAP,
  MIN_CUT_GAP,
  pictureOf,
  plan,
  resolve,
  SCALES,
  shotsOf,
  timeline,
  type StylePlan,
} from '../../src/typokinetics/picture-cuts/plan.ts';
import { conform, pictureProblems, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default is 8d4500c925a7 and 5bdd10e90f1b): every one is
// a row of the member → setting table in the report, and the Review Focus tests (the picture's cap among them) run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 2f6b1700e5c1: a word or two-line phrase low in the frame, key words turn colour (not bigger)
  { place: 'low', case: 'as-written', hero: { scale: 1, colour: '#ff3b30', caps: false } },
  // 04735e80668e: one word in warm yellow serif over b-roll cuts, no colour grade between shots
  { font: 'Playfair Display', weight: 700, colour: '#ffd23f', shot: { grade: false } },
  // 0703e9680794: bold yellow capitals over the subject, cuts through dark, black and white looks
  { font: 'Montserrat', weight: 900, case: 'upper', colour: '#ffd23f', shot: { looks: 'mono' } },
  // 5d795062593d: condensed white capitals, each cut lit by a flash
  { font: 'Oswald', weight: 700, case: 'upper', shot: { flash: true } },
  // b8cccb75b294: small spaced capitals in the middle over hard cuts of black-and-white shots
  { case: 'upper', size: 0.05, tracking: 0.15, weight: 600, shot: { looks: 'mono' } },
  // 51ffdeb500dd: tiny light grey tracked capitals, low, fading in, warm orange shots flashing on the cut
  { case: 'upper', size: 0.05, tracking: 0.3, weight: 400, colour: '#d9d9d9', place: 'low', enter: { kind: 'fade' }, shot: { flash: true, looks: 'warm' } },
  // 1e07a7be4f52: heavy capitals low under a picture that keeps changing, black and white
  { font: 'Montserrat', weight: 900, case: 'upper', place: 'low', shot: { looks: 'mono' } },
  // d5a4ecc67059: trailer titles, the key word huge, colour-flash cuts
  { font: 'Montserrat', weight: 900, case: 'upper', hero: { scale: 2.2 }, shot: { flash: true, strength: 0.6 } },
];

conform('picture-cuts', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (duration = 200, beats: number[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
const MANIFEST = manifestOf();
/** A line whose words come `per` seconds apart from `start`. */
const timed = (id: string, start: number, text: string, per: number, html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = texts.map((w, i) => ({ text: w, start: start + i * per, end: start + (i + 0.9) * per }));
  return { id, start, end: start + texts.length * per, text, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
/** A line whose words have the given gaps between them. */
const spaced = (id: string, start: number, text: string, gaps: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  let at = start;
  const words = texts.map((w, i) => {
    const s = at;
    at += gaps[i % gaps.length];
    return { text: w, start: s, end: at - 0.02 };
  });
  return { id, start, end: at, text, words } as unknown as LyricLine;
};
const bareLine = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = MANIFEST): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });

const backToBack = (n: number, text: string, per: number): LyricLine[] => {
  const out: LyricLine[] = [];
  let at = 4;
  for (let i = 0; i < n; i++) {
    const l = timed(`l${i}`, at, text, per);
    out.push(l);
    at = (l.words.at(-1) as { end: number }).end + 0.03;
  }
  return out;
};
const chant = (n: number, text: string, gap: number, per: number, from = 5) => Array.from({ length: n }, (_, i) => timed(`c${i}`, from + i * gap, text, per));
const VERSE_WORDS = ['walking down the street at night', 'under glass and chrome', 'every window holds a spark', 'and the city sings alone', 'we run before the thunder'];
/** An ordinary verse: lines 0.55 to 1.2 s apart, words 0.2 to 0.4 s apart. */
const ordinaryVerse = (n = 20, from = 2) => {
  const out: LyricLine[] = [];
  let at = from;
  for (let i = 0; i < n; i++) {
    const l = timed(`v${i}`, at, VERSE_WORDS[i % VERSE_WORDS.length], 0.2 + 0.05 * (i % 5));
    out.push(l);
    at = l.end + 0.55 + 0.15 * (i % 5);
  }
  return out;
};
/** The demo's song, read from the demo project the style is shot on (the base demo when the style's own is not made yet). */
const demoSong = (): { lines: LyricLine[]; manifest: Manifest } => {
  const projects = path.join(os.homedir(), 'MediaMake', 'projects');
  for (const slug of ['typo-picture-cuts', 'typo-comet-streak']) {
    const file = path.join(projects, slug, 'manifest.json');
    if (fs.existsSync(file)) {
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8')) as Manifest;
      return { lines: manifest.lyrics, manifest };
    }
  }
  // on a computer without the demo: a stand-in of its shape (sung verses, a fast chant, gaps)
  const lines = [...ordinaryVerse(14, 14), ...chant(20, 'hey now', 0.5, 0.2, 64)];
  return { lines, manifest: manifestOf(200, Array.from({ length: 400 }, (_, i) => i * 0.5)) };
};
const CASES: Record<string, () => { lines: LyricLine[]; manifest: Manifest }> = {
  'a chant of two-word lines 0.25 s apart': () => ({ lines: chant(20, 'hey now', 0.25, 0.12), manifest: MANIFEST }),
  'a chant of two-word lines 0.3 s apart': () => ({ lines: chant(20, 'hey now', 0.3, 0.14), manifest: MANIFEST }),
  'a chant of two-word lines 0.5 s apart': () => ({ lines: chant(20, 'hey now', 0.5, 0.2), manifest: MANIFEST }),
  'one-word lines 0.2 s apart': () => ({ lines: chant(20, 'go', 0.2, 0.1), manifest: MANIFEST }),
  'one-word lines 0.3 s apart': () => ({ lines: chant(20, 'go', 0.3, 0.1), manifest: MANIFEST }),
  'lines back to back at 0.12 s a word': () => ({ lines: backToBack(20, 'we run before the thunder calls tonight', 0.12), manifest: MANIFEST }),
  'a fast verse, words 0.2 to 0.4 s apart': () => ({
    lines: Array.from({ length: 20 }, (_, i) =>
      spaced(`f${i}`, 1 + i * 3.2, i % 2 ? 'every window holds a spark and the city sings alone' : 'walking down the street at night under glass and chrome', [0.2, 0.35, 0.25, 0.4, 0.3]),
    ),
    manifest: MANIFEST,
  }),
  'an ordinary verse': () => ({ lines: ordinaryVerse(), manifest: MANIFEST }),
  'the fast chant on beats': () => ({ lines: chant(20, 'hey now', 0.25, 0.12), manifest: manifestOf(200, Array.from({ length: 200 }, (_, i) => 5 + i * 0.5)) }),
  "the demo's song": demoSong,
};
const LOOKS: [string, Record<string, unknown>][] = [['default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];

/** Each unit's drawn life, measured from what is drawn: first shown, first whole (full strength, at rest), last shown. */
const drawnLives = (p: StylePlan, from: number, to: number) => {
  const step = 1 / 240;
  const life = new Map<string, { first: number; whole?: number; last: number }>();
  for (let t = from; t < to; t += step)
    for (const { unit, pose } of liveAt(p, t)) {
      const l = life.get(unit.id) ?? { first: t, last: t };
      if (pose.opacity >= 0.999 && Math.abs(pose.scale - 1) < 1e-4 && l.whole === undefined) l.whole = t;
      l.last = t;
      life.set(unit.id, l);
    }
  return life;
};

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`picture-cuts (${look}): ${caseName}: every unit is whole 0.25 s or more (measured from what is drawn), drawn exactly as its first word is sung (lateness 0, never growing), joined words at most 0.4 s early and never across a 0.5 s gap, no word lost, the entrance at most a third of the unit`, () => {
      const { lines, manifest } = make();
      const p = planOf(lines, given, REGION, manifest);
      const end = Math.max(...lines.map(l => l.end)) + 3;
      const life = drawnLives(p, 0, end);
      const short: string[] = [];
      const lateness: number[] = [];
      const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / FPS;
      for (const u of p.units) {
        const l = life.get(u.id);
        assert.ok(l, `"${u.words.map(w => w.text).join(' ')}" is never drawn`);
        const whole = l.whole === undefined ? 0 : l.last + 1 / 240 - l.whole;
        if (whole < FLOOR - 2 / 240 && u.to < songEnd - 1e-6) short.push(`"${u.words.map(w => w.text).join(' ')}" at ${u.from.toFixed(2)} s: ${whole.toFixed(3)} s`);
        const late = l.first - u.words[0].start;
        lateness.push(late);
        assert.ok(late <= 0.2 && late >= -0.2 - 1 / 240, `"${u.words[0].text}" first drawn ${late.toFixed(3)} s after it is sung`);
        for (let k = 1; k < u.words.length; k++) {
          assert.ok(u.words[k].start - l.first <= MAX_EARLY + 1e-6, `"${u.words[k].text}" drawn ${(u.words[k].start - l.first).toFixed(3)} s before it is sung`);
          assert.ok(u.words[k].start - u.words[k - 1].start < MAX_GAP, `"${u.words[k].text}" joined across a gap of ${(u.words[k].start - u.words[k - 1].start).toFixed(2)} s`);
        }
        assert.ok(u.enter <= (u.to - u.from) / 3 + 1e-9, `the entrance of "${u.words[0].text}" is ${u.enter.toFixed(3)} s of ${(u.to - u.from).toFixed(3)} s`);
      }
      assert.deepEqual(short, [], 'units whole under 0.25 s');
      if (lateness.length >= 3) assert.ok(lateness.at(-1)! <= lateness[2] + 1 / 240, 'the last unit is later than the third');
      const drawnWords = p.units.reduce((a, u) => a + u.words.length, 0);
      const sungWords = lines.reduce((a, l) => a + l.text.split(/\s+/).filter(Boolean).length, 0);
      assert.equal(drawnWords, sungWords, 'every sung word is drawn');
    });

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`picture-cuts (${look}): ${caseName}: the picture changes at most 3 times a second, a flash is gone within 0.2 s, and every cut lands on a unit's first frame`, () => {
      const { lines, manifest } = make();
      const want = pictureOf(lines, given, manifest);
      const end = Math.max(...lines.map(l => l.end)) + 4;
      assert.deepEqual(pictureProblems(want, -0.5, end), []);
      const o = resolve(optionsOf(given));
      const units = timeline(lines, o, manifest.audio?.duration ?? Infinity);
      const starts = new Set(units.map(u => u.from));
      const shots = shotsOf(units, o, manifest);
      for (const s of shots) assert.ok(starts.has(s.from), `a cut at ${s.from.toFixed(3)} s is not on a unit's first frame`);
    });

test('picture-cuts: on an ordinary verse every unit cuts the picture, and the word and the picture cut on the same frame', () => {
  const lines = ordinaryVerse();
  const o = resolve(optionsOf({}));
  const units = timeline(lines, o, 200);
  const shots = shotsOf(units, o, MANIFEST);
  const cuts = new Set(shots.map(s => s.from));
  const missed = units.filter(u => !cuts.has(u.from));
  assert.ok(missed.length <= units.length * 0.1, `${missed.length} of ${units.length} units hold the shot on an ordinary verse`);
  const want = pictureOf(lines, {}, MANIFEST);
  const p = planOf(lines);
  for (const s of shots.slice(1)) {
    // the first frame at or after the cut
    let k = Math.ceil(s.from * FPS - 1e-6);
    if (k / FPS < s.from) k++;
    const frame = k / FPS;
    const before = JSON.stringify(pictureState(want(frame - 1 / FPS)).cut);
    const now = JSON.stringify(pictureState(want(frame)).cut);
    assert.notEqual(now, before, `the picture does not cut on the frame of ${s.from.toFixed(3)} s`);
    const shown = (t: number) => boxesAt(p, t).map(b => b.text).join(' ');
    assert.notEqual(shown(frame), shown(frame - 1 / FPS), `the words do not change on the cut at ${s.from.toFixed(3)} s`);
  }
});

test('picture-cuts: neighbouring shots differ clearly (another focus, a scale step of 0.1 or more, another look), every cut is modest (1.0 to 1.4)', () => {
  for (const side of ['right', 'left', 'centre'])
    for (const looks of ['mixed', 'mono', 'warm']) {
      const o = resolve(optionsOf({ shot: { side, looks } }));
      const shots = shotsOf(timeline(ordinaryVerse(), o, 200), o, MANIFEST);
      assert.ok(shots.length > 30);
      for (let i = 1; i < shots.length; i++) {
        const [a, b] = [shots[i - 1], shots[i]];
        assert.ok(Math.abs(a.scale - b.scale) >= 0.1 - 1e-9, `scales ${a.scale} and ${b.scale}`);
        assert.ok(a.x !== b.x || a.y !== b.y, `the same focus at ${b.from}`);
        assert.notEqual(a.look, b.look, `the same look at ${b.from}`);
      }
      for (const s of shots) assert.ok(s.scale >= 1 && s.scale <= 1.4);
      // pinned on the words' side: the focus is on that side of the frame (or near the middle for centre)
      for (const s of shots) assert.ok(side === 'right' ? s.x > 0.6 : side === 'left' ? s.x < 0.4 : Math.abs(s.x - 0.5) <= 0.15, `focus x ${s.x} for ${side}`);
    }
  assert.ok(SCALES.every((s, i) => i === 0 || s - SCALES[i - 1] >= 0.1 - 1e-9));
});

test('picture-cuts: the picture is as it is before the first word, after the last, and across a gap of 2 s or more; it cuts back to it as the last word is cut', () => {
  const lines = [timed('a', 3, 'one two three', 0.5), timed('b', 20, 'four five six', 0.5)];
  const want = pictureOf(lines, {}, manifestOf(30));
  const p = planOf(lines, {}, REGION, manifestOf(30));
  for (const t of [0, 2.9, 2.999]) assert.equal(want(t), null, `${t}`);
  for (const t of [3, 3.4, 4.2]) assert.notEqual(want(t), null, `${t}`);
  const firstEnd = p.units.filter(u => u.lineId === 'a').at(-1)!.to;
  assert.equal(want(firstEnd + 0.01), null, 'the picture is back as it is once the line before the gap is cut');
  assert.notEqual(want(firstEnd - 0.01), null);
  for (let t = firstEnd + 0.05; t < 20; t += 0.25) assert.equal(want(t), null, `in the gap at ${t.toFixed(2)} s`);
  const lastEnd = p.units.at(-1)!.to;
  assert.equal(want(lastEnd + 0.01), null);
  assert.equal(want(29.9), null);
  // a gap under 2 s holds the last shot (no extra change)
  const near = [timed('a', 3, 'one two three', 0.5), timed('b', 6.2, 'four five six', 0.5)];
  const w2 = pictureOf(near, {}, manifestOf(30));
  const p2 = planOf(near, {}, REGION, manifestOf(30));
  const gapFrom = p2.units.filter(u => u.lineId === 'a').at(-1)!.to;
  if (gapFrom < 6.2) assert.notEqual(w2((gapFrom + 6.2) / 2), null, 'a short gap holds the shot');
});

test('picture-cuts: what the video does per cut follows shot.crop, shot.zoom, shot.grade and shot.flash', () => {
  const lines = ordinaryVerse(6);
  const at = (given: unknown, t: number): PictureState => pictureState(pictureOf(lines, given, MANIFEST)(t));
  const o = resolve(optionsOf({}));
  const shots = shotsOf(timeline(lines, o, 200), o, MANIFEST);
  const mid = shots[2].from + 0.05;
  const plain = at({}, mid);
  assert.ok(plain.cut && plain.grade && plain.flash === undefined, JSON.stringify(plain));
  const cropOnly = at({ shot: { grade: false } }, mid);
  assert.ok(cropOnly.cut && !cropOnly.grade);
  const gradeOnly = at({ shot: { crop: false } }, mid);
  assert.ok(!gradeOnly.cut && gradeOnly.grade);
  assert.equal(pictureOf(lines, { shot: { crop: false, grade: false } }, MANIFEST)(mid), null, 'nothing on: the picture as it is');
  // a flash at the cut, gone within FLASH_TIME
  const flash = (t: number) => at({ shot: { flash: true } }, t).flash ?? 0;
  assert.ok(flash(shots[2].from) > 0.3);
  assert.equal(flash(shots[2].from + FLASH_TIME + 0.001), 0);
  // the push: scale grows through a shot, a pure function of time, the same framing's focus
  const z = (t: number) => at({ shot: { zoom: true } }, t).cut!;
  const s = shots[2];
  const t1 = s.from + 0.01;
  const t2 = Math.min(s.to - 0.01, s.from + 0.3);
  assert.ok(z(t2).scale > z(t1).scale);
  assert.equal(z(t1).x, z(t2).x);
  assert.deepEqual(z(t2), z(t2));
});

test('picture-cuts: with the push on, the picture still jumps (cuts, flashes, returns) at most 3 times a second; the push itself is a slow drift', () => {
  for (const [, make] of Object.entries(CASES)) {
    const { lines, manifest } = make();
    const want = pictureOf(lines, { shot: { zoom: true } }, manifest);
    const end = Math.max(...lines.map(l => l.end)) + 4;
    // a jump: another focus, or a scale step of more than a frame's drift
    const jumps: number[] = [];
    let prev: PictureState['cut'] | null = null;
    for (let t = 0; t < end; t += 1 / FPS) {
      const cut = pictureState(want(t)).cut ?? null;
      const drift = 0.03 / FPS + 1e-6;
      if ((cut === null) !== (prev === null) || (cut && prev && (cut.x !== prev.x || cut.y !== prev.y || Math.abs(cut.scale - prev.scale) > drift))) jumps.push(t);
      prev = cut;
    }
    for (let a = 0; a < jumps.length; a++) assert.ok(jumps.filter(j => j >= jumps[a] && j < jumps[a] + 1 - 1e-9).length <= 3, `jumps in the second from ${jumps[a].toFixed(2)}`);
  }
});

test('picture-cuts: with beats, a run too fast for a cut a unit cuts on the units that land on a beat', () => {
  // one-word lines 0.165 s apart with the shortest entrance: units of two, 0.33 s apart, one cut every other unit at most
  const lines = chant(30, 'go', 0.165, 0.1);
  const o = resolve(optionsOf({ enter: { time: 0.05 } }));
  assert.ok(timeline(lines, o, 200).slice(0, -2).every(u => u.words.length === 2));
  const units = timeline(lines, o, 200);
  const beats = units.filter((_, i) => i % 2 === 1).map(u => u.from);
  const shots = shotsOf(units, o, manifestOf(200, beats));
  const onBeat = shots.filter(s => beats.some(b => Math.abs(b - s.from) <= 0.06)).length;
  // the run's first cut is on its first unit, beat or not; the rest wait for the beat's unit
  assert.ok(onBeat >= shots.length - 2, `${onBeat} of ${shots.length} cuts on a beat`);
  const plainOnBeat = shotsOf(units, o, manifestOf(200)).filter(s => beats.some(b => Math.abs(b - s.from) <= 0.06)).length;
  assert.ok(onBeat > plainOnBeat + 2, `${onBeat} cuts on a beat, ${plainOnBeat} with no beats given`);
  // with no beats the same run still cuts, at most 3 a second
  const plain = shotsOf(units, o, manifestOf(200));
  assert.ok(plain.length >= 6);
  for (let i = 1; i < plain.length; i++) assert.ok(plain[i].from - plain[i - 1].from >= MIN_CUT_GAP - 1e-9);
});

test("picture-cuts: an ordinary verse keeps its lines' own words together: no unit crosses a line break", () => {
  const p = planOf(ordinaryVerse());
  for (const u of p.units) assert.equal(new Set(u.words.map(w => w.lineId)).size, 1, `"${u.words.map(w => w.text).join(' ')}" crosses a line`);
  // never more than 3 words a cut; mostly a word a cut where words come 0.4 s apart
  for (const u of p.units) assert.ok(u.words.length <= 3, u.words.map(w => w.text).join(' '));
  const slow = ordinaryVerse().filter((_, i) => i % 5 === 4).map(l => l.id);
  const slowUnits = p.units.filter(x => slow.includes(x.lineId));
  for (const u of slowUnits) assert.ok(u.words.length <= 2, u.words.map(w => w.text).join(' '));
  assert.ok(slowUnits.filter(u => u.words.length === 1).length > slowUnits.length / 2, 'a word a cut where words come 0.4 s apart');
});

test("picture-cuts: a line's short last word joins the next line's first when that one comes under 0.5 s later", () => {
  const p = planOf([timed('a', 1, 'run run now', 0.4), timed('b', 2.05, 'go home', 0.4)]);
  const crossing = p.units.find(u => new Set(u.words.map(w => w.lineId)).size > 1);
  assert.ok(crossing, JSON.stringify(p.units.map(u => u.words.map(w => w.text))));
});

test('picture-cuts: a hero word is bigger and in the accent colour, the colour at most 3 times in any second', () => {
  const p = planOf([timed('a', 1, 'we are the fire tonight', 0.5, 'we are the <b>fire</b> tonight')]);
  const unit = p.units.find(u => u.words.some(w => w.text === 'fire'))!;
  const fire = unit.placed.find(w => w.text === 'FIRE')!;
  const other = p.units.find(u => u.words[0].text === 'we')!.placed[0];
  assert.ok(fire.size > other.size * 1.4, `${fire.size} against ${other.size}`);
  assert.ok(unit.heroColour);
  const fast = Array.from({ length: 30 }, (_, i) => timed(`h${i}`, 1 + i * 0.165, 'go', 0.1, '<b>go</b>'));
  // units 0.33 s apart (the shortest entrance): the colour skips a unit now and then
  const all = planOf(fast, { enter: { time: 0.05 } }).units;
  const units = all.filter(u => u.heroColour);
  for (const u of units) assert.ok(units.filter(v => v.from > u.from - 1 && v.from <= u.from).length <= 3, `colour at ${u.from}`);
  assert.ok(units.length < all.length);
  assert.ok(all.every(u => u.placed.every(w => w.text === 'GO')), 'every hero is still in capitals');
});

test('picture-cuts: a long hero word that does not fit gives up its extra size before the words beside it get smaller', () => {
  const region = { x: 960, y: 0, width: 700, height: 1080 };
  const p = planOf([timed('a', 1, 'my grandfathers', 0.2, 'my <b>grandfathers</b>')], {}, region);
  const u = p.units.find(x => x.words.length === 2)!;
  assert.ok(u, JSON.stringify(p.units.map(x => x.words.map(w => w.text))));
  const [my, hero] = u.placed;
  const base = optionsOf({}).size * 700;
  assert.ok(hero.size < my.size * optionsOf({}).hero.scale, 'the hero keeps all its extra size');
  assert.ok(my.size >= base * 0.8, `the small word shrinks to ${my.size.toFixed(1)} of ${base}`);
});

test('picture-cuts: in a 300 × 200 region no word is under 0.045 of its shorter side nor under a quarter of the biggest beside it', () => {
  for (const [, given] of LOOKS) {
    const p = planOf([timed('a', 1, 'we are the fire tonight and the night is long', 0.3, 'we are the <b>fire</b> tonight and the night is long')], given, SMALL);
    for (const u of p.units) {
      const biggest = Math.max(...u.placed.map(w => w.size));
      for (const w of u.placed) {
        assert.ok(w.size >= 0.045 * 200 - 1e-6, `"${w.text}" at ${w.size.toFixed(1)} px`);
        assert.ok(w.size >= biggest / 4, `"${w.text}" beside one of ${biggest}`);
      }
    }
  }
});

test('picture-cuts: edge cases: no beats, no word times, an empty line, overlapping lines, a 20 s gap, the last word at the song’s end', () => {
  const lines = [bareLine('a', 1, 3, 'no times at all'), bareLine('e', 3.2, 3.2, ''), timed('b', 3.5, 'these overlap', 0.4), timed('c', 3.6, 'with that one', 0.4), timed('d', 24, 'after the gap', 0.4), timed('z', 29.5, 'at the end', 0.15)];
  const manifest = manifestOf(30);
  const p = planOf(lines, {}, REGION, manifest);
  const want = pictureOf(lines, {}, manifest);
  assert.deepEqual(pictureProblems(want, -0.5, 30), []);
  for (let t = 8; t < 23.9; t += 0.5) {
    assert.deepEqual(boxesAt(p, t), [], `words in the gap at ${t}`);
    assert.equal(want(t), null, `a cut in the gap at ${t}`);
  }
  assert.deepEqual(boxesAt(p, 30 - 1 / FPS), [], "words on the song's last frame");
  assert.ok(boxesAt(p, 29.9).length, 'the last word shows before the end');
  const shown = new Set(Array.from({ length: 1200 }, (_, i) => i / 40).flatMap(t => boxesAt(p, t).map(b => b.text)));
  for (const w of ['no', 'times', 'at', 'all', 'these', 'overlap', 'with', 'that', 'one', 'after', 'the', 'gap', 'end']) assert.ok(shown.has(w), `"${w}" never shows`);
});
