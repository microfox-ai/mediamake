import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYOUTS, shotAt, tuneShots, type Frame, type Measure, type Shot, type Tune } from './layouts';
import { linesFromText, SAMPLE_LINES, type Line } from './lines';

/** A stand-in for the page's text measure, the same on every machine: 0.55 of the size a character. */
const measure: Measure = (text, size) => text.length * size * 0.55;

const WIDE: Frame = { width: 1920, height: 1080 };
const TALL: Frame = { width: 1080, height: 1920 };

const SONGS: Record<string, Line[]> = {
  sample: SAMPLE_LINES,
  'one word': linesFromText('Go'),
  'long line': linesFromText('And every single night I keep on running through the rain until the morning finally comes around again'),
  'long word': linesFromText('An unquestionably extraordinary day\nSupercalifragilistic feelings'),
  chant: linesFromText('Om\nOm\nOm namah\nOm namah shivaya'),
};

const wordsOf = (lines: Line[]) => lines.flatMap(line => line.words.map(word => word.text));

const EPS = 1e-6;

for (const layout of LAYOUTS) {
  for (const [frameName, frame] of [['wide', WIDE], ['tall', TALL]] as const) {
    for (const [song, lines] of Object.entries(SONGS)) {
      const name = `${layout.id} · ${frameName} · ${song}`;
      const shots: Shot[] = layout.plan(lines, frame, measure);

      test(`${name}: every word is placed once, in order`, () => {
        assert.deepEqual(shots.flatMap(shot => shot.items.map(item => item.text)), wordsOf(lines));
      });

      test(`${name}: shots follow each other and never overlap`, () => {
        assert.ok(shots.length > 0);
        shots.forEach((shot, n) => {
          assert.ok(shot.items.length > 0, `shot ${n} is empty`);
          assert.ok(shot.to > shot.from, `shot ${n} ends before it starts`);
          if (n) assert.ok(shot.from >= shots[n - 1].to - EPS, `shot ${n} starts before shot ${n - 1} ends`);
          for (const item of shot.items) {
            assert.ok(item.show >= shot.from - EPS && item.show < shot.to, `"${item.text}" shows outside its shot`);
            assert.ok(item.at >= item.show - EPS && item.at < shot.to, `"${item.text}" is sung outside its shot`);
          }
        });
      });

      test(`${name}: every word is inside the frame`, () => {
        for (const shot of shots)
          for (const item of shot.items) {
            const right = item.x + measure(item.text, item.size);
            assert.ok(item.size > 0, `"${item.text}" has no size`);
            assert.ok(item.x >= -0.5 && right <= frame.width + 0.5, `"${item.text}" runs out sideways (${item.x.toFixed(1)} to ${right.toFixed(1)})`);
            assert.ok(item.y >= -0.5 && item.y + item.size <= frame.height + 0.5, `"${item.text}" runs out up or down (${item.y.toFixed(1)}, size ${item.size.toFixed(1)})`);
          }
      });

      test(`${name}: no two words of a shot lie on each other`, () => {
        for (const shot of shots)
          for (let a = 0; a < shot.items.length; a++)
            for (let b = a + 1; b < shot.items.length; b++) {
              const [p, q] = [shot.items[a], shot.items[b]];
              const apart =
                p.x + measure(p.text, p.size) <= q.x + 0.5 || q.x + measure(q.text, q.size) <= p.x + 0.5 || p.y + p.size <= q.y + 0.5 || q.y + q.size <= p.y + 0.5;
              assert.ok(apart, `"${p.text}" and "${q.text}" overlap`);
            }
      });

      test(`${name}: made bigger, smaller, lifted or lowered, every word stays in the frame and off the others`, () => {
        const tunes: Tune[] = [{ size: 1.6 }, { size: 0.5 }, { lift: 0.3 }, { lift: -0.3 }, { size: 1.6, lift: 0.3 }, { size: 0.5, lift: -0.3 }];
        for (const tune of tunes) {
          const tuned = tuneShots(shots, frame, measure, tune);
          assert.deepEqual(tuned.flatMap(shot => shot.items.map(item => item.text)), wordsOf(lines));
          tuned.forEach((shot, n) => {
            const said = `shot ${n} at ${JSON.stringify(tune)}`;
            for (const item of shot.items) {
              const right = item.x + measure(item.text, item.size);
              assert.ok(item.x >= -0.5 && right <= frame.width + 0.5, `"${item.text}" runs out sideways in ${said}`);
              assert.ok(item.y >= -0.5 && item.y + item.size <= frame.height + 0.5, `"${item.text}" runs out up or down in ${said}`);
            }
            for (let a = 0; a < shot.items.length; a++)
              for (let b = a + 1; b < shot.items.length; b++) {
                const [p, q] = [shot.items[a], shot.items[b]];
                const apart =
                  p.x + measure(p.text, p.size) <= q.x + 0.5 || q.x + measure(q.text, q.size) <= p.x + 0.5 || p.y + p.size <= q.y + 0.5 || q.y + q.size <= p.y + 0.5;
                assert.ok(apart, `"${p.text}" and "${q.text}" overlap in ${said}`);
              }
          });
        }
      });

      test(`${name}: the same lines give the same plan`, () => {
        assert.deepEqual(layout.plan(lines, frame, measure), shots);
      });
    }
  }
}

test('every layout has an id of its own, a name, a line about it and a prompt of some length', () => {
  const ids = LAYOUTS.map(layout => layout.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const layout of LAYOUTS) {
    assert.match(layout.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(layout.name.length > 2 && layout.about.length > 20, layout.id);
    assert.ok(layout.prompt.length > 300, `${layout.id}: its prompt is too short to tell an AI what to do`);
    for (const part of ['Shots:', 'Arrangement:', 'Size:', 'Timing:']) assert.ok(layout.prompt.includes(part), `${layout.id}: its prompt has no "${part}"`);
  }
});

test('lines with no word times are spread over the line', () => {
  const lines: Line[] = [{ id: 'a', text: 'no word times here', start: 1, end: 3, words: [] }];
  const shots = LAYOUTS[0].plan(lines, WIDE, measure);
  assert.deepEqual(shots.flatMap(shot => shot.items.map(item => item.text)), ['no', 'word', 'times', 'here']);
  assert.ok(shots[0].from >= 1 - EPS);
});

test('shotAt gives the shot at a time, and none in a gap', () => {
  const shots: Shot[] = [
    { from: 1, to: 2, items: [] },
    { from: 3, to: 4, items: [] },
  ];
  assert.equal(shotAt(shots, 0.5), null);
  assert.equal(shotAt(shots, 1), shots[0]);
  assert.equal(shotAt(shots, 2.5), null);
  assert.equal(shotAt(shots, 3.9), shots[1]);
  assert.equal(shotAt(shots, 4), null);
});

test('a layout left as it is comes back untouched; smaller words are smaller, lifted words are higher', () => {
  const shots = LAYOUTS[0].plan(SAMPLE_LINES, WIDE, measure);
  assert.equal(tuneShots(shots, WIDE, measure, {}), shots);
  assert.equal(tuneShots(shots, WIDE, measure, { size: 1, lift: 0 }), shots);
  const small = tuneShots(shots, WIDE, measure, { size: 0.5 });
  assert.ok(Math.abs(small[0].items[0].size - shots[0].items[0].size / 2) < 1e-6);
  const high = tuneShots(shots, WIDE, measure, { lift: 0.2 });
  assert.ok(Math.abs(shots[0].items[0].y - high[0].items[0].y - WIDE.height * 0.2) < 1e-6);
  assert.equal(high[0].items[0].size, shots[0].items[0].size);
});
