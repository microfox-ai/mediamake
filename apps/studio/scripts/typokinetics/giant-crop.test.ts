// giant-crop's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/giant-crop/options.ts';
import {
  BEAT_AFTER,
  boxesAt,
  CHANGES_A_SECOND,
  copiesAt,
  EARLY_JOIN,
  echoesOf,
  FLOOR_SIZE,
  giantAt,
  giantBox,
  groupWords,
  LATE,
  NEVER_JOIN,
  PART_MARGIN,
  plan,
  safeMeasure,
  sliceOf,
  WHOLE,
  type StylePlan,
} from '../../src/typokinetics/giant-crop/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region, TextBox } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default, a key word of each phrase pushed through as
// a giant red word over its small copy, is 194fcc32045d's ticker of giant letters at the song's pace): one a row of
// the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 194fcc32045d: giant letters, one at a time, pushing each other across (on units slow enough to spell)
  { unit: 'letter' },
  // e4d7a39760fb: pale giant words cut in and out at a corner, blinking to empty between them
  { handover: 'flash', strobe: true, giant: { place: 'corner', colour: '#f2f2f2' } },
  // 961303cb7d63: white giant letters scrolling with echo slices
  { unit: 'letter', echo: true, giant: { colour: '#f6f6f0' } },
  // dd36c3027072, 8f78ae587f1d: giant words turned 90 degrees, running up the region
  { rotation: true },
  // 5ea9ce52ea6e: cream giant glyphs drifting over the picture
  { giant: { colour: '#efe6d2', opacity: 0.9 }, drift: 0.12 },
  // d6fe60f83907: a giant letter held, flashed in, tiny words beside it
  { handover: 'flash', unit: 'letter', giant: { colour: '#ffffff' } },
  // f3fc887e871f: whole phrases huge and cropped, cut in one after another
  { unit: 'phrase', handover: 'flash', giant: { colour: '#ffffff' } },
];
// the look's own crop: a giant word's box is cut to its band, so every box stays inside the region
conform('giant-crop', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const FRAME = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration: number, beats: number[] = [], lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, sections: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, audio: { src: '', duration } }) as unknown as Manifest;
/** A line sung word by word at the given times. */
const sung = (id: string, times: number[], texts: string[], tail = 0.3): LyricLine =>
  ({ id, text: texts.join(' '), start: times[0], end: times[times.length - 1] + tail, words: texts.map((text, i) => ({ text, start: times[i], end: (times[i + 1] ?? times[i] + tail) - 0.02 })) }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i * FRAME);
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const say = (o: unknown) => JSON.stringify(o);

const VOCAB = ['cape', 'on', 'running', 'through', 'the', 'night', 'light', 'it', 'up', 'we', 'are', 'golden', 'never', 'stop'];
/** Lines of `n` words, each word `step` s after the last, the next line `gap` s after a line's last word. */
const verse = (lines: number, n: number, step: number, gap: number, from = 1): LyricLine[] => {
  const out: LyricLine[] = [];
  let t = from;
  for (let l = 0; l < lines; l++) {
    const times = Array.from({ length: n }, (_, i) => t + i * step);
    out.push(sung(`v${l}`, times, times.map((_, i) => VOCAB[(l * n + i) % VOCAB.length]), Math.min(step, 0.3)));
    t = times[times.length - 1] + gap;
  }
  return out;
};
/** Words 0.2 to 0.4 s apart, in lines of 3 to 6, the demo's verse pace. */
const fastVerse = (): LyricLine[] => {
  const out: LyricLine[] = [];
  let t = 1;
  let seed = 7;
  const next = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let l = 0; l < 14; l++) {
    const n = 3 + Math.floor(next() * 4);
    const times: number[] = [];
    for (let i = 0; i < n; i++) times.push((t += i ? 0.2 + 0.2 * next() : 0));
    out.push(sung(`f${l}`, times, times.map((_, i) => VOCAB[(l + i) % VOCAB.length]), 0.25));
    t += 0.25 + 0.3 * next();
  }
  return out;
};
const FAST: Record<string, LyricLine[]> = {
  'a fast verse': fastVerse(),
  'back to back at 0.12 s a word': verse(6, 6, 0.12, 0.03 + 0.12),
  'a chant of two-word lines 0.5 s apart': verse(20, 2, 0.25, 0.25),
  'a chant 0.25 s a line': verse(20, 1, 0.25, 0.25),
  'a chant 0.3 s a line': verse(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': verse(20, 1, 0.2, 0.2),
  'one-word lines 0.3 s apart': verse(20, 1, 0.3, 0.3),
  'a 0.12 s line': verse(1, 20, 0.12, 1),
  'a word every 0.15 s': verse(1, 30, 0.15, 1),
};

/** Each unit as drawn: when its copy first shows, how long it is whole, its words' times. */
const unitsOf = (p: StylePlan) => p.copies.map(c => ({ c, whole: c.until - c.from }));

test('giant-crop: every unit shows within 0.2 s of its first word, is whole for 0.25 s, and joins words only within the bounds', () => {
  for (const look of LOOKS)
    for (const [name, lines] of Object.entries(FAST)) {
      const p = planOf(lines, look);
      const words = lines.flatMap(l => l.words.map(w => w.start));
      let cursor = 0;
      const units = unitsOf(p);
      units.forEach(({ c, whole }, k) => {
        assert.ok(c.from >= c.first - LATE - 1e-6 && c.from <= c.first + LATE + 1e-6, `${name} ${say(look)}: unit ${k} shows at ${c.from.toFixed(3)} s, its word at ${c.first.toFixed(3)} s`);
        const times = words.slice(cursor, cursor + c.words);
        cursor += c.words;
        for (let i = 1; i < times.length; i++) {
          assert.ok(times[i] - times[i - 1] < NEVER_JOIN - 1e-9, `${name}: unit ${k} joins words ${(times[i] - times[i - 1]).toFixed(2)} s apart`);
          assert.ok(times[i] - times[0] <= EARLY_JOIN + 1e-9, `${name}: unit ${k} draws a word ${(times[i] - times[0]).toFixed(2)} s early`);
        }
        if (k + 1 < units.length) assert.ok(whole >= WHOLE - 1e-6, `${name} ${say(look)}: unit ${k} (${c.rows.map(r => r.text).join(' / ')}) is whole only ${whole.toFixed(3)} s`);
      });
      assert.equal(cursor, words.length, `${name}: every word is in a unit`);
      // lateness never grows over a run: the last unit is no later than the third
      if (units.length >= 3) {
        const late = (k: number) => Math.max(0, units[k].c.from - units[k].c.first);
        assert.ok(late(units.length - 1) <= late(2) + 1e-6, `${name} ${say(look)}: the last unit is ${late(units.length - 1).toFixed(3)} s late, the third ${late(2).toFixed(3)} s`);
      }
    }
});

test("giant-crop: an ordinary verse keeps each line's own phrases: no unit crosses a line break", () => {
  const lines = verse(8, 4, 0.3, 0.55);
  const p = planOf(lines);
  const firsts = new Set(lines.map(l => l.start));
  let at = 0;
  const words = lines.flatMap(l => l.words.map(w => w.start));
  for (const c of p.copies) {
    const times = words.slice(at, at + c.words);
    at += c.words;
    for (const t of times.slice(1)) assert.ok(!firsts.has(t), `a unit runs over a line break: ${c.rows.map(r => r.text).join(' / ')}`);
  }
});

test('giant-crop: groupWords prefers even units (3 + 1 becomes 2 + 2) and takes a stranded tail', () => {
  // four words 0.15 s apart, the next line long after: two units of two, not three and one
  const even = groupWords([0, 0.15, 0.3, 0.45].map(t => ({ t, line: 0 })));
  assert.deepEqual(
    even.map(g => g.j - g.i + 1),
    [2, 2],
  );
  // a line whose last word is sung 0.1 s before the next line: it does not stand alone
  const tail = groupWords([
    { t: 0, line: 0 },
    { t: 0.3, line: 0 },
    { t: 0.45, line: 0 },
    { t: 0.55, line: 1 },
    { t: 1.2, line: 1 },
  ]);
  assert.ok(!tail.some(g => g.i === 2 && g.j === 2), JSON.stringify(tail));
});

test('giant-crop: at a push two giant words are on screen together for at most about 0.15 s, never tangled', () => {
  for (const look of LOOKS)
    for (const [name, lines] of Object.entries({ ...FAST, 'a slow verse': verse(6, 3, 0.45, 0.8) })) {
      const p = planOf(lines, look);
      let both = 0;
      for (const t of frames(0, lines.at(-1)!.end + 3)) {
        const drawn = giantAt(p, t)
          .map(g => giantBox(p, g.card, g.pos))
          .filter((b): b is TextBox => !!b);
        both = drawn.length > 1 ? both + 1 : 0;
        assert.ok(both * FRAME <= 0.15 + 1.5 * FRAME, `${name} ${say(look)}: two giant words for ${(both * FRAME).toFixed(3)} s at ${t.toFixed(3)} s`);
        for (let i = 0; i < drawn.length; i++)
          for (let j = i + 1; j < drawn.length; j++) {
            const [a, b] = [drawn[i], drawn[j]];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            assert.ok(ox <= 1 || oy <= 1, `${name} ${say(look)}: "${a.text}" and "${b.text}" overlap at ${t.toFixed(3)} s`);
          }
      }
    }
});

test('giant-crop: the giant layer never covers the small copy, and the copy keeps its size floor in any region', () => {
  const regions: Region[] = [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }, { x: 100, y: 90, width: 220, height: 900 }, { x: 0, y: 700, width: 1920, height: 300 }];
  for (const look of LOOKS)
    for (const region of regions) {
      const lines = [...verse(4, 3, 0.35, 0.6), sung('long', [12, 12.6, 13.2], ['Supercalifragilisticexpialidocious', 'and', 'more'])];
      const p = planOf(lines, look, manifestOf(30), region);
      const short = Math.min(region.width, region.height);
      for (const c of p.copies) assert.ok(c.size >= FLOOR_SIZE * short - 1e-6, `${say(look)} ${say(region)}: copy at ${c.size.toFixed(1)} px`);
      for (const t of frames(0, 16)) {
        const copies = copiesAt(p, t).flatMap(({ copy }) => copy.rows.map(r => ({ x: r.x, y: r.y, w: r.w, h: copy.size })));
        for (const g of giantAt(p, t)) {
          const b = giantBox(p, g.card, g.pos)!;
          assert.ok(b.x >= p.band.x - 0.5 && b.y >= p.band.y - 0.5 && b.x + b.w <= p.band.x + p.band.w + 0.5 && b.y + b.h <= p.band.y + p.band.h + 0.5);
          for (const c of copies) {
            const ox = Math.min(b.x + b.w, c.x + c.w) - Math.max(b.x, c.x);
            const oy = Math.min(b.y + b.h, c.y + c.h) - Math.max(b.y, c.y);
            assert.ok(ox <= 0 || oy <= 0, `${say(look)} ${say(region)}: the giant "${b.text}" covers the copy at ${t.toFixed(2)} s`);
          }
        }
        for (const c of copies) assert.ok(c.x >= region.x && c.x + c.w <= region.x + region.width + 0.5 && c.y >= region.y && c.y + c.h <= region.y + region.height + 0.5, `${say(region)}: copy outside`);
      }
    }
});

test('giant-crop: the giant layer scales with the region, far bigger than its band', () => {
  const lines = [sung('a', [1, 1.4], ['golden', 'night'])];
  const sizeIn = (region: Region, look: unknown = {}) => planOf(lines, look, manifestOf(10), region).cards[0];
  const big = sizeIn(REGION);
  const small = sizeIn({ x: 0, y: 0, width: 300, height: 200 });
  const pBig = planOf(lines, {}, manifestOf(10), REGION);
  assert.ok(big.size > small.size * 3);
  // its letters are taller than the band, and the word longer than the region is wide: the edges crop it
  assert.ok(big.size * 0.86 >= pBig.band.h, 'the giant letters are cropped top and bottom');
  assert.ok(big.len > REGION.width, 'the giant word is cropped at its ends');
  // turned: sized by the band's width, running up
  const turned = planOf(lines, { rotation: true }, manifestOf(10), REGION);
  const c = turned.cards[0];
  assert.ok(c.len > c.size && giantBox(turned, c, c.rest), 'a turned giant word runs up the band');
  assert.equal(c.base, turned.band.x + turned.band.w, 'its letters stand on the band\'s right edge and are cropped at its left');
  for (const c of turned.copies) for (const r of c.rows) assert.ok(r.w > c.size, 'the small copy stays upright');
});

test('giant-crop: a word in a script the font lacks is measured at least a size a letter, so it is never cut', () => {
  const m = safeMeasure(() => 1);
  assert.ok(m('心心', 100) >= 200);
  assert.ok(m('మనసు', 100) >= 100 * [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment('మనసు')].length);
  assert.equal(m('love', 100), 1);
  const p = planOf([sung('j', [1, 1.5], ['心', 'మనసు'])], {}, manifestOf(10), { x: 0, y: 0, width: 300, height: 200 });
  for (const c of p.copies) for (const r of c.rows) assert.ok(r.x + safeMeasure(STAND_IN_MEASURE)(r.text, c.size) <= 300 + 0.5, `"${r.text}" runs out of the region`);
});

test('giant-crop: each push lands on a beat when one is within reach of the word, and never later for it', () => {
  const lines = verse(6, 3, 0.4, 0.7);
  const plain = planOf(lines);
  const words = plain.copies.map(c => c.first);
  const beats = words.map((w, i) => w + (i % 2 ? 0.08 : -0.05));
  const onBeat = planOf(lines, {}, manifestOf(200, beats));
  onBeat.cards.forEach((c, k) => {
    assert.ok(Math.abs(c.arrive - beats[k]) < 1e-6, `card ${k} lands at ${c.arrive.toFixed(3)} s, the beat is at ${beats[k].toFixed(3)} s`);
    assert.ok(onBeat.copies[k].from <= words[k] + BEAT_AFTER + 1e-6);
  });
  // beats out of reach change nothing
  const far = planOf(lines, {}, manifestOf(200, words.map(w => w + 0.3)));
  assert.deepEqual(
    far.cards.map(c => c.arrive),
    plain.cards.map(c => c.arrive),
  );
});

test('giant-crop: the flash handover and its strobe change the giant layer at most 3 times a second, counted from what is drawn', () => {
  for (const look of [{ handover: 'flash' }, { handover: 'flash', strobe: true }, ...VARIANTS.filter(v => v.handover === 'flash')])
    for (const [name, lines] of Object.entries(FAST)) {
      const p = planOf(lines, look);
      const changes: number[] = [];
      let prev = new Map<string, number>();
      for (const t of frames(0, lines.at(-1)!.end + 3)) {
        const now = new Map(giantAt(p, t).map(g => [g.card.id, g.speed]));
        // a card that appears at rest cut in; one that vanishes while resting was cut out
        const cutIn = [...now].some(([id, speed]) => !prev.has(id) && Math.abs(speed) < 400);
        const cutOut = [...prev].some(([id, speed]) => !now.has(id) && Math.abs(speed) < 400);
        if (cutIn || cutOut) changes.push(t);
        prev = now;
      }
      for (const c of changes) {
        const within = changes.filter(x => x >= c && x < c + 1 - 1e-9).length;
        assert.ok(within <= CHANGES_A_SECOND, `${name} ${say(look)}: ${within} cuts in the second from ${c.toFixed(2)} s`);
      }
    }
});

test('giant-crop: letter unit spells a slow word a letter at a time, and shows the word on a fast verse', () => {
  // slow enough for a letter every 0.5 s (letters keep the 3-changes-a-second cap, so a letter needs over 1/3 s)
  const slow = planOf([sung('s', [1, 4], ['golden', 'night'], 2)], { unit: 'letter' });
  assert.ok(slow.cards.filter(c => c.unit === 0).length >= 2, 'a slow unit is spelled');
  for (const c of slow.cards) assert.ok([...c.text].length === 1, `"${c.text}" is a letter`);
  const fast = planOf(FAST['a fast verse'], { unit: 'letter' });
  assert.ok(fast.cards.some(c => [...c.text].length > 1), 'a fast unit shows its word');
  // the phrase unit shows the whole phrase giant
  const phrase = planOf([sung('p', [1, 1.1, 1.2], ['light', 'it', 'up'], 1)], { unit: 'phrase' });
  assert.equal(phrase.cards[0].text, 'LIGHT IT UP');
});

test('giant-crop: a marked word is the giant one, else the longest', () => {
  const marked = { ...sung('h', [1, 1.1, 1.2], ['running', 'the', 'night'], 1), metadata: { htmlText: 'running the <b>night</b>' } } as LyricLine;
  assert.equal(planOf([marked]).cards[0].text, 'NIGHT');
  assert.equal(planOf([sung('l', [1, 1.1, 1.2], ['we', 'run', 'golden'], 1)]).cards[0].text, 'GOLDEN');
});

test('giant-crop: on a slow line with long gaps the giant word drifts on, nothing sits frozen and nothing leaves early', () => {
  const lines = [sung('a', [1, 2.2], ['never', 'stop'], 0.6), sung('b', [4.4, 5.6], ['golden', 'night'], 0.6)];
  for (const look of LOOKS) {
    const p = planOf(lines, look);
    const g1 = giantAt(p, 2.6);
    const g2 = giantAt(p, 3.4);
    assert.ok(g1.length && g2.length, `${say(look)}: the giant word is gone in the gap`);
    if (look.drift !== 0) assert.notEqual(g1[0].pos.toFixed(1), g2[0].pos.toFixed(1), `${say(look)}: the giant word sits frozen`);
    for (const l of lines) for (const t of frames(l.start + 0.21, l.end)) assert.ok(copiesAt(p, t).length, `${say(look)}: "${l.text}" is gone at ${t.toFixed(2)} s`);
  }
});

test('giant-crop: echo slices trail behind the giant word and have no box', () => {
  const lines = verse(3, 3, 0.4, 0.6);
  const plain = planOf(lines, { unit: 'letter' });
  const echo = planOf(lines, { unit: 'letter', echo: true });
  for (const t of frames(0, 6)) assert.equal(boxesAt(echo, t).length, boxesAt(plain, t).length);
  const g = giantAt(echo, 2)[0];
  const e = echoesOf(echo, g.card, g.pos, g.speed);
  assert.equal(e.length, 3);
  // travelling left, the echoes trail to the right
  for (const x of e) assert.ok(x.pos > g.pos);
  assert.deepEqual(echoesOf(plain, g.card, g.pos, g.speed), []);
});

test('giant-crop: every variant draws a look of its own', () => {
  const lines = verse(4, 3, 0.5, 0.8);
  const shape = (look: unknown) => {
    const p = planOf(lines, look);
    return JSON.stringify({ cards: p.cards.map(c => [c.text, c.base.toFixed(0), c.size.toFixed(0), c.p0.toFixed(0), c.cutOut]), turned: p.turned, o: p.o });
  };
  const seen = new Set<string>();
  for (const look of LOOKS) {
    const s = shape(look);
    assert.ok(!seen.has(s), `${say(look)} draws the same as another look`);
    seen.add(s);
  }
});

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('giant-crop: on the demo song every unit shows on time and is whole for 0.25 s', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    unitsOf(p).forEach(({ c, whole }, k, all) => {
      assert.ok(Math.abs(c.from - c.first) <= LATE + 1e-6, `${say(look)}: unit ${k} at ${c.from.toFixed(2)} s, sung ${c.first.toFixed(2)} s`);
      if (k + 1 < all.length) assert.ok(whole >= WHOLE - 1e-6, `${say(look)}: unit ${k} at ${c.from.toFixed(2)} s whole ${whole.toFixed(3)} s`);
    });
  }
});

test("giant-crop: in a score, a part's unit is gone before another part's next line can start, and never before its last word is whole for 0.25 s", { skip: !demo }, () => {
  for (const base of [{}, { handover: 'flash' }, { hold: 0 }, { hold: 1.2 }, { unit: 'letter', echo: true }]) {
    const scores = [
      { default: ['giant-crop', base], chorus: ['giant-crop', { ...base, rotation: true }] },
      { default: ['giant-crop', base], verse: ['giant-crop', { ...base, direction: 'right' }], chant: ['giant-crop', { ...base, unit: 'phrase' }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['giant-crop']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => planOf(part.lines, part.options, demo!));
      const what = say(score);
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start));
        for (const c of p.copies) {
          const gone = Math.max(c.out, c.until, ...p.cards.filter(k => p.copies[k.unit] === c).map(k => k.out));
          assert.ok(gone - c.from >= WHOLE - 1e-6, `${what}: a unit at ${c.from.toFixed(2)} s is gone after ${(gone - c.from).toFixed(3)} s`);
          const next = Math.min(...others.filter(t => t > c.first + 1e-6));
          const ownNext = p.copies.find(d => d.from > c.from);
          if (Number.isFinite(next) && (!ownNext || ownNext.first > next + 1e-6) && next - PART_MARGIN - FRAME > c.from + WHOLE && next - PART_MARGIN - FRAME > c.last)
            assert.ok(gone <= next - PART_MARGIN - FRAME + 1e-6, `${what}: a unit at ${c.from.toFixed(2)} s stays to ${gone.toFixed(3)} s, another part's line starts at ${next.toFixed(3)} s`);
        }
      });
      // no two parts drawn at once for more than 2 frames
      let both = 0;
      for (const t of frames(0, demo!.audio.duration)) {
        const lit = plans.filter(p => boxesAt(p, t).length).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

/**
 * The moments the giant layer changes, read from what is drawn: a card that was not drawn the frame before (pushed in,
 * cut in, the next letter), and the frame the layer empties (an exit, a blink).
 */
const giantChanges = (p: StylePlan, to: number): number[] => {
  const out: number[] = [];
  let prev = new Set<string>();
  for (const t of frames(0, to)) {
    const now = new Set(giantAt(p, t).map(g => g.card.id));
    if ([...now].some(id => !prev.has(id)) || (prev.size && !now.size)) out.push(t);
    prev = now;
  }
  return out;
};
const mostInASecond = (changes: number[]) => Math.max(0, ...changes.map(c => changes.filter(x => x >= c && x < c + 1 - 1e-9).length));

test('giant-crop: the giant layer changes at most 3 times in any second (push, cut, letter, blink or exit), counted from what is drawn', () => {
  const inputs: [string, LyricLine[], Manifest][] = [
    ['a chant 0.25 s a line', FAST['a chant 0.25 s a line'], manifestOf(200)],
    ['a word every 0.15 s', FAST['a word every 0.15 s'], manifestOf(200)],
    ...Object.entries(FAST).map(([name, lines]): [string, LyricLine[], Manifest] => [name, lines, manifestOf(200)]),
    ...(demo ? [['the demo', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
  ];
  for (const look of [...LOOKS, { handover: 'flash', strobe: true }, { unit: 'letter', handover: 'flash', strobe: true }])
    for (const [name, lines, manifest] of inputs) {
      const p = planOf(lines, look, manifest);
      const most = mostInASecond(giantChanges(p, Math.max(...lines.map(l => l.end)) + 3));
      assert.ok(most <= CHANGES_A_SECOND, `${name} ${say(look)}: the giant layer changes ${most} times in a second`);
    }
});

test('giant-crop: on a chant faster than 3 a second, a giant word is held across units, still a word of them, and drifts on', () => {
  const lines = FAST['a chant 0.25 s a line'];
  const p = planOf(lines);
  assert.ok(p.cards.length < p.copies.length, 'every unit still has its own giant word');
  // each giant word is a word sung while it shows, and the caption still changes with every unit
  for (const c of p.cards) {
    const sungThen = p.copies.filter(k => k.from < c.until && k.until > c.from).flatMap(k => k.rows.map(r => r.text.toUpperCase()));
    assert.ok(sungThen.some(t => t.split(/\s+/).includes(c.text)), `"${c.text}" is not among ${JSON.stringify(sungThen)}`);
  }
  const held = p.cards.find(c => c.until - c.arrive > 0.4)!;
  const a = giantAt(p, held.arrive + 0.05).find(g => g.card === held)!;
  const b = giantAt(p, held.until - 0.05).find(g => g.card === held)!;
  assert.notEqual(a.pos.toFixed(1), b.pos.toFixed(1), 'a held giant word sits frozen');
});

test('giant-crop: with rotation the echo slices are strips across the band as drawn, trailing behind the turned word', () => {
  const lines = verse(3, 3, 0.45, 0.6);
  const p = planOf(lines, { rotation: true, echo: true });
  const strip = sliceOf(p, 0.4);
  // turned: a column strip, the band's whole height, narrower than the band; upright: a row strip
  assert.equal(strip.h, p.band.h);
  assert.ok(Math.abs(strip.w - 0.4 * p.band.w) < 1e-6 && strip.x > p.band.x);
  const upright = planOf(lines, { echo: true });
  const row = sliceOf(upright, 0.4);
  assert.equal(row.w, upright.band.w);
  assert.ok(Math.abs(row.h - 0.4 * upright.band.h) < 1e-6);
  // the echoes trail behind the turned word along its motion (down the band: behind is above), and what the strip
  // keeps of an echo is inside the band
  let seen = 0;
  for (const t of frames(0, 5)) {
    for (const g of giantAt(p, t)) {
      for (const e of echoesOf(p, g.card, g.pos, g.speed)) {
        assert.ok(e.pos < g.pos, `an echo at ${e.pos.toFixed(1)} is not behind the word at ${g.pos.toFixed(1)}`);
        const b = giantBox(p, g.card, e.pos);
        if (!b || e.keep === 1) continue;
        const s = sliceOf(p, e.keep);
        const x = Math.max(b.x, s.x);
        const r = Math.min(b.x + b.w, s.x + s.w);
        if (r > x) seen++;
        assert.ok(x >= p.band.x - 1e-6 && r <= p.band.x + p.band.w + 1e-6);
      }
    }
  }
  assert.ok(seen > 0, 'no echo slice is ever drawn');
});
