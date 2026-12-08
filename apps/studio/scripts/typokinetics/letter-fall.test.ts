// letter-fall's tests: the conformance tests every style passes, then the style's own. The style's own measure what is
// drawn, frame by frame at 24, 30 and 60 fps: each letter's pose (poseAt: where it is, its turn, its tone and whether it
// stands, falls, rests or is thrown), the words that are readable (every letter standing at full tone), and the heap.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/letter-fall/options.ts';
import {
  BLAST_CAP,
  boxesAt,
  boxOf,
  coloursOf,
  contrast,
  drawnAt,
  FLOOR_SIZE,
  HEAP_TONE,
  KEY,
  LATE,
  luminance,
  MAX_EARLY,
  plan,
  poseAt,
  resolve,
  SINK,
  TURN_MIN,
  WHOLE,
  wordReadable,
  type StylePlan,
} from '../../src/typokinetics/letter-fall/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

/** The member → setting table: one look a member clip that differs from the default (the examples f5b867ae6fdf, 4527719dff7b). */
const VARIANTS: Record<string, unknown>[] = [
  // 869be87b4053: a stack of words drops dead into a tight pile on a poster (no paper texture)
  { bounce: 0, gravity: 1.4 },
  // c0ebca194d3a: letters drop from above one by one and land in order (no turning red disc, no 3D)
  { enter: 'drop' },
  // ffb2df354d0d and 0404c77fc5cd: the words are blasted at the viewer (no 3D shards, no cubes, no camera lunge)
  { blast: true },
  // the pile off with a lively bounce: letters fall out through the floor and nothing collects
  { pile: false, bounce: 1 },
];

conform('letter-fall', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS_LIST = [24, 30, 60];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const WIDE: Region = { x: 0, y: 700, width: 1920, height: 300 };
const manifestOf = (duration: number, lyrics: LyricLine[] = [], beats: { t: number; strength: number }[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

/** A line with its words at the given starts, each sung for 90 % of the gap to the next (the last for `last`). */
const timedLine = (id: string, starts: number[], texts: string[], last = 0.3, html?: string): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i % texts.length], start: s, end: i + 1 < starts.length ? s + 0.9 * (starts[i + 1] - s) : s + last }));
  return { id, text: words.map(w => w.text).join(' '), start: starts[0], end: words.at(-1)!.end, words, ...(html && { metadata: { htmlText: html } }) } as LyricLine;
};
const TEXTS = ['falling', 'down', 'the', 'stairs', 'into', 'night', 'and', 'over', 'again'];

/** A fast verse: lines of 4 to 6 words 0.2 to 0.4 s apart, each next line 0.15 s after the last word. */
const fastVerse = (): LyricLine[] => {
  const lines: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < 12; i++) {
    const n = 4 + (i % 3);
    const starts = Array.from({ length: n }, (_, k) => t + k * (0.2 + 0.1 * ((i + k) % 3)));
    lines.push(timedLine(`f${i}`, starts, TEXTS.slice(i % 4)));
    t = starts.at(-1)! + 0.15 + 0.2;
  }
  return lines;
};
/** Back-to-back lines at 0.12 s a word, each next line 0.03 s after the last word. */
const backToBack = (): LyricLine[] => {
  const lines: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < 10; i++) {
    const starts = Array.from({ length: 5 }, (_, k) => t + k * 0.12);
    lines.push(timedLine(`b${i}`, starts, TEXTS.slice(i % 3), 0.12));
    t = starts.at(-1)! + 0.12 + 0.03;
  }
  return lines;
};
/** A chant: two-word lines `gap` s apart. */
const chant = (gap: number, n = 20): LyricLine[] => Array.from({ length: n }, (_, i) => timedLine(`c${i}`, [1 + i * gap, 1 + i * gap + gap / 2], ['hey', 'ho'], gap / 2 - 0.02));
/** One-word lines `gap` s apart. */
const oneWords = (gap: number, n = 20): LyricLine[] => Array.from({ length: n }, (_, i) => timedLine(`o${i}`, [1 + i * gap], ['go'], gap * 0.9));

const planOf = (lines: LyricLine[], options: unknown = {}, fps = 30, region: Region = REGION, manifest?: Manifest) => {
  const end = Math.max(...lines.map(l => l.end)) + 6;
  return plan({ lines, region, options: optionsOf(options), manifest: manifest ?? manifestOf(end), fps, measure: STAND_IN_MEASURE });
};
const endOf = (p: StylePlan) => Math.max(...p.letters.map(l => (Number.isFinite(l.gone) ? l.gone : l.r + 5))) + 0.5;
const textOf = (p: StylePlan, u: number) => p.units[u].words.map(i => p.words[i].text).join(' ');

/** Per unit, from the frames drawn: its first drawn frame, each word's first readable frame, and how long it was readable whole. */
const drawnOf = (p: StylePlan, fps: number) => {
  const end = endOf(p);
  const out = p.units.map(() => ({ first: Infinity, read: new Map<number, number>(), whole: 0, lastRead: -Infinity }));
  for (let f = 0; f < end * fps; f++) {
    const t = f / fps;
    for (const { l } of drawnAt(p, t)) out[l.unit].first = Math.min(out[l.unit].first, t);
    p.units.forEach((u, ix) => {
      if (t < u.first - 0.5 || t > u.x + 1.5) return;
      let all = true;
      for (const w of u.words) {
        if (wordReadable(p, w, t)) {
          if (!out[ix].read.has(w)) out[ix].read.set(w, t);
        } else all = false;
      }
      if (all) {
        out[ix].whole += 1 / fps;
        out[ix].lastRead = t;
      }
    });
  }
  return out;
};

/** The reading bars, measured on drawn frames: readable within LATE of being sung, never more than MAX_EARLY before, whole 0.25 s. */
const checkReading = (p: StylePlan, fps: number, label: string, wholeBar = WHOLE) => {
  const frame = 1 / fps;
  const d = drawnOf(p, fps);
  p.units.forEach((u, ix) => {
    const name = `${label} ${fps} fps "${textOf(p, ix)}"`;
    for (const w of u.words) {
      const at = d[ix].read.get(w);
      const sung = p.words[w].start;
      assert.ok(at !== undefined, `${name}: "${p.words[w].text}" is never readable`);
      assert.ok(at! <= sung + LATE + 1e-6, `${name}: "${p.words[w].text}" readable at ${at!.toFixed(3)}, sung ${sung.toFixed(3)}`);
      assert.ok(at! >= sung - MAX_EARLY - 1e-6, `${name}: "${p.words[w].text}" readable at ${at!.toFixed(3)}, ${(sung - at!).toFixed(3)} s before it is sung`);
    }
    // the unit's first letter is drawn within LATE of its first word, either way
    const sung = p.words[u.words[0]].start;
    assert.ok(d[ix].first <= sung + LATE + 1e-6 && d[ix].first >= sung - LATE - frame - 1e-6, `${name}: first drawn at ${d[ix].first.toFixed(3)}, sung ${sung.toFixed(3)}`);
    assert.ok(d[ix].whole >= wholeBar - frame - 1e-6, `${name}: whole for ${d[ix].whole.toFixed(3)} s`);
  });
};

test('letter-fall: options out of range, of the wrong kind or unknown fall back to the defaults', () => {
  assert.deepEqual(resolve({ gravity: 9, bounce: -1, pile: 'yes', blast: 1, enter: 'fly' }), DEFAULTS);
  assert.deepEqual(resolve({ gravity: 2, bounce: 1, pile: false, blast: true, enter: 'drop' }), { gravity: 2, bounce: 1, pile: false, blast: true, enter: 'drop' });
  assert.deepEqual(resolve({ gravity: 0.49 }).gravity, DEFAULTS.gravity);
});

test('letter-fall: each look gives a different plan', () => {
  const lines = [...fastVerse().slice(0, 4), ...chant(2, 3).map(l => ({ ...l, start: l.start + 9, end: l.end + 9, words: l.words.map(w => ({ ...w, start: w.start + 9, end: w.end + 9 })) }))];
  const poses = (o: unknown) => {
    const p = planOf(lines, o);
    return JSON.stringify([0.5, 1, 2, 3, 4, 5, 6, 10.5, 11, 12.5, 13].map(t => drawnAt(p, t).map(({ pose }) => [Math.round(pose.cx), Math.round(pose.cy), Math.round(pose.turn), pose.state])));
  };
  const seen = LOOKS.map(poses);
  assert.equal(new Set(seen).size, LOOKS.length);
});

for (const [name, lines] of [
  ['a fast verse (words 0.2 to 0.4 s apart)', fastVerse()],
  ['back-to-back lines at 0.12 s a word', backToBack()],
  ['a chant of two-word lines 0.5 s apart', chant(0.5)],
  ['a slow verse (words 0.7 s apart)', [timedLine('s1', [1, 1.7, 2.4, 3.1], TEXTS), timedLine('s2', [4.2, 4.9, 5.6], TEXTS)]],
] as [string, LyricLine[]][])
  test(`letter-fall: ${name}: readable within 0.2 s, never 0.4 s early, first drawn within 0.2 s, whole 0.25 s on drawn frames, every look, 24/30/60 fps`, () => {
    for (const look of LOOKS) for (const fps of FPS_LIST) checkReading(planOf(lines, look, fps), fps, `${name} ${JSON.stringify(look)}`);
  });

test('letter-fall: lateness never grows over runs of 20 lines (chants of 0.25 and 0.3 s, one-word lines 0.2 and 0.3 s apart, the 0.12 s line)', () => {
  const runs: [string, LyricLine[]][] = [
    ['chant 0.25', chant(0.25)],
    ['chant 0.3', chant(0.3)],
    ['one word 0.2', oneWords(0.2)],
    ['one word 0.3', oneWords(0.3)],
    ['0.12 s a word', backToBack().concat(backToBack().map((l, i) => ({ ...l, id: `x${i}`, start: l.start + 7.8, end: l.end + 7.8, words: l.words.map(w => ({ ...w, start: w.start + 7.8, end: w.end + 7.8 })) })))],
  ];
  for (const [name, lines] of runs)
    for (const look of LOOKS)
      for (const fps of FPS_LIST) {
        const p = planOf(lines, look, fps);
        const d = drawnOf(p, fps);
        const late = p.units.map((u, ix) => d[ix].first - p.words[u.words[0]].start);
        for (const [ix, l] of late.entries()) assert.ok(l <= LATE + 1e-6, `${name} ${JSON.stringify(look)} ${fps} fps: unit ${ix} first drawn ${l.toFixed(3)} s late`);
        assert.ok(late.at(-1)! <= late[Math.min(2, late.length - 1)] + 1 / fps + 1e-6, `${name} ${JSON.stringify(look)} ${fps} fps: the last unit is later than the third (${late.map(x => x.toFixed(2)).join(' ')})`);
        checkReading(p, fps, `${name} ${JSON.stringify(look)}`);
      }
});

test("letter-fall: no letter lets go inside its unit's reading time, nor before the unit's last word is sung", () => {
  for (const look of LOOKS)
    for (const lines of [fastVerse(), chant(0.5), backToBack()]) {
      const p = planOf(lines, look);
      for (const l of p.letters) {
        const u = p.units[l.unit];
        assert.ok(l.r >= u.whole + WHOLE - 1 / 30 - 1e-6, `${JSON.stringify(look)} "${textOf(p, l.unit)}": "${l.ch}" lets go ${(l.r - u.whole).toFixed(3)} s after the unit is whole`);
        assert.ok(l.r >= p.words[u.words.at(-1)!].start - 1e-6, `"${textOf(p, l.unit)}": "${l.ch}" lets go before the last word is sung`);
      }
    }
});

test('letter-fall: the same frame draws the same picture whatever frame came before, at 24, 30 and 60 fps', () => {
  for (const fps of FPS_LIST) {
    const lines = fastVerse();
    const a = planOf(lines, {}, fps);
    const n = Math.round(6.3 * fps);
    for (let f = 0; f < n; f++) drawnAt(a, f / fps);
    const after = JSON.stringify(drawnAt(a, n / fps).map(x => x.pose));
    const direct = JSON.stringify(drawnAt(planOf(lines, {}, fps), n / fps).map(x => x.pose));
    assert.equal(after, direct);
  }
});

test('letter-fall: a letter at rest never moves except by the heap sinking (straight down, at most SINK sizes a second)', () => {
  for (const fps of FPS_LIST) {
    const p = planOf([...fastVerse(), ...chant(0.5).map(l => ({ ...l, id: `k${l.id}`, start: l.start + 30, end: l.end + 30, words: l.words.map(w => ({ ...w, start: w.start + 30, end: w.end + 30 })) }))], {}, fps);
    const prev = new Map<object, { cx: number; cy: number; turn: number }>();
    for (let f = 0; f < endOf(p) * fps; f++) {
      const t = f / fps;
      const now = new Map<object, { cx: number; cy: number; turn: number }>();
      for (const { l, pose } of drawnAt(p, t)) {
        if (pose.state !== 'rest') continue;
        now.set(l, pose);
        const was = prev.get(l);
        if (!was) continue;
        assert.equal(pose.cx, was.cx, `${fps} fps: a resting "${l.ch}" moves sideways at ${t.toFixed(3)}`);
        assert.equal(pose.turn, was.turn, `${fps} fps: a resting "${l.ch}" turns at ${t.toFixed(3)}`);
        const dy = pose.cy - was.cy;
        // the floor clearing sinks faster, still smoothly: at most the zone and a letter in CLEAR_SINK
        const most = Math.max(SINK * p.size, (p.floor - p.zoneTop + p.size) / 0.9) / fps;
        assert.ok(dy >= -1e-9 && dy <= most + 1e-6, `${fps} fps: a resting "${l.ch}" moves ${dy.toFixed(2)} px in a frame at ${t.toFixed(3)}`);
      }
      prev.clear();
      for (const [k, v] of now) prev.set(k, v);
    }
  }
});

/** Every frame of a song: the heap's letters inside its zone and under the cap, the live block above the zone, nothing three in reading order. */
const checkHeap = (p: StylePlan, fps: number, label: string) => {
  let most = 0;
  for (let f = 0; f < endOf(p) * fps; f++) {
    const t = f / fps;
    const drawn = drawnAt(p, t);
    const rest = drawn.filter(d => d.pose.state === 'rest');
    most = Math.max(most, rest.length);
    assert.ok(rest.length <= p.cap, `${label} ${fps} fps: ${rest.length} letters in the heap at ${t.toFixed(2)} (cap ${p.cap})`);
    for (const { l, pose } of rest) {
      const b = boxOf(p, l, pose);
      if (b) assert.ok(b.y >= p.zoneTop - 0.5, `${label} ${fps} fps: "${l.ch}" rests above the zone at ${t.toFixed(2)} (${b.y.toFixed(1)} < ${p.zoneTop.toFixed(1)})`);
      // fallen letters are at the heap's tone
      assert.ok(pose.alpha <= HEAP_TONE + 1e-9, `${label}: a resting letter at full tone`);
    }
    for (const { l, pose } of drawn)
      if (pose.state === 'stand' || pose.state === 'drop') {
        const b = boxOf(p, l, pose);
        if (b) assert.ok(b.y + b.h <= p.zoneTop + 1e-6, `${label} ${fps} fps: the live "${l.ch}" reaches into the heap's zone at ${t.toFixed(2)}`);
        assert.ok(l.size >= FLOOR_SIZE * Math.min(p.region.width, p.region.height) - 1e-6, `${label}: "${l.ch}" is drawn at ${l.size.toFixed(1)} px, under the floor`);
      }
  }
  return most;
};

test('letter-fall: the heap stays in its zone and under its cap, the live line never reaches the zone, the size floor holds (three regions, every look)', () => {
  for (const region of [REGION, SMALL, WIDE])
    for (const look of LOOKS) {
      const p = planOf([...fastVerse(), ...backToBack().map(l => ({ ...l, id: `z${l.id}`, start: l.start + 40, end: l.end + 40, words: l.words.map(w => ({ ...w, start: w.start + 40, end: w.end + 40 })) }))], look, 30, region);
      checkHeap(p, 30, `${JSON.stringify(region)} ${JSON.stringify(look)}`);
    }
});

test('letter-fall: neighbouring fallen letters of a line rest turned opposite ways, each at least 30° off upright, so no three read in order', () => {
  const p = planOf(fastVerse());
  const byLine = new Map<number, typeof p.letters>();
  for (const l of p.letters) if (l.mode === 'fall') byLine.set(p.words[l.word].lineIx, [...(byLine.get(p.words[l.word].lineIx) ?? []), l]);
  for (const ls of byLine.values()) {
    ls.sort((a, b) => a.k - b.k);
    for (let i = 0; i < ls.length; i++) {
      assert.ok(Math.abs(ls[i].turn) >= TURN_MIN - 1e-9 && Math.abs(ls[i].turn) <= 180);
      if (i) assert.ok(Math.sign(ls[i].turn) !== Math.sign(ls[i - 1].turn), `"${ls[i - 1].ch}${ls[i].ch}" rest turned the same way`);
    }
  }
});

test('letter-fall: a heap fills and the letters land on each other: on a verse, a dozen or more letters lie in it, some above the floor row', () => {
  const p = planOf([...fastVerse(), ...fastVerse().map(l => ({ ...l, id: `y${l.id}`, start: l.start + 18, end: l.end + 18, words: l.words.map(w => ({ ...w, start: w.start + 18, end: w.end + 18 })) }))]);
  const rest = drawnAt(p, 30).filter(d => d.pose.state === 'rest');
  assert.ok(rest.length >= 12, `${rest.length} letters in the heap`);
  assert.ok(rest.some(d => d.l.hb > 0), 'no letter lies on another');
});

test('letter-fall: in a long gap the heap sinks away and nothing is left within 2 s of the last line; nothing on the last frame', () => {
  for (const look of LOOKS)
    for (const fps of FPS_LIST) {
      const lines = [...fastVerse().slice(0, 5), timedLine('after', [40, 40.4], ['after', 'gap'])];
      const lastEnd = Math.max(...lines.slice(0, 5).map(l => l.end));
      const p = planOf(lines, look, fps, REGION, manifestOf(42));
      for (let t = lastEnd + 2; t < 39.5; t += 0.25) assert.deepEqual(boxesAt(p, t), [], `${JSON.stringify(look)} ${fps} fps: drawn at ${t.toFixed(2)}`);
      assert.deepEqual(boxesAt(p, 42 - 1 / fps), [], `${JSON.stringify(look)} ${fps} fps: drawn on the last frame`);
    }
});

test('letter-fall: a marked word stands while the rest of its line falls, and falls last', () => {
  const p = planOf([timedLine('h', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.4, 'hold <b>the</b> line'), timedLine('n', [6, 6.3], ['next', 'one'])]);
  const hero = p.letters.filter(l => l.hero);
  const rest = p.letters.filter(l => !l.hero && l.unit === hero[0].unit);
  assert.ok(hero.length && rest.length);
  const lastRest = Math.max(...rest.map(l => l.r));
  assert.ok(Math.min(...hero.map(l => l.r)) >= lastRest + 0.3, 'the marked word falls with the rest');
  const t = lastRest + 0.15;
  assert.ok(wordReadable(p, hero[0].word, t), 'the marked word is not standing after the rest let go');
  assert.ok(hero.every(l => l.key), 'the marked word is not in the key colour');
  assert.ok(rest.every(l => !l.key), 'an unmarked word takes the key colour');
});

test('letter-fall: the key colour arrives at most 3 times a second', () => {
  const lines = Array.from({ length: 16 }, (_, i) => timedLine(`k${i}`, [1 + i * 0.25], ['hit'], 0.2, '<b>hit</b>'));
  const p = planOf(lines);
  const arrivals = [...new Set(p.letters.filter(l => l.key).map(l => l.word))].map(w => Math.min(...p.letters.filter(l => l.word === w).map(l => l.whole))).sort((a, b) => a - b);
  for (let i = 0; i < arrivals.length; i++) assert.ok(arrivals.filter(t => t >= arrivals[i] && t < arrivals[i] + 1).length <= 3, `more than 3 key arrivals in the second from ${arrivals[i].toFixed(2)}`);
  assert.equal(coloursOf().hero, KEY);
  assert.notEqual(coloursOf({ word: '#ffffff', hero: '#ffffff' }).hero.toLowerCase(), '#ffffff');
});

test('letter-fall: the handover: an old letter is at the heap tone and turned before a new letter is drawn in the line', () => {
  for (const look of LOOKS)
    for (const fps of FPS_LIST)
      for (const lines of [fastVerse(), backToBack(), chant(0.5)]) {
        const p = planOf(lines, look, fps);
        for (let u = 1; u < p.units.length; u++) {
          const first = Math.min(...p.letters.filter(l => l.unit === u).map(l => l.appear));
          for (const l of p.letters.filter(x => x.unit === u - 1)) {
            const pose = poseAt(p, l, first);
            if (!pose) continue;
            assert.ok(pose.state !== 'stand' && pose.state !== 'drop', `${JSON.stringify(look)} ${fps} fps: "${l.ch}" of "${textOf(p, u - 1)}" still stands as "${textOf(p, u)}" arrives`);
            const left = pose.cy - l.y >= l.size * 0.75;
            const toned = pose.state === 'blast' || (pose.alpha <= HEAP_TONE + 1e-6 && Math.abs(pose.turn) >= 5);
            assert.ok(left || toned, `${JSON.stringify(look)} ${fps} fps: "${l.ch}" of "${textOf(p, u - 1)}" is at ${pose.alpha.toFixed(2)} tone, turned ${pose.turn.toFixed(1)}° as "${textOf(p, u)}" arrives`);
          }
        }
      }
});

test('letter-fall: with the pile off nothing ever rests, and nothing collects', () => {
  const p = planOf(fastVerse(), { pile: false, bounce: 1 });
  for (let t = 0; t < endOf(p); t += 1 / 30) assert.ok(drawnAt(p, t).every(d => d.pose.state !== 'rest'), `a letter rests at ${t.toFixed(2)}`);
});

test('letter-fall: the blast: at most 2 start in any second, thrown letters are gone before the next unit is drawn and never cover a live word', () => {
  for (const lines of [fastVerse(), chant(0.5), chant(2), backToBack()])
    for (const fps of FPS_LIST) {
      const p = planOf(lines, { blast: true }, fps);
      const starts = p.units.filter(u => u.mode === 'blast').map(u => u.r);
      assert.ok(starts.length, 'no unit is blasted');
      for (const s of starts) assert.ok(starts.filter(x => x >= s && x < s + 1).length <= BLAST_CAP, `more than ${BLAST_CAP} blasts in the second from ${s.toFixed(2)}`);
      for (let t = 0; t < endOf(p); t += 1 / fps) {
        const drawn = drawnAt(p, t);
        const thrown = drawn.filter(d => d.pose.state === 'blast');
        if (thrown.length) assert.ok(!drawn.some(d => (d.pose.state === 'stand' || d.pose.state === 'drop') && d.l.unit !== thrown[0].l.unit), `${fps} fps: a thrown letter over a live word at ${t.toFixed(2)}`);
      }
    }
  // a chant with room blasts every line, a fast one drops the lines it has no room to blast
  assert.ok(planOf(chant(2), { blast: true }).units.every(u => u.mode === 'blast'));
});

test("letter-fall: enter 'drop': a word's letters drop in from above and land in order, landed within 0.2 s of the word being sung", () => {
  const p = planOf(fastVerse(), { enter: 'drop' });
  let dropped = 0;
  for (let w = 0; w < p.words.length; w++) {
    const ls = p.letters.filter(l => l.word === w).sort((a, b) => a.x - b.x || a.y - b.y);
    for (let i = 1; i < ls.length; i++) if (ls[i].y === ls[i - 1].y) assert.ok(ls[i].whole >= ls[i - 1].whole - 1e-9, `"${p.words[w].text}" lands out of order`);
    assert.ok(Math.max(...ls.map(l => l.whole)) <= p.words[w].start + LATE + 1e-6);
    if (ls[0].whole - ls[0].appear < 1e-6) continue;
    dropped++;
    const mid = poseAt(p, ls[0], (ls[0].appear + ls[0].whole) / 2);
    assert.ok(mid && mid.cy < ls[0].y && mid.state === 'drop');
  }
  assert.ok(dropped >= p.words.length / 2, 'most words of a verse at 0.3 s a word drop in');
});

test('letter-fall: with beats, a line lets go on a strong beat near its end, inside the reading bars', () => {
  const lines = [timedLine('a', [1, 1.3, 1.6], TEXTS, 0.4), timedLine('b', [4, 4.3], TEXTS, 0.4)];
  const bare = planOf(lines);
  const r0 = bare.units[0].r;
  const beat = r0 + 0.1;
  const p = planOf(lines, {}, 30, REGION, manifestOf(10, [], [{ t: beat, strength: 1 }, { t: r0 - 0.6, strength: 0.1 }]));
  assert.ok(Math.abs(p.units[0].r - beat) < 1e-9, `lets go at ${p.units[0].r.toFixed(3)}, the beat is at ${beat.toFixed(3)}`);
  checkReading(p, 30, 'with beats');
});

test('letter-fall: the words hold on any picture: a light fill with a dark edge, and the heap dimmer than the live line', () => {
  const c = coloursOf();
  const black = 0;
  const grey = luminance('#808080');
  const white = 1;
  // the fill carries a dark picture, the edge a light one, and on mid grey one of them stands 3:1 or more
  assert.ok(contrast(luminance(c.word), black) >= 15);
  assert.ok(contrast(luminance(c.edge), white) >= 15);
  assert.ok(Math.max(contrast(luminance(c.word), grey), contrast(luminance(c.edge), grey)) >= 3);
  // the heap: the live colour at HEAP_TONE over black
  const heap = luminance(c.word) * HEAP_TONE;
  assert.ok(contrast(luminance(c.word), heap) >= 1.8);
  assert.equal(coloursOf({ word: '#101010', hero: '#ff0000' }).edge, '#f2f2f2');
});

// The demo song's timing (line starts, ends and word starts) and sections: the parts of a score are planned on it.
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('letter-fall: the whole demo song at 24, 30 and 60 fps: the reading bars on drawn frames, the heap in its zone, nothing on the last frame', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    assert.ok(p.words.length > 500);
    checkReading(p, fps, 'demo');
    const most = checkHeap(p, fps, 'demo');
    assert.ok(most >= 20, `at most ${most} letters ever lie in the heap`);
    assert.deepEqual(boxesAt(p, demo!.audio.duration - 1 / fps), []);
  }
});

test('letter-fall: the demo song split into parts with splitByScore at 24, 30 and 60 fps: at most 2 frames of two parts drawing together, the heap included', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  const scores = [
    { default: 'letter-fall', chorus: ['letter-fall', { blast: true }], chant: ['letter-fall', { enter: 'drop' }] },
    { default: 'letter-fall', verse: ['letter-fall', { pile: false }], bridge: ['letter-fall', { gravity: 2 }] },
  ];
  for (const fps of FPS_LIST)
    for (const score of scores) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parts = splitByScore(demo!.lyrics, demo!.sections, score as any, ['letter-fall']).map(part =>
        plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE }),
      );
      assert.ok(parts.length >= 2);
      let together = 0;
      for (let i = 0; i < demo!.audio.duration * fps; i++) {
        const t = i / fps;
        together = parts.filter(p => drawnAt(p, t).length).length > 1 ? together + 1 : 0;
        assert.ok(together <= 2, `${fps} fps: two parts draw together for ${together} frames at ${t.toFixed(2)} s`);
      }
      // each part is still read: every word readable at some frame
      for (const p of parts) {
        const d = drawnOf(p, fps);
        p.units.forEach((u, ix) => u.words.forEach(w => assert.ok(d[ix].read.has(w), `${fps} fps: "${p.words[w].text}" is never readable`)));
      }
    }
  // with no other part (the conformance manifest) nothing is bound
  const alone = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: { ...demo!, lyrics: [] }, fps: 30, measure: STAND_IN_MEASURE });
  const all = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
  assert.deepEqual(
    all.units.map(u => [u.first, u.r]),
    alone.units.map(u => [u.first, u.r]),
  );
});
