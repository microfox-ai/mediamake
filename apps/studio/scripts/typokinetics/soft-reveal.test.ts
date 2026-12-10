// soft-reveal's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/soft-reveal/options.ts';
import { boxesAt, frontAt, maskEdges, piecesAt, plan, trusted } from '../../src/typokinetics/soft-reveal/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table in the report
export const VARIANTS = [
  { front: 'fade', direction: 'rtl', align: 'right', caps: false, font: 'Inter', weight: 500, sweep: { width: 0.45 } }, // 598d1a74c397: a plain line fades in from its right end, soft mask
  { front: 'mask', caps: false, font: 'Playfair Display', weight: 800 }, // 56e307b72a02: a serif word drawn in by a moving cut
  { front: 'mask', sweep: { width: 1.2, in: 0.8, out: 0.8 } }, // 4e65935682f1: one wide feathered edge over the whole line
  { direction: 'rtl' },
];

// a sweep uncovers a line's letters one after another and ends within 0.2 s of the last word's start (tested below),
// so a word in the sweep's path is boxed whole later than the line first shows; with `direction: 'rtl'` the line's
// first word is uncovered last
const LATE = { why: "a sweep uncovers the line's letters one after another: the line first shows within the cap, a word whole up to the sweep's end (the first word last with direction rtl)", by: 0.18 };
conform('soft-reveal', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS, allows: { late: LATE } });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const timed = (id: string, start: number, text: string, per = 0.4): LyricLine => {
  const ws = text.split(/\s+/);
  const words = ws.map((w, i) => ({ text: w, start: start + i * per, end: start + (i + 0.9) * per }));
  return { id, start, end: start + ws.length * per, text, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const grid = (a: number, b: number, step = 0.02) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);
const textAt = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text).join('');
/** Times a line is whole: every letter shows at full strength. */
const wholeTimes = (p: ReturnType<typeof planOf>, id: string, a: number, b: number) =>
  grid(a, b).filter(t => {
    const live = piecesAt(p, t).filter(x => x.screen.id === id);
    const all = p.screens.find(s => s.id === id)!.pieces.length;
    return live.length === all && live.every(x => x.alpha > 0.995 && x.blur < 0.01);
  });

test('soft-reveal: the front sweeps the letters in reading order, sharp behind it, blurred inside it, nothing ahead', () => {
  const p = planOf([timed('a', 2, 'light up the harbour wall now')]);
  const s = p.screens[0];
  const t = s.enter.t[0] + (s.enter.t.at(-1)! - s.enter.t[0]) * 0.5;
  const live = piecesAt(p, t);
  assert.ok(live.length > 0 && live.length < s.pieces.length, 'part of the line shows halfway through the sweep');
  const sharp = live.filter(x => x.alpha > 0.995 && x.blur < 0.01);
  const soft = live.filter(x => x.blur > 0.05);
  assert.ok(sharp.length > 0 && soft.length > 0, 'some letters are sharp, some are still coming up');
  // every sharp letter is left of every soft one, and every soft one is left of the unseen ones
  const maxSharp = Math.max(...sharp.map(x => x.piece.u));
  const minSoft = Math.min(...soft.map(x => x.piece.u));
  assert.ok(maxSharp < minSoft + 1e-6, 'sharp letters lie behind the soft ones');
  const unseen = s.pieces.filter(pc => !live.some(x => x.piece === pc));
  assert.ok(unseen.length > 0 && unseen.every(pc => pc.u >= Math.max(...live.map(x => x.piece.u)) - 1e-6), 'the letters not yet there lie ahead');
});

test('soft-reveal: the front is visible over several of 12 consecutive frames at the demo pace', () => {
  // lines 0.55 to 1.2 s apart (the demo's verse)
  const lines = [timed('a', 14, 'lanterns climb the harbour', 0.2), timed('b', 15.2, 'every window holds a spark', 0.2), timed('c', 15.9, 'we run before the thunder', 0.2)];
  const p = planOf(lines);
  const pass = p.screens[1].enter;
  const frames = Array.from({ length: 12 }, (_, i) => pass.t[0] - 0.05 + i / 15);
  const mixed = frames.filter(t => {
    const live = piecesAt(p, t).filter(x => x.screen.id === 'b');
    const all = p.screens[1].pieces.length;
    return live.length > 0 && live.length <= all && live.some(x => x.blur > 0.05) && live.some(x => x.alpha > 0.99 && x.blur < 0.01);
  });
  assert.ok(mixed.length >= 3, `the front shows on ${mixed.length} of 12 frames`);
});

test('soft-reveal: the sweep is about 0.45 s and leaves the line whole for its reading time (0.3 s + 0.12 s a word)', () => {
  const p = planOf([timed('a', 3, 'one two three four five', 0.5)]);
  const s = p.screens[0];
  assert.ok(Math.abs(s.enter.t.at(-1)! - s.enter.t[0] - 0.45) < 1e-6);
  assert.ok(s.enter.t[0] >= 3 - 0.2 - 1e-9, 'it starts at most 0.2 s before the first word');
  const whole = wholeTimes(p, 'a', 2.5, 8);
  assert.ok(whole.at(-1)! - whole[0] >= 0.3 + 0.12 * 5 - 0.03, `whole for ${(whole.at(-1)! - whole[0]).toFixed(2)} s`);
  // a short line with nothing after it stays about a second
  const q = planOf([timed('a', 3, 'light it', 0.2)]);
  const w = wholeTimes(q, 'a', 2.5, 8);
  assert.ok(w.at(-1)! - w[0] >= 0.95, 'about a second');
});

test('soft-reveal: on a fast line the sweep is at most about a third of its time', () => {
  const p = planOf([timed('a', 3, 'quick now', 0.15)]);
  const s = p.screens[0];
  assert.ok(s.enter.t.at(-1)! - s.enter.t[0] <= 0.3 / 3 + 0.12 + 1e-6);
});

test('soft-reveal: back to back, the next line starts 0.03 s after the last word and every line is whole at least 0.25 s', () => {
  const lines: LyricLine[] = [];
  let at = 4;
  for (let i = 0; i < 5; i++) {
    const l = timed(`l${i}`, at, 'we run before the thunder calls', 0.35);
    lines.push(l);
    at = l.words.at(-1)!.end + 0.03;
  }
  const p = planOf(lines);
  for (const l of lines) {
    const whole = wholeTimes(p, l.id, l.start - 0.3, l.end + 1.5);
    assert.ok(whole.length >= 13, `${l.id} is whole for ${(whole.length * 0.02).toFixed(2)} s`);
    // the next line's front starts no more than 0.2 s before or after it is sung
  }
  p.screens.slice(1).forEach((s, i) => {
    const start = lines[i + 1].start;
    assert.ok(s.enter.t[0] >= start - 0.2 - 1e-9 && s.enter.t[0] <= start + 0.2 + 1e-9, `line ${i + 1} starts its front at ${s.enter.t[0]}, sung at ${start}`);
  });
});

test('soft-reveal: a line that is not followed soon leaves by its own front, and the region is empty until the next', () => {
  const p = planOf([timed('a', 2, 'just this one', 0.3), timed('b', 12, 'much later', 0.3)]);
  assert.notEqual(p.screens[0].exit, p.screens[1].enter);
  assert.equal(textAt(p, 8), '');
  assert.notEqual(textAt(p, 2.9), '');
  const gone = p.screens[0].exit.t.at(-1)!;
  assert.equal(textAt(p, gone + 0.05), '');
});

test('soft-reveal: right to left sweeps from the right end, and the fade front does not blur', () => {
  const p = planOf([timed('a', 2, 'always cooking something', 0.4)], { direction: 'rtl', front: 'fade' });
  const s = p.screens[0];
  const t = s.enter.t[0] + (s.enter.t.at(-1)! - s.enter.t[0]) * 0.45;
  const live = piecesAt(p, t);
  assert.ok(live.length > 0 && live.every(x => x.blur === 0));
  assert.ok(Math.min(...live.map(x => x.piece.x)) > Math.min(...s.pieces.map(x => x.x)), 'the left end is not there yet');
  assert.ok(Math.max(...live.map(x => x.piece.x)) >= Math.max(...s.pieces.map(x => x.x)) - 1e-6, 'the right end is');
});

// the fast cases: every line whole, no line early or late, no old letter near a new one at a handover
const CASES: Record<string, () => LyricLine[]> = {
  'a fast verse, 0.2 s a word, back to back': () => backToBack(6, 'we run before the thunder calls', 0.2),
  '0.12 s a word, back to back': () => backToBack(6, 'we run before the thunder calls', 0.12),
  'a chant of two-word lines 0.5 s apart': () => Array.from({ length: 10 }, (_, i) => timed(`c${i}`, 5 + i * 0.5, 'hey now', 0.2)),
  'an ordinary verse': () => [timed('a', 14, 'lanterns climb the harbour', 0.25), timed('b', 15.2, 'every window holds a spark', 0.25), timed('c', 15.9, 'we run before the thunder', 0.2), timed('d', 17, 'light it up', 0.3)],
};
const backToBack = (n: number, text: string, per: number): LyricLine[] => {
  const out: LyricLine[] = [];
  let at = 4;
  for (let i = 0; i < n; i++) {
    const l = timed(`l${i}`, at, text, per);
    out.push(l);
    at = l.words.at(-1)!.end + 0.03;
  }
  return out;
};
const LOOKS: [string, Record<string, unknown>][] = [['default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`soft-reveal (${look}): ${caseName}: whole at least 0.25 s, starts within 0.2 s early and 0.3 s late and never later and later, old and new letters never together`, () => {
      const lines = make();
      const p = planOf(lines, given);
      const frame = 1 / 60;
      let lastLate = -1;
      lines.forEach((l, i) => {
        const id = l.id;
        const s = p.screens[i];
        // whole: every piece at 0.9 and sharp, in a run of at least 0.25 s
        let run = 0;
        let best = 0;
        let first: number | null = null;
        for (let t = l.start - 0.5; t < l.end + 4; t += frame) {
          const live = piecesAt(p, t).filter(x => x.screen.id === id);
          const whole = live.length === s.pieces.length && live.every(x => x.alpha >= 0.9 && x.blur < 0.02);
          if (live.length && first === null) first = t;
          run = whole ? run + frame : 0;
          best = Math.max(best, run);
        }
        assert.ok(best >= 0.25 - 2 * frame, `${id} is whole for ${best.toFixed(2)} s`);
        assert.ok(first! >= l.start - 0.2 - 2 * frame, `${id} shows ${(l.start - first!).toFixed(2)} s early`);
        const late = s.enter.t[0] - l.start;
        assert.ok(late <= 0.3, `${id} starts ${late.toFixed(2)} s late`);
        assert.ok(late <= Math.max(lastLate, 0.2) + 0.05, `the lateness grows: ${late.toFixed(2)} after ${lastLate.toFixed(2)}`);
        lastLate = late;
      });
      // at a handover, no old letter at strength over 0.1 within one front width of a new letter at over 0.1
      for (let i = 0; i + 1 < lines.length; i++) {
        const old = p.screens[i];
        const nw = p.screens[i + 1];
        for (let t = nw.enter.t[0] - 0.1; t < nw.enter.t.at(-1)! + 0.2; t += frame) {
          const live = piecesAt(p, t);
          const olds = live.filter(x => x.screen === old && x.alpha > 0.1);
          const news = live.filter(x => x.screen === nw && x.alpha > 0.1);
          for (const a of olds)
            for (const b of news) {
              assert.ok(Math.abs(a.piece.u - b.piece.u) >= nw.enter.width - 1e-6, `at ${t.toFixed(3)} s "${a.piece.text}" (old) is ${Math.abs(a.piece.u - b.piece.u).toFixed(0)} px from "${b.piece.text}" (new), the front is ${nw.enter.width.toFixed(0)}`);
              assert.ok(!(a.piece.row === b.piece.row && Math.abs(a.piece.x - b.piece.x) < 1), 'the same place');
            }
        }
      }
    });

test('soft-reveal: the mask front is a feathered edge over the row, in px from its left', () => {
  const p = planOf([timed('a', 2, 'one line here', 0.3)], { front: 'mask' });
  const s = p.screens[0];
  const mid = (s.enter.t[0] + s.enter.t.at(-1)!) / 2;
  const e = maskEdges(p, s, 0, mid).enter;
  assert.ok(e[1] > e[0] && e[0] > -p.boxWidth && e[1] < 2 * p.boxWidth);
  assert.equal(frontAt(s.enter, s.enter.t[0] - 1), s.enter.u[0]);
});

test('soft-reveal: a long line wraps into rows (three at most) and no word is smaller than the floor', () => {
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const words = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
  const p = planOf([timed('a', 0, words, 0.3)], {}, small);
  assert.ok(new Set(p.screens[0].rows.map(r => r.y)).size <= 3);
  assert.ok(p.screens[0].size >= 0.045 * 200, `size ${p.screens[0].size}`);
  const full = planOf([timed('a', 0, 'we run before the thunder calls', 0.3)]);
  assert.ok(new Set(full.screens[0].rows.map(r => r.y)).size <= 2);
});

test('soft-reveal: Telugu and Japanese words are kept as written (a script that joins is one piece)', () => {
  const p = planOf([timed('a', 0, 'మనసు 心 love', 0.3)], { caps: true });
  const texts = p.screens[0].pieces.map(x => x.text);
  assert.ok(texts.includes('మనసు'));
  assert.ok(texts.includes('心'));
  assert.ok(texts.includes('L') && texts.includes('E'));
});

test('soft-reveal: a marked word is a hero piece, and a wrong option falls back to the default look', () => {
  const l = { ...timed('a', 0, 'light the harbour', 0.3), metadata: { htmlText: 'light the <b>harbour</b>' } } as LyricLine;
  const p = planOf([l]);
  const heroes = new Set(p.screens[0].pieces.filter(x => x.hero).map(x => x.word));
  assert.deepEqual([...heroes], [2]);
  const o = trusted({ front: 'sideways', direction: 5, sweep: { in: 'x', width: -3 }, lead: 9 });
  assert.equal(o.front, DEFAULTS.front);
  assert.equal(o.direction, DEFAULTS.direction);
  assert.equal(o.sweep.in, DEFAULTS.sweep.in);
  assert.ok(o.sweep.width >= 0.05);
  assert.ok(o.lead <= 0.2);
});

test('soft-reveal: each variant gives a different plan', () => {
  const lines = [timed('a', 2, 'one line of words', 0.3), timed('b', 5, 'and another line', 0.3)];
  const plans = [{}, ...VARIANTS].map(v => JSON.stringify(planOf(lines, v)));
  assert.equal(new Set(plans).size, plans.length);
});

// lines too close for the sweeps: lateness has a hard cap, and never grows
for (const gap of [0.3, 0.25])
  for (const [look, given] of LOOKS)
    test(`soft-reveal (${look}): 12 one-word lines ${gap} s apart: none starts more than 0.2 s late, lateness does not grow, every line shows at near full strength once`, () => {
      const lines = Array.from({ length: 12 }, (_, i) => timed(`w${i}`, 5 + i * gap, 'hey', gap * 0.8));
      const p = planOf(lines, given);
      const frame = 1 / 60;
      const late = p.screens.map((s, i) => s.enter.t[0] - lines[i].start);
      late.forEach((v, i) => assert.ok(v <= 0.2 + frame, `line ${i} starts ${v.toFixed(2)} s late`));
      assert.ok(late[11] <= late[2] + frame, `lateness grows: ${late[2].toFixed(2)} then ${late[11].toFixed(2)}`);
      lines.forEach((l, i) => {
        let full = false;
        for (let t = l.start - 0.3; t < l.start + 1; t += frame) {
          const live = piecesAt(p, t).filter(x => x.screen.id === l.id);
          if (live.length === p.screens[i].pieces.length && live.every(x => x.alpha >= 0.9)) full = true;
        }
        assert.ok(full, `${l.id} is never at near full strength`);
      });
    });

test('soft-reveal: an entrance never ends more than 0.2 s after the line\'s last word begins (two frames at the least)', () => {
  const lines = [timed('a', 4, 'one two three', 0.3), timed('b', 5, 'x', 0.3), timed('c', 5.3, 'y', 0.3)];
  const p = planOf(lines);
  p.screens.forEach((s, i) => assert.ok(s.enter.t.at(-1)! <= lines[i].words.at(-1)!.start + 0.2 + 0.07, `${s.id} ends ${s.enter.t.at(-1)}`));
});

for (const front of ['blur', 'mask'])
  test(`soft-reveal (${front}): two rows handing over to one: no old and new letter closer than a letter height on screen`, () => {
    const lines = [timed('a', 4, 'we run before the thunder calls', 0.3), timed('b', 6.2, 'light it', 0.3)];
    const p = planOf(lines, { front });
    assert.equal(p.screens[0].rows.length, 2);
    assert.equal(p.screens[1].rows.length, 1);
    const gap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));
    for (let t = 5.5; t < 7.5; t += 1 / 60) {
      const live = piecesAt(p, t);
      for (const o of live.filter(x => x.screen === p.screens[0] && x.alpha > 0.1))
        for (const n of live.filter(x => x.screen === p.screens[1] && x.alpha > 0.1)) {
          const d = gap({ ...o.piece, h: o.screen.size }, { ...n.piece, h: n.screen.size });
          assert.ok(d >= n.screen.size, `at ${t.toFixed(3)} s "${o.piece.text}" and "${n.piece.text}" are ${d.toFixed(0)} px apart`);
        }
    }
  });
