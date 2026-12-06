// neon-sign's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/neon-sign/options.ts';
import {
  boxesAt,
  EARLY,
  FLICKER_CALM,
  FLICKER_FRAMES,
  LIGHT_BY,
  levelAt,
  NEVER_JOIN,
  plan,
  signAt,
  timesOf,
  WHOLE,
  wholeAt,
  type StylePlan,
} from '../../src/typokinetics/neon-sign/plan.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (713885e00df1's single-line tube blinking on is the
// default): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 5208f83d0131: outlined capitals blinking on letter by letter over a mirror reflection
  { face: 'outline', caps: true, reflection: true },
  // 713885e00df1: the default with crackle along the strokes and one accent letter
  { crackle: true, accent: { part: 'letter' } },
  // 0c907b18e35e, 31a020da7c8b, a7ceb3ba900a, 1422179f32de: a tube traces in
  { enter: 'trace' },
  // f44427f9755b: a light sweep reveals a pale blue sign over its reflection
  { enter: 'trace', reflection: true, tube: { colour: '#bfe4ff' } },
  // 2b16f5e67993, ef08f00c52d6: an outline tube brightens from its ghost and dims back
  { enter: 'dim', exit: 'dim', face: 'outline', caps: true, ghost: 0.3 },
  // a25cbf784cd6, 30c1077d5873: the same, pale cyan or red, over a reflection
  { enter: 'dim', exit: 'dim', face: 'outline', caps: true, reflection: true, tube: { colour: '#9ff6ff' } },
  // 325ae5e2d7fd: electric outline capitals, every word's end in orange, crackling, faulty
  { face: 'outline', caps: true, crackle: true, flicker: 0.8, accent: { on: 'every', part: 'end' } },
  // c52f5a5c7e2f: blue outline capitals with crackle
  { face: 'outline', caps: true, crackle: true, tube: { colour: '#3aa0ff' } },
  // 336b0ae233ca: a new tube colour each sign over a reflection
  { tube: { cycle: true }, reflection: true },
  // 0e5e09be56b9, e4155e7448ce: a faulty sign that flickers a lot, over a reflection
  { flicker: 1, reflection: true },
];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

conform('neon-sign', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const FRAME = 1 / FPS;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration: number): Manifest => ({ lyrics: [], sections: [], beats: { bpm: null, list: [] }, audio: { src: '', duration } }) as unknown as Manifest;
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
  'an ordinary verse (lines 0.55 to 1.2 s apart)': (() => {
    const r = rng(3);
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const n = 2 + Math.floor(r() * 4);
      const gap = (0.55 + r() * 0.65) / n;
      const starts = Array.from({ length: n }, (_, k) => t + k * gap);
      t = starts.at(-1)! + gap;
      return sung(`n${i}`, starts, starts.map((_, k) => WORDS[(i * 3 + k) % WORDS.length]), gap);
    });
  })(),
};

/** What is drawn of each sign, read frame by frame: its first drawn frame and its longest run of frames whole (every letter lit). */
const drawn = (p: StylePlan, from: number, to: number) => {
  const seen = new Map<string, { first: number; whole: number; run: number }>();
  for (const t of frames(from, to)) {
    const s = signAt(p, t);
    if (!s || !boxesAt(p, t).length) continue;
    const d = seen.get(s.id) ?? { first: t, whole: 0, run: 0 };
    d.run = wholeAt(p, s, t) ? d.run + FRAME : 0;
    d.whole = Math.max(d.whole, d.run);
    seen.set(s.id, d);
  }
  return seen;
};

for (const [name, lines] of Object.entries(FAST))
  test(`neon-sign: ${name}: every sign on time, whole for 0.25 s, words never joined across 0.5 s nor shown 0.4 s early`, () => {
    for (const look of LOOKS) {
      const p = planOf(lines, look);
      const end = Math.max(...lines.map(l => l.end)) + 3;
      const d = drawn(p, 0, end);
      const late: number[] = [];
      for (const s of p.signs) {
        const got = d.get(s.id);
        const what = `${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}"`;
        assert.ok(got, `${what} is never drawn`);
        const lateness = got.first - s.words[0].start;
        assert.ok(lateness <= 0.2 + 1e-6 && lateness >= -0.2 - 1e-6, `${what} sung at ${s.words[0].start.toFixed(2)} s is first drawn at ${got.first.toFixed(2)} s`);
        late.push(lateness);
        assert.ok(got.whole >= WHOLE - FRAME - 1e-6, `${what} is whole for ${got.whole.toFixed(3)} s`);
        for (let k = 1; k < s.words.length; k++) {
          assert.ok(s.words[k].start - s.words[k - 1].start < NEVER_JOIN, `${what}: words 0.5 s apart share a sign`);
          assert.ok(s.words[k].start - got.first <= EARLY + 1e-6, `${what}: "${s.words[k].text}" shows ${(s.words[k].start - got.first).toFixed(2)} s before it is sung`);
        }
        assert.ok(s.words.length <= 4, `${what}: ${s.words.length} words on one sign`);
      }
      assert.ok(late.at(-1)! <= late[2] + FRAME + 1e-6, `${JSON.stringify(look)}: the last sign of the run is later than the third`);
    }
  });

test('neon-sign: every letter is steadily lit by 0.2 s after its sign\'s first word is sung, and stays lit through its first 0.25 s whole', () => {
  for (const look of LOOKS)
    for (const lines of Object.values(FAST)) {
      const p = planOf(lines, look);
      for (const s of p.signs) {
        assert.ok(s.enter <= LIGHT_BY + 1e-9, `entrance ${s.enter}`);
        const lit = s.from + s.enter;
        const calm = Math.min(s.to - s.exit, lit + WHOLE);
        for (let t = lit + 1e-6; t < calm - 1e-6; t += FRAME / 2)
          assert.ok(wholeAt(p, s, t), `${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}" is not whole at ${t.toFixed(3)} s (lit at ${lit.toFixed(3)} s)`);
      }
    }
});

test('neon-sign: a flicker never takes a letter off for more than 2 frames, never in a sign\'s first 0.25 s whole; with flicker 0 a sign is steady', () => {
  const lines = Array.from({ length: 12 }, (_, i) => sung(`s${i}`, [1 + i * 2.5, 1.4 + i * 2.5], ['glowing', 'tubes'], 1.6));
  for (const look of [{ flicker: 1 }, {}, { flicker: 1, enter: 'dim', exit: 'dim' }]) {
    const p = planOf(lines, look);
    assert.ok(p.signs.some(s => s.flickers.length), `${JSON.stringify(look)}: no flicker at all`);
    for (const s of p.signs) {
      for (const f of s.flickers) {
        assert.ok(f.frames <= FLICKER_FRAMES);
        assert.ok(f.t >= s.from + s.enter + FLICKER_CALM - 1e-9, 'a flicker in the first 0.25 s whole');
        assert.ok(f.t + f.frames * FRAME <= s.to - s.exit + 1e-9, 'a flicker runs into the exit');
      }
      // no letter dark for more than 2 frames in a row while the sign holds
      s.letters.forEach((_, li) => {
        let dark = 0;
        for (const t of frames(s.from + s.enter + FRAME, s.to - s.exit - FRAME)) {
          dark = levelAt(p, s, li, t) < 0.9 ? dark + 1 : 0;
          assert.ok(dark <= FLICKER_FRAMES, `letter ${li} of "${s.words.map(w => w.text).join(' ')}" dark for ${dark} frames at ${t.toFixed(2)} s`);
        }
      });
    }
  }
  const steady = planOf(lines, { flicker: 0 });
  for (const s of steady.signs) {
    assert.deepEqual(s.flickers, []);
    for (const t of frames(s.from + s.enter + FRAME, s.to - s.exit - FRAME)) assert.ok(wholeAt(steady, s, t));
  }
});

test('neon-sign: the entrance blinks letters on in a seeded order; trace lights them left to right; dim brightens them together', () => {
  const lines = [sung('a', [1, 1.3], ['neon', 'lights'], 1.5)];
  const at = (look: Record<string, unknown>) => {
    const p = planOf(lines, look);
    const s = p.signs[0];
    return { p, s, seq: frames(s.from, s.from + s.enter).map(t => s.letters.map((_, i) => levelAt(p, s, i, t))) };
  };
  const blink = at({});
  // at the first frame something is lit, not everything; letters do not light left to right
  assert.ok(blink.seq[0].some(v => v > 0) && blink.seq[0].some(v => v === 0));
  const trace = at({ enter: 'trace' });
  for (const row of trace.seq) {
    const first = row.findIndex(v => v === 0);
    if (first >= 0) assert.ok(row.slice(first).every(v => v === 0), 'a trace lights a letter past a dark one');
  }
  assert.notDeepEqual(blink.seq, trace.seq);
  const dim = at({ enter: 'dim' });
  for (const row of dim.seq) assert.ok(row.every(v => v === row[0]), 'dim lights the letters together');
  // the same seed gives the same order; another seed another
  assert.deepEqual(at({}).seq, blink.seq);
  assert.notDeepEqual(at({ seed: 'other' }).seq, blink.seq);
});

test('neon-sign: a fast sign is a plain on with one flicker and a plain off', () => {
  const t = timesOf(0.3, FPS);
  assert.ok(t.fast);
  assert.equal(Math.round(t.enter * FPS), 2);
  const p = planOf([sung('a', [1], ['go'], 0.3), sung('b', [1.38], ['now'], 0.3)]);
  const s = p.signs[0];
  assert.ok(s.fast);
  const seq = frames(s.from, s.to).map(t => levelAt(p, s, 0, t));
  assert.deepEqual(seq.slice(0, 3), [1, 0, 1]);
  assert.equal(levelAt(p, s, 0, s.to - 0.01), 0);
});

test('neon-sign: an ordinary verse keeps its lines\' own phrases; a line break is crossed only when a sign would not be whole', () => {
  const verse = [
    sung('g', [16.04, 16.3], ['Glasses', 'on,'], 0.26),
    sung('c', [16.56, 16.8], ['cape', 'on,'], 0.24),
    sung('x', [17.04, 17.24, 17.42, 17.6], ['cross', 'on', 'a', 'chain,'], 0.22),
    sung('q', [18.04, 18.4, 18.55], ['Quincy', 'in', 'white'], 0.29),
  ];
  for (const look of LOOKS) {
    const p = planOf(verse, look);
    const texts = p.signs.map(s => s.words.map(w => w.text).join(' '));
    assert.ok(texts.includes('cape on,'), `${JSON.stringify(look)}: ${JSON.stringify(texts)}`);
    for (const s of p.signs) assert.equal(new Set(s.words.map(w => w.lineId)).size, 1, `${JSON.stringify(look)}: "${texts.join(' | ')}" crosses a line`);
  }
});

test('neon-sign: only a marked word takes the accent, and the accent comes and goes at most 3 times a second', () => {
  const lines = [sung('a', [1, 1.4, 1.8], ['the', 'victor', 'decides'], 0.5, { htmlText: 'the victor <b>decides</b>' })];
  const p = planOf(lines);
  const s = p.signs.find(x => x.words.some(w => w.hero))!;
  const marked = s.placed.findIndex(w => w.hero);
  for (const l of s.letters) if (l.accent) assert.equal(l.word, marked, 'an unmarked word takes the accent');
  assert.ok(s.letters.some(l => l.accent) && s.accented);
  // the end: the last third of its letters
  assert.equal(s.letters.filter(l => l.accent).length, 3);
  assert.equal(planOf(lines, { accent: { on: 'none' } }).signs.flatMap(x => x.letters).filter(l => l.accent).length, 0);
  assert.equal(planOf(lines, { accent: { part: 'word' } }).signs.flatMap(x => x.letters).filter(l => l.accent).length, 7);
  const every = planOf(lines, { accent: { on: 'every' } });
  assert.ok(every.signs.every(x => x.placed.every((_, wi) => x.letters.some(l => l.word === wi && l.accent))));
  // a chant of marked words: the colour changes at most 3 times in any second
  for (const chant of [FAST['a chant of two-word lines 0.5 s apart, marked'], FAST['one-word lines 0.2 s apart'].map(l => ({ ...l, metadata: { htmlText: `<b>${l.text}</b>` } }))]) {
    const q = planOf(chant);
    const changes: number[] = [];
    let last = false;
    for (const t of frames(0, 30)) {
      const sg = signAt(q, t);
      const on = !!sg && sg.accented && sg.letters.some(l => l.accent);
      if (on !== last) changes.push(t);
      last = on;
    }
    const most = Math.max(0, ...changes.map(t => changes.filter(u => u >= t && u < t + 1).length));
    assert.ok(most <= 3, `${most} accent changes in a second`);
  }
});

test('neon-sign: a cycling tube changes colour at most 3 times a second', () => {
  const p = planOf(FAST['one-word lines 0.2 s apart'], { tube: { cycle: true } });
  const changes = p.signs.filter((s, i) => i > 0 && s.hue !== p.signs[i - 1].hue).map(s => s.from);
  assert.ok(changes.length > 0);
  const most = Math.max(...changes.map(t => changes.filter(u => u >= t && u < t + 1).length));
  assert.ok(most <= 3, `${most} colour changes in a second`);
});

test('neon-sign: a sign sits in the middle of the region with room for its glow; the reflection makes room for itself', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 300, height: 200 }, { x: 100, y: 0, width: 260, height: 1000 }]) {
    for (const look of [{}, { reflection: true }]) {
      const p = planOf([sung('a', [1, 1.3, 1.6], ['electric', 'lights', 'tonight'], 1)], look, manifestOf(10), region);
      const s = p.signs[0];
      const pad = 0.3 * s.size;
      for (const b of boxesAt(p, 2)) {
        assert.ok(b.x - pad >= region.x - 0.5 && b.x + b.w + pad <= region.x + region.width + 0.5, `${JSON.stringify(look)}: the glow is cut at the side`);
        assert.ok(b.y - pad >= region.y - 0.5 && b.y + b.h + pad <= region.y + region.height + 0.5, `${JSON.stringify(look)}: the glow is cut at the top or bottom`);
      }
      // no lyric letter under the floor
      assert.ok(s.size >= 0.045 * Math.min(region.width, region.height) - 1e-9, `size ${s.size}`);
    }
    const plain = planOf([sung('a', [1], ['neon'], 1)], {}, manifestOf(10), region).signs[0];
    const mirrored = planOf([sung('a', [1], ['neon'], 1)], { reflection: true }, manifestOf(10), region).signs[0];
    assert.ok(mirrored.size <= plain.size + 1e-9);
    assert.ok(mirrored.mirror + 0.6 * mirrored.size <= region.y + region.height, 'the reflection leaves the region');
  }
});

test('neon-sign: a very long word shrinks to fit; a region much taller than wide stacks a sign\'s words', () => {
  const long = planOf([sung('a', [1], ['Supercalifragilisticexpialidocious'], 1)], {}, manifestOf(10), { x: 0, y: 0, width: 300, height: 200 });
  for (const b of boxesAt(long, 1.5)) assert.ok(b.x >= 0 && b.x + b.w <= 300);
  const tall = planOf([sung('a', [1, 1.15, 1.3], ['into', 'the', 'night'], 1)], {}, manifestOf(10), { x: 0, y: 0, width: 220, height: 900 });
  assert.ok(tall.signs[0].rows.length > 1, 'a tall narrow region keeps one long row');
});

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('neon-sign: on the demo song every sign is on time, whole for 0.25 s, never joined across 0.5 s nor shown 0.4 s early', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    const d = drawn(p, 0, demo!.audio.duration);
    for (const s of p.signs) {
      const got = d.get(s.id);
      assert.ok(got, `"${s.words[0].text}" at ${s.from} s is never drawn`);
      assert.ok(Math.abs(got.first - s.words[0].start) <= 0.2 + 1e-6);
      assert.ok(got.whole >= WHOLE - FRAME - 1e-6, `${JSON.stringify(look)}: "${s.words.map(w => w.text).join(' ')}" whole for ${got.whole.toFixed(3)} s`);
      for (let k = 1; k < s.words.length; k++) {
        assert.ok(s.words[k].start - s.words[k - 1].start < NEVER_JOIN);
        assert.ok(s.words[k].start - got.first <= EARLY + 1e-6);
      }
    }
  }
});
