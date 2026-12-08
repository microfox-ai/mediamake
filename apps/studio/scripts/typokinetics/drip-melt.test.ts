// drip-melt's tests: the conformance tests every style passes, then the style's own, read from what is drawn
// (unitPose, piecesAt, dripsAt, beadsAt, smearAt) at the frames a render draws, at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/drip-melt/options.ts';
import {
  beadsAt,
  boxesAt,
  CAP,
  clusters,
  contrast,
  DRIP,
  dripsAt,
  EARLY,
  feetOf,
  FLOOR,
  HOT,
  hangingAt,
  KEY_APART,
  MARBLE,
  MARGIN,
  markedOf,
  MOST_WORDS,
  paletteOf,
  piecesAt,
  plan,
  posesAt,
  ROOM,
  SEEN,
  smearAt,
  trusted,
  unitPose,
  WHOLE,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/drip-melt/plan.ts';
import { sectionOf, splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report has the full table): the molten drips, the default (96963ddd3e18); the red title that
// smears down in streaks after a white flash (8cb4d7baefbf); the white word with a blue glow dragged down into
// colour-split streaks (4af93675f988)
const VARIANTS: Record<string, unknown>[] = [
  { colour: 'blood', smear: 'both' },
  { colour: 'frost', smear: 'exit' },
];
conform('drip-melt', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const MID: Region = { x: 100, y: 100, width: 500, height: 300 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS, { smear: 'enter', drips: 6, speed: 2 }];
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) => ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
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

/** Whole at t, from what is drawn: every word of it drawn, at 0.9 strength or more, at rest (not slid, not smeared). */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const pose = unitPose(p, u, t);
  if (!pose) return false;
  const words = new Set(piecesAt(p, t).filter(d => d.unit === u.id).map(d => d.word));
  return words.size === u.words.length && pose.opacity >= 0.9 && Math.abs(pose.dy) < 0.01 && pose.smear === 0;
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
    const texts = Array.from({ length: words }, (_, k) => ['melt', 'drip', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times));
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
  'a chant of two-word lines 2 s apart': run(8, 2, 0.4, 1.6),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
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
      if (phase === 0) late.push(Math.max(0, lateness));
      assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${name}: "${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
      for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `${name}: "${w.text}" (sung ${w.sung}) readable only at ${m.wholeFrom.toFixed(3)} s`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name} at ${fps} fps: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
    }
    for (const w of u.words) assert.ok(u.start >= w.sung - EARLY - 1e-6, `${name}: "${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
  }
  if (late.length > 3) assert.ok(late[late.length - 1] <= late[2] + 1 / fps + 1e-6, `${name}: lateness grows along the run`);
};
/** Never two screens drawn at once (the handover is a cut), and no blank frame where one screen follows directly on another. */
const oneAtATime = (name: string, p: StylePlan, to: number, fps: number) => {
  for (const t of drawnFrames(0, to, fps)) assert.ok(posesAt(p, t).length <= 1, `${name}: two screens drawn at once at ${t.toFixed(2)} s`);
  for (let k = 0; k + 1 < p.units.length; k++) {
    const [a, b] = [p.units[k], p.units[k + 1]];
    if (a.leave !== 'cut' || Math.abs(a.gone - b.start) > 1e-6) continue;
    for (const t of drawnFrames(a.start, b.start + 0.1, fps)) assert.ok(posesAt(p, t).length >= 1, `${name}: a blank frame at ${t.toFixed(3)} s at a direct handover`);
  }
};

for (const given of LOOKS)
  test(`drip-melt (${JSON.stringify(given)}): on every fast and slow case, drawn within 0.2 s of its first word, readable within 0.2 s of each word, whole 0.25 s, no word over 0.4 s early, one screen at a time with no blank frame at a handover, at 24, 30 and 60 fps`, () => {
    for (const fps of [24, 30, 60])
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        readingBars(`${name} @${fps}`, p, lines.flatMap(l => (l.words ?? []).map(w => w.start)), fps);
        oneAtATime(`${name} @${fps}`, p, lines[lines.length - 1].end + 3, fps);
        assert.ok(Math.max(...p.units.map(u => u.words.length)) <= MOST_WORDS);
      }
  });

/** From whole to the start of the exit every piece of the screen is drawn where it was when it came whole, at full strength. */
const holdsStill = (p: StylePlan, u: Unit, draw: typeof piecesAt) => {
  const rest = draw(p, u.whole + 1e-6).filter(d => d.unit === u.id);
  for (const t of drawnFrames(u.whole, u.exit)) {
    const now = draw(p, t).filter(d => d.unit === u.id);
    assert.deepEqual(
      now.map(d => [d.x, d.y, d.opacity]),
      rest.map(d => [d.x, d.y, 1]),
      `"${textOf(u)}" moves at ${t.toFixed(2)} s`,
    );
  }
};

test('drip-melt: the letters hold still while the drips move: from whole to the start of the exit every piece is drawn in the same place at full strength (need: a wobble of 1 % of the size breaks it)', () => {
  const lines = SONGS['an ordinary verse (lines 0.55-1.2 s apart)'];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const u of p.units) {
      holdsStill(p, u, piecesAt);
      // need: the same plan drawn with a wobble of 1 % of the size fails the check
      if (u.exit - u.whole > 0.2) {
        const wobbled = (q: StylePlan, t: number) => piecesAt(q, t).map(d => ({ ...d, y: d.y + 0.01 * d.size * Math.sin(20 * t) }));
        assert.throws(() => holdsStill(p, u, wobbled));
      }
    }
  }
});

/** Every drip of every drawn frame of a plan, with its screen and the time. */
const everyDrip = (p: StylePlan, to: number, fps: number) =>
  drawnFrames(0, to, fps).flatMap(t => posesAt(p, t).flatMap(pose => dripsAt(p, pose, t).map(d => ({ d, u: pose.unit, t, pose }))));

test(`drip-melt: every drip hangs from a letter's foot: its top ${DRIP.overlap} cap heights inside the letter (above the baseline), its middle over a foot of a letter of the screen's bottom row, never under a gap or a hole; punctuation carries none (need: a drip put halfway between two letters fails)`, () => {
  for (const given of LOOKS)
    for (const lines of [SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], [line('p', 'OH, NO!! WHAT?', 1, 4, [1, 2, 3])], [line('d', 'Ünïcode ÅVA 2024', 1, 4, [1, 2, 3])]]) {
      const p = planOf(lines, given);
      for (const { d, u, t, pose } of everyDrip(p, 6, 30)) {
        const cap = CAP * u.size;
        assert.ok(Math.abs(d.baseline - d.top - DRIP.overlap * cap) < 1e-6, 'the overlap');
        const bottomRow = Math.max(...u.words.flatMap(w => w.pieces.map(pc => pc.row)));
        const feet = u.words.flatMap(w =>
          w.pieces
            .filter(pc => pc.row === bottomRow)
            .flatMap(pc => {
              let at = pc.x;
              return clusters(pc.text).flatMap(c => {
                const adv = STAND_IN_MEASURE(c, pc.size);
                const spans = feetOf(c).spans.map(([a, b]) => [at + a * adv, at + b * adv]);
                at += adv;
                return spans;
              });
            }),
        );
        assert.ok(
          feet.some(([a, b]) => d.x >= a - 1e-6 && d.x <= b + 1e-6 && d.x - d.width / 2 >= a - d.width / 2),
          `"${textOf(u)}" at ${t.toFixed(2)}: a drip at x ${d.x.toFixed(1)} is not under a letter's foot`,
        );
        assert.equal(d.baseline, Math.max(...u.words.flatMap(w => w.pieces.filter(pc => pc.row === bottomRow).map(pc => pc.baseline))) + pose.dy);
      }
    }
  // punctuation and marks have no foot; a Telugu or Japanese cluster drips from its middle, never split
  for (const c of [',', '!', '?', '.', '-', "'"]) assert.deepEqual(feetOf(c).spans, [], c);
  assert.equal(feetOf('Ü').known, true);
  assert.deepEqual(feetOf('Ü').spans, feetOf('U').spans);
  assert.equal(feetOf('మ').known, false);
  assert.deepEqual(clusters('మనసు').length, 3);
  // need: a gap between two letters is no foot
  const between = (feetOf('H').spans[1][1] + 1 + feetOf('H').spans[0][0]) / 2;
  assert.ok(!feetOf('H').spans.some(([a, b]) => between - 1 >= a && between - 1 <= b));
});

test('drip-melt: no drip or bead is drawn in front of a live letter: drips hang only from the bottom row, below its baseline less the overlap, and every bead is below the letters of the screen it fell from (and drawn under every screen)', () => {
  for (const given of LOOKS)
    for (const lines of Object.values(SONGS)) {
      const p = planOf(lines, given);
      const to = lines[lines.length - 1].end + 3;
      for (const { d, u } of everyDrip(p, to, 15)) {
        const live = u.words.flatMap(w => w.pieces).filter(pc => pc.baseline > d.baseline + 1e-6);
        assert.equal(live.length, 0, `"${textOf(u)}": a row lies under its drips`);
      }
      for (const t of drawnFrames(0, to, 15))
        for (const b of beadsAt(p, t)) {
          const u = p.units.find(x => x.id === b.unit)!;
          const foot = Math.max(...u.words.flatMap(w => w.pieces.map(pc => pc.baseline)));
          assert.ok(b.y - b.r >= foot - 1e-6, `a bead of "${textOf(u)}" over its letters at ${t.toFixed(2)}`);
        }
    }
});

/** Every drip of the plan only lengthens, frame by frame, until its bead lets go. */
const neverShortens = (p: StylePlan, fps: number, length: typeof hangingAt) => {
  for (const u of p.units)
    for (const s of u.slots)
      for (const c of s.cycles) {
        let last = -Infinity;
        for (const t of drawnFrames(c.from, Math.min(c.release, u.gone), fps)) {
          const L = length(c, t);
          if (L === null) continue;
          assert.ok(L >= last - 1e-9, `a drip of "${textOf(u)}" shortens at ${t.toFixed(3)}`);
          last = L;
        }
      }
};

test('drip-melt: a hanging drip never shortens before its bead lets go, and a bead only falls, frame by frame at 24, 30 and 60 fps (need: a drip that sways in length fails)', () => {
  const lines = SONGS['a slow line with 2 s gaps'];
  for (const fps of [24, 30, 60]) {
    const p = planOf(lines, {}, REGION, manifestOf(), fps);
    neverShortens(p, fps, hangingAt);
    // need: the same plan's drips swaying 10 % in length fail the check
    if (fps === 30) assert.throws(() => neverShortens(p, fps, (c, t) => { const L = hangingAt(c, t); return L === null ? null : L * (1 + 0.1 * Math.sin(30 * t)); }));
    // the beads: each one's centre only goes down while it is drawn
    const track = new Map<string, number>();
    for (const t of drawnFrames(0, 20, fps))
      beadsAt(p, t).forEach(b => {
        const key = `${b.unit}|${b.x.toFixed(2)}|${b.r.toFixed(3)}`;
        const prev = track.get(key);
        if (prev !== undefined && b.y < prev - 1e-6) {
          // another bead from the same spot, started later and higher: only a new release may be higher
          const u = p.units.find(x => x.id === b.unit)!;
          assert.ok(u.slots.some(s => s.cycles.some(c => Math.abs(c.release - t) < 2 / fps || (c.release < t && c.release > t - 0.6))), `a bead rises at ${t.toFixed(3)}`);
        }
        track.set(key, b.y);
      });
  }
});

/** The drips of a screen seen as a viewer measures them: hanging at least half a cap height below their letter for at least 0.15 s of drawn frames. */
const seenDrips = (p: StylePlan, u: Unit, fps: number) => {
  const cap = CAP * u.size;
  const run = new Map<number, number>();
  let seen = 0;
  for (const t of drawnFrames(u.start, u.gone, fps)) {
    const pose = unitPose(p, u, t);
    const hanging = new Set((pose ? dripsAt(p, pose, t) : []).filter(d => !d.stub && d.length >= SEEN.length * cap).map(d => d.slot));
    for (const [s, n] of run)
      if (!hanging.has(s)) {
        if (n >= SEEN.time * fps - 1e-6) seen++;
        run.delete(s);
      }
    for (const s of hanging) run.set(s, (run.get(s) ?? 0) + 1);
  }
  for (const n of run.values()) if (n >= SEEN.time * fps - 1e-6) seen++;
  return seen;
};

test('drip-melt: drips are seen (half a cap height for 0.15 s) on most screens of the synthetic cases: on the chant of two-word lines 2 s apart every screen, on an ordinary verse at least a third (need: drips with no head start and half the growth are not seen on the fast verse)', () => {
  for (const fps of [24, 30, 60]) {
    const chant = planOf(SONGS['a chant of two-word lines 2 s apart'], {}, REGION, manifestOf(), fps);
    assert.ok(chant.units.every(u => seenDrips(chant, u, fps) >= 1), 'a chant screen with no drip seen');
    const verse = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], {}, REGION, manifestOf(), fps);
    assert.ok(verse.units.filter(u => seenDrips(verse, u, fps) >= 1).length >= verse.units.length / 3);
  }
  // need: with no head start and half the growth, a fast verse's single words show no seen drip
  const p = planOf(SONGS['a fast verse (words 0.2 to 0.4 s apart)']);
  const slow = { ...p, units: p.units.map(u => ({ ...u, slots: u.slots.map(s => ({ ...s, cycles: s.cycles.map(c => ({ ...c, head: 0, g: c.g / 2, a: c.a / 2 })) })) })) };
  const share = (q: StylePlan) => q.units.filter(u => seenDrips(q, u, 30) >= 1).length / q.units.length;
  assert.ok(share(slow) < share(p), `${share(slow)} vs ${share(p)}`);
});

test('drip-melt: the same frame gives the same picture whatever frame came before (drawn in order, backwards and at random)', () => {
  const p = planOf(SONGS['a slow line with 2 s gaps']);
  const frames = drawnFrames(0, 16, 30);
  const draw = (t: number) => JSON.stringify([posesAt(p, t).map(pose => [pose.opacity, pose.dy, pose.heat, dripsAt(p, pose, t)]), beadsAt(p, t)]);
  const forward = frames.map(draw);
  const backward = [...frames].reverse().map(draw).reverse();
  assert.deepEqual(backward, forward);
  const r = [...frames.keys()].sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101));
  for (const i of r) assert.equal(draw(frames[i]), forward[i]);
});

test('drip-melt: in a long gap the last screen melts away, its drips run off and nothing is left (letters, drips, beads) 2 s after it; nothing on the last frame of the song', () => {
  for (const given of LOOKS) {
    const lines = [line('a', 'melting down', 1, 2.5, [1, 1.8]), line('b', 'after the gap', 25, 27, [25, 25.8, 26.4])];
    const p = planOf(lines, given, REGION, manifestOf(28));
    const a = p.units.filter(u => u.lineIds.includes('a')).at(-1)!;
    assert.notEqual(a.leave, 'cut');
    for (const t of drawnFrames(2.5 + 2, 24.5)) {
      assert.deepEqual(posesAt(p, t), [], `a screen at ${t.toFixed(2)}`);
      assert.deepEqual(beadsAt(p, t), [], `beads at ${t.toFixed(2)}`);
    }
    // the drips let go as it leaves: beads fall during its exit
    if (Object.keys(given).length === 0) assert.ok(drawnFrames(a.exit, a.gone + 0.3).some(t => beadsAt(p, t).length), 'no bead runs off as it melts');
    const end = 28 - 1 / 30;
    assert.deepEqual(boxesAt(p, end), []);
    assert.deepEqual(beadsAt(p, end), []);
  }
});

test(`drip-melt: the arrival's white heat is on the letters only (no picture flash, no background) and starts at most 3 times a second; a screen changes brightness at most 3 times a second; a marked word's key colour arrives at most every ${KEY_APART} s and only on that word`, () => {
  for (const fps of [24, 30, 60])
    for (const [name, lines] of Object.entries(SONGS)) {
      const marked = lines.map(l => ({ ...l, metadata: { htmlText: l.text.replace(/^(\S+)/, '<b>$1</b>') } })) as LyricLine[];
      const p = planOf(marked, {}, REGION, manifestOf(), fps);
      const heats = p.units.filter(u => u.hot).map(u => u.start);
      for (let i = 0; i + 3 < heats.length; i++) assert.ok(heats[i + 3] - heats[i] >= 1 - 1e-6, `${name}: 4 heats within ${(heats[i + 3] - heats[i]).toFixed(2)} s`);
      const keys = p.units.filter(u => u.words.some(w => w.key)).map(u => u.start);
      for (let i = 0; i + 3 < keys.length; i++) assert.ok(keys[i + 3] - keys[i] >= 1 - 1e-6, `${name}: 4 key arrivals within a second`);
      for (const u of p.units) {
        for (const w of u.words) if (w.key) assert.ok(w.marked, 'an unmarked word in the key colour');
        // a unit's brightness: its heat cools once (a change), its exit fades once
        let changes = 0;
        let prev = -1;
        for (const t of drawnFrames(u.start, u.gone, fps)) {
          const pose = unitPose(p, u, t)!;
          const level = Math.round(pose.heat * 4) / 4;
          if (prev >= 0 && level < prev && prev === 1) changes++;
          prev = level;
        }
        assert.ok(changes <= 1, `${name}: "${textOf(u)}" heats ${changes} times`);
      }
      // need: one-word screens 0.2 s apart, each white-hot, would break the cap
      if (name === 'one-word lines 0.2 s apart') {
        const q = plan({ lines: marked, region: REGION, options: optionsOf({}), manifest: manifestOf(), fps, measure: STAND_IN_MEASURE }, { cut: marked.map((_, i) => [i, i] as [number, number]) });
        assert.ok(q.units.filter(u => !u.hot).length >= q.units.length / 3);
      }
    }
  // the heat is on the letters only: the drips, beads and streaks are the same at any heat, and in index.tsx the heat is
  // read once, by the white group inside the letters' group; the picture is never asked to change (no `picture`)
  for (const given of LOOKS) {
    const p = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], given);
    const pal = paletteOf(p.o.colour);
    for (const u of p.units.filter(x => x.hot))
      for (const t of drawnFrames(u.start, u.start + HOT.length)) {
        const pose = unitPose(p, u, t)!;
        const cool = { ...pose, heat: 0 };
        assert.ok(pose.heat > 0 || t > u.start + 0.2);
        assert.deepEqual([dripsAt(p, pose, t), smearAt(p, pose, pal)], [dripsAt(p, cool, t), smearAt(p, cool, pal)], `the heat changes more than the letters at ${t.toFixed(2)}`);
      }
  }
  const scene = fs.readFileSync(path.join(import.meta.dirname, '../../src/typokinetics/drip-melt/index.tsx'), 'utf8');
  assert.equal(scene.match(/\.heat\b/g)?.length, 2, 'index.tsx reads the heat outside its white group');
  assert.match(scene, /\{pose\.heat > 0\.01 && \(\s*<g fill="#fffdf2" opacity=\{pose\.heat\}>\s*\{texts\(u, 'all'\)\}/);
  assert.ok(!/<svg[^>]*\bheat\b|<rect/.test(scene), 'a flash of the picture');
});

test('drip-melt: the colour drifts slowly inside the letters: a band passes a point at most once a second, far under 3 changes a second', () => {
  const sizePx = 200;
  const bandsPerSecond = (MARBLE.drift * sizePx) / ((MARBLE.period * sizePx) / 6);
  assert.ok(bandsPerSecond <= 1, `${bandsPerSecond} bands a second`);
  assert.ok(MARBLE.rate * 6.283 * MARBLE.swing < 10, 'the bands turn under 10 degrees a second');
});

test('drip-melt: the materials read on any picture: on black the fill, on white the edge, on mid-grey the better of the two, each at least 3:1; the key colour differs from the bands', () => {
  for (const colour of ['molten', 'blood', 'frost', 'plain'] as const) {
    const pal = paletteOf(colour, { word: '#ffffff', hero: undefined as unknown as string });
    const darkest = Math.min(...pal.bands.map(c => contrast(c, '#000000')));
    const onWhite = contrast(pal.rim, '#ffffff');
    const onGrey = Math.max(Math.min(...pal.bands.map(c => contrast(c, '#808080'))), contrast(pal.rim, '#808080'));
    console.log(`# drip-melt ${colour}: fill on black ${darkest.toFixed(1)}, edge on white ${onWhite.toFixed(1)}, on mid-grey ${onGrey.toFixed(1)} (fill lowest ${Math.min(...pal.bands.map(c => contrast(c, '#808080'))).toFixed(1)}, edge ${contrast(pal.rim, '#808080').toFixed(1)})`);
    assert.ok(darkest >= 3 && onWhite >= 3 && onGrey >= 3, colour);
    assert.notDeepEqual(pal.key, pal.bands);
  }
  // the video's word colour is the plain material's; its hero colour is the key colour in every material
  assert.equal(paletteOf('plain', { word: '#33ccff' }).bead, '#33ccff');
  assert.ok(paletteOf('molten', { word: '#fff', hero: '#00ff00' }).key.includes('#00ff00'));
});

test('drip-melt: smear settles in time: a smeared-in screen is at rest within 0.2 s of its first word, its streaks gone then; a dragged-away screen streaks only after its reading time and is gone by its limit', () => {
  for (const fps of [24, 30, 60])
    for (const given of [{ smear: 'enter' }, { smear: 'both', colour: 'blood' }, { smear: 'exit', colour: 'frost' }])
      for (const lines of Object.values(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        for (const u of p.units) {
          if (u.enter === 'smear') assert.ok(u.whole <= u.words[0].sung + 0.2 + 1e-6, `smeared in until ${u.whole.toFixed(3)}`);
          for (const t of drawnFrames(u.whole, u.exit, fps)) {
            const pose = unitPose(p, u, t);
            if (pose) assert.deepEqual(smearAt(p, pose, paletteOf(p.o.colour)), [], `streaks at rest at ${t.toFixed(2)}`);
          }
          if (u.leave === 'smear') {
            assert.ok(u.exit - u.whole >= WHOLE - 1e-6);
            assert.ok(u.gone <= u.limit + 1e-6);
          }
        }
      }
  // the drag is visible: a smear-exit screen draws streaks while it leaves
  const p = planOf([line('a', 'thaw', 1, 2, [1])], { smear: 'exit' }, REGION, manifestOf(10));
  const u = p.units[0];
  assert.equal(u.leave, 'smear');
  const mid = (u.exit + u.gone) / 2;
  assert.ok(smearAt(p, unitPose(p, u, mid)!, paletteOf('frost')).length > 0);
});

/**
 * A smear as a viewer measures it at one drawn frame: how far its copies reach under the words' box (cap heights, to the
 * region's edge), the strongest copy against the letters, the widest step between copies (and from the letters to the
 * nearest), counting copies drawn at 0.1 of the letters or more; seen when it reaches a cap, at 0.5, a fifth of a cap apart.
 */
const streakOf = (p: StylePlan, pose: NonNullable<ReturnType<typeof unitPose>>) => {
  const u = pose.unit;
  const cap = CAP * u.size;
  const B = u.block.y + u.block.h;
  const room = p.region.y + p.region.height - (B + pose.dy);
  const copies = smearAt(p, pose, paletteOf(p.o.colour)).filter(s => s.dx === 0);
  for (const s of copies) assert.ok(s.dy >= 0 && s.sy >= 1 && Math.abs(s.oy - u.block.y) < 1e-9, 'a streak rises above the words');
  const reach = copies
    .filter(s => s.alpha >= 0.1)
    .map(s => ({ a: s.alpha, d: Math.min(room, (s.sy - 1) * (B - s.oy) + s.dy) }))
    .sort((x, y) => x.d - y.d);
  if (!reach.length) return { seen: false, reach: 0, top: 0, step: 0 };
  let step = reach[0].d;
  for (let i = 1; i < reach.length; i++) step = Math.max(step, reach[i].d - reach[i - 1].d);
  const r = reach[reach.length - 1].d / cap;
  const top = Math.max(...reach.map(s => s.a));
  return { seen: r >= 1 - 1e-9 && top >= 0.5 - 1e-9 && step <= 0.2 * cap + 1e-6, reach: r, top, step: step / cap };
};
/** Whether a screen's smear in (or out) shows a seen streak for 0.1 s of drawn frames, and how many frames show the colour split (each side 0.05 sizes off at 0.6 drawn opacity). */
const seenSmear = (p: StylePlan, u: Unit, phase: 'in' | 'out', fps: number) => {
  let run = 0;
  let most = 0;
  let split = 0;
  for (const t of drawnFrames(u.start, u.gone, fps)) {
    const pose = unitPose(p, u, t);
    if (!pose || pose.phase !== phase || pose.smear <= 0) {
      run = 0;
      continue;
    }
    const s = streakOf(p, pose);
    assert.ok(s.step <= 0.2 + 1e-6, `"${textOf(u)}" streaks ${s.step.toFixed(2)} cap heights apart at ${t.toFixed(3)}`);
    run = s.seen ? run + 1 : 0;
    most = Math.max(most, run);
    const side = smearAt(p, pose, paletteOf(p.o.colour)).filter(x => x.dx !== 0);
    const ok = (sign: number) => side.some(x => Math.sign(x.dx) === sign && Math.abs(x.dx) >= 0.05 * u.size - 1e-9 && x.alpha * pose.opacity >= 0.6 - 1e-9);
    if (ok(-1) && ok(1)) split++;
  }
  return { seen: most >= 0.1 * fps - 1e-6, split };
};

test('drip-melt: the smear is seen: where it has the time (in 0.1 s and 2 frames, out 0.2 s) its drag reaches a cap height under the words at half the letters\' strength or more for 0.1 s, its copies a fifth of a cap apart at most and never above the words; frost\'s colour split stands 0.05 sizes off each side at 0.6 for 2 frames at 30 fps (need: the drag at ca9d268f, faint and in stripes, fails)', () => {
  for (const fps of [24, 30, 60])
    for (const given of VARIANTS)
      for (const [name, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        for (const u of p.units) {
          if (u.enter === 'smear') {
            const m = seenSmear(p, u, 'in', fps);
            if (u.whole - u.start >= 0.1 + 2 / fps - 1e-6) assert.ok(m.seen, `${name} @${fps} ${JSON.stringify(given)}: "${textOf(u)}" smears in unseen`);
          }
          if (u.leave === 'smear') {
            const m = seenSmear(p, u, 'out', fps);
            if (u.gone - u.exit >= 0.2 - 1e-6) assert.ok(m.seen, `${name} @${fps} ${JSON.stringify(given)}: "${textOf(u)}" drags out unseen`);
            if (fps === 30 && p.o.colour === 'frost' && u.gone - u.exit >= 0.3 - 1e-6) assert.ok(m.split >= 2, `${name}: "${textOf(u)}" splits on ${m.split} frames`);
          }
        }
      }
});

test(`drip-melt: the size floor (${FLOOR} of the region's shorter side) and the room under the words (at least a cap height) in the demo region, 500×300 and 300×200`, () => {
  for (const region of [REGION, MID, SMALL])
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, {}, region);
      for (const u of p.units) {
        for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * Math.min(region.width, region.height) - 1e-6, `${name}: "${pc.text}" under the floor`);
        assert.ok(u.below >= CAP * u.size - 1e-6, `${name} in ${region.width}×${region.height}: ${u.below.toFixed(0)} px under "${textOf(u)}"`);
      }
      if (name === 'an ordinary verse (lines 0.55-1.2 s apart)') {
        const u = p.units[0];
        console.log(`# drip-melt room under the words in ${region.width}×${region.height}: ${u.below.toFixed(0)} px = ${(u.below / (CAP * u.size)).toFixed(1)} cap heights (size ${u.size.toFixed(0)} px)`);
      }
    }
  assert.ok(ROOM.caps >= 1);
});

test('drip-melt: options out of bounds fall back to the default: drips (1 to 6), speed (0.5 to 2), colour, smear, size, hold; more drips hang more, a faster speed lets go sooner', () => {
  assert.equal(trusted({ drips: 0 }).drips, 3);
  assert.equal(trusted({ drips: 9 }).drips, 3);
  assert.equal(trusted({ drips: 5.4 }).drips, 5);
  assert.equal(trusted({ speed: 0.2 }).speed, 1);
  assert.equal(trusted({ speed: 3 }).speed, 1);
  assert.equal(trusted({ colour: 'gold' }).colour, 'molten');
  assert.equal(trusted({ smear: 'sideways' }).smear, 'off');
  assert.equal(trusted({ size: -4 }).size, 200);
  assert.equal(trusted({ hold: 'long' }).hold, 0);
  const lines = [line('a', 'HOLD MELTED', 1, 5, [1, 1.5])];
  const slots = (o: unknown) => planOf(lines, o).units.reduce((s, u) => s + u.slots.length, 0);
  assert.ok(slots({ drips: 1 }) < slots({ drips: 6 }));
  const firstRelease = (o: unknown) => Math.min(...planOf(lines, o).units.flatMap(u => u.slots.map(s => s.cycles[0].release)));
  assert.ok(firstRelease({ speed: 2 }) < firstRelease({ speed: 0.5 }));
  // the slowest speed still lets a drip be seen on a short screen of 0.5 s
  const p = planOf([line('a', 'MELT', 1, 1.5, [1]), line('b', 'DOWN', 1.5, 1.9, [1.5])], { speed: 0.5 });
  assert.ok(seenDrips(p, p.units[0], 30) >= 1);
});

test('drip-melt: marks: a marked word (a <b> in the htmlText) is found by its place in the line and carries the longest drip', () => {
  assert.deepEqual(markedOf(line('a', 'The victor decides!', 0, 1, undefined, 'The victor <b>decides!</b>')), [false, false, true]);
  assert.deepEqual(markedOf(line('a', 'Quincy in white', 0, 1, undefined, '<b>Quincy</b> in <b>white</b>')), [true, false, true]);
  const p = planOf([line('a', 'HOT', 1, 3, [1], '<b>HOT</b>'), line('b', 'COLD', 5, 7, [5])]);
  assert.ok(p.units[0].slots.some(s => s.longest > DRIP.longest * CAP * p.units[0].size * 1.01));
  assert.ok(p.units[1].slots.every(s => s.longest <= DRIP.longest * CAP * p.units[1].size + 1e-6));
});

test('drip-melt: edge cases: a one-letter word, a 15-letter word, punctuation only, no word times, Telugu and Japanese, the first and last word of the song', () => {
  const lines = [
    line('a', 'I', 0, 0.8, [0]),
    line('b', 'Incomprehensible', 1, 3, [1]),
    line('c', '!!! ...', 3.5, 4.5, [3.5, 4]),
    line('d', 'no times here at all', 5, 8),
    line('e', 'మనసు 心', 9, 11, [9, 10]),
  ];
  for (const region of [REGION, SMALL]) {
    const p = planOf(lines, {}, region, manifestOf(11.5));
    assert.ok(p.units.length >= 5);
    const pun = p.units.find(u => textOf(u).startsWith('!!!'))!;
    assert.equal(pun.slots.length, 0, 'punctuation drips');
    const te = p.units.find(u => textOf(u).includes('మనసు'))!;
    assert.ok(te.slots.length >= 1, 'a Telugu word drips from its clusters');
    assert.deepEqual(boxesAt(p, 11.5 - 1 / 30), []);
    assert.deepEqual(beadsAt(p, 11.5 - 1 / 30), []);
    for (const t of drawnFrames(0, 11.5, 10)) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5, `"${b.text}" outside`);
  }
});

// ---------------------------------------------------------------- the demo song

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const demoWords = () => demo!.lyrics.flatMap(l => (l.words ?? []).filter(w => w.start < (demo!.lyrics.find(n => n.start > l.start)?.words?.[0]?.start ?? Infinity)).map(w => w.start));

test('drip-melt: on the whole demo song, frame by frame at 24, 30 and 60 fps, in every look: the reading bars, the early bound, one screen at a time, the size floor', { skip: !demo }, () => {
  for (const fps of [24, 30, 60])
    for (const given of LOOKS) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps, measure: STAND_IN_MEASURE });
      const name = `demo ${JSON.stringify(given)} @${fps}`;
      readingBars(name, p, demoWords(), fps);
      oneAtATime(name, p, demo!.audio.duration, fps);
      assert.equal(p.dropped, 0, `${name}: words dropped`);
      for (const u of p.units) for (const w of u.words) for (const pc of w.pieces) assert.ok(pc.size >= FLOOR * 960 - 1e-6, `${name}: "${pc.text}" under the floor`);
    }
});

test('drip-melt: on the demo song, the share of screens with a seen drip and the median seen drips a screen, by section, at 24, 30 and 60 fps: the chant at least 80 %, the verse at least a third', { skip: !demo }, () => {
  for (const fps of [24, 30, 60]) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    const by = new Map<string, number[]>();
    for (const u of p.units) {
      const l = demo!.lyrics.find(x => x.id === u.lineIds[0])!;
      const kind = sectionOf(l, demo!.sections) ?? 'none';
      by.set(kind, [...(by.get(kind) ?? []), seenDrips(p, u, fps)]);
    }
    const share = (k: string) => (by.get(k) ?? []).filter(n => n >= 1).length / Math.max(1, (by.get(k) ?? []).length);
    console.log(`# drip-melt demo @${fps}: ${[...by.entries()].map(([k, v]) => `${k} ${v.filter(n => n >= 1).length}/${v.length} (median ${[...v].sort((a, b) => a - b)[v.length >> 1]})`).join(', ')}`);
    assert.ok(share('chant') >= 0.8, `chant ${share('chant')}`);
    assert.ok(share('verse') >= 1 / 3, `verse ${share('verse')}`);
  }
});

/** Own words a part may drop to keep its bound (the counts measured at 24, 30 and 60 fps: a word sung too close to another part's line). */
const DROPPED_AT_MOST: Record<string, number> = { 'every line': 1, 'every 2 lines': 1, 'every 3 lines': 0, sections: 0 };

test("drip-melt: in a score, a part is gone (letters, drips and beads) before another part's next line less 0.2 s and a frame: scores alternating every 1, 2 and 3 lines and by sections, at 24, 30 and 60 fps; own words dropped stay within their bound (none under the plain score or the sections score)", { skip: !demo }, () => {
  const alternate = (every: number) => demo!.lyrics.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: Math.floor(i / every) % 2 ? 'b' : 'a' } })) as LyricLine[];
  const cases: [string, LyricLine[], Record<string, unknown>][] = [
    ['every line', alternate(1), { default: ['drip-melt', {}], b: ['drip-melt', { colour: 'blood' }] }],
    ['every 2 lines', alternate(2), { default: ['drip-melt', {}], b: ['drip-melt', { smear: 'both' }] }],
    ['every 3 lines', alternate(3), { default: ['drip-melt', {}], b: ['drip-melt', { colour: 'frost', smear: 'exit' }] }],
    ['sections', demo!.lyrics, { default: ['drip-melt', {}], chorus: ['drip-melt', { colour: 'blood' }], chant: ['drip-melt', { smear: 'exit' }] }],
  ];
  for (const fps of [24, 30, 60])
    for (const [name, lyrics, score] of cases) {
      const manifest = { ...demo!, lyrics };
      const parts = splitByScore(lyrics, demo!.sections, score as never, ['drip-melt']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest, fps, measure: STAND_IN_MEASURE }));
      const alone = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: { ...manifest, lyrics: [] }, fps, measure: STAND_IN_MEASURE }));
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start));
        for (const u of p.units) {
          const lastStart = Math.max(...u.lineIds.map(id => lyrics.find(l => l.id === id)!.start));
          const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
          if (Number.isFinite(next)) {
            assert.ok(u.gone <= next - MARGIN - 1 / fps + 1e-6, `${name} part ${i} @${fps}: "${textOf(u)}" stays to ${u.gone.toFixed(3)}; another part starts ${next.toFixed(3)}`);
            assert.ok(u.limit <= next - MARGIN - 1 / fps + 1e-6, `${name}: beads of "${textOf(u)}" past the bound`);
          }
        }
      });
      const droppedHere = plans.reduce((s, p) => s + p.dropped, 0);
      const droppedAlone = alone.reduce((s, p) => s + p.dropped, 0);
      console.log(`# drip-melt score ${name} @${fps}: ${droppedHere} own words dropped (${droppedAlone} with no bound)`);
      assert.equal(droppedAlone, 0, `${name} @${fps}: words dropped with no bound`);
      assert.ok(droppedHere <= DROPPED_AT_MOST[name], `${name} @${fps}: ${droppedHere} own words dropped, at most ${DROPPED_AT_MOST[name]}`);
      // two parts never draw at once for more than 2 frames (letters, drips or beads)
      let both = 0;
      for (const t of drawnFrames(0, demo!.audio.duration, fps)) {
        both = plans.filter(p => boxesAt(p, t).length || beadsAt(p, t).length).length > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${name}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
});

test('drip-melt: on the demo song, its numbers (screens, words a screen, size, leaves, the busiest frame\'s elements)', { skip: !demo }, () => {
  for (const given of LOOKS) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
    const words = p.units.map(u => u.words.length).sort((a, b) => a - b);
    const sizes = p.units.map(u => u.size / 960).sort((a, b) => a - b);
    let busiest = { t: 0, elements: 0, drips: 0, beads: 0 };
    for (const t of drawnFrames(0, demo!.audio.duration, 10)) {
      let drips = 0;
      let pieces = 0;
      let streaks = 0;
      for (const pose of posesAt(p, t)) {
        drips += dripsAt(p, pose, t).length;
        pieces += pose.unit.words.reduce((s, w) => s + w.pieces.length, 0);
        streaks += smearAt(p, pose, paletteOf(p.o.colour)).length;
      }
      const beads = beadsAt(p, t).length;
      const elements = pieces * (5 + streaks) + drips * 4 + beads;
      if (elements > busiest.elements) busiest = { t, elements, drips, beads };
    }
    console.log(
      `# drip-melt demo ${JSON.stringify(given)}: ${p.units.length} screens (${p.units.filter(u => u.words.length === 1).length} of one word, median ${words[words.length >> 1]}, max ${words[words.length - 1]}); size median ${sizes[sizes.length >> 1].toFixed(3)} of the region's width (least ${sizes[0].toFixed(3)}); ${p.units.filter(u => u.leave === 'cut').length} cuts, ${p.units.filter(u => u.leave === 'melt').length} melts, ${p.units.filter(u => u.leave === 'smear').length} drags; ${p.units.filter(u => u.hot).length} white-hot arrivals; busiest frame ${busiest.t.toFixed(1)} s: ${busiest.elements} elements (${busiest.drips} drips, ${busiest.beads} beads), 1 filter`,
    );
    assert.ok(busiest.elements < 600);
  }
  assert.ok(HOT.length <= 0.3);
});

test('drip-melt: on the demo song, the share of smears with a seen streak by variant and section, and of frost exits with a seen split, at 30 fps: nine in ten where they have the time', { skip: !demo }, () => {
  for (const given of VARIANTS) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE });
    const by = new Map<string, [number, number]>();
    const add = (k: string, ok: boolean) => by.set(k, [(by.get(k)?.[0] ?? 0) + (ok ? 1 : 0), (by.get(k)?.[1] ?? 0) + 1]);
    for (const u of p.units) {
      const kind = sectionOf(demo!.lyrics.find(x => x.id === u.lineIds[0])!, demo!.sections) ?? 'none';
      if (u.enter === 'smear') {
        const m = seenSmear(p, u, 'in', 30);
        add(`in ${kind}`, m.seen);
        add('in (with the time)', u.whole - u.start < 0.1 + 2 / 30 - 1e-6 || m.seen);
      }
      if (u.leave === 'smear') {
        const m = seenSmear(p, u, 'out', 30);
        add(`out ${kind}`, m.seen);
        add('out (with the time)', u.gone - u.exit < 0.2 - 1e-6 || m.seen);
        if (p.o.colour === 'frost') add('split', m.split >= 2);
      }
    }
    console.log(`# drip-melt demo ${JSON.stringify(given)} seen smears: ${[...by].map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', ')}`);
    for (const [k, [a, b]] of by) if (k.includes('with the time') || k === 'split') assert.ok(a >= 0.9 * b, `${k}: ${a}/${b}`);
  }
});

test('drip-melt: the card claims no more than the style does: it arrives by a cut (no blur), says only the bottom row drips, that beads fall only on held words, the chant and the intro, and that the smear is a short drag of copies', () => {
  const card = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../src/typokinetics/drip-melt/card.json'), 'utf8'));
  assert.deepEqual(card.traits.enter, ['cut']);
  for (const said of ['Only the bottom row drips', 'no bead falls', 'a short drag of copies', 'not all']) assert.ok(card.about.includes(said), said);
});
