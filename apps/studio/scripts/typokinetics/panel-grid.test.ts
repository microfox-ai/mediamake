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
  drawAt,
  EARLY,
  flatOf,
  FLOOR,
  inkContrast,
  KEY_CAP,
  keyCapped,
  PALETTE,
  paletteOf,
  PART_MARGIN,
  plan,
  QUARTER,
  trusted,
  WHOLE,
  type Block,
  type Panel,
  type StylePlan,
} from '../../src/typokinetics/panel-grid/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: 7fdf541d5c7e (colour-block split panels, small tags, a big wordmark) is the default; 9f71d21bf87a
// (rectangles of different sizes across black) is a wide gutter { gap: 0.05 }; c2cf4f7db785 (red bars, a grid of clips)
// is { palette: 'signal', panels: 6, tag: { font: 'Archivo Narrow' } }; debd42b6eae8 (square beat-cut tiles, chunky red and
// white) is { palette: 'signal', panels: 2 }.
const VARIANTS = [{ gap: 0.05 }, { palette: 'signal', panels: 6, tag: { font: 'Archivo Narrow' } }, { palette: 'signal', panels: 2 }];
conform('panel-grid', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
/** The demo's type region (the right of a 1920 × 1080 frame). */
const REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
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
const planOf = (lines: LyricLine[], options: unknown = {}, fps = 30, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
/** The drawn frames from `from` to `to` at fps. */
const frames = (from: number, to: number, fps: number) => {
  const first = Math.ceil(from * fps - 1e-6);
  return Array.from({ length: Math.max(0, Math.ceil(to * fps - 1e-6) - first) }, (_, i) => (first + i) / fps);
};
const panelsOf = (p: StylePlan) => p.blocks.flatMap(b => b.panels.map(panel => ({ b, panel })));
const textOf = (x: Panel) => x.unit.words.map(w => w.text).join(' ');
const poseOf = (p: StylePlan, panel: Panel, t: number) => drawAt(p, t).find(x => x.panel === panel);
/** Whole at t: at rest (no move, no wipe) with every word of it shown in full. */
const wholeAt = (p: StylePlan, panel: Panel, t: number) => {
  const pose = poseOf(p, panel, t);
  if (!pose || pose.dx !== 0 || pose.dy !== 0 || pose.open < 1) return false;
  if (panel.tags.length && pose.opacity < 1) return false;
  if (panel.title && (!pose.title || pose.title.opacity < 1)) return false;
  return true;
};
/** From the drawn frames: when a panel is first drawn, when each of its words is first readable, and how long it stands whole. */
const measured = (p: StylePlan, b: Block, panel: Panel, fps: number) => {
  let first = Infinity;
  let wholeFor = 0;
  const readable = panel.unit.words.map(() => Infinity);
  const t0 = panel.unit.title?.[0] ?? -1;
  const t1 = panel.unit.title?.[1] ?? -1;
  for (const t of frames(Math.max(0, panel.unit.from - 0.3), Math.min(b.gone + 0.1, panel.unit.from + 30), fps)) {
    const pose = poseOf(p, panel, t);
    if (!pose) continue;
    first = Math.min(first, t);
    panel.unit.words.forEach((_, k) => {
      const shown = k >= t0 && k <= t1 ? !!pose.title && pose.title.opacity > 0 : pose.opacity > 0;
      if (shown) readable[k] = Math.min(readable[k], t);
    });
    if (wholeAt(p, panel, t)) wholeFor += 1 / fps;
  }
  return { first, readable, wholeFor };
};
/** At most `cap` of the frames in any second. */
const worstSecond = (fs: number[], fps: number) => {
  const s = [...fs].sort((a, b) => a - b);
  let worst = 0;
  for (const a of s) worst = Math.max(worst, s.filter(f => f >= a && f < a + fps).length);
  return worst;
};
/** The first drawn frame of each panel, of each push, and of each title in the key colour. */
const arrivals = (p: StylePlan, fps: number) => ({
  panels: panelsOf(p).map(({ panel }) => Math.floor(panel.unit.from * fps + 1e-6) + 1),
  passes: p.blocks.filter(b => b.exit === 'push' && Number.isFinite(b.exitAt)).map(b => Math.floor(b.exitAt * fps + 1e-6) + 1),
  keys: panelsOf(p)
    .filter(({ panel }) => panel.title?.key)
    .map(({ panel }) => Math.ceil(panel.unit.titleAt * fps - 1e-6)),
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
  // every sung word is drawn, once
  const drawn = panelsOf(p).flatMap(({ panel }) => panel.unit.words.map(w => `${w.lineId}@${w.start}`));
  const sung = lines.flatMap(l => (l.words ?? []).map(w => `${l.id}@${Math.max(0, w.start)}`));
  if (drawn.length !== new Set(drawn).size) bad.push('a word is drawn twice');
  for (const s of sung) if (!drawn.includes(s)) bad.push(`the word ${s} is never drawn`);
  for (const { b, panel } of panelsOf(p)) {
    const m = measured(p, b, panel, fps);
    const ws = panel.unit.words;
    if (Math.abs(m.first - ws[0].start) > 0.2 + 1e-6) bad.push(`"${textOf(panel)}" first drawn ${(m.first - ws[0].start).toFixed(3)} s from its first word`);
    ws.forEach((w, k) => {
      if (m.readable[k] > w.start + 0.2 + 1e-6) bad.push(`"${w.text}" at ${w.start} readable only at ${m.readable[k].toFixed(3)}`);
      if (m.readable[k] < w.start - EARLY - 1e-6) bad.push(`"${w.text}" at ${w.start} shown ${(w.start - m.readable[k]).toFixed(2)} s early`);
    });
    if (m.wholeFor < WHOLE - 1e-6) bad.push(`"${textOf(panel)}" at ${ws[0].start} whole ${m.wholeFor.toFixed(3)} s`);
    // a panel can carry the end of one line and the start of the next on a fast chant, but its rows never mix lines
    const tagLines = new Set(ws.filter((_, k) => !panel.unit.title || k < panel.unit.title[0] || k > panel.unit.title[1]).map(w => w.lineId)).size;
    if (panel.tags.length < tagLines) bad.push(`"${textOf(panel)}": ${tagLines} lines in ${panel.tags.length} rows`);
    if (ws.length > 6) bad.push(`"${textOf(panel)}" has ${ws.length} words`);
  }
  const a = arrivals(p, fps);
  if (worstSecond(a.panels, fps) > 3) bad.push(`${worstSecond(a.panels, fps)} panels arrive in a second`);
  if (worstSecond(a.passes, fps) > 2) bad.push(`${worstSecond(a.passes, fps)} pushes start in a second`);
  if (worstSecond(a.keys, fps) > KEY_CAP) bad.push(`${worstSecond(a.keys, fps)} key-colour titles land in a second`);
  // a shown tag or title is never covered by a panel drawn over it before it has stood whole 0.25 s
  const end = Math.max(...p.blocks.map(b => b.gone).filter(Number.isFinite), 0);
  for (const t of frames(0, end, fps)) {
    const poses = drawAt(p, t);
    const blocks = new Set(poses.map(x => x.block));
    if (blocks.size > 2) bad.push(`${blocks.size} blocks at ${t.toFixed(3)}`);
    if (blocks.size === 2 && ![...blocks].some(b => b.exit === 'push' && t > b.exitAt)) bad.push(`two blocks at ${t.toFixed(3)} with no push`);
    poses.forEach((under, i) => {
      if (t - under.panel.unit.land >= WHOLE - 1e-6 || under.opacity <= 0) return;
      const texts = under.panel.tags.map(r => ({ x: r.x + under.dx, y: r.y + under.dy, w: r.w, h: under.block.tagSize }));
      for (const over of poses.slice(i + 1)) {
        const rect = { x: over.panel.x + over.dx, y: over.panel.y + over.dy, w: over.panel.w * over.open, h: over.panel.h };
        if (texts.some(x => overlaps(x, rect))) bad.push(`"${textOf(under.panel)}" covered at ${t.toFixed(3)} by "${textOf(over.panel)}"`);
      }
    });
  }
  return bad;
};

for (const fps of [24, 30, 60])
  for (const given of fps === 30 ? LOOKS : [{}])
    for (const beats of [false, true])
      for (const [name, lines] of Object.entries(SONGS))
        test(`panel-grid (${JSON.stringify(given)}, ${fps} fps${beats ? ', beats' : ''}): ${name}: first drawn within 0.2 s, every word readable by 0.2 s after it is sung and not 0.4 s before, whole 0.25 s, at most 3 arrivals, 2 pushes and 3 key titles a second, no tag covered`, () => {
          const p = planOf(lines, given, fps, REGION, manifestOf(200, [], beats ? BEATS : []));
          assert.deepEqual(problems(p, lines, fps), []);
        });

test('panel-grid: the bars catch what they guard (needs: a plan broken each way fails its bar)', () => {
  const lines = SONGS['the demo verse'];
  const p = planOf(lines);
  assert.deepEqual(problems(p, lines, 30), []);
  const clone = (): StylePlan => structuredClone(p);
  // a panel whose tag shows late
  let q = clone();
  const u = q.blocks[3].panels[0].unit;
  u.land += 0.3;
  u.titleAt = Math.max(u.titleAt, u.land);
  u.titleWhole = Math.max(u.titleWhole, u.land);
  assert.ok(problems(q, lines, 30).some(x => /readable only/.test(x)));
  // every panel arriving at once
  q = clone();
  for (const b of q.blocks.slice(0, 6)) for (const x of b.panels) x.unit.from = 16;
  assert.ok(problems(q, lines, 30).some(x => /panels arrive in a second/.test(x)));
  // five titles landing in one second, all in the key colour: the cap holds three back
  const all = planOf(verse());
  const titled = panelsOf(all).filter(x => x.panel.title).slice(0, 5);
  assert.equal(titled.length, 5);
  titled.forEach((x, k) => (x.panel.unit.titleAt = 20 + 0.15 * k));
  const keyed: StylePlan = { ...all, blocks: all.blocks.map(b => ({ ...b, panels: b.panels.map(x => (x.title ? { ...x, title: { ...x.title, key: true } } : x)) })) };
  assert.ok(worstSecond(arrivals(keyed, 30).keys, 30) > KEY_CAP);
  assert.ok(worstSecond(arrivals(keyCapped(keyed), 30).keys, 30) <= KEY_CAP);
  // a block that stays while the next one comes in (no push): two blocks over each other
  q = clone();
  for (const b of q.blocks) if (b.exit === 'push') b.exit = 'leave';
  for (const b of q.blocks) b.exitAt = b.gone = b.from + 3;
  assert.ok(problems(q, lines, 30).some(x => /blocks at|no push|covered/.test(x)));
});

test('panel-grid: every swatch keeps its ink at 4.5 or more on both ends of its wash, dark at or under light in each channel (so on every point between), its flat colour too, and each title on its band', () => {
  const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const swatches = (pal: (typeof PALETTE)[keyof typeof PALETTE]) => [...pal.colours, pal.band];
  const check = (pal: (typeof PALETTE)[keyof typeof PALETTE], what: string) => {
    for (const s of swatches(pal)) {
      assert.ok(inkContrast(s) >= CONTRAST, `${what}: ${JSON.stringify(s)} ink ${inkContrast(s).toFixed(2)}`);
      const [d, l] = [rgb(s.dark), rgb(s.light)];
      assert.ok(d.every((v, i) => v <= l[i]), `${what}: ${s.dark} over ${s.light}`);
      for (const wash of ['negative', 'positive'] as const) assert.ok(contrast(s.ink, flatOf(s, wash)) >= CONTRAST);
    }
    assert.ok(Math.min(contrast(pal.key, pal.band.dark), contrast(pal.key, pal.band.light)) >= CONTRAST, `${what}: key on band`);
  };
  for (const name of PALETTES) check(PALETTE[name], name);
  // the video's colours: kept only where they hold the contrast
  for (const name of PALETTES)
    for (const accent of ['#ff2d55', '#00ff88', '#222244', '#ffffff', '#777777', '#123', 'not a colour'])
      for (const hero of ['#ffd23f', '#333333', '#ff0000', '#ffffff'])
        check(paletteOf(trusted({ palette: name }), { accent, hero }), `${name} with ${accent} / ${hero}`);
  // needs: a raw video colour as a swatch would not hold (a mid grey under white ink)
  assert.ok(contrast('#ffffff', '#777777') < CONTRAST);
  assert.notEqual(paletteOf(trusted({}), { hero: '#333333' }).key, '#333333');
  // only titles take the key colour; a title's words are marked words
  for (const lines of Object.values(SONGS))
    for (const { panel } of panelsOf(planOf(lines))) {
      if (!panel.title) continue;
      const [a, b] = panel.unit.title!;
      assert.ok(panel.unit.words.slice(a, b + 1).every(w => w.marked));
    }
});

test('panel-grid: the tags keep the floor (0.045 of the shorter side) at the demo size, and a quarter of the title beside them; at 300 × 200 and 500 × 300 they shrink only to fit (median and least logged)', t => {
  const sizes = (region: Region) => {
    const out: number[] = [];
    for (const lines of [verse(), run(4, 8, 0.12, 0.3), SONGS['a chant of two-word lines 0.5 s apart']])
      for (const given of LOOKS) {
        const p = planOf(lines, given, 30, region);
        for (const b of p.blocks) {
          out.push(b.tagSize / Math.min(region.width, region.height));
          for (const x of b.panels) if (x.title) assert.ok(b.tagSize >= QUARTER * x.title.size * x.title.grow - 1e-6 || b.tagSize >= QUARTER * x.title.size - 1e-6, `tag ${b.tagSize} beside title ${x.title.size}`);
        }
      }
    out.sort((a, b) => a - b);
    return { median: out[Math.floor(out.length / 2)], least: out[0] };
  };
  const demo = sizes(REGION);
  t.diagnostic(`demo region: median ${demo.median.toFixed(4)}, least ${demo.least.toFixed(4)} of the shorter side`);
  assert.ok(demo.least >= FLOOR - 1e-9);
  for (const region of SMALL) {
    const s = sizes(region);
    t.diagnostic(`${region.width} × ${region.height}: median ${s.median.toFixed(4)}, least ${s.least.toFixed(4)}`);
    assert.ok(s.median >= FLOOR - 1e-9, `${region.width} × ${region.height}: median ${s.median}`);
    assert.ok(s.least >= 0.6 * FLOOR, `${region.width} × ${region.height}: least ${s.least}`);
  }
});

test('panel-grid: no word it draws leaves the region at any frame (the demo region, 300 × 200 and 500 × 300), arriving, resting, pushed or leaving', () => {
  const songs = [verse(), run(4, 8, 0.12, 0.3), [line('w', "grandfather's unbelievably wonderful", 1, 3, [1, 1.5, 2.2], "grandfather's <b>unbelievably</b> wonderful")], [line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]];
  for (const given of LOOKS)
    for (const region of [REGION, ...SMALL])
      for (const lines of songs) {
        const p = planOf(lines, given, 30, region);
        const end = Math.max(...p.blocks.map(b => b.gone));
        for (const t of frames(0, end, 30))
          for (const b of boxesAt(p, t))
            assert.ok(
              b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
              `${JSON.stringify(given)} "${b.text}" at ${t.toFixed(2)}: ${b.x.toFixed(1)},${b.y.toFixed(1)} ${b.w.toFixed(1)}×${b.h.toFixed(1)} leaves ${JSON.stringify(region)}`,
            );
        // at rest the panels lie inside the region too
        for (const b of p.blocks) for (const x of b.panels) assert.ok(x.x >= region.x - 0.5 && x.y >= region.y - 0.5 && x.x + x.w <= region.x + region.width + 0.5 && x.y + x.h <= region.y + region.height + 0.5);
      }
  // needs: a pushed block's tags would cross the edge if they did not fade on the way out
  const p = planOf(verse());
  const crosses = p.blocks
    .filter(b => b.exit === 'push')
    .some(b =>
      frames(b.exitAt, b.gone, 60).some(t =>
        drawAt(p, t)
          .filter(x => x.block === b)
          .some(x => x.panel.tags.some(r => r.x + x.dx < REGION.x || r.x + r.w + x.dx > REGION.x + REGION.width || r.y + x.dy < 0 || r.y + x.dy + b.tagSize > REGION.height)),
      ),
    );
  assert.ok(crosses);
});

test("panel-grid: a part's last block is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, at three room sizes; with an empty manifest.lyrics it is not bound", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + PART_MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung], 'we run the <b>thunder</b>'), metadata: { section: 'verse', htmlText: 'we run the <b>thunder</b>' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'panel-grid', chorus: 'other' } as never, ['panel-grid', 'other']);
      const mine = parts.find(x => x.id === 'panel-grid')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: 30, measure: STAND_IN_MEASURE });
      const last = p.blocks.filter(b => b.panels.some(x => x.unit.words[0].lineId === 'v1')).at(-1)!;
      const bound = chorus - PART_MARGIN - 1 / 30;
      for (const x of last.panels) assert.ok(measured(p, last, x, 30).wholeFor >= WHOLE - 1e-6, `room ${room}: "${textOf(x)}" whole too short`);
      for (const t of frames(chorus - PART_MARGIN + 1e-3, chorus + 1.2, 30)) assert.deepEqual(drawAt(p, t), [], `room ${room} ${JSON.stringify(given)}: drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6, `room ${room}: gone at ${last.gone}`);
      const free = planOf(mine.lines, given, 30, REGION, manifestOf(20));
      assert.ok(free.blocks.filter(b => b.panels.some(x => x.unit.words[0].lineId === 'v1')).at(-1)!.gone > bound, 'unbound with an empty manifest.lyrics');
    }
});

test('panel-grid: edge cases: a one-word line, a one-letter word, a held word, an empty line, a 20-word line, no word times, no beats, Telugu and Japanese, overlapping lines, a long gap', () => {
  // a one-word line and a one-letter word: a panel each, its tag the word
  let p = planOf([line('a', 'go', 1, 1.6, [1]), line('b', 'I', 3, 3.3, [3])]);
  assert.deepEqual(panelsOf(p).map(x => textOf(x.panel)), ['GO', 'I']);
  assert.deepEqual(panelsOf(p).map(x => x.panel.tags.map(r => r.text)), [['GO'], ['I']]);
  assert.ok(measured(p, p.blocks[1], p.blocks[1].panels[0], 30).wholeFor >= 0.9, 'a lone short line stays its reading time');
  // a word held 2 s: drawn the whole time it is sung
  p = planOf([line('h', 'standing', 2, 4.2, [2], '<b>standing</b> tall', [4])]);
  for (const t of frames(2.05, 4.1, 30)) assert.ok(boxesAt(p, t).length, `the held word gone at ${t.toFixed(2)}`);
  // an empty line is left out
  p = planOf([line('a', 'one', 1, 2, [1]), line('e', '', 2.5, 3), line('b', 'two', 4, 5, [4])]);
  assert.deepEqual(panelsOf(p).map(x => x.panel.unit.words[0].lineId), ['a', 'b']);
  // a 20-word line: every word drawn, its blocks of about `panels` panels
  const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  const long = [line('l', twenty, 1, 7, Array.from({ length: 20 }, (_, k) => 1 + 0.3 * k))];
  p = planOf(long);
  assert.equal(panelsOf(p).flatMap(x => x.panel.unit.words).length, 20);
  assert.ok(p.blocks.length >= 3 && p.blocks.every(b => b.panels.length <= DEFAULTS.panels + 3), `blocks of ${p.blocks.map(b => b.panels.length)}`);
  assert.deepEqual(problems(p, long, 30), []);
  // no word times: the line's time is shared evenly, and something of it shows to its end
  p = planOf([line('n', 'every window holds a spark', 2, 4)]);
  assert.equal(panelsOf(p).flatMap(x => x.panel.unit.words).length, 5);
  for (const t of frames(2.1, 4, 30)) assert.ok(boxesAt(p, t).length, `nothing at ${t.toFixed(2)}`);
  // beats: a panel lands on a beat where the words allow; without beats it still lands in time
  const lines = run(10, 4, 0.3, 0.9);
  const onBeat = (q: StylePlan) => panelsOf(q).filter(({ panel }) => BEATS.some(b => Math.abs(panel.unit.land - b.t) < 1 / 30 + 1e-6)).length;
  assert.ok(onBeat(planOf(lines, {}, 30, REGION, manifestOf(60, [], BEATS))) > onBeat(planOf(lines)), 'beats move landings onto them');
  // Telugu and Japanese: whole words in the tags
  p = planOf([line('t', 'మనసు 心 love', 1, 3, [1, 1.6, 2.2])]);
  assert.deepEqual(panelsOf(p).flatMap(x => x.panel.tags.map(r => r.text)).join(' ').split(' '), ['మనసు', '心', 'LOVE']);
  // overlapping lines: one block at a time (two only while one pushes the other out), every word drawn
  const over = [line('a', 'the first of two', 1, 4, [1, 1.6, 2.2, 2.8]), line('b', 'the second one', 2.5, 5, [2.5, 3.2, 4])];
  p = planOf(over);
  assert.deepEqual(problems(p, over, 30), []);
  // a long gap: the panels leave and the picture is clear until the next line
  p = planOf([line('a', 'slow words here', 1, 7, [1, 3, 5], undefined, [2.9, 4.9, 7]), line('c', 'after', 30, 31, [30])], {}, 30, REGION, manifestOf(40));
  for (const t of frames(1.1, 7, 30)) assert.ok(boxesAt(p, t).length, `the slow line shows nothing at ${t.toFixed(2)}`);
  for (const t of frames(7 + 1.6 + 0.2, 29.8, 30)) assert.deepEqual(drawAt(p, t), [], `a panel left over at ${t.toFixed(2)}`);
});

test('panel-grid: the grid is rebuilt for each block: tiles of a block never overlap, at most `panels` + 3 a block, a long line split evenly, and a title band runs the width', () => {
  for (const given of LOOKS) {
    const p = planOf(verse(), given);
    const o = trusted(optionsOf(given));
    for (const b of p.blocks) {
      assert.ok(b.panels.length <= o.panels + 3);
      for (let i = 0; i < b.panels.length; i++) for (let j = i + 1; j < b.panels.length; j++) assert.ok(!overlaps(b.panels[i], b.panels[j]), `${b.id}: panels ${i} and ${j} overlap`);
    }
    // the layouts change from block to block
    const shapes = new Set(p.blocks.map(b => b.panels.map(x => `${Math.round(x.x)},${Math.round(x.y)},${Math.round(x.w)},${Math.round(x.h)}`).join('|')));
    assert.ok(shapes.size > p.blocks.length * 0.6, `${shapes.size} layouts for ${p.blocks.length} blocks`);
  }
  const long = planOf([line('l', 'a b c d e f g h i j k l m n', 1, 9, Array.from({ length: 14 }, (_, k) => 1 + 0.55 * k))], { panels: 4 });
  const counts = long.blocks.map(b => b.panels.length);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `split ${counts}`);
});

test('panel-grid: each look gives its own plan; an option of the wrong kind draws the default; hold lengthens a block before a gap', () => {
  const base = JSON.stringify(planOf(verse()).blocks);
  for (const given of VARIANTS) assert.notEqual(JSON.stringify(planOf(verse(), given).blocks), base, JSON.stringify(given));
  assert.equal(JSON.stringify(planOf(verse(), { panels: 'x', palette: 'neon', wash: 3, tag: { font: 'Comic', size: 'big' }, title: { scale: null }, gap: -1, hold: 'long' }).blocks), JSON.stringify(planOf(verse(), { gap: 0 }).blocks));
  assert.equal(trusted(optionsOf({ panels: 40 })).panels, 6);
  assert.equal(trusted(optionsOf({ panels: 1 })).panels, 2);
  const lines = [line('a', 'go now', 1, 1.6, [1, 1.3]), line('b', 'later', 8, 9, [8])];
  const gone = (o: unknown) => planOf(lines, o).blocks[0].gone;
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
      // the elements a frame draws: a panel's box, the picture and its 4 wash layers, a div a tag row and a title row
      for (const tt of frames(0, demo!.audio.duration, fps))
        busiest = Math.max(
          busiest,
          drawAt(p, tt).reduce((s, x) => s + 6 + x.panel.tags.length + (x.panel.title?.rows.length ?? 0), 0),
        );
    }
  t.diagnostic(`busiest frame: ${busiest} elements`);
  assert.ok(busiest <= 120, `${busiest} elements`);
});
