// pixel-wipe's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf, PALETTE_NAMES, PALETTES, PATTERNS } from '../../src/typokinetics/pixel-wipe/options.ts';
import { boxesAt, cellAt, cellPaths, colourOf, liveAt, MOST_CELLS, MOST_COLOURS, paletteOf, parseColours, plan, resolve } from '../../src/typokinetics/pixel-wipe/plan.ts';
import { conform, partBound, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// The looks other than the default: every pattern, several palettes, a palette of the person's own. The Review Focus
// tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  { pattern: 'sweep', palette: 'sunset' },
  { pattern: 'diagonal', palette: 'candy', cell: 0.35, ragged: 0 },
  { pattern: 'centre', palette: 'video', gap: 0 },
  { pattern: 'rows', colours: '#ff0055, #00ffaa, #2200ff', speed: 1.6 },
  { pattern: 'random', palette: 'mono', size: 120, caps: false, hold: 1 },
  { pattern: 'sweep', palette: 'arcade', font: 'Anton', weight: 400, cell: 0.1, ragged: 1, speed: 0.5 },
];

conform('pixel-wipe', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine =>
  ({ id, start, end, text, words: [], ...(metadata && { metadata }) }) as unknown as LyricLine;
/** A line whose words are sung `step` seconds apart from `start`. */
const sung = (id: string, start: number, step: number, text: string): LyricLine => {
  const words = text.split(' ').map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + step * 0.8 }));
  return { id, start, end: words.at(-1)!.end, text, words } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = MANIFEST) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: 30, measure: STAND_IN_MEASURE });

test('pixel-wipe: one word at a time, each from the moment it is sung, in the order it is sung, never two at once', () => {
  const lines = [sung('a', 1, 0.5, 'lanterns climb the harbour wall'), sung('b', 4, 0.4, 'light it up')];
  const p = planOf(lines);
  assert.deepEqual(p.words.map(w => w.text), ['LANTERNS', 'CLIMB', 'THE', 'HARBOUR', 'WALL', 'LIGHT', 'IT', 'UP']);
  const seen: string[] = [];
  for (let f = 0; f < 8 * 60; f++) {
    const boxes = boxesAt(p, f / 60);
    assert.ok(boxes.length <= 1, `${boxes.length} words at ${(f / 60).toFixed(2)} s`);
    if (boxes[0] && seen.at(-1) !== boxes[0].text) seen.push(boxes[0].text);
  }
  assert.deepEqual(seen, p.words.map(w => w.text));
  for (const [i, w] of lines.flatMap(l => l.words).entries()) {
    assert.equal(p.words[i].show, w.start, `${w.text} shows as it is sung`);
    assert.equal(boxesAt(p, w.start)[0]?.text, w.text.toUpperCase());
    assert.deepEqual(boxesAt(p, w.start - 1e-3).map(b => b.text).filter(t => t === w.text.toUpperCase()), []);
  }
  // every word sits in the middle of the region
  for (const w of p.words) assert.ok(Math.abs(w.x + w.w / 2 - (REGION.x + REGION.width / 2)) < 1e-6 && Math.abs(w.y + w.size / 2 - REGION.height / 2) < 1e-6);
});

test('pixel-wipe: a line with no word times has its words spread evenly over its time, one after another', () => {
  const p = planOf([line('a', 2, 6, 'four words spread evenly')]);
  assert.deepEqual(p.words.map(w => w.show), [2, 3, 4, 5]);
  assert.deepEqual(p.words.slice(0, 3).map(w => w.hide), [3, 4, 5]);
  assert.ok(p.words[3].hide >= 6, 'the last word stays to the end of its line');
});

test('pixel-wipe: a pass closes over the word before, is whole as the word changes, and clears off the new one', () => {
  for (const pattern of PATTERNS) {
    const p = planOf([sung('a', 2, 0.8, 'first second')], { pattern });
    const pass = p.passes.find(x => x.in === 1)!;
    assert.equal(pass.out, 0, `${pattern}: the pass that puts the second word on takes the first one off`);
    assert.equal(pass.swap, p.words[1].show);
    assert.ok(pass.from < pass.swap && pass.swap < pass.to);
    const cells = pass.ranks.length;
    assert.equal(cells, pass.cols * pass.rows);
    // nothing before it starts or once it is over; every cell whole as the word changes
    assert.deepEqual(liveAt(p, pass.from - 1e-3).cells, []);
    assert.equal(liveAt(p, pass.to).cells.length, 0);
    for (let i = 0; i < cells; i++) assert.equal(cellAt(pass, i, pass.swap), 1, `${pattern}: cell ${i} is not whole at the change`);
    // on the way on the count of cells only grows, on the way off it only falls
    const on = (t: number) => pass.ranks.filter((_, i) => cellAt(pass, i, t) > 0).length;
    let last = 0;
    for (let k = 0; k <= 20; k++) {
      const n = on(pass.from + ((pass.swap - pass.from) * k) / 20);
      assert.ok(n >= last, `${pattern}: cells go off while the pass closes`);
      last = n;
    }
    assert.equal(last, cells);
    for (let k = 0; k <= 20; k++) {
      const n = on(pass.swap + ((pass.to - pass.swap) * k) / 20 - 1e-9);
      assert.ok(n <= last, `${pattern}: cells come on while the pass clears`);
      last = n;
    }
    // the grid covers both words' boxes
    for (const w of p.words) {
      assert.ok(pass.x0 <= w.x + 1e-6 && pass.x0 + pass.cols * pass.cell >= w.x + w.w - 1e-6, `${pattern}: the grid is narrower than ${w.text}`);
      assert.ok(pass.y0 <= w.y + 1e-6 && pass.y0 + pass.rows * pass.cell >= w.y + w.size - 1e-6, `${pattern}: the grid is shorter than ${w.text}`);
    }
  }
});

test('pixel-wipe: a word is never drawn under a cell that is on: it is cut away as cells close, and shows only where they have cleared', () => {
  const p = planOf([sung('a', 2, 0.8, 'first second')]);
  const pass = p.passes.find(x => x.in === 1)!;
  // closing over the first word: a cut that grows a square a started cell, on top of the whole region
  const closing = liveAt(p, pass.from + (pass.swap - pass.from) * 0.6);
  assert.equal(closing.word?.text, 'FIRST');
  const started = pass.ranks.filter(r => pass.from + r * 0.7 * (pass.swap - pass.from) <= pass.from + (pass.swap - pass.from) * 0.6).length;
  assert.equal((closing.clip!.match(/M/g) ?? []).length, 1 + started);
  assert.equal(closing.cells.length, started);
  // clearing off the second word: only the cells that have started to go
  const clearing = liveAt(p, pass.swap + (pass.to - pass.swap) * 0.5);
  assert.equal(clearing.word?.text, 'SECOND');
  const gone = pass.ranks.filter(r => r * 0.7 <= 0.5).length;
  assert.equal((clearing.clip!.match(/M/g) ?? []).length, gone);
  // while a word stands between passes it is whole, with no cell on
  const standing = liveAt(p, (pass.to + p.words[1].hide) / 2 - 0.2);
  assert.deepEqual({ word: standing.word?.text, clip: standing.clip, cells: standing.cells.length }, { word: 'SECOND', clip: null, cells: 0 });
});

test('pixel-wipe: a word with nothing after it stands, then its own pass closes over it and clears away; hold lengthens the stand', () => {
  const stand = (hold: number) => {
    const p = planOf([sung('a', 2, 0.5, 'last word')], { hold });
    const out = p.passes.find(x => x.out === 1 && x.in === null)!;
    assert.ok(out, 'the last word has a pass of its own');
    assert.equal(out.swap, p.words[1].hide);
    assert.ok(out.to > out.swap, 'the cells clear away after the word is gone');
    assert.deepEqual(boxesAt(p, out.swap + 1e-3), []);
    assert.deepEqual(liveAt(p, out.to + 1e-3), { word: null, clip: null, cells: [] });
    return out.from - p.words[1].show;
  };
  assert.ok(stand(0) >= 0.9, `stands ${stand(0).toFixed(2)} s`);
  assert.ok(Math.abs(stand(1) - stand(0) - 1) < 1e-9);
  // after a long gap the next word's pass starts on an empty screen
  const p = planOf([sung('a', 2, 0.5, 'one'), sung('b', 12, 0.5, 'two')]);
  assert.equal(p.passes.find(x => x.in === 1)!.out, null);
  for (let t = 4; t < 11; t += 0.25) assert.deepEqual(liveAt(p, t), { word: null, clip: null, cells: [] }, `${t} s`);
});

test('pixel-wipe: on fast singing the word before gives way: every word shows at its own start, and each has most of its time uncovered', () => {
  const p = planOf([sung('a', 2, 0.2, 'one two three four five six seven eight')]);
  for (const [i, w] of p.words.entries()) {
    assert.ok(Math.abs(w.show - (2 + i * 0.2)) < 1e-9);
    if (i < p.words.length - 1) assert.ok(Math.abs(w.hide - p.words[i + 1].show) < 1e-9);
    const pass = p.passes.find(x => x.in === i)!;
    // the cells close in under a third of the gap and clear in under two fifths of it
    if (i > 0) assert.ok(pass.swap - pass.from <= 0.3 * 0.2 + 1e-9);
    if (i < p.words.length - 1) assert.ok(pass.to - pass.swap <= 0.4 * 0.2 + 1e-9);
  }
  // passes never run into one another
  const sorted = [...p.passes].sort((a, b) => a.from - b.from);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].from >= sorted[i - 1].to - 1e-9, `${sorted[i].id} starts before ${sorted[i - 1].id} is over`);
});

test('pixel-wipe: lateness never grows: on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is on time and the run ends as a lone line does', () => {
  for (const fps of [24, 30, 60]) assert.deepEqual(runProblems({ plan, boxesAt, optionsOf }, {}, fps), [], `${fps} fps`);
});

test("pixel-wipe: the part bound: a word has gone 0.2 s and a frame before another part's next line, by the plan's own exit", () => {
  const lines = [sung('a', 1, 0.5, 'held by this part'), line('b', 3.5, 5, 'sung by the other part'), sung('c', 6, 0.5, 'this part again')];
  const own = [lines[0], lines[2]];
  const p = plan({ lines: own, region: REGION, options: optionsOf({ hold: 2 }), manifest: { ...MANIFEST, lyrics: lines }, fps: 30, measure: STAND_IN_MEASURE });
  assert.equal(boxesAt(p, 3.1)[0]?.text, 'PART', 'still there 0.4 s before the other line');
  for (let f = Math.ceil((3.5 - 0.2 - 1 / 30) * 30); f < 5.5 * 30; f++) {
    assert.deepEqual(boxesAt(p, f / 30), [], `${(f / 30).toFixed(2)} s`);
    assert.deepEqual(liveAt(p, f / 30).cells, [], `cells at ${(f / 30).toFixed(2)} s`);
  }
  // with no other part (the song's lines are its own), the hold runs its time
  const alone = plan({ lines: own, region: REGION, options: optionsOf({ hold: 2 }), manifest: { ...MANIFEST, lyrics: own }, fps: 30, measure: STAND_IN_MEASURE });
  assert.equal(boxesAt(alone, 4)[0]?.text, 'PART');
  // and on the made-up songs split every line and every two lines, before the shelf's windows are applied
  assert.deepEqual(partBound({ plan, boxesAt, optionsOf }, {}, true).problems, []);
});

test('pixel-wipe: a long word is made smaller to fit, and a small region gets a small word and a grid inside it', () => {
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const p = planOf([sung('a', 1, 0.8, 'hi extraordinarily')], {}, small);
  const [hi, long] = p.words;
  assert.ok(long.size < hi.size && hi.size < DEFAULTS.size);
  for (const w of p.words) assert.ok(w.x >= small.x && w.x + w.w <= small.x + small.width + 1e-6 && w.y >= small.y && w.y + w.size <= small.y + small.height + 1e-6);
  for (const pass of p.passes) assert.ok(pass.cols * pass.rows <= MOST_CELLS);
  // a fine grid over a long word is held to the most cells
  const fine = planOf([sung('a', 1, 0.8, 'extraordinarily')], { cell: 0.06, size: 600 }, { x: 0, y: 0, width: 1920, height: 1080 });
  for (const pass of fine.passes) assert.ok(pass.cols * pass.rows <= MOST_CELLS && pass.cols * pass.rows > MOST_CELLS / 2, `${pass.cols} × ${pass.rows}`);
  // cell sets the cells' size against the word
  const big = planOf([sung('a', 1, 0.8, 'word')], { cell: 0.5 }).passes[0];
  const tiny = planOf([sung('a', 1, 0.8, 'word')], { cell: 0.1 }).passes[0];
  assert.ok(Math.abs(big.cell / tiny.cell - 5) < 1e-6);
});

test('pixel-wipe: a palette of your own is read from hex colours, and anything else in the text is skipped', () => {
  assert.deepEqual(parseColours('#FF0055, 0fa;  #2200ff'), ['#ff0055', '#00ffaa', '#2200ff']);
  assert.deepEqual(parseColours('red, #12, #1234567, rgb(1,2,3), #abc'), ['#aabbcc']);
  assert.deepEqual(parseColours(''), []);
  assert.deepEqual(parseColours(12345), []);
  assert.deepEqual(parseColours(null), []);
  assert.equal(parseColours(Array.from({ length: 40 }, () => '#123456').join(',')).length, MOST_COLOURS);
});

test('pixel-wipe: the cells take the named palette, your own colours instead when there are some, and the video’s own for `video`', () => {
  for (const name of PALETTE_NAMES) {
    if (name === 'video') continue;
    const colours = paletteOf({ palette: name, colours: '' });
    assert.deepEqual(colours, PALETTES[name]);
    assert.ok(colours.length >= 3 && colours.length <= 6, `${name} has ${colours.length} colours`);
    for (const c of colours) assert.match(c, /^#[0-9a-f]{6}$/, `${name}: ${c}`);
  }
  assert.deepEqual(paletteOf({ palette: 'fire', colours: '#111111, nope, #222' }), ['#111111', '#222222']);
  // nothing that parses: the named palette stays
  assert.deepEqual(paletteOf({ palette: 'fire', colours: 'nope' }), PALETTES.fire);
  assert.deepEqual(paletteOf({ palette: 'video', colours: '' }, { word: '#ffffff', hero: '#ff3366', accent: '#00ff87' }), ['#00ff87', '#ff3366', '#ffffff']);
  assert.deepEqual(paletteOf({ palette: 'video', colours: '' }, { word: '#fff', hero: '#fff' }), ['#ffffff']);
  assert.deepEqual(paletteOf({ palette: 'video', colours: '' }), PALETTES.neon);
  assert.deepEqual(paletteOf({ palette: 'no-such' as never, colours: '' }), PALETTES.neon);
  // a tint is a place in the palette
  assert.equal(colourOf(['a', 'b', 'c'], 0), 'a');
  assert.equal(colourOf(['a', 'b', 'c'], 0.5), 'b');
  assert.equal(colourOf(['a', 'b', 'c'], 0.9999999), 'c');
  assert.equal(colourOf(['a', 'b', 'c'], 5), 'c');
});

test('pixel-wipe: a cell has the same colour and the same turn on every render, and a grid is of several colours', () => {
  const lines = [sung('a', 2, 0.7, 'same every time')];
  const a = planOf(lines);
  const b = planOf(lines);
  assert.deepEqual(b.passes, a.passes);
  const palette = paletteOf(a.options);
  for (const pass of a.passes) {
    for (const [i, tint] of pass.tints.entries()) assert.ok(tint >= 0 && tint < 1 && pass.ranks[i] >= 0 && pass.ranks[i] < 1);
    assert.ok(new Set(pass.tints.map(tint => colourOf(palette, tint))).size >= 3, `${pass.id}: one colour only`);
  }
  // a frame is the same whatever was drawn before it
  const ts = Array.from({ length: 60 }, (_, i) => 1.7 + i * 0.03);
  const forwards = ts.map(t => JSON.stringify(liveAt(a, t)));
  assert.deepEqual([...ts].reverse().map(t => JSON.stringify(liveAt(a, t))).reverse(), forwards);
  // two words of one pattern do not get the same grid
  assert.notDeepEqual(a.passes[0].tints.slice(0, 12), a.passes[1].tints.slice(0, 12));
  // the cells that are on are drawn as one path a colour, every cell in one of them
  const mid = a.passes[0];
  const { cells } = liveAt(a, mid.swap);
  const paths = cellPaths(cells, palette);
  assert.ok(paths.length >= 3 && paths.every(x => palette.includes(x.colour)));
  assert.equal(paths.reduce((sum, x) => sum + (x.d.match(/M/g) ?? []).length, 0), cells.length);
});

test('pixel-wipe: the pattern sets the order: a sweep runs across, the rows run down, the centre opens outwards', () => {
  const lines = [sung('a', 2, 0.8, 'pattern')];
  const col = (i: number, cols: number) => i % cols;
  const row = (i: number, cols: number) => Math.floor(i / cols);
  const sweep = planOf(lines, { pattern: 'sweep', ragged: 0 }).passes[0];
  for (let i = 0; i < sweep.ranks.length; i++) assert.ok(Math.abs(sweep.ranks[i] - Math.min(0.999, col(i, sweep.cols) / (sweep.cols - 1))) < 1e-9);
  const rows = planOf(lines, { pattern: 'rows', ragged: 0 }).passes[0];
  for (let i = sweep.cols; i < rows.ranks.length; i++) assert.ok(rows.ranks[i] > rows.ranks[(row(i, rows.cols) - 1) * rows.cols], 'a lower row goes later than the row above starts');
  const centre = planOf(lines, { pattern: 'centre', ragged: 0 }).passes[0];
  const middle = Math.floor(centre.rows / 2) * centre.cols + Math.floor(centre.cols / 2);
  assert.ok(centre.ranks[middle] < centre.ranks[0] && centre.ranks[middle] < centre.ranks.at(-1)!);
  const diagonal = planOf(lines, { pattern: 'diagonal', ragged: 0 }).passes[0];
  assert.ok(diagonal.ranks[0] < diagonal.ranks.at(-1)!);
  // gap leaves room between cells; with none, neighbours touch
  const solid = planOf(lines, { gap: 0 });
  assert.ok(liveAt(solid, solid.passes[0].swap).cells.every(c => Math.abs(c.side - solid.passes[0].cell) < 1e-9));
  const open = planOf(lines, { gap: 0.3 });
  assert.ok(liveAt(open, open.passes[0].swap).cells.every(c => Math.abs(c.side - 0.7 * open.passes[0].cell) < 1e-9));
});

test('pixel-wipe: speed shortens the wipes; a marked word is told apart; capitals can be left off', () => {
  const time = (speed: number) => {
    const pass = planOf([sung('a', 5, 2, 'slow word')], { speed }).passes.find(x => x.in === 1)!;
    return pass.to - pass.from;
  };
  assert.ok(time(2) < time(1) && time(1) < time(0.5));
  const marked = planOf([{ ...sung('a', 1, 0.6, 'we run harbour tonight'), metadata: { htmlText: 'we run <b>harbour</b> tonight' } } as LyricLine]);
  assert.deepEqual(marked.words.filter(w => w.hero).map(w => w.text), ['HARBOUR']);
  assert.deepEqual(planOf([sung('a', 1, 0.6, 'Mixed Case')], { caps: false }).words.map(w => w.text), ['Mixed', 'Case']);
});

test('pixel-wipe: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { size: 'big', palette: 'rainbow', pattern: 'zigzag', cell: 'tiny', gap: 9, ragged: -4, speed: -3, hold: 99, colours: 7, caps: 'yes' };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.palette, 'neon');
  assert.equal(o.pattern, 'random');
  assert.equal(o.cell, DEFAULTS.cell);
  assert.equal(o.gap, 0.5);
  assert.equal(o.ragged, 0);
  assert.equal(o.speed, 0.4);
  assert.equal(o.hold, 3);
  assert.equal(o.colours, '');
  assert.equal(o.caps, true);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('pixel-wipe: every variant is a different plan from the default', () => {
  const lines = [sung('a', 1, 0.7, 'we run harbour tonight')];
  const key = (o: unknown) => {
    const p = planOf(lines, o);
    return JSON.stringify([p.words.map(w => [w.text, w.size, w.hide]), p.passes.map(x => [x.from, x.to, x.cell, x.ranks.slice(0, 8)]), paletteOf(p.options, { word: '#ffffff', hero: '#ff3366' }), p.options.gap]);
  };
  const base = key({});
  const seen = new Set<string>();
  for (const v of VARIANTS) {
    const k = key(v);
    assert.notEqual(k, base, `${JSON.stringify(v)} plans like the default`);
    seen.add(k);
  }
  assert.equal(seen.size, VARIANTS.length);
});
