// shape-wipe's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { isPictureWant } from '../../src/typokinetics/score.ts';
import { DEFAULTS, optionsOf, SHAPES } from '../../src/typokinetics/shape-wipe/options.ts';
import { boxesAt, coveredAt, liveAt, plan, unitAt, type StylePlan } from '../../src/typokinetics/shape-wipe/plan.ts';
import { MID, shapeOf } from '../../src/typokinetics/shape-wipe/shapes.ts';
import { palettesOf, pictureAt, pictureOf, timingOf } from '../../src/typokinetics/shape-wipe/timing.ts';
import { conform, pictureProblems, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip that differs from the default look; the report has the member → setting table
const VARIANTS = [
  // 37754abdb9a4: a white brush stroke swipes each screen away to the next colour; chunky capitals
  { shape: 'brush', colour: '#ffffff', rim: 'none', font: 'Luckiest Guy', weight: 400, caps: true },
  // 1c5a677c1477: rough green brush patches
  { shape: 'brush', colour: '#2f7d3a', rim: 'none' },
  // 31fdabb419eb: cream circles roll in, meet and carry the line; they part to bring the next
  { shape: 'circles', colour: '#f6f1dc', rim: 'none', rest: true, font: 'Playfair Display', weight: 500, swap: { when: 'off' } },
  // ca63632e2518: a curtain of cartoon clouds closes and parts
  { shape: 'clouds', colour: '#f6c22e', rim: '#5a3d12' },
  // 53efe24c0c64: black beams cut across from a point, condensed credits
  { shape: 'rays', colour: '#111111', rim: 'none', font: 'Oswald', weight: 600, caps: true, swap: { tone: false } },
  // a9cefb2f258f: claw scratches tear the colour fields
  { shape: 'scratch', colour: '#ff2e63', rim: '#141414', font: 'Oswald', weight: 700, caps: true },
  // 9be8d22ad626: a white shape grows from a corner to fill the frame
  { shape: 'blob', origin: 'corner', colour: '#ffffff', rim: 'none' },
  // ad587517f345: white liquid blobs flood a small centred title
  { shape: 'blob', colour: '#f4f4f4', rim: 'none', size: 0.07, swap: { when: 'marked' } },
];
conform('shape-wipe', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

// ---- the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const FULL = { x: 0, y: 0, width: 1920, height: 1080 };
const manifestOf = (duration = 120, sections: { label: string; from: number; to: number }[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: [] }, sections, audio: { src: '', duration } }) as unknown as Manifest;
/** A line whose words are `step` s apart, each `dur` s long, from `start`; `marked` gives it a <b> mark. */
const line = (id: string, start: number, text: string, step = 0.3, dur = 0.27, marked = false): LyricLine => {
  const texts = text.split(' ');
  const words = texts.map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + dur }));
  return { id, text, start, end: words[words.length - 1].end, words, ...(marked && { metadata: { htmlText: `<b>${texts[0]}</b> ${texts.slice(1).join(' ')}` } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });

/** A verse like the demo's: lines 0.55 to 1.2 s apart. */
const VERSE = ['we run before the thunder calls', 'light it up', 'every window holds a spark', 'and the night is ours', 'hold on', 'never let the fire go out', 'we are the ones who stay', 'call it home'];
const verse = (gaps = [0.55, 1.2, 0.8, 0.6, 1.0, 0.7], step = 0.13): LyricLine[] => {
  const out: LyricLine[] = [];
  let start = 14;
  VERSE.forEach((t, i) => {
    const l = line(`v${i}`, start, t, step, step * 0.9, i === 2);
    out.push(l);
    start = l.end + gaps[i % gaps.length];
  });
  return out;
};
/** Back to back: words 0.12 s apart, each next line 0.03 s after the last word. */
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
/** Lines of `words` words `period` s apart (a chant when 2, one-word lines when 1). */
const every = (period: number, words: number, n = 20): LyricLine[] =>
  Array.from({ length: n }, (_, i) => line(`e${i}`, 3 + i * period, ['hey ho', 'lets go', 'up now', 'right here'][i % 4].split(' ').slice(0, words).join(' '), (period * 0.9) / Math.max(1, words), (period * 0.8) / Math.max(1, words)));
/** A fast verse: words 0.2 to 0.4 s apart. */
const fastVerse = (): LyricLine[] => {
  const out: LyricLine[] = [];
  let start = 1;
  ['run run run now', 'go to the light', 'never back down', 'fire in the hole', 'on and on'].forEach((t, i) => {
    const l = line(`f${i}`, start, t, [0.2, 0.3, 0.4][i % 3], 0.18);
    out.push(l);
    start = l.end + 0.1;
  });
  return out;
};

const LOOKS = [['the default', {}], ...VARIANTS.map((v, i) => [`variant ${i + 1} (${v.shape})`, v] as const)] as const;
const FAST = () =>
  [
    ['verse', verse()],
    ['fast verse', fastVerse()],
    ['back to back', backToBack()],
    ...[0.25, 0.3, 0.5].map(s => [`chant ${s}`, every(s, 2)] as const),
    ...[0.2, 0.3].map(s => [`one word ${s}`, every(s, 1)] as const),
  ] as const;

/** Samples t at 1/60 s over the plan's life. */
const ticks = (p: StylePlan) => {
  const t0 = Math.min(...p.passes.map(x => x.s)) - 0.3;
  const t1 = Math.max(...p.passes.map(x => x.s + x.d)) + 0.3;
  const out: number[] = [];
  for (let t = t0; t < t1; t += 1 / 60) out.push(t);
  return out;
};
/** The longest run a screen stands whole, s, measured from what is drawn. */
const wholeFor = (p: StylePlan, i: number): number => {
  const u = p.units[i];
  let run = 0;
  let best = 0;
  for (let t = u.from - 0.05; t < u.to + 0.05; t += 0.004) {
    if (unitAt(p, i, t).whole) best = Math.max(best, (run += 0.004));
    else run = 0;
  }
  return best;
};
const firstDrawn = (p: StylePlan, i: number): number => {
  const u = p.units[i];
  for (let t = u.from - 0.05; t < u.to + 0.05; t += 1 / 240) if (unitAt(p, i, t).boxes.length) return t;
  return NaN;
};
const firstSung = (lines: LyricLine[], p: StylePlan, i: number) => p.timing.screens[i].first;

test('shape-wipe: every shape is empty at the start and end of its pass and covers the whole region at its full cover', () => {
  for (const kind of SHAPES)
    for (const region of [REGION, SMALL, FULL])
      for (const seed of ['a|b', 'x|', '|y', 'v3|v4'])
        for (const corner of [false, true]) {
          const f = { x0: region.x, y0: region.y, x1: region.x + region.width, y1: region.y + region.height };
          const shape = shapeOf(kind, f, seed, { corner });
          const grid: [number, number][] = [];
          for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) grid.push([f.x0 + ((f.x1 - f.x0) * i) / 24, f.y0 + ((f.y1 - f.y0) * j) / 24]);
          const mid = shape.at(MID);
          const bare = grid.filter(([x, y]) => !mid.covers(x, y));
          assert.deepEqual(bare.slice(0, 3), [], `${kind} ${JSON.stringify(region)} ${seed}: not covered at the middle`);
          for (const p of [0, 1]) assert.ok(!grid.some(([x, y]) => shape.at(p).covers(x, y)), `${kind} ${seed}: covers something at ${p}`);
          // it is drawn while it covers: a path between
          for (const p of [0.25, MID, 0.75]) assert.ok(shape.at(p).over.join('').length > 10, `${kind} ${seed}: nothing drawn at ${p}`);
          // a path's points are few: a cheap frame
          assert.ok(shape.at(0.7).over.join('').length < 60000, `${kind}: a path of ${shape.at(0.7).over.join('').length} characters`);
        }
});

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): shapes are a rhythm: at most 2 start in a second, over the words at most 40 % of any 2 s; every screen whole for 0.25 s`, () => {
    for (const [song, lines] of FAST()) {
      const p = planOf(lines, options);
      const starts = p.passes.filter(x => x.geo).map(x => x.s).sort((a, b) => a - b);
      for (let i = 0; i + 2 < starts.length; i++) assert.ok(starts[i + 2] - starts[i] >= 1 - 1e-6, `${song}: 3 shapes start within ${(starts[i + 2] - starts[i]).toFixed(3)} s at ${starts[i].toFixed(2)}`);
      const ts = ticks(p);
      const over = ts.map(t => coveredAt(p, t));
      const win = 120;
      for (let i = 0; i + win <= over.length; i++) {
        const n = over.slice(i, i + win).filter(Boolean).length;
        assert.ok(n / win <= 0.4 + 1e-9, `${song}: the shape lies over the words ${((100 * n) / win).toFixed(0)} % of the 2 s from ${ts[i].toFixed(2)}`);
      }
      p.units.forEach((u, i) => assert.ok(wholeFor(p, i) >= 0.25 - 0.009, `${song}: ${u.id} whole for ${wholeFor(p, i).toFixed(3)} s`));
      // a pass that lost its shape is a cut: the new screen rises in by itself
      for (const pass of p.passes) if (!pass.geo && pass.neu !== null) assert.ok(p.units[pass.neu].entrance > 0, `${song}: ${pass.key} has neither a shape nor a rise`);
    }
  });

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): lateness is capped at 0.2 s either way and never grows; fast lines share a screen as rows`, () => {
    const F = 1 / 60;
    for (const [song, lines] of [...FAST(), ['one word 0.15', every(0.15, 1, 60)]] as const) {
      const p = planOf(lines, options);
      const late = p.units.map((_, i) => firstDrawn(p, i) - firstSung(lines, p, i));
      late.forEach((l, i) => {
        assert.ok(l <= 0.2 + F, `${song}: ${p.units[i].id} first drawn ${l.toFixed(3)} s after it is sung`);
        assert.ok(l >= -0.2 - F, `${song}: ${p.units[i].id} first drawn ${(-l).toFixed(3)} s before it is sung`);
        // a joined line is never drawn more than 0.4 s before it is sung, nor joined to a word 0.5 s or more before it
        const sc = p.timing.screens[i];
        for (const l2 of sc.lines) assert.ok(l2.first - firstDrawn(p, i) <= 0.4 + F, `${song}: a row of ${sc.id} drawn ${(l2.first - firstDrawn(p, i)).toFixed(3)} s early`);
        assert.ok(sc.lines.length <= 4, `${song}: ${sc.id} has ${sc.lines.length} rows`);
      });
      if (late.length > 3) assert.ok(late[late.length - 1] <= late[2] + 1 / 30, `${song}: lateness grows from ${late[2].toFixed(3)} to ${late[late.length - 1].toFixed(3)} s`);
      if (song.startsWith('chant 0.2') || song.startsWith('chant 0.3') || song.startsWith('one word')) assert.ok(p.units.length < lines.length, `${song}: ${p.units.length} screens for ${lines.length} lines`);
      // every word of every line is on some screen
      assert.deepEqual(p.units.flatMap(u => u.words.map(w => w.text.toLowerCase())), lines.flatMap(l => l.text.split(' ')), `${song}: words missing`);
    }
  });

test('shape-wipe: on an ordinary verse the wipe is the move: nearly every line comes with its shape, over several frames', () => {
  for (const [name, options] of LOOKS) {
    const p = planOf(verse(), options);
    const arrivals = p.passes.filter(x => x.neu !== null);
    const shaped = arrivals.filter(x => x.geo);
    assert.ok(shaped.length >= arrivals.length - 1, `${name}: ${shaped.length} of ${arrivals.length} arrivals keep their shape`);
    for (const x of shaped) assert.ok(x.d >= 0.15, `${name}: a wipe of ${x.d.toFixed(3)} s`);
  }
});

/** Every change of the picture's state over a song, at 1/60 s. */
const changesOf = (want: (t: number) => unknown, from: number, to: number) => {
  const out: { t: number; state: string }[] = [];
  let prev = JSON.stringify(want(from));
  for (let t = from; t <= to; t += 1 / 60) {
    const now = JSON.stringify(want(t));
    if (now !== prev) out.push({ t, state: now });
    prev = now;
  }
  return out;
};

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): the palette swaps only under a full cover, at most 3 changes (tone or grade) a second, null outside the runs`, () => {
    for (const [song, given] of [...FAST(), ['verse and a gap', [...verse(), line('late', 40, 'after a long gap'), line('late2', 41, 'and one more')]]] as const) {
      const lines: LyricLine[] = [...given];
      const m = manifestOf(60);
      const want = pictureOf(lines, options, m);
      assert.deepEqual(pictureProblems(want, -0.5, 59), [], song);
      for (let t = -1; t < 60; t += 0.25) assert.ok(isPictureWant(want(t)), `${song}: not a picture want at ${t}`);
      const p = planOf(lines, options, REGION, m);
      const changes = changesOf(want, -0.5, 59);
      for (let i = 0; i + 3 < changes.length; i++) assert.ok(changes[i + 3].t - changes[i].t >= 1 - 1e-6, `${song}: 4 picture changes within a second at ${changes[i].t.toFixed(2)}`);
      // each change comes at the middle of a pass that keeps its shape, and that shape covers the whole region then
      for (const ch of changes) {
        const pass = p.passes.find(x => Math.abs(x.c - ch.t) <= 1 / 60 + 1e-9);
        assert.ok(pass, `${song}: a picture change at ${ch.t.toFixed(3)} s with no pass`);
        if (pass!.palette !== null || ch.state !== 'null') assert.ok(pass!.geo, `${song}: the palette swaps at ${ch.t.toFixed(2)} s under no shape`);
        if (pass!.geo) {
          const at = pass!.geo.at(MID);
          for (const [x, y] of [[REGION.x + 5, REGION.y + 5], [REGION.x + REGION.width / 2, REGION.y + REGION.height / 2], [REGION.x + REGION.width - 5, REGION.y + REGION.height - 5]])
            assert.ok(at.covers(x, y), `${song}: the region shows at the swap at ${ch.t.toFixed(2)}`);
        }
      }
      // null before the first line, after the last and across a gap of 2 s or more
      assert.equal(want(-0.5), null);
      assert.equal(want(59), null);
      if (song === 'verse and a gap') for (const t of [32, 35, 38]) assert.equal(want(t), null, `${song}: a palette in the gap at ${t}`);
      // a screen's words always suit the picture under them: its palette is the picture's while it shows
      const pals = palettesOf(p.options);
      p.units.forEach(u => {
        for (let t = u.from + 0.001; t < u.to; t += 0.05) assert.deepEqual(pictureAt(p.timing, t), pals[u.palette] ?? null, `${song}: ${u.id} at ${t.toFixed(2)}`);
      });
    }
  });

test('shape-wipe: the default swaps the palette calmly: at most once every 1.5 s on the verse, never with swap off', () => {
  const lines = verse();
  const want = pictureOf(lines, {}, manifestOf(60));
  const changes = changesOf(want, 0, 59);
  assert.ok(changes.length >= 2, `only ${changes.length} swaps on the verse`);
  for (let i = 1; i < changes.length; i++) assert.ok(changes[i].t - changes[i - 1].t >= 1.5 - 1e-6 || changes[i].state === 'null', 'two swaps within 1.5 s');
  assert.equal(changesOf(pictureOf(lines, { swap: { when: 'off' } }, manifestOf(60)), 0, 59).length, 0);
  // sections: a swap only where the section changes; none when the song has no sections
  assert.equal(changesOf(pictureOf(lines, { swap: { when: 'sections' } }, manifestOf(60)), 0, 30).length, 0);
  const sections = [{ label: 'verse-1', from: 0, to: 18 }, { label: 'chorus-1', from: 18, to: 60 }];
  const s = changesOf(pictureOf(lines, { swap: { when: 'sections' } }, manifestOf(60, sections)), 0, 30);
  assert.ok(s.length >= 1 && s[0].t > 17 && s[0].t < 19.5, `section swaps at ${s.map(c => c.t.toFixed(2))}`);
  // marked: only on the marked line (v2)
  const marked = changesOf(pictureOf(lines, { swap: { when: 'marked' } }, manifestOf(60)), 0, 30).filter(c => c.state !== 'null');
  const v2 = planOf(lines).timing.screens.find(sc => sc.id === 'v2')!;
  assert.equal(marked.length, 1);
  assert.ok(Math.abs(marked[0].t - v2.first) < 0.4, `the marked swap at ${marked[0].t}, the line at ${v2.first}`);
  // tone off: the hue changes, never the tone
  for (const c of changesOf(pictureOf(lines, { swap: { tone: false } }, manifestOf(60)), 0, 59)) assert.ok(!c.state.includes('tone'), c.state);
});

test('shape-wipe: each shape choice draws its own shape; a wrong choice draws the blob', () => {
  const lines = verse();
  const pathAt = (o: unknown) => {
    const p = planOf(lines, o);
    const pass = p.passes.find(x => x.geo)!;
    return liveAt(p, pass.s + pass.d * 0.3).now!.over.join('');
  };
  const paths = SHAPES.map(s => pathAt({ shape: s }));
  assert.equal(new Set(paths).size, SHAPES.length);
  assert.equal(pathAt({ shape: 'no-such' }), pathAt({}));
  assert.notEqual(pathAt({ origin: 'corner' }), pathAt({}));
});

test('shape-wipe: circles with rest leave a disc under a short line, the words on it, and the disc is not a cover', () => {
  const lines = [line('a', 2, 'you expect'), line('b', 5, 'from others'), line('c', 8, 'be the change')];
  const p = planOf(lines, { shape: 'circles', rest: true });
  assert.ok(p.units.every(u => u.rest), 'a short line has no disc');
  const u = p.units[0];
  const mid = (u.from + u.to) / 2;
  const live = liveAt(p, mid);
  assert.equal(live.now, null);
  assert.ok(live.units[0].rest, 'no disc under the line while it holds');
  assert.ok(unitAt(p, 0, mid).whole);
  for (const w of u.words) assert.ok(Math.hypot(w.x - u.rest!.x, w.y - u.rest!.y) < u.rest!.r && Math.hypot(w.x + w.w - u.rest!.x, w.y + w.size - u.rest!.y) < u.rest!.r, `${w.text} is off its disc`);
  // a long line has no disc to sit on
  const long = planOf([line('l', 2, 'one two three four five six seven eight nine')], { shape: 'circles', rest: true });
  assert.equal(long.units[0].rest, null);
  // without rest no disc stays
  assert.ok(planOf(lines, { shape: 'circles' }).units.every(x => !x.rest));
});

test('shape-wipe: edge cases: no word times, an empty line, overlapping lines, a 20 s gap, the song ending on a line, a 300 × 200 region', () => {
  const bare = (id: string, start: number, end: number, text: string) => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
  const lines = [bare('a', 1, 3, 'no word times here'), bare('e', 3.2, 3.2, ''), bare('b', 3.5, 6, 'overlapping the next'), bare('c', 5, 7, 'a line over it'), bare('d', 27, 29.9, 'the last line ends the song')];
  for (const region of [REGION, SMALL]) {
    const p = planOf(lines, {}, region, manifestOf(30));
    assert.equal(p.units.length, 4, 'the empty line has a screen');
    for (let t = 0; t < 30; t += 0.05)
      for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y >= region.y - 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${b.text} outside at ${t}`);
    for (let t = 9; t < 25; t += 0.25) assert.deepEqual(boxesAt(p, t), [], `left over in the gap at ${t}`);
    assert.deepEqual(boxesAt(p, 30 - 1 / 30), [], 'words on the last frame');
    // the shape too is gone by the song's end and in the gap
    assert.equal(liveAt(p, 30 - 1 / 30).now, null);
    assert.equal(liveAt(p, 15).now, null);
    // small words keep their floor in the small region
    for (const u of p.units) assert.ok(u.size >= 0.045 * Math.min(region.width, region.height) - 1e-6, `${u.id} at ${u.size.toFixed(1)} px`);
    const want = pictureOf(lines, {}, manifestOf(30));
    for (const t of [0, 10, 20, 29.99]) assert.equal(want(t), null, `the picture at ${t}`);
  }
});
