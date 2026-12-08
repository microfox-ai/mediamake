// canvas-travel's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/canvas-travel/options.ts';
import { boxesAt, drawnCopy, drawnPiece, framesAt, HERO, LATITUDE, MIN_UP, plan, readOf, resolve, type Block, type StylePlan } from '../../src/typokinetics/canvas-travel/plan.ts';
import { conform, held, runProblems, STAND_IN_MEASURE } from './conformance.ts';

// 448a1d36ebbc (the poster the camera slides over) is the default look. One entry a row of the member → setting table,
// then the other camera moves and layouts the card offers; the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 924e2c637a29: chunky capitals flipping in as sung, giant copies of the key word round the line, some mirrored
  { repeat: true, font: 'Lilita One', weight: 400, caps: true, words: 'flip' },
  // the camera only slides, every line level, piled in a column
  { camera: { move: 'pan' }, layout: 'column' },
  // the camera zooms between lines of far apart sizes, set in a spiral, the words sliding in as sung
  { camera: { move: 'zoom' }, layout: 'spiral', words: 'slide' },
];

// old lines are cropped by the region's edge on purpose (the current line never is: tested below)
conform('canvas-travel', { plan, boxesAt, optionsOf, DEFAULTS }, { bleeds: true, variants: VARIANTS });

const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const FPS = 30;
const manifestOf = (duration = 60, sections: { label: string; from: number; to: number }[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: [] }, sections, audio: { src: '', duration } }) as unknown as Manifest;
/** A line, its words timed evenly over its time (or not timed at all). */
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = manifestOf()) =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });
const steps = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);

/** A verse at the demo's pace: lines 0.55 to 1.2 s apart, each starting as the one before ends. */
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
const fast = () => [
  line('f0', 2, 3.2, 'run run as fast as you can'),
  line('f1', 3.2, 4.0, 'catch me if you dare'),
  line('f2', 4.0, 5.6, 'over the hills and far away from here'),
];
/** Back to back: each next line starts 0.03 s after the last word, 0.12 s a word. */
const backToBack = () => {
  const out: LyricLine[] = [];
  let t = 2;
  for (let i = 0; i < 6; i++) {
    const text = ['the night is long', 'and the road is cold', 'we keep on going', 'till the morning comes', 'light the way', 'home'][i];
    const n = text.split(' ').length;
    out.push(line(`b${i}`, t, t + 0.12 * n, text));
    t += 0.12 * n + 0.03;
  }
  return out;
};
/** A chant of two-word lines 0.5 s apart. */
const chant = () => Array.from({ length: 8 }, (_, i) => line(`c${i}`, 10 + 0.5 * i, 10 + 0.5 * i + 0.4, ['draw it', 'hold it', 'aim it', 'loose it'][i % 4]));

/** How a phrase is drawn at t: whether every word shows at 0.9 or more, level within 2°, wholly inside the region; and its words' boxes. */
const stateOf = (p: StylePlan, b: Block, t: number) => {
  for (const f of framesAt(p, t)) {
    const s = f.shown.find(x => x.block === b);
    if (!s) continue;
    const drawn = b.pieces.map(piece => drawnPiece(p, f.camera, b, piece, s.strength, t));
    const r = p.region;
    const whole = drawn.every(
      d =>
        !!d &&
        d.alpha >= 0.9 &&
        d.flip >= 0.999 &&
        Math.abs(d.angle) <= 2 &&
        d.x - d.w / 2 >= r.x - 0.5 &&
        d.x + d.w / 2 <= r.x + r.width + 0.5 &&
        d.y - d.h / 2 >= r.y - 0.5 &&
        d.y + d.h / 2 <= r.y + r.height + 0.5,
    );
    return { whole, drawn, strength: s.strength };
  }
  return { whole: false, drawn: [], strength: 0 };
};
/** The longest stretch a phrase is whole, in seconds, sampled each frame. */
const wholeFor = (p: StylePlan, b: Block, from = b.at - 0.5, to = b.leave + 1) => {
  let best = 0;
  let run = 0;
  for (const t of steps(from, to)) {
    run = stateOf(p, b, t).whole ? run + 1 / FPS : 0;
    best = Math.max(best, run);
  }
  return best;
};

for (const [label, options] of [['the default', {}], ...VARIANTS.map((v, i) => [`variant ${i + 1}`, v] as const)] as const) {
  test(`canvas-travel (${label}): on the demo's verse each line comes to rest level, whole and inside the region for its reading time`, () => {
    const p = planOf(verse(), options);
    assert.equal(p.blocks.length, VERSE.length);
    p.blocks.forEach((b, i) => {
      const words = b.pieces.length;
      const got = wholeFor(p, b);
      // the next line may cut it short only where the song is faster than its reading time
      const room = (p.blocks[i + 1]?.at ?? Infinity) - b.whole;
      assert.ok(got >= Math.min(readOf(words), room) - 2 / FPS && got >= MIN_UP - 1e-9, `line ${i} is whole ${got.toFixed(2)} s (reading time ${readOf(words).toFixed(2)} s, room ${room.toFixed(2)} s)`);
      // the camera sets off within LATITUDE of its first word
      assert.ok(Math.abs(b.at - b.sung) <= LATITUDE + 1e-6, `line ${i} arrives ${(b.at - b.sung).toFixed(2)} s from its first word`);
    });
  });

  test(`canvas-travel (${label}): a fast verse, a back-to-back verse and a chant: every phrase whole at least ${MIN_UP} s`, () => {
    for (const lines of [fast(), backToBack(), chant()]) {
      const p = planOf(lines, options);
      for (const b of p.blocks) assert.ok(wholeFor(p, b) >= MIN_UP - 1.5 / FPS, `"${b.pieces.map(x => x.text).join(' ')}" whole ${wholeFor(p, b).toFixed(2)} s`);
      for (let i = 0; i + 1 < p.blocks.length; i++) assert.ok(p.blocks[i + 1].at - p.blocks[i].at >= MIN_UP, 'one after the other');
    }
  });

  test(`canvas-travel (${label}): earlier lines stay round the current one, fainter, and never over its words`, () => {
    const p = planOf(verse(), options);
    const o = resolve(options);
    for (let i = 2; i < p.blocks.length; i++) {
      const b = p.blocks[i];
      const t = (b.whole + b.leave) / 2;
      const frame = framesAt(p, t)[0];
      const current = frame.shown.find(s => s.block === b)!;
      assert.equal(current.strength, 1);
      const earlier = frame.shown.filter(s => s.block !== b);
      assert.ok(earlier.length >= Math.min(i, o.keep - 1), `${earlier.length} earlier lines show with line ${i}`);
      for (const s of earlier) assert.ok(Math.abs(s.strength - o.earlier) < 1e-9);
      // the current line's words, upright, grown by a little band: no earlier word's box comes into them
      const own = stateOf(p, b, t).drawn.map(d => d!);
      for (const s of earlier)
        for (const piece of s.block.pieces) {
          const d = drawnPiece(p, frame.camera, s.block, piece, s.strength, t);
          if (!d) continue;
          const a = (d.angle * Math.PI) / 180;
          const W = Math.abs(d.w * Math.cos(a)) + Math.abs(d.h * Math.sin(a));
          const H = Math.abs(d.w * Math.sin(a)) + Math.abs(d.h * Math.cos(a));
          for (const c of own) {
            const ox = Math.min(d.x + W / 2, c.x + c.w / 2) - Math.max(d.x - W / 2, c.x - c.w / 2);
            const oy = Math.min(d.y + H / 2, c.y + c.h / 2) - Math.max(d.y - H / 2, c.y - c.h / 2);
            assert.ok(ox <= 0 || oy <= 0, `"${piece.text}" of an earlier line lies over "${b.pieces[own.indexOf(c)].text}" at ${t.toFixed(2)} s`);
          }
        }
    }
  });

  test(`canvas-travel (${label}): the small-word floor holds for the line being read, and it fills the region's width or half its height`, () => {
    for (const region of [REGION, { x: 0, y: 0, width: 300, height: 200 }]) {
      const p = planOf(verse(), options, region);
      for (const b of p.blocks) {
        const t = (b.whole + b.leave) / 2;
        const { drawn } = stateOf(p, b, t);
        for (const d of drawn) assert.ok(d!.size >= 0.045 * Math.min(region.width, region.height) - 1e-6, `a word ${d!.size.toFixed(1)} px`);
        const xs = drawn.flatMap(d => [d!.x - d!.w / 2, d!.x + d!.w / 2]);
        const ys = drawn.flatMap(d => [d!.y - d!.h / 2, d!.y + d!.h / 2]);
        const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / region.width, (Math.max(...ys) - Math.min(...ys)) / region.height);
        const biggest = Math.max(...drawn.map(d => d!.size));
        assert.ok(fill >= 0.5 - 1e-6 || biggest >= 0.99 * resolve(options).size * Math.min(region.width, region.height), `line fills ${fill.toFixed(2)} of the region`);
      }
    }
  });
}

test('canvas-travel: the camera is the lead: between two lines it turns and zooms, and the old line swings away on several frames', () => {
  const p = planOf(verse());
  let swung = 0;
  for (let i = 1; i < p.blocks.length; i++) {
    const [a, b] = [p.blocks[i - 1], p.blocks[i]];
    assert.notEqual(a.angle, b.angle, 'each line lies at an angle of its own');
    // on the frames of the travel, the old line is turned on screen and moved, and the new one is not yet level
    const mids = steps(b.at, b.at + b.len).slice(1);
    assert.ok(mids.length >= 3 || b.len < 0.12, `a travel of ${mids.length} frames`);
    for (const t of mids) {
      const f = framesAt(p, t)[0];
      const old = f.shown.find(s => s.block === a);
      if (!old) continue;
      const d = drawnPiece(p, f.camera, a, a.pieces[0], old.strength, t)!;
      if (Math.abs(d.angle) > 2) swung++;
    }
  }
  assert.ok(swung >= 2 * (p.blocks.length - 1), `the old line swings on ${swung} frames`);
});

test('canvas-travel: pan keeps every line level and of one size; zoom sets them far apart in size', () => {
  const pan = planOf(verse(), { camera: { move: 'pan' } });
  assert.ok(pan.blocks.every(b => b.angle === 0));
  const zoom = planOf(verse(), { camera: { move: 'zoom' } });
  assert.ok(zoom.blocks.every(b => b.angle === 0));
  const ks = zoom.blocks.map(b => b.k);
  assert.ok(Math.max(...ks) / Math.min(...ks) > 2.5, 'the zoom changes a lot between lines');
  const rotate = planOf(verse());
  assert.ok(new Set(rotate.blocks.map(b => b.angle)).size >= 3, 'lines lie at three angles or more');
});

test('canvas-travel: each layout gives another canvas, the same every time', () => {
  const at = (o: unknown) => JSON.stringify(planOf(verse(), o).blocks.map(b => [Math.round(b.cx), Math.round(b.cy), b.angle]));
  const all = ['scatter', 'column', 'spiral'].map(layout => at({ layout }));
  assert.equal(new Set(all).size, 3);
  assert.equal(at({}), at({}));
});

test('canvas-travel: a marked word is bigger, on its own row, at its place in the reading order', () => {
  const p = planOf([line('a', 1, 3, 'cross on a chain', true, { htmlText: 'cross on a <b>chain</b>' })]);
  const pieces = p.blocks[0].pieces;
  const hero = pieces.find(x => x.hero)!;
  assert.equal(hero.text, 'chain');
  for (const x of pieces.filter(x => !x.hero)) {
    assert.ok(Math.abs(hero.size - HERO * x.size) < 1e-6);
    assert.ok(x.y + x.size <= hero.y + 1e-6, 'the words before it are above it');
  }
  // a line whose words are all marked has none
  const all = planOf([line('b', 1, 3, 'go now', true, { htmlText: '<b>go now</b>' })]);
  assert.ok(all.blocks[0].pieces.every(x => !x.hero));
});

test('canvas-travel: the canvas clears 2 s after the singing stops, and a new section starts a new canvas', () => {
  const lines = [line('a', 1, 2, 'first of the run'), line('b', 2.1, 3, 'second of the run'), line('c', 9, 10, 'after a gap'), line('d', 10.1, 11, 'into the chorus')];
  const p = planOf(lines, {}, REGION, manifestOf(20, [{ label: 'verse', from: 0, to: 10.05 }, { label: 'chorus', from: 10.05, to: 20 }]));
  assert.deepEqual(p.blocks.map(b => b.run), [0, 0, 1, 2]);
  for (const t of steps(5, 8.7)) assert.deepEqual(boxesAt(p, t), [], `left over at ${t.toFixed(2)} s`);
  assert.deepEqual(boxesAt(p, 3 + 2), []);
  // the chorus's first line takes the verse's canvas off in its own arrival: after it, only its own words show
  const d = p.blocks[3];
  const after = boxesAt(p, d.whole + 0.05).map(b => b.text);
  assert.deepEqual(after.sort(), d.pieces.map(x => x.text).sort());
});

test('canvas-travel: a frame keeps only the last few lines', () => {
  const lines = Array.from({ length: 14 }, (_, i) => line(`l${i}`, 1 + i, 1.9 + i, `line number ${i} here`));
  const p = planOf(lines, { keep: 4 });
  for (const t of steps(1, 16)) for (const f of framesAt(p, t)) assert.ok(f.shown.length <= 5, `${f.shown.length} lines at ${t.toFixed(2)} s`);
});

test('canvas-travel: the copies of the key word sit round the line, faint, and never over its words', () => {
  const p = planOf(verse(), { repeat: true, caps: true });
  for (const b of p.blocks) {
    assert.equal(b.copies.length, 6);
    assert.ok(b.copies.every(c => c.text === b.copies[0].text));
    const t = (b.whole + b.leave) / 2;
    const f = framesAt(p, t)[0];
    const own = stateOf(p, b, t).drawn.map(d => d!);
    for (const c of b.copies) {
      const d = drawnCopy(p, f.camera, c, 1);
      const a = (d.angle * Math.PI) / 180;
      const W = Math.abs(d.w * Math.cos(a)) + Math.abs(d.h * Math.sin(a));
      const H = Math.abs(d.w * Math.sin(a)) + Math.abs(d.h * Math.cos(a));
      for (const w of own) {
        const ox = Math.min(d.x + W / 2, w.x + w.w / 2) - Math.max(d.x - W / 2, w.x - w.w / 2);
        const oy = Math.min(d.y + H / 2, w.y + w.h / 2) - Math.max(d.y - H / 2, w.y - w.h / 2);
        assert.ok(ox <= 0 || oy <= 0, `a copy of "${c.text}" lies over the line's words`);
      }
    }
  }
});

test('canvas-travel: with words flipping in, each word comes as it is sung (at most 0.2 s ahead)', () => {
  const p = planOf(verse(), { words: 'flip' });
  for (const b of p.blocks)
    b.pieces.forEach((x, k) => {
      const sung = VERSE.find((_, i) => `v${i}:0` === b.id)!;
      const step = (sung[1] - sung[0]) / b.pieces.length;
      assert.ok(x.from >= sung[0] + k * step - LATITUDE - 1e-6, `"${x.text}" starts ${(sung[0] + k * step - x.from).toFixed(2)} s ahead`);
    });
});

test('canvas-travel: wrong option values fall back to the default look', () => {
  const good = JSON.stringify(planOf(verse()).blocks.map(b => [b.cx, b.cy, b.angle, b.k]));
  for (const bad of [{ layout: 'nope' }, { camera: { move: 'tilt', travel: 'x' } }, { keep: 'many' }, { words: 7 }])
    assert.equal(JSON.stringify(planOf(verse(), bad).blocks.map(b => [b.cx, b.cy, b.angle, b.k])), good, JSON.stringify(bad));
});

test('canvas-travel: lateness never grows (the default, words slide, words flip): on 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart the last word is drawn within 0.2 s and a frame, and nothing stays longer after the run than after its last line alone', () => {
  const style = { plan, boxesAt, optionsOf };
  for (const given of [{}, { words: 'slide' }, { words: 'flip' }])
    for (const fps of [24, 30, 60]) assert.deepEqual(runProblems(style, given, fps), [], `${JSON.stringify(given)} at ${fps} fps`);
  // the check sees a queue: with every line held 0.4 s behind the one before, both runs fail it
  const queued = runProblems(held(style, 0.4));
  assert.ok(queued.some(x => x.startsWith('20 one-word')) && queued.some(x => x.startsWith('20 two-word')), queued.join(' | '));
});
