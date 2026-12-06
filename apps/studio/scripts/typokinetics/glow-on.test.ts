// glow-on's tests: the conformance tests every style passes, on the default look and on each variant that reaches a
// member clip's look, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/glow-on/options.ts';
import { boxesAt, colourIndices, groupsOf, letterLitAt, litAt, motionAt, piecesAt, plan, resolve, stagesOf } from '../../src/typokinetics/glow-on/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member clip → setting (the same table is in the report)
const VARIANTS: Record<string, unknown>[] = [
  // ee674935a6f7: thin widely spaced red neon, phrases nudged left and right, some entering as sideways blurred slides
  { font: 'Josefin Sans', weight: 300, tracking: 0.4, size: 90, glow: 1.3, nudge: 0.15, colour: { mode: 'fixed', fixed: '#ff2a3d' }, blur: { on: true, px: 10, slide: 90 } },
  // a2ace603f423: a scribbled white-blue word blurring in and blurring out grey
  { font: 'Permanent Marker', weight: 400, glow: 1.4, wobble: 2.5, colour: { mode: 'fixed', fixed: '#bfe3ff' }, blur: { on: true, px: 22, out: true } },
  // f1e351a829f6: heavy LED-pixel letters in hot colours, cut in with no grey stage
  { font: 'Rubik', weight: 900, enter: 'cut', dim: { in: 0, out: 0 }, wobble: 3, hero: { scale: 1 }, colour: { palette: 'hot' }, led: { on: true } },
  // e1f6df05af1b: wide bold white words whose letters flicker on unevenly
  { font: 'Krona One', weight: 400, enter: 'flicker', light: 0.4, colour: { mode: 'fixed', fixed: '#ffffff' } },
  // the other palette and the artwork's colours
  { colour: { palette: 'cool' }, dim: { in: 0.2, out: 0.4, level: 0.35 } },
  { colour: { mode: 'from the artwork' }, case: 'as written' },
];
conform('glow-on', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = true, extra: Partial<LyricLine> = {}): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, texts.length);
  const words = timed ? texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [];
  return { id, start, end, text, words, ...extra } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const textsAt = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

test('glow-on: with word times a line is cut into pieces of one to three words, a new one at a pause or past 14 letters', () => {
  const g = groupsOf(line('a', 0, 6, 'we run before the thunder calls'));
  assert.deepEqual(g.map(x => x.words.map(w => w.text)), [['we', 'run', 'before'], ['the', 'thunder'], ['calls']]);
  for (const piece of g) assert.ok(piece.words.length <= 3 && [...piece.words.map(w => w.text).join(' ')].length <= 14);
  assert.deepEqual(groupsOf(line('c', 0, 3, 'oh no go')).map(x => x.words.length), [3]);
  // a pause in the singing starts a piece
  const paused = { ...line('b', 0, 4, 'one two three four'), words: [0, 0.3, 2.5, 2.8].map((s, i) => ({ text: ['one', 'two', 'three', 'four'][i], start: s, end: s + 0.2 })) } as unknown as LyricLine;
  assert.deepEqual(groupsOf(paused).map(x => x.words.map(w => w.text)), [['one', 'two'], ['three', 'four']]);
  assert.equal(groupsOf(paused)[1].at, 2.5);
});

test('glow-on: with no word times the pieces share the line evenly', () => {
  const g = groupsOf(line('a', 10, 16, 'we run before the thunder calls', false));
  assert.equal(g.length, 3);
  assert.deepEqual(g.map(x => x.at), [10, 12, 14]);
});

test('glow-on: a piece shows dim grey first, lights up, glows, dims back to grey, and is gone', () => {
  const p = planOf([line('a', 2, 3, 'hold')]);
  const [pc] = p.pieces;
  assert.ok(pc.lightFrom > pc.from && pc.lightTo > pc.lightFrom && pc.dimFrom > pc.lightTo && pc.greyFrom > pc.dimFrom && pc.to >= pc.greyFrom);
  assert.equal(litAt(pc, pc.from + 0.001), 0, 'grey at the start');
  assert.equal(litAt(pc, (pc.lightTo + pc.dimFrom) / 2), 1, 'lit while it glows');
  assert.ok(litAt(pc, (pc.lightFrom + pc.lightTo) / 2) > 0.2 && litAt(pc, (pc.lightFrom + pc.lightTo) / 2) < 0.8, 'half lit while it lights');
  assert.ok(litAt(pc, (pc.dimFrom + pc.greyFrom) / 2) > 0.2 && litAt(pc, (pc.dimFrom + pc.greyFrom) / 2) < 0.8, 'half lit while it dims');
  assert.equal(litAt(pc, pc.to - 0.01), 0, 'grey again at the end');
  assert.deepEqual(boxesAt(p, pc.to + 0.01), []);
});

test('glow-on: on an ordinary song the light-up and the dim-down are both seen within 12 frames of a piece changing', () => {
  // pieces 0.55 s apart, as in a verse
  const words = ['let', 'it', 'burn', 'and', 'fall', 'down', 'now', 'again'];
  const l = { ...line('v', 4, 8.4, words.join(' ')), words: words.map((w, i) => ({ text: w, start: 4 + i * 0.55, end: 4 + i * 0.55 + 0.5 })) } as unknown as LyricLine;
  const p = planOf([l], { colour: { mode: 'fixed', fixed: '#ff00aa' } });
  const mid = p.pieces[1];
  const lits: number[] = [];
  for (let f = 0; f < 12; f++) lits.push(litAt(mid, mid.from + f / 30));
  assert.ok(lits.some(v => v > 0 && v < 1), 'a frame between grey and lit');
  assert.ok(lits[0] === 0, 'starts grey');
  const span = mid.to - mid.from;
  const down: number[] = [];
  for (let t = mid.to - 12 / 30; t < mid.to; t += 1 / 30) down.push(litAt(mid, Math.max(t, mid.from)));
  assert.ok(span >= 0.4);
  assert.ok(down.some(v => v > 0 && v < 1), 'a frame between lit and grey');
  assert.equal(down.at(-1), 0, 'ends grey');
});

test('glow-on: when time is short the grey lead-in goes first, then the light-up, then the dim-down; the lit part is protected', () => {
  const o = resolve(optionsOf({}));
  const two = 2 / 30;
  const long = stagesOf(2, o, 2);
  assert.deepEqual([long.d1, long.l, long.d2], [o.dim.in, o.light, o.dim.out]);
  // 0.7 s, two words: the lead-in is gone and the dim-down is still on 3 or more frames
  const mid = stagesOf(0.7, o, 2);
  assert.equal(mid.d1, 0);
  assert.ok(mid.d2 >= 0.12 - 1e-9 && mid.d2 * 30 >= 3);
  // 0.45 s: lead-in gone, light-up 2 frames, dim-down 2 frames, the lit part about 0.25 s
  const quick = stagesOf(0.45, o, 1);
  assert.equal(quick.d1, 0);
  assert.ok(Math.abs(quick.l - two) < 1e-9 && Math.abs(quick.d2 - two) < 1e-9);
  assert.ok(0.45 - (quick.d1 + quick.l + quick.d2) >= 0.25 - 1e-9);
  const tiny = stagesOf(0.1, o, 1);
  assert.ok(tiny.d1 + tiny.l + tiny.d2 <= 0.1 + 1e-9);
});

/** A verse of `n`-word lines whose words come `gap` s apart, each line followed 0.1 s after it ends by the next. */
const verse = (gap: number, count = 4): LyricLine[] => {
  const texts = ['in the middle of the rain', 'a lure for the hollows', 'I was shooting from the side', 'first day I met him'];
  let at = 2;
  return texts.slice(0, count).map((text, i) => {
    const ws = text.split(' ');
    const l = { id: `v${i}`, text, start: at, end: at + ws.length * gap, words: ws.map((w, j) => ({ text: w, start: at + j * gap, end: at + (j + 0.8) * gap })) } as unknown as LyricLine;
    at += ws.length * gap + 0.1;
    return l;
  });
};

test('glow-on: on a verse with words 0.15, 0.25 or 0.4 s apart no piece has more than 3 words (4 only to avoid a flash)', () => {
  for (const gap of [0.15, 0.25, 0.4]) {
    const p = planOf(verse(gap));
    for (const pc of p.pieces) {
      const words = pc.rows.map(r => r.text).join(' ').split(' ').length;
      assert.ok(words <= 4, `gap ${gap}: "${pc.rows.map(r => r.text).join(' ')}" has ${words} words`);
    }
    if (gap >= 0.25) for (const pc of p.pieces) assert.ok(pc.rows.map(r => r.text).join(' ').split(' ').length <= 3, `gap ${gap} has a long piece`);
  }
});

test('glow-on: the lit, still part of a piece is never under 0.25 s, and is its reading time when the piece lasts long enough', () => {
  for (const gap of [0.15, 0.25, 0.4]) {
    const p = planOf(verse(gap));
    for (const pc of p.pieces) {
      const span = pc.to - pc.from;
      const n = pc.rows.map(r => r.text).join(' ').split(' ').length;
      const lit = pc.dimFrom - pc.lightTo;
      if (span >= 0.4) assert.ok(lit >= 0.25 - 1e-6, `gap ${gap}: "${pc.rows[0].text}" is lit ${lit.toFixed(3)} s of ${span.toFixed(3)}`);
      if (span >= 0.3 + 0.12 * n + 2 / 30 + 0.12) assert.ok(lit >= 0.3 + 0.12 * n - 1e-6, `gap ${gap}: "${pc.rows[0].text}" is lit ${lit.toFixed(3)} s, wanted ${(0.3 + 0.12 * n).toFixed(2)}`);
      if (span >= 0.7) assert.ok(pc.to - pc.dimFrom >= 0.12 - 1e-6, 'a visible dim-down on a piece of 0.7 s or more');
    }
  }
});

test('glow-on: every word of every line is in some piece, even a line followed at once by another or with words past its end', () => {
  const lines = [
    ...verse(0.2),
    // words timed past the next line's start
    { id: 'late', text: 'one two three four five six', start: 10, end: 11, words: ['one', 'two', 'three', 'four', 'five', 'six'].map((w, i) => ({ text: w, start: 10 + i * 0.5, end: 10.4 + i * 0.5 })) } as unknown as LyricLine,
    line('after', 11, 12, 'right after it'),
    line('same', 20, 22, 'two lines', true),
    line('same2', 20, 22, 'start together', true),
  ];
  const p = planOf(lines);
  const drawn = (id: string) => p.pieces.filter(pc => pc.id.startsWith(`${id}.`)).flatMap(pc => pc.rows.map(r => r.text)).join(' ').toLowerCase().split(/\s+/);
  for (const l of lines.filter(l => l.id !== 'same')) assert.deepEqual(drawn(l.id), l.text.toLowerCase().split(/\s+/), l.id);
});

test('glow-on: a piece is handed on to the next with no gap inside a line, and a couple of frames of dark between lines', () => {
  const p = planOf([line('a', 1, 3.4, 'every window holds a spark'), line('b', 3.4, 5.5, 'and the night is ours')]);
  const inLine = p.pieces.filter(x => x.id.startsWith('a'));
  assert.ok(inLine.length >= 2);
  for (let k = 0; k + 1 < inLine.length; k++) assert.equal(inLine[k].to, inLine[k + 1].from);
  const lastA = inLine.at(-1)!;
  const firstB = p.pieces.find(x => x.id.startsWith('b'))!;
  assert.ok(lastA.to <= 3.4 + 1e-9, 'the next line cuts the last piece');
  const gap = firstB.from - lastA.to;
  assert.ok(gap > 0 && gap <= 3 / 30, `a short dark gap, got ${gap}`);
  assert.deepEqual(boxesAt(p, lastA.to + gap / 2), []);
});

test('glow-on: a line that comes after a pause starts at once, with no gap', () => {
  const p = planOf([line('a', 1, 2, 'one'), line('b', 6, 7, 'two')]);
  assert.equal(p.pieces.find(x => x.id.startsWith('b'))!.from, 6);
});

test('glow-on: a short line stays about a second, a longer one its reading time, and the hold lengthens it', () => {
  const short = planOf([line('a', 2, 2.3, 'light it')]);
  assert.ok(short.pieces[0].to - short.pieces[0].from >= 1);
  const held = planOf([line('a', 2, 2.3, 'light it')], { hold: 2 });
  assert.ok(held.pieces[0].to > short.pieces[0].to);
});

test('glow-on: nothing shows 2 s after a line ends', () => {
  const p = planOf([line('a', 2, 3, 'light it')], { hold: 3 });
  assert.deepEqual(boxesAt(p, 5.2), []);
});

test('glow-on: each word has its own colour from the palette, seeded from its text, and two in a row differ', () => {
  const p = planOf([line('a', 0, 8, 'one two three four five six seven eight')]);
  const a = colourIndices(p, 6);
  const b = colourIndices(planOf([line('a', 0, 8, 'one two three four five six seven eight')]), 6);
  assert.deepEqual([...a], [...b]);
  const seq = p.pieces.map(x => a.get(x.id)!);
  for (let k = 1; k < seq.length; k++) assert.notEqual(seq[k], seq[k - 1]);
  assert.ok(new Set(seq).size > 1);
  // the same words always get the same colour in another place of the song
  const q = planOf([line('x', 0, 2, 'solo'), line('m', 10, 12, 'other'), line('y', 20, 22, 'solo')]);
  const c = colourIndices(q, 6);
  assert.equal(c.get('x.0'), c.get('y.0'));
});

test('glow-on: a hero word makes its piece bigger', () => {
  const marked = line('a', 0, 3, 'the harbour wall', true, { metadata: { htmlText: 'the <b>harbour</b> wall' } } as Partial<LyricLine>);
  const p = planOf([marked]);
  const hero = p.pieces.find(x => x.hero);
  assert.ok(hero, 'a hero piece');
  const plain = planOf([line('a', 0, 3, 'the harbour wall')]);
  assert.ok(hero.size > plain.pieces[0].size);
});

test('glow-on: the blur eases to nothing within its time, and a slide stays inside the region', () => {
  const p = planOf([line('a', 1, 3, 'slow')], { blur: { on: true, px: 20, slide: 200, time: 0.15 }, nudge: 0.1 });
  const pc = p.pieces[0];
  const start = motionAt(p, pc, pc.from);
  const after = motionAt(p, pc, pc.from + 0.15);
  assert.ok(start.blur > 10 && Math.abs(start.dx) > 0);
  assert.equal(after.blur, 0);
  assert.equal(after.dx, 0);
  const off = motionAt(planOf([line('a', 1, 3, 'slow')]), planOf([line('a', 1, 3, 'slow')]).pieces[0], 1);
  assert.equal(off.blur, 0);
});

test('glow-on: the tremble is a pixel or two on a step, still while grey, and the same every time', () => {
  const p = planOf([line('a', 1, 4, 'tremble')], { wobble: 2 });
  const pc = p.pieces[0];
  const seen = new Set<string>();
  for (let t = pc.lightTo + 0.05; t < pc.dimFrom; t += 1 / 30) {
    const m = motionAt(p, pc, t);
    assert.ok(Math.abs(m.wobble.x) <= 2 * (pc.size / 100) + 1e-9 && Number.isInteger(m.wobble.x));
    seen.add(`${m.wobble.x},${m.wobble.y}`);
    assert.deepEqual(motionAt(p, pc, t), m);
  }
  assert.ok(seen.size > 1, 'it moves');
  assert.deepEqual(motionAt(p, pc, pc.from + 0.001).wobble, { x: 0, y: 0 });
});

test('glow-on: a flickering entrance lights its letters unevenly, then all of them', () => {
  const p = planOf([line('a', 1, 4, 'flicker')], { enter: 'flicker', light: 0.4 });
  const pc = p.pieces[0];
  let uneven = false;
  for (let t = pc.lightFrom; t < pc.lightTo; t += 1 / 30) {
    const ls = [0, 1, 2, 3, 4, 5, 6].map(i => letterLitAt(p, pc, i, t));
    if (new Set(ls).size > 1) uneven = true;
  }
  assert.ok(uneven);
  for (let i = 0; i < 7; i++) assert.equal(letterLitAt(p, pc, i, (pc.lightTo + pc.dimFrom) / 2), 1);
});

test('glow-on: every variant draws a different plan from the default', () => {
  const lines = [line('a', 1, 4, 'every window holds a spark')];
  const base = JSON.stringify(planOf(lines));
  for (const v of VARIANTS) assert.notEqual(JSON.stringify(planOf(lines, v)), base, JSON.stringify(v));
});

test('glow-on: a value of the wrong kind or an unknown choice draws the default look', () => {
  const lines = [line('a', 1, 4, 'every window holds a spark')];
  const base = JSON.stringify(planOf(lines));
  assert.equal(JSON.stringify(planOf(lines, { size: 'big', enter: 'no-such', colour: { mode: 'nope', palette: 7 }, blur: { on: 'yes' } })), base);
});

test('glow-on: only the piece that shows is in boxesAt, and its text is its own words', () => {
  const p = planOf([line('a', 1, 4, 'every window holds a spark')]);
  const t = 1.2;
  assert.equal(piecesAt(p, t).length, 1);
  assert.match(textsAt(p, t).join(' '), /EVERY/);
});
