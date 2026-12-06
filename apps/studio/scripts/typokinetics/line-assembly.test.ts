// line-assembly's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { CHARACTERS, glyphOf, spells } from '../../src/typokinetics/line-assembly/alphabet.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/line-assembly/options.ts';
import {
  barsAt,
  boxesAt,
  FLOOR,
  fontWordsAt,
  SETTLES,
  guidesAt,
  piecesAt,
  plan,
  polyOf,
  tipAt,
  trusted,
  wholeSpan,
  type StylePlan,
  type Unit,
} from '../../src/typokinetics/line-assembly/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default (STEPS-like bars, 0e4c light streaks, 98de, 58470), cut (THINK, a2a5), rebuild
// (b006 fragments that reassemble), guides with round ends (07aa, ece6 construction lines; 3a5f), a hairline (4a7e)
const VARIANTS = [{ exit: 'cut' }, { exit: 'rebuild' }, { from: 'guides', font: 'round' }, { weight: 0.06 }];
conform('line-assembly', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is empty. */
const line = (id: string, text: string, start: number, end: number, times?: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
/** The first frame any stroke, bar or font word of a unit is drawn. */
const firstDrawn = (p: StylePlan, u: Unit, from: number, to: number) =>
  frames(from, to).find(t => piecesAt(p, t).some(pc => pc.unit === u.id) || fontWordsAt(p, t).some(f => f.unit === u.id) || barsAt(p, t).length > 0 && u.fonts.length > 0 && t >= u.start);
/** How long a unit stands whole, measured from what is drawn: every stroke at rest and settled, from then until any of it moves or goes. */
const wholeTime = (p: StylePlan, u: Unit) => {
  const nStrokes = u.segs.length;
  let first: number | undefined;
  let last: number | undefined;
  for (const t of frames(u.start - 0.1, u.gone + 0.1)) {
    const mine = piecesAt(p, t).filter(pc => pc.unit === u.id);
    const fonts = fontWordsAt(p, t).filter(f => f.unit === u.id);
    const whole =
      mine.length === nStrokes &&
      mine.every(pc => !pc.moving && pc.settled >= 0.9 && pc.part >= 0.9) &&
      fonts.length === u.fonts.length &&
      fonts.every(f => f.x1 - f.x0 >= 0.9 * f.box.w);
    if (whole) {
      first ??= t;
      last = t;
    } else if (first !== undefined) break;
  }
  return first === undefined ? { from: Infinity, time: 0 } : { from: first, time: last! - first + 1 / FPS };
};
/** A run of lines, each of `words` words sung `step` apart, the next line `gap` after the last word. */
const run = (count: number, words: number, step: number, gap: number) => {
  const out: LyricLine[] = [];
  let t = 1;
  for (let i = 0; i < count; i++) {
    const times = Array.from({ length: words }, (_, k) => t + k * step);
    const texts = Array.from({ length: words }, (_, k) => ['fire', 'step', 'go', 'run', 'now', 'hold', 'on'][(i + k) % 7]);
    out.push(line(`r${i}`, texts.join(' '), t, times[words - 1] + step, times));
    t = times[words - 1] + gap;
  }
  return out;
};
const FAST = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times));
      t = times[4] + 0.6;
    }
    return lines;
  })(),
  'a back-to-back verse (the next line 0.03 s after the last word)': run(10, 5, 0.3, 0.33),
  'a chant of two-word lines 0.5 s apart': run(20, 2, 0.25, 0.25),
  'a chant of two-word lines 0.3 s apart': run(20, 2, 0.15, 0.15),
  'one-word lines 0.3 s apart': run(20, 1, 0.3, 0.3),
  'one-word lines 0.2 s apart': run(20, 1, 0.2, 0.2),
  'a line at 0.12 s a word': run(4, 8, 0.12, 0.3),
};

test('line-assembly: the alphabet has every capital, digit and common mark; lower case reads as the capitals; an accent does not', () => {
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'-&') assert.ok(CHARACTERS.includes(ch), `no glyph for ${ch}`);
  assert.equal(glyphOf('q'), glyphOf('Q'));
  assert.equal(glyphOf('’'), glyphOf("'"));
  assert.ok(spells("don't-stop") && spells('99!') && spells('(A/B):'));
  assert.ok(!spells('café'));
  assert.ok(!spells('పాట'));
  for (const ch of CHARACTERS) assert.ok(glyphOf(ch)!.segs.length >= 1);
});

for (const [variant, given] of [['the default', {}], ...VARIANTS.map(v => [JSON.stringify(v), v] as const)] as const) {
  for (const [name, lines] of Object.entries(FAST))
    test(`line-assembly (${variant}): ${name}: every unit is drawn within 0.2 s of its first word, whole by 0.2 s after its last, and whole 0.25 s`, () => {
      const p = planOf(lines, given);
      const sung = new Map<string, number[]>();
      for (const l of lines) sung.set(l.id, (l.words ?? []).map(w => w.start));
      const end = lines[lines.length - 1].end + 3;
      const lateness: number[] = [];
      for (const u of p.units) {
        const first = firstDrawn(p, u, Math.max(0, u.words[0].sung - 0.6), u.words[0].sung + 0.6);
        assert.ok(first !== undefined, `unit ${u.id} is never drawn`);
        const late = first! - u.words[0].sung;
        lateness.push(late);
        assert.ok(late >= -0.2 - 1e-6 && late <= 0.2 + 1e-6, `unit ${u.id} first drawn ${late.toFixed(3)} s from its first word`);
        const w = wholeTime(p, u);
        assert.ok(w.from <= u.words[u.words.length - 1].sung + 0.2 + 1 / FPS, `unit ${u.id} whole only ${(w.from - u.words[u.words.length - 1].sung).toFixed(2)} s after its last word`);
        // the whole time gives way last: only on the 0.12 s line and the 0.2 s one-word lines may it fall under 0.25 s
        if (!/0\.12 s a word|0\.2 s apart/.test(name)) assert.ok(w.time >= 0.25 - 1e-6, `unit ${u.id} "${u.words.map(x => x.text).join(' ')}" whole for ${w.time.toFixed(3)} s`);
        else assert.ok(w.time >= 2 / FPS, `unit ${u.id} never whole`);
        for (const word of u.words) assert.ok(word.from >= word.sung - 0.4 - 1e-6, `"${word.text}" drawn more than 0.4 s early`);
      }
      // lateness never grows over a run: the last unit is no later than the third
      if (lateness.length >= 3) assert.ok(lateness[lateness.length - 1] <= lateness[2] + 1e-6);
      // every word of every line is in some unit
      const drawn = p.units.flatMap(u => u.words.map(w => w.text)).length;
      assert.equal(drawn, lines.reduce((n, l) => n + l.text.split(/\s+/).length, 0));
      for (const t of frames(lines[lines.length - 1].end + 2.1, end)) assert.deepEqual(boxesAt(p, t), []);
    });
}

test('line-assembly: on an ordinary verse (lines 0.55-1.2 s apart) the strokes are plainly in flight on several frames in a row, then the unit is whole and still', () => {
  const lines = [
    line('a', 'cape on and we go', 1, 3, [1, 1.35, 1.7, 2.05, 2.4]),
    line('b', 'into the night again', 3.6, 5.4, [3.6, 3.95, 4.3, 4.7]),
    line('c', 'never alone', 6.3, 7.4, [6.3, 6.7]),
  ];
  const p = planOf(lines);
  for (const u of p.units) {
    let runLength = 0;
    let longest = 0;
    for (const t of frames(u.start, u.whole + 0.05)) {
      const flying = piecesAt(p, t).filter(pc => pc.unit === u.id && pc.moving).length;
      runLength = flying ? runLength + 1 : 0;
      longest = Math.max(longest, runLength);
    }
    assert.ok(longest >= 6, `unit "${u.words.map(w => w.text).join(' ')}" flies for only ${longest} frames`);
    assert.ok(wholeTime(p, u).time >= 0.25);
  }
  // the verse keeps its lines' own phrases: no unit holds words of two lines
  for (const u of p.units) assert.equal(u.lineIds.length, 1);
  // and joins fast words: fewer units than words
  assert.ok(p.units.length < 11);
});

test('line-assembly: a stroke lands with a snap: it passes its place, comes back, and turns from its flight colour to the words colour as it settles', () => {
  const p = planOf([line('a', 'STEPS', 1, 3, [1])]);
  const u = p.units[0];
  const sg = u.segs.find(s => s.paint !== 2 && s.rest.kind === 'line')!;
  const at = (t: number) => {
    const pcs = piecesAt(p, t).filter(pc => pc.unit === u.id && pc.letter === sg.letter);
    return pcs[u.segs.filter(s => s.letter === sg.letter).indexOf(sg)];
  };
  const rest = sg.rest as { x1: number; y1: number };
  const dir = [-sg.dx, -sg.dy];
  let past = false;
  for (const t of frames(sg.a, sg.b)) {
    const pc = at(t);
    if (!pc?.geo || pc.geo.kind !== 'line') continue;
    const along = (pc.geo.x1 - rest.x1) * dir[0] + (pc.geo.y1 - rest.y1) * dir[1];
    if (along > 0.5) past = true;
  }
  assert.ok(past, 'the stroke never overshoots its place');
  assert.equal(at(sg.a + 0.01)?.settled, 0);
  assert.ok(at(sg.b + 0.01)!.settled >= 1 && !at(sg.b + 0.01)!.moving);
});

test('line-assembly: a stroke in flight never crosses a word that is already whole', () => {
  for (const given of [{}, { exit: 'rebuild' }, { exit: 'cut' }]) {
    const lines = [line('a', 'every window holds a spark tonight', 1, 4, [1, 1.3, 1.6, 1.9, 2.2, 2.5]), line('b', 'and we run', 4.2, 5.5, [4.2, 4.45, 4.7])];
    const p = planOf(lines, given);
    for (const t of frames(0.5, 7)) {
      const whole = p.units.flatMap(u =>
        u.words.filter(w => {
          const pcs = piecesAt(p, t).filter(pc => pc.unit === u.id && u.letters[pc.letter].word === u.words.indexOf(w));
          return pcs.length === u.segs.filter(s => u.letters[s.letter].word === u.words.indexOf(w)).length && pcs.every(pc => !pc.moving);
        }).map(w => w.box),
      );
      for (const pc of piecesAt(p, t).filter(pc => pc.moving && pc.geo)) {
        const u = p.units.find(x => x.id === pc.unit)!;
        const g = pc.geo!;
        const pts = g.kind === 'line' ? [[g.x1, g.y1], [g.x2, g.y2]] : [[g.cx, g.cy]];
        const xs = pts.map(q => q[0]);
        const ys = pts.map(q => q[1]);
        const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
        for (const wb of whole) {
          if (u.words.some(w => w.box === wb) && u.letters[pc.letter] && u.words[u.letters[pc.letter].word].box === wb) continue;
          const hit = b.x < wb.x + wb.w && wb.x < b.x + b.w && b.y < wb.y + wb.h && wb.y < b.y + b.h;
          assert.ok(!hit, `${JSON.stringify(given)}: a flying stroke crosses a whole word at ${t.toFixed(2)} s`);
        }
      }
    }
  }
});

test('line-assembly: one unit at a time: when the next unit starts, nothing of the one before is left standing', () => {
  for (const given of [{}, { exit: 'cut' }, { exit: 'rebuild' }, { from: 'guides' }]) {
    const lines = run(6, 3, 0.35, 0.7);
    const p = planOf(lines, given);
    for (let k = 1; k < p.units.length; k++) {
      const [before, now] = [p.units[k - 1], p.units[k]];
      for (const t of frames(now.start, now.gone)) {
        const left = piecesAt(p, t).filter(pc => pc.unit === before.id);
        assert.ok(left.every(pc => pc.moving), `${JSON.stringify(given)}: a stroke of "${before.words[0].text}" stands still at ${t.toFixed(2)} s, after the next unit started`);
      }
    }
  }
});

test('line-assembly: rebuild hands strokes of the words before to the next words; reverse flies them out; cut ends at once', () => {
  const lines = [line('a', 'one two', 1, 2.2, [1, 1.4]), line('b', 'three four', 2.6, 3.8, [2.6, 3.0])];
  const re = planOf(lines, { exit: 'rebuild' });
  assert.ok(re.units[1].segs.some(s => s.mode === 'morph' && s.src && s.a === re.units[1].start));
  const t = re.units[1].start + 0.05;
  assert.ok(piecesAt(re, t).some(pc => pc.poly));
  const rev = planOf(lines, { exit: 'reverse' });
  assert.ok(rev.units[0].gone > rev.units[0].exit);
  assert.ok(piecesAt(rev, rev.units[0].exit + 0.05).some(pc => pc.unit === rev.units[0].id && pc.moving));
  const cut = planOf(lines, { exit: 'cut' });
  assert.equal(cut.units[0].gone, cut.units[0].exit);
  assert.ok(!piecesAt(cut, cut.units[0].exit + 0.01).some(pc => pc.unit === cut.units[0].id));
});

test('line-assembly: guides draw construction lines first and the strokes along them; edges fly the strokes in', () => {
  const lines = [line('a', 'LEARN', 1, 3, [1])];
  const g = planOf(lines, { from: 'guides' });
  const u = g.units[0];
  assert.ok(guidesAt(g, u.start + 0.03).length > 0);
  assert.ok(u.segs.every(s => s.mode === 'draw'));
  assert.ok(piecesAt(g, u.start + (u.whole - u.start) * 0.6).some(pc => pc.part > 0 && pc.part < 1));
  assert.deepEqual(guidesAt(g, u.whole + 0.5), []);
  const e = planOf(lines);
  assert.ok(e.units[0].segs.every(s => s.mode === 'fly' && Math.hypot(s.dx, s.dy) > 0));
  assert.deepEqual(guidesAt(e, 1.1), []);
});

test('line-assembly: a small arrow tip flits beside the last letter while the words hold, and none with tip off', () => {
  const lines = [line('a', 'hold', 1, 3, [1])];
  const p = planOf(lines);
  const u = p.units[0];
  const spots = new Set<string>();
  for (const t of frames(u.whole + 0.3, u.exit)) {
    const tip = tipAt(p, t);
    assert.ok(tip);
    assert.ok(tip!.x - tip!.r > u.words[0].box.x + u.words[0].box.w, 'the tip is beside the word, not over it');
    spots.add(`${Math.round(tip!.y)}`);
  }
  assert.ok(spots.size >= 2, 'the dot moves');
  assert.equal(tipAt(p, u.whole + 0.1), null);
  assert.equal(tipAt(planOf(lines, { tip: false }), u.whole + 0.5), null);
});

test('line-assembly: a word the alphabet cannot spell is set in the font and wiped on by bars; the others stay strokes', () => {
  const p = planOf([line('a', 'café పాట love', 1, 3, [1, 1.5, 2])]);
  const fonts = p.units.flatMap(u => u.fonts.map(f => f.text));
  assert.deepEqual(fonts, ['CAFÉ', 'పాట'], 'font words are set in capitals like the strokes');
  assert.ok(p.units.some(u => u.letters.map(l => l.ch).join('') === 'LOVE'));
  const f = p.units.flatMap(u => u.fonts)[0];
  assert.ok(barsAt(p, (f.a + f.b) / 2).length > 0, 'bars wipe the word on');
  const shown = fontWordsAt(p, f.b + 0.01).find(x => x.text === 'CAFÉ')!;
  assert.ok(Math.abs(shown.x1 - shown.x0 - f.box.w) < 0.5, 'the word is whole once its bars have passed');
});

test('line-assembly: edge cases: a one-letter word, a long word, numbers and marks, an empty line, a tiny and a tall region', () => {
  const regions: Region[] = [REGION, { x: 0, y: 0, width: 300, height: 200 }, { x: 100, y: 0, width: 400, height: 1400 }];
  const lines = [
    line('a', 'I', 1, 2, [1]),
    line('b', 'Supercalifragilisticexpialidociousness', 2.5, 4.5, [2.5]),
    line('c', "1999, we're 100% done? yes & no!", 5, 7.5),
    line('d', '', 7.6, 7.8),
    line('e', 'go', 8, 9, [8]),
  ];
  for (const region of regions) {
    const p = planOf(lines, {}, region);
    const short = Math.min(region.width, region.height);
    for (const t of frames(0, 12)) for (const b of boxesAt(p, t)) assert.ok(b.x >= region.x - 0.5 && b.x + b.w <= region.x + region.width + 0.5 && b.y >= region.y - 0.5 && b.y + b.h <= region.y + region.height + 0.5, `${b.text} outside at ${t}`);
    // the long word is never under the floor: it breaks into rows instead
    const long = p.units.find(u => u.words[0].text.startsWith('Super'))!;
    assert.ok(long.cap >= FLOOR * short - 1e-6, `the long word is ${long.cap.toFixed(1)} px tall in ${JSON.stringify(region)}`);
    assert.equal(long.letters.map(l => l.ch).join(''), 'SUPERCALIFRAGILISTICEXPIALIDOCIOUSNESS');
    // the one-letter word and the marks are drawn
    assert.ok(p.units.some(u => u.letters.map(l => l.ch).join('') === 'I'));
    const marks = p.units.flatMap(u => u.letters.map(l => l.ch)).join('');
    for (const ch of "1999,WE'RE?&!") assert.ok(marks.includes(ch), `${ch} is not drawn`);
    // "100%": % is not in the alphabet, so the word is set in the font
    assert.ok(p.units.some(u => u.fonts.some(f => f.text === '100%')));
  }
});

test("line-assembly: a part's last unit ends before the next line of another part (manifest.lyrics), checked with splitByScore", () => {
  const lines = [
    { ...line('v1', 'we run before the thunder', 1, 3, [1, 1.3, 1.6, 2, 2.4]), metadata: { section: 'verse' } },
    { ...line('c1', 'light it up', 3.4, 4.6, [3.4, 3.8, 4.2]), metadata: { section: 'chorus' } },
    { ...line('v2', 'and the night is ours', 5, 7, [5, 5.4, 5.8, 6.2, 6.6]), metadata: { section: 'verse' } },
  ] as LyricLine[];
  const parts = splitByScore(lines, [], { default: 'line-assembly', chorus: 'other' } as never, ['line-assembly', 'other']);
  const mine = parts.find(x => x.id === 'line-assembly')!;
  const manifest = manifestOf(20, lines);
  const p = plan({ lines: mine.lines, region: REGION, options: optionsOf({}), manifest, fps: FPS, measure: STAND_IN_MEASURE });
  const before = p.units.filter(u => u.lineIds.includes('v1'));
  for (const u of before) assert.ok(u.gone <= 3.4 - 0.15 + 1e-6, `unit ${u.id} still drawn at ${u.gone.toFixed(2)} s, into the chorus`);
  for (const t of frames(3.3, 4.6)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
  // with an empty manifest.lyrics it keeps the unbounded behaviour: the verse line holds past 3.4 s
  const free = planOf(mine.lines, {}, REGION, manifestOf(20));
  assert.ok(free.units.filter(u => u.lineIds.includes('v1')).some(u => u.gone > 3.4));
});

test('line-assembly: settled words never change colour; the colour change is each stroke settling once', () => {
  const p = planOf(run(6, 3, 0.35, 0.7));
  for (const u of p.units) {
    const [from, to] = wholeSpan(u);
    for (const t of frames(from, to)) assert.ok(piecesAt(p, t).filter(pc => pc.unit === u.id).every(pc => pc.settled === 1));
  }
});

test('line-assembly: an option of the wrong kind or an unknown choice draws the default look', () => {
  assert.deepEqual(trusted({ exit: 'explode', from: 3, font: 'serif', weight: 9, size: 'big', colour: { a: 'not a colour!' } }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { exit: 'explode' }), 2.5), boxesAt(planOf(lines), 2.5));
});

test('line-assembly: the words are big on a slow line and a marked or lone word stands alone', () => {
  const lines = [line('a', 'alone', 1, 3, [1]), { ...line('b', 'we are the fire tonight', 4, 6, [4, 4.25, 4.5, 4.75, 5]), metadata: { htmlText: 'we are the <b>fire</b> tonight' } }];
  const p = planOf(lines);
  const alone = p.units.find(u => u.words[0].text === 'alone')!;
  assert.ok(alone.cap >= 100, `a lone word is ${alone.cap} px tall`);
  assert.ok(p.units.every(u => u.words.length <= 6));
});

// ---------------------------------------------------------------- fix round 1

/** Songs to check the handover and colour rules on: the fast cases, an ordinary verse, and a verse whose units come about every 0.45 s. */
const SONGS: Record<string, LyricLine[]> = {
  ...FAST,
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'units about every 0.45 s': run(24, 1, 0.45, 0.45),
  'two-word lines every 0.9 s': run(20, 2, 0.45, 0.45),
};
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];

test('line-assembly: at most 3 units turn from their flight colours to the words colour in any second, and nothing changes colour as it leaves', () => {
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      const events = p.units.filter(u => u.segs.some(sg => sg.paint !== 2)).map(u => wholeSpan(u)[0]);
      for (const at of events) {
        const inSecond = events.filter(x => x >= at && x < at + 1).length;
        assert.ok(inSecond <= SETTLES, `${JSON.stringify(given)} ${name}: ${inSecond} colour changes in the second from ${at.toFixed(2)} s`);
      }
      const byId = new Map(p.units.map(u => [u.id, u]));
      for (const t of frames(0, Math.max(...p.units.map(u => u.gone)) + 0.1))
        for (const pc of piecesAt(p, t)) if (t >= byId.get(pc.unit)!.exit) assert.equal(pc.settled, 1, `${JSON.stringify(given)} ${name}: a leaving stroke changes colour at ${t.toFixed(2)} s`);
    }
});

test('line-assembly: at a handover two units are drawn together for at most 0.15 s, the old strokes fading and never over a settled stroke of the next words', () => {
  const pieceBox = (pc: ReturnType<typeof piecesAt>[number], w: number) => {
    const pts = pc.geo ? polyOf(pc.geo, 25) : pc.poly!;
    const xs = pts.map(q => q[0]);
    const ys = pts.map(q => q[1]);
    return { x: Math.min(...xs) - w / 2, y: Math.min(...ys) - w / 2, w: Math.max(...xs) - Math.min(...xs) + w, h: Math.max(...ys) - Math.min(...ys) + w };
  };
  for (const given of LOOKS)
    for (const [name, lines] of Object.entries(SONGS)) {
      const p = planOf(lines, given);
      for (let k = 1; k < p.units.length; k++) {
        const [old, now] = [p.units[k - 1], p.units[k]];
        let together = 0;
        for (const t of frames(Math.max(0, now.start - 0.5), now.start + 0.5)) {
          const pcs = piecesAt(p, t);
          const olds = pcs.filter(pc => pc.unit === old.id);
          const news = pcs.filter(pc => pc.unit === now.id);
          const oldFonts = fontWordsAt(p, t).some(f => f.unit === old.id);
          if ((olds.length || oldFonts) && (news.length || fontWordsAt(p, t).some(f => f.unit === now.id))) together += 1 / FPS;
          if (t < now.start + 1e-6) continue;
          for (const o of olds) {
            assert.ok(o.moving && (o.fade < 1 || o.part < 1 || given.exit === 'rebuild' || t < now.start + 1 / FPS), `${JSON.stringify(given)} ${name}: an old stroke stands at ${t.toFixed(2)} s`);
            const ob = pieceBox(o, old.width);
            for (const n of news.filter(x => !x.moving && x.settled === 1)) {
              const nb = pieceBox(n, now.width);
              const hit = ob.x < nb.x + nb.w && nb.x < ob.x + ob.w && ob.y < nb.y + nb.h && nb.y < ob.y + ob.h;
              assert.ok(!hit, `${JSON.stringify(given)} ${name}: an old stroke crosses a settled stroke of "${now.words[0].text}" at ${t.toFixed(2)} s`);
            }
          }
        }
        assert.ok(together <= 0.15 + 1e-6, `${JSON.stringify(given)} ${name}: "${old.words[0].text}" and "${now.words[0].text}" drawn together for ${together.toFixed(2)} s`);
      }
    }
});

test("line-assembly: before another part's line a unit gives way in order (exit, hold, entrance down to 3 frames) and stands whole 0.25 s when there is room", () => {
  // the room between the verse's last word and the bound (0.15 s before the chorus line): 0.5, 0.3 and 0.1 s
  for (const room of [0.5, 0.3, 0.1])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + 0.15;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.4, 1.7, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'line-assembly', chorus: 'other' } as never, ['line-assembly', 'other']);
      const mine = parts.find(x => x.id === 'line-assembly')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - 0.15;
      assert.ok(last.gone <= bound + 1e-6, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past the bound`);
      const whole = wholeTime(p, last).time;
      const need = room >= 0.25 + 3 / FPS ? 0.25 : Math.min(0.25, room);
      assert.ok(whole >= need - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${whole.toFixed(2)} s`);
      for (const w of last.words) assert.ok(w.land - w.from >= 3 / FPS - 1e-6 || w.from === last.start, `room ${room}: a flight under 3 frames`);
    }
});

test("line-assembly: the song's last unit stands whole its whole reading time when the song leaves room, then goes before the end", () => {
  for (const given of LOOKS) {
    const lines = [line('a', 'we run', 1, 2, [1, 1.3]), line('z', 'the victor', 9.2, 9.6, [9.2, 9.4])];
    const p = planOf(lines, given, REGION, manifestOf(10));
    const last = p.units.at(-1)!;
    const whole = wholeTime(p, last).time;
    assert.ok(whole >= 0.25 + 0.1 * last.words.length - 1e-6, `${JSON.stringify(given)}: the last unit is whole for ${whole.toFixed(2)} s`);
    assert.deepEqual(boxesAt(p, 10 - 1 / FPS), [], 'nothing on the last frame');
  }
});

test('line-assembly: the gap between two words is plainly wider than any gap between letters (beside I, a comma, T and E too)', () => {
  const p = planOf([line('a', "I SAID LET'S", 1, 3, [1, 1.1, 1.2]), line('b', 'HIM, I TEXT', 4, 6, [4, 4.1, 4.2]), line('c', 'THE EYE WAY', 7, 9, [7, 7.1, 7.2])]);
  for (const u of p.units) {
    let letterGap = 0;
    let wordGap = Infinity;
    for (let k = 1; k < u.letters.length; k++) {
      const [a, b] = [u.letters[k - 1], u.letters[k]];
      if (b.box.x < a.box.x) continue; // the next row
      const gap = b.box.x - (a.box.x + a.box.w);
      if (a.word === b.word) letterGap = Math.max(letterGap, gap);
      else wordGap = Math.min(wordGap, gap);
    }
    if (wordGap < Infinity) assert.ok(wordGap >= 1.8 * letterGap, `"${u.words.map(w => w.text).join(' ')}": word gap ${wordGap.toFixed(1)} px, letter gap ${letterGap.toFixed(1)} px`);
  }
});
