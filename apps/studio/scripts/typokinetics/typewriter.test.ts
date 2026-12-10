// typewriter's tests: the conformance tests every style passes, then the style's own, read from what it draws.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/typewriter/options.ts';
import {
  BLINK_DELAY,
  CAP,
  boxesAt,
  changesOf,
  checked,
  drawAt,
  EARLY,
  FLOOR,
  KEY_CAP,
  lettersOf,
  mostInASecond,
  PART_MARGIN,
  plan,
  readable,
  typeTimes,
  type Page,
  type StylePlan,
} from '../../src/typokinetics/typewriter/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip that differs from the default look (the report has the member → setting table)
const VARIANTS: Record<string, unknown>[] = [
  // 557cd4703aeb: one small centred line, no stacks, the pages in white, blue and green with a glow, some retyped in gaps
  { punch: { on: false }, tint: 'cycle', glow: 0.8, retype: true },
  // 16c19001d42a: a left-aligned paragraph behind a thin bar, bold marked words, big blurred stacks, no glow
  { align: 'left', glow: 0, stack: 4 },
  // 786d73429c47: mono capitals behind a block cursor, lines stacked like a terminal, broken up by a glitch
  { face: 'mono', caps: true, cursor: 'block', exit: 'glitch', glow: 0, punch: { on: false }, stack: 2 },
];
conform('typewriter', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS, { exit: 'cut' }, { cursor: 'underscore', speed: 6 }];
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const say = (o: unknown) => JSON.stringify(o);
const manifestOf = (duration: number, lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line whose words are `step` s apart, each `dur` long, from `start`; `hero` marks words by index. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.27, hero: number[] = []): LyricLine => {
  const texts = text.split(' ');
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  const html = texts.map((w, i) => (hero.includes(i) ? `<b>${w}</b>` : w)).join(' ');
  return { id, text, start, end: words[words.length - 1].end, words, ...(hero.length && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
/** Lines with words `step` s apart; each next line 0.03 s after the last word's end. */
const verse = (texts: string[], step: number, from = 2, hero: number[] = []): LyricLine[] => {
  const out: LyricLine[] = [];
  let start = from;
  texts.forEach((t, i) => {
    const l = line(`v${i}`, start, t, step, step - 0.02, hero);
    out.push(l);
    start = l.end + 0.03;
  });
  return out;
};
const planOf = (lines: LyricLine[], options: unknown = {}, o: { region?: Region; fps?: number; duration?: number; manifest?: Manifest } = {}) =>
  plan({ lines, region: o.region ?? REGION, options: optionsOf(options), manifest: o.manifest ?? manifestOf(o.duration ?? 60), fps: o.fps ?? 30, measure: STAND_IN_MEASURE });

/** The video's frames at `fps` (song time k / fps) from `from` up to `to`. */
const framesAt = (fps: number, from: number, to: number) => {
  const a = Math.ceil(from * fps - 1e-6);
  const b = Math.floor(to * fps + 1e-6);
  return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / fps);
};
const endOf = (p: StylePlan) => Math.max(0, ...p.pages.map(s => s.exitEnd)) + 0.5;

/**
 * What breaks the reading bars, read from the drawn frames: a word whose first letter shows more than EARLY before it
 * is sung (a stack's word: more than 0.2 s); a word that is not whole (all letters, sharp, full strength, at rest) by
 * 0.2 s after it is sung; a word whole under 0.25 s counted in frames (but on a page the plan says was forced, where the
 * song gave no honest way, or one cut by the song's end). [] when nothing does.
 */
const readingProblems = (p: StylePlan, fps: number, songEnd = Infinity): string[] => {
  const out: string[] = [];
  const frames = framesAt(fps, 0, endOf(p));
  const drawn = frames.map(t => drawAt(p, t));
  const need = Math.ceil(0.25 * fps - 1e-9);
  for (const page of p.pages)
    page.words.forEach((w, k) => {
      let firstDrawn = Infinity;
      let firstRead = Infinity;
      let run = 0;
      let best = 0;
      frames.forEach((t, i) => {
        const d = drawn[i].words.find(x => x.page === page && x.k === k);
        if (d) firstDrawn = Math.min(firstDrawn, t);
        if (d && readable(d)) {
          firstRead = Math.min(firstRead, t);
          best = Math.max(best, ++run);
        } else run = 0;
      });
      const early = page.kind === 'punch' ? 0.2 : EARLY;
      if (!Number.isFinite(firstRead)) return void out.push(`"${w.text}" (${w.start.toFixed(2)} s) never reads`);
      if (w.timed && firstRead > w.start + 0.2 + 1e-6) out.push(`"${w.text}" sung at ${w.start.toFixed(2)} s reads only at ${firstRead.toFixed(3)} s`);
      if (w.timed && firstDrawn < w.start - early - 1e-6) out.push(`"${w.text}" sung at ${w.start.toFixed(2)} s shows at ${firstDrawn.toFixed(3)} s`);
      if (best < need && !page.forced && page.exitEnd < songEnd - 0.1) out.push(`"${w.text}" (${w.start.toFixed(2)} s) is whole for ${best} frames`);
    });
  return out;
};

/** Typed letters that moved while their page showed (a glitch exit's shake is not a move). */
const moveProblems = (p: StylePlan, fps = 30): string[] => {
  const out: string[] = [];
  const seen = new Map<string, [number, number]>();
  for (const t of framesAt(fps, 0, endOf(p))) {
    const d = drawAt(p, t);
    for (const x of d.words) {
      if (x.page.kind !== 'type' || d.glitch.some(g => g.page === x.page)) continue;
      const key = `${x.page.id}:${x.k}`;
      const was = seen.get(key);
      if (was && (Math.abs(was[0] - x.x) > 1e-6 || Math.abs(was[1] - x.y) > 1e-6)) out.push(`word ${key} moved at ${t.toFixed(3)} s`);
      seen.set(key, [x.x, x.y]);
    }
  }
  return out;
};

/** Two pages on screen at once. */
const overlapProblems = (p: StylePlan, fps = 30): string[] =>
  framesAt(fps, 0, endOf(p))
    .filter(t => {
      const d = drawAt(p, t);
      return new Set([...d.words.map(x => x.page), ...d.cursors.filter(c => c.on).map(c => c.page)]).size > 1;
    })
    .map(t => `two pages at ${t.toFixed(3)} s`);

/** The cursor: a small mark the size of a letter at most, inside the region, right after the last letter typed. */
const cursorProblems = (p: StylePlan, region: Region, fps = 30): string[] => {
  const out: string[] = [];
  for (const t of framesAt(fps, 0, endOf(p))) {
    const d = drawAt(p, t);
    for (const c of d.cursors) {
      const s = c.page.size;
      if (c.w > 0.6 * s + 1e-6 || c.h > 1.0 * s + 1e-6) out.push(`the cursor at ${t.toFixed(2)} s is ${c.w.toFixed(1)} × ${c.h.toFixed(1)} for letters of ${s.toFixed(1)}`);
      if (c.x < region.x - 0.5 || c.y < region.y - 0.5 || c.x + c.w > region.x + region.width + 0.5 || c.y + c.h > region.y + region.height + 0.5) out.push(`the cursor at ${t.toFixed(2)} s is outside the region`);
      const own = d.words.filter(x => x.page === c.page);
      if (own.length) {
        const last = own[own.length - 1];
        if (Math.abs(c.x - (last.x + last.w)) > 0.1 * s + 1e-6) out.push(`the cursor at ${t.toFixed(2)} s is not after the last letter`);
      }
    }
  }
  return out;
};

/** The cursor goes off only once the typing has stopped BLINK_DELAY, never while letters are still coming. */
const blinkProblems = (p: StylePlan, fps = 30): string[] => {
  const out: string[] = [];
  for (const page of p.pages) {
    if (page.kind !== 'type') continue;
    const typed = [...page.words.flatMap(w => w.times), ...(page.retype?.back ?? [])];
    for (const t of framesAt(fps, page.arrive, page.exitStart - 1e-6)) {
      const c = drawAt({ ...p, pages: [page] }, t).cursors[0];
      if (c && !c.on) {
        const before = Math.max(...typed.filter(x => x <= t + 1e-9));
        const after = typed.some(x => x > t + 1e-9 && (!page.retype || x < page.retype.del[0]));
        if (t - before < BLINK_DELAY - 1e-6 || (after && !page.retype)) out.push(`the cursor is off at ${t.toFixed(3)} s while typing on page ${page.id}`);
      }
    }
  }
  return out;
};

/** The most key-colour arrivals in any one second, from the drawn frames. */
const mostKeyInASecond = (p: StylePlan, fps = p.fps): number => {
  const arrivals: number[] = [];
  let before = new Set<object>();
  for (const t of framesAt(fps, 0, endOf(p))) {
    const now = new Set<object>(drawAt(p, t).words.filter(x => x.word.key).map(x => x.word));
    if ([...now].some(w => !before.has(w))) arrivals.push(t);
    before = now;
  }
  return mostInASecond(arrivals.map(t => ({ t })));
};

/** Words and cursors outside the region at any frame. */
const regionProblems = (p: StylePlan, region: Region, fps = 30): string[] => {
  const out: string[] = [];
  for (const t of framesAt(fps, 0, endOf(p)))
    for (const b of boxesAt(p, t))
      if (b.x < region.x - 0.5 || b.y < region.y - 0.5 || b.x + b.w > region.x + region.width + 0.5 || b.y + b.h > region.y + region.height + 0.5) out.push(`"${b.text}" at ${t.toFixed(2)} s`);
  return out.concat(cursorProblems(p, region, fps).filter(x => x.includes('outside')));
};

// ---- the songs the tests read

const FAST_TEXTS = ['a fire in the rain tonight', 'i said my heart is gold', 'a hundred of them coming', 'and a moon in the sky', 'the storm is breaking now'];
const SONGS: Record<string, () => LyricLine[]> = {
  'a fast verse (0.2 s a word)': () => verse(FAST_TEXTS, 0.2, 2, [1]),
  'a fast verse (0.4 s a word)': () => verse(FAST_TEXTS, 0.4, 2, [1]),
  'a back-to-back verse (0.12 s a word)': () => verse(FAST_TEXTS, 0.12),
  'a chant of two-word lines': () => Array.from({ length: 20 }, (_, i) => line(`c${i}`, 1 + i * 0.5, ['fire up', 'love it', 'sun up', 'rain down'][i % 4], 0.2, 0.18, [0])),
  'an ordinary verse': () => [
    line('o1', 1, 'make things that spark a fire in you', 0.18, 0.16, [5]),
    line('o2', 2.9, 'my heart beats in the rain', 0.2, 0.18),
    line('o3', 4.3, 'under a silver moon', 0.25, 0.22),
    line('o4', 5.6, 'we chase the morning sun', 0.22, 0.2),
    line('o5', 8.5, 'hold it', 0.4, 0.35, [0]),
    line('o6', 11, 'and the night is ours', 0.3, 0.28),
  ],
};
/** Runs of 20 lines faster than any page can be read: only lateness is held there. */
const RUNS: Record<string, () => LyricLine[]> = {
  'a chant of 0.25 s': () => Array.from({ length: 20 }, (_, i) => line(`a${i}`, 1 + i * 0.25, 'go up', 0.12, 0.1)),
  'a chant of 0.3 s': () => Array.from({ length: 20 }, (_, i) => line(`b${i}`, 1 + i * 0.3, 'go up', 0.14, 0.12)),
  'one-word lines 0.2 s apart': () => Array.from({ length: 20 }, (_, i) => line(`w${i}`, 1 + i * 0.2, ['go', 'run', 'fly', 'now'][i % 4], 0.2, 0.18)),
  'one-word lines 0.3 s apart': () => Array.from({ length: 20 }, (_, i) => line(`x${i}`, 1 + i * 0.3, ['go', 'run', 'fly', 'now'][i % 4], 0.3, 0.28)),
  'the 0.12 s line, 20 times': () => verse(Array.from({ length: 20 }, (_, i) => FAST_TEXTS[i % 5]), 0.12),
};

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

// ---- the typing rule

test('typewriter: a word is typed letter by letter at the preferred speed where the song leaves room, whole as it is sung', () => {
  const p = planOf([line('a', 3, 'lanterns climb the harbour wall', 0.8, 0.7)]);
  const w = p.pages[0].words[0];
  assert.equal(w.times.length, 8);
  const gaps = w.times.slice(1).map((x, j) => x - w.times[j]);
  for (const g of gaps) assert.ok(Math.abs(g - 1 / 16) < 1e-6, `a letter every ${g.toFixed(3)} s`);
  assert.ok(w.times.at(-1)! <= w.start + 0.2 - 1 / 30 + 1e-6 && w.times[0] >= w.start - EARLY - 1e-6);
  // letters show one by one on the drawn frames
  const counts = framesAt(30, w.times[0], w.times.at(-1)!).map(t => drawAt(p, t).words.find(x => x.word === w)?.shown ?? 0);
  assert.ok(new Set(counts).size >= 5, counts.join(' '));
});

test('typewriter: where the song is too fast for a letter a frame, the letters come in chunks or the word at once, never late', () => {
  // a long word 0.1 s after the one before, the page free only just before it
  const { times } = typeTimes([{ n: 3, start: 1 }, { n: 12, start: 1.1 }], 1.05, 16, 1 / 30);
  assert.ok(times[1].at(-1)! <= 1.1 + 0.2 - 1 / 30 + 1e-9, 'the long word is late');
  assert.ok(times[1][0] >= 1.1 - EARLY - 1e-9);
  const frames = new Set(times[1].map(x => Math.ceil(x * 30 - 1e-9)));
  assert.ok(frames.size < 12, 'several letters share a frame');
  // the speed option changes the pace, never the deadline
  const slow = typeTimes([{ n: 6, start: 2 }], 0, 6, 1 / 30);
  const fast = typeTimes([{ n: 6, start: 2 }], 0, 30, 1 / 30);
  assert.ok(slow.times[0][5] - slow.times[0][0] > fast.times[0][5] - fast.times[0][0]);
  for (const t of [slow, fast]) assert.ok(t.times[0][5] <= 2 + 0.2);
});

test('typewriter: every word reads within 0.2 s of being sung, its first letter at most 0.4 s before, whole 0.25 s in frames, in every look', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS))
      for (const fps of [24, 30, 60]) {
        const p = planOf(song(), look, { fps });
        assert.deepEqual(readingProblems(p, fps), [], `${say(look)}, ${name}, ${fps} fps`);
        assert.ok(!p.pages.some(x => x.forced), `${say(look)}, ${name}, ${fps} fps: a forced cut`);
      }
});

test('typewriter: on runs of 20 lines too fast to read, lateness never grows: every word reads within 0.2 s, the last lines no later than the first', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(RUNS))
      for (const fps of [24, 30, 60]) {
        const p = planOf(song(), look, { fps });
        const late = readingProblems(p, fps).filter(x => x.includes('reads only') || x.includes('never reads') || x.includes('shows at'));
        assert.deepEqual(late, [], `${say(look)}, ${name}, ${fps} fps`);
        // how late each word reads, first and last of the run
        const frames = framesAt(fps, 0, endOf(p));
        const lateness = (w: Page['words'][number]) => (frames.find(t => drawAt(p, t).words.some(x => x.word === w && readable(x))) ?? Infinity) - w.start;
        const words = p.pages.flatMap(x => x.words).sort((a, b) => a.start - b.start);
        // the lateness settles (or repeats a pattern) in the first half of the run, and the last three lines' words are no
        // later than anything there: it never builds up
        const most = (ws: typeof words) => Math.max(0, ...ws.map(lateness));
        const lines = song();
        const first = words.filter(w => w.start <= lines[9].end + 1e-9);
        const last = words.filter(w => w.start >= lines.at(-3)!.start - 1e-9);
        assert.ok(most(last) <= most(first) + 1 / fps + 1e-6, `${say(look)}, ${name}: the last lines are later than the first (${most(last).toFixed(3)} > ${most(first).toFixed(3)})`);
      }
});

// ---- the pages

test('typewriter: a line types in the place of the one before when the song leaves room; nothing typed ever moves', () => {
  const p = planOf(SONGS['an ordinary verse']());
  assert.ok(p.pages.length >= 4);
  assert.deepEqual(overlapProblems(p), []);
  for (const look of LOOKS) for (const [name, song] of Object.entries(SONGS)) assert.deepEqual(moveProblems(planOf(song(), look)), [], `${say(look)}, ${name}`);
});

test('typewriter: a line too soon to replace the page types on the row below, up to `stack` lines, in reading order', () => {
  const p = planOf(SONGS['a back-to-back verse (0.12 s a word)']());
  assert.ok(p.pages.some(x => x.lines.length >= 2), 'no line typed on the row below');
  for (const look of LOOKS)
    for (const song of Object.values(SONGS)) {
      const q = planOf(song(), look);
      for (const page of q.pages) {
        assert.ok(page.lines.length <= checked(optionsOf(look)).stack);
        // reading order: top to bottom, then left to right, in the lines' own order
        for (let k = 1; k < page.words.length; k++) {
          const [a, b] = [page.words[k - 1], page.words[k]];
          assert.ok(b.y > a.y + 1e-6 || (Math.abs(b.y - a.y) < 1e-6 && b.x > a.x), `${page.id}: "${b.text}" is not after "${a.text}"`);
        }
      }
      assert.deepEqual(overlapProblems(q), [], say(look));
    }
});

test('typewriter: a page that has been read goes by its exit where the song leaves room: typed away from the end, or glitched', () => {
  const lines = [line('a', 1, 'light the fire', 0.4, 0.35), line('b', 6, 'and run', 0.4, 0.35)];
  const p = planOf(lines);
  const first = p.pages[0];
  assert.equal(first.exit, 'backspace');
  assert.ok(first.exitStart >= first.whole + 1 - 1e-6, 'gone before it was read');
  // letters go from the end, one after another, until none are left
  const counts = framesAt(30, first.exitStart, first.exitEnd).map(t => boxesAt({ ...p, pages: [first] }, t).reduce((n, b) => n + lettersOf(b.text).length, 0));
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] <= counts[i - 1]);
  assert.ok(counts[0] > counts.at(-1)!);
  assert.equal(boxesAt(p, first.exitEnd + 0.01).length, 0);
  const g = planOf(lines, { exit: 'glitch' }).pages[0];
  assert.equal(g.exit, 'glitch');
  assert.ok(drawAt(planOf(lines, { exit: 'glitch' }), (g.exitStart + g.exitEnd) / 2).glitch.length === 1);
  assert.equal(planOf(lines, { exit: 'cut' }).pages[0].exit, 'cut');
  // with little room the exit gives way first: a few frames long, or a cut, and gone as the next page comes
  const tight = planOf([line('a', 1, 'light the fire', 0.3, 0.28), line('b', 2.6, 'and run', 0.3, 0.28)]);
  const t0 = tight.pages[0];
  assert.ok(t0.exitEnd - t0.exitStart <= 3 / 30 + 1e-6 && t0.exitEnd <= tight.pages[1].arrive + 1e-6, `${t0.exit} ${t0.exitStart}-${t0.exitEnd}`);
  assert.equal(planOf([line('a', 1, 'light the fire', 0.3, 0.28), line('b', 2.25, 'and run', 0.3, 0.28)]).pages[0].exit, 'cut');
});

test('typewriter: a page stays to be read (a second at least) and while its last line is sung; hold lengthens it', () => {
  const p = planOf([line('a', 4, 'light it up', 0.3, 0.28)]);
  assert.ok(p.pages[0].exitStart >= p.pages[0].whole + 1 - 1e-6);
  const longer = planOf([line('a', 4, 'light it up', 0.3, 0.28)], { hold: 2 });
  assert.ok(longer.pages[0].exitStart >= p.pages[0].exitStart + 1.99);
  // a slow line: something of it shows the whole time it is sung
  const slow = line('s', 2, 'the sun goes down', 1.5, 1.4);
  const q = planOf([slow, line('t', 12, 'and on', 0.4, 0.3)]);
  for (const t of framesAt(30, 2.1, slow.end)) assert.ok(boxesAt(q, t).length > 0, `nothing at ${t.toFixed(2)} s while the slow line is sung`);
});

// ---- the cursor

test('typewriter: the cursor is a small mark right after the last letter, lit while typing; it blinks only once the typing has stopped', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS)) {
      const p = planOf(song(), look);
      assert.deepEqual(cursorProblems(p, REGION), [], `${say(look)}, ${name}`);
      assert.deepEqual(blinkProblems(p), [], `${say(look)}, ${name}`);
    }
  // a page with room blinks: the cursor goes off and on again
  const p = planOf([line('a', 1, 'light the fire', 0.3, 0.28), line('b', 7, 'and run', 0.3, 0.28)]);
  assert.ok(p.pages[0].blinks.length >= 2, 'no blink in a 5 s hold');
  const states = framesAt(30, p.pages[0].whole, p.pages[0].exitStart - 0.01).map(t => drawAt(p, t).cursors[0]?.on);
  assert.ok(states.includes(false) && states.includes(true));
  // the shapes
  for (const [cursor, w, h] of [
    ['bar', 0.1, 1.0],
    ['block', 0.6, 1.0],
    ['underscore', 0.6, 0.12],
  ] as const) {
    const q = planOf([line('a', 1, 'light', 0.3, 0.28)], { cursor });
    const c = drawAt(q, 1.6).cursors[0];
    assert.ok(c.w <= w * q.pages[0].size + 1e-6 && c.h <= h * q.pages[0].size + 1e-6, `${cursor}: ${c.w} × ${c.h}`);
  }
});

test('typewriter: the look changes at most 3 times in any second (pages arriving and going, blinks, a retype), on drawn frames', () => {
  for (const look of LOOKS)
    for (const [name, song] of Object.entries(SONGS))
      for (const fps of [24, 30, 60]) {
        const p = planOf(song(), look, { fps });
        assert.ok(mostInASecond(changesOf(p)) <= 3, `${say(look)}, ${name}, ${fps} fps: ${mostInASecond(changesOf(p))} changes in a second`);
      }
});

// ---- the stack

test('typewriter: a short marked line with room stands as a big stack of its words, each sharp (readable) only once out of its blur', () => {
  const lines = [line('a', 1, 'we run before the thunder', 0.3, 0.28), line('b', 3.5, 'draw it', 0.5, 0.45, [0]), line('c', 6, 'and the night is ours', 0.3, 0.28)];
  const p = planOf(lines);
  const stack = p.pages.find(x => x.kind === 'punch')!;
  assert.ok(stack, 'no stack');
  assert.deepEqual(stack.lines.map(l => l.id), ['b']);
  assert.ok(stack.size >= 1.6 * p.pages[0].size);
  // a row each, staggered left and right
  assert.ok(stack.words[1].y > stack.words[0].y && stack.words[0].x !== stack.words[1].x);
  // blurred while it comes, so not readable then; sharp by 0.2 s after it is sung
  const w = stack.words[0];
  const mid = drawAt(p, (w.from + w.sharp) / 2).words.find(x => x.word === w)!;
  assert.ok(mid.blur > 0.5 && !readable(mid));
  assert.ok(w.sharp <= w.start + 0.2 && w.from >= w.start - 0.2);
  // only the marked word takes the key colour
  assert.deepEqual(
    stack.words.map(x => x.key),
    [true, false],
  );
  assert.deepEqual(readingProblems(p, 30), []);
  // off: typed like any line; and a long or a crowded marked line is typed
  assert.ok(!planOf(lines, { punch: { on: false } }).pages.some(x => x.kind === 'punch'));
  assert.ok(!planOf([line('a', 1, 'one two three four five six', 0.3, 0.28, [2])]).pages.some(x => x.kind === 'punch'));
  assert.ok(!planOf([line('a', 1, 'draw it', 0.3, 0.28, [0]), line('b', 1.9, 'and run', 0.3, 0.28)]).pages.some(x => x.kind === 'punch'));
});

test('typewriter: the key colour arrives at most 3 times in any second, on drawn frames', () => {
  const crowded = [line('k1', 1, 'go now go', 0.15, 0.13, [0, 1]), line('k2', 2.4, 'run far run', 0.15, 0.13, [0, 1]), line('k3', 3.8, 'up and up', 0.15, 0.13, [0, 2])];
  for (const fps of [24, 30, 60]) {
    const p = planOf(crowded, {}, { fps });
    assert.ok(p.pages.filter(x => x.kind === 'punch').length >= 2);
    assert.ok(mostKeyInASecond(p) <= KEY_CAP, `${fps} fps: ${mostKeyInASecond(p)}`);
  }
  for (const look of LOOKS) for (const [name, song] of Object.entries(SONGS)) assert.ok(mostKeyInASecond(planOf(song(), look)) <= KEY_CAP, `${say(look)}, ${name}`);
});

// ---- the retype

test('typewriter: retype takes the last word away only after the line was read and sung, and types the same word again', () => {
  const lines = [line('a', 1, 'light the fire', 0.3, 0.28), line('b', 8, 'and run', 0.3, 0.28)];
  const p = planOf(lines, { retype: true });
  const page = p.pages[0];
  const r = page.retype!;
  assert.ok(r, 'no retype in a 6 s gap');
  const w = page.words[r.word];
  assert.equal(w.text, 'fire');
  assert.ok(r.del[0] >= page.whole + 0.5 - 1e-6 && r.del[0] >= lines[0].end, 'taken away before it was read or while sung');
  // gone at the bottom of the retype, back whole after, the same letters
  const low = drawAt(p, (r.del.at(-1)! + r.back[0]) / 2).words.find(x => x.word === w);
  assert.ok(!low || low.shown === 0);
  const back = boxesAt(p, r.back.at(-1)! + 0.05).map(b => b.text);
  assert.deepEqual(back, ['light', 'the', 'fire']);
  assert.ok(page.exitStart >= r.back.at(-1)! + 0.4 - 1e-6);
  // off by default; never where there is no gap
  assert.equal(planOf(lines).pages[0].retype, null);
  // (a fast verse leaves no gap between its lines: only its last page, with the song's silence after it, may retype)
  assert.equal(planOf(SONGS['a fast verse (0.4 s a word)'](), { retype: true }).pages.slice(0, -1).filter(x => x.retype).length, 0);
});

// ---- size, fonts, region

test('typewriter: the letters keep the size floor (0.045 of the shorter side) and the type scales with the region', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }]) {
    const p = planOf(SONGS['an ordinary verse'](), {}, { region });
    const short = Math.min(region.width, region.height);
    for (const page of p.pages) if (page.kind === 'type') assert.ok(page.size >= FLOOR * short - 1e-6, `${page.size} in ${say(region)}`);
  }
  const big = planOf([line('a', 1, 'hello there', 0.3, 0.28)], {}, { region: { x: 0, y: 0, width: 1920, height: 1080 } }).pages[0].size;
  const small = planOf([line('a', 1, 'hello there', 0.3, 0.28)], {}, { region: { x: 0, y: 0, width: 960, height: 540 } }).pages[0].size;
  assert.ok(Math.abs(big / small - 2) < 1e-6);
});

test('typewriter: words, stacks and cursors stay inside the region: narrow, wide and 300 × 200', () => {
  const regions: Region[] = [{ x: 100, y: 40, width: 260, height: 1000 }, { x: 0, y: 700, width: 1920, height: 300 }, { x: 810, y: 440, width: 300, height: 200 }, REGION];
  const lines = [
    line('a', 1, 'a fire in the night', 0.5, 0.45, [1]),
    line('b', 4, 'glasses on', 0.5, 0.45, [0]),
    line('c', 6, 'one two three four five six seven eight nine with a crown', 0.3, 0.28, [11]),
    line('d', 11, 'supercalifragilisticexpialidocious', 0.5, 0.45),
    line('e', 13, 'my golden heart', 0.5, 0.45, [1]),
  ];
  for (const look of LOOKS) for (const region of regions) assert.deepEqual(regionProblems(planOf(lines, look, { region }), region), [], `${say(look)} in ${say(region)}`);
});

test('typewriter: a Telugu or Japanese word is typed a whole written letter at a time (a letter with its marks), drawn as written', () => {
  assert.deepEqual(lettersOf('మనసు'), ['మ', 'న', 'సు']);
  const p = planOf([line('a', 1, 'మనసు 心', 0.6, 0.5)]);
  assert.deepEqual(boxesAt(p, 2.5).map(b => b.text), ['మనసు', '心']);
});

// ---- the edge cases

test('typewriter: a one-word line, a one-letter word, a 2 s word, a 20-word line, an empty line', () => {
  const one = planOf([line('a', 3, 'fire', 0.5, 0.45)]);
  assert.deepEqual(readingProblems(one, 30), []);
  const letter = planOf([line('a', 3, 'I', 0.5, 0.45), line('b', 3.6, 'a b c', 0.15, 0.13)]);
  assert.deepEqual(readingProblems(letter, 30), []);
  const held = planOf([line('a', 3, 'hold on', 2, 1.9), line('b', 7.5, 'and go', 0.3, 0.28)]);
  assert.deepEqual(readingProblems(held, 30), []);
  for (const t of framesAt(30, 3.2, 6.9)) assert.ok(boxesAt(held, t).length, `nothing while the held word is sung, at ${t.toFixed(2)} s`);
  const twenty = line('t', 2, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 0.3, 0.28);
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const p = planOf([twenty], {}, { region: small });
  assert.deepEqual(regionProblems(p, small), []);
  assert.deepEqual(readingProblems(p, 30), []);
  assert.equal(boxesAt(p, 8.5).length, 20);
  const empty = planOf([{ id: 'e', text: '', start: 1, end: 2, words: [] } as unknown as LyricLine, line('a', 3, 'my heart', 0.5, 0.45)]);
  assert.equal(empty.pages.length, 1);
});

test('typewriter: overlapping lines never show two pages at once; a line with no word times types over its own time', () => {
  const overlap = planOf([line('a', 1, 'a fire burns here', 0.5, 0.45), line('b', 2, 'the rain comes down', 0.5, 0.45)]);
  assert.deepEqual(overlapProblems(overlap), []);
  const bare = { id: 'n', text: 'a fire in the night', start: 3, end: 6, words: [] } as unknown as LyricLine;
  const q = planOf([bare]);
  assert.equal(boxesAt(q, 3.3).length >= 1, true);
  assert.deepEqual(boxesAt(q, 5.9).map(b => b.text), ['a', 'fire', 'in', 'the', 'night']);
  // typed over the line's time, not all at once
  const counts = framesAt(30, 3, 6).map(t => boxesAt(q, t).length);
  assert.ok(new Set(counts).size >= 4);
});

test('typewriter: nothing before 0 s, nothing on the last frame, at 24, 30 and 60 fps', () => {
  for (const fps of [24, 30, 60]) {
    const p = planOf([line('a', 0, 'right from the start', 0.3, 0.28, [1]), line('b', 9, 'to the end', 0.3, 0.28)], {}, { fps, duration: 10.2 });
    for (const t of [-0.5, -0.1, -1 / fps]) assert.deepEqual(drawAt(p, t).words, []);
    assert.equal(drawAt(p, 10.2 - 1 / fps).words.length + drawAt(p, 10.2 - 1 / fps).cursors.length, 0);
  }
});

test('typewriter: each variant plans a different look from the default, and a wrong option falls back to it', () => {
  const lines = [line('a', 3, 'the fire and the rain', 0.45, 0.4), line('b', 6, 'draw it', 0.6, 0.5, [0]), line('c', 9, 'we go now', 0.3, 0.28)];
  const base = JSON.stringify(planOf(lines).pages);
  for (const v of VARIANTS) assert.notEqual(JSON.stringify(planOf(lines, v)), JSON.stringify(planOf(lines)), say(v));
  for (const given of [{ face: 'serif' }, { cursor: 'ring' }, { exit: 'melt' }, { size: 'x' }, { punch: 'yes' }, { tint: 7 }, { key: 'nope' }, { stack: null }])
    assert.equal(JSON.stringify(planOf(lines, given).pages), base, say(given));
  assert.equal(checked({ stack: 9 }).stack, 4);
  assert.equal(checked({ size: 0.01 }).size, FLOOR);
});

test('typewriter: punch options merge one level deep', () => {
  assert.deepEqual(optionsOf({ punch: { size: 0.2 } }).punch, { ...DEFAULTS.punch, size: 0.2 });
});

// ---- the bars fail when broken

test('typewriter: the checks catch a broken plan: a late word, an early letter, a short whole, a moved word, two pages, the cursor, the caps', () => {
  const fresh = () => planOf(SONGS['an ordinary verse']());
  assert.deepEqual(readingProblems(fresh(), 30), []);
  // a word typed 0.35 s later than planned reads late
  const late = fresh();
  const w = late.pages[1].words[2];
  w.times = w.times.map(x => x + 0.35);
  assert.ok(readingProblems(late, 30).some(x => x.includes('reads only')));
  // a first letter 0.6 s early
  const early = fresh();
  early.pages[1].words[1].times[0] -= 0.6;
  assert.ok(readingProblems(early, 30).some(x => x.includes('shows at')));
  // a page taken away 0.1 s after it is whole
  const short = fresh();
  short.pages[1].exitStart = short.pages[1].exitEnd = short.pages[1].whole + 0.1;
  assert.ok(readingProblems(short, 30).some(x => x.includes('whole for')));
  // a word that jumps: the second page counted as the first, its words in other places
  assert.deepEqual(moveProblems(fresh()), []);
  const moved = fresh();
  moved.pages[1].id = moved.pages[0].id;
  moved.pages[1].words[0].x = moved.pages[0].words[0].x + 9;
  assert.ok(moveProblems(moved).length > 0);
  // two pages at once
  assert.deepEqual(overlapProblems(fresh()), []);
  const two = fresh();
  two.pages[1].arrive = two.pages[0].exitEnd - 0.3;
  assert.ok(overlapProblems(two).length > 0);
  // the cursor off while letters are still coming, and a cursor pushed out of the region
  assert.deepEqual(blinkProblems(fresh()), []);
  const off = fresh();
  off.pages[0].blinks = [off.pages[0].words[0].times[1], off.pages[0].words[0].times[1] + 0.3];
  assert.ok(blinkProblems(off).length > 0);
  assert.deepEqual(cursorProblems(fresh(), REGION), []);
  const out = fresh();
  for (const x of out.pages[0].words) x.x += REGION.width;
  assert.ok(cursorProblems(out, REGION).some(x => x.includes('outside')));
  assert.ok(regionProblems(out, REGION).length > 0);
  // blinks crowding a second break the change cap
  const crowd = planOf([line('a', 1, 'light the fire', 0.3, 0.28), line('b', 7, 'and run', 0.3, 0.28)]);
  assert.ok(mostInASecond(changesOf(crowd)) <= CAP);
  const b0 = crowd.pages[0].whole + 0.3;
  crowd.pages[0].blinks = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map(x => b0 + x);
  assert.ok(mostInASecond(changesOf(crowd)) > CAP);
  // every word in the key colour breaks the key cap
  const keyed = fresh();
  assert.ok(mostKeyInASecond(keyed) <= KEY_CAP);
  const all: StylePlan = { ...keyed, pages: keyed.pages.map(pg => ({ ...pg, words: pg.words.map(x => ({ ...x, key: true })) })) };
  assert.ok(mostKeyInASecond(all) > KEY_CAP);
});

// ---- on the demo song and in a score

test('typewriter: on the demo song every word reads in time, the caps hold, and the whole time gives way only on a forced cut (few)', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, { manifest: manifestOf(demo!.audio.duration) });
    assert.deepEqual(readingProblems(p, 30, demo!.audio.duration), [], say(look));
    assert.ok(mostInASecond(changesOf(p)) <= 3, `${say(look)}: ${mostInASecond(changesOf(p))} changes in a second`);
    assert.ok(mostKeyInASecond(p) <= KEY_CAP, say(look));
    assert.deepEqual(overlapProblems(p), [], say(look));
    assert.deepEqual(moveProblems(p), [], say(look));
    const forced = p.pages.filter(x => x.forced).length;
    assert.ok(forced <= 0.06 * p.pages.length, `${say(look)}: ${forced} forced cuts of ${p.pages.length} pages`);
  }
  // the default sheet's stretch types pages, stacks a marked line and stacks lines on rows below
  const p = planOf(demo!.lyrics, {}, { manifest: manifestOf(demo!.audio.duration) });
  const inSheet = p.pages.filter(x => x.arrive >= 13.5 && x.arrive < 23.5);
  assert.ok(inSheet.some(x => x.kind === 'punch') && inSheet.some(x => x.kind === 'type' && x.lines.length === 1) && inSheet.some(x => x.lines.length >= 2));
});

test("typewriter: in a score, a part's page is gone before another part's next line can start, never before it is whole for 0.25 s", { skip: !demo }, () => {
  const fps = 30;
  const frame = 1 / fps;
  for (const base of [{}, { exit: 'glitch' }, { hold: 1.5 }, ...VARIANTS]) {
    const scores = [
      { default: ['typewriter', base], chorus: ['typewriter', { ...base, size: 0.07 }] },
      { default: ['typewriter', base], verse: ['typewriter', { ...base, cursor: 'block' }], chant: ['typewriter', { ...base, punch: { on: false } }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['typewriter']);
      // (a look that already has the block cursor and no stacks makes the second score one part: nothing to bound)
      if (score === scores[0]) assert.ok(parts.length >= 2);
      if (parts.length < 2) continue;
      const plans = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps, measure: STAND_IN_MEASURE }));
      const what = say(score);
      plans.forEach((p, i) => {
        const others = parts.filter((_, j) => j !== i).flatMap(q => q.lines.filter(l => l.text.trim()).map(l => l.start));
        assert.deepEqual(readingProblems(p, fps, demo!.audio.duration), [], `${what}, part ${i}`);
        for (const page of p.pages) {
          const lastStart = Math.max(...page.lines.map(l => l.start));
          const next = Math.min(...others.filter(t => t > lastStart + 1e-6));
          if (Number.isFinite(next) && next - PART_MARGIN - frame > page.whole + 0.25 + 0.2)
            assert.ok(page.exitEnd <= next - PART_MARGIN + 1e-6, `${what}: the page at ${page.arrive.toFixed(2)} s stays to ${page.exitEnd.toFixed(3)} s; another part's line starts at ${next.toFixed(3)} s`);
        }
      });
      let both = 0;
      for (const t of framesAt(fps, 0, demo!.audio.duration)) {
        const lit = plans.filter(p => {
          const d = drawAt(p, t);
          return d.words.length || d.cursors.some(c => c.on);
        }).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

test('typewriter: without the part bound (an empty manifest.lyrics) a part would stay into the next part, which is what the bound stops', { skip: !demo }, () => {
  const parts = splitByScore(demo!.lyrics, demo!.sections, { default: ['typewriter', {}], chorus: ['typewriter', { size: 0.07 }] } as never, ['typewriter']);
  const bounded = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: demo!, fps: 30, measure: STAND_IN_MEASURE }));
  const loose = parts.map(part => plan({ lines: part.lines, region: REGION, options: optionsOf(part.options), manifest: { ...demo!, lyrics: [] }, fps: 30, measure: STAND_IN_MEASURE }));
  const overlapFrames = (plans: StylePlan[]) => framesAt(30, 0, demo!.audio.duration).filter(t => plans.filter(p => drawAt(p, t).words.length).length > 1).length;
  assert.ok(overlapFrames(loose) > overlapFrames(bounded), `${overlapFrames(loose)} frames of two parts unbounded, ${overlapFrames(bounded)} bounded`);
});
