// chrome-title's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (unitPose, piecesAt) at the frames a render draws, at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/chrome-title/options.ts';
import {
  BAND,
  BAND_CONTRAST,
  BAND_PEAK,
  bandCentre,
  over,
  boxesAt,
  CHANGES,
  contrast,
  EARLY,
  faceStops,
  FLOOR,
  KEY_ARRIVALS,
  MARGIN,
  MATERIAL,
  piecesAt,
  plan,
  posesAt,
  PUSH_MAX,
  trusted,
  unitPose,
  WHOLE,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/chrome-title/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the full table): the default is chrome, wide heavy capitals, a sweep as each word
// lands and a turn on held words (97af3cdd77f7, a891fba8c707, 074be6082276, f2d7bbd7db7b, 14b5d46f9ce3, eaa244c5177b,
// da6e49fa5713); the chrome lockup with a script line (0fdb9956e5fc, ed2dc35e98fc and 97af's sub-titles); copper-gold
// (2a826f7a9c33, and 952f4678b8c7's molten logos approximated); stone (480387b000e5, 1315f1a23b7b, 415db6f74e47); ice
// with no glint (e679327685f8); glassy ice that turns (d132bc262408); carved Roman capitals with a slow glint
// (06df364ba4ef); a heavy brush script in chrome (86d26868a69c, d897825dbefc); a word that never turns
const VARIANTS: Record<string, unknown>[] = [
  { script: true },
  { material: 'gold' },
  { material: 'stone' },
  { material: 'ice', glint: 'off' },
  { material: 'ice' },
  { face: 'serif', glint: 'slow' },
  { face: 'script' },
  { turn: false },
];
conform('chrome-title', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const MID: Region = { x: 100, y: 100, width: 500, height: 300 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats: number[] = []) =>
  ({ lyrics, beats: { bpm: beats.length ? 120 : null, list: beats.map(t => ({ t, strength: 0.5 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = 30) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The frames drawn from `from` to `to` at `fps`, `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, fps = 30, phase = 0) => {
  const first = Math.ceil((from - phase) * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * fps - 1e-6) - first) }, (_, i) => (first + i) / fps + phase);
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');
const read = (u: Unit) => 0.3 + 0.12 * u.words.length;

/** Whole at t, from what is drawn: every word of it drawn, at 0.9 strength or more, sharp, at rest (not turning, the push under 2 %). */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const pose = unitPose(p, u, t);
  if (!pose) return false;
  const words = new Set(piecesAt(p, t).filter(d => d.unit === u.id).map(d => d.word));
  return words.size === u.words.length && pose.opacity >= 0.9 && pose.blur <= 0.3 && Math.abs(pose.scale - 1) <= 0.02 && pose.scaleX >= 0.999;
};
/** When a screen is first drawn, first whole, and how long it stands whole, frame by frame. */
const measured = (p: StylePlan, u: Unit, fps = 30, phase = 0) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of drawnFrames(Math.max(0, u.start - 0.3), u.gone + 0.2, fps, phase)) {
    if (first === undefined && unitPose(p, u, t)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += 1 / fps;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
};

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, i % 3 === 0 ? texts.map((w, k) => (k === 0 ? `<b>${w}</b>` : w)).join(' ') : undefined));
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
  'a line of 12 words at 0.3 s a word': run(2, 12, 0.3, 0.6),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line with 2 s gaps': run(4, 3, 2, 2),
};

/** The reading bars, from what is drawn. */
const readingBars = (name: string, p: StylePlan, words: number[], fps: number) => {
  const shown = new Set(p.units.flatMap(u => u.words.map(w => w.sung.toFixed(4))));
  for (const w of words) assert.ok(shown.has(w.toFixed(4)), `${name}: the word sung at ${w} is never drawn`);
  const late: number[] = [];
  for (const u of p.units) {
    for (const phase of [0, 1 / fps / 3]) {
      const m = measured(p, u, fps, phase);
      const lateness = m.first - u.words[0].sung;
      if (phase === 0) late.push(lateness);
      assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name}: "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
      for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `${name}: "${w.text}" (sung ${w.sung}) readable only at ${m.wholeFrom.toFixed(2)} s`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name} at ${fps} fps: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
    }
    for (const w of u.words) assert.ok(u.start >= w.sung - EARLY - 1e-6, `${name}: "${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
  }
  if (late.length > 3) assert.ok(late[late.length - 1] <= late[2] + 1 / fps + 1e-6, `${name}: lateness grows along the run`);
};
/** At most one screen whole at a time, and never two screens drawn over each other for more than a frame. */
const oneAtATime = (name: string, p: StylePlan, to: number, fps: number) => {
  let both = 0;
  for (const t of drawnFrames(0, to, fps)) {
    assert.ok(p.units.filter(u => isWhole(p, u, t)).length <= 1, `${name}: two readable screens at ${t.toFixed(2)} s`);
    both = posesAt(p, t).length > 1 ? both + 1 : 0;
    assert.ok(both <= 1, `${name}: two screens drawn at once at ${t.toFixed(2)} s`);
  }
};

for (const given of LOOKS)
  test(`chrome-title (${JSON.stringify(given)}): on every fast and slow case, drawn within 0.2 s of its first word, readable within 0.2 s of each word, whole 0.25 s, no word over 0.4 s early, one screen at a time`, () => {
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      readingBars(name, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), 30);
      oneAtATime(name, p, lines[lines.length - 1].end + 3, 30);
    }
  });

test('chrome-title: the same bars at 24 and 60 fps', () => {
  for (const fps of [24, 60])
    for (const given of [{}, { script: true }, { face: 'serif', glint: 'slow' }])
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        readingBars(`${name} @${fps}`, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), fps);
        oneAtATime(`${name} @${fps}`, p, lines[lines.length - 1].end + 3, fps);
      }
});

// ---------------------------------------------------------------- the light: the change cap, the key-colour cap, the turn

/** The light events of a screen from what is drawn: it appears, a band starts across it, it starts to turn, it starts to leave. */
const lightEvents = (p: StylePlan, u: Unit, fps = 30) => {
  const out: number[] = [];
  let prev: ReturnType<typeof unitPose> = null;
  for (const t of drawnFrames(u.start - 0.1, u.gone + 0.1, fps)) {
    const pose = unitPose(p, u, t);
    if (pose && !prev) out.push(t);
    if (pose && prev) {
      if (pose.band !== null && (prev.band === null || pose.band < prev.band)) out.push(t);
      if (pose.scaleX < 1 && prev.scaleX >= 1) out.push(t);
      if (pose.phase === 'out' && prev.phase !== 'out') out.push(t);
    }
    prev = pose;
  }
  return out;
};
const mostInASecond = (times: number[]) => Math.max(0, ...times.map(a => times.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));
/** Key-colour arrivals across the screen from what is drawn: the first frame a screen shows a word in the key colour. */
const keyArrivals = (p: StylePlan, to: number, fps = 30) => {
  const seen = new Set<string>();
  const out: number[] = [];
  for (const t of drawnFrames(0, to, fps))
    for (const d of piecesAt(p, t))
      if (d.key && !seen.has(d.unit)) {
        seen.add(d.unit);
        out.push(t);
      }
  return out;
};

test('chrome-title: at most 3 light events of a screen a second (arriving, each sweep, the turn, leaving), a sweep as each word lands, at most one sweep a second; a need test breaks the cap', () => {
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const beats = Array.from({ length: 120 }, (_, i) => 0.25 + i * 0.5);
      for (const manifest of [manifestOf(), manifestOf(60, [], beats)]) {
        const p = planOf(lines, given, REGION, manifest);
        for (const u of p.units) {
          const ev = lightEvents(p, u);
          assert.ok(mostInASecond(ev) <= CHANGES, `${JSON.stringify(given)} ${name}: "${textOf(u)}" has ${mostInASecond(ev)} light events in a second`);
          for (let k = 1; k < u.sweeps.length; k++) assert.ok(u.sweeps[k].at - u.sweeps[k - 1].at >= 1 - 1e-9);
          if (trusted(optionsOf(given)).glint !== 'off') assert.ok(u.sweeps[0] !== undefined && Math.abs(u.sweeps[0].at - u.start) < 1e-9, `${name}: "${textOf(u)}" lands with no sweep`);
        }
      }
    }
  // need test: a sweep every 0.3 s on a held word is caught by the count from what is drawn
  const p = planOf([line('a', 'forever', 1, 5, [1])]);
  const u = p.units[0];
  u.sweeps = Array.from({ length: 10 }, (_, k) => ({ at: u.whole + 0.3 * k, len: 0.2 })).filter(s => s.at < u.exit);
  assert.ok(mostInASecond(lightEvents(p, u)) > CHANGES);
});

test('chrome-title: the glint is light, not a flash: the band never covers the dark rim, peaks under full white, and with glint off there is none', () => {
  assert.ok(BAND_PEAK <= 0.85);
  const p = planOf([line('a', 'forever', 1, 5, [1])], { glint: 'off' });
  assert.deepEqual(p.units[0].sweeps, []);
  for (const t of drawnFrames(0, 6)) for (const pose of posesAt(p, t)) assert.equal(pose.band, null);
});

test('chrome-title: the key colour: only a marked word takes it, at most 3 arrivals a second across the screen (need: every screen given it breaks the cap)', () => {
  const marked = (lines: LyricLine[]) => lines.map(l => ({ ...l, metadata: { htmlText: l.text.split(' ').map((w, k) => (k === 0 ? `<b>${w}</b>` : w)).join(' ') } }));
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(marked(lines), given);
      assert.ok(mostInASecond(keyArrivals(p, 60)) <= KEY_ARRIVALS, `${name}: over 3 key arrivals a second`);
      for (const t of drawnFrames(0, 60, 10)) for (const d of piecesAt(p, t)) if (d.key) assert.ok(p.units.find(u => u.id === d.unit)!.words[d.word].key, 'an unmarked word took the key colour');
    }
  const fast = marked(run(20, 2, 0.1, 0.15));
  const cut = fast.map((_, i) => [2 * i, 2 * i + 1] as [number, number]);
  const p = plan({ lines: fast, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps: 30, measure: STAND_IN_MEASURE }, { cut });
  assert.ok(mostInASecond(keyArrivals(p, 10)) <= KEY_ARRIVALS, 'the plan keeps the cap even on screens it did not choose');
  for (const u of p.units) u.keyColour = true;
  assert.ok(mostInASecond(keyArrivals(p, 10)) > KEY_ARRIVALS);
});

test('chrome-title: the turn: only on a word held well past its reading time, never inside it, never mirrored, front again at least 0.3 s before it leaves; off with turn: false (need: a turn moved into the reading time is caught)', () => {
  const held = [line('a', 'forever', 1, 3.5, [1]), line('b', 'gold', 8, 9, [8])];
  for (const fps of [24, 30, 60]) {
    const p = planOf(held, {}, REGION, manifestOf(), fps);
    const u = p.units[0];
    assert.ok(u.turn, 'a word held 2.5 s turns');
    const frames = drawnFrames(u.start, u.gone, fps);
    const sx = frames.flatMap(t => unitPose(p, u, t)?.scaleX ?? []);
    assert.ok(Math.min(...sx) < 0.2, 'it reaches edge-on');
    for (const s of sx) assert.ok(s > 0 && s <= 1, 'mirrored or wider than the word');
    for (const t of frames) if (t < u.whole + read(u)) assert.equal(unitPose(p, u, t)!.scaleX, 1, `turning inside its reading time at ${t}`);
    assert.ok(u.turn!.to + 0.3 <= u.exit + 1e-9);
  }
  assert.equal(planOf(held, { turn: false }).units[0].turn, null);
  // a word with no room past its reading time never turns
  for (const [name, lines] of Object.entries(SONGS)) for (const u of planOf(lines).units) if (u.turn) assert.ok(u.turn.from >= u.whole + read(u) - 1e-9, name);
  const p = planOf(held);
  const u = p.units[0];
  u.turn = { from: u.whole + 0.05, to: u.whole + 0.95 };
  assert.ok(drawnFrames(u.whole, u.whole + read(u)).some(t => unitPose(p, u, t)!.scaleX < 1));
});

test('chrome-title: the push stands in for the camera: under 2 % in all, and the entrance settles from slightly large out of a blur on 2 frames or more', () => {
  for (const given of LOOKS) {
    const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], given);
    for (const u of p.units) {
      for (const t of drawnFrames(u.whole, u.gone)) assert.ok(unitPose(p, u, t)!.scale <= 1 + PUSH_MAX + 1e-9);
      const first = drawnFrames(u.start - 0.05, u.whole).find(t => unitPose(p, u, t));
      if (first !== undefined) {
        const pose = unitPose(p, u, first)!;
        assert.ok(pose.scale > 1.01 || pose.blur > 0.3, `"${textOf(u)}" arrives already at rest`);
      }
      assert.ok(u.whole - u.start >= 2 / 30 - 1e-9);
    }
  }
});

// ---------------------------------------------------------------- the material reads on any picture

test('chrome-title: every material reads on black, mid-grey and white with nothing behind it: the rim against a light picture, the face against a dark one', () => {
  for (const [name, m] of Object.entries(MATERIAL)) {
    const brightest = faceStops(m, null).map(([, c]) => c).sort((a, b) => contrast(b, '#000000') - contrast(a, '#000000'))[0];
    const rimWhite = contrast(m.rim, '#ffffff');
    const rimGrey = contrast(m.rim, '#808080');
    const faceBlack = contrast(brightest, '#000000');
    const faceGrey = contrast(brightest, '#808080');
    console.log(`# chrome-title ${name}: rim on white ${rimWhite.toFixed(1)}, rim on mid-grey ${rimGrey.toFixed(1)}, brightest face band on black ${faceBlack.toFixed(1)}, on mid-grey ${faceGrey.toFixed(1)}`);
    assert.ok(rimWhite >= 15 && rimGrey >= 4.5, `${name}: the rim does not hold on a light picture`);
    assert.ok(faceBlack >= 12 && faceGrey >= 3, `${name}: the face does not hold on a dark picture`);
  }
});

test('chrome-title: each variant draws another plan than the default (material, face, glint, turn, script)', () => {
  const lines = [line('a', 'steel and starlight', 1, 3.6, [1, 1.12, 1.24], 'steel and <b>starlight</b>'), line('b', 'forever', 6, 9, [6])];
  const base = planOf(lines);
  for (const given of VARIANTS) {
    const p = planOf(lines, given);
    const same = JSON.stringify({ o: p.o, u: p.units.map(u => [u.sweeps, u.turn, u.words.map(w => [w.script, w.pieces.map(pc => pc.text)])]) }) === JSON.stringify({ o: base.o, u: base.units.map(u => [u.sweeps, u.turn, u.words.map(w => [w.script, w.pieces.map(pc => pc.text)])]) });
    assert.ok(!same, `${JSON.stringify(given)} draws the default`);
  }
  // script: the key word in the metal, the others small, never under the floor
  const s = planOf(lines, { script: true });
  const u = s.units.find(x => x.words.length > 1)!;
  assert.ok(u, 'the fast words share a screen');
  assert.deepEqual(u.words.map(w => w.script), u.words.map(w => !w.key));
  for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * 1080 - 1e-6);
});

// ---------------------------------------------------------------- edge cases

test('chrome-title: edge cases: a one-letter word, a 14-letter word fits the width of a 300 × 200 region, a 2 s held word, no word times, no beats, Telugu and Japanese, a part of one line', () => {
  for (const region of [REGION, SMALL, MID])
    for (const given of LOOKS) {
      const lines = [line('a', 'I', 1, 1.6, [1]), line('b', 'Unforgettables!', 3, 5, [3]), line('c', 'forever', 6, 8.5, [6]), line('d', 'with no word times', 9, 11), line('e', 'మనసు 心', 12, 14, [12, 13])];
      const p = planOf(lines, given, region, manifestOf(16));
      const inside = (b: { x: number; y: number; w: number; h: number }) => b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5;
      for (const t of drawnFrames(0, 16, 15)) for (const b of boxesAt(p, t)) assert.ok(inside(b), `${JSON.stringify(given)} ${JSON.stringify(region)}: "${b.text}" outside at ${t.toFixed(2)}`);
      const long = p.units.find(u => u.lineIds.includes('b'))!;
      assert.equal(long.words[0].pieces.length, 1, `${JSON.stringify(region)}: the 14-letter word is broken`);
      for (const id of ['a', 'b', 'c', 'd', 'e']) assert.ok(p.units.some(u => u.lineIds.includes(id)), `line ${id} is never drawn`);
      // the bevel too: the box grown by the rim and extrusion stays in the region
      for (const u of p.units) {
        const b = u.block;
        const s = u.size * u.peak;
        assert.ok(b.x - 0.06 * s >= region.x - 1 && b.x + b.w + 0.12 * s <= region.x + region.width + 1, `${JSON.stringify(region)} ${JSON.stringify(given)}: "${textOf(u)}" bevel leaves the region`);
      }
    }
  // a part of one line
  const p = planOf([line('a', 'alone', 2, 3, [2])], {}, REGION, manifestOf(10, [line('a', 'alone', 2, 3, [2]), line('z', 'other part', 3.5, 5, [3.5, 4])]));
  const u = p.units[0];
  assert.ok(u.gone <= 3.5 - MARGIN - 1 / 30 + 1e-9);
});

// ---------------------------------------------------------------- the demo song

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const demoWords = () => demo!.lyrics.flatMap(l => (l.words ?? []).filter(w => w.start < (demo!.lyrics.find(n => n.start > l.start)?.words?.[0]?.start ?? Infinity)).map(w => w.start));

test('chrome-title: on the whole demo song, frame by frame at 24, 30 and 60 fps, in four looks: the reading bars, the early bound, one screen at a time, the change cap, the key-colour cap, the turn, the size floor', { skip: !demo }, () => {
  for (const fps of [24, 30, 60])
    for (const given of [{}, { script: true }, { material: 'stone' }, { face: 'serif', glint: 'slow' }]) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      const name = `demo ${JSON.stringify(given)} @${fps}`;
      readingBars(name, p, demoWords(), fps);
      oneAtATime(name, p, demo!.audio.duration, fps);
      assert.ok(mostInASecond(keyArrivals(p, demo!.audio.duration, fps)) <= KEY_ARRIVALS, `${name}: key arrivals`);
      for (const u of p.units) {
        assert.ok(mostInASecond(lightEvents(p, u, fps)) <= CHANGES, `${name}: "${textOf(u)}" light events`);
        if (u.turn) assert.ok(u.turn.from >= u.whole + read(u) - 1e-9);
        for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * 960 - 1e-6, `${name}: "${pc.text}" at ${pc.size.toFixed(1)} px is under the floor`);
      }
    }
});

test('chrome-title: in a score, a part is gone before another part\'s next line (less 0.2 s and a frame), at three region sizes', { skip: !demo }, () => {
  const scores = [
    { default: ['chrome-title', {}], chorus: ['chrome-title', { material: 'gold' }] },
    { default: ['chrome-title', {}], verse: ['chrome-title', { script: true }], chant: ['chrome-title', { material: 'ice' }] },
  ] as unknown as Parameters<typeof splitByScore>[2][];
  for (const region of [REGION, SMALL, MID])
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['chrome-title']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => plan({ lines: part.lines, region, options: optionsOf(part.options), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE }));
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start));
        for (const u of p.units) {
          const lastStart = Math.max(...u.lineIds.map(id => demo!.lyrics.find(l => l.id === id)!.start));
          const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
          const own = Math.min(...p.units.filter(x => x.start > u.start).map(x => x.start));
          if (Number.isFinite(next) && next < own) assert.ok(u.gone <= next - MARGIN - 1 / 30 + 1e-6 || u.exit - u.whole <= 0.25 + 2 / 30, `part ${i}: "${textOf(u)}" stays to ${u.gone.toFixed(3)}; another part starts ${next.toFixed(3)}`);
        }
      });
      let both = 0;
      for (const t of drawnFrames(0, demo!.audio.duration)) {
        both = plans.filter(p => boxesAt(p, t).length).length > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  // need: without the bound (an empty manifest.lyrics) the parts overlap more
  const parts = splitByScore(demo!.lyrics, demo!.sections, scores[0], ['chrome-title']);
  const overlap = (m: Manifest) => {
    const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: m, fps: 30, measure: STAND_IN_MEASURE }));
    return drawnFrames(0, demo!.audio.duration).filter(t => plans.filter(p => boxesAt(p, t).length).length > 1).length;
  };
  assert.ok(overlap({ ...demo!, lyrics: [] }) > overlap(demo!));
});

test('chrome-title: on the demo song, its numbers (screens a second on the verse, words a screen, letter size against the region, turns, sweeps)', { skip: !demo }, () => {
  for (const [label, region] of [['the demo region 960 × 1080', REGION], ['500 × 300', MID], ['300 × 200', SMALL]] as const) {
    const p = plan({ lines: demo!.lyrics, region, options: optionsOf({}), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
    const short = Math.min(region.width, region.height);
    const sizes = p.units.flatMap(u => u.words.flatMap(w => w.pieces.map(pc => pc.size / short))).sort((a, b) => a - b);
    const verse = p.units.filter(u => u.start >= 15.6 && u.start < 47.5);
    const words = p.units.map(u => u.words.length).sort((a, b) => a - b);
    const whole = p.units.map(u => u.exit - u.whole).sort((a, b) => a - b);
    console.log(
      `# chrome-title demo, ${label}: ${p.units.length} screens; on verse 1 ${(verse.length / 31.9).toFixed(2)} screens a second; words a screen median ${words[words.length >> 1]} (max ${words[words.length - 1]}, ${p.units.filter(u => u.words.length === 1).length} alone); whole median ${whole[whole.length >> 1].toFixed(2)} s (min ${whole[0].toFixed(2)}); letter size median ${sizes[sizes.length >> 1].toFixed(3)}, least ${sizes[0].toFixed(3)} of the shorter side; ${p.units.filter(u => u.turn).length} turns; ${p.units.reduce((s, u) => s + u.sweeps.length, 0)} sweeps`,
    );
    for (const s of sizes) assert.ok(s >= FLOOR - 1e-6);
  }
});

// ---------------------------------------------------------------- the glint is seen

/**
 * How much of a screen its first band has crossed before the exit starts, from what is drawn: the most, over the drawn
 * frames before the exit, of how far the band's core has passed across the words (1 once the sweep is over).
 */
const crossedShare = (p: StylePlan, u: Unit, fps: number) => {
  const first = u.sweeps[0];
  if (!first) return 0;
  let most = 0;
  for (const t of drawnFrames(u.start, u.exit, fps)) {
    const pose = unitPose(p, u, t);
    if (!pose) continue;
    if (t >= first.at + first.len) most = 1;
    else if (pose.band !== null && t >= first.at) most = Math.max(most, Math.min(1, (bandCentre(u, pose.band) - (BAND.width * u.size) / 2 - u.block.x) / u.block.w));
  }
  return most;
};

test('chrome-title: the band crosses the whole screen before its exit starts, on every screen, on drawn frames at 24, 30 and 60 fps (the cases and the whole demo song); need: a sweep from the whole moment at its full length does not', () => {
  const songs: [string, LyricLine[], Manifest][] = Object.entries(SONGS).map(([n, l]) => [n, l, manifestOf()]);
  if (demo) songs.push(['the demo song', demo.lyrics, demo]);
  for (const fps of [24, 30, 60])
    for (const given of [{}, { glint: 'slow' }, { script: true }, { face: 'serif', glint: 'slow' }])
      for (const [name, lines, manifest] of songs) {
        const p = plan({ lines, region: REGION, options: optionsOf(given), manifest, fps, measure: STAND_IN_MEASURE });
        const shares = p.units.map(u => crossedShare(p, u, fps));
        const least = Math.min(...shares);
        if (name === 'the demo song' && fps === 30) console.log(`# chrome-title ${JSON.stringify(given)} on the demo: the least share of a screen its band crosses before the exit ${least.toFixed(3)} (${shares.filter(x => x >= 1).length} of ${shares.length} screens wholly crossed)`);
        assert.equal(least, 1, `${JSON.stringify(given)} ${name} @${fps}: a band crosses only ${(least * 100).toFixed(0)} % of "${textOf(p.units[shares.indexOf(least)])}" before it leaves`);
      }
  if (demo) {
    // need: the sweep as it was (from the moment the screen is whole, 0.45 s long) leaves most screens uncrossed
    const p = plan({ lines: demo.lyrics, region: REGION, options: optionsOf({}), manifest: demo, fps: 30, measure: STAND_IN_MEASURE });
    for (const u of p.units) u.sweeps[0] = { at: u.whole, len: 0.45 };
    const shares = p.units.map(u => crossedShare(p, u, 30));
    console.log(`# chrome-title need: a sweep from the whole moment at 0.45 s crosses ${shares.filter(x => x >= 1).length} of ${shares.length} demo screens before the exit (the least ${Math.min(...shares).toFixed(2)})`);
    assert.ok(Math.min(...shares) < 1);
  }
});

test(`chrome-title: the band is seen on a pale face and on a dark one: its core against its darker edges is at least ${BAND_CONTRAST}:1 over every band of every material's face; the peak stays under full white; need: a white band alone vanishes on the white sky band`, () => {
  assert.ok(BAND_PEAK <= 0.85);
  const edge = Math.max(...BAND.stops.filter(([, part]) => part === 'edge').map(([, , a]) => a));
  let least = Infinity;
  for (const [name, m] of Object.entries(MATERIAL)) {
    for (const [, c] of faceStops(m, null)) {
      const k = contrast(over(c, '#ffffff', BAND_PEAK), over(c, m.dark, edge));
      least = Math.min(least, k);
      assert.ok(k >= BAND_CONTRAST, `${name}: over ${c} the band's core and edge are only ${k.toFixed(2)}:1`);
    }
  }
  console.log(`# chrome-title: the band's core against its edges, the least over every face band of every material: ${least.toFixed(2)}:1`);
  // need: the white core alone against the face under it is nothing on the white top of the sky band
  const white = faceStops(MATERIAL.chrome, null).find(([, c]) => c === '#ffffff')![1];
  assert.ok(contrast(over(white, '#ffffff', BAND_PEAK), white) < BAND_CONTRAST);
});
