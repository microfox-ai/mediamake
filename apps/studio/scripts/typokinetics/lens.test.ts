// lens's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/lens/options.ts';
import {
  boxesAt,
  CHANGES,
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
