// scene-captions' tests: the conformance tests every style passes, on the default look and on each variant that
// reaches a member clip's look, then the style's own, read from what is drawn (boxesAt and the captions' poses).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { pictureState, scorePicture, type StyleTable } from '../../src/typokinetics/score.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/scene-captions/options.ts';
import {
  boxesAt,
  boxOf,
  cameraWant,
  EARLY,
  FLOOR,
  KEY_CAP,
  liveAt,
  MAX_ROWS,
  PART_MARGIN,
  pictureOf,
  plan,
  pointsOf,
  resolve,
  type StylePlan,
} from '../../src/typokinetics/scene-captions/plan.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, pictureProblems, STAND_IN_MEASURE } from './conformance.ts';

// member clip → setting (the same table is in the report); the default look is 7ae595fabc3f, 63bab4d2f427, ff5ea09c4d2b, e88c4e829e14
const SERIF = 'Playfair Display';
const VARIANTS: Record<string, unknown>[] = [
  { camera: { on: true, region: '0.46, 0, 0.99, 1' } }, // 9000ab8eeac2: credits in the scenes, the camera travelling through them
  { font: SERIF, weight: 500, keyWeight: 800, camera: { on: true } }, // af31c5c56b3b: engraved serif names in the scenes, slow camera slides
  { font: SERIF, weight: 400, keyWeight: 800, tracking: 0.08, enter: { time: 0.2 } }, // 96e3c9c04e46, bf8b960aaea3: tiny serif credits, role light and name bold, soft fades
  { font: SERIF, case: 'as-written', weight: 400, tracking: 0.02 }, // af2706ece270: small serif lines as written
  { case: 'lower', weight: 600, keyWeight: 700, tracking: 0, size: 0.075, enter: { kind: 'slide' } }, // ded68a36bac9: bold lower-case words sliding in beside the drawn things
  { weight: 600, enter: { kind: 'slide' } }, // bbe9a11b72f6: bold names sliding in beside the graphic
];
conform('scene-captions', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// ---- helpers

const FPS = 30;
const FRAME_T = 1 / FPS;
const REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const MID: Region = { x: 700, y: 300, width: 500, height: 300 };
const manifestOf = (duration = 200, lyrics: LyricLine[] = []) =>
  ({ version: 1, lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

/** A line whose words are `step` apart, each sung for `dur`; `marks` are the indexes of its marked words. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.26, marks: number[] = []): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  const end = words.length ? words[words.length - 1].end : start;
  const htmlText = texts.map((w, i) => (marks.includes(i) ? `<b>${w}</b>` : w)).join(' ');
  return { id, text, start, end, words, metadata: { htmlText } } as LyricLine;
};
/** Lines one after another, each `gap` after the last word of the one before. */
const verse = (texts: string[], step: number, gap = 0.03, marks: number[] = []): LyricLine[] => {
  let t = 1;
  return texts.map((text, i) => {
    const l = line(`v${i}`, t, text, step, step * 0.85, marks);
    t = l.end + gap;
    return l;
  });
};
const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const framesOf = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i * FRAME_T);
const say = (o: unknown) => JSON.stringify(o);

const FAST_TEXTS = ['a fire in the rain tonight', 'i said my heart is gold', 'a hundred of them coming', 'and a moon in the sky', 'the storm is breaking now'];
const SONGS: Record<string, () => LyricLine[]> = {
  'an ordinary verse': () => [
    line('o1', 1, 'glasses on', 0.25, 0.2, [0]),
    line('o2', 1.52, 'cape on', 0.24, 0.2, [0]),
    line('o3', 2.0, 'cross on a chain', 0.2, 0.18, [0]),
    line('o4', 3.0, 'quincy in white', 0.27, 0.24, [0, 2]),
    line('o5', 3.8, 'in the middle of the rain', 0.16, 0.14, [5]),
    line('o6', 4.94, 'first day i met him', 0.18, 0.16, [3]),
    line('o7', 5.82, 'i threw down the bait', 0.18, 0.16, [4]),
    line('o8', 8.9, 'hold it', 0.4, 0.35, [0]),
  ],
  'a fast verse (0.2 s a word)': () => verse(FAST_TEXTS, 0.2, 0.2, [1]),
  'a fast verse (0.4 s a word)': () => verse(FAST_TEXTS, 0.4, 0.2, [1]),
  'a back-to-back verse (0.12 s a word)': () => verse(FAST_TEXTS, 0.12),
  'a chant of two-word lines 0.5 s apart': () => Array.from({ length: 20 }, (_, i) => line(`c${i}`, 1 + i * 0.5, ['fire up', 'love it', 'sun up', 'rain down'][i % 4], 0.2, 0.18, [0])),
};
const RUNS: Record<string, () => LyricLine[]> = {
  'a chant of 0.25 s': () => Array.from({ length: 20 }, (_, i) => line(`a${i}`, 1 + i * 0.25, 'go up', 0.12, 0.1)),
  'a chant of 0.3 s': () => Array.from({ length: 20 }, (_, i) => line(`b${i}`, 1 + i * 0.3, 'go up', 0.14, 0.12)),
  'one-word lines 0.2 s apart': () => Array.from({ length: 20 }, (_, i) => line(`w${i}`, 1 + i * 0.2, ['go', 'run', 'fly', 'now'][i % 4], 0.2, 0.18)),
  'one-word lines 0.3 s apart': () => Array.from({ length: 20 }, (_, i) => line(`x${i}`, 1 + i * 0.3, ['go', 'run', 'fly', 'now'][i % 4], 0.3, 0.28)),
  'the 0.12 s line, 20 times': () => verse(Array.from({ length: 20 }, (_, i) => FAST_TEXTS[i % 5]), 0.12),
};
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

/**
 * Each piece of a caption (a beat: the words that come in together) as drawn frame by frame: first drawn, first whole,
 * its whole time, its first word's time sung, and how early its words are drawn (the most of them, s).
 */
type Seen = { id: string; at0: number; first: number; firstWhole: number; whole: number; lastWhole: number; changes: number[]; words: number; ats: number[] };
const keyOf = (pieceId: string, beat: number) => `${pieceId}#${beat}`;
const seenOf = (p: StylePlan, from: number, to: number, fps = FPS): Seen[] => {
  const by = new Map<string, Seen>();
  for (const s of p.screens)
    for (const d of s.drawn)
      d.slot.beats.forEach((b, i) => {
        const ws = d.slot.piece.words.slice(b.start, b.end);
        by.set(keyOf(d.slot.piece.id, i), { id: keyOf(d.slot.piece.id, i), at0: ws[0].at, first: Infinity, firstWhole: Infinity, whole: 0, lastWhole: -Infinity, changes: [], words: ws.length, ats: ws.map(w => w.at) });
      });
  const prev = new Map<string, number>();
  const n = Math.max(0, Math.round((to - from) * fps));
  for (let f = 0; f < n; f++) {
    const t = from + f / fps;
    const live = new Map(liveAt(p, t).map(x => [keyOf(x.d.slot.piece.id, x.beat), x]));
    for (const [id, s] of by) {
      const x = live.get(id);
      const op = x ? x.pose.opacity : 0;
      if (op > 0) s.first = Math.min(s.first, t);
      const whole = !!x && op >= 0.9 && Math.hypot(x.pose.dx, x.pose.dy) <= 0.05 * x.screen.size;
      if (whole) {
        s.firstWhole = Math.min(s.firstWhole, t);
        s.whole += 1 / fps;
        s.lastWhole = t;
      }
      // a change of brightness: it starts to come in, or starts to leave (going from full to less)
      const was = prev.get(id) ?? 0;
      if ((was === 0 && op > 0) || (was >= 0.999 && op < 0.999)) s.changes.push(t);
      prev.set(id, op);
    }
  }
  return [...by.values()].filter(s => Number.isFinite(s.first));
};
/** How long before it is sung a piece's word is first drawn (the most of its words), s. */
const earlyOf = (s: Seen) => Math.max(...s.ats.map(a => a - s.first));
const lateness = (s: Seen) => s.firstWhole - s.at0;

// ---- timing

for (const look of LOOKS)
  for (const [name, make] of Object.entries(SONGS))
    test(`scene-captions ${say(look)}: on ${name}, every caption is whole by its first word (at most 0.2 s late), never drawn over 0.2 s early, whole at least 0.25 s`, () => {
      const lines = make();
      const p = planOf(lines, look);
      const seen = seenOf(p, 0, Math.max(...lines.map(l => l.end)) + 4);
      assert.equal(seen.length, p.screens.reduce((a, s) => a + s.drawn.reduce((b, d) => b + d.slot.beats.length, 0), 0), 'every piece of every caption is drawn');
      for (const s of seen) {
        assert.ok(s.first >= s.at0 - 0.2 - 1e-6, `${s.id}: first drawn ${(s.at0 - s.first).toFixed(3)} s before its first word`);
        assert.ok(lateness(s) <= 0.2 + 1e-6, `${s.id}: whole ${lateness(s).toFixed(3)} s after its first word`);
        assert.ok(s.whole >= 0.25 - 1e-6, `${s.id}: whole for ${s.whole.toFixed(3)} s`);
        for (let i = 0; i < s.changes.length; i++)
          assert.ok(s.changes.filter(c => c >= s.changes[i] && c < s.changes[i] + 1).length <= 3, `${s.id}: more than 3 changes in a second`);
      }
    });

for (const look of LOOKS)
  for (const [name, make] of Object.entries(RUNS))
    test(`scene-captions ${say(look)}: on ${name}, lateness stays within 0.2 s both ways and never grows`, () => {
      const lines = make();
      const p = planOf(lines, look);
      const seen = seenOf(p, 0, Math.max(...lines.map(l => l.end)) + 3).sort((a, b) => a.at0 - b.at0);
      for (const s of seen) {
        assert.ok(s.first >= s.at0 - 0.2 - 1e-6, `${s.id} early`);
        assert.ok(lateness(s) <= 0.2 + 1e-6, `${s.id} late ${lateness(s).toFixed(3)}`);
      }
      assert.ok(lateness(seen[seen.length - 1]) <= lateness(seen[2]) + FRAME_T + 1e-6, 'the last caption of the run is later than the third');
      // stacked at a place: at most MAX_ROWS rows on one screen, never a word joined across a 0.5 s pause
      for (const s of p.screens) assert.ok(s.drawn.reduce((a, d) => a + d.rows.length, 0) <= MAX_ROWS);
    });

test('scene-captions: a caption of a slow line reads to its end and holds; the next caption cuts it short only by arriving', () => {
  const o = resolve({});
  const p = planOf([line('a', 2, 'a slow line held long', 0.8, 0.7)]);
  // its words come 0.8 s apart: a pause each, so it is cut into captions, and something of the line shows throughout
  for (const t of framesOf(2, 2 + 0.8 * 4 + 0.7)) assert.ok(boxesAt(p, t).length, `nothing of the slow line at ${t.toFixed(2)} s`);
  const end = 2 + 0.8 * 4 + 0.7;
  assert.ok(boxesAt(p, end + o.hold - 0.05).length, 'whole through its hold');
  assert.deepEqual(boxesAt(p, end + 4), [], 'gone in the gap after it');
});

test('scene-captions: a short line before a gap stays whole about a second; hold lengthens it', () => {
  const whole = (opts: unknown) => seenOf(planOf([line('a', 1, 'hold on', 0.2, 0.18), line('b', 20, 'much later', 0.3, 0.28)], opts), 0, 10)[0].whole;
  assert.ok(whole({}) >= 0.99 && whole({}) <= 1.1, `whole ${whole({}).toFixed(2)} s`);
  assert.ok(whole({ hold: 2 }) > whole({}) + 0.5, 'a longer hold');
});

// ---- places and handover

test('scene-captions: each new screen takes another place than the one before; the same lines give the same places', () => {
  for (const look of LOOKS) {
    const lines = SONGS['an ordinary verse']();
    const p = planOf(lines, look);
    assert.ok(p.screens.length >= 5, `${say(look)}: ${p.screens.length} screens`);
    for (let i = 1; i < p.screens.length; i++) assert.notEqual(p.screens[i].place, p.screens[i - 1].place, `${say(look)}: screen ${i} keeps the place`);
    assert.deepEqual(
      planOf(lines, look).screens.map(s => s.place),
      p.screens.map(s => s.place),
    );
    // a new screen's block keeps clear of the last one's (still fading there): at least the size apart, most of the time
    const gaps = p.screens.slice(1).map((s, i) => {
      const a = s.box;
      const b = p.screens[i].box;
      return Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1)) / s.size;
    });
    assert.ok(gaps.filter(g => g >= 1).length >= 0.8 * gaps.length, `${say(look)}: gaps ${gaps.map(g => g.toFixed(1))}`);
    // places used are spread: at least 4 different ones over the verse
    assert.ok(new Set(p.screens.map(s => s.place)).size >= 4, `${say(look)}: places ${p.screens.map(s => s.place)}`);
  }
});

test('scene-captions: a caption sits on the side of its point that has room, beside it, inside the region less its edge', () => {
  const p = planOf(SONGS['an ordinary verse']());
  const pts = pointsOf(resolve({}).places)!.map(([x, y]) => [REGION.x + x * REGION.width, REGION.y + y * REGION.height]);
  for (const s of p.screens) {
    assert.ok(s.place >= 0 && s.side !== 'free');
    const [px, py] = pts[s.place];
    const g = 0.7 * s.size;
    if (s.side === 'right') assert.ok(Math.abs(s.box.x0 - (px + g)) < 1e-6 && s.box.y0 <= py && s.box.y1 >= py - 1e-6);
    if (s.side === 'left') assert.ok(Math.abs(s.box.x1 - (px - g)) < 1e-6);
    if (s.side === 'below') assert.ok(Math.abs(s.box.y0 - (py + g)) < 1e-6);
    if (s.side === 'above') assert.ok(Math.abs(s.box.y1 - (py - g)) < 1e-6);
    // left of the point: rows right-aligned; right of it: left-aligned
    for (const d of s.drawn)
      for (const r of d.rows) {
        if (s.side === 'left') assert.ok(Math.abs(r.x + r.w - s.box.x1) < 1e-6);
        if (s.side === 'right') assert.ok(Math.abs(r.x - s.box.x0) < 1e-6);
      }
  }
});

test('scene-captions: one caption at a time: the old screen fades as the next arrives at another place, never two screens whole for long, never two on one spot', () => {
  for (const look of LOOKS)
    for (const [name, make] of Object.entries({ ...SONGS, overlapping: () => [line('a', 1, 'the first of two lines', 0.6), line('b', 3, 'the second one comes early', 0.6)] })) {
      const lines = make();
      const p = planOf(lines, look);
      let both = 0;
      for (const t of framesOf(0, Math.max(...lines.map(l => l.end)) + 3)) {
        const screens = new Set(liveAt(p, t).map(x => x.screen.id));
        assert.ok(screens.size <= 2, `${say(look)} ${name}: ${screens.size} screens at ${t.toFixed(2)} s`);
        const whole = new Set(liveAt(p, t).filter(x => x.pose.opacity >= 0.999).map(x => x.screen.id));
        both = whole.size > 1 ? both + 1 : 0;
        // the old one stays whole only through the new one's short entrance
        assert.ok(both <= Math.round(0.4 * FPS), `${say(look)} ${name}: two screens whole at ${t.toFixed(2)} s`);
        const live = [...new Set(liveAt(p, t).map(x => x.screen))];
        if (live.length === 2) {
          const [a, b] = live.map(s => s.box);
          const meet = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
          assert.equal(meet, 0, `${say(look)} ${name}: two captions on one spot at ${t.toFixed(2)} s`);
        }
      }
    }
});

test('scene-captions: at the chant (two-word lines 0.5 s apart) the place holds for a run of lines: a jump at most every 1.5 s (need: one line a screen would jump every 0.5 s)', () => {
  const lines = SONGS['a chant of two-word lines 0.5 s apart']();
  for (const look of LOOKS) {
    const p = planOf(lines, look);
    assert.ok(p.screens.length <= Math.ceil(lines.length / 3), `${say(look)}: ${p.screens.length} screens for ${lines.length} lines`);
    for (let i = 1; i < p.screens.length; i++) assert.ok(p.screens[i].from - p.screens[i - 1].from >= 1.5 - 0.15, `${say(look)}: jumps ${(p.screens[i].from - p.screens[i - 1].from).toFixed(2)} s apart`);
  }
  // lines a second apart (an ordinary verse's pace) each take a new place
  const slow = Array.from({ length: 8 }, (_, i) => line(`s${i}`, 1 + i, 'fire up now', 0.2, 0.18));
  assert.equal(planOf(slow).screens.length, 8);
});

test('scene-captions: a places list of one point keeps that place (each caption replaces the last there); a bad list gives the default places', () => {
  const p = planOf(SONGS['an ordinary verse'](), { places: '0.3, 0.3' });
  const placed = p.screens.filter(s => s.place === 0).length;
  assert.ok(placed >= p.screens.length - 1, `${placed} of ${p.screens.length} at the one place`);
  // one caption at a time there: never two screens drawn at the one place in the same frame
  for (const t of framesOf(0, 12)) assert.ok(new Set(liveAt(p, t).filter(x => x.screen.place === 0).map(x => x.screen.id)).size <= 1, `two captions at the one place at ${t.toFixed(2)} s`);
  // never two captions drawn over each other at that one place
  for (const t of framesOf(0, 12)) {
    const live = [...new Set(liveAt(p, t).map(x => x.screen))];
    if (live.length === 2) assert.ok(live[0].box.x1 <= live[1].box.x0 || live[1].box.x1 <= live[0].box.x0 || live[0].box.y1 <= live[1].box.y0 || live[1].box.y1 <= live[0].box.y0);
  }
  for (const bad of ['', 'nonsense', '0.2; 0.3', '1, 2, 3', 'a, b'])
    assert.deepEqual(pointsOf(resolve({ places: bad }).places), pointsOf(DEFAULTS.places), `places "${bad}"`);
  assert.deepEqual(pointsOf('-1, 2; 0.5, 0.5'), [
    [0, 1],
    [0.5, 0.5],
  ]);
});

// ---- the subject

const SUBJECT = '0.46, 0.05, 0.75, 0.95';
const coverOf = (p: StylePlan, subject: string, from: number, to: number) => {
  const b = boxOf(subject)!;
  const box = { x0: b[0] * 1920, y0: b[1] * 1080, x1: b[2] * 1920, y1: b[3] * 1080 };
  let worst = 0;
  for (const t of framesOf(from, to))
    for (const r of boxesAt(p, t)) worst = Math.max(worst, Math.max(0, Math.min(r.x + r.w, box.x1) - Math.max(r.x, box.x0)) * Math.max(0, Math.min(r.y + r.h, box.y1) - Math.max(r.y, box.y0)));
  return worst;
};

test('scene-captions: no caption covers the subject box (need: without the box the same verse puts words there)', () => {
  const lines = [...SONGS['an ordinary verse'](), ...verse(FAST_TEXTS, 0.3, 0.3).map(l => ({ ...l, id: `f${l.id}`, start: l.start + 12, end: l.end + 12, words: l.words.map(w => ({ ...w, start: w.start + 12, end: w.end + 12 })) }))];
  for (const look of LOOKS) {
    assert.equal(coverOf(planOf(lines, { ...look, subject: SUBJECT }), SUBJECT, 0, 30), 0, say(look));
    assert.ok(coverOf(planOf(lines, look), SUBJECT, 0, 30) > 0, `${say(look)}: the need test (the box is where captions would go)`);
  }
});

test('scene-captions: a subject box over most of the region: captions still find room in the strip left, else the freest spot, inside the region', () => {
  // the region is x 0.46-0.99 of the frame: the box leaves thin strips at the sides and a strip above and below
  const big = '0.49, 0.17, 0.95, 0.83';
  const lines = SONGS['an ordinary verse']();
  const p = planOf(lines, { subject: big });
  assert.equal(coverOf(p, big, 0, 12), 0, 'nothing over the box');
  for (const t of framesOf(0, 12)) for (const b of boxesAt(p, t)) assert.ok(b.x >= REGION.x - 0.5 && b.x + b.w <= REGION.x + REGION.width + 0.5 && b.y >= -0.5 && b.y + b.h <= 1080.5);
  // strips too thin for the floor size, and a box over the whole region: a caption is still drawn, inside the region
  for (const subject of ['0.49, 0.06, 0.95, 0.94', '0, 0, 1, 1']) {
  const all = planOf(lines, { subject });
  assert.ok(framesOf(0, 12).some(t => boxesAt(all, t).length));
  for (const t of framesOf(0, 12)) for (const b of boxesAt(all, t)) assert.ok(b.x >= REGION.x - 0.5 && b.x + b.w <= REGION.x + REGION.width + 0.5);
  }
});

// ---- size

test('scene-captions: small, but it reads: the letters are 0.045 of the region shorter side or more (median and least over a song), at 300 × 200 and 500 × 300 too', () => {
  const lines = [...SONGS['an ordinary verse'](), line('long', 14, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 0.3)];
  for (const look of LOOKS)
    for (const region of [REGION, SMALL, MID]) {
      const p = planOf(lines, look, region);
      const shares = p.screens.map(s => s.size / Math.min(region.width, region.height)).sort((a, b) => a - b);
      const median = shares[Math.floor(shares.length / 2)];
      assert.ok(shares[0] >= FLOOR - 1e-9, `${say(look)} ${region.width}×${region.height}: least ${shares[0].toFixed(4)}`);
      assert.ok(median >= FLOOR - 1e-9, `${say(look)}: median ${median.toFixed(4)}`);
    }
  // the floor binds: a size below it is held at it
  const p = planOf(lines, { size: 0.01 });
  assert.ok(p.screens.every(s => s.size >= FLOOR * Math.min(REGION.width, REGION.height) - 1e-6));
});

test('scene-captions: a caption is 1 to 3 rows; a long line is cut into captions of at most `words` words where it can be read', () => {
  const twenty = line('long', 1, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 0.3);
  for (const region of [REGION, SMALL, MID]) {
    const p = planOf([twenty], {}, region);
    const caps = p.screens.flatMap(s => s.drawn);
    assert.ok(caps.length >= 4, `${caps.length} captions`);
    for (const d of caps) {
      assert.ok(d.rows.length >= 1 && d.rows.length <= 3, `${d.rows.length} rows`);
      assert.ok(d.slot.piece.words.length <= 6);
    }
    // a caption reads in full from its first piece being whole (its later pieces come in as they are sung)
    const seen = seenOf(p, 0, 12);
    for (const d of caps) {
      const mine = seen.filter(s => s.id.startsWith(`${d.slot.piece.id}#`));
      const read = Math.max(...mine.map(s => s.lastWhole)) - mine[0].firstWhole + FRAME_T;
      assert.ok(read >= 0.3 + 0.12 * d.slot.piece.words.length - 0.05, `${d.slot.piece.id} reads ${read.toFixed(2)} s for ${d.slot.piece.words.length} words`);
    }
  }
});

// ---- emphasis

test('scene-captions: only the marked word takes the key colour (bold), at most 3 accent arrivals a second (need: 8 marked lines in a second)', () => {
  const p = planOf(SONGS['an ordinary verse']());
  const keyed = p.screens.flatMap(s => s.drawn.flatMap(d => d.rows.flatMap(r => r.segs.filter(g => g.key).map(g => g.text.trim()))));
  assert.ok(keyed.includes('GLASSES') && keyed.includes('QUINCY'));
  assert.ok(!keyed.includes('ON') && !keyed.includes('IN'));
  // a name-style mark: only the first marked run of a caption ('QUINCY', not 'WHITE')
  const q = p.screens.flatMap(s => s.drawn).find(d => d.slot.piece.lineId === 'o4')!;
  assert.deepEqual(q.rows.flatMap(r => r.segs.filter(g => g.key).map(g => g.text.trim())), ['QUINCY']);
  const fast = Array.from({ length: 8 }, (_, i) => line(`k${i}`, 1 + i * 0.13, 'go', 0.1, 0.09, [0]));
  const fp = planOf(fast);
  // a marked word arrives with its piece (its beat)
  const arrivalOf = (d: StylePlan['screens'][number]['drawn'][number]) => {
    const k = d.slot.piece.words.findIndex(w => w.marked);
    return d.slot.beats.find(b => k >= b.start && k < b.end)!.from;
  };
  const arrivals = fp.screens.flatMap(s => s.drawn.filter(d => d.slot.accent).map(arrivalOf)).sort((a, b) => a - b);
  assert.ok(fast.length > KEY_CAP);
  for (let i = 0; i < arrivals.length; i++) assert.ok(arrivals.filter(a => a >= arrivals[i] && a < arrivals[i] + 1).length <= KEY_CAP);
  assert.equal(arrivals.length, KEY_CAP, 'the fourth marked word in that second keeps the words colour');
});

// ---- edge cases

test('scene-captions: edge cases plan and draw inside the region: a one-word line, a one-letter word, a 2 s held word, an empty line, no word times, a long gap', () => {
  const lines: LyricLine[] = [
    line('one', 1, 'alone', 0.3),
    line('letter', 2.5, 'a', 0.3),
    { ...line('held', 4, 'hold this long note', 0.3), words: [{ text: 'hold', start: 4, end: 6 }, { text: 'this', start: 6.05, end: 6.3 }, { text: 'long', start: 6.35, end: 6.6 }, { text: 'note', start: 6.65, end: 7 }], end: 7 } as LyricLine,
    { id: 'empty', text: '', start: 8, end: 8, words: [] } as unknown as LyricLine,
    { ...line('bare', 9, 'no word times here', 0.3), words: [] } as LyricLine,
    line('late', 40, 'after a long gap', 0.3),
  ];
  for (const look of LOOKS)
    for (const region of [REGION, SMALL, MID]) {
      const p = planOf(lines, look, region);
      for (const t of framesOf(0, 45)) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${say(look)} "${b.text}" at ${t.toFixed(2)} s`);
      // the held word stays while it is held
      for (const t of framesOf(4.2, 6)) assert.ok(boxesAt(p, t).some(b => /hold/i.test(b.text)), `${say(look)}: the held word gone at ${t.toFixed(2)}`);
      for (const t of framesOf(15, 39.5)) assert.deepEqual(boxesAt(p, t), [], `left over in the gap at ${t.toFixed(2)}`);
      assert.ok(framesOf(40, 42).some(t => boxesAt(p, t).length));
      assert.ok(framesOf(9.2, 10).every(t => boxesAt(p, t).some(b => /no|word|times|here/i.test(b.text))), 'the line with no word times shows');
    }
});

test('scene-captions: Telugu and Japanese words are set as written in their captions', () => {
  const p = planOf([line('te', 1, 'మనసు 心 పాట love', 0.3)]);
  const drawn = framesOf(0, 4).flatMap(t => boxesAt(p, t).map(b => b.text)).join(' ');
  for (const w of ['మనసు', '心', 'పాట', 'LOVE']) assert.ok(drawn.includes(w), w);
});

test('scene-captions: the busiest frame of the ordinary verse and the chant draws few elements', () => {
  let most = 0;
  for (const make of Object.values(SONGS)) {
    const lines = make();
    const p = planOf(lines);
    for (const t of framesOf(0, 14)) most = Math.max(most, [...new Set(liveAt(p, t).map(x => x.d))].reduce((a, d) => a + d.rows.length + d.rows.reduce((b, r) => b + r.segs.length, 0), 0));
  }
  assert.ok(most <= 40, `${most} elements (rows and their word spans) on the busiest frame`);
  console.log(`# scene-captions: the busiest frame draws ${most} elements (rows and their word spans)`);
});

// ---- the camera

test('scene-captions: the default publishes no picture; a wrong camera value falls back to none', () => {
  for (const opts of [{}, { camera: { on: 'yes' } }, { camera: 5 }]) {
    const want = pictureOf(SONGS['an ordinary verse'](), opts, manifestOf());
    for (const t of framesOf(-0.5, 14)) assert.equal(want(t), null, say(opts));
  }
});

const CAMERA_LOOKS: Record<string, unknown>[] = [
  { camera: { on: true, region: '0.46, 0, 0.99, 1' } },
  { camera: { on: true, region: '0.46, 0, 0.99, 1', zoom: 0.2 }, subject: '0.02, 0.06, 0.45, 0.95' },
  { camera: { on: true }, subject: SUBJECT },
  VARIANTS[1],
];

test('scene-captions: with camera.on the picture moves continuously (no jump a frame), toward each place, back to whole after a run, never cropping the subject', () => {
  for (const look of CAMERA_LOOKS)
    for (const [name, make] of Object.entries({ ...SONGS, ...RUNS })) {
      const lines = make();
      const want = pictureOf(lines, look, manifestOf());
      const o = resolve(look);
      const subj = boxOf(o.subject);
      let prev: { x: number; y: number; w: number } | null = null;
      let moved = 0;
      const end = Math.max(...lines.map(l => l.end)) + 5;
      for (const t of framesOf(-0.5, end)) {
        const cut = pictureState(want(t) ?? null).cut;
        const v = cut ? { w: 1 / cut.scale, x: cut.x * (1 - 1 / cut.scale), y: cut.y * (1 - 1 / cut.scale) } : { x: 0, y: 0, w: 1 };
        assert.ok(v.w <= 1 + 1e-9 && v.x >= -1e-9 && v.y >= -1e-9 && v.x + v.w <= 1 + 1e-9 && v.y + v.w <= 1 + 1e-9, `${name}: the view leaves the picture at ${t.toFixed(2)}`);
        if (subj) assert.ok(v.x <= subj[0] + 1e-9 && v.y <= subj[1] + 1e-9 && v.x + v.w >= subj[2] - 1e-9 && v.y + v.w >= subj[3] - 1e-9, `${say(look)} ${name}: the subject cropped at ${t.toFixed(2)} s`);
        if (prev) {
          const step = Math.max(Math.abs(v.x - prev.x), Math.abs(v.y - prev.y), Math.abs(v.w - prev.w));
          assert.ok(step <= 0.012, `${say(look)} ${name}: the view jumps ${step.toFixed(4)} at ${t.toFixed(2)} s`);
          if (step > 1e-6) moved++;
        }
        prev = v;
      }
      assert.ok(moved > 0, `${name}: the camera never moves`);
      assert.equal(want(end + 3), null, `${name}: back to the whole picture after the run`);
    }
});

test('scene-captions: the camera holds still within a caption once its move is done, and differs from place to place', () => {
  const lines = Array.from({ length: 6 }, (_, i) => line(`s${i}`, 1 + i * 2.5, 'fire up now and hold', 0.3, 0.28));
  const look = { camera: { on: true, region: '0.46, 0, 0.99, 1' } };
  const want = pictureOf(lines, look, manifestOf());
  const at = (t: number) => JSON.stringify(pictureState(want(t) ?? null).cut);
  const views = new Set<string>();
  // the last line's caption is where the camera goes home (the run ends with it), so it is left out
  for (const l of lines.slice(0, -1)) {
    const t0 = l.start + 1.1;
    for (const t of framesOf(t0, l.end)) assert.equal(at(t), at(t0), `the view moves inside the caption of ${l.id} at ${t.toFixed(2)}`);
    views.add(at(t0));
  }
  assert.ok(views.size >= 4, `${views.size} views`);
  // the jump cap the shelf counts for cuts holds once the eased frames are seen as one move: see pictureProblems on the default
  assert.deepEqual(pictureProblems(pictureOf(lines, {}, manifestOf()), -0.5, 20), []);
});

// ---- parts of a score

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test("scene-captions: in a score, a part's caption is gone before another part's next line (less 0.2 s and a frame), at three region sizes", { skip: !demo }, () => {
  const scores = [
    { default: ['scene-captions', {}], chorus: ['scene-captions', { font: SERIF }] },
    { default: ['scene-captions', {}], verse: ['scene-captions', { enter: { kind: 'slide' } }], chant: ['scene-captions', { case: 'lower' }] },
  ] as unknown as Parameters<typeof splitByScore>[2][];
  for (const region of [REGION, SMALL, MID])
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['scene-captions']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => plan({ lines: part.lines, region, options: optionsOf(part.options), manifest: demo!, fps: FPS, measure: STAND_IN_MEASURE }));
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.filter(l => l.text.trim()).map(l => l.start));
        for (const s of p.screens) {
          const lastStart = Math.max(...s.drawn.map(d => demo!.lyrics.find(l => l.id === d.slot.piece.lineId)!.start));
          const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
          const last = s.drawn[s.drawn.length - 1].slot;
          if (Number.isFinite(next) && next - PART_MARGIN - FRAME_T > last.whole + 0.25 + 1e-6) assert.ok(s.to <= next - PART_MARGIN - FRAME_T + 1e-6, `part ${i}: the screen at ${s.from.toFixed(2)} s stays to ${s.to.toFixed(3)}; another part starts ${next.toFixed(3)}`);
        }
      });
      let both = 0;
      for (const t of framesOf(0, demo!.audio.duration)) {
        both = plans.filter(p => boxesAt(p, t).length).length > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
});

test('scene-captions: without the part bound (an empty manifest.lyrics) a part would stay into the next part, which is what the bound stops', { skip: !demo }, () => {
  const parts = splitByScore(demo!.lyrics, demo!.sections, { default: ['scene-captions', {}], chorus: ['scene-captions', { font: SERIF }] } as never, ['scene-captions']);
  const of = (m: Manifest) => parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: m, fps: FPS, measure: STAND_IN_MEASURE }));
  const overlap = (plans: StylePlan[]) => framesOf(0, demo!.audio.duration).filter(t => plans.filter(p => boxesAt(p, t).length).length > 1).length;
  assert.ok(overlap(of({ ...demo!, lyrics: [] })) > overlap(of(demo!)));
});

test('scene-captions: on the demo song every caption reads in time and keeps the floor; its numbers', { skip: !demo }, () => {
  const p = planOf(demo!.lyrics, {}, REGION, demo!);
  const seen = seenOf(p, 0, demo!.audio.duration);
  for (const s of seen) {
    assert.ok(s.first >= s.at0 - 0.2 - 1e-6 && lateness(s) <= 0.2 + 1e-6, s.id);
    assert.ok(s.whole >= 0.25 - 1e-6, `${s.id}: whole ${s.whole.toFixed(2)}`);
  }
  const caps = p.screens.flatMap(s => s.drawn);
  const words = caps.map(d => d.slot.piece.words.length).sort((a, b) => a - b);
  const whole = seen.map(s => s.whole).sort((a, b) => a - b);
  const sizes = p.screens.map(s => s.size / Math.min(REGION.width, REGION.height)).sort((a, b) => a - b);
  const stacked = p.screens.filter(s => s.drawn.length > 1).length;
  console.log(
    `# scene-captions on the demo: ${caps.length} captions on ${p.screens.length} screens (${stacked} stacked), words a caption median ${words[words.length >> 1]} (max ${words[words.length - 1]}), whole median ${whole[whole.length >> 1].toFixed(2)} s (min ${whole[0].toFixed(2)}), size median ${sizes[sizes.length >> 1].toFixed(4)} (min ${sizes[0].toFixed(4)}) of the shorter side`,
  );
});

// ---- a caption builds in place as it is sung (fix round 1)

const BUILD_LOOKS: [string, Record<string, unknown>][] = [
  ['the default', {}],
  ['the serif look', VARIANTS[2]],
  ['the bold-slide look', VARIANTS[4]],
];
const FPSS = [24, 30, 60];
const demoPlan = (look: unknown, fps: number) => plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(look), manifest: demo!, fps, measure: STAND_IN_MEASURE });

test('scene-captions: on the demo song no word is drawn more than 0.4 s before it is sung, at 24, 30 and 60 fps, in three looks (need: whole captions at their first word drew words up to 0.9 s early)', { skip: !demo }, () => {
  for (const [name, look] of BUILD_LOOKS)
    for (const fps of FPSS) {
      const p = demoPlan(look, fps);
      const seen = seenOf(p, 0, demo!.audio.duration, fps);
      let worst = -Infinity;
      for (const s of seen) {
        const e = earlyOf(s);
        worst = Math.max(worst, e);
        assert.ok(e <= EARLY + 1e-6, `${name} at ${fps} fps: ${s.id} has a word drawn ${e.toFixed(3)} s before it is sung`);
      }
      // the need: drawn whole from its first piece's first frame (the fix base), the caption shows words far earlier
      const whole = p.screens.flatMap(sc => sc.drawn.flatMap(d => d.slot.piece.words.map(w => w.at - d.slot.beats[0].from)));
      const over = whole.filter(e => e > EARLY + 1e-6).length;
      assert.ok(over > 0, `${name} at ${fps} fps: the need test (whole captions would draw words more than 0.4 s early)`);
      if (fps === 30) console.log(`# scene-captions on the demo, ${name}: the most a word is drawn early ${worst.toFixed(3)} s; drawn whole at the first word, ${over} of ${whole.length} words would be over 0.4 s early (the worst ${Math.max(...whole).toFixed(3)} s)`);
    }
});

test('scene-captions: on the demo song a drawn word never moves while it is at rest: later pieces come in beside it at their own places (need: rows set from the words in so far would move them)', { skip: !demo }, () => {
  for (const [name, look] of BUILD_LOOKS)
    for (const fps of FPSS) {
      const p = demoPlan(look, fps);
      const prev = new Map<string, [number, number]>();
      const n = Math.round(demo!.audio.duration * fps);
      for (let f = 0; f < n; f++) {
        const t = f / fps;
        const now = new Map<string, [number, number]>();
        for (const x of liveAt(p, t)) {
          const b = x.d.slot.beats[x.beat];
          // at rest: its entrance is over and it is not yet leaving
          if (t < b.whole || t >= x.screen.fadeAt) continue;
          for (const r of x.d.rows)
            for (const g of r.segs.filter(g => g.beat === x.beat)) {
              const id = `${x.d.slot.piece.id}:${g.word}`;
              const at: [number, number] = [g.x + x.pose.dx, r.y + x.pose.dy];
              assert.ok(Math.abs(x.pose.dx) < 1e-6 && Math.abs(x.pose.dy) < 1e-6, `${name} at ${fps} fps: ${id} still sliding at rest at ${t.toFixed(3)} s`);
              const was = prev.get(id);
              if (was) assert.ok(Math.abs(was[0] - at[0]) < 1e-6 && Math.abs(was[1] - at[1]) < 1e-6, `${name} at ${fps} fps: ${id} moves at ${t.toFixed(3)} s`);
              now.set(id, at);
            }
        }
        prev.clear();
        for (const [k, v] of now) prev.set(k, v);
      }
    }
  // the need: a row set from only the words in so far, right-aligned or centred, moves its first words as more come in
  const p = demoPlan({}, 30);
  let moved = 0;
  for (const s of p.screens)
    for (const d of s.drawn)
      for (const r of d.rows) {
        const beats = new Set(r.segs.map(g => g.beat));
        if (beats.size < 2 || s.side === 'right' || s.side === 'free') continue;
        const first = r.segs.filter(g => g.beat === r.segs[0].beat);
        const w = first[first.length - 1].x + first[first.length - 1].w - r.x;
        const x = s.side === 'left' ? r.x + r.w - w : r.x + (r.w - w) / 2;
        if (Math.abs(x - r.x) > 1) moved++;
      }
  assert.ok(moved > 0, 'the need test: some rows would re-flow');
});

test('scene-captions: on the demo song each piece reads: whole within 0.2 s of its first word, whole 0.25 s or more, at most 3 brightness changes a second, the key colour at most 3 arrivals a second, at 24, 30 and 60 fps in three looks', { skip: !demo }, () => {
  for (const [name, look] of BUILD_LOOKS)
    for (const fps of FPSS) {
      const p = demoPlan(look, fps);
      const seen = seenOf(p, 0, demo!.audio.duration, fps);
      const ft = 1 / fps;
      for (const s of seen) {
        assert.ok(s.first >= s.at0 - 0.2 - 1e-6, `${name} at ${fps} fps: ${s.id} first drawn ${(s.at0 - s.first).toFixed(3)} s before its first word`);
        assert.ok(s.firstWhole - s.at0 <= 0.2 + ft + 1e-6, `${name} at ${fps} fps: ${s.id} whole ${(s.firstWhole - s.at0).toFixed(3)} s after its first word`);
        assert.ok(s.whole >= 0.25 - 1e-6, `${name} at ${fps} fps: ${s.id} whole ${s.whole.toFixed(3)} s`);
        for (let i = 0; i < s.changes.length; i++)
          assert.ok(s.changes.filter(c => c >= s.changes[i] && c < s.changes[i] + 1).length <= 3, `${name} at ${fps} fps: ${s.id} more than 3 changes in a second`);
      }
      // the key colour: only on the marked word, and as drawn, at most 3 of them arrive in any second across the screen
      const keyed = p.screens.flatMap(sc => sc.drawn.flatMap(d => d.rows.flatMap(r => r.segs.filter(g => g.key).map(g => d.slot.piece.words[g.word]))));
      assert.ok(keyed.every(w => w.marked), `${name}: a word not marked is bold`);
      const firsts = new Map(seen.map(s => [s.id, s.first]));
      const arrivals = p.screens
        .flatMap(sc => sc.drawn.filter(d => d.slot.accent).map(d => {
          const k = d.slot.piece.words.findIndex(w => w.marked);
          return firsts.get(keyOf(d.slot.piece.id, d.slot.beats.findIndex(b => k >= b.start && k < b.end)))!;
        }))
        .sort((a, b) => a - b);
      for (let i = 0; i < arrivals.length; i++) assert.ok(arrivals.filter(a => a >= arrivals[i] && a < arrivals[i] + 1 - 1e-9).length <= KEY_CAP, `${name} at ${fps} fps: key arrivals at ${arrivals[i].toFixed(2)} s`);
    }
});

// ---- the camera through the video's picture (scorePicture), part by part

const STYLES = { 'scene-captions': { Scene: () => null, defaults: DEFAULTS, picture: pictureOf } } as unknown as StyleTable;
const OLD_STYLES = { 'scene-captions': { Scene: () => null, defaults: DEFAULTS, picture: (l: LyricLine[], o: unknown, m: Manifest) => cameraWant(l, o, m, false) } } as unknown as StyleTable;
/** The view (frame shares) the video's picture asks for at t. */
const viewAt = (want: (t: number) => unknown, t: number) => {
  const cut = pictureState((want(t) ?? null) as never).cut;
  return cut ? { w: 1 / cut.scale, x: cut.x * (1 - 1 / cut.scale), y: cut.y * (1 - 1 / cut.scale) } : { x: 0, y: 0, w: 1 };
};
/** The most the view moves between two drawn frames over [0, end) at fps, and where. */
const worstStep = (want: (t: number) => unknown, end: number, fps: number) => {
  let worst = 0;
  let at = 0;
  let prev = viewAt(want, 0);
  for (let f = 1; f < Math.round(end * fps); f++) {
    const v = viewAt(want, f / fps);
    const step = Math.max(Math.abs(v.x - prev.x), Math.abs(v.y - prev.y), Math.abs(v.w - prev.w));
    if (step > worst) [worst, at] = [step, f / fps];
    prev = v;
  }
  return { worst, at };
};
/** The bound on the view's step between two drawn frames (shares of the frame). */
const STEP = 0.01;
const CAMERA_SCORES = [
  { default: ['scene-captions', { camera: { on: true, region: '0.46, 0, 0.99, 1' } }], chorus: ['scene-captions', { font: SERIF, weight: 500, camera: { on: true, zoom: 0.1 } }] },
  { default: ['scene-captions', { camera: { on: true } }], chorus: ['scene-captions', {}] },
  { default: ['scene-captions', {}], verse: ['scene-captions', { camera: { on: true, region: '0.46, 0, 0.99, 1' } }], chant: ['scene-captions', { camera: { on: true } }] },
] as never[];

test(`scene-captions: through scorePicture with a split score the camera never jumps: each part starts from and ends on the whole picture, the step a frame under ${STEP} at 24, 30 and 60 fps, the song's last frame whole (need: the camera without its runs jumps)`, { skip: !demo }, () => {
  const end = demo!.audio.duration;
  let worstNew = 0;
  let worstOld = 0;
  for (const score of CAMERA_SCORES) {
    const want = scorePicture(demo!.lyrics, score, demo!, STYLES);
    const old = scorePicture(demo!.lyrics, score, demo!, OLD_STYLES);
    for (const fps of FPSS) {
      const { worst, at } = worstStep(want, end, fps);
      assert.ok(worst < STEP, `${say(score)} at ${fps} fps: the view jumps ${worst.toFixed(4)} at ${at.toFixed(3)} s`);
      worstNew = Math.max(worstNew, worst);
      assert.equal(want(end - 1 / fps), null, `${say(score)}: the song's last frame is not the whole picture`);
      worstOld = Math.max(worstOld, worstStep(old, end, fps).worst);
    }
    assert.ok(framesOf(0, end).some(t => want(t) !== null), `${say(score)}: the camera never moves`);
  }
  assert.ok(worstOld >= STEP, `the need test: without its runs the camera steps at most ${worstOld.toFixed(4)}`);
  console.log(`# scene-captions through scorePicture on the demo: the worst step a frame ${worstNew.toFixed(4)} (without the runs ${worstOld.toFixed(4)})`);
});

test(`scene-captions: through scorePicture, a part with the camera on next to lines of the same style with it off (a line's own type): no step a frame over ${STEP}, whole at the song's end`, () => {
  // eight-line runs of the camera part, broken by single lines drawn with the style's defaults (the camera off)
  const lines = Array.from({ length: 40 }, (_, i) => {
    const l = line(`m${i}`, 1 + i * 1.1, ['fire up now', 'the storm is breaking', 'a moon in the sky', 'hold it'][i % 4], 0.25, 0.22, [0]);
    return i % 9 === 8 ? ({ ...l, metadata: { ...l.metadata, type: 'scene-captions' } } as LyricLine) : l;
  });
  const end = lines[lines.length - 1].end;
  const m = manifestOf(end + 0.3, lines);
  const score = { default: ['scene-captions', { camera: { on: true, region: '0.46, 0, 0.99, 1' } }] } as never;
  const want = scorePicture(lines, score, m, STYLES);
  for (const fps of FPSS) {
    const { worst, at } = worstStep(want, end + 0.3, fps);
    assert.ok(worst < STEP, `at ${fps} fps: the view jumps ${worst.toFixed(4)} at ${at.toFixed(3)} s`);
    assert.equal(want(end + 0.3 - 1 / fps), null);
  }
  assert.ok(worstStep(scorePicture(lines, score, m, OLD_STYLES), end + 0.3, 30).worst >= STEP, 'the need test: without its runs the camera jumps where the other lines take over');
});
