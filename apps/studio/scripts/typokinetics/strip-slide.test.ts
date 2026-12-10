// strip-slide's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/strip-slide/options.ts';
import {
  aimOf,
  boxesAt,
  coloursOf,
  EARLY,
  FLOOR,
  KEY_CHANGES,
  LEAD,
  MARGIN,
  plan,
  poseAt,
  SHOW,
  shownBox,
  signOf,
  STEP,
  TOL,
  trusted,
  WHOLE,
  windowOf,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/strip-slide/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default (5198 giant words in horizontal strips; b030 two rows, the key word solid and the
// others outlined, wherever words share a screen); a lighter condensed face in 3 strips (b030); thin slices held well
// apart, dark words (4a82); one cut, lower case, halves held apart (9e76); vertical slices (c97e); a quick red phrase
// reveal in 5 strips with no offset hold and no key colour (deb6)
const VARIANTS = [
  { font: 'Oswald', strips: 3 },
  { strips: 8, offset: 0.035, colour: { word: '#111111' } },
  { strips: 2, offset: 0.035, caps: false },
  { direction: 'vertical', strips: 8 },
  { strips: 5, offset: 0, slide: 0.14, caps: false, key: 'none', colour: { word: '#e0262b' } },
];
conform('strip-slide', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const F = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
/** The frames drawn from `from` to `to` when they fall `phase` seconds after the song's own grid. */
const drawnFrames = (from: number, to: number, phase = 0) => {
  const first = Math.ceil((from - phase) * FPS - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil((to - phase) * FPS - 1e-6) - first) }, (_, i) => (first + i) / FPS + phase);
};
const textOf = (u: Unit) => u.words.map(w => w.text).join(' ');

/** How far a drawn strip is from where it rests (its side of true by the screen's offset), px. */
const offTrue = (p: StylePlan, u: Unit, s: ReturnType<typeof poseAt>[number]) => Math.abs((s.dx || s.dy) - signOf(s.strip) * u.offset);
/** A screen is whole at t: every word drawn, every strip at full strength and within TOL of true. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const mine = poseAt(p, t).filter(s => s.unit === u.id);
  return new Set(mine.map(s => s.word)).size === u.words.length && mine.every(s => s.opacity >= 0.9 && offTrue(p, u, s) <= TOL * u.size + 1e-6);
};
/** When a screen is first drawn, first whole, and how long it stands whole, from what is drawn frame by frame. */
const measured = (p: StylePlan, u: Unit, phase = 0) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of drawnFrames(Math.max(0, u.start - 0.3), u.gone + 0.2, phase)) {
    if (first === undefined && poseAt(p, t).some(s => s.unit === u.id)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += F;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
};
/** The screens readable at t (whole). */
const readable = (p: StylePlan, t: number) => p.units.filter(u => isWhole(p, u, t));

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times));
    t = times[words - 1] + gap;
  }
  return out;
};

/** Verse 1 of the demo song: each line's start, end, word times and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[]][] = [[16.04,16.56,[16.04,16.4],[0]],[16.56,17.04,[16.56,16.84],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0]],[18.04,18.84,[18.04,18.26,18.54],[0,2]],[18.84,19.83,[18.84,18.92,19.04,19.34,19.42,19.56],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2]],[26.04,26.82,[26.04,26.46],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2]],[27.88,28.32,[27.88],[0]],[28.32,28.94,[28.32,28.44,28.57],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[2]],[33.34,33.88,[33.34,33.4,33.5],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5]],[36.04,36.83,[36.04,36.34],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[1]],[37.94,38.83,[37.94,38.2,38.46],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4]],[42.78,43.79,[42.78,42.92,43.02,43.28,43.4,43.5],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow'][(i + k) % 8]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });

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
  'a word every 0.15 s': run(3, 10, 0.15, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line with 2 s gaps': run(4, 3, 2, 2),
  'the demo verse': verse(),
};

for (const given of LOOKS)
  for (const [name, lines] of Object.entries(SONGS))
    test(`strip-slide (${JSON.stringify(given)}): ${name}: every screen drawn within 0.2 s of its first word, readable within 0.2 s of each word, whole 0.25 s on the drawn frames, one readable screen at a time`, () => {
      const p = planOf(lines, given);
      const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
      for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${name}: the word sung at ${w.start} is never drawn`);
      const late: number[] = [];
      for (const u of p.units) {
        // wherever the frames fall
        for (const phase of [0, F / 3, (2 * F) / 3]) {
          const m = measured(p, u, phase);
          const lateness = m.first - u.words[0].sung;
          if (phase === 0) late.push(lateness);
          assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `"${textOf(u)}" first drawn ${lateness.toFixed(3)} s from its first word`);
          for (const w of u.words) assert.ok(m.wholeFrom <= w.sung + 0.2 + 1e-6, `"${w.text}" (sung ${w.sung}) readable only at ${m.wholeFrom.toFixed(2)} s`);
          assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name}: "${textOf(u)}" at ${u.start.toFixed(2)} whole for ${m.wholeFor.toFixed(3)} s`);
        }
        for (const w of u.words) assert.ok(u.start >= w.sung - EARLY - 1e-6, `"${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
      }
      // lateness never grows along the run (a frame's rounding aside)
      assert.ok(late[late.length - 1] <= late[Math.min(2, late.length - 1)] + F + 1e-6, 'lateness grows along the run');
      for (const t of frames(0, lines[lines.length - 1].end + 3)) assert.ok(readable(p, t).length <= 1, `two readable screens at ${t.toFixed(2)} s`);
    });

test('strip-slide: the slide shows at verse pace: on the demo verse, a fast verse and an ordinary verse the screens slide in over 4 frames or more from well off true (shorter only where the time rules force it)', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], SONGS['a fast verse (words 0.2 to 0.4 s apart)']]) {
      const p = planOf(lines, given);
      const o = trusted(optionsOf(given));
      const show = Math.min(SHOW, o.slide);
      // a slide shorter than 4 frames only where the next screen comes too soon for 4 frames and 0.25 s whole (the
      // grouping test checks no other cut would give it more): on the demo verse, whose words come 0.1 to 0.45 s apart, at most
      // a quarter of the screens; on the other verses none
      const share = lines.length === VERSE.length ? 0.25 : 0;
      assert.ok(p.units.filter(u => u.slide < show - 1e-6).length <= share * p.units.length, `${JSON.stringify(given)}: ${p.units.filter(u => u.slide < show - 1e-6).length} of ${p.units.length} slides under 4 frames`);
      p.units.forEach((u, k) => {
        const next = p.units[k + 1];
        if (u.slide < show - 1e-6) assert.ok(next && next.start - u.start < show + aimOf(F) - 1e-6, `${JSON.stringify(given)}: "${textOf(u)}" slides in over ${(u.slide / F).toFixed(1)} frames with room for more`);
      });
      for (const u of p.units) {
        // on the drawn frames of its slide the strips are plainly off true, then true
        const off = drawnFrames(u.start, u.whole)
          .map(t => poseAt(p, t).filter(s => s.unit === u.id))
          .filter(ss => ss.length)
          .map(ss => Math.max(...ss.map(s => offTrue(p, u, s))));
        assert.ok(off.length >= 2, `"${textOf(u)}": ${off.length} frames of slide`);
        assert.ok(off[0] >= 0.4 * u.size, `${JSON.stringify(given)} "${textOf(u)}" at ${u.start.toFixed(2)} (${off.map(d => d.toFixed(0))}): strips start only ${off[0].toFixed(1)} px off true`);
        assert.ok(off.filter(d => d > TOL * u.size).length >= 2, `"${textOf(u)}": the slide shows on under 2 frames`);
      }
    }
});

test('strip-slide: neighbouring strips slide from opposite sides; at rest they hold a hair apart (offset × size each way, under TOL), none with offset 0', () => {
  const lines = [line('a', 'thunder', 2, 3.5, [2])];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const o = trusted(optionsOf(given));
    const u = p.units[0];
    const mid = poseAt(p, u.start + u.slide / 3);
    const signs = new Set(mid.map(s => Math.sign(s.dx || s.dy)));
    assert.deepEqual([...signs].sort(), [-1, 1], `${JSON.stringify(given)}: strips mid-slide move ${[...signs]}`);
    for (const s of mid) assert.equal(Math.sign(s.dx || s.dy), -signOf(s.strip), 'a strip comes from the side opposite the way it slides');
    const rest = poseAt(p, u.whole + 0.2);
    assert.ok(rest.length >= 2);
    for (const s of rest) {
      assert.ok(Math.abs((s.dx || s.dy) - signOf(s.strip) * o.offset * u.size) < 1e-6);
      assert.ok(o.offset <= TOL);
    }
    for (const s of rest) assert.ok(Math.abs(o.direction === 'horizontal' ? s.dy : s.dx) < 1e-9);
  }
  const off = planOf(lines, { offset: 0 });
  for (const s of poseAt(off, 3)) assert.ok(Math.abs(s.dx) < 1e-9);
  // the default holds 2 % of the size each way: 5.2 px at 260 px, under a twentieth of the letters' height between neighbours
  assert.ok(Math.abs(planOf(lines).units[0].offset - 0.02 * planOf(lines).units[0].size) < 1e-9);
});

test('strip-slide: the strips are clips of the same text: every strip of a word draws the whole word, their windows abut with no seam and cover the word', () => {
  for (const given of LOOKS) {
    const p = planOf([line('a', 'thunder', 2, 3.5, [2])], given);
    const u = p.units[0];
    const strips = poseAt(p, 3).filter(s => s.unit === u.id).sort((a, b) => a.strip - b.strip);
    for (const s of strips) assert.equal(s.text, u.words[0].text);
    const horizontal = p.cuts.direction === 'horizontal';
    for (let k = 1; k < strips.length; k++) {
      const [a, b] = [strips[k - 1].window, strips[k].window];
      if (horizontal) assert.equal(a.y + a.h, b.y, 'a seam between strips');
      else assert.equal(a.x + a.w, b.x, 'a seam between strips');
      assert.ok(Number.isInteger(b.y) && Number.isInteger(b.x) && Number.isInteger(b.w) && Number.isInteger(b.h));
    }
    const pc = u.words[0].pieces[0];
    const [first, last] = [strips[0].window, strips[strips.length - 1].window];
    if (horizontal) assert.ok(first.y <= pc.y - 0.3 * pc.size && last.y + last.h >= pc.y + 1.3 * pc.size);
    else assert.ok(first.x <= pc.x && last.x + last.w >= pc.x + pc.w);
    // a word of the usual size is cut into the asked number of strips (give or take one at its edges)
    const inside = strips.filter(s => (horizontal ? s.window.y >= pc.y - 1 && s.window.y + s.window.h <= pc.y + pc.size + 1 : true));
    if (horizontal) assert.ok(inside.length >= trusted(optionsOf(given)).strips - 1, `${inside.length} strips`);
  }
  // the same cuts for every screen: two words of a line rest in the same windows
  const p = planOf([line('a', 'go run', 2, 4, [2, 3])]);
  const ws = p.units.map(u => poseAt(p, (u.whole + u.exit) / 2).map(s => s.window.y));
  assert.ok(ws[1].every(y => ws[0].includes(y)));
});

test('strip-slide: at a handover the new words push the old out through the same cuts: in each strip both move the same way and never lie on each other', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['a chant of two-word lines 0.5 s apart'], run(6, 3, 0.45, 0.45)]) {
      const p = planOf(lines, given);
      const pushes = p.units.filter(u => u.leave === 'push');
      assert.ok(pushes.length, 'no handover pushes');
      for (const old of pushes) {
        const next = p.units[p.units.indexOf(old) + 1];
        assert.ok(next.follows && Math.abs(next.start - old.exit) < 1e-9 && Math.abs(old.gone - Math.min(next.whole, old.gone)) < 1e-9);
        for (const t of drawnFrames(old.exit, old.gone)) {
          const drawn = poseAt(p, t);
          const a = drawn.filter(s => s.unit === old.id);
          const b = drawn.filter(s => s.unit === next.id);
          for (const sa of a)
            for (const sb of b) {
              if (sa.strip !== sb.strip) continue;
              const [va, vb] = [sa.dx || sa.dy, sb.dx || sb.dy];
              assert.ok(Math.sign(va - signOf(sa.strip) * old.offset) * signOf(sa.strip) >= 0, 'the old strip leaves the way its strip slides');
              const ba = shownBox(p, sa);
              const bb = shownBox(p, sb);
              if (!ba || !bb) continue;
              const over = Math.max(0, Math.min(ba.x + ba.w, bb.x + bb.w) - Math.max(ba.x, bb.x)) * Math.max(0, Math.min(ba.y + ba.h, bb.y + bb.h) - Math.max(ba.y, bb.y));
              assert.ok(over < 1, `${JSON.stringify(given)}: "${sa.text}" and "${sb.text}" lie on each other in strip ${sa.strip} at ${t.toFixed(2)} s`);
              void vb;
            }
        }
      }
    }
});

test('strip-slide: the grouping: no word shares a screen unless it must (alone it would lack its 4-frame slide or its 0.25 s whole); a line break is crossed only for the 0.25 s', () => {
  for (const given of LOOKS)
    for (const lines of [verse(), SONGS['a fast verse (words 0.2 to 0.4 s apart)'], SONGS['an ordinary verse (lines 0.55-1.2 s apart)']]) {
      const p = planOf(lines, given);
      const o = trusted(optionsOf(given));
      const show = Math.min(SHOW, o.slide);
      const indexOf = (u: Unit) => Number(u.id.split(':').at(-1));
      const cut: [number, number][] = p.units.map(u => [indexOf(u), indexOf(u) + u.words.length - 1]);
      cut.forEach(([i, j], n) => {
        if (j === i) return;
        for (const split of [
          [
            [i, i],
            [i + 1, j],
          ],
          [
            [i, j - 1],
            [j, j],
          ],
        ] as [number, number][][]) {
          const q = plan({ lines, region: REGION, options: optionsOf(given), manifest: manifestOf(), fps: FPS, measure: STAND_IN_MEASURE }, [...cut.slice(0, n), ...split, ...cut.slice(n + 1)]);
          const parts = q.units.filter(u => indexOf(u) >= i && indexOf(u) <= j);
          const lacks = parts.some(u => u.slide < show - 1e-6 || u.exit - u.whole < aimOf(F) - 1e-6);
          assert.ok(lacks, `${JSON.stringify(given)}: "${q.units.filter(u => indexOf(u) >= i && indexOf(u) <= j).map(textOf).join(' | ')}" could stand apart`);
        }
      });
      // an ordinary verse keeps to its lines
      if (lines === SONGS['an ordinary verse (lines 0.55-1.2 s apart)']) for (const u of p.units) assert.equal(u.lineIds.length, 1, `"${textOf(u)}" crosses a line`);
    }
  // words a comfortable 0.45 s apart each slide in alone
  const lone = planOf([line('a', 'we run before the thunder', 1, 4, [1, 1.45, 1.9, 2.35, 2.8])]);
  assert.ok(lone.units.every(u => u.words.length === 1));
  // words 0.3 s apart share screens of two
  const pairs = planOf([line('a', 'we run before the thunder now', 1, 3, [1, 1.3, 1.6, 1.9, 2.2, 2.5])]);
  assert.ok(pairs.units.every(u => u.words.length === 2), pairs.units.map(textOf).join(' | '));
});

test('strip-slide: solid against outline: in a shared screen only the key word is solid and coloured; a line with no mark takes its longest word; at most 3 colour changes a second', () => {
  const p = planOf([line('a', 'cape on', 1, 2, [1, 1.3], '<b>cape</b> on')]);
  const u = p.units[0];
  assert.equal(u.words.length, 2);
  const drawn = poseAt(p, 1.6);
  assert.ok(drawn.filter(s => s.word === 0).every(s => !s.outline && s.role === 'key'));
  assert.ok(drawn.filter(s => s.word === 1).every(s => s.outline && s.role === 'word'));
  // a word alone is solid
  const alone = planOf([line('a', 'thunder', 1, 2, [1])]);
  assert.ok(poseAt(alone, 1.6).every(s => !s.outline));
  // outline off: all solid
  assert.ok(poseAt(planOf([line('a', 'cape on', 1, 2, [1, 1.3], '<b>cape</b> on')], { outline: 'off' }), 1.6).every(s => !s.outline));
  // a line with no marks takes its longest word, even in a song with marks elsewhere
  const q = planOf([line('a', 'we walked into thunder', 1, 4, [1, 1.6, 2.2, 2.8], 'we <b>walked</b> into thunder'), line('b', 'and the burning night', 5, 7, [5, 5.6, 6.2, 6.8])]);
  assert.deepEqual(q.units.flatMap(un => un.words.filter(w => w.key).map(w => w.text)), ['WALKED', 'BURNING']);
  // the colour cap, on a fast marked chant, from what is drawn
  const marked = run(20, 2, 0.25, 0.25).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS) {
    const r = planOf(marked, given);
    const changes: number[] = [];
    let prev = '';
    for (const t of frames(0, 22)) {
      const now = [...new Set(poseAt(r, t).filter(s => s.role === 'key').map(s => s.unit))].join();
      if (now !== prev) changes.push(t);
      prev = now;
    }
    for (const at of changes) assert.ok(changes.filter(x => x >= at && x < at + 1 - 1e-9).length <= KEY_CHANGES, `${JSON.stringify(given)}: over 3 key colour changes in the second from ${at.toFixed(2)}`);
    if (trusted(optionsOf(given)).key === 'colour') assert.ok(r.units.some(un => un.keyColour));
    else assert.ok(poseAt(r, 5).every(s => s.role === 'word'));
  }
  const c = coloursOf(trusted({ colour: { word: '#ff3b30' } }));
  assert.notEqual(c.key, c.word);
  assert.notEqual(coloursOf(trusted({}), { word: '#fff', hero: '#fff' }).key, '#fff');
});

test('strip-slide: one spot and one size a line, the step between lines at most 1.25, never under the floor', () => {
  const lines = [line('a', 'we run', 1, 1.8, [1, 1.45]), line('b', 'internationalisation', 2, 3, [2]), line('c', 'go now', 3.5, 4.3, [3.5, 3.95]), line('d', 'and the night is ours', 5, 7, [5, 5.5, 6, 6.5, 6.9])];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const u of p.units) assert.ok(Math.abs(u.block.x + u.block.w / 2 - 1440) < 1 && Math.abs(u.block.y + u.block.h / 2 - 540) < 1);
    const byLine = new Map<string, number[]>();
    for (const u of p.units) byLine.set(u.lineIds[0], [...(byLine.get(u.lineIds[0]) ?? []), u.size]);
    const sizes = [...byLine.values()].map(s => s[0]);
    for (const s of byLine.values()) assert.ok(Math.max(...s) - Math.min(...s) < 1e-6);
    for (let k = 1; k < sizes.length; k++) assert.ok(Math.max(sizes[k], sizes[k - 1]) / Math.min(sizes[k], sizes[k - 1]) <= STEP + 1e-6);
    for (const s of sizes) assert.ok(s >= FLOOR * 960 - 1e-6);
  }
});

test('strip-slide: edge cases: one letter, "No. 1: 100% (yes)!", an empty line, a 20-word line, a 2 s gap, a song with no word times', () => {
  const lines = [
    line('a', 'I', 1, 1.8, [1]),
    line('b', 'No. 1: 100% (yes)!', 2, 4, [2, 2.5, 3, 3.5]),
    line('c', '', 4.2, 4.4),
    line('d', Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '), 5, 13),
    line('e', 'after the gap', 15, 17, [15, 15.6, 16.2]),
  ];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const texts = p.units.flatMap(u => u.words.map(w => w.text.toLowerCase()));
    for (const w of ['i', 'no.', '1:', '100%', '(yes)!']) assert.ok(texts.includes(w), `${w} is not drawn as one word`);
    assert.equal(texts.filter(w => /^w\d+$/.test(w)).length, 20);
    assert.ok(!p.units.some(u => u.lineIds.includes('c')));
    // in the 2 s gap nothing is left once the line has had its time
    for (const t of frames(13 + 1.95, 14.9)) assert.deepEqual(boxesAt(p, t), [], `left over at ${t.toFixed(2)}`);
    for (const t of frames(0, 18)) for (const b of boxesAt(p, t)) assert.ok(b.x >= 960 - 0.5 && b.x + b.w <= 1920.5 && b.y >= -0.5 && b.y + b.h <= 1080.5);
  }
  // no word times: each line's words spread over its time, all drawn
  const bare = [line('a', 'every window holds a spark', 1, 4), line('b', 'light it', 4.5, 5.5)];
  const q = planOf(bare);
  assert.deepEqual(q.units.flatMap(u => u.words.map(w => w.text)), ['EVERY', 'WINDOW', 'HOLDS', 'A', 'SPARK', 'LIGHT', 'IT']);
});

test('strip-slide: a very long word shrinks or breaks between whole letters and stays in the region; Telugu and Japanese clusters stay whole', () => {
  const small: Region = { x: 0, y: 0, width: 300, height: 200 };
  const long = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
  for (const given of LOOKS) {
    const p = planOf([line('a', long, 1, 3, [1])], given, small);
    const u = p.units[0];
    const pieces = u.words[0].pieces;
    assert.equal(pieces.map(pc => pc.text).join('').toLowerCase(), long.toLowerCase());
    for (const pc of pieces) assert.ok(pc.x >= -0.5 && pc.x + pc.w <= 300.5 && pc.y >= -0.5 && pc.y + pc.size <= 200.5, `"${pc.text}" outside`);
    for (const t of frames(0.5, 4)) for (const b of boxesAt(p, t)) assert.ok(b.x >= -0.5 && b.x + b.w <= 300.5 && b.y >= -0.5 && b.y + b.h <= 200.5);
  }
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const te = 'అమ్మానాన్నలకునమస్కారములుచెప్పండి';
  const q = planOf([line('t', te, 1, 3, [1])], {}, small);
  const parts = q.units[0].words[0].pieces.map(pc => pc.text);
  assert.equal(parts.join(''), te);
  const bounds = new Set([0]);
  let at = 0;
  for (const s of seg.segment(te)) bounds.add((at += s.segment.length));
  let cutAt = 0;
  for (const part of parts) assert.ok(bounds.has((cutAt += part.length)), `a cluster is split after "${part}"`);
  // strips cut the drawn word, never its text: every strip of a Telugu word draws the whole word
  const r = planOf([line('t', 'మనసు పాట', 1, 3, [1, 1.3])]);
  for (const s of poseAt(r, 2)) assert.ok(['మనసు', 'పాట'].includes(s.text));
  // Japanese with spaces and without
  assert.deepEqual(planOf([line('j', '心 の 中', 1, 3, [1, 1.6, 2.2])]).units.flatMap(u => u.words.map(w => w.text)), ['心', 'の', '中']);
  const ja = planOf([line('j', 'あなたの不安にスピーディーに対応', 1, 3, [1])], {}, small);
  assert.equal(ja.units[0].words[0].pieces.map(pc => pc.text).join(''), 'あなたの不安にスピーディーに対応');
});

test("strip-slide: a part's last screen is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'strip-slide', chorus: 'other' } as never, ['strip-slide', 'other']);
      const mine = parts.find(x => x.id === 'strip-slide')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${m.wholeFor.toFixed(2)} s`);
      assert.ok(last.slide >= 3 * F - 1e-6 || last.slide >= trusted(optionsOf(given)).slide - 1e-6);
      for (const t of drawnFrames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

/** The longest run of drawn frames from 0.25 s into a line to its end with no readable screen, in frames. */
const longestBlank = (p: StylePlan, l: LyricLine) => {
  let run = 0;
  let most = 0;
  for (const t of drawnFrames(l.start + 0.25, l.end)) {
    run = readable(p, t).length ? 0 : run + 1;
    most = Math.max(most, run);
  }
  return most;
};

test('strip-slide: a screen holds still while its line is sung (until the next screen of the line, or the line\'s end), then its last screen slides apart; hold lengthens the stay', () => {
  // words 2 s apart inside each line: each screen holds until the next of its line pushes it out, the line's last until
  // the line ends (2 s after its last word), then slides apart in the 1 s before the next line; nothing sits on for
  // seconds after the line has ended
  const lines = run(3, 3, 2, 3);
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const l of lines) {
      const mine = p.units.filter(u => u.lineIds.includes(l.id));
      mine.slice(0, -1).forEach(u => assert.equal(u.leave, 'push', `"${textOf(u)}" leaves before the next screen of its line`));
      const last = mine.at(-1)!;
      assert.equal(last.leave, 'apart');
      assert.ok(last.exit >= l.end - 1e-6, `"${textOf(last)}" leaves at ${last.exit.toFixed(2)} s, before its line ends at ${l.end}`);
      assert.ok(last.gone <= l.end + 1.25, `"${textOf(last)}" stays ${(last.gone - l.end).toFixed(2)} s after its line`);
      assert.ok(longestBlank(p, l) <= 8, `${JSON.stringify(given)}: "${l.text}" blank for ${longestBlank(p, l)} frames`);
      for (const u of mine) assert.ok(measured(p, u).wholeFor >= 0.3 + 0.12 * u.words.length - 1e-6);
      // sliding apart: strips move away from true and fade
      const ss = poseAt(p, (last.exit + last.gone) / 2).filter(s => s.unit === last.id);
      assert.ok(ss.length && ss.every(s => s.opacity < 1 && offTrue(p, last, s) > 0));
      // the long hold is still: the same strips, the same offsets, the same colour on every frame of it
      const still = drawnFrames(last.whole + F, last.exit - F).map(t => JSON.stringify(poseAt(p, t).filter(s => s.unit === last.id).map(s => [s.strip, s.dx, s.dy, s.opacity, s.role, s.outline])));
      assert.ok(still.length > 30 && still.every(x => x === still[0]), 'the hold moves');
    }
    const held = planOf(lines, { ...given, hold: 0.5 });
    const lastOf = (q: StylePlan) => q.units.filter(u => u.leave === 'apart');
    lastOf(held).forEach((u, k) => assert.ok(u.gone > lastOf(p)[k].gone + 0.4));
  }
});

test('strip-slide (fix 1): slow lines, with word times or without, in any script, never go blank while sung (only a handover, at most 8 frames)', () => {
  const cases: Record<string, LyricLine[]> = {
    'a one-word line of 2 s with no times': [line('a', 'thunder', 1, 3)],
    '"hello there" over 5 s with no times': [line('a', 'hello there', 1, 6)],
    'spaceless Japanese over 3 s': [line('a', 'あなたの不安にスピーディーに対応', 1, 4)],
    'one long sung word (2.5 s)': [line('a', 'we hold on', 1, 5, [1, 1.45, 2.5])],
    'the demo\'s slow chant line (191.76-198.53 s)': [
      line('p', 'the arrow storm', 189.9, 191.5, [189.9, 190.4, 190.9]),
      line('v', 'The victor decides!', 191.76, 198.535, [191.76, 192.02, 192.48], 'The victor <b>decides!</b>'),
    ],
  };
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(cases)) {
      const p = planOf(lines, given, REGION, manifestOf(200.5));
      for (const l of lines) assert.ok(longestBlank(p, l) <= 8, `${JSON.stringify(given)} ${name}: "${l.text}" blank for ${longestBlank(p, l)} drawn frames`);
      // and it is gone within the tail after the line, nothing left long after
      const l = lines.at(-1)!;
      for (const t of drawnFrames(l.end + 2, l.end + 3)) assert.deepEqual(boxesAt(p, t), [], `${name}: left at ${t.toFixed(2)}`);
    }
});

test('strip-slide (fix 1): the part bound still cuts a long hold (splitByScore): the slow line is gone 0.2 s and a frame before another part\'s line', () => {
  for (const given of LOOKS) {
    const lines = [
      { ...line('v', 'The victor decides!', 191.76, 198.535, [191.76, 192.02, 192.48]), metadata: { section: 'verse' } },
      { ...line('c', 'light it up', 195, 196.5, [195, 195.4, 195.8]), metadata: { section: 'chorus' } },
    ] as LyricLine[];
    const mine = splitByScore(lines, [], { default: 'strip-slide', chorus: 'other' } as never, ['strip-slide', 'other']).find(x => x.id === 'strip-slide')!;
    const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(200.5, lines), fps: FPS, measure: STAND_IN_MEASURE });
    const last = p.units.at(-1)!;
    assert.ok(last.gone <= 195 - MARGIN - F + 1e-6, `${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s`);
    for (const t of drawnFrames(195 - MARGIN, 196.5)) assert.deepEqual(boxesAt(p, t), []);
    // and it held until the bound's exit, not blank before
    assert.ok(last.exit >= 195 - MARGIN - F - 0.2 - 1e-6);
  }
});

test('strip-slide: nothing before 0 s or on the last frame; an option of the wrong kind draws the default look', () => {
  assert.deepEqual(trusted({ font: 'Comic', direction: 'diagonal', strips: 'many', offset: 0.5, slide: 9, outline: 1, key: true, hold: -1, size: 'big', colour: { word: 'not a colour!' } }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { direction: 'zoom' }), 2.5), boxesAt(planOf(lines), 2.5));
  const p = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(p, 10 - F), []);
  const q = planOf([line('a', 'right now', 0, 1, [0, 0.4])]);
  assert.deepEqual(boxesAt(q, -0.02), []);
  assert.ok(q.units[0].start >= 0 && q.units[0].start <= LEAD);
  void windowOf;
});
