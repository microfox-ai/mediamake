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
  BLOT_CLEAR,
  boxesAt,
  boxOfPts,
  coloursOf,
  contrast,
  FLOOR,
  headsAt,
  INK_COLOURS,
  inkAt,
  inkBoxOf,
  isWhole,
  KEY_CHANGES,
  leastOf,
  MARGIN,
  pictureOf,
  piecesAt,
  plan,
  polygonArea,
  REACH_SHARE,
  revealOf,
  ROUGH,
  SIZE_CEIL,
  spatterAt,
  SPECK_CLEAR,
  SPLASH_SHARE,
  spotArea,
  spotBox,
  SPOT_SHARE,
  swashesAt,
  SWEEP,
  trusted,
  WHOLE,
  WIDTH_SHARE,
  WORD_FILL,
  type Drawn,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/ink-splash/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the table): the default is 011d69551fa8 (a white brush-script word painted on by
// strokes, ink flung round it); gold ink in the thin dry brush with the most splash is 1bed889cab20's gold read in
// another face; black ink in the heavy painted brush, a little ink, cut, on a lightened picture is the closest to
// a5f5a9f6e4b5, 40df438c46a1 and c4706598eea3 (the last two have no words); the plain look cut is ff16226ff6f5's
// handover. These three looks are the ones the contact sheets show.
const VARIANTS = [
  { ink: 'gold', brush: 'mansalva', splash: 1 },
  { ink: 'sumi', brush: 'knewave', splash: 0.3, wipe: 'cut' },
  { wipe: 'cut' },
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
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30, flick?: number) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE }, undefined, flick);
/** Inside a polygon (even-odd). */
const inPoly = (pts: { x: number; y: number }[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[i], pts[j]];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
/** How much of a drawn piece the mask shows: the share of a 24 × 8 grid over its box (the middle 60 % of its height, the letters' body) inside its clip. */
const shownOf = (d: Drawn) => {
  if (!d.clip) return 1;
  let n = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 8; j++) if (inPoly(d.clip, d.x + ((i + 0.5) / 24) * d.w, d.y + (0.2 + (0.6 * (j + 0.5)) / 8) * d.h)) n++;
  return n / 192;
};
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
/** The section of the demo song a time falls in (its label without a trailing number). */
const sectionAt = (t: number) => (demo!.sections.find(s => t >= s.from && t < s.to)?.label ?? 'none').replace(/-\d+$/, '');


// ---------------------------------------------------------------------------------------------------------------
// What the frames show

type Seen = {
  /**
   * Per unit: first and last drawn frames, its longest run of whole frames (s), the frames on which the mask covered 3
   * to 97 % of one of its words (summed over its words), its longest run with 3 spots or more standing (s), its longest
   * run with its stroke drawn in full (s).
   */
  first: Map<string, number>;
  last: Map<string, number>;
  whole: Map<string, number>;
  edge: Map<string, number>;
  ink: Map<string, number>;
  stroke: Map<string, number>;
  /** Per word (unit id + index): the frames on which the mask covered 3 to 97 % of it. */
  brushed: Map<string, number>;
  /** Per word (unit id + index): the first frame it was readable (painted whole, nothing wiping it). */
  readable: Map<string, number>;
  /** Frames on which two units were drawn. */
  both: number[];
};
const watch = (p: StylePlan, fps: number, from: number, to: number): Seen => {
  const s: Seen = { first: new Map(), last: new Map(), whole: new Map(), edge: new Map(), ink: new Map(), stroke: new Map(), brushed: new Map(), readable: new Map(), both: [] };
  const wholeRun = new Map<string, number>();
  const inkRun = new Map<string, number>();
  const strokeRun = new Map<string, number>();
  for (const t of framesOf(from, to, fps)) {
    const pieces = piecesAt(p, t);
    const spots = spatterAt(p, t);
    const swashes = swashesAt(p, t);
    const drawn = new Set([...pieces.map(d => d.unit), ...spots.map(d => d.unit), ...headsAt(p, t).map(h => h.unit), ...swashes.map(d => d.unit)]);
    if (drawn.size > 1) s.both.push(t);
    for (const u of p.units) {
      if (!drawn.has(u.id)) {
        wholeRun.set(u.id, 0);
        inkRun.set(u.id, 0);
        strokeRun.set(u.id, 0);
        continue;
      }
      if (!s.first.has(u.id)) s.first.set(u.id, t);
      s.last.set(u.id, t);
      const w = isWhole(p, u, t) ? (wholeRun.get(u.id) ?? 0) + 1 : 0;
      wholeRun.set(u.id, w);
      s.whole.set(u.id, Math.max(s.whole.get(u.id) ?? 0, w / fps));
      const wiping = pieces.some(d => d.unit === u.id && d.wiping);
      u.words.forEach((_, k) => {
        const ds = pieces.filter(d => d.unit === u.id && d.word === k);
        if (!ds.length || wiping) return;
        const v = Math.min(...ds.map(shownOf));
        if (v > 0.03 && v < 0.97) {
          s.brushed.set(`${u.id}#${k}`, (s.brushed.get(`${u.id}#${k}`) ?? 0) + 1);
          s.edge.set(u.id, (s.edge.get(u.id) ?? 0) + 1);
        }
      });
      const n = !wiping && spots.filter(d => d.unit === u.id).length >= 3 ? (inkRun.get(u.id) ?? 0) + 1 : 0;
      inkRun.set(u.id, n);
      s.ink.set(u.id, Math.max(s.ink.get(u.id) ?? 0, n / fps));
      const sw = swashes.find(d => d.unit === u.id);
      const full = !wiping && !!sw && !!u.swash && Math.max(...sw.pts.map(q => q.x)) >= u.swash.xs[u.swash.xs.length - 1] - 0.5;
      const m = full ? (strokeRun.get(u.id) ?? 0) + 1 : 0;
      strokeRun.set(u.id, m);
      s.stroke.set(u.id, Math.max(s.stroke.get(u.id) ?? 0, m / fps));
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
  if (late.length > 2 && late[late.length - 1] > Math.max(...late.slice(0, 3)) + 1 / fps + 1e-6) out.push('lateness grows along the run');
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
    for (const given of [{}, VARIANTS[0], VARIANTS[2]])
      for (const [title, lines] of Object.entries(SONGS)) assert.deepEqual(timingProblems(lines, given, fps).out.slice(0, 4), [], `${title} @${fps} ${name(given)}`);
});

test('ink-splash: the whole demo song at 24, 30 and 60 fps keeps every bar, and no word is dropped', { skip: !demo && 'no demo song on this computer' }, () => {
  const lines = demo!.lyrics;
  for (const fps of ALL_FPS)
    for (const given of [{}, VARIANTS[1]]) {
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
  // slow sweep: a word whose brush takes 0.6 s
  ({ p, s } = shift(q => (q.units[2].words[0].d = 0.6)));
  assert.ok((s.readable.get(`${p.units[2].id}#0`) ?? Infinity) > p.units[2].words[0].sung + 0.2);
  // cut 0.2 s after it is whole
  ({ p, s } = shift(q => (q.units[3].exit = q.units[3].gone = q.units[3].whole + 0.2)));
  assert.ok((s.whole.get(p.units[3].id) ?? 0) < WHOLE);
  // the old unit left on into the next one's brush
  ({ s } = shift(q => (q.units[3].gone += 0.1)));
  assert.ok(s.both.length > 0);
});

// ---------------------------------------------------------------------------------------------------------------
// The sweep, the hold and the handover

test('ink-splash: the edge is ragged and leans, the bristles run ahead of it and only over letters not yet painted (24, 30 and 60 fps); nothing opaque crosses a readable word', () => {
  for (const fps of ALL_FPS)
    for (const given of LOOKS)
      for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a fast verse (words 0.2 to 0.4 s apart)'], SONGS['a line at 0.12 s a word']]) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        let edges = 0;
        for (const t of framesOf(0, endOf(lines), fps)) {
          const pieces = piecesAt(p, t);
          for (const d of pieces.filter(x => x.clip && !x.wiping)) {
            edges++;
            // the edge's points (all but the two far corners) wander off a straight lean by half their depth or more
            const amp = ROUGH * Math.min(d.h, 1.2 * d.w);
            const pts = d.clip!.slice(1, -1);
            const lean = pts.map(q => q.x - 0.18 * (q.y - (d.y + d.h / 2)));
            assert.ok(Math.max(...lean) - Math.min(...lean) >= 0.5 * amp, `a straight edge over "${d.text}" at ${t.toFixed(2)}`);
            assert.ok(Math.max(...lean) - Math.min(...lean) <= 2 * amp + 1e-6);
          }
          const readable = pieces.filter(d => !d.clip);
          for (const h of headsAt(p, t)) {
            const hb = boxOfPts(h.pts);
            for (const d of readable) {
              const ov = Math.max(0, Math.min(hb.x + hb.w, d.x + d.w) - Math.max(hb.x, d.x)) * Math.max(0, Math.min(hb.y + hb.h, d.y + d.h) - Math.max(hb.y, d.y));
              assert.ok(ov <= 1e-6, `@${fps} a bristle over the readable "${d.text}" at ${t.toFixed(3)}`);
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
  assert.ok(Math.max(...lean) - Math.min(...lean) < 0.5 * ROUGH * Math.min(d.h, 1.2 * d.w));
});

/** The words brushed on 3 drawn frames or more (the mask covering 3 to 97 % of each), as a share, by section of the demo song. */
const brushedBySection = (given: unknown, fps: number, flick?: number) => {
  const p = planOf(demo!.lyrics, given, REGION, manifestOf(demo!.audio.duration), fps, flick);
  const s = watch(p, fps, 0, demo!.audio.duration);
  const by = new Map<string, [number, number]>();
  for (const u of p.units) {
    const k = sectionAt(u.words[0].sung);
    const [a, b] = by.get(k) ?? [0, 0];
    by.set(k, [a + u.words.filter((_, i) => (s.brushed.get(`${u.id}#${i}`) ?? 0) >= 3).length, b + u.words.length]);
  }
  return by;
};
/** The least share of words brushed on 3 frames or more, by section, at 24 and 30 fps (the report has the numbers). */
const BRUSHED_FLOOR: Record<string, number> = { verse: 0.85, chorus: 0.8, chant: 0.95, bridge: 0.8 };
test('ink-splash: the brush is seen: most words of every kind of section are brushed on 3 drawn frames or more (the mask covering 3 to 97 % of the word) at 24 and 30 fps; each sweep frame shows part of the word', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of [24, 30]) {
    const by = brushedBySection({}, fps);
    for (const [kind, least] of Object.entries(BRUSHED_FLOOR)) {
      const [n, all] = by.get(kind)!;
      assert.ok(n / all >= least, `@${fps}: ${kind} ${n} of ${all} brushed on 3 frames`);
    }
  }
  // a word with a stroke of 3 frames shows part of it on each of them, at 24 and 30 fps
  for (const fps of [24, 30]) {
    const p = planOf([line('a', 'thunder', 1, 3, [1])], {}, REGION, manifestOf(), fps);
    const s = watch(p, fps, 0, 3);
    assert.ok(p.units[0].words[0].d >= leastOf(1 / fps) - 1e-6);
    assert.ok((s.brushed.get(`${p.units[0].id}#0`) ?? 0) >= 3);
  }
  // need test: strokes of one frame (a flick) fail the floor
  const flicked = brushedBySection({}, 30, 1 / 30);
  assert.ok(Object.entries(BRUSHED_FLOOR).some(([kind, least]) => flicked.get(kind)![0] / flicked.get(kind)![1] < least));
});

test('ink-splash: while a unit holds it is still: its words drawn whole, no bristles, its ink where it landed and at full size, the same on every frame', () => {
  for (const given of LOOKS) {
    const p = planOf(SONGS['a slow line (words 2 s apart)'], given);
    const still = (t: number, id: string) => JSON.stringify([piecesAt(p, t), spatterAt(p, t), swashesAt(p, t)].map(xs => (xs as { unit: string }[]).filter(d => d.unit === id)));
    for (const u of p.units) {
      const frames = framesOf(u.whole + 0.05, u.exit, 30);
      assert.ok(frames.length > 10);
      const ref = still(frames[0], u.id);
      for (const t of frames) {
        assert.equal(still(t, u.id), ref, `${name(given)} "${textOf(u)}" moves at ${t.toFixed(2)}`);
        assert.ok(piecesAt(p, t).every(d => d.clip === null));
        assert.deepEqual(headsAt(p, t), []);
      }
    }
  }
});

test('ink-splash: the same frame draws the same picture whatever was drawn before, and the brush is a closed form of the time (24, 30 and 60 fps agree at shared times)', () => {
  const lines = SONGS['a fast verse (words 0.2 to 0.4 s apart)'];
  const at = (p: StylePlan, t: number) => JSON.stringify([piecesAt(p, t), spatterAt(p, t), headsAt(p, t), swashesAt(p, t)]);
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

const overlap = (a: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number }) =>
  Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
const grown = (b: { x: number; y: number; w: number; h: number }, m: number) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
/**
 * Problems with the ink on a frame: a spot or the stroke on a word's real ink box (ascenders, descenders, swashes and
 * keyline: so never between its letters, in a counter or under it), spatter over SPOT_SHARE of its unit's words' ink,
 * a splash over SPLASH_SHARE of the unit's largest word, ink reaching further than REACH_SHARE of the region's shorter
 * side, anything outside the region.
 */
const inkProblems = (p: StylePlan, t: number) => {
  const out: string[] = [];
  const r = p.region;
  const inside = (b: { x: number; y: number; w: number; h: number }) => b.x >= r.x - 1e-6 && b.y >= r.y - 1e-6 && b.x + b.w <= r.x + r.width + 1e-6 && b.y + b.h <= r.y + r.height + 1e-6;
  const fill = WORD_FILL[p.o.brush];
  for (const u of p.units) {
    const pcs = u.words.flatMap(w => w.pieces);
    if (!pcs.length) continue;
    const inks = pcs.map(inkBoxOf);
    const spots = spatterAt(p, t).filter(d => d.unit === u.id);
    for (const sp of spots) {
      const b = spotBox(sp, sp.scale);
      const clear = (sp.kind === 'speck' ? SPECK_CLEAR : BLOT_CLEAR) * u.size;
      // its body and each of its drops
      const parts = [spotBox({ ...sp, drops: [] }, sp.scale), ...sp.drops.map(d => ({ x: sp.x + (d.x - sp.x) * sp.scale - d.r * sp.scale, y: sp.y + (d.y - sp.y) * sp.scale - d.r * sp.scale, w: 2 * d.r * sp.scale, h: 2 * d.r * sp.scale }))];
      if (parts.some(q => inks.some(k => overlap(q, grown(k, clear - 1e-6)) > 0))) out.push(`a ${sp.kind} on "${textOf(u)}" at ${t.toFixed(2)}`);
      if (!inside(b)) out.push(`a spot outside the region at ${t.toFixed(2)}`);
      const dx = Math.max(u.block.x - sp.x, 0, sp.x - u.block.x - u.block.w);
      const dy = Math.max(u.block.y - sp.y, 0, sp.y - u.block.y - u.block.h);
      if (Math.hypot(dx, dy) > REACH_SHARE * Math.min(r.width, r.height) + 1e-6) out.push(`a spot reaching ${Math.hypot(dx, dy).toFixed(0)} px from "${textOf(u)}"`);
    }
    const words = pcs.map(pc => pc.w * pc.size * fill);
    const area = spots.reduce((a, sp) => a + spotArea(sp, sp.scale), 0);
    if (area > SPOT_SHARE * words.reduce((a, b) => a + b, 0) + 1e-6) out.push(`spatter ${area.toFixed(0)} px² round "${textOf(u)}"`);
    for (const sp of spots) if (sp.outline.length > 12 && spotArea({ ...sp, drops: [] }, sp.scale) > SPLASH_SHARE * Math.max(...words) + 1e-6) out.push(`a splash bigger than "${textOf(u)}"'s largest word`);
    for (const sw of swashesAt(p, t).filter(d => d.unit === u.id)) {
      const b = boxOfPts(sw.pts);
      if (inks.some(k => overlap(b, k) > 0)) out.push(`the stroke on "${textOf(u)}" at ${t.toFixed(2)}`);
      if (!inside(b)) out.push(`the stroke outside the region at ${t.toFixed(2)}`);
    }
  }
  return out;
};

test("ink-splash: the stroke and the spatter stay off every word's real ink box (nothing under the words, between their letters or in a counter), inside the region, within their reach and share of the words' ink (three regions)", () => {
  for (const region of REGIONS)
    for (const given of LOOKS) {
      const lines = [...SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], ...SONGS['a fast verse (words 0.2 to 0.4 s apart)'].map(l => ({ ...l, id: `f${l.id}` })), line('long', 'internationalisation of everything we know', 15, 18, [15, 15.5, 16, 16.5, 17, 17.5])];
      const p = planOf(lines, given, region);
      for (const t of framesOf(0, 20, 30)) {
        assert.deepEqual(inkProblems(p, t).slice(0, 3), [], `${name(given)} ${JSON.stringify(region)}`);
        for (const h of headsAt(p, t)) {
          const b = boxOfPts(h.pts);
          assert.ok(b.x >= region.x && b.y >= region.y && b.x + b.w <= region.x + region.width && b.y + b.h <= region.y + region.height);
        }
      }
    }
  // need tests: a blot moved onto a word's descender is caught, and so is the stroke moved up onto the words
  const p = planOf([line('a', 'thunder', 1, 3, [1])], { splash: 1 });
  const u = p.units[0];
  const blot = u.spots.find(sp => sp.kind === 'blot')!;
  const pc = u.words[0].pieces[0];
  const dx = pc.x + pc.w / 2 - blot.x;
  const dy = pc.y + 1.25 * pc.size - blot.y;
  Object.assign(blot, { x: blot.x + dx, y: blot.y + dy, drops: blot.drops.map(d => ({ ...d, x: d.x + dx, y: d.y + dy })) });
  assert.ok(inkProblems(p, 2).some(x => x.includes('blot')));
  const q = planOf([line('a', 'thunder', 1, 3, [1])]);
  const sw = q.units[0].swash!;
  const lift = q.units[0].words[0].pieces[0].size * 0.3;
  Object.assign(sw, { top: sw.top.map(y => y - lift), foot: sw.foot.map(y => y - lift) });
  assert.ok(inkProblems(q, 2).some(x => x.includes('stroke')));
});

test('ink-splash: every unit has a stroke drawn by its brush (from its start until its words are whole, then still); its ink lands as the brush passes and holds; the spatter differs unit to unit and grows with splash', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  const p = planOf(lines);
  for (const u of p.units) {
    assert.ok(u.swash, `"${textOf(u)}" has no stroke`);
    const at = (t: number) => swashesAt(p, t).find(d => d.unit === u.id);
    assert.equal(at(u.start - 0.01), undefined);
    assert.ok(at(u.start), 'the stroke starts with the brush');
    const mid = (u.start + u.whole) / 2;
    if (u.whole - u.start > 2 / 30) assert.ok(polygonArea(at(mid)!.pts) < polygonArea(at(u.whole + 0.01)!.pts) - 1, 'the stroke is drawn on');
    assert.deepEqual(at(u.whole + 0.05), at(u.exit - 0.01));
    for (const sp of u.spots) {
      assert.ok(sp.at >= u.start - 1e-9 && sp.at <= u.whole + 1e-9, 'a spot lands outside the sweep');
      assert.ok(!spatterAt(p, sp.at - 0.02).some(d => d.x === sp.x && d.y === sp.y));
    }
    const after = spatterAt(p, u.whole + 0.1).filter(d => d.unit === u.id);
    assert.equal(after.length, u.spots.length);
    assert.ok(after.every(d => d.scale === 1));
    // one or two splashes, a few blots, specks
    const splashes = u.spots.filter(sp => sp.outline.length > 12).length;
    assert.ok(splashes >= 1 && splashes <= 2, `"${textOf(u)}": ${splashes} splashes`);
  }
  // not stamped: neighbouring units differ in how many spots they have, and where their ink goes
  const song = SONGS['a back-to-back verse (the next line 0.03 s after the last word)'];
  const q = planOf(song);
  let differ = 0;
  for (let k = 1; k < q.units.length; k++) if (q.units[k].spots.length !== q.units[k - 1].spots.length) differ++;
  assert.ok(differ >= 0.6 * (q.units.length - 1), `${differ} of ${q.units.length - 1}`);
  // more splash, more ink (summed over a verse: each unit picks its own counts)
  const total = (splash: number) => planOf(song, { splash }).units.reduce((a, u) => a + u.spots.reduce((b, sp) => b + spotArea(sp), 0), 0);
  assert.ok(total(0.3) < total(0.6) && total(0.6) < total(1), `${[0.3, 0.6, 1].map(total)}`);
});

test('ink-splash: a splash is a lobed lump of ink, never a star: every end of it is round; its drops are thrown outward, away from the words, the finer the further', () => {
  let tips = 0;
  let drops = 0;
  let outward = 0;
  for (const given of LOOKS)
    for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a back-to-back verse (the next line 0.03 s after the last word)']]) {
      const p = planOf(lines, { ...given, splash: 1 });
      for (const u of p.units) {
        const cx = u.block.x + u.block.w / 2;
        const cy = u.block.y + u.block.h / 2;
        for (const sp of u.spots.filter(q => q.outline.length > 12)) {
          const radii = sp.outline.map(q => Math.hypot(q.x, q.y / 0.92));
          const n = radii.length;
          radii.forEach((v, k) => {
            const [before, after] = [radii[(k + n - 1) % n], radii[(k + 1) % n]];
            if (v < before || v < after) return;
            // a round end: the outline beside a tip stands nearly as far out as the tip (a star's point stands alone)
            tips++;
            assert.ok((before + after) / 2 >= 0.8 * v, `"${textOf(u)}": a pointed arm (${before.toFixed(1)}, ${v.toFixed(1)}, ${after.toFixed(1)})`);
          });
          for (const d of sp.drops) {
            drops++;
            if ((d.x - sp.x) * (sp.x - cx) + (d.y - sp.y) * (sp.y - cy) > 0) outward++;
            assert.ok(d.r < 0.2 * sp.r, 'a drop is fine beside its splash');
          }
        }
      }
    }
  assert.ok(tips > 20 && drops > 40, `${tips} tips, ${drops} drops`);
  assert.ok(outward >= 0.85 * drops, `${outward} of ${drops} drops fly outward`);
});

test('ink-splash: rough: how rough the letters are left, from 0 (clean) to 1; a wrong value gives the default', () => {
  assert.equal(trusted(optionsOf({})).rough, DEFAULTS.rough);
  assert.equal(trusted(optionsOf({ rough: 0 })).rough, 0);
  assert.equal(trusted(optionsOf({ rough: 1 })).rough, 1);
  for (const wrong of [2, -1, 'rough', null]) assert.equal(trusted(optionsOf({ rough: wrong })).rough, DEFAULTS.rough, String(wrong));
});

/**
 * The frames on which ink covering over a tenth of the region appears or goes at once (summed over the units drawn,
 * each piece of a word counted by how much of it shows; a unit cut counts all its ink).
 */
const flashesOf = (p: StylePlan, fps: number, from: number, to: number) => {
  const area = p.region.width * p.region.height;
  const out: number[] = [];
  let prev = new Map<string, number>();
  for (const t of framesOf(from, to, fps)) {
    const now = inkAt(p, t, shownOf);
    let change = 0;
    for (const id of new Set([...now.keys(), ...prev.keys()])) change += Math.abs((now.get(id) ?? 0) - (prev.get(id) ?? 0));
    if (change > 0.1 * area) out.push(t);
    prev = now;
  }
  return out;
};
const mostInASecond = (ts: number[]) => ts.reduce((m, a) => Math.max(m, ts.filter(x => x >= a && x < a + 1 - 1e-9).length), 0);
test('ink-splash: at most 3 frames in any second on which ink covering over a tenth of the region appears or goes at once (words, stroke and spatter together, the cuts counted), at 24, 30 and 60 fps', () => {
  for (const fps of ALL_FPS)
    for (const given of LOOKS) {
      for (const [title, lines] of Object.entries(SONGS)) assert.ok(mostInASecond(flashesOf(planOf(lines, given, REGION, manifestOf(), fps), fps, 0, endOf(lines))) <= 3, `${title} @${fps} ${name(given)}`);
      if (demo) assert.ok(mostInASecond(flashesOf(planOf(demo.lyrics, given, REGION, manifestOf(demo.audio.duration), fps), fps, 0, demo.audio.duration)) <= 3, `demo @${fps} ${name(given)}`);
    }
  // need test: one-word units cut every 0.2 s in a small region flash more often
  const lines = SONGS['one-word lines 0.2 s apart'];
  const small: Region = { x: 810, y: 440, width: 300, height: 200 };
  const p = plan({ lines, region: small, options: optionsOf({ brush: 'knewave', splash: 1 }), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, lines.map((_, i) => [i, i] as [number, number]));
  // drawn twice as big as the plan allows a unit that fast
  for (const u of p.units) for (const w of u.words) for (const pc of w.pieces) Object.assign(pc, { w: pc.w * 2, size: pc.size * 2 });
  assert.ok(mostInASecond(flashesOf(p, 30, 0, endOf(lines))) > 3);
});

/** The share of units whose ink is seen, by section, on the demo song at fps. */
export const seenBySection = (given: unknown, fps: number, flick?: number) => {
  const p = planOf(demo!.lyrics, given, REGION, manifestOf(demo!.audio.duration), fps, flick);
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
const SEEN_FLOOR: Record<string, number> = { verse: 0.85, chorus: 0.85, chant: 0.95, bridge: 0.85 };
test('ink-splash: the ink is seen (the mask covering 3 to 97 % of a word on 2 frames or more, 3 spots standing 0.15 s or more, the stroke drawn in full 0.15 s or more) on most units of every kind of section of the demo song, at 24, 30 and 60 fps', { skip: !demo && 'no demo song on this computer' }, () => {
  for (const fps of ALL_FPS) {
    const by = seenBySection({}, fps);
    for (const [kind, least] of Object.entries(SEEN_FLOOR)) {
      const [seen, all] = by.get(kind)!;
      assert.ok(seen / all >= least, `@${fps}: ${kind} ${seen} of ${all}`);
    }
  }
  // need test: strokes of one frame (a flick) fail the floor
  const by = seenBySection({}, 30, 1 / 30);
  assert.ok(Object.entries(SEEN_FLOOR).some(([kind, least]) => by.get(kind)![0] / by.get(kind)![1] < least));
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

test('ink-splash: a long gap is left empty, a slow line never goes blank while sung, nothing on the last frame or before 0 s', () => {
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

test('ink-splash: options: a wrong value draws the default look; the looks differ; one to three words centred', () => {
  assert.deepEqual(trusted({ brush: 'crayon', ink: 'blue', splash: 3, wipe: 'fade', size: 'big', hold: -1 }), DEFAULTS);
  assert.equal(trusted({ splash: 0 }).splash, DEFAULTS.splash, 'splash runs over 0.3 to 1, the values the sheets show');
  const lines = [line('a', 'thunder rolls', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { ink: 'nope' }), 2), boxesAt(planOf(lines), 2));
  const sig = (given: unknown) => JSON.stringify([planOf(lines, given).o, spatterAt(planOf(lines, given), 2.5).length]);
  assert.equal(new Set(LOOKS.map(sig)).size, LOOKS.length);
  const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)']);
  for (const u of p.units) {
    // centred across, a little above the middle (the stroke runs under the words)
    assert.ok(Math.abs(u.block.x + u.block.w / 2 - 1440) < 1 && Math.abs(u.block.y + u.block.h / 2 - (540 - 0.2 * u.size)) < 1);
    assert.ok(u.words.length <= 3, `"${textOf(u)}" on an ordinary verse`);
  }
});

const FUNCTION = new Set(['in', 'of', 'for', 'a', 'an', 'the', 'to', 'and', 'at', 'on', 'with', 'by', 'is', 'as', 'or', 'my', 'i', 'but', 'from', 'into', 'that', 'than']);
test('ink-splash: no unit crosses a line break; inside a line a unit is cut after punctuation rather than after a function word (at most 4 such ends on the demo song)', () => {
  // a line's last word sung 0.15 to 0.3 s before the next line (one-word lines, lines at 0.12 s a word back to back)
  // can't stand whole 0.25 s alone nor join its own line's words in time: only there may a unit take two lines
  const alone = Object.entries(SONGS).filter(([title]) => !title.startsWith('one-word lines') && !title.includes('0.3 s apart') && !title.includes('back-to-back line'));
  for (const fps of ALL_FPS)
    for (const lines of [...alone.map(([, l]) => l), ...(demo ? [demo.lyrics] : [])]) {
      const p = planOf(lines, {}, REGION, manifestOf(endOf(lines) + 5), fps);
      for (const u of p.units) assert.equal(u.lineIds.length, 1, `@${fps} "${textOf(u)}" crosses a line`);
    }
  if (demo) {
    const p = planOf(demo.lyrics, {}, REGION, manifestOf(demo.audio.duration), 30);
    // a unit inside its line ending on a bare function word ("Quincy in"; "cape on," ends a phrase and counts as a cut after punctuation)
    const ends = p.units.filter((u, k) => p.units[k + 1]?.lineIds[0] === u.lineIds[0] && /[\p{L}]$/u.test(u.words.at(-1)!.text) && FUNCTION.has(u.words.at(-1)!.text.toLowerCase()));
    assert.ok(ends.length <= 4, ends.map(textOf).join(' | '));
  }
  // where the bars leave a choice: "glasses on, cape on" is cut after the comma
  const q = planOf([line('a', 'glasses on, cape on', 1, 2.2, [1, 1.2, 1.4, 1.6])]);
  assert.ok(q.units.every(u => !/^on,? cape$/.test(textOf(u)) && !textOf(u).endsWith('cape')), q.units.map(textOf).join(' | '));
});

test(`ink-splash: the type fills its place: at most ${SIZE_CEIL} of the region's shorter side, its widest row within ${WIDTH_SHARE} of the region's width, and one size a line, neighbouring lines within 1.25 of each other`, () => {
  for (const region of REGIONS)
    for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a line at 0.12 s a word'], ...(demo ? [demo.lyrics] : [])]) {
      const p = planOf(lines, {}, region, manifestOf(endOf(lines) + 5));
      const short = Math.min(region.width, region.height);
      for (const u of p.units) {
        assert.ok(u.size <= SIZE_CEIL * short + 1e-6);
        assert.ok(u.block.w <= WIDTH_SHARE * region.width + 1e-6, `"${textOf(u)}" ${u.block.w.toFixed(0)} wide`);
      }
      const byLine = new Map<string, number>();
      // a line's size is its biggest unit's (a unit only shrinks under it to fit a long word)
      for (const u of p.units) byLine.set(u.lineIds[0], Math.max(byLine.get(u.lineIds[0]) ?? 0, u.size));
      const sizes = [...byLine.values()];
      for (let k = 1; k < sizes.length; k++)
        assert.ok(Math.max(sizes[k], sizes[k - 1]) / Math.min(sizes[k], sizes[k - 1]) <= 1.25 + 1e-6, `lines ${k - 1} and ${k}: ${sizes[k - 1].toFixed(1)} and ${sizes[k].toFixed(1)} px in ${JSON.stringify(region)} (${[...byLine.keys()][k - 1]}, ${[...byLine.keys()][k]}: ${p.units.filter(u => [[...byLine.keys()][k - 1], [...byLine.keys()][k]].includes(u.lineIds[0])).map(u => `${textOf(u)}=${u.size.toFixed(1)}`).join(' / ')})`);
    }
  // the default sets a short word as big as the type goes, and a longer one as wide as a row may be
  const p = planOf([line('a', 'run', 1, 3, [1])]);
  assert.ok(p.units[0].size >= 0.9 * SIZE_CEIL * 960, `${p.units[0].size}`);
  const wide = planOf([line('a', 'thunder', 1, 3, [1])]).units[0];
  // (the region less the edge kept free each side, 0.04 of its shorter side)
  assert.ok(wide.block.w >= 0.95 * WIDTH_SHARE * 0.92 * REGION.width && wide.block.w <= WIDTH_SHARE * REGION.width, `${wide.block.w}`);
});

test('ink-splash: a word is one piece on its row, never two side by side: a size that leaves it a hair too wide makes it smaller, and only a word too long at the smallest size breaks, onto the next row', () => {
  // a browser's measure is not exact from size to size (a little wider, relatively, at a smaller size), so the size
  // that fits a long word at the base may leave it a hair over the room
  const uneven = (text: string, size: number) => STAND_IN_MEASURE(text, size) + 0.4;
  const song = [
    line('a', 'Haschwalth beside me', 87.751, 88.78, [87.751, 88.26, 88.66], '<b>Haschwalth</b> beside me'),
    line('b', 'Thousand-Year uncompromising', 90, 92, [90, 91]),
    line('c', 'incomprehensibilities', 93, 95, [93]),
  ];
  let broken = 0;
  for (const region of REGIONS)
    for (const measure of [STAND_IN_MEASURE, uneven]) {
      const p = plan({ lines: song, region, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure });
      for (const u of p.units)
        for (const w of u.words) {
          assert.equal(w.pieces.map(pc => pc.text).join(''), w.text, `${w.text}: its pieces spell it`);
          const rows = w.pieces.map(pc => pc.y.toFixed(1));
          assert.equal(new Set(rows).size, rows.length, `"${w.text}" is in ${w.pieces.length} pieces (${w.pieces.map(pc => pc.text).join(' | ')}), two of them on one row, in ${region.width} × ${region.height}`);
          if (w.pieces.length > 1) {
            broken++;
            // broken only because it is too long whole at the smallest size
            assert.ok(measure(w.text, FLOOR * Math.min(region.width, region.height)) > region.width * 0.5, `"${w.text}" is broken in ${region.width} × ${region.height}`);
          }
        }
    }
  const p = plan({ lines: song, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: uneven });
  const hasch = p.units.flatMap(u => u.words).find(w => w.text === 'Haschwalth')!;
  assert.deepEqual(hasch.pieces.map(pc => pc.text), ['Haschwalth']);
  // drawn as measured: the piece is as wide as its text measures at its size
  assert.ok(Math.abs(hasch.pieces[0].w - uneven('Haschwalth', hasch.pieces[0].size)) < 1e-6);
  void broken;
});
