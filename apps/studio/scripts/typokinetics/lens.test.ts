// lens's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/lens/options.ts';
import {
  boxesAt,
  CHANGES,
  fieldOpacity,
  FLOOR,
  GLOW_REACH,
  lensAt,
  lensGeom,
  plan,
  poseAt,
  SEP,
  settle,
  WHOLE,
  type LensGeom,
  type LensPose,
  type Pose,
  type StylePlan,
} from '../../src/typokinetics/lens/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region, TextBox } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the one member, eb5a69bdc272 (a magnifying glass over a faint field, the sentence building in
// small type on top, one word glowing green), is the default. The variants are the options' other far ends: a ring
// alone; a pill with no built line; a ring with a warm plain glow and no built line.
const VARIANTS = [{ lens: 'ring' }, { lens: 'pill', line: false }, { lens: 'ring', glow: '#ffd34d', line: false }];
conform('lens', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const REGIONS: Region[] = [REGION, { x: 810, y: 440, width: 300, height: 200 }, { x: 700, y: 300, width: 500, height: 300 }];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const name = (g: unknown) => JSON.stringify(g);
const manifestOf = (duration = 220, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next), or with no word times when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf(), fps = FPS) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, fps = FPS) => Array.from({ length: Math.max(0, Math.round((to - from) * fps)) }, (_, i) => from + i / fps);
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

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
  'the demo verse': verse(),
  'the demo chant': chant(),
};

/** The first drawn frame where every word of stop k is at full glow and the lens sits still on it. */
const arrivalOf = (p: StylePlan, k: number, fps = FPS): number => {
  const st = p.stops[k];
  for (const t of frames(Math.max(0, st.sung - 0.6), st.sung + 0.6, fps)) {
    const pose = poseAt(p, t);
    const mine = pose.words.filter(w => w.stop === k);
    const lens = pose.lens;
    if (mine.length === st.words.length && mine.every(w => w.level >= 1 - 1e-6) && lens && Math.abs(lens.cx - st.cx) < 0.5 && Math.abs(lens.cy - st.cy) < 0.5) return t;
  }
  return Infinity;
};
/** How long each word is readable on the drawn frames: at the sung level or brighter, its field whole. */
const readableFor = (p: StylePlan, fps = FPS, from = 0, to = 200): Map<string, number> => {
  const out = new Map<string, number>();
  for (const t of frames(from, to, fps))
    for (const w of poseAt(p, t).words)
      if (w.level >= p.o.sung - 1e-6 && w.opacity >= 0.9 * w.level - 1e-6) out.set(w.key, (out.get(w.key) ?? 0) + 1 / fps);
  return out;
};
/** The moments the glow arrives on the drawn frames: a frame where some word's glow passes a half on its way up. */
const glowArrivals = (p: StylePlan, from: number, to: number, fps = FPS, keyedOnly = false): number[] => {
  const out: number[] = [];
  let before = new Map<string, number>();
  for (const t of frames(from, to, fps)) {
    const now = new Map(
      poseAt(p, t)
        .words.filter(w => !keyedOnly || w.keyed)
        .map(w => [w.key, w.glow] as const),
    );
    if ([...now].some(([k, g]) => g >= 0.5 && (before.get(k) ?? 0) < 0.5)) out.push(t);
    before = now;
  }
  return out;
};
const perSecond = (times: number[]) => Math.max(0, ...times.map(a => times.filter(x => x >= a - 1e-9 && x < a + 1 - 1e-9).length));

for (const given of LOOKS)
  test(`lens ${name(given)}: on every fast case the lens is on each word, glowing in full, within 0.2 s of it being sung; every word is readable 0.25 s; lateness never grows`, () => {
    for (const fps of [24, 30, 60])
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const late: number[] = [];
        p.stops.forEach((st, k) => {
          const at = arrivalOf(p, k, fps);
          const label = `${fps} fps ${song}: the stop sung at ${st.sung.toFixed(2)}`;
          assert.ok(at - st.sung <= 0.2 + 1e-6 && at - st.sung >= -0.2 - 1e-6, `${label} glows in the lens at ${at.toFixed(3)} s`);
          late.push(at - st.sung);
        });
        // lateness never grows along a run: the last third of the stops are no later than the first third, to a frame
        const third = Math.max(1, Math.floor(late.length / 3));
        assert.ok(Math.max(...late.slice(-third)) <= Math.max(...late.slice(0, third)) + 1 / fps + 1e-6, `${fps} fps ${song}: lateness grows along the run`);
        // every word of the song has a stop, lit no more than 0.4 s before it is sung
        const sung = lines.flatMap(l => l.words.map(w => w.start));
        const lit = p.stops.flatMap(st => st.words.map(() => st.arrive));
        assert.equal(lit.length, sung.length, `${song}: not every word has a stop`);
        lit.forEach((a, i) => assert.ok(a >= sung[i] - 0.4 - 1e-6, `${song}: a word lit ${(sung[i] - a).toFixed(2)} s before it is sung`));
        const read = readableFor(p, fps, 0, endOf(lines));
        const count = p.fields.reduce((n, f) => n + f.words.length, 0);
        assert.equal(read.size, count, `${fps} fps ${song}: a word is never readable`);
        for (const [key, s] of read) assert.ok(s >= WHOLE - 1e-6, `${fps} fps ${song}: ${key} readable for ${s.toFixed(3)} s`);
      }
  });

test('lens: the glow arrives at most 3 times in any second, counted on the drawn frames, on every fast case and look, at 24, 30 and 60 fps; the key colour too', () => {
  // a need test: a lens that stops on every word as it is sung breaks the count on the fast verse
  const p0 = planOf(SONGS['one-word lines 0.2 s apart']);
  const naive: StylePlan = { ...p0, stops: p0.stops.map((st, k) => ({ ...st, field: 0, arrive: 1 + 0.2 * k, glide: 0.05, rise: 0.05, depart: 1 + 0.2 * (k + 1) - 0.05, fall: 0.05 })) };
  naive.fields = p0.fields.map(f => ({ ...f, from: 0.5, to: 6, fadeIn: 0, fadeOut: 0, first: true, last: true }));
  const one = { ...naive, fields: [{ ...naive.fields[0], words: naive.fields.flatMap(f => f.words) }] };
  assert.ok(perSecond(glowArrivals(one, 0, 6)) > CHANGES, `the count misses a glow on every word 0.2 s apart (${perSecond(glowArrivals(one, 0, 6))})`);
  for (const fps of [24, 30, 60])
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, REGION, manifestOf(), fps);
        const all = glowArrivals(p, 0, endOf(lines), fps);
        assert.ok(perSecond(all) <= CHANGES, `${fps} fps ${name(given)} ${song}: the glow arrives ${perSecond(all)} times in a second`);
        const keyed = glowArrivals(p, 0, endOf(lines), fps, true);
        assert.ok(perSecond(keyed) <= CHANGES, `${fps} fps ${name(given)} ${song}: the key colour arrives ${perSecond(keyed)} times in a second`);
        // stops are at least SEP apart
        for (let k = 1; k < p.stops.length; k++) assert.ok(p.stops[k].arrive - p.stops[k - 1].arrive >= SEP - 1e-6, `${song}: two arrivals ${(p.stops[k].arrive - p.stops[k - 1].arrive).toFixed(3)} s apart`);
      }
});

test('lens: a word goes faint, then glow, then the sung level, and these are clearly apart; it changes brightness at most 3 times in any second', () => {
  for (const given of [...LOOKS, { faint: 0.5, sung: 0.45 }, { faint: 0.1, sung: 0.99 }]) {
    const o = settle(optionsOf(given));
    assert.ok(o.sung - o.faint >= 0.2 - 1e-9 && 1 - o.sung >= 0.15 - 1e-9, `${name(given)}: faint ${o.faint}, sung ${o.sung}`);
  }
  const p = planOf(verse());
  const levels = new Map<string, number[]>();
  for (const t of frames(15, 50)) for (const w of poseAt(p, t).words) levels.set(w.key, [...(levels.get(w.key) ?? []), w.level]);
  for (const [key, ls] of levels) {
    // the brightness steps (faint → glow → sung) of a word: never back to faint, never lit twice
    let changes = 0;
    for (let i = 1; i < ls.length; i++) if (Math.abs(ls[i] - ls[i - 1]) > 1e-6 && (i === 1 || Math.abs(ls[i - 1] - ls[i - 2]) <= 1e-6)) changes++;
    assert.ok(changes <= 2, `${key} changes brightness ${changes} times`);
    assert.ok(ls.at(-1)! >= p.o.faint - 1e-6);
  }
});

/** The lens's reach at rest, frame pixels: the outline's box and the handle's, each grown by half the stroke. */
const lensBoxes = (lens: { cx: number; cy: number; geom: LensGeom }): TextBox[] => {
  const g = lens.geom;
  const out: TextBox[] = [{ x: lens.cx - g.a - g.sw / 2, y: lens.cy - g.b - g.sw / 2, w: 2 * g.a + g.sw, h: 2 * g.b + g.sw, text: 'lens' }];
  if (g.handle) {
    const h = g.handle;
    const r = h.hw / 2 + g.sw / 2;
    // the handle beyond the ring
    const x0 = Math.max(h.x0, h.x0 + 0.5 * (h.x1 - h.x0));
    const y0 = Math.max(h.y0, h.y0 + 0.5 * (h.y1 - h.y0));
    out.push({ x: lens.cx + Math.min(x0, h.x1) - r, y: lens.cy + Math.min(y0, h.y1) - r, w: Math.abs(h.x1 - x0) + 2 * r, h: Math.abs(h.y1 - y0) + 2 * r, text: 'handle' });
  }
  return out;
};
const hits = (a: TextBox, b: TextBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Whether the outline's inner edge clears a text box's corners: the lens never covers its own word. */
const clears = (kind: string, cx: number, cy: number, g: LensGeom, box: TextBox) => {
  const ia = g.a - g.sw / 2;
  const ib = g.b - g.sw / 2;
  const corners = [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x, box.y + box.h],
    [box.x + box.w, box.y + box.h],
  ];
  return corners.every(([x, y]) => (kind === 'pill' ? Math.abs(x - cx) <= ia && Math.abs(y - cy) <= ib : ((x - cx) / ia) ** 2 + ((y - cy) / ib) ** 2 <= 1 + 1e-9));
};

test('lens: at rest the lens rings its own words with room and never reaches another word, nor does its handle; a lens drawn tight to the word would fail', () => {
  // a need test: an outline drawn on the word's own box covers its corners
  const tight: LensGeom = { a: 50, b: 20, sw: 3, ext: { l: 50, r: 50, t: 20, b: 20 } };
  assert.ok(!clears('ring', 0, 0, tight, { x: -50, y: -20, w: 100, h: 40, text: 'x' }), 'the check misses a tight lens');
  for (const region of REGIONS)
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, region);
        p.stops.forEach((st, k) => {
          const t = st.arrive + 1 / FPS;
          if (t >= Math.min(st.depart, p.fields[st.field].to)) return;
          const pose = poseAt(p, t);
          const lens = pose.lens!;
          assert.ok(lens && !lens.moving, `${song}: no lens at rest on the stop at ${st.arrive}`);
          const f = p.fields[st.field];
          for (const [i, w] of f.words.entries()) {
            const box = { x: w.x, y: w.y, w: w.w, h: w.h, text: w.text };
            if (w.stop === k) assert.ok(clears(p.o.lens, lens.cx, lens.cy, lens.geom, box), `${name(given)} ${song}: the lens covers its own word "${w.text}"`);
            else for (const lb of lensBoxes(lens)) assert.ok(!hits(lb, box), `${name(given)} ${song} ${region.width}×${region.height}: the ${lb.text} reaches "${w.text}" (${i})`);
          }
        });
      }
});

test('lens: the lens, its handle, the glow and the built line stay inside the region (the demo region, 300 × 200 and 500 × 300), at every frame', () => {
  const songs = { ...SONGS, 'a 20-word line': [line('long', 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 1, 9, Array.from({ length: 20 }, (_, i) => 1 + 0.4 * i))] };
  for (const region of REGIONS)
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(songs)) {
        const p = planOf(lines, given, region);
        const inside = (b: TextBox, what: string, t: number) =>
          assert.ok(
            b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
            `${name(given)} ${song} ${region.width}×${region.height}: the ${what} leaves the region at ${t.toFixed(2)} s`,
          );
        for (const t of frames(0, endOf(lines), 15)) {
          const pose = poseAt(p, t);
          if (pose.lens) for (const b of lensBoxes(pose.lens)) inside(b, b.text, t);
          for (const w of pose.words) {
            const r = w.glow > 0 ? GLOW_REACH * w.size : 0;
            inside({ x: w.x - r, y: w.y - r, w: w.w + 2 * r, h: w.h + 2 * r, text: w.text }, `glow of "${w.text}"`, t);
          }
          for (const b of pose.built) inside(b, `built word "${b.text}"`, t);
        }
      }
});

test('lens: the field is the line in reading order, its words a readable size (the floor kept), one field at a time; the numbers on the demo verse', () => {
  for (const region of REGIONS)
    for (const given of LOOKS)
      for (const [song, lines] of Object.entries(SONGS)) {
        const p = planOf(lines, given, region);
        const short = Math.min(region.width, region.height);
        for (const f of p.fields) {
          assert.ok(f.size >= FLOOR * short - 1e-6, `${name(given)} ${song} ${region.width}×${region.height}: a field at ${f.size.toFixed(1)} px`);
          // reading order: each word right of the one before in its row, or in a row below
          for (let i = 1; i < f.words.length; i++) {
            const [a, b] = [f.words[i - 1], f.words[i]];
            assert.ok(b.y > a.y + 1e-6 || (Math.abs(b.y - a.y) < 1e-6 && b.x > a.x), `${song}: "${b.text}" is out of reading order`);
          }
          // the words are the lines' own, in order
          const own = lines.filter(l => f.lineIds.includes(l.id)).flatMap(l => l.text.split(/\s+/).filter(Boolean));
          assert.ok(own.join(' ').includes(f.words.map(w => w.text).join(' ')), `${song}: the field "${f.words.map(w => w.text).join(' ')}" is not its lines' words`);
          if (p.o.line) for (const b of f.built) assert.ok(b.h / 1.05 >= FLOOR * short - 1e-6, `${song}: built line at ${b.h}`);
        }
        for (let i = 1; i < p.fields.length; i++) assert.ok(p.fields[i].from >= p.fields[i - 1].to - 1e-9, `${song}: two fields at once at ${p.fields[i].from}`);
      }
  // the numbers on the demo verse, the right half of the frame
  const p = planOf(verse());
  const sizes = p.fields.map(f => f.size / 960).sort((a, b) => a - b);
  const counts = p.fields.map(f => f.words.length);
  const median = sizes[Math.floor(sizes.length / 2)];
  console.log(`demo verse: ${p.fields.length} fields, ${Math.min(...counts)}-${Math.max(...counts)} words a field; size ${(median * 100).toFixed(1)} % of the shorter side (median), ${(sizes[0] * 100).toFixed(1)} % (least); ${p.stops.length} stops for ${counts.reduce((a, b) => a + b, 0)} words`);
  assert.ok(sizes[0] >= 0.06, `the least field size is ${(sizes[0] * 100).toFixed(1)} %`);
});

test('lens: the built line sits at the top, small but over the floor, never over the field, its words arriving in place as they are sung and gone with the field; off when line is false', () => {
  for (const region of REGIONS) {
    const p = planOf(verse(), {}, region);
    for (const f of p.fields) {
      const top = Math.min(...f.words.map(w => w.y));
      for (const b of f.built) assert.ok(b.y + b.h <= top - 1e-6, `"${b.text}" of the built line reaches the field`);
      const rows = new Set(f.built.map(b => b.y.toFixed(3)));
      assert.ok(rows.size <= 2, 'more than two rows in the built line');
      // the lens at rest never reaches the built line
      for (const k of f.stops) {
        const st = p.stops[k];
        const g = lensGeom(p.o.lens, st.tw, st.th, st.size);
        for (const lb of lensBoxes({ cx: st.cx, cy: st.cy, geom: g })) for (const b of f.built) assert.ok(!hits(lb, b), `the lens reaches the built word "${b.text}"`);
      }
    }
    // a built word shows from its stop's arrival, in one place, only while its field shows
    for (const t of frames(15, 50, 10)) {
      const pose = poseAt(p, t);
      for (const b of pose.built) {
        const f = pose.field!;
        const placed = f.built.find(x => x.text === b.text && Math.abs(x.x - b.x) < 1e-9 && Math.abs(x.y - b.y) < 1e-9);
        assert.ok(placed && t >= p.stops[placed.stop].arrive - 1e-9, `"${b.text}" in the built line before it is sung`);
      }
    }
  }
  const off = planOf(verse(), { line: false });
  for (const t of frames(15, 50, 10)) assert.deepEqual(poseAt(off, t).built, []);
  // with the line off the field takes the room it had
  assert.ok(Math.max(...off.fields.map(f => f.size)) >= Math.max(...planOf(verse()).fields.map(f => f.size)) - 1e-6);
});

test('lens: in a held note the lens waits on the last word; a slow line stays on screen while sung; in a long gap nothing is left; the lens glides between words', () => {
  for (const given of LOOKS) {
    const held = [line('h', 'hold this note', 1, 5, [1, 1.4, 1.8]), line('n', 'and then the next', 30, 33, [30, 30.6, 31.2, 31.8])];
    const p = planOf(held, given);
    const at = lensAt(p, 2.2)!;
    for (const t of frames(2.2, 5)) {
      const l = lensAt(p, t);
      assert.ok(l && Math.abs(l.cx - at.cx) < 1e-6 && Math.abs(l.cy - at.cy) < 1e-6, `${name(given)}: the lens wanders at ${t.toFixed(2)} s`);
    }
    for (const t of frames(1.2, 5)) assert.ok(boxesAt(p, t).length, `${name(given)}: nothing of the held line at ${t.toFixed(2)} s`);
    for (const t of frames(7.5, 29.3)) {
      const pose = poseAt(p, t);
      assert.ok(!pose.field && !pose.lens && !pose.built.length, `${name(given)}: left over at ${t.toFixed(2)} s, in the gap`);
    }
    // between two stops the lens moves, from one to the other, and is still on each
    const q = planOf(SONGS['an ordinary verse (lines 0.55-1.2 s apart)'], given);
    const [a, b] = [q.stops[0], q.stops[1]];
    const mid = lensAt(q, b.arrive - b.glide / 2)!;
    assert.ok(mid.moving && Math.hypot(mid.cx - a.cx, mid.cy - a.cy) > 1 && Math.hypot(mid.cx - b.cx, mid.cy - b.cy) > 1, `${name(given)}: the lens does not glide`);
  }
});

test("lens: a part's last field is gone before the next line of another part, less 0.2 s and a frame (splitByScore, three room sizes); with an empty manifest.lyrics it holds", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + 0.2;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'lens', chorus: 'other' } as never, ['lens', 'other']);
      const mine = parts.find(x => x.id === 'lens')!;
      const p = planOf(mine.lines, given, REGION, manifestOf(20, lines));
      const f = p.fields.find(x => x.lineIds.includes('v1'))!;
      const bound = chorus - 0.2 - 1 / FPS;
      const last = p.stops[f.stops.at(-1)!];
      assert.ok(f.to <= bound + 1e-6 || f.to <= last.arrive + WHOLE + 1 / FPS + 1e-6, `room ${room} ${name(given)}: drawn until ${f.to.toFixed(2)} s, past ${bound.toFixed(2)}`);
      const read = readableFor(p, FPS, 0, 6);
      for (const [key, s] of read) if (key.startsWith(f.id)) assert.ok(s >= WHOLE - 1e-6, `room ${room}: ${key} readable ${s.toFixed(2)} s`);
      for (const t of frames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `room ${room} ${name(given)}: drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(f.to <= bound + 1e-6);
      // the field of the next verse line does not show before 0.2 s ahead of its line
      const g = p.fields.find(x => x.lineIds.includes('v2'))!;
      assert.ok(g.from >= chorus + 2 - 0.2 - 1e-6, `room ${room}: the next field shows at ${g.from.toFixed(2)} s`);
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.fields.find(x => x.lineIds.includes('v1'))!.to > bound);
    }
});

test('lens: edge cases: a one-word line, a one-letter word (the lens keeps a least size), a 2 s word, a 20-word line in screens, an empty line, no word times, Telugu and Japanese, overlapping lines', () => {
  for (const given of LOOKS) {
    const o = settle(optionsOf(given));
    // a one-letter word: the lens is still a lens, not a dot
    const p1 = planOf([line('a', 'I', 2, 3, [2])], given);
    const st = p1.stops[0];
    const g = lensGeom(o.lens, st.tw, st.th, st.size);
    assert.ok(g.a >= 0.75 * st.size && g.b >= 0.6 * st.size, `${name(given)}: a one-letter word's lens is ${g.a.toFixed(1)} × ${g.b.toFixed(1)} at size ${st.size.toFixed(1)}`);
    assert.equal(boxesAt(p1, 2.5)[0]?.text, 'I');
    // a 2 s word glows the whole time it is sung
    const p2 = planOf([line('a', 'forever and', 1, 4, [1, 3.2])], given);
    for (const t of frames(1.05, 2.85)) assert.equal(poseAt(p2, t).words.find(w => w.text === 'forever')?.level, 1, `${name(given)}: the held word dims at ${t.toFixed(2)}`);
    // a 20-word line splits into screens, each a readable size
    const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
    const p3 = planOf([line('l', twenty, 1, 9, Array.from({ length: 20 }, (_, i) => 1 + 0.4 * i))], given);
    assert.ok(p3.fields.length >= 2, `${name(given)}: a 20-word line in one field`);
    assert.equal(p3.fields.flatMap(f => f.words.map(w => w.text)).join(' '), twenty);
    for (const f of p3.fields) assert.ok(f.words.length <= 9 && f.size >= 0.06 * 960, `${name(given)}: a screen of ${f.words.length} words at ${f.size.toFixed(1)}`);
    // an empty line draws nothing and breaks nothing
    const p4 = planOf([line('e', '', 1, 2), line('a', 'after it', 2, 3, [2, 2.5])], given);
    assert.equal(p4.fields.length, 1);
    // no word times: the words are spread over the line's time
    const p5 = planOf([line('a', 'spread these four words', 2, 6)], given);
    assert.deepEqual(
      p5.stops.map(s => +s.sung.toFixed(3)),
      [2, 3, 4, 5],
    );
    // Telugu and Japanese words are drawn whole
    const p6 = planOf([line('te', 'మనసు 心 love', 1, 4, [1, 2, 3])], given);
    assert.deepEqual(boxesAt(p6, 3.5).map(b => b.text).slice(0, 3), ['మనసు', '心', 'love']);
    // overlapping lines: one field at a time, each line's words shown
    const p7 = planOf([line('a', 'the first of two lines', 1, 4, [1, 1.6, 2.2, 2.8, 3.4]), line('b', 'the second one comes early', 3, 6, [3, 3.6, 4.2, 4.8, 5.4])], given);
    for (const t of frames(0, 8)) assert.ok(new Set(poseAt(p7, t).words.map(w => w.key.split('-')[0])).size <= 1);
    assert.equal(p7.stops.reduce((n, st) => n + st.words.length, 0), 10);
  }
});

test('lens: the busiest frame of the demo verse draws few elements; the options give different plans; the same lines give the same plan', () => {
  const p = planOf(verse());
  let most = 0;
  for (const t of frames(15, 49)) {
    const pose = poseAt(p, t);
    const lensParts = pose.lens ? (pose.lens.geom.handle ? 2 : 1) : 0;
    most = Math.max(most, pose.words.length + pose.built.length + lensParts);
  }
  console.log(`busiest frame of the demo verse: ${most} elements`);
  assert.ok(most <= 30, `${most} elements on one frame`);
  const shapes = LOOKS.map(g => JSON.stringify(planOf(verse(), g).stops.map(s => lensGeom(settle(optionsOf(g)).lens, s.tw, s.th, s.size).ext)));
  assert.ok(new Set(shapes).size >= 3, 'the lens shapes do not differ');
  assert.deepEqual(JSON.stringify(planOf(verse())), JSON.stringify(planOf(verse())));
});

// ---------------------------------------------------------------------------------------------------------------
// The lens and the glow on the drawn frames of the whole demo song

/** The whole demo song (200.5 s): each line's start, end, word times, marked words and its words' letter counts; the
 * words are stand-ins of those lengths, each sung until the next starts (the last until its line ends). */
const DEMO: [number, number, number[], number[], number[]][] = [[0.02,1.21,[0.02,0.7],[0],[4,3]],[2.04,3.05,[2.04,2.66],[0],[4,3]],[4.04,4.88,[4.04,4.66],[0],[3,3]],[6.02,6.74,[6.02,6.64],[0],[5,3]],[8,9.07,[8,8.68],[0],[4,3]],[9.78,10.95,[9.78,10.66],[0],[4,3]],[12.03,12.95,[12.03,12.68],[0],[3,3]],[13.78,16.04,[13.78,14,14.56],[2],[3,6,8]],[16.04,16.56,[16.04,16.4],[0],[7,3]],[16.56,17.04,[16.56,16.84],[0],[4,3]],[17.04,17.82,[17.04,17.34,17.44,17.52],[0],[5,2,1,6]],[18.04,18.84,[18.04,18.26,18.54],[0,2],[6,2,5]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[5],[2,3,6,2,3,5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[3],[5,3,1,3,4]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[4],[1,5,4,3,5]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[1,4],[1,4,3,3,8]],[22.86,23.98,[22.86,22.96,23.26,23.4],[2,3],[1,4,6,9]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[1],[1,7,2,4,6]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[2],[3,1,5,2,3,4]],[26.04,26.82,[26.04,26.46],[0],[8,9]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[2],[1,3,8,4,3,5]],[27.88,28.32,[27.88],[0],[7]],[28.32,28.94,[28.32,28.44,28.57],[1,2],[3,5,6]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[1],[1,8,2,1,7]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[3],[3,3,4,7,5]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[5],[2,3,4,6,3,6]],[31.84,32.84,[31.84,31.94,32.2,32.54],[2,3],[1,5,5,5]],[32.84,33.34,[32.84,32.9,33.08],[2],[1,5,5]],[33.34,33.88,[33.34,33.4,33.5],[2],[1,5,5]],[33.88,34.86,[33.88,34.04,34.34,34.47],[1,3],[1,5,5,4]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[5],[3,1,4,2,3,5]],[36.04,36.83,[36.04,36.34],[0,1],[6,7]],[36.83,37.94,[36.83,37.04,37.59],[1],[2,13,4]],[37.94,38.83,[37.94,38.2,38.46],[0,1],[5,9,8]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[1,4],[1,5,4,2,5]],[39.83,40.72,[39.83,39.96,40.28,40.4],[3],[1,6,3,6]],[40.72,41.94,[40.72,40.94,41.08,41.45],[2],[4,1,10,5]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[4],[1,6,4,2,4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[5],[5,2,6,4,3,5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[1,3],[6,6,3,4]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[4],[3,3,3,3,7]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[4,5],[2,3,3,5,5,8]],[46.71,47.82,[46.71,46.9,47.02,47.2],[3],[4,3,6,9]],[47.82,48.84,[47.82,48,48.54],[2],[3,7,5]],[48.84,49.82,[48.84,49.01,49.54],[2],[3,7,6]],[49.82,50.82,[49.82,49.98,50.46],[2],[5,8,5]],[50.82,52.06,[50.82,50.94,51.04,51.56],[3],[4,3,5,7]],[52.06,52.82,[52.06,52.16,52.44,52.54],[3],[3,5,3,3]],[52.82,53.94,[52.82,52.94,53.04,53.34,53.54],[2,4],[4,3,3,2,4]],[53.94,54.86,[53.94,54.1,54.42],[1,2],[3,6,8]],[54.86,55.78,[54.86,54.94,55,55.44,55.66],[3,4],[3,3,8,3,4]],[55.78,56.84,[55.78,56,56.54],[2],[3,7,5]],[56.84,57.82,[56.84,57.01,57.56],[2],[3,7,6]],[57.82,58.82,[57.82,57.98,58.45],[2],[5,8,5]],[58.82,60.02,[58.82,58.94,59.04,59.54],[3],[4,3,5,7]],[60.14,60.82,[60.14,60.3,60.44,60.54],[3],[3,5,3,3]],[60.82,61.92,[60.82,60.92,61.04,61.32,61.56],[2,4],[4,3,3,2,4]],[61.92,62.86,[61.92,62.09,62.32],[1,2],[3,6,8]],[62.86,63.84,[62.86,62.94,63.09,63.44,63.66],[3,4],[3,3,8,3,4]],[64.02,64.81,[64.02,64.65],[0],[4,3]],[66.03,66.8,[66.03,66.65],[0],[4,3]],[68.04,68.78,[68.04,68.66],[0],[3,3]],[70.02,70.72,[70.02,70.64],[0],[5,3]],[72.04,72.8,[72.04,72.64],[0],[4,3]],[74.02,74.81,[74.02,74.68],[0],[4,3]],[76.03,76.74,[76.03,76.66],[0],[3,3]],[77.76,79.75,[77.76,78.02,78.54],[2],[3,6,8]],[79.75,80.84,[79.75,80.56],[0,1],[13,3]],[80.84,81.94,[80.84,80.94,81.08,81.52],[2],[3,3,9,5]],[81.94,82.84,[81.94,82.04,82.3,82.42,82.52],[4],[1,6,2,3,4]],[82.84,83.86,[82.84,82.94,83.02,83.2,83.38,83.47],[5],[3,1,4,3,3,6]],[83.86,84.84,[83.86,84.28,84.44,84.5],[0,3],[4,2,3,6]],[84.84,85.9,[84.84,84.95,85,85.33,85.54],[2],[2,3,6,2,6]],[85.9,86.92,[85.9,86.02,86.22,86.3,86.5],[4],[4,7,1,3,6]],[86.92,87.75,[86.92,87.04,87.34,87.47],[1,3],[3,4,4,6]],[87.75,88.78,[87.75,88.26,88.66],[0],[10,6,2]],[88.78,89.92,[88.78,88.92,89,89.34,89.44,89.54],[2],[4,3,6,2,3,5]],[89.92,90.74,[89.92,90,90.3,90.44,90.48],[4],[1,5,4,1,6]],[90.74,91.92,[90.74,90.94,91.02,91.28,91.4],[4],[3,1,8,3,5]],[91.92,92.8,[91.92,92.02,92.22,92.42,92.5],[1],[2,6,2,3,6]],[92.8,93.92,[92.8,92.92,93.02,93.34,93.42,93.54],[2],[4,1,6,2,3,5]],[93.92,95.06,[93.92,94.04,94.21,94.4,94.5],[1],[2,6,2,4,7]],[95.06,95.66,[95.06,95.32,95.4],[0,2],[5,3,5]],[95.66,96.82,[95.66,95.76,96.08,96.34,96.58],[2,3,4],[2,4,4,6,4]],[96.82,97.81,[96.82,96.95,97.02,97.2,97.52],[2],[3,3,5,4,6]],[97.81,98.84,[97.81,98.02,98.26,98.42,98.5],[1,2],[1,4,4,3,6]],[98.84,99.62,[98.84,98.94,99.04,99.28],[2,3],[3,1,6,5]],[99.88,100.82,[99.88,99.98,100.22,100.45],[1,2],[3,5,6,4]],[100.82,101.75,[100.82,100.92,101.04,101.18,101.4],[2,4],[3,3,3,3,7]],[101.75,102.62,[101.75,101.86,101.97,102.32,102.42],[2,4],[3,1,7,1,7]],[102.72,103.76,[102.72,102.92,103.04,103.22,103.32,103.44],[3,4,5],[3,3,3,6,3,4]],[103.76,104.78,[103.76,103.85,104.06,104.22,104.33,104.52],[2],[2,7,5,2,2,5]],[104.78,105.82,[104.78,104.92,105.02,105.2,105.52],[2],[4,3,4,3,4]],[105.82,106.84,[105.82,105.92,106.02,106.28,106.42],[2],[3,3,4,4,5]],[106.84,107.78,[106.84,106.95,107.32,107.42,107.54],[4],[3,4,2,3,4]],[107.78,108.84,[107.78,107.92,108.02,108.28,108.42],[2],[6,3,4,4,7]],[108.84,109.84,[108.84,109.04,109.32,109.44],[1],[3,4,3,6]],[109.84,110.8,[109.84,109.9,110.07,110.44,110.57],[2],[3,3,8,3,3]],[110.8,111.28,[110.8,110.9],[1],[3,7]],[111.28,111.84,[111.28,111.38,111.48],[2],[3,2,7]],[111.84,112.82,[111.84,112,112.34],[2],[3,7,5]],[112.82,113.82,[112.82,113,113.34],[2],[3,7,6]],[113.82,114.8,[113.82,114,114.45],[2],[5,8,5]],[114.8,115.92,[114.8,114.94,115.04,115.57],[3],[4,3,5,7]],[116.07,116.82,[116.07,116.17,116.44,116.54],[3],[3,5,3,3]],[116.82,117.92,[116.82,116.94,117.04,117.34,117.56],[2,4],[4,3,3,2,4]],[117.92,118.86,[117.92,118.08,118.44],[1,2],[3,6,8]],[118.86,119.78,[118.86,118.96,119.06,119.44,119.64],[3,4],[3,3,8,3,4]],[119.78,120.84,[119.78,120,120.52],[2],[3,7,5]],[120.84,121.82,[120.84,121,121.54],[2],[3,7,6]],[121.82,122.8,[121.82,122,122.44],[2],[5,8,5]],[122.8,123.92,[122.8,122.94,123.04,123.52],[3],[4,3,5,7]],[124.06,124.8,[124.06,124.12,124.44,124.56],[3],[3,5,3,3]],[124.8,125.92,[124.8,124.94,125.04,125.44,125.56],[2,4],[4,3,3,2,4]],[125.92,126.84,[125.92,126.09,126.31],[1,2],[3,6,8]],[126.84,127.88,[126.84,126.96,127.06,127.44,127.66],[3,4],[3,3,8,3,4]],[128,129.07,[128,128.68],[0],[4,3]],[130,131.08,[130,130.68],[0],[4,3]],[131.94,133.08,[131.94,132.68],[0],[3,3]],[134.02,135.07,[134.02,134.68],[0],[5,3]],[136.04,137.07,[136.04,136.74],[0],[4,3]],[137.99,138.68,[137.99,138.54],[0],[4,3]],[139.79,140.69,[139.79,140.05],[0],[3,3]],[141.8,143.9,[141.8,142.04,142.5],[2],[3,6,8]],[143.9,144.8,[143.9,143.96,144.02,144.36,144.47,144.58],[2],[3,3,5,3,3,5]],[144.8,145.85,[144.8,144.9,145,145.34,145.46,145.58],[2],[3,3,5,3,3,5]],[145.85,146.84,[145.85,145.92,146.08,146.34,146.42,146.52],[2],[3,3,4,2,3,5]],[146.84,147.8,[146.84,146.94,147.04,147.31,147.4,147.5],[2],[4,4,5,2,3,6]],[147.8,148.36,[147.8,147.94,148.04],[1,2],[3,3,7]],[148.36,148.88,[148.36,148.46],[0,1],[3,7]],[148.88,149.35,[148.88,149.06],[0,1],[3,7]],[149.35,149.86,[149.35,149.6],[0,1],[3,4]],[149.86,150.84,[149.86,149.92,150.06,150.34,150.42,150.56],[5],[3,3,4,2,4,4]],[150.84,151.84,[150.84,150.96,151.04,151.2,151.3,151.52],[2,5],[2,1,4,2,2,5]],[151.84,152.84,[151.84,151.92,152.06,152.2,152.3,152.56],[5],[1,5,4,2,2,5]],[152.84,153.82,[152.84,152.9,153.06,153.2,153.3,153.42],[5],[1,5,4,2,2,5]],[153.82,154.84,[153.82,153.92,154.04,154.35,154.54],[2,3],[3,3,5,3,7]],[154.84,155.73,[154.84,154.9,155,155.23],[2,3],[2,3,5,8]],[155.73,156.94,[155.73,156,156.3,156.4,156.5],[1,4],[2,6,3,3,6]],[156.94,157.92,[156.94,157.04,157.3,157.4,157.5],[1,4],[3,6,3,6,5]],[157.92,158.86,[157.92,158.06,158.33],[1,2],[3,6,8]],[158.86,159.33,[158.86,158.94,159.1],[2],[3,4,7]],[159.33,160.33,[159.33,159.96,160.08],[0,1,2],[7,2,4]],[161.84,162.84,[161.84,162.02,162.52],[2],[3,7,5]],[162.84,163.84,[162.84,163.01,163.54],[2],[3,7,6]],[163.84,164.8,[163.84,163.98,164.44],[2],[5,8,5]],[164.8,166.06,[164.8,164.94,165.04,165.54],[3],[4,3,5,7]],[166.06,166.82,[166.06,166.16,166.44,166.54],[3],[3,5,3,3]],[166.82,167.94,[166.82,166.92,167.04,167.42,167.54],[2,4],[4,3,3,2,4]],[167.94,168.86,[167.94,168.08,168.32],[1,2],[3,6,8]],[168.86,169.78,[168.86,168.96,169.06,169.47,169.64],[3,4],[3,3,8,3,4]],[169.78,170.82,[169.78,170,170.54],[2],[3,7,5]],[170.82,171.82,[170.82,171.02,171.56],[2],[3,7,6]],[171.82,172.82,[171.82,171.98,172.44],[2],[5,8,5]],[172.82,173.97,[172.82,172.94,173.04,173.54],[3],[4,3,5,7]],[174.08,174.82,[174.08,174.18,174.44,174.54],[3],[3,5,3,3]],[174.82,175.97,[174.82,174.94,175.04,175.42,175.54],[2,4],[4,3,3,2,4]],[175.97,176.86,[175.97,176.06,176.32],[1,2],[3,6,8]],[176.86,177.88,[176.86,176.96,177.06,177.47,177.66],[3,4],[3,3,8,3,4]],[178.02,179.07,[178.02,178.68],[0],[4,3]],[180.04,181.07,[180.04,180.7],[0],[4,3]],[182.04,182.94,[182.04,182.64],[0],[3,3]],[184.04,184.81,[184.04,184.62],[0],[5,3]],[186,187.07,[186,186.7],[0],[4,3]],[188.02,189.07,[188.02,188.7],[0],[4,3]],[190.05,190.94,[190.05,190.64],[0],[3,3]],[191.76,198.53,[191.76,192.02,192.48],[2],[3,6,8]],[199.56,200.49,[199.56,199.8,200.04],[0,1,2],[2,3,7]]];
const STAND_IN = 'abcdefghijklmnopqrstuvwxyz';
const demoSong = (): LyricLine[] =>
  DEMO.map(([start, end, times, marks, lengths], i) => {
    const texts = lengths.map((n, k) => STAND_IN.slice((i + k) % 7, ((i + k) % 7) + n));
    return line(`s${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '));
  });
const DEMO_REGION: Region = { x: 876, y: 0, width: 1012, height: 1080 };
const DEMO_LOOKS: Record<string, unknown>[] = [{}, { lens: 'ring' }, { lens: 'pill', line: false }];
/** Whether a word's letters (its box across, 0.4 of its size above and below its middle) are inside the lens outline. */
const insideLens = (lens: LensPose, w: { x: number; y: number; w: number; h: number; size: number }) => {
  const { cx, cy, geom: g } = lens;
  const my = w.y + w.h / 2;
  const corners = [
    [w.x, my - 0.4 * w.size],
    [w.x + w.w, my - 0.4 * w.size],
    [w.x, my + 0.4 * w.size],
    [w.x + w.w, my + 0.4 * w.size],
  ];
  return corners.every(([x, y]) => (lens.kind === 'pill' ? Math.abs(x - cx) <= g.a + 1e-6 && Math.abs(y - cy) <= g.b + 1e-6 : ((x - cx) / g.a) ** 2 + ((y - cy) / g.b) ** 2 <= 1 + 1e-9));
};
/** The lens is seen from this opacity: a word "inside the lens" is inside a lens drawn at least this strong. */
const SEEN_AT = 0.5;
type Sweep = { drawn: number; glowOutside: string[]; lensOnFaint: string[]; lensEarly: string[]; moving: number; never: string[]; inside: number[] };
/**
 * Every drawn frame of a song, counted: frames where a word at glow 0.5 or more is outside the lens (or there is no
 * lens); where the lens is above 0.1 with no word above 0.35; where it is above 0.5 on a field whose first word is more
 * than 0.2 s from being sung; frames with the lens in transit; and, for each word, the share of its sung span it spends
 * inside a lens drawn at SEEN_AT or more (the words it never is).
 */
const sweep = (p: StylePlan, lines: LyricLine[], fps: number, poseOf: (t: number) => Pose = t => poseAt(p, t)): Sweep => {
  const out: Sweep = { drawn: 0, glowOutside: [], lensOnFaint: [], lensEarly: [], moving: 0, never: [], inside: [] };
  // each field word's sung span, in order
  const spans: [number, number][] = [];
  let last = -Infinity;
  for (const l of [...lines].filter(x => x.text.trim()).sort((a, b) => a.start - b.start)) for (const w of l.words) spans.push([(last = Math.max(last, w.start)), w.end]);
  const span = new Map<string, [number, number]>();
  let i = 0;
  for (const f of p.fields) f.words.forEach((_, k) => span.set(`${f.id}-${k}`, spans[i++]));
  assert.equal(i, spans.length, 'the field words are not the song words');
  const seen = new Map<string, { tot: number; in: number }>();
  const end = Math.max(...lines.map(l => l.end)) + 2;
  for (const t of frames(0, end, fps)) {
    const pose = poseOf(t);
    if (!pose.field) continue;
    out.drawn++;
    const lens = pose.lens;
    const at = `${t.toFixed(3)} s`;
    if (lens?.moving) out.moving++;
    for (const w of pose.words) if (w.glow >= 0.5 && !(lens && insideLens(lens, w))) out.glowOutside.push(`${w.key} at ${at}`);
    const brightest = Math.max(0, ...pose.words.map(w => w.opacity));
    if (lens && lens.opacity > 0.1 && brightest <= 0.35) out.lensOnFaint.push(at);
    const first = p.stops[pose.field.stops[0]];
    if (lens && lens.opacity > 0.5 && first.sung - t > 0.2 + 1e-9) out.lensEarly.push(at);
    pose.field.words.forEach((_, k) => {
      const key = `${pose.field!.id}-${k}`;
      const [s, e] = span.get(key)!;
      if (t < s - 1e-9 || t >= Math.max(e, s + 1 / fps) - 1e-9) return;
      const w = pose.words.find(x => x.key === key);
      const r = seen.get(key) ?? { tot: 0, in: 0 };
      r.tot++;
      if (lens && w && lens.opacity >= SEEN_AT && insideLens(lens, w)) r.in++;
      seen.set(key, r);
    });
  }
  for (const [key, r] of seen) {
    out.inside.push(r.in / r.tot);
    if (!r.in) out.never.push(key);
  }
  return out;
};
const sweeps = new Map<string, { p: StylePlan; s: Sweep }>();
const demoSweep = (given: Record<string, unknown>, fps: number) => {
  const key = `${name(given)} ${fps}`;
  if (!sweeps.has(key)) {
    const lines = demoSong();
    const p = planOf(lines, given, DEMO_REGION, manifestOf(200.5, lines), fps);
    sweeps.set(key, { p, s: sweep(p, lines, fps) });
  }
  return sweeps.get(key)!;
};
const DEMO_FPS = [24, 30, 60];

test('lens: on the whole demo song (24, 30 and 60 fps, magnifier, ring and pill) every word at glow 0.5 or more is inside the lens outline; a glow that lags the lens fails', () => {
  // a need test: the glow falling over the whole glide (the lens long gone before the word is back to the sung level)
  const { p } = demoSweep({}, 30);
  const lagging: StylePlan = { ...p, stops: p.stops.map((st, k) => ({ ...st, fall: p.stops[k + 1]?.field === st.field ? Math.max(0.3, p.stops[k + 1].glide) : st.fall })) };
  assert.ok(sweep(lagging, demoSong(), 30).glowOutside.length > 0, 'the count misses a glow left behind by the lens');
  for (const given of DEMO_LOOKS)
    for (const fps of DEMO_FPS) {
      const { s } = demoSweep(given, fps);
      assert.deepEqual(s.glowOutside.slice(0, 5), [], `${fps} fps ${name(given)}: ${s.glowOutside.length} lit words outside the lens`);
    }
});

test('lens: on the whole demo song no frame has the lens above 0.1 with no word above 0.35, nor above 0.5 on a field whose first word is more than 0.2 s off; a lens that fades with its field alone fails', () => {
  // a need test: the lens at its field's opacity shows over the faint field before any word is lit
  const { p } = demoSweep({}, 30);
  const withField = (t: number): Pose => {
    const q = poseAt(p, t);
    return q.lens && q.field ? { ...q, lens: { ...q.lens, opacity: fieldOpacity(q.field, t) } } : q;
  };
  const naive = sweep(p, demoSong(), 30, withField);
  assert.ok(naive.lensOnFaint.length > 0 && naive.lensEarly.length > 0, `the counts miss a lens over a faint field (${naive.lensOnFaint.length}, ${naive.lensEarly.length})`);
  for (const given of DEMO_LOOKS)
    for (const fps of DEMO_FPS) {
      const { s } = demoSweep(given, fps);
      assert.deepEqual(s.lensOnFaint.slice(0, 5), [], `${fps} fps ${name(given)}: ${s.lensOnFaint.length} frames of a lens with no word above 0.35`);
      assert.deepEqual(s.lensEarly.slice(0, 5), [], `${fps} fps ${name(given)}: ${s.lensEarly.length} frames of a lens over a field not yet sung`);
    }
});

/** The share of drawn frames the lens may be in transit, at most (the fixed plan's is 0.11 to 0.13 on the demo). */
const TRANSIT_MAX = 0.16;
test('lens: on the whole demo song the lens rests more than it travels (in transit under 16 % of drawn frames) and every word is inside the lens for some of its sung span; long glides and a lens beside its words fail', () => {
  // need tests: glides as long as the room allows (0.6 of the time between stops, at most 0.32 s), and a lens drawn
  // beside its stops
  const { p } = demoSweep({}, 30);
  const slow: StylePlan = { ...p, stops: p.stops.map(st => ({ ...st })) };
  slow.stops.forEach((st, k) => {
    const prev = slow.stops[k - 1];
    if (!prev || prev.field !== st.field) return;
    st.glide = Math.min(0.32, 0.6 * (st.arrive - prev.arrive));
    prev.depart = st.arrive - st.glide;
  });
  const ss = sweep(slow, demoSong(), 30);
  assert.ok(ss.moving / ss.drawn > TRANSIT_MAX, `the share misses long glides (${(ss.moving / ss.drawn).toFixed(3)})`);
  const beside: StylePlan = { ...p, stops: p.stops.map(st => ({ ...st, cx: st.cx + 3 * st.size })) };
  assert.ok(sweep(beside, demoSong(), 30).never.length > 0, 'the check misses a word never under the lens');
  for (const given of DEMO_LOOKS)
    for (const fps of DEMO_FPS) {
      const { s } = demoSweep(given, fps);
      const share = s.moving / s.drawn;
      const mean = s.inside.reduce((a, b) => a + b, 0) / s.inside.length;
      console.log(`demo song ${fps} fps ${name(given)}: in transit ${(share * 100).toFixed(1)} % of drawn frames; a word inside the lens ${(mean * 100).toFixed(0)} % of its sung span (mean), ${s.inside.filter(x => x < 0.5).length} words under half`);
      assert.ok(share < TRANSIT_MAX, `${fps} fps ${name(given)}: the lens in transit on ${(share * 100).toFixed(1)} % of drawn frames`);
      assert.deepEqual(s.never.slice(0, 5), [], `${fps} fps ${name(given)}: ${s.never.length} words never inside the lens`);
    }
});
