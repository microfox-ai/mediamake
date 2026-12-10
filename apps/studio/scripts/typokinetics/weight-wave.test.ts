// weight-wave's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import {
  DEFAULTS,
  optionsOf,
} from '../../src/typokinetics/weight-wave/options.ts';
import {
  boxesAt,
  dwellOf,
  lettersAt,
  plan,
  trusted,
} from '../../src/typokinetics/weight-wave/plan.ts';
import { conform, held, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// one a row of the member → setting table in the report
export const VARIANTS = [
  { wave: { mode: 'sung' } }, // the catalogue's 'a pulse while it is sung': the crest sits on the sung word (karaoke-like)
  { wave: { mode: 'swell', onBeat: true }, stripes: { on: true } }, // d61e4881fbc6: the whole stack swells on the beat, striped
  { unit: 'word', wave: { slant: 12 } }, // 0d27e0dd0404: a word at a time, leaning as it thickens
  { unit: 'word', wave: { mode: 'swell', axis: 'both', period: 5 } }, // 15e59ede42f9, 2b2849a4fb33, f877d3185bf8: slow thin-wide to heavy glide
  { wave: { mode: 'travel', axis: 'width' } }, // 3181e533b878: widths ripple along the row
  { unit: 'word', enter: 'swell' }, // the next word swells in
];

conform(
  'weight-wave',
  { plan, boxesAt, optionsOf, DEFAULTS },
  { variants: VARIANTS },
);

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifest = (beats: number[] = []) =>
  ({
    lyrics: [],
    beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) },
    sections: [],
    audio: { src: '', duration: 40 },
  }) as unknown as Manifest;
const timed = (
  id: string,
  start: number,
  end: number,
  text: string,
  html?: string,
): LyricLine => {
  const texts = text.split(' ');
  const step = (end - start) / texts.length;
  return {
    id,
    start,
    end,
    text,
    words: texts.map((w, i) => ({
      text: w,
      start: start + i * step,
      end: start + (i + 0.9) * step,
    })),
    ...(html && { metadata: { htmlText: html } }),
  } as LyricLine;
};
// a measure that knows two weights: thin letters are 0.8 of their bold width
const THIN: typeof STAND_IN_MEASURE = (text, size) =>
  STAND_IN_MEASURE(text, size) * 0.8;
const planOf = (lines: LyricLine[], options: unknown = {}, m = manifest()) =>
  plan({
    lines,
    region: REGION,
    options: optionsOf(options),
    manifest: m,
    fps: 30,
    measure: STAND_IN_MEASURE,
    measureThin: THIN,
  });

const LINE = timed('a', 2, 5, 'we run before the thunder');

test('weight-wave: a row breathes about its middle as the crest passes, never wider than its room, letters never overlapping', () => {
  const p = planOf([LINE], { wave: { mode: 'sung' } });
  const row = p.screens[0].rows[0];
  for (const t of [2.1, 2.5, 2.9, 3.6, 4.4, 5.2]) {
    const ls = lettersAt(p, t).filter(l => l.top === row.y);
    const a = ls[0].left;
    const b = ls.at(-1)!.left + ls.at(-1)!.drawn;
    assert.ok(
      Math.abs((a + b) / 2 - row.mid) < 1e-6,
      `the row is off its middle at ${t} s`,
    );
    assert.ok(
      b - a <= row.room + 1e-6,
      `the row is wider than its room at ${t} s`,
    );
    for (let i = 1; i < ls.length; i++)
      assert.ok(
        ls[i].left >= ls[i - 1].left + ls[i - 1].drawn - 1e-6,
        `letters ${i - 1} and ${i} overlap at ${t} s`,
      );
  }
});

test('weight-wave: with a slot for each letter (a swell), every letter keeps its place', () => {
  const p = planOf([LINE], { wave: { mode: 'swell' } });
  const centres = (t: number) => lettersAt(p, t).map(l => l.left + l.drawn / 2);
  const at = centres(2.5);
  for (const t of [2.9, 3.6, 4.4])
    centres(t).forEach((c, i) =>
      assert.ok(Math.abs(c - at[i]) < 1e-6, `letter ${i} moved at ${t} s`),
    );
});

test('weight-wave: the bold crest is on the word being sung', () => {
  const p = planOf([LINE], { wave: { mode: 'sung' } });
  const word = LINE.words![3]; // "the"
  const letters = lettersAt(p, (word.start + word.end) / 2);
  const the = letters
    .slice(11, 14)
    .map(l => l.ch)
    .join('');
  assert.equal(the, 'THE');
  const heaviest = letters.reduce((a, b) => (b.weight > a.weight ? b : a));
  assert.ok(
    'THE'.includes(heaviest.ch) &&
      letters.indexOf(heaviest) >= 11 &&
      letters.indexOf(heaviest) < 14,
    `the heaviest letter is ${heaviest.ch}`,
  );
  assert.equal(Math.round(heaviest.weight), 900);
  assert.ok(
    Math.min(...letters.map(l => l.weight)) >= 300,
    'never thinner than the thin end',
  );
  // letters the crest has not reached are thin
  assert.ok(
    lettersAt(p, 2.01)
      .slice(5)
      .every(l => l.weight === 300),
  );
});

test('weight-wave: in a swell, thin letters sit in the middle of their bold slot, narrower', () => {
  const p = planOf([LINE], { wave: { mode: 'swell' } });
  const l = lettersAt(p, 4.2).at(-1)!;
  const slot = p.screens[0].letters.at(-1)!;
  assert.ok(l.drawn < slot.w);
  assert.ok(Math.abs(l.left + l.drawn / 2 - (slot.x + slot.w / 2)) < 1e-6);
});

test('weight-wave: a line stays whole for its dwell after it is sung, relaxes to thin, and hold lengthens it', () => {
  const p = planOf([LINE]);
  const s = p.screens[0];
  assert.ok(!s.cut);
  assert.ok(Math.abs(s.to - (5 + dwellOf(5, 0) + 0.2)) < 1e-9);
  const late = lettersAt(p, s.to - s.fadeOut - 0.01);
  assert.equal(late.length, 'werunbeforethethunder'.length);
  assert.ok(
    late.every(l => l.weight < 320),
    'it has relaxed to thin before it goes',
  );
  const held = planOf([LINE], { hold: 1.5 }).screens[0];
  assert.ok(Math.abs(held.to - s.to - 1.5) < 1e-9);
});

test('weight-wave: the next line cuts in; a hero word stays half bold', () => {
  const p = planOf([
    timed('a', 1, 3, 'light it up', 'light it <b>up</b>'),
    timed('b', 3.2, 5, 'and run'),
  ]);
  assert.ok(p.screens[0].cut && p.screens[0].to === 3.2);
  const up = lettersAt(p, 1.1).filter(l => l.hero);
  assert.equal(up.map(l => l.ch).join(''), 'UP');
  assert.ok(up.every(l => l.weight >= 300 + 0.35 * 600 - 1e-9));
  assert.deepEqual(
    new Set(boxesAt(p, 3.3).map(b => b.text)),
    new Set('ANDRUN'),
  );
});

test('weight-wave: one word at a time, each held until the next comes', () => {
  const p = planOf([LINE], { unit: 'word' });
  for (const [i, w] of LINE.words!.entries()) {
    const t = i < 4 ? (w.end + LINE.words![i + 1].start) / 2 : w.end + 0.5;
    assert.equal(
      boxesAt(p, t)
        .map(b => b.text)
        .join(''),
      w.text.toUpperCase(),
      `at ${t} s`,
    );
  }
});

test('weight-wave: a swell on the beat swells the whole line and grows it', () => {
  const p = planOf(
    [LINE],
    { wave: { mode: 'swell', onBeat: true, beats: 1 } },
    manifest([2.4, 3.4, 4.4]),
  );
  assert.deepEqual(p.screens[0].launches, [2, 2.4, 3.4, 4.4]);
  const peak = lettersAt(p, 2.4 + 0.4);
  assert.ok(peak.every(l => l.weight === 900) && peak[0].scale === 1);
  const rest = lettersAt(p, 3.3);
  assert.ok(
    rest.every(l => l.weight === 300) && Math.abs(rest[0].scale - 0.8) < 1e-9,
  );
});

test('weight-wave: axis width keeps each row as wide while the widths ripple', () => {
  const p = planOf([LINE], { wave: { mode: 'travel', axis: 'width' } });
  const row = (t: number) => {
    const ls = lettersAt(p, t).filter(l => l.top === lettersAt(p, t)[0].top);
    return [ls[0].left, ls.at(-1)!.left + ls.at(-1)!.w, ls.map(l => l.scaleX)];
  };
  const [a0, a1, sa] = row(2.3) as [number, number, number[]];
  const [b0, b1, sb] = row(2.8) as [number, number, number[]];
  assert.ok(Math.abs(a0 - b0) < 1e-6 && Math.abs(a1 - b1) < 1e-6);
  assert.notDeepEqual(sa, sb);
  assert.ok(Math.max(...sb) > 1.2);
});

test('weight-wave: every variant draws differently from the default', () => {
  const pose = (o: unknown) =>
    JSON.stringify(
      [2.3, 2.8, 3.5, 4.2].map(t =>
        lettersAt(planOf([LINE], o), t).map(l => [
          l.ch,
          l.x.toFixed(2),
          l.w.toFixed(2),
          l.weight.toFixed(1),
          l.scaleX.toFixed(3),
          l.skew.toFixed(2),
          l.scale.toFixed(3),
          l.opacity.toFixed(3),
        ]),
      ),
    );
  const seen = new Set([pose({})]);
  for (const v of VARIANTS) {
    const p = pose(v);
    assert.ok(!seen.has(p), `${JSON.stringify(v)} draws like another`);
    seen.add(p);
  }
});

test('weight-wave: a wrong value falls back to the default look', () => {
  const o = trusted({
    weight: { thin: 950, bold: 200 },
    wave: { mode: 'zigzag', width: -1 },
    unit: 'stanza',
    size: 'big',
  });
  assert.deepEqual(o.weight, DEFAULTS.weight);
  assert.equal(o.wave.mode, DEFAULTS.wave.mode);
  assert.equal(o.wave.width, DEFAULTS.wave.width);
  assert.equal(o.unit, 'line');
  assert.equal(o.size, DEFAULTS.size);
});

test('weight-wave: a short line fills the width of the region', () => {
  const p = planOf([timed('w', 1, 2, 'wonderland')]);
  const bs = boxesAt(p, 1.5);
  const w = bs.at(-1)!.x + bs.at(-1)!.w - bs[0].x;
  assert.ok(w > 0.8 * REGION.width, `the word is ${w.toFixed(0)} px wide`);
});

test('weight-wave: by default the crest keeps travelling through the letters for as long as the line shows', () => {
  const p = planOf([LINE]);
  const s = p.screens[0];
  // the heaviest letter, every 1/15 s: never stuck, and the crest is heavy on most of the frames
  let heavy = 0;
  let last = -1;
  let moves = 0;
  let frames = 0;
  for (let t = s.from + 0.02; t < s.to - 0.6; t += 1 / 15) {
    const ls = lettersAt(p, t);
    const top = ls.reduce((a, b, i) => (b.weight > ls[a].weight ? i : a), 0);
    if (ls[top].weight > 800) heavy++;
    if (top !== last) moves++;
    last = top;
    frames++;
  }
  assert.ok(
    heavy > 0.6 * frames,
    `the crest is bold on ${heavy} of ${frames} frames`,
  );
  assert.ok(
    moves > 0.5 * frames,
    `the crest moves on ${moves} of ${frames} frames`,
  );
});

test('weight-wave: by default every letter keeps its place while the crest passes', () => {
  const p = planOf([LINE]);
  const centres = (t: number) => lettersAt(p, t).map(l => l.left + l.drawn / 2);
  const at = centres(2.1);
  for (const t of [2.5, 2.9, 3.6, 4.4, 5.2])
    centres(t).forEach((c, i) =>
      assert.ok(Math.abs(c - at[i]) < 1e-6, `letter ${i} moved at ${t} s`),
    );
});

test('weight-wave: by default the word being sung sits a little heavier', () => {
  const p = planOf([LINE]);
  const word = LINE.words![4]; // "thunder"
  const ls = lettersAt(p, (word.start + word.end) / 2);
  const thunder = ls.slice(14, 21);
  assert.equal(thunder.map(l => l.ch).join(''), 'THUNDER');
  assert.ok(thunder.every(l => l.weight >= 300 + 0.25 * 600 - 1e-9));
});

test('weight-wave: on the beat, a travelling crest starts on each beat', () => {
  const p = planOf(
    [LINE],
    { wave: { onBeat: true, beats: 1 } },
    manifest([2.4, 3.4, 4.4]),
  );
  assert.ok(p.screens[0].beat);
  // just before a beat's crest has entered the row, only the sung word is above thin
  const ls = lettersAt(p, 2.4 + 0.01);
  assert.ok(ls[0].weight > 300, 'the crest has started on the beat');
});

test('weight-wave: lateness never grows (the default, unit word): on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is drawn within 0.2 s and a frame, and nothing stays longer after the run than after its last line alone', () => {
  const style = { plan, boxesAt, optionsOf };
  for (const given of [{}, { unit: 'word' }])
    for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(style, given, fps), [], `${JSON.stringify(given)} at ${fps} fps`);
  // the check sees a queue: with every line held 0.4 s behind the one before, both runs fail it
  const queued = runProblems(held(style, 0.4));
  assert.ok(queued.some(x => x.startsWith('20 one-word')) && queued.some(x => x.startsWith('20 two-word')), queued.join(' | '));
});
