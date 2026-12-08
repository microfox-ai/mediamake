// ink-splash's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (piecesAt, spatterAt, headsAt) on the frames a render draws, at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/ink-splash/options.ts';
import {
  BAND,
  bandOf,
  BLOT_SHARE,
  boxesAt,
  boxOfPts,
  coloursOf,
  contrast,
  FLOOR,
  headsAt,
  INK_COLOURS,
  isWhole,
  KEY_CHANGES,
  MARGIN,
  pictureOf,
  piecesAt,
  plan,
  revealOf,
  ROUGH,
  spatterAt,
  SPECK_CLEAR,
  spotBox,
  SWEEP,
  trusted,
  WHOLE,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/ink-splash/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the default is 011d69551fa8 (a white brush-script word painted on by
// strokes, flecks round it) and the plain ink of 1bed889cab20's reading; gold ink with the most splash is 1bed889cab20;
// black ink in a thin dry brush, a little ink, on a lightened picture is a5f5a9f6e4b5; the heavy painted brush with the
// most splash is ff16226ff6f5; black heavy brush, the most splash, is the closest to 40df438c46a1 and c4706598eea3 (no
// words in them); a cut and no splash is the plain brushed word.
const VARIANTS = [
  { ink: 'gold', splash: 1 },
  { ink: 'sumi', brush: 'mansalva', splash: 0.3 },
  { brush: 'knewave', splash: 1 },
  { ink: 'sumi', brush: 'knewave', splash: 1 },
  { wipe: 'cut', splash: 0 },
];
conform('ink-splash', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

const ALL_FPS = [24, 30, 60];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const REGIONS: Region[] = [{ x: 0, y: 0, width: 1920, height: 1080 }, REGION, { x: 810, y: 440, width: 300, height: 200 }];
const name = (g: unknown) => JSON.stringify(g);
const manifestOf = (duration = 220, lyrics: LyricLine[] = []) => ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times, or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames a render draws from `from` to `to`. */
const framesOf = (from: number, to: number, fps: number) => {
  const out: number[] = [];
  for (let f = Math.ceil(from * fps - 1e-6); f / fps < to - 1e-9; f++) out.push(f / fps);
  return out;
};
/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['ink', 'brush', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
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
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times, 'we run before the <b>thunder</b>'));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'a back-to-back line at 0.12 s a word': run(6, 5, 0.12, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');

// ---------------------------------------------------------------------------------------------------------------
// What the frames show

type Seen = {
  /** Per unit: first and last drawn frames, its longest run of whole frames (s), the frames its edge showed inside its words, its longest run with 3 spots or more (s). */
  first: Map<string, number>;
  last: Map<string, number>;
  whole: Map<string, number>;
  edge: Map<string, number>;
  ink: Map<string, number>;
  /** Per word (unit id + index): the first frame it was readable (painted whole, nothing wiping it). */
  readable: Map<string, number>;
  /** Frames on which two units were drawn. */
  both: number[];
};
const watch = (p: StylePlan, fps: number, from: number, to: number): Seen => {
  const s: Seen = { first: new Map(), last: new Map(), whole: new Map(), edge: new Map(), ink: new Map(), readable: new Map(), both: [] };
  const wholeRun = new Map<string, number>();
  const inkRun = new Map<string, number>();
  for (const t of framesOf(from, to, fps)) {
    const pieces = piecesAt(p, t);
    const spots = spatterAt(p, t);
    const drawn = new Set([...pieces.map(d => d.unit), ...spots.map(d => d.unit), ...headsAt(p, t).map(h => h.unit)]);
    if (drawn.size > 1) s.both.push(t);
    for (const u of p.units) {
      if (!drawn.has(u.id)) {
        wholeRun.set(u.id, 0);
        inkRun.set(u.id, 0);
        continue;
      }
      if (!s.first.has(u.id)) s.first.set(u.id, t);
      s.last.set(u.id, t);
      const w = isWhole(p, u, t) ? (wholeRun.get(u.id) ?? 0) + 1 : 0;
      wholeRun.set(u.id, w);
      s.whole.set(u.id, Math.max(s.whole.get(u.id) ?? 0, w / fps));
      if (pieces.some(d => d.unit === u.id && d.clip && !d.wiping)) s.edge.set(u.id, (s.edge.get(u.id) ?? 0) + 1);
      const n = spots.filter(d => d.unit === u.id).length >= 3 ? (inkRun.get(u.id) ?? 0) + 1 : 0;
      inkRun.set(u.id, n);
      s.ink.set(u.id, Math.max(s.ink.get(u.id) ?? 0, n / fps));
      u.words.forEach((w, k) => {
        const id = `${u.id}#${k}`;
        if (!s.readable.has(id) && revealOf(p, w, t) >= 1 && pieces.some(d => d.unit === u.id && d.word === k && !d.wiping)) s.readable.set(id, t);
      });
    }
  }
  return s;
};
/** The ink is seen on a unit: its ragged edge inside its words on 2 drawn frames or more, and 3 spots or more standing for 0.15 s or more. */
const inkSeen = (s: Seen, u: Unit) => (s.edge.get(u.id) ?? 0) >= 2 && (s.ink.get(u.id) ?? 0) >= 0.15 - 1e-9;

/** The timing bars on a song at fps, from what is drawn. Returns the problems found. */
const timingProblems = (lines: LyricLine[], given: unknown, fps: number, manifest = manifestOf(endOf(lines) + 5)) => {
  const p = planOf(lines, given, REGION, manifest, fps);
  const s = watch(p, fps, 0, endOf(lines));
  const out: string[] = [];
  const late: number[] = [];
  for (const u of p.units) {
    const first = s.first.get(u.id) ?? Infinity;
    const lateness = first - u.words[0].sung;
    late.push(lateness);
    if (lateness > 0.2 + 1e-6 || lateness < -0.2 - 1e-6) out.push(`"${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
    u.words.forEach((w, k) => {
      const at = s.readable.get(`${u.id}#${k}`) ?? Infinity;
      if (at > w.sung + 0.2 + 1e-6) out.push(`"${w.text}" (sung ${w.sung.toFixed(2)}) readable only at ${at.toFixed(3)}`);
      if (at < w.sung - 0.4 - 1e-6) out.push(`"${w.text}" (sung ${w.sung.toFixed(2)}) readable already at ${at.toFixed(3)}`);
    });
    if ((s.whole.get(u.id) ?? 0) < WHOLE - 1e-6) out.push(`"${textOf(u)}" at ${u.start.toFixed(2)} whole for ${(s.whole.get(u.id) ?? 0).toFixed(3)} s`);
  }
  if (late.length > 2 && late[late.length - 1] > late[2] + 1 / fps + 1e-6) out.push('lateness grows along the run');
  if (s.both.length) out.push(`two units drawn at once at ${s.both.slice(0, 3).map(t => t.toFixed(3)).join(', ')}`);
  return { p, s, out };
};

// ---------------------------------------------------------------------------------------------------------------
// Timing

for (const given of LOOKS)
  test(`ink-splash ${name(given)}: on every fast and slow case at 30 fps: first drawn within 0.2 s of its first word, every word readable within 0.2 s of being sung and never more than 0.4 s before, whole 0.25 s, lateness never grows, one unit on a frame`, () => {
    for (const [title, lines] of Object.entries(SONGS)) assert.deepEqual(timingProblems(lines, given, 30).out.slice(0, 4), [], title);
  });

test('ink-splash: the same bars at 24 and 60 fps on every case (default, gold, the cut)', () => {
  for (const fps of [24, 60])
    for (const given of [{}, VARIANTS[0], VARIANTS[4]])
      for (const [title, lines] of Object.entries(SONGS)) assert.deepEqual(timingProblems(lines, given, fps).out.slice(0, 4), [], `${title} @${fps} ${name(given)}`);
});

test('ink-splash: the whole demo song at 24, 30 and 60 fps keeps every bar, and no word is dropped', { skip: !demo && 'no demo song on this computer' }, () => {
  const lines = demo!.lyrics;
  for (const fps of ALL_FPS)
    for (const given of [{}, VARIANTS[2]]) {
      const { p, out } = timingProblems(lines, given, fps, manifestOf(demo!.audio.duration));
      assert.deepEqual(out.slice(0, 4), [], `@${fps} ${name(given)}`);
      assert.equal(p.dropped, 0);
    }
});

test('ink-splash: need tests: the bars catch a late unit, a word painted whole late, a unit whole under 0.25 s, two units on one frame', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const shift = (f: (p: StylePlan) => void) => {
    const p = planOf(lines);
    f(p);
    const s = watch(p, 30, 0, endOf(lines));
    return { p, s };
  };
  // late: the brush starts 0.25 s after the first word
  let { p, s } = shift(q => {
    const u = q.units[3];
    u.start += 0.25;
    for (const w of u.words) w.a += 0.25;
  });
  assert.ok((s.first.get(p.units[3].id) ?? 0) - p.units[3].words[0].sung > 0.2);
  // slow sweep: a word whose brush takes 0.4 s
  ({ p, s } = shift(q => (q.units[2].words[0].d = 0.4)));
  assert.ok((s.readable.get(`${p.units[2].id}#0`) ?? 0) > p.units[2].words[0].sung + 0.2);
  // cut 0.2 s after it is whole
  ({ p, s } = shift(q => (q.units[3].exit = q.units[3].gone = q.units[3].whole + 0.2)));
  assert.ok((s.whole.get(p.units[3].id) ?? 0) < WHOLE);
  // the old unit left on into the next one's brush
  ({ s } = shift(q => (q.units[3].gone += 0.1)));
  assert.ok(s.both.length > 0);
});

// ---------------------------------------------------------------------------------------------------------------
// The sweep, the hold and the handover

test('ink-splash: the edge is ragged and leans, the bristles run ahead of it and only over letters not yet painted; nothing opaque crosses a readable word', () => {
  for (const given of LOOKS)
    for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a fast verse (words 0.2 to 0.4 s apart)']]) {
      const p = planOf(lines, given);
      let edges = 0;
      for (const t of framesOf(0, endOf(lines), 30)) {
        const pieces = piecesAt(p, t);
        for (const d of pieces.filter(x => x.clip && !x.wiping)) {
          edges++;
          // the edge's points (all but the two far corners): they wander at least 0.12 of a letter height off a straight lean
          const pts = d.clip!.slice(1, -1);
          const lean = pts.map(q => q.x - 0.18 * (q.y - (d.y + d.h / 2)));
          assert.ok(Math.max(...lean) - Math.min(...lean) >= 0.12 * d.h, `a straight edge over "${d.text}" at ${t.toFixed(2)}`);
          assert.ok(Math.max(...lean) - Math.min(...lean) <= 2 * ROUGH * d.h + 1e-6);
        }
        const readable = pieces.filter(d => !d.clip);
        for (const h of headsAt(p, t)) {
          const hb = boxOfPts(h.pts);
          for (const d of readable) {
            const ov = Math.max(0, Math.min(hb.x + hb.w, d.x + d.w) - Math.max(hb.x, d.x)) * Math.max(0, Math.min(hb.y + hb.h, d.y + d.h) - Math.max(hb.y, d.y));
            assert.ok(ov <= 1e-6, `a bristle over the readable "${d.text}" at ${t.toFixed(2)}`);
          }
        }
      }
      assert.ok(edges > 0);
    }
  // need test: a straight edge is caught
  const p = planOf([line('a', 'thunder', 1, 3, [1])]);
  const w = p.units[0].words[0];
  w.teeth = w.teeth.map(() => 0);
  const d = piecesAt(p, w.a + w.d / 2)[0];
  const lean = d.clip!.slice(1, -1).map(q => q.x - 0.18 * (q.y - (d.y + d.h / 2)));
  assert.ok(Math.max(...lean) - Math.min(...lean) < 0.12 * d.h);
});

test('ink-splash: while a unit holds it is still: its words drawn whole, no bristles, its ink where it landed and at full size, the same on every frame', () => {
  for (const given of LOOKS) {
    const p = planOf(SONGS['a slow line (words 2 s apart)'], given);
    for (const u of p.units) {
      const frames = framesOf(u.whole + 0.05, u.exit, 30);
      assert.ok(frames.length > 10);
      const ref = JSON.stringify([piecesAt(p, frames[0]).filter(d => d.unit === u.id), spatterAt(p, frames[0]).filter(d => d.unit === u.id)]);
      for (const t of frames) {
        assert.equal(JSON.stringify([piecesAt(p, t).filter(d => d.unit === u.id), spatterAt(p, t).filter(d => d.unit === u.id)]), ref, `${name(given)} "${textOf(u)}" moves at ${t.toFixed(2)}`);
        assert.ok(piecesAt(p, t).every(d => d.clip === null));
        assert.deepEqual(headsAt(p, t), []);
      }
    }
  }
});

test('ink-splash: the same frame draws the same picture whatever was drawn before, and the brush is a closed form of the time (24, 30 and 60 fps agree at shared times)', () => {
  const lines = SONGS['a fast verse (words 0.2 to 0.4 s apart)'];
  const at = (p: StylePlan, t: number) => JSON.stringify([piecesAt(p, t), spatterAt(p, t), headsAt(p, t)]);
  const p = planOf(lines);
  const times = framesOf(0, 9, 30);
  const forward = times.map(t => at(p, t));
  const q = planOf(lines);
  const backward = [...times].reverse().map(t => at(q, t)).reverse();
  assert.deepEqual(backward, forward);
  // drawn at whole seconds, a unit planned at 30 and at 60 fps the same way shows the same words
  const p60 = planOf(lines, {}, REGION, manifestOf(), 60);
  for (const t of [2, 3, 4, 5, 6]) assert.deepEqual(boxesAt(p60, t).map(b => b.text), boxesAt(p, t).map(b => b.text));
});

test('ink-splash: at a direct handover the old unit is off before the new brush starts, with no blank frame between (24, 30 and 60 fps); where there is time the stroke wipes it, else a cut', () => {
  for (const fps of ALL_FPS)
    for (const given of LOOKS)
      for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a fast verse (words 0.2 to 0.4 s apart)'], ...(demo ? [demo.lyrics.filter(l => l.start < 60)] : [])]) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const s = watch(p, fps, 0, endOf(lines));
        assert.deepEqual(s.both, []);
        for (let k = 1; k < p.units.length; k++) {
          const [a, b] = [p.units[k - 1], p.units[k]];
          if (Math.abs(a.gone - b.start) > 1e-9) continue;
          const blank = Math.round(((s.first.get(b.id) ?? 0) - (s.last.get(a.id) ?? 0)) * fps) - 1;
          assert.equal(blank, 0, `@${fps} ${name(given)}: ${blank} blank frames between "${textOf(a)}" and "${textOf(b)}"`);
        }
      }
  // the wipe: on a slow line it sweeps the unit off over several frames, from left to right
  const p = planOf([line('a', 'ink and brush', 1, 3, [1, 1.6, 2.2]), line('b', 'again', 7, 8, [7])]);
  const last = p.units.filter(u => u.lineIds.includes('a')).at(-1)!;
  assert.equal(last.leave, 'wipe');
  const mid = piecesAt(p, (last.exit + last.gone) / 2).filter(d => d.unit === last.id);
  assert.ok(mid.length && mid.every(d => d.wiping && d.clip));
  assert.equal(planOf([line('a', 'ink and brush', 1, 3, [1, 1.6, 2.2])], { wipe: 'cut' }).units.at(-1)!.leave, 'cut');
});

// ---------------------------------------------------------------------------------------------------------------
// The ink round the words

/** Problems with the spots on a frame: a blot over a word's body, blots covering over BLOT_SHARE of a word's box, a speck too near a word. */
const spotProblems = (p: StylePlan, t: number) => {
  const out: string[] = [];
  const pieces = piecesAt(p, t);
  const spots = spatterAt(p, t);
  for (const d of pieces) {
    const box = { x: d.x, y: d.y, w: d.w, h: d.h };
    let covered = 0;
    for (const s of spots.filter(x => x.unit === d.unit)) {
      const b = spotBox(s, s.scale);
      const band = bandOf(d);
      const ov = (a: typeof b, c: typeof b) => Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
      if (s.kind === 'blot') {
        if (ov(b, band) > 0) out.push(`a blot between the letters of "${d.text}" at ${t.toFixed(2)}`);
        covered += ov(b, box);
      } else {
        const c = SPECK_CLEAR * d.size;
        if (ov(b, { x: box.x - c, y: box.y - c, w: box.w + 2 * c, h: box.h + 2 * c }) > 0) out.push(`a speck in "${d.text}" at ${t.toFixed(2)}`);
      }
    }
    if (covered > BLOT_SHARE * d.w * d.h + 1e-6) out.push(`blots cover ${((100 * covered) / (d.w * d.h)).toFixed(1)} % of "${d.text}"`);
  }
  return out;
};

test(`ink-splash: blots stay off the words' body (the middle ${Math.round(100 - 200 * BAND)} %) and cover at most ${BLOT_SHARE * 100} % of a word's box; specks keep clear of the letters; all inside the region (three regions)`, () => {
  for (const region of REGIONS)
    for (const given of LOOKS) {
      const lines = [...SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], line('long', 'internationalisation of everything we know', 15, 18, [15, 15.5, 16, 16.5, 17, 17.5])];
      const p = planOf(lines, given, region);
      for (const t of framesOf(0, 20, 30)) {
        assert.deepEqual(spotProblems(p, t).slice(0, 3), [], `${name(given)} ${JSON.stringify(region)}`);
        for (const s of spatterAt(p, t)) {
          const b = spotBox(s, s.scale);
          assert.ok(b.x >= region.x && b.y >= region.y && b.x + b.w <= region.x + region.width && b.y + b.h <= region.y + region.height, `a spot outside the region at ${t.toFixed(2)}`);
        }
        for (const h of headsAt(p, t)) {
          const b = boxOfPts(h.pts);
          assert.ok(b.x >= region.x && b.y >= region.y && b.x + b.w <= region.x + region.width && b.y + b.h <= region.y + region.height);
        }
      }
    }
  // need test: a blot moved onto a word is caught
  const p = planOf([line('a', 'thunder', 1, 3, [1])], { splash: 1 });
  const u = p.units[0];
  const blot = u.spots.find(s => s.kind === 'blot')!;
  const pc = u.words[0].pieces[0];
  const dx = pc.x + pc.w / 2 - blot.x;
  const dy = pc.y + pc.size / 2 - blot.y;
  Object.assign(blot, { x: blot.x + dx, y: blot.y + dy, drops: blot.drops.map(d => ({ ...d, x: d.x + dx, y: d.y + dy })) });
  assert.ok(spotProblems(p, 2).length > 0);
});

test('ink-splash: the ink lands as the brush passes and then holds still; splash 0 flings none, splash 1 the most', () => {
  const lines = [line('a', 'thunder rolls', 1, 4, [1, 1.5])];
  const counts = [0, 0.3, 0.6, 1].map(splash => planOf(lines, { splash }).units[0].spots.length);
  assert.equal(counts[0], 0);
  for (let k = 1; k < counts.length; k++) assert.ok(counts[k] > counts[k - 1], `${counts}`);
  const p = planOf(lines);
  const u = p.units[0];
  for (const s of u.spots) {
    assert.ok(s.at >= u.start - 1e-9 && s.at <= u.whole + 1e-9, 'a spot lands outside the sweep');
    assert.ok(!spatterAt(p, s.at - 0.02).some(d => d.x === s.x && d.y === s.y));
  }
  const after = spatterAt(p, u.whole + 0.1);
  assert.equal(after.length, u.spots.length);
  assert.ok(after.every(d => d.scale === 1));
});

/** The section of the demo song a time falls in (its label without a trailing number). */
const sectionAt = (t: number) => (demo!.sections.find(s => t >= s.from && t < s.to)?.label ?? 'none').replace(/-\d+$/, '');
/** The share of units whose ink is seen, by section, on the demo song at fps. */
export const seenBySection = (given: unknown, fps: number) => {
  const p = planOf(demo!.lyrics, given, REGION, manifestOf(demo!.audio.duration), fps);
  const s = watch(p, fps, 0, demo!.audio.duration);
  const by = new Map<string, [number, number]>();
  for (const u of p.units) {
    const k = sectionAt(u.words[0].sung);
    const [a, b] = by.get(k) ?? [0, 0];
    by.set(k, [a + (inkSeen(s, u) ? 1 : 0), b + 1]);
  }
  return by;
};
/** The least share of units whose ink is seen, by section, at the default (the card's `suits` says no more). */
const SEEN_FLOOR: Record<string, number> = { verse: 0.9, chorus: 0.9, chant: 0.9, bridge: 0.9 };
test('ink-splash: the ink is seen (the ragged edge inside the words on 2 frames or more, and 3 blots or specks standing 0.15 s or more) on most units of every kind of section of the demo song, at 24, 30 and 60 fps', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of ALL_FPS) {
    const by = seenBySection({}, fps);
    for (const [kind, least] of Object.entries(SEEN_FLOOR)) {
      const [seen, all] = by.get(kind)!;
      assert.ok(seen / all >= least, `@${fps}: ${kind} ${seen} of ${all}`);
    }
  }
  // need test: no splash, no ink seen
  const by = seenBySection({ splash: 0 }, 30);
  assert.equal(by.get('verse')![0], 0);
});

// ---------------------------------------------------------------------------------------------------------------
// Parts, gaps and the ends

const SPLITS: [string, (i: number) => string][] = [
  ['every line', i => (i % 2 ? 'b' : 'a')],
  ['every 2 lines', i => (Math.floor(i / 2) % 2 ? 'b' : 'a')],
  ['every 3 lines', i => (Math.floor(i / 3) % 2 ? 'b' : 'a')],
];
/** Own words dropped under each split, at most (the plain score drops none). */
const DROPPED: Record<string, number> = { 'every line': 0, 'every 2 lines': 0, 'every 3 lines': 0, 'chorus apart': 0, 'chant apart': 0, 'verse apart': 0 };
test("ink-splash: nothing of a part (words, ink or bristles) is drawn past its bound (another part's next line less 0.2 s and a frame), at 24, 30 and 60 fps; no own word is dropped", { skip: !demo && 'no demo song on this computer' }, () => {
  const all = demo!.lyrics;
  const scores: [string, LyricLine[][]][] = SPLITS.map(([title, side]) => {
    const tagged = all.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: side(i) } }) as LyricLine);
    return [title, ['a', 'b'].map(k => tagged.filter(l => l.metadata?.section === k))];
  });
  for (const kind of ['chorus', 'chant', 'verse'])
    scores.push([`${kind} apart`, splitByScore(all, demo!.sections ?? [], { default: 'ink-splash', [kind]: 'other' } as never, ['ink-splash', 'other']).map(x => x.lines)]);
  const sorted = [...all].sort((a, b) => a.start - b.start);
  for (const [title, groups] of scores)
    for (const fps of ALL_FPS) {
      let dropped = 0;
      for (const own of groups) {
        const p = planOf(own, {}, REGION, manifestOf(demo!.audio.duration, all), fps);
        dropped += p.dropped;
        const mine = new Set(own.map(l => l.id));
        for (const u of p.units) {
          const lastLine = u.lineIds[u.lineIds.length - 1];
          const last = own.find(l => l.id === lastLine)!;
          const after = sorted.find(l => l.start > last.start + 1e-9 && l.id !== last.id);
          if (!after || mine.has(after.id)) continue;
          const bound = after.start - MARGIN - 1 / fps;
          for (const t of framesOf(bound + 1e-6, u.gone + 0.1, fps)) {
            const drawn = [...piecesAt(p, t), ...spatterAt(p, t), ...headsAt(p, t)].some(d => d.unit === u.id);
            assert.ok(!drawn, `${title} @${fps}: "${textOf(u)}" drawn at ${t.toFixed(3)}, past its bound ${bound.toFixed(3)}`);
          }
        }
      }
      assert.ok(dropped <= DROPPED[title], `${title} @${fps}: ${dropped} own words dropped`);
    }
});

test('ink-splash: a long gap is left empty, a slow line never goes blank while sung, hold lengthens the stay, nothing on the last frame or before 0 s', () => {
  const lines = [...run(3, 4, 0.3, 1, 1), ...run(3, 4, 0.3, 1, 30)];
  const p = planOf(lines, {}, REGION, manifestOf(40));
  const lastEnd = Math.max(...lines.filter(l => l.start < 10).map(l => l.end));
  for (const t of framesOf(lastEnd + 2, 29.5, 30)) {
    assert.deepEqual(boxesAt(p, t), []);
    assert.deepEqual(spatterAt(p, t), []);
  }
  for (const given of LOOKS)
    for (const slow of [run(3, 3, 2, 3), [line('a', 'thunder', 1, 3)], [line('a', 'hello there', 1, 6)], [line('a', 'あなたの不安にスピーディーに対応', 1, 4)]]) {
      const q = planOf(slow, given);
      for (const l of slow) {
        // something of it is drawn on every frame while it is sung, and it is whole on all but the frames a brush paints
        let notWhole = 0;
        let most = 0;
        for (const t of framesOf(l.start + 0.25, l.end, 30)) {
          assert.ok(piecesAt(q, t).length, `${name(given)} "${l.text}" blank at ${t.toFixed(2)}`);
          notWhole = q.units.some(u => isWhole(q, u, t)) ? 0 : notWhole + 1;
          most = Math.max(most, notWhole);
        }
        assert.ok(most <= Math.ceil(SWEEP * 30) + 1, `${name(given)} "${l.text}" not whole for ${most} frames in a row`);
      }
    }
  const slow = run(3, 3, 2, 3);
  const a = planOf(slow).units.filter(u => u.leave === 'wipe');
  const b = planOf(slow, { hold: 0.5 }).units.filter(u => u.leave === 'wipe');
  a.forEach((u, k) => assert.ok(b[k].exit > u.exit + 0.4));
  const end = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(end, 10 - 1 / 30), []);
  assert.deepEqual(spatterAt(end, 10 - 1 / 30), []);
  const first = planOf([line('a', 'right now', 0, 1, [0, 0.4])]);
  for (const t of [-0.1, -0.02]) assert.deepEqual([...boxesAt(first, t), ...spatterAt(first, t)], []);
  if (demo) {
    const q = planOf(demo.lyrics, {}, REGION, manifestOf(demo.audio.duration));
    assert.deepEqual([...boxesAt(q, demo.audio.duration - 1 / 30), ...spatterAt(q, demo.audio.duration - 1 / 30)], []);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Colour, brightness, size, options

/** The moments a unit's look changes on the drawn frames: it is first drawn, its key colour comes or goes, it is gone. */
const changesOf = (p: StylePlan, u: Unit, fps: number) => {
  const out: number[] = [];
  let prev = 'off';
  for (const t of framesOf(u.start - 0.1, u.gone + 0.1, fps)) {
    const pieces = piecesAt(p, t).filter(d => d.unit === u.id);
    const now = pieces.length ? `on|${pieces.map(d => d.role).join()}` : 'off';
    if (now !== prev && !(prev.startsWith('on') && now.startsWith('on') && !now.includes('key') && !prev.includes('key'))) out.push(t);
    prev = now;
  }
  return out;
};
test('ink-splash: at most 3 colour or brightness changes of a unit a second (the arrival counted); only a marked word takes the key colour, at most 3 key changes a second over everything drawn', () => {
  const marked = run(20, 2, 0.25, 0.25).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS)
    for (const lines of [...Object.values(SONGS), marked]) {
      const p = planOf(lines, given);
      for (const u of p.units) {
        const ch = changesOf(p, u, 30);
        for (const a of ch) assert.ok(ch.filter(x => x >= a && x < a + 1 - 1e-9).length <= 3, `"${textOf(u)}": ${ch.length} changes`);
      }
      const keys: number[] = [];
      let prev = '';
      for (const t of framesOf(0, endOf(lines), 30)) {
        const now = [...new Set(piecesAt(p, t).filter(d => d.role === 'key').map(d => d.unit))].join();
        if (now !== prev) keys.push(t);
        prev = now;
      }
      for (const a of keys) assert.ok(keys.filter(x => x >= a && x < a + 1 - 1e-9).length <= KEY_CHANGES, `${name(given)}: key colour changes over 3 a second from ${a.toFixed(2)}`);
    }
  const p = planOf([line('a', 'cape on', 1, 2, [1, 1.3], '<b>cape</b> on')]);
  const at = piecesAt(p, p.units[0].whole + 0.05);
  assert.ok(at.find(d => d.text === 'cape')!.role === 'key' && at.find(d => d.text === 'on')!.role === 'word');
  // need test: a marked word every 0.25 s, each its own unit, all in the key colour, breaks the cap
  const q = plan({ lines: marked, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, Array.from({ length: 40 }, (_, i) => [i, i] as [number, number]));
  for (const u of q.units) if (u.words.some(w => w.key)) u.keyColour = true;
  const keys: number[] = [];
  let prev = '';
  for (const t of framesOf(0, 20, 30)) {
    const now = [...new Set(piecesAt(q, t).filter(d => d.role === 'key').map(d => d.unit))].join();
    if (now !== prev) keys.push(t);
    prev = now;
  }
  assert.ok(keys.some(a => keys.filter(x => x >= a && x < a + 1 - 1e-9).length > KEY_CHANGES));
});

test('ink-splash: every ink holds on black, mid-grey and white (the ink or its edge at contrast 4.5 or more), and the key colour is never the ink', () => {
  for (const ink of ['plain', 'sumi', 'gold'] as const) {
    const c = coloursOf(trusted({ ink }));
    for (const bg of ['#000000', '#808080', '#ffffff']) assert.ok(Math.max(contrast(c.fill, bg), contrast(c.edge, bg)) >= 4.5, `${ink} on ${bg}`);
    assert.ok(contrast(c.fill, c.edge) >= 7, `${ink}: its edge`);
    assert.notEqual(c.key, c.fill);
  }
  // the video's word colour is the plain ink, and its edge turns light under a dark one
  assert.equal(coloursOf(trusted({}), { word: '#202020' }).edge, '#f3ede2');
  assert.equal(coloursOf(trusted({}), { word: '#ffd0a0' }).edge, '#15110d');
  assert.notEqual(coloursOf(trusted({}), { word: '#e8432a', hero: '#e8432a' }).key, '#e8432a');
  assert.deepEqual(INK_COLOURS.sumi.fill, coloursOf(trusted({ ink: 'sumi' }), { word: '#ffffff' }).fill);
  assert.equal(pictureOf([], { ink: 'sumi' })(3), 'light');
  assert.equal(pictureOf([], {})(3), null);
});

test(`ink-splash: no word is drawn under ${FLOOR} of the region's shorter side, in three regions, on long lines`, () => {
  const lines = [...SONGS['a line at 0.12 s a word'], line('w', Array.from({ length: 20 }, (_, i) => `word${i}`).join(' '), 20, 28), line('one', 'Unbelievable', 30, 32, [30])];
  for (const region of REGIONS)
    for (const given of LOOKS) {
      const p = planOf(lines, given, region, manifestOf(40));
      const floor = FLOOR * Math.min(region.width, region.height);
      for (const u of p.units) for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= floor - 1e-6, `${name(given)} "${pc.text}" ${pc.size.toFixed(1)} < ${floor.toFixed(1)}`);
    }
});

test('ink-splash: options: a wrong value draws the default look; the looks differ; one or two words centred', () => {
  assert.deepEqual(trusted({ brush: 'crayon', ink: 'blue', splash: 3, wipe: 'fade', size: 'big', hold: -1 }), DEFAULTS);
  const lines = [line('a', 'thunder rolls', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { ink: 'nope' }), 2), boxesAt(planOf(lines), 2));
  const sig = (given: unknown) => JSON.stringify([planOf(lines, given).o, spatterAt(planOf(lines, given), 2.5).length]);
  assert.equal(new Set(LOOKS.map(sig)).size, LOOKS.length);
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  for (const u of p.units) {
    assert.ok(Math.abs(u.block.x + u.block.w / 2 - 1440) < 1 && Math.abs(u.block.y + u.block.h / 2 - 540) < 1);
    assert.ok(u.words.length <= 2, `"${textOf(u)}" on an ordinary verse`);
  }
});
