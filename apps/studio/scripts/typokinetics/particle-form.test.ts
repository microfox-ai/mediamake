// particle-form's tests: the conformance tests every style passes, then the style's own. The style's own measure what
// is drawn: each letter's strength, softness and place (letterPoseAt) and each particle's place (particlesAt), frame by
// frame.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/particle-form/options.ts';
import { behindWords, boxTargets, countOf, particlesAt, specksAt, targetsFromPoints, type Target } from '../../src/typokinetics/particle-form/particles.ts';
import {
  boxesAt,
  FLOOR_SIZE,
  isWhole,
  JUMP,
  LATE,
  letterWhole,
  liveAt,
  MAX_EARLY,
  MAX_WORDS,
  MAX_GAP,
  plan,
  WHOLE,
  wholeWordsAt,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/particle-form/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

/** The member → setting table: one look a member clip that differs from the default (the examples 877e62e51542 and ef8fa9256238). */
const VARIANTS: Record<string, unknown>[] = [
  // 877e62e51542: a serif word breaks into dense white specks and forms again
  { font: 'Playfair Display', weight: 700, particles: { count: 'heavy', colour: '#ffffff' }, direction: 'left' },
  // ef8fa9256238: shards pop up round the middle and fly together into a bold word
  { particles: { shape: 'shard' }, direction: 'in' },
  // 683074dd848e: a small wordmark gathers from dots scattered over the frame, letters unevenly
  { size: 0.07, particles: { count: 'light' }, direction: 'scatter' },
  // 7074bdb0c759: sparkling dust gathers into the letters, a soft glow
  { particles: { shape: 'spark' } },
  // 9a29c7d007d6: the word streams in from the right as a streak of sparks
  { particles: { shape: 'spark', count: 'heavy' }, direction: 'left', exit: 'break' },
  // cfe19254a54c: a dot cloud drifts in from the left and back out (dots sweep out, no handover)
  { direction: 'right', exit: 'break', specks: false },
  // f1ee5c7909b7: the word tears apart from the middle outward
  { particles: { shape: 'shard' }, direction: 'in', exit: 'break' },
  // cf4832e2243c: a moving point scatters the letters near it, which form again
  { sweep: true },
  // 97258fb9c235: small words under drifting sparks, the words fading
  { size: 0.07, particles: { shape: 'spark', count: 'light' }, exit: 'fade' },
  // 558ad9f7a5a8: the dots of one word move into the next (the default's handover); upward
  { direction: 'up' },
  // the catalogue's directions not named above
  { direction: 'down' },
];

conform('particle-form', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const FRAME = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const TALL: Region = { x: 700, y: 0, width: 360, height: 1080 };
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

/** A line with its words at the given starts, each sung for 90 % of the gap to the next (the last for `last`). */
const timedLine = (id: string, starts: number[], texts: string[], last = 0.3): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i % texts.length], start: s, end: i + 1 < starts.length ? s + 0.9 * (starts[i + 1] - s) : s + last }));
  return { id, text: words.map(w => w.text).join(' '), start: starts[0], end: words.at(-1)!.end, words } as LyricLine;
};

/** The demo's verse (its word starts): lines 0.5 to 2.3 s long. */
const VERSE: LyricLine[] = [
  timedLine('v1', [13.78, 14.0, 14.56], ['The', 'victor', 'decides!'], 1.4),
  timedLine('v2', [16.04, 16.4], ['Glasses', 'on,']),
  timedLine('v3', [16.56, 16.84], ['cape', 'on,']),
  timedLine('v4', [17.04, 17.34, 17.44, 17.52], ['cross', 'on', 'a', 'chain,'], 0.3),
  timedLine('v5', [18.04, 18.26, 18.54], ['Quincy', 'in', 'white'], 0.3),
  timedLine('v6', [18.84, 18.92, 19.04, 19.34, 19.42, 19.56], ['in', 'the', 'middle', 'of', 'the', 'rain,'], 0.26),
  timedLine('v7', [19.98, 20.3, 20.44, 20.54, 20.7], ['First', 'day', 'I', 'met', 'him,'], 0.16),
  timedLine('v8', [20.86, 21.02, 21.28, 21.42, 21.54], ['I', 'threw', 'down', 'the', 'bait,'], 0.22),
  timedLine('v9', [21.96, 22.04, 22.24, 22.44, 22.56], ['A', 'lure', 'for', 'the', 'hollows,'], 0.3),
  timedLine('v10', [22.86, 22.96, 23.26, 23.4], ['I', 'said', '"let\'s', 'compete",'], 0.58),
];

/** A fast verse: words 0.2 to 0.4 s apart, lines of 4 or 5 words, the next line 0.3 s after the last word. */
const FAST_VERSE: LyricLine[] = (() => {
  const gaps = [0.2, 0.3, 0.4, 0.25, 0.35, 0.22];
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 8; l++) {
    const count = l % 2 ? 4 : 5;
    const starts: number[] = [];
    for (let i = 0; i < count; i++) {
      starts.push(t);
      t += gaps[(l + i) % gaps.length];
    }
    out.push(timedLine(`f${l}`, starts, ['run', 'to', 'the', 'water', 'now'], 0.2));
    t = starts.at(-1)! + 0.3;
  }
  return out;
})();

/** Back to back: lines of 6 words 0.12 s apart, each next line 0.03 s after the last word. */
const BACK_TO_BACK: LyricLine[] = (() => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 20; l++) {
    const starts = Array.from({ length: 6 }, (_, i) => t + 0.12 * i);
    out.push(timedLine(`b${l}`, starts, ['we', 'go', 'on', 'and', 'on', 'again'], 0.1));
    t = starts.at(-1)! + 0.1 + 0.03;
  }
  return out;
})();

/** A run of 20 lines of `count` words, each `gap` s after the one before, the words spread over the line. */
const run = (gap: number, count: number, prefix: string): LyricLine[] =>
  Array.from({ length: 20 }, (_, l) => {
    const start = 1 + l * gap;
    const starts = Array.from({ length: count }, (_, i) => start + (i * gap * 0.8) / count);
    return timedLine(`${prefix}${l}`, starts, count === 1 ? ['hey'] : ['draw', 'it!'], (gap * 0.8) / count);
  });

const FAST_CASES: [string, LyricLine[]][] = [
  ['a fast verse (words 0.2 to 0.4 s apart)', FAST_VERSE],
  ['back-to-back lines at 0.12 s a word', BACK_TO_BACK],
  ['a chant of two-word lines 0.5 s apart', run(0.5, 2, 'c5-')],
  ['a chant of two-word lines 0.3 s apart', run(0.3, 2, 'c3-')],
  ['a chant of two-word lines 0.25 s apart', run(0.25, 2, 'c25-')],
  ['one-word lines 0.3 s apart', run(0.3, 1, 'w3-')],
  ['one-word lines 0.2 s apart', run(0.2, 1, 'w2-')],
];
/** Every look the tests measure: the default and each variant. */
const LOOKS: [string, unknown][] = [['the default', {}], ...VARIANTS.map((v, i): [string, unknown] => [`variant ${i + 1}`, v])];

const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = REGION, lyrics: LyricLine[] = []) => {
  const end = Math.max(...lines.map(l => l.end)) + 6;
  return plan({ lines, region, options: optionsOf(options), manifest: manifestOf(end, lyrics), fps: FPS, measure: STAND_IN_MEASURE });
};

/** Each unit's drawn frames (on the frame grid): its first frame, its whole frames in runs, and its last frame. */
const drawnOf = (p: StylePlan, u: Unit) => {
  const frames: number[] = [];
  for (let i = Math.floor(u.from * FPS) - 1; i <= Math.ceil(u.to * FPS) + 1; i++) {
    const t = i / FPS;
    if (t >= u.from && t < u.to) frames.push(t);
  }
  const whole = frames.filter(t => isWhole(u, t));
  // the longest run of whole frames: its first frame and its length
  let bestStart = NaN;
  let bestLen = 0;
  for (let i = 0; i < whole.length; ) {
    let j = i;
    while (j + 1 < whole.length && Math.abs(whole[j + 1] - whole[j] - FRAME) < 1e-6) j++;
    if (j - i + 1 > bestLen) ((bestLen = j - i + 1), (bestStart = whole[i]));
    i = j + 1;
  }
  return { first: frames[0], last: frames.at(-1), wholeFrom: bestStart, wholeFor: bestLen * FRAME, frames };
};

test('particle-form: every unit is first drawn within 0.2 s of its first word and whole by 0.2 s after it, on every fast case, every look', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, options);
      const lateness: number[] = [];
      for (const u of p.units) {
        const sung = u.words[0].start;
        const d = drawnOf(p, u);
        assert.ok(d.first >= sung - LATE - 1e-6, `${look}, ${name}: "${u.words.map(w => w.text).join(' ')}" is drawn at ${d.first.toFixed(3)} s, over 0.2 s before ${sung} s`);
        assert.ok(d.first <= sung + LATE + FRAME + 1e-6, `${look}, ${name}: "${u.id}" is first drawn at ${d.first.toFixed(3)} s, over 0.2 s after ${sung} s`);
        // each word is whole (every letter of it) by 0.2 s after it is sung, measured on the frames drawn
        u.words.forEach((w, m) => {
          const own = u.letters.filter(l => l.word === m);
          const at = d.frames.find(t => own.every(l => letterWhole(u, l, t)));
          assert.ok(at !== undefined && at <= w.start + LATE + FRAME + 1e-6, `${look}, ${name}: "${w.text}" of ${u.id} is whole only at ${at?.toFixed(3)} s (sung ${w.start} s)`);
          assert.ok(u.a[m] >= w.start - MAX_EARLY - 1e-6, `${look}, ${name}: "${w.text}" of ${u.id} is drawn ${(w.start - u.a[m]).toFixed(3)} s before it is sung`);
        });
        lateness.push(d.first - sung);
      }
      if (lateness.length >= 3) assert.ok(lateness.at(-1)! <= lateness[2] + FRAME + 1e-6, `${look}, ${name}: lateness grows over the run (${lateness[2].toFixed(3)} → ${lateness.at(-1)!.toFixed(3)})`);
    }
});

test('particle-form: every unit is whole at least 0.25 s where the song allows (all but the one-word lines 0.3 and 0.2 s apart), every look', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, options);
      const short = p.units.filter(u => drawnOf(p, u).wholeFor < WHOLE - FRAME - 1e-6);
      if (name.startsWith('one-word lines')) {
        // a word every 0.2 or 0.3 s that may not join (0.5 s apart rule aside, it would be drawn too early): each still forms
        assert.ok(p.units.every(u => drawnOf(p, u).wholeFor > 0), `${look}, ${name}: a unit is never whole`);
        continue;
      }
      assert.deepEqual(
        short.map(u => `${u.id} ${drawnOf(p, u).wholeFor.toFixed(3)}`),
        [],
        `${look}, ${name}: units whole for under 0.25 s`,
      );
    }
});

test('particle-form: a unit never takes a word 0.5 s or more after the one before, nor one drawn more than 0.4 s before it is sung', () => {
  for (const [, options] of LOOKS)
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, options);
      for (const u of p.units) {
        u.words.forEach((w, i) => {
          if (i) assert.ok(w.start - u.words[i - 1].start < MAX_GAP, `${name}: ${u.id} joins words ${(w.start - u.words[i - 1].start).toFixed(2)} s apart`);
          assert.ok(w.start - u.a[i] <= MAX_EARLY + 1e-6, `${name}: "${w.text}" of ${u.id} is drawn ${(w.start - u.a[i]).toFixed(3)} s before it is sung`);
        });
        assert.ok(u.words.length <= MAX_WORDS, `${name}: ${u.id} has ${u.words.length} words`);
      }
      // every word is in one unit, in order
      const all = p.units.flatMap(u => u.words.map(w => w.text)).join(' ');
      assert.equal(all, lines.map(l => l.text).join(' '), name);
    }
});

test('particle-form: on the demo verse the units keep to their lines ("cape on," stays a unit), and the gather shows on most of them', () => {
  const p = planOf(VERSE);
  const texts = p.units.map(u => u.words.map(w => w.text).join(' '));
  assert.ok(texts.includes('cape on,'), texts.join(' | '));
  const crossing = p.units.filter(u => new Set(u.words.map(w => w.lineId)).size > 1);
  assert.deepEqual(crossing.map(u => u.id), [], 'a unit crosses a line break on an ordinary verse');
  // the lead: each word's gather lasts 4 frames or more on at least 80 % of the words, and 0.2 s or more on 60 %
  const gathers = p.units.flatMap(u => u.words.map((_, m) => u.b[m] - u.a[m]));
  const long = gathers.filter(g => g >= 4 * FRAME - 1e-6).length;
  const longer = gathers.filter(g => g >= 0.2 - 1e-6).length;
  assert.ok(long >= 0.8 * gathers.length, `${long} of ${gathers.length} gathers last 4 frames: ${gathers.map(g => g.toFixed(2)).join(' ')}`);
  assert.ok(longer >= 0.6 * gathers.length, `${longer} of ${gathers.length} gathers last 0.2 s: ${gathers.map(g => g.toFixed(2)).join(' ')}`);
});

/** The targets the tests use: the letters' boxes (the scene reads the letters' own shapes; the paths are the same). */
const targetsOf = (p: StylePlan) => new Map(p.units.map(u => [u.id, boxTargets(u, countOf(p.options.particles.count, u.letters.length))]));
const particlesOf = (p: StylePlan, targets: Map<string, Target[]>, t: number) =>
  liveAt(p, t).flatMap(u => {
    const k = p.units.indexOf(u);
    const prev = u.fromPrev && k > 0 ? { unit: p.units[k - 1], targets: targets.get(p.units[k - 1].id)! } : null;
    return behindWords([...particlesAt(p, u, targets.get(u.id)!, prev, t), ...specksAt(p, u, t)], wholeWordsAt(p, t)).map(x => ({ ...x, unit: u.id }));
  });

test('particle-form: the particles fly in from afar and land on the letters as the word forms; none while it holds', () => {
  for (const [look, options] of LOOKS) {
    const p = planOf(VERSE, options);
    const targets = targetsOf(p);
    const first = p.units[0];
    const T = targets.get(first.id)!;
    const g = first.b[0] - first.a[0];
    const ofWord = <P extends { k: number }>(ps: P[]): P[] => ps.filter(q => first.letters[T[q.k].letter].word === 0);
    // a third into the first word's gather the cloud is still well away from its letters; at the end it is on them, faint
    const early = ofWord(particlesAt(p, first, T, null, first.a[0] + g * 0.3));
    const late = ofWord(particlesAt(p, first, T, null, first.a[0] + g * 0.97));
    const mean = (ps: { x: number; y: number; k: number }[]) => ps.reduce((a, q) => a + Math.hypot(q.x - T[q.k].x, q.y - T[q.k].y), 0) / Math.max(1, ps.length);
    const mine = T.filter(q => first.letters[q.letter].word === 0).length;
    assert.ok(early.length > 0.4 * mine, `${look}: ${early.length} of ${mine} particles show a third into the gather`);
    assert.ok(mean(early) > first.size * 0.5, `${look}: a third into the gather the particles are already on the letters (${mean(early).toFixed(1)} px)`);
    assert.ok(late.every(q => q.alpha < 0.35), `${look}: the particles are still bright as the word forms`);
    for (const u of p.units) {
      const mid = (u.whole + u.end) / 2;
      if (u.sweep && mid >= u.sweep[0] && mid < u.sweep[1]) continue;
      if (isWhole(u, mid)) assert.equal(particlesAt(p, u, targets.get(u.id)!, null, mid).length, 0, `${look}: ${u.id} has particles while it holds`);
    }
  }
});

test('particle-form: no particle lies on a word while it is whole (the specks go round it), every look', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES.slice(0, 3)]) {
      const p = planOf(lines, options);
      const targets = targetsOf(p);
      const to = Math.max(...p.units.map(u => u.to));
      for (let i = 0; i < to * FPS; i++) {
        const t = i / FPS;
        // the words that are whole now (each word's own letters, its own box; a particle may pass between two words)
        const whole = liveAt(p, t).flatMap(u =>
          u.words.flatMap((_, m) => {
            const own = u.letters.filter(l => l.word === m);
            if (!own.every(l => letterWhole(u, l, t))) return [];
            const x = Math.min(...own.map(l => l.x));
            const y = Math.min(...own.map(l => l.y));
            return [{ id: `${u.id}/${m}`, x, y, w: Math.max(...own.map(l => l.x + l.w)) - x, h: Math.max(...own.map(l => l.y)) - y + u.size }];
          }),
        );
        if (!whole.length) continue;
        for (const q of particlesOf(p, targets, t)) {
          if (q.alpha <= 0.05) continue;
          for (const b of whole)
            assert.ok(!(q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.h), `${look}, ${name}: a particle of ${q.unit} lies on the whole word ${b.id} at ${t.toFixed(2)} s`);
        }
      }
    }
});

test('particle-form: at the default a word hands its particles on to the next in one pass; break blows them away; fade has none', () => {
  const become = planOf(VERSE);
  const hand = become.units.filter((u, k) => k > 0 && u.fromPrev);
  assert.ok(hand.length >= become.units.length * 0.6, `${hand.length} of ${become.units.length} units gather from the word before`);
  const targets = targetsOf(become);
  for (const u of hand) {
    const k = become.units.indexOf(u);
    const old = become.units[k - 1];
    assert.ok(Math.abs(old.end - u.from) < 1e-6 && Math.abs(old.to - u.b[0]) < 1e-6, `${old.id} leaves in the pass that brings ${u.id}`);
    // early in the pass the new particles are still close to the old word's letters, which they come out of
    const prev = targets.get(old.id)!;
    // (the first word's particles: a later word of the unit gathers from afar)
    const T = targets.get(u.id)!;
    const firstOf = (t: number) => particlesAt(become, u, T, { unit: old, targets: prev }, t).filter(q => u.letters[T[q.k].letter].word === 0);
    let at = firstOf(u.from);
    for (let t = u.from; !at.length && t < u.b[0]; t += 1 / 240) at = firstOf(t);
    assert.ok(at.length > 0, `${u.id}: no particles early in the pass`);
    for (const q of at) {
      const near = Math.min(...prev.map(S => Math.hypot(q.x - S.x, q.y - S.y)));
      assert.ok(near < old.size * 0.25, `${u.id}: particle ${q.k} first shows ${near.toFixed(1)} px from the word before`);
    }
    assert.equal(particlesAt(become, old, prev, null, old.end + (old.to - old.end) / 2).length, 0, `${old.id} draws particles of its own in a handover`);
  }
  const broken = planOf(VERSE, { exit: 'break' });
  const bt = targetsOf(broken);
  assert.ok(broken.units.every(u => !u.fromPrev && u.out === 'break'));
  const leaving = broken.units.filter(u => particlesAt(broken, u, bt.get(u.id)!, null, u.end + (u.to - u.end) * 0.5).length > 0);
  assert.equal(leaving.length, broken.units.length, 'every unit breaks into particles');
  const faded = planOf(VERSE, { exit: 'fade' });
  const ft = targetsOf(faded);
  assert.ok(faded.units.every(u => u.out === 'fade' && particlesAt(faded, u, ft.get(u.id)!, null, u.end + (u.to - u.end) * 0.5).length === 0));
});

test('particle-form: any frame can be drawn first: the particles at a time are the same whatever was drawn before', () => {
  const p = planOf(VERSE, { particles: { shape: 'spark' }, sweep: true });
  const targets = targetsOf(p);
  const times = [14.0, 16.2, 17.3, 18.9, 20.1, 22.7];
  const forward = times.map(t => JSON.stringify(particlesOf(p, targets, t)));
  const backward = [...times].reverse().map(t => JSON.stringify(particlesOf(planOf(VERSE, { particles: { shape: 'spark' }, sweep: true }), targetsOf(p), t))).reverse();
  assert.deepEqual(backward, forward);
});

test('particle-form: targets lie on their own letters; with nothing read off the letters (a script the canvas lacks) the letters get points of their own', () => {
  for (const text of ['I', 'మనసు 心', 'Supercalifragilisticexpialidocious']) {
    for (const region of [REGION, SMALL, TALL]) {
      const p = planOf([timedLine('x', [2], [text], 1)], {}, region);
      for (const u of p.units) {
        const n = countOf('medium', u.letters.length);
        const T = targetsFromPoints(u, [], n);
        assert.equal(T.length, n);
        const used = new Set(T.map(q => q.letter));
        assert.equal(used.size, u.letters.length, `${text}: a letter gets no particle`);
        for (const q of T) {
          const l = u.letters[q.letter];
          assert.ok(q.x >= l.x - 1e-6 && q.x <= l.x + l.w + 1e-6 && q.y >= l.y && q.y <= l.y + u.size, `${text}: a target off its letter`);
        }
        // points read off the letters go to the letter they lie in
        const pts = u.letters.map(l => ({ x: l.x + l.w / 2, y: l.y + u.size / 2 }));
        targetsFromPoints(u, pts, 50).forEach(q => {
          const l = u.letters[q.letter];
          assert.ok(Math.abs(q.x - (l.x + l.w / 2)) < u.size * 0.01, `${text}: a read point given to another letter`);
        });
      }
      for (const b of boxesAt(p, 2.3)) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5, `${text} leaves the region`);
    }
  }
  assert.ok(countOf('light', 6) < countOf('medium', 6) && countOf('medium', 6) < countOf('heavy', 6));
});

test('particle-form: sizes: no word under the floor, and no jump of more than 25 % between units in a row unless one is a lone short word', () => {
  for (const region of [REGION, SMALL, TALL])
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, {}, region);
      const short = Math.min(region.width, region.height);
      p.units.forEach((u, k) => {
        assert.ok(u.size >= FLOOR_SIZE * short - 1e-6, `${name}: ${u.id} at ${u.size.toFixed(1)} px`);
        const prev = p.units[k - 1];
        const lone = (x: Unit) => x.words.length === 1 && [...x.words[0].text].length <= 6;
        if (!prev || lone(u) || lone(prev) || u.from - prev.to > 1) return;
        const ratio = Math.max(u.size / prev.size, prev.size / u.size);
        assert.ok(ratio <= JUMP + 1e-6, `${name}: ${prev.id} → ${u.id} jumps ×${ratio.toFixed(2)}`);
      });
    }
});

test('particle-form: edge cases: a one-letter word, a very long word, a line with no word times, an empty line, a tiny and a tall region', () => {
  const lines: LyricLine[] = [
    timedLine('one', [1], ['I'], 0.6),
    timedLine('long', [3], ['Supercalifragilisticexpialidocious'], 1),
    { id: 'none', text: 'no times at all here', start: 6, end: 8, words: [] } as unknown as LyricLine,
    { id: 'empty', text: '', start: 8.5, end: 9, words: [] } as unknown as LyricLine,
  ];
  for (const region of [REGION, SMALL, TALL]) {
    const p = planOf(lines, {}, region);
    assert.ok(p.units.some(u => u.words[0].text === 'I' && drawnOf(p, u).wholeFor >= WHOLE));
    for (let t = 0; t < 12; t += 0.05) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5);
    for (let t = 6.25; t < 8; t += 0.1) assert.ok(boxesAt(p, t).length, `nothing of the untimed line at ${t.toFixed(2)} s`);
  }
});

test('particle-form: the sweep crosses a word only after it has been read, the word is not whole while letters are knocked loose, and whole again after', () => {
  const lines = [timedLine('a', [1], ['Hold'], 2.5), timedLine('b', [6], ['forever', 'now'], 2)];
  const p = planOf(lines, { sweep: true });
  const swept = p.units.filter(u => u.sweep);
  assert.ok(swept.length >= 1, 'no word holds long enough for a sweep');
  for (const u of swept) {
    const [a, b] = u.sweep!;
    const whole = u.whole;
    assert.ok(a - whole >= 0.3 + 0.12 * u.words.length - 1e-6, `${u.id}: the sweep comes before the word is read`);
    let loose = 0;
    for (let t = a; t < b; t += FRAME) if (!isWhole(u, t)) loose++;
    assert.ok(loose >= 3, `${u.id}: the sweep knocks no letter loose`);
    for (let t = b + 0.01; t < Math.min(u.end, b + WHOLE); t += FRAME) assert.ok(isWhole(u, t), `${u.id}: not whole after the sweep at ${t.toFixed(2)}`);
  }
  // with no sweep asked for, none
  assert.ok(planOf(lines).units.every(u => !u.sweep));
});

// The demo song's timing (line times and word starts only), its sections: the parts of a score are planned on it.
const SONG_TIMES: [number, number, number[]][] = JSON.parse('[[0.02,1.21,[0.02,0.7]],[2.04,3.05,[2.04,2.66]],[4.04,4.88,[4.04,4.66]],[6.02,6.74,[6.02,6.64]],[8,9.07,[8,8.68]],[9.78,10.95,[9.78,10.66]],[12.03,12.95,[12.03,12.68]],[13.78,16.04,[13.78,14,14.56]],[16.04,16.56,[16.04,16.4]],[16.56,17.04,[16.56,16.84]],[17.04,17.82,[17.04,17.34,17.44,17.52]],[18.04,18.84,[18.04,18.26,18.54]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56]],[22.86,23.98,[22.86,22.96,23.26,23.4]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48]],[26.04,26.82,[26.04,26.46]],[26.82,27.88,[26.82,26.9,27.0,27.22,27.4,27.5]],[27.88,28.32,[27.88]],[28.32,28.94,[28.32,28.44,28.57]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54]],[31.84,32.84,[31.84,31.94,32.2,32.54]],[32.84,33.34,[32.84,32.9,33.08]],[33.34,33.88,[33.34,33.4,33.5]],[33.88,34.86,[33.88,34.04,34.34,34.47]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56]],[36.04,36.83,[36.04,36.34]],[36.83,37.94,[36.83,37.04,37.59]],[37.94,38.83,[37.94,38.2,38.46]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52]],[39.83,40.72,[39.83,39.96,40.28,40.4]],[40.72,41.94,[40.72,40.94,41.08,41.45]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5]],[43.92,44.78,[43.92,44.1,44.32,44.42]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43]],[46.71,47.82,[46.71,46.9,47.02,47.2]],[47.82,48.84,[47.82,48.0,48.54]],[48.84,49.82,[48.84,49.01,49.54]],[49.82,50.82,[49.82,49.98,50.46]],[50.82,52.06,[50.82,50.94,51.04,51.56]],[52.06,52.82,[52.06,52.16,52.44,52.54]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54]],[53.94,54.86,[53.94,54.1,54.42]],[54.86,55.78,[54.86,54.94,55,55.44,55.66]],[55.78,56.84,[55.78,56.0,56.54]],[56.84,57.82,[56.84,57.01,57.56]],[57.82,58.82,[57.82,57.98,58.45]],[58.82,60.02,[58.82,58.94,59.04,59.54]],[60.14,60.82,[60.14,60.3,60.44,60.54]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56]],[61.92,62.86,[61.92,62.09,62.32]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66]],[64.02,64.81,[64.02,64.65]],[66.03,66.8,[66.03,66.65]],[68.04,68.78,[68.04,68.66]],[70.02,70.72,[70.02,70.64]],[72.04,72.8,[72.04,72.64]],[74.02,74.81,[74.02,74.68]],[76.03,76.74,[76.03,76.66]],[77.76,79.75,[77.76,78.02,78.54]],[79.75,80.84,[79.75,80.56]],[80.84,81.94,[80.84,80.94,81.08,81.52]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47]],[83.86,84.84,[83.86,84.28,84.44,84.5]],[84.84,85.9,[84.84,84.95,85,85.33,85.54]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5]],[86.92,87.75,[86.92,87.04,87.34,87.47]],[87.75,88.78,[87.75,88.26,88.66]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54]],[89.92,90.74,[89.92,90,90.3,90.44,90.48]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5]],[95.06,95.66,[95.06,95.32,95.4]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5]],[98.84,99.62,[98.84,98.94,99.04,99.28]],[99.88,100.82,[99.88,99.98,100.22,100.45]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42]],[108.84,109.84,[108.84,109.04,109.32,109.44]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57]],[110.8,111.28,[110.8,110.9]],[111.28,111.84,[111.28,111.38,111.48]],[111.84,112.82,[111.84,112,112.34]],[112.82,113.82,[112.82,113,113.34]],[113.82,114.8,[113.82,114,114.45]],[114.8,115.92,[114.8,114.94,115.04,115.57]],[116.07,116.82,[116.07,116.17,116.44,116.54]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56]],[117.92,118.86,[117.92,118.08,118.44]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64]],[119.78,120.84,[119.78,120.0,120.52]],[120.84,121.82,[120.84,121,121.54]],[121.82,122.8,[121.82,122.0,122.44]],[122.8,123.92,[122.8,122.94,123.04,123.52]],[124.06,124.8,[124.06,124.12,124.44,124.56]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56]],[125.92,126.84,[125.92,126.09,126.31]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66]],[128,129.07,[128,128.68]],[130.0,131.08,[130.0,130.68]],[131.94,133.08,[131.94,132.68]],[134.02,135.07,[134.02,134.68]],[136.04,137.07,[136.04,136.74]],[137.99,138.68,[137.99,138.54]],[139.79,140.69,[139.79,140.05]],[141.8,143.9,[141.8,142.04,142.5]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58]],[144.8,145.85,[144.8,144.9,145.0,145.34,145.46,145.58]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5]],[147.8,148.36,[147.8,147.94,148.04]],[148.36,148.88,[148.36,148.46]],[148.88,149.35,[148.88,149.06]],[149.35,149.86,[149.35,149.6]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54]],[154.84,155.73,[154.84,154.9,155,155.23]],[155.73,156.94,[155.73,156,156.3,156.4,156.5]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5]],[157.92,158.86,[157.92,158.06,158.33]],[158.86,159.33,[158.86,158.94,159.1]],[159.33,160.33,[159.33,159.96,160.08]],[161.84,162.84,[161.84,162.02,162.52]],[162.84,163.84,[162.84,163.01,163.54]],[163.84,164.8,[163.84,163.98,164.44]],[164.8,166.06,[164.8,164.94,165.04,165.54]],[166.06,166.82,[166.06,166.16,166.44,166.54]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54]],[167.94,168.86,[167.94,168.08,168.32]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64]],[169.78,170.82,[169.78,170.0,170.54]],[170.82,171.82,[170.82,171.02,171.56]],[171.82,172.82,[171.82,171.98,172.44]],[172.82,173.97,[172.82,172.94,173.04,173.54]],[174.08,174.82,[174.08,174.18,174.44,174.54]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54]],[175.97,176.86,[175.97,176.06,176.32]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66]],[178.02,179.07,[178.02,178.68]],[180.04,181.07,[180.04,180.7]],[182.04,182.94,[182.04,182.64]],[184.04,184.81,[184.04,184.62]],[186,187.07,[186,186.7]],[188.02,189.07,[188.02,188.7]],[190.05,190.94,[190.05,190.64]],[191.76,198.53,[191.76,192.02,192.48]],[199.56,200.49,[199.56,199.8,200.04]]]');
const SONG_SECTIONS: [string, number, number][] = [
  ['intro', 0, 15.59], ['verse-1', 15.59, 47.56], ['chorus-1', 47.56, 63.99], ['chant-1', 63.99, 79.56], ['verse-2', 79.56, 111.56], ['chorus-2', 111.56, 127.99],
  ['chant-2', 127.99, 143.57], ['bridge', 143.57, 161.57], ['chorus-3', 161.57, 177.99], ['chant-3', 177.99, 199.57], ['outro', 199.57, 200.5],
];
const SONG_LINES: LyricLine[] = SONG_TIMES.map(([start, end, starts], i) =>
  starts.length ? { ...timedLine(`s${i}`, starts, ['la'], Math.max(0.1, end - starts.at(-1)!)), start, end } : ({ id: `s${i}`, text: 'la la', start, end, words: [] } as unknown as LyricLine),
);
const SONG_MANIFEST = { lyrics: SONG_LINES, sections: SONG_SECTIONS.map(([label, from, to]) => ({ label, from, to })), beats: { bpm: null, list: [] }, audio: { src: '', duration: 200.5 } } as unknown as Manifest;

test('particle-form: parts of a score: a part is gone before another part\'s next line can arrive (at most 2 frames together), never before its last word has shown 0.25 s', () => {
  const scores = [
    { default: 'particle-form', chorus: ['particle-form', { exit: 'break' }], chant: ['particle-form', { direction: 'up', particles: { shape: 'spark' } }] },
    { default: 'particle-form', verse: ['particle-form', { sweep: true }], chant: ['particle-form', { exit: 'fade' }], bridge: ['particle-form', { direction: 'in' }] },
  ];
  for (const score of scores) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parts = splitByScore(SONG_LINES, (SONG_MANIFEST as any).sections, score as any, ['particle-form']).map(part =>
      plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE }),
    );
    assert.ok(parts.length >= 3);
    let run = 0;
    for (let i = 0; i < 200.5 * FPS; i++) {
      const t = i / FPS;
      const drawing = parts.filter(p => liveAt(p, t).length).length;
      run = drawing > 1 ? run + 1 : 0;
      assert.ok(run <= 2, `two parts draw together for ${run} frames at ${t.toFixed(2)} s`);
    }
    for (const p of parts)
      for (const u of p.units) {
        // shown 0.25 s: from when the last word is whole (by 0.2 s after it is sung) until the unit is gone
        const last = u.b.at(-1)!;
        assert.ok(u.to >= Math.min(last + WHOLE, 200.5 - FRAME) - 1e-6, `${u.id} is gone ${(u.to - last).toFixed(3)} s after its last word is whole`);
      }
  }
  // with no other part (the conformance manifest) nothing is bound
  const alone = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: { ...SONG_MANIFEST, lyrics: [] }, fps: FPS, measure: STAND_IN_MEASURE });
  const all = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
  assert.deepEqual(all.units.map(u => [u.from, u.to]), alone.units.map(u => [u.from, u.to]), 'the whole song in one part is bound by nothing');
});

test('particle-form: a value out of range or an unknown choice draws the default look; each variant gives another look', () => {
  const base = JSON.stringify(planOf(VERSE).units);
  for (const bad of [{ particles: { shape: 'cube' } }, { particles: { count: 'lots' } }, { direction: 'sideways' }, { exit: 'vanish' }, { gather: -1 }, { size: 9 }, { hold: 'long' }, { particles: { scale: 99 } }])
    assert.equal(JSON.stringify(planOf(VERSE, bad).units), base, JSON.stringify(bad));
  // what the scene draws: the units' times, sizes and exits, the particles mid-gather and mid-break, the font and colour
  const times = planOf(VERSE).units.flatMap(u => [u.a[0] + (u.b[0] - u.a[0]) * 0.5, (u.end + u.to) / 2]);
  const sig = (options: unknown) => {
    const p = planOf(VERSE, options);
    const targets = targetsOf(p);
    return JSON.stringify([
      p.options.font,
      p.options.particles.colour,
      p.units.map(u => [u.from, u.to, u.size, u.out, u.sweep]),
      times.map(t => particlesOf(p, targets, t).slice(0, 30).map(q => [q.x.toFixed(1), q.y.toFixed(1), q.r.toFixed(2), q.stretch.toFixed(2)])),
    ]);
  };
  const seen = new Map<string, string>([[sig({}), 'default']]);
  for (const v of VARIANTS) {
    const s = sig(v);
    assert.ok(!seen.has(s), `${JSON.stringify(v)} draws the same as ${seen.get(s)}`);
    seen.set(s, JSON.stringify(v));
  }
});
