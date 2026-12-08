// offset-echo's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { contrast, distance, MIN_CONTRAST, MIN_KEY_CONTRAST, MIN_KEY_DISTANCE, paletteOf } from '../../src/typokinetics/offset-echo/colours.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/offset-echo/options.ts';
import {
  boxesAt,
  CHANGES,
  copyBoxesAt,
  CUT_FOLD,
  FAN_MIN,
  FILL_H,
  FLOOR,
  KEY_ARRIVALS,
  MARGIN,
  plan,
  poseAt,
  spreadAt,
  trusted,
  VECTORS,
  WHOLE,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/offset-echo/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default is 81195432a208 (chunky slab capitals over a stacked rainbow shadow); 151f5873baf5 is
// the zigzag look with a long faint trail; 56bd6929b4e0 the script look, three of the word stacked and fading. Then the
// options' other far ends: the widest fan up and to the left, and one copy with no key colour and the quickest fan.
const MEMBERS = [
  { variant: 'zigzag', copies: 8, step: 0.05, colours: 'trail', direction: 'down-left' },
  { variant: 'script', caps: false, copies: 2, step: 0.5, colours: 'trail', direction: 'down' },
];
const VARIANTS = [...MEMBERS, { direction: 'up-left', copies: 10, step: 0.08 }, { copies: 1, key: 'none', fan: { time: 0.05 }, direction: 'right' }];
conform('offset-echo', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const F = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const name = (g: unknown) => JSON.stringify(g);
const manifestOf = (duration = 120, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, fps = FPS) => Array.from({ length: Math.max(0, Math.round((to - from) * fps)) }, (_, i) => from + i / fps);

const drawnUnits = (p: StylePlan, t: number) => [...new Set(poseAt(p, t).map(d => d.unit))];
/** A unit is whole at t: every letter drawn, at full strength, at rest (no scale, turn or move). */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const mine = poseAt(p, t).filter(d => d.unit === u.id);
  return (
    mine.length === u.letters.length &&
    mine.every(d => d.opacity >= 0.9 && Math.abs(d.scale - 1) < 1e-6 && d.turn === 0 && Math.abs(d.x - u.letters[d.letter].x) < 1e-6 && Math.abs(d.y - u.letters[d.letter].y) < 1e-6)
  );
};
/** When a unit is first drawn, first whole, and for how long it stands whole (frame by frame). */
const measured = (p: StylePlan, u: Unit, fps = FPS) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let count = 0;
  for (const t of frames(Math.max(0, u.start - 0.3), u.gone + 0.2, fps)) {
    if (first === undefined && drawnUnits(p, t).includes(u.id)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      count++;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor: count / fps };
};

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, `<b>${texts[0]}</b> ${texts.slice(1).join(' ')}`));
    t = times[words - 1] + gap;
  }
  return out;
};
/** Verse 1 of the demo song (16-48 s): each line's start, end, word times and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[]][] = [[16.04,16.56,[16.04,16.4],[0]],[16.56,17.04,[16.56,16.84],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0]],[18.04,18.84,[18.04,18.26,18.54],[0,2]],[18.84,19.83,[18.84,18.92,19.04,19.34,19.42,19.56],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2]],[26.04,26.82,[26.04,26.46],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2]],[27.88,28.32,[27.88],[0]],[28.32,28.94,[28.32,28.44,28.57],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[2]],[33.34,33.88,[33.34,33.4,33.5],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5]],[36.04,36.83,[36.04,36.34],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[1]],[37.94,38.83,[37.94,38.2,38.46],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4]],[42.78,43.79,[42.78,42.92,43.02,43.28,43.4,43.5],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow'][(i + k) % 8]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });
/** The demo's chant: two-word lines, the second word 0.6 s after the first, a line every 2 s. */
const chant = () => Array.from({ length: 6 }, (_, i) => line(`c${i}`, `${['draw', 'hold', 'aim', 'loose'][i % 4]} it!`, 64 + 2 * i, 64.8 + 2 * i, [64 + 2 * i, 64.62 + 2 * i], `<b>${['draw', 'hold', 'aim', 'loose'][i % 4]}</b> it!`));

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
const ALL_SONGS: Record<string, LyricLine[]> = { ...SONGS, 'the demo verse': verse(), 'the demo chant': chant() };

for (const given of LOOKS)
  test(`offset-echo ${name(given)}: on every fast case, every unit is drawn within 0.2 s of its first word, every word readable by 0.2 s after it is sung, whole 0.25 s on the drawn frames, one unit at a time, lateness never growing`, () => {
    for (const fps of [24, 30, 60])
      for (const [song, lines] of Object.entries(ALL_SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
        for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${song}: the word sung at ${w.start} is never drawn`);
        const late: number[] = [];
        for (const u of p.units) {
          const m = measured(p, u, fps);
          const lateness = m.first - u.words[0].sung;
          late.push(lateness);
          const label = `${fps} fps ${song}: "${u.words.map(w => w.text).join(' ')}"`;
          assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `${label} first drawn ${lateness.toFixed(3)} s from its first word`);
          // every word of it readable (the unit whole) by 0.2 s after the word is sung
          for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `${label}: "${w.text}" readable only at ${m.wholeFrom.toFixed(2)} s`);
          assert.ok(m.wholeFor >= WHOLE - 1e-6, `${label} whole for ${m.wholeFor.toFixed(3)} s`);
          for (const w of u.words) assert.ok(u.start >= w.sung - 0.4 - 1e-6, `${label}: "${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
        }
        assert.ok(late[late.length - 1] <= late[Math.min(2, late.length - 1)] + 1e-6, `${song}: lateness grows along the run`);
        for (const t of frames(0, lines[lines.length - 1].end + 3, fps)) assert.ok(drawnUnits(p, t).length <= 1, `${song}: two units drawn at ${t.toFixed(2)} s`);
      }
  });

/**
 * The screen's spread of the copies on each drawn frame, in time order: the spread of what is drawn (one unit at a
 * time), 0 on a frame with nothing drawn.
 */
const screenSpreads = (p: StylePlan, from: number, to: number, fps = FPS) =>
  frames(from, to, fps).map(t => ({ t, s: poseAt(p, t)[0]?.spread ?? 0 }));
/**
 * The moments the copies leave a word: each rise of the screen's spread from a low, whether or not the copies rested
 * there. A rise starts on the first frame the spread goes up by more than a small step (the sway moves it by well
 * under 0.01 a frame) after a frame where it did not; a fold before a cut, the same drop made gradual, is not counted.
 */
const rises = (spreads: { t: number; s: number }[]) => {
  const out: number[] = [];
  let up = false;
  for (let k = 1; k < spreads.length; k++) {
    const now = spreads[k].s - spreads[k - 1].s > 0.015;
    if (now && !up) out.push(spreads[k].t);
    up = now;
  }
  return out;
};
const fanChanges = (p: StylePlan, from: number, to: number, fps = FPS) => rises(screenSpreads(p, from, to, fps));
const perSecond = (times: number[]) => Math.max(0, ...times.map(a => times.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));

test('offset-echo: the copies leave a word (a rise of the screen\'s spread from a low, rested or not) at most 3 times in any second, counted on the drawn frames in time order, on every fast case and look, at 24, 30 and 60 fps', () => {
  // a need test: a pulse train, the copies fanning out 4.5 times a second with no frame at rest, counts more than 3
  for (const fps of [24, 30, 60]) {
    const train = frames(0, 3, fps).map(t => ({ t, s: 0.5 - 0.5 * Math.cos(2 * Math.PI * 4.5 * t) }));
    assert.ok(perSecond(rises(train)) > CHANGES, `${fps} fps: the count misses a pulse train (${perSecond(rises(train))} in a second)`);
  }
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(ALL_SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const ch = fanChanges(p, 0, lines[lines.length - 1].end + 3, fps);
        assert.ok(perSecond(ch) <= CHANGES, `${fps} fps ${name(given)} ${song}: the copies leave a word ${perSecond(ch)} times in one second`);
      }
});

test('offset-echo: the count holds the arrivals too: a unit that cannot fan out arrives with its copies as the screen had them, so no cut moves the copies uncounted', () => {
  // a need test: a plan whose units all arrive already fanned breaks the count on the drawn frames
  const lines = SONGS['one-word lines 0.3 s apart'];
  const p = planOf(lines);
  const fanned = { ...p, units: p.units.map(u => ({ ...u, arrive: 1, fanAt: Infinity, fans: false, fold: 0 })) };
  const gappy = { ...fanned, units: fanned.units.map(u => ({ ...u, gone: Math.min(u.gone, u.start + 0.2) })) };
  assert.ok(perSecond(fanChanges(gappy, 0, 8)) > CHANGES, 'the count misses copies arriving fanned');
  // on every fast case, every unit that does not fan out from nothing arrives as the screen before it was
  for (const given of LOOKS)
    for (const [song, ls] of Object.entries(ALL_SONGS)) {
      const q = planOf(ls, given);
      q.units.forEach((u, k) => {
        if (u.fanAt === u.start && u.arrive === 0) return;
        const prev = q.units[k - 1];
        const before = prev && prev.gone >= u.start - 1e-6 ? spreadAt(q, prev, prev.gone - 1e-6) : 0;
        assert.ok(Math.abs(spreadAt(q, u, u.start) - before) < 0.015, `${name(given)} ${song}: "${u.words[0].text}" arrives at ${spreadAt(q, u, u.start).toFixed(2)} after ${before.toFixed(2)}`);
      });
    }
});

test('offset-echo: before a cut the copies fold back in the last frames where the song leaves room, the letters whole through it; the fold never takes a word under its 0.25 s whole', () => {
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(ALL_SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        for (const u of p.units.filter(x => x.handover && x.fold > 0)) {
          const label = `${fps} fps ${name(given)} ${song}: "${u.words[0].text}"`;
          assert.ok(Math.abs(u.foldAt + u.fold - u.gone) < 1e-6 && u.fold >= Math.min(CUT_FOLD, 3 / fps) - 1e-6, `${label}: the fold does not end at the cut`);
          // the letters stand whole from their pop to the cut, through the fold
          let whole = 0;
          for (const t of frames(Math.ceil(u.start * fps - 1e-6) / fps, u.gone + 0.2, fps)) if (isWhole(p, u, t)) whole++;
          assert.ok(whole / fps >= WHOLE - 1e-6, `${label}: whole only ${(whole / fps).toFixed(3)} s`);
          for (const t of frames(Math.ceil(u.foldAt * fps - 1e-6) / fps, u.gone - 1e-6, fps)) assert.ok(isWhole(p, u, t), `${label}: a letter moves during the fold at ${t.toFixed(3)}`);
          assert.ok(spreadAt(p, u, u.gone - 1e-6) < 0.05, `${label}: the copies are not back at the cut`);
        }
      }
  // a need test: the frame count catches a unit whose letters settle too late to stand whole 0.25 s before the cut
  {
    const p = planOf(verse());
    const u = p.units.find(x => x.handover && x.fold > 0)!;
    const late = { ...u, pop: u.gone - u.start - 0.15, whole: u.gone - 0.15 };
    const q = { ...p, units: p.units.map(x => (x.id === u.id ? late : x)) };
    let whole = 0;
    for (const t of frames(Math.ceil(u.start * FPS - 1e-6) / FPS, u.gone + 0.2)) if (isWhole(q, late, t)) whole++;
    assert.ok(whole / FPS < WHOLE, 'the count misses a short whole');
  }
  // on the demo verse most cuts fold
  const v = planOf(verse());
  const cuts = v.units.filter(u => u.handover);
  assert.ok(cuts.filter(u => u.fold > 0).length >= 0.6 * cuts.length, `only ${cuts.filter(u => u.fold > 0).length} of ${cuts.length} cuts fold`);
});

test('offset-echo: the fan-out shows at the song\'s pace: on the chant every word fans out over several frames; on the demo verse most units fan out', () => {
  for (const given of LOOKS) {
    const c = planOf(chant(), given);
    for (const u of c.units) {
      assert.ok(u.fans, `${name(given)}: "${u.words[0].text}" on the chant does not fan out`);
      const rising = frames(u.start, u.start + 0.4).map(t => poseAt(c, t).find(d => d.unit === u.id)?.spread ?? 0);
      const steps = rising.filter((s, k) => k > 0 && s > rising[k - 1] + 0.015).length;
      if ((given as { fan?: { time?: number } }).fan?.time === undefined) assert.ok(steps >= 5, `${name(given)}: the fan rises over only ${steps} frames`);
    }
    const v = planOf(verse(), given);
    const fans = v.units.filter(u => u.fans).length;
    assert.ok(fans >= 0.6 * v.units.length, `${name(given)}: only ${fans} of ${v.units.length} units fan out on the verse`);
  }
});

test('offset-echo: before a gap the copies fold back first, then the letters scatter, last letter first, and nothing is left', () => {
  for (const given of LOOKS) {
    const p = planOf([line('a', 'thunder', 2, 2.6, [2])], given);
    const u = p.units[0];
    assert.ok(!u.handover && u.fold > 0, `${name(given)}: no fold`);
    // the spread falls to nothing over the fold while the letters stay put
    assert.ok(spreadAt(p, u, u.exit - F) > 0.6);
    assert.ok(spreadAt(p, u, u.exit + u.fold) < 1e-6);
    for (const t of frames(u.exit, u.exit + u.fold)) assert.ok(isWhole(p, u, t) || poseAt(p, t).every(d => d.scale === 1), `letters move during the fold at ${t.toFixed(2)}`);
    // then the last letter leaves first
    const mid = u.exit + u.fold + 0.45 * (u.gone - u.exit - u.fold);
    const ds = poseAt(p, mid);
    const moved = (k: number) => {
      const d = ds.find(x => x.letter === k);
      return d ? Math.hypot(d.x - u.letters[k].x, d.y - u.letters[k].y) + (1 - d.scale) * 100 : Infinity;
    };
    assert.ok(moved(u.letters.length - 1) > moved(0), `${name(given)}: the first letter leaves before the last`);
    assert.deepEqual(boxesAt(p, u.gone + F), []);
  }
});

test('offset-echo: the copies stay inside the region in every look, in the full frame, the right half, a narrow and a small region', () => {
  const regions: Region[] = [{ x: 0, y: 0, width: 1920, height: 1080 }, REGION, { x: 1600, y: 0, width: 240, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }, { x: 100, y: 900, width: 1700, height: 150 }];
  const lines = [...verse().slice(0, 8), line('long', 'internationalisation', 26, 27.5, [26]), line('te', 'మనసు 心 love', 28, 30, [28, 28.7, 29.4])];
  for (const given of LOOKS)
    for (const r of regions) {
      const p = planOf(lines, given, r);
      for (const t of frames(15.5, 32).filter((_, k) => k % 2 === 0))
        for (const b of [...copyBoxesAt(p, t), ...boxesAt(p, t)])
          assert.ok(b.x >= r.x - 0.5 && b.y >= r.y - 0.5 && b.x + b.w <= r.x + r.width + 0.5 && b.y + b.h <= r.y + r.height + 0.5, `${name(given)} ${JSON.stringify(r)}: a box at ${t.toFixed(2)} s is outside: ${JSON.stringify(b)}`);
    }
});

/** Whether a unit's words, fan and room round them fill the box one way (so its fan could be no longer at its size). */
const fillsBox = (u: Unit, r: Region, given: unknown) => {
  const [ax, ay] = VECTORS[trusted(optionsOf(given)).direction].map(Math.abs);
  const edge = Math.max(2, Math.min(r.width, r.height) * 0.04);
  return u.block.w + ax * u.fan + 0.2 * u.size >= r.width - 2 * edge - 1 || u.block.h + ay * u.fan + 0.2 * u.size >= r.height - 2 * edge - 1;
};

test('offset-echo: in a tight region the fan gets shorter first, never below its least length, and only then the words', () => {
  const small: Region = { x: 0, y: 0, width: 300, height: 200 };
  const word = [line('a', 'thunder', 1, 2, [1])];
  // the stand-in measure gives THUNDER 3.85 sizes wide; the box is the region less 8 px a side; PAD 0.1 a side
  const room = 284;
  const sizeAt = (fan: number) => room / (3.85 + 0.2 + fan);
  const full = DEFAULTS.copies * DEFAULTS.step;
  // the whole fan fits only if the word gets smaller: the word keeps its size (as it would with the least fan) and the
  // fan gives way
  const p = planOf(word, { size: 400, direction: 'right' }, small);
  assert.ok(Math.abs(p.units[0].size - sizeAt(FAN_MIN * full)) < 0.01, `the word is ${p.units[0].size.toFixed(2)} px`);
  assert.ok(p.units[0].fan < full * p.units[0].size - 1, 'the fan did not give way first');
  assert.ok(p.units[0].fan >= FAN_MIN * full * p.units[0].size - 1e-6);
  // a need test: a word smaller than the box keeps its whole fan
  const q = planOf(word, { size: 40, fill: 0, direction: 'right' }, small);
  assert.ok(Math.abs(q.units[0].fan - full * q.units[0].size) < 1e-6, 'the fan is cut with room to spare');
  for (const given of LOOKS)
    for (const r of [small, { x: 1600, y: 0, width: 240, height: 1080 }])
      for (const u of planOf(verse(), given, r).units) {
        const o = trusted(optionsOf(given));
        assert.ok(u.fan >= FAN_MIN * o.copies * o.step * u.size - 1e-6, `${name(given)}: a fan of ${u.fan.toFixed(1)} px`);
        // a fan cut short takes all the room the box has
        if (u.fan < o.copies * o.step * u.size - 1e-6) assert.ok(fillsBox(u, r, given), `${name(given)}: the fan is cut with room to spare`);
      }
});

test('offset-echo: a unit fills its room: a single word grows to 70 % of the region\'s width or 0.4 of its height, longer units to the same room, the fan with them, none smaller than at fill 0', () => {
  for (const given of LOOKS)
    for (const r of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }]) {
      const p = planOf(verse(), given, r);
      const flat = planOf(verse(), { ...given, fill: 0 }, r);
      const o = trusted(optionsOf(given));
      let singles = 0;
      p.units.forEach((u, k) => {
        assert.ok(u.size >= flat.units[k].size - 1e-6, `${name(given)}: "${u.words[0].text}" is smaller than at fill 0`);
        // a unit with room reaches its room: its block is 70 % of the width or 0.4 of the height (or it is at the base)
        const atRoom = u.block.w >= 0.7 * r.width - 1 || u.block.h >= FILL_H * r.height - 1;
        const atBase = Math.abs(u.size - flat.units[k].size) < 1e-6;
        assert.ok(atRoom || atBase, `${name(given)} ${r.width}: "${u.words.map(w => w.text).join(' ')}" is ${u.block.w.toFixed(0)} x ${u.block.h.toFixed(0)}`);
        assert.ok(u.block.w <= 0.7 * r.width + 1 || atBase);
        if (u.words.length === 1 && atRoom) singles++;
        // the fan grows with the letters: whole, unless the words at their base size leave the box no room for it
        const full = o.copies * o.step * u.size;
        assert.ok(Math.abs(u.fan - full) < 1e-6 || (atBase && fillsBox(u, r, given) && u.fan >= FAN_MIN * full - 1e-6), `${name(given)}: the fan is ${u.fan.toFixed(1)} of ${full.toFixed(1)}`);
      });
      if (r === REGION) assert.ok(singles >= p.units.filter(u => u.words.length === 1).length * 0.8, `${name(given)}: only ${singles} single words reach their room`);
    }
  // a need test: a single short word on its own reaches 70 % of the right half's width
  const one = planOf([line('a', 'it!', 2, 3, [2])]);
  assert.ok(Math.abs(one.units[0].block.w - 0.7 * 960) < 1 || one.units[0].block.h >= FILL_H * 1080 - 1, `IT! is ${one.units[0].block.w.toFixed(0)} wide`);
});

test('offset-echo: the copies are never near the front word\'s brightness: a contrast of 3 or more against the word and the key colour, and no copy reads as the key colour', () => {
  const videos = [undefined, { word: '#ffffff', hero: '#ffd23f' }, { word: '#f2e6ff', hero: '#ff3d6e', accent: '#7cf0ff' }, { word: '#111111', hero: '#c0392b', accent: '#2f6fd8' }, { word: '#ffe066', hero: '#ffe066' }, { word: '#fbf1e4', hero: '#2f9e44' }];
  for (const given of LOOKS)
    for (const video of videos) {
      const o = trusted(optionsOf(given));
      const pal = paletteOf(o, video);
      assert.equal(pal.copies.length, o.copies);
      for (const c of pal.copies) {
        assert.ok(contrast(c, pal.word) >= MIN_CONTRAST, `${name(given)} ${name(video)}: copy ${c} against the word ${pal.word}: ${contrast(c, pal.word).toFixed(2)}`);
        if (o.key === 'colour') {
          assert.ok(contrast(c, pal.key) >= MIN_KEY_CONTRAST && MIN_KEY_CONTRAST >= 3.3, `${name(given)} ${name(video)}: copy ${c} against the key ${pal.key}: ${contrast(c, pal.key).toFixed(2)}`);
          assert.ok(distance(c, pal.key) >= MIN_KEY_DISTANCE, `${name(given)} ${name(video)}: copy ${c} looks like the key ${pal.key}`);
        }
      }
      assert.ok(distance(pal.key, pal.word) >= MIN_KEY_DISTANCE, `${name(video)}: the key colour is the word's`);
      // the trail fades away from the word; the rainbow stays solid
      if (o.colours === 'trail') for (let k = 1; k < pal.alphas.length; k++) assert.ok(pal.alphas[k] < pal.alphas[k - 1]);
      else assert.ok(pal.alphas.every(a => a === 1));
    }
  // a need test: the first build's mustard copy, 3.00 against the yellow key word, is under the floor
  assert.ok(contrast('#9f7113', '#ffd23f') < MIN_KEY_CONTRAST);
  // the default palette, as the report gives it
  const pal = paletteOf(trusted({}));
  assert.deepEqual(pal.copies.length, 4);
  assert.ok(new Set(pal.copies).size === 4, 'four different rainbow colours');
});

test('offset-echo: only a marked word takes the key colour, and at most 3 key colours arrive in any second (on the drawn frames)', () => {
  const p = planOf([line('a', 'cape on', 1, 2, [1, 1.12], '<b>cape</b> on')]);
  const ds = poseAt(p, 1.6);
  const roles = new Map<number, Set<string>>();
  for (const d of ds) roles.set(d.word, new Set([...(roles.get(d.word) ?? []), d.role]));
  assert.deepEqual([...roles.get(0)!], ['key']);
  assert.deepEqual([...roles.get(1)!], ['word']);
  assert.ok(planOf([line('a', 'we walked into the thunder', 1, 4, [1, 1.6, 2.2, 2.8, 3.4])]).units.every(u => !u.keyColour), 'no key colour without a mark');
  for (const given of LOOKS)
    for (const [song, lines] of Object.entries(ALL_SONGS)) {
      const q = planOf(lines, given);
      const arrivals: number[] = [];
      const seen = new Set<string>();
      for (const t of frames(0, lines[lines.length - 1].end + 3))
        for (const d of poseAt(q, t))
          if (d.role === 'key' && !seen.has(d.unit)) {
            seen.add(d.unit);
            arrivals.push(t);
          }
      assert.ok(perSecond(arrivals) <= KEY_ARRIVALS, `${name(given)} ${song}: ${perSecond(arrivals)} key colours arrive in one second`);
      if ((given as { key?: string }).key === 'none') assert.equal(arrivals.length, 0);
    }
});

test("offset-echo: a part's last unit is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'offset-echo', chorus: 'other' } as never, ['offset-echo', 'other']);
      const mine = parts.find(x => x.id === 'offset-echo')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${name(given)}: drawn until ${last.gone.toFixed(2)} s, past ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room} ${name(given)}: whole for ${m.wholeFor.toFixed(2)} s`);
      for (const t of frames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      // the exit gives way before the hold: with room for it, the unit still leaves by folding and scattering
      if (room >= 0.8) assert.ok(last.gone - last.exit > 0.1, `room ${room} ${name(given)}: no exit left`);
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

test('offset-echo: edge cases: a one-word line, a 2 s word stays whole while it is sung, a 20-word line, an empty line, overlapping lines, no word times', () => {
  for (const given of LOOKS) {
    // a one-word line, alone: it pops, fans, holds and leaves
    const one = planOf([line('a', 'thunder', 2, 2.5, [2])], given);
    assert.equal(one.units.length, 1);
    assert.ok(measured(one, one.units[0]).wholeFor >= 0.3 + 0.12 - 1e-6);
    // a 2 s word: whole from its pop to its end
    const long = planOf([line('a', 'oh', 2, 4.2, [2]), line('b', 'go now', 6, 7, [6, 6.5])], given);
    for (const t of frames(2.2, 4.2)) assert.ok(isWhole(long, long.units[0], t), `${name(given)}: the long word is not whole at ${t.toFixed(2)} s`);
    // a 20-word line: every word drawn, in units of at most 4
    const twenty = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ');
    const tw = planOf([line('a', twenty, 1, 7, Array.from({ length: 20 }, (_, i) => 1 + i * 0.3))], given);
    assert.equal(tw.units.flatMap(u => u.words).length, 20);
    assert.ok(tw.units.every(u => u.words.length <= 4));
    // an empty line is left out; overlapping lines do not crash and never draw two units at once
    const mixed = planOf([line('a', 'first line here', 1, 4), line('e', '', 4.2, 4.4), line('b', 'second line comes early', 3, 6)], given);
    assert.ok(!mixed.units.some(u => u.lineIds.includes('e')));
    for (const t of frames(0, 8)) assert.ok(drawnUnits(mixed, t).length <= 1);
    // no word times: each line's words spread over it, every letter drawn
    const bare = planOf([line('a', 'every window holds a spark', 1, 4)], given);
    assert.equal(bare.units.flatMap(u => u.words).length, 5);
  }
});

test('offset-echo: letters read in order (rows top to bottom, left to right), never under the floor', () => {
  for (const given of LOOKS) {
    const p = planOf(verse(), given);
    for (const u of p.units) {
      const ls = u.letters;
      for (let k = 1; k < ls.length; k++) {
        const [a, b] = [ls[k - 1], ls[k]];
        const sameRow = Math.abs(a.y - b.y) < u.size * 0.5;
        assert.ok(sameRow ? b.x >= a.x - 1e-6 : b.y > a.y, `${name(given)}: "${a.text}" then "${b.text}" out of reading order`);
      }
      assert.ok(u.size >= FLOOR * 960 - 1e-6);
    }
  }
});

test('offset-echo: every look gives a different plan, and an option of the wrong kind draws the default look', () => {
  const lines = verse().slice(0, 6);
  const seen = new Set<string>();
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const at = frames(16, 19)
      .map(t => JSON.stringify([boxesAt(p, t), copyBoxesAt(p, t)]))
      .join();
    assert.ok(!seen.has(at), `${name(given)} draws the same as another look`);
    seen.add(at);
  }
  assert.deepEqual(trusted({ variant: 'comic', size: 'big', copies: 99, direction: 'sideways', step: -1, colours: 'pink', fan: { time: 'x', sway: 7 }, key: 3, hold: -2, colour: { word: 'not a colour!', ink: 12 } }), DEFAULTS);
  const one = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(one, { variant: 'comic' }), 2.5), boxesAt(planOf(one), 2.5));
});

test('offset-echo: the worst frame of the demo verse draws a reasonable number of letters and copies', () => {
  for (const given of LOOKS) {
    const p = planOf(verse(), given);
    const o = trusted(optionsOf(given));
    let worst = 0;
    for (const t of frames(15.5, 48)) worst = Math.max(worst, poseAt(p, t).length * (1 + o.copies));
    assert.ok(worst <= 420, `${name(given)}: ${worst} nodes on the worst frame`);
  }
});
