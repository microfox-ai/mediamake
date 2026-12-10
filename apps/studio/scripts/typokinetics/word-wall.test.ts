// word-wall's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/word-wall/options.ts';
import { boxesAt, dwellOf, HOLD_MAX, plan, readPose, stripLeft, wallAt, wallsOf } from '../../src/typokinetics/word-wall/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// one variant a member clip that differs from the default (the report's member → setting table)
const VARIANTS: Record<string, unknown>[] = [
  { font: 'Anton', weight: 400, per: 'line', rows: 3, echo: 'dim', mirror: false },
  { onTop: true, rows: 9, slant: 10, echo: 'outline', mirror: false },
  { rows: 3, echo: 'solid', speed: 1.6, mirror: false, slices: false, echoColour: '#e3001b' },
  { font: 'Anton', weight: 400, rows: 7, echo: 'outline' },
  { font: 'Anton', weight: 400, per: 'line', rows: 6, alternateSlant: true, blur: true, mirror: false },
  { onTop: true, echo: 'solid', echoColour: '#d7191f', mirror: false },
  { ladder: true, rows: 9, mirror: false },
  { rows: 8, echo: 'solid', direction: 'mixed', mirror: false, slices: false },
];
conform('word-wall', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 60 } } as unknown as Manifest;
/** A line with its words `gap` seconds apart from its start. */
const timed = (id: string, start: number, text: string, gap: number, tail = 0.4): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = texts.map((w, i) => ({ text: w, start: start + i * gap, end: start + i * gap + gap * 0.9 }));
  return { id, start, end: start + (texts.length - 1) * gap + tail, text, words } as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}) =>
  plan({ lines, region: REGION, options: optionsOf(options), manifest: MANIFEST, fps: 30, measure: STAND_IN_MEASURE });

test('word-wall: at an ordinary pace the wall re-forms for every sung word', () => {
  const l = timed('a', 2, 'the river stole the goods', 0.7);
  const walls = wallsOf(planOf([l]), 'a');
  assert.equal(walls.length, 5);
  walls.forEach((w, i) => assert.ok(Math.abs(w.from - l.words[i].start) < 1e-9, `wall ${i} starts with its word`));
  for (let i = 1; i < walls.length; i++) assert.equal(walls[i].from, walls[i - 1].to, 'each wall stands until the next re-forms');
});

test('word-wall: a fast chant shares walls, so none but the last is shorter than `shortest`', () => {
  const l = timed('a', 1, 'go go go go go go go go', 0.18);
  const walls = wallsOf(planOf([l]), 'a');
  assert.ok(walls.length < 8 && walls.length >= 2, `${walls.length} walls`);
  for (const w of walls.slice(0, -1)) assert.ok(w.to - w.from >= DEFAULTS.shortest - 1e-9, `a wall of ${(w.to - w.from).toFixed(2)} s`);
});

test('word-wall: only the rows to read have boxes; the repeats around them are drawn but have none', () => {
  const l = timed('a', 1, 'the river stole the goods', 0.7);
  const p = planOf([l]);
  const w = wallAt(p, 2.6)!;
  assert.ok(w.echoes.length >= 2, 'repeat rows around the rows to read');
  assert.equal(w.read.length + w.echoes.length, DEFAULTS.rows, 'the wall fills its rows');
  const boxes = boxesAt(p, 2.6);
  assert.equal(boxes.length, w.read.length);
  assert.equal(boxes.at(-1)!.text, 'STOLE', 'the sung word is the last row to read');
  assert.ok(w.read.at(-1)!.hero && w.read.slice(0, -1).every(r => !r.hero), 'only the sung word is the hero row');
  assert.ok(w.echoes.some(e => e.kind === 'mirror' && e.text === 'STOLE'), 'a mirror of the sung word');
  for (const e of w.echoes.filter(e => e.kind === 'strip')) {
    assert.equal(e.text, 'STOLE');
    assert.ok(e.copies * e.period >= p.box.width + e.period, 'a strip covers the box wherever it has scrolled');
  }
});

test('word-wall: the line so far stays in the wall as rows to read', () => {
  const l = timed('a', 1, 'we run before thunder', 0.7);
  const p = planOf([l]);
  const at = l.words[3].start + 0.4;
  assert.deepEqual(
    boxesAt(p, at)
      .map(b => b.text)
      .join(' ')
      .split(' '),
    ['WE', 'RUN', 'BEFORE', 'THUNDER'],
  );
});

test('word-wall: strips scroll with time only, wrapped within one copy of their place', () => {
  const p = planOf([timed('a', 1, 'hold the line', 0.8)]);
  const e = p.walls[0].echoes.find(x => x.kind === 'strip')!;
  for (const t of [1, 1.3, 7.7, 100]) {
    const left = stripLeft(e, t);
    assert.ok(left >= e.x - e.period - 1e-6 && left < e.x + 1e-6, `left ${left} at ${t}`);
    assert.equal(stripLeft(e, t), left);
  }
  assert.notEqual(stripLeft(e, 1), stripLeft(e, 1.2), 'it moves');
});

test('word-wall: the last wall holds still for its dwell once the line is sung, and hold lengthens it', () => {
  const l = timed('a', 1, 'hold the line', 0.6);
  const last = wallsOf(planOf([l]), 'a').at(-1)!;
  assert.ok(last.exitAt - Math.max(l.end, l.words[2].start + 0.35) >= dwellOf(3, DEFAULTS.hold) - 1e-9);
  const longer = wallsOf(planOf([l], { hold: 1.2 }), 'a').at(-1)!;
  assert.ok(longer.exitAt > last.exitAt + 0.15);
});

test("word-wall: hold at the card's max really lengthens the dwell, and the line is still gone 2 s after it ends", () => {
  const l = timed('a', 1, 'hold the line', 0.6);
  const sung = Math.max(l.end, l.words[2].start + 0.35);
  const atMax = wallsOf(planOf([l], { hold: HOLD_MAX }), 'a').at(-1)!;
  assert.ok(atMax.exitAt - sung >= HOLD_MAX - 1e-9, `held ${(atMax.exitAt - sung).toFixed(2)} s`);
  assert.ok(atMax.exitAt > wallsOf(planOf([l], { hold: HOLD_MAX - 0.3 }), 'a').at(-1)!.exitAt + 0.25);
  assert.ok(atMax.to <= l.end + 2);
  const card = JSON.parse(readFileSync(new URL('../../src/typokinetics/word-wall/card.json', import.meta.url), 'utf8'));
  assert.equal(card.options.find((o: { name: string }) => o.name === 'hold').max, HOLD_MAX);
});

/** Whether word i of the line is in a row to read that is whole (wiped all in, not leaving) at t. */
const wholeAt = (p: ReturnType<typeof planOf>, lineId: string, i: number, t: number) => {
  const w = wallAt(p, t);
  if (!w || w.lineId !== lineId || t >= w.exitAt) return false;
  return w.read.some(r => r.words[0] <= i && i <= r.words[1] && readPose(w, r, t).shown >= 1);
};

test('word-wall: a word once whole stays whole across every later rewrap of its line, until the line leaves', () => {
  for (const text of ['go up and win now', 'in the middle of the rain', 'cross on a chain we run']) {
    const l = timed('a', 1, text, 0.7);
    const p = planOf([l]);
    const leaves = wallsOf(p, 'a').at(-1)!.exitAt;
    l.words.forEach((word, i) => {
      // a long line keeps only its last rows: a word may leave the top once the wall is full, never come back
      let seen = false;
      let gone = false;
      for (let t = word.start; t < leaves; t += 1 / 30) {
        const whole = wholeAt(p, 'a', i, t);
        if (whole) assert.ok(!gone, `"${word.text}" of "${text}" comes back at ${t.toFixed(2)} s`);
        if (seen && !whole) {
          const w = wallAt(p, t)!;
          const shownAnywhere = w.read.some(r => r.words[0] <= i && i <= r.words[1]);
          assert.ok(!shownAnywhere, `"${word.text}" of "${text}" is wiping again at ${t.toFixed(2)} s`);
          gone = true;
        }
        seen ||= whole;
      }
      assert.ok(seen, `"${word.text}" of "${text}" is never whole`);
    });
    // a line that fits keeps every word to the end
    if (text === 'go up and win now') l.words.forEach((_, i) => assert.ok(wholeAt(p, 'a', i, leaves - 0.01), `word ${i} is not there at the end`));
  }
});

test('word-wall: each word is whole within 0.12 s of being sung, also on lines 0.55 s apart', () => {
  const songs = [
    [timed('a', 1, 'the river stole the goods', 0.7)],
    Array.from({ length: 8 }, (_, k) => timed(`l${k}`, 1 + k * 0.55, ['hold it', 'draw', 'aim it', 'loose'][k % 4], 0.25, 0.2)),
    Array.from({ length: 6 }, (_, k) => timed(`v${k}`, 1 + k * 1.1, 'we run before', 0.55 / 3, 0.3)),
  ];
  for (const lines of songs) {
    const p = planOf(lines);
    for (const l of lines) l.words.forEach((word, i) => assert.ok(wholeAt(p, l.id, i, word.start + 0.12), `"${word.text}" of ${l.id} at ${(word.start + 0.12).toFixed(2)} s`));
  }
});

test('word-wall: at the default speed a strip slides at least a third of a row height in 0.2 s', () => {
  const p = planOf([timed('a', 1, 'the river stole the goods', 0.7)]);
  for (const w of p.walls)
    for (const e of w.echoes.filter(x => x.kind === 'strip')) {
      const a = stripLeft(e, 2);
      const b = stripLeft(e, 2.2);
      const moved = Math.min(Math.abs(b - a), e.period - Math.abs(b - a));
      assert.ok(moved >= e.size / 3, `moved ${moved.toFixed(1)} px for a row ${e.size.toFixed(1)} px tall`);
    }
});

test('word-wall: the rows slice away to a line as the wall leaves; without the slice they fade at full height', () => {
  const l = timed('a', 1, 'hold the line', 0.6);
  const p = planOf([l]);
  const last = p.walls.at(-1)!;
  const mid = last.exitAt + last.exitDur / 2;
  const before = boxesAt(p, last.exitAt - 0.01);
  const during = boxesAt(p, mid);
  assert.ok(during.length && during.every((b, i) => b.h < before[i].h), 'they get thinner');
  const faded = planOf([l], { exit: { slice: false } });
  assert.ok(boxesAt(faded, mid).every((b, i) => b.h === before[i].h));
});

test('word-wall: onTop puts the sung word alone, big, over a full wall of repeats; per line gives one wall a line', () => {
  const l = timed('a', 1, 'the river stole the goods', 0.7);
  const top = planOf([l], { onTop: true });
  const w = wallAt(top, 2.6)!;
  assert.equal(w.echoes.length, DEFAULTS.rows);
  assert.deepEqual(
    boxesAt(top, 2.6).map(b => b.text),
    ['STOLE'],
  );
  assert.ok(boxesAt(top, 2.6)[0].h > boxesAt(planOf([l]), 2.6).at(-1)!.h, 'bigger than a row');
  assert.equal(wallsOf(planOf([l], { per: 'line' }), 'a').length, 1);
});

test('word-wall: the next line overwrites the wall before, never draws on top of it', () => {
  const p = planOf([timed('a', 1, 'first line here', 0.6), timed('b', 2.6, 'second line now', 0.6)]);
  for (let t = 0; t < 7; t += 0.05) {
    const ids = new Set(p.walls.filter(w => t >= w.from && t < w.to).map(w => w.lineId));
    assert.ok(ids.size <= 1, `two walls at ${t.toFixed(2)} s`);
  }
});

test('word-wall: under a word on top, the repeat rows it covers stand back, and only those', () => {
  const p = planOf([timed('a', 1, 'the river stole the goods', 0.7)], { onTop: true });
  const w = wallAt(p, 2.6)!;
  const [word] = w.read;
  const covers = (e: (typeof w.echoes)[number]) => e.y < word.y + word.size && e.y + e.size > word.y;
  assert.ok(w.echoes.some(e => e.behind));
  for (const e of w.echoes) assert.equal(e.behind, covers(e));
  assert.ok(planOf([timed('a', 1, 'the river stole', 0.7)]).walls.every(x => x.echoes.every(e => !e.behind)), 'never without a word on top');
});
