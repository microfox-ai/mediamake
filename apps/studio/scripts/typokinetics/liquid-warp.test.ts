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
  liveAt,
  plan,
  poseAt,
  pushOf,
  REST_BLUR,
  REST_DISP,
  swellAt,
  timeline,
  type StylePlan,
} from '../../src/typokinetics/liquid-warp/plan.ts';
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
        for (const r of runsOf(frames, f => f.pose.warp >= 0.3)) assert.ok(lengthOf(r) <= 0.5 + 1e-6, `${what}: a peak of ${lengthOf(r).toFixed(2)} s at ${r[0].toFixed(2)}`);
        for (const { t, pose } of frames) {
          if (!pose.rest) continue;
          assert.ok(pushOf(block, p.o, pose) / 2 <= REST_DISP * block.size + 1e-6, `${what}: at ${t.toFixed(2)} s at rest the letters move ${(pushOf(block, p.o, pose) / 2).toFixed(2)} px`);
          assert.ok(blurOf(block, pose) <= REST_BLUR, `${what}: at ${t.toFixed(2)} s at rest the letters are blurred`);
          assert.equal(pose.opacity, 1);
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
        assert.ok(pose.warp < 0.3, `${block.id}: "${w.text}" starts at ${w.start} s while the block is at a peak (${pose.warp.toFixed(2)})`);
      }
  }
  // the long line gets a ripple in its held tail
  assert.ok(p.blocks[0].swells.length >= 1, 'the held line gets no ripple');
});

test('liquid-warp: no word starts under a peak on the fast cases either, at the default', () => {
  for (const [what, lines] of FAST_CASES) {
    const p = planOf(lines);
    for (const block of p.blocks)
      for (const l of block.lines)
        for (const w of l.words) {
          if (w.start < block.from || w.start >= block.to) continue;
          const pose = poseAt(block, p.o, p.frame, w.start, block.size)!;
          assert.ok(pose.warp < 0.3, `${what}: "${w.text}" of ${l.id} starts at ${w.start.toFixed(2)} s under a peak (${pose.warp.toFixed(2)})`);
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
  const quincy = p.blocks.find(b => b.lines[0].id === 'v6')!;
  assert.ok(quincy.enter > 0.1 && quincy.enter <= 0.2 + 1e-9, `a line 0.8 s long comes out of blobs over ${quincy.enter.toFixed(3)} s`);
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
  assert.ok(swells.length >= 3, `${swells.length} ripples on the beat`);
  for (const s of swells) assert.ok(beats.some(b => Math.abs(b - s) < 1e-9), `a ripple at ${s} is not on a beat`);
  // a ripple's peak (not the blobs of an entrance or an exit)
  for (const { block, frames } of posesOf(p))
    for (const r of runsOf(frames, f => swellAt(block, f.t) * p.o.warp.strength >= 0.3)) assert.ok(lengthOf(r) <= 0.2 + 1e-6, `a beat peak of ${lengthOf(r).toFixed(2)} s`);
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
