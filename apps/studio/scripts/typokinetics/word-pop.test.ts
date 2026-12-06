// word-pop's tests: the conformance tests every style passes, then the style's own, read from what is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/word-pop/options.ts';
import { boxesAt, coloursOf, FLOOR, KEY_CHANGES, MARGIN, plan, poseAt, STEP, trusted, unitPose, WHOLE, type StylePlan, type Unit } from '../../src/typokinetics/word-pop/plan.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// member → setting: the default (29d5 one white word at a time); a serif that fades (fd15); capitals with a glow and a
// coloured key word (8070, 17bb); an outline pill of condensed capitals (b1e7, 20b6); a tiny word that fades (59c1);
// small outlined capitals low down (6861); and the other ways the options reach (a word that pops in, the pill colour, a
// bigger key word)
const VARIANTS = [
  { font: 'DM Serif Display', entrance: 'fade' },
  { font: 'Archivo Black', caps: true, edge: 'glow', size: 100 },
  { font: 'Oswald', caps: true, pill: 'outline', size: 96 },
  { size: 48, entrance: 'fade', key: 'none' },
  { caps: true, size: 64, position: 'bottom', edge: 'outline' },
  { later: 'pop', pill: 'colour', key: 'bigger' },
];
conform('word-pop', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const FPS = 30;
const F = 1 / FPS;
const REGION: Region = { x: 960, y: 0, width: 960, height: 1080 };
const LOOKS: Record<string, unknown>[] = [{}, ...VARIANTS];
const manifestOf = (duration = 60, lyrics: LyricLine[] = []) =>
  ({ lyrics, beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
/** A line with its words at the given times (each word sung until the next), or spread evenly when `times` is missing. */
const line = (id: string, text: string, start: number, end: number, times?: number[], html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = times ? texts.map((w, i) => ({ text: w, start: times[i], end: times[i + 1] ?? end })) : [];
  return { id, text, start, end, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const frames = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);

/** The units drawn at t (any piece of them showing). */
const drawnUnits = (p: StylePlan, t: number) => [...new Set(poseAt(p, t).pieces.map(d => d.unit))];
/** A unit is whole at t: every word drawn, at full strength, at rest. */
const isWhole = (p: StylePlan, u: Unit, t: number) => {
  const mine = poseAt(p, t).pieces.filter(d => d.unit === u.id);
  const words = new Set(mine.map(d => d.word));
  return words.size === u.words.length && mine.every(d => d.opacity >= 0.9 && Math.abs(d.scale - 1) < 1e-6);
};
/** When a word of a unit is first readable: drawn at full strength and at rest. */
const readyAt = (p: StylePlan, u: Unit, k: number) =>
  frames(Math.max(0, u.start - 0.1), u.gone + 0.1).find(t => {
    const mine = poseAt(p, t).pieces.filter(d => d.unit === u.id && d.word === k);
    return mine.length > 0 && mine.every(d => d.opacity >= 0.9 && Math.abs(d.scale - 1) < 1e-6);
  }) ?? Infinity;
/** When a unit is first drawn, and how long it stands whole (from what is drawn, frame by frame). */
const measured = (p: StylePlan, u: Unit) => {
  let first: number | undefined;
  let wholeFrom: number | undefined;
  let wholeFor = 0;
  for (const t of frames(Math.max(0, u.start - 0.3), u.gone + 0.2)) {
    if (first === undefined && drawnUnits(p, t).includes(u.id)) first = t;
    if (isWhole(p, u, t)) {
      wholeFrom ??= t;
      wholeFor += F;
    }
  }
  return { first: first ?? Infinity, wholeFrom: wholeFrom ?? Infinity, wholeFor };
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
const SONGS: Record<string, LyricLine[]> = {
  'a fast verse (words 0.2 to 0.4 s apart)': (() => {
    const lines: LyricLine[] = [];
    let t = 1;
    for (let i = 0; i < 8; i++) {
      const gaps = [0.2, 0.35, 0.28, 0.4, 0.22];
      const times = gaps.map((_, k) => t + gaps.slice(0, k).reduce((a, b) => a + b, 0));
      lines.push(line(`v${i}`, 'we run before the thunder', t, times[4] + 0.3, times, 'we run before the <b>thunder</b>'));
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
  'a word every 0.15 s': run(3, 10, 0.15, 0.15),
  'an ordinary verse (lines 0.55-1.2 s apart)': run(10, 4, 0.3, 0.9),
  'a slow line (words 2 s apart)': run(4, 3, 2, 2),
};

for (const given of LOOKS)
  for (const [name, lines] of Object.entries(SONGS))
    test(`word-pop (${JSON.stringify(given)}): ${name}: every unit drawn within 0.2 s of its first word, each word readable by 0.2 s after it is sung, whole 0.25 s, one unit at a time`, () => {
      const p = planOf(lines, given);
      const shown = new Set(p.units.flatMap(u => u.words.map(w => `${w.sung}`)));
      for (const l of lines) for (const w of l.words ?? []) assert.ok(shown.has(`${w.start}`), `${name}: the word sung at ${w.start} is never drawn`);
      const late: number[] = [];
      for (const u of p.units) {
        const m = measured(p, u);
        const lateness = m.first - u.words[0].sung;
        late.push(lateness);
        assert.ok(lateness >= -0.2 - 1e-6 && lateness <= 0.2 + 1e-6, `unit "${u.words.map(w => w.text).join(' ')}" first drawn ${lateness.toFixed(3)} s from its first word`);
        assert.ok(m.wholeFrom <= u.words[u.words.length - 1].sung + 0.2 + 1e-6, `unit ${u.id} whole only at ${m.wholeFrom.toFixed(2)} s`);
        u.words.forEach((w, k) => {
          const ready = readyAt(p, u, k);
          assert.ok(ready <= w.sung + 0.2 + 1e-6, `"${w.text}" readable only ${(ready - w.sung).toFixed(2)} s after it is sung`);
        });
        assert.ok(m.wholeFor >= WHOLE - 1e-6, `${name}: unit "${u.words.map(w => w.text).join(' ')}" whole for ${m.wholeFor.toFixed(2)} s`);
        for (const w of u.words) assert.ok(u.start >= w.sung - 0.4 - 1e-6, `"${w.text}" drawn ${(w.sung - u.start).toFixed(2)} s before it is sung`);
      }
      // lateness never grows along the run
      assert.ok(late[late.length - 1] <= late[Math.min(2, late.length - 1)] + 1e-6);
      for (const t of frames(0, lines[lines.length - 1].end + 3)) assert.ok(drawnUnits(p, t).length <= 1, `two units drawn at ${t.toFixed(2)} s`);
    });

test('word-pop: the pop is a small overshoot settled within 4 frames; the fade is calmer and has none', () => {
  const p = planOf([line('a', 'thunder', 2, 3, [2])]);
  const u = p.units[0];
  assert.ok(u.pop <= 4 * F + 1e-9);
  const scales = frames(u.start, u.start + u.pop + 2 * F).map(t => unitPose(p, u, t)?.scale ?? 0);
  assert.ok(Math.max(...scales) > 1.08 && Math.max(...scales) <= 1.2 + 1e-9, `peak ${Math.max(...scales)}`);
  assert.equal(unitPose(p, u, u.start + u.pop)!.scale, 1);
  assert.equal(unitPose(p, u, u.start + u.pop)!.opacity, 1);
  const f = planOf([line('a', 'thunder', 2, 3, [2])], { entrance: 'fade' });
  for (const t of frames(1.9, 2.5)) assert.ok((unitPose(f, f.units[0], t)?.scale ?? 1) === 1);
});

test('word-pop: every unit is anchored at the same spot; one size a line, the step between lines at most 1.25, never under the floor', () => {
  const lines = [
    line('a', 'we run', 1, 1.8, [1, 1.4]),
    line('b', 'internationalisation', 2, 3, [2]),
    line('c', 'go now', 3.5, 4.3, [3.5, 3.9]),
    line('d', 'and the night is ours', 5, 7, [5, 5.5, 6, 6.5, 6.9]),
  ];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    const centres = p.units.map(u => u.block.x + u.block.w / 2);
    for (const c of centres) assert.ok(Math.abs(c - centres[0]) < 1, `${JSON.stringify(given)}: a unit centred at ${c.toFixed(1)}, not ${centres[0].toFixed(1)}`);
    if ((given as { position?: string }).position === undefined) {
      const ys = p.units.filter(u => u.block.h < 400).map(u => u.block.y + u.block.h / 2);
      for (const y of ys) assert.ok(Math.abs(y - 540) < 2, `${JSON.stringify(given)}: a unit centred at y ${y.toFixed(1)}`);
    }
    const byLine = new Map<string, number[]>();
    for (const u of p.units) byLine.set(u.lineIds[0], [...(byLine.get(u.lineIds[0]) ?? []), u.size]);
    for (const [id, s] of byLine) assert.ok(Math.max(...s) - Math.min(...s) < 1e-6, `${JSON.stringify(given)}: line ${id} has sizes ${s.join(', ')}`);
    const sizes = [...byLine.values()].map(s => s[0]);
    for (let k = 1; k < sizes.length; k++) assert.ok(Math.max(sizes[k], sizes[k - 1]) / Math.min(sizes[k], sizes[k - 1]) <= STEP + 1e-6, `${JSON.stringify(given)}: sizes ${sizes.join(', ')}`);
    for (const s of sizes) assert.ok(s >= FLOOR * 960 - 1e-6);
  }
});

test('word-pop: a very long word shrinks to fit or breaks between whole letters; Telugu and Japanese clusters are never split', () => {
  const small: Region = { x: 0, y: 0, width: 300, height: 200 };
  const long = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
  const p = planOf([line('a', long, 1, 3, [1])], {}, small);
  const pieces = poseAt(p, 2).pieces;
  assert.equal(pieces.map(d => d.text).join(''), long);
  for (const d of pieces) assert.ok(d.x >= -0.5 && d.x + d.w <= 300.5 && d.y >= -0.5 && d.y + d.size <= 200.5, `"${d.text}" outside`);
  for (const d of pieces) assert.ok(d.size >= FLOOR * 200 - 1e-6, `"${d.text}" is ${d.size.toFixed(1)} px`);
  const te = 'అమ్మానాన్నలకునమస్కారములుచెప్పండి';
  const q = planOf([line('t', te, 1, 3, [1])], {}, small);
  const parts = poseAt(q, 2).pieces.map(d => d.text);
  assert.equal(parts.join(''), te);
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const bounds = new Set([0]);
  let at = 0;
  for (const s of seg.segment(te)) bounds.add((at += s.segment.length));
  let cut = 0;
  for (const part of parts) assert.ok(bounds.has((cut += part.length)), `a cluster is split after "${part}"`);
  const ja = planOf([line('j', '心 の 中', 1, 3, [1, 1.6, 2.2])]);
  assert.deepEqual(ja.units.flatMap(u => u.words.map(w => w.text)), ['心', 'の', '中']);
});

test('word-pop: edge cases: one letter, numbers and marks stay with their word, an empty line, a 20-word line', () => {
  const lines = [
    line('a', 'I', 1, 1.8, [1]),
    line('b', '1999, "we\'re" 100%!', 2, 4, [2, 2.6, 3.2]),
    line('c', '', 4.2, 4.4),
    line('d', Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '), 5, 13),
  ];
  const p = planOf(lines);
  const texts = p.units.flatMap(u => u.words.map(w => w.text));
  for (const w of ['I', '1999,', '"we\'re"', '100%!']) assert.ok(texts.includes(w), `${w} is not drawn as one word`);
  assert.equal(texts.filter(w => /^w\d+$/.test(w)).length, 20);
  assert.ok(!p.units.some(u => u.lineIds.includes('c')));
});

test('word-pop: a slow line with 2 s gaps: each word holds its reading time and leaves; nothing sits frozen for seconds', () => {
  // each word sung for 0.4 s, then 1.6 s with nothing sung, within a line and between lines
  const slow = (id: string, at: number) => {
    const texts = ['we', 'run', 'thunder'];
    return { id, text: texts.join(' '), start: at, end: at + 4.4, words: texts.map((text, i) => ({ text, start: at + 2 * i, end: at + 2 * i + 0.4 })) } as unknown as LyricLine;
  };
  const lines = [slow('a', 1), slow('b', 7), slow('c', 13)];
  for (const given of LOOKS) {
    const p = planOf(lines, given);
    for (const u of p.units) {
      const m = measured(p, u);
      assert.ok(m.wholeFor >= 0.3 + 0.12 * u.words.length - 1e-6, `${JSON.stringify(given)}: "${u.words[0].text}" whole for ${m.wholeFor.toFixed(2)} s`);
      assert.ok(u.gone - u.whole <= 1.2, `${JSON.stringify(given)}: "${u.words[0].text}" stays ${(u.gone - u.whole).toFixed(2)} s`);
      assert.ok(!u.handover && u.gone < u.words[0].sung + 1.9, `${JSON.stringify(given)}: "${u.words[0].text}" is still there when the next word comes`);
    }
    // a hold option really lengthens the stay
    const held = planOf(lines, { ...given, hold: 0.5 });
    held.units.forEach((u, k) => assert.ok(u.gone > p.units[k].gone + 0.4));
  }
});

test('word-pop: words sung close together share a unit (two short words), the later one lighting as it is sung', () => {
  const p = planOf([line('a', 'cape on, cross on a chain', 1, 3, [1, 1.28, 1.56, 1.86, 1.96, 2.04])]);
  assert.ok(p.units.some(u => u.words.length >= 2));
  for (const u of p.units) assert.ok(u.words.length <= 4);
  const pair = p.units.find(u => u.words.length === 2 && !u.words[1].key)!;
  const later = pair.words[1];
  const strength = (t: number) => poseAt(p, t).pieces.find(d => d.unit === pair.id && d.word === 1)?.opacity ?? 0;
  if (later.lit > pair.start + pair.pop + 2 * F) {
    assert.ok(strength(pair.start + pair.pop + F) < 0.5, 'the later word is dim before it is sung');
    assert.ok(later.lit <= later.sung + 1e-6);
  }
  assert.ok(strength(later.lit) > 1 - 1e-9);
  // words a comfortable 0.45 s apart each pop in alone
  const lone = planOf([line('a', 'we run before the thunder', 1, 4, [1, 1.45, 1.9, 2.35, 2.8])]);
  assert.ok(lone.units.every(u => u.words.length === 1));
});

test("word-pop: a part's last unit is gone before the next line of another part (manifest.lyrics), less 0.2 s and a frame, checked with splitByScore", () => {
  for (const room of [0.8, 0.5, 0.3])
    for (const given of LOOKS) {
      const sung = 2;
      const chorus = sung + room + MARGIN;
      const lines = [
        { ...line('v1', 'we run the thunder', 1, sung + 0.3, [1, 1.45, 1.6, sung]), metadata: { section: 'verse' } },
        { ...line('c1', 'light it up', chorus, chorus + 1.2, [chorus, chorus + 0.4, chorus + 0.8]), metadata: { section: 'chorus' } },
        { ...line('v2', 'and the night is ours', chorus + 2, chorus + 4, [chorus + 2, chorus + 2.4, chorus + 2.8, chorus + 3.2, chorus + 3.6]), metadata: { section: 'verse' } },
      ] as LyricLine[];
      const parts = splitByScore(lines, [], { default: 'word-pop', chorus: 'other' } as never, ['word-pop', 'other']);
      const mine = parts.find(x => x.id === 'word-pop')!;
      const p = plan({ lines: mine.lines, region: REGION, options: optionsOf(given), manifest: manifestOf(20, lines), fps: FPS, measure: STAND_IN_MEASURE });
      const last = p.units.filter(u => u.lineIds.includes('v1')).at(-1)!;
      const bound = chorus - MARGIN - F;
      const m = measured(p, last);
      // gone by the bound, unless it would then not stand whole its 0.25 s
      assert.ok(last.gone <= bound + 1e-6 || last.gone <= m.wholeFrom + WHOLE + 2 * F, `room ${room} ${JSON.stringify(given)}: drawn until ${last.gone.toFixed(2)} s, past the bound ${bound.toFixed(2)}`);
      assert.ok(m.wholeFor >= WHOLE - 1e-6, `room ${room} ${JSON.stringify(given)}: whole for ${m.wholeFor.toFixed(2)} s`);
      for (const t of frames(chorus, chorus + 1.2)) assert.deepEqual(boxesAt(p, t), [], `drawn at ${t.toFixed(2)} s, over the other part's line`);
      if (room >= 0.5) assert.ok(last.gone <= bound + 1e-6);
      // with an empty manifest.lyrics it keeps the unbounded behaviour
      const free = planOf(mine.lines, given, REGION, manifestOf(20));
      assert.ok(free.units.filter(u => u.lineIds.includes('v1')).at(-1)!.gone > bound);
    }
});

test('word-pop: key words take the colour, never more than 3 colour changes in a second; a key word is never smaller or dimmer', () => {
  const marked = run(20, 2, 0.25, 0.25).map(l => ({ ...l, metadata: { htmlText: `<b>${l.text.split(' ')[0]}</b> ${l.text.split(' ')[1]}` } }));
  for (const given of LOOKS) {
    const p = planOf(marked, given);
    const o = trusted(optionsOf(given));
    // the colour as drawn, frame by frame: count changes of which words show it
    const changes: number[] = [];
    let prev = '';
    for (const t of frames(0, 22)) {
      const now = poseAt(p, t)
        .pieces.filter(d => d.role === 'key' || d.glow)
        .map(d => d.unit)
        .join();
      if (now !== prev) changes.push(t);
      prev = now;
    }
    for (const at of changes) assert.ok(changes.filter(x => x >= at && x < at + 1 - 1e-9).length <= KEY_CHANGES, `${JSON.stringify(given)}: over 3 key colour changes in the second from ${at.toFixed(2)}`);
    if (o.key === 'colour') assert.ok(p.units.some(u => u.keyColour), 'some key words keep their colour');
    for (const u of p.units)
      for (const t of frames(u.whole, u.exit)) {
        const pcs = poseAt(p, t).pieces.filter(d => d.unit === u.id);
        const keys = pcs.filter(d => u.words[d.word].key);
        for (const k of keys) for (const d of pcs) assert.ok(k.size >= d.size - 1e-6 && k.opacity >= d.opacity - 1e-6);
      }
  }
  // only the marked word takes the colour, never its whole unit
  const p = planOf([line('a', 'cape on', 1, 2, [1, 1.12], '<b>cape</b> on')]);
  const pcs = poseAt(p, 1.6).pieces;
  assert.deepEqual(pcs.map(d => d.role), ['key', 'word']);
  // a song with no marks: each line's longest word is picked
  const q = planOf([line('a', 'we walked into the thunder', 1, 4, [1, 1.6, 2.2, 2.8, 3.4])]);
  assert.deepEqual(q.units.flatMap(u => u.words.filter(w => w.key).map(w => w.text)), ['thunder']);
  // the key colour is never the words' own
  const c = coloursOf(trusted({ colour: { word: '#ffd23f' } }));
  assert.notEqual(c.key, c.word);
  assert.notEqual(coloursOf(trusted({}), { word: '#fff', hero: '#fff' }).key, '#fff');
});

test('word-pop: the outline pill follows the words without jumping: it eases to each unit over 3 frames and is never filled', () => {
  const p = planOf(run(4, 3, 0.45, 0.45), { pill: 'outline' });
  for (let k = 1; k < p.units.length; k++) {
    const u = p.units[k];
    if (!u.follows) continue;
    let last = poseAt(p, u.start - F).pills[0];
    for (const t of frames(u.start, u.start + 4 * F)) {
      const now = poseAt(p, t).pills[0];
      assert.ok(Math.abs(now.w - last.w) <= Math.abs(u.pill!.w - p.units[k - 1].pill!.w) * 0.75 + 1e-6, `the pill jumps at ${t.toFixed(2)} s`);
      last = now;
    }
    assert.ok(Math.abs(poseAt(p, u.start + 3 * F).pills[0].w - u.pill!.w) < 1e-6);
  }
  assert.ok(planOf(run(2, 2, 0.4, 0.4)).units.every(u => u.pill === null));
});

test('word-pop: nothing is drawn after the song ends, and an option of the wrong kind draws the default look', () => {
  assert.deepEqual(trusted({ font: 'Comic', entrance: 'zoom', size: 'big', pop: { scale: 9 }, later: 'x', key: 3, pill: true, edge: 'x', colour: { word: 'not a colour!' } }), DEFAULTS);
  const lines = [line('a', 'still here', 1, 3, [1, 1.5])];
  assert.deepEqual(boxesAt(planOf(lines, { entrance: 'zoom' }), 2.5), boxesAt(planOf(lines), 2.5));
  const p = planOf([line('z', 'the end', 9.5, 9.9, [9.5, 9.7])], {}, REGION, manifestOf(10));
  assert.deepEqual(boxesAt(p, 10 - F), []);
});
