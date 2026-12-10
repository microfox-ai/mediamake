// glyph-morph's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/glyph-morph/options.ts';
import {
  boxesAt,
  captionAt,
  captionWholeAt,
  clusters,
  dotsOf,
  firstLetter,
  GLYPH_MIN,
  inkOf,
  LATE,
  LETTER_EARLY,
  LETTER_LATE,
  MAX_CHANGES,
  legible,
  lookAt,
  markedAt,
  PART_MARGIN,
  plan,
  STEP_MIN,
  WHOLE,
  type Ink,
  type StylePlan,
} from '../../src/typokinetics/glyph-morph/plan.ts';
import { rng } from '../../src/typokinetics/random.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { TextBox } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (ceede06d8206's orange letter sliced, barred and dotted
// beside a small caption is the default): one a row of the member → setting table in the report.
const VARIANTS: Record<string, unknown>[] = [
  // 013cedb3966c: a retro script word eroding into drops and dots from the middle out, then regrowing
  { morph: 'erode', font: 'Lobster', caps: false, palette: 'cream' },
  // 34a400b8587b: a poster system, giant letters and shapes with a palette swap each time
  { palette: 'poster' },
  // 7e3e556723f4: one script monogram held through many treatments (shadow, stripes, outline, dots), pink palette
  { giant: 'line', morph: 'treatments', font: 'Lobster', caps: false, palette: 'pink' },
  // 43e4d397c75f: blocky pixel letters growing out of a pixel seed and shrinking back into it
  { morph: 'pixel', font: 'Silkscreen', palette: 'cream' },
  // 63d3692360eb: a letter turned into topographic contour rings
  { morph: 'contour' },
  // 577fb0d71d16: letters built of turning slices, a new palette each letter
  { morph: 'slices', palette: 'spectrum' },
];
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

conform('glyph-morph', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const FRAME = 1 / FPS;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration: number, beats: number[] = [], lyrics: LyricLine[] = []): Manifest =>
  ({ lyrics, sections: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, audio: { src: '', duration } }) as unknown as Manifest;
/** A line from given word starts (each word sung until the next). */
const sung = (id: string, starts: number[], texts: string[], last = 0.25, metadata?: Record<string, unknown>): LyricLine => {
  const words = starts.map((s, i) => ({ text: texts[i], start: s, end: i + 1 < starts.length ? starts[i + 1] : s + last }));
  return { id, start: starts[0], end: words.at(-1)!.end, text: texts.join(' '), words, ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, manifest = manifestOf(200), region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
/** The demo's song, when this computer has it (the owner's workspace): its words are never copied here, only read. */
const DEMO = path.join(os.homedir(), 'MediaMake', 'projects', 'typo-comet-streak', 'manifest.json');
const demo = fs.existsSync(DEMO) ? (JSON.parse(fs.readFileSync(DEMO, 'utf8')) as Manifest) : null;
const WORDS = 'fire rain wall night storm light dark run hold fast break stone glass blood cold gold wave burn rise fall'.split(' ');

// the fast cases of the craft notes, each a run of 20 lines
const FAST: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const r = rng(7);
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 4 }, () => {
        const s = t;
        t += 0.2 + 0.2 * r();
        return s;
      });
      return sung(`v${i}`, starts, starts.map((_, k) => WORDS[(i + k) % WORDS.length]), 0.3);
    });
  })(),
  'back-to-back lines at 0.12 s a word': (() => {
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const starts = Array.from({ length: 5 }, (_, k) => t + k * 0.12);
      t = starts[4] + 0.12 + 0.03;
      return sung(`b${i}`, starts, starts.map((_, k) => WORDS[(i * 5 + k) % WORDS.length]), 0.12);
    });
  })(),
  'a chant of two-word lines, words 0.25 s apart': Array.from({ length: 20 }, (_, i) => sung(`c${i}`, [1 + i * 0.5, 1.25 + i * 0.5], [WORDS[i], 'it'])),
  'a chant of two-word lines, words 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`d${i}`, [1 + i * 0.6, 1.3 + i * 0.6], [WORDS[i], 'now'], 0.3)),
  'one-word lines 0.2 s apart': Array.from({ length: 20 }, (_, i) => sung(`o${i}`, [1 + i * 0.2], [WORDS[i]], 0.2)),
  'one-word lines 0.3 s apart': Array.from({ length: 20 }, (_, i) => sung(`p${i}`, [1 + i * 0.3], [WORDS[i]], 0.3)),
  'a word every 0.15 s': [sung('q', Array.from({ length: 16 }, (_, k) => 1 + k * 0.15), Array.from({ length: 16 }, (_, k) => WORDS[k]), 0.15)],
  'an ordinary verse (lines 0.55 to 1.2 s apart)': (() => {
    const r = rng(3);
    let t = 1;
    return Array.from({ length: 20 }, (_, i) => {
      const n = 2 + Math.floor(r() * 4);
      const gap = (0.55 + r() * 0.65) / n;
      const starts = Array.from({ length: n }, (_, k) => t + k * gap);
      t = starts.at(-1)! + gap;
      return sung(`n${i}`, starts, starts.map((_, k) => WORDS[(i * 3 + k) % WORDS.length]), gap);
    });
  })(),
};
const endOf = (lines: LyricLine[]) => Math.max(...lines.map(l => l.end)) + 3;

/** Changes in any one second of a list of moments, at most. */
const mostInASecond = (times: number[]) => {
  let most = 0;
  for (let a = 0, b = 0; a < times.length; a++) {
    while (b < times.length && times[b] < times[a] + 1 - 1e-9) b++;
    most = Math.max(most, b - a);
  }
  return most;
};

/** Each caption read frame by frame: its first drawn frame and its longest run of frames whole. */
const drawnCaptions = (p: StylePlan, from: number, to: number) => {
  const seen = new Map<string, { first: number; whole: number; run: number }>();
  for (const t of frames(from, to)) {
    const c = captionAt(p, t);
    if (!c) continue;
    const d = seen.get(c.screen.id) ?? { first: t, whole: 0, run: 0 };
    d.run = captionWholeAt(p, t) ? d.run + FRAME : 0;
    d.whole = Math.max(d.whole, d.run);
    seen.set(c.screen.id, d);
  }
  return seen;
};

const overlapArea = (a: TextBox, b: TextBox) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

for (const look of LOOKS) {
  const name = JSON.stringify(look);
  test(`glyph-morph ${name}: on the fast cases each caption comes on time (0.2 s either way), is whole 0.25 s, and the run never drifts late`, () => {
    for (const [what, lines] of Object.entries(FAST)) {
      const p = planOf(lines, look);
      const seen = drawnCaptions(p, 0, endOf(lines));
      const late: number[] = [];
      for (const s of p.screens) {
        const d = seen.get(s.id);
        assert.ok(d, `${what}: caption "${s.words.map(w => w.text).join(' ')}" is never drawn`);
        const at = s.words[0].at;
        late.push(d.first - at);
        assert.ok(d.first - at <= LATE + FRAME + 1e-6, `${what}: "${s.words[0].text}" drawn ${(d.first - at).toFixed(3)} s after it is sung`);
        assert.ok(at - d.first <= 0.2 + 1e-6, `${what}: "${s.words[0].text}" drawn ${(at - d.first).toFixed(3)} s before it is sung`);
        assert.ok(d.whole >= WHOLE - FRAME - 1e-6, `${what}: "${s.words.map(w => w.text).join(' ')}" whole only ${d.whole.toFixed(3)} s`);
        // a joined line is never drawn more than 0.4 s before it is sung, nor 0.5 s or more after the word before
        for (let i = 1; i < s.words.length; i++)
          if (s.words[i].line !== s.words[i - 1].line) {
            assert.ok(s.words[i].at - s.from <= 0.4 + 1e-6, `${what}: "${s.words[i].text}" joined ${(s.words[i].at - s.from).toFixed(2)} s early`);
            assert.ok(s.words[i].at - s.words[i - 1].at < 0.5, `${what}: "${s.words[i].text}" joined across a pause`);
          }
      }
      if (late.length >= 3) assert.ok(late.at(-1)! <= late[2] + FRAME + 1e-6, `${what}: the run drifts late (${late.at(-1)!.toFixed(3)} s at its end)`);
    }
  });

  test(`glyph-morph ${name}: the giant letter, its colour and the marked words change at most 3 times a second; one letter at a time, handed over in 0.15 to 0.3 s`, () => {
    for (const [what, lines] of Object.entries({ ...FAST, demo: demo?.lyrics ?? [] })) {
      if (!lines.length) continue;
      const p = planOf(lines, look, manifestOf(endOf(lines), demo && what === 'demo' ? demo.beats.list.map(b => b.t) : []));
      const g = p.glyphs;
      assert.ok(mostInASecond(g.map(x => x.from)) <= 3, `${what}: the giant letter changes more than 3 times a second`);
      const colourChanges = g.filter((x, i) => i > 0 && x.colour !== g[i - 1].colour).map(x => x.from);
      assert.ok(mostInASecond(colourChanges) <= 3, `${what}: the colour changes more than 3 times a second`);
      // marks: a change of the marked words within one caption
      const markChanges = p.marks.filter((m, i) => i > 0 && p.marks[i - 1].screen === m.screen).map(m => m.from);
      assert.ok(mostInASecond(markChanges) <= 3, `${what}: the marked words change more than 3 times a second`);
      for (const x of g) {
        for (let i = 1; i < x.steps.length; i++) assert.ok(x.steps[i].at - x.steps[i - 1].at >= STEP_MIN - 1e-6, `${what}: morph steps closer than ${STEP_MIN} s`);
        assert.ok(x.from + x.enter <= x.to - x.exit + 1e-6, `${what}: ${x.text} grows and dissolves at once`);
      }
      for (let i = 0; i + 1 < g.length; i++) {
        assert.ok(g[i].to <= g[i + 1].from + 1e-9, `${what}: two letters at once`);
        if (Math.abs(g[i].to - g[i + 1].from) < 1e-6) {
          const hand = g[i].exit + g[i + 1].enter;
          assert.ok(hand <= 0.3 + 1e-6, `${what}: a handover takes ${hand.toFixed(3)} s`);
          if (g[i].to - g[i].from >= GLYPH_MIN && g[i + 1].to - g[i + 1].from >= GLYPH_MIN) assert.ok(hand >= 0.15 - 1e-6, `${what}: a handover takes ${hand.toFixed(3)} s`);
        }
      }
      // the letter never covers the caption
      for (const t of frames(0, endOf(lines)).filter((_, i) => i % 3 === 0)) {
        const l = lookAt(p, t);
        const boxes = boxesAt(p, t);
        if (!l || boxes.length < 2) continue;
        const [giant, ...rows] = boxes;
        for (const r of rows) assert.equal(overlapArea(giant, r), 0, `${what}: the letter covers the caption at ${t.toFixed(2)} s`);
      }
    }
  });
}

test('glyph-morph: the caption is clearly above the size floor, and its band is kept free of the giant letter', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }]) {
    const p = planOf([sung('a', [1, 1.4, 1.8], ['hold', 'the', 'line'])], {}, manifestOf(10), region);
    const short = Math.min(region.width, region.height);
    assert.ok(p.screens[0].size >= 1.25 * 0.045 * short, `caption ${p.screens[0].size.toFixed(1)} px`);
    const g = p.glyphs[0];
    // the letter's ink (not its em box: the tests below take each font's real ink) stops above the band
    assert.ok(g.ink.y + g.ink.h <= p.geo.band!.y + 1e-6, 'the letter reaches into the caption band');
    assert.ok(g.size > 0.6 * (region.height - 2 * p.geo.edge - p.geo.band!.h), 'the letter is not giant');
  }
});

test('glyph-morph: the giant letter is the first letter of the key word: a marked word, else the longest, never a mark alone', () => {
  assert.equal(planOf([sung('a', [1], ['night'])]).glyphs[0].text, 'N');
  // the longest word of a run
  assert.equal(planOf([sung('a', [1, 1.1, 1.2], ['in', 'the', 'thunder'])]).glyphs[0].text, 'T');
  assert.equal(planOf([sung('a', [1, 1.1, 1.2], ['in', 'the', 'thunder'])], { pick: 'first' }).glyphs[0].text, 'I');
  // a marked word wins
  assert.equal(planOf([sung('a', [1, 1.1, 1.2], ['run', 'tonight', 'now'], 0.3, { htmlText: '<b>run</b> tonight now' })]).glyphs[0].text, 'R');
  // numbers and marks: a digit is a letter, a mark alone never is
  assert.equal(planOf([sung('a', [1, 1.1], ['—', '42!'])]).glyphs[0].text, '4');
  assert.equal(firstLetter('...'), null);
  const marks = planOf([sung('a', [1, 1.2], ['!!!', '...'])]);
  assert.equal(marks.glyphs.length, 0, 'a mark became the giant letter');
  assert.ok(boxesAt(marks, 1.5).some(b => b.text === '!!! ...'), 'the caption of a line of marks still shows');
  // caps off keeps the letter as written; ß stays one letter
  assert.equal(planOf([sung('a', [1], ['night'])], { caps: false }).glyphs[0].text, 'n');
  assert.equal(planOf([sung('a', [1], ['ßeta'])]).glyphs[0].text, 'ß');
});

test('glyph-morph: Telugu and Japanese: the giant letter is a whole cluster, never half a conjunct; the caption whole', () => {
  for (const word of ['క్షమ', 'స్నేహం', 'శ్రీ']) {
    const g = planOf([sung('a', [1], [word])]).glyphs[0];
    assert.ok(word.startsWith(g.text) && g.text.length > 1, `${word}: the letter is ${g.text}`);
    assert.ok(!/[్]$/.test(g.text), `${word}: the letter ends with a virama`);
  }
  assert.deepEqual(clusters('క్షమ'), ['క్ష', 'మ']);
  const ja = planOf([sung('a', [1, 1.5], ['心', 'ことば'])]);
  assert.ok(['心', 'こ'].includes(ja.glyphs[0].text));
  assert.ok(boxesAt(ja, 1.6).some(b => b.text === '心 ことば'));
});

test('glyph-morph: one letter, an empty line, a 20-word line, a very long word', () => {
  const one = planOf([sung('a', [1], ['a'])]);
  assert.equal(one.glyphs[0].text, 'A');
  assert.ok(boxesAt(one, 1.5).length === 2);
  const empty = planOf([{ id: 'e', start: 1, end: 2, text: '   ', words: [] } as unknown as LyricLine, sung('b', [3], ['after'])]);
  assert.deepEqual(boxesAt(empty, 1.5), []);
  const small = { x: 0, y: 0, width: 300, height: 200 };
  const long = planOf([sung('l', Array.from({ length: 20 }, (_, i) => 1 + i * 0.4), Array.from({ length: 20 }, (_, i) => WORDS[i]))], {}, manifestOf(20), small);
  assert.ok(long.screens.length > 1, 'a 20-word line is cut into phrases');
  for (const s of long.screens) assert.ok(s.rows.length <= 2 && s.rows.every(r => r.x + r.w <= small.width + 0.5));
  const word = 'Supercalifragilisticexpialidocious';
  const big = planOf([sung('w', [1], [word])], {}, manifestOf(10), small);
  assert.equal(big.glyphs[0].text, 'S');
  for (const b of boxesAt(big, 1.5)) assert.ok(b.x >= -0.5 && b.x + b.w <= small.width + 0.5, `"${b.text}" leaves the region`);
});

test('glyph-morph: a slow line with 2 s gaps keeps morphing slowly: nothing frozen, nothing gone early', () => {
  const line = sung('s', [1, 3, 5, 7], ['slow', 'and', 'steady', 'heart'], 1.5);
  for (const look of LOOKS) {
    const p = planOf([line], look);
    for (const t of frames(1, 8.4)) assert.ok(captionAt(p, t), `${JSON.stringify(look)}: the caption is gone at ${t.toFixed(2)} s`);
    // the shapes keep coming: no hold of more than about a second without a morph step
    for (const g of p.glyphs) {
      const marks = [g.from + g.enter, ...g.steps.map(s => s.at), g.to - g.exit];
      for (let i = 1; i < marks.length; i++) assert.ok(marks[i] - marks[i - 1] <= 1.05, `${JSON.stringify(look)}: ${g.text} holds still ${(marks[i] - marks[i - 1]).toFixed(2)} s`);
    }
    // and the letter reads as a letter for most of it
    const reads = frames(1, 8).filter(t => legible(lookAt(p, t))).length / frames(1, 8).length;
    assert.ok(reads > 0.6, `${JSON.stringify(look)}: the letter reads only ${(reads * 100).toFixed(0)} % of the time`);
  }
});

test('glyph-morph: with beats the morph steps land on beats; with none the word times drive them', () => {
  const line = sung('a', [1, 1.6, 2.2, 2.8], ['every', 'window', 'holds', 'light'], 1.2);
  const beats = Array.from({ length: 20 }, (_, i) => 0.25 + i * 0.5);
  const p = planOf([line], { giant: 'line' }, manifestOf(10, beats));
  const steps = p.glyphs.flatMap(g => g.steps);
  assert.ok(steps.length >= 2);
  for (const s of steps) assert.ok(beats.some(b => Math.abs(b - s.at) < 1e-6), `a step at ${s.at.toFixed(2)} s is off the beat`);
  const plain = planOf([line], { giant: 'line' }, manifestOf(10));
  assert.ok(plain.glyphs[0].steps.length >= 2, 'with no beats it still morphs');
});

test('glyph-morph: a letter grows from bars or dots and dissolves into them; the next one grows out of the same', () => {
  const p = planOf([sung('a', [1, 1.6, 2.2], ['storm', 'rain', 'night'], 0.5)], { palette: 'poster' });
  const [a, b] = p.glyphs;
  // just after it starts: barely there; whole once grown
  const early = lookAt(p, a.from + 0.02)!;
  assert.ok(!legible(early), 'the first letter shows whole at once');
  assert.ok(legible(lookAt(p, a.from + a.enter + 0.02)), 'the letter is not whole once grown');
  // at the handover the old one dissolves the way the new one grows
  assert.equal(a.exitMode, b.enterMode);
  const mid = lookAt(p, a.to - 0.01)!;
  assert.ok(!legible(mid), 'the old letter still reads at the handover');
  // dots: all gone at full erosion, all there at none
  assert.equal(dotsOf(a, 1).length, 0);
  assert.ok(dotsOf(a, 0).length > 50);
  // a new colour each letter with the poster palette, one colour with the orange one
  assert.notEqual(a.colour, b.colour);
  assert.ok(planOf([sung('a', [1, 1.6, 2.2], ['storm', 'rain', 'night'], 0.5)]).glyphs.every(g => g.colour === 0));
});

test('glyph-morph: the marked words are the run the letter comes from', () => {
  const p = planOf([sung('a', [1, 1.5, 2, 2.5], ['under', 'the', 'falling', 'stars'], 0.5)]);
  const g = p.glyphs.find(x => 1.6 >= x.from && 1.6 < x.to)!;
  const marked = [...markedAt(p, 1.6)].map(n => p.screens[0].words[n].text);
  assert.ok(marked.length && marked.some(w => w.toUpperCase().startsWith(g.text)), `marked ${marked.join(' ')}, letter ${g.text}`);
});

test('glyph-morph: each member variant gives a plan of its own', () => {
  const lines = FAST['an ordinary verse (lines 0.55 to 1.2 s apart)'];
  const seen = new Set<string>();
  for (const look of LOOKS) {
    const p = planOf(lines, look);
    const sig = JSON.stringify([p.glyphs.map(g => [g.text, g.colour, g.enterMode, g.square, g.steps.map(s => s.kind)]), p.o.font]);
    assert.ok(!seen.has(sig), `${JSON.stringify(look)} plans like another look`);
    seen.add(sig);
  }
});

test("glyph-morph: in a score, a part's last unit is gone before another part's next line can start, and never before its last word is whole for 0.25 s", { skip: !demo }, () => {
  for (const base of [{}, { hold: 0 }, { hold: 3 }, { giant: 'line', morph: 'treatments' }]) {
    const scores = [
      { default: ['glyph-morph', base], chorus: ['glyph-morph', { ...base, palette: 'poster' }] },
      { default: ['glyph-morph', base], verse: ['glyph-morph', { ...base, morph: 'erode' }], chant: ['glyph-morph', { ...base, morph: 'pixel' }] },
    ] as unknown as Parameters<typeof splitByScore>[2][];
    for (const score of scores) {
      const parts = splitByScore(demo!.lyrics, demo!.sections, score, ['glyph-morph']);
      assert.ok(parts.length >= 2);
      const plans = parts.map(part => planOf(part.lines, part.options, demo!));
      const what = JSON.stringify(score);
      plans.forEach((p, i) => {
        p.screens.forEach((s, k) => {
          const lastAt = Math.max(...s.words.map(w => w.at));
          // a caption the next one takes over was whole from its start; the last of a stretch stays for its last word
          const handed = p.screens[k + 1] && Math.abs(p.screens[k + 1].from - s.to) < 1e-6;
          if (handed) assert.ok(s.to - s.wholeAt >= WHOLE - 1e-6, `${what}: a caption is whole only ${(s.to - s.wholeAt).toFixed(3)} s`);
          else assert.ok(s.exitFrom - Math.max(s.wholeAt, lastAt) >= WHOLE - 1e-6 || s.to >= demo!.audio.duration - 2 * FRAME, `${what}: a caption goes ${(s.exitFrom - lastAt).toFixed(3)} s after its last word`);
          const lastLine = Math.max(...s.lines.map(id => parts[i].lines.find(l => l.id === id)!.start));
          const next = Math.min(...parts.filter((_, j) => j !== i).flatMap(q => q.lines.map(l => l.start)).filter(t => t > lastLine + 1e-6));
          if (Number.isFinite(next) && next - PART_MARGIN - FRAME > Math.max(s.wholeAt, lastAt) + WHOLE + FRAME)
            assert.ok(s.to <= next - PART_MARGIN - FRAME + 1e-6, `${what}: a caption stays to ${s.to.toFixed(3)} s, another part's line starts at ${next.toFixed(3)} s`);
        });
        // the giant letter goes with its caption
        for (const g of p.glyphs) assert.ok(p.screens.some(s => g.to <= s.to + 1e-6 && g.to > s.from), `${what}: a letter outlives its caption`);
      });
      // no two parts drawn at once for more than 2 frames
      let both = 0;
      for (const t of frames(0, demo!.audio.duration)) {
        const lit = plans.filter(p => boxesAt(p, t).length).length;
        both = lit > 1 ? both + 1 : 0;
        assert.ok(both <= 2, `${what}: two parts drawn at once at ${t.toFixed(3)} s`);
      }
    }
  }
});

test('glyph-morph: no word times: a line is spread over its time and the letter still changes under 3 times a second', () => {
  const lines = [{ id: 'n', start: 1, end: 3, text: 'one two three four five six seven eight', words: [] } as unknown as LyricLine];
  const p = planOf(lines);
  assert.ok(p.glyphs.length >= 2 && p.glyphs.length <= 7);
  for (const t of frames(1.1, 3)) assert.ok(captionAt(p, t));
});

// --- fix round 1 ---

/** Every frame's change of the giant letter: a new letter, or a new morph step of it (where it starts). */
const drawnChanges = (p: StylePlan, from: number, to: number) => {
  const out: number[] = [];
  let was = '';
  for (const t of frames(from, to)) {
    const l = lookAt(p, t);
    if (!l) continue;
    const step = l.glyph.steps.filter(s => s.at <= t + 1e-9).length;
    const sig = `${l.glyph.id}|${step}`;
    if (sig !== was) out.push(t);
    was = sig;
  }
  return out;
};
const VERSES: Record<string, { lines: LyricLine[]; beats: number[]; from: number; to: number }> = {
  'the ordinary verse': { lines: FAST['an ordinary verse (lines 0.55 to 1.2 s apart)'], beats: [], from: 0, to: 60 },
  ...(demo ? { 'the demo verse': { lines: demo.lyrics, beats: demo.beats.list.map(b => b.t), from: 13.5, to: 40 } } : {}),
};

for (const look of LOOKS) {
  const name = JSON.stringify(look);
  test(`glyph-morph ${name}: on drawn frames only the word that gave the letter is in the key colour, while that letter is up, and none on a one-word caption`, () => {
    for (const [what, lines] of Object.entries({ ...FAST, demo: demo?.lyrics ?? [] })) {
      if (!lines.length) continue;
      const p = planOf(lines, look, manifestOf(endOf(lines)));
      for (const t of frames(0, endOf(lines))) {
        const marked = [...markedAt(p, t)];
        const c = captionAt(p, t);
        const l = lookAt(p, t);
        assert.ok(marked.length <= 1, `${what}: ${marked.length} words coloured at ${t.toFixed(2)} s`);
        if (!marked.length) continue;
        assert.ok(c && l, `${what}: a word coloured with no letter up at ${t.toFixed(2)} s`);
        assert.ok(c.screen.words.length > 1, `${what}: a one-word caption coloured at ${t.toFixed(2)} s`);
        assert.equal(l.glyph.key.screen, c.index, `${what}: a word of another caption coloured`);
        assert.equal(marked[0], l.glyph.key.word, `${what}: a word that did not give the letter is coloured`);
        const letter = firstLetter(c.screen.words[marked[0]].text)!;
        assert.equal(l.glyph.text.toLowerCase(), letter.toLowerCase(), `${what}: "${c.screen.words[marked[0]].text}" coloured under ${l.glyph.text}`);
      }
    }
  });

  test(`glyph-morph ${name}: letter starts and morph steps together come at most 3 in any second (drawn frames), on the verse, the chants and a word every 0.15 s`, () => {
    const cases = {
      ...Object.fromEntries(Object.entries(VERSES).map(([k, v]) => [k, v])),
      chant25: { lines: FAST['a chant of two-word lines, words 0.25 s apart'], beats: [], from: 0, to: 30 },
      chant3: { lines: FAST['a chant of two-word lines, words 0.3 s apart'], beats: [], from: 0, to: 30 },
      fast15: { lines: FAST['a word every 0.15 s'], beats: [], from: 0, to: 10 },
      demo: demo ? { lines: demo.lyrics, beats: demo.beats.list.map(b => b.t), from: 0, to: endOf(demo.lyrics) } : null,
    };
    for (const [what, c] of Object.entries(cases)) {
      if (!c) continue;
      const p = planOf(c.lines, look, manifestOf(endOf(c.lines), c.beats));
      const most = mostInASecond(drawnChanges(p, 0, endOf(c.lines)));
      assert.ok(most <= MAX_CHANGES, `${what}: ${most} letter starts and morph steps in one second`);
    }
  });

  test(`glyph-morph ${name}: the letter is that of a word sung while it is up, shown at most 0.4 s before the word and at most 0.2 s after`, () => {
    for (const [what, lines] of Object.entries({ ...FAST, demo: demo?.lyrics ?? [] })) {
      if (!lines.length) continue;
      const p = planOf(lines, look, manifestOf(endOf(lines)));
      const first = new Map<string, number>();
      for (const t of frames(0, endOf(lines))) {
        const l = lookAt(p, t);
        if (l && !first.has(l.glyph.id)) first.set(l.glyph.id, t);
      }
      for (const g of p.glyphs) {
        const w = p.screens[g.key.screen].words[g.key.word];
        const shown = first.get(g.id);
        assert.ok(shown !== undefined, `${what}: ${g.text} is never drawn`);
        assert.equal(g.text.toLowerCase(), firstLetter(w.text)!.toLowerCase(), `${what}: ${g.text} from "${w.text}"`);
        assert.ok(w.at - shown <= LETTER_EARLY + 1e-6, `${what}: ${g.text} shown ${(w.at - shown).toFixed(2)} s before "${w.text}"`);
        assert.ok(shown - w.at <= LETTER_LATE + FRAME + 1e-6, `${what}: ${g.text} shown ${(shown - w.at).toFixed(2)} s after "${w.text}"`);
        assert.ok(w.at < g.to, `${what}: "${w.text}" is sung after its letter is gone`);
      }
    }
  });

  test(`glyph-morph ${name}: on the verse each letter lives at least about 0.75 s (drawn frames) and morphs through one full shape`, () => {
    for (const [what, v] of Object.entries(VERSES)) {
      const p = planOf(v.lines, look, manifestOf(endOf(v.lines), v.beats));
      const life = new Map<string, number>();
      for (const t of frames(v.from, v.to)) {
        const l = lookAt(p, t);
        if (l) life.set(l.glyph.id, (life.get(l.glyph.id) ?? 0) + FRAME);
      }
      // since fix round 2 a letter lives inside its word's caption: GLYPH_MIN holds where that caption is long enough
      const captionOf = (g: (typeof p.glyphs)[number]) => p.screens[g.key.screen].to - p.screens[g.key.screen].from;
      for (const g of p.glyphs.filter(x => x.from >= v.from && x.to <= v.to)) {
        const lived = life.get(g.id) ?? 0;
        if (captionOf(g) >= GLYPH_MIN) assert.ok(lived >= GLYPH_MIN - 2 * FRAME, `${what}: ${g.text} at ${g.from.toFixed(2)} lives ${lived.toFixed(2)} s`);
        // a full change of shape: its first step reaches its shape before the letter dissolves, and is seen there
        const s = g.steps[0];
        if (!s && captionOf(g) < GLYPH_MIN) continue;
        assert.ok(s, `${what}: ${g.text} at ${g.from.toFixed(2)} never morphs`);
        assert.ok(s.at + s.dur <= g.to - g.exit + 1e-6, `${what}: ${g.text} dissolves before its shape is full`);
        const l = lookAt(p, s.at + s.dur - 1e-4)!;
        const shaped = !!l.bands || l.erosion > 0.3 || l.shadow + l.stripes + l.outline + l.rings > 0.9;
        assert.ok(shaped, `${what}: ${g.text}'s ${s.kind} is not seen full`);
      }
    }
  });
}

// each font's real ink a share of the size, from the middle of the advance on the baseline: [left, right, ascent,
// descent], read off the fonts' files (Archivo Black 400, Inter 600, Silkscreen 700 for its 400; Lobster from Lobster Two
// Bold, the nearest file on this computer: the page reads the real Lobster off the font itself)
const REAL_INK: Record<string, Record<string, [number, number, number, number]>> = {
  'Archivo Black': { G: [0.371, 0.354, 0.7, 0.012], J: [0.31, 0.259, 0.688, 0.012], P: [0.287, 0.319, 0.688, 0], Q: [0.371, 0.372, 0.7, 0.131], Y: [0.382, 0.381, 0.688, 0], g: [0.329, 0.321, 0.627, 0.21], j: [0.208, 0.1, 0.725, 0.21], p: [0.273, 0.297, 0.54, 0.197], q: [0.298, 0.272, 0.54, 0.197], y: [0.305, 0.305, 0.528, 0.21] },
  Inter: { G: [0.324, 0.321, 0.737, 0.01], J: [0.252, 0.217, 0.728, 0.01], P: [0.249, 0.279, 0.728, 0], Q: [0.336, 0.332, 0.737, 0.063], Y: [0.332, 0.332, 0.728, 0], g: [0.269, 0.245, 0.553, 0.216], j: [0.151, 0.074, 0.762, 0.204], p: [0.245, 0.269, 0.553, 0.204], q: [0.269, 0.245, 0.553, 0.204], y: [0.275, 0.275, 0.546, 0.208] },
  Silkscreen: { G: [0.312, 0.312, 0.625, 0], J: [0.312, 0.312, 0.625, 0], P: [0.312, 0.312, 0.625, 0], Q: [0.312, 0.312, 0.625, 0.125], Y: [0.375, 0.375, 0.625, 0], g: [0.312, 0.312, 0.625, 0], j: [0.312, 0.312, 0.625, 0], p: [0.312, 0.312, 0.625, 0], q: [0.312, 0.312, 0.625, 0.125], y: [0.375, 0.375, 0.625, 0] },
  Lobster: { G: [0.263, 0.261, 0.75, 0.207], J: [0.22, 0.171, 0.75, 0.207], P: [0.283, 0.299, 0.75, 0], Q: [0.331, 0.376, 0.75, 0.113], Y: [0.307, 0.337, 0.75, 0], g: [0.227, 0.342, 0.505, 0.25], j: [0.207, 0.209, 0.713, 0.25], p: [0.187, 0.233, 0.537, 0.25], q: [0.213, 0.215, 0.505, 0.25], y: [0.196, 0.333, 0.5, 0.25] },
};
const realInk = (font: string) => (text: string, size: number): Ink => {
  const [l, r, a, d] = REAL_INK[font][text[0]];
  return { left: l * size, right: r * size, ascent: a * size, descent: d * size };
};
const inside = (b: { x: number; y: number; w: number; h: number }, a: { x: number; y: number; w: number; h: number }) =>
  b.x >= a.x - 1e-6 && b.y >= a.y - 1e-6 && b.x + b.w <= a.x + a.w + 1e-6 && b.y + b.h <= a.y + a.h + 1e-6;

test('glyph-morph: g, j, p, q, y and Q never put ink in the caption band: each font, caps on and off, every look, the demo region and 300 × 200', () => {
  const words = ['gate', 'jump', 'pain', 'quiet', 'yard', 'Queen'];
  const morphs = ['mixed', 'erode', 'pixel', 'contour', 'treatments', 'slices'];
  for (const region of [REGION, { x: 810, y: 440, width: 300, height: 200 }])
    for (const font of Object.keys(REAL_INK))
      for (const caps of [true, false])
        for (const morph of morphs)
          for (const place of ['bottom', 'top'])
            for (const word of words) {
              const lines = [sung('a', [1, 1.5], [word, word], 0.6), sung('b', [2.5], [word], 0.6)];
              const options = { font, caps, morph, caption: { place } };
              const real = realInk(font);
              // placed by the real ink (as the page does), and by the node stand-in: either way the real ink stays out of the band
              for (const p of [
                plan({ lines, region, options: optionsOf(options), manifest: manifestOf(10), fps: FPS, measure: STAND_IN_MEASURE }, real),
                planOf(lines, options, manifestOf(10), region),
              ]) {
                const what = `${word} in ${font}, caps ${caps}, ${morph}, ${place}, ${region.width}×${region.height}`;
                assert.ok(p.glyphs.length, `${what}: no letter`);
                for (const t of frames(0, 6)) {
                  const l = lookAt(p, t);
                  if (!l) continue;
                  const g = l.glyph;
                  const r = real(g.text, g.size);
                  const drawn = { x: g.x - r.left, y: g.baseline - r.ascent, w: r.left + r.right, h: r.ascent + r.descent };
                  assert.ok(inside(drawn, p.geo.area), `${what}: the ${g.text}'s ink leaves its area at ${t.toFixed(2)} s`);
                  // with its slices, shadow and outline as drawn at this moment
                  const box = inkOf(l);
                  const moved = { x: drawn.x + (box.x - g.ink.x), y: drawn.y + (box.y - g.ink.y), w: drawn.w + (box.w - g.ink.w), h: drawn.h + (box.h - g.ink.h) };
                  const band = p.geo.band!;
                  assert.ok(moved.y + moved.h <= band.y + 1e-6 || moved.y >= band.y + band.h - 1e-6, `${what}: ink in the caption band at ${t.toFixed(2)} s`);
                  assert.ok(inside(moved, { x: region.x, y: region.y, w: region.width, h: region.height }), `${what}: ink outside the region at ${t.toFixed(2)} s`);
                }
              }
            }
});

test('glyph-morph: at its largest size the caption rises in inside the region', () => {
  for (const region of [REGION, { x: 0, y: 0, width: 1920, height: 1080 }, { x: 810, y: 440, width: 300, height: 200 }])
    for (const place of ['bottom', 'top']) {
      const lines = FAST['an ordinary verse (lines 0.55 to 1.2 s apart)'];
      const p = planOf(lines, { caption: { size: 0.2, place } }, manifestOf(endOf(lines)), region);
      for (const t of frames(0, endOf(lines))) {
        const c = captionAt(p, t);
        if (!c) continue;
        for (const r of c.screen.rows) {
          const y = r.y + c.dy;
          assert.ok(y >= region.y - 1e-6 && y + c.screen.size <= region.y + region.height + 1e-6, `${place} ${region.width}×${region.height}: the caption at ${y.toFixed(1)} leaves the region at ${t.toFixed(2)} s`);
        }
      }
    }
});

// --- fix round 2: the letter's word is in the caption beside it ---

const DEMO_PARTS: Record<string, [number, number]> = { verse: [13.5, 47.563], 'chorus-1': [47.563, 63.99], whole: [0, 1e9] };
for (const look of LOOKS) {
  const name = JSON.stringify(look);
  test(`glyph-morph ${name}: the letter's word is in the caption on screen for at least 80 % of its life (drawn frames), sung while it is up, never of a caption already gone`, () => {
    const cases: [string, LyricLine[], number[], number, number][] = [
      ...Object.entries(FAST).map(([k, v]) => [k, v, [], 0, endOf(v)] as [string, LyricLine[], number[], number, number]),
      ...(demo ? Object.entries(DEMO_PARTS).map(([k, [a, b]]) => [`demo ${k}`, demo.lyrics, demo.beats.list.map(x => x.t), a, b] as [string, LyricLine[], number[], number, number]) : []),
    ];
    for (const [what, lines, beats, from, to] of cases) {
      const p = planOf(lines, look, manifestOf(endOf(lines), beats));
      for (const g of p.glyphs.filter(x => x.from >= from && x.from < to)) {
        const s = p.screens[g.key.screen];
        const w = s.words[g.key.word];
        assert.ok(s.from <= g.from + 1e-9 && g.from < s.to, `${what}: ${g.text} at ${g.from.toFixed(2)} takes "${w.text}" of a caption gone at ${s.to.toFixed(2)}`);
        assert.ok(w.at < g.to && w.end > g.from, `${what}: "${w.text}" (${w.at.toFixed(2)}–${w.end.toFixed(2)}) is not sung while ${g.text} is up (${g.from.toFixed(2)}–${g.to.toFixed(2)})`);
        let up = 0;
        let beside = 0;
        for (const t of frames(g.from, g.to)) {
          if (lookAt(p, t)?.glyph.id !== g.id) continue;
          up++;
          if (captionAt(p, t)?.index === g.key.screen) beside++;
        }
        assert.ok(beside >= 0.8 * up, `${what}: ${g.text} at ${g.from.toFixed(2)} beside "${w.text}"'s caption on ${beside} of ${up} frames`);
      }
    }
  });
}

test('glyph-morph: wide letters (W, M, w, m, and @, never giant itself) keep their ink in the region and out of the caption band, by the stand-in too', () => {
  const WIDE: Record<string, Record<string, [number, number, number, number]>> = {
    'Archivo Black': { W: [0.495, 0.495, 0.688, 0], M: [0.412, 0.412, 0.688, 0], w: [0.472, 0.472, 0.528, 0], m: [0.44, 0.441, 0.54, 0] },
    Inter: { W: [0.486, 0.486, 0.728, 0], M: [0.388, 0.388, 0.728, 0], w: [0.398, 0.398, 0.546, 0], m: [0.383, 0.383, 0.555, 0] },
    Silkscreen: { W: [0.375, 0.375, 0.625, 0], M: [0.375, 0.375, 0.625, 0], w: [0.375, 0.375, 0.625, 0], m: [0.375, 0.375, 0.625, 0] },
    // Lobster from Lobster Two Bold, as above
    Lobster: { W: [0.487, 0.494, 0.75, 0], M: [0.373, 0.363, 0.75, 0], w: [0.284, 0.322, 0.52, 0.006], m: [0.329, 0.465, 0.505, 0.006] },
  };
  // '@' is never giant: the letter is the word's first letter after it
  assert.equal(firstLetter('@wall'), 'w');
  for (const region of [REGION, { x: 810, y: 440, width: 300, height: 200 }, { x: 0, y: 0, width: 1920, height: 1080 }])
    for (const font of Object.keys(WIDE))
      for (const caps of [true, false])
        for (const morph of ['mixed', 'slices', 'treatments'])
          for (const word of ['wall', 'mind', 'War', 'Moon', '@wall', '@mind']) {
            const lines = [sung('a', [1, 1.5], [word, word], 0.6)];
            const options = { font, caps, morph };
            const realOf = (text: string, size: number): Ink => {
              const [l, r, a, d] = WIDE[font][text[0]];
              return { left: l * size, right: r * size, ascent: a * size, descent: d * size };
            };
            for (const p of [
              plan({ lines, region, options: optionsOf(options), manifest: manifestOf(10), fps: FPS, measure: STAND_IN_MEASURE }, realOf),
              planOf(lines, options, manifestOf(10), region),
            ])
              for (const t of frames(0, 4)) {
                const l = lookAt(p, t);
                if (!l) continue;
                const g = l.glyph;
                const r = realOf(g.text, g.size);
                const drawn = { x: g.x - r.left, y: g.baseline - r.ascent, w: r.left + r.right, h: r.ascent + r.descent };
                const box = inkOf(l);
                const moved = { x: drawn.x + (box.x - g.ink.x), y: drawn.y + (box.y - g.ink.y), w: drawn.w + (box.w - g.ink.w), h: drawn.h + (box.h - g.ink.h) };
                const what = `${word} in ${font}, caps ${caps}, ${morph}, ${region.width}×${region.height}`;
                assert.ok(inside(drawn, p.geo.area), `${what}: the ${g.text}'s ink leaves its area at ${t.toFixed(2)} s`);
                assert.ok(inside(moved, { x: region.x, y: region.y, w: region.width, h: region.height }), `${what}: ink outside the region at ${t.toFixed(2)} s`);
                assert.ok(moved.y + moved.h <= p.geo.band!.y + 1e-6, `${what}: ink in the caption band at ${t.toFixed(2)} s`);
              }
          }
});
