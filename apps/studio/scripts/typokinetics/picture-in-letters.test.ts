// picture-in-letters' tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/picture-in-letters/options.ts';
import { boxesAt, copyAt, copyRect, CYCLE, drawAt, edgeOf, floorOf, goneAt, pictureLayers, pieceOf, plan, radiusAt, rowsAt, stepAt, strengthAt, type StylePlan } from '../../src/typokinetics/picture-in-letters/plan.ts';
import { CIRCLE, darkAt, EARLY, NEVER_JOIN, pictureOf, PASS_CAP, timingOf } from '../../src/typokinetics/picture-in-letters/timing.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { pictureState } from '../../src/typokinetics/score.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (94f9e576f047 is the default): one a row of the member →
// setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 68bb5e1aa797: one huge word, a new crop of the picture inside the letters about three times a second, cut
  { inside: { move: 'cycle' }, windows: 'all', exit: 'cut', perRow: 1 },
  // 7c846bcd80ab: giant words, black-and-white picture inside, solid rows between, a slow push in
  { inside: { move: 'zoom' }, windows: 'alternate', mono: true },
  // 45406606dcfc and 89da4eb4c99b: the letters land solid, then the picture shows through them; cut
  { reveal: true, windows: 'all', inside: { move: 'still' }, exit: 'cut' },
  // 86da37ea1ac5: the plain knockout, the same piece of the picture as behind, cut
  { inside: { move: 'still' }, exit: 'cut' },
  // 29baa7f328f8 and 7dcd0d178940: one word a row, every row a window, a slow push in
  { perRow: 1, windows: 'all', inside: { move: 'zoom' } },
  // every row solid (no windows), in the reference's wide heavy face
  { windows: 'none', font: 'Archivo Black', caps: false },
];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

conform('picture-in-letters', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const FULL = { x: 0, y: 0, width: 1920, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const TALL = { x: 800, y: 40, width: 320, height: 1000 };
const manifestOf = (duration: number): Manifest => ({ lyrics: [], sections: [], beats: { bpm: null, list: [] }, audio: { src: '', duration } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
/** A line from given word starts (each word sung until the next). */
const sung = (id: string, starts: number[], texts: string[], last = 0.25, metadata?: Record<string, unknown>): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i], start: s, end: i + 1 < starts.length ? starts[i + 1] : s + last }));
  return { id, start: starts[0], end: words.at(-1)!.end, text: texts.join(' '), words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number, fps = FPS) => Array.from({ length: Math.max(0, Math.round((to - from) * fps)) }, (_, i) => from + i / fps);
const WORDS = 'fire rain wall night storm light dark run hold fast break stone glass blood cold gold wave burn rise fall'.split(' ');

// the fast cases of the craft notes, each a run of 20 lines
const FAST: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const r = rng(7);
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 4 }, () => {
        const s = t;
        t += 0.2 + 0.2 * r();
        return s;
      });
      return sung(`v${i}`, starts, starts.map((_, k) => WORDS[(i + k) % WORDS.length]), 0.3);
    });
  })(),
  'back-to-back lines at 0.12 s a word': (() => {
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 5 }, (_, k) => t + k * 0.12);
      t = starts[4] + 0.12 + 0.03;
      return sung(`b${i}`, starts, starts.map((_, k) => WORDS[(i * 5 + k) % WORDS.length]), 0.12);
    });
  })(),
  'a chant of two-word lines 0.5 s apart': Array.from({ length: 20 }, (_, i) => sung(`c${i}`, [1 + i * 0.5, 1.25 + i * 0.5], [WORDS[i], 'it'])),
  'a chant of two-word lines, words 0.25 s apart': Array.from({ length: 20 }, (_, i) => sung(`e${i}`, [1 + i * 0.25, 1.125 + i * 0.25], [WORDS[i], 'go'], 0.12)),
  'a chant of two-word lines, words 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`d${i}`, [1 + i * 0.3, 1.15 + i * 0.3], [WORDS[i], 'now'], 0.15)),
  'one-word lines 0.2 s apart': Array.from({ length: 20 }, (_, i) => sung(`o${i}`, [1 + i * 0.2], [WORDS[i]], 0.2)),
  'one-word lines 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`p${i}`, [1 + i * 0.3], [WORDS[i]], 0.3)),
  'a back-to-back verse, the next line 0.03 s after the last word': (() => {
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 6 }, (_, k) => t + k * 0.3);
      t = starts[5] + 0.3 + 0.03;
      return sung(`q${i}`, starts, starts.map((_, k) => WORDS[(i * 3 + k) % WORDS.length]), 0.3);
    });
  })(),
};

/** What is drawn of each set, frame by frame: when each row is first drawn, and how long the set is whole (every row in at 0.9 strength or more, none under the circle). */
const drawn = (p: StylePlan, from: number, to: number) => {
  const seen = new Map<string, { rows: Map<number, number>; whole: number; first: number }>();
  for (const t of frames(from, to)) {
    const live = rowsAt(p, t);
    if (!live || !live.rows.length) continue;
    const s = live.screen;
    const d = seen.get(s.id) ?? { rows: new Map<number, number>(), whole: 0, first: t };
    for (const { row } of live.rows) {
      const i = s.rows.indexOf(row);
      if (!d.rows.has(i)) d.rows.set(i, t);
    }
    const all = s.rows.every(r => strengthAt(s, r, t) >= 0.9);
    if (all && live.rows.length === s.rows.length && radiusAt(s, t) === 0 && t < s.to) d.whole += 1 / FPS;
    seen.set(s.id, d);
  }
  return seen;
};

for (const [name, lines] of Object.entries(FAST))
  for (const [li, look] of LOOKS.entries())
    test(`picture-in-letters: ${name} (look ${li}): every row on time (never 0.2 s late, never 0.4 s early), every set whole for 0.25 s, never joined across 0.5 s`, () => {
      const p = planOf(lines, look);
      const end = Math.max(...lines.map(l => l.end)) + 3;
      const d = drawn(p, 0, end);
      const lateness: number[] = [];
      for (const s of p.screens) {
        const got = d.get(s.id);
        assert.ok(got, `set ${s.words.map(w => w.text).join(' ')} is never drawn`);
        s.rows.forEach((r, i) => {
          const at = got.rows.get(i);
          assert.ok(at !== undefined, `row "${r.text}" is never drawn`);
          for (const w of r.words) assert.ok(w.start - at <= EARLY + 1 / FPS, `"${w.text}" (sung ${w.start.toFixed(2)} s) is drawn at ${at.toFixed(2)} s`);
          const late = at - r.words[0].start;
          assert.ok(late <= 0.2 + 1 / FPS, `row "${r.text}" (sung ${r.words[0].start.toFixed(2)} s) is first drawn ${late.toFixed(3)} s late`);
          lateness.push(late);
        });
        assert.ok(got.whole >= 0.25 - 1 / FPS - 1e-6, `"${s.words.map(w => w.text).join(' ')}" is whole for ${got.whole.toFixed(3)} s`);
        for (let k = 1; k < s.words.length; k++) assert.ok(s.words[k].start - s.words[k - 1].start < NEVER_JOIN, 'words 0.5 s apart share a set');
      }
      // lateness never builds up: the last set is no later than the third
      const firsts = p.screens.map(s => d.get(s.id)!.first - s.words[0].start);
      assert.ok(firsts.at(-1)! <= Math.max(firsts[2] ?? 0, 0) + 1 / FPS + 1e-6, `the last set is ${firsts.at(-1)!.toFixed(3)} s late, the third ${firsts[2]?.toFixed(3)}`);
      // a new set at most about 3 times a second
      const starts = p.screens.map(s => s.from);
      for (const s of starts) assert.ok(starts.filter(x => x >= s && x < s + 1 - 1e-9).length <= 3, `more than 3 sets start in the second from ${s.toFixed(2)} s`);
    });

test('picture-in-letters: an ordinary verse keeps its lines as sets, each row shown as its first word is sung', () => {
  const lines = [
    sung('a', [1, 1.3, 1.6, 1.9], ['cape', 'on,', 'cross', 'on'], 0.4),
    sung('b', [3, 3.3, 3.6, 3.9, 4.2], ['the', 'night', 'is', 'ours', 'now'], 0.4),
    sung('c', [5.4, 5.7, 6.0], ['hold', 'the', 'line'], 0.5),
  ];
  const p = planOf(lines);
  assert.deepEqual(
    p.screens.map(s => s.words.map(w => w.text).join(' ')),
    lines.map(l => l.text),
  );
  for (const s of p.screens) for (const r of s.rows) assert.ok(Math.abs(r.appear - r.words[0].start) < 1e-9, `row "${r.text}" shows at ${r.appear}, its word at ${r.words[0].start}`);
});

test('picture-in-letters: rows are stacked top to bottom in the words order, fitted to the region, inside it in every region', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9, 2.2, 2.5], ['we', 'run', 'before', 'the', 'thunder', 'calls'], 0.5), line('long', 4, 7, 'unbelievablyenormousword here')];
  for (const region of [REGION, FULL, SMALL, TALL]) {
    const p = planOf(lines, {}, manifestOf(10), region);
    const edge = edgeOf(region);
    for (const s of p.screens) {
      assert.equal(
        s.rows.map(r => r.text).join(' '),
        s.words
          .map(w => w.text)
          .join(' ')
          .toUpperCase(),
      );
      for (let i = 1; i < s.rows.length; i++) assert.ok(s.rows[i].y >= s.rows[i - 1].y + s.rows[i - 1].h - 1e-6, 'rows overlap or are out of order');
      // the widest row spans the room inside the edge, or the stack fills it top to bottom
      const widest = Math.max(...s.rows.map(r => r.w));
      const tall = s.rows.at(-1)!.y + s.rows.at(-1)!.h - s.rows[0].y;
      assert.ok(widest >= region.width - 2 * edge - 1 || tall >= region.height - 2 * edge - 1, `set "${s.rows.map(r => r.text).join(' / ')}" fills neither the width nor the height of ${JSON.stringify(region)}`);
      for (const r of s.rows) {
        assert.ok(r.x >= region.x && r.y >= region.y && r.x + r.w <= region.x + region.width + 1e-6 && r.y + r.h <= region.y + region.height + 1e-6, `"${r.text}" leaves ${JSON.stringify(region)}`);
        assert.ok(r.size >= 0.045 * Math.min(region.width, region.height) - 1e-6, `"${r.text}" is ${r.size.toFixed(1)} px`);
      }
      const biggest = Math.max(...s.rows.map(r => r.size));
      for (const r of s.rows) assert.ok(r.size >= biggest / 4 - 1e-6, `"${r.text}" is under a quarter of the biggest row`);
    }
  }
});

test('picture-in-letters: a marked word is a solid row of its own in the accent colour; the other rows are windows', () => {
  const marked = sung('a', [1, 1.3, 1.6, 1.9], ['tell', 'me', 'to', 'end'], 0.5, { htmlText: 'tell me <b>to end</b>' });
  const p = planOf([marked]);
  const [s] = p.screens;
  const hero = s.rows.filter(r => r.hero);
  assert.equal(hero.map(r => r.text).join(' '), 'TO END');
  for (const r of s.rows) {
    assert.equal(r.solid, r.hero, `row "${r.text}"`);
    assert.equal(r.accent, r.hero, `row "${r.text}"`);
  }
  // 'all': every row a window; 'none': every row solid; 'alternate': every other row solid as well
  assert.ok(planOf([marked], { windows: 'all' }).screens[0].rows.every(r => !r.solid));
  assert.ok(planOf([marked], { windows: 'none' }).screens[0].rows.every(r => r.solid));
  const alt = planOf([marked], { windows: 'alternate' }).screens[0].rows;
  assert.ok(alt.some(r => r.solid && !r.hero) || alt.length < 2);
});

test('picture-in-letters: with no mark a seeded row is the hero, the same on every plan; a one-row set stays a window', () => {
  const lines = [sung('a', [1, 1.5, 2, 2.5], ['into', 'the', 'burning', 'sky'], 0.5), sung('b', [5, 5.2], ['go', 'now'], 0.5)];
  const a = planOf(lines);
  const b = planOf(lines);
  assert.deepEqual(
    a.screens.map(s => s.rows.map(r => r.hero)),
    b.screens.map(s => s.rows.map(r => r.hero)),
  );
  assert.equal(a.screens[0].rows.filter(r => r.hero).length, a.screens[0].rows.length > 1 ? 1 : 0);
  for (const s of a.screens) if (s.rows.length === 1) assert.ok(!s.rows[0].solid);
});

test('picture-in-letters: the hero colour comes and goes at most 3 times in any second', () => {
  for (const lines of Object.values(FAST)) {
    const p = planOf(lines);
    const times = p.screens.flatMap(s => s.rows.filter(r => r.accent).flatMap(r => [r.appear, goneAt(s)]));
    for (const t of times) assert.ok(times.filter(x => x > t - 1 + 1e-9 && x <= t + 1e-9).length <= 3, `the accent changes more than 3 times in the second up to ${t.toFixed(2)} s`);
  }
});

test('picture-in-letters: a set followed by room leaves by a circle that opens over the region; with exit cut it is cut', () => {
  const lines = [sung('a', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.4), sung('b', [6, 6.3], ['after', 'it'], 0.4)];
  const p = planOf(lines, {}, manifestOf(10));
  const [s] = p.screens;
  assert.ok(s.circle, 'the first set has a circle');
  assert.ok(s.circle!.d >= CIRCLE.least && s.circle!.d <= CIRCLE.most);
  assert.equal(radiusAt(s, s.circle!.s), 0);
  assert.ok(radiusAt(s, s.circle!.s + s.circle!.d) >= s.reach - 1e-6);
  // the rows go as the circle covers them, and none is left once it has opened
  assert.ok(boxesAt(p, s.circle!.s - 0.01).length === s.rows.length);
  assert.deepEqual(boxesAt(p, s.circle!.s + s.circle!.d - 0.001).length <= s.rows.length, true);
  assert.deepEqual(boxesAt(p, s.circle!.s + s.circle!.d + 0.01), []);
  const cut = planOf(lines, { exit: 'cut' }, manifestOf(10));
  assert.ok(cut.screens.every(x => !x.circle));
});

test('picture-in-letters: circles keep the passing-graphic cap: at most 2 start in a second, over words at most 40 % of any 2 s', () => {
  const songs = [...Object.values(FAST), Array.from({ length: 30 }, (_, i) => sung(`g${i}`, [1 + i * 1.2], [WORDS[i % 20]], 0.2))];
  for (const lines of songs)
    for (const look of LOOKS) {
      const p = planOf(lines, look);
      const passes = p.screens.flatMap(s => (s.circle ? [{ s: s.circle.s, e: s.circle.s + s.circle.d }] : []));
      for (const a of passes) {
        assert.ok(passes.filter(b => b.s >= a.s && b.s < a.s + 1 - 1e-9).length <= PASS_CAP.perSecond, `more than 2 circles start in the second from ${a.s.toFixed(2)} s`);
        for (const w of [a.s, a.e - 2]) {
          const cover = passes.reduce((sum, b) => sum + Math.max(0, Math.min(b.e, w + 2) - Math.max(b.s, w)), 0);
          assert.ok(cover <= 0.8 + 1e-6, `circles lie over words ${cover.toFixed(2)} s of the 2 s from ${w.toFixed(2)} s`);
        }
      }
    }
});

test('picture-in-letters: the picture is dimmed while rows are up, eased (never more than 0.15 a frame), as it is outside lines, across a 2 s gap, and by the last line\'s end', () => {
  const lines = [
    sung('a', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.4),
    sung('b', [2.4, 2.7], ['stand', 'still'], 0.4),
    sung('c', [8, 8.3, 8.6], ['after', 'the', 'gap'], 0.4),
  ];
  for (const look of LOOKS) {
    const want = pictureOf(lines, optionsOf(look), manifestOf(12));
    const brightness = (t: number) => pictureState(want(t)).grade?.brightness ?? 1;
    // before the first line, in the middle of the gap, after the last line's end
    for (const t of [0, 0.9, 5.5, 9.1, 11]) assert.equal(want(t), null, `the picture is changed at ${t} s (look ${JSON.stringify(look)})`);
    if ((look as { windows?: string }).windows !== 'none') assert.ok(brightness(1.9) < 0.5, `the picture is not dimmed at 1.9 s (look ${JSON.stringify(look)})`);
    for (let i = 0; i < 12 * FPS; i++) {
      const t = i / FPS;
      assert.ok(Math.abs(brightness(t + 1 / FPS) - brightness(t)) <= 0.15, `the brightness jumps at ${t.toFixed(2)} s`);
    }
  }
  // windows 'none': nothing to see through, so the picture is left as it is
  assert.equal(pictureOf(lines, optionsOf({ windows: 'none' }), manifestOf(12))(1.9), null);
});

test('picture-in-letters: the dimmed picture is never left on while no row is up for 2 s, and the last set\'s picture is back by the last line\'s end', () => {
  for (const lines of [...Object.values(FAST)]) {
    const timing = timingOf(lines, {}, manifestOf(200));
    const last = Math.max(...lines.map(l => l.end));
    assert.equal(darkAt(timing, last), 0);
    assert.equal(darkAt(timing, last + 0.5), 0);
  }
});

const MOVES = ['pan', 'zoom', 'still', 'cycle'] as const;
const FRAME = { width: 1920, height: 1080 };
/** The archer's box of the demo picture, and a small box near a corner. */
const BOXES = [undefined, { x0: 0.02, y0: 0, x1: 0.45, y1: 0.75 }, { x0: 0.8, y0: 0.85, x1: 0.98, y1: 1 }];
const covers = (outer: { x: number; y: number; w: number; h: number }, inner: { x: number; y: number; w: number; h: number }) =>
  outer.x <= inner.x + 1e-6 && outer.y <= inner.y + 1e-6 && outer.x + outer.w >= inner.x + inner.w - 1e-6 && outer.y + outer.h >= inner.y + inner.h - 1e-6;

test('picture-in-letters: pan, zoom and cycle fit the from box over the set\'s box and always cover it, with the default box and a caller\'s; still is the picture behind', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9], ['into', 'the', 'burning', 'sky'], 2), sung('b', [5, 5.2, 5.4, 5.6, 5.8, 6], ['hold', 'the', 'line', 'and', 'never', 'fall'], 0.5)];
  for (const region of [REGION, FULL, SMALL, TALL])
    for (const move of MOVES)
      for (const from of BOXES) {
        const p = planOf(lines, { inside: { move, ...(from && { from }) } }, manifestOf(12), region);
        for (const s of p.screens) {
          // the set's box is the rows' box
          assert.ok(s.rows.every(r => covers(s.box, r)));
          for (const t of frames(s.from, goneAt(s), FPS)) {
            const c = copyAt(s, p.o, FRAME, t);
            if (move === 'still') {
              assert.deepEqual(c, { scale: 1, tx: 0, ty: 0 });
              continue;
            }
            // the from box (the piece shown), as it lies over the frame at t, covers the whole set
            const f = p.o.inside.from;
            const box = { x: c.tx + c.scale * f.x0 * 1920, y: c.ty + c.scale * f.y0 * 1080, w: c.scale * (f.x1 - f.x0) * 1920, h: c.scale * (f.y1 - f.y0) * 1080 };
            if (move !== 'cycle') assert.ok(covers(box, s.box), `${move} ${JSON.stringify(from)} leaves the set uncovered at ${t.toFixed(2)} s`);
            // the copy of the picture covers the set's box at every moment, whatever the move
            assert.ok(covers(copyRect(c, FRAME), s.box), `${move} ${JSON.stringify(from)} leaves the set bare at ${t.toFixed(2)} s`);
          }
        }
      }
  // a caller's box lands on the set: its middle lies under the set's middle
  const p = planOf(lines, { inside: { move: 'zoom', from: BOXES[1] } }, manifestOf(12));
  const [s] = p.screens;
  const c = copyAt(s, p.o, FRAME, s.from);
  const mx = c.tx + c.scale * ((0.02 + 0.45) / 2) * 1920;
  const my = c.ty + c.scale * (0.75 / 2) * 1080;
  assert.ok(Math.abs(mx - (s.box.x + s.box.w / 2)) < 1 && Math.abs(my - (s.box.y + s.box.h / 2)) < 1);
});

test('picture-in-letters: pan and zoom move slowly and smoothly; cycle shows pieces of the from box and changes at most 3 times a second', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9], ['into', 'the', 'burning', 'sky'], 4)];
  for (const move of MOVES)
    for (const from of BOXES) {
      const p = planOf(lines, { inside: { move, ...(from && { from }) } });
      const [s] = p.screens;
      const changes: number[] = [];
      let prev = copyAt(s, p.o, FRAME, s.from);
      for (const t of frames(s.from, goneAt(s))) {
        const now = copyAt(s, p.o, FRAME, t);
        // the point of the picture under the set's middle (parts of the frame), and the scale's change
        const under = (c: typeof now) => [(s.box.x + s.box.w / 2 - c.tx) / c.scale / 1920, (s.box.y + s.box.h / 2 - c.ty) / c.scale / 1080];
        const [ax, ay] = under(prev);
        const [bx, by] = under(now);
        const step = Math.hypot(bx - ax, by - ay) + Math.abs(now.scale - prev.scale) / prev.scale;
        if (move === 'pan' || move === 'zoom') assert.ok(step < 0.01, `the ${move} jumps at ${t.toFixed(2)} s`);
        if (step > 1e-9 && move === 'cycle') changes.push(t);
        prev = now;
      }
      if (move === 'still') assert.deepEqual(prev, { scale: 1, tx: 0, ty: 0 });
      if (move === 'cycle') {
        assert.ok(changes.length >= 2);
        for (const t of changes) assert.ok(changes.filter(x => x >= t && x < t + 1 - 1e-9).length <= 3, `more than 3 changes in the second from ${t.toFixed(2)} s`);
        // every piece lies inside the from box
        const f = p.o.inside.from;
        for (let k = 0; k < 12; k++) {
          const piece = pieceOf(s, { x: f.x0 * 1920, y: f.y0 * 1080, w: (f.x1 - f.x0) * 1920, h: (f.y1 - f.y0) * 1080 }, k);
          assert.ok(covers({ x: f.x0 * 1920, y: f.y0 * 1080, w: (f.x1 - f.x0) * 1920, h: (f.y1 - f.y0) * 1080 }, piece));
        }
        assert.ok(1 / CYCLE <= 3 && stepAt(s, s.from + 2 * CYCLE + 0.01) === 2);
      }
      if (move !== 'still') assert.notDeepEqual(copyAt(s, p.o, FRAME, s.from), copyAt(s, p.o, FRAME, s.from + 1));
    }
});

test('picture-in-letters: every window row has a floor tint of about 0.3 lightness, lighter than the dimmed picture and darker than a solid row; solid rows have none', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9], ['into', 'the', 'burning', 'sky'], 0.5, { htmlText: 'into the <b>burning</b> sky' })];
  for (const look of LOOKS)
    for (const colours of [{}, { accent: '#2d6bff' }, { hero: '#fff' }, { accent: 'rgb(255, 200, 0)' }, { accent: 'gold' }]) {
      const p = planOf(lines, look);
      for (const t of frames(1, goneAt(p.screens[0]), 10)) {
        const d = drawAt(p, t, FRAME, colours);
        if (!d) continue;
        for (const r of d.rows) {
          if (r.row.solid) assert.equal(r.floor, undefined);
          else {
            assert.ok(r.floor, `window row "${r.row.text}" has no floor`);
            assert.ok(r.floor.lightness >= 0.25 && r.floor.lightness <= 0.35);
            assert.match(r.floor.css, /^hsl\([\d.]+, [\d.]+%, 30\.0%\)$/);
          }
        }
      }
    }
  // the floor option sets its hue, held to the same lightness
  assert.equal(floorOf('#ffffff').lightness, 0.3);
  assert.match(floorOf('#2d6bff').css, /^hsl\(22\d\./);
  assert.ok(0.3 > DEFAULTS.dim.brightness * 0.5 && 0.3 < 0.5);
});

test('picture-in-letters: the circle carries the windows\' content (the same copy over the same floor) and eases out over its last 0.15 s', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9], ['into', 'the', 'burning', 'sky'], 0.4), sung('b', [6, 6.3], ['and', 'back'], 0.4)];
  for (const look of [{}, { inside: { move: 'cycle', from: BOXES[1] } }, { inside: { move: 'still' } }, { inside: { move: 'zoom' }, floor: '#22aa66' }]) {
    const p = planOf(lines, look);
    const [s] = p.screens;
    assert.ok(s.circle, 'the set has no circle');
    let seen = 0;
    for (const t of frames(s.circle.s, goneAt(s))) {
      const d = drawAt(p, t, FRAME, { accent: '#ff4a36' });
      if (!d?.circle) continue;
      seen++;
      assert.deepEqual(d.circle.copy, copyAt(s, p.o, FRAME, t));
      assert.deepEqual(d.circle.copy, d.copy);
      assert.deepEqual(d.circle.floor, floorOf(p.o.floor || '#ff4a36'));
      for (const r of d.rows) if (r.floor) assert.deepEqual(r.floor, d.circle.floor);
      const left = s.circle.s + s.circle.d - t;
      if (left >= 0.15 - 1e-6) assert.ok(d.circle.strength > 1 - 1e-6, `the circle fades early at ${t.toFixed(2)} s`);
      else assert.ok(d.circle.strength < 1 && d.circle.strength >= 0);
    }
    assert.ok(seen > 5);
  }
});

test('picture-in-letters: nothing is read from the picture\'s pixels', () => {
  const scene = fs.readFileSync(path.join(import.meta.dirname, '../../src/typokinetics/picture-in-letters/index.tsx'), 'utf8');
  for (const word of ['getImageData', 'delayRender', 'new Image', 'drawImage', 'useEffect']) assert.ok(!scene.includes(word), `index.tsx uses ${word}`);
});

test('picture-in-letters: the picture inside the letters is the plate and, when there is one, the subject over it, in one box', () => {
  const frame = { width: 1920, height: 1080 };
  const box = { x: 0, y: 0, width: 1920, height: 1080, preserveAspectRatio: 'xMidYMid slice' };
  // with the cut-out subject: two layers, the plate first (bottom), the subject over it, in the same box with the same fit
  assert.deepEqual(pictureLayers({ src: 'plate.png', over: 'subject.png' }, frame), [
    { href: 'plate.png', ...box },
    { href: 'subject.png', ...box },
  ]);
  // without one: the picture alone
  assert.deepEqual(pictureLayers({ src: 'cover.jpg' }, frame), [{ href: 'cover.jpg', ...box }]);
  assert.deepEqual(pictureLayers(undefined, frame), []);
  // the scene draws these layers (the windows and the circle share one content), never artwork.src alone
  const scene = fs.readFileSync(path.join(import.meta.dirname, '../../src/typokinetics/picture-in-letters/index.tsx'), 'utf8');
  assert.ok(scene.includes('pictureLayers(artwork'), 'index.tsx draws pictureLayers');
  assert.ok(!scene.includes('artwork.src'), 'index.tsx draws artwork.src alone');
});

test('picture-in-letters: each look gives a plan of its own', () => {
  const lines = [sung('a', [1, 1.3, 1.6, 1.9], ['into', 'the', 'burning', 'sky'], 0.5, { htmlText: 'into the <b>burning</b> sky' }), sung('b', [4, 4.3], ['and', 'back'], 0.5)];
  const sigs = LOOKS.map(look => {
    const p = planOf(lines, look);
    return JSON.stringify({ o: [p.o.inside, p.o.windows, p.o.exit, p.o.reveal, p.o.mono, p.o.perRow], rows: p.screens.map(s => s.rows.map(r => [r.text, r.solid])), circles: p.screens.map(s => s.circle) });
  });
  assert.equal(new Set(sigs).size, sigs.length);
});

test('picture-in-letters: a wrong option falls back to the default look', () => {
  const lines = [sung('a', [1, 1.3, 1.6], ['hold', 'the', 'line'], 0.4)];
  const base = JSON.stringify(planOf(lines).screens);
  for (const bad of [{ windows: 'sideways' }, { inside: 7 }, { inside: { from: { x0: 0.9, x1: 0.1 } } }, { inside: { move: 'spin' } }, { floor: 'not a colour!' }, { exit: 'boom' }, { perRow: 'two' }, { dim: { brightness: -3 } }, { font: '' }])
    assert.equal(JSON.stringify(planOf(lines, bad).screens), base, JSON.stringify(bad));
});

test('picture-in-letters: every sung word shows in some set, once', () => {
  for (const lines of Object.values(FAST)) {
    const p = planOf(lines);
    const drawnWords = p.screens.flatMap(s => s.rows.flatMap(r => r.words.map(w => `${w.lineId}|${w.start}`)));
    const sungWords = lines.flatMap(l => l.words.map(w => `${l.id}|${w.start}`));
    assert.deepEqual([...drawnWords].sort(), [...sungWords].sort());
  }
});

/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;

test('picture-in-letters: on the demo song every row is on time and every set whole for 0.25 s, in every look', { skip: !demo }, () => {
  for (const look of LOOKS) {
    const p = planOf(demo!.lyrics, look, demo!);
    const d = drawn(p, 0, demo!.audio.duration);
    for (const s of p.screens) {
      const got = d.get(s.id);
      assert.ok(got, `set "${s.words.map(w => w.text).join(' ')}" is never drawn`);
      s.rows.forEach((r, i) => {
        const at = got.rows.get(i)!;
        assert.ok(at - r.words[0].start <= 0.2 + 1 / FPS && r.words[0].start - at <= EARLY + 1 / FPS, `row "${r.text}" at ${at.toFixed(2)} s, sung ${r.words[0].start.toFixed(2)} s`);
      });
      assert.ok(got.whole >= 0.25 - 1 / FPS - 1e-6, `"${s.words.map(w => w.text).join(' ')}" is whole for ${got.whole.toFixed(3)} s (look ${JSON.stringify(look)})`);
    }
    const want = pictureOf(demo!.lyrics, optionsOf(look), demo!);
    const brightness = (t: number) => pictureState(want(t)).grade?.brightness ?? 1;
    for (let i = 0; i < demo!.audio.duration * FPS; i++) assert.ok(Math.abs(brightness((i + 1) / FPS) - brightness(i / FPS)) <= 0.15, `the brightness jumps at ${(i / FPS).toFixed(2)} s`);
  }
});
