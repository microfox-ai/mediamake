// word-shape's tests: the conformance tests every style passes, then the style's own, read from what it draws
// (drawAt and boxesAt at the video's frames).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region, TextBox } from '../../src/typokinetics/types.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/word-shape/options.ts';
import {
  boxesAt,
  CYCLE,
  drawAt,
  EARLY,
  FLOOR,
  MAX_REPEATS,
  MAX_ROWS,
  PART_MARGIN,
  plan,
  profile,
  repeatBoxes,
  WHOLE,
  type Drawn,
  type Piece,
  type StylePlan,
} from '../../src/typokinetics/word-shape/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default, a cycle of hourglass, wave, bulge and ribbon,
// is fab06ed81f4a): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 62d4c68942d7: big rows of slanted heavy caps in a breathing hourglass
  { shape: 'hourglass', rows: { size: 0.08, slant: true } },
  // d6e08039e8c7: a slim column of small repeated lines, sheared side to side
  { shape: 'ribbon', texture: 0.55 },
  // 47251ef9b234 (approximated): full rows cut to a giant letter
  { shape: 'glyph' },
];
conform('word-shape', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const FRAME = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS, { shape: 'bulge' }, { shape: 'wave' }, { sway: { speed: 3 } }];
const say = (o: unknown) => JSON.stringify(o);
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, sections: [], beats: { bpm: null, list: [] }, audio: { src: '', duration } }) as unknown as Manifest;
/** A line sung word by word at the given times. */
const sung = (id: string, times: number[], texts: string[], tail = 0.3, metadata?: Record<string, unknown>): LyricLine =>
  ({
    id,
    text: texts.join(' '),
    start: times[0],
    end: times[times.length - 1] + tail,
    words: texts.map((text, i) => ({ text, start: times[i], end: (times[i + 1] ?? times[i] + tail) - 0.02 })),
    ...(metadata && { metadata }),
  }) as unknown as LyricLine;
const bare = (id: string, start: number, end: number, text: string): LyricLine => ({ id, text, start, end, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION, fps = FPS): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The video's frames at `fps` (song time k / fps) from `from` up to `to`. */
const framesAt = (fps: number, from: number, to: number) => {
  const a = Math.ceil(from * fps - 1e-6);
  const b = Math.floor(to * fps + 1e-6);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / fps);
};
const frames = (from: number, to: number) => framesAt(FPS, from, to);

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
/** A fast verse: words 0.2 to 0.4 s apart, lines 0.55 to 1.2 s apart. */
const FAST = (() => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 10; l++) {
    const n = 3 + (l % 3);
    const times = Array.from({ length: n }, (_, i) => t + i * (0.2 + 0.05 * ((l + i) % 5)));
    out.push(sung(`f${l}`, times, times.map((_, i) => VOCAB[(l * 3 + i) % VOCAB.length]), 0.2));
    t = times[times.length - 1] + 0.35 + 0.1 * (l % 3);
  }
  return out;
})();
/** The fast cases: the fast verse, back-to-back lines at 0.12 s a word, two-word chants, one-word lines 0.2 and 0.3 s apart. */
const CASES: [string, LyricLine[]][] = [
  ['the fast verse', FAST],
  ['back-to-back lines at 0.12 s a word', verse(6, 6, 0.12, 0.03 + 0.12)],
  ['a chant of two-word lines 0.5 s apart', verse(20, 2, 0.25, 0.25)],
  ['a chant of 0.3 s', verse(20, 2, 0.3, 0.3)],
  ['one-word lines 0.2 s apart', verse(20, 1, 0.2, 0.2)],
  ['one-word lines 0.3 s apart', verse(20, 1, 0.3, 0.3)],
  ['a word every 0.15 s', verse(3, 12, 0.15, 0.15)],
  ['a slow verse', verse(4, 4, 0.45, 1.5)],
];

/** The block's rows as drawn at t (the reading place): the first boxes boxesAt gives, one a row of the block. */
const readBoxes = (p: StylePlan, t: number, d: Drawn): TextBox[] => boxesAt(p, t).slice(0, d.piece.read.length);
/**
 * Whether the block is whole at t, read from what is drawn: its every row is drawn, at its resting place and size (a
 * block that moved, grew in or shrank would not be), and at least as big as the repeats around it.
 */
const readable = (p: StylePlan, t: number, d: Drawn | null, q: Piece) => {
  if (!d || d.piece !== q) return false;
  const drawn = readBoxes(p, t, d);
  return (
    drawn.length === q.read.length &&
    drawn.every((b, i) => {
      const r = q.read[i];
      return b.text === r.text && Math.abs(b.x - r.x) < 1e-6 && Math.abs(b.y - r.y) < 1e-6 && Math.abs(b.h - r.size) < 1e-6 && b.h >= q.rep - 1e-6;
    })
  );
};
/** The drawn frames of a block: its first and the longest run it is readable. */
const wholeRun = (p: StylePlan, q: Piece, fps: number) => {
  let run = 0;
  let best = 0;
  let first: number | undefined;
  for (const t of framesAt(fps, q.from - 0.3, q.to + 0.3)) {
    const d = drawAt(p, t);
    const ok = readable(p, t, d, q);
    if (ok && first === undefined) first = t;
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { first, best };
};
/** What a frame shows of the unit: which block, which shape, or nothing. A change of it is a change of the unit. */
const unitSig = (d: Drawn | null) => (d ? `${d.piece.id}|${d.piece.segment}` : '');
const changesOf = (p: StylePlan, from: number, to: number): number[] => {
  const out: number[] = [];
  let prev = unitSig(drawAt(p, from));
  for (const t of frames(from, to)) {
    const s = unitSig(drawAt(p, t));
    if (s !== prev) out.push(t);
    prev = s;
  }
  return out;
};
const mostInASecond = (times: number[]) => {
  let most = 0;
  for (let a = 0, b = 0; a < times.length; a++) {
    while (b < times.length && times[b] < times[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

test('word-shape: the reading place is still for the whole time its block shows, full strength, and no repeat enters its band', () => {
  for (const look of LOOKS)
    for (const [name, lines] of CASES) {
      const p = planOf(lines, look, manifestOf(60));
      for (const q of p.pieces) {
        const shown = frames(q.from, q.to)
          .map(t => [t, drawAt(p, t)] as const)
          .filter((x): x is readonly [number, Drawn] => x[1]?.piece === q);
        assert.ok(shown.length, `${say(look)} ${name}: a block at ${q.from.toFixed(2)} s is never drawn`);
        const first = JSON.stringify(readBoxes(p, shown[0][0], shown[0][1]));
        for (const [t, d] of shown) {
          const read = readBoxes(p, t, d);
          assert.deepEqual(read.map(b => b.text), d.piece.read.map(r => r.text));
          assert.ok(read.every(b => b.h >= q.rep - 1e-6), `${say(look)} ${name}: the block is drawn smaller than its repeats`);
          assert.equal(JSON.stringify(read), first, `${say(look)} ${name}: the block at ${q.from.toFixed(2)} s moves`);
          for (const r of d.rows) {
            assert.ok(r.alpha < 0.95 && r.alpha <= p.o.texture + 1e-9, `${say(look)} ${name}: a repeat as strong as the block`);
            assert.ok(r.y + r.size <= q.bandTop + 1e-6 || r.y >= q.bandBottom - 1e-6, `${say(look)} ${name}: a row of repeats in the block's band`);
          }
        }
      }
    }
});

test('word-shape: every word shows within 0.2 s of being sung, never late, and each block is whole for 0.25 s counted in frames at 24, 30 and 60 fps', () => {
  for (const fps of [24, 30, 60])
    for (const look of LOOKS)
      for (const [name, lines] of CASES) {
        const p = planOf(lines, look, manifestOf(60), REGION, fps);
        const what = `${say(look)} ${name} at ${fps} fps`;
        const need = Math.ceil(WHOLE * fps - 1e-9);
        for (const q of p.pieces) {
          const { first, best } = wholeRun(p, q, fps);
          assert.ok(first !== undefined, `${what}: a block at ${q.from.toFixed(2)} s is never readable`);
          assert.ok(first - q.words[0].start <= 0.2 + 1e-6 && first - q.words[0].start >= -FRAME - 1e-6, `${what}: the block sung at ${q.words[0].start.toFixed(2)} s first drawn at ${first.toFixed(3)} s`);
          for (const w of q.words) {
            assert.ok(w.start - q.from <= EARLY + 1e-6, `${what}: "${w.text}" shows ${(w.start - q.from).toFixed(2)} s before it is sung`);
            assert.ok(q.to >= w.start - 1e-9, `${what}: "${w.text}" is gone before it is sung`);
          }
          assert.ok(best >= need, `${what}: the block at ${q.from.toFixed(2)} s is whole for ${best} frames, under ${need}`);
        }
      }
});

test('word-shape: the unit changes at most 3 times in any second (a block, a shape, on or off)', () => {
  for (const look of LOOKS)
    for (const [name, lines] of CASES) {
      const p = planOf(lines, look, manifestOf(60));
      const changes = changesOf(p, 0, 40);
      assert.ok(mostInASecond(changes) <= 3, `${say(look)} ${name}: ${mostInASecond(changes)} changes in a second (${changes.map(t => t.toFixed(2)).join(', ')})`);
    }
});

test('word-shape: a block keeps to its line when both sides can be whole for 0.25 s, and crosses only when one could not', () => {
  // a verse at the demo's pace: a 3-word line whose last word is 0.3 s before the next line, then a 6-word line
  const lines = [
    sung('a', [1, 1.22, 1.5], ['glass', 'in', 'white'], 0.3),
    sung('b', [1.8, 1.88, 2.0, 2.3, 2.38, 2.52], ['in', 'the', 'middle', 'of', 'the', 'rain'], 0.4),
    sung('c', [3.2, 3.36], ['cape', 'on'], 0.2),
    sung('d', [3.6, 3.78], ['cross', 'on'], 0.3),
  ];
  for (const look of LOOKS) {
    const p = planOf(lines, look, manifestOf(10));
    for (const q of p.pieces) assert.equal(new Set(q.words.map(w => w.lineId)).size, 1, `${say(look)}: "${q.text}" crosses a line break`);
    assert.ok(p.pieces.some(q => q.text === 'CAPE ON'), `${say(look)}: "cape on" is not a block of its own`);
  }
  // a one-word line 0.2 s before the next cannot be whole for 0.25 s alone: it joins the next line's first word
  const fast = [sung('x', [1], ['stop'], 0.1), sung('y', [1.2, 1.7], ['now', 'please'], 0.3)];
  assert.ok(planOf(fast).pieces.some(q => q.text === 'STOP NOW'));
});

test('word-shape: while a block holds, the rows slide and the shape breathes and sways (the lead), pinned at the waist', () => {
  const lines = verse(1, 3, 0.4, 1);
  for (const look of [{}, ...VARIANTS]) {
    const p = planOf(lines, look);
    const q = p.pieces.at(-1)!;
    // after the grow, the rows' spans and starts move from frame to frame
    const a = drawAt(p, q.from + 0.5)!;
    const b = drawAt(p, q.from + 0.8)!;
    assert.ok(a.rows.length > 4, `${say(look)}: only ${a.rows.length} rows`);
    const moved = a.rows.filter((r, i) => Math.abs(r.start - b.rows[i].start) > 1 || Math.abs(r.x0 - b.rows[i].x0) > 1).length;
    assert.ok(moved > a.rows.length / 2, `${say(look)}: only ${moved} of ${a.rows.length} rows move in 0.3 s`);
    // still with sway.speed 0
    const still = planOf(lines, { ...look, sway: { speed: 0 } });
    const c = drawAt(still, q.from + 0.5)!;
    const e = drawAt(still, q.from + 0.8)!;
    assert.equal(JSON.stringify(c.rows), JSON.stringify(e.rows), `${say(look)}: rows move at sway.speed 0`);
  }
  // every profile is pinned at the waist: the same at u = 0 whatever the time
  for (const shape of ['hourglass', 'bulge', 'wave', 'ribbon', 'glyph'] as const)
    for (const t of [0, 0.7, 1.9, 3.3, 10.1]) assert.ok(Math.abs(profile(shape, 0, t, 0.3, 1).cx) < 1e-9, `${shape} sways at the waist at ${t} s`);
});

/** The rows drawn on one side of the block, nearest first, as parts of the inner width. */
const sideWidths = (p: StylePlan, d: Drawn, up: boolean) =>
  d.rows
    .filter(r => (up ? r.y < d.piece.bandTop : r.y >= d.piece.bandBottom))
    .sort((a, b) => (up ? b.y - a.y : a.y - b.y))
    .map(r => (r.x1 - r.x0) / p.W);

test('word-shape: the silhouette reads as its shape: the hourglass pinches beside the block and reaches full width at its ends, the bulge the other way, and a coarse one breathes deep', () => {
  // a held 3-word block on the demo's region, sampled over two breaths after the rows have grown
  const lines = [sung('a', [1, 1.2, 1.4], ['cross', 'on', 'chain'], 6)];
  const looks: [string, Record<string, unknown>][] = [
    ['the default hourglass', { shape: 'hourglass' }],
    ['the 62d4c68942d7 setting', VARIANTS[0]],
    ['a bulge', { shape: 'bulge' }],
    ['a bulge with big rows', { shape: 'bulge', rows: { size: 0.08 } }],
  ];
  for (const [name, look] of looks) {
    const p = planOf(lines, look, manifestOf(12), { x: 884, y: 0, width: 1012, height: 1080 });
    let worstNeck = 0;
    let worstEnd = 1;
    const second: number[] = [];
    for (const t of frames(1.5, 6.5)) {
      const d = drawAt(p, t)!;
      for (const up of [true, false]) {
        const w = sideWidths(p, d, up);
        assert.ok(w.length >= 3, `${name}: ${w.length} rows a side`);
        if (look.shape === 'hourglass') {
          worstNeck = Math.max(worstNeck, w[0]);
          worstEnd = Math.min(worstEnd, w[w.length - 1]);
        } else {
          worstNeck = Math.max(worstNeck, w[w.length - 1]);
          worstEnd = Math.min(worstEnd, w[0]);
        }
        if (up) second.push(w[1]);
      }
    }
    // narrow part at most 0.4 of the width (the hourglass's neck, the bulge's tips), wide part at least 0.95
    assert.ok(worstNeck <= 0.4, `${name}: its narrow rows are up to ${worstNeck.toFixed(2)} of the width`);
    assert.ok(worstEnd >= 0.95, `${name}: its wide rows are down to ${worstEnd.toFixed(2)} of the width`);
    // the breath: a row next to the narrowest swings by at least 0.15 of the width
    const swing = Math.max(...second) - Math.min(...second);
    assert.ok(swing >= 0.15, `${name}: the second row swings by ${swing.toFixed(2)} of the width`);
  }
});

test('word-shape: on an ordinary verse the shape cuts to the next at line breaks, about every 1.2 to 2.5 s, growing its rows out of the waist', () => {
  // lines 0.55 to 1.2 s apart, as the demo's verse
  const lines = FAST;
  const p = planOf(lines);
  assert.ok(p.segments.length >= 4, `only ${p.segments.length} shapes over ${(lines.at(-1)!.end - lines[0].start).toFixed(1)} s`);
  p.segments.forEach((s, i) => {
    assert.equal(s.shape, CYCLE[i % CYCLE.length]);
    if (i) assert.ok(s.from - p.segments[i - 1].from >= 1.2 - 1e-6);
  });
  // a new shape starts small at the waist and has grown within 0.3 s
  const s = p.segments[1];
  const early = drawAt(p, s.from + FRAME)!;
  const late = drawAt(p, s.from + 0.35)!;
  const spread = (d: Drawn) => d.rows.reduce((sum, r) => sum + (r.x1 - r.x0), 0);
  assert.ok(early.rows.length < late.rows.length && spread(early) < spread(late) * 0.5, 'the rows do not grow out of the waist');
  // the rows nearest the waist open first
  const nearest = (d: Drawn) => Math.min(...d.rows.map(r => Math.abs(r.y + r.size / 2 - (p.Y0 + p.H / 2))));
  const farthest = (d: Drawn) => Math.max(...d.rows.map(r => Math.abs(r.y + r.size / 2 - (p.Y0 + p.H / 2))));
  assert.ok(farthest(early) < farthest(late) && nearest(early) <= nearest(late) + 1e-6);
});

test('word-shape: every box is inside the region on every frame, for every look, in a wide, a narrow and a tiny region', () => {
  const regions: Region[] = [
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: 1500, y: 0, width: 380, height: 1080 },
    { x: 810, y: 440, width: 300, height: 200 },
  ];
  const lines = [...FAST, sung('long', [14, 14.4, 15], ['Supercalifragilisticexpialidocious', 'indeed', 'yes'])];
  for (const look of LOOKS)
    for (const region of regions) {
      const p = planOf(lines, look, manifestOf(20), region);
      for (const t of frames(0, 20))
        for (const b of boxesAt(p, t))
          assert.ok(
            b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
            `${say(look)} ${JSON.stringify(region)}: "${b.text}" at ${t.toFixed(2)} s is at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.w.toFixed(1)} × ${b.h.toFixed(1)}`,
          );
    }
});

test('word-shape: sizes keep their floor: repeats at least 0.045 of the shorter side, the block between 1 and 4 times them', () => {
  for (const look of LOOKS)
    for (const region of [REGION, { x: 810, y: 440, width: 300, height: 200 }]) {
      const short = Math.min(region.width, region.height);
      const p = planOf([...FAST, ...verse(3, 4, 0.4, 1, 20)], look, manifestOf(40), region);
      for (const q of p.pieces) {
        assert.ok(q.rep >= FLOOR * short - 1e-6, `${say(look)}: repeats ${q.rep.toFixed(1)} px`);
        assert.ok(q.size >= q.rep - 1e-6 && q.size <= 4 * q.rep + 1e-6, `${say(look)}: block ${q.size.toFixed(1)} px, repeats ${q.rep.toFixed(1)} px`);
      }
    }
});

test('word-shape: the drawing stays small: at most 40 rows, 60 repeats a row', () => {
  for (const look of [...LOOKS, { rows: { size: 0.1 } }])
    for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 0, y: 0, width: 1080, height: 1920 }]) {
      const p = planOf([sung('a', [1], ['I'])], look, manifestOf(5), region);
      for (const t of frames(1, 2)) {
        const d = drawAt(p, t);
        if (!d) continue;
        assert.ok(d.rows.length <= MAX_ROWS, `${say(look)}: ${d.rows.length} rows`);
        for (const r of d.rows) assert.ok(r.count <= MAX_REPEATS);
      }
    }
});

test('word-shape: a slow line keeps something of it on screen until it ends, and a gap of 2 s is left empty after the hold', () => {
  const slow = sung('slow', [1, 2.4, 3.9], ['all', 'the', 'way'], 1.5);
  const next = sung('next', [8, 8.3], ['come', 'back']);
  for (const look of LOOKS) {
    const p = planOf([slow, next], look, manifestOf(12));
    for (const t of frames(1, slow.end)) assert.ok(boxesAt(p, t).length, `${say(look)}: nothing at ${t.toFixed(2)} s, while the slow line is sung`);
    for (const t of frames(slow.end + 1.85, 7.9)) assert.deepEqual(boxesAt(p, t), [], `${say(look)}: left over at ${t.toFixed(2)} s`);
  }
});

test('word-shape: only a marked word in the reading place takes the hero colour', () => {
  const line = sung('h', [1, 1.2, 1.4], ['light', 'it', 'up'], 0.4, { htmlText: 'light <b>it</b> up' });
  const p = planOf([line]);
  const d = drawAt(p, 1.5)!;
  const words = d.piece.read.flatMap(r => r.words);
  assert.deepEqual(
    words.map(w => [w.text, w.hero]),
    [
      ['LIGHT', false],
      ['IT', true],
      ['UP', false],
    ],
  );
  // a line with no marks has no hero
  assert.ok(planOf([sung('n', [1, 1.3], ['no', 'marks'])]).pieces.every(q => q.read.every(r => r.words.every(w => !w.hero))));
});

test('word-shape: every look draws differently, and a wrong option draws the default look', () => {
  const lines = verse(4, 3, 0.45, 1.2);
  const sig = (p: StylePlan) =>
    frames(1, 9)
      .map(t => JSON.stringify(boxesAt(p, t).map(b => [Math.round(b.x), Math.round(b.y), Math.round(b.w)])))
      .join('|');
  const seen = new Set<string>();
  for (const look of LOOKS) {
    const s = sig(planOf(lines, look));
    assert.ok(!seen.has(s), `${say(look)} draws the same as another look`);
    seen.add(s);
  }
  const base = sig(planOf(lines));
  for (const bad of [{ shape: 'star' }, { rows: { size: 0.5 } }, { rows: 'big' }, { sway: { speed: -1 } }, { texture: 2 }, { hold: -1 }, { font: '' }])
    assert.equal(sig(planOf(lines, bad)), base, say(bad));
  // the glyph look cuts its rows to the line's first letter
  const g = drawAt(planOf(lines, { shape: 'glyph' }), 1.5)!;
  assert.equal(g.glyph?.letter, 'C');
  assert.equal(drawAt(planOf(lines), 1.5)!.glyph, null);
});

test('word-shape: a repeat cut by its row span has a box of the part that shows only', () => {
  const row = { y: 0, size: 10, x0: 100, x1: 200, start: 80, unit: 50, textW: 40, count: 3, italic: false, alpha: 0.4, slot: 0 };
  assert.deepEqual(
    repeatBoxes(row, 'AB').map(b => [b.x, b.w]),
    [
      [100, 20],
      [130, 40],
      [180, 20],
    ],
  );
});

test('word-shape: the edge cases plan, draw inside the region, and draw every letter', () => {
  const cases: [string, LyricLine[]][] = [
    ['one letter', [sung('a', [1], ['I'])]],
    ['one word a line', verse(4, 1, 0.5, 0.7)],
    ['an empty line', [bare('e', 1, 2, ''), sung('a', [2.5, 3], ['still', 'here'])]],
    ['a line of 9 words', [sung('a', Array.from({ length: 9 }, (_, i) => 1 + i * 0.22), VOCAB.slice(0, 9))]],
    ['a 20-word line', [sung('a', Array.from({ length: 20 }, (_, i) => 1 + i * 0.3), Array.from({ length: 20 }, (_, i) => `word${i}`))]],
    ['a very long word', [sung('a', [1, 2], ['Supercalifragilisticexpialidocious', 'indeed'])]],
    ['Telugu with no spaces', [bare('a', 1, 3, 'మనసుపాటపాడు')]],
    ['Japanese with no spaces', [bare('a', 1, 3, '心の歌を歌おう')]],
    ['no word times', [bare('a', 1, 3, 'every window holds a spark'), bare('b', 3.2, 5, 'and the night is ours')]],
    ['overlapping lines', [sung('a', [1, 1.4, 1.8], ['the', 'first', 'line']), sung('b', [1.6, 2, 2.4], ['the', 'second', 'one'])]],
  ];
  const regions: Region[] = [REGION, { x: 810, y: 440, width: 300, height: 200 }];
  for (const look of LOOKS)
    for (const region of regions)
      for (const [name, lines] of cases) {
        const p = planOf(lines, look, manifestOf(12), region);
        const seen = new Set<string>();
        for (const t of frames(0, 12))
          for (const b of boxesAt(p, t)) {
            assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${say(look)} ${name}: "${b.text}" outside at ${t.toFixed(2)} s`);
            for (const ch of b.text.normalize('NFC')) seen.add(ch.toLowerCase());
          }
        const all = lines.map(l => l.text).join('').normalize('NFC').replace(/\s/g, '').toLowerCase();
        for (const ch of all) assert.ok(seen.has(ch), `${say(look)} ${name}: "${ch}" never drawn`);
      }
});

/** A song in two parts: verses and choruses, each line's section in its metadata. */
const SCORED = (() => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 16; l++) {
    const n = 2 + (l % 3);
    const times = Array.from({ length: n }, (_, i) => t + i * 0.25);
    const section = Math.floor(l / 3) % 2 ? 'chorus' : 'verse';
    out.push(sung(`s${l}`, times, times.map((_, i) => VOCAB[(l + i) % VOCAB.length]), 0.25, { section }));
    t = times[times.length - 1] + 0.3 + 0.25 * (l % 4);
  }
  return out;
})();

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test("word-shape: in a score, a part's block and shape are gone before another part's next line can start, never before whole for 0.25 s", () => {
  const songs: [string, LyricLine[], Manifest][] = [['a two-part song', SCORED, manifestOf(40, SCORED)]];
  if (demo) songs.push(['the demo song', demo.lyrics, demo]);
  for (const [song, lines, manifest] of songs)
    for (const base of [{}, { hold: 0 }, { hold: 1.8 }, { shape: 'glyph' }, { shape: 'ribbon', rows: { size: 0.08 } }]) {
      const scores = [
        { default: ['word-shape', base], chorus: ['word-shape', { ...base, shape: 'wave' }] },
        { default: ['word-shape', base], verse: ['word-shape', { ...base, shape: 'hourglass' }], chant: ['word-shape', { ...base, shape: 'bulge' }] },
      ] as unknown as Parameters<typeof splitByScore>[2][];
      for (const score of scores) {
        const parts = splitByScore(lines, manifest.sections ?? [], score, ['word-shape']);
        if (parts.length < 2) continue;
        const plans = parts.map(part => planOf(part.lines, part.options, manifest));
        const what = `${song} ${say(score)}`;
        plans.forEach((p, i) => {
          const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.filter(l => l.text.trim()).map(l => l.start));
          for (const q of p.pieces) {
            const shown = frames(q.from - FRAME, q.to + 0.5).filter(t => drawAt(p, t)?.piece === q);
            const gone = (shown.at(-1) ?? q.from) + FRAME;
            assert.ok(gone - q.from >= WHOLE - 1e-6 || gone >= manifest.audio.duration - 0.1, `${what}: a block at ${q.from.toFixed(2)} s is gone after ${(gone - q.from).toFixed(3)} s`);
            const lastLine = Math.max(...q.words.map(w => w.lineStart));
            const next = Math.min(...others.filter(t => t > lastLine + 1e-6));
            const ownNext = p.pieces.find(r => r.from > q.from);
            if (Number.isFinite(next) && (!ownNext || ownNext.from > next + 1e-6) && next - PART_MARGIN - FRAME > q.from + WHOLE + 0.2)
              assert.ok(gone <= next - PART_MARGIN + 1e-6, `${what}: a block at ${q.from.toFixed(2)} s stays to ${gone.toFixed(3)} s, another part's line starts at ${next.toFixed(3)} s`);
          }
        });
        let both = 0;
        for (const t of frames(0, Math.min(manifest.audio.duration, 120))) {
          const lit = plans.filter(p => drawAt(p, t)).length;
          both = lit > 1 ? both + 1 : 0;
          assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
        }
      }
    }
});

test('word-shape: on the demo song every word shows in time, the cap holds, and the verse changes shape', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    for (const q of p.pieces) {
      const { first, best } = wholeRun(p, q, FPS);
      assert.ok(first !== undefined && first - q.words[0].start <= 0.2 + 1e-6, `${say(look)}: late at ${q.from.toFixed(2)} s`);
      if (q.to - q.from >= 0.3) assert.ok(best * FRAME >= WHOLE - 1e-6, `${say(look)}: the block at ${q.from.toFixed(2)} s is whole for ${best} frames`);
    }
    const changes = changesOf(p, 0, demo!.audio.duration);
    assert.ok(mostInASecond(changes) <= 3, `${say(look)}: ${mostInASecond(changes)} changes in a second`);
    const verseShapes = new Set(frames(13.5, 26).map(t => drawAt(p, t)?.piece.segment).filter(s => s !== undefined));
    assert.ok(verseShapes.size >= 4, `${say(look)}: ${verseShapes.size} shapes in the verse`);
  }
});
