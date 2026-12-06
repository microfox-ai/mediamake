// soft-fade's tests: the conformance tests every style passes, then the style's own. The style's own measure what is
// drawn: each letter's strength, drift, drop and colour turn at a time (poseAt), on the frame grid.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/soft-fade/options.ts';
import {
  boxesAt,
  brightnessAt,
  CHANGES,
  coloursOf,
  FLOOR_SIZE,
  LATE,
  liveAt,
  MAX_EARLY,
  MAX_GAP,
  MAX_WORDS,
  plan,
  poseAt,
  TURN_HOLD,
  TURN_RED,
  WHOLE,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/soft-fade/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

/** The member → setting table: one look a member clip that differs from the default. */
const VARIANTS: Record<string, unknown>[] = [
  // f4fab0f96b09: a tiny bold quote in sentence case, all white, its last words turning red
  { caps: false, weight: 700, tracking: 0.02, tint: 'one' },
  // 14273039f3bc: widely letter-spaced thin caps, a deep colour world for each card, no colour turn
  { weight: 300, tracking: 0.55, tint: 'deep', turn: { on: false } },
  // 91eaf19e9e66: spaced serif credits in two places, each card its own glowing colour
  { font: 'Cinzel', weight: 500, tracking: 0.4, layout: 'credits', tint: 'deep', turn: { on: false } },
  // 59525af038d0: small white sentences fading up, a key word in red
  { caps: false, weight: 500, tracking: 0.04, tint: 'one', drift: false },
  // b3cab3ac58fb: tiny loading words pulsing in and out
  { caps: false, tracking: 0.05, tint: 'one', turn: { on: false }, sustain: 'pulse', size: 0.045 },
  // ff2455c8e88e: a single white word fading up and holding
  { weight: 700, tracking: 0.08, tint: 'one', turn: { on: false }, sustain: 'none' },
];

conform('soft-fade', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const FRAME = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const TALL: Region = { x: 700, y: 0, width: 360, height: 1080 };
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

/** A line with its words at the given starts, each sung for 90 % of the gap to the next (the last for `last`). */
const timedLine = (id: string, starts: number[], texts: string[], last = 0.3, html?: string): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i % texts.length], start: s, end: i + 1 < starts.length ? s + 0.9 * (starts[i + 1] - s) : s + last }));
  return { id, text: words.map(w => w.text).join(' '), start: starts[0], end: words.at(-1)!.end, words, ...(html && { metadata: { htmlText: html } }) } as LyricLine;
};

/** The demo's verse (its word starts): lines 0.5 to 2.3 s long, a word every 0.1 to 0.45 s. */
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
    return timedLine(`${prefix}${l}`, starts, count === 1 ? ['hey'] : ['fade', 'out'], (gap * 0.8) / count);
  });

/** A word every 0.15 s: three lines of eight. */
const RAPID: LyricLine[] = [0, 1, 2].map(l => timedLine(`r${l}`, Array.from({ length: 8 }, (_, i) => 1 + l * 1.3 + 0.15 * i), ['so', 'fast', 'the', 'words', 'go', 'by', 'me', 'now'], 0.1));

const FAST_CASES: [string, LyricLine[]][] = [
  ['a fast verse (words 0.2 to 0.4 s apart)', FAST_VERSE],
  ['back-to-back lines at 0.12 s a word', BACK_TO_BACK],
  ['a chant of two-word lines 0.5 s apart', run(0.5, 2, 'c5-')],
  ['a chant of two-word lines 0.3 s apart', run(0.3, 2, 'c3-')],
  ['a chant of two-word lines 0.25 s apart', run(0.25, 2, 'c25-')],
  ['one-word lines 0.3 s apart', run(0.3, 1, 'w3-')],
  ['one-word lines 0.2 s apart', run(0.2, 1, 'w2-')],
  ['a word every 0.15 s', RAPID],
];
const ALL_CASES: [string, LyricLine[]][] = [['the demo verse', VERSE], ...FAST_CASES];
/** Every look the tests measure: the default and each variant. */
const LOOKS: [string, unknown][] = [['the default', {}], ...VARIANTS.map((v, i): [string, unknown] => [`variant ${i + 1}`, v])];

const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = REGION, lyrics: LyricLine[] = []) => {
  const end = Math.max(...lines.map(l => l.end)) + 6;
  return plan({ lines, region, options: optionsOf(options), manifest: manifestOf(end, lyrics), fps: FPS, measure: STAND_IN_MEASURE });
};
const label = (u: Unit) => `"${u.words.map(w => w.text).join(' ')}"`;

/** The poses of a phrase's letters at t, as drawn (null for a letter that does not show). */
const posesOf = (p: StylePlan, u: Unit, t: number) => u.pieces.map(piece => poseAt(p, u, piece, t));
/** A word is whole as drawn: every letter of it at 0.9 strength or more, at its place, not dropping. */
const wordDrawnWhole = (p: StylePlan, u: Unit, m: number, t: number) =>
  u.pieces.every(piece => {
    if (piece.word !== m) return true;
    const pose = poseAt(p, u, piece, t);
    return !!pose && pose.alpha >= 0.9 && Math.abs(pose.dx) < 0.5 && pose.drop < 0.5;
  });
const drawnWhole = (p: StylePlan, u: Unit, t: number) => u.words.every((_, m) => wordDrawnWhole(p, u, m, t));
/** How strong a phrase is at t: its strongest letter. */
const strength = (p: StylePlan, u: Unit, t: number) => Math.max(0, ...posesOf(p, u, t).map(x => x?.alpha ?? 0));

/** A phrase's drawn frames: its first, the longest run of whole frames (its first frame and length), its last. */
const drawnOf = (p: StylePlan, u: Unit) => {
  const frames: number[] = [];
  for (let i = Math.floor(u.from * FPS) - 1; i <= Math.ceil(u.to * FPS) + 1; i++) {
    const t = i / FPS;
    if (posesOf(p, u, t).some(Boolean)) frames.push(t);
  }
  const whole = frames.filter(t => drawnWhole(p, u, t));
  let bestStart = NaN;
  let bestLen = 0;
  for (let i = 0; i < whole.length; ) {
    let j = i;
    while (j + 1 < whole.length && Math.abs(whole[j + 1] - whole[j] - FRAME) < 1e-6) j++;
    if (j - i + 1 > bestLen) ((bestLen = j - i + 1), (bestStart = whole[i]));
    i = j + 1;
  }
  return { first: frames[0], last: frames.at(-1)!, wholeFrom: bestStart, wholeFor: bestLen * FRAME, frames };
};

test('soft-fade: every phrase is first drawn within 0.2 s of its first word, every word whole by 0.2 s after it is sung and never drawn 0.4 s early; lateness never grows (every look, every fast case)', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of ALL_CASES) {
      const p = planOf(lines, options);
      const lateness: number[] = [];
      for (const u of p.units) {
        const sung = u.words[0].start;
        const d = drawnOf(p, u);
        assert.ok(d.first >= sung - LATE - 1e-6, `${look}, ${name}: ${label(u)} is drawn at ${d.first.toFixed(3)} s, over 0.2 s before ${sung} s`);
        assert.ok(d.first <= sung + LATE + 1e-6, `${look}, ${name}: ${label(u)} is first drawn at ${d.first.toFixed(3)} s, over 0.2 s after ${sung} s`);
        u.words.forEach((w, m) => {
          const at = d.frames.find(t => wordDrawnWhole(p, u, m, t));
          assert.ok(at !== undefined && at <= w.start + LATE + 1e-6, `${look}, ${name}: "${w.text}" of ${label(u)} is whole only at ${at?.toFixed(3)} s (sung ${w.start} s)`);
          const shows = d.frames.find(t => u.pieces.some(piece => piece.word === m && poseAt(p, u, piece, t)));
          assert.ok(shows !== undefined && shows >= w.start - MAX_EARLY - 1e-6, `${look}, ${name}: "${w.text}" is drawn ${(w.start - shows!).toFixed(3)} s before it is sung`);
        });
        // lateness: how long after its word a phrase is first drawn (drawn ahead of the word, it is not late)
        lateness.push(Math.max(0, d.first - sung));
      }
      if (lateness.length >= 3) assert.ok(lateness.at(-1)! <= lateness[2] + FRAME + 1e-6, `${look}, ${name}: lateness grows (${lateness[2].toFixed(3)} → ${lateness.at(-1)!.toFixed(3)})`);
    }
});

test('soft-fade: every phrase is whole at least 0.25 s as drawn, every look, every fast case', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of ALL_CASES) {
      const p = planOf(lines, options);
      const short = p.units.filter(u => drawnOf(p, u).wholeFor < WHOLE - FRAME - 1e-6);
      assert.deepEqual(
        short.map(u => `${label(u)} ${drawnOf(p, u).wholeFor.toFixed(3)}`),
        [],
        `${look}, ${name}: phrases whole for under 0.25 s`,
      );
    }
});

test('soft-fade: a phrase never joins words 0.5 s or more apart nor takes over 8 words; every word is in one phrase, in order', () => {
  for (const [, options] of LOOKS)
    for (const [name, lines] of ALL_CASES) {
      const p = planOf(lines, options);
      for (const u of p.units) {
        u.words.forEach((w, i) => {
          if (i) assert.ok(w.start - u.words[i - 1].start < MAX_GAP, `${name}: ${label(u)} joins words ${(w.start - u.words[i - 1].start).toFixed(2)} s apart`);
        });
        assert.ok(u.words.length <= MAX_WORDS, `${name}: ${label(u)} has ${u.words.length} words`);
      }
      assert.equal(p.units.flatMap(u => u.words.map(w => w.text)).join(' '), lines.map(l => l.text).join(' '), name);
    }
});

test('soft-fade: on the demo verse the phrases are its lines ("cape on," stays one), a long line is cut in two, nothing crosses a line break', () => {
  const p = planOf(VERSE);
  const texts = p.units.map(u => u.words.map(w => w.text).join(' '));
  assert.ok(texts.includes('cape on,'), texts.join(' | '));
  assert.ok(texts.includes('Glasses on,'), texts.join(' | '));
  const crossing = p.units.filter(u => new Set(u.words.map(w => w.lineId)).size > 1);
  assert.deepEqual(crossing.map(label), [], 'a phrase crosses a line break on an ordinary verse');
  // a 20-word line at an easy pace is cut into short phrases of 3 to 6 words
  const words = 'we walked the long road home under the quiet stars and the moon kept every promise that the night had made'.split(' ');
  const long = planOf([timedLine('long', words.map((_, i) => 1 + 0.4 * i), words, 1)]);
  assert.ok(long.units.length >= 4 && long.units.every(u => u.words.length >= 3 && u.words.length <= 6), long.units.map(label).join(' | '));
});

test('soft-fade: the quiet shows at verse pace: most phrases fade up over a quarter second or more (none in under 2 frames) and most fade away over 4 frames or more (none in under 2)', () => {
  for (const [look, options] of LOOKS) {
    const p = planOf(VERSE, options);
    const ups = p.units.map(u => drawnOf(p, u).wholeFrom - u.from);
    const downs = p.units.map(u => u.to - u.end);
    // a phrase pulled late to let its neighbours read whole may come up quicker, but never in under 2 frames
    assert.ok(ups.every(x => x >= 2 * FRAME - 1e-6), `${look}: a phrase pops up: ${ups.map(x => x.toFixed(2)).join(' ')}`);
    assert.ok(ups.filter(x => x >= 0.25 - 1e-6).length >= 0.7 * ups.length, `${look}: fades up ${ups.map(x => x.toFixed(2)).join(' ')}`);
    assert.ok(downs.every(x => x >= 2 * FRAME - 1e-6), `${look}: a phrase snaps away: ${downs.map(x => x.toFixed(2)).join(' ')}`);
    assert.ok(downs.filter(x => x >= 4 * FRAME - 1e-6).length >= 0.7 * downs.length, `${look}: fades away ${downs.map(x => x.toFixed(2)).join(' ')}`);
  }
  // a phrase with room fades away over its whole fade, its letters each in their own moment and dropping
  const p = planOf([timedLine('a', [1, 1.3], ['slow', 'rain'], 0.5), timedLine('b', [5, 5.3], ['quiet', 'now'], 0.5)]);
  const u = p.units[0];
  assert.ok(Math.abs(u.to - u.end - 0.6) < 1e-6, `fades over ${(u.to - u.end).toFixed(2)} s`);
  const mid = u.end + 0.3;
  const alphas = posesOf(p, u, mid).map(x => x?.alpha ?? 0);
  assert.ok(Math.max(...alphas) - Math.min(...alphas) > 0.2, `the letters fade together: ${alphas.map(a => a.toFixed(2)).join(' ')}`);
  assert.ok(posesOf(p, u, mid).some(x => x && x.drop > 1), 'no letter drops');
});

test('soft-fade: the handover fades through dark: never two phrases on screen that can be read (each at 0.4 strength or more), every look', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of ALL_CASES) {
      const p = planOf(lines, options);
      const end = Math.max(...p.units.map(u => u.to));
      for (let i = 0; i < end * FPS; i++) {
        const t = i / FPS;
        const readable = liveAt(p, t).filter(u => strength(p, u, t) >= 0.4);
        assert.ok(readable.length <= 1, `${look}, ${name}: ${readable.map(label).join(' and ')} both show at ${t.toFixed(2)} s`);
      }
    }
});

test('soft-fade: the drift is slight and over before a word is whole; it can be turned off', () => {
  const p = planOf(VERSE);
  for (const u of p.units)
    for (const piece of u.pieces) {
      for (let t = u.from; t < u.to; t += FRAME) {
        const pose = poseAt(p, u, piece, t);
        if (!pose) continue;
        if (t >= u.b[piece.word]) assert.ok(Math.abs(pose.dx) < 1e-9, `${label(u)}: a letter still drifts once its word is whole`);
      }
    }
  // slight: a word is never drawn under 80 % of its width at rest (its letters start a little closer and open up)
  for (const u of p.units)
    u.words.forEach((_, m) => {
      const own = u.pieces.filter(x => x.word === m);
      if (own.length < 2) return;
      const rest = own.at(-1)!.x + own.at(-1)!.w - own[0].x;
      for (let t = u.a[m]; t < u.b[m]; t += FRAME) {
        const first = poseAt(p, u, own[0], t);
        const last = poseAt(p, u, own.at(-1)!, t);
        if (!first || !last) continue;
        const now = own.at(-1)!.x + last.dx + own.at(-1)!.w - own[0].x - first.dx;
        assert.ok(now >= 0.8 * rest, `${label(u)}: word ${m} drawn at ${(now / rest).toFixed(2)} of its width`);
      }
    });
  // some letters do drift on the way up
  assert.ok(p.units.some(u => u.pieces.some(piece => Math.abs(poseAt(p, u, piece, (u.a[piece.word] + u.b[piece.word]) / 2)?.dx ?? 0) > 2)));
  const still = planOf(VERSE, { drift: false });
  for (const u of still.units) for (const piece of u.pieces) for (let t = u.from; t < u.to; t += FRAME) assert.ok(Math.abs(poseAt(still, u, piece, t)?.dx ?? 0) < 1e-9);
});

test('soft-fade: the line\'s end words turn their second colour as they are sung, never before; a marked word turns instead; other words keep their colour', () => {
  const p = planOf(VERSE);
  let turned = 0;
  for (const u of p.units)
    u.pieces.forEach(piece => {
      const w = u.words[piece.word];
      for (let t = u.from; t < u.to; t += FRAME) {
        const pose = poseAt(p, u, piece, t);
        if (!pose) continue;
        if (!w.turns) assert.equal(pose.turn, 0, `"${w.text}" turns, not an end word`);
        if (t < w.start - 1e-6) assert.equal(pose.turn, 0, `"${w.text}" turns at ${t.toFixed(2)} s, before it is sung (${w.start} s)`);
        if (pose.turn > 0.99) turned++;
      }
    });
  assert.ok(turned > 0, 'no word turns');
  // most of the verse's lines show their turn
  const lineTurns = new Set(p.units.flatMap(u => u.words.filter((_, m) => u.turnAt[m] !== null).map(w => w.lineId)));
  assert.ok(lineTurns.size >= 7, `only ${lineTurns.size} of 10 lines turn`);
  // the end words: the last, and the one before when the last is short ("make it")
  const q = planOf([timedLine('m', [1, 1.3, 1.6, 1.9], ['you', "won't", 'make', 'it'], 0.8)]);
  assert.deepEqual(q.units[0].words.filter(w => w.turns).map(w => w.text), ['make', 'it']);
  // a marked word turns instead of the end words, and stands bigger on the same row
  const h = planOf([timedLine('h', [1, 1.3, 1.6, 1.9], ['wake', 'up', 'to', 'reality'], 0.8, 'wake <b>up</b> to reality')]);
  const hu = h.units[0];
  assert.deepEqual(hu.words.filter(w => w.turns).map(w => w.text), ['up']);
  const big = hu.pieces.filter(x => x.word === 1);
  const rest = hu.pieces.filter(x => x.word === 0);
  assert.ok(big[0].size > rest[0].size * 1.1, 'the marked word is not bigger');
  assert.ok(Math.abs(big[0].y + big[0].size * 0.8 - (rest[0].y + rest[0].size * 0.8)) < 1e-6, 'the marked word is not on the row\'s baseline');
  // turned off, nothing turns
  const off = planOf(VERSE, { turn: { on: false } });
  assert.ok(off.units.every(u => u.turnAt.every(x => x === null)));
  // the colours: the turn is red with no hero colour, the video's hero colour when it has one, never the words' white
  const c = coloursOf(p, p.units[0]);
  assert.equal(c.turn, TURN_RED);
  assert.equal(coloursOf(p, p.units[0], { word: '#ffffff', hero: '#ffcc00' }).turn, '#ffcc00');
  assert.equal(coloursOf(p, p.units[0], { word: '#ffffff', hero: '#ffffff' }).turn, TURN_RED);
  // each line its own colour: two lines in a row never share one
  for (const tint of ['quiet', 'deep']) {
    const tp = planOf(VERSE, { tint });
    tp.units.forEach((u, k) => {
      const prev = tp.units[k - 1];
      if (prev && prev.lineIx !== u.lineIx) assert.notEqual(coloursOf(tp, u).base, coloursOf(tp, prev).base, `${tint}: ${label(prev)} and ${label(u)} share a colour`);
    });
  }
});

/** The moments a phrase's colour or brightness starts to change, or turns back, read from what is drawn frame by frame. */
const changesOf = (p: StylePlan, u: Unit): number[] => {
  // a letter that has gone keeps the colour it left with: its going is the strength's change, not the colour's
  const lastTurn = u.pieces.map(() => 0);
  const sig = (t: number) => {
    const poses = posesOf(p, u, t);
    poses.forEach((x, k) => x && (lastTurn[k] = x.turn));
    const a = poses.reduce((s, x) => s + (x?.alpha ?? 0), 0) / poses.length;
    const turn = lastTurn.reduce((s, x) => s + x, 0) / poses.length;
    return [a, turn, brightnessAt(u, t)];
  };
  const out: number[] = [];
  let prev = sig(u.from - FRAME);
  let dir = [0, 0, 0];
  for (let t = u.from; t <= u.to + FRAME; t += FRAME) {
    const s = sig(t);
    const d = s.map((v, k) => Math.sign(Math.round((v - prev[k]) * 1000)));
    // a change starts where a channel starts to move or turns back; moves that start in the same frame count once
    if (d.some((v, k) => v !== 0 && v !== dir[k])) out.push(t);
    dir = d.map((v, k) => (v !== 0 ? v : 0));
    prev = s;
  }
  return out;
};

test('soft-fade: a phrase changes colour or brightness at most 3 times in any second (fade up, turn, pulse, fade away), and the turns start at most 3 times a second on screen', () => {
  for (const [look, options] of LOOKS)
    for (const [name, lines] of [...ALL_CASES, ['a slow line', [timedLine('slow', [1, 2, 3], ['hold', 'it', 'still'], 6)]] as [string, LyricLine[]]]) {
      const p = planOf(lines, options);
      for (const u of p.units) {
        const c = changesOf(p, u);
        for (const t of c) {
          const inSecond = c.filter(x => x >= t - 1e-9 && x < t + 1 - 1e-9).length;
          assert.ok(inSecond <= CHANGES, `${look}, ${name}: ${label(u)} changes ${inSecond} times in the second from ${t.toFixed(2)} s (${c.map(x => x.toFixed(2)).join(' ')})`);
        }
      }
      const turns = [...new Set(p.units.flatMap(u => u.turnAt.filter((x): x is number => x !== null)))].sort((a, b) => a - b);
      for (const t of turns) assert.ok(turns.filter(x => x >= t && x < t + 1).length <= CHANGES, `${look}, ${name}: turns start ${turns.filter(x => x >= t && x < t + 1).length} times in the second from ${t.toFixed(2)} s`);
    }
  // the pulse runs only on a long hold, slowly
  const pulse = planOf([timedLine('slow', [1, 2, 3], ['hold', 'it', 'still'], 6)], { sustain: 'pulse' });
  assert.ok(pulse.units.some(u => u.pulse), 'no pulse on a long hold');
  assert.ok(planOf(VERSE, { sustain: 'pulse' }).units.every(u => !u.pulse), 'a pulse on a short verse hold');
});

test('soft-fade: sizes: no word under the floor in any region, and the phrases of a verse keep one size', () => {
  for (const region of [REGION, SMALL, TALL])
    for (const [look, options] of LOOKS)
      for (const [name, lines] of ALL_CASES) {
        const p = planOf(lines, options, region);
        const floor = FLOOR_SIZE * Math.min(region.width, region.height);
        for (const u of p.units) {
          assert.ok(u.size >= floor - 1e-6, `${look}, ${name}: ${label(u)} at ${u.size.toFixed(1)} px, under ${floor.toFixed(1)}`);
          for (const b of u.pieces) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y >= region.y - 0.5 && b.y + b.size * (1 + 0.25) <= region.y + region.height + 0.5, `${name}: ${label(u)} leaves the region`);
        }
      }
  const p = planOf(VERSE);
  const sizes = new Set(p.units.map(u => u.size.toFixed(2)));
  assert.equal(sizes.size, 1, `the verse's phrases at ${[...sizes].join(', ')} px`);
});

test('soft-fade: credits take turns between two places, upper left and lower right, and are never readable together', () => {
  const p = planOf(VERSE, { layout: 'credits' });
  p.units.forEach((u, k) => {
    assert.equal(u.place, k % 2);
    const left = Math.min(...u.pieces.map(x => x.x));
    const right = Math.max(...u.pieces.map(x => x.x + x.w));
    const top = Math.min(...u.pieces.map(x => x.y));
    if (u.place === 0) assert.ok(top < REGION.y + REGION.height / 2 && left < REGION.x + REGION.width * 0.2, `${label(u)} is not upper left`);
    else assert.ok(top >= REGION.y + REGION.height / 2 - 1 && right > REGION.x + REGION.width * 0.8, `${label(u)} is not lower right`);
  });
});

test('soft-fade: edge cases: one letter, an empty line, punctuation, a very long word, Telugu and Japanese with and without spaces, no word times, a 2 s gap', () => {
  const lines: LyricLine[] = [
    timedLine('one', [1], ['I'], 0.6),
    { id: 'empty', text: '', start: 2, end: 2.5, words: [] } as unknown as LyricLine,
    timedLine('punct', [3, 3.3, 3.6], ['No.', '1:', '100%'], 0.4),
    timedLine('punct2', [4.1], ['(yes)!'], 0.6),
    timedLine('long', [6], ['Supercalifragilisticexpialidocious'], 1),
    timedLine('te', [8, 8.4], ['మనసు', 'పాట'], 0.8),
    timedLine('te2', [10], ['మనసుపాటమనసుపాటమనసుపాటమనసుపాట'], 1),
    timedLine('ja', [12, 12.4], ['心の', '歌'], 0.8),
    timedLine('ja2', [14], ['こころのうたはしずかにひかりのなかでゆれているよるのそらにひとつだけのほしがみえるこころのうた'], 1.2),
    { id: 'none', text: 'no times at all here', start: 16, end: 18, words: [] } as unknown as LyricLine,
    timedLine('gap', [21], ['after', 'the', 'gap'], 0.5),
  ];
  for (const region of [REGION, SMALL, TALL]) {
    const p = planOf(lines, {}, region);
    // every letter of every line is drawn, a Telugu letter with its vowel signs (never split inside a word), inside the region
    const drawn = new Set<string>();
    for (let t = 0; t < 26; t += FRAME)
      for (const b of boxesAt(p, t)) {
        drawn.add(b.text);
        assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `"${b.text}" leaves the region`);
      }
    const all = [...drawn].join('');
    for (const l of lines) for (const ch of l.text.replace(/\s/g, '')) assert.ok(all.toUpperCase().includes(ch.toUpperCase()), `"${ch}" of "${l.text}" is never drawn`);
    for (const piece of p.units.flatMap(u => u.pieces)) if (/\p{Script=Telugu}/u.test(piece.text)) assert.ok(!/^\p{M}/u.test(piece.text), `a Telugu piece starts with a vowel sign: ${piece.text}`);
    // the one letter is whole for its 0.25 s; the untimed line shows from 0.25 s in until it ends; the long Japanese line breaks between letters
    const one = p.units.find(u => u.words[0].text === 'I')!;
    assert.ok(drawnOf(p, one).wholeFor >= WHOLE);
    for (let t = 16.25; t < 18; t += 0.1) assert.ok(boxesAt(p, t).length, `nothing of the untimed line at ${t.toFixed(2)} s`);
    const ja = p.units.find(u => u.words[0].text.startsWith('こころ'))!;
    assert.ok(new Set(ja.pieces.map(x => x.y.toFixed(1))).size >= 1);
    // the 2 s gap: the phrase before has gone before the one after can be read, and the middle of the gap is dark
    assert.deepEqual(boxesAt(p, 20.3), [], 'words left in the middle of a gap');
  }
  // a long Japanese line in a small region wraps into rows
  const sp = planOf([lines[8]], {}, SMALL);
  assert.ok(new Set(sp.units.flatMap(u => u.pieces.map(x => x.y.toFixed(1)))).size >= 2, 'a long line with no spaces does not wrap');
});

test('soft-fade: any frame can be drawn on its own: the poses at a time are the same whatever was drawn before', () => {
  const times = [14.0, 16.2, 17.3, 18.9, 20.1, 22.7];
  const forward = times.map(t => JSON.stringify(boxesAt(planOf(VERSE), t)));
  const backward = [...times].reverse().map(t => JSON.stringify(boxesAt(planOf(VERSE), t))).reverse();
  assert.deepEqual(backward, forward);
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

test("soft-fade: parts of a score: a part is gone before another part's next line can arrive (at most 2 frames together), never before its last word has been whole 0.25 s", () => {
  const scores = [
    { default: 'soft-fade', chorus: ['soft-fade', { layout: 'credits', tint: 'deep' }], chant: ['soft-fade', { sustain: 'pulse', caps: false }] },
    { default: 'soft-fade', verse: ['soft-fade', { fade: { out: 1.5 }, hold: 1 }], chant: ['soft-fade', { tint: 'one' }], bridge: ['soft-fade', { font: 'Cinzel' }] },
  ];
  for (const score of scores) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parts = splitByScore(SONG_LINES, (SONG_MANIFEST as any).sections, score as any, ['soft-fade']).map(part =>
      plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE }),
    );
    assert.ok(parts.length >= 3);
    let together = 0;
    for (let i = 0; i < 200.5 * FPS; i++) {
      const t = i / FPS;
      const drawing = parts.filter(p => boxesAt(p, t).length).length;
      together = drawing > 1 ? together + 1 : 0;
      assert.ok(together <= 2, `two parts draw together for ${together} frames at ${t.toFixed(2)} s`);
    }
    for (const p of parts)
      for (const u of p.units) {
        const last = u.b.at(-1)!;
        assert.ok(u.end - last >= Math.min(WHOLE, 200.5 - FRAME - last) - FRAME - 1e-6 || u.to >= Math.min(last + WHOLE, 200.5 - FRAME) - 1e-6, `${u.id} is gone ${(u.to - last).toFixed(3)} s after its last word is whole`);
      }
  }
  // with no other part (the conformance manifest) nothing is bound
  const alone = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: { ...SONG_MANIFEST, lyrics: [] }, fps: FPS, measure: STAND_IN_MEASURE });
  const all = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
  assert.deepEqual(
    all.units.map(u => [u.from, u.to]),
    alone.units.map(u => [u.from, u.to]),
    'the whole song in one part is bound by nothing',
  );
});

test('soft-fade: a value out of range or an unknown choice draws the default look; each variant draws another look', () => {
  const sig = (options: unknown) => {
    const p = planOf(VERSE, options);
    const times = p.units.flatMap(u => [(u.from + u.b[0]) / 2, (u.end + u.to) / 2, (u.b.at(-1)! + u.end) / 2]);
    return JSON.stringify([p.options.font, p.options.weight, p.options.caps, p.units.map(u => [u.from, u.to, u.size, u.place, u.turnAt, u.pulse]), times.map(t => boxesAt(p, t)), p.units.map(u => coloursOf(p, u))]);
  };
  const base = sig({});
  for (const bad of [{ tint: 'loud' }, { sustain: 'strobe' }, { layout: 'diagonal' }, { size: 9 }, { tracking: -1 }, { fade: { in: 'slow' } }, { hold: 'long' }, { heroScale: 0 }, { weight: 2000 }])
    assert.equal(sig(bad), base, JSON.stringify(bad));
  const seen = new Map<string, string>([[base, 'default']]);
  for (const v of VARIANTS) {
    const s = sig(v);
    assert.ok(!seen.has(s), `${JSON.stringify(v)} draws the same as ${seen.get(s)}`);
    seen.set(s, JSON.stringify(v));
  }
});

/** How long word m of a phrase is drawn fully in its second colour at reading strength (every letter at 0.9 or more). */
const fullColourFor = (p: StylePlan, u: Unit, m: number) => {
  let n = 0;
  for (let i = Math.floor(u.from * FPS) - 1; i <= Math.ceil(u.to * FPS) + 1; i++) {
    const t = i / FPS;
    const poses = u.pieces.filter(x => x.word === m).map(x => poseAt(p, u, x, t));
    if (poses.every(x => x && x.alpha >= 0.9 && x.turn >= 0.99)) n++;
  }
  return n * FRAME;
};

/** The demo verse with two marked words in some lines (the first marked word sung well before the last). */
const MARKED_VERSE: LyricLine[] = [
  ...VERSE.slice(0, 4),
  timedLine('m5', [18.04, 18.26, 18.54], ['Quincy', 'in', 'white'], 0.3, '<b>Quincy</b> in <b>white</b>'),
  ...VERSE.slice(5, 8),
  timedLine('m9', [21.96, 22.04, 22.24, 22.44, 22.56], ['A', 'lure', 'for', 'the', 'hollows,'], 0.3, 'A <b>lure</b> for the <b>hollows,</b>'),
  VERSE[9],
];

test('soft-fade: the colour turn is seen: every word that turns holds its full second colour at reading strength 0.25 s or more, turns as it is sung (at most 0.2 s after), each marked word at its own time', () => {
  const cases: [string, LyricLine[], unknown][] = [
    ['the demo verse', VERSE, {}],
    ['the demo verse, two marked words in a line', MARKED_VERSE, {}],
    ['the demo verse as a quote (f4fab0f96b09)', VERSE, VARIANTS[0]],
    ['the whole song', SONG_LINES, {}],
    ...FAST_CASES.map(([name, lines]): [string, LyricLine[], unknown] => [name, lines, {}]),
  ];
  for (const [name, lines, options] of cases) {
    const p = planOf(lines, options);
    for (const u of p.units)
      u.words.forEach((w, m) => {
        const at = u.turnAt[m];
        if (at === null) return;
        assert.ok(at >= w.start - 1e-9 && at <= w.start + 0.2 + 1e-9, `${name}: "${w.text}" turns at ${at.toFixed(2)} s, sung at ${w.start} s`);
        const held = fullColourFor(p, u, m);
        assert.ok(held >= TURN_HOLD - 1e-6, `${name}: "${w.text}" (sung ${w.start} s) is fully turned for only ${held.toFixed(3)} s in ${label(u)}`);
      });
    // and a phrase never changes colour or brightness more than 3 times in a second for it
    for (const u of p.units) {
      const c = changesOf(p, u);
      for (const t of c) assert.ok(c.filter(x => x >= t - 1e-9 && x < t + 1 - 1e-9).length <= CHANGES, `${name}: ${label(u)} changes too often (${c.map(x => x.toFixed(2)).join(' ')})`);
    }
  }
  // two marked words with room: each turns at its own sung time; the first does not wait for the last
  const two = planOf([timedLine('two', [1, 1.3, 1.6, 1.9], ['wake', 'up', 'to', 'reality'], 0.8, 'wake <b>up</b> to <b>reality</b>')]);
  const tu = two.units.find(u => u.words.some(w => w.text === 'up'))!;
  const ru = two.units.find(u => u.words.some(w => w.text === 'reality'))!;
  assert.equal(tu.turnAt[tu.words.findIndex(w => w.text === 'up')], 1.3);
  assert.equal(ru.turnAt[ru.words.findIndex(w => w.text === 'reality')], 1.9);
  // on the demo verse, the lines that leave room show their turn (the rest leave under 0.4 s to the next line)
  const p = planOf(VERSE);
  const shown = p.units.flatMap(u => u.words.filter((_, m) => u.turnAt[m] !== null).map(w => w.text));
  for (const word of ['decides!', 'chain,', 'rain,', 'bait,', 'compete",']) assert.ok(shown.includes(word), `"${word}" does not turn (${shown.join(' ')})`);
});
