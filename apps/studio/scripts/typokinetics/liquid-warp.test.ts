// liquid-warp's tests: the conformance tests every style passes, then the style's own. The style's own measure what
// is drawn: the pose (how far the liquid pushes, how much it pools, how strongly the block shows) at every frame.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/liquid-warp/options.ts';
import {
  BEAT_SWELL,
  blurOf,
  boxesAt,
  DISP,
  GENTLE_BLUR,
  GENTLE_MAX,
  liveAt,
  plan,
  poseAt,
  PUSH,
  pushOf,
  REST_BLUR,
  REST_DISP,
  swellAt,
  timeline,
  VISIBLE,
  type Pose,
  type StylePlan,
} from '../../src/typokinetics/liquid-warp/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

/** The member → setting table: one look a member clip that differs from the example (c1d4209a15b9, the default). */
const VARIANTS: Record<string, unknown>[] = [
  // dd8c03844ed6: long sideways smears through a condensed word
  { look: 'smear' },
  // 30a58088f143: a strong ripple with coloured edges
  { look: 'fringe', warp: { strength: 0.8 } },
  // 47d662160ddd: small, slow wavy distortions as something passes
  { warp: { strength: 0.25 }, ripple: { scale: 1.4 } },
  // 94c2a36a969a: the words over their rippling reflection
  { reflection: true },
  // 1c24a7929dc9: big bulging warps (its liquid fill is not drawn)
  { warp: { strength: 1 }, ripple: { scale: 1.2 } },
  // 4256e9212027: a fine, jagged wave edge
  { ripple: { scale: 0.18 } },
  // the catalogue's option: the ripple on the beat
  { warp: { on: 'beat' } },
];

conform('liquid-warp', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

/** How far the liquid moves a letter each way at a pose, as a part of the size (the levels' measure). */
const eachWay = (pose: Pose, look: keyof typeof PUSH) => (pose.warp * DISP * PUSH[look]) / 2;

// the style's own cases
const FPS = 30;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (duration: number, beats: number[] = []): Manifest =>
  ({ lyrics: [], beats: { bpm: beats.length ? 120 : null, list: beats.map(t => ({ t, strength: 0.5 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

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

const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = REGION, beats: number[] = []) => {
  const end = Math.max(...lines.map(l => l.end)) + 6;
  return plan({ lines, region, options: optionsOf(options), manifest: manifestOf(end, beats), fps: FPS, measure: STAND_IN_MEASURE });
};

/** Every frame's time over the plan's blocks. */
const framesOf = (p: StylePlan) => {
  const to = Math.max(...p.blocks.map(b => b.to));
  return Array.from({ length: Math.ceil(to * FPS) + 2 }, (_, i) => i / FPS);
};

/** Each block's frames, in order, with its pose. */
const posesOf = (p: StylePlan) =>
  p.blocks.map(block => ({
    block,
    frames: framesOf(p)
      .filter(t => t >= block.from && t < block.to)
      .map(t => ({ t, pose: poseAt(block, p.o, p.frame, t, block.size)! })),
  }));

/** The runs of frames for which `pick` holds, as [first, last] times. */
const runsOf = <T extends { t: number }>(frames: T[], pick: (f: T) => boolean): [number, number][] => {
  const out: [number, number][] = [];
  let start: number | null = null;
  let last = 0;
  for (const f of frames) {
    if (pick(f)) {
      if (start === null) start = f.t;
      last = f.t;
    } else if (start !== null) {
      out.push([start, last]);
      start = null;
    }
  }
  if (start !== null) out.push([start, last]);
  return out;
};
/** A run's length in seconds: its frames, each a frame long. */
const lengthOf = ([a, b]: [number, number]) => b - a + 1 / FPS;

/** When each line is first drawn: the first frame its block is at rest (whole) at or after it starts to show. */
const drawnAt = (p: StylePlan, lineId: string): number | null => {
  const block = p.blocks.find(b => b.lines.some(l => l.id === lineId));
  if (!block) return null;
  for (const t of framesOf(p)) if (t >= block.from && t < block.to && poseAt(block, p.o, p.frame, t, block.size)!.rest) return t;
  return null;
};

const ALL: [string, unknown][] = [['the default', {}], ...VARIANTS.map((v, i): [string, unknown] => [`variant ${i + 1} ${JSON.stringify(v)}`, v])];

for (const [name, options] of ALL) {
  const beats = Array.from({ length: 200 }, (_, i) => 0.25 + i * 0.5);
  test(`liquid-warp (${name}): every block is whole for 0.25 s and no line is drawn late or too early, on the fast cases`, () => {
    for (const [what, lines] of FAST_CASES) {
      const p = planOf(lines, options, REGION, beats);
      for (const { block, frames } of posesOf(p)) {
        const longest = Math.max(0, ...runsOf(frames, f => f.pose.rest).map(lengthOf));
        assert.ok(longest >= 0.25 - 1 / FPS - 1e-6, `${what}: the block of ${block.lines.map(l => l.id).join('+')} is whole for ${longest.toFixed(3)} s`);
      }
      const late: number[] = [];
      for (const l of lines) {
        const block = p.blocks.find(b => b.lines.some(x => x.id === l.id))!;
        const at = drawnAt(p, l.id);
        assert.ok(at !== null, `${what}: ${l.id} is never drawn whole`);
        const first = l.words[0].start;
        assert.ok(at! - first <= 0.2 + 1 / FPS, `${what}: ${l.id} is drawn whole ${(at! - first).toFixed(3)} s after its first word`);
        // a line that starts its block shows no earlier than 0.2 s before it is sung; one joined to a block, 0.4 s
        const early = block.lines[0].id === l.id ? 0.2 : 0.4;
        assert.ok(first - block.from <= early + 1e-6, `${what}: ${l.id} shows ${(first - block.from).toFixed(3)} s before it is sung`);
        late.push(at! - first);
      }
      // lateness never grows over a run: the last line is no later than the third
      assert.ok(late.at(-1)! <= Math.max(late[2] ?? 0, 0) + 1 / FPS + 1e-6, `${what}: the last line is ${late.at(-1)!.toFixed(3)} s late, the third ${late[2]?.toFixed(3)}`);
    }
  });

  test(`liquid-warp (${name}): a warp's peak never lasts more than 0.5 s, and at rest the letters are plainly readable`, () => {
    for (const [what, lines] of [['the verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, options, REGION, beats);
      for (const { block, frames } of posesOf(p)) {
        for (const r of runsOf(frames, f => f.pose.level === 'peak')) assert.ok(lengthOf(r) <= 0.5 + 1e-6, `${what}: a peak of ${lengthOf(r).toFixed(2)} s at ${r[0].toFixed(2)}`);
        for (const { t, pose } of frames) {
          if (pose.level === 'gentle') {
            assert.ok(eachWay(pose, p.o.look) <= GENTLE_MAX + 1e-9 && blurOf(block, pose) <= GENTLE_BLUR && pose.opacity >= 0.999, `${what}: at ${t.toFixed(2)} s a gentle frame is too strong`);
            continue;
          }
          if (!pose.rest) continue;
          assert.ok(pushOf(block, p.o, pose) / 2 <= REST_DISP * block.size + 1e-6, `${what}: at ${t.toFixed(2)} s at rest the letters move ${(pushOf(block, p.o, pose) / 2).toFixed(2)} px`);
          assert.ok(blurOf(block, pose) <= REST_BLUR, `${what}: at ${t.toFixed(2)} s at rest the letters are blurred`);
          assert.ok(pose.opacity >= 0.999);
        }
      }
    }
  });

  test(`liquid-warp (${name}): the liquid never pushes a letter out of the region`, () => {
    for (const region of [REGION, SMALL, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 100, y: 0, width: 300, height: 1000 }]) {
      const p = planOf([...VERSE, timedLine('long', [26, 26.3, 26.6, 26.9, 27.2, 27.5, 27.8, 28.1, 28.4, 28.7, 29], ['somewhere', 'down', 'the', 'river', 'of', 'a', 'thousand', 'lights', 'we', 'drown', 'together'], 0.5)], options, region, beats);
      for (const t of framesOf(p)) {
        const live = liveAt(p, t);
        if (!live) continue;
        const reach = pushOf(live.block, p.o, { ...live.pose, warp: Math.max(live.pose.warp, 1) }) / 2;
        for (const b of boxesAt(p, t)) {
          const inside =
            b.x - reach >= region.x - 0.5 && b.y - reach >= region.y - 0.5 && b.x + b.w + reach <= region.x + region.width + 0.5 && b.y + b.h + reach <= region.y + region.height + 0.5;
          assert.ok(inside, `"${b.text}" at ${t.toFixed(2)} s in ${JSON.stringify(region)} can be pushed out (reach ${reach.toFixed(1)} px)`);
        }
      }
    }
  });
}

test('liquid-warp: on the verse at the default, every block is at rest at least half its time, 0.25 s at a time, and never at a peak as a word starts', () => {
  const p = planOf(VERSE);
  for (const { block, frames } of posesOf(p)) {
    const rest = frames.filter(f => f.pose.rest).length;
    assert.ok(rest >= frames.length / 2, `${block.id} is at rest for ${rest} of its ${frames.length} frames`);
    // a stretch at rest inside the block (not cut by its start or end) lasts 0.25 s or more
    for (const r of runsOf(frames, f => f.pose.rest)) assert.ok(lengthOf(r) >= 0.25 - 1e-6, `${block.id}: a rest of ${lengthOf(r).toFixed(2)} s at ${r[0].toFixed(2)}`);
    for (const l of block.lines)
      for (const w of l.words) {
        const pose = poseAt(block, p.o, p.frame, w.start, block.size)!;
        assert.notEqual(pose.level, 'peak', `${block.id}: "${w.text}" starts at ${w.start} s while the block is at a peak (${eachWay(pose, p.o.look).toFixed(3)} of the size)`);
      }
  }
  // the long line gets a ripple in its held tail, and gentle waves
  assert.ok(p.blocks[0].swells.length >= 1, 'the held line gets no ripple');
  assert.ok(p.blocks[0].waves.length >= 1, 'the held line gets no gentle wave');
});

test('liquid-warp: no word starts under a peak on the fast cases either, at the default', () => {
  for (const [what, lines] of FAST_CASES) {
    const p = planOf(lines);
    for (const block of p.blocks)
      for (const l of block.lines)
        for (const w of l.words) {
          if (w.start < block.from || w.start >= block.to) continue;
          const pose = poseAt(block, p.o, p.frame, w.start, block.size)!;
          assert.notEqual(pose.level, 'peak', `${what}: "${w.text}" of ${l.id} starts at ${w.start.toFixed(2)} s under a peak (${eachWay(pose, p.o.look).toFixed(3)} of the size)`);
        }
  }
});

test('liquid-warp: at a handover the block pools into blobs and the next comes out of them; under 0.5 s apart, through two frames', () => {
  const p = planOf(VERSE);
  for (let k = 1; k < p.blocks.length; k++) {
    const [a, b] = [p.blocks[k - 1], p.blocks[k]];
    if (Math.abs(a.to - b.from) > 1e-9) continue;
    const before = poseAt(a, p.o, p.frame, a.to - 1 / FPS, a.size)!;
    const after = poseAt(b, p.o, p.frame, b.from, b.size)!;
    assert.ok(before.pool > 0.9 && after.pool > 0.9, `${a.id} → ${b.id}: no blobs at the handover`);
    assert.ok(before.opacity > 0 && after.opacity > 0, `${a.id} → ${b.id}: the blobs do not show`);
  }
  // the default handover splits about 0.4 s; the verse's 0.5 s lines get the plain cut
  const glasses = p.blocks.find(b => b.lines[0].id === 'v2')!;
  assert.ok(glasses.exit <= 1 / FPS + 1e-9, `the 0.5 s line leaves through ${glasses.exit.toFixed(3)} s of blobs`);
  const halves = p.blocks.filter(b => !b.soloIn).map(b => b.enter);
  assert.ok(halves.some(h => h > 0.1 && h <= 0.15 + 1e-9), `no handover splits the default's 0.3 s: ${halves.map(h => h.toFixed(3)).join(', ')}`);
  // the pooling at a block's end starts LAST_WORD (0.25 s) after its last word starts, or the handover is the cut
  for (const b of p.blocks) {
    const last = Math.max(...b.lines.flatMap(l => l.words.map(w => w.start)));
    if (b.exit > 1 / FPS + 1e-9) assert.ok(b.to - b.exit >= last + 0.25 - 1e-6, `${b.id} pools ${(b.to - b.exit - last).toFixed(3)} s after its last word starts`);
  }
  // one block at a time
  for (const t of framesOf(p)) assert.ok(p.blocks.filter(b => t >= b.from && t < b.to).length <= 1, `two blocks at ${t.toFixed(2)} s`);
});

test('liquid-warp: fast lines stack into one block; a line break stays the boundary when each line has its time', () => {
  const chant = planOf(run(0.25, 2, 'c'));
  assert.ok(chant.blocks.every(b => b.lines.length === 2), `0.25 s chant blocks: ${chant.blocks.map(b => b.lines.length).join(',')}`);
  assert.ok(boxesAt(chant, chant.blocks[0].from + 0.3).length >= 2, 'a row a line at least');
  const verse = planOf(VERSE);
  assert.ok(verse.blocks.every(b => b.lines.length === 1), 'the verse keeps a block a line');
  // a block's rows are each from one line
  for (const b of chant.blocks) for (const r of b.rows) assert.ok(b.lines.some(l => l.words.map(w => w.text.toUpperCase()).join(' ').includes(r.text)), r.text);
});

test('liquid-warp: a long line wraps into rows that stay inside, and the block is centred', () => {
  const words = 'somewhere down the river of a thousand lights we drown together'.split(' ');
  const l = timedLine('a', words.map((_, i) => 1 + 0.3 * i), words);
  for (const region of [REGION, SMALL, { x: 0, y: 0, width: 400, height: 1600 }]) {
    const p = planOf([l], {}, region);
    const boxes = boxesAt(p, 3);
    assert.ok(boxes.length >= 2, `${JSON.stringify(region)}: ${boxes.length} rows`);
    assert.equal(boxes.map(b => b.text).join(' '), words.join(' ').toUpperCase());
    const mid = (Math.min(...boxes.map(b => b.y)) + Math.max(...boxes.map(b => b.y + b.h))) / 2;
    assert.ok(Math.abs(mid - (region.y + region.height / 2)) < 2, 'centred');
    // the small words keep the floor
    assert.ok(boxes[0].h >= 0.045 * Math.min(region.width, region.height), `size ${boxes[0].h.toFixed(1)}`);
  }
});

test('liquid-warp: on the beat the ripples fall on the beats and peak for 0.2 s at most; with no beats it ripples between words', () => {
  const beats = Array.from({ length: 80 }, (_, i) => 10 + i * 0.5);
  const p = planOf(VERSE, { warp: { on: 'beat' } }, REGION, beats);
  const swells = p.blocks.flatMap(b => b.swells);
  assert.ok(swells.length >= 2, `${swells.length} ripples on the beat`);
  for (const s of swells) assert.ok(beats.some(b => Math.abs(b - s) < 1e-9), `a ripple at ${s} is not on a beat`);
  // a ripple's peak (not the blobs of an entrance or an exit)
  for (const { block, frames } of posesOf(p))
    for (const r of runsOf(frames, f => (swellAt(block, f.t) * p.o.warp.strength * DISP * PUSH[p.o.look]) / 2 > GENTLE_MAX)) assert.ok(lengthOf(r) <= 0.2 + 1e-6, `a beat peak of ${lengthOf(r).toFixed(2)} s`);
  assert.ok(BEAT_SWELL / 2 <= 0.2);
  // with no beats: the same as between words
  const none = timeline(VERSE, { warp: { on: 'beat' } }, manifestOf(30), FPS);
  const between = timeline(VERSE, {}, manifestOf(30), FPS);
  assert.equal(none.beatsUsed, false);
  assert.deepEqual(
    none.blocks.map(b => b.swells),
    between.blocks.map(b => b.swells),
  );
});

test('liquid-warp: no word times, an empty line, overlapping lines and one very long word', () => {
  const lines: LyricLine[] = [
    { id: 'a', text: 'no word times here', start: 1, end: 3, words: [] } as LyricLine,
    { id: 'e', text: '  ', start: 3.2, end: 3.4, words: [] } as LyricLine,
    timedLine('b', [3.5, 3.9], ['overlapping', 'one']),
    timedLine('c', [3.7, 4.2], ['comes', 'early']),
    timedLine('d', [6, 7], ['Supercalifragilisticexpialidocious', 'too']),
  ];
  for (const region of [REGION, SMALL]) {
    const p = planOf(lines, {}, region);
    assert.ok(!p.blocks.some(b => b.lines.some(l => l.id === 'e')), 'the empty line has no block');
    assert.ok(boxesAt(p, 2).some(b => b.text.includes('WORD')));
    const long = boxesAt(p, 6.6).find(b => b.text.startsWith('SUPER'));
    assert.ok(long && long.x >= region.x && long.x + long.w <= region.x + region.width, 'the long word fits');
  }
});

test('liquid-warp: a block keeps one noise field (its seed) for its whole time, and each block has its own', () => {
  const p = planOf(VERSE);
  const seeds = p.blocks.map(b => b.seed);
  assert.ok(seeds.every(s => Number.isInteger(s) && s > 0));
  assert.ok(new Set(seeds).size >= seeds.length - 1, 'blocks share their noise');
  assert.deepEqual(planOf(VERSE).blocks.map(b => b.seed), seeds, 'the same lines give other seeds');
});

test('liquid-warp: every variant draws differently from the default', () => {
  const beats = Array.from({ length: 80 }, (_, i) => 10 + i * 0.5);
  const sig = (options: unknown) => {
    const p = planOf(VERSE, options, REGION, beats);
    return JSON.stringify(
      framesOf(p)
        .filter((_, i) => i % 3 === 0)
        .map(t => {
          const live = liveAt(p, t);
          return live ? [boxesAt(p, t).map(b => [b.text, Math.round(b.x), Math.round(b.y)]), Math.round(pushOf(live.block, p.o, live.pose)), p.o.look, p.o.ripple.scale] : null;
        }),
    );
  };
  const base = sig({});
  for (const v of VARIANTS) assert.notEqual(sig(v), base, JSON.stringify(v));
});

test('liquid-warp: a value out of range or an unknown choice draws the default look', () => {
  const lines = VERSE;
  const base = JSON.stringify(planOf(lines).blocks);
  for (const bad of [{ look: 'lava' }, { warp: { on: 'sometimes' } }, { warp: { strength: 7 } }, { ripple: { scale: -1 } }, { handover: 'slow' }, { size: 9 }])
    assert.equal(JSON.stringify(planOf(lines, bad).blocks), base, JSON.stringify(bad));
});

// The demo song's timing (line times and word starts only, no words), its sections and its beats: the bars below are
// measured on it.
const SONG_TIMES: [number, number, number[]][] = JSON.parse('[[0.02,1.21,[0.02,0.7]],[2.04,3.05,[2.04,2.66]],[4.04,4.88,[4.04,4.66]],[6.02,6.74,[6.02,6.64]],[8,9.07,[8,8.68]],[9.78,10.95,[9.78,10.66]],[12.03,12.95,[12.03,12.68]],[13.78,16.04,[13.78,14,14.56]],[16.04,16.56,[16.04,16.4]],[16.56,17.04,[16.56,16.84]],[17.04,17.82,[17.04,17.34,17.44,17.52]],[18.04,18.84,[18.04,18.26,18.54]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56]],[22.86,23.98,[22.86,22.96,23.26,23.4]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48]],[26.04,26.82,[26.04,26.46]],[26.82,27.88,[26.82,26.9,27.0,27.22,27.4,27.5]],[27.88,28.32,[27.88]],[28.32,28.94,[28.32,28.44,28.57]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54]],[31.84,32.84,[31.84,31.94,32.2,32.54]],[32.84,33.34,[32.84,32.9,33.08]],[33.34,33.88,[33.34,33.4,33.5]],[33.88,34.86,[33.88,34.04,34.34,34.47]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56]],[36.04,36.83,[36.04,36.34]],[36.83,37.94,[36.83,37.04,37.59]],[37.94,38.83,[37.94,38.2,38.46]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52]],[39.83,40.72,[39.83,39.96,40.28,40.4]],[40.72,41.94,[40.72,40.94,41.08,41.45]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5]],[43.92,44.78,[43.92,44.1,44.32,44.42]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43]],[46.71,47.82,[46.71,46.9,47.02,47.2]],[47.82,48.84,[47.82,48.0,48.54]],[48.84,49.82,[48.84,49.01,49.54]],[49.82,50.82,[49.82,49.98,50.46]],[50.82,52.06,[50.82,50.94,51.04,51.56]],[52.06,52.82,[52.06,52.16,52.44,52.54]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54]],[53.94,54.86,[53.94,54.1,54.42]],[54.86,55.78,[54.86,54.94,55,55.44,55.66]],[55.78,56.84,[55.78,56.0,56.54]],[56.84,57.82,[56.84,57.01,57.56]],[57.82,58.82,[57.82,57.98,58.45]],[58.82,60.02,[58.82,58.94,59.04,59.54]],[60.14,60.82,[60.14,60.3,60.44,60.54]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56]],[61.92,62.86,[61.92,62.09,62.32]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66]],[64.02,64.81,[64.02,64.65]],[66.03,66.8,[66.03,66.65]],[68.04,68.78,[68.04,68.66]],[70.02,70.72,[70.02,70.64]],[72.04,72.8,[72.04,72.64]],[74.02,74.81,[74.02,74.68]],[76.03,76.74,[76.03,76.66]],[77.76,79.75,[77.76,78.02,78.54]],[79.75,80.84,[79.75,80.56]],[80.84,81.94,[80.84,80.94,81.08,81.52]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47]],[83.86,84.84,[83.86,84.28,84.44,84.5]],[84.84,85.9,[84.84,84.95,85,85.33,85.54]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5]],[86.92,87.75,[86.92,87.04,87.34,87.47]],[87.75,88.78,[87.75,88.26,88.66]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54]],[89.92,90.74,[89.92,90,90.3,90.44,90.48]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5]],[95.06,95.66,[95.06,95.32,95.4]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5]],[98.84,99.62,[98.84,98.94,99.04,99.28]],[99.88,100.82,[99.88,99.98,100.22,100.45]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42]],[108.84,109.84,[108.84,109.04,109.32,109.44]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57]],[110.8,111.28,[110.8,110.9]],[111.28,111.84,[111.28,111.38,111.48]],[111.84,112.82,[111.84,112,112.34]],[112.82,113.82,[112.82,113,113.34]],[113.82,114.8,[113.82,114,114.45]],[114.8,115.92,[114.8,114.94,115.04,115.57]],[116.07,116.82,[116.07,116.17,116.44,116.54]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56]],[117.92,118.86,[117.92,118.08,118.44]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64]],[119.78,120.84,[119.78,120.0,120.52]],[120.84,121.82,[120.84,121,121.54]],[121.82,122.8,[121.82,122.0,122.44]],[122.8,123.92,[122.8,122.94,123.04,123.52]],[124.06,124.8,[124.06,124.12,124.44,124.56]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56]],[125.92,126.84,[125.92,126.09,126.31]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66]],[128,129.07,[128,128.68]],[130.0,131.08,[130.0,130.68]],[131.94,133.08,[131.94,132.68]],[134.02,135.07,[134.02,134.68]],[136.04,137.07,[136.04,136.74]],[137.99,138.68,[137.99,138.54]],[139.79,140.69,[139.79,140.05]],[141.8,143.9,[141.8,142.04,142.5]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58]],[144.8,145.85,[144.8,144.9,145.0,145.34,145.46,145.58]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5]],[147.8,148.36,[147.8,147.94,148.04]],[148.36,148.88,[148.36,148.46]],[148.88,149.35,[148.88,149.06]],[149.35,149.86,[149.35,149.6]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54]],[154.84,155.73,[154.84,154.9,155,155.23]],[155.73,156.94,[155.73,156,156.3,156.4,156.5]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5]],[157.92,158.86,[157.92,158.06,158.33]],[158.86,159.33,[158.86,158.94,159.1]],[159.33,160.33,[159.33,159.96,160.08]],[161.84,162.84,[161.84,162.02,162.52]],[162.84,163.84,[162.84,163.01,163.54]],[163.84,164.8,[163.84,163.98,164.44]],[164.8,166.06,[164.8,164.94,165.04,165.54]],[166.06,166.82,[166.06,166.16,166.44,166.54]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54]],[167.94,168.86,[167.94,168.08,168.32]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64]],[169.78,170.82,[169.78,170.0,170.54]],[170.82,171.82,[170.82,171.02,171.56]],[171.82,172.82,[171.82,171.98,172.44]],[172.82,173.97,[172.82,172.94,173.04,173.54]],[174.08,174.82,[174.08,174.18,174.44,174.54]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54]],[175.97,176.86,[175.97,176.06,176.32]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66]],[178.02,179.07,[178.02,178.68]],[180.04,181.07,[180.04,180.7]],[182.04,182.94,[182.04,182.64]],[184.04,184.81,[184.04,184.62]],[186,187.07,[186,186.7]],[188.02,189.07,[188.02,188.7]],[190.05,190.94,[190.05,190.64]],[191.76,198.53,[191.76,192.02,192.48]],[199.56,200.49,[199.56,199.8,200.04]]]');
const SONG_SECTIONS: [string, number, number][] = [
  ['intro', 0, 15.59], ['verse-1', 15.59, 47.56], ['chorus-1', 47.56, 63.99], ['chant-1', 63.99, 79.56], ['verse-2', 79.56, 111.56], ['chorus-2', 111.56, 127.99],
  ['chant-2', 127.99, 143.57], ['bridge', 143.57, 161.57], ['chorus-3', 161.57, 177.99], ['chant-3', 177.99, 199.57], ['outro', 199.57, 200.5],
];
const SONG_LINES: LyricLine[] = SONG_TIMES.map(([start, end, starts], i) =>
  starts.length ? { ...timedLine(`s${i}`, starts, ['la'], Math.max(0.1, end - starts.at(-1)!)), start, end } : ({ id: `s${i}`, text: 'la la', start, end, words: [] } as unknown as LyricLine),
);
const SONG_BEATS = Array.from({ length: 401 }, (_, i) => 0.088 + (i * (200.072 - 0.088)) / 400);
const SONG_MANIFEST = {
  lyrics: SONG_LINES,
  sections: SONG_SECTIONS.map(([label, from, to]) => ({ label, from, to })),
  beats: { bpm: 120, list: SONG_BEATS.map(t => ({ t, strength: 0.5 })) },
  audio: { src: '', duration: 200.5 },
} as unknown as Manifest;
const sectionOfTime = (t: number) => SONG_SECTIONS.find(([, a, b]) => t >= a && t < b)?.[0].replace(/-\d+$/, '') ?? 'none';

test('liquid-warp: on the demo song at the default, the liquid runs while a block holds and the block is still read', () => {
  const p = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
  let hold = 0;
  let shown = 0;
  let long = 0;
  let longShows = 0;
  for (const { block, frames } of posesOf(p)) {
    const a = block.from + block.enter;
    const z = block.to - block.exit;
    const inHold = frames.filter(f => f.t >= a && f.t < z);
    const visible = inHold.filter(f => eachWay(f.pose, p.o.look) > VISIBLE).length;
    hold += inHold.length;
    shown += visible;
    if (['verse', 'chorus', 'bridge'].includes(sectionOfTime(block.sung)) && z - a >= 0.9) {
      long++;
      if (visible > 0) longShows++;
    }
    // at rest at least half of its time on screen, 0.25 s at a time; never a peak as a word starts
    const rest = frames.filter(f => f.pose.rest).length;
    assert.ok(rest >= frames.length / 2, `${block.id} is at rest for ${rest} of its ${frames.length} frames`);
    for (const r of runsOf(frames, f => f.pose.rest)) assert.ok(lengthOf(r) >= 0.25 - 1e-6, `${block.id}: a rest of ${lengthOf(r).toFixed(2)} s at ${r[0].toFixed(2)}`);
    for (const l of block.lines)
      for (const w of l.words)
        if (w.start >= block.from && w.start < block.to)
          assert.notEqual(poseAt(block, p.o, p.frame, w.start, block.size)!.level, 'peak', `${block.id}: a word starts at ${w.start} s under a peak`);
    // read once plainly first: the first 0.25 s after it arrives is at rest
    const arrive = frames.find(f => f.pose.rest);
    if (arrive)
      for (const f of frames.filter(f => f.t >= arrive.t && f.t < arrive.t + 0.25 - 1e-6 && f.t < z)) assert.ok(f.pose.rest, `${block.id} moves at ${f.t.toFixed(2)} s, before it is read`);
  }
  assert.ok(longShows >= 0.7 * long, `${longShows} of the ${long} verse, chorus and bridge blocks that hold 0.9 s show a ripple`);
  assert.ok(shown >= 0.25 * hold, `a ripple shows over ${((100 * shown) / hold).toFixed(1)} % of the holds`);
});

// The blocks the part bound moves on the three-part score at the default: the last block of each part that ends just
// before another part's line (each verse into its chorus, each chorus into its chant, the first two chants into the
// verse and the bridge after them). Every other block is as it would be with the part alone.
const MOVED_THREE = ['s42-42', 's99-75', 's58-15', 's115-31', 's158-47', 's66-7', 's123-15'];
// Two scores for the part tests: the three-part one shot on the demo, and one that splits the song into four parts
const SCORES = {
  three: { default: 'liquid-warp', chorus: ['liquid-warp', { warp: { on: 'beat' } }], chant: ['liquid-warp', { reflection: true }] },
  four: { default: 'liquid-warp', verse: ['liquid-warp', { look: 'smear' }], chant: ['liquid-warp', { warp: { on: 'beat' } }], bridge: ['liquid-warp', { look: 'fringe' }] },
} as const;
const partsOf = (score: unknown, handover: number, manifest: Manifest = SONG_MANIFEST) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  splitByScore(SONG_LINES, (SONG_MANIFEST as any).sections, score as any, ['liquid-warp']).map(part => {
    const options = { ...(part.options as object), handover };
    return {
      lines: part.lines,
      bound: plan({ lines: part.lines, region: REGION, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE }),
      free: plan({ lines: part.lines, region: REGION, options: optionsOf(options), manifest: { ...manifest, lyrics: [] }, fps: FPS, measure: STAND_IN_MEASURE }),
    };
  });
/** The frames two parts draw together above faint strength, in runs; and the blocks the bound moved, with how they end. */
const partReport = (parts: ReturnType<typeof partsOf>) => {
  const runs: [number, number][] = [];
  let run = 0;
  for (let i = 0; i < 200.5 * FPS; i++) {
    const t = i / FPS;
    const strong = parts.filter(p => (liveAt(p.bound, t)?.pose.opacity ?? 0) > 0.2).length;
    if (strong > 1) run++;
    else if (run) (runs.push([t - run / FPS, run]), (run = 0));
  }
  const moved = parts.flatMap(p => {
    const own = new Set(p.lines.map(l => l.id));
    const foreign = SONG_LINES.filter(l => !own.has(l.id) && l.words.length).map(l => l.words[0].start);
    const free = new Map(p.free.blocks.map(b => [b.id, b]));
    return posesOf(p.bound)
      .filter(({ block }) => {
        const f = free.get(block.id);
        return !f || Math.abs(f.to - block.to) > 1e-6 || Math.abs(f.exit - block.exit) > 1e-6;
      })
      .map(({ block, frames }) => {
        const words = block.lines.flatMap(l => l.words);
        const lastStart = Math.max(...words.map(w => w.start));
        const lastLine = Math.max(...block.lines.map(l => l.words[0]?.start ?? -Infinity));
        // where the other part's block may arrive: LATE before its first word, a frame more
        const room = Math.min(Infinity, ...foreign.filter(t => t > lastLine + 1e-6)) - 0.2 - 1 / FPS;
        const whole = Math.max(0, ...runsOf(frames, f => f.pose.rest).map(lengthOf));
        return { id: block.id, to: block.to, exit: block.exit, lastStart, room, whole };
      });
  });
  return { runs, moved };
};

test('liquid-warp: two parts of a score never draw on top of each other, and the bound never cuts a sung word short', () => {
  for (const [name, score] of Object.entries(SCORES))
    for (const handover of [0, DEFAULTS.handover, 1]) {
      const parts = partsOf(score, handover);
      assert.ok(parts.length >= 3, `${name}: ${parts.length} parts`);
      const { runs, moved } = partReport(parts);
      for (const [t, n] of runs) assert.ok(n <= 2, `${name}, handover ${handover}: two parts draw together for ${n} frames at ${t.toFixed(2)} s`);
      for (const b of moved) {
        // its last word drawn whole for LAST_WORD (0.25 s) before it pools, or up to the other part's arrival where
        // the song leaves less
        const drawn = b.to - (b.exit > 1 / FPS + 1e-9 ? b.exit : 0);
        assert.ok(drawn >= Math.min(b.lastStart + 0.25, b.room - 1 / FPS) - 1e-6, `${name}, handover ${handover}: ${b.id} leaves at ${b.to.toFixed(2)} s, ${(b.to - b.lastStart).toFixed(2)} s after its last word starts`);
        assert.ok(b.whole >= 0.25 - 1e-6, `${name}, handover ${handover}: ${b.id} is whole for ${b.whole.toFixed(3)} s`);
      }
    }
  // at the default, the three-part score's bound moves only the blocks that end a part before another part's line
  const { moved } = partReport(partsOf(SCORES.three, DEFAULTS.handover));
  assert.deepEqual(moved.map(b => b.id), MOVED_THREE);
  // the verse's last line before the chorus (111.28 s) keeps its whole quarter second
  assert.ok(moved.find(b => b.id === 's99-75')!.whole >= 0.25 - 1e-6);
});

test('liquid-warp: with the song as one part, the bound changes nothing; with no lyrics in the manifest a part plans as before', () => {
  const lyrics = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
  const none = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: { ...SONG_MANIFEST, lyrics: [] }, fps: FPS, measure: STAND_IN_MEASURE });
  assert.equal(JSON.stringify(lyrics.blocks), JSON.stringify(none.blocks));
});

test('liquid-warp: on the whole demo song, a block pools LAST_WORD after its last word starts, or leaves on the cut', () => {
  const p = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
  for (const b of p.blocks) {
    const last = Math.max(...b.lines.flatMap(l => l.words.map(w => w.start)));
    if (b.exit > 1 / FPS + 1e-9) assert.ok(b.to - b.exit >= last + 0.25 - 1e-6, `${b.id} pools ${(b.to - b.exit - last).toFixed(3)} s after its last word starts`);
  }
});
