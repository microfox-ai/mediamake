// shape-wipe's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import type { PictureState } from '../../src/typokinetics/types.ts';
import { isPictureWant } from '../../src/typokinetics/score.ts';
import { DEFAULTS, optionsOf, SHAPES } from '../../src/typokinetics/shape-wipe/options.ts';
import { lightness, pictureLightness, rimOf, shapeColourOf, shapeShows } from '../../src/typokinetics/shape-wipe/colour.ts';
import { boxesAt, coveredAt, liveAt, plan, unitAt, type StylePlan } from '../../src/typokinetics/shape-wipe/plan.ts';
import { MID, shapeOf } from '../../src/typokinetics/shape-wipe/shapes.ts';
import { gradeAt, pictureOf, toneAt } from '../../src/typokinetics/shape-wipe/timing.ts';
import { conform, pictureProblems, STAND_IN_MEASURE } from './conformance.ts';

// one entry a member clip that differs from the default look; the report has the member → setting table
const VARIANTS = [
  // 37754abdb9a4: a white brush stroke swipes each screen away to the next colour; chunky capitals
  { shape: 'brush', colour: '#ffffff', rim: 'none', font: 'Luckiest Guy', weight: 400, caps: true },
  // 1c5a677c1477: rough green brush patches
  { shape: 'brush', colour: '#2f7d3a', rim: 'none' },
  // 31fdabb419eb: cream circles roll in, meet and carry the line; they part to bring the next
  { shape: 'circles', colour: '#f6f1dc', rim: 'none', rest: true, font: 'Playfair Display', weight: 500, swap: { when: 'off', tone: 'never' } },
  // ca63632e2518: a curtain of cartoon clouds closes and parts
  { shape: 'clouds', colour: '#f6c22e', rim: '#5a3d12' },
  // 53efe24c0c64: black beams cut across from a point, condensed credits
  { shape: 'rays', colour: '#111111', rim: 'none', font: 'Oswald', weight: 600, caps: true, swap: { tone: 'never' } },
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

/** A song shaped like the demo's: a line sung at 0.02 s, an intro of short lines, a verse, a chorus and a fast chant, in sections. */
const DEMO_SECTIONS = [
  { label: 'intro', from: 0, to: 15.6 },
  { label: 'verse-1', from: 15.6, to: 47.6 },
  { label: 'chorus-1', from: 47.6, to: 64 },
  { label: 'chant-1', from: 64, to: 80 },
];
const demoSong = (): LyricLine[] => {
  const out: LyricLine[] = [];
  const words = ['draw it', 'quincy in white', 'in the middle of the rain', 'first day i met him', 'a lure for the hollows', 'hey ho'];
  let n = 0;
  for (let t = 0.02; t < 14; t += 2) out.push(line(`d${n++}`, t, words[n % 2], 0.3, 0.25));
  for (let t = 15.7; t < 46; t += 1.9) out.push(line(`d${n++}`, t, words[2 + (n % 3)], 0.2, 0.18));
  for (let t = 47.7; t < 63; t += 1.6) out.push(line(`d${n++}`, t, words[3 + (n % 2)], 0.18, 0.16));
  for (let t = 64.1; t < 78; t += 0.5) out.push(line(`d${n++}`, t, words[5], 0.2, 0.18));
  return out;
};
const DEMO = (): [string, LyricLine[], Manifest] => ['demo-shaped song', demoSong(), manifestOf(80, DEMO_SECTIONS)];
const SONGS = (): [string, LyricLine[], Manifest][] => [
  ...FAST().map(([song, given]) => [song, [...given], manifestOf(60)] as [string, LyricLine[], Manifest]),
  ['verse and a gap', [...verse(), line('late', 40, 'after a long gap'), line('late2', 41, 'and one more')], manifestOf(60)],
  ['verse in sections', verse(), manifestOf(60, [{ label: 'verse-1', from: 0, to: 18 }, { label: 'chorus-1', from: 18, to: 60 }])],
  DEMO(),
];

/** The frames (30 fps) over a song. */
const frames = (to: number) => Array.from({ length: Math.ceil(to * 30) + 1 }, (_, k) => k / 30);
/** The share of the region the drawn shape covers at t, on a 21 × 21 grid. */
const coverShare = (p: StylePlan, t: number) => {
  const now = liveAt(p, t).now;
  if (!now) return 0;
  const r = p.region;
  let n = 0;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) if (now.covers(r.x + 1 + ((r.width - 2) * i) / 20, r.y + 1 + ((r.height - 2) * j) / 20)) n++;
  return n / 441;
};
/** The frames where the picture's tone turns. */
const toneTurns = (want: (t: number) => PictureState | null, to: number) => {
  const out: number[] = [];
  let prev = want(0)?.tone ?? null;
  for (const t of frames(to)) {
    const now = want(t)?.tone ?? null;
    if (now !== prev) out.push(t);
    prev = now;
  }
  return out;
};
const hueStep = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): the tone turns only on a frame the shape covers (99.5 % or more of the region), at most 3 a second; the palette eases with no jumps; null outside the runs`, () => {
    for (const [song, lines, m] of SONGS()) {
      const end = m.audio.duration;
      const want = pictureOf(lines, options, m);
      assert.deepEqual(pictureProblems(want, -0.5, end - 1), [], song);
      for (let t = -1; t < end; t += 0.25) assert.ok(isPictureWant(want(t)), `${song}: not a picture want at ${t}`);
      const p = planOf(lines, options, REGION, m);
      const turns = toneTurns(want, end);
      for (let i = 0; i + 3 < turns.length; i++) assert.ok(turns[i + 3] - turns[i] >= 1 - 1e-6, `${song}: 4 tone turns within a second at ${turns[i].toFixed(2)}`);
      // every turn of the tone is on a frame the drawn shape covers the whole region on
      for (const t of turns) assert.ok(coverShare(p, t) >= 0.995, `${song}: the tone turns at ${t.toFixed(3)} s with ${(100 * coverShare(p, t)).toFixed(1)} % of the region covered`);
      // the palette never jumps between two frames: at most 40 degrees of hue and 0.15 of saturation a frame
      let prev = gradeAt(p.timing, 0);
      for (const t of frames(end)) {
        const g = gradeAt(p.timing, t);
        assert.ok(hueStep(prev.hue, g.hue) <= 40 && Math.abs(g.saturate - prev.saturate) <= 0.15, `${song}: the palette jumps at ${t.toFixed(3)} s`);
        prev = g;
      }
      // one new palette a wipe, each eased over a pass that keeps its shape (or the run's last, back to the picture), at most 3 starting in a second
      const eases = p.passes.filter(x => x.ease);
      for (const x of eases) assert.ok(x.geo || x.neu === null, `${song}: a palette eases in at ${x.s.toFixed(2)} under no shape`);
      for (let i = 0; i + 3 < eases.length; i++) assert.ok(eases[i + 3].ease![0] - eases[i].ease![0] >= 1 - 1e-6, `${song}: 4 palettes start within a second`);
      // null before the first line, after the last and across a gap of 2 s or more
      assert.equal(want(-0.5), null);
      assert.equal(want(end - 0.5), null, song);
      if (song === 'verse and a gap') for (const t of [32, 35, 38]) assert.equal(want(t), null, `${song}: a palette in the gap at ${t}`);
      // a screen's words always suit the picture under them: its tone is the picture's on every frame it shows
      p.units.forEach(u => {
        for (const t of frames(end)) if (t + 1e-4 >= u.from && t + 1e-4 < u.to) assert.equal(toneAt(p.timing, t), u.tone, `${song}: ${u.id} at ${t.toFixed(3)}`);
      });
    }
  });

test('shape-wipe: by default the tone turns only where a section starts (every 8 s or more with no sections); a new palette comes with most lines', () => {
  const [, lines, m] = DEMO();
  const p = planOf(lines, {}, REGION, m);
  const turns = toneTurns(pictureOf(lines, {}, m), 80).filter(t => toneAt(p.timing, t) !== null);
  assert.ok(turns.length >= 2, `${turns.length} tone turns on the demo-shaped song`);
  for (const t of turns) {
    const pass = p.passes.find(x => Math.abs(x.c - t) < 1e-3)!;
    const k = pass.neu!;
    const sc = p.timing.screens;
    // the first shaped arrival of its section
    assert.notEqual(sc[k].section, sc[k - 1].section === sc[k].section ? sc.slice(0, k).reverse().find(x => x.section !== sc[k].section)?.section ?? null : sc[k - 1].section, `a tone turn at ${t.toFixed(2)} inside a section`);
    assert.ok(DEMO_SECTIONS.some(s => t >= s.from - 0.3 && t - s.from < 4), `a tone turn at ${t.toFixed(2)} s, far from a section start`);
  }
  // with no sections: at least 8 s apart
  const plain = toneTurns(pictureOf(verse(), {}, manifestOf(60)), 60);
  for (let i = 1; i < plain.length; i++) assert.ok(plain[i] - plain[i - 1] >= 8 - 1e-6 || i === plain.length - 1, `tone turns ${plain[i - 1].toFixed(2)} and ${plain[i].toFixed(2)}`);
  // a new palette with most verse lines
  const v = planOf(verse(), {}, REGION, manifestOf(60));
  const arrivals = v.passes.filter(x => x.neu !== null);
  assert.ok(arrivals.filter(x => x.ease).length >= arrivals.length - 2, `${arrivals.filter(x => x.ease).length} of ${arrivals.length} lines bring a palette`);
  // 'lines' turns the tone with every palette, 'never' never; swap off keeps the palette
  const lt = planOf(verse(), { swap: { tone: 'lines' } }, REGION, manifestOf(60));
  assert.ok(lt.passes.filter(x => x.tone !== x.before && x.neu !== null).length >= 3);
  assert.equal(toneTurns(pictureOf(verse(), { swap: { tone: 'never' } }, manifestOf(60)), 60).length, 0);
  assert.equal(toneTurns(pictureOf(verse(), { swap: { tone: false } }, manifestOf(60)), 60).length, 0, 'tone: false is never');
  const off = planOf(verse(), { swap: { when: 'off' } }, REGION, manifestOf(60));
  assert.ok(off.passes.every(x => !x.ease || x.grade === 0), 'a palette with the swap off');
  // marked: a new palette only on the marked line (v2)
  const mk = planOf(verse(), { swap: { when: 'marked' } }, REGION, manifestOf(60));
  const eased = mk.passes.filter(x => x.ease && x.grade !== 0);
  assert.equal(eased.length, 1);
  assert.equal(mk.timing.screens[eased[0].neu!].id, 'v2');
});

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): the shape always shows against the picture it passes over: its colour, or a rim that reads on both tones`, () => {
    for (const [song, lines, m] of SONGS())
      for (const word of ['#ffffff', '#16130f']) {
        const colours = { word, hero: word };
        const p = planOf(lines, options, REGION, m);
        const fill = shapeColourOf(p.options, colours);
        for (const x of p.passes.filter(q => q.geo)) {
          const rim = rimOf(fill, p.options, [x.before, x.tone], colours, 960);
          for (const tone of [x.before, x.tone]) assert.ok(shapeShows(fill, rim, pictureLightness(tone, colours)), `${song} (words ${word}): the shape at ${x.s.toFixed(2)} vanishes on ${tone ?? 'the picture'}`);
        }
      }
    // the member colours that need it get a dark rim on a light picture and a light one on a dark picture
    assert.ok((lightness(rimOf('#ffffff', { rim: 'none', ink: DEFAULTS.ink }, ['light'], undefined, 960).colour!) ?? 1) < 0.3);
    assert.ok((lightness(rimOf('#111111', { rim: 'none', ink: DEFAULTS.ink }, ['dark'], undefined, 960).colour!) ?? 0) > 0.7);
    assert.equal(rimOf('#ff2e63', { rim: 'none', ink: DEFAULTS.ink }, ['light', 'dark'], undefined, 960).colour, null);
  });

/** When a word of screen i first shows clear of the shape (the whole word, nothing over it). */
const firstClear = (p: StylePlan, i: number): number => {
  const u = p.units[i];
  for (let t = u.from - 0.05; t < u.to + 0.05; t += 1 / 240) {
    const live = liveAt(p, t);
    const e = live.units.find(x => x.unit === u);
    if (!e || e.rise <= 0) continue;
    const clear = u.words.some(w => [0.08, 0.5, 0.92].every(fx => [0.2, 0.8].every(fy => !live.now?.covers(w.x + w.w * fx, w.y + e.dy + w.size * fy))));
    if (clear) return t;
  }
  return NaN;
};

for (const [name, options] of LOOKS)
  test(`shape-wipe (${name}): a line's first word is clear no more than 0.2 s after it is sung, the song's first line too`, () => {
    for (const [song, lines, m] of SONGS()) {
      const p = planOf(lines, options, REGION, m);
      p.units.forEach((u, i) => {
        const late = firstClear(p, i) - p.timing.screens[i].first;
        assert.ok(late <= 0.2 + 1 / 60, `${song}: ${u.id} first clear ${late.toFixed(3)} s after it is sung`);
      });
    }
  });

test('shape-wipe: big wipes use the room the caps leave: about 0.6 s on the demo-shaped verse', () => {
  const [, lines, m] = DEMO();
  const p = planOf(lines, {}, REGION, m);
  const big = p.passes.filter(x => x.geo && x.neu !== null && x.c > 16 && x.c < 46).map(x => x.d).sort((a, b) => a - b);
  assert.ok(big[Math.floor(big.length / 2)] >= 0.5, `median verse wipe ${big[Math.floor(big.length / 2)].toFixed(2)} s`);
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
