// decode's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/decode/options.ts';
import { boxesAt, glyphFor, kindOf, letterStateAt, plan, resolve, scrambleColourOf, stepGlyph, stripAt, type StylePlan } from '../../src/typokinetics/decode/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look: every one is a row of the member → setting table in the
// report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 3730bed7a9b2: digits roll through slots like a counter, in a heavy serif
  { scramble: 'roll', font: 'Playfair Display', weight: 900, size: 160, align: 'center' },
  // efe0602d8d8b: letters spin through columns and stop, caps in a clean sans
  { scramble: 'reels', font: 'Montserrat', weight: 700, caps: true, wave: 'centre', size: 110 },
  // a8f085570d4f: heavy block capitals scramble and lock in a scattered order
  { font: 'Anton', weight: 400, caps: true, size: 150, wave: 'random', speed: 0.8 },
  // 3933134f303b, 73dab06d6d5b: glitch blocks decoding a small left-set line, then cutting
  { font: 'Space Mono', glyphs: 'blocks', align: 'left', size: 72, wave: 'right', speed: 1.4, exit: 'cut' },
  // b71ada7c2e57: red symbols filling out from the middle
  { font: 'Space Mono', glyphs: 'symbols', wave: 'centre', caps: true, scrambleColour: '#e5202e', speed: 1.2 },
  // each word decodes as it is sung
  { follow: 'words' },
];

conform('decode', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, timed = false): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, texts.length);
  const words = timed ? texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [];
  return { id, start, end, text, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const real = (u: StylePlan['units'][number]) => u.letters.filter(c => c.kind !== 'keep');

test('decode: the front crosses a line in a quarter to half a second and each letter scrambles for several frames', () => {
  for (const text of ['Always cooking something', 'a few more words to cross the line with']) {
    const u = planOf([line('a', 2, 8, text)]).units[0];
    const letters = real(u);
    const begins = letters.map(c => c.inFrom);
    const front = Math.max(...begins) - Math.min(...begins);
    assert.ok(front >= 0.22 && front <= 0.5, `the front takes ${front.toFixed(2)} s`);
    for (const c of letters) assert.ok(c.inLand - c.inFrom >= 5 / 30 - 1e-9, `a letter scrambles for ${(c.inLand - c.inFrom).toFixed(2)} s`);
    // left to right: a later letter in a row begins no earlier
    for (let i = 1; i < letters.length; i++) if (letters[i].row === letters[i - 1].row) assert.ok(letters[i].inFrom >= letters[i - 1].inFrom - 1e-9);
  }
});

test('decode: the line stands whole for its reading time wherever the spacing allows; closer lines get a shorter decode, not a shorter stand', () => {
  // two words: 0.3 + 0.24 s to read, and the decode itself takes at least about 0.32 s, so the rule holds from 0.9 s apart
  const standOf = (gap: number, text: string) => {
    const p = planOf([line('a', 2, 2 + gap - 0.1, text), line('b', 2 + gap, 2 + 2 * gap - 0.1, text)]);
    const [a, b] = p.units;
    return { stand: Math.min(...real(b).map(c => c.inFrom)) - a.settled, decode: a.settled - a.from, a };
  };
  const two = 'Glasses on,';
  for (const gap of [0.9, 1.0, 1.2, 1.6]) {
    const { stand } = standOf(gap, two);
    assert.ok(stand >= 0.3 + 0.12 * 2 - 1e-6, `two words at ${gap} s apart: stands ${stand.toFixed(2)} s`);
  }
  for (const gap of [0.55, 0.7]) {
    const { stand, decode } = standOf(gap, two);
    // the least spacing cannot give the reading time; the decode is then as short as it goes and the stand is what is left
    assert.ok(decode <= 0.34, `two words at ${gap} s apart: the decode takes ${decode.toFixed(2)} s`);
    assert.ok(stand >= gap - 0.34, `two words at ${gap} s apart: stands only ${stand.toFixed(2)} s`);
  }
  for (const gap of [0.9, 1.2, 1.6]) {
    const words = 'run before the thunder';
    const { stand, a } = standOf(gap, words);
    if (gap >= 1.2) assert.ok(stand >= 0.3 + 0.12 * 4 - 1e-6, `four words at ${gap} s apart: stands ${stand.toFixed(2)} s`);
    const front = Math.max(...real(a).map(c => c.inFrom)) - Math.min(...real(a).map(c => c.inFrom));
    assert.ok(front >= 0.14, `gap ${gap}: front ${front.toFixed(2)} s`);
  }
  // a roomy line keeps the full front
  const roomy = planOf([line('a', 2, 8, 'Always cooking something')]).units[0];
  assert.ok(Math.max(...real(roomy).map(c => c.inFrom)) - Math.min(...real(roomy).map(c => c.inFrom)) >= 0.22);
});

test('decode: a line with room stands whole for the whole of its sung time, then scrambles away and is gone', () => {
  const u = planOf([line('a', 2, 6, 'stand and be read')]).units[0];
  assert.ok(u.settled - u.from <= 0.8, `decoded by ${(u.settled - u.from).toFixed(2)} s in`);
  assert.ok(u.leaves >= 6 - 1e-9, `starts to leave at ${u.leaves.toFixed(2)} s, before the line ends`);
  // while it stands nothing changes
  for (const t of [u.settled + 0.05, 4, 5.9]) for (const c of real(u)) assert.equal(letterStateAt(c, t).kind, 'real');
  // the exit is a scramble, then nothing
  const mid = real(u).map(c => letterStateAt(c, (u.leaves + u.to) / 2).kind);
  assert.ok(mid.includes('scramble'), 'no letter scrambles on the way out');
  for (const c of u.letters) assert.equal(letterStateAt(c, u.to + 0.01).kind, 'blank');
  // exit: cut leaves with no scramble
  const cut = planOf([line('a', 2, 6, 'stand and be read')], { exit: 'cut' }).units[0];
  assert.ok(cut.to - cut.leaves < 0.05);
});
function times(a: number, b: number, n: number) {
  return Array.from({ length: n }, (_, i) => a + ((i + 0.5) * (b - a)) / n);
}

test('decode: a handover is one pass: an old letter stays until the new line reaches its place, then the new letter lands there', () => {
  const p = planOf([line('a', 2, 3.4, 'hold the line'), line('b', 3.6, 5, 'hold the door')]);
  const [a, b] = p.units;
  assert.equal(p.units.length, 2);
  assert.ok(Math.abs(a.leaves - b.from) < 1e-9, 'the old line leaves when the new one starts');
  // in the same place (same words at the start): the old letter is gone exactly when its partner starts to scramble
  const pairs = real(a).filter(c => real(b).some(d => d.inFrom === c.outEnd));
  assert.ok(pairs.length >= 8, `only ${pairs.length} letters hand over to a partner`);
  for (const c of pairs) {
    assert.equal(c.outAt, c.outEnd, 'a partnered old letter has no scramble of its own');
    assert.equal(letterStateAt(c, c.outEnd - 1e-4).kind, 'real');
  }
  // nothing blanks between the two lines: some letter shows at every moment
  for (const t of times(a.from + 0.5, b.settled, 100)) assert.ok(boxesAt(p, t).length > 0, `nothing shows at ${t.toFixed(2)} s`);
});

test('decode: scrambled glyphs are seeded (the same every render), step every 2 frames, and keep the letter\'s kind', () => {
  const c = real(planOf([line('a', 1, 4, 'Hello World 2026')]).units[0])[0];
  assert.equal(stepGlyph(c, 1.234, 'match', 'in'), stepGlyph(c, 1.234, 'match', 'in'));
  const u = planOf([line('a', 1, 4, 'Hello World 2026')]).units[0];
  for (const l of real(u)) {
    const seen = new Set<string>();
    for (let step = 0; step < 60; step++) {
      const g = glyphFor(l, step, 'match');
      assert.notEqual(g, l.ch);
      seen.add(g);
      if (l.kind === 'digit') assert.ok(/[0-9#@$%&*+=?<>/\\|~^!;:]/.test(g), `a digit shows "${g}"`);
    }
    assert.ok(seen.size > 3, `a ${l.kind} letter shows only ${seen.size} glyphs`);
  }
  // no glyph changes more often than every 2 frames at 30 fps
  const l0 = real(u)[0];
  let changes = 0;
  let last = stepGlyph(l0, 0, 'match', 'in');
  for (let f = 1; f <= 60; f++) {
    const g = stepGlyph(l0, f / 30, 'match', 'in');
    if (g !== last) changes++;
    last = g;
  }
  assert.ok(changes <= 31, `${changes} changes in 60 frames`);
  for (const set of ['symbols', 'blocks'] as const) assert.notEqual(glyphFor(l0, 3, set), l0.ch);
});

test('decode: capitals scramble to capitals; Telugu and Japanese scramble with the line\'s own letters, never Latin ones', () => {
  assert.deepEqual(['A', 'a', '7', 'మ', '心', ' ', '!'].map(kindOf), ['upper', 'lower', 'digit', 'other', 'other', 'keep', 'keep']);
  const u = planOf([line('a', 1, 5, 'మనసు పాట 心の歌')]).units[0];
  const own = new Set([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment('మనసు పాట 心の歌')].map(x => x.segment).filter(ch => ch.trim()));
  for (const c of real(u)) {
    assert.equal(c.kind, 'other');
    for (let s = 0; s < 40; s++) {
      const g = glyphFor(c, s, 'match');
      assert.ok(!/[A-Za-z]/.test(g), `a Latin letter "${g}" scrambles a letter of another script`);
      assert.ok(own.has(g) || '#@$%&*+=?<>/\\|~^!;:'.includes(g), `"${g}" is neither one of the line's own letters nor a symbol`);
    }
  }
  const caps = real(planOf([line('a', 1, 4, 'LOUD')]).units[0]);
  for (const c of caps) for (let s = 0; s < 30; s++) assert.ok(!/[a-z]/.test(glyphFor(c, s, 'match')), 'a lower case letter scrambles a capital');
});

test('decode: a roll or a reel slides a column of glyphs through the slot and ends on the real letter', () => {
  const c = real(planOf([line('a', 1, 4, 'ab')]).units[0])[0];
  for (const kind of ['roll', 'reels'] as const) {
    const end = stripAt(c, 1, 'in', kind, 'match');
    assert.deepEqual(end.items.filter(i => Math.abs(i.y) < 0.9).map(i => [i.ch, Math.round(i.y * 1e6) / 1e6 + 0]), [[c.ch, 0]], `${kind}: it ends on the real letter at rest`);
    const start = stripAt(c, 0, 'in', kind, 'match');
    assert.ok(start.items.filter(i => Math.abs(i.y) < 1).every(i => !i.real) && start.items.length >= 1, `${kind}: it starts on other glyphs`);
    const mid = stripAt(c, 0.5, 'in', kind, 'match');
    assert.ok(mid.items.every(i => Math.abs(i.y) < 1.3));
    const out = stripAt(c, 0.6, 'out', kind, 'match');
    assert.ok(out.alpha < 1 && out.alpha > 0);
  }
});

test('decode: follow = words lands each word as it is sung, still decoded early enough to read', () => {
  const lines = [line('a', 2, 5, 'one two three four five six', true), line('b', 6, 9, 'and then it ends', true)];
  const lineMode = planOf(lines).units[0];
  const words = planOf(lines, { follow: 'words' }).units[0];
  assert.ok(words.settled > lineMode.settled + 0.3, 'following the words is not later than decoding as a whole');
  assert.ok(real(words)[0].inLand < real(words).at(-1)!.inLand);
  assert.ok(words.leaves - words.settled >= 0.3 + 0.12 * 6 - 1e-6, 'the line is not whole long enough to read');
  // no word times: decoded as a whole at the start, the same as follow = line
  const bare = lines.map(l => ({ ...l, words: [] }));
  assert.deepEqual(planOf(bare, { follow: 'words' }).units[0].letters.map(c => c.inLand), planOf(bare).units[0].letters.map(c => c.inLand));
});

test('decode: a wave option changes where the front starts, and each variant plans differently from the default', () => {
  const lines = [line('a', 2, 6, 'decode me now', true)];
  const startOf = (wave: string) => {
    const u = planOf(lines, { wave }).units[0];
    const ls = real(u);
    return { first: ls.indexOf(ls.reduce((m, c) => (c.inFrom < m.inFrom ? c : m))), n: ls.length };
  };
  assert.equal(startOf('left').first, 0);
  assert.equal(startOf('right').first, startOf('right').n - 1);
  const centre = startOf('centre');
  assert.ok(Math.abs(centre.first - centre.n / 2) < 4, `centre starts at ${centre.first} of ${centre.n}`);
  const sig = (o: unknown) => JSON.stringify(planOf(lines, o).units[0].letters.map(c => [c.x.toFixed(1), c.inFrom.toFixed(3), c.outAt.toFixed(3)]));
  const seen = new Set<string>([sig({})]);
  for (const v of VARIANTS) {
    const s = sig(v);
    assert.ok(!seen.has(s), `variant ${JSON.stringify(v)} plans as another look does`);
    seen.add(s);
  }
});

test('decode: option values of the wrong kind or an unknown choice fall back to the default look; the scramble colour is never the word colour', () => {
  assert.deepEqual(resolve({ scramble: 'nope', wave: 7, speed: 'fast', size: NaN, follow: null }), resolve({}));
  assert.equal(scrambleColourOf({ scrambleColour: '' }), '#8b6bff');
  assert.equal(scrambleColourOf({ scrambleColour: '' }, { accent: '#ff0066' }), '#ff0066');
  assert.equal(scrambleColourOf({ scrambleColour: '#00ff00' }, { accent: '#ff0066' }), '#00ff00');
  assert.notEqual(scrambleColourOf({ scrambleColour: '' }).toLowerCase(), '#ffffff');
});

test('decode: at a handover between rows of different counts no old letter is off its own row or over a landed new letter', () => {
  const pairs: [string, string][] = [
    ['The victor decides now and then', 'Glasses on'],
    ['Glasses on', 'The victor decides now and then'],
    ['one two three four five', 'one two three four six'],
  ];
  for (const [first, second] of pairs) {
    const p = planOf([line('a', 2, 3.1, first), line('b', 3.3, 4.6, second)]);
    const [a, b] = p.units;
    const rowsOf = new Set(a.rows.map(r => r.y));
    for (const t of times(a.from, b.settled + 0.2, 200)) {
      const olds = a.letters.filter(c => c.kind !== 'keep' && letterStateAt(c, t).kind !== 'blank');
      const news = b.letters.filter(c => c.kind !== 'keep' && letterStateAt(c, t).kind === 'real');
      for (const c of olds) assert.ok(rowsOf.has(c.y), `an old letter is off its row at ${t.toFixed(2)} s`);
      for (const o of olds)
        for (const n of news) {
          const ox = Math.min(o.x + o.w, n.x + n.w) - Math.max(o.x, n.x);
          const oy = Math.min(o.y + a.size, n.y + b.size) - Math.max(o.y, n.y);
          // where an old letter and a landed new one share a place, the old one has been given up
          if (ox > 1 && oy > 1) assert.equal(letterStateAt(o, t).kind, 'blank', `"${o.ch}" lies under the landed "${n.ch}" at ${t.toFixed(2)} s`);
        }
    }
    // an old letter that is not handed on is cut, with no scramble drawn off its slot
    for (const c of a.letters) if (c.kind !== 'keep' && c.outAt === c.outEnd) assert.equal(letterStateAt(c, c.outEnd + 1e-6).kind, 'blank');
  }
});
