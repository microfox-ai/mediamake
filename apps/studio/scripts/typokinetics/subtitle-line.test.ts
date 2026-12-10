// subtitle-line's tests: the conformance tests every style passes, on the default look and on each variant that
// reaches a member clip's look, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/subtitle-line/options.ts';
import { boxesAt, captionsAt, edgeOf, isKey, opacityAt, plan, resolve } from '../../src/typokinetics/subtitle-line/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

const RED = '#e5303a';
const YELLOW = '#ffd23f';
// member clip → setting (the same table is in the report)
const VARIANTS: Record<string, unknown>[] = [
  { font: 'Bebas Neue', weight: 400, case: 'upper', swap: { mode: 'cut' }, key: { mode: 'none' } }, // 278ad91b104c
  { position: 'bottom', font: 'Anton', weight: 400, case: 'upper', solo: 1.6, words: 4, swap: { mode: 'cut' }, text: { colour: YELLOW }, edge: { style: 'both', width: 0.1 }, key: { mode: 'none' } }, // 973689980ef8
  { swap: { mode: 'cut' }, key: { mode: 'none' } }, // 9a6187ff9cc3, 37cbe0a92292, 19da3c0b702c
  { position: 'bottom', swap: { mode: 'fade', in: 0.3, out: 0.3 }, key: { mode: 'none' } }, // b65234f4b8f0
  { size: 40, key: { colour: RED } }, // 208a2b738f2b, c5191f2c49c9 (with case lower)
  { size: 36, rows: 2, minRows: 2, key: { mode: 'second row', colour: YELLOW } }, // 84548f1c7342
  { case: 'lower', key: { colour: '#3b7bff' } }, // c5191f2c49c9
  { position: 'top', side: 'left', size: 36, swap: { mode: 'cut' }, key: { mode: 'none' } }, // e62587413eff
  { orientation: 'vertical', side: 'right', position: 'top', size: 38 }, // 1b7cf4e2885c
  { words: 3, weight: 800, swap: { mode: 'cut' }, key: { mode: 'none' } }, // dd80c60bbf29
  { key: { mode: 'sung', colour: RED }, swap: { mode: 'cut' } }, // 542db29a220b
  { position: 'bottom', case: 'upper', weight: 800, key: { colour: '#2fd7ee' }, edge: { style: 'both' } }, // b4003e9170d6
  { position: 'bottom', swap: { mode: 'cut' }, key: { mode: 'none' }, edge: { style: 'outline', width: 0.05 } }, // c3f778626934
  { position: 'top', font: 'Anton', weight: 400, case: 'upper', minRows: 2, text: { colour: YELLOW }, edge: { style: 'outline', width: 0.09 }, key: { mode: 'none' } }, // ee905126987d
  { words: 3, position: 'bottom', swap: { mode: 'fade', in: 0.06, out: 0.06 }, key: { mode: 'none' } }, // f19e1e0e9ae2
  { swap: { mode: 'rise' } }, // a small rise (any member that lifts a line in)
];
conform('subtitle-line', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, extra: Partial<LyricLine> = {}): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, texts.length);
  return { id, start, end, text, words: texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })), ...extra } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const rowsAt = (p: ReturnType<typeof planOf>, t: number) => boxesAt(p, t).map(b => b.text);

/** The seconds a caption of the plan is fully shown (opacity 1), counted in small steps. */
const wholeTime = (p: ReturnType<typeof planOf>, from: number, to: number) => {
  let n = 0;
  for (let t = from; t < to; t += 0.005) if (captionsAt(p, t).some(c => c.opacity >= 0.999)) n++;
  return n * 0.005;
};

test('subtitle-line: a line stays whole for its hold after it is sung, and only then leaves', () => {
  const o = optionsOf({});
  const p = planOf([line('a', 2, 6, 'a small caption for the quiet parts')]);
  assert.deepEqual(rowsAt(p, 1.9), []);
  assert.equal(rowsAt(p, 3).join(' '), 'a small caption for the quiet parts');
  // whole until 0.25 s after it is sung, the exit (0.14 s) after that
  assert.ok(captionsAt(p, 6 + o.hold - 0.01)[0].opacity === 1, 'whole for the whole hold');
  assert.ok(captionsAt(p, 6 + o.hold + 0.07)[0].opacity < 1, 'leaving after the hold');
  assert.deepEqual(rowsAt(p, 6 + o.hold + o.swap.out + 0.01), []);
  const longer = planOf([line('a', 2, 6, 'a small caption for the quiet parts')], { hold: 1 });
  assert.equal(captionsAt(longer, 6.9)[0].opacity, 1, 'a longer hold keeps it whole longer');
});

test('subtitle-line: a short line before a gap stays whole for about a second; a 2-word line sung in 0.4 s', () => {
  const p = planOf([line('a', 1, 1.4, 'hold on'), line('b', 20, 22, 'much later')]);
  const whole = wholeTime(p, 0, 10);
  assert.ok(whole >= 0.99 && whole <= 1.05, `whole for ${whole.toFixed(2)} s`);
  assert.deepEqual(rowsAt(p, 5), [], 'and gone well before the gap ends');
  // a longer line gets its reading time: 0.3 s + 0.12 s a word
  const eight = planOf([line('c', 1, 1.5, 'one two three four five six seven eight')]);
  assert.ok(wholeTime(eight, 0, 10) >= 0.3 + 0.12 * 8 - 0.02);
  // the next line's arrival still cuts it short
  const cut = planOf([line('a', 1, 1.4, 'hold on'), line('b', 1.6, 3, 'next one')]);
  assert.equal(rowsAt(cut, 1.65).join(' '), 'next one');
});

test('subtitle-line: a chunk of three words is whole for at least 0.66 s, or joins its neighbour', () => {
  const p = planOf([line('a', 0, 6, 'one two three four five six')], { words: 3 });
  assert.equal(p.captions.length, 2);
  for (const c of p.captions) assert.ok(c.to - c.from - c.fadeIn - c.fadeOut >= 0.3 + 0.12 * 3 - 1e-9);
  const fast = planOf([line('f', 0, 1, 'one two three four five six')], { words: 3 });
  assert.equal(fast.captions.length, 1, 'a second is too short for two chunks of three words');
  const wholeFast = fast.captions[0].to - fast.captions[0].from - fast.captions[0].fadeIn - fast.captions[0].fadeOut;
  assert.ok(wholeFast >= 1, 'a short line is whole for about a second');
});

test('subtitle-line: a caption never has more than two rows at the default size, and two rows are about as long as each other', () => {
  const p = planOf([line('a', 0, 4, 'one two three four five six seven eight nine ten')]);
  const rows = boxesAt(p, 2);
  assert.equal(rows.length, 2);
  assert.ok(Math.abs(rows[0].w - rows[1].w) < rows[0].w * 0.35, 'the rows are of about the same length');
});

test('subtitle-line: the caption sits at the position asked for, inside the region', () => {
  const at = (position: string) => boxesAt(planOf([line('a', 0, 4, 'short line')], { position }), 2)[0];
  const [top, centre, bottom] = ['top', 'centre', 'bottom'].map(at);
  assert.ok(top.y < centre.y && centre.y < bottom.y);
  assert.ok(centre.y + centre.h / 2 > 540 - 5 && centre.y + centre.h / 2 < 540 + 5, 'centre is the middle of the region');
  assert.ok(bottom.y + bottom.h <= REGION.height, 'bottom stays inside');
  const side = (s: string) => boxesAt(planOf([line('a', 0, 4, 'short line')], { side: s }), 2)[0];
  assert.ok(side('left').x < side('centre').x && side('centre').x < side('right').x);
});

test('subtitle-line: a line handed straight to the next one cuts, and a caption after a gap fades in', () => {
  const p = planOf([line('a', 1, 3, 'first line'), line('b', 3, 5, 'second line')]);
  const [a, b] = p.captions;
  assert.equal(a.fadeOut, 0);
  assert.equal(b.fadeIn, 0);
  assert.equal(opacityAt(b, 3), 1);
  // never both lines at once
  for (let t = 0; t < 6; t += 0.02) assert.ok(captionsAt(p, t).length <= 1, `two captions at ${t.toFixed(2)} s`);
  const q = planOf([line('a', 1, 3, 'first line'), line('b', 6, 8, 'second line')]);
  assert.ok(q.captions[0].fadeOut > 0 && q.captions[1].fadeIn > 0);
  assert.equal(opacityAt(q.captions[1], 6), 0);
  assert.equal(opacityAt(q.captions[1], 6.5), 1);
});

test('subtitle-line: cut has no fades; rise lifts a caption into place as it arrives', () => {
  const cut = planOf([line('a', 1, 3, 'first line')], { swap: { mode: 'cut' } }).captions[0];
  assert.equal(cut.fadeIn, 0);
  assert.equal(cut.fadeOut, 0);
  const rise = planOf([line('a', 1, 3, 'first line')], { swap: { mode: 'rise', in: 0.2 } });
  const [early, settled] = [boxesAt(rise, 1.02)[0], boxesAt(rise, 1.5)[0]];
  assert.ok(early.y > settled.y, 'it arrives lower than its place');
  assert.equal(boxesAt(planOf([line('a', 1, 3, 'first line')]), 1.02)[0].y, boxesAt(planOf([line('a', 1, 3, 'first line')]), 1.5)[0].y, 'a fade does not move it');
});

test('subtitle-line: the bold words of the line are its key words; a line with none has no coloured word', () => {
  const marked = line('a', 0, 4, 'we run before the thunder calls', { metadata: { htmlText: 'we run before the <b>thunder</b> calls' } });
  const cap = planOf([marked]).captions[0];
  const segs = cap.rows.flatMap(r => r.segs);
  assert.deepEqual(segs.filter(s => isKey('hero', s, 0, 1)).map(s => s.text.trim()), ['thunder']);
  const plain = planOf([line('b', 0, 4, 'nothing marked here')]).captions[0].rows.flatMap(r => r.segs);
  assert.equal(plain.filter(s => isKey('hero', s, 0, 1)).length, 0);
  // marks that do not split into the line's words are matched by their letters; a run of marks colours every word of it
  const run = line('c', 0, 4, 'one two three four', { metadata: { htmlText: 'one <b>two three</b> four' } });
  assert.deepEqual(planOf([run]).captions[0].rows.flatMap(r => r.segs).filter(s => isKey('hero', s, 0, 1)).map(s => s.text.trim()), ['two', 'three']);
  const odd = line('d', 0, 4, 'say it loud', { metadata: { htmlText: 'say it&nbsp;<strong>loud</strong>' } });
  assert.deepEqual(planOf([odd]).captions[0].rows.flatMap(r => r.segs).filter(s => isKey('hero', s, 0, 1)).map(s => s.text.trim()), ['loud']);
  // none turns the colour off
  assert.equal(planOf([marked], { key: { mode: 'none' } }).captions[0].rows.flatMap(r => r.segs).filter(s => isKey('none', s, 0, 1)).length, 0);
});

test('subtitle-line: sung colours each word from its time, or from an even share of a line with no word times', () => {
  const timed = planOf([line('a', 0, 4, 'one two three four')], { key: { mode: 'sung' } }).captions[0].rows.flatMap(r => r.segs);
  assert.deepEqual(timed.map(s => isKey('sung', s, 0, 1.5)), [true, true, false, false]);
  const untimed = planOf([line('a', 0, 4, 'one two three four', { words: [] })], { key: { mode: 'sung' } }).captions[0].rows.flatMap(r => r.segs);
  assert.deepEqual(untimed.map(s => s.at), [0, 1, 2, 3]);
});

test('subtitle-line: words shows a long line a few words at a time, each caption until the next, none for less than a quarter second', () => {
  const l = line('a', 0, 6, 'one two three four five six seven eight nine ten eleven twelve');
  const p = planOf([l], { words: 3 });
  assert.equal(p.captions.length, 4);
  p.captions.slice(0, -1).forEach((c, i) => assert.equal(c.to, p.captions[i + 1].from));
  for (let t = 0.05; t < 6; t += 0.05) assert.equal(captionsAt(p, t).length, 1, `a caption at ${t.toFixed(2)} s`);
  assert.equal(p.captions.map(c => c.rows.map(r => r.text).join(' ')).join(' '), l.text);
  // fast singing: the short captions join their neighbours
  const fast = planOf([line('f', 0, 0.8, 'one two three four five six seven eight nine')], { words: 2 });
  assert.ok(fast.captions.every(c => c.to - c.from >= 0.3 + 0.12 * c.rows.reduce((n, r) => n + r.segs.length, 0) - 1e-9));
  // no word times: an even share of the line's time
  const none = planOf([{ ...l, words: [] }], { words: 6 });
  assert.deepEqual(none.captions.map(c => c.from), [0, 3]);
});

test('subtitle-line: a caption of one word is drawn bigger with solo', () => {
  const one = (solo: number) => boxesAt(planOf([line('a', 0, 3, 'Rise')], { solo }), 1)[0].h;
  assert.ok(one(1.6) > one(1) * 1.5);
  const two = (solo: number) => boxesAt(planOf([line('a', 0, 3, 'Rise up')], { solo }), 1)[0].h;
  assert.equal(two(1.6), two(1));
});

test('subtitle-line: vertical captions are columns read downward, the first at the right', () => {
  const p = planOf([line('a', 0, 4, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen')], { orientation: 'vertical', side: 'right', size: 48 });
  const cols = boxesAt(p, 2);
  assert.ok(cols.length >= 2);
  assert.ok(cols[0].x > cols[1].x, 'the first column is the rightmost');
  assert.ok(cols.every(c => c.h > c.w), 'columns are taller than wide');
  const inner = REGION.x + REGION.width - edgeOf(REGION, optionsOf({}));
  assert.ok(cols[0].x + cols[0].w <= inner);
});

test('subtitle-line: a vertical Japanese caption takes a step a letter down its column', () => {
  const col = boxesAt(planOf([line('a', 0, 4, '心に描いた', { words: [] })], { orientation: 'vertical', side: 'right', size: 40 }), 2);
  assert.equal(col.length, 1);
  assert.ok(Math.abs(col[0].h - 5 * 40 * 1.05) < 1e-6, `the column is ${col[0].h} tall`);
});

test('subtitle-line: the type scales with the region, and a wrong value falls back to the default look', () => {
  const small = { x: 0, y: 0, width: 480, height: 540 };
  const big = boxesAt(planOf([line('a', 0, 3, 'same words')]), 1)[0].h;
  assert.ok(Math.abs(boxesAt(planOf([line('a', 0, 3, 'same words')], {}, small), 1)[0].h - big / 2) < 0.01);
  const wrong = planOf([line('a', 0, 3, 'same words')], { position: 'sideways', size: 'huge', swap: { mode: 'spin', in: 'x' }, key: 5, edge: { style: 7 } });
  assert.deepEqual(boxesAt(wrong, 1), boxesAt(planOf([line('a', 0, 3, 'same words')]), 1));
  assert.equal(resolve({ position: 'sideways' }).position, 'centre');
});

test('subtitle-line: every variant of the member table plans a different look from the default', () => {
  const l = line('a', 0, 4, 'the quiet words of a lyric line', { metadata: { htmlText: 'the quiet <b>words</b> of a lyric line' } });
  const base = JSON.stringify(planOf([l]));
  const seen = new Set<string>();
  for (const v of VARIANTS) {
    const p = JSON.stringify(planOf([l], v));
    assert.notEqual(p, base, `${JSON.stringify(v)} looks like the default`);
    seen.add(p);
  }
  // every variant of the table is a plan of its own: none shares a plan with another
  assert.equal(seen.size, VARIANTS.length);
});
