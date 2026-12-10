// line-build's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/line-build/options.ts';
import { boxesAt, checked, plan, posesAt } from '../../src/typokinetics/line-build/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip that differs from the default look (the report has the member → setting table)
const VARIANTS = [
  // the stack that builds a row at a time, bulging, in a grunge face with a glow
  { build: 'row', rows: 'stack', size: 0.12, enter: 'fade', enterSeconds: 0.5, exitSeconds: 0.3, font: 'Rubik Dirt', weight: 400, glow: 0.6, bulge: { on: true }, hero: { size: 1, colour: false, glow: 0 } },
  // small bold words, one in a thin italic face and a second colour
  { hero: { size: 1, glow: 0, font: 'Raleway', weight: 200, italic: true, tint: '#e8184d' } },
  // plain sentence-case words that blur in
  { enter: 'blur', upper: false, weight: 300, enterSeconds: 0.35, hero: { size: 1, colour: false, glow: 0 } },
  { enter: 'fade', exit: 'cut', lead: 0.2, hold: 1 },
];
conform('line-build', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
/** A line whose words are `step` s apart, each `dur` s long, from `start`; `hero` marks words by index. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.27, hero: number[] = []): LyricLine => {
  const texts = text.split(' ');
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  const html = texts.map((w, i) => (hero.includes(i) ? `<b>${w}</b>` : w)).join(' ');
  return { id, text, start, end: words[words.length - 1].end, words, ...(hero.length && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const shown = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

test('line-build: words come in one by one as sung, a little ahead, and stay once in', () => {
  const p = planOf([line('a', 5, 'we run before thunder')], { lead: 0.1 });
  assert.deepEqual(shown(p, 4.85), []);
  assert.deepEqual(shown(p, 5.0 + 0.05), ['WE']);
  assert.deepEqual(shown(p, 5.3), ['WE', 'RUN']);
  assert.deepEqual(shown(p, 6.3), ['WE', 'RUN', 'BEFORE', 'THUNDER']);
  // a word that is in stays in until the line clears
  let seen = 0;
  for (let t = 4.9; t < 8; t += 0.02) {
    const n = shown(p, t).length;
    if (n < seen) assert.ok(t > 6.3, `a word left at ${t.toFixed(2)} s before the line cleared`);
    seen = n;
  }
});

test('line-build: every word has its place from the start, and a later word never moves an earlier one', () => {
  const p = planOf([line('a', 1, 'one two three four five six seven eight')]);
  const at = (t: number) => Object.fromEntries(boxesAt(p, t).map(b => [b.text, [b.y, b.h]]));
  const early = at(1.5);
  const late = at(3.5);
  for (const k of Object.keys(early)) assert.ok(late[k], `${k} left`);
  const s = p.screens[0];
  assert.ok(s.rows.length >= 1 && s.rows.length <= 3);
  // reading order: top to bottom, left to right, in the line's own order
  const order = s.words.map(w => [w.row, w.x]);
  for (let i = 1; i < order.length; i++) assert.ok(order[i][0] > order[i - 1][0] || (order[i][0] === order[i - 1][0] && order[i][1] > order[i - 1][1]));
});

test('line-build: a hero word is bigger from the start, at its own place in the line, and a line of only heroes has none', () => {
  const p = planOf([line('a', 1, 'we run before thunder', 0.4, 0.3, [2]), line('b', 9, 'all marked', 0.4, 0.3, [0, 1])]);
  const [a, b] = p.screens;
  assert.ok(a.words[2].hero && a.words[2].size > a.words[1].size * 1.3 && a.words[2].size < a.words[1].size * 1.6);
  assert.ok(!a.words[0].hero);
  assert.ok(b.words.every(w => !w.hero) && b.words[0].size === b.words[1].size);
  const flat = planOf([line('a', 1, 'we run before thunder', 0.4, 0.3, [2])], { hero: { size: 1 } });
  assert.equal(flat.screens[0].words[2].size, flat.screens[0].words[1].size);
});

test('line-build: each entrance spans 3 to 5 frames at 15 fps and is plainly different at each frame', () => {
  for (const enter of ['pop', 'fade', 'blur']) {
    const p = planOf([line('a', 5, 'one two three four')], { enter, lead: 0 });
    const w = p.screens[0].words[1];
    const poses = [0.02, 0.1, 0.2, 0.3, 0.45].map(d => p.screens[0] && posesAt(p, w.from + d).find(x => x.word === w)!);
    const look = poses.map(x => `${x.opacity.toFixed(2)}/${x.scale.toFixed(2)}/${x.blur.toFixed(1)}`);
    assert.ok(new Set(look.slice(0, 4)).size >= 4, `${enter}: ${look.join(' ')}`);
  }
  // a pop swells past its size and settles
  const p = planOf([line('a', 5, 'one two three four')], { lead: 0 });
  const w = p.screens[0].words[0];
  const scales = Array.from({ length: 30 }, (_, i) => posesAt(p, w.from + 0.01 + i * 0.01).find(x => x.word === w)!.scale);
  assert.ok(Math.max(...scales) > 1.05 && Math.abs(scales.at(-1)! - 1) < 0.02);
});

test('line-build: a back-to-back verse: whole at least 0.25 s, one pass at the handover, nothing of the old line beside the new', () => {
  for (const step of [0.55 / 4, 0.9 / 4, 1.2 / 4]) {
    for (const count of [2, 3, 5]) {
      const texts = ['light the fire up', 'we run before the thunder calls', 'and the night is ours alone', 'hold on to me now', 'sing it out loud'];
      const lines: LyricLine[] = [];
      let start = 2;
      texts.forEach((t, i) => {
        const text = t.split(' ').slice(0, count).join(' ');
        const l = line(`l${i}`, start, text, step * 2, step * 2 - 0.03);
        lines.push(l);
        start = l.end + 0.03;
      });
      const p = planOf(lines);
      p.screens.forEach((s, i) => {
        const last = Math.max(...s.words.map(w => w.from));
        assert.ok(s.clearFrom - last >= 0.25 - 1e-9, `line ${i} (${count} words, ${step}): whole for ${(s.clearFrom - last).toFixed(3)} s`);
        const nextSung = lines[i + 1]?.words[0].start;
        if (nextSung !== undefined) {
          assert.ok(s.to <= nextSung + 0.2 + 1e-9, `line ${i} stays ${(s.to - nextSung).toFixed(3)} s into the next`);
          assert.ok(p.screens[i + 1].from >= s.to - 1e-9, 'the next line comes before the old one has gone');
          assert.ok(p.screens[i + 1].words[0].from - nextSung <= 0.2 + 1e-9, 'the next line comes more than 0.2 s late');
        }
        const sung = lines[i].words;
        s.words.forEach((w, k) => assert.ok(w.from >= sung[k].start - 0.2 - 1e-9, 'a word comes more than 0.2 s early'));
      });
      // never two lines at once after a handover pass
      for (let t = 0; t < 30; t += 0.01) {
        const live = p.screens.filter(s => posesAt({ ...p, screens: [s] }, t).length);
        assert.ok(live.length <= 1, `${live.length} lines at ${t.toFixed(2)} s`);
      }
    }
  }
});

test('line-build: a line with nothing after it holds for its reading time, then clears', () => {
  const p = planOf([line('a', 4, 'light it up')], { exitSeconds: 0.1 });
  const last = Math.max(...p.screens[0].words.map(w => w.from));
  assert.ok(p.screens[0].clearFrom >= last + 0.9 - 1e-9, 'under a second whole');
  assert.deepEqual(shown(p, p.screens[0].clearFrom - 0.01), ['LIGHT', 'IT', 'UP']);
  assert.deepEqual(shown(p, p.screens[0].to + 0.01), []);
  // hold lengthens the stay
  const longer = planOf([line('a', 4, 'light it up')], { hold: 2 });
  assert.ok(longer.screens[0].clearFrom >= p.screens[0].clearFrom + 1.99);
});

test('line-build: a row at a time (build row) brings a row in together', () => {
  const p = planOf([line('a', 3, 'one two three four five six seven eight nine ten', 0.5, 0.4)], { build: 'row' }, { x: 0, y: 0, width: 300, height: 400 });
  const s = p.screens[0];
  assert.ok(s.rows.length >= 2);
  for (const r of s.rows) assert.equal(new Set(r.words.map(k => s.words[k].from)).size, 1);
  assert.ok(s.rows[1].words.length && s.words[s.rows[1].words[0]].from > s.words[s.rows[0].words[0]].from);
});

test('line-build: a line keeps to the size floor (0.05 of the shorter side) and three rows when it can', () => {
  const p = planOf([line('a', 3, 'one two three four five six')]);
  assert.ok(p.screens[0].size >= 0.05 * 960);
  assert.ok(p.screens[0].rows.length <= 3);
});

test('line-build: a wrong option falls back to the default look', () => {
  const base = JSON.stringify(boxesAt(planOf([line('a', 3, 'one two three')]), 3.5));
  for (const given of [{ enter: 'spin' }, { build: 7 }, { hero: 'big' }, { size: 'x' }, { bulge: { on: 'yes' } }, { exit: null }]) {
    assert.equal(JSON.stringify(boxesAt(planOf([line('a', 3, 'one two three')], given), 3.5)), base, JSON.stringify(given));
  }
  assert.equal(checked({ lead: 9 }).lead, 0.2);
});

test('line-build: the bulge swells rows a little, out of step, and stays inside', () => {
  const lines = [line('a', 3, 'we run before the thunder calls and the night is ours', 0.2, 0.18)];
  const p = planOf(lines, { bulge: { on: true, amount: 0.08 } });
  const widths = [4.5, 4.9, 5.3, 5.7].map(t => boxesAt(p, t)[0].w);
  assert.ok(Math.max(...widths) - Math.min(...widths) > 1);
  const flat = planOf(lines);
  assert.equal(new Set([4.5, 4.9, 5.3, 5.7].map(t => boxesAt(flat, t)[0].w)).size, 1);
});

test('line-build: each variant plans a different look from the default', () => {
  const lines = [line('a', 3, 'we run before the thunder calls', 0.4, 0.3, [2]), line('b', 6, 'light it up', 0.4, 0.3)];
  const base = JSON.stringify(planOf(lines).screens);
  for (const v of VARIANTS) assert.notEqual(JSON.stringify(planOf(lines, v).screens), base, JSON.stringify(v).slice(0, 60));
});

test('line-build: the stack setting breaks a 6-word line into 2 or 3 rows of about equal width, in order, arriving one after another', () => {
  const l = line('a', 3, 'first day i met him again', 0.5, 0.4);
  for (const region of [{ x: 0, y: 0, width: 1920, height: 1080 }, REGION]) {
    const p = planOf([l], { build: 'row', rows: 'stack', size: 0.12 }, region);
    const s = p.screens[0];
    assert.ok(s.rows.length >= 2 && s.rows.length <= 3, `${s.rows.length} rows`);
    assert.deepEqual(s.rows.flatMap(r => r.words), [0, 1, 2, 3, 4, 5]);
    assert.ok(s.rows.every(r => r.words.length >= 2), 'a row of one word');
    const widths = s.rows.map(r => r.words.reduce((n, k) => n + s.words[k].w, 0));
    assert.ok(Math.max(...widths) / Math.min(...widths) < 1.6, widths.join(' '));
    for (const w of s.words) assert.ok(w.x >= region.x && w.x + w.w <= region.x + region.width);
    const arrivals = s.rows.map(r => s.words[r.words[0]].from);
    assert.ok(arrivals.every((a, i) => i === 0 || a > arrivals[i - 1]));
  }
  assert.equal(planOf([line('a', 3, 'alone')], { rows: 'stack' }).screens[0].rows.length, 1);
});

test('line-build: hero and bulge options merge one level deep', () => {
  const o = optionsOf({ hero: { glow: 0.2 }, bulge: { on: true } });
  assert.deepEqual(o.hero, { ...DEFAULTS.hero, glow: 0.2 });
  assert.deepEqual(o.bulge, { ...DEFAULTS.bulge, on: true });
});

/** The longest time, s, that every word of a screen is drawn at 0.9 strength or more. */
const wholeFor = (p: ReturnType<typeof planOf>, index: number): number => {
  const s = p.screens[index];
  let run = 0;
  let best = 0;
  for (let t = s.from; t < s.to; t += 0.005) {
    const poses = posesAt({ ...p, screens: [s] }, t);
    if (poses.length === s.words.length && poses.every(x => x.opacity >= 0.9)) best = Math.max(best, (run += 0.005));
    else run = 0;
  }
  return best;
};

test('line-build: on a fast verse every line is whole (all words at 0.9 or more) for 0.25 s, at the default and at every variant', () => {
  const texts = ['a lure for the hollows', 'i said lets compete now', 'a hundred of them coming', 'and a menos in the sky', 'kurosaki swinging his sword'];
  for (const options of [{}, ...VARIANTS, { build: 'row', rows: 'stack', enter: 'blur', enterSeconds: 1, exitSeconds: 1 }]) {
    const lines: LyricLine[] = [];
    let start = 2;
    texts.forEach((t, i) => {
      const l = line(`l${i}`, start, t, 0.17, 0.15);
      lines.push(l);
      start = l.end + 0.03;
    });
    const p = planOf(lines, options);
    p.screens.forEach((_, i) => assert.ok(wholeFor(p, i) >= 0.25 - 0.011, `${JSON.stringify(options).slice(0, 50)}: line ${i} is whole for ${wholeFor(p, i).toFixed(3)} s`));
  }
});

test('line-build: on a slow song a variant keeps its full fades, and the times are only upper bounds on a short line', () => {
  const lines = [line('a', 2, 'first day i met him again', 0.5, 0.45), line('b', 10, 'one more time for me', 0.5, 0.45)];
  const slow = planOf(lines, VARIANTS[0]);
  for (const s of slow.screens) {
    assert.equal(s.enterSeconds, 0.5);
    assert.ok(Math.abs(s.to - s.clearFrom - 0.3) < 1e-9);
  }
  const quick = planOf([line('a', 2, 'first day i met him', 0.17, 0.15), line('b', 3.2, 'a lure for the hollows', 0.17, 0.15)], VARIANTS[0]);
  assert.ok(quick.screens[0].enterSeconds < 0.5 || quick.screens[0].to - quick.screens[0].clearFrom < 0.3);
});
