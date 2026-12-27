// neon-sign's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/neon-sign/options.ts';
import {
  BUZZ_CALM,
  BUZZ_FRAMES,
  BUZZ_FROM,
  boxesAt,
  CATCH_LEVEL,
  catchDip,
  darkAt,
  LIGHT_BY,
  levelAt,
  MAX_A_SECOND,
  MAX_DARK_A_SECOND,
  NEVER_JOIN,
  PART_MARGIN,
  plan,
  SIZE_STEP,
  driftAt,
  EXIT_TIME,
  signAt,
  sweepAt,
  WHOLE,
  wholeAt,
  type StylePlan,
} from '../../src/typokinetics/neon-sign/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default is a single-line tube whose words light whole,
// in the order they are sung): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 713885e00df1: a single-line tube whose letters blink on in a random order, a marked word's end in the second colour
  { enter: 'blink', accent: { part: 'end' } },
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
  // 0e5e09be56b9: a faulty sign that flickers a lot, over a reflection
  { flicker: 1, reflection: true },
  // e4155e7448ce: the glow toggling full and dim while the sign drifts slowly sideways
  { pulse: true, drift: true, flicker: 1 },
  // 1422179f32de: a hot spot sweeping along outline capitals that brighten in
  { sweep: true, face: 'outline', caps: true, enter: 'dim' },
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
/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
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

const say = (s: { words: { text: string }[] }) => `"${s.words.map(w => w.text).join(' ')}"`;
/** The most times in any one second (a window from each time). */
const perSecond = (times: number[]) => Math.max(0, ...times.map(t => times.filter(u => u >= t - 1e-9 && u < t + 1 - 1e-9).length));

/**
 * Everything the craft notes ask of a run of signs, read frame by frame: each sign first drawn within 0.2 s of its
 * first word, each word lit by 0.2 s after it is sung (and never more than 0.4 s before), whole for 0.25 s, words
 * never joined across 0.5 s, never all dark between its first lit frame and its exit, fully dark starts at most 2 in any
 * second, a handover dark for 3 frames at most, neighbours' sizes within 25 %, and the buzz: every sign whole for 0.5 s
 * or more buzzes after its first 0.25 s whole, for 1 or 2 frames, at most 3 times a second.
 */
const checkRun = (p: StylePlan, end: number, what: string) => {
  const d = drawn(p, 0, end);
  const lates: number[] = [];
  for (const s of p.signs) {
    const got = d.get(s.id);
    assert.ok(got, `${what}: ${say(s)} is never drawn`);
    const lateness = got.first - s.words[0].start;
    assert.ok(Math.abs(lateness) <= LIGHT_BY + 1e-6, `${what}: ${say(s)} sung at ${s.words[0].start.toFixed(2)} s is first drawn at ${got.first.toFixed(2)} s`);
    lates.push(lateness);
    assert.ok(got.whole >= WHOLE - FRAME - 1e-6, `${what}: ${say(s)} is whole for ${got.whole.toFixed(3)} s`);
    s.words.forEach((w, k) => {
      const l = s.lighting[k];
      assert.ok(l.from + l.frames * FRAME <= w.start + LIGHT_BY + 1e-6, `${what}: "${w.text}" sung at ${w.start.toFixed(2)} s is lit at ${(l.from + l.frames * FRAME).toFixed(2)} s`);
      assert.ok(l.from >= w.start - 0.4 - 1e-6, `${what}: "${w.text}" lights 0.4 s before it is sung`);
      // lines are joined only when their words are less than 0.5 s apart (a line's own words each light when sung)
      if (k && w.lineId !== s.words[k - 1].lineId) assert.ok(w.start - s.words[k - 1].start < NEVER_JOIN, `${what}: lines 0.5 s apart share the sign ${say(s)}`);
    });
    for (const t of frames(got.first, s.exitFrom)) assert.ok(!darkAt(p, t), `${what}: ${say(s)} goes all dark at ${t.toFixed(3)} s before its exit`);
    if (p.o.flicker > 0 && s.exitFrom - s.litBy >= BUZZ_FROM - 1e-9)
      assert.ok(s.buzzes.some(b => b.t >= s.litBy + BUZZ_CALM - 1e-9), `${what}: ${say(s)} is whole for ${(s.exitFrom - s.litBy).toFixed(2)} s and never buzzes`);
    for (const b of s.buzzes) {
      assert.ok(b.frames >= 1 && b.frames <= BUZZ_FRAMES && b.t >= s.litBy + BUZZ_CALM - 1e-9 && b.t + b.frames * FRAME <= s.exitFrom + 1e-9, `${what}: a buzz of ${say(s)} out of place`);
      assert.ok(b.level >= 0.5 - 1e-9 || (b.word < 0 && s.letters.length > 1), `${what}: a buzz takes more than a letter dark`);
    }
    assert.ok(perSecond(s.buzzes.map(b => b.t)) <= MAX_A_SECOND, `${what}: ${say(s)} buzzes more than 3 times a second`);
  }
  // fully dark starts, and the handovers
  const starts: number[] = [];
  let was = true;
  let seen = false;
  for (const t of frames(0, end)) {
    const dark = darkAt(p, t);
    if (dark && !was && seen) starts.push(t);
    if (!dark) seen = true;
    was = dark;
  }
  assert.ok(perSecond(starts) <= MAX_DARK_A_SECOND, `${what}: ${perSecond(starts)} fully dark starts in a second (${starts.filter(t => perSecond([t]) && starts.filter(u => u >= t && u < t + 1).length > MAX_DARK_A_SECOND).map(t => t.toFixed(2)).join(', ')})`);
  p.signs.forEach((s, k) => {
    const next = p.signs[k + 1];
    if (!next || next.from - s.to > 1e-6) return;
    let run = 0;
    let most = 0;
    for (const t of frames(s.to - 6 * FRAME, s.to + 6 * FRAME)) {
      run = t >= d.get(s.id)!.first && darkAt(p, t) ? run + 1 : 0;
      most = Math.max(most, run);
    }
    assert.ok(most <= 3, `${what}: ${say(s)} → ${say(next)} dark for ${most} frames`);
    const free = (x: typeof s) => x.words.length === 1 && [...x.words[0].text].length <= 6;
    if (!free(s) && !free(next) && next.from - s.to < 2) assert.ok(Math.max(s.size / next.size, next.size / s.size) <= SIZE_STEP + 1e-6, `${what}: ${say(s)} → ${say(next)} sizes ${s.size.toFixed(0)} → ${next.size.toFixed(0)}`);
  });
  return lates;
};

for (const [name, lines] of Object.entries(FAST))
  test(`neon-sign: ${name}: every word lit on time, every sign whole for 0.25 s, no blackouts, the buzz on every sign that holds`, () => {
    for (const look of LOOKS) {
      const p = planOf(lines, look);
      const lates = checkRun(p, Math.max(...lines.map(l => l.end)) + 3, JSON.stringify(look));
      assert.ok(lates.at(-1)! <= lates[Math.min(2, lates.length - 1)] + FRAME + 1e-6, `${JSON.stringify(look)}: the last sign of the run is later than the third`);
    }
  });

test('neon-sign: a sign is a lyric line, one or two rows; a long line splits in two, at a comma near the middle', () => {
  const words = 'we light the city up tonight, and every wire sings our name across the dark'.split(' ');
  const p = planOf([sung('a', words.map((_, i) => 1 + i * 0.3), words, 0.3)]);
  assert.equal(p.signs.length, 2);
  assert.equal(p.signs[0].words.at(-1)!.text, 'tonight,');
  for (const s of p.signs) assert.ok(s.rows.length <= 2);
  const one = planOf([sung('b', [1, 1.3, 1.6], ['neon', 'in', 'rain'], 1)]);
  assert.equal(one.signs.length, 1);
  assert.ok(one.signs[0].rows.length <= 2);
  assert.equal(planOf([sung('c', [1, 1.3], ['neon', 'rain'], 1)], {}, manifestOf(10), { x: 0, y: 0, width: 1920, height: 400 }).signs[0].rows.length, 1);
});

test('neon-sign: the buzz: a letter or a word dips for 1 or 2 frames after the first 0.25 s whole; with flicker 0 a sign is steady', () => {
  const lines = Array.from({ length: 12 }, (_, i) => sung(`s${i}`, [1 + i * 2.5, 1.4 + i * 2.5], ['glowing', 'tubes'], 1.6));
  for (const look of [{}, { flicker: 1 }, { flicker: 1, enter: 'dim', exit: 'dim' }, { flicker: 0.05 }]) {
    const p = planOf(lines, look);
    for (const s of p.signs) {
      assert.ok(s.buzzes.length >= 1, `${JSON.stringify(look)}: ${say(s)} never buzzes`);
      // no letter below full for more than 2 frames in a row while the sign holds
      s.letters.forEach((_, li) => {
        let dim = 0;
        for (const t of frames(s.litBy + FRAME, s.exitFrom - FRAME)) {
          dim = levelAt(p, s, li, t) < 0.9 ? dim + 1 : 0;
          assert.ok(dim <= BUZZ_FRAMES, `letter ${li} of ${say(s)} dim for ${dim} frames at ${t.toFixed(2)} s`);
        }
      });
    }
  }
  const steady = planOf(lines, { flicker: 0 });
  for (const s of steady.signs) {
    assert.deepEqual(s.buzzes, []);
    for (const t of frames(s.litBy + FRAME, s.exitFrom - FRAME)) assert.ok(wholeAt(steady, s, t));
  }
});

test('neon-sign: a pulse dims the whole sign to no less than 0.4, at most 3 changes a second; a drift stays in the region; a sweep runs through the hold', () => {
  const lines = [sung('a', [1, 1.5], ['slow', 'glow'], 3)];
  const p = planOf(lines, { pulse: true, drift: true, flicker: 0 });
  const s = p.signs[0];
  const changes: number[] = [];
  let last = 1;
  for (const t of frames(s.litBy, s.exitFrom)) {
    const v = levelAt(p, s, 0, t);
    assert.ok(v >= 0.4, `the pulse dims to ${v}`);
    if (v !== last) changes.push(t);
    last = v;
  }
  assert.ok(changes.length >= 2, 'no pulse');
  assert.ok(perSecond(changes) <= MAX_A_SECOND, `${perSecond(changes)} pulse changes in a second`);
  assert.ok(Math.abs(s.drift) > 0);
  // it starts from the sign's place and moves at most 0.3 of the size a second on average (the ease peaks at 1.5 times that)
  assert.equal(driftAt(s, s.from), 0);
  assert.equal(driftAt(s, s.litBy), 0);
  assert.ok(Math.abs(s.drift) <= 0.3 * s.size * (s.exitFrom - s.litBy) + 1e-6);
  for (const look of LOOKS.filter(l => (l as { drift?: boolean }).drift))
    for (const lines2 of [...Object.values(FAST), ...(demo ? [demo.lyrics] : [])]) {
      const d = planOf(lines2, look, demo && lines2 === demo.lyrics ? demo : manifestOf(200));
      for (const x of d.signs)
        for (const t of frames(x.from, x.to - FRAME)) {
          const speed = Math.abs(driftAt(x, t + FRAME) - driftAt(x, t)) * FPS;
          assert.ok(speed <= 0.45 * x.size + 1e-6, `${say(x)} drifts ${speed.toFixed(0)} px/s at size ${x.size.toFixed(0)}`);
        }
    }
  const xs = frames(s.litBy, s.exitFrom).map(t => boxesAt(p, t)[0].x);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.5 * s.drift, 'the sign does not drift');
  for (const t of frames(s.from, s.to)) for (const b of boxesAt(p, t)) assert.ok(b.x >= REGION.x && b.x + b.w <= REGION.x + REGION.width);
  // one pass through a hold of 1 s or more, none on a shorter one
  const q = planOf(lines, { sweep: true });
  const sw = q.signs[0];
  const along = frames(sw.litBy, sw.exitFrom).map(t => sweepAt(q, sw, t));
  assert.ok(sw.exitFrom - sw.litBy >= 1);
  assert.ok(along.every((k, i) => k !== null && k >= 0 && k < 1 && (i === 0 || k >= along[i - 1]!)), 'the sweep runs more than once');
  const brief = planOf([sung('b', [1], ['flash'], 0.2), sung('c', [1.9], ['next'], 1)], { sweep: true });
  assert.ok(brief.signs[0].exitFrom - brief.signs[0].litBy < 1);
  for (const t of frames(brief.signs[0].from, brief.signs[0].to)) assert.equal(sweepAt(brief, brief.signs[0], t), null);
  assert.equal(sweepAt(q, sw, sw.from), null);
  assert.equal(sweepAt(planOf(lines), planOf(lines).signs[0], 2), null);
});

test('neon-sign: a word lights whole as it is sung, with a dip or two as it catches, never dark; the words light in the order they are sung', () => {
  const lines = [sung('a', [1, 1.6, 2.2], ['neon', 'lights', 'tonight'], 1.5)];
  const p = planOf(lines);
  const s = p.signs[0];
  s.lighting.forEach((l, w) => {
    const own = s.letters.map((L, i) => (L.word === w ? i : -1)).filter(i => i >= 0);
    const seq = frames(l.from, l.from + l.frames * FRAME).map(t => own.map(i => levelAt(p, s, i, t)));
    assert.ok(seq.length >= 5, `${seq.length} frames`);
    // every letter of the word the same at every frame: the word is whole or dipped, never some letters of it
    for (const row of seq) assert.ok(row.every(v => v === row[0]), 'a word lights some of its letters');
    const levels = seq.map(row => row[0]);
    assert.equal(levels[0], 1, 'lit on its first frame');
    assert.equal(levels.at(-1), 1, 'lit on its last');
    assert.ok(levels.every(v => v === 1 || v === CATCH_LEVEL) && CATCH_LEVEL > 0.2, 'a dip is dim, never dark');
    // two or three flickers: runs of dipped frames
    const dips = levels.filter((v, i) => v < 1 && levels[i - 1] === 1).length;
    assert.ok(dips >= 1 && dips <= 3, `${dips} dips`);
    // and nothing of it is lit before its turn
    for (const i of own) assert.equal(levelAt(p, s, i, l.from - FRAME), 0);
  });
  for (let w = 1; w < s.lighting.length; w++) assert.ok(s.lighting[w].from > s.lighting[w - 1].from, 'the words light in reading order');
  // the dips by the entrance's length: none under 3 frames, one in the middle under 5, two from 5 on; never the first or last frame
  const dipsOf = (n: number) => Array.from({ length: n }, (_, f) => (catchDip(f, n) ? 'x' : '.')).join('');
  assert.deepEqual([1, 2, 3, 4, 5, 10].map(dipsOf), ['.', '..', '.x.', '.xx.', '.x.x.', '..xx..xx..']);
});

test('neon-sign: blink lights a word\'s letters in a seeded order; trace lights them left to right; dim brightens them together', () => {
  const lines = [sung('a', [1], ['neonlights'], 1.5)];
  const at = (look: Record<string, unknown>) => {
    const p = planOf(lines, look);
    const s = p.signs[0];
    const l = s.lighting[0];
    return { p, s, seq: frames(l.from, l.from + l.frames * FRAME).map(t => s.letters.map((_, i) => levelAt(p, s, i, t))) };
  };
  const blink = at({ enter: 'blink' });
  assert.ok(blink.seq.length >= 3);
  assert.ok(blink.seq[0].some(v => v > 0) && blink.seq[0].some(v => v === 0));
  const trace = at({ enter: 'trace' });
  for (const row of trace.seq) {
    const first = row.findIndex(v => v === 0);
    if (first >= 0) assert.ok(row.slice(first).every(v => v === 0), 'a trace lights a letter past a dark one');
  }
  assert.notDeepEqual(blink.seq, trace.seq);
  const dim = at({ enter: 'dim' });
  for (const row of dim.seq) assert.ok(row.every(v => v === row[0]), 'dim lights the letters together');
  assert.deepEqual(at({ enter: 'blink' }).seq, blink.seq);
  assert.notDeepEqual(at({ enter: 'blink', seed: 'other' }).seq, blink.seq);
  // the default is none of these: the word whole
  for (const row of at({}).seq) assert.ok(row.every(v => v === row[0] && v > 0));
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
  // the whole word by default; or its end: the last third of its letters
  assert.equal(s.letters.filter(l => l.accent).length, 7);
  assert.equal(planOf(lines, { accent: { on: 'none' } }).signs.flatMap(x => x.letters).filter(l => l.accent).length, 0);
  assert.equal(planOf(lines, { accent: { part: 'end' } }).signs.flatMap(x => x.letters).filter(l => l.accent).length, 3);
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

test('neon-sign: every row of a sign is centred on the region\'s middle', () => {
  const words = 'we run before the thunder calls'.split(' ');
  for (const region of [REGION, { x: 0, y: 0, width: 480, height: 270 }]) {
    const p = planOf([sung('a', words.map((_, i) => 1 + i * 0.4), words, 0.5)], {}, manifestOf(10), region);
    for (const s of p.signs) for (const row of s.rows) assert.ok(Math.abs(row.x + row.w / 2 - (region.x + region.width / 2)) < 0.5, `"${row.text}" is off centre`);
  }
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


test('neon-sign: on the demo song every word is lit on time, every sign whole for 0.25 s, no blackouts, the buzz on every sign that holds', { skip: !demo }, () => {
  for (const look of LOOKS) checkRun(planOf(demo!.lyrics, look, demo!), demo!.audio.duration, JSON.stringify(look));
});

test('neon-sign: in a score, a part\'s sign is gone before another part\'s next line can start, and never before its last word is whole for 0.25 s', { skip: !demo }, () => {
  // the options that change the exit's length, at their extremes
  for (const base of [{}, { exit: 'dim' }, { flicker: 0 }, { flicker: 1 }, { hold: 0 }, { hold: 1.8 }, { exit: 'dim', hold: 1.8, flicker: 1 }]) {
    const scores = [
      { default: ['neon-sign', base], chorus: ['neon-sign', { ...base, enter: 'trace' }] },
      { default: ['neon-sign', base], verse: ['neon-sign', { ...base, face: 'outline' }], chant: ['neon-sign', { ...base, caps: true, enter: 'dim' }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['neon-sign']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => planOf(part.lines, part.options, demo!));
      const what = `${JSON.stringify(score)}`;
      plans.forEach((p, i) => {
        for (const s of p.signs) {
          // its own last word lit for 0.25 s before it goes
          const last = s.lighting.reduce((a, l) => Math.max(a, l.from + l.frames * FRAME), 0);
          assert.ok(s.exitFrom - last >= WHOLE - 1e-6 || s.to - last >= WHOLE + FRAME - 1e-6, `${what}: ${say(s)} is gone ${(s.to - last).toFixed(3)} s after its last word is lit`);
          // gone PART_MARGIN and a frame before another part's next line starts
          const next = Math.min(...parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start)).filter(t => t > Math.max(...s.words.map(w => w.lineStart)) + 1e-6));
          if (Number.isFinite(next) && next - PART_MARGIN - FRAME > last + WHOLE + FRAME)
            assert.ok(s.to <= next - PART_MARGIN - FRAME + 1e-6, `${what}: ${say(s)} stays to ${s.to.toFixed(3)} s, another part's line starts at ${next.toFixed(3)} s`);
        }
      });
      // no two parts lit at once
      let both = 0;
      for (const t of frames(0, demo!.audio.duration)) {
        const lit = plans.filter(p => boxesAt(p, t).length).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts lit at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

/** Each sign's run of frames drawn whole, ending at its exit, read on the frame grid: [first frame, end) in seconds. */
const wholeRuns = (p: StylePlan) =>
  new Map(
    p.signs.map(s => {
      let end = Math.ceil(s.exitFrom * FPS - 1e-6);
      while (end > Math.floor(s.from * FPS) && !wholeAt(p, s, (end - 1) / FPS)) end--;
      let start = end;
      while (start - 1 >= Math.floor(s.from * FPS) && wholeAt(p, s, (start - 1) / FPS)) start--;
      return [s.id, { start: start / FPS, end: end / FPS }];
    }),
  );
const SONGS = (): [string, LyricLine[], Manifest][] => [
  ...Object.entries(FAST).map(([name, lines]): [string, LyricLine[], Manifest] => [name, lines, manifestOf(200)]),
  ...(demo ? [['the demo song', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
];

test('neon-sign: every sign drawn whole for 0.5 s or more dips (a letter or a word) inside its whole run, never in its first 0.25 s', () => {
  for (const look of LOOKS.filter(l => !(l as { pulse?: boolean }).pulse))
    for (const [name, lines, manifest] of SONGS()) {
      // the run read with the buzz off (the timing is the same), the dips read with it on
      const calm = planOf(lines, { ...look, flicker: 0 }, manifest);
      const p = planOf(lines, look, manifest);
      const runs = wholeRuns(calm);
      let holding = 0;
      for (const s of p.signs) {
        const run = runs.get(s.id)!;
        const dips = frames(run.start, run.end).filter(t => s.letters.some((_, i) => levelAt(p, s, i, t) < 0.9));
        assert.ok(dips.every(t => t >= run.start + WHOLE - 1e-6), `${name} ${JSON.stringify(look)}: ${say(s)} dips at ${dips[0]?.toFixed(3)} s in its first 0.25 s whole (from ${run.start.toFixed(3)} s)`);
        if (Math.round((run.end - run.start) * FPS) < Math.round(BUZZ_FROM * FPS)) continue;
        holding++;
        assert.ok(dips.length, `${name} ${JSON.stringify(look)}: ${say(s)} is drawn whole ${run.start.toFixed(3)}-${run.end.toFixed(3)} s and never dips`);
      }
      if (name === 'the demo song') assert.ok(holding >= 24, `${holding} signs whole for 0.5 s`);
    }
});

test('neon-sign: a sign is whole for its reading time (0.3 s and 0.12 s a word) wherever the song leaves the room', () => {
  for (const look of LOOKS.filter(l => !(l as { pulse?: boolean }).pulse))
    for (const [name, lines, manifest] of SONGS()) {
      const p = planOf(lines, { ...look, flicker: 0 }, manifest);
      const runs = wholeRuns(p);
      p.signs.forEach((s, k) => {
        const run = runs.get(s.id)!;
        const reading = 0.3 + 0.12 * s.words.length;
        const next = p.signs[k + 1]?.from ?? manifest.audio.duration;
        const room = Math.min(next, Math.max(...s.words.map(w => w.lineEnd)) + 1.8) - run.start;
        if (room < reading + EXIT_TIME + 2 * FRAME) return;
        assert.ok(run.end - run.start >= reading - FRAME - 1e-6, `${name} ${JSON.stringify(look)}: ${say(s)} whole ${(run.end - run.start).toFixed(3)} s, reading time ${reading.toFixed(2)} s, room ${room.toFixed(2)} s`);
      });
    }
});
