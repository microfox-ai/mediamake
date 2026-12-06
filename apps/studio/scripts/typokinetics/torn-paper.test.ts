// torn-paper's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/torn-paper/options.ts';
import { boxesAt, checked, liveAt, papersAt, plan, type StylePlan } from '../../src/typokinetics/torn-paper/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip (or a part of one) that differs from the default look; the report has the member → setting table
const VARIANTS = [
  // d920ab4a53c8: dark condensed type on a light picture, scraps that come to rest over the words and rip away
  { strip: { pass: 'tear', paper: '#1b1b1b', second: '#77726a' }, ink: '#141414', font: 'League Gothic', size: 0.15, hero: { colour: '#141414', ring: false }, repeat: 'off', ghost: false, jump: 'off' },
  // 3fbf161a7c2e's red strips and its stacks of repeated rows
  { strip: { second: '#d42a2a', direction: 'down' }, repeat: 'always' },
];
conform('torn-paper', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// ---- the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (duration = 90, beats: number[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line whose words are `step` s apart, each `dur` s long, from `start`; `hero` marks words by index. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.27, hero: number[] = []): LyricLine => {
  const texts = text.split(' ');
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  const html = texts.map((w, i) => (hero.includes(i) ? `<b>${w}</b>` : w)).join(' ');
  return { id, text, start, end: words[words.length - 1].end, words, ...(hero.length && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, beats: number[] = []) =>
  plan({ lines, region, options: optionsOf(options), manifest: manifestOf(90, beats), fps: 30, measure: STAND_IN_MEASURE });

/** A verse like the demo's: lines 0.55 to 1.2 s apart, back to back. */
const VERSE = ['we run before the thunder calls', 'light it up', 'every window holds a spark', 'and the night is ours', 'hold on', 'never let the fire go out'];
const verse = (gaps = [0.55, 1.2, 0.8, 0.6, 1.0, 0.7], step = 0.13): LyricLine[] => {
  const out: LyricLine[] = [];
  let start = 14;
  VERSE.forEach((t, i) => {
    const l = line(`v${i}`, start, t, step, step * 0.9, i === 0 ? [4] : i === 2 ? [1] : []);
    out.push(l);
    start = l.end + gaps[i % gaps.length];
  });
  return out;
};
/** A back-to-back run: words 0.12 s apart, each next line 0.03 s after the last word. */
const backToBack = (): LyricLine[] => {
  const texts = ['a lure for the hollows tonight', 'i said lets compete now', 'a hundred of them coming down', 'and a menos in the sky', 'swinging his sword'];
  const out: LyricLine[] = [];
  let start = 2;
  texts.forEach((t, i) => {
    const l = line(`b${i}`, start, t, 0.12, 0.11);
    out.push(l);
    start = l.end + 0.03;
  });
  return out;
};
/** A chant: two-word lines 0.5 s apart. */
const chant = (): LyricLine[] => Array.from({ length: 10 }, (_, i) => line(`c${i}`, 3 + i * 0.5, ['hey ho', 'lets go', 'up now', 'right here'][i % 4], 0.22, 0.2));

/** The boxes of one unit at t (by its words' text and place), and whether all its words show whole. */
const wholeAt = (p: StylePlan, unitIndex: number, t: number): boolean => {
  const u = p.units[unitIndex];
  const only: StylePlan = { ...p, units: [u] };
  const boxes = boxesAt(only, t);
  if (boxes.length !== u.words.length) return false;
  return u.words.every((w, k) => {
    const b = boxes[k];
    return Math.abs(b.y - w.y) < 0.5 && Math.abs(b.h - w.size) < 0.5 && Math.abs(b.w - w.w) < 0.5;
  });
};
/** The longest run of time, s, that a unit is drawn whole. */
const wholeFor = (p: StylePlan, i: number): number => {
  const u = p.units[i];
  let run = 0;
  let best = 0;
  for (let t = u.from; t < u.to; t += 0.004) {
    if (wholeAt(p, i, t)) best = Math.max(best, (run += 0.004));
    else run = 0;
  }
  return best;
};

for (const [name, options] of [['the default', {}], ...VARIANTS.map((v, i) => [`variant ${i + 1}`, v] as const)] as const) {
  test(`torn-paper (${name}): on a verse, back to back at 0.12 s a word and on a chant, every phrase is whole for 0.25 s, within 0.2 s of the singing`, () => {
    for (const [song, lines] of [
      ['verse', verse()],
      ['back to back', backToBack()],
      ['chant', chant()],
    ] as const) {
      for (const region of [REGION, SMALL]) {
        const p = planOf(lines, options, region);
        p.units.forEach((u, i) => {
          const w = wholeFor(p, i);
          assert.ok(w >= 0.25 - 0.009, `${song} ${region.width}: phrase ${u.id} is whole for ${w.toFixed(3)} s`);
          const arrive = p.passes[u.arrive];
          assert.ok(arrive.t0 >= u.first - 0.2 - 1e-6, `${song}: the strip for ${u.id} starts ${(u.first - arrive.t0).toFixed(3)} s before it is sung`);
          const next = p.units[i + 1];
          if (next && u.leave === next.arrive) assert.ok(u.to <= next.first + 0.2 + 0.01, `${song}: ${u.id} is covered ${(u.to - next.first).toFixed(3)} s into the next phrase's time`);
          // a pass shortens on a fast song, never under 3 frames
          assert.ok(arrive.dur >= 3 / 30 - 1e-6);
        });
      }
    }
  });

  test(`torn-paper (${name}): between passes only one phrase stands and no paper is left; during a pass the old phrase is ahead of the strip and the new one behind`, () => {
    const p = planOf(verse(), options);
    let both = 0;
    for (let t = 13; t < 26; t += 1 / 30) {
      const papers = papersAt(p, t);
      const live = liveAt(p, t).filter(l => boxesAt({ ...p, units: [l.unit] }, t).length);
      if (!papers.length) assert.ok(live.length <= 1, `${live.length} phrases at ${t.toFixed(2)} s with no strip passing`);
      if (live.length === 2) {
        both++;
        assert.equal(papers.length, 1, `two phrases at ${t.toFixed(2)} s but no strip between them`);
      }
      assert.ok(live.length <= 2);
    }
    if (name !== 'variant 1') assert.ok(both >= 2, `the old and new phrase show together on only ${both} frames`);
  });
}

test('torn-paper: at the default the strip is plainly visible on several of 12 frames in a row at 15 fps on the verse', () => {
  const p = planOf(verse());
  let best = 0;
  for (let t0 = 13.5; t0 < 24; t0 += 1 / 15) {
    let n = 0;
    for (let k = 0; k < 12; k++) if (papersAt(p, t0 + k / 15).length) n++;
    best = Math.max(best, n);
  }
  assert.ok(best >= 4, `the strip shows on ${best} of 12 frames at best`);
});

test('torn-paper: a phrase with nothing after it is read, then a strip takes it off; the first after a gap comes in on one', () => {
  const p = planOf([line('a', 4, 'light it up'), line('b', 20, 'after the gap')]);
  const [a, b] = p.units;
  assert.ok(a.leave >= 0 && p.passes[a.leave].neu === null, 'a leaves on a strip of its own');
  assert.ok(a.leaving - a.whole >= 0.9 - 1e-6, `a stays whole ${(a.leaving - a.whole).toFixed(2)} s`);
  assert.equal(p.passes[b.arrive].old, null);
  assert.deepEqual(boxesAt(p, 12), []);
  assert.deepEqual(papersAt(p, 12), []);
  // hold lengthens the stay
  const longer = planOf([line('a', 4, 'light it up')], { hold: 2 });
  assert.ok(longer.units[0].leaving >= a.leaving + 1.99);
});

test('torn-paper: a phrase in 1 to 3 rows in its own order, centred, the hero row bigger, the hero at its place', () => {
  const p = planOf([line('a', 2, 'we run before the thunder calls', 0.3, 0.27, [4])]);
  const u = p.units[0];
  assert.ok(u.rows.length >= 1 && u.rows.length <= 3, `${u.rows.length} rows`);
  assert.deepEqual(u.rows.flatMap(r => r.words), [0, 1, 2, 3, 4, 5]);
  const heroRow = u.words[4].row;
  for (const [ri, r] of u.rows.entries()) if (ri !== heroRow) assert.ok(u.rows[heroRow].size > r.size * 1.2, 'the hero row is not bigger');
  for (let i = 1; i < u.words.length; i++) {
    const [a, b] = [u.words[i - 1], u.words[i]];
    assert.ok(b.row > a.row || (b.row === a.row && b.x > a.x), 'out of reading order');
  }
  assert.ok(u.words[4].hero && !u.words[3].hero);
  for (const r of u.rows) assert.ok(Math.abs(r.x + r.w / 2 - (REGION.x + REGION.width / 2)) < 1, 'a row is not centred');
});

test('torn-paper: the ring goes round the first marked word, never across a letter, and draws on after the strip', () => {
  for (const region of [REGION, SMALL, { x: 0, y: 0, width: 1920, height: 1080 }]) {
    for (const [text, hero] of [
      ['we run before the thunder calls', [4]],
      ['light it up', [0, 2]],
      ['every window holds a spark tonight', [1]],
    ] as const) {
      const p = planOf([line('a', 2, text, 0.3, 0.27, [...hero])], {}, region);
      const u = p.units[0];
      assert.ok(u.ring, 'no ring');
      const h = u.words[hero[0]];
      // every point of the ring is outside every word's box (shrunk a little: the measure is a stand-in)
      for (const w of u.words)
        for (const [x, y] of u.ring!.pts) {
          const inside = x > w.x + 0.5 && x < w.x + w.w - 0.5 && y > w.y + 0.12 * w.size && y < w.y + 0.9 * w.size;
          assert.ok(!inside, `the ring crosses "${w.text}" at ${x.toFixed(0)}, ${y.toFixed(0)} (${region.width})`);
        }
      // it goes round the hero: the hero's centre is inside the ring's span
      const xs = u.ring!.pts.map(q => q[0]);
      const ys = u.ring!.pts.map(q => q[1]);
      assert.ok(Math.min(...xs) < h.x && Math.max(...xs) > h.x + h.w && Math.min(...ys) < h.y + 0.15 * h.size && Math.max(...ys) > h.y + 0.85 * h.size);
      const live = (t: number) => liveAt(p, t)[0];
      assert.equal(live(u.whole - 0.01)?.ring ?? 0, 0);
      assert.ok(live(u.whole + 0.15).ring > 0.3 && live(u.whole + 0.15).ring < 1);
    }
  }
  assert.equal(planOf([line('a', 2, 'light it up', 0.3, 0.27, [0])], { hero: { ring: false } }).units[0].ring, null);
});

test('torn-paper: a line whose words are all marked has no hero; the hero colour changes at most 3 times a second', () => {
  assert.ok(planOf([line('a', 2, 'all marked', 0.3, 0.27, [0, 1])]).units[0].words.every(w => !w.hero));
  const fast = Array.from({ length: 12 }, (_, i) => line(`f${i}`, 2 + i * 0.3, 'hey ho', 0.12, 0.1, [1]));
  const p = planOf(fast);
  const coloured = p.units.filter(u => u.words.some(w => w.hero)).map(u => u.whole);
  for (let i = 1; i < coloured.length; i++) assert.ok(coloured[i] - coloured[i - 1] >= 1 / 3 - 1e-9);
  assert.ok(coloured.length >= 3 && coloured.length < fast.length, `${coloured.length} of ${fast.length} coloured`);
  // the size and the ring stay on every one
  for (const u of p.units) assert.ok(u.ring && u.rows.length >= 1);
});

test('torn-paper: later rows land as they are sung, on a beat when one is within 0.08 s', () => {
  const l = line('a', 2, 'every window holds a spark tonight', 0.45, 0.4);
  const p = planOf([l], {}, REGION, [3.83, 7]);
  const u = p.units[0];
  assert.ok(u.rows.length >= 2);
  const landed = u.rows.filter(r => r.land > -Infinity);
  assert.ok(landed.length >= 1, 'no row lands on its own');
  for (const r of landed) {
    const sungAt = l.words[r.words[0]].start;
    assert.ok(Math.abs(r.land - sungAt) <= 0.08 + 1e-9, `a row lands ${(r.land - sungAt).toFixed(3)} s off its word`);
  }
  // a row is not drawn before it lands, and is drawn after
  const r = landed[0];
  const text = u.words[r.words[0]].text;
  assert.ok(!boxesAt(p, r.land - 0.02).some(b => b.text === text));
  assert.ok(boxesAt(p, r.land + 0.15).some(b => b.text === text));
  // with jump off the whole phrase comes with its strip
  assert.ok(planOf([l], { jump: 'off' }).units[0].rows.every(x => x.land === -Infinity));
});

test('torn-paper: a long line is cut into phrases when the song gives each time, and no word is under the size floor', () => {
  const long = line('l', 2, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen', 0.4, 0.35);
  const p = planOf([long]);
  assert.ok(p.units.length >= 2, `${p.units.length} phrases`);
  assert.deepEqual(p.units.flatMap(u => u.words.map(w => w.text)), long.text.toUpperCase().split(' '));
  for (const region of [REGION, SMALL])
    for (const u of planOf([line('t', 1, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty', 0.4, 0.35)], {}, region).units)
      for (const w of u.words) assert.ok(w.size >= 0.045 * Math.min(region.width, region.height) - 1e-6, `"${w.text}" is ${w.size.toFixed(1)} px`);
});

test('torn-paper: repeat rows and the ghost are decoration with no box; sparing repeats only short phrases', () => {
  const p = planOf([line('a', 2, 'hold on', 0.3, 0.27), line('b', 6, 'every window holds a spark', 0.3, 0.27)]);
  assert.ok(p.units[0].echoes.length > 0);
  assert.equal(p.units[1].echoes.length, 0);
  const texts = boxesAt(p, 2.5).map(b => b.text);
  assert.deepEqual(texts, ['HOLD', 'ON']);
  assert.equal(planOf([line('a', 2, 'hold on')], { repeat: 'off' }).units[0].echoes.length, 0);
});

test('torn-paper: each variant plans a different look, and a wrong option falls back to the default', () => {
  const lines = verse();
  const base = JSON.stringify(planOf(lines).passes.map(x => [x.t0, x.colour, x.spec.kind, x.spec.dir]).concat(planOf(lines).units.map(u => [u.echoes.length, u.words[0].size])));
  for (const v of VARIANTS) {
    const q = planOf(lines, v);
    assert.notEqual(JSON.stringify(q.passes.map(x => [x.t0, x.colour, x.spec.kind, x.spec.dir]).concat(q.units.map(u => [u.echoes.length, u.words[0].size]))), base);
  }
  const ref = JSON.stringify(boxesAt(planOf([line('a', 3, 'one two three')]), 3.9));
  for (const given of [{ strip: { pass: 'fold' } }, { repeat: 7 }, { hero: 'big' }, { size: 'x' }, { jump: null }, { strip: { seconds: 'slow' } }])
    assert.equal(JSON.stringify(boxesAt(planOf([line('a', 3, 'one two three')], given), 3.9)), ref, JSON.stringify(given));
  assert.equal(checked({ strip: { seconds: 9 } }).strip.seconds, 1.5);
});

test('torn-paper: strip and hero options merge one level deep', () => {
  const o = optionsOf({ strip: { second: '#d42a2a' }, hero: { ring: false } });
  assert.deepEqual(o.strip, { ...DEFAULTS.strip, second: '#d42a2a' });
  assert.deepEqual(o.hero, { ...DEFAULTS.hero, ring: false });
});

test('torn-paper: a tear rests over the new phrase and rips apart to show it', () => {
  const p = planOf([line('a', 3, 'light it up', 0.3, 0.27), line('b', 5, 'hold on to me', 0.3, 0.27)], VARIANTS[0]);
  const pass = p.passes[p.units[1].arrive];
  assert.equal(pass.spec.kind, 'tear');
  assert.equal(pass.old, 0);
  // at rest over the phrases: neither shows
  const mid = pass.t0 + pass.dur * 0.45;
  assert.deepEqual(boxesAt(p, mid), []);
  assert.ok(papersAt(p, mid).length === 1);
  // the rip shows the new phrase from the middle out
  const later = pass.t0 + pass.dur * 0.8;
  assert.ok(boxesAt(p, later).length > 0 && boxesAt(p, later).every(b => ['HOLD', 'ON', 'TO', 'ME'].includes(b.text)));
});
