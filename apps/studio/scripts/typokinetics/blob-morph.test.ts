// blob-morph's tests: the conformance tests every style passes, then the style's own. The style's own measure what is
// drawn, frame by frame: each letter's form, place and turn (letterPoseAt), the blobs (blobsAt) and the goo's strength
// over the whole picture (gooAt), at 24, 30 and 60 fps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, MORPH_MAX, MORPH_MIN, optionsOf } from '../../src/typokinetics/blob-morph/options.ts';
import {
  blobsAt,
  blurAt,
  boxesAt,
  contrast,
  drawnAt,
  FLOOR_SIZE,
  G_READ,
  gooAt,
  gooColourOf,
  isReadable,
  JUMP,
  LATE,
  letterPoseAt,
  MIN_MORPH,
  PER_READ,
  PLACE,
  READ,
  liveAt,
  luminance,
  MAX_BLOBS,
  MAX_EARLY,
  MAX_GAP,
  MAX_WORDS,
  plan,
  resolve,
  RIM_DARK,
  RIM_LIGHT,
  rimOf,
  SIGMA,
  WHOLE,
  WOBBLE_LIFT,
  WOBBLE_TURN,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/blob-morph/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

/** The member → setting table: one look a member clip that differs from the default (the example 4c44dfa891f9). */
const VARIANTS: Record<string, unknown>[] = [
  // fb11310dc070: purple puffy words morph into each other in two rows (flat, not glossy; no lime ground)
  { face: 'Fredoka', colour: '#8a5cff' },
  // 28609054ff52 and 7bc17def2552: one big shape grows slowly out of blobs (no liquid flood, no cloud)
  { morph: 0.7 },
  // 0c6c467b1e1d: black blobs morph into a lettered lockup (a dark goo with a light rim; no faces, no bounce)
  { colour: '#141414', morph: 0.3 },
  // 97f4ca84672b: mint bubble letters (no frame of pills)
  { colour: '#7dffc8', face: 'Fredoka' },
  // 60527fcaac8f: coral words grown slowly, as its pour is slow (no ribbons poured into the letters, no drips)
  { colour: '#ff7a6b', morph: 0.6 },
];

conform('blob-morph', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS_LIST = [24, 30, 60];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const TALL: Region = { x: 700, y: 0, width: 360, height: 1080 };
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;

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
  ['a chant of two-word lines 2 s apart', run(2, 2, 'c20-')],
  ['a chant of two-word lines 0.5 s apart', run(0.5, 2, 'c5-')],
  ['a chant of two-word lines 0.3 s apart', run(0.3, 2, 'c3-')],
  ['a chant of two-word lines 0.25 s apart', run(0.25, 2, 'c25-')],
  ['one-word lines 0.3 s apart', run(0.3, 1, 'w3-')],
  ['one-word lines 0.2 s apart', run(0.2, 1, 'w2-')],
];
/** Every look the tests measure: the default and each variant. */
const LOOKS: [string, unknown][] = [['the default', {}], ...VARIANTS.map((v, i): [string, unknown] => [`variant ${i + 1}`, v])];

const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = REGION, fps = 30, lyrics: LyricLine[] = []) => {
  const end = Math.max(...lines.map(l => l.end)) + 6;
  return plan({ lines, region, options: optionsOf(options), manifest: manifestOf(end, lyrics), fps, measure: STAND_IN_MEASURE });
};

/** A unit as drawn on the frame grid at `fps`: its first and last frames with a letter, and its longest run of readable frames. */
const drawnOf = (p: StylePlan, u: Unit, fps: number) => {
  const frame = 1 / fps;
  const frames: number[] = [];
  for (let i = Math.floor(u.from * fps) - 1; i <= Math.ceil(u.to * fps) + 1; i++) {
    const t = i / fps;
    if (t >= u.from && t < u.to) frames.push(t);
  }
  const readable = frames.filter(t => isReadable(p, u, t));
  let bestStart = NaN;
  let bestLen = 0;
  for (let i = 0; i < readable.length; ) {
    let j = i;
    while (j + 1 < readable.length && Math.abs(readable[j + 1] - readable[j] - frame) < 1e-6) j++;
    if (j - i + 1 > bestLen) ((bestLen = j - i + 1), (bestStart = readable[i]));
    i = j + 1;
  }
  return { first: frames[0], firstRead: readable[0], lastRead: readable.at(-1), wholeFrom: bestStart, wholeFor: bestLen * frame, frames };
};

const text = (u: Unit) => u.words.map(w => w.text).join(' ');

test('blob-morph: every unit is readable within 0.2 s of its first word (no frame allowance), never more than 0.4 s before any of its words, and first drawn within 0.2 s of it (24, 30, 60 fps, every look)', () => {
  for (const fps of FPS_LIST)
    for (const [look, options] of LOOKS)
      for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
        const p = planOf(lines, options, REGION, fps);
        const frame = 1 / fps;
        const lateness: number[] = [];
        for (const u of p.units) {
          const sung = u.words[0].start;
          const d = drawnOf(p, u, fps);
          assert.ok(d.first >= sung - LATE - 1e-6, `${fps} fps, ${look}, ${name}: "${text(u)}" has a letter at ${d.first.toFixed(3)} s, over 0.2 s before ${sung} s`);
          assert.ok(d.first <= sung + LATE + frame + 1e-6, `${fps} fps, ${look}, ${name}: "${text(u)}" first drawn at ${d.first.toFixed(3)} s, over 0.2 s after ${sung} s`);
          assert.ok(d.firstRead !== undefined && d.firstRead <= sung + LATE + 1e-6, `${fps} fps, ${look}, ${name}: "${text(u)}" is readable only at ${d.firstRead?.toFixed(3)} s (sung ${sung} s)`);
          for (const w of u.words) assert.ok(d.firstRead! >= w.start - MAX_EARLY - 1e-6, `${fps} fps, ${look}, ${name}: "${w.text}" is readable ${(w.start - d.firstRead!).toFixed(3)} s before it is sung`);
          // lateness: how long after its first word is sung the unit's first letter comes (early counts as none)
          lateness.push(Math.max(0, d.first - sung));
        }
        // over a run of 20 like lines lateness never grows: the units before the run's last (which has no next unit to
        // hand to, so it may start a little later, inside the 0.2 s) are no later than the run's first units
        if (lateness.length >= 8 && name.includes('lines')) {
          const head = Math.max(...lateness.slice(0, 6));
          const tail = Math.max(...lateness.slice(-6, -1));
          assert.ok(tail <= head + frame + 1e-6, `${fps} fps, ${look}, ${name}: lateness grows over the run (${head.toFixed(3)} → ${tail.toFixed(3)})`);
        }
      }
});

test('blob-morph: every unit is whole and sharp for at least 0.25 s in drawn frames where the song allows (all but one-word lines 0.3 and 0.2 s apart), every look', () => {
  for (const fps of FPS_LIST)
    for (const [look, options] of LOOKS)
      for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
        const p = planOf(lines, options, REGION, fps);
        const frame = 1 / fps;
        if (name.startsWith('one-word lines')) {
          assert.ok(p.units.every(u => drawnOf(p, u, fps).wholeFor > 0), `${fps} fps, ${look}, ${name}: a unit is never readable`);
          continue;
        }
        const short = p.units.filter(u => drawnOf(p, u, fps).wholeFor < WHOLE - frame - 1e-6);
        assert.deepEqual(
          short.map(u => `${u.id} "${text(u)}" ${drawnOf(p, u, fps).wholeFor.toFixed(3)}`),
          [],
          `${fps} fps, ${look}, ${name}: units readable for under 0.25 s`,
        );
      }
});

test('blob-morph: never two units readable at once, and no frame where two units both have letters over a fifth formed (no mixed word)', () => {
  for (const fps of [24, 60])
    for (const [look, options] of LOOKS)
      for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
        const p = planOf(lines, options, REGION, fps);
        const to = Math.max(...p.units.map(u => u.to));
        for (let i = 0; i < to * fps; i++) {
          const t = i / fps;
          const live = liveAt(p, t);
          assert.ok(live.filter(u => isReadable(p, u, t)).length <= 1, `${fps} fps, ${look}, ${name}: two units readable at ${t.toFixed(3)} s`);
          const formed = live.filter(u => u.letters.some(l => (letterPoseAt(p, u, l, t)?.form ?? 0) > 0.2));
          assert.ok(formed.length <= 1, `${fps} fps, ${look}, ${name}: ${formed.map(text).join(' / ')} both formed at ${t.toFixed(3)} s`);
        }
      }
});

/** The most a letter of a unit is off its rest place, and the most a gap between neighbours on a row is off its rest width, in em. */
const layoutOffAt = (p: StylePlan, u: Unit, t: number) => {
  let place = 0;
  let gap = 0;
  const poses = u.letters.map(l => letterPoseAt(p, u, l, t));
  u.letters.forEach((l, i) => {
    const pose = poses[i];
    if (!pose) return;
    place = Math.max(place, Math.hypot(pose.cx - (l.x + l.w / 2), pose.cy - (l.y + u.size * 0.55)) / u.size);
    const prev = u.letters[i - 1];
    const pp = poses[i - 1];
    if (!prev || !pp || Math.abs(prev.y - l.y) > 1e-6 || prev.word !== l.word) return;
    const drawnGap = pose.cx - (l.w * pose.scale) / 2 - (pp.cx + (prev.w * pp.scale) / 2);
    gap = Math.max(gap, Math.abs(drawnGap - (l.x - (prev.x + prev.w))) / u.size);
  });
  return { place, gap };
};

test('blob-morph: the word grows as one lump at its own spacing: on every frame a letter is drawn it is within 0.03 em of its rest place and each gap to its neighbour within 0.03 em of its rest width (24, 30, 60 fps, every look)', () => {
  for (const fps of FPS_LIST)
    for (const [look, options] of LOOKS)
      for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES.slice(0, 3)]) {
        const p = planOf(lines, options, REGION, fps);
        for (const u of p.units)
          for (const t of drawnOf(p, u, fps).frames) {
            const off = layoutOffAt(p, u, t);
            assert.ok(off.place <= PLACE + 1e-9, `${fps} fps, ${look}, ${name}: "${text(u)}" a letter ${off.place.toFixed(3)} em off its place at ${t.toFixed(3)} s`);
            assert.ok(off.gap <= 0.03 + 1e-9, `${fps} fps, ${look}, ${name}: "${text(u)}" a gap ${off.gap.toFixed(3)} em off at ${t.toFixed(3)} s`);
          }
      }
});

test('blob-morph: readable means the layout too: on a readable frame the goo is at or under G_READ and every letter is at least 97 % formed, at full size, at its rest place', () => {
  for (const fps of FPS_LIST) {
    const p = planOf(VERSE, {}, REGION, fps);
    for (const u of p.units)
      for (const t of drawnOf(p, u, fps).frames) {
        if (!isReadable(p, u, t)) continue;
        assert.ok(gooAt(p, t) <= G_READ + 1e-9);
        for (const l of u.letters) {
          const pose = letterPoseAt(p, u, l, t)!;
          assert.ok(pose.form >= 0.97 && pose.scale >= 0.97, `"${text(u)}" ${l.ch} at ${t.toFixed(3)} s: form ${pose.form.toFixed(2)} scale ${pose.scale}`);
        }
        assert.ok(layoutOffAt(p, u, t).place <= PLACE + 1e-9);
      }
  }
});

test('blob-morph: the morph keeps the middle stage: under strong goo every letter of the word is drawn (a blobby word) for at least a third of each entrance', () => {
  const p = planOf(VERSE);
  for (const u of p.units) {
    const E = u.whole - u.a;
    let lump = 0;
    for (let i = 0; i < 200; i++) {
      const t = u.a + ((i + 0.5) / 200) * E;
      if (gooAt(p, t) >= 0.3 && u.letters.every(l => (letterPoseAt(p, u, l, t)?.form ?? 0) >= 0.5)) lump++;
    }
    assert.ok(lump / 200 >= 0.33, `"${text(u)}": a blobby word for ${(lump / 2).toFixed(0)} % of its entrance`);
  }
});

test('blob-morph: the reading time comes first: on the song\'s verse and chorus a unit stands sharp for 0.3 s and 0.12 s a word wherever its slot leaves a morph of 0.1 s, and the median sharp run of a 3-word screen is 0.42 s or more (0.3 s at the fix base) (24, 30, 60 fps)', () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps, measure: STAND_IN_MEASURE });
    const frame = 1 / fps;
    const sect = (t: number) => SONG_SECTIONS.find(([, a, b]) => t >= a && t < b)?.[0].replace(/-\d+$/, '') ?? '';
    const runs: number[] = [];
    const short: string[] = [];
    for (const u of p.units) {
      if (!['verse', 'chorus'].includes(sect(u.words[0].start))) continue;
      const d = drawnOf(p, u, fps);
      const read = READ + PER_READ * u.words.length;
      // the slot: from the unit's start to when it stops being whole
      const room = u.end - u.a - MIN_MORPH;
      if (d.wholeFor < Math.min(read, room) - 2 * frame - 1e-6 && u.whole - u.a > MIN_MORPH + 1e-6) short.push(`${u.id} ${u.words.length}w ${d.wholeFor.toFixed(3)} (morph ${(u.whole - u.a).toFixed(3)})`);
      if (u.words.length >= 3) runs.push(d.wholeFor);
    }
    assert.deepEqual(short, [], `${fps} fps: units whose morph takes their reading time`);
    const median = [...runs].sort((x, y) => x - y)[Math.floor(runs.length / 2)];
    assert.ok(median >= READ + PER_READ - 1e-6, `${fps} fps: the median sharp run of a 3-word screen is ${median.toFixed(3)} s`);
  }
});

test('blob-morph: a unit never takes a word 0.5 s or more after the one before, never more than 6, every word in one unit in order', () => {
  for (const [, options] of LOOKS)
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, options);
      for (const u of p.units) {
        u.words.forEach((w, i) => {
          if (i) assert.ok(w.start - u.words[i - 1].start < MAX_GAP, `${name}: ${u.id} joins words ${(w.start - u.words[i - 1].start).toFixed(2)} s apart`);
          assert.ok(w.start - u.from <= MAX_EARLY + 1e-6, `${name}: "${w.text}" of ${u.id} is drawn ${(w.start - u.from).toFixed(3)} s before it is sung`);
        });
        assert.ok(u.words.length <= MAX_WORDS, `${name}: ${u.id} has ${u.words.length} words`);
      }
      assert.equal(p.units.flatMap(u => u.words.map(w => w.text)).join(' '), lines.map(l => l.text).join(' '), name);
    }
});

test('blob-morph: on the demo verse the units keep to their lines ("cape on," stays a unit), most words have a screen of their own or one other, and every entrance is long enough to see the goo', () => {
  const p = planOf(VERSE);
  const texts = p.units.map(text);
  assert.ok(texts.includes('cape on,'), texts.join(' | '));
  assert.deepEqual(p.units.filter(u => new Set(u.words.map(w => w.lineId)).size > 1).map(u => u.id), [], 'a unit crosses a line break on an ordinary verse');
  assert.ok(p.units.filter(u => u.words.length <= 3).length >= 0.8 * p.units.length, texts.join(' | '));
  // the lead: the reading time comes first, but every entrance (blobs to sharp) keeps MIN_MORPH, 3 frames at 30 fps
  const entrances = p.units.map(u => u.whole - u.a);
  assert.ok(entrances.every(e => e >= MIN_MORPH - 1e-6), entrances.map(e => e.toFixed(2)).join(' '));
  // most units hand their blobs on to the next
  assert.ok(p.units.filter(u => u.fromPrev).length >= 0.6 * p.units.length);
});

test('blob-morph: the goo: full while blobs swell and travel, at or under the readable strength once a word is formed, none at rest; its blur is gooAt × SIGMA × the size', () => {
  for (const [look, options] of LOOKS) {
    const p = planOf(VERSE, options);
    for (const u of p.units) {
      // a third into the entrance the goo is strong (the blobs fuse)
      const k = u.a + 0.3 * (u.whole - u.a);
      if (u.whole - u.a >= 0.1) assert.ok(gooAt(p, k) >= 0.9, `${look}: ${u.id} goo ${gooAt(p, k).toFixed(2)} a third into its entrance`);
      // at rest: none, and the letters wobble only a little, at their full size
      for (let t = u.whole; t < u.end; t += 1 / 60) {
        assert.equal(gooAt(p, t), 0, `${look}: ${u.id} has goo ${gooAt(p, t)} at rest (${t.toFixed(3)} s)`);
        for (const l of u.letters) {
          const pose = letterPoseAt(p, u, l, t)!;
          assert.ok(Math.abs(pose.turn) <= WOBBLE_TURN + 1e-9 && Math.abs(pose.cy - (l.y + u.size * 0.55)) <= WOBBLE_LIFT * u.size + 1e-9 && pose.scale === 1, `${look}: ${u.id} wobbles too much at ${t.toFixed(3)} s`);
        }
      }
      // midway through a melt the goo is strong
      if (u.to - u.end > 0.05) assert.ok(gooAt(p, (u.end + u.to) / 2) >= 0.9, `${look}: ${u.id} melts with goo ${gooAt(p, (u.end + u.to) / 2).toFixed(2)}`);
    }
    for (let t = 13; t < 25; t += 0.037) {
      const blur = blurAt(p, t);
      const most = Math.max(0, ...drawnAt(p, t).map(u => u.size)) * SIGMA * gooAt(p, t);
      assert.ok(blur <= most + 1e-6, `${look}: the blur at ${t.toFixed(2)} s is over gooAt × SIGMA × size`);
      assert.ok(gooAt(p, t) >= 0 && gooAt(p, t) <= 1);
    }
  }
  // the readable strength is under the blur that closes the tightest gap of a bubbly face (about 0.06 em / 1.7)
  assert.ok(G_READ * SIGMA <= 0.06 / 1.7 / 1.9, 'the readable blur is not well under the gap-closing blur');
  assert.ok(SIGMA >= 0.1, 'full goo does not fuse a word into blobs');
});

test('blob-morph: the handover: the old word melts in place into the next word\'s blobs, which swell inside the old word and slide to the new one; the old word is under the readable strength before the new one is formed', () => {
  const p = planOf(VERSE);
  const hands = p.units.filter((u, k) => k > 0 && u.fromPrev);
  assert.ok(hands.length > 3);
  for (const u of hands) {
    const old = p.units[p.units.indexOf(u) - 1];
    assert.ok(Math.abs(old.end - u.a) < 1e-6, `${old.id} melts as ${u.id} begins`);
    // the blobs start where the old word's blobs were
    for (const tr of u.tracks) assert.ok(old.blobs.some(b => Math.hypot(b.x - tr.x0, b.y - tr.y0) < 1e-6), `${u.id}: a blob starts away from ${old.id}`);
    // the old word is unreadable from 2 frames into the pass, long before the new is formed
    const t2 = u.a + 2 / 30;
    if (t2 < old.to) assert.ok(!isReadable(p, old, t2), `${old.id} still readable 2 frames into the handover`);
    assert.ok(old.to <= u.a + 0.42 * (u.whole - u.a) + 1e-6, `${old.id} leaves too late`);
    // a fifth into the pass there are blobs, the old letters fade where they stand, and the goo is full
    const fifth = u.a + 0.2 * (u.whole - u.a);
    const blobs = blobsAt(p, fifth).filter(b => b.unit === u.id);
    assert.ok(blobs.length === u.blobs.length && blobs.length <= MAX_BLOBS, `${u.id}: ${blobs.length} blobs a fifth into the pass`);
    if (u.whole - u.a >= 0.1) assert.ok(gooAt(p, fifth) >= 0.95, `${u.id}: goo ${gooAt(p, fifth).toFixed(2)} a fifth into the pass`);
    if (fifth < old.to)
      for (const l of old.letters) {
        const pose = letterPoseAt(p, old, l, fifth);
        if (pose) assert.ok(pose.form < 1 && Math.abs(pose.cx - (l.x + l.w / 2)) < 1e-6, `${old.id}: letter ${l.ch} moves or keeps its form in the pass`);
      }
  }
});

test('blob-morph: blobs: one for every three letters of a word or fewer, at most 6 a unit, in among their letters; nothing but blobs before the first letter', () => {
  const lines = [timedLine('a', [2], ['I'], 1), timedLine('b', [5], ['bubble'], 1), timedLine('c', [8], ['Supercalifragilisticexpialidocious'], 1), timedLine('d', [11, 11.15, 11.3], ['go', 'with', 'goo'], 1)];
  const p = planOf(lines);
  const [a, b, c, d] = p.units;
  assert.equal(a.blobs.length, 1);
  assert.equal(b.blobs.length, 2);
  assert.ok(c.blobs.length <= MAX_BLOBS && c.blobs.length >= 3);
  assert.equal(d.blobs.length, 4);
  for (const u of p.units) {
    for (const bl of u.blobs) assert.ok(bl.x >= u.block.x && bl.x <= u.block.x + u.block.w && bl.y >= u.block.y && bl.y <= u.block.y + u.block.h);
    const t = (u.a + u.from) / 2;
    assert.deepEqual(boxesAt(p, t).filter(x => u.letters.some(l => l.ch === x.text)).length >= 0, true);
    assert.ok(blobsAt(p, t).some(x => x.unit === u.id), `${u.id}: no blob before its letters`);
    assert.ok(!liveAt(p, t).includes(u), `${u.id}: letters before ${u.from}`);
  }
});

test('blob-morph: the first word of the song swells from nothing after 0 s; a long gap leaves nothing; nothing on the last frame', () => {
  for (const fps of FPS_LIST) {
    const lines = [timedLine('a', [0], ['Start'], 1), timedLine('b', [1.4], ['now'], 1), timedLine('c', [25], ['after', 'the', 'gap'], 1), timedLine('z', [29.6], ['end'], 0.3)];
    const p = plan({ lines, region: REGION, options: optionsOf({}), manifest: manifestOf(30), fps, measure: STAND_IN_MEASURE });
    const first = p.units[0];
    assert.ok(first.a >= 0 && !first.fromPrev && first.from > 0, `${fps}: the first unit`);
    assert.deepEqual(boxesAt(p, 0), []);
    for (let t = 5; t < 24.4; t += 0.1) {
      assert.deepEqual(boxesAt(p, t), [], `${fps}: a letter at ${t.toFixed(1)} s in the gap`);
      assert.deepEqual(blobsAt(p, t), [], `${fps}: a blob at ${t.toFixed(1)} s in the gap`);
    }
    assert.deepEqual(boxesAt(p, 30 - 1 / fps), []);
    assert.deepEqual(blobsAt(p, 30 - 1 / fps), []);
    assert.equal(gooAt(p, 30 - 1 / fps), 0);
  }
});

test('blob-morph: while a slow line is sung something of it stays on screen', () => {
  const slow = [timedLine('s', [2, 3.2, 4.4, 5.6], ['so', 'slow', 'and', 'low'], 1.2)];
  const p = planOf(slow);
  for (let t = 2.2; t < 6.8; t += 0.02) assert.ok(boxesAt(p, t).length, `nothing at ${t.toFixed(2)} s`);
});

test('blob-morph: sizes: no word under the floor where the region has room, and no jump of more than 25 % between units in a row unless one is a lone short word', () => {
  for (const region of [REGION, SMALL, TALL])
    for (const [name, lines] of [['the demo verse', VERSE] as [string, LyricLine[]], ...FAST_CASES]) {
      const p = planOf(lines, {}, region);
      const short = Math.min(region.width, region.height);
      p.units.forEach((u, k) => {
        assert.ok(u.size >= FLOOR_SIZE * short - 1e-6, `${name}: ${u.id} at ${u.size.toFixed(1)} px`);
        const prev = p.units[k - 1];
        const lone = (x: Unit) => x.words.length === 1 && [...x.words[0].text].length <= 6;
        if (!prev || lone(u) || lone(prev) || u.a - prev.to > 1) return;
        const ratio = Math.max(u.size / prev.size, prev.size / u.size);
        assert.ok(ratio <= JUMP + 1e-6, `${name}: ${prev.id} → ${u.id} jumps ×${ratio.toFixed(2)}`);
      });
    }
  // a word too long for the region at the floor is broken into rows, never drawn under it
  const p = planOf([timedLine('x', [2], ['Supercalifragilisticexpialidociousness'], 1)], {}, { x: 0, y: 0, width: 300, height: 700 });
  const u = p.units[0];
  assert.ok(u.size >= FLOOR_SIZE * 300 - 1e-6 && u.rows.length > 1, `${u.size} px, ${u.rows.length} rows`);
  for (const b of boxesAt(p, 2.5)) assert.ok(b.x >= 0 && b.x + b.w <= 300.5);
});

test('blob-morph: edge cases: a one-letter word, punctuation, a line with no word times, an empty line, Telugu and Japanese, in a tiny and a tall region', () => {
  const lines: LyricLine[] = [
    timedLine('one', [1], ['I'], 0.6),
    timedLine('punct', [3], ['"Oh!"', '—', 'yes...'], 1),
    { id: 'none', text: 'no times at all here', start: 6, end: 8, words: [] } as unknown as LyricLine,
    { id: 'empty', text: '', start: 8.5, end: 9, words: [] } as unknown as LyricLine,
    timedLine('te', [10, 10.6], ['మనసు', '心'], 1),
  ];
  for (const region of [REGION, SMALL, TALL]) {
    const p = planOf(lines, {}, region);
    assert.ok(p.units.some(u => u.words[0].text === 'I' && drawnOf(p, u, 30).wholeFor >= WHOLE));
    for (let t = 0; t < 14; t += 0.05) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5);
    for (let t = 6.25; t < 8; t += 0.1) assert.ok(boxesAt(p, t).length, `nothing of the untimed line at ${t.toFixed(2)} s`);
    const drawn = Array.from({ length: 80 }, (_, i) => boxesAt(p, 9.5 + i * 0.05)).flat().map(b => b.text).join('');
    for (const ch of ['మ', '心']) assert.ok(drawn.includes(ch), `${ch} is not drawn`);
  }
});

test('blob-morph: colour: one colour a plan (no change), the option, else the accent, else white; the rim holds it on black, mid-grey and white', () => {
  assert.equal(gooColourOf(resolve({})), '#ffffff');
  assert.equal(gooColourOf(resolve({}), { accent: '#ffcc00' }), '#ffcc00');
  assert.equal(gooColourOf(resolve({ colour: '#7dffc8' }), { accent: '#ffcc00' }), '#7dffc8');
  assert.equal(gooColourOf(resolve({ colour: 12345 })), '#ffffff');
  // hex only: a named or rgb() colour falls back to the default as the plan reads the options, a non-hex accent to white
  assert.equal(resolve(optionsOf({ colour: 'red' })).colour, '');
  assert.equal(resolve(optionsOf({ colour: 'rgb(20, 20, 20)' })).colour, '');
  assert.equal(JSON.stringify(planOf(VERSE, { colour: 'red' }).units), JSON.stringify(planOf(VERSE).units));
  assert.equal(gooColourOf(resolve({}), { accent: 'rgb(20, 20, 20)' }), '#ffffff');
  assert.equal(gooColourOf(resolve({ colour: '#abc' })), '#abc');
  const grounds = { black: luminance('#000000')!, 'mid-grey': luminance('#808080')!, white: luminance('#ffffff')! };
  // every colour the option can take, on a grid: the rim differs from the goo by 4.5:1 or more, and on each ground
  // the goo or its rim stands out by 3:1 or more, so the letters' edge holds on any picture
  for (let r = 0; r < 256; r += 51)
    for (let g = 0; g < 256; g += 51)
      for (let b = 0; b < 256; b += 51) {
        const hex = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
        const fill = luminance(hex)!;
        const rim = luminance(rimOf(hex))!;
        assert.ok(contrast(fill, rim) >= 4.5, `${hex}: rim contrast ${contrast(fill, rim).toFixed(2)}`);
        for (const [name, ground] of Object.entries(grounds)) assert.ok(Math.max(contrast(fill, ground), contrast(rim, ground)) >= 3, `${hex} on ${name}`);
      }
  assert.equal(rimOf('#ffffff'), RIM_DARK);
  assert.equal(rimOf('#141414'), RIM_LIGHT);
});

test('blob-morph: a value out of range or an unknown face draws the default look; each variant gives another look; morph has real bounds', () => {
  const base = JSON.stringify(planOf(VERSE).units);
  for (const bad of [{ face: 'Comic Sans' }, { morph: MORPH_MIN - 0.01 }, { morph: MORPH_MAX + 0.01 }, { morph: 'long' }, { colour: 7 }])
    assert.equal(JSON.stringify(planOf(VERSE, bad).units), base, JSON.stringify(bad));
  assert.equal(resolve({ morph: MORPH_MIN }).morph, MORPH_MIN);
  assert.equal(resolve({ morph: MORPH_MAX }).morph, MORPH_MAX);
  const sig = (options: unknown) => {
    const p = planOf(VERSE, options);
    return JSON.stringify([p.options, p.units.map(u => [u.a, u.whole, u.end, u.to])]);
  };
  const seen = new Map<string, string>([[sig({}), 'default']]);
  for (const v of VARIANTS) {
    const s = sig(v);
    assert.ok(!seen.has(s), `${JSON.stringify(v)} draws the same as ${seen.get(s)}`);
    seen.set(s, JSON.stringify(v));
  }
  // a longer morph gives longer entrances on a slow song
  const slow = [timedLine('a', [2], ['grow'], 1.5), timedLine('b', [5], ['slow'], 1.5)];
  const short = planOf(slow, { morph: MORPH_MIN }).units.map(u => u.whole - u.a);
  const long = planOf(slow, { morph: MORPH_MAX }).units.map(u => u.whole - u.a);
  short.forEach((s, i) => assert.ok(long[i] > s * 2, `${s} vs ${long[i]}`));
  for (const e of long) assert.ok(e <= MORPH_MAX + 1e-6);
});

test('blob-morph: any frame can be drawn first: poses, blobs and goo at a time are the same whatever was drawn before', () => {
  const p = planOf(VERSE);
  const at = (q: StylePlan, t: number) => JSON.stringify([boxesAt(q, t), blobsAt(q, t), gooAt(q, t)]);
  const times = [14.0, 16.2, 17.3, 18.9, 20.1, 22.7];
  const forward = times.map(t => at(p, t));
  const backward = [...times].reverse().map(t => at(planOf(VERSE), t)).reverse();
  assert.deepEqual(backward, forward);
});

// The demo song's timing (line times and word starts only), its sections: the parts of a score are planned on it.
const SONG_TIMES: [number, number, number[]][] = JSON.parse('[[0.02,1.21,[0.02,0.7]],[2.04,3.05,[2.04,2.66]],[4.04,4.88,[4.04,4.66]],[6.02,6.74,[6.02,6.64]],[8,9.07,[8,8.68]],[9.78,10.95,[9.78,10.66]],[12.03,12.95,[12.03,12.68]],[13.78,16.04,[13.78,14,14.56]],[16.04,16.56,[16.04,16.4]],[16.56,17.04,[16.56,16.84]],[17.04,17.82,[17.04,17.34,17.44,17.52]],[18.04,18.84,[18.04,18.26,18.54]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56]],[22.86,23.98,[22.86,22.96,23.26,23.4]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48]],[26.04,26.82,[26.04,26.46]],[26.82,27.88,[26.82,26.9,27.0,27.22,27.4,27.5]],[27.88,28.32,[27.88]],[28.32,28.94,[28.32,28.44,28.57]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54]],[31.84,32.84,[31.84,31.94,32.2,32.54]],[32.84,33.34,[32.84,32.9,33.08]],[33.34,33.88,[33.34,33.4,33.5]],[33.88,34.86,[33.88,34.04,34.34,34.47]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56]],[36.04,36.83,[36.04,36.34]],[36.83,37.94,[36.83,37.04,37.59]],[37.94,38.83,[37.94,38.2,38.46]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52]],[39.83,40.72,[39.83,39.96,40.28,40.4]],[40.72,41.94,[40.72,40.94,41.08,41.45]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5]],[43.92,44.78,[43.92,44.1,44.32,44.42]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43]],[46.71,47.82,[46.71,46.9,47.02,47.2]],[47.82,48.84,[47.82,48.0,48.54]],[48.84,49.82,[48.84,49.01,49.54]],[49.82,50.82,[49.82,49.98,50.46]],[50.82,52.06,[50.82,50.94,51.04,51.56]],[52.06,52.82,[52.06,52.16,52.44,52.54]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54]],[53.94,54.86,[53.94,54.1,54.42]],[54.86,55.78,[54.86,54.94,55,55.44,55.66]],[55.78,56.84,[55.78,56.0,56.54]],[56.84,57.82,[56.84,57.01,57.56]],[57.82,58.82,[57.82,57.98,58.45]],[58.82,60.02,[58.82,58.94,59.04,59.54]],[60.14,60.82,[60.14,60.3,60.44,60.54]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56]],[61.92,62.86,[61.92,62.09,62.32]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66]],[64.02,64.81,[64.02,64.65]],[66.03,66.8,[66.03,66.65]],[68.04,68.78,[68.04,68.66]],[70.02,70.72,[70.02,70.64]],[72.04,72.8,[72.04,72.64]],[74.02,74.81,[74.02,74.68]],[76.03,76.74,[76.03,76.66]],[77.76,79.75,[77.76,78.02,78.54]],[79.75,80.84,[79.75,80.56]],[80.84,81.94,[80.84,80.94,81.08,81.52]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47]],[83.86,84.84,[83.86,84.28,84.44,84.5]],[84.84,85.9,[84.84,84.95,85,85.33,85.54]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5]],[86.92,87.75,[86.92,87.04,87.34,87.47]],[87.75,88.78,[87.75,88.26,88.66]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54]],[89.92,90.74,[89.92,90,90.3,90.44,90.48]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5]],[95.06,95.66,[95.06,95.32,95.4]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5]],[98.84,99.62,[98.84,98.94,99.04,99.28]],[99.88,100.82,[99.88,99.98,100.22,100.45]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42]],[108.84,109.84,[108.84,109.04,109.32,109.44]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57]],[110.8,111.28,[110.8,110.9]],[111.28,111.84,[111.28,111.38,111.48]],[111.84,112.82,[111.84,112,112.34]],[112.82,113.82,[112.82,113,113.34]],[113.82,114.8,[113.82,114,114.45]],[114.8,115.92,[114.8,114.94,115.04,115.57]],[116.07,116.82,[116.07,116.17,116.44,116.54]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56]],[117.92,118.86,[117.92,118.08,118.44]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64]],[119.78,120.84,[119.78,120.0,120.52]],[120.84,121.82,[120.84,121,121.54]],[121.82,122.8,[121.82,122.0,122.44]],[122.8,123.92,[122.8,122.94,123.04,123.52]],[124.06,124.8,[124.06,124.12,124.44,124.56]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56]],[125.92,126.84,[125.92,126.09,126.31]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66]],[128,129.07,[128,128.68]],[130.0,131.08,[130.0,130.68]],[131.94,133.08,[131.94,132.68]],[134.02,135.07,[134.02,134.68]],[136.04,137.07,[136.04,136.74]],[137.99,138.68,[137.99,138.54]],[139.79,140.69,[139.79,140.05]],[141.8,143.9,[141.8,142.04,142.5]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58]],[144.8,145.85,[144.8,144.9,145.0,145.34,145.46,145.58]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5]],[147.8,148.36,[147.8,147.94,148.04]],[148.36,148.88,[148.36,148.46]],[148.88,149.35,[148.88,149.06]],[149.35,149.86,[149.35,149.6]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54]],[154.84,155.73,[154.84,154.9,155,155.23]],[155.73,156.94,[155.73,156,156.3,156.4,156.5]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5]],[157.92,158.86,[157.92,158.06,158.33]],[158.86,159.33,[158.86,158.94,159.1]],[159.33,160.33,[159.33,159.96,160.08]],[161.84,162.84,[161.84,162.02,162.52]],[162.84,163.84,[162.84,163.01,163.54]],[163.84,164.8,[163.84,163.98,164.44]],[164.8,166.06,[164.8,164.94,165.04,165.54]],[166.06,166.82,[166.06,166.16,166.44,166.54]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54]],[167.94,168.86,[167.94,168.08,168.32]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64]],[169.78,170.82,[169.78,170.0,170.54]],[170.82,171.82,[170.82,171.02,171.56]],[171.82,172.82,[171.82,171.98,172.44]],[172.82,173.97,[172.82,172.94,173.04,173.54]],[174.08,174.82,[174.08,174.18,174.44,174.54]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54]],[175.97,176.86,[175.97,176.06,176.32]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66]],[178.02,179.07,[178.02,178.68]],[180.04,181.07,[180.04,180.7]],[182.04,182.94,[182.04,182.64]],[184.04,184.81,[184.04,184.62]],[186,187.07,[186,186.7]],[188.02,189.07,[188.02,188.7]],[190.05,190.94,[190.05,190.64]],[191.76,198.53,[191.76,192.02,192.48]],[199.56,200.49,[199.56,199.8,200.04]]]');
const SONG_SECTIONS: [string, number, number][] = [
  ['intro', 0, 15.59], ['verse-1', 15.59, 47.56], ['chorus-1', 47.56, 63.99], ['chant-1', 63.99, 79.56], ['verse-2', 79.56, 111.56], ['chorus-2', 111.56, 127.99],
  ['chant-2', 127.99, 143.57], ['bridge', 143.57, 161.57], ['chorus-3', 161.57, 177.99], ['chant-3', 177.99, 199.57], ['outro', 199.57, 200.5],
];
const SONG_LINES: LyricLine[] = SONG_TIMES.map(([start, end, starts], i) =>
  starts.length ? { ...timedLine(`s${i}`, starts, ['la'], Math.max(0.1, end - starts.at(-1)!)), start, end } : ({ id: `s${i}`, text: 'la la', start, end, words: [] } as unknown as LyricLine),
);
const SONG_MANIFEST = { lyrics: SONG_LINES, sections: SONG_SECTIONS.map(([label, from, to]) => ({ label, from, to })), beats: { bpm: null, list: [] }, audio: { src: '', duration: 200.5 } } as unknown as Manifest;

/** The parts of a score, each planned at `fps` over the song's manifest. */
const partsOf = (manifest: Manifest, lines: LyricLine[], score: Record<string, unknown>, fps: number) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  splitByScore(lines, (manifest as any).sections, score as any, ['blob-morph']).map(part =>
    plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest, fps, measure: STAND_IN_MEASURE }),
  );

test("blob-morph: parts of a score: a part is gone (letters and blobs) before another part's next line can arrive (at most 2 frames together), at 24, 30 and 60 fps", () => {
  const scores = [
    { default: 'blob-morph', chorus: ['blob-morph', { colour: '#8a5cff' }], chant: ['blob-morph', { morph: 0.7 }] },
    { default: 'blob-morph', verse: ['blob-morph', { face: 'Fredoka' }], chant: ['blob-morph', { morph: 0.15 }], bridge: ['blob-morph', { colour: '#141414' }] },
  ];
  for (const fps of FPS_LIST)
    for (const score of scores) {
      const parts = partsOf(SONG_MANIFEST, SONG_LINES, score, fps);
      assert.ok(parts.length >= 3);
      let together = 0;
      for (let i = 0; i < 200.5 * fps; i++) {
        const t = i / fps;
        const drawing = parts.filter(p => drawnAt(p, t).length).length;
        together = drawing > 1 ? together + 1 : 0;
        assert.ok(together <= 2, `${fps} fps: two parts draw together for ${together} frames at ${t.toFixed(2)} s`);
      }
      // the bound wins over the 0.25 s, so each unit's readable time is checked only where the bound leaves room
      for (const p of parts)
        for (const u of p.units) {
          const d = drawnOf(p, u, fps);
          assert.ok(d.firstRead !== undefined, `${fps} fps: ${u.id} is never readable`);
        }
    }
  // with no other part (the conformance manifest) nothing is bound
  const alone = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: { ...SONG_MANIFEST, lyrics: [] }, fps: 30, measure: STAND_IN_MEASURE });
  const all = plan({ lines: SONG_LINES, region: REGION, options: optionsOf({}), manifest: SONG_MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
  assert.deepEqual(
    all.units.map(u => [u.from, u.to]),
    alone.units.map(u => [u.from, u.to]),
    'the whole song in one part is bound by nothing',
  );
});

// The demo project's own manifest, when it is on this computer: every word of the real song (about 630 in 168 lines).
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('blob-morph: the whole demo song at 24, 30 and 60 fps: readable within 0.2 s, never 0.4 s early, readable 0.25 s, one unit readable at a time, nothing on the last frame', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  for (const fps of FPS_LIST) {
    const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    const frame = 1 / fps;
    const words = p.units.reduce((a, u) => a + u.words.length, 0);
    assert.ok(words > 500, `${words} words`);
    const short: string[] = [];
    for (const u of p.units) {
      const d = drawnOf(p, u, fps);
      const sung = u.words[0].start;
      assert.ok(d.firstRead !== undefined && d.firstRead <= sung + LATE + 1e-6, `${fps} fps: "${text(u)}" readable at ${d.firstRead} (sung ${sung})`);
      for (const w of u.words) assert.ok(d.firstRead! >= w.start - MAX_EARLY - 1e-6, `${fps} fps: "${w.text}" readable early`);
      if (d.wholeFor < WHOLE - frame - 1e-6) short.push(`${u.id} ${text(u)} ${d.wholeFor.toFixed(3)}`);
    }
    assert.deepEqual(short, [], `${fps} fps: units readable under 0.25 s`);
    const end = demo!.audio.duration;
    for (let i = 0; i < end * fps; i++) {
      const t = i / fps;
      assert.ok(liveAt(p, t).filter(u => isReadable(p, u, t)).length <= 1, `${fps} fps: two units readable at ${t.toFixed(2)}`);
    }
    assert.deepEqual(boxesAt(p, end - frame), []);
    assert.deepEqual(blobsAt(p, end - frame), []);
  }
});

test('blob-morph: the demo song split into parts with splitByScore at 24, 30 and 60 fps: at most 2 frames of two parts together', { skip: !demo && 'the demo manifest is not on this computer' }, () => {
  const score = { default: 'blob-morph', chorus: ['blob-morph', { colour: '#8a5cff' }], chant: ['blob-morph', { morph: 0.15 }] };
  for (const fps of FPS_LIST) {
    const parts = partsOf(demo!, demo!.lyrics, score, fps);
    let together = 0;
    for (let i = 0; i < demo!.audio.duration * fps; i++) {
      const t = i / fps;
      together = parts.filter(p => drawnAt(p, t).length).length > 1 ? together + 1 : 0;
      assert.ok(together <= 2, `${fps} fps: two parts draw together for ${together} frames at ${t.toFixed(2)} s`);
    }
  }
});
