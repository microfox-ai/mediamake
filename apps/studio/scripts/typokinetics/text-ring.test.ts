// text-ring's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/text-ring/options.ts';
import { boxesAt, boxOf, LATITUDE, MIN_UP, plan, readOf, resolve, SIZE_STEP, strengthAt, turnAt, viewAt, wholeAt, type Drawn, type StylePlan, type Unit } from '../../src/typokinetics/text-ring/plan.ts';
import { BACK, BACK_STRENGTH, DRUM_FADE, FACE, FADE_TO } from '../../src/typokinetics/text-ring/shape.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's look that is not the default (6962c253ea9c and 37d0521bffb5 are the cylinder, the default): one a
// row of the member → setting table in the report; the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // c85a0204769f, e1126b0f12fe, 03bf7e5b5bf3: the line round a tilted ring turning sideways
  { path: 'ring', tilt: 18 },
  // e7e773753bda, b9b719d37567: lowercase words bulging round a ball
  { path: 'sphere', caps: false, font: 'Inter', weight: 600 },
  // abcf6255f14c, dff540f020cb, 0da34e153e38: a ring that climbs, each phrase lower round it
  { path: 'helix', tilt: 10 },
  // 9197adf9ddcd: a serif line round a flat square path, cut at the corners
  { path: 'square', font: 'Playfair Display', weight: 600, tilt: 0 },
];

conform('text-ring', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const FULL: Region = { x: 0, y: 0, width: 1920, height: 1080 };
const RIGHT: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const TALL: Region = { x: 100, y: 0, width: 300, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 400 } } as unknown as Manifest;
const LOOKS: [string, Record<string, unknown>][] = [['the default', {}], ...VARIANTS.map((v, i) => [`variant ${i + 1} (${v.path})`, v] as [string, Record<string, unknown>])];

const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = RIGHT, manifest: Manifest = MANIFEST) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });

/** The first frame at FPS that draws any of a phrase. */
const firstDrawn = (p: StylePlan, u: Unit): number => {
  for (let n = Math.floor((u.sung - 1) * FPS); n / FPS < u.sung + 1; n++) if (viewAt(p, n / FPS).some(d => d.unit === u)) return n / FPS;
  return Infinity;
};
/** How long a phrase is whole, read from what is drawn (every letter at 0.9 strength or more, facing within FACE). */
const wholeFor = (p: StylePlan, u: Unit): number => {
  const dt = 1 / 240;
  let n = 0;
  for (let t = u.start; t < u.leave + 0.6; t += dt) if (wholeAt(p, u, t)) n++;
  return n * dt;
};

const VERSE = [
  'the victor decides',
  'glasses on',
  'cape on',
  'cross on a chain',
  'quincy in white',
  'in the middle of the rain',
  'first day I met him',
  'I threw down the bait',
  'a lure for the hollows',
  'a hundred of them coming and a menace in the sky',
];
/** Lines one after another, each evenly timed over `dur(i, words)`, the next `gap` s after the last word ends. */
const backToBack = (texts: string[], dur: (i: number, words: number) => number, gap = 0.03, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  texts.forEach((text, i) => {
    const l = line(`v${i}`, t, t + dur(i, text.split(' ').length), text);
    out.push(l);
    t = l.words.at(-1)!.end + gap;
  });
  return out;
};
/** Runs of 20 lines: lines of `words` words, each `apart` s after the one before. */
const run = (words: number, apart: number, from = 1) =>
  Array.from({ length: 20 }, (_, i) => {
    const text = ['draw it', 'aim it', 'hold it', 'fire'][i % 4].split(' ').concat(['now', 'go']).slice(0, words).join(' ');
    return line(`r${i}`, from + i * apart, from + i * apart + apart * 0.9, text);
  });
/** An ordinary verse: lines 0.55 to 1.2 s apart. */
const ORDINARY = backToBack(VERSE, (i, n) => [0.55, 0.8, 1.2, 0.9][i % 4] + 0.05 * n, 0.03);
const FAST: [string, LyricLine[]][] = [
  ['a fast verse, words 0.2 to 0.4 s apart', backToBack(VERSE, (i, n) => n * (i % 2 ? 0.2 : 0.4))],
  ['back to back at 0.12 s a word', backToBack(VERSE, (_, n) => n * 0.12)],
  ['a chant of two-word lines 0.5 s apart', Array.from({ length: 12 }, (_, i) => line(`c${i}`, 1 + 0.5 * i, 1.4 + 0.5 * i, i % 2 ? 'hold it!' : 'draw it!'))],
  ['a chant of two-word lines 0.25 s apart', run(2, 0.25)],
  ['a chant of two-word lines 0.3 s apart', run(2, 0.3)],
  ['one-word lines 0.2 s apart', run(1, 0.2)],
  ['one-word lines 0.3 s apart', run(1, 0.3)],
  ['a 20-line run at 0.12 s a word', backToBack([...VERSE, ...VERSE], (_, n) => n * 0.12)],
];

test('text-ring: a wrong or unknown option falls back to the default', () => {
  assert.equal(resolve({ path: 'cube' }).path, DEFAULTS.path);
  assert.equal(resolve({ direction: 'up' }).direction, DEFAULTS.direction);
  assert.equal(resolve({ tilt: 'lots' }).tilt, DEFAULTS.tilt);
  assert.equal(resolve({ others: 5 }).others, 0.6);
  assert.deepEqual(planOf(ORDINARY, { path: 'cube' }).units.map(u => u.start), planOf(ORDINARY).units.map(u => u.start));
});

test('text-ring: each look draws a different picture', () => {
  const at = 4;
  const seen = new Set<string>();
  for (const [name, o] of [...LOOKS, ['back', { direction: 'back' }] as [string, Record<string, unknown>]]) {
    const key = JSON.stringify(boxesAt(planOf(ORDINARY, o), at).map(b => [Math.round(b.x), Math.round(b.y)]));
    assert.ok(!seen.has(key), `${name} draws what another look draws`);
    seen.add(key);
  }
});

for (const [look, o] of LOOKS) {
  for (const [name, lines] of [['an ordinary verse', ORDINARY] as [string, LyricLine[]], ...FAST])
    test(`text-ring (${look}): ${name}: every phrase is first drawn within ${LATITUDE} s of its first word, and turns one at a time`, () => {
      const p = planOf(lines, o);
      for (const u of p.units) {
        const first = firstDrawn(p, u);
        assert.ok(first >= u.sung - LATITUDE - 1e-9 && first <= u.sung + LATITUDE + 1e-9, `"${u.text}" sung at ${u.sung.toFixed(3)} is first drawn at ${first.toFixed(3)}`);
      }
      for (let i = 1; i < p.units.length; i++)
        if (p.units[i].run === p.units[i - 1].run) assert.ok(p.units[i].start >= p.units[i - 1].ready - 1e-9, `"${p.units[i].text}" turns in before "${p.units[i - 1].text}" is there`);
      // at most 3 turns start in any second: the front line changes no more than 3 times a second
      const starts = p.units.map(u => u.start);
      for (const s of starts) assert.ok(starts.filter(x => x >= s && x < s + 1 - 1e-9).length <= 3, `more than 3 turns in the second from ${s.toFixed(2)}`);
    });

  test(`text-ring (${look}): on an ordinary verse every phrase is whole for its reading time or until the next is sung`, () => {
    const p = planOf(ORDINARY, o);
    p.units.forEach((u, i) => {
      const next = p.units[i + 1];
      const want = next ? Math.min(readOf(u.text.split(' ').length), next.sung - u.sung - 0.3) : readOf(u.text.split(' ').length);
      const got = wholeFor(p, u);
      assert.ok(got >= Math.max(MIN_UP, want) - 0.02, `"${u.text}" is whole for ${got.toFixed(2)} s, wants ${want.toFixed(2)}`);
      // and the turn to it is plainly a move, not a cut
      if (i) assert.ok(u.ready - u.start >= 0.2, `the turn to "${u.text}" takes ${(u.ready - u.start).toFixed(2)} s`);
    });
  });

  test(`text-ring (${look}): on fast singing a phrase is whole for 0.25 s wherever the next comes 2 frames after that`, () => {
    for (const [name, lines] of FAST) {
      const p = planOf(lines, o);
      p.units.forEach((u, i) => {
        const next = p.units[i + 1];
        if (next && next.run === u.run && next.sung - u.sung < MIN_UP + 2 / FPS + 0.02) return;
        const got = wholeFor(p, u);
        assert.ok(got >= MIN_UP - 0.01, `${name}: "${u.text}" is whole for ${got.toFixed(3)} s`);
      });
    }
  });

  test(`text-ring (${look}): nothing edge-on or past the drum's outline is drawn, only phrases already read go round the back (dimmer), and none comes back to the front`, () => {
    const p = planOf(ORDINARY, o);
    const passed = new Set<Unit>();
    const ringLike = p.g.path === 'ring' || p.g.path === 'sphere' || p.g.path === 'helix';
    for (let t = 0; t < 20; t += 1 / FPS) {
      for (const d of viewAt(p, t)) {
        for (const gl of d.glyphs) {
          if (p.g.path === 'square') continue;
          if (p.g.path === 'cylinder') assert.ok(gl.facing < DRUM_FADE[1], `"${gl.text}" faces ${gl.facing.toFixed(0)}° away at ${t.toFixed(2)} s`);
          else if (gl.facing < 90) assert.ok(gl.facing < FADE_TO, `"${gl.text}" faces ${gl.facing.toFixed(0)}° away at ${t.toFixed(2)} s`);
          else {
            // the far side: a phrase already read, dimmer, never edge-on (the ring's and helix's facing is how far round it is)
            assert.ok(ringLike && passed.has(d.unit), `"${gl.text}" of "${d.unit.text}" shows on the far side at ${t.toFixed(2)} s before it was read`);
            assert.ok(gl.alpha <= p.o.others * BACK_STRENGTH + 1e-6, `"${gl.text}" on the far side at ${gl.alpha.toFixed(2)}`);
            if (p.g.path !== 'sphere') assert.ok(gl.facing >= BACK[0] - 14 && gl.facing <= BACK[1], `"${gl.text}" drawn ${gl.facing.toFixed(0)}° round`);
          }
        }
        if (passed.has(d.unit)) assert.ok(d.glyphs.every(gl => gl.alpha <= p.o.others + 1e-6), `"${d.unit.text}" comes back at ${t.toFixed(2)} s`);
      }
      p.units.forEach((u, i) => {
        const next = p.units[i + 1];
        if (next && next.run === u.run && t >= next.ready) passed.add(u);
      });
    }
  });

  test(`text-ring (${look}): no lyric word is drawn under the small-word floor, in any region`, () => {
    const long = [line('l', 1, 9, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'), ...ORDINARY.map(l => ({ ...l, start: l.start + 10, end: l.end + 10, words: l.words.map(w => ({ ...w, start: w.start + 10, end: w.end + 10 })) }))];
    for (const region of [FULL, RIGHT, SMALL, TALL]) {
      const p = planOf(long, o, region);
      const floor = 0.045 * Math.min(region.width, region.height);
      for (const u of p.units) assert.ok(u.size >= floor - 1e-6, `"${u.text}" at ${u.size.toFixed(1)} px in ${JSON.stringify(region)}, the floor ${floor.toFixed(1)}`);
    }
  });

  test(`text-ring (${look}): every box is inside a tall region and a 300 × 200 one through a whole verse`, () => {
    for (const region of [TALL, SMALL]) {
      const p = planOf(ORDINARY, o, region);
      for (let t = 0; t < 16; t += 0.05)
        for (const b of boxesAt(p, t))
          assert.ok(
            b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
            `"${b.text}" at ${t.toFixed(2)} s is outside ${JSON.stringify(region)}`,
          );
    }
  });
}

// the turn read from what is drawn: where the shape is at t (its turning measure), in degrees (the square's px as degrees)
const degOf = (p: StylePlan) => (p.g.path === 'square' ? 360 / (8 * p.g.R) : 1);
for (const [look, o] of LOOKS) {
  test(`text-ring (${look}): the shape keeps turning through every hold, about ${DEFAULTS.speed}°/s, level at the hold's middle and whole throughout, and rolls on into the next phrase without stopping`, () => {
    const p = planOf(ORDINARY, o);
    const k = degOf(p);
    let fast = 0;
    let holds = 0;
    for (const u of p.units) {
      const run = p.runs[u.run];
      const hold = u.leave - u.ready;
      if (hold < 0.3) continue;
      holds++;
      // the rate over the hold's middle 80%, in degrees a second: never above the speed, and the speed itself wherever
      // the phrase has the room to turn that far (else as far as its room allows)
      const [a, b] = [u.ready + 0.1 * hold, u.leave - 0.1 * hold];
      const rate = (p.sign * (turnAt(p, run, b) - turnAt(p, run, a)) * k) / (b - a);
      assert.ok(rate <= DEFAULTS.speed + 0.5, `"${u.text}" turns at ${rate.toFixed(1)}°/s in its hold`);
      assert.ok(rate >= Math.min(DEFAULTS.speed, (2 * u.A * k) / hold) - 0.5 && rate > 0, `"${u.text}" turns at ${rate.toFixed(1)}°/s in its hold (${hold.toFixed(2)} s)`);
      if (rate >= 0.75 * DEFAULTS.speed) fast++;
      // level (at its own place) at the hold's middle
      assert.ok(Math.abs(turnAt(p, run, (u.ready + u.leave) / 2) - u.slot) < 1e-6, `"${u.text}" is not level at its hold's middle`);
      // whole all through the hold: every letter faces within FACE
      for (let t = u.ready; t < u.leave; t += 1 / 60) {
        const d = viewAt(p, t).find(x => x.unit === u)!;
        assert.ok(d.glyphs.every(gl => gl.facing <= FACE), `"${u.text}" turns past ${FACE}° at ${t.toFixed(2)} s`);
        if (!(run.units.at(-1) === p.units.indexOf(u) && t >= run.exitFrom)) assert.ok(wholeAt(p, u, t), `"${u.text}" not whole at ${t.toFixed(2)} s in its hold`);
      }
    }
    assert.ok(holds >= 6 && fast >= holds / 2, `only ${fast} of ${holds} holds turn at 3/4 of the speed or more`);
    // between the first phrase's arrival and the run's exit the turn never stops or turns back
    for (const run of p.runs) {
      const t0 = p.units[run.units[0]].ready;
      let prev = turnAt(p, run, t0);
      for (let t = t0 + 1 / 120; t < run.exitFrom; t += 1 / 120) {
        const x = turnAt(p, run, t);
        assert.ok(p.sign * (x - prev) > 0, `the turn stops at ${t.toFixed(3)} s`);
        prev = x;
      }
    }
    // with speed 0 it stops at each phrase
    assert.ok(planOf(ORDINARY, { ...o, speed: 0 }).units.every(u => u.A === 0));
  });
}

/** A phrase's drawn extent on the screen: its width across, its tallest letter, from its letters' boxes. */
const extentOf = (p: StylePlan, d: Drawn) => {
  const bs = d.glyphs.map(gl => boxOf(p, gl));
  return { w: Math.max(...bs.map(b => b.x + b.w)) - Math.min(...bs.map(b => b.x)), h: Math.max(...bs.map(b => b.h)), letter: bs.reduce((n, b) => n + b.w, 0) / bs.length };
};

test('text-ring: the drum reads as a drum: three grey rows wrapping over the top, flatter the further round, the front row plainly the biggest', () => {
  const p = planOf(ORDINARY);
  let three = 0;
  p.units.forEach((u, i) => {
    const mid = (u.ready + u.leave) / 2;
    const view = viewAt(p, mid);
    const front = view.find(d => d.unit === u)!;
    const rows = view.filter(d => d.unit !== u).sort((a, b) => b.unit.slot * p.sign - a.unit.slot * p.sign);
    const want = Math.min(3, p.runs[u.run].units.indexOf(i));
    assert.ok(rows.length === want, `at "${u.text}" ${rows.length} grey rows, wants ${want}`);
    if (rows.length === 3) three++;
    if (!rows.length) return;
    // the front row is at least 1.15 times as tall on screen as the row just sung, and each row further round is flatter
    const hs = rows.map(d => extentOf(p, d).h);
    assert.ok(extentOf(p, front).h >= 1.15 * hs[0], `"${u.text}" ${extentOf(p, front).h.toFixed(0)} px tall, the row above ${hs[0].toFixed(0)} px`);
    for (let r = 1; r < hs.length; r++) assert.ok(hs[r] < 0.8 * hs[r - 1], `row ${r + 1} above "${u.text}" is ${hs[r].toFixed(0)} px, the one below it ${hs[r - 1].toFixed(0)} px`);
    // and dimmer
    const alphaOf = (d: Drawn) => Math.max(...d.glyphs.map(g => g.alpha));
    for (let r = 1; r < rows.length; r++) assert.ok(alphaOf(rows[r]) < alphaOf(rows[r - 1]), `row ${r + 1} above "${u.text}" is no dimmer`);
  });
  assert.ok(three >= 5, `three grey rows at only ${three} holds`);
});

for (const [look, o] of LOOKS.filter(([, v]) => v.path === 'ring' || v.path === 'sphere' || v.path === 'helix'))
  test(`text-ring (${look}): a still frame shows a ring of text: the phrases before the front one run on round the side and the back, wider than slivers`, () => {
    // the threshold: from the third phrase on, at the middle of each hold, at least two phrases before the front one are
    // drawn, together spanning at least half the front phrase's width on the screen, one of them at least a third of it,
    // with letters on average at least 0.3 of the front's letters' width (before, the phrase beside the front one was a sliver
    // about 16 px wide in all)
    const p = planOf(ORDINARY, o);
    let checked = 0;
    p.units.forEach((u, i) => {
      if (p.runs[u.run].units.indexOf(i) < 2) return;
      const view = viewAt(p, (u.ready + u.leave) / 2);
      const front = extentOf(p, view.find(d => d.unit === u)!);
      const others = view.filter(d => d.unit !== u).map(d => extentOf(p, d));
      assert.ok(others.length >= 2, `at "${u.text}" ${others.length} phrases besides the front one`);
      const span = others.reduce((n, e) => n + e.w, 0);
      assert.ok(span >= 0.5 * front.w, `at "${u.text}" the others span ${span.toFixed(0)} px of the front's ${front.w.toFixed(0)}`);
      assert.ok(Math.max(...others.map(e => e.w)) >= front.w / 3, `at "${u.text}" the widest other phrase is ${Math.max(...others.map(e => e.w)).toFixed(0)} px`);
      const letter = others.reduce((n, e) => n + e.letter, 0) / others.length;
      assert.ok(letter >= 0.3 * front.letter, `at "${u.text}" the others' letters are ${letter.toFixed(1)} px wide, the front's ${front.letter.toFixed(1)}`);
      // the far side is there: some letter of an older phrase is drawn round the back
      assert.ok(view.some(d => d.unit !== u && d.glyphs.some(g => g.facing > 90)), `at "${u.text}" nothing round the back`);
      checked++;
    });
    assert.ok(checked >= 6);
  });

test(`text-ring: one phrase's size is at most ${SIZE_STEP} times the one before it, in every look and region`, () => {
  const lines = [...ORDINARY, line('l', 20, 26, 'a hundred of them coming and a menace in the sky over the town tonight and the next'), line('m', 26.4, 27, 'go'), line('n', 27.4, 28, 'cape on')];
  for (const [look, o] of LOOKS)
    for (const region of [FULL, RIGHT, SMALL, TALL]) {
      const p = planOf(lines, o, region);
      for (let i = 1; i < p.units.length; i++) {
        const r = p.units[i].size / p.units[i - 1].size;
        assert.ok(r <= SIZE_STEP + 1e-9 && r >= 1 / SIZE_STEP - 1e-9, `${look}: "${p.units[i - 1].text}" ${p.units[i - 1].size.toFixed(0)} px then "${p.units[i].text}" ${p.units[i].size.toFixed(0)} px`);
      }
    }
});

test('text-ring: every phrase is whole within 0.2 s of being sung, on every path, wherever the next phrase leaves it the time', () => {
  // the square's short phrases too ("me, me," once came whole too late)
  const short = backToBack(['me, me,', 'look at me', 'me, me,', 'you and me', 'me, me,', 'fire'], (_, n) => 0.3 * n + 0.25, 0.1);
  for (const [look, o] of LOOKS)
    for (const [name, lines] of [['an ordinary verse', ORDINARY] as [string, LyricLine[]], ['short phrases', short] as [string, LyricLine[]], ...FAST]) {
      const p = planOf(lines, o);
      p.units.forEach((u, i) => {
        const next = p.units[i + 1];
        if (next && next.run === u.run && next.sung - u.sung < LATITUDE + MIN_UP + 2 / FPS + 0.02) return;
        let at = Infinity;
        for (let n = Math.ceil((u.sung - LATITUDE) * FPS); n / FPS <= u.sung + LATITUDE + 1 / FPS; n++)
          if (wholeAt(p, u, n / FPS)) {
            at = n / FPS;
            break;
          }
        assert.ok(at <= u.sung + LATITUDE + 1 / FPS + 1e-9, `${look}, ${name}: "${u.text}" sung at ${u.sung.toFixed(2)} s is not whole by ${(u.sung + LATITUDE).toFixed(2)} s`);
      });
    }
});

test('text-ring: a line in a script written without spaces breaks between letters and stays above the floor', () => {
  const ja = line('j', 1, 9, '君の名前を呼んでいる夜に星が落ちてくる遠い空の向こうで今もずっと待っているよ明日の朝が来るまで君の声を聞いている');
  for (const region of [SMALL, RIGHT, TALL]) {
    const p = planOf([ja], {}, region);
    const floor = 0.045 * Math.min(region.width, region.height);
    assert.ok(p.units.every(u => u.size >= floor - 1e-6), `${p.units.map(u => `${u.text} ${u.size.toFixed(1)}`).join(', ')} under ${floor.toFixed(1)} px`);
    // no space is added between its letters, and every letter is drawn in turn
    assert.ok(p.units.every(u => !u.text.includes(' ')), JSON.stringify(p.units.map(u => u.text)));
    assert.equal(p.units.map(u => u.text).join(''), ja.text);
  }
  assert.ok(planOf([ja], {}, SMALL).units.length >= 2, 'the line was not broken');
});

test('text-ring: a long line is cut into phrases at a comma or its middle; a short line stays whole', () => {
  const p = planOf([line('a', 1, 6, 'a hundred of them coming, and a menace in the sky over the town tonight')], {}, SMALL);
  assert.ok(p.units.length >= 2, 'one phrase');
  const q = planOf([line('a', 1, 2, 'cape on')], {}, SMALL);
  assert.equal(q.units.length, 1);
  assert.equal(q.units[0].text, 'CAPE ON');
});

test('text-ring: lines quicker than a phrase can be read are joined on one row, never across 0.5 s', () => {
  const p = planOf(run(2, 0.25));
  assert.ok(p.units.length < 20, 'no line joined');
  const q = planOf(run(2, 0.6));
  assert.equal(q.units.length, 20);
});

test('text-ring: a one-word line, a line with no word times and an empty line', () => {
  const p = planOf([line('a', 1, 2, 'fire'), line('b', 3, 5, 'no word times here', false), line('c', 5.5, 5.5, ''), line('d', 6, 7, 'after')]);
  assert.deepEqual(p.units.map(u => u.text), ['FIRE', 'NO WORD TIMES HERE', 'AFTER']);
  assert.ok(wholeFor(p, p.units[0]) >= 1, 'a one-word line holds');
});

test('text-ring: the front phrase is white and the ones already sung grey', () => {
  const p = planOf(ORDINARY);
  const u = p.units[3];
  const t = (u.ready + u.leave) / 2;
  const view = viewAt(p, t);
  const front = view.find(d => d.unit === u)!;
  assert.ok(front.glyphs.every(g => g.alpha >= 0.9));
  const before = view.filter(d => d.unit !== u);
  assert.ok(before.length >= 1, 'no phrase beside the front one');
  for (const d of before) assert.ok(d.glyphs.every(g => g.alpha <= DEFAULTS.others + 1e-6));
  const hidden = planOf(ORDINARY, { others: 0 });
  assert.deepEqual(viewAt(hidden, t).map(d => d.unit.id), [u.id]);
  // the strength of a phrase never rises again once the next has turned in
  const run0 = p.runs[p.units[3].run];
  const q = run0.units.indexOf(3);
  let low = Infinity;
  for (let s = p.units[4].ready; s < run0.gone; s += 1 / FPS) {
    const v = strengthAt(p, run0, q, s);
    assert.ok(v <= low + 1e-9);
    low = v;
  }
});

test('text-ring: parts of a score: a run is gone by the next line another part draws, less 0.2 s and a frame', () => {
  const lines = backToBack(VERSE, (_, n) => 0.4 * n + 0.3, 0.6).map((l, i) => ({ ...l, metadata: { section: i % 3 === 2 ? 'other' : 'mine' } }));
  const manifest = { ...MANIFEST, lyrics: lines } as Manifest;
  const parts = splitByScore(lines, [], { default: 'text-ring', other: 'comet-streak' }, ['text-ring', 'comet-streak']);
  const mine = parts.find(x => x.id === 'text-ring')!.lines;
  const p = planOf(mine, {}, RIGHT, manifest);
  for (const r of p.runs) {
    const last = p.units[r.units.at(-1)!];
    const own = lines.findIndex(l => l.id === last.lineIds.at(-1));
    const next = lines[own + 1];
    if (next && !mine.includes(next)) {
      assert.ok(r.gone <= next.start - LATITUDE - 1 / FPS + 1e-6, `run ending "${last.text}" gone ${r.gone.toFixed(3)}, another part's line at ${next.start.toFixed(3)}`);
      assert.ok(wholeFor(p, last) >= MIN_UP - 0.01, `"${last.text}" whole for ${wholeFor(p, last).toFixed(2)} s`);
    }
  }
  // counted on the frames drawn: nothing of this part (grey rows included) on any frame within 0.2 s and a frame of another
  // part's next line; the case seen: a 0.56 s last line ending as the other part's line starts
  const tight = [line('a', 109.84, 110.8, "and the archer's the one"), line('b', 110.8, 111.28, 'who decides'), line('c', 111.28, 111.84, 'who is strong.'), line('d', 111.84, 112.82, 'who chooses life?')].map((l, i) => ({ ...l, metadata: { section: i === 3 ? 'other' : 'mine' } }));
  for (const [ls, label] of [[lines, 'the verse'], [tight, 'a 0.56 s last line']] as [LyricLine[], string][]) {
    const ps = splitByScore(ls, [], { default: 'text-ring', other: 'comet-streak' }, ['text-ring', 'comet-streak']);
    const own = ps.find(x => x.id === 'text-ring')!.lines;
    for (const [look, o] of LOOKS) {
      const q = planOf(own, o, RIGHT, { ...MANIFEST, lyrics: ls } as Manifest);
      for (let n = 0; n / FPS < ls.at(-1)!.end + 2; n++) {
        const t = n / FPS;
        if (!boxesAt(q, t).length) continue;
        const next = ls.find(l => !own.includes(l) && l.start > t - 1e-9);
        const before = ls.filter(l => own.includes(l) && l.start <= t + 1e-9).at(-1);
        if (next && before && ls.indexOf(next) === ls.indexOf(before) + 1)
          assert.ok(t <= next.start - LATITUDE - 1 / FPS + 1e-9, `${label}, ${look}: drawn at ${t.toFixed(3)} s, another part's line at ${next.start.toFixed(2)} s`);
      }
      // and its last phrase is still whole MIN_UP first
      const last = q.units.at(-1)!;
      if (label !== 'the verse') assert.ok(wholeFor(q, last) >= MIN_UP - 0.01, `${look}: "${last.text}" whole for ${wholeFor(q, last).toFixed(2)} s`);
    }
  }
  // no line of another part is ever drawn
  const others = new Set(lines.filter(l => !mine.includes(l)).map(l => l.id));
  assert.ok(p.units.every(u => u.lineIds.every(id => !others.has(id))));
  // with no song lines (the conformance manifest), unbounded: the same runs hold longer
  const free = planOf(mine);
  assert.ok(free.runs.some((r, i) => r.gone > p.runs[i].gone + 0.1));
});

test('text-ring: words in another script are drawn whole, never letter by letter', () => {
  const p = planOf([line('a', 1, 3, 'మనసు 心 love')]);
  const texts = boxesAt(p, 2).map(b => b.text);
  assert.ok(texts.includes('మనసు'), JSON.stringify(texts));
  assert.ok(texts.includes('心'));
  assert.ok(texts.includes('L'));
});
