// bar-wipe's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/bar-wipe/options.ts';
import { barColourOf, boxesAt, liveAt, plan, resolve } from '../../src/typokinetics/bar-wipe/plan.ts';
import { wipeAt } from '../../src/typokinetics/bar-wipe/wipe.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look: every one is a row of the member → setting table in the
// report, and the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 9f2a34d1560e: an opening frame, mixed case, the last word of a line in the bar's colour
  { bars: 'frame', caps: false, emphasis: 'last', weight: 700, size: 96 },
  // 1d03e6b22e75: a small centred two-line block, a wide slanted bar sweeping over it
  { bars: 'diagonal', font: 'Bebas Neue', weight: 400, align: 'center', size: 72, barSize: 2.5, slant: 25, emphasis: 'none' },
  // f1714fe392e8: one wide bar over the whole title
  { bars: 'slats', slats: 1, barSize: 4, font: 'Bebas Neue', weight: 400, size: 150, emphasis: 'none' },
  // 76b63202608b: a thin bar the words slide out of
  { bars: 'single', font: 'Bebas Neue', weight: 400, align: 'center', size: 110, emphasis: 'none' },
  // 7eb8e9cfbea9: a few thick blocks that slide across
  { bars: 'slats', slats: 3, barSize: 5, align: 'center', size: 80, emphasis: 'none' },
  // e471a0aee5f2: a thin frame opening on a serif line
  { bars: 'frame', font: 'Playfair Display', weight: 700, caps: false, align: 'center', barSize: 0.35, emphasis: 'none' },
  // 681f9af0a048: a window that opens on centred words, a little quicker
  { bars: 'frame', align: 'center', weight: 600, barSize: 0.6, emphasis: 'none', speed: 1.2 },
  // 877f9472e323: a straight bar sweeping across heavy slab type
  { bars: 'diagonal', slant: 0, barSize: 2, font: 'Alfa Slab One', weight: 400, align: 'center', size: 80 },
  // a3f46ed9c325: narrow strips stepping across giant block letters, quick, one running into the next
  { bars: 'slats', slats: 4, barSize: 3, font: 'Anton', weight: 400, align: 'center', size: 160, speed: 1.4, overlap: 0.8, emphasis: 'none' },
];

conform('bar-wipe', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const line = (id: string, start: number, end: number, text: string, metadata?: Record<string, unknown>): LyricLine =>
  ({ id, start, end, text, words: [], ...(metadata && { metadata }) }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });
const KINDS = ['slats', 'diagonal', 'frame', 'single'] as const;

test('bar-wipe: the wipe on and off are quick; the line stands whole and still for most of its time', () => {
  for (const bars of KINDS) {
    const p = planOf([line('a', 2, 6, 'stand and be read')], { bars });
    const u = p.units[0];
    assert.ok(u.spec.enterEnd - u.from <= 0.6 && u.spec.enterEnd - u.from >= 0.09, `${bars}: wipe on takes ${(u.spec.enterEnd - u.from).toFixed(2)} s`);
    assert.ok(u.to - u.spec.exitFrom <= 0.5, `${bars}: wipe off takes ${(u.to - u.spec.exitFrom).toFixed(2)} s`);
    assert.ok(u.spec.exitFrom - u.spec.enterEnd >= 0.7 * (u.to - u.from), `${bars}: stands ${(u.spec.exitFrom - u.spec.enterEnd).toFixed(2)} s of ${(u.to - u.from).toFixed(2)}`);
    // whole, still and with no bar while it stands
    const mid = wipeAt(u.spec, (u.spec.enterEnd + u.spec.exitFrom) / 2);
    assert.deepEqual({ clip: mid.clip, bar: mid.bar, rows: mid.rows, shown: mid.shown }, { clip: null, bar: '', rows: null, shown: true });
  }
});

test('bar-wipe: a bar is on screen only while it moves, and a wipe on ends with the whole line and no bar', () => {
  for (const bars of KINDS) {
    const u = planOf([line('a', 2, 6, 'two rows of words here to wrap over rows')], { bars, size: 130 }).units[0];
    const s = u.spec;
    let barSeen = false;
    for (let t = u.from; t < u.to; t += 1 / 60) {
      const w = wipeAt(s, t);
      if (w.bar) {
        barSeen = true;
        assert.ok((t >= u.from && t < s.enterEnd) || (t >= s.exitFrom && t < u.to), `${bars}: a bar at ${t.toFixed(2)} s while the line stands`);
      }
    }
    assert.ok(barSeen, `${bars}: no bar is ever drawn`);
    // just before the stand the line is (nearly) all there; just before it is gone, (nearly) none
    assert.deepEqual(wipeAt(s, s.enterEnd).bar, '');
    assert.equal(wipeAt(s, s.enterEnd - 1e-4).shown, true);
    assert.equal(wipeAt(s, u.from).shown, false, `${bars}: shows something at the very first instant of the wipe on`);
  }
});

test('bar-wipe: the wipe off never eats the time to read, only the next line may cut it short', () => {
  const words = 'one two three four five six seven eight';
  const p = planOf([line('a', 1, 1.5, words)]);
  const u = p.units[0];
  assert.ok(u.spec.exitFrom - u.spec.enterEnd >= 0.3 + 0.12 * 8 - 1e-9, `stands ${(u.spec.exitFrom - u.spec.enterEnd).toFixed(2)} s`);
  // a short line with no line after it stands for about a second
  const short = planOf([line('a', 1, 1.2, 'hi there')]).units[0];
  assert.ok(short.spec.exitFrom - short.spec.enterEnd >= 0.99);
  // the next line cuts it: it is wiping off as the next wipes on
  const two = planOf([line('a', 1, 6, 'first line here'), line('b', 3, 6, 'second line here')]).units;
  // slats: one pass of bars takes the old line off and puts the new one on
  assert.ok(Math.abs(two[0].spec.exitFrom - two[1].from) < 1e-9 && Math.abs(two[0].to - two[1].spec.enterEnd) < 1e-9);
  const framed = planOf([line('a', 1, 6, 'first line here'), line('b', 3, 6, 'second line here')], { bars: 'frame' }).units;
  assert.ok(framed[0].to <= framed[1].from + 0.4 * (framed[0].to - framed[0].spec.exitFrom) + 1e-6);
  assert.ok(framed[0].spec.exitFrom < framed[1].from);
});

test('bar-wipe: hold really lengthens the time a line stands', () => {
  const stand = (hold: number) => {
    const u = planOf([line('a', 1, 1.2, 'short line')], { hold }).units[0];
    return u.spec.exitFrom - u.spec.enterEnd;
  };
  assert.ok(stand(1) > stand(0) + 0.9);
});

test('bar-wipe: a fast chant still stands each line long enough to read', () => {
  const lines = Array.from({ length: 6 }, (_, i) => line(`c${i}`, 5 + i * 0.8, 5.8 + i * 0.8, 'hit it'));
  const p = planOf(lines);
  for (const u of p.units.slice(0, -1)) assert.ok(u.spec.exitFrom - u.spec.enterEnd >= 0.3 + 0.12 * 2 - 1e-9, `stands ${(u.spec.exitFrom - u.spec.enterEnd).toFixed(2)} s`);
});

test('bar-wipe: speed shortens the wipes, and a hero word or the last word takes the bar colour', () => {
  const slow = planOf([line('a', 1, 4, 'we run harbour tonight')], { speed: 0.5 }).units[0];
  const quick = planOf([line('a', 1, 4, 'we run harbour tonight')], { speed: 2 }).units[0];
  assert.ok(quick.spec.enterEnd - quick.from < slow.spec.enterEnd - slow.from);
  const marked = planOf([line('a', 1, 4, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })]).units[0];
  assert.deepEqual(marked.rows.flatMap(r => r.parts).filter(x => x.hero).map(x => x.text), ['HARBOUR']);
  const last = planOf([line('a', 1, 4, 'we run harbour tonight')], { emphasis: 'last' }).units[0];
  assert.deepEqual(last.rows.flatMap(r => r.parts).filter(x => x.hero).map(x => x.text), ['TONIGHT']);
  const none = planOf([line('a', 1, 4, 'we run harbour tonight', { htmlText: '<b>we</b>' })], { emphasis: 'none' }).units[0];
  assert.equal(none.rows.flatMap(r => r.parts).filter(x => x.hero).length, 0);
});

test('bar-wipe: align left stacks every line on one edge, align center centres each row', () => {
  const left = planOf([line('a', 1, 4, 'short'), line('b', 5, 8, 'a rather longer line here')]);
  assert.equal(left.units[0].block.x, left.units[1].block.x);
  const centred = planOf([line('a', 1, 4, 'short'), line('b', 5, 8, 'a rather longer line here')], { align: 'center' });
  const [a, b] = centred.units;
  assert.ok(Math.abs(a.block.x + a.block.w / 2 - (b.block.x + b.block.w / 2)) < 1e-6);
});

test('bar-wipe: a frame is a ring that grows and thins away; slats work strip by strip; single slides rows', () => {
  const frame = planOf([line('a', 1, 4, 'framed')], { bars: 'frame' }).units[0];
  const mid = wipeAt(frame.spec, frame.from + (frame.spec.enterEnd - frame.from) * 0.5);
  assert.ok(mid.bar.includes('Z') && mid.clip, 'half way: a ring and an opening');
  const slats = planOf([line('a', 1, 4, 'slatted')], { bars: 'slats', slats: 5 }).units[0];
  const w = wipeAt(slats.spec, slats.from + (slats.spec.enterEnd - slats.from) * 0.5);
  assert.equal((w.clip ?? '').split('M').length - 1 >= 2, true, 'several strips show at once');
  const single = planOf([line('a', 1, 4, 'one two three four five six seven eight nine ten eleven')], { bars: 'single', size: 200 }).units[0];
  const s = wipeAt(single.spec, single.from + (single.spec.enterEnd - single.from) * 0.6);
  assert.ok(s.rows && s.rows.length > 1);
  assert.ok(s.rows!.some(r => r.dy > 0), 'a row is still sliding');
});

test('bar-wipe: a frame is the same whatever was drawn before it', () => {
  const u = planOf([line('a', 2, 5, 'same every time')]).units[0];
  const ts = Array.from({ length: 30 }, (_, i) => u.from + i * 0.03);
  const forwards = ts.map(t => JSON.stringify(wipeAt(u.spec, t)));
  const backwards = [...ts].reverse().map(t => JSON.stringify(wipeAt(u.spec, t))).reverse();
  assert.deepEqual(backwards, forwards);
});

test('bar-wipe: every variant is a different plan from the default', () => {
  const lines = [line('a', 1, 5, 'we run harbour tonight', { htmlText: 'we run <b>harbour</b> tonight' })];
  const key = (o: unknown) => JSON.stringify(planOf(lines, o).units.map(u => [u.rows, u.size, u.spec.kind, u.spec.th, u.spec.count, u.spec.lean, u.spec.enterEnd, u.spec.exitFrom, u.block]));
  const base = key({});
  const seen = new Set<string>();
  for (const v of VARIANTS) {
    const k = key(v);
    assert.notEqual(k, base, `${JSON.stringify(v)} plans like the default`);
    seen.add(k);
  }
  assert.equal(seen.size, VARIANTS.length);
});

test('bar-wipe: a value of the wrong kind or an unknown choice plans the default look', () => {
  const given = { size: 'big', bars: 'zigzag', align: 'middle', slats: 'many', slant: 900, speed: -3, emphasis: 'all', bar: 7, overlap: 5 };
  const o = resolve(given);
  assert.equal(o.size, DEFAULTS.size);
  assert.equal(o.bars, 'slats');
  assert.equal(o.align, 'left');
  assert.equal(o.slats, DEFAULTS.slats);
  assert.equal(o.slant, 60);
  assert.equal(o.speed, 0.4);
  assert.equal(o.emphasis, 'hero');
  assert.equal(o.bar, '');
  assert.equal(o.overlap, 1);
  assert.doesNotThrow(() => planOf([line('a', 1, 2, 'fine')], given));
});

test('bar-wipe: lead starts the wipe on before the line is sung, never before 0 s', () => {
  assert.equal(planOf([line('a', 0.05, 2, 'early line')], { lead: 0.2 }).units[0].from, 0);
  const plain = planOf([line('a', 5, 7, 'late line')]).units[0].from;
  assert.ok(plain < 5 && plain > 4.7, 'the wipe leads the line a little by itself');
  assert.ok(Math.abs(plain - 0.2 - planOf([line('a', 5, 7, 'late line')], { lead: 0.2 }).units[0].from) < 1e-9);
});

test('bar-wipe: two lines at once are wiped, never more than the two in the handover', () => {
  const p = planOf([line('a', 1, 6, 'one'), line('b', 2, 6, 'two'), line('c', 3, 6, 'three')]);
  for (let t = 0; t < 12; t += 0.05) assert.ok(new Set(liveAt(p, t).map(l => l.unit.lineId)).size <= 3);
});

test('bar-wipe: the frame slab is thick, and stays inside the region even at a large barSize', () => {
  for (const [region, barSize] of [[REGION, 1], [REGION, 2], [{ x: 810, y: 440, width: 300, height: 200 }, 1]] as const) {
    const u = planOf([line('a', 1, 4, 'framed words here')], { bars: 'frame', barSize }, region).units[0];
    assert.ok(u.spec.th >= 0.4 * u.size * Math.min(1, barSize), 'a real slab');
    for (let t = u.from; t < u.spec.enterEnd; t += 1 / 60) {
      const d = wipeAt(u.spec, t).bar;
      for (const m of d.matchAll(/M([-\d.]+) ([-\d.]+)H([-\d.]+)V([-\d.]+)/g)) {
        const [x0, y0, x1, y1] = [m[1], m[2], m[3], m[4]].map(Number);
        assert.ok(Math.min(x0, x1) >= region.x - 1 && Math.max(x0, x1) <= region.x + region.width + 1, `slab leaves the region sideways at ${t.toFixed(2)} s`);
        assert.ok(Math.min(y0, y1) >= region.y - 1 && Math.max(y0, y1) <= region.y + region.height + 1, `slab leaves the region at the top or bottom at ${t.toFixed(2)} s`);
      }
    }
  }
});

test('bar-wipe: a handover is one pass of bars: ahead of them the old line, behind them the new, the same bars for both', () => {
  for (const bars of ['slats', 'diagonal'] as const) {
    const [a, b] = planOf([line('a', 1, 6, 'old line stands'), line('b', 3, 8, 'new line stands')], { bars }).units;
    const S = b.from;
    const T = b.spec.enterEnd - b.from;
    assert.ok(T > 0.25, `${bars}: the sweep takes ${T.toFixed(2)} s`);
    for (let t = S + 0.01; t < S + T; t += T / 25) {
      assert.equal(wipeAt(a.spec, t).bar, wipeAt(b.spec, t).bar, `${bars}: the two lines have different bars at ${t.toFixed(2)} s`);
    }
    // half way both show something, and the field of bars is wide: several strips (slats) are under a bar at once
    const mid = S + T / 2;
    assert.ok(wipeAt(a.spec, mid).shown && wipeAt(b.spec, mid).shown);
    if (bars === 'slats') assert.ok((wipeAt(b.spec, mid).bar.match(/M/g) ?? []).length >= 4, 'a band of several strips is covered at once');
  }
});

test('bar-wipe: on a song with lines 0.6 to 1.2 s apart the sweep lasts at least a quarter of a second; at speed 0.4 with room it takes about 0.9 s', () => {
  const lines = [0, 0.8, 1.5, 2.1, 3.3, 4.0].map((t, i) => line(`c${i}`, 10 + t, 10 + t + 0.6, 'some short words'));
  for (const u of planOf(lines).units) assert.ok(u.spec.enterEnd - u.from >= 0.25 - 1e-9, `a sweep of ${(u.spec.enterEnd - u.from).toFixed(2)} s`);
  const slow = planOf([line('a', 2, 8, 'plenty of room here'), line('b', 8, 14, 'and again here')], { speed: 0.4 }).units;
  assert.ok(slow[1].spec.enterEnd - slow[1].from >= 0.85, `${(slow[1].spec.enterEnd - slow[1].from).toFixed(2)} s`);
  assert.ok(slow[0].spec.enterEnd - slow[0].from >= 0.85);
});

test('bar-wipe: the bar colour is told from the words by value; a frame keeps the type legible in a small region', () => {
  const words = { word: '#ffffff', hero: '#fefefe' };
  assert.equal(barColourOf({ bar: '' }, words), '#ffc400');
  assert.equal(barColourOf({ bar: '' }, { word: '#ffffff', hero: '#ff3366' }), '#ff3366');
  assert.equal(barColourOf({ bar: '' }, { ...words, accent: '#00ff87' }), '#00ff87');
  assert.equal(barColourOf({ bar: '#123456' }, words), '#123456');
  const small = { x: 810, y: 440, width: 300, height: 200 };
  const flat = planOf([line('a', 1, 4, 'framed words here')], { bars: 'slats' }, small).units[0];
  const framed = planOf([line('a', 1, 4, 'framed words here')], { bars: 'frame' }, small).units[0];
  assert.ok(framed.size >= 0.6 * flat.size, `frame type ${framed.size.toFixed(1)} against ${flat.size.toFixed(1)}`);
});
