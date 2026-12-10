// beat-flip's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/beat-flip/options.ts';
import {
  boxesAt,
  EARLY,
  enterTime,
  hitsOf,
  inkFor,
  marksOf,
  MIN_ENTER,
  NEVER_JOIN,
  pictureOf,
  plan,
  poseAt,
  screenAt,
  timeline,
  type StylePlan,
} from '../../src/typokinetics/beat-flip/plan.ts';
import { rng } from '../../src/typokinetics/random.ts';
import type { PictureWant } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (c074b7c4dc13's motion with a condensed face is the
// default): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // c074b7c4dc13: the same, in its wide heavy face
  { font: 'Archivo Black' },
  // fd95b261acd6: a word or two a screen in a bold sans, as written, no stacks
  { font: 'Inter', weight: 800, allCaps: false, stack: 'off' },
  // 5e1e1b71d9c7: the picture turns on the marked words, stacks on every word, each word lands its own way
  { flip: 'hero', stack: 'every', entrance: 'varied' },
  // f0bd6cbff672: a small word a beat in a clean sans, cut word to word, each its own landing, no stacks
  { font: 'Inter', weight: 700, allCaps: false, size: 0.09, entrance: 'varied', stack: 'off' },
  // ff6a73daa6a0: the picture turns on every word, rows of repeats
  { flip: 'words', stack: 'every' },
  // b634aa882bfa: giant condensed words, repeated, turning every word
  { size: 0.34, flip: 'words', stack: 'every' },
  // 27e6b6a35a54: a clean sans word a screen, turning every word, each its own landing
  { font: 'Inter', weight: 700, allCaps: false, flip: 'words', entrance: 'varied', stack: 'off' },
];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

conform('beat-flip', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (duration: number, beatEvery = 0): Manifest =>
  ({
    lyrics: [],
    sections: [],
    beats: { bpm: null, list: beatEvery ? Array.from({ length: Math.ceil(duration / beatEvery) }, (_, i) => ({ t: i * beatEvery, strength: 0.5 })) : [] },
    audio: { src: '', duration },
  }) as unknown as Manifest;
/** A line, its words timed evenly over its time (or not timed at all). */
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
/** A line from given word starts (each word sung until the next). */
const sung = (id: string, starts: number[], texts: string[], last = 0.25, metadata?: Record<string, unknown>): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i], start: s, end: i + 1 < starts.length ? starts[i + 1] : s + last }));
  return { id, start: starts[0], end: words.at(-1)!.end, text: texts.join(' '), words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
const WORDS = 'fire rain wall night storm light dark run hold fast break stone glass blood cold gold wave burn rise fall'.split(' ');

// the fast cases of the craft notes, each a run of 20 lines
const FAST: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const r = rng(7);
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 4 }, () => {
        const s = t;
        t += 0.2 + 0.2 * r();
        return s;
      });
      return sung(`v${i}`, starts, starts.map((_, k) => WORDS[(i + k) % WORDS.length]), 0.3);
    });
  })(),
  'back-to-back lines at 0.12 s a word': (() => {
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 5 }, (_, k) => t + k * 0.12);
      t = starts[4] + 0.12 + 0.03;
      return sung(`b${i}`, starts, starts.map((_, k) => WORDS[(i * 5 + k) % WORDS.length]), 0.12);
    });
  })(),
  'a chant of two-word lines, words 0.25 s apart': Array.from({ length: 20 }, (_, i) => sung(`c${i}`, [1 + i * 0.5, 1.25 + i * 0.5], [WORDS[i], 'it'])),
  'a chant of two-word lines, words 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`d${i}`, [1 + i * 0.6, 1.3 + i * 0.6], [WORDS[i], 'now'], 0.3)),
  'one-word lines 0.2 s apart': Array.from({ length: 20 }, (_, i) => sung(`o${i}`, [1 + i * 0.2], [WORDS[i]], 0.2)),
  'one-word lines 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`p${i}`, [1 + i * 0.3], [WORDS[i]], 0.3)),
  'a chant of two-word lines 0.5 s apart, marked': Array.from({ length: 20 }, (_, i) =>
    sung(`h${i}`, [1 + i * 0.5, 1.2 + i * 0.5], [WORDS[i], 'up'], 0.2, { htmlText: `<b>${WORDS[i]}</b> up` }),
  ),
};

/** What is drawn of each screen, read frame by frame: its first drawn frame and how long it is whole (at rest, full strength, sharp). */
const drawn = (p: StylePlan, from: number, to: number) => {
  const seen = new Map<string, { first: number; whole: number }>();
  for (const t of frames(from, to)) {
    const s = screenAt(p, t);
    if (!s || !boxesAt(p, t).length) continue;
    const d = seen.get(s.id) ?? { first: t, whole: 0 };
    const pose = poseAt(s, p.o, t);
    if (pose.alpha >= 0.9 && pose.blur === 0 && pose.scale === 1 && pose.dx === 0 && pose.dy === 0) d.whole += 1 / FPS;
    seen.set(s.id, d);
  }
  return seen;
};

for (const [name, lines] of Object.entries(FAST))
  for (const [li, look] of LOOKS.entries())
    test(`beat-flip: ${name} (look ${li}): every screen on time, whole for 0.25 s, words never joined across 0.5 s nor shown 0.4 s early`, () => {
      for (const manifest of [manifestOf(200), manifestOf(200, 0.5)]) {
        const p = planOf(lines, look, manifest);
        const end = Math.max(...lines.map(l => l.end)) + 3;
        const d = drawn(p, 0, end);
        const late: number[] = [];
        for (const s of p.screens) {
          const got = d.get(s.id);
          assert.ok(got, `screen ${s.words.map(w => w.text).join(' ')} is never drawn`);
          const lateness = got.first - s.words[0].start;
          assert.ok(lateness <= 0.2 + 1e-6 && lateness >= -0.2 - 1e-6, `"${s.words[0].text}" at ${s.words[0].start.toFixed(2)} s is first drawn at ${got.first.toFixed(2)} s`);
          late.push(lateness);
          assert.ok(got.whole >= 0.25 - 1 / FPS - 1e-6, `"${s.words.map(w => w.text).join(' ')}" is whole for ${got.whole.toFixed(3)} s`);
          for (let k = 1; k < s.words.length; k++) {
            assert.ok(s.words[k].start - s.words[k - 1].start < NEVER_JOIN, 'words 0.5 s apart share a screen');
            assert.ok(s.words[k].start - got.first <= EARLY + 1e-6, `"${s.words[k].text}" is shown ${(s.words[k].start - got.first).toFixed(2)} s before it is sung`);
          }
          assert.ok(s.words.length <= 4, `${s.words.length} words on one screen`);
        }
        assert.ok(late.at(-1)! <= late[2] + 1 / FPS + 1e-6, 'the last screen of the run is later than the third');
      }
    });

/** The picture's changes, frame by frame, from `from` to `to`. */
const turnsOf = (want: (t: number) => PictureWant, from: number, to: number) => {
  const out: number[] = [];
  let last = want(from);
  for (const t of frames(from, to)) {
    const now = want(t);
    if (now !== last) out.push(t);
    last = now;
  }
  return out;
};
const mostInASecond = (times: number[]) => Math.max(0, ...times.map(t => times.filter(u => u >= t && u <= t + 1 + 1e-9).length));

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

const CAP_CASES: [string, LyricLine[], Manifest][] = [
  ...Object.entries(FAST).flatMap(([name, lines]): [string, LyricLine[], Manifest][] => [
    [`${name}, no beats`, lines, manifestOf(200)],
    [`${name}, beats every 0.5 s`, lines, manifestOf(200, 0.5)],
    [`${name}, beats every 0.25 s`, lines, manifestOf(200, 0.25)],
  ]),
  ...(demo ? [['the demo song', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
];

test('beat-flip: the picture turns at most 3 times in any second, and at every frame it is what the words are drawn for', () => {
  for (const look of LOOKS)
    for (const [name, lines, manifest] of CAP_CASES) {
      const want = pictureOf(lines, optionsOf(look), manifest);
      const end = Math.min(manifest.audio.duration, Math.max(...lines.map(l => l.end)) + 4);
      const turns = turnsOf(want, -0.5, end);
      assert.ok(mostInASecond(turns) <= 3, `${name}, ${JSON.stringify(look)}: ${mostInASecond(turns)} turns in a second`);
      const p = planOf(lines, look, manifest);
      for (const t of frames(0, end)) {
        const s = screenAt(p, t);
        if (s) assert.equal(want(t), s.tone, `${name}, ${JSON.stringify(look)}: at ${t.toFixed(2)} s the words are drawn for ${s.tone} and the picture is ${want(t)}`);
      }
    }
});

test('beat-flip: on the demo song every screen is on time, whole for 0.25 s, never joined across 0.5 s nor shown 0.4 s early', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    const d = drawn(p, 0, demo!.audio.duration);
    for (const s of p.screens) {
      const got = d.get(s.id);
      assert.ok(got, `"${s.words[0].text}" at ${s.from} s is never drawn`);
      assert.ok(Math.abs(got.first - s.words[0].start) <= 0.2 + 1e-6);
      assert.ok(got.whole >= 0.25 - 1 / FPS - 1e-6, `${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}" whole for ${got.whole.toFixed(3)} s`);
      for (let k = 1; k < s.words.length; k++) {
        assert.ok(s.words[k].start - s.words[k - 1].start < NEVER_JOIN);
        assert.ok(s.words[k].start - got.first <= EARLY + 1e-6);
      }
    }
  }
});

test('beat-flip: a line break is a screen boundary, crossed only where a screen on either side would be whole for under 0.25 s', () => {
  const cases: [string, LyricLine[], Manifest][] = [...Object.entries(FAST).map(([k, l]): [string, LyricLine[], Manifest] => [k, l, manifestOf(200)]), ...(demo ? [['the demo song', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : [])];
  let crossed = 0;
  const crossings: string[] = [];
  for (const look of LOOKS)
    for (const [name, lines, manifest] of cases) {
      const p = planOf(lines, look, manifest);
      const d = drawn(p, 0, Math.min(manifest.audio.duration, Math.max(...lines.map(l => l.end)) + 3));
      for (const s of p.screens) {
        const at = s.words.findIndex((w, k) => k > 0 && w.first);
        if (at < 0) continue;
        crossed++;
        const first = d.get(s.id)!.first;
        const brk = s.words[at].start;
        const before = brk - first - enterTime(brk - first, p.o.stomp.time);
        const after = s.to - brk - enterTime(s.to - brk, p.o.stomp.time);
        const said = `${name} ${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}" at ${s.from.toFixed(2)} s`;
        assert.ok(before < 0.25 || after < 0.25, `${said} crosses a line break with ${before.toFixed(2)} s whole before it and ${after.toFixed(2)} s after`);
        // no in-line choice was there: the screen before (of the same line) could not take the line's tail within the
        // bounds while the next line's first words stood on their own
        const prev = p.screens[p.screens.indexOf(s) - 1];
        const left = s.words.slice(0, at);
        const prevCanTake =
          !!prev &&
          prev.to === s.from &&
          prev.words.at(-1)!.lineId === left[0].lineId &&
          prev.words.length + left.length <= 4 &&
          left.every((w, k) => w.start - (k ? left[k - 1] : prev.words.at(-1)!).start < NEVER_JOIN) &&
          left.at(-1)!.start - prev.from <= EARLY + 1e-9;
        assert.ok(!(prevCanTake && after >= 0.25), `${said}: the screen before could have taken "${left.map(w => w.text).join(' ')}"`);
        crossings.push(said);
      }
    }
  assert.ok(crossed > 0, 'the fast cases cross line breaks');
});

test('beat-flip: the default turns on the beat, calmer than every word; every-word turns more; the demo verse turns several times', () => {
  const lines = FAST['a fast verse (words 0.2 to 0.4 s apart)'];
  const m = manifestOf(200, 0.5);
  const count = (o: unknown) => turnsOf(pictureOf(lines, optionsOf(o), m), 0, 40).length;
  assert.ok(count({}) < count({ flip: 'words' }), `${count({})} turns on the beat, ${count({ flip: 'words' })} on words`);
  assert.ok(count({}) >= 5, 'the beat turns it plainly');
  if (demo) {
    const verse = turnsOf(pictureOf(demo.lyrics, optionsOf({}), demo), 14, 24);
    assert.ok(verse.length >= 5, `${verse.length} turns over the demo's verse`);
  }
});

test('beat-flip: the picture is as it is before the first word, after the last and across a quiet stretch over 2 s; a short gap keeps it', () => {
  const lines = [line('a', 2, 4, 'one two three four'), line('b', 4.6, 6, 'five six'), line('c', 30, 32, 'after the gap')];
  const want = pictureOf(lines, optionsOf({}), manifestOf(40));
  assert.equal(want(0), null);
  assert.equal(want(1.99), null);
  assert.notEqual(want(2.01), null, 'the first word turns the picture');
  assert.notEqual(want(4.3), null, 'a short gap keeps the picture turned');
  for (let t = 10; t < 29.9; t += 0.5) assert.equal(want(t), null, `turned at ${t} s, in the 24 s gap`);
  assert.equal(want(39), null);
});

test('beat-flip: a song with no beats turns on words, as calmly, under the cap', () => {
  const lines = FAST['one-word lines 0.3 s apart'];
  const want = pictureOf(lines, optionsOf({}), manifestOf(200));
  const turns = turnsOf(want, 0, 10);
  assert.ok(turns.length >= 4, `${turns.length} turns`);
  assert.ok(mostInASecond(turns) <= 3);
  // between light and dark (not to or from the picture as it is), turns keep the beat setting's calm
  const flips = turns.filter(t => want(t) !== null && want(t - 1 / FPS) !== null);
  assert.ok(flips.length >= 3);
  for (let i = 1; i < flips.length; i++) assert.ok(flips[i] - flips[i - 1] >= 0.7, `turns ${flips[i - 1].toFixed(2)} and ${flips[i].toFixed(2)} s`);
});

test('beat-flip: the ink is dark on a light picture and light on a dark one; the accent reads on both', () => {
  const o = optionsOf({});
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  assert.ok(contrast(inkFor('light', o), '#f4f4f4') > 7);
  assert.ok(contrast(inkFor('dark', o), '#101010') > 7);
  assert.ok(contrast(o.accent, '#f4f4f4') >= 3.5 && contrast(o.accent, '#101010') >= 3.5, 'the accent reads on a light and a dark picture');
  assert.equal(inkFor(null, o, '#abcdef'), '#abcdef', 'on the picture as it is, the video’s own word colour');
});

test('beat-flip: only the marked word takes the accent, and the accent comes and goes at most 3 times a second', () => {
  const marked = sung('m', [1, 1.15, 1.3], ['cross', 'on', 'chains'], 0.8, { htmlText: '<b>cross</b> on chains' });
  assert.deepEqual(marksOf(marked, ['cross', 'on', 'chains']), [true, false, false]);
  assert.deepEqual(marksOf(line('x', 0, 1, 'c ross', true, { htmlText: 'c<b>ross</b>' }), ['c', 'ross']), [false, false], 'marks that do not line up are none');
  const p = planOf([marked]);
  const s = p.screens[0];
  assert.ok(s.accent);
  assert.deepEqual(s.rows.map(r => [r.text, r.hero]), [['CROSS', true], ['ON', false], ['CHAINS', false]], 'the marked word on a row of its own takes the accent, alone');
  // marked words faster than the cap: the accent is left off some
  const fast = FAST['a chant of two-word lines 0.5 s apart, marked'];
  const tl = timeline(fast, optionsOf({}), manifestOf(200));
  const times = tl.screens.filter(x => x.accent).flatMap(x => [x.from, x.to]);
  assert.ok(mostInASecond(times) <= 3, `${mostInASecond(times)} accent changes in a second`);
});

test('beat-flip: a two-word screen keeps the marked word on its own row in the accent', () => {
  const p = planOf([sung('m', [1, 1.12], ['fire', 'everlasting'], 0.6, { htmlText: 'fire <b>everlasting</b>' })]);
  const s = p.screens[0];
  assert.equal(s.words.length, 2);
  assert.deepEqual(s.rows.map(r => r.hero), [false, true]);
});

test('beat-flip: the stomp starts big and blurred, settles within its landing, then sits still; fast screens land in 2 frames', () => {
  const p = planOf([line('a', 1, 3, 'thunder')]);
  const s = p.screens[0];
  const o = optionsOf({});
  const start = poseAt(s, p.o, s.from);
  assert.ok(start.scale > 1.05 && start.blur > 1, JSON.stringify(start));
  assert.ok(!start.rest);
  const mid = poseAt(s, p.o, s.from + s.enter * 0.7);
  assert.ok(mid.scale < 1 && mid.blur === 0, 'it overshoots below its size and is sharp before it rests');
  assert.ok(poseAt(s, p.o, s.from + s.enter).rest);
  assert.equal(s.enter, o.stomp.time);
  assert.equal(enterTime(0.3, 0.2), MIN_ENTER, 'a 0.3 s screen lands in 2 frames, leaving 0.25 s whole');
  assert.ok(enterTime(0.6, 0.2) <= 0.2 && enterTime(0.6, 0.2) >= 0.19);
  assert.equal(enterTime(0.15, 0.2), MIN_ENTER);
});

test('beat-flip: a held word gets a stack of repeats inside a 300 × 200 region, at its own size, above the floor', () => {
  const p = planOf([line('a', 1, 3, 'thunder')], {}, manifestOf(10), SMALL);
  const s = p.screens[0];
  assert.ok(s.repeats.length >= 2, `${s.repeats.length} repeats`);
  const bare = planOf([line('a', 1, 3, 'thunder')], { stack: 'off' }, manifestOf(10), SMALL).screens[0];
  assert.deepEqual(s.rows, bare.rows, 'the stack never moves or shrinks the word');
  const all = boxesAt(p, 2.5);
  assert.equal(all.length, 1 + s.repeats.length);
  for (const b of all) {
    assert.ok(b.x >= SMALL.x && b.y >= SMALL.y && b.x + b.w <= SMALL.x + SMALL.width && b.y + b.h <= SMALL.y + SMALL.height, JSON.stringify(b));
    assert.ok(b.h >= 0.045 * 200, `a row ${b.h} px tall`);
  }
  // reading order: the word, then its repeats in order top to bottom (all the same word)
  assert.ok(all.every(b => b.text === 'THUNDER'));
  // a quick word gets none
  const quick = planOf(FAST['one-word lines 0.3 s apart']);
  assert.ok(quick.screens.slice(0, -1).every(x => x.repeats.length === 0));
});

test('beat-flip: each look gives a different plan', () => {
  const lines = [line('a', 1, 3, 'we run before the thunder', true, { htmlText: 'we run before the <b>thunder</b>' }), line('b', 3.5, 6, 'calls')];
  const key = (o: unknown) => {
    const p = planOf(lines, o, manifestOf(10, 0.5));
    // the stand-in measure gives every font the same widths: a look that differs only in its face differs in the font it loads
    return JSON.stringify([p.o.font, p.o.weight, p.screens.map(s => [s.rows, s.repeats.length, s.move, s.tone]), frames(0, 8).map(t => boxesAt(p, t))]);
  };
  const keys = LOOKS.map(key);
  assert.equal(new Set(keys).size, keys.length);
});

test('beat-flip: a varied landing is the same on every render, and differs between words', () => {
  const lines = FAST['a fast verse (words 0.2 to 0.4 s apart)'];
  const a = planOf(lines, { entrance: 'varied' }).screens.map(s => s.move);
  assert.deepEqual(planOf(lines, { entrance: 'varied' }).screens.map(s => s.move), a);
  assert.ok(new Set(a).size >= 4, `${new Set(a).size} kinds of landing`);
  for (const t of frames(0, 30)) {
    const p = planOf(lines, { entrance: 'varied' }, manifestOf(200), SMALL);
    for (const b of boxesAt(p, t)) assert.ok(b.x >= SMALL.x - 0.5 && b.x + b.w <= SMALL.x + SMALL.width + 0.5 && b.y >= SMALL.y - 0.5 && b.y + b.h <= SMALL.y + SMALL.height + 0.5);
  }
});

test('beat-flip: edge cases: no word times, an empty line, overlapping lines, a 20 s gap, the last word at the song’s end', () => {
  const lines = [
    line('a', 1, 3, 'no times on this line', false),
    line('e', 3.2, 3.2, ''),
    line('b', 3.5, 6, 'overlaps the next one'),
    line('c', 5, 7, 'comes in early'),
    line('d', 27, 29.9, 'right to the end'),
  ];
  const m = manifestOf(30);
  const p = planOf(lines, {}, m);
  assert.deepEqual(boxesAt(p, 30 - 1 / FPS), [], 'nothing on the last frame');
  assert.ok(boxesAt(p, 29.5).length, 'the last word shows until near the end');
  for (const t of frames(9.5, 26.9)) assert.deepEqual(boxesAt(p, t), []);
  const want = pictureOf(lines, optionsOf({}), m);
  assert.equal(want(30 - 1 / FPS), null);
  assert.equal(want(15), null);
  // every word of every line shows
  const shown = new Set(frames(0, 30).flatMap(t => boxesAt(p, t).map(b => b.text.toLowerCase())));
  for (const w of lines.flatMap(l => l.text.split(/\s+/).filter(Boolean))) assert.ok([...shown].some(s => s.split(' ').includes(w)), `"${w}" never shows`);
  // hits are the turns, as they land
  for (const h of hitsOf(lines, optionsOf({}), m)) assert.ok(h.t >= 0 && h.t <= 30);
});

test('beat-flip: an unknown choice or a value out of range draws the default look', () => {
  const lines = FAST['a fast verse (words 0.2 to 0.4 s apart)'].slice(0, 4);
  const base = JSON.stringify(planOf(lines, {}).screens);
  for (const wrong of [{ flip: 'sometimes' }, { stack: 7 }, { size: 9 }, { stomp: { scale: -1 } }, { entrance: 'sideways' }, { hold: 'long' }])
    assert.equal(JSON.stringify(planOf(lines, wrong).screens), base, JSON.stringify(wrong));
});

/** The screens' texts in the order they are drawn, read from boxesAt frame by frame (the first row of each screen joined with its others). */
const drawnScreens = (p: StylePlan, from: number, to: number) => {
  const out: string[] = [];
  for (const t of frames(from, to)) {
    const s = screenAt(p, t);
    if (!s) continue;
    const text = boxesAt(p, t)
      .slice(0, s.rows.length)
      .map(b => b.text)
      .join(' ');
    if (out.at(-1) !== text) out.push(text);
  }
  return out;
};

test('beat-flip: a verse keeps its lines\' own phrases: no screen strands a line\'s last word into the next line', () => {
  // the demo's kind of timing: words 0.15 to 0.3 s apart, each line a short phrase
  const verse = [
    sung('g', [16.04, 16.4], ['Glasses', 'on,'], 0.16),
    sung('c', [16.56, 16.84], ['cape', 'on,'], 0.2),
    sung('x', [17.04, 17.34, 17.44, 17.52], ['cross', 'on', 'a', 'chain,'], 0.3),
    sung('q', [18.04, 18.26], ['Quincy', 'in'], 0.4),
  ];
  for (const look of LOOKS) {
    const p = planOf(verse, look);
    const texts = drawnScreens(p, 15, 20);
    assert.equal(texts[0].toLowerCase(), 'glasses on,', JSON.stringify(texts));
    for (const s of p.screens) assert.equal(new Set(s.words.map(w => w.lineId)).size, 1, `${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}" spans two lines`);
  }
  assert.deepEqual(drawnScreens(planOf(verse), 15, 20).slice(0, 2), ['GLASSES ON,', 'CAPE ON,']);
});

test('beat-flip: the last screen before a quiet stretch never shows ink for a picture the video is not showing', () => {
  // words at 1.00 and 1.32 s, the line ending at 1.62 s, then quiet: too soon to turn back after the first turn
  const lines = [sung('r', [1, 1.32], ['hold', 'tight'], 0.3)];
  const cases: [LyricLine[], Manifest][] = [[lines, manifestOf(10)]];
  // and random songs: short lines with quiet stretches between some of them
  const r = rng(11);
  for (let k = 0; k < 300; k++) {
    let t = 0.5 + r();
    const song: LyricLine[] = [];
    for (let i = 0; i < 6; i++) {
      const count = 1 + Math.floor(r() * 4);
      const starts = Array.from({ length: count }, () => (t += 0.12 + r() * 0.5));
      song.push(sung(`s${k}-${i}`, starts, starts.map((_, q) => WORDS[(i + q) % WORDS.length]), 0.1 + r() * 0.5));
      t += r() < 0.4 ? 2.5 + r() * 2 : r() * 0.6;
    }
    cases.push([song, manifestOf(t + 1 + r() * 2, r() < 0.5 ? 0.5 : 0)]);
  }
  for (const look of [{}, { flip: 'words' }, { flip: 'hero' }])
    for (const [song, manifest] of cases) {
      const want = pictureOf(song, optionsOf(look), manifest);
      const p = planOf(song, look, manifest);
      // the video reads the style's picture over runs of its lines; after the last line's end it shows the picture as it is
      const runEnd = Math.max(...song.map(l => l.end));
      const turns = turnsOf(want, 0, manifest.audio.duration);
      assert.ok(mostInASecond(turns) <= 3, `${mostInASecond(turns)} turns in a second`);
      for (let t = song[0].start; t < manifest.audio.duration; t += 1 / 60) {
        const s = screenAt(p, t);
        if (!s || !boxesAt(p, t).length) continue;
        assert.equal(want(t), s.tone, `at ${t.toFixed(3)} s`);
        if (t >= runEnd) assert.equal(s.tone, null, `"${s.words.map(w => w.text).join(' ')}" is drawn for a turned picture at ${t.toFixed(3)} s, after the lines end at ${runEnd.toFixed(2)} s`);
      }
    }
  // the repro keeps its word to its line's end: whole for 0.25 s or more is not possible there
  const s = planOf(lines).screens.at(-1)!;
  assert.ok(s.to <= 1.62 + 1e-9 || s.tone === null);
});

test('beat-flip: no sung word is lost: every word of every case is drawn on at least one frame', () => {
  const fixtures: [LyricLine[], Manifest][] = [
    ...Object.values(FAST).map((l): [LyricLine[], Manifest] => [l, manifestOf(200)]),
    [[line('a', 1, 3, 'one two three'), line('z', 8.8, 10, 'to the very end')], manifestOf(10)],
    // five words sung at once, then the next at the same moment
    [[sung('u', [2, 2, 2, 2, 2, 2.3], ['a', 'b', 'c', 'd', 'e', 'f'], 0.4)], manifestOf(10)],
    [[sung('v', [1, 1.32], ['hold', 'tight'], 0.3)], manifestOf(10)],
  ];
  for (const look of LOOKS)
    for (const [lines, manifest] of fixtures) {
      const p = planOf(lines, look, manifest);
      const seen = new Set(frames(0, manifest.audio.duration).flatMap(t => boxesAt(p, t).flatMap(b => b.text.toLowerCase().split(' '))));
      for (const w of lines.flatMap(l => l.words.length ? l.words.map(x => x.text) : l.text.split(/\s+/))) assert.ok(seen.has(w.toLowerCase()), `${JSON.stringify(look)}: "${w}" is never drawn`);
    }
});
