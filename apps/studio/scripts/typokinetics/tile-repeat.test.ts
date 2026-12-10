// tile-repeat's tests: the conformance tests every style passes, then the style's own, read from what it draws.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/tile-repeat/options.ts';
import {
  boxesAt,
  drawAt,
  EARLY,
  FLOOR,
  isPlain,
  MIN_STEP,
  PART_MARGIN,
  plan,
  RATIO,
  rowBox,
  WHOLE,
  type Drawn,
  type StylePlan,
} from '../../src/typokinetics/tile-repeat/plan.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default, a block zooming out into a grid of its
// repeats and back, is c9c902b877e0): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 69f9b944b56d: the stack breaks into mirrored quarter tiles that spin and snap back to the whole block
  { move: 'pinwheel' },
  // d04f3c6a876d: a circle or diamond window swaps the type's colours over the repeated words
  { invert: true },
  // 640d5daa3033: panels of the block skew, stretch and slice in turn
  { move: 'warp', grid: 3 },
  // e9a091b6f665: a fine grid of the repeated stack sheared and sliced, the repeats strong
  { move: 'warp', grid: 4, texture: 0.6 },
];
conform('tile-repeat', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const FRAME = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SHORT = Math.min(REGION.width, REGION.height);
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const say = (o: unknown) => JSON.stringify(o);
const manifestOf = (duration: number, beats: number[] = [], lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, sections: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, audio: { src: '', duration } }) as unknown as Manifest;
/** A line sung word by word at the given times. */
const sung = (id: string, times: number[], texts: string[], tail = 0.3): LyricLine =>
  ({ id, text: texts.join(' '), start: times[0], end: times[times.length - 1] + tail, words: texts.map((text, i) => ({ text, start: times[i], end: (times[i + 1] ?? times[i] + tail) - 0.02 })) }) as unknown as LyricLine;
const bare = (id: string, start: number, end: number, text: string): LyricLine => ({ id, text, start, end, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
/** Frames from `from` up to `to`, `to` itself included when it falls on one. */
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.floor((to - from) * FPS + 1e-6) + 1) }, (_, i) => from + i * FRAME);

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
];
const BEATS = Array.from({ length: 400 }, (_, i) => 0.05 + i * 0.5);

/** The reading tile of what is drawn. */
const reading = (d: Drawn) => d.tiles.find(t => t.reading)!;
/** Whether the block is readable now: at rest, at 0.9 of full strength or more, its reading tile upright and big enough. */
const readable = (d: Drawn | null) =>
  !!d && d.rest && d.alpha >= 0.9 && d.piece.block.rows.every(r => rowBox(reading(d), d.piece.block, r).h >= FLOOR * SHORT - 1e-6 || d.piece.block.smallest < FLOOR * SHORT);

/** The drawn layout without the words: each tile's cell, bend and strength, and the window. */
const layoutSig = (d: Drawn | null) =>
  d
    ? JSON.stringify([
        d.tiles.map(t => [t.i, t.j, Math.round(t.bend.turn), t.bend.mx, t.bend.my, t.bend.sx.toFixed(2), t.bend.skx.toFixed(1), t.bend.amp.toFixed(3), t.alpha.toFixed(2)]),
        d.window?.[0].map(v => Math.round(v)),
      ])
    : '';
/** The times the drawn layout starts to change (a step leaving rest), over a stretch. */
const changesOf = (p: StylePlan, from: number, to: number): number[] => {
  const out: number[] = [];
  let prev: Drawn | null = null;
  for (const t of frames(from, to)) {
    const d = drawAt(p, t);
    if (prev && d && prev.rest && !d.rest) out.push(t);
    else if (prev && d && prev.rest && d.rest && prev.piece !== d.piece && layoutSig(prev) !== layoutSig(d) && layoutSig(prev) && layoutSig(d)) out.push(t);
    prev = d;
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

test('tile-repeat: the reading tile is always upright, unmirrored, unwarped, at full strength, and the repeats are dimmer', () => {
  for (const look of LOOKS)
    for (const [name, lines] of [...CASES, ['a slow verse', verse(4, 4, 0.45, 1.5)] as [string, LyricLine[]]]) {
      const p = planOf(lines, look, manifestOf(60, BEATS));
      let tiled = 0;
      for (const t of frames(0, 30)) {
        const d = drawAt(p, t);
        if (!d) continue;
        assert.equal(d.tiles[0].reading, true, `${say(look)} ${name}: the first tile at ${t.toFixed(2)} s is not the reading tile`);
        const r = reading(d);
        assert.equal(d.tiles.filter(x => x.reading).length, 1);
        assert.ok(isPlain(r.bend), `${say(look)} ${name}: the reading tile is bent at ${t.toFixed(2)} s`);
        assert.ok(Math.abs(r.m[1]) < 1e-9 && Math.abs(r.m[2]) < 1e-9 && r.m[0] > 0 && Math.abs(r.m[0] - r.m[3]) < 1e-9, `${say(look)} ${name}: the reading tile is turned at ${t.toFixed(2)} s`);
        assert.equal(r.alpha, 1);
        for (const x of d.tiles) if (!x.reading) assert.ok(x.alpha < 0.95, `${say(look)} ${name}: a repeat as strong as the reading tile at ${t.toFixed(2)} s`);
        if (d.tiles.length > 1) tiled++;
      }
      if (name === 'a slow verse') assert.ok(tiled > 0, `${say(look)}: never tiled on a slow verse`);
    }
});

test('tile-repeat: every word is readable within 0.2 s of being sung, every block is whole for 0.25 s, never late', () => {
  for (const look of LOOKS)
    for (const beats of [[], BEATS])
      for (const [name, lines] of CASES) {
        const p = planOf(lines, look, manifestOf(60, beats));
        const what = `${say(look)} ${name}${beats.length ? ' (beats)' : ''}`;
        for (const q of p.pieces) {
          // never late, never early: the block's first drawn frame is at its first word's start
          const first = frames(q.from - 0.3, q.from + 0.3).find(t => drawAt(p, t)?.piece === q);
          assert.ok(first !== undefined && first - q.words[0].start <= 0.2 + 1e-6 && first - q.words[0].start >= -0.2 - FRAME, `${what}: a block sung at ${q.words[0].start.toFixed(2)} s first drawn at ${first?.toFixed(2)}`);
          for (const w of q.words) {
            const ok = frames(Math.max(q.from, w.start - EARLY), w.start + 0.2 + 1e-6).some(t => {
              const d = drawAt(p, t);
              return d?.piece === q && readable(d);
            });
            assert.ok(ok, `${what}: "${w.text}" sung at ${w.start.toFixed(2)} s is not readable by 0.2 s after`);
          }
          // whole: the longest stretch it is readable
          let run = 0;
          let best = 0;
          for (const t of frames(q.from, q.to + FRAME)) {
            const d = drawAt(p, t);
            run = d?.piece === q && readable(d) ? run + 1 : 0;
            best = Math.max(best, run);
          }
          if (q.to - q.from >= WHOLE + 0.2) assert.ok(best * FRAME >= WHOLE - 1e-6, `${what}: the block at ${q.from.toFixed(2)} s is whole for ${(best * FRAME).toFixed(3)} s`);
        }
      }
});

test('tile-repeat: the layout changes at most 3 times a second, whatever the tempo, and the tiling shows at verse pace', () => {
  const tempos = [[], BEATS, Array.from({ length: 2000 }, (_, i) => i * 0.1)];
  for (const look of LOOKS)
    for (const beats of tempos)
      for (const [name, lines] of [...CASES, ['a slow verse', verse(4, 4, 0.45, 1.5)] as [string, LyricLine[]]]) {
        const p = planOf(lines, look, manifestOf(60, beats));
        const changes = changesOf(p, 0, 40);
        assert.ok(mostInASecond(changes) <= 3, `${say(look)} ${name}: ${mostInASecond(changes)} changes in a second (${changes.map(t => t.toFixed(2)).join(', ')})`);
        // steps are at least MIN_STEP apart in the plan too
        p.steps.filter(s => s.d > 0).forEach((s, i, all) => i && assert.ok(s.t - all[i - 1].t >= MIN_STEP - 1e-6));
      }
  // at verse pace (the fast verse) the grid is tiled on many frames and steps several times
  for (const look of LOOKS) {
    const p = planOf(FAST, look, manifestOf(60, BEATS));
    const drawn = frames(1, 12).map(t => drawAt(p, t)).filter(Boolean) as Drawn[];
    const tiled = drawn.filter(d => d.tiles.length > 1).length;
    assert.ok(tiled > drawn.length * 0.35, `${say(look)}: tiled on ${tiled} of ${drawn.length} frames of the fast verse`);
    assert.ok(changesOf(p, 1, 12).length >= 6, `${say(look)}: only ${changesOf(p, 1, 12).length} changes on the fast verse`);
  }
});

test('tile-repeat: the reading tile keeps the size floor, and no row is under a quarter of the biggest beside it', () => {
  for (const look of LOOKS) {
    const p = planOf([...FAST, ...verse(4, 3, 0.4, 1)], look, manifestOf(60, BEATS));
    for (const t of frames(0, 30)) {
      const d = drawAt(p, t);
      if (!d) continue;
      const hs = d.piece.block.rows.map(r => rowBox(reading(d), d.piece.block, r).h);
      if (d.rest) for (const h of hs) assert.ok(h >= FLOOR * SHORT - 1e-6, `${say(look)}: a word ${h.toFixed(1)} px high at ${t.toFixed(2)} s`);
      assert.ok(Math.min(...hs) * RATIO >= Math.max(...hs) - 1e-6 && Math.min(...hs) * 4 >= Math.max(...hs));
    }
  }
});

test('tile-repeat: with beats the steps fall on beats or on arrivals; with sparse beats there are fewer steps', () => {
  const lines = verse(8, 4, 0.35, 1.6);
  const dense = planOf(lines, {}, manifestOf(60, BEATS));
  const sparse = planOf(lines, {}, manifestOf(60, Array.from({ length: 20 }, (_, i) => 0.05 + i * 3)));
  const none = planOf(lines, {}, manifestOf(60));
  const starts = new Set(dense.pieces.map(q => q.from.toFixed(4)));
  for (const s of dense.steps.filter(s => s.d > 0)) assert.ok(starts.has(s.t.toFixed(4)) || BEATS.some(b => Math.abs(b - s.t) < 1e-6), `a step at ${s.t.toFixed(2)} s is on no beat and no arrival`);
  const count = (p: StylePlan) => p.steps.filter(s => s.d > 0).length;
  assert.ok(count(sparse) < count(dense), `sparse beats ${count(sparse)}, dense ${count(dense)}`);
  assert.ok(count(none) > 0);
});

test('tile-repeat: in a 2 s gap the tiles keep living and nothing is gone early; then it zooms back to one block and fades', () => {
  for (const look of LOOKS) {
    const lines = [sung('a', [1, 1.3, 1.6], ['light', 'it', 'up']), sung('b', [4.2, 4.5], ['we', 'run'])];
    const p = planOf(lines, look);
    const end = lines[0].end;
    assert.ok(boxesAt(p, end + 1.2).length, `${say(look)}: gone before ${(end + 1.2).toFixed(2)} s`);
    assert.ok(changesOf(p, 1.9, end + 1.5).length >= 1, `${say(look)}: nothing moves in the gap`);
    // the last steady frame before it fades is one block again
    const q = p.pieces.find(x => x.words[0].text === 'light')!;
    const d = drawAt(p, q.to - q.fadeOut - FRAME);
    assert.ok(d && d.rest && d.tiles.length === 1, `${say(look)}: not back to one block before the fade (${d?.tiles.length} tiles)`);
  }
});

test('tile-repeat: the edge cases plan, draw every word inside the region, and keep their letters', () => {
  const cases: [string, LyricLine[]][] = [
    ['one letter', [sung('a', [1], ['I'])]],
    ['an empty line', [bare('e', 1, 2, ''), sung('a', [2.5, 3], ['still', 'here'])]],
    ['punctuation and digits', [sung('a', [1, 1.3, 1.6, 2], ['No.', '1:', '100%', '(yes)!'])]],
    ['a 20-word line', [sung('a', Array.from({ length: 20 }, (_, i) => 1 + i * 0.3), Array.from({ length: 20 }, (_, i) => `word${i}`))]],
    ['a very long word', [sung('a', [1, 2], ['Supercalifragilisticexpialidocious', 'indeed'])]],
    ['Telugu with spaces', [sung('a', [1, 1.5], ['మనసు', 'పాట'])]],
    ['Telugu with no spaces', [bare('a', 1, 3, 'మనసుపాటపాడు')]],
    ['Japanese with spaces', [sung('a', [1, 1.4], ['心', '歌'])]],
    ['Japanese with no spaces', [bare('a', 1, 3, '心の歌を歌おう')]],
    ['no word times', [bare('a', 1, 3, 'every window holds a spark'), bare('b', 3.2, 5, 'and the night is ours')]],
    ['a word every 0.15 s', verse(2, 14, 0.15, 0.15)],
  ];
  const regions: Region[] = [REGION, { x: 810, y: 440, width: 300, height: 200 }];
  for (const look of LOOKS)
    for (const region of regions)
      for (const beats of [[], BEATS])
        for (const [name, lines] of cases) {
          const p = planOf(lines, look, manifestOf(12, beats), region);
          const seen = new Set<string>();
          for (const t of frames(0, 12)) {
            for (const b of boxesAt(p, t)) {
              assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${say(look)} ${name}: "${b.text}" outside the region at ${t.toFixed(2)} s`);
              for (const ch of b.text.normalize('NFC')) seen.add(ch.toLowerCase());
            }
          }
          const all = lines.map(l => l.text).join('').normalize('NFC').replace(/\s/g, '').toLowerCase();
          for (const ch of all) assert.ok(seen.has(ch), `${say(look)} ${name}: "${ch}" never drawn`);
        }
});

test('tile-repeat: every variant draws a look of its own', () => {
  const lines = verse(4, 3, 0.45, 1.2);
  const seen = new Set<string>();
  for (const look of LOOKS) {
    const p = planOf(lines, look, manifestOf(30, BEATS));
    const s = frames(1, 10)
      .map(t => layoutSig(drawAt(p, t)))
      .join('|');
    assert.ok(!seen.has(s), `${say(look)} draws the same as another look`);
    seen.add(s);
  }
  // the window shows only with invert, and moves only at steps
  const p = planOf(lines, { invert: true }, manifestOf(30, BEATS));
  assert.ok(frames(1, 10).some(t => drawAt(p, t)?.window));
  assert.ok(frames(1, 10).every(t => !drawAt(planOf(lines), t)?.window));
});

test('tile-repeat: a wrong option draws the default look, never a throw', () => {
  const lines = verse(3, 3, 0.4, 1);
  const base = frames(0, 8).map(t => JSON.stringify(boxesAt(planOf(lines), t)));
  for (const bad of [{ move: 'spin' }, { grid: 9 }, { grid: 'big' }, { texture: 2 }, { hold: -1 }])
    assert.deepEqual(
      frames(0, 8).map(t => JSON.stringify(boxesAt(planOf(lines, bad), t))),
      base,
      say(bad),
    );
});

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('tile-repeat: on the demo song every word reads in time, the cap holds and the verse is tiled', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    for (const q of p.pieces)
      for (const w of q.words) {
        const ok = frames(Math.max(q.from, w.start - EARLY), w.start + 0.2 + 1e-6).some(t => {
          const d = drawAt(p, t);
          return d?.piece === q && readable(d);
        });
        assert.ok(ok, `${say(look)}: "${w.text}" at ${w.start.toFixed(2)} s`);
      }
    const changes = changesOf(p, 0, demo!.audio.duration);
    assert.ok(mostInASecond(changes) <= 3, `${say(look)}: ${mostInASecond(changes)} changes in a second`);
    const verseFrames = frames(13.5, 26).map(t => drawAt(p, t)).filter(Boolean) as Drawn[];
    assert.ok(verseFrames.filter(d => d.tiles.length > 1).length > verseFrames.length * 0.35, `${say(look)}: the verse is hardly tiled`);
  }
});

test("tile-repeat: in a score, a part's block is gone before another part's next line can start, never before it is whole for 0.25 s", { skip: !demo }, () => {
  for (const base of [{}, { move: 'pinwheel' }, { hold: 0 }, { hold: 1.8, invert: true }, { move: 'warp' }]) {
    const scores = [
      { default: ['tile-repeat', base], chorus: ['tile-repeat', { ...base, grid: 2 }] },
      { default: ['tile-repeat', base], verse: ['tile-repeat', { ...base, move: 'warp' }], chant: ['tile-repeat', { ...base, move: 'pinwheel' }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['tile-repeat']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => planOf(part.lines, part.options, demo!));
      const what = say(score);
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.filter(l => l.text.trim()).map(l => l.start));
        for (const q of p.pieces) {
          // drawn frames of this block
          const shown = frames(q.from - FRAME, q.to + 0.5).filter(t => drawAt(p, t)?.piece === q);
          const gone = (shown.at(-1) ?? q.from) + FRAME;
          assert.ok(gone - q.from >= WHOLE - 1e-6 || gone >= demo!.audio.duration - 0.1, `${what}: a block at ${q.from.toFixed(2)} s is gone after ${(gone - q.from).toFixed(3)} s`);
          const lastLine = Math.max(...q.words.map(w => w.lineStart));
          const next = Math.min(...others.filter(t => t > lastLine + 1e-6));
          const ownNext = p.pieces.find(r => r.from > q.from);
          if (Number.isFinite(next) && (!ownNext || ownNext.from > next + 1e-6) && next - PART_MARGIN - FRAME > q.from + WHOLE + 0.2)
            assert.ok(gone <= next - PART_MARGIN + 1e-6, `${what}: a block at ${q.from.toFixed(2)} s stays to ${gone.toFixed(3)} s, another part's line starts at ${next.toFixed(3)} s`);
        }
      });
      let both = 0;
      for (const t of frames(0, demo!.audio.duration)) {
        const lit = plans.filter(p => drawAt(p, t)).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

/** The video's frames at `fps` (song time k / fps) from `from` up to `to`. */
const framesAt = (fps: number, from: number, to: number) => {
  const a = Math.ceil(from * fps - 1e-6);
  const b = Math.floor(to * fps + 1e-6);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / fps);
};
/** The longest run of drawn frames (at `fps`) a block is whole: shown, at rest, at 0.9 of full strength or more. */
const wholeFrames = (p: StylePlan, q: StylePlan['pieces'][number], fps: number) => {
  let run = 0;
  let best = 0;
  for (const t of framesAt(fps, q.from, q.to + 1 / fps)) {
    const d = drawAt(p, t);
    run = d?.piece === q && d.rest && d.alpha >= 0.9 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

test('tile-repeat: every block of 0.3 s or longer is whole for 0.25 s counted in drawn frames, at 24, 30 and 60 fps', () => {
  const songs: [string, LyricLine[], Manifest][] = [
    ...CASES.map(([name, lines]) => [name, lines, manifestOf(60, BEATS)] as [string, LyricLine[], Manifest]),
    ...CASES.map(([name, lines]) => [`${name} (no beats)`, lines, manifestOf(60)] as [string, LyricLine[], Manifest]),
    ...(demo ? [['the demo song', demo.lyrics, demo] as [string, LyricLine[], Manifest]] : []),
  ];
  for (const fps of [24, 30, 60])
    for (const look of LOOKS)
      for (const [name, lines, manifest] of songs) {
        const p = plan({ lines, region: REGION, options: optionsOf(look), manifest, fps, measure: STAND_IN_MEASURE });
        const need = Math.ceil(WHOLE * fps - 1e-9);
        for (const q of p.pieces) {
          if (q.to - q.from < 0.3) continue;
          const got = wholeFrames(p, q, fps);
          assert.ok(got >= need, `${say(look)} ${name} at ${fps} fps: the block at ${q.from.toFixed(2)} s (${(q.to - q.from).toFixed(3)} s) is whole for ${got} frames, under ${need}`);
        }
        // never late: a block's first drawn frame is at most 0.2 s after its first word
        for (const q of p.pieces) {
          const first = framesAt(fps, q.from - 0.3, q.from + 0.3).find(t => drawAt(p, t)?.piece === q);
          assert.ok(first !== undefined && first - q.words[0].start <= 0.2 + 1e-6, `${say(look)} ${name} at ${fps} fps: late at ${q.from.toFixed(2)} s`);
        }
      }
});
