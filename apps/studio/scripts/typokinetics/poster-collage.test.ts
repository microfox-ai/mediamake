// poster-collage's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/poster-collage/options.ts';
import {
  AREA_CAP,
  boxesAt,
  FLOOR,
  LATE,
  MIN_LAYOUT,
  NEVER_JOIN,
  pinsOf,
  plan,
  RATIO,
  SETS,
  stagesAt,
  wordPose,
  type Layout,
  type StylePlan,
} from '../../src/typokinetics/poster-collage/plan.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// The default look is 1912000daa1b (giant cropped capitals, paper blocks, photo pieces, yellow, red and cream, cuts
// and pushes). Each other member's setting: one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 23bc5cf5f87f: a serif italic key word over condensed capitals, narrow columns, white, black and pink
  { layouts: 'editorial', palette: 'editorial' },
  // 07170a769197: one colour on dark, giant capitals only, no pictures
  { layouts: 'giant', palette: 'mono', pieces: false },
  // 29f4fa87c2ce: huge stacked capitals in black and white, small photo tiles
  { layouts: 'giant', palette: 'swiss' },
  // 6d102ca1ef8b: every handover a zoom through the key word
  { handover: 'zoom' },
  // fac5bdd45d7d: huge capitals pushed over each other by photo strips
  { layouts: 'giant', handover: 'push' },
  // f5e7b0c1e9ab: red and cream serif lines round a cut-out, pushed on
  { layouts: 'editorial', handover: 'push', sections: 'verse: red, chorus: cream' },
  // ab165e510871, b59a8388ac97, bcd08f35014d: a calm phrase on a paper card beside a piece of the picture, hard cuts
  { layouts: 'cards', handover: 'cut', columns: false },
];

// the giant copy of the key word is cropped by the region's edge on purpose, and a push or zoom takes the old layout
// off past it; every word is read whole inside the region (tested below)
conform('poster-collage', { plan, boxesAt, optionsOf, DEFAULTS }, { bleeds: true, variants: VARIANTS });

const LOOKS: [string, Record<string, unknown>][] = [['default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];
const FPS = 30;
const RIGHT: Region = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL: Region = { x: 810, y: 440, width: 300, height: 200 };
const TALL: Region = { x: 100, y: 40, width: 300, height: 1000 };
const manifestOf = (duration = 120, sections: { label: string; from: number; to: number }[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: [] }, sections, audio: { src: '', duration } }) as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = RIGHT, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const steps = (from: number, to: number, rate = 60) => Array.from({ length: Math.max(0, Math.round((to - from) * rate)) }, (_, i) => from + i / rate);

/** A verse at the demo's pace. */
const VERSE = [
  [16.04, 16.56, 'Glasses on,'],
  [16.56, 17.04, 'cape on,'],
  [17.04, 17.82, 'cross on a chain,'],
  [18.04, 18.84, 'someone in white'],
  [18.84, 19.82, 'in the middle of the rain,'],
  [19.98, 20.86, 'First day I met him,'],
  [20.86, 21.76, 'I threw down the bait,'],
  [21.96, 22.86, 'A lure for the hollows,'],
] as const;
const verse = () => VERSE.map(([a, b, text], i) => line(`v${i}`, a, b, text));
/** A fast verse: words 0.2 to 0.4 s apart. */
const fast = () => [line('f0', 2, 3.2, 'run run as fast as you can'), line('f1', 3.2, 4.0, 'catch me if you dare'), line('f2', 4.0, 5.6, 'over the hills and far away from here')];
/** Back to back: each next line starts 0.03 s after the last word, 0.12 s a word. */
const backToBack = () => {
  const out: LyricLine[] = [];
  let t = 2;
  ['the night is long', 'and the road is cold', 'we keep on going', 'till the morning comes', 'light the way', 'home'].forEach((text, i) => {
    const n = text.split(' ').length;
    out.push(line(`b${i}`, t, t + 0.12 * n, text));
    t += 0.12 * n + 0.03;
  });
  return out;
};
/** A chant of two-word lines 0.5 s apart. */
const chant = () => Array.from({ length: 8 }, (_, i) => line(`c${i}`, 10 + 0.5 * i, 10 + 0.5 * i + 0.4, ['draw it', 'hold it', 'aim it', 'loose it'][i % 4]));
/** 20 lines of `words` words each, `gap` seconds a word. */
const run = (gap: number, words: number) =>
  Array.from({ length: 20 }, (_, i) => {
    const t = 2 + i * gap * words;
    const pool = ['go', 'now', 'run', 'up', 'fly', 'high', 'hit', 'it'];
    return line(`r${i}`, t, t + gap * words - 0.02, Array.from({ length: words }, (_, w) => pool[(i + w) % pool.length]).join(' '));
  });
const CASES: [string, () => LyricLine[]][] = [
  ['the verse', verse],
  ['a fast verse', fast],
  ['back to back at 0.12 s a word', backToBack],
  ['a chant of two-word lines 0.5 s apart', chant],
];

/** Whether a layout is drawn whole at t: on its own (not passing), every word in, at full strength, still. */
const wholeAt = (p: StylePlan, l: Layout, t: number): boolean => {
  const stages = stagesAt(p, t);
  const s = stages.find(x => x.layout === l);
  if (!s || s.leaving || stages.length > 1 || s.scale !== 1 || s.dx !== 0 || s.dy !== 0 || s.alpha < 0.9) return false;
  return l.words.every(w => {
    const pose = wordPose(l, w, t);
    return !!pose && pose.alpha >= 0.9 && Math.abs(pose.dy) < 0.5 && Math.abs(pose.scale - 1) < 0.01;
  });
};
/** The longest stretch a layout is drawn whole, in seconds. */
const wholeFor = (p: StylePlan, l: Layout): number => {
  let best = 0;
  let run = 0;
  for (const t of steps(l.from - 0.05, l.to + 0.3, 120)) {
    run = wholeAt(p, l, t) ? run + 1 / 120 : 0;
    best = Math.max(best, run);
  }
  return best;
};
/** The first moment a layout's words are drawn. */
const firstDrawn = (p: StylePlan, l: Layout): number => {
  for (const t of steps(l.from - 0.5, l.to, 120)) if (stagesAt(p, t).some(s => s.layout === l) && boxesAt(p, t).length && l.words.some(w => !!wordPose(l, w, t))) return t;
  return Infinity;
};

for (const [look, options] of LOOKS) {
  test(`poster-collage ${look}: every word that is read sits whole inside the region whenever no layout is passing`, () => {
    for (const region of [RIGHT, SMALL, TALL])
      for (const [name, lines] of [...CASES, ['a 20-word line', () => [line('long', 1, 9, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty')]] as const]) {
        const p = planOf(lines(), options, region);
        for (const t of steps(0, 25, 20)) {
          if (stagesAt(p, t).some(s => s.leaving || s.dx !== 0 || s.dy !== 0 || s.scale !== 1)) continue;
          for (const b of boxesAt(p, t))
            assert.ok(
              b.x >= region.x - 0.5 && b.y >= region.y - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y + b.h <= region.y + region.height + 0.5,
              `${name}: "${b.text}" at ${t.toFixed(2)} s is outside ${JSON.stringify(region)}`,
            );
        }
      }
  });

  test(`poster-collage ${look}: every layout is whole for 0.25 s, no layout arrives under ${MIN_LAYOUT} s after the last, lateness within ${LATE} s`, () => {
    for (const [name, lines] of CASES) {
      const p = planOf(lines(), options);
      assert.ok(p.layouts.length, `${name}: no layouts`);
      p.layouts.forEach((l, k) => {
        assert.ok(wholeFor(p, l) >= 0.25 - 1 / 60, `${name}: layout ${k} ("${l.words.map(w => w.text).join(' ')}") is whole for ${wholeFor(p, l).toFixed(3)} s`);
        if (k) assert.ok(l.from - p.layouts[k - 1].from >= MIN_LAYOUT - 1e-6, `${name}: layout ${k} comes ${(l.from - p.layouts[k - 1].from).toFixed(2)} s after the one before`);
        const late = firstDrawn(p, l) - l.sung;
        assert.ok(late <= LATE + 1 / 60 && late >= -LATE - 1 / 60, `${name}: layout ${k} is drawn ${late.toFixed(3)} s from its first word`);
      });
    }
  });

  test(`poster-collage ${look}: over runs of 20 lines the lateness stays within ${LATE} s and never grows`, () => {
    const runs: [string, LyricLine[]][] = [
      ['a chant at 0.25 s', run(0.25, 2)],
      ['a chant at 0.3 s', run(0.3, 2)],
      ['one-word lines 0.2 s apart', run(0.2, 1)],
      ['one-word lines 0.3 s apart', run(0.3, 1)],
      ['lines at 0.12 s a word', run(0.12, 4)],
    ];
    for (const [name, lines] of runs) {
      const p = planOf(lines, options);
      const words = lines.flatMap(l => l.words);
      const lateness = p.layouts.map(l => firstDrawn(p, l) - l.sung);
      for (const [k, late] of lateness.entries()) assert.ok(late <= LATE + 1 / 60 && late >= -LATE - 1 / 60, `${name}: layout ${k} is ${late.toFixed(3)} s off`);
      assert.ok(lateness.at(-1)! <= lateness[Math.min(2, lateness.length - 1)] + 1 / 60, `${name}: the last layout is later than the third`);
      // a word is never joined across a pause of NEVER_JOIN or more
      for (const l of p.layouts) {
        const starts = words.filter(w => w.start >= l.from - 0.2 - 1e-6 && w.start < l.to).slice(0, l.words.length).map(w => w.start);
        for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] < NEVER_JOIN, `${name}: a layout takes words ${(starts[i] - starts[i - 1]).toFixed(2)} s apart`);
      }
    }
  });

  test(`poster-collage ${look}: sizes keep the floor and the contrast rule; blocks and pieces cover at most ${AREA_CAP * 100} % of the region`, () => {
    for (const region of [RIGHT, SMALL, TALL]) {
      const p = planOf(verse(), options, region);
      const S = Math.min(region.width, region.height);
      for (const l of p.layouts) {
        const sizes = l.words.map(w => w.size);
        assert.ok(Math.min(...sizes) >= FLOOR * S - 1e-6, `${l.template}: a word at ${Math.min(...sizes).toFixed(1)} px in a region of ${S}`);
        assert.ok(Math.max(...sizes) <= RATIO * Math.min(...sizes) + 1e-6, `${l.template}: sizes ${sizes.map(s => s.toFixed(0)).join(', ')}`);
        const inside = (b: { x: number; y: number; w: number; h: number }) =>
          Math.max(0, Math.min(b.x + b.w, region.x + region.width) - Math.max(b.x, region.x)) * Math.max(0, Math.min(b.y + b.h, region.y + region.height) - Math.max(b.y, region.y));
        const cover = [...l.blocks, ...l.pieces].reduce((s, b) => s + inside(b), 0);
        assert.ok(cover <= AREA_CAP * region.width * region.height + 1, `${l.template}: blocks and pieces cover ${((100 * cover) / (region.width * region.height)).toFixed(0)} %`);
      }
    }
  });
}

test('poster-collage: every line gets a new arrangement, never the one before, from at least 5 of the set', () => {
  const lines = Array.from({ length: 40 }, (_, i) => line(`l${i}`, 2 + i * 1.6, 3.2 + i * 1.6, ['the city sleeps tonight', 'we burn like paper', 'hold the line', 'every window holds a spark', 'run'][i % 5] + ` ${i}`));
  for (const set of Object.keys(SETS)) {
    const p = planOf(lines, { layouts: set });
    for (let k = 1; k < p.layouts.length; k++) assert.notEqual(p.layouts[k].template, p.layouts[k - 1].template, `${set}: layout ${k} repeats ${p.layouts[k].template}`);
    assert.ok(new Set(p.layouts.map(l => l.template)).size >= 5, `${set}: only ${[...new Set(p.layouts.map(l => l.template))].join(', ')}`);
  }
});

test('poster-collage: the key word is the marked word, else the longest; it is the biggest word or in its own face', () => {
  const p = planOf([line('a', 1, 2.2, 'we burn like paper', true, { htmlText: 'we <b>burn</b> like paper' }), line('b', 4, 4.9, 'the city sleeps')]);
  assert.equal(p.layouts[0].words.find(w => w.hero)!.text.toLowerCase(), 'burn');
  assert.equal(p.layouts[1].words.find(w => w.hero)!.text.toLowerCase(), 'sleeps');
  for (const l of planOf(verse()).layouts) {
    const h = l.words.find(w => w.hero)!;
    const others = l.words.filter(w => !w.hero);
    assert.ok(!others.length || others.some(w => w.face !== h.face) || others.every(w => w.size <= h.size + 1e-6) || l.template === 'stack' || l.template === 'column', `${l.template}: the key word stands out`);
  }
});

test('poster-collage: the palette swaps by section, a pinned section takes its swatch, and with no sections it swaps after a pause', () => {
  const lines = [line('a', 1, 2, 'first verse line'), line('b', 3.2, 4.2, 'second verse line'), line('c', 6, 7, 'the chorus comes'), line('d', 20, 21, 'after a long pause')];
  const sections = [
    { label: 'verse', from: 0, to: 5.5 },
    { label: 'chorus', from: 5.5, to: 12 },
    { label: 'verse-2', from: 12, to: 30 },
  ];
  const p = planOf(lines, {}, RIGHT, manifestOf(40, sections));
  const names = p.layouts.map(l => l.swatch.name);
  assert.deepEqual(names, ['yellow', 'yellow', 'red', 'yellow']);
  const pinned = planOf(lines, { sections: 'chorus: pink' }, RIGHT, manifestOf(40, sections));
  assert.equal(pinned.layouts[2].swatch.name, 'pink');
  assert.deepEqual(pinsOf('chorus: pink; verse = cream, bridge: nonsense'), { chorus: 'pink', verse: 'cream' });
  const bare = planOf(lines).layouts.map(l => l.swatch.name);
  assert.equal(bare[0], bare[1]);
  assert.notEqual(bare[3], bare[2], 'a pause of more than 2 s starts a new stanza');
  const everyLine = planOf(lines, { swap: 'line' }).layouts.map(l => l.swatch.name);
  assert.notEqual(everyLine[0], everyLine[1]);
});

test('poster-collage: pieces of the artwork come and go with the option; the columns never sit over the words', () => {
  const on = planOf(verse());
  assert.ok(on.layouts.some(l => l.pieces.length), 'no pieces at the default');
  assert.ok(on.layouts.some(l => l.columns.length), 'no columns at the default');
  assert.ok(planOf(verse(), { pieces: false }).layouts.every(l => !l.pieces.length));
  assert.ok(planOf(verse(), { columns: false }).layouts.every(l => !l.columns.length));
  for (const l of on.layouts)
    for (const c of l.columns)
      for (const w of l.words) assert.ok(c.x >= w.x + w.w - 0.5 || c.x + c.w <= w.x + 0.5, `a column at ${c.x.toFixed(0)} lies over "${w.text}"`);
});

test('poster-collage: the handover option is kept, and a layout after a pause comes in by a cut', () => {
  for (const h of ['cut', 'push', 'zoom'] as const) {
    const p = planOf(verse(), { handover: h });
    assert.ok(p.layouts.slice(1).some(l => l.handover === h), h);
    for (const l of p.layouts) assert.ok(l.handover === h || l.handover === 'cut');
  }
  const p = planOf([line('a', 1, 1.6, 'one line'), line('b', 8, 8.9, 'after a gap')], { handover: 'push' });
  assert.equal(p.layouts[1].handover, 'cut');
  const mixed = new Set(planOf(Array.from({ length: 20 }, (_, i) => line(`m${i}`, 1 + i, 1.9 + i, `line number ${i} here`))).layouts.map(l => l.handover));
  assert.ok(mixed.size >= 2, `the mixed default uses ${[...mixed].join(', ')}`);
});

test('poster-collage: the accent colour comes and goes at most 3 times in any second', () => {
  for (const lines of [run(0.2, 1), run(0.25, 2), chant()]) {
    const p = planOf(lines);
    const events = p.layouts.filter(l => l.accent).flatMap(l => [l.from, l.to]);
    for (const t of events) assert.ok(events.filter(x => x >= t - 1 + 1e-9 && x <= t + 1e-9).length <= 3, `accent changes crowd the second before ${t.toFixed(2)} s`);
  }
});

test('poster-collage: each look gives a different plan', () => {
  const seen = new Set<string>();
  for (const [, options] of LOOKS) {
    const p = planOf(verse(), options);
    seen.add(JSON.stringify(p.layouts.map(l => [l.template, l.handover, l.swatch.name, l.pieces.length, l.columns.length, l.words.map(w => w.face)])));
  }
  assert.equal(seen.size, LOOKS.length);
});
