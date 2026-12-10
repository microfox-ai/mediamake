// panel-grid's tests: the conformance tests every style passes, then the style's own, read from what is drawn on the
// video's frames (drawAt / boxesAt at each frame time).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf, PALETTES } from '../../src/typokinetics/panel-grid/options.ts';
import {
  boxesAt,
  contrast,
  CONTRAST,
  CROP_IOU,
  CROP_LEAST,
  CROP_MOST,
  cropOf,
  drawAt,
  EARLY,
  flatOf,
  FLOOR,
  gridOf,
  inkContrast,
  iouOf,
  KEY_CAP,
  keyCapped,
  liftOf,
  liftTable,
  LIFT_STEPS,
  luminance,
  neighboursOf,
  onSwatch,
  PALETTE,
  paletteOf,
  panelsOf,
  PART_MARGIN,
  plan,
  QUARTER,
  spanOf,
  stepsOf,
  timeline,
  trusted,
  washAt,
  WHOLE,
  wordsOf,
  type Panel,
  type PanelPose,
  type Rect,
  type StylePlan,
} from '../../src/typokinetics/panel-grid/plan.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting (the report's table says what each builds and what it does not): 7fdf541d5c7e (colour-block split
// panels, small tags, a big wordmark) is the default; 9f71d21bf87a (rectangles of different sizes across black) is a
// wide gutter { gap: 0.05 }; c2cf4f7db785 (red bars, a grid of clips) is { palette: 'signal', panels: 6, tag: { font:
// 'Archivo Narrow' } }; debd42b6eae8 (chunky red and white words) is { palette: 'signal', panels: 2 }.
const VARIANTS = [{ gap: 0.05 }, { palette: 'signal', panels: 6, tag: { font: 'Archivo Narrow' } }, { palette: 'signal', panels: 2 }];
conform('panel-grid', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
/** The demo's type region (the right of a 1920 × 1080 frame). */
const REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
const FRAME = { width: 1920, height: 1080 };
const SMALL: Region[] = [
  { x: 810, y: 440, width: 300, height: 200 },
  { x: 100, y: 50, width: 500, height: 300 },
];
/** Beats every 0.5 s from 0.1 s. */
const BEATS = Array.from({ length: 400 }, (_, i) => ({ t: 0.1 + 0.5 * i, strength: 0.5 }));
const manifestOf = (duration = 60, lyrics: LyricLine[] = [], beats: { t: number }[] = []) =>
  ({ lyrics, beats: { bpm: null, list: beats }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each sung until the next, or until `ends`), or none when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string, ends?: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: ends?.[i] ?? times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, fps = 30, region = REGION, manifest = manifestOf(200)) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The drawn frames from `from` to `to` at fps. */
const frames = (from: number, to: number, fps: number) => {
  const first = Math.ceil(from * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil(to * fps - 1e-6) - first) }, (_, i) => (first + i) / fps);
};
const textOf = (x: Panel) => x.unit.words.map(w => w.text).join(' ');
const endOf = (p: StylePlan) => Math.max(0, ...p.runs.map(r => r.gone));
const atRest = (x: PanelPose) => x.dx === 0 && x.dy === 0;
/** From the drawn frames: when a panel is first drawn, when its words first read (at rest), and how long they stand whole. */
const measured = (p: StylePlan, panel: Panel, fps: number) => {
  let first = Infinity;
  let readable = Infinity;
  let wholeFor = 0;
  let titleWait = 0;
  for (const t of frames(Math.max(0, panel.unit.from - 0.1), panel.unit.from + 30, fps)) {
    const pose = drawAt(p, t).find(x => x.panel === panel);
    if (!pose) {
      if (first < Infinity) break;
      continue;
    }
    first = Math.min(first, t);
    if (pose.words && atRest(pose)) {
      readable = Math.min(readable, t);
      wholeFor += 1 / fps;
    }
    if (panel.title && !pose.words && wholeFor === 0) titleWait += 1;
  }
  return { first, readable, wholeFor, titleWait };
};
/** The most of the given frames in any second. */
const worstSecond = (fs: number[], fps: number) => {
  const s = [...fs].sort((a, b) => a - b);
  let worst = 0;
  for (const a of s) worst = Math.max(worst, s.filter(f => f >= a && f < a + fps).length);
  return worst;
};
/** The first drawn frame of each panel, of each pass over standing words (a block's first panel, not a run's), and of each title in the key colour. */
const arrivals = (p: StylePlan, fps: number) => ({
  panels: panelsOf(p).map(({ panel }) => Math.floor(panel.unit.from * fps + 1e-6) + 1),
  passes: p.runs.flatMap(r => r.blocks.slice(1).map(b => Math.floor(b.panels[0].unit.from * fps + 1e-6) + 1)),
  keys: panelsOf(p)
    .filter(({ panel }) => panel.title?.key)
    .map(({ panel }) => Math.floor(panel.unit.from * fps + 1e-6) + 1),
});
const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number, marked = false) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times, marked ? texts.map((w, k) => (k === 0 ? `<b>${w}</b>` : w)).join(' ') : undefined));
    t = times[words - 1] + gap;
  }
  return out;
};

/** Verse 1 of the demo song (15.5-47.6 s): each line's start, end, word starts, word ends and marked words; the words are stand-ins. */
const VERSE: [number, number, number[], number[], number[]][] = [[16.04,16.56,[16.04,16.4],[16.4,16.56],[0]],[16.56,17.04,[16.56,16.84],[16.84,17.04],[0]],[17.04,17.82,[17.04,17.34,17.44,17.52],[17.34,17.44,17.52,17.82],[0]],[18.04,18.84,[18.04,18.26,18.54],[18.26,18.54,18.84],[0,2]],[18.84,19.82,[18.84,18.92,19.04,19.34,19.42,19.56],[18.92,19.04,19.34,19.42,19.56,19.82],[5]],[19.98,20.86,[19.98,20.3,20.44,20.54,20.7],[20.3,20.44,20.54,20.7,20.86],[3]],[20.86,21.76,[20.86,21.02,21.28,21.42,21.54],[20.96,21.28,21.42,21.54,21.76],[4]],[21.96,22.86,[21.96,22.04,22.24,22.44,22.56],[22.04,22.24,22.44,22.56,22.86],[1,4]],[22.86,23.98,[22.86,22.96,23.26,23.4],[22.96,23.26,23.4,23.98],[2,3]],[23.98,24.82,[23.98,24.06,24.34,24.45,24.57],[24.06,24.34,24.45,24.57,24.82],[1]],[24.82,25.96,[24.82,24.94,25.04,25.32,25.4,25.48],[24.94,25.04,25.32,25.4,25.48,25.96],[2]],[26.04,26.82,[26.04,26.46],[26.46,26.82],[0]],[26.82,27.88,[26.82,26.9,27,27.22,27.4,27.5],[26.9,27,27.22,27.4,27.5,27.88],[2]],[27.88,28.32,[27.88],[28.32],[0]],[28.32,28.94,[28.32,28.44,28.57],[28.44,28.57,28.94],[1,2]],[28.94,29.82,[28.94,29.04,29.34,29.44,29.54],[29.04,29.34,29.44,29.54,29.82],[1]],[29.82,30.82,[29.82,29.92,30.02,30.13,30.5],[29.92,30.02,30.13,30.5,30.82],[3]],[30.82,31.74,[30.82,30.9,31.02,31.2,31.3,31.54],[30.9,31.02,31.2,31.3,31.54,31.74],[5]],[31.84,32.84,[31.84,31.94,32.2,32.54],[31.94,32.06,32.54,32.84],[2,3]],[32.84,33.34,[32.84,32.9,33.08],[32.9,33.08,33.34],[2]],[33.34,33.88,[33.34,33.4,33.5],[33.4,33.5,33.88],[2]],[33.88,34.86,[33.88,34.04,34.34,34.47],[34.04,34.34,34.47,34.86],[1,3]],[34.86,35.83,[34.86,34.94,35.02,35.22,35.33,35.56],[34.94,35.02,35.22,35.33,35.56,35.83],[5]],[36.04,36.83,[36.04,36.34],[36.34,36.83],[0,1]],[36.83,37.94,[36.83,37.04,37.59],[37.04,37.59,37.94],[1]],[37.94,38.83,[37.94,38.2,38.46],[38.2,38.46,38.83],[0,1]],[38.83,39.83,[38.83,39.04,39.3,39.44,39.52],[39.04,39.3,39.44,39.52,39.83],[1,4]],[39.83,40.72,[39.83,39.96,40.28,40.4],[39.96,40.28,40.4,40.72],[3]],[40.72,41.94,[40.72,40.94,41.08,41.45],[40.94,41.08,41.45,41.94],[2]],[41.94,42.78,[41.94,42.04,42.28,42.4,42.54],[42.04,42.28,42.4,42.54,42.78],[4]],[42.78,43.78,[42.78,42.92,43.02,43.28,43.4,43.5],[42.92,43.02,43.28,43.4,43.5,43.78],[5]],[43.92,44.78,[43.92,44.1,44.32,44.42],[44.1,44.32,44.42,44.78],[1,3]],[44.78,45.84,[44.78,44.9,45.08,45.26,45.38],[44.9,45.08,45.26,45.38,45.84],[4]],[45.84,46.71,[45.84,45.92,46.06,46.14,46.26,46.43],[45.92,46.06,46.14,46.26,46.43,46.71],[4,5]],[46.71,47.82,[46.71,46.9,47.02,47.2],[46.9,47.02,47.2,47.82],[3]]];
const verse = (): LyricLine[] =>
  VERSE.map(([start, end, times, ends, marks], i) => {
    const texts = times.map((_, k) => ['we', 'run', 'before', 'thunder', 'on', 'a', 'night', 'glow', 'I'][(i + k) % 9]);
    return line(`d${i}`, texts.join(' '), start, end, times, texts.map((w, k) => (marks.includes(k) ? `<b>${w}</b>` : w)).join(' '), ends);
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
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25, true),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'a chant of two-word lines 0.25 s apart': run(20, 2, 0.125, 0.125),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9, true),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
  'the demo verse': verse(),
};

/** Every bar on one plan, read on its drawn frames; the problems found. */
const problems = (p: StylePlan, lines: LyricLine[], fps: number): string[] => {
  const bad: string[] = [];
  const frame = 1 / fps;
  // every sung word is drawn, once
  const drawn = panelsOf(p).flatMap(({ panel }) => panel.unit.words.map(w => `${w.lineId}@${w.start}`));
  const sung = lines.flatMap(l => (l.words ?? []).map(w => `${l.id}@${Math.max(0, w.start)}`));
  if (drawn.length !== new Set(drawn).size) bad.push('a word is drawn twice');
  for (const s of sung) if (!drawn.includes(s)) bad.push(`the word ${s} is never drawn`);
  for (const { panel } of panelsOf(p)) {
    const m = measured(p, panel, fps);
    const ws = panel.unit.words;
    if (Math.abs(m.first - ws[0].start) > 0.2 + 1e-6) bad.push(`"${textOf(panel)}" first drawn ${(m.first - ws[0].start).toFixed(3)} s from its first word`);
    for (const w of ws) {
      if (m.readable > w.start + 0.2 + 1e-6) bad.push(`"${w.text}" at ${w.start} readable only at ${m.readable.toFixed(3)}`);
      if (m.first < w.start - EARLY - 1e-6) bad.push(`"${w.text}" at ${w.start} drawn ${(w.start - m.first).toFixed(2)} s early`);
    }
    if (m.wholeFor < WHOLE - 1e-6) bad.push(`"${textOf(panel)}" at ${ws[0].start} whole ${m.wholeFor.toFixed(3)} s`);
    if (m.titleWait > 2) bad.push(`"${textOf(panel)}": its title's cell stands ${m.titleWait} frames without it`);
    const tagLines = new Set(ws.filter((_, k) => !panel.unit.title || k > panel.unit.title[1]).map(w => w.lineId)).size;
    if (panel.tags.length < tagLines) bad.push(`"${textOf(panel)}": ${tagLines} lines in ${panel.tags.length} rows`);
    if (ws.length > 6) bad.push(`"${textOf(panel)}" has ${ws.length} words`);
  }
  const a = arrivals(p, fps);
  if (worstSecond(a.panels, fps) > 3) bad.push(`${worstSecond(a.panels, fps)} panels arrive in a second`);
  if (worstSecond(a.passes, fps) > 2) bad.push(`${worstSecond(a.passes, fps)} passes start in a second`);
  if (worstSecond(a.keys, fps) > KEY_CAP) bad.push(`${worstSecond(a.keys, fps)} key-colour titles land in a second`);
  for (const t of frames(0, endOf(p), fps)) {
    const poses = drawAt(p, t);
    // one block's words readable at a time
    const reading = new Set(poses.filter(x => x.words && atRest(x)).map(x => x.run.blocks.find(b => b.panels.includes(x.panel))));
    if (reading.size > 1) bad.push(`${reading.size} blocks' words readable at ${t.toFixed(3)}`);
    if (new Set(poses.map(x => x.run)).size > 1) bad.push(`two grids at ${t.toFixed(3)}`);
    // a shown word is never covered by a panel sliding over its cell before it has stood whole 0.25 s
    poses.forEach((under, i) => {
      if (!under.words || t - under.panel.unit.land >= WHOLE - frame / 2 || t < under.panel.unit.land) return;
      for (const over of poses.slice(i + 1)) {
        if (over.panel.cell !== under.panel.cell) continue;
        const rect = { x: over.panel.x + over.dx, y: over.panel.y + over.dy, w: over.panel.w, h: over.panel.h };
        if (under.panel.tags.some(r => overlaps({ x: r.x, y: r.y, w: r.w, h: under.panel.tagSize }, rect))) bad.push(`"${textOf(under.panel)}" covered at ${t.toFixed(3)} by "${textOf(over.panel)}"`);
      }
    });
  }
  // panels standing side by side: two colours, two pieces of the picture
  for (const { t, a: x, b: y } of restingPairs(p, fps)) {
    if (x.swatch === y.swatch) bad.push(`cells ${x.cell} and ${y.cell} stand in one colour at ${t.toFixed(3)}`);
    if (iouOf(x.crop, y.crop) > CROP_IOU + 1e-9) bad.push(`cells ${x.cell} and ${y.cell} show one piece at ${t.toFixed(3)} (IoU ${iouOf(x.crop, y.crop).toFixed(2)})`);
  }
  return bad;
};

for (const fps of [24, 30, 60])
  for (const given of fps === 30 ? LOOKS : [{}])
    for (const beats of [false, true])
      for (const [name, lines] of Object.entries(SONGS))
        test(`panel-grid (${JSON.stringify(given)}, ${fps} fps${beats ? ', beats' : ''}): ${name}: first drawn within 0.2 s, every word readable at rest by 0.2 s after it is sung and drawn no more than 0.4 s before, whole 0.25 s, a title on its cell from its first frame, at most 3 arrivals, 2 passes and 3 key titles a second, one block's words at a time, no word covered, edge-sharing cells at rest in two colours and two pieces of the picture`, () => {
          const p = planOf(lines, given, fps, REGION, manifestOf(200, [], beats ? BEATS : []));
          assert.deepEqual(problems(p, lines, fps), []);
        });

test('panel-grid: the bars catch what they guard (needs: a plan broken each way fails its bar)', () => {
  const lines = SONGS['the demo verse'];
  const p = planOf(lines);
  assert.deepEqual(problems(p, lines, 30), []);
  const clone = (): StylePlan => structuredClone(p);
  // a panel that lands late
  let q = clone();
  const u = panelsOf(q)[5].panel.unit;
  u.land += 0.3;
  assert.ok(problems(q, lines, 30).some(x => /readable only/.test(x)));
  // panels arriving at once
  q = clone();
  for (const { panel } of panelsOf(q).slice(0, 6)) panel.unit.from = 16;
  assert.ok(problems(q, lines, 30).some(x => /panels arrive in a second/.test(x)));
  // the old block's words kept after the new block lands: two blocks read as one
  q = clone();
  for (const r of q.runs) for (const b of r.blocks) for (const x of b.panels) x.wordsEnd = r.gone;
  assert.ok(problems(q, lines, 30).some(x => /blocks' words readable/.test(x)));
  // a title's cell that stands without its title (the round-0 band waited for its word): the bar counts the frames
  q = clone();
  const tp = panelsOf(q).find(x => x.panel.title)!.panel;
  tp.wordsEnd = tp.unit.from + 1e-3;
  assert.ok(measured(q, tp, 30).titleWait > 2);
  assert.ok(problems(q, lines, 30).some(x => /stands \d+ frames without it/.test(x)));
  // five titles in one second, all in the key colour: the cap holds them back
  const all = planOf(verse());
  const five = panelsOf(all).filter(x => x.panel.title).slice(0, 5);
  assert.equal(five.length, 5);
  five.forEach((x, k) => (x.panel.unit.from = 20 + 0.15 * k));
  for (const x of five) x.panel.title = { ...x.panel.title!, key: true };
  assert.ok(worstSecond(arrivals(all, 30).keys, 30) > KEY_CAP);
  assert.ok(worstSecond(arrivals(keyCapped(all), 30).keys, 30) <= KEY_CAP);
  // a panel sliding over a cell whose words are still young
  q = clone();
  const firsts = q.runs.flatMap(r => r.blocks.slice(1).map(b => b.panels[0]));
  const target = firsts.find(f => panelsOf(q).some(x => x.panel.cell === f.cell && x.panel.wordsEnd === f.unit.land && x.panel !== f))!;
  const victim = panelsOf(q).find(x => x.panel.cell === target.cell && x.panel.wordsEnd === target.unit.land && x.panel !== target)!.panel;
  victim.unit.land = target.unit.from - 0.05;
  victim.unit.from = victim.unit.land - 0.1;
  assert.ok(problems(q, lines, 30).some(x => /covered|whole/.test(x)));
});

test('panel-grid: the wash keeps the picture: over a grey ramp its maths (washAt, the blends index.tsx draws) rises with the grey, and from grey 0.1 to 0.9 every swatch changes by 40/255 or more in a channel and 0.04 or more in luminance (needs: the old levels and negative were flat over most of the ramp)', t => {
  const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const ranges: string[] = [];
  for (const name of PALETTES)
    for (const s of PALETTE[name].colours) {
      const ramp = Array.from({ length: 11 }, (_, i) => washAt(s, i / 10));
      for (let i = 1; i < ramp.length; i++) assert.ok(luminance(ramp[i])! >= luminance(ramp[i - 1])! - 1e-9, `${name} ${s.light}: not rising at ${i / 10}`);
      const lo = rgb(washAt(s, 0.1));
      const hi = rgb(washAt(s, 0.9));
      const ch = Math.max(...hi.map((v, i) => v - lo[i]));
      const dl = luminance(washAt(s, 0.9))! - luminance(washAt(s, 0.1))!;
      ranges.push(`${name} ${s.dark}→${s.light}: Δ${ch}/255, ΔL ${dl.toFixed(3)}`);
      assert.ok(ch >= 40 && dl >= 0.04, `${name} ${s.dark}-${s.light}: ${ch} / ${dl.toFixed(3)}`);
      // the blends: dark + (light − dark) is light, and grey 1 gives light, grey 0 dark
      assert.equal(washAt(s, 0), s.dark.toLowerCase());
      assert.equal(washAt(s, 1), s.light.toLowerCase());
      const sum = rgb(spanOf(s)).map((v, i) => v + rgb(s.dark)[i]);
      assert.deepEqual(sum, rgb(s.light));
    }
  t.diagnostic(`ramp 0.1→0.9: ${ranges.join('; ')}`);
  // needs: the round-0 map (grayscale, brightness 2.4, contrast 1.35, turned over) is flat from grey 0.36 up
  const old = (g: number) => 1 - Math.max(0, Math.min(1, (Math.min(1, g * 2.4) - 0.5) * 1.35 + 0.5));
  assert.equal(old(0.4), old(0.9));
});

test('panel-grid: every swatch keeps its ink at 4.5 or more on both ends of its wash, dark at or under light in each channel (so on every point between), its flat colour too; a title stands on a swatch that holds the key', () => {
  const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const check = (pal: (typeof PALETTE)[keyof typeof PALETTE], what: string) => {
    for (const s of pal.colours) {
      assert.ok(inkContrast(s) >= CONTRAST, `${what}: ${JSON.stringify(s)} ink ${inkContrast(s).toFixed(2)}`);
      const [d, l] = [rgb(s.dark), rgb(s.light)];
      assert.ok(d.every((v, i) => v <= l[i]), `${what}: ${s.dark} over ${s.light}`);
      assert.ok(contrast(s.ink, flatOf(s)) >= CONTRAST);
    }
    assert.ok(pal.colours.some(s => onSwatch(pal.key, s) >= CONTRAST), `${what}: no swatch holds the key`);
  };
  for (const name of PALETTES) check(PALETTE[name], name);
  for (const name of PALETTES)
    for (const accent of ['#ff2d55', '#00ff88', '#222244', '#ffffff', '#777777', '#123', 'not a colour'])
      for (const hero of ['#ffd23f', '#333333', '#ff0000', '#ffffff'])
        check(paletteOf(trusted({ palette: name }), { accent, hero }), `${name} with ${accent} / ${hero}`);
  // needs: a raw video colour would not hold
  assert.ok(contrast('#ffffff', '#777777') < CONTRAST);
  // every title in the key colour stands on a swatch that holds it; only titles take the key colour; a title is a marked run
  for (const given of LOOKS)
    for (const lines of Object.values(SONGS))
      for (const { panel } of panelsOf(planOf(lines, given))) {
        if (panel.title?.key) assert.ok(onSwatch(planOf(lines, given).palette.key, panel.swatch) >= CONTRAST);
        if (panel.title) assert.ok(panel.unit.words.slice(0, panel.unit.title![1] + 1).every(w => w.marked));
      }
});

/** CIE L* of a colour (from its WCAG luminance), 0 to 100. */
const lightness = (c: string) => {
  const y = luminance(c)!;
  return 116 * (y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116) - 16;
};
/** Pairs of panels standing at rest in edge-sharing cells, read on the drawn frames of a plan, with the frame time. */
const restingPairs = (p: StylePlan, fps: number) => {
  const out: { t: number; a: Panel; b: Panel }[] = [];
  const short = Math.min(p.region.width, p.region.height);
  const near = new Map(p.runs.map(r => [r, neighboursOf(r.cells, p.o.gap * short)]));
  for (const t of frames(0, endOf(p), fps)) {
    const still = drawAt(p, t).filter(atRest);
    for (let i = 0; i < still.length; i++)
      for (let j = i + 1; j < still.length; j++) {
        const [a, b] = [still[i], still[j]];
        if (a.run === b.run && near.get(a.run)![a.panel.cell].includes(b.panel.cell)) out.push({ t, a: a.panel, b: b.panel });
      }
  }
  return out;
};
/** The round-1 crop: the cell's own place pulled toward the middle (zoom 2 to 3.4, capped at 0.9 of the frame). */
const roundOneCrop = (cell: Rect, k: number): Rect => {
  const zoom = 2 + 1.4 * ((k * 0.618) % 1);
  const pull = 0.6 + 0.35 * ((k * 0.414) % 1);
  let w = cell.w * zoom;
  let h = w / (cell.w / cell.h);
  const most = Math.min((FRAME.width * 0.9) / w, (FRAME.height * 0.9) / h, 1);
  w *= most;
  h *= most;
  const cx = cell.x + cell.w / 2 + (FRAME.width / 2 - cell.x - cell.w / 2) * pull;
  const cy = cell.y + cell.h / 2 + (FRAME.height / 2 - cell.y - cell.h / 2) * pull;
  return { x: Math.max(0, Math.min(FRAME.width - w, cx - w / 2)), y: Math.max(0, Math.min(FRAME.height - h, cy - h / 2)), w, h };
};
const inMiddle = (c: Rect) => {
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  return cx >= FRAME.width / 3 - 1e-6 && cx <= (2 * FRAME.width) / 3 + 1e-6 && cy >= FRAME.height / 3 - 1e-6 && cy <= (2 * FRAME.height) / 3 + 1e-6;
};

test('panel-grid: a panel shows a piece of the picture\'s middle: the cell\'s shape, inside the frame, its centre in the middle third both ways wherever its cell sits, its height CROP_LEAST to CROP_MOST of the frame (needs: a window in place, the cell\'s own piece of the picture, is off the middle third for most cells)', t => {
  let outside = 0;
  let count = 0;
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL])
      for (const { panel } of panelsOf(planOf(verse(), given, 30, region))) {
        const c = panel.crop;
        assert.deepEqual(c, cropOf(panel, panel.framing, FRAME));
        assert.ok(c.x >= -1e-6 && c.y >= -1e-6 && c.x + c.w <= FRAME.width + 1e-6 && c.y + c.h <= FRAME.height + 1e-6);
        assert.ok(Math.abs(c.w / c.h - panel.w / panel.h) < 1e-6);
        assert.ok(inMiddle(c), `${JSON.stringify(given)}: crop centred at ${(c.x + c.w / 2).toFixed(0)}, ${(c.y + c.h / 2).toFixed(0)}`);
        assert.ok(panel.framing.h >= CROP_LEAST - 1e-9 && panel.framing.h <= CROP_MOST + 1e-9);
        assert.ok(c.h <= FRAME.height * CROP_MOST + 1e-6);
        // needs: a window in place (the cell itself) leaves the middle third wherever the cell sits off it
        if (!inMiddle(panel)) outside++;
        count++;
      }
  t.diagnostic(`windows in place centred outside the middle third: ${outside} of ${count}`);
  assert.ok(outside > count * 0.2, `needs: ${outside} of ${count}`);
  // the centre and the size vary from panel to panel
  const fr = panelsOf(planOf(verse())).map(({ panel }) => panel.framing);
  const sorted = fr.map(f => f.h).sort((x, y) => x - y);
  const hSpread = sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.05)];
  t.diagnostic(`crop heights, 5th to 95th percentile: ${hSpread.toFixed(2)} of the frame`);
  assert.ok(new Set(fr.map(f => `${f.cx.toFixed(3)},${f.cy.toFixed(3)}`)).size > fr.length * 0.9 && hSpread >= 0.15);
  // a different frame size: still the middle third of that frame
  const tall = plan({ lines: verse(), region: { x: 40, y: 900, width: 1000, height: 800 }, options: optionsOf({}), manifest: manifestOf(200), fps: 30, measure: STAND_IN_MEASURE, frameSize: { width: 1080, height: 1920 } });
  for (const { panel } of panelsOf(tall)) {
    const c = panel.crop;
    assert.ok(c.x + c.w / 2 >= 360 - 1e-6 && c.x + c.w / 2 <= 720 + 1e-6 && c.y + c.h / 2 >= 640 - 1e-6 && c.y + c.h / 2 <= 1280 + 1e-6 && c.x + c.w <= 1080 + 1e-6 && c.y + c.h <= 1920 + 1e-6);
  }
});

test('panel-grid: neighbouring panels show different pieces: the crops of panels standing at rest in edge-sharing cells overlap at most CROP_IOU (intersection over union), on the drawn frames of the demo verse in every look and region (worst logged; needs: the round-1 crops overlapped past it, and a pair given one crop fails)', t => {
  let worst = 0;
  let worstOld = 0;
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL]) {
      const p = planOf(verse(), given, 30, region);
      const ids = new Map(panelsOf(p).map(({ panel }, k) => [panel, k]));
      for (const { t: tt, a, b } of restingPairs(p, 30)) {
        const v = iouOf(a.crop, b.crop);
        worst = Math.max(worst, v);
        assert.ok(v <= CROP_IOU + 1e-9, `${JSON.stringify(given)} ${region.width}×${region.height} at ${tt.toFixed(2)}: cells ${a.cell} and ${b.cell} overlap ${v.toFixed(2)}`);
        if (region === REGION && !Object.keys(given).length) worstOld = Math.max(worstOld, iouOf(roundOneCrop(a, ids.get(a)!), roundOneCrop(b, ids.get(b)!)));
      }
    }
  t.diagnostic(`worst neighbour IoU: ${worst.toFixed(2)} (round-1 crops on the same plan: ${worstOld.toFixed(2)})`);
  assert.ok(worstOld > CROP_IOU, 'needs: the round-1 crops overlap past the bar');
  // needs: two neighbours given the same crop are caught
  const p = planOf(verse());
  const pair = restingPairs(p, 30)[0];
  assert.ok(pair);
  assert.ok(iouOf(pair.a.crop, { ...pair.a.crop }) > CROP_IOU);
});

test('panel-grid: the shadow lift opens a dark picture and keeps its range: over a grey ramp, at the default lift the output across grey 0.02 to 0.2 changes by far more L* than with lift 0 in every swatch, from 0.1 to 0.9 it still changes by 20 L* or more in every swatch that carries words (at every lift), the curve rises and keeps 0 and 1, and the table index.tsx draws is the curve (amounts logged; needs: lift 0 is the straight map)', t => {
  const notes: string[] = [];
  const lift = DEFAULTS.lift;
  assert.ok(lift > 0 && lift < 1);
  for (const name of PALETTES)
    for (const s of PALETTE[name].colours) {
      const step = (a: number, b: number, k: number) => lightness(washAt(s, liftOf(b, k))) - lightness(washAt(s, liftOf(a, k)));
      const shadows = step(0.02, 0.2, lift);
      const straight = step(0.02, 0.2, 0);
      const range = step(0.1, 0.9, lift);
      notes.push(`${name} ${s.dark}→${s.light}: 0.02→0.2 ${shadows.toFixed(1)} L* (lift 0: ${straight.toFixed(1)}), 0.1→0.9 ${range.toFixed(1)} L*`);
      assert.ok(shadows >= 1.6 * straight, `${name} ${s.light}: shadows ${shadows.toFixed(1)} against ${straight.toFixed(1)}`);
      for (const k of [0, 0.25, lift, 1]) assert.ok(step(0.1, 0.9, k) >= 20, `${name} ${s.dark}-${s.light}: 0.1→0.9 ${step(0.1, 0.9, k).toFixed(1)} L* at lift ${k}`);
    }
  t.diagnostic(notes.join('; '));
  for (const k of [0, 0.3, lift, 1]) {
    assert.equal(liftOf(0, k), 0);
    assert.ok(Math.abs(liftOf(1, k) - 1) < 1e-12);
    for (let i = 1; i <= 100; i++) assert.ok(liftOf(i / 100, k) > liftOf((i - 1) / 100, k));
    const table = liftTable(k).split(' ').map(Number);
    assert.equal(table.length, LIFT_STEPS);
    table.forEach((v, i) => assert.ok(Math.abs(v - liftOf(i / (LIFT_STEPS - 1), k)) < 1e-4));
    // straight between the table's points: within 0.01 of the curve at the default
    if (k === lift)
      for (let g = 0; g <= 1; g += 0.005) {
        const x = g * (LIFT_STEPS - 1);
        const i = Math.min(LIFT_STEPS - 2, Math.floor(x));
        const v = table[i] + (table[i + 1] - table[i]) * (x - i);
        assert.ok(Math.abs(v - liftOf(g, k)) < 0.01, `table off the curve at ${g.toFixed(3)}`);
      }
  }
  // needs: lift 0 is the straight map, flat in the shadows of a dark cover
  for (let g = 0; g <= 1; g += 0.05) assert.ok(Math.abs(liftOf(g, 0) - g) < 1e-12);
  assert.equal(trusted(optionsOf({ lift: 4 })).lift, 1);
  assert.equal(trusted(optionsOf({ lift: 'x' })).lift, DEFAULTS.lift);
});

test('panel-grid: the region is a grid of `panels` cells that stays tiled: cells never overlap and lie in the region; a block takes at most that many; cells the block has not taken keep the earlier panels; 4 and 6 give different layouts on most blocks; the share of title-plus-one-panel blocks and the panels standing at rest', t => {
  for (const given of LOOKS) {
    const o = trusted(optionsOf(given));
    const p = planOf(verse(), given);
    for (const r of p.runs) {
      assert.equal(r.cells.length, o.panels);
      for (let i = 0; i < r.cells.length; i++) for (let j = i + 1; j < r.cells.length; j++) assert.ok(!overlaps(r.cells[i], r.cells[j]));
      for (const b of r.blocks) {
        assert.ok(b.panels.length <= o.panels);
        assert.equal(new Set(b.panels.map(x => x.cell)).size, b.panels.length);
      }
    }
  }
  // standing panels: once the grid has filled, frames show more panels than the current block holds
  const stand = (given: unknown) => {
    const p = planOf(verse(), given);
    const counts = frames(16, 48, 30).map(tt => drawAt(p, tt).filter(atRest).length).filter(n => n > 0).sort((a, b) => a - b);
    return counts[Math.floor(counts.length / 2)];
  };
  const solo = (given: unknown) => {
    const p = planOf(verse(), given);
    const blocks = p.runs.flatMap(r => r.blocks);
    return blocks.filter(b => b.panels.length === 2 && b.panels.some(x => x.title)).length / blocks.length;
  };
  t.diagnostic(`demo verse: panels standing at rest (median) ${stand({})} (default), ${stand({ panels: 6 })} (6 panels); blocks that are a title plus one panel: ${(100 * solo({})).toFixed(0)}%`);
  assert.ok(stand({}) >= 3, `median standing ${stand({})}`);
  assert.ok(stand({ panels: 6 }) > stand({}));
  // 4 and 6 cells differ on most blocks
  const a = planOf(verse(), { panels: 4 }).runs.flatMap(r => r.blocks.map(b => b.panels.map(x => `${Math.round(x.x)},${Math.round(x.y)},${Math.round(x.w)}`).join('|')));
  const b = planOf(verse(), { panels: 6 }).runs.flatMap(r => r.blocks.map(b => b.panels.map(x => `${Math.round(x.x)},${Math.round(x.y)},${Math.round(x.w)}`).join('|')));
  const same = a.filter((x, i) => x === b[i]).length;
  assert.ok(same < a.length * 0.2, `${same} of ${a.length} blocks alike`);
  // needs: a grid of one size for every option would be alike everywhere
  const r = rng(1);
  const g = gridOf({ x: 0, y: 0, w: 1000, h: 1000 }, 4, 10, r);
  assert.equal(g.length, 4);
});

test('panel-grid: no tag under 0.045 of the shorter side in any variant (the demo region, 300 × 200, 500 × 300; least logged), and a quarter of the title beside it', t => {
  const notes: string[] = [];
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL]) {
      let least = Infinity;
      for (const lines of [verse(), run(4, 8, 0.12, 0.3), SONGS['a chant of two-word lines 0.5 s apart'], [line('w', "grandfather's unbelievably wonderful", 1, 3, [1, 1.5, 2.2], "<b>grandfather's</b> unbelievably wonderful")]]) {
        const p = planOf(lines, given, 30, region);
        const short = Math.min(region.width, region.height);
        for (const r of p.runs)
          for (const b of r.blocks) {
            for (const x of b.panels) {
              least = Math.min(least, x.tagSize / short);
              assert.ok(x.tagSize >= FLOOR * short - 1e-6, `${JSON.stringify(given)} ${region.width}×${region.height}: tag ${(x.tagSize / short).toFixed(4)}`);
              if (x.title) assert.ok(x.title.size >= FLOOR * short - 1e-6);
            }
            const tags = Math.min(...b.panels.map(x => x.tagSize));
            for (const x of b.panels) if (x.title) assert.ok(tags >= QUARTER * x.title.size - 1e-6, `title ${x.title.size} beside tag ${tags}`);
          }
      }
      notes.push(`${JSON.stringify(given)} ${region.width}×${region.height}: least ${least.toFixed(4)}`);
    }
  t.diagnostic(notes.join('; '));
});

test('panel-grid: no word it draws leaves its cell or the region at any frame (the demo region, 300 × 200 and 500 × 300), arriving, at rest or leaving', () => {
  const songs = [verse(), run(4, 8, 0.12, 0.3), [line('w', "grandfather's unbelievably wonderful", 1, 3, [1, 1.5, 2.2], "grandfather's <b>unbelievably</b> wonderful")], [line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]];
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL])
      for (const lines of songs) {
        const p = planOf(lines, given, 30, region);
        for (const t of frames(0, endOf(p), 30))
          for (const b of boxesAt(p, t))
            assert.ok(
              b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
              `${JSON.stringify(given)} "${b.text}" at ${t.toFixed(2)} leaves ${JSON.stringify(region)}`,
            );
        // at rest every row lies inside its cell
        for (const { panel } of panelsOf(p))
          for (const r of [...panel.tags.map(x => ({ ...x, h: panel.tagSize })), ...(panel.title?.rows.map(x => ({ ...x, h: panel.title!.size })) ?? [])])
            assert.ok(r.x >= panel.x - 0.5 && r.y >= panel.y - 0.5 && r.x + r.w <= panel.x + panel.w + 0.5 && r.y + r.h <= panel.y + panel.h + 0.5, `${JSON.stringify(given)} "${r.text}" outside its cell in ${region.width}×${region.height}`);
      }
});

for (const fps of [24, 30, 60])
  test(`panel-grid (${fps} fps): before the next line of another part (manifest.lyrics) the grid has gone 0.2 s and a frame early, at three room sizes, and its last words still stand whole 0.25 s by landing earlier; the bound wins where both cannot hold; with an empty manifest.lyrics it is not bound (needs: without the deadline the last panel overruns)`, () => {
    for (const room of [0.8, 0.5, 0.3, 0.1])
      for (const given of LOOKS) {
        const sung = 2;
        const chorus = sung + room + PART_MARGIN;
        const lines = [
          { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse', htmlText: 'we run the <b>thunder</b>' } },
          { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
          { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
        ] as LyricLine[];
        const parts = splitByScore(lines, [], { default: 'panel-grid', chorus: 'other' } as never, ['panel-grid', 'other']);
        const mine = parts.find(x => x.id === 'panel-grid')!;
        const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps, measure: STAND_IN_MEASURE });
        const bound = chorus - PART_MARGIN - 1 / fps;
        for (const tt of frames(bound + 1e-6, chorus + 1.2, fps)) assert.deepEqual(drawAt(p, tt), [], `room ${room} ${JSON.stringify(given)}: drawn at ${tt.toFixed(3)} s, past ${bound.toFixed(3)}`);
        if (room >= 0.3) for (const { panel } of panelsOf(p).filter(x => x.panel.unit.words[0].lineId === 'v1')) assert.ok(measured(p, panel, fps).wholeFor >= WHOLE - 1e-6, `room ${room}: "${textOf(panel)}" whole ${measured(p, panel, fps).wholeFor.toFixed(3)}`);
        const free = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20), fps, measure: STAND_IN_MEASURE });
        assert.ok(free.runs[0].gone > bound, 'unbound with an empty manifest.lyrics');
        if (room === 0.3) {
          // needs: the panels dealt with no deadline land too late to stand whole and leave in time
          const naive = timeline(wordsOf(mine.lines), fps, []);
          const { frame, wholeF } = stepsOf(fps);
          assert.ok(naive.at(-1)!.land + (wholeF - 1) * frame + 2 * frame > bound + 1e-6 || naive.length !== panelsOf(p).filter(x => x.panel.unit.words[0].lineId === 'v1').length);
        }
      }
  });

test('panel-grid: edge cases: a one-word line, a one-letter word, a held word, an empty line, a 20-word line, no word times, beats, Telugu and Japanese, overlapping lines, a long gap', () => {
  let p = planOf([line('a', 'go', 1, 1.6, [1]), line('b', 'I', 3, 3.3, [3])]);
  assert.deepEqual(panelsOf(p).map(x => textOf(x.panel)), ['GO', 'I']);
  assert.deepEqual(panelsOf(p).map(x => x.panel.tags.map(r => r.text)), [['GO'], ['I']]);
  assert.ok(measured(p, panelsOf(p)[1].panel, 30).wholeFor >= 0.9, 'a lone short line stays its reading time');
  // a word held 2 s: drawn the whole time it is sung
  p = planOf([line('h', 'standing', 2, 4.2, [2], '<b>standing</b> tall', [4])]);
  for (const t of frames(2.05, 4.1, 30)) assert.ok(boxesAt(p, t).length, `the held word gone at ${t.toFixed(2)}`);
  // an empty line is left out
  p = planOf([line('a', 'one', 1, 2, [1]), line('e', '', 2.5, 3), line('b', 'two', 4, 5, [4])]);
  assert.deepEqual(panelsOf(p).map(x => x.panel.unit.words[0].lineId), ['a', 'b']);
  // a 20-word line: every word drawn, its blocks of up to `panels` panels, as even as can be
  const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  const long = [line('l', twenty, 1, 7, Array.from({ length: 20 }, (_, k) => 1 + 0.3 * k))];
  p = planOf(long);
  assert.equal(panelsOf(p).flatMap(x => x.panel.unit.words).length, 20);
  const counts = p.runs.flatMap(r => r.blocks.map(b => b.panels.length));
  assert.ok(counts.length >= 2 && Math.max(...counts) <= DEFAULTS.panels, `blocks of ${counts}`);
  assert.deepEqual(problems(p, long, 30), []);
  // no word times
  p = planOf([line('n', 'every window holds a spark', 2, 4)]);
  assert.equal(panelsOf(p).flatMap(x => x.panel.unit.words).length, 5);
  for (const t of frames(2.1, 4, 30)) assert.ok(boxesAt(p, t).length, `nothing at ${t.toFixed(2)}`);
  // beats move landings onto them
  const lines = run(10, 4, 0.3, 0.9);
  const onBeat = (q: StylePlan) => panelsOf(q).filter(({ panel }) => BEATS.some(b => Math.abs(panel.unit.land - b.t) < 1 / 30 + 1e-6)).length;
  assert.ok(onBeat(planOf(lines, {}, 30, REGION, manifestOf(60, [], BEATS))) > onBeat(planOf(lines)));
  // Telugu and Japanese: whole words in the tags
  p = planOf([line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]);
  assert.deepEqual(panelsOf(p).flatMap(x => x.panel.tags.map(r => r.text)).join(' ').split(' '), ['మనసు', '心', 'LOVE']);
  // overlapping lines
  const over = [line('a', 'the first of two', 1, 4, [1, 1.6, 2.2, 2.8]), line('b', 'the second one', 2.5, 5, [2.5, 3.2, 4])];
  assert.deepEqual(problems(planOf(over), over, 30), []);
  // a long gap: the grid leaves and nothing is left until the next line
  p = planOf([line('a', 'slow words here', 1, 7, [1, 3, 5], undefined, [2.9, 4.9, 7]), line('c', 'after', 30, 31, [30])], {}, 30, REGION, manifestOf(40));
  for (const t of frames(1.1, 7, 30)) assert.ok(boxesAt(p, t).length, `the slow line shows nothing at ${t.toFixed(2)}`);
  for (const t of frames(7 + 1.6 + 0.2, 29.8, 30)) assert.deepEqual(drawAt(p, t), [], `a panel left over at ${t.toFixed(2)}`);
  assert.equal(p.runs.length, 2, 'a new grid after the gap');
});

test('panel-grid: each look gives its own plan; an option of the wrong kind draws the default; hold lengthens the grid before a gap', () => {
  const key = (p: StylePlan) => JSON.stringify(panelsOf(p).map(({ panel }) => [panel.x, panel.y, panel.w, panel.swatch, panel.tagSize]));
  const base = key(planOf(verse()));
  for (const given of VARIANTS) assert.notEqual(key(planOf(verse(), given)), base, JSON.stringify(given));
  assert.equal(key(planOf(verse(), { panels: 'x', palette: 'neon', tag: { font: 'Comic', size: 'big' }, title: { scale: null }, gap: -1, hold: 'long' })), key(planOf(verse(), { gap: 0 })));
  assert.equal(trusted(optionsOf({ panels: 40 })).panels, 6);
  assert.equal(trusted(optionsOf({ panels: 1 })).panels, 2);
  const lines = [line('a', 'go now', 1, 1.6, [1, 1.3]), line('b', 'later', 8, 9, [8])];
  const gone = (o: unknown) => planOf(lines, o).runs[0].gone;
  assert.ok(gone({ hold: 2 }) > gone({}) + 1.5);
});

const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('panel-grid: over the whole demo song (its beats) at 24, 30 and 60 fps, every look: every bar holds; the busiest frame', { skip: !demo }, t => {
  const lines = demo!.lyrics;
  let busiest = 0;
  for (const fps of [24, 30, 60])
    for (const given of fps === 30 ? LOOKS : [{}]) {
      const p = plan({ lines, region: REGION, options: optionsOf(given), manifest: { ...demo!, lyrics: [] } as Manifest, fps, measure: STAND_IN_MEASURE });
      assert.deepEqual(problems(p, lines, fps), [], `${fps} fps ${JSON.stringify(given)}`);
      // the elements a frame draws: the cell, the panel, its picture and 2 wash layers, a div a row
      for (const tt of frames(0, demo!.audio.duration, fps))
        busiest = Math.max(
          busiest,
          drawAt(p, tt).reduce((s, x) => s + 5 + (x.words ? x.panel.tags.length + (x.panel.title?.rows.length ?? 0) : 0), 0),
        );
    }
  t.diagnostic(`busiest frame: ${busiest} elements`);
  assert.ok(busiest <= 120, `${busiest} elements`);
});

test('panel-grid: the demo song split by a score (the chorus another style) at 24, 30 and 60 fps: every part ends 0.2 s and a frame before the next line of another part (the part-bound overrun logged)', { skip: !demo }, t => {
  const lines = demo!.lyrics;
  const parts = splitByScore(lines, [], { default: 'panel-grid', chorus: 'other' } as never, ['panel-grid', 'other']);
  const mine = parts.find(x => x.id === 'panel-grid')!;
  const sorted = [...lines].sort((a, b) => a.start - b.start);
  const others = new Set(parts.filter(x => x.id !== 'panel-grid').flatMap(x => x.lines.map(l => l.id)));
  let worst = -Infinity;
  for (const fps of [24, 30, 60]) {
    const p = plan({ lines: mine.lines, region: REGION, options: optionsOf({}), manifest: demo!, fps, measure: STAND_IN_MEASURE });
    for (const r of p.runs) {
      const ids = new Set(r.blocks.flatMap(b => b.panels.flatMap(x => x.unit.words.map(w => w.lineId))));
      const lastStart = Math.max(...sorted.filter(l => ids.has(l.id)).map(l => l.start));
      const next = sorted.find(l => l.start > lastStart + 1e-6 && !ids.has(l.id));
      if (!next || !others.has(next.id)) continue;
      const over = r.gone - (next.start - PART_MARGIN - 1 / fps);
      worst = Math.max(worst, over);
      assert.ok(over <= 1e-6, `${fps} fps: the grid ending ${r.gone.toFixed(3)} is ${over.toFixed(3)} s past the bound before "${next.text}"`);
    }
  }
  t.diagnostic(`part-bound overrun, worst: ${worst.toFixed(3)} s`);
});

test('panel-grid: no two edge-sharing cells stand at rest in the same colour, on the drawn frames of the demo verse in every look and region (needs: a neighbour given the same swatch is caught)', () => {
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL]) {
      const p = planOf(verse(), given, 30, region);
      for (const { t: tt, a, b } of restingPairs(p, 30)) assert.notEqual(a.swatch, b.swatch, `${JSON.stringify(given)} ${region.width}×${region.height} at ${tt.toFixed(2)}: cells ${a.cell} and ${b.cell}`);
    }
  // needs: a pair standing side by side given one swatch fails
  const q = structuredClone(planOf(verse()));
  const pair = restingPairs(q, 30)[0];
  pair.b.swatch = pair.a.swatch;
  assert.ok(restingPairs(q, 30).some(x => x.a.swatch === x.b.swatch));
});

test('panel-grid: over the whole demo song at 24, 30 and 60 fps, at 4 panels, 6 panels and signal with 6 cells: no two edge-sharing cells at rest in one colour, and no two of their crops over CROP_IOU (pairs logged)', { skip: !demo }, t => {
  const notes: string[] = [];
  for (const fps of [24, 30, 60])
    for (const given of [{}, { panels: 6 }, { palette: 'signal', panels: 6, tag: { font: 'Archivo Narrow' } }]) {
      const p = plan({ lines: demo!.lyrics, region: REGION, options: optionsOf(given), manifest: { ...demo!, lyrics: [] } as Manifest, fps, measure: STAND_IN_MEASURE });
      const pairs = restingPairs(p, fps);
      const same = pairs.filter(x => x.a.swatch === x.b.swatch);
      const over = pairs.filter(x => iouOf(x.a.crop, x.b.crop) > CROP_IOU + 1e-9);
      notes.push(`${fps} fps ${JSON.stringify(given)}: ${pairs.length} pair-frames, ${same.length} alike, ${over.length} over`);
      assert.equal(same.length, 0, `${fps} fps ${JSON.stringify(given)}: alike at ${same.slice(0, 3).map(x => x.t.toFixed(2))}`);
      assert.equal(over.length, 0, `${fps} fps ${JSON.stringify(given)}: overlapping at ${over.slice(0, 3).map(x => x.t.toFixed(2))}`);
    }
  t.diagnostic(notes.join('; '));
});
