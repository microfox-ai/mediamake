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
  inPlace,
  KEY,
  LATE,
  luminance,
  markedOf,
  MAX_EARLY,
  plan,
  poseAt,
  resolve,
  SINK,
  TONE,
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
/** The demo's own region: the black space right of the subject. */
const DEMO_REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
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

type Drawn = ReturnType<typeof drawnAt>[number];
/**
 * Runs in reading order among drawn letters: consecutive letters of one line (k, k+1, …) left to right, their centres
 * within 0.6 of the size of one height. The longest run, and whether some three of a run are all under 30° of turn and
 * all at least `after` s past letting go (a run that reads as a word).
 */
const runsOf = (p: StylePlan, drawn: Drawn[], t: number, after = 0.1) => {
  const byLine = new Map<number, Drawn[]>();
  for (const d of drawn) {
    const li = p.words[d.l.word].lineIx;
    byLine.set(li, [...(byLine.get(li) ?? []), d]);
  }
  let longest = 0;
  let reads = false;
  for (const g of byLine.values()) {
    g.sort((a, b) => a.l.k - b.l.k);
    let from = 0;
    for (let i = 0; i < g.length; i++) {
      if (i > from && !(g[i].l.k === g[i - 1].l.k + 1 && g[i].pose.cx > g[i - 1].pose.cx)) from = i;
      // shrink the run from its start until its heights lie within 0.6 of the size
      const span = () => {
        const ys = g.slice(from, i + 1).map(d => d.pose.cy);
        return Math.max(...ys) - Math.min(...ys);
      };
      while (from < i && span() > 0.6 * g[i].l.size) from++;
      longest = Math.max(longest, i - from + 1);
      if (i - from >= 2) {
        const three = g.slice(i - 2, i + 1);
        if (three.every(d => Math.abs(d.pose.turn) < 30 && t - d.l.r >= after - 1e-9)) reads = true;
      }
    }
  }
  return { longest, reads };
};

/** Whether two drawn letters' boxes overlap (by more than a pixel each way). */
const overlap = (p: StylePlan, a: Drawn, b: Drawn) => {
  const A = boxOf(p, a.l, a.pose);
  const B = boxOf(p, b.l, b.pose);
  return !!A && !!B && Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) > 1 && Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) > 1;
};

/**
 * The handover as a viewer sees it, on every drawn frame: where a letter of a unit stands (or drops in), every letter of
 * an earlier unit drawn in the same place has left its row by half the size, or is at the heap's tone and turned 30°.
 */
const checkHandover = (p: StylePlan, fps: number, label: string, end = endOf(p)) => {
  for (let f = 0; f < end * fps; f++) {
    const t = f / fps;
    const drawn = drawnAt(p, t);
    const live = drawn.filter(d => d.pose.state === 'stand' || d.pose.state === 'drop');
    for (const n of live)
      for (const o of drawn) {
        if (o.l.unit >= n.l.unit || o.pose.state === 'rest' || !overlap(p, n, o)) continue;
        const left = o.pose.cy - o.l.y >= 0.5 * o.l.size;
        const toned = o.pose.state !== 'stand' && o.pose.state !== 'drop' && o.pose.alpha <= HEAP_TONE + 1e-6 && Math.abs(o.pose.turn) >= 30;
        assert.ok(left || toned, `${label} ${fps} fps at ${t.toFixed(3)}: "${o.l.ch}" of "${textOf(p, o.l.unit)}" (${o.pose.state}, tone ${o.pose.alpha.toFixed(2)}, turned ${o.pose.turn.toFixed(1)}°) where "${n.l.ch}" of "${textOf(p, n.l.unit)}" is drawn`);
      }
  }
};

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
        // a unit may take GIVE of the next one's lead for its leave (never two in a row), so lateness may alternate; it never builds up
        const early = Math.max(...late.slice(1, 6));
        assert.ok(Math.max(...late.slice(-5)) <= early + 1 / fps + 1e-6, `${name} ${JSON.stringify(look)} ${fps} fps: the last units are later than the first (${late.map(x => x.toFixed(2)).join(' ')})`);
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

test('letter-fall: where a unit has STAGGER + TONE before the next is drawn, its letters let go one by one over 0.3 s or more (seeded, left to right)', () => {
  for (const fps of FPS_LIST) {
    const p = planOf([timedLine('s1', [1, 1.7, 2.4, 3.1], TEXTS), timedLine('s2', [4.6, 5.3, 6.0], TEXTS), ...chant(2, 3).map(l => ({ ...l, start: l.start + 9, end: l.end + 9, words: l.words.map(w => ({ ...w, start: w.start + 9, end: w.end + 9 })) }))], {}, fps);
    let roomy = 0;
    p.units.forEach((u, ix) => {
      const ls = p.letters.filter(l => l.unit === ix && !l.held);
      const next = p.letters.filter(l => l.unit === ix + 1);
      if (ls.length < 3 || !next.length || Math.min(...next.map(l => l.appear)) - u.r < 0.35 + TONE - 1e-6) return;
      roomy++;
      const rs = ls.map(l => l.r);
      assert.ok(Math.max(...rs) - Math.min(...rs) >= 0.3 - 1e-6, `${fps} fps "${textOf(p, ix)}": its letters let go over ${(Math.max(...rs) - Math.min(...rs)).toFixed(3)} s`);
      const first = ls.reduce((a, b) => (a.r <= b.r ? a : b));
      const last = ls.reduce((a, b) => (a.r >= b.r ? a : b));
      assert.ok(first.x < last.x, 'the release does not run left to right');
    });
    assert.ok(roomy >= 3, `${roomy} units with room`);
  }
});

test('letter-fall: the size floor holds and nothing runs off the region: three rows, and lines with no spaces (the row breaks inside the word), at 300×200, 500×300 and the demo region', () => {
  const long = 'Supercalifragilisticexpialidoc';
  const longer = long + long + 'ious';
  for (const region of [SMALL, { x: 100, y: 100, width: 500, height: 300 }, DEMO_REGION])
    for (const lines of [
      [timedLine('three', [1, 1.2, 1.4, 1.6, 1.8, 2.0], ['a', 'much', 'longer', 'line', 'than', 'usual'], 0.4)],
      [timedLine('nospace', [1], [long], 1)],
      [timedLine('nospace2', [1], [longer], 1)],
    ]) {
      const p = planOf(lines, {}, 30, region);
      const floor = FLOOR_SIZE * Math.min(region.width, region.height);
      assert.equal(p.letters.map(l => l.ch).join(''), lines[0].text.replace(/\s+/g, ''), 'letters lost');
      for (const l of p.letters) {
        assert.ok(l.size >= floor - 1e-6, `${JSON.stringify(region)} "${lines[0].text}": drawn at ${l.size.toFixed(2)} px, under the floor ${floor.toFixed(2)}`);
        assert.ok(l.x - l.w / 2 >= region.x - 0.5 && l.x + l.w / 2 <= region.x + region.width + 0.5, `${JSON.stringify(region)} "${lines[0].text}": "${l.ch}" runs off the region`);
        assert.ok(l.y + l.size / 2 <= p.zoneTop + 1e-6, `${JSON.stringify(region)}: "${l.ch}" stands in the heap's zone`);
      }
      for (const w of p.words.keys()) assert.ok(drawnOf(p, 30).some(d => d.read.has(w)), `${JSON.stringify(region)}: "${p.words[w].text}" is never readable`);
    }
});

test('letter-fall: the heap cap binds: a dense song in a narrow tall region never has more than the cap resting, and comes near it', () => {
  const lines: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < 40; i++) {
    lines.push(timedLine(`d${i}`, [0, 0.25, 0.5, 0.75].map(x => t + x), TEXTS.slice(i % 5), 0.22));
    t += 1.05;
  }
  const p = planOf(lines, {}, 30, { x: 0, y: 0, width: 400, height: 1080 });
  const most = checkHeap(p, 30, 'narrow');
  assert.ok(most >= 0.75 * p.cap, `at most ${most} letters rest (cap ${p.cap})`);
});

test('letter-fall: no three letters of a line lie or fly in reading order at one height all under 30° (from 0.1 s after letting go), on drawn frames; fallen letters rest at least TURN_MIN off upright', () => {
  for (const look of LOOKS)
    for (const fps of FPS_LIST)
      for (const lines of [fastVerse(), backToBack(), chant(0.5)]) {
        const p = planOf(lines, look, fps);
        for (let f = 0; f < endOf(p) * fps; f++) {
          const t = f / fps;
          const moved = drawnAt(p, t).filter(d => d.pose.state !== 'stand' && d.pose.state !== 'drop');
          assert.ok(!runsOf(p, moved, t).reads, `${JSON.stringify(look)} ${fps} fps: three letters read in order at ${t.toFixed(3)}`);
        }
        for (const l of p.letters) if (l.mode === 'fall') assert.ok(Math.abs(l.turn) >= TURN_MIN - 1e-9 && Math.abs(l.turn) <= 180);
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

/** When a later unit's letter is first drawn in a letter's place (inPlace). */
const neededAt = (p: StylePlan, l: StylePlan['letters'][number]) => {
  let need = Infinity;
  for (const o of p.letters)
    if (o.unit > l.unit && inPlace(l, o)) need = Math.min(need, o.appear);
  return need;
};

/** Per unit with a marked and an unmarked word: when the rest has let go, when the marked word lets go, when its place is needed. */
const heroesOf = (p: StylePlan) =>
  p.units.flatMap((u, ix) => {
    const ls = p.letters.filter(l => l.unit === ix);
    const hero = ls.filter(l => l.hero);
    const rest = ls.filter(l => !l.hero);
    if (!hero.length || !rest.length || u.mode !== 'fall') return [];
    const restEnd = Math.max(...rest.map(l => l.r));
    return [{ ix, hero, restEnd, heroR: Math.min(...hero.map(l => l.r)), need: Math.min(...hero.map(neededAt.bind(null, p))) }];
  });

test('letter-fall: a marked word stands on after the rest of its line where its place is free 0.5 s, falls last, and never stands where a later line is drawn', () => {
  for (const fps of FPS_LIST) {
    // room: the next line is short and leaves the marked word's place free
    const p = planOf([timedLine('h', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.4, 'hold the <b>line</b>'), timedLine('n', [2.6, 2.9], ['go', 'on'])], {}, fps);
    const [h] = heroesOf(p);
    assert.ok(h && h.need - h.restEnd >= 0.5, 'the case has no room');
    assert.ok(h.heroR >= h.restEnd + 0.2 - 1e-6, `${fps} fps: the marked word lets go ${(h.heroR - h.restEnd).toFixed(3)} s after the rest`);
    assert.ok(wordReadable(p, h.hero[0].word, h.restEnd + 0.15), 'the marked word is not standing after the rest let go');
    assert.ok(h.hero.every(l => l.key), 'the marked word is not in the key colour');
    assert.ok(p.letters.filter(l => !l.hero).every(l => !l.key), 'an unmarked word takes the key colour');
    // no room: the next line takes the place at once, and the marked word falls with its line
    const q = planOf([timedLine('h', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.2, 'hold <b>the</b> line'), timedLine('n', [2.1, 2.3, 2.5], ['next', 'big', 'one'])], {}, fps);
    for (const x of heroesOf(q)) assert.ok(x.heroR <= x.need - TONE + 1e-6, 'the marked word stands where the next line is drawn');
  }
});

test('letter-fall: only a marked word takes the key colour, not an unmarked repeat of its text', () => {
  assert.deepEqual(markedOf('go <b>go</b> go', ['go', 'go', 'go']), [false, true, false]);
  assert.deepEqual(markedOf('<b>Go!</b> go', ['Go!', 'go']), [true, false]);
  assert.deepEqual(markedOf('so <b>bright</b>', ['so', 'very', 'bright', 'bright']), [false, false, true, false]);
  const p = planOf([timedLine('r', [1, 1.4, 1.8], ['go', 'go', 'go'], 0.4, 'go <b>go</b> go')]);
  const keyed = [...new Set(p.letters.filter(l => l.key).map(l => l.word))];
  assert.deepEqual(keyed.map(w => p.words[w].start), [1.4]);
});

test('letter-fall: the key colour arrives at most 3 times a second', () => {
  const lines = Array.from({ length: 16 }, (_, i) => timedLine(`k${i}`, [1 + i * 0.25], ['hit'], 0.2, '<b>hit</b>'));
  const p = planOf(lines);
  const arrivals = [...new Set(p.letters.filter(l => l.key).map(l => l.word))].map(w => Math.min(...p.letters.filter(l => l.word === w).map(l => l.whole))).sort((a, b) => a - b);
  for (let i = 0; i < arrivals.length; i++) assert.ok(arrivals.filter(t => t >= arrivals[i] && t < arrivals[i] + 1).length <= 3, `more than 3 key arrivals in the second from ${arrivals[i].toFixed(2)}`);
  assert.equal(coloursOf().hero, KEY);
  assert.notEqual(coloursOf({ word: '#ffffff', hero: '#ffffff' }).hero.toLowerCase(), '#ffffff');
});

test('letter-fall: the handover on every drawn frame: an earlier letter where a new one is drawn has left its row by half the size or is at the heap tone and turned 30°', () => {
  for (const look of LOOKS)
    for (const fps of FPS_LIST)
      for (const lines of [fastVerse(), backToBack(), chant(0.5), chant(0.3), oneWords(0.3)]) checkHandover(planOf(lines, look, fps), fps, JSON.stringify(look));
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
const DEMO = ['typo-letter-fall', 'typo-comet-streak'].map(slug => path.join(os.homedir(), 'MediaMake', 'projects', slug, 'manifest.json')).find(f => fs.existsSync(f));
const demo = DEMO ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;


test('letter-fall: the whole demo song at 24, 30 and 60 fps: the reading bars on drawn frames, no letter lets go before its unit\'s last word is sung (the song\'s last line too), the heap in its zone, the handover, nothing on the last frame', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: demo!.lyrics, region: DEMO_REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    assert.ok(p.words.length > 500);
    checkReading(p, fps, 'demo');
    for (const l of p.letters) assert.ok(l.r >= p.words[p.units[l.unit].words.at(-1)!].start - 1e-6, `${fps} fps: "${l.ch}" of "${textOf(p, l.unit)}" lets go at ${l.r.toFixed(3)}, before its last word is sung`);
    const most = checkHeap(p, fps, 'demo');
    assert.ok(most >= 20, `at most ${most} letters ever lie in the heap`);
    checkHandover(p, fps, 'demo', demo!.audio.duration);
    assert.deepEqual(boxesAt(p, demo!.audio.duration - 1 / fps), []);
  }
});

test('letter-fall: the whole demo song in every look that changes timing (drop, blast, pile off) at 24, 30 and 60 fps: the reading bars on drawn frames, and no letter lets go before its unit has stood whole 0.25 s less a frame (a unit that came late for the one before keeps its whole)', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const look of [{ enter: 'drop' }, { blast: true }, { pile: false, bounce: 1 }])
    for (const fps of FPS_LIST) {
      const p = plan({ lines: demo!.lyrics, region: DEMO_REGION, options: optionsOf(look), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      checkReading(p, fps, `demo ${JSON.stringify(look)}`);
      for (const l of p.letters)
        assert.ok(l.r >= p.units[l.unit].whole + WHOLE - 1 / fps - 1e-6, `${JSON.stringify(look)} ${fps} fps: "${l.ch}" of "${textOf(p, l.unit)}" lets go ${(l.r - p.units[l.unit].whole).toFixed(3)} s after it stands whole`);
    }
});

test('letter-fall: the demo song with blast at 24, 30 and 60 fps: a thrown letter never passes over a marked word of an earlier line still standing (it lets go when the throw starts)', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: demo!.lyrics, region: DEMO_REGION, options: optionsOf({ blast: true }), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    assert.ok(p.letters.some(l => l.held), 'no marked word stands on in the blast look');
    for (let f = 0; f < demo!.audio.duration * fps; f++) {
      const t = f / fps;
      const drawn = drawnAt(p, t);
      const thrown = drawn.filter(d => d.pose.state === 'blast');
      if (!thrown.length) continue;
      for (const h of drawn)
        if (h.l.hero && h.pose.state === 'stand')
          for (const x of thrown) assert.ok(x.l.unit <= h.l.unit || !overlap(p, x, h), `${fps} fps at ${t.toFixed(3)}: "${x.l.ch}" of "${textOf(p, x.l.unit)}" thrown over the standing marked "${p.words[h.l.word].text}"`);
    }
  }
});

/** Whether the resting letters lie in a line's reading order: three or more consecutive letters of a line, left to right, within 0.6 size of one height. */
const heapInOrder = (p: StylePlan, drawn: Drawn[], t: number) => runsOf(p, drawn.filter(d => d.pose.state === 'rest'), t, 0).longest >= 3;

test('letter-fall: a heap laid in a line\'s order is caught by the heap order check (the check can fail)', () => {
  const p = planOf(fastVerse());
  const t = endOf(p) - 1;
  const line = p.letters.filter(l => p.words[l.word].lineIx === p.words[p.letters[0].word].lineIx).slice(0, 5);
  const laidInOrder = line.map((l, k) => ({ l, pose: { ...poseAt(p, l, t), state: 'rest' as const, cx: 100 + k * l.size, cy: 900, turn: 40, alpha: HEAP_TONE } })) as unknown as Drawn[];
  assert.ok(heapInOrder(p, laidInOrder, t), 'five letters of a line at one height, left to right, are not caught');
  const shuffled = laidInOrder.map((d, k) => ({ ...d, pose: { ...d.pose, cx: 100 + ((k * 3) % 5) * d.l.size } })) as Drawn[];
  assert.ok(!heapInOrder(p, shuffled, t), 'letters out of order are caught');
});

test('letter-fall: the demo song at 24, 30 and 60 fps: a falling line is no longer a row (no three in order at one height under 30° from 0.1 s; five or more in order at one height in under a tenth of the airborne frames), and the heap never keeps a line\'s order (no three in order at one height on any heap frame)', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: demo!.lyrics, region: DEMO_REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    let air = 0;
    let five = 0;
    let heap = 0;
    let heapRuns = 0;
    for (let f = 0; f < demo!.audio.duration * fps; f++) {
      const t = f / fps;
      const drawn = drawnAt(p, t);
      const flying = drawn.filter(d => d.pose.state === 'fall' || d.pose.state === 'blast');
      if (flying.length) {
        air++;
        const r = runsOf(p, flying, t);
        assert.ok(!r.reads, `${fps} fps: three falling letters read in order at ${t.toFixed(3)}`);
        if (r.longest >= 5) five++;
      }
      if (drawn.some(d => d.pose.state === 'rest')) {
        heap++;
        if (heapInOrder(p, drawn, t)) heapRuns++;
      }
    }
    assert.ok(five < 0.1 * air, `${fps} fps: five or more in a row in ${((100 * five) / air).toFixed(1)} % of airborne frames`);
    assert.ok(heap > 0.5 * demo!.audio.duration * fps, `${fps} fps: a heap on only ${heap} frames`);
    assert.equal(heapRuns, 0, `${fps} fps: the heap keeps a line's order (3 in a row at one height) on ${heapRuns} of ${heap} frames`);
  }
});

test('letter-fall: the demo song: where a marked word\'s place is free 0.5 s after its line lets go, it stands 0.2 s more; it never stands where a later line is drawn', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  const p = plan({ lines: demo!.lyrics, region: DEMO_REGION, options: optionsOf({}), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
  const hs = heroesOf(p);
  const roomy = hs.filter(h => h.need - h.restEnd >= 0.5);
  assert.ok(roomy.length >= 10, `${roomy.length} demo units have the room`);
  for (const h of roomy) assert.ok(h.heroR >= h.restEnd + 0.2 - 1e-6, `"${textOf(p, h.ix)}": the marked word lets go ${(h.heroR - h.restEnd).toFixed(3)} s after the rest`);
  for (const h of hs) assert.ok(h.heroR <= h.need - TONE + 1e-6, `"${textOf(p, h.ix)}": the marked word stands where a later line is drawn`);
});

/** The part bound: every letter of a part is gone (the heap too) by the next line of another part less LATE and a frame. */
const checkBound = (p: StylePlan, all: LyricLine[], fps: number, label: string) => {
  const own = new Set(p.words.map(w => w.lineId));
  const foreign = all
    .filter(l => !own.has(l.id) && l.text.trim())
    .map(l => l.words?.find(w => w.text.trim())?.start ?? l.start)
    .sort((a, b) => a - b);
  for (const l of p.letters) {
    const from = p.words[p.units[l.unit].words[0]].start;
    const next = foreign.find(x => x > from + 1e-6);
    if (next === undefined) continue;
    const bound = next - LATE - 1 / fps;
    assert.ok(Math.min(l.gone, l.fadeBy) <= bound + 1e-6, `${label} ${fps} fps: "${l.ch}" of "${textOf(p, l.unit)}" is drawn until ${Math.min(l.gone, l.fadeBy).toFixed(3)}, past the next part's line at ${next.toFixed(3)} less 0.2 s and a frame`);
  }
};

test('letter-fall: the demo song split into parts with splitByScore at 24, 30 and 60 fps: every letter (the heap too) is gone by the next line of another part less 0.2 s and a frame; with a section score every word is still read', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  const scores = [
    { default: 'letter-fall', chorus: ['letter-fall', { blast: true }], chant: ['letter-fall', { enter: 'drop' }] },
    { default: 'letter-fall', verse: ['letter-fall', { pile: false }], bridge: ['letter-fall', { gravity: 2 }] },
  ];
  for (const fps of FPS_LIST) {
    for (const score of scores) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parts = splitByScore(demo!.lyrics, demo!.sections, score as any, ['letter-fall']).map(part =>
        plan({ lines: part.lines, region: DEMO_REGION, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE }),
      );
      assert.ok(parts.length >= 2);
      for (const p of parts) {
        checkBound(p, demo!.lyrics, fps, 'section score');
        const d = drawnOf(p, fps);
        p.units.forEach((u, ix) => u.words.forEach(w => assert.ok(d[ix].read.has(w), `${fps} fps: "${p.words[w].text}" is never readable`)));
      }
    }
    // another style every 1, 2 and 3 lines
    for (const every of [1, 2, 3]) {
      const lines = demo!.lyrics.map((l, i) => (Math.floor(i / every) % 2 ? { ...l, metadata: { ...l.metadata, type: 'other' } } : l));
      const parts = splitByScore(lines, demo!.sections, { default: 'letter-fall' }, ['letter-fall', 'other']).filter(part => part.id === 'letter-fall');
      assert.equal(parts.length, 1);
      const p = plan({ lines: parts[0].lines, region: DEMO_REGION, options: optionsOf({}), manifest: { ...demo!, lyrics: lines }, fps, measure: STAND_IN_MEASURE });
      checkBound(p, lines, fps, `every ${every}`);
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
