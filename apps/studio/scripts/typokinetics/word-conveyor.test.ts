// word-conveyor's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/word-conveyor/options.ts';
import { boxesAt, EARLY, EARLY_JOIN, FLOOR, LATE, markerAt, plan, resolve, rowsAt, scrollAt, SHORT_ROLL, stepOf, type StylePlan } from '../../src/typokinetics/word-conveyor/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default is 51cf904934ec): every one is a row of the
// member → setting table in the report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 08a349095523: a page of text scrolling past out of focus, one sharp bold phrase (a line) at each stop, no marker, no fan
  { unit: 'line', marker: 'none', font: 'Barlow Condensed', weight: 700, size: 96, context: { before: 3, after: 3, tilt: 0, blur: 1.2, strength: 0.65 }, roll: 0.3 },
  // the list rolled the other way (the words to come above), with no marker: an option, not a member
  { direction: 'down', marker: 'none' },
];

conform('word-conveyor', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 120 } } as unknown as Manifest;
/** A line whose words come `per` seconds apart from `start`. */
const timed = (id: string, start: number, text: string, per: number): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = texts.map((w, i) => ({ text: w, start: start + i * per, end: start + (i + 0.9) * per }));
  return { id, start, end: start + texts.length * per, text, words } as unknown as LyricLine;
};
/** A line whose words have the given gaps between them. */
const spaced = (id: string, start: number, text: string, gaps: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  let at = start;
  const words = texts.map((w, i) => {
    const s = at;
    at += gaps[i % gaps.length];
    return { text: w, start: s, end: at - 0.02 };
  });
  return { id, start, end: at, text, words } as unknown as LyricLine;
};
const bare = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = MANIFEST): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const textOf = (e: { rows: string[] }) => e.rows.join(' ');

const backToBack = (n: number, text: string, per: number): LyricLine[] => {
  const out: LyricLine[] = [];
  let at = 4;
  for (let i = 0; i < n; i++) {
    const l = timed(`l${i}`, at, text, per);
    out.push(l);
    at = (l.words.at(-1) as { end: number }).end + 0.03;
  }
  return out;
};
/** n lines of `text` whose starts are `gap` seconds apart, its words `per` seconds apart. */
const chant = (n: number, text: string, gap: number, per: number, from = 5) => Array.from({ length: n }, (_, i) => timed(`c${i}`, from + i * gap, text, per));
const VERSE_WORDS = ['walking down the street at night', 'under glass and chrome', 'every window holds a spark', 'and the city sings alone', 'we run before the thunder'];
/** A demo-like verse: 20 lines of 4 to 6 words at 0.15 to 0.25 s a word, the next line 0.1 to 0.5 s after the last word. */
const demoVerse = (from = 14) => {
  const out: LyricLine[] = [];
  let at = from;
  for (let i = 0; i < 20; i++) {
    const l = timed(`d${i}`, at, VERSE_WORDS[i % VERSE_WORDS.length], 0.15 + 0.05 * (i % 3));
    out.push(l);
    at = (l.words.at(-1) as { end: number }).end + 0.1 + 0.1 * (i % 5);
  }
  return out;
};
const CASES: Record<string, () => LyricLine[]> = {
  'a chant of two-word lines 0.25 s apart': () => chant(20, 'hey now', 0.25, 0.12),
  'a chant of two-word lines 0.3 s apart': () => chant(20, 'hey now', 0.3, 0.14),
  'a chant of two-word lines 0.5 s apart': () => chant(20, 'hey now', 0.5, 0.2),
  'one-word lines 0.2 s apart': () => chant(20, 'go', 0.2, 0.1),
  'one-word lines 0.3 s apart': () => chant(20, 'go', 0.3, 0.1),
  'lines back to back at 0.12 s a word': () => backToBack(20, 'we run before the thunder calls tonight', 0.12),
  'a fast verse, words 0.2 to 0.4 s apart': () =>
    Array.from({ length: 20 }, (_, i) => spaced(`v${i}`, 1 + i * 3.2, i % 2 ? 'every window holds a spark and the city sings alone' : 'walking down the street at night under glass and chrome', [0.2, 0.35, 0.25, 0.4, 0.3])),
  'a demo-like verse': () => demoVerse(),
  'an ordinary verse': () => [timed('a', 14, 'lanterns climb the harbour', 0.25), timed('b', 15.2, 'every window holds a spark', 0.2), timed('c', 16.4, 'we run before the thunder', 0.2), timed('d', 17.6, 'light it up', 0.3)],
};
const LOOKS: [string, Record<string, unknown>][] = [['default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];

/** Each entry's longest stretch drawn whole: in the focus line, at 0.9 of full strength or more, sharp and still. */
const wholeTimes = (p: StylePlan, from: number, to: number) => {
  const step = 1 / 240;
  const run = new Map<string, number>();
  const best = new Map<string, number>();
  const firstWhole = new Map<string, number>();
  let prev = new Map<string, { y: number }>();
  for (let t = from; t < to; t += step) {
    const now = new Map<string, { y: number }>();
    for (const r of rowsAt(p, t)) {
      const key = `${r.entry.id}@${r.entry.at}`;
      const still = prev.get(key) ? Math.abs(prev.get(key)!.y - r.y) < 1e-6 : false;
      const whole = r.d === 0 && r.alpha >= 0.9 && r.blur < 0.01 && still;
      now.set(key, { y: r.y });
      if (whole) {
        run.set(key, (run.get(key) ?? 0) + step);
        if (!firstWhole.has(key)) firstWhole.set(key, t);
      } else run.set(key, 0);
      best.set(key, Math.max(best.get(key) ?? 0, run.get(key) ?? 0));
    }
    for (const k of run.keys()) if (!now.has(k)) run.set(k, 0);
    prev = now;
  }
  return { best, firstWhole };
};

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`word-conveyor (${look}): ${caseName}: every unit rests whole 0.25 s or more (from what is drawn), is first whole within 0.2 s after its first word and never before it, joined words at most 0.4 s early, the last no later than the third, the roll about a third of its time at most`, () => {
      const lines = make();
      const p = planOf(lines, given);
      const end = Math.max(...lines.map(l => l.end)) + 4;
      const { best, firstWhole } = wholeTimes(p, 0, end);
      const entries = p.runs.flatMap(r => r.entries);
      assert.ok(entries.length, 'no entries');
      const frame = 1 / FPS;
      const short: string[] = [];
      for (const run of p.runs) {
        const lateOf = (k: number) => firstWhole.get(`${run.entries[k].id}@${run.entries[k].at}`)! - run.entries[k].at;
        run.entries.forEach((e, k) => {
          const key = `${e.id}@${e.at}`;
          const whole = best.get(key) ?? 0;
          // the song's end may cut the last unit; nothing else may leave a unit under its floor
          if (whole < FLOOR - 2 / 240) short.push(`"${textOf(e)}" ${whole.toFixed(3)} s`);
          const first = firstWhole.get(key)!;
          const late = first - e.at;
          assert.ok(late <= LATE + frame && late >= -1 / 240, `"${textOf(e)}" is first whole ${late.toFixed(3)} s after its first word`);
          // a joined word is in the focus slot at most 0.4 s before it is sung (the line look shows a whole line at once)
          if (p.o.unit === 'word') for (const w of e.times) assert.ok(first - w >= -EARLY_JOIN - 1 / 240, `a word of "${textOf(e)}" is in the focus ${(w - first).toFixed(3)} s before it is sung`);
          if (k + 1 < run.entries.length) {
            const time = run.lands[k + 1] - run.lands[k];
            assert.ok(run.rolls[k + 1] <= Math.max(time / 3, SHORT_ROLL / FPS) + 1e-9, `the roll after "${textOf(e)}" is ${run.rolls[k + 1].toFixed(3)} s of ${time.toFixed(3)}`);
          }
        });
        if (run.entries.length >= 3) assert.ok(lateOf(run.entries.length - 1) <= lateOf(2) + frame, `the last unit is ${lateOf(run.entries.length - 1).toFixed(3)} s late, the third ${lateOf(2).toFixed(3)} s`);
      }
      assert.deepEqual(short, [], 'units under 0.25 s at rest');
      // every word of every line is in some unit, in order
      assert.equal(entries.map(textOf).join(' '), lines.map(l => l.text).join(' '));
    });

for (const [look, given] of LOOKS)
  test(`word-conveyor (${look}): on a demo-like verse no more than 5 % of the steps roll in under 4 frames`, () => {
    const p = planOf(demoVerse(), given);
    const rolls = p.runs.flatMap(r => r.rolls.slice(1));
    const under = rolls.filter(r => r < SHORT_ROLL / FPS - 1e-9).length;
    assert.ok(rolls.length > 10);
    assert.ok(under <= 0.05 * rolls.length, `${under} of ${rolls.length} steps roll in under 4 frames`);
  });

test('word-conveyor: the roll shortens smoothly from its upper bound to 4 frames while the rest stays 0.25 s, and only then drops', () => {
  let prev = stepOf(2, 0.22, FPS);
  for (let time = 2; time > 0.05; time -= 0.001) {
    const s = stepOf(time, 0.22, FPS);
    assert.ok(Math.abs(s.roll - prev.roll) < 0.002, `the roll jumps at ${time.toFixed(3)} s`);
    if (time >= FLOOR + SHORT_ROLL / FPS) assert.ok(s.roll >= SHORT_ROLL / FPS - 1e-9 && s.rest >= FLOOR - 1e-9);
    assert.ok(s.roll >= 2 / FPS - 1e-9);
    prev = s;
  }
});

test('word-conveyor: one-word lines too fast for a step each share a step, as two lines in the focus slot', () => {
  const p = planOf(chant(6, 'go', 0.2, 0.1));
  for (const e of p.runs[0].entries) assert.equal(e.words, 2);
  const two = planOf(chant(6, 'hey now', 0.25, 0.12));
  assert.ok(two.runs[0].entries.every(e => e.words === 4), two.runs[0].entries.map(textOf).join(' | '));
});

test('word-conveyor: neighbouring units stay within 15 % of each other in size; a unit too wide wraps to two rows before it shrinks', () => {
  const p = planOf([timed('a', 1, 'a chain', 0.6), timed('b', 2.4, 'extraordinarily overwhelming', 0.6), timed('c', 3.8, 'in white', 0.6)]);
  const e = p.runs[0].entries;
  for (let k = 1; k < e.length; k++) assert.ok(Math.max(e[k].size, e[k - 1].size) / Math.min(e[k].size, e[k - 1].size) <= 1.15 + 1e-9, `${e[k - 1].size} beside ${e[k].size}`);
  const wide = planOf([timed('a', 1, 'aaaa bbbb cccc dddd', 0.1)]).runs[0].entries[0];
  assert.equal(wide.rows.length, 2);
  assert.equal(wide.size, 130);
});

test('word-conveyor: the line look never starts a roll more than 0.2 s before its line is sung', () => {
  const p = planOf(demoVerse(), VARIANTS[0]);
  for (const run of p.runs) run.entries.forEach((e, k) => assert.ok(run.lands[k] - run.rolls[k] >= e.at - EARLY - 1e-9, `"${textOf(e)}" starts rolling ${(e.at - run.lands[k] + run.rolls[k]).toFixed(3)} s early`));
});

test('word-conveyor: one step a unit: a fast verse joins words, so the list steps fewer times than there are words; a slow line steps once a word', () => {
  const fast = planOf(CASES['a fast verse, words 0.2 to 0.4 s apart']().slice(0, 2));
  const words = 20;
  const units = fast.runs.flatMap(r => r.entries);
  assert.ok(units.length < words && units.length >= words / 3, `${units.length} units for ${words} words`);
  assert.ok(units.every(u => u.words <= 3), 'a unit of more than 3 words where 3 would do');
  const slow = planOf([timed('s', 1, 'one two three four five', 0.7)]);
  assert.deepEqual(slow.runs[0].entries.map(textOf), ['one', 'two', 'three', 'four', 'five']);
});

test('word-conveyor: 0.12 s a word back to back joins into short units (never the whole line), each resting 0.25 s', () => {
  const p = planOf(backToBack(3, 'we run before the thunder calls tonight', 0.12));
  for (const e of p.runs.flatMap(r => r.entries)) assert.ok(e.words < 7, `"${textOf(e)}" is the whole line`);
});

test('word-conveyor: the roll is the entrance and the exit at once: as a unit rolls in, the one before rolls out; then the list holds still', () => {
  const p = planOf([timed('a', 2, 'one two three four', 0.8)]);
  const run = p.runs[0];
  const mid = run.lands[2] - run.rolls[2] / 2;
  const rows = rowsAt(p, mid);
  const two = rows.find(r => textOf(r.entry) === 'two')!;
  const three = rows.find(r => textOf(r.entry) === 'three')!;
  assert.ok(two.d < 0 && two.d > -1 && three.d > 0 && three.d < 1, `two at ${two.d}, three at ${three.d}`);
  assert.ok(two.blur > 0 && three.blur > 0, 'both blur as they roll');
  assert.equal(boxesAt(p, mid).length, 2);
  // the roll is about 0.22 s at this pace
  assert.ok(Math.abs(run.rolls[2] - 0.22) < 1e-9);
  // still between rolls
  assert.equal(scrollAt(run, run.lands[2] + 0.1), 2);
  assert.equal(scrollAt(run, run.lands[2] + 0.4), 2);
});

test('word-conveyor: the rows around the focus are blurred, grey, turned and weaker, have no box, and only the focus row is sharp', () => {
  // a size at which three rows below the focus fit the region
  const p = planOf([timed('a', 2, 'one two three four five six seven', 0.8)], { size: 90 });
  const t = p.runs[0].lands[3] + 0.2;
  const rows = rowsAt(p, t);
  const focus = rows.filter(r => r.d === 0);
  assert.equal(focus.length, 1);
  assert.equal(textOf(focus[0].entry), 'four');
  assert.equal(focus[0].blur, 0);
  assert.equal(focus[0].rot, 0);
  assert.equal(focus[0].lit, 1);
  const context = rows.filter(r => r.d !== 0);
  assert.ok(context.length >= 4, `${context.length} rows around the focus`);
  for (const r of context) {
    assert.ok(r.blur > 1, `"${textOf(r.entry)}" is sharp`);
    assert.equal(r.lit, 0);
    assert.ok(Math.abs(r.rot) > 0);
    assert.ok(r.alpha <= DEFAULTS.context.strength + 1e-9);
  }
  // the rows above turn one way, the rows below the other (a fan)
  assert.ok(context.filter(r => r.d < 0).every(r => r.rot < 0) && context.filter(r => r.d > 0).every(r => r.rot > 0));
  assert.deepEqual(boxesAt(p, t).map(b => b.text), ['four']);
  // the rows read top to bottom in the song's order
  const ys = [...rows].sort((a, b) => a.y - b.y).map(r => textOf(r.entry));
  assert.deepEqual(ys, ['two', 'three', 'four', 'five', 'six', 'seven']);
});

test('word-conveyor: no row changes strength or colour between rolls (no flicker), and a row changes at most 3 times a second at the chant pace', () => {
  for (const [, given] of LOOKS) {
    const p = planOf(CASES['a chant of two-word lines 0.5 s apart'](), given);
    const run = p.runs[0];
    let prev = new Map<string, number>();
    const changes = new Map<string, number[]>();
    const lastChange = new Map<string, number>();
    let wasMoving = true;
    for (let t = run.from; t < run.to; t += 1 / 120) {
      const s = scrollAt(run, t);
      const movingNow = s !== Math.round(s);
      // a change between this sample and the one before counts as the roll's when either is in a roll
      const moving = movingNow || wasMoving;
      wasMoving = movingNow;
      const now = new Map<string, number>();
      for (const r of rowsAt(p, t)) {
        const key = r.entry.id;
        now.set(key, r.alpha);
        const before = prev.get(key);
        if (before !== undefined && Math.abs(before - r.alpha) > 1e-6) {
          if (!moving && t > run.lands[0] && t < run.restEnd) assert.fail(`"${textOf(r.entry)}" changes strength at ${t.toFixed(3)} s while the list is still`);
          // one change: a run of samples that change, each within 0.05 s of the last
          const list = changes.get(key) ?? [];
          const lastAt = lastChange.get(key) ?? -Infinity;
          if (t - lastAt > 0.05) list.push(t);
          lastChange.set(key, t);
          changes.set(key, list);
        }
      }
      prev = now;
    }
    for (const [key, list] of changes) for (const c of list) assert.ok(list.filter(x => x >= c && x < c + 1).length <= 3, `${key} changes more than 3 times a second`);
  }
});

test('word-conveyor: the words to come shown in the list are from the same line and the next only', () => {
  const lines = [timed('a', 1, 'one two three', 0.6), timed('b', 3, 'four five', 0.6), timed('c', 4.5, 'six seven eight', 0.6), timed('d', 6.5, 'nine ten', 0.6)];
  const p = planOf(lines, { size: 70, context: { after: 6 } });
  const lineOf = (id: string) => ['a', 'b', 'c', 'd'].indexOf(id);
  for (let t = 0.8; t < 9; t += 1 / 60) {
    const rows = rowsAt(p, t);
    const focus = rows.reduce((a, b) => (Math.abs(a.d) <= Math.abs(b.d) ? a : b), rows[0]);
    if (!focus) continue;
    const s = scrollAt(p.runs[0], t);
    if (s !== Math.round(s)) continue;
    for (const r of rows) if (r.d > 0) assert.ok(lineOf(r.entry.lineId) <= lineOf(focus.entry.lineId) + 1, `"${textOf(r.entry)}" shows at ${t.toFixed(2)} s while "${textOf(focus.entry)}" is sung`);
  }
  // and the next line is there
  const t = p.runs[0].lands[0] + 0.1;
  assert.ok(rowsAt(p, t).some(r => r.entry.lineId === 'b'));
});

test('word-conveyor: after the last line and before a 20-second gap the list empties instead of standing still; it holds its last word to read first, and hold lengthens that', () => {
  const lines = [timed('a', 1, 'first line here', 0.5), timed('b', 30, 'after the gap', 0.5)];
  const p = planOf(lines);
  assert.equal(p.runs.length, 2);
  const first = p.runs[0];
  const last = first.entries.at(-1)!;
  const lastLand = first.lands.at(-1)!;
  assert.ok(first.restEnd - lastLand >= 1 - 1e-9, `the last word rests ${(first.restEnd - lastLand).toFixed(2)} s`);
  for (let t = first.to; t < 29.5; t += 0.25) {
    assert.deepEqual(rowsAt(p, t), [], `rows at ${t} s`);
    assert.equal(markerAt(p, t), 0);
  }
  assert.ok(rowsAt(p, first.restEnd + first.exitRoll / 2).some(r => r.entry === last && r.d < 0 && r.d > -1), 'the last word rolls up and away');
  const held = planOf(lines, { hold: 2 }).runs[0];
  assert.ok(held.restEnd > first.restEnd + 1.4, 'a longer hold really holds longer');
  // after the song's last line
  const end = p.runs[1];
  assert.deepEqual(rowsAt(p, end.to + 0.01), []);
});

test('word-conveyor: a short gap keeps the list (the last word holds), a longer one empties it', () => {
  const near = planOf([timed('a', 1, 'one two', 0.5), timed('b', 3.2, 'three four', 0.5)]);
  assert.equal(near.runs.length, 1);
  const far = planOf([timed('a', 1, 'one two', 0.5), timed('b', 6, 'three four', 0.5)]);
  assert.equal(far.runs.length, 2);
});

test('word-conveyor: the marker stays put whatever the words are, and comes and goes with the list', () => {
  const short = planOf([timed('a', 1, 'a b', 0.5)]);
  const long = planOf([timed('a', 1, 'extraordinarily overwhelming', 0.5)]);
  assert.deepEqual(short.geo.marker, long.geo.marker);
  assert.equal(markerAt(short, 0.5), 0);
  assert.equal(markerAt(short, 1.5), 1);
  assert.equal(planOf([timed('a', 1, 'a b', 0.5)], { marker: 'none' }).geo.marker, null);
  // the focus row sits beside the marker
  const p = short;
  const focus = rowsAt(p, 1.3).find(r => r.d === 0)!;
  assert.ok(Math.abs(focus.y - p.geo.marker!.y) < 1e-9);
  assert.ok(focus.boxes[0].x > p.geo.marker!.x + p.geo.marker!.size);
});

test('word-conveyor: words have a hard floor: a long unit shrinks to fit but not below it, then wraps to rows in the focus slot', () => {
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const floor = 0.045 * 200;
  const twenty = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
  for (const [, given] of LOOKS) {
    const p = planOf([timed('a', 1, twenty, 0.4)], given, small);
    for (const e of p.runs.flatMap(r => r.entries)) assert.ok(e.size >= floor - 1e-9, `"${textOf(e)}" at ${e.size.toFixed(1)} px`);
    for (let t = 0.5; t < 12; t += 0.05) for (const r of rowsAt(p, t)) for (const b of r.boxes) assert.ok(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= 300.5 && b.y + b.h <= 200.5, `a row of "${textOf(r.entry)}" leaves the region at ${t.toFixed(2)} s`);
  }
  // a whole line as one unit wraps into rows rather than shrinking under the floor
  const p = planOf([timed('a', 1, twenty, 0.4)], { unit: 'line' }, small);
  const e = p.runs[0].entries[0];
  assert.ok(e.rows.length >= 2 || p.runs[0].entries.length >= 2, 'the line neither wraps nor splits');
  for (const x of p.runs[0].entries) assert.ok(x.size >= floor - 1e-9);
});

test('word-conveyor: Telugu and Japanese lines keep their letters whole (no row starts inside a letter), with no case changes', () => {
  const narrow = { x: 0, y: 0, width: 300, height: 200 };
  const lines = [timed('te', 1, 'మనసులోనిమాటలన్నీపాటలైపోయాయిఈరాత్రి నీ', 0.8), timed('ja', 3, '心の中の言葉はすべて歌になった今夜 Love', 0.8)];
  const p = planOf(lines, {}, narrow);
  const entries = p.runs.flatMap(r => r.entries);
  assert.equal(entries.map(e => e.rows.join('')).join(''), lines.map(l => l.text.replace(/\s+/g, '')).join(''));
  for (const e of entries) for (const r of e.rows) assert.ok(!/^\p{M}/u.test(r), `a row starts inside a letter: ${r}`);
  assert.ok(entries.some(e => e.rows.includes('Love') || e.rows.some(r => r.includes('Love'))));
});

test('word-conveyor: a line with no word times is spread over its time; the first line of the song shows nothing before 0 s', () => {
  const p = planOf([bare('a', 0, 3, 'one two three')]);
  const run = p.runs[0];
  assert.deepEqual(run.entries.map(e => e.at), [0, 1, 2]);
  assert.ok(run.from >= 0);
  assert.ok(run.lands[0] <= LATE + 1e-9);
  assert.deepEqual(rowsAt(p, -0.01), []);
});

test('word-conveyor: the last line of the song is gone by its last frame', () => {
  const manifest = { ...MANIFEST, audio: { src: '', duration: 5 } } as unknown as Manifest;
  const p = planOf([timed('a', 3.5, 'right to the end', 0.3)], {}, REGION, manifest);
  assert.deepEqual(rowsAt(p, 5 - 1 / FPS), []);
});

test('word-conveyor: overlapping lines: the later line cuts the earlier, whose words still to come join its last unit', () => {
  const p = planOf([timed('a', 1, 'the first of two lines', 0.6), timed('b', 3, 'the second comes early', 0.6)]);
  const entries = p.runs.flatMap(r => r.entries);
  assert.equal(entries.map(textOf).join(' '), 'the first of two lines the second comes early');
  // the earlier line's words are all on screen before the later line's own step
  const lastA = entries.findIndex(e => e.rows.join(' ').includes('lines'));
  assert.ok(lastA >= 0 && entries.slice(lastA + 1).every(e => e.lineId === 'b'));
});

test('word-conveyor: an empty line is left out, and the list goes on past it', () => {
  const p = planOf([timed('a', 1, 'one two', 0.5), bare('e', 2, 2, ''), timed('b', 2.3, 'three four', 0.5)]);
  assert.equal(p.runs.length, 1);
  assert.deepEqual(p.runs[0].entries.map(textOf), ['one', 'two', 'three', 'four']);
});

test('word-conveyor: with the list direction reversed the words to come wait above the focus and the list rolls down', () => {
  const p = planOf([timed('a', 2, 'one two three four five', 0.8)], { direction: 'down' });
  const t = p.runs[0].lands[2] + 0.2;
  const rows = rowsAt(p, t);
  const focus = rows.find(r => r.d === 0)!;
  for (const r of rows) if (r.d > 0) assert.ok(r.y < focus.y, `"${textOf(r.entry)}" to come is below`);
  for (const r of rows) if (r.d < 0) assert.ok(r.y > focus.y);
  // reading order holds within each row's own words; the focus is the sung word
  assert.equal(textOf(focus.entry), 'three');
});

test('word-conveyor: only the few rows near the focus are drawn (blur costs render time)', () => {
  const p = planOf([timed('a', 1, Array.from({ length: 60 }, (_, i) => `w${i}`).join(' '), 0.5)]);
  for (let t = 1; t < 31; t += 0.1) assert.ok(rowsAt(p, t).length <= DEFAULTS.context.before + DEFAULTS.context.after + 2);
});

test('word-conveyor: the line variant puts a whole line in the focus; a long line is cut into the fewest even phrases', () => {
  const p = planOf([timed('a', 1, 'the city sings alone', 0.4), timed('b', 3, 'every window holds a spark that the night cannot put out however hard it tries', 0.3)], VARIANTS[0]);
  const entries = p.runs[0].entries;
  assert.equal(textOf(entries[0]), 'the city sings alone');
  const b = entries.filter(e => e.lineId === 'b');
  assert.ok(b.length >= 1 && b.length <= 3, `${b.length} phrases`);
  assert.equal(b.map(e => e.rows.join(' ')).join(' '), 'every window holds a spark that the night cannot put out however hard it tries');
});

test('word-conveyor: every variant is a different plan from the default', () => {
  const lines = [timed('a', 1, 'we run before the thunder', 0.4), timed('b', 3.2, 'light it up', 0.4)];
  const key = (o: unknown) => {
    const p = planOf(lines, o);
    return JSON.stringify([p.geo, p.runs.map(r => [r.entries.map(e => [e.rows, e.size]), r.lands, r.rolls]), rowsAt(p, 2).map(r => [r.rot, r.blur, r.alpha])]);
  };
  const base = key({});
  for (const v of VARIANTS) assert.notEqual(key(v), base, `${JSON.stringify(v)} plans like the default`);
});

test('word-conveyor: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { size: 'big', unit: 'letter', direction: 'sideways', marker: 'star', context: { before: 'x', blur: -2, tilt: 90 }, roll: 'slow', hold: -1 };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.unit, 'word');
  assert.equal(o.direction, 'up');
  assert.equal(o.marker, 'arrow');
  assert.equal(o.context.before, DEFAULTS.context.before);
  assert.equal(o.context.blur, 0);
  assert.equal(o.context.tilt, 15);
  assert.equal(o.roll, DEFAULTS.roll);
  assert.equal(o.hold, 0);
  assert.doesNotThrow(() => planOf([timed('a', 1, 'fine', 0.5)], given));
});
