// glass-lens's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (poseAt, frame by frame, at 24, 30 and 60 fps): the words, and the glass with which words lie under it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { fieldAt, lensMap, MAP_SIDE, pngOf, scaleOf, sourceOf } from '../../src/typokinetics/glass-lens/map.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/glass-lens/options.ts';
import {
  AT_ONCE,
  boxesAt,
  costBound,
  EDGE_FLOOR,
  edgeWidthOf,
  fringeOf,
  letterOf,
  COVER_SHARE,
  COVER_WINDOW,
  coveredAt,
  EARLY,
  FLOOR,
  MIN_COVER,
  outlineOf,
  PASSES_PER_SECOND,
  plan,
  poseAt,
  reachOf,
  settle,
  touches,
  WHOLE,
  WORD_READ,
  type Pass,
  type Pose,
  type StylePlan,
} from '../../src/typokinetics/glass-lens/plan.ts';
import { sectionOf, splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: be4bd8890688 (a liquid glass bubble crossing a plain logotype and bending it) is the default lens,
// and its soft changing outline is { shape: 'blob' }; e616d128be80, d554585a6eab, 0a46d9e9c9c0 and 18c88a949b29 (a glass
// letter over type) are { shape: 'letter' }: a flat glass capital, about three times the words' height, sliding by (no
// turning 3D letter, no glass word as the type). c5b678857ae9 (words seen only inside a tumbling lens) is not built: no
// setting does it, as a word readable only inside the glass would break the reading bars.
const BLOB = { shape: 'blob' };
const LETTER = { shape: 'letter' };
const VARIANTS = [BLOB, LETTER];
conform('glass-lens', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const ALL_FPS = [24, 30, 60];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 0, y: 0, width: 300, height: 200 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const name = (g: unknown) => JSON.stringify(g);
const manifestOf = (duration = 220, lyrics: LyricLine[] = []) => ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, fps = FPS) => Array.from({ length: Math.max(0, Math.round((to - from) * fps)) }, (_, i) => from + i / fps);
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${from}-${i}`, texts.join(' '), t, times[words - 1] + step, times));
    t = times[words - 1] + gap;
  }
  return out;
};
const SONGS: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'a chant of two-word lines 2 s apart': run(12, 2, 0.62, 1.38),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a back-to-back line at 0.12 s a word': run(6, 5, 0.12, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a 12-word line at 0.3 s a word': run(2, 12, 0.3, 1),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
  'lines with gaps of 4 s': [...run(3, 4, 0.3, 1.2, 1), ...run(3, 4, 0.3, 1.2, 12), ...run(3, 4, 0.3, 1.2, 24)],
};

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

// ---------------------------------------------------------------------------------------------------------------
// What the frames show

type Sweep = {
  /** Per word: the first frame it shows, the first it is readable (0.9 or more, not under the glass), and the seconds it is so. */
  first: Map<number, number>;
  readable: Map<number, number>;
  plain: Map<number, number>;
  /** Per block: its longest unbroken stretch with every word of it readable together, s. */
  whole: Map<number, number>;
  /** Frames where the glass is over a word in its first WORD_READ. */
  early: string[];
  /** The frames with a word under the glass; the first frame of each pass. */
  covered: number[];
  passStarts: number[];
  /** The glass's fastest move between frames of one pass (region widths a second), and moves faster than its pass's speed. */
  fastest: number;
  jumps: string[];
  /** The most glasses on screen at once. */
  atOnce: number;
  /** Frames where something shows while no block should (in a long gap, on the last frame). */
  frames: number;
};
const sweep = (p: StylePlan, fps: number, to: number, poseOf: (t: number) => Pose = t => poseAt(p, t), from = 0): Sweep => {
  const out: Sweep = { first: new Map(), readable: new Map(), plain: new Map(), whole: new Map(), early: [], covered: [], passStarts: [], fastest: 0, jumps: [], atOnce: 0, frames: 0 };
  const stretch = new Map<number, number>();
  let prev: Pose | null = null;
  for (const t of frames(from, to, fps)) {
    const pose = poseOf(t);
    out.frames++;
    const under = coveredAt(p, pose);
    for (const w of pose.words) {
      if (!out.first.has(w.k)) out.first.set(w.k, t);
      const ok = w.alpha >= 0.9 && !under.has(w.key);
      if (ok) {
        if (!out.readable.has(w.k)) out.readable.set(w.k, t);
        out.plain.set(w.k, (out.plain.get(w.k) ?? 0) + 1 / fps);
      }
      if (under.has(w.key) && t - out.first.get(w.k)! < WORD_READ - 1e-6) out.early.push(`${t.toFixed(3)} s: "${w.text}" under the glass ${(t - out.first.get(w.k)!).toFixed(3)} s after it appeared`);
    }
    const shown = new Set(pose.words.map(w => w.block));
    for (const bi of new Set([...shown, ...stretch.keys()])) {
      const mine = pose.words.filter(w => w.block === bi);
      const all = mine.length === p.blocks[bi].words.length && mine.every(w => w.alpha >= 0.9 && !under.has(w.key));
      const run = all ? (stretch.get(bi) ?? 0) + 1 / fps : 0;
      if (all) stretch.set(bi, run);
      else stretch.delete(bi);
      out.whole.set(bi, Math.max(out.whole.get(bi) ?? 0, run));
    }
    if (under.size) out.covered.push(t);
    const glasses = pose.glasses ?? (pose.glass ? [pose.glass] : []);
    if (glasses.length > out.atOnce) out.atOnce = glasses.length;
    for (const g of glasses) {
      const before = (prev?.glasses ?? (prev?.glass ? [prev.glass] : [])).find(x => x.pass === g.pass);
      if (before) {
        const d = Math.hypot(g.cx - before.cx, g.cy - before.cy);
        const speed = (d * fps) / p.region.width;
        out.fastest = Math.max(out.fastest, speed);
        const v = p.passes[g.pass]?.v ?? p.v;
        if (d > v / fps + 0.5) out.jumps.push(`${t.toFixed(3)} s: the glass moved ${d.toFixed(1)} px in a frame`);
      } else out.passStarts.push(t);
    }
    for (let i = 0; i < glasses.length; i++)
      for (let j = i + 1; j < glasses.length; j++) {
        const [a, b] = [glasses[i], glasses[j]];
        const ra = Math.max(reachOf(a.glass).hx, reachOf(a.glass).hy);
        const rb = Math.max(reachOf(b.glass).hx, reachOf(b.glass).hy);
        if (Math.hypot(a.cx - b.cx, a.cy - b.cy) < ra + rb) out.jumps.push(`${t.toFixed(3)} s: two glasses touch`);
      }
    prev = pose;
  }
  return out;
};
const mostIn = (times: number[], span: number) => Math.max(0, ...times.map(a => times.filter(x => x >= a - 1e-9 && x < a + span - 1e-9).length));

const checkReading = (p: StylePlan, s: Sweep, label: string) => {
  p.words.forEach((w, k) => {
    const first = s.first.get(k);
    const read = s.readable.get(k);
    assert.ok(read !== undefined && first !== undefined, `${label}: the word sung at ${w.s.toFixed(2)} s is never readable`);
    assert.ok(read! <= w.s + 0.2 + 1e-6, `${label}: the word sung at ${w.s.toFixed(2)} s is readable only at ${read!.toFixed(3)} s`);
    assert.ok(first! >= w.s - EARLY - 1e-6, `${label}: the word sung at ${w.s.toFixed(2)} s shows at ${first!.toFixed(3)} s`);
    assert.ok((s.plain.get(k) ?? 0) >= WHOLE - 1e-6, `${label}: the word sung at ${w.s.toFixed(2)} s is whole and outside the glass ${(s.plain.get(k) ?? 0).toFixed(3)} s`);
  });
  for (const b of p.blocks) {
    const whole = s.whole.get(b.index) ?? 0;
    assert.ok(whole >= WHOLE - 1e-6, `${label}: the block from ${b.from.toFixed(2)} s (${b.words.map(w => w.text).join(' ')}) is whole for ${whole.toFixed(3)} s at a stretch`);
  }
  assert.deepEqual(s.early.slice(0, 3), [], `${label}: the glass over words being read`);
};
const checkGlass = (p: StylePlan, s: Sweep, fps: number, label: string) => {
  const cap = COVER_SHARE * COVER_WINDOW * fps + 1;
  assert.ok(mostIn(s.covered, COVER_WINDOW) <= cap, `${label}: words under the glass ${mostIn(s.covered, COVER_WINDOW)} frames of a 2 s window (at most ${cap})`);
  assert.ok(mostIn(s.passStarts, 1) <= PASSES_PER_SECOND, `${label}: ${mostIn(s.passStarts, 1)} passes start in a second`);
  assert.deepEqual(s.jumps.slice(0, 3), [], `${label}: the glass jumps`);
  assert.ok(s.atOnce <= AT_ONCE, `${label}: ${s.atOnce} glasses at once`);
  assert.ok(s.fastest <= p.o.glass.speed + 0.01, `${label}: the glass moves ${s.fastest.toFixed(2)} region widths a second`);
};

// ---------------------------------------------------------------------------------------------------------------
// The reading bars and the glass's bars, on the fast cases

for (const given of LOOKS)
  test(`glass-lens ${name(given)}: on every case every word is readable within 0.2 s of being sung, never shows 0.4 s early, is whole and outside the glass 0.25 s; every block is whole 0.25 s; the glass never crosses a word being read, covers words at most 40 % of any 2 s, starts at most 2 passes a second and never jumps; at 24, 30 and 60 fps`, () => {
    for (const fps of ALL_FPS)
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const s = sweep(p, fps, endOf(lines));
        checkReading(p, s, `${fps} fps ${song}`);
        checkGlass(p, s, fps, `${fps} fps ${song}`);
      }
  });

/** Per block: seconds the glass is over a word of it. */
const coverByBlock = (p: StylePlan, fps: number, to: number) => {
  const out = new Map<number, number>();
  for (const t of frames(0, to, fps)) {
    const pose = poseAt(p, t);
    const under = coveredAt(p, pose);
    for (const bi of new Set(pose.words.filter(w => under.has(w.key)).map(w => w.block))) out.set(bi, (out.get(bi) ?? 0) + 1 / fps);
  }
  return out;
};
/** The share of blocks with the glass at least MIN_COVER over a word of them. */
const crossedShare = (p: StylePlan, fps: number, to: number, which = (_b: number) => true) => {
  const cover = coverByBlock(p, fps, to);
  const blocks = p.blocks.filter(b => which(b.index));
  return blocks.filter(b => (cover.get(b.index) ?? 0) >= MIN_COVER - 1e-6).length / Math.max(1, blocks.length);
};

test('glass-lens: the glass crosses words where there is room (a chant 2 s apart, a slow line, lines with gaps), and trails the singing on ordinary and fast verses: at least a third of their blocks have the glass over a word 0.15 s or more, at 24, 30 and 60 fps, every look', () => {
  for (const song of ['a chant of two-word lines 2 s apart', 'a slow line (words 2 s apart)', 'lines with gaps of 4 s']) {
    const p = planOf(SONGS[song]);
    const s = sweep(p, FPS, endOf(SONGS[song]));
    assert.ok(s.covered.length / FPS >= 0.4, `${song}: words under the glass only ${(s.covered.length / FPS).toFixed(2)} s`);
  }
  for (const given of LOOKS)
    for (const fps of ALL_FPS)
      for (const song of ['an ordinary verse (lines 0.55-1.2 s apart)', 'a fast verse (words 0.2 to 0.4 s apart)', 'a back-to-back verse (the next line 0.03 s after the last word)']) {
        const p = planOf(SONGS[song], given, REGION, manifestOf(), fps);
        const share = crossedShare(p, fps, endOf(SONGS[song]));
        assert.ok(share >= 1 / 3 - 1e-9, `${fps} fps ${name(given)} ${song}: the glass over ${(100 * share).toFixed(0)} % of the blocks`);
        assert.ok(p.passes.some(x => x.kind === 'trail'), `${fps} fps ${name(given)} ${song}: no pass trails the singing`);
      }
});

test('glass-lens: the bars fail a plan whose glass crosses a word as it appears, one that covers words most of the time, and one that jumps', () => {
  const lines = SONGS['a chant of two-word lines 2 s apart'];
  const p = planOf(lines);
  const b = p.blocks[2];
  const w = b.words[0];
  // a glass that sits on the block's first word from the moment it appears
  const sitting = (t: number): Pose => {
    const pose = poseAt(p, t);
    const g = { pass: 99, cx: w.x + w.w / 2, cy: w.y + w.h / 2, glass: p.passes[0].glass };
    return t >= w.on && t < b.to ? { ...pose, glass: g, glasses: [g] } : pose;
  };
  const s1 = sweep(p, FPS, endOf(lines), sitting);
  assert.throws(() => checkReading(p, s1, 'sitting'), /under the glass|whole|never readable/);
  assert.throws(() => checkGlass(p, s1, FPS, 'sitting'), /under the glass|passes|jumps/);
  // a glass that hops from word to word
  const hopping = (t: number): Pose => {
    const pose = poseAt(p, t);
    const ws = pose.words;
    if (!ws.length) return pose;
    const at = ws[Math.floor(t * 3) % ws.length];
    const g = { pass: 0, cx: at.x, cy: at.y + 400, glass: p.passes[0].glass };
    return { ...pose, glass: g, glasses: [g] };
  };
  assert.throws(() => checkGlass(p, sweep(p, FPS, endOf(lines), hopping), FPS, 'hopping'), /jumps|moves/);
});

// ---------------------------------------------------------------------------------------------------------------
// Passes

test('glass-lens: every pass starts and ends wholly outside the region (it slides in and out), moves in a straight line at its speed, and starts at least half a second after the one before', () => {
  for (const given of LOOKS)
    for (const [song, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      const region = p.region;
      const box = { x: region.x, y: region.y, w: region.width, h: region.height };
      p.passes.forEach((ps: Pass, i) => {
        const end = { x: ps.x0 + ps.dx * ps.v * (ps.t1 - ps.t0), y: ps.y0 + ps.dy * ps.v * (ps.t1 - ps.t0) };
        assert.ok(!touches(ps.glass, ps.x0, ps.y0, box), `${song} ${name(given)}: pass ${i} starts inside the region`);
        assert.ok(!touches(ps.glass, end.x, end.y, box), `${song} ${name(given)}: pass ${i} ends inside the region`);
        const want = p.o.glass.speed;
        assert.ok(Math.abs(ps.v / region.width - want) < 1e-9, `${song}: pass ${i} at ${ps.v / region.width} region widths a second`);
        if (i) assert.ok(ps.t0 >= p.passes[i - 1].t0 + 1 / PASSES_PER_SECOND - 1e-9, `${song}: pass ${i} starts ${(ps.t0 - p.passes[i - 1].t0).toFixed(3)} s after the one before`);
      });
    }
});

test('glass-lens: nothing in a long gap (from 2 s after a line to the next), and nothing on the last frame', () => {
  for (const given of LOOKS)
    for (const fps of ALL_FPS) {
      const lines = SONGS['lines with gaps of 4 s'];
      const p = planOf(lines, given, REGION, manifestOf(40), fps);
      const sorted = [...lines].sort((a, b) => a.start - b.start);
      for (let i = 0; i + 1 < sorted.length; i++) {
        if (sorted[i + 1].start - sorted[i].end < 3) continue;
        for (const t of frames(sorted[i].end + 2, sorted[i + 1].start - 0.45, fps)) {
          const pose = poseAt(p, t);
          assert.ok(!pose.words.length && !pose.glass, `${fps} fps ${name(given)}: something at ${t.toFixed(2)} s in the gap`);
        }
      }
      const last = planOf(run(3, 3, 0.3, 0.6, 38), given, REGION, manifestOf(40), fps);
      const pose = poseAt(last, 40 - 1 / fps);
      assert.ok(!pose.words.length && !pose.glass, `${fps} fps: something on the last frame`);
    }
});

// ---------------------------------------------------------------------------------------------------------------
// The whole demo song

test('glass-lens: on the whole demo song (24, 30 and 60 fps, every look) the reading bars and the glass\'s bars hold, the size floor is kept, and the glass crosses words in the chant', { skip: !demo }, () => {
  for (const given of LOOKS)
    for (const fps of ALL_FPS) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      const s = sweep(p, fps, demo!.audio.duration);
      const label = `demo ${name(given)} @${fps}`;
      checkReading(p, s, label);
      checkGlass(p, s, fps, label);
      for (const b of p.blocks) assert.ok(b.size >= FLOOR * 960 - 1e-6, `${label}: a block at ${b.from} s is ${b.size.toFixed(1)} px`);
      const chant = s.covered.filter(t => t >= 63.5 && t < 73.5).length / fps;
      assert.ok(chant >= 1, `${label}: words under the glass ${chant.toFixed(2)} s in the chant`);
      assert.ok(p.passes.length >= 30, `${label}: only ${p.passes.length} passes`);
      if (fps === 30 && !Object.keys(given).length) {
        const crossing = p.passes.filter(x => x.kind === 'cross').length;
        console.log(`demo: ${p.passes.length} passes (${crossing} crossings), words under the glass ${(s.covered.length / fps).toFixed(1)} s of ${demo!.audio.duration} s`);
      }
    }
});

test('glass-lens: on the demo song the glass trails the singing on verse and chorus: at least a third of their blocks have it over a word 0.15 s or more, at 24, 30 and 60 fps, every look', { skip: !demo }, () => {
  for (const given of LOOKS)
    for (const fps of ALL_FPS) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      const sectionOfBlock = (bi: number) => sectionOf(demo!.lyrics.find(l => l.id === p.blocks[bi].lineIds[0])!, demo!.sections as never);
      for (const section of ['verse', 'chorus']) {
        const share = crossedShare(p, fps, demo!.audio.duration, bi => sectionOfBlock(bi) === section);
        assert.ok(share >= 1 / 3 - 1e-9, `demo ${name(given)} @${fps}: the glass over ${(100 * share).toFixed(0)} % of the ${section} blocks`);
      }
    }
});

/** A plan's work against its bound. */
const checkCost = (p: StylePlan, label: string) => assert.ok(p.cost <= costBound(p), `${label}: ${p.cost} path steps, over the bound ${costBound(p)}`);

test('glass-lens: the plan\'s work is bounded by the song\'s length at every corner of glass.size and glass.speed, for every shape (path steps counted against the bound, and a plan in a few seconds)', () => {
  const long = Array.from({ length: 12 }, (_, i) => run(10, 5, 0.3, 0.33, 1 + i * 16)).flat();
  const songs: [string, LyricLine[], Manifest][] = [['a 190 s back-to-back verse', long, manifestOf(200)]];
  if (demo) songs.push(['the demo', demo.lyrics, demo]);
  for (const [label, lines, manifest] of songs)
    for (const shape of ['lens', 'blob', 'letter'])
      for (const size of [0.5, 3])
        for (const speed of [0.2, 1.5]) {
          const t0 = Date.now();
          const p = plan({ lines, region: REGION, options: optionsOf({ shape, glass: { size, speed } }), manifest, fps: FPS, measure: STAND_IN_MEASURE });
          const ms = Date.now() - t0;
          checkCost(p, `${label} ${shape} ${size}/${speed}`);
          assert.ok(ms < 15000, `${label} ${shape} ${size}/${speed}: planned in ${ms} ms`);
        }
});

test('glass-lens: the cost check is needed: a plan that took more path steps than its bound fails it', () => {
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  checkCost(p, 'as planned');
  assert.throws(() => checkCost({ ...p, cost: costBound(p) + 1 }, 'over'), /over the bound/);
});

test('glass-lens: in a score, a part is gone (words and glass) before another part\'s next line, less 0.2 s and a frame, at 24, 30 and 60 fps', { skip: !demo }, () => {
  const scores = [
    { default: ['glass-lens', {}], chorus: ['glass-lens-b', { shape: 'blob' }] },
    { default: ['glass-lens', { shape: 'letter' }], verse: ['other', {}] },
  ];
  for (const fps of ALL_FPS)
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections as never, score as never, ['glass-lens', 'glass-lens-b', 'other']);
      const sorted = [...demo!.lyrics].sort((a, b) => a.start - b.start);
      for (const part of parts.filter(x => x.id !== 'other')) {
        const p = plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE });
        const mine = new Set(part.lines.map(l => l.id));
        for (const b of p.blocks) {
          const lastLine = sorted.find(l => l.id === b.lineIds[b.lineIds.length - 1])!;
          const after = sorted.find(l => l.start > lastLine.start + 1e-9);
          if (!after || mine.has(after.id)) continue;
          const bound = after.start - 0.2 - 1 / fps;
          for (const t of frames(bound + 1e-6, after.start + 0.5, fps)) {
            const pose = poseAt(p, t);
            assert.ok(!pose.words.some(w => w.block === b.index), `${fps} fps: block "${b.words.map(w => w.text).join(' ')}" still shows at ${t.toFixed(3)} s (bound ${bound.toFixed(3)})`);
            assert.ok(!pose.glass || !p.passes[pose.glass.pass] || p.passes[pose.glass.pass].t1 > after.start + 0.5 || p.passes[pose.glass.pass].t0 >= after.start, `${fps} fps: the glass of a pass on block ${b.index} still shows at ${t.toFixed(3)} s`);
          }
        }
      }
    }
});

test('glass-lens: the part bound is needed: planned without the other parts\' lines, a block of a part outlasts the bound', { skip: !demo }, () => {
  const score = { default: ['glass-lens', {}], verse: ['other', {}] };
  const parts = splitByScore(demo!.lyrics, demo!.sections as never, score as never, ['glass-lens', 'other']);
  const part = parts.find(x => x.id === 'glass-lens')!;
  const sorted = [...demo!.lyrics].sort((a, b) => a.start - b.start);
  const mine = new Set(part.lines.map(l => l.id));
  const alone = plan({ lines: part.lines, region: REGION, options: optionsOf({}), manifest: { ...demo!, lyrics: [] }, fps: FPS, measure: STAND_IN_MEASURE });
  const late = alone.blocks.some(b => {
    const lastLine = sorted.find(l => l.id === b.lineIds[b.lineIds.length - 1])!;
    const after = sorted.find(l => l.start > lastLine.start + 1e-9);
    return !!after && !mine.has(after.id) && b.to > after.start - 0.2 - 1 / FPS + 1e-6;
  });
  assert.ok(late, 'no block would outlast the bound without it');
});

// ---------------------------------------------------------------------------------------------------------------
// Shapes, options, edge cases

test('glass-lens: each shape draws a different outline (a circle, a blob that slowly changes, a letter\'s box)', () => {
  const lines = SONGS['a chant of two-word lines 2 s apart'];
  const outlines = LOOKS.map(given => {
    const p = planOf(lines, given);
    const ps = p.passes[0];
    return { shape: ps.glass.shape, at: (t: number) => outlineOf(ps.glass, 500, 500, t) };
  });
  assert.deepEqual(outlines.map(o => o.shape), ['lens', 'blob', 'letter']);
  const radii = (pts: [number, number][]) => pts.map(([x, y]) => Math.hypot(x - 500, y - 500));
  const lens = radii(outlines[0].at(0));
  assert.ok(Math.max(...lens) - Math.min(...lens) < 1e-6, 'the lens is not round');
  const blob = radii(outlines[1].at(0));
  assert.ok(Math.max(...blob) - Math.min(...blob) > 0.05 * Math.max(...blob), 'the blob is round');
  // its outline changes slowly: a little between frames, more over a second
  const step = (a: number[], b: number[]) => Math.max(...a.map((r, i) => Math.abs(r - b[i])));
  const r0 = Math.max(...blob);
  assert.ok(step(blob, radii(outlines[1].at(1 / 30))) < 0.02 * r0, 'the blob changes fast');
  assert.ok(step(blob, radii(outlines[1].at(1))) > 0.02 * r0, 'the blob does not change');
  assert.equal(outlines[2].at(0).length, 4, 'the letter is a box');
  const p = planOf(lines, LETTER);
  assert.equal(p.passes[0].glass.letter?.char, p.blocks[p.passes[0].block].words[0].text[0], 'the letter is its block\'s first letter');
  // the first letter or digit, a whole grapheme: a leading quote or bracket is skipped, a cluster is never cut
  assert.equal(letterOf(['"LET\'S', 'GO']), 'L');
  assert.equal(letterOf(['(HOLD']), 'H');
  assert.equal(letterOf(['...', '9LIVES']), '9');
  assert.equal(letterOf(['కి']), 'కి');
  assert.equal(letterOf(['「夢」']), '夢');
  const quoted = planOf([line('q', '"let\'s go now', 1, 4, [1, 2, 3])], LETTER);
  for (const ps of quoted.passes) assert.equal(ps.glass.letter?.char, 'L');
});

test('glass-lens: the options\' bounds: a value out of range or of the wrong kind falls back to the default; strength 0 is flat glass, more strength bends more', () => {
  const d = settle({});
  for (const [given, field] of [
    [{ strength: 2 }, 'strength'],
    [{ strength: -0.1 }, 'strength'],
    [{ shape: 'cube' }, 'shape'],
    [{ size: 0.9 }, 'size'],
    [{ hold: 9 }, 'hold'],
    [{ fringe: 'yes' }, 'fringe'],
  ] as [Record<string, unknown>, keyof typeof d][])
    assert.deepEqual(settle(optionsOf(given))[field], d[field], name(given));
  assert.deepEqual(settle(optionsOf({ glass: { size: 0.1, speed: 9 } })).glass, d.glass);
  assert.equal(settle(optionsOf({ glass: { size: 2 } })).glass.speed, d.glass.speed, 'glass merges field by field');
  const flat = planOf(SONGS['a chant of two-word lines 2 s apart'], { strength: 0 });
  assert.equal(flat.f0, 1);
  assert.equal(scaleOf(100, flat.f0), 0);
  // flat glass draws no red and blue copies, even with the fringe on
  assert.equal(fringeOf(flat.o, 100), 0);
  assert.ok(fringeOf(settle({}), 100) > 0);
  assert.equal(fringeOf(settle({ fringe: false }), 100), 0);
  assert.ok(planOf([], { strength: 1 }).f0 < planOf([], {}).f0);
  // a bigger glass on a bigger setting, a faster one on a faster setting
  const lines = SONGS['a chant of two-word lines 2 s apart'];
  assert.ok(planOf(lines, { glass: { size: 2 } }).passes[0].glass.r > planOf(lines).passes[0].glass.r);
  assert.ok(planOf(lines, { glass: { speed: 1.2 } }).v > planOf(lines).v);
});

test('glass-lens: the bend\'s map is a PNG of the lens field: no push at the middle and outside the disc, a push toward the middle in between, the middle magnified 1/f0 times', () => {
  const uri = lensMap();
  assert.match(uri, /^data:image\/png;base64,/);
  const bytes = Buffer.from(uri.split(',')[1], 'base64');
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(bytes.readUInt32BE(16), MAP_SIDE);
  assert.equal(bytes.readUInt32BE(20), MAP_SIDE);
  assert.deepEqual(fieldAt(0, 0), [0.5, 0.5]);
  assert.deepEqual(fieldAt(0.8, 0.8), [0.5, 0.5]);
  assert.ok(fieldAt(0.5, 0)[0] < 0.5 && fieldAt(-0.5, 0)[0] > 0.5, 'the push is toward the middle');
  // near the middle a point is drawn from f0 of its distance (8-bit map: within a pixel)
  const [sx] = sourceOf(10, 0, 100, 0.625);
  assert.ok(Math.abs(sx - 6.25) < 1, `drawn from ${sx}`);
  // an empty PNG is still a PNG
  assert.equal(pngOf(1, () => [0, 0, 0]).length > 50, true);
});

test('glass-lens: edge cases: a one-word line, a very long line, a line with no word times (spread evenly), a 300 × 200 region (the glass against the type), the first and last line', () => {
  const one = planOf([line('a', 'alone', 2, 3, [2])]);
  assert.equal(one.blocks.length, 1);
  assert.equal(boxesAt(one, 2.5)[0]?.text, 'ALONE');
  const long = planOf([line('a', Array.from({ length: 24 }, (_, i) => `word${i}`).join(' '), 1, 9, Array.from({ length: 24 }, (_, i) => 1 + i / 3))]);
  assert.ok(long.blocks.length > 1, 'a 24-word line is cut into blocks');
  for (const b of long.blocks) assert.ok(b.size >= FLOOR * 960 - 1e-6);
  const bare = planOf([line('a', 'spread over its time', 1, 5)]);
  assert.deepEqual(bare.words.map(w => w.s), [1, 2, 3, 4]);
  // a small region: the glass is still bigger than the words' size and fits it, the words keep the floor, and their
  // edge keeps EDGE_FLOOR px (half of it shows outside the letters)
  for (const given of LOOKS) {
    const small = planOf(SONGS['a chant of two-word lines 2 s apart'], given, SMALL);
    for (const b of small.blocks) assert.ok(b.size >= FLOOR * 200 - 1e-6);
    for (const b of small.blocks) assert.ok(edgeWidthOf(b.size) / 2 >= EDGE_FLOOR / 2 - 1e-9 && edgeWidthOf(b.size) >= 0.05 * b.size);
    for (const ps of small.passes) {
      const { hx, hy } = reachOf(ps.glass);
      assert.ok(Math.max(hx, hy) >= small.blocks[ps.block].size * 0.5 && Math.min(hx, hy) <= 0.6 * 200, `${name(given)}: a glass of ${hx.toFixed(1)} × ${hy.toFixed(1)} px on ${small.blocks[ps.block].size.toFixed(1)} px words`);
    }
    checkReading(small, sweep(small, FPS, 30), `small ${name(given)}`);
  }
  // the first line's first word shows as it is sung, never before 0 s; the last line is gone by the last frame
  const edge = planOf(run(3, 3, 0.3, 0.6, 0), {}, REGION, manifestOf(4));
  assert.equal(edge.blocks[0].from, 0);
  assert.deepEqual(boxesAt(edge, 4 - 1 / FPS), []);
});
