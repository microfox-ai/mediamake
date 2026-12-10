// letter-mosaic's tests: the conformance tests every style passes, then the style's own, read from what it draws
// (drawAt and boxesAt at the video's frames). Each bar is checked by a function that lists what breaks it, and each such
// function is shown to fail on a plan broken on purpose (the "need" tests), so no check passes by being blind.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/letter-mosaic/options.ts';
import {
  boxesAt,
  CELL,
  CHANGE,
  CHANGE_GAP,
  clusters,
  copyBoxes,
  drawAt,
  EARLY,
  FLOOR,
  inWindow,
  letterIndex,
  lettersAt,
  MAX_CELLS,
  PART_MARGIN,
  pictureOf,
  plan,
  PITCH_PX,
  strideOf,
  glyphRows,
  pictureFit,
  tonesOf,
  toneAt,
  SWIRL_MAX,
  trusted,
  WHOLE,
  unitAt,
  type Cell,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/letter-mosaic/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default, the words' own letters turned along the
// field, is the example c57626ff7e4c with lyric letters): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // c57626ff7e4c as it is: a grid of one letter, H, turned along the flowing field
  { glyph: 'H', swirl: 30 },
  // 26f442abf987 (its dot halftone treatment only): a fine grid of dots coloured by the picture
  { glyph: '●', cell: 0.02 },
  // c7815b9e2a13 (its dot grid only, no moving figure, no footage): the finest grid of small dots, still
  { glyph: '•', cell: 0.018, swirl: 0 },
];
conform('letter-mosaic', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

const FPS = 30;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const say = (o: unknown) => JSON.stringify(o);
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, sections: [], beats: { bpm: null, list: [] }, audio: { src: '', duration } }) as unknown as Manifest;
const sung = (id: string, times: number[], texts: string[], tail = 0.3, metadata?: Record<string, unknown>): LyricLine =>
  ({
    id,
    text: texts.join(' '),
    start: times[0],
    end: times[times.length - 1] + tail,
    words: texts.map((text, i) => ({ text, start: times[i], end: (times[i + 1] ?? times[i] + tail) - 0.02 })),
    ...(metadata && { metadata }),
  }) as unknown as LyricLine;
const bare = (id: string, start: number, end: number, text: string): LyricLine => ({ id, text, start, end, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION, fps = FPS): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps, measure: STAND_IN_MEASURE });
const framesAt = (fps: number, from: number, to: number) => {
  const a = Math.ceil(from * fps - 1e-6);
  const b = Math.floor(to * fps + 1e-6);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / fps);
};

const VOCAB = ['cape', 'on', 'running', 'through', 'the', 'night', 'light', 'it', 'up', 'we', 'are', 'golden', 'never', 'stop'];
const verse = (lines: number, n: number, step: number, gap: number, from = 1): LyricLine[] => {
  const out: LyricLine[] = [];
  let t = from;
  for (let l = 0; l < lines; l++) {
    const times = Array.from({ length: n }, (_, i) => t + i * step);
    out.push(sung(`v${l}`, times, times.map((_, i) => VOCAB[(l * n + i) % VOCAB.length]), Math.min(step, 0.3)));
    t = times[times.length - 1] + gap;
  }
  return out;
};
const FAST = (() => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 10; l++) {
    const n = 3 + (l % 3);
    const times = Array.from({ length: n }, (_, i) => t + i * (0.2 + 0.05 * ((l + i) % 5)));
    out.push(sung(`f${l}`, times, times.map((_, i) => VOCAB[(l * 3 + i) % VOCAB.length]), 0.2));
    t = times[times.length - 1] + 0.35 + 0.1 * (l % 3);
  }
  return out;
})();
const CASES: [string, LyricLine[]][] = [
  ['the fast verse', FAST],
  ['back-to-back lines at 0.12 s a word', verse(6, 6, 0.12, 0.03 + 0.12)],
  ['a chant of two-word lines 0.5 s apart', verse(20, 2, 0.25, 0.25)],
  ['a chant of 0.3 s', verse(20, 2, 0.3, 0.3)],
  ['one-word lines 0.2 s apart', verse(20, 1, 0.2, 0.2)],
  ['one-word lines 0.3 s apart', verse(20, 1, 0.3, 0.3)],
  ['a slow verse', verse(4, 4, 0.45, 1.5)],
];

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = [path.join(os.homedir(), 'MediaMake', 'projects', 'typo-letter-mosaic', 'manifest.json'), path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json')].find(f => fs.existsSync(f)) ?? '';
const demo = DEMO && fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

const mostInASecond = (times: number[]) => {
  const s = [...times].sort((a, b) => a - b);
  let most = 0;
  for (let a = 0, b = 0; a < s.length; a++) {
    while (b < s.length && s[b] < s[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

// ---- the checks: each lists what breaks its bar, read from what is drawn ----

/** The copy's boxes at t, when the copy shows: the first boxes boxesAt gives, one a row. */
const copyAt = (p: StylePlan, t: number) => {
  const unit = unitAt(p, t);
  return unit && unit.rows.length ? { unit, boxes: copyBoxes(p, t) } : null;
};
/** Whether the unit's copy is whole at t: every row drawn, at its resting place and size. */
const whole = (p: StylePlan, t: number, u: Unit) => {
  const c = copyAt(p, t);
  return !!c && c.unit === u && c.boxes.length === u.rows.length && c.boxes.every((b, i) => b.text === u.rows[i].text && Math.abs(b.x - u.rows[i].x) < 1e-6 && Math.abs(b.y - u.rows[i].y) < 1e-6 && Math.abs(b.h - u.rows[i].size) < 1e-6);
};
/**
 * The lead and the whole time, by a viewer's measure: a unit's copy is first drawn whole no later than 0.2 s after its
 * first word is sung (nor before it, beyond a frame), no word of it is drawn more than 0.4 s before it is sung, it stays
 * until its last word is sung, and it is whole for WHOLE counted in drawn frames (unless the song ends first).
 */
const timingProblems = (p: StylePlan, fps: number, songEnd = Infinity): string[] => {
  const out: string[] = [];
  const need = Math.ceil(WHOLE * fps - 1e-9);
  for (const u of p.units) {
    let first: number | undefined;
    let run = 0;
    let best = 0;
    for (const t of framesAt(fps, u.words[0].start - 0.5, u.to + 0.3)) {
      const ok = whole(p, t, u);
      if (ok && first === undefined) first = t;
      run = ok ? run + 1 : 0;
      best = Math.max(best, run);
    }
    const at = u.words[0].start;
    if (first === undefined) {
      out.push(`the unit sung at ${at.toFixed(2)} s is never drawn whole`);
      continue;
    }
    if (first - at > 0.2 + 1e-6) out.push(`the unit sung at ${at.toFixed(2)} s is first whole at ${first.toFixed(3)} s`);
    if (at - first > 1 / fps + 1e-6) out.push(`the unit sung at ${at.toFixed(2)} s shows at ${first.toFixed(3)} s, early`);
    for (const w of u.words) if (w.start - first > EARLY + 1 / fps + 1e-6) out.push(`"${w.text}" drawn ${(w.start - first).toFixed(2)} s before it is sung`);
    const lastDrawn = framesAt(fps, u.from, u.to + 0.3).filter(t => whole(p, t, u)).at(-1)!;
    if (lastDrawn + 1 / fps < u.words.at(-1)!.start - 1e-6 && lastDrawn + 2 / fps < songEnd) out.push(`the unit sung at ${at.toFixed(2)} s is gone before its last word`);
    if (best < need && u.to < songEnd - 1e-6) out.push(`the unit sung at ${at.toFixed(2)} s is whole for ${best} frames, under ${need}`);
  }
  return out;
};
/** No two units' copies on one frame, and no blank frame where one unit hands over to the next directly. */
const handoverProblems = (p: StylePlan, fps: number): string[] => {
  const out: string[] = [];
  for (let i = 0; i + 1 < p.units.length; i++) {
    const a = p.units[i];
    const b = p.units[i + 1];
    // a unit whose next is sung within a second of its own start hands over directly (the plan bridges the gap)
    if (b.words[0].start - a.words[0].start > 1 + 1e-9) continue;
    for (const t of framesAt(fps, a.words[0].start + 0.2, b.words[0].start + 0.2)) {
      const c = copyAt(p, t);
      if (!c) out.push(`a blank frame at ${t.toFixed(3)} s between two units`);
    }
  }
  return out;
};
/** The copy's size floor: no word under FLOOR of the region's shorter side. */
const floorProblems = (p: StylePlan, region: Region): string[] =>
  p.units.filter(u => u.size < FLOOR * Math.min(region.width, region.height) - 1e-6).map(u => `"${u.rows.map(r => r.text).join(' ')}" at ${u.size.toFixed(1)} px`);
/** No cell drawn in the clear window: no cell's turned letter within WINDOW sizes of the copy on screen. */
const windowProblems = (p: StylePlan, times: number[]): string[] => {
  const out: string[] = [];
  for (const t of times) {
    const d = drawAt(p, t);
    if (!d.unit) continue;
    const m = 0.35 * d.unit.size;
    const box = { x: d.unit.box.x - m, y: d.unit.box.y - m, w: d.unit.box.w + 2 * m, h: d.unit.box.h + 2 * m };
    for (const c of d.cells) if (inWindow(p, c.cell, box)) out.push(`a cell at ${c.cell.x.toFixed(0)}, ${c.cell.y.toFixed(0)} in the window at ${t.toFixed(2)} s`);
  }
  return out;
};
/**
 * The cells hold only sung letters: with the lyric glyph, every cell's letter at t is a letter of a unit of the run
 * on screen (nothing of another part) whose words are all sung by t + EARLY, and which is the latest unit to have
 * come (the one on screen, or in a short gap the one just gone) or was on screen within the last CHANGE_GAP + CHANGE
 * (the most a change waits for the twice-a-second cap, plus its sweep); while the grid blanks out, any unit of the
 * run that has come (the run's last unit may be too close to its end for a change: the grid then blanks out early).
 * With one glyph, every cell is it.
 */
const letterProblems = (p: StylePlan, times: number[]): string[] => {
  const out: string[] = [];
  for (const t of times) {
    const d = drawAt(p, t);
    if (!d.run) continue;
    if (p.o.glyph !== 'lyric') {
      for (const c of d.cells) if (c.ch !== p.o.glyph) out.push(`a cell holds "${c.ch}" at ${t.toFixed(2)} s, not ${p.o.glyph}`);
      continue;
    }
    const allowed = new Set<string>();
    const latest = d.run.units.filter(i => p.units[i].from <= t + 1e-9).at(-1);
    for (const i of d.run.units) {
      const u = p.units[i];
      const recent = i === latest || u.to >= t - CHANGE_GAP - CHANGE - 1e-6 || t >= d.run.outAt - 1e-9;
      if (u.from > t + 1e-9 || u.words.some(w => w.start > t + EARLY + 1e-6) || !recent) continue;
      for (const ch of u.letters) allowed.add(ch);
    }
    for (const c of d.cells) if (!allowed.has(c.ch)) out.push(`a cell holds "${c.ch}" at ${t.toFixed(2)} s`);
  }
  return out;
};
/**
 * No run of cells in reading order: along a row, the letter each cell holds is never the one after its left
 * neighbour's in the grid's words (read as the place each cell takes in its own letters), so no row spells the words
 * left to right. `index` stands in for the plan's own placing (the need test gives a reading-order one).
 */
const readingRunProblems = (p: StylePlan, times: number[], index = (cell: Cell, n: number) => letterIndex(p, cell, n)): string[] => {
  const out: string[] = [];
  for (const t of times) {
    const d = drawAt(p, t);
    if (!d.run || p.o.glyph !== 'lyric') continue;
    const at = new Map(d.cells.map(c => [`${c.cell.r},${c.cell.c}`, { c, letters: lettersAt(p, d.run!, c.cell, t) }]));
    for (const { c, letters } of at.values()) {
      const n = letters.length;
      const right = at.get(`${c.cell.r},${c.cell.c + 1}`);
      if (n < 3 || new Set(letters).size < 3 || !right || right.letters !== letters) continue;
      if (index(right.c.cell, n) === (index(c.cell, n) + 1) % n) out.push(`row ${c.cell.r} reads on from "${c.ch}" to "${right.c.ch}" at ${t.toFixed(2)} s`);
    }
  }
  return out;
};
/** A signature of what the grid shows (which cells, which letters), without their turn. */
const gridSig = (p: StylePlan, t: number) =>
  drawAt(p, t)
    .cells.map(c => `${c.cell.r},${c.cell.c}${c.ch}`)
    .join('|');
/**
 * The starts of whole-grid changes (cells sweeping in or out, the letters changing), read from drawn frames: a
 * change starts on a frame that differs from the one before after 0.15 s of steady frames.
 */
const gridChanges = (p: StylePlan, fps: number, from: number, to: number): number[] => {
  const out: number[] = [];
  let prev = gridSig(p, from - 1 / fps);
  let lastChanged = -Infinity;
  for (const t of framesAt(fps, from, to)) {
    const s = gridSig(p, t);
    if (s !== prev) {
      // a frame that changes after 0.15 s with none starts a new change (a sweep's sparse ends stay one change)
      if (t - lastChanged > 0.15 + 1e-9) out.push(t);
      lastChanged = t;
    }
    prev = s;
  }
  return out;
};
/** At most 2 whole-grid changes start in any second, counted from drawn frames (at 60 fps) and from the plan. */
const changeProblems = (p: StylePlan, from: number, to: number): string[] => {
  const out: string[] = [];
  const drawn = gridChanges(p, 60, from, to);
  if (mostInASecond(drawn) > 2) out.push(`${mostInASecond(drawn)} grid changes start in one second (drawn)`);
  const planned = p.runs.flatMap(r => [...r.changes.map(c => c.at), r.outAt]);
  if (mostInASecond(planned) > 2) out.push(`${mostInASecond(planned)} grid changes start in one second (planned)`);
  return out;
};
/** No cell turns faster than `swirl` degrees a second, and no cell moves from its place. */
const swirlProblems = (p: StylePlan, times: number[], fps: number): string[] => {
  const out: string[] = [];
  const most = p.o.swirl / fps + 1e-6;
  for (const t of times) {
    const a = new Map(drawAt(p, t).cells.map(c => [`${c.cell.r},${c.cell.c}`, c]));
    for (const c of drawAt(p, t + 1 / fps).cells) {
      const b = a.get(`${c.cell.r},${c.cell.c}`);
      if (!b) continue;
      if (Math.abs(c.angle - b.angle) > most) out.push(`a cell turns ${(Math.abs(c.angle - b.angle) * fps).toFixed(1)}° a second at ${t.toFixed(2)} s`);
      if (c.cell.x !== b.cell.x || c.cell.y !== b.cell.y) out.push(`a cell moves at ${t.toFixed(2)} s`);
    }
  }
  return out;
};

const samples = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((i + 0.5) * (to - from)) / n);

test('letter-mosaic: the copy is drawn within 0.2 s of being sung, never 0.4 s early, stays while sung, and is whole for 0.25 s at 24, 30 and 60 fps', () => {
  for (const fps of [24, 30, 60])
    for (const look of LOOKS)
      for (const [name, lines] of CASES) {
        const p = planOf(lines, look, manifestOf(60), REGION, fps);
        assert.deepEqual(timingProblems(p, fps).slice(0, 3), [], `${say(look)} ${name} at ${fps} fps`);
        assert.deepEqual(handoverProblems(p, fps).slice(0, 3), [], `${say(look)} ${name} at ${fps} fps`);
      }
});

test('letter-mosaic (need): the timing and handover checks fail on a unit drawn late, early, cut short or with a blank frame', () => {
  const lines = verse(4, 3, 0.3, 0.5);
  const late = planOf(lines);
  late.units[1].from += 0.3;
  assert.ok(timingProblems(late, FPS).some(s => s.includes('first whole')));
  const early = planOf(lines);
  early.units[1].from -= 0.2;
  early.units[0].to -= 0.2;
  assert.ok(timingProblems(early, FPS).some(s => s.includes('early')));
  const short = planOf(lines);
  short.units[1].to = short.units[1].from + 0.1;
  assert.ok(timingProblems(short, FPS).some(s => s.includes('frames, under') || s.includes('before its last word')));
  const gap = planOf(lines);
  const k = gap.units.findIndex((u, i) => i + 1 < gap.units.length && Math.abs(u.to - gap.units[i + 1].from) < 1e-6);
  assert.ok(k >= 0, 'a direct handover in the verse');
  gap.units[k + 1].from += 1 / FPS;
  gap.units[k].to = gap.units[k + 1].from;
  gap.units[k].to -= 1 / FPS;
  assert.ok(handoverProblems(gap, FPS).length > 0);
});

test('letter-mosaic: the copy keeps the size floor in three regions, and the floor check fails on a small copy (need)', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, SMALL])
    for (const look of LOOKS) {
      const lines = [...FAST, sung('long', [14, 14.4, 15, 15.3], ['Supercalifragilisticexpialidocious', 'indeed', 'and', 'yes'])];
      const p = planOf(lines, look, manifestOf(20), region);
      assert.deepEqual(floorProblems(p, region), [], `${say(look)} ${JSON.stringify(region)}`);
    }
  const p = planOf(FAST);
  p.units[0].size = 10;
  assert.equal(floorProblems(p, REGION).length, 1);
});

test('letter-mosaic: no cell is drawn in the clear window round the copy, at any region (and the check fails on a cell put there)', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, SMALL])
    for (const look of LOOKS)
      for (const [name, lines] of CASES.slice(0, 3)) {
        const p = planOf(lines, look, manifestOf(30), region);
        assert.deepEqual(windowProblems(p, samples(1, 12, 30)).slice(0, 3), [], `${say(look)} ${name} ${JSON.stringify(region)}`);
      }
  const p = planOf(verse(2, 3, 0.4, 0.5));
  p.runs[0].hidden = p.runs[0].hidden.map(() => 0);
  assert.ok(windowProblems(p, samples(1.5, 2.5, 5)).length > 0);
});

test('letter-mosaic: the cells hold only letters already sung (within 0.4 s) of the unit on screen, or the one glyph (and the check fails on another letter)', () => {
  for (const look of LOOKS)
    for (const [name, lines] of CASES) {
      const p = planOf(lines, look, manifestOf(40));
      assert.deepEqual(letterProblems(p, samples(0.5, 12, 60)).slice(0, 3), [], `${say(look)} ${name}`);
    }
  const p = planOf(verse(3, 3, 0.4, 0.5));
  p.runs[0].changes[0].letters = ['Q'];
  assert.ok(letterProblems(p, samples(1.2, 1.6, 4)).length > 0);
  // a letter from a word sung well after: the check fails
  const q = planOf(verse(3, 3, 0.4, 0.5));
  q.runs[0].changes[0].letters = q.units.at(-1)!.letters;
  assert.ok(letterProblems(q, samples(1.2, 1.6, 4)).length > 0);
});

test('letter-mosaic: no row of cells reads as a line (a cell never holds the letter after the one on its left), and the check fails on a plain left-to-right fill', () => {
  for (const n of [3, 4, 5, 6, 7, 9, 12, 20]) {
    const a = strideOf(n);
    assert.ok(a !== 1 && (a === 0 || a % n !== 1), `stride ${a} for ${n} letters`);
  }
  for (const look of [{}, { cell: 0.08 }, { cell: 0.018 }])
    for (const [name, lines] of [...CASES.slice(0, 3), ['long words', [sung('w', [1, 1.3, 1.6], ['running', 'through', 'everything'], 1)]]] as [string, LyricLine[]][]) {
      const p = planOf(lines, look, manifestOf(40));
      assert.deepEqual(readingRunProblems(p, samples(1, 6, 12)).slice(0, 3), [], `${say(look)} ${name}`);
    }
  // need: a grid filled left to right in reading order is caught
  const p = planOf([sung('w', [1, 1.3, 1.6], ['running', 'through', 'everything'], 1)]);
  assert.ok(readingRunProblems(p, [2], (cell, n) => (cell.r * p.cols + cell.c) % n).length > 0);
});

test('letter-mosaic: at most 2 whole-grid changes start in any second (in, letters, out), and the check fails on changes crowded together', () => {
  for (const look of LOOKS)
    for (const [name, lines] of CASES) {
      const p = planOf(lines, look, manifestOf(40));
      assert.deepEqual(changeProblems(p, 0, 14), [], `${say(look)} ${name}`);
      for (const r of p.runs) for (let i = 1; i < r.changes.length; i++) assert.ok(r.changes[i].at - r.changes[i - 1].at >= CHANGE_GAP - 1e-9);
    }
  const p = planOf(FAST);
  const r = p.runs[0];
  assert.ok(r.changes.length >= 2, 'the fast verse changes letters');
  r.changes[1].at = r.changes[0].at + 0.1;
  r.changes.push({ ...r.changes[1], at: r.changes[0].at + 0.3 });
  assert.ok(changeProblems(p, 0, 14).length > 0);
});

test('letter-mosaic: the swirl turns no cell faster than swirl degrees a second, swirl 0 is still, and no cell moves (the check fails on a fast swirl)', () => {
  const lines = verse(2, 4, 0.45, 0.5);
  for (const swirl of [0, 20, SWIRL_MAX]) {
    const p = planOf(lines, { swirl });
    assert.ok(drawAt(p, 2.5).cells.length > 100, 'the grid is up');
    assert.deepEqual(swirlProblems(p, samples(1.5, 4, 20), FPS).slice(0, 3), [], `swirl ${swirl}`);
    const turned = drawAt(p, 2).cells.map(c => c.angle);
    const later = drawAt(p, 3).cells.map(c => c.angle);
    if (swirl === 0) assert.deepEqual(turned, later);
    else assert.ok(turned.some((a, i) => Math.abs(a - later[i]) > 0.5), `swirl ${swirl} does not turn`);
  }
  // a swirl above the bound takes the bound; and the check fails on a plan that turns faster than it says
  assert.equal(trusted({ swirl: 200 }).swirl, SWIRL_MAX);
  const p = planOf(lines, { swirl: 20 });
  p.swirlSwing = p.swirlSwing.map(v => 5 * v);
  assert.ok(swirlProblems(p, samples(1.5, 4, 20), FPS).length > 0);
});

test('letter-mosaic: the grid keeps its cap (at most 2500 cells, never under 10 px apart) at every cell size and region, and sweeps in across it', () => {
  const lines = [sung('a', [1, 1.3], ['hold', 'on'], 2)];
  for (const cell of [CELL.least, DEFAULTS.cell, CELL.most])
    for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 0, y: 0, width: 1080, height: 1920 }, SMALL]) {
      const p = planOf(lines, { cell }, manifestOf(5), region);
      assert.ok(p.cells.length <= MAX_CELLS && p.pitch >= PITCH_PX - 1e-9, `${cell} ${JSON.stringify(region)}: ${p.cells.length} cells ${p.pitch.toFixed(1)} px apart`);
    }
  // the sweep in: half way through it, some cells are in and some are not yet
  const p = planOf(lines);
  const r = p.runs[0];
  const all = drawAt(p, r.inAt + r.inDur + 0.05).cells.length;
  const half = drawAt(p, r.inAt + r.inDur / 2).cells.length;
  assert.ok(half > 0.15 * all && half < 0.85 * all, `${half} of ${all} cells half way through the sweep`);
  const out = drawAt(p, r.outAt + r.outDur / 2).cells.length;
  assert.ok(out > 0.15 * all && out < 0.85 * all, `${out} of ${all} cells half way through the blank-out`);
  assert.equal(drawAt(p, r.end + 0.01).cells.length, 0);
});

test('letter-mosaic: only a marked word takes the key colour, at most 3 times a second', () => {
  const line = sung('h', [1, 1.2, 1.4], ['light', 'it', 'up'], 0.4, { htmlText: 'light <b>it</b> up' });
  const u = planOf([line]).units[0];
  assert.deepEqual(
    u.rows.flatMap(r => r.words).map(w => [w.text, w.key]),
    [
      ['LIGHT', false],
      ['IT', true],
      ['UP', false],
    ],
  );
  const many = Array.from({ length: 12 }, (_, i) => sung(`m${i}`, [1 + i * 0.25], ['go'], 0.1, { htmlText: '<b>go</b>' }));
  const keyed = planOf(many).units.filter(x => x.key.some(Boolean)).map(x => x.from);
  assert.ok(mostInASecond(keyed) <= 3, `${mostInASecond(keyed)} keyed arrivals in a second`);
  assert.ok(planOf([sung('n', [1, 1.3], ['no', 'marks'])]).units.every(x => x.key.every(k => !k)));
});

test('letter-mosaic: a slow line keeps something on screen while sung; a long gap and the last frame are empty', () => {
  const slow = sung('slow', [1, 2.4, 3.9], ['all', 'the', 'way'], 1.5);
  const next = sung('next', [8, 8.3], ['come', 'back'], 0.4);
  for (const look of LOOKS) {
    const p = planOf([slow, next], look, manifestOf(9.5));
    for (const t of framesAt(FPS, 1, slow.end)) assert.ok(boxesAt(p, t).length || drawAt(p, t).unit, `${say(look)}: nothing at ${t.toFixed(2)} s`);
    for (const t of framesAt(FPS, slow.end + 1.85, 7.95)) {
      const d = drawAt(p, t);
      assert.ok(!d.unit && !d.cells.length, `${say(look)}: left over at ${t.toFixed(2)} s`);
    }
    const last = drawAt(p, 9.5 - 1 / FPS);
    assert.ok(!last.unit && !last.cells.length, `${say(look)}: something on the last frame`);
  }
});

test('letter-mosaic: the same frame draws the same whatever frame came before', () => {
  const p = planOf(FAST);
  const ts = samples(1, 10, 25);
  const forward = ts.map(t => JSON.stringify(drawAt(p, t)));
  const backward = [...ts].reverse().map(t => JSON.stringify(drawAt(p, t))).reverse();
  assert.deepEqual(backward, forward);
  assert.deepEqual(JSON.stringify(drawAt(planOf(FAST), 3.3)), JSON.stringify(drawAt(p, 3.3)));
});

const STYLE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'typokinetics', 'letter-mosaic');
test('letter-mosaic: nothing reads the picture: no pixel read, no image decode, no canvas in the plan or the scene; the artwork is drawn with both layers', () => {
  for (const f of ['plan.ts', 'options.ts', 'index.tsx']) {
    const src = fs.readFileSync(path.join(STYLE, f), 'utf8');
    for (const bad of ['getImageData', 'createImageBitmap', 'new Image', '.decode(', 'getContext', 'OffscreenCanvas', 'readPixels', 'artwork.src', 'artwork?.src'])
      assert.ok(!src.includes(bad), `${f} has ${bad}`);
  }
  const scene = fs.readFileSync(path.join(STYLE, 'index.tsx'), 'utf8');
  assert.ok(/artworkLayers\(artwork\)/.test(scene) && /layers\.map/.test(scene), 'the scene draws every layer of the artwork');
});

test('letter-mosaic: a number out of range takes the nearest bound, a value of the wrong kind the default, and each look draws differently', () => {
  assert.equal(trusted({ cell: 0.001 }).cell, CELL.least);
  assert.equal(trusted({ cell: 0.5 }).cell, CELL.most);
  assert.equal(trusted({ swirl: -3 }).swirl, 0);
  assert.equal(trusted({ swirl: 500 }).swirl, SWIRL_MAX);
  assert.equal(trusted({ cell: 'big' }).cell, DEFAULTS.cell);
  assert.equal(trusted({ swirl: Number.NaN }).swirl, DEFAULTS.swirl);
  assert.equal(trusted({ glyph: 'HH' }).glyph, 'lyric');
  assert.equal(trusted({ glyph: ' ' }).glyph, 'lyric');
  assert.equal(trusted({ glyph: 'H' }).glyph, 'H');
  assert.equal(trusted({ glyph: 'పా' }).glyph, 'పా');
  assert.deepEqual(trusted({ inside: { from: { x0: 0.5, x1: 0.52 } } }).inside.from, DEFAULTS.inside.from);
  assert.deepEqual(trusted({ inside: { from: { x0: 0.5 } } }).inside.from, { x0: 0.5, y0: 0, x1: 1, y1: 1 });
  assert.deepEqual(trusted({ inside: { from: { x0: -2, x1: 0.4 } } }).inside.from, { x0: 0, y0: 0, x1: 0.4, y1: 1 });
  const lines = verse(3, 3, 0.4, 0.6);
  const sig = (p: StylePlan) => framesAt(10, 1, 6).map(t => JSON.stringify(drawAt(p, t).cells.slice(0, 40).map(c => [c.ch, Math.round(c.angle)])) + p.cells.length).join('|');
  const seen = new Set<string>();
  for (const look of [...LOOKS, { swirl: 0 }]) {
    const s = sig(planOf(lines, look));
    assert.ok(!seen.has(s), `${say(look)} draws the same as another look`);
    seen.add(s);
  }
  const base = sig(planOf(lines));
  for (const bad of [{ glyph: 12 }, { cell: 'big' }, { swirl: 'x' }, { inside: 'x' }]) assert.equal(sig(planOf(lines, bad)), base, say(bad));
});

/** Cells drawn outside the picture's box: none should be, so the grid's outline is the picture's. */
const pictureProblems = (p: StylePlan, times: number[]): string[] => {
  const out: string[] = [];
  const b = p.picture;
  for (const t of times)
    for (const c of drawAt(p, t).cells)
      if (c.cell.x < b.x - 1e-6 || c.cell.x > b.x + b.w + 1e-6 || c.cell.y < b.y - 1e-6 || c.cell.y > b.y + b.h + 1e-6) out.push(`a cell at ${c.cell.x.toFixed(0)}, ${c.cell.y.toFixed(0)} outside the picture at ${t.toFixed(2)} s`);
  return out;
};

test('letter-mosaic: the grid is drawn only over the picture box, all of the box laid inside the grid and centred, as pictureFit lays the picture (and the check fails on a cell outside it)', () => {
  const lines = verse(3, 3, 0.4, 0.6);
  const frame = { width: 1920, height: 1080 };
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, SMALL, { x: 0, y: 0, width: 1080, height: 1920 }])
    for (const look of [...LOOKS, { inside: { from: { x0: 0, y0: 0, x1: 0.42, y1: 1 } } }, { inside: { from: { x0: 0.1, y0: 0.6, x1: 0.9, y1: 0.8 } } }]) {
      const p = plan({ lines, region, options: optionsOf(look), manifest: manifestOf(30), fps: FPS, measure: STAND_IN_MEASURE, aspect: frame.width / frame.height });
      const b = p.picture;
      assert.ok(b.x >= p.X0 - 1e-6 && b.y >= p.Y0 - 1e-6 && b.x + b.w <= p.X0 + p.W + 1e-6 && b.y + b.h <= p.Y0 + p.H + 1e-6, `${say(look)}: the box lies inside the grid`);
      assert.ok(Math.abs(b.w - p.W) < 1e-6 || Math.abs(b.h - p.H) < 1e-6, `${say(look)}: the box fills the grid one way`);
      // the picture as the scene lays it: the box's corners land on the plan's box
      const f = p.o.inside.from;
      const { scale, tx, ty } = pictureFit(p, frame);
      assert.ok(Math.abs(tx + scale * f.x0 * frame.width - b.x) < 1e-6 && Math.abs(ty + scale * f.y1 * frame.height - (b.y + b.h)) < 1e-6, `${say(look)}: the picture lies on the box`);
      assert.deepEqual(pictureProblems(p, samples(1, 6, 8)).slice(0, 3), [], `${say(look)} ${JSON.stringify(region)}`);
    }
  // the whole 16:9 frame in a tall region: a band across the middle, the cells above and below it are not drawn
  const p = planOf(lines);
  assert.ok(p.outside.some(Boolean) && p.outside.some(v => !v));
  p.outside = p.outside.map(() => 0);
  assert.ok(pictureProblems(p, samples(1, 6, 8)).length > 0);
});

/** The grid's letters as elements: one <text> a row with letters in it. */
const rowElements = (p: StylePlan, t: number) => glyphRows(p, drawAt(p, t).cells, 0.73);

test('letter-mosaic: a row of cells is one element in any script (Latin, Telugu, Japanese), at the demo region, at 300x200 and at the smallest cell (and the check fails on one element a cell)', () => {
  const DEMO_REGION: Region = { x: 884, y: 0, width: 1012, height: 1080 };
  const scripts: [string, LyricLine[]][] = [
    ['Latin', [bare('a', 1, 4, 'every window holds')]],
    ['Telugu', [bare('a', 1, 4, 'మనసు పాట పాడు')]],
    ['Japanese', [bare('a', 1, 4, '心の歌を 歌おう')]],
  ];
  for (const [region, look] of [[DEMO_REGION, {}], [SMALL, {}], [DEMO_REGION, { cell: CELL.least }], [REGION, { cell: CELL.least }]] as [Region, Record<string, unknown>][]) {
    const counts = scripts.map(([name, lines]) => {
      const p = planOf(lines, look, manifestOf(12), region);
      let most = 0;
      for (const t of samples(1.5, 3.5, 8)) {
        const rows = rowElements(p, t);
        assert.ok(rows.length <= p.rows, `${name}: ${rows.length} elements, over ${p.rows} rows`);
        assert.ok(new Set(rows.map(r => r.r)).size === rows.length, `${name}: a row drawn twice`);
        // every cell of the row is in it, a cluster whole
        const cells = drawAt(p, t).cells.length;
        // every cell of the row has its own place in it (one x a letter), a cluster whole
        assert.equal(rows.reduce((n, r) => n + (r.spans ? r.spans.reduce((m, x) => m + x.x.split(' ').length, 0) : r.x.split(' ').length), 0), cells);
        for (const r of rows) for (const x of r.spans ?? []) if (x.x.split(' ').length === 1) assert.equal(clusters(x.text).length, 1);
        most = Math.max(most, rows.length);
      }
      return most;
    });
    // the busiest frame's elements in each script: no more than the Latin count and 2 more
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i] <= counts[0] + 2, `${scripts[i][0]} ${counts[i]} elements, Latin ${counts[0]} (${JSON.stringify(region)} ${say(look)})`);
  }
  // need: drawn one element a cell (as a multi-character letter was before), the Telugu count is caught
  const p = planOf(scripts[1][1], {}, manifestOf(12), DEMO_REGION);
  const latin = rowElements(planOf(scripts[0][1], {}, manifestOf(12), DEMO_REGION), 2.5).length;
  const perCell = drawAt(p, 2.5).cells.length;
  assert.ok(perCell > latin + 2, `one element a cell gives ${perCell}`);
});

test('letter-mosaic: edge cases plan and draw inside the region; a cell holds a whole grapheme cluster', () => {
  const cases: [string, LyricLine[]][] = [
    ['one letter', [sung('a', [1], ['I'], 1.5)]],
    ['an empty line', [bare('e', 1, 2, ''), sung('a', [2.5, 3], ['still', 'here'], 1)]],
    ['a 20-word line', [sung('a', Array.from({ length: 20 }, (_, i) => 1 + i * 0.3), Array.from({ length: 20 }, (_, i) => `word${i}`))]],
    ['Telugu', [bare('a', 1, 4, 'మనసు పాట పాడు')]],
    ['Japanese', [bare('a', 1, 4, '心の歌を 歌おう')]],
    ['no word times', [bare('a', 1, 3, 'every window holds a spark'), bare('b', 3.2, 5, 'and the night is ours')]],
  ];
  for (const look of LOOKS)
    for (const region of [REGION, SMALL])
      for (const [name, lines] of cases) {
        const p = planOf(lines, look, manifestOf(12), region);
        for (const t of samples(0, 12, 24))
          for (const b of boxesAt(p, t))
            assert.ok(b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${say(look)} ${name}: "${b.text}" outside`);
      }
  const p = planOf([bare('a', 1, 4, 'మనసు పాట')]);
  const cells = drawAt(p, 2.5).cells.map(c => c.ch);
  const whole = new Set(clusters('మనసుపాట'));
  assert.ok(cells.length > 0 && cells.every(c => whole.has(c)), 'a Telugu cell holds a part of a cluster');
});

/** A song in two parts: verses and choruses, each line's section in its metadata. */
const SCORED = (() => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let l = 0; l < 18; l++) {
    const n = 2 + (l % 3);
    const times = Array.from({ length: n }, (_, i) => t + i * 0.3);
    const section = Math.floor(l / 3) % 2 ? 'chorus' : 'verse';
    out.push(sung(`s${l}`, times, times.map((_, i) => VOCAB[(l + i) % VOCAB.length]), 0.3, { section }));
    t = times[times.length - 1] + 0.4 + 0.3 * (l % 4);
  }
  return out;
})();

/** Every line of `lines` given a section that alternates every `every` lines. */
const alternate = (lines: LyricLine[], every: number) => lines.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: Math.floor(i / every) % 2 ? 'b' : 'a' } }));

/**
 * The part bound, read from drawn frames: at a frame t where a part draws anything (its copy, or its grid's run), let o
 * be the part's latest line start at or before t and s the first line of any other part after o; then t is no later
 * than s less PART_MARGIN and a frame. And no two parts draw their copy on one frame. Also counted: the part's own
 * words that are in no unit (dropped), the words of units never drawn (never readable), and the units whole for under
 * WHOLE (the bound's, with the smallest whole time).
 */
type Bound = { problems: string[]; dropped: number; never: number; short: number; least: number; ownShort: string[] };
const boundProblems = (parts: { lines: LyricLine[]; p: StylePlan }[], fps: number): Bound => {
  const problems: string[] = [];
  let dropped = 0;
  let never = 0;
  let short = 0;
  let least = Infinity;
  const ownShort: string[] = [];
  const frame = 1 / fps;
  const starts = parts.map(q => [...new Set(q.lines.filter(l => l.text.trim()).map(l => l.start))].sort((a, b) => a - b));
  const end = Math.max(...parts.flatMap(q => q.lines.map(l => l.end))) + 2;
  const shownFrames = parts.map(({ p }) => p.units.map(() => 0));
  for (const t of framesAt(fps, 0, end)) {
    let reading = 0;
    parts.forEach(({ p }, i) => {
      const u = unitAt(p, t);
      const copy = !!u && u.rows.length > 0;
      const grid = p.runs.some(r => t >= r.inAt - 1e-9 && t < r.end - 1e-9);
      if (copy) {
        reading++;
        shownFrames[i][p.units.indexOf(u!)]++;
      }
      if (!copy && !grid) return;
      const own = starts[i].filter(x => x <= t + 1e-9).at(-1) ?? -Infinity;
      const s = Math.min(...starts.flatMap((o, j) => (j === i ? [] : o.filter(x => x > own + 1e-6))));
      if (Number.isFinite(s) && t > s - PART_MARGIN - frame + 1e-6) problems.push(`part ${i} draws its ${copy ? 'copy' : 'grid'} at ${t.toFixed(3)} s; another part's line starts at ${s.toFixed(3)} s`);
    });
    if (reading > 1) problems.push(`${reading} parts' copies at ${t.toFixed(3)} s`);
  }
  parts.forEach(({ lines, p }, i) => {
    const sungWords = lines.reduce((n, l) => n + (l.text.trim() ? (l.words?.filter(w => w.text.trim()).length || l.text.split(/\s+/).filter(Boolean).length) : 0), 0);
    dropped += sungWords - p.units.reduce((n, u) => n + u.words.length, 0);
    p.units.forEach((u, k) => {
      const n = shownFrames[i][k];
      if (!n) never += u.words.length;
      if (n && n < Math.ceil(WHOLE * fps - 1e-9)) {
        short++;
        least = Math.min(least, n / fps);
      }
      // under WHOLE by more than a frame and not ended by the part bound (a forbidden span's start) or the song's end:
      // cut by its own part's next unit
      const byBound = p.timing.forbid.some(([a]) => Math.abs(a - u.to) < 1e-6) || u.to >= p.timing.songEnd - 1e-6;
      if (n && n < Math.ceil(WHOLE * fps - 1e-9) - 1 && !byBound) ownShort.push(`"${u.words.map(w => w.text).join(' ')}" at ${u.from.toFixed(3)} s is whole for ${n} frames, cut by its part's next unit`);
    });
  });
  return { problems, dropped, never, short, least, ownShort };
};

/** Every line of `lines` in two halves, the first half one section, the second another. */
const halves = (lines: LyricLine[]) => lines.map((l, i) => ({ ...l, metadata: { ...(l.metadata ?? {}), section: i < lines.length / 2 ? 'a' : 'b' } }));

/** What the bound costs per split and fps (for the report). */
export const BOUND_COUNTS: Record<string, Omit<Bound, 'problems' | 'ownShort'>> = {};

test('letter-mosaic: in a score nothing of a part (copy or grid) is drawn past the part bound and no two parts share the reading place, alternating every 1, 2 and 3 lines, by halves and by section, at 24, 30 and 60 fps; no own word dropped or never readable; the check fails on a unit kept on', () => {
  const songs: [string, LyricLine[], Manifest][] = [['a two-part song', SCORED, manifestOf(40, SCORED)]];
  if (demo) songs.push(['the demo song', demo.lyrics.filter(l => l.text?.trim()), demo]);
  const AB = { default: 'letter-mosaic', b: ['letter-mosaic', { glyph: 'H' }] } as unknown as Parameters<typeof splitByScore>[2];
  const SECT = { default: 'letter-mosaic', verse: ['letter-mosaic', { glyph: 'H' }], chorus: ['letter-mosaic', { swirl: 0 }], chant: ['letter-mosaic', { cell: 0.05 }], bridge: ['letter-mosaic', { cell: 0.04 }] } as unknown as Parameters<typeof splitByScore>[2];
  for (const fps of [24, 30, 60])
    for (const [song, lines, manifest] of songs)
      for (const [how, scored, score] of [
        ['every line', alternate(lines, 1), AB],
        ['every 2 lines', alternate(lines, 2), AB],
        ['every 3 lines', alternate(lines, 3), AB],
        ['halves', halves(lines), AB],
        ['by section', lines, SECT],
      ] as [string, LyricLine[], Parameters<typeof splitByScore>[2]][]) {
        const parts = splitByScore(scored, manifest.sections ?? [], score, ['letter-mosaic']);
        if (parts.length < 2) continue;
        const planned = parts.map(part => ({ lines: part.lines, p: planOf(part.lines, part.options, { ...manifest, lyrics: scored } as Manifest, REGION, fps) }));
        const { problems, ownShort, ...counts } = boundProblems(planned, fps);
        BOUND_COUNTS[`${song} ${how} @${fps}`] = counts;
        assert.deepEqual(problems.slice(0, 3), [], `${song} ${how} at ${fps} fps`);
        assert.deepEqual(ownShort.slice(0, 3), [], `${song} ${how} at ${fps} fps`);
        assert.equal(counts.dropped, 0, `${song} ${how} at ${fps} fps: ${counts.dropped} words dropped`);
        assert.equal(counts.never, 0, `${song} ${how} at ${fps} fps: ${counts.never} words never readable`);
      }
  if (process.env.LM_BOUND_COUNTS) fs.writeFileSync(process.env.LM_BOUND_COUNTS, JSON.stringify(BOUND_COUNTS, null, 1));
  // need: a unit kept on past the bound is caught
  const two = [SCORED.filter((_, i) => Math.floor(i / 2) % 2 === 0), SCORED.filter((_, i) => Math.floor(i / 2) % 2 === 1)];
  const planned = two.map(ls => ({ lines: ls, p: planOf(ls, {}, manifestOf(40, SCORED)) }));
  for (const u of planned[0].p.units) u.to += 1.5;
  assert.ok(boundProblems(planned, FPS).problems.length > 0);
  // need: a one-frame loosening of the bound on the two-part song is caught (no demo file needed)
  for (const fps of [24, 30, 60]) {
    const fresh = two.map(ls => ({ lines: ls, p: planOf(ls, {}, manifestOf(40, SCORED), REGION, fps) }));
    assert.deepEqual(boundProblems(fresh, fps).problems, [], `the two-part song at ${fps} fps`);
    let loosened = 0;
    for (const q of fresh)
      for (const u of q.p.units)
        if (q.p.timing.forbid.some(([a]) => Math.abs(a - u.to) < 1e-6)) {
          u.to += 1 / fps;
          loosened++;
        }
    assert.ok(loosened > 0, 'units end on the bound');
    assert.ok(boundProblems(fresh, fps).problems.length > 0, `a one-frame loosening at ${fps} fps`);
  }
  // need: a unit cut by its own next unit to under WHOLE is told apart from the bound's
  const own = two.map(ls => ({ lines: ls, p: planOf(ls, {}, manifestOf(40, SCORED)) }));
  const k = own[0].p.units.findIndex((u, i) => i + 1 < own[0].p.units.length && Math.abs(u.to - own[0].p.units[i + 1].from) < 1e-6);
  assert.ok(k >= 0, 'a direct handover');
  own[0].p.units[k].to = own[0].p.units[k + 1].from = own[0].p.units[k].from + 0.1;
  assert.ok(boundProblems(own, FPS).ownShort.length > 0);
});

test('letter-mosaic: no single-part unit cut by its own next unit is whole for under 0.25 s (a frame of tolerance) on the cases and the demo', () => {
  const songs: [string, LyricLine[], Manifest][] = CASES.map(([n, l]) => [n, l, manifestOf(60)]);
  if (demo) songs.push(['the demo', demo.lyrics, demo]);
  for (const fps of [24, 30, 60])
    for (const [name, lines, manifest] of songs) {
      const p = planOf(lines, {}, manifest, REGION, fps);
      const { ownShort } = boundProblems([{ lines, p }], fps);
      assert.deepEqual(ownShort.slice(0, 3), [], `${name} at ${fps} fps`);
    }
});

test('letter-mosaic: the plate and the subject are toned apart (plate held down, subject lifted), one layer gets the one lift, and no curve clips or falls', () => {
  assert.deepEqual(tonesOf(0), []);
  const [one] = tonesOf(1);
  const [plateT, subjectT] = tonesOf(2);
  for (const v of [0.05, 0.1, 0.2, 0.4, 0.6]) {
    assert.ok(toneAt(subjectT, v) > toneAt(one, v) - 1e-9 && toneAt(one, v) > v, `the lift raises ${v}`);
    assert.ok(toneAt(plateT, v) < v, `the plate is held down at ${v}`);
    assert.ok(toneAt(subjectT, v) > 1.5 * toneAt(plateT, v), `the subject stands out of the plate at ${v}`);
  }
  for (const t of [one, plateT, subjectT]) {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = toneAt(t, i / 100);
      assert.ok(v >= prev - 1e-12 && v <= 1 + 1e-12, 'rising, within 0..1');
      prev = v;
    }
    // the top stays a gradient: 0.9 and 1 give different values (no flat white)
    assert.ok(toneAt(t, 1) - toneAt(t, 0.9) > 0.01);
  }
  // need: a curve that clips the top to white is caught by the same check
  const clip = (v: number) => Math.min(1, 1.6 * v);
  assert.ok(!(clip(1) - clip(0.9) > 0.01));
});

test('letter-mosaic: the picture is dimmed only while the grid is up, eased (never a jump), and back by the last line', () => {
  const lines = verse(4, 4, 0.4, 0.6);
  const want = pictureOf(lines, {}, manifestOf(20));
  let prev = 1;
  for (const t of framesAt(FPS, 0, 20)) {
    const s = want(t);
    const b = s?.grade?.brightness ?? 1;
    assert.ok(Math.abs(b - prev) <= 0.13, `the picture jumps at ${t.toFixed(2)} s`);
    prev = b;
  }
  assert.equal(want(lines.at(-1)!.end), null);
  assert.equal(want(0.5), null);
  assert.ok((want(5)?.grade?.brightness ?? 1) < 0.5, 'dimmed while the grid is up');
});

test('letter-mosaic: on the demo song the bars hold over the whole song, and the grid stands on the verse', { skip: !demo }, () => {
  const lines = demo!.lyrics;
  const end = demo!.audio.duration;
  for (const look of LOOKS) {
    const p = planOf(lines, look, demo!);
    assert.deepEqual(timingProblems(p, FPS, end).slice(0, 3), [], say(look));
    assert.deepEqual(handoverProblems(p, FPS).slice(0, 3), [], say(look));
    assert.deepEqual(floorProblems(p, REGION), [], say(look));
    const ts = samples(0, end, 150);
    assert.deepEqual(windowProblems(p, ts).slice(0, 3), [], say(look));
    assert.deepEqual(letterProblems(p, ts).slice(0, 3), [], say(look));
    assert.deepEqual(readingRunProblems(p, samples(14, 24, 10)).slice(0, 3), [], say(look));
    const planned = p.runs.flatMap(r => [...r.changes.map(c => c.at), r.outAt]);
    assert.ok(mostInASecond(planned) <= 2, `${say(look)}: ${mostInASecond(planned)} grid changes in a second`);
    // the grid stands on most frames of the verse, so the look shows at the demo's pace
    const verseFrames = framesAt(6, 15, 24);
    const drawable = p.outside.filter(v => !v).length;
    const up = verseFrames.filter(t => drawAt(p, t).cells.length > 0.5 * drawable).length;
    assert.ok(up >= 0.7 * verseFrames.length, `${say(look)}: the grid stands on ${up} of ${verseFrames.length} verse frames`);
  }
  assert.deepEqual(changeProblems(planOf(lines, {}, demo!), 14, 30), []);
});
