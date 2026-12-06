// behind-subject's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/behind-subject/options.ts';
import {
  boxOf,
  boxesAt,
  giantIn,
  isBehind,
  LATITUDE,
  liveAt,
  phrasesOf,
  plan,
  poseAt,
  resolve,
  WHOLE,
  type Block,
  type StylePlan,
} from '../../src/typokinetics/behind-subject/plan.ts';
import type { Region } from '../../src/typokinetics/types.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (b81fd9c65900 is the default): one a row of the member →
// setting table in the report; the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // b2b2f207cd78 (and b81fd9c65900's rising words): the giant word towers up turned on its side and turns flat
  { enter: 'tower' },
  // 6d46dde762df: one word across the subject in a thin serif, red, fading in, still; the other words in one small row at the
  // bottom of the free side (edge)
  { place: 'edge', enter: 'fade', caps: false, drift: 0, exit: 'cut', giant: { font: 'Cormorant Garamond', weight: 500, colour: '#e8455c' }, small: { font: 'Cormorant Garamond', weight: 500 } },
  // d03d77b038bb: a giant word sharpening out of a streak, small words above and below it
  { enter: 'blur', place: 'stack', giant: { colour: '#ff7a1a' } },
  // da4749d1b34a: a huge faint ghost word behind, a bold key word, small serif words above and below, fading in
  { ghost: { show: true }, enter: 'fade', caps: false, place: 'stack', giant: { font: 'Inter', weight: 800 }, small: { font: 'Playfair Display', weight: 400, ratio: 0.3 } },
  // 32e3c6827122: lowercase bold sans words round the subject on both sides, cut in as spoken
  { caps: false, place: 'split', enter: 'cut', giant: { font: 'Inter', weight: 900 }, small: { font: 'Inter', weight: 800, ratio: 0.32 } },
  // e003b70d5868: a modest big line and a small line beside the subject, cut in and out, still
  { place: 'stack', enter: 'cut', exit: 'cut', drift: 0, giant: { size: 0.2 } },
];

conform('behind-subject', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS });

// the style's own cases
const FRAME = { width: 1920, height: 1080 };
const FULL: Region = { x: 0, y: 0, width: 1920, height: 1080 };
const RIGHT: Region = { x: 960, y: 0, width: 960, height: 1080 };
/** The demo's archer: a box at the left of the frame. */
const ARCHER = '0.02, 0, 0.45, 1';
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 400 } } as unknown as Manifest;
const FPS = 30;
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region: Region = FULL) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: FPS, measure: STAND_IN_MEASURE, frame: FRAME });
const subjectPx = (box: string) => {
  const [x0, y0, x1, y1] = boxOf(box)!;
  return { x0: x0 * FRAME.width, y0: y0 * FRAME.height, x1: x1 * FRAME.width, y1: y1 * FRAME.height };
};
const restOf = (b: Block) => b.pieces.reduce((t, x) => Math.max(t, x.arrive + x.enter), b.at);
const overlapX = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** How long a block is whole, read from what is drawn: every word shows, at rest (flat, full size, full strength, not sliding off). */
const wholeFor = (p: StylePlan, b: Block): number => {
  const dt = 1 / 240;
  let n = 0;
  for (let t = b.at; t < b.gone; t += dt) {
    const ok = b.pieces.every(x => {
      const pose = poseAt(p, b, x, t);
      return pose && pose.rot === 0 && pose.stretch === 1 && pose.scale === 1 && pose.opacity === 1 && t < b.exitFrom;
    });
    if (ok) n++;
  }
  return n * dt;
};
/** When a block is first drawn: its first frame at FPS that shows any of it. */
const firstDrawn = (p: StylePlan, b: Block): number => {
  for (let n = Math.floor((b.at - 0.5) * FPS); n / FPS < b.gone; n++) if (b.pieces.some(x => poseAt(p, b, x, n / FPS))) return n / FPS;
  return Infinity;
};

const VERSE = [
  'the victor decides',
  'glasses on',
  'cape on',
  'cross on a chain',
  'quincy in white',
  'in the middle of the rain',
  'first day I met him',
  'I threw down the bait',
  'a lure for the hollows',
  'a hundred of them coming and a menace in the sky',
];
/** Lines one after another, each evenly timed over `dur(i, words)`, the next `gap` s after the last word ends. */
const backToBack = (texts: string[], dur: (i: number, words: number) => number, gap = 0.03, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  texts.forEach((text, i) => {
    const l = line(`v${i}`, t, t + dur(i, text.split(' ').length), text);
    out.push(l);
    t = l.words.at(-1)!.end + gap;
  });
  return out;
};
/** Runs of 20 lines: lines of `words` words, each `apart` s after the one before. */
const run = (words: number, apart: number, from = 1) =>
  Array.from({ length: 20 }, (_, i) => {
    const text = ['draw it', 'aim it', 'hold it', 'fire'].slice(0, 4)[i % 4].split(' ').concat(['now', 'go']).slice(0, words).join(' ');
    return line(`r${i}`, from + i * apart, from + i * apart + apart * 0.9, text);
  });
const FAST: [string, LyricLine[]][] = [
  ['a fast verse, words 0.2 to 0.4 s apart', backToBack(VERSE, (i, n) => n * (i % 2 ? 0.2 : 0.4))],
  ['back to back at 0.12 s a word', backToBack(VERSE, (_, n) => n * 0.12)],
  ['a chant of two-word lines 0.5 s apart', Array.from({ length: 12 }, (_, i) => line(`c${i}`, 1 + 0.5 * i, 1.4 + 0.5 * i, i % 2 ? 'hold it!' : 'draw it!'))],
  ['a chant of two-word lines 0.25 s apart', run(2, 0.25)],
  ['a chant of two-word lines 0.3 s apart', run(2, 0.3)],
  ['one-word lines 0.2 s apart', run(1, 0.2)],
  ['one-word lines 0.3 s apart', run(1, 0.3)],
  ['a 20-line run at 0.12 s a word', backToBack([...VERSE, ...VERSE], (_, n) => n * 0.12)],
];

test('behind-subject: the subject box is read from its text, and a box that is not one falls back to the default', () => {
  assert.deepEqual(boxOf('0.02, 0, 0.45, 1'), [0.02, 0, 0.45, 1]);
  assert.equal(boxOf('0.5, 0, 0.4, 1'), null);
  assert.equal(boxOf('1, 2'), null);
  assert.equal(resolve({ subject: 'nonsense' }).subject, DEFAULTS.subject);
  assert.equal(resolve({ subject: ARCHER }).subject, ARCHER);
});

test('behind-subject: it asks to be behind the subject by default, and in front when depth says so', () => {
  assert.equal(isBehind({}), true);
  assert.equal(isBehind({ depth: 'in front' }), false);
  assert.equal(isBehind({ depth: 'sideways' }), true);
  // in front, the same layout is drawn
  const lines = [line('a', 1, 3, 'we run before the thunder calls')];
  assert.deepEqual(planOf(lines, { depth: 'in front' }).blocks, planOf(lines).blocks);
});

test('behind-subject: the giant word is the marked word, else a long word of the phrase', () => {
  const ws = (s: string, marked: string[] = []) => s.split(' ').map(text => ({ text, mark: marked.includes(text) }));
  assert.equal(giantIn(ws('we run before the thunder', ['run']), 7), 1);
  const i = giantIn(ws('we run before the thunder'), 7);
  assert.ok(['before', 'thunder'].includes('we run before the thunder'.split(' ')[i]));
  assert.equal(giantIn(ws('in the'), 3), 1);
  assert.deepEqual(phrasesOf('makes it hard to breathe'.split(' ')), [[0, 5]]);
  assert.ok(phrasesOf('a hundred of them coming and a menace in the sky'.split(' ')).length >= 2);
});

/** Every block's giant word at rest against the subject's box: its share covered, its ends, its letters clear. */
const crossings = (p: StylePlan, box: string) => {
  const s = subjectPx(box);
  return p.blocks
    .filter(b => b.mode === 'side')
    .map(b => {
      const g = b.pieces.find(x => x.giant)!;
      const covered = overlapX(g.x, g.x + g.w, s.x0, s.x1) / g.w;
      // each letter's span, by the measure, and whether it lies clear of the box
      const letters = [...g.text].map((_, i) => {
        const x0 = g.x + STAND_IN_MEASURE(g.text.slice(0, i), g.size);
        const x1 = g.x + STAND_IN_MEASURE(g.text.slice(0, i + 1), g.size);
        return overlapX(x0, x1, s.x0, s.x1) === 0;
      });
      return { b, g, covered, firstClear: letters[0], lastClear: letters.at(-1)!, clearShare: letters.filter(Boolean).length / letters.length, s };
    });
};

test('behind-subject: the giant word crosses the subject, who covers at most a third of its width, never both its ends, and two thirds of its letters are clear', () => {
  const lines = backToBack(VERSE, (_, n) => 0.5 * n + 0.6, 0.5);
  for (const [box, region] of [
    [ARCHER, FULL],
    [DEFAULTS.subject, FULL],
    [DEFAULTS.subject, RIGHT],
    ['0.55, 0.1, 0.8, 1', FULL],
  ] as const) {
    const p = planOf(lines, { subject: box }, region);
    const xs = crossings(p, box);
    assert.ok(xs.length >= p.blocks.length - 1, `${box}: ${xs.length} of ${p.blocks.length} blocks cross the subject`);
    for (const x of xs) {
      if ([...x.g.text].length >= 3) assert.ok(x.covered > 0, `${box}: "${x.g.text}" does not reach the subject`);
      assert.ok(x.covered <= 1 / 3 + 1e-6, `${box}: "${x.g.text}" is ${(100 * x.covered).toFixed(1)} % covered`);
      assert.ok(x.firstClear || x.lastClear, `${box}: both ends of "${x.g.text}" are covered`);
      assert.ok(x.clearShare >= 2 / 3 - 1e-6, `${box}: only ${(100 * x.clearShare).toFixed(0)} % of "${x.g.text}" is clear`);
      // at mid-height of the subject, inside the region
      const cy = x.g.y + x.g.size / 2;
      assert.ok(cy > x.s.y0 && cy < x.s.y1, `${box}: "${x.g.text}" is not at the subject's height`);
      assert.ok(x.g.x >= region.x - 1e-6 && x.g.x + x.g.w <= region.x + region.width + 1e-6);
    }
  }
  // the demo's archer: a long key word is wider than the subject's box
  const p = planOf([line('a', 1, 3, 'run before the thunder calls', true, { htmlText: 'run before the <b>thunder</b> calls' })], { subject: ARCHER });
  const g = p.blocks[0].pieces.find(x => x.giant)!;
  assert.equal(g.text, 'THUNDER');
  const s = subjectPx(ARCHER);
  assert.ok(g.w > s.x1 - s.x0, `the giant word is ${g.w.toFixed(0)} px wide, the subject ${(s.x1 - s.x0).toFixed(0)} px`);
});

test('behind-subject: the small words never lie in the subject box at rest, and keep their floor', () => {
  const lines = backToBack(VERSE, (_, n) => 0.5 * n + 0.6, 0.5);
  for (const options of [{}, ...VARIANTS])
    for (const [box, region] of [
      [ARCHER, FULL],
      [DEFAULTS.subject, FULL],
      [DEFAULTS.subject, RIGHT],
    ] as const) {
      const p = planOf(lines, { ...options, subject: box }, region);
      const s = subjectPx(box);
      for (const b of p.blocks) {
        const g = b.pieces.find(x => x.giant)!;
        for (const x of b.pieces.filter(y => !y.giant)) {
          if (!p.ignored) {
            const ov = overlapX(x.x, x.x + x.w, s.x0, s.x1) * overlapX(x.y, x.y + x.size, s.y0, s.y1);
            assert.equal(ov, 0, `${JSON.stringify(options)} ${box}: "${x.text}" lies in the subject's box`);
          }
          assert.ok(x.size >= 0.045 * Math.min(region.width, region.height) - 1e-6, `"${x.text}" at ${x.size.toFixed(1)} px`);
          // (edge keeps its row at the floor whatever the giant word's size: one word across her)
          if ((options as { place?: string }).place !== 'edge') assert.ok(x.size >= g.size / 4 - 1e-6);
        }
        // and stay out of it while the block drifts
        for (const t of [restOf(b) + 0.01, (restOf(b) + b.exitFrom) / 2, b.exitFrom - 0.01])
          for (const { piece, pose } of liveAt(p, t).filter(x => x.block === b && !x.piece.giant))
            assert.equal(overlapX(piece.x + pose.dx, piece.x + piece.w + pose.dx, s.x0, s.x1) * overlapX(piece.y + pose.dy, piece.y + piece.size + pose.dy, s.y0, s.y1), 0);
      }
    }
});

test('behind-subject: where the region does not reach the subject, the block sits in the region and nothing is covered', () => {
  const p = planOf([line('a', 1, 3, 'we run before the thunder calls')], { subject: ARCHER }, RIGHT);
  assert.equal(p.subject, null);
  assert.equal(p.blocks[0].mode, 'free');
  const g = p.blocks[0].pieces.find(x => x.giant)!;
  assert.ok(g.w > 0.5 * RIGHT.width, 'still a giant word');
});

test('behind-subject: a subject box that covers the region leaves no room: every block is centred (the look for in front, which the card asks for)', () => {
  const p = planOf([line('a', 1, 3, 'we run before the thunder calls')], { subject: '0, 0, 1, 1' });
  assert.equal(p.ignored, true);
  assert.equal(p.blocks[0].mode, 'fill');
  assert.equal(p.blocks[0].rung, 'fill');
  assert.ok(boxesAt(p, 2.9).length);
  // centred in the region
  const g = p.blocks[0].pieces.find(x => x.giant)!;
  assert.ok(Math.abs(g.x + g.w / 2 - 960) < 2);
  // a box that leaves a band above it: every block is laid clear of it, nothing in the box
  const band = planOf(backToBack(VERSE, (_, n) => 0.5 * n + 0.6, 0.5), { subject: '0.05, 0.25, 0.95, 1' });
  assert.equal(band.ignored, false);
  const s = subjectPx('0.05, 0.25, 0.95, 1');
  for (const b of band.blocks) {
    assert.equal(b.rung, 'e');
    for (const x of b.pieces) assert.equal(overlapX(x.x, x.x + x.w, s.x0, s.x1) * overlapX(x.y, x.y + x.size, s.y0, s.y1), 0, `"${x.text}" in the box`);
  }
});

test("behind-subject: subject 'none' lays the in-front look (giant word centred, small rows round it); an empty or wrong box falls back to the default", () => {
  assert.equal(resolve({ subject: 'none' }).subject, 'none');
  assert.equal(resolve({ subject: ' None ' }).subject, 'none');
  assert.equal(resolve({ subject: '' }).subject, DEFAULTS.subject);
  const p = planOf([line('a', 1, 3, 'we run before the thunder calls')], { subject: 'none' });
  assert.equal(p.subject, null);
  assert.equal(p.blocks[0].mode, 'free');
  const g = p.blocks[0].pieces.find(x => x.giant)!;
  assert.ok(Math.abs(g.x + g.w / 2 - 960) < 2, 'centred');
  assert.ok(g.size >= 3 * p.blocks[0].pieces.find(x => !x.giant)!.size - 1e-6);
});

/** Every rule a block must keep against the subject's box, in the region, at the floor. */
const keepsRules = (p: StylePlan, box: string, region: Region, what: string) => {
  const s = subjectPx(box);
  const floor = 0.045 * Math.min(region.width, region.height);
  for (const b of p.blocks) {
    const g = b.pieces.find(x => x.giant)!;
    const cx = g.x + g.w / 2;
    const cy = g.y + g.size / 2;
    assert.ok(!(cx > s.x0 && cx < s.x1 && cy > s.y0 && cy < s.y1), `${what}: the centre of "${g.text}" is in the box (${b.rung})`);
    // a crossing word: from one end only, at most its share
    const ov = overlapX(g.x, g.x + g.w, s.x0, s.x1) * (overlapX(g.y, g.y + g.size, s.y0, s.y1) > 0 ? 1 : 0);
    if (ov > 0) {
      assert.ok(g.x < s.x0 || g.x + g.w > s.x1, `${what}: "${g.text}" is covered at both ends`);
      assert.ok(ov / g.w <= ([...g.text].length < 6 ? 0.25 : 1 / 3) + 1e-6, `${what}: "${g.text}" ${((100 * ov) / g.w).toFixed(0)} % covered`);
    }
    for (const x of b.pieces) {
      assert.ok(x.x >= region.x - 1e-6 && x.x + x.w <= region.x + region.width + 1e-6 && x.y >= region.y - 1e-6 && x.y + x.size <= region.y + region.height + 1e-6, `${what}: "${x.text}" outside the region`);
      if (x.giant) continue;
      assert.equal(overlapX(x.x, x.x + x.w, s.x0, s.x1) * overlapX(x.y, x.y + x.size, s.y0, s.y1), 0, `${what}: "${x.text}" in the box (${b.rung})`);
      assert.ok(x.size >= floor - 1e-6, `${what}: "${x.text}" at ${x.size.toFixed(1)} px, under the floor`);
    }
  }
};

test('behind-subject: a long key word never hides its middle: 8, 11, 13 and 16 letters on the default and the demo box, full region and right half', () => {
  const DEMO = '0.02, 0, 0.42, 0.7';
  for (const word of ['remember', 'unstoppable', 'grandfathers!', 'incomprehensible'])
    for (const box of [DEFAULTS.subject, DEMO])
      for (const region of [FULL, RIGHT]) {
        const p = planOf([line('a', 1, 3, `my ${word} and bow`, true, { htmlText: `my <b>${word}</b> and bow` })], { subject: box }, region);
        keepsRules(p, box, region, `${word} ${box} ${region.x}`);
        assert.notEqual(p.blocks[0].rung, 'fill');
      }
  // and over a verse of long words, on both boxes, in every variant
  const lines = backToBack(['my grandfathers bow is overwhelming', 'incomprehensible thunder rolls', 'remember the unstoppable', 'a hundred of them coming and a menace in the sky'], (_, n) => 0.5 * n + 0.6, 0.5);
  for (const options of [{}, ...VARIANTS])
    for (const box of [DEFAULTS.subject, DEMO])
      for (const region of [FULL, RIGHT]) keepsRules(planOf(lines, { ...options, subject: box }, region), box, region, `${JSON.stringify(options)} ${box} ${region.x}`);
});

test('behind-subject: the ladder, each step: beside her; rows the width of the region; a smaller giant word; another word; clear of her box', () => {
  const rungOf = (text: string, html: string, box: string, region: Region = FULL) => {
    const p = planOf([line('a', 1, 3, text, true, { htmlText: html })], { subject: box }, region);
    keepsRules(p, box, region, text);
    return p.blocks[0];
  };
  // a: beside her
  assert.equal(rungOf('we run before the thunder', 'we run before the <b>thunder</b>', DEFAULTS.subject).rung, 'a');
  // b: a small word too wide for her free side goes in a row above her short box
  const b = rungOf('the incomprehensible sky', 'the incomprehensible <b>sky</b>', '0.1, 0.3, 0.75, 0.7');
  assert.equal(b.rung, 'b');
  assert.ok(b.pieces.find(x => x.text === 'INCOMPREHENSIBLE')!.y + 49 <= 0.3 * 1080 + 1e-6, 'the row runs above her box');
  // c: a long key word, smaller than the floor of a, still twice the small words' size
  const c = rungOf('my remember and bow', 'my <b>remember</b> and bow', DEFAULTS.subject);
  assert.equal(c.rung, 'c');
  const cg = c.pieces.find(x => x.giant)!;
  assert.ok(cg.size >= 2 * Math.max(...c.pieces.filter(x => !x.giant).map(x => x.size)) - 1e-6);
  // d: a word too long to cross her at any size: another word is the giant one, the long one sits with the small words
  const d = rungOf('my incomprehensible and bow', 'my <b>incomprehensible</b> and bow', DEFAULTS.subject);
  assert.equal(d.rung, 'd');
  assert.equal(d.pieces.find(x => x.giant)!.text, 'BOW');
  assert.equal(d.pieces.find(x => x.text === 'INCOMPREHENSIBLE')!.giant, false);
  // e: no free side: the block clear of her box, nothing crossing
  const e = rungOf('we run before the thunder', 'we run before the <b>thunder</b>', '0.05, 0.4, 0.95, 1');
  assert.equal(e.rung, 'e');
  assert.equal(e.mode, 'clear');
});

test('behind-subject: a short word loses at most a quarter of its width, and never more than its first letter', () => {
  const lines = backToBack(['cape on', 'sky high', 'i met him', 'the bait', 'glasses on'], (_, n) => 0.5 * n + 0.6, 0.5);
  for (const box of [DEFAULTS.subject, ARCHER])
    for (const b of planOf(lines, { subject: box }).blocks) {
      const g = b.pieces.find(x => x.giant)!;
      const s = subjectPx(box);
      const ov = overlapX(g.x, g.x + g.w, s.x0, s.x1);
      const n = [...g.text].length;
      if (n >= 6) continue;
      assert.ok(ov / g.w <= 0.25 + 1e-6, `"${g.text}" ${((100 * ov) / g.w).toFixed(0)} % covered`);
      const first = STAND_IN_MEASURE(b.open === 1 ? [...g.text][0] : [...g.text][n - 1], g.size);
      assert.ok(ov <= first + 1e-6, `"${g.text}" loses more than a letter`);
    }
});

test('behind-subject: edge draws only the key word across her, the other words in one small row at the bottom of the free side', () => {
  const p = planOf([line('a', 1, 3, 'we run before the thunder', true, { htmlText: 'we run before the <b>thunder</b>' })], { subject: ARCHER, place: 'edge' });
  const [b] = p.blocks;
  assert.equal(b.pieces.length, 5, 'every word is drawn');
  const small = b.pieces.filter(x => !x.giant);
  assert.equal(new Set(small.map(x => x.y)).size, 1, 'one row');
  for (const x of small) assert.ok(x.size <= 0.045 * 1080 + 1e-6 && x.y + x.size > 1080 * 0.85, `"${x.text}" at the bottom, small`);
  keepsRules(p, ARCHER, FULL, 'edge');
});

test('behind-subject: parts of a score: a block is gone by the next line another part draws', () => {
  const lines = backToBack(VERSE, (_, n) => 0.4 * n + 0.3, 0.6);
  const manifest = { ...MANIFEST, lyrics: lines } as Manifest;
  // every other line goes to another style
  const mine = lines.filter((_, i) => i % 2 === 0);
  const p = plan({ lines: mine, region: FULL, options: optionsOf({}), manifest, fps: FPS, measure: STAND_IN_MEASURE, frame: FRAME });
  for (const b of p.blocks) {
    const last = lines.findIndex(l => l.id === b.pieces.at(-1)!.lineId);
    const next = lines[last + 1];
    if (next) assert.ok(b.gone <= next.start + 2 / FPS + 1e-9, `${b.id} gone ${b.gone.toFixed(3)}, the next part's line at ${next.start.toFixed(3)}`);
  }
  // with no song lines (the conformance manifest), unbounded: the same blocks hold longer
  const free = planOf(mine);
  assert.ok(free.blocks.some((b, i) => b.gone > p.blocks[i].gone + 0.1));
});

test('behind-subject: a one-word phrase is the giant word alone; one very long word fits; a tall narrow region holds', () => {
  const one = planOf([line('a', 1, 2, 'fire')], { subject: ARCHER });
  assert.equal(one.blocks[0].pieces.length, 1);
  assert.ok(one.blocks[0].pieces[0].giant);
  const long = planOf([line('a', 1, 3, 'incomprehensibilities forever')], { subject: ARCHER });
  for (const x of long.blocks[0].pieces) assert.ok(x.x >= 0 && x.x + x.w <= 1920 + 1e-6);
  const tall: Region = { x: 700, y: 0, width: 520, height: 1080 };
  const p = planOf(backToBack(VERSE, (_, n) => 0.5 * n + 0.6, 0.5), {}, tall);
  for (const b of p.blocks) for (const x of b.pieces) assert.ok(x.x >= tall.x - 1e-6 && x.x + x.w <= tall.x + tall.width + 1e-6 && x.y >= -1e-6 && x.y + x.size <= 1080 + 1e-6, `"${x.text}" outside the tall region`);
});

test('behind-subject: the small words arrive as they are sung; the giant word slides in from the free side, turning, or towers up', () => {
  const l = line('a', 1, 4, 'we run before the thunder calls', true, { htmlText: 'we run before the <b>thunder</b> calls' });
  const p = planOf([l], { subject: ARCHER });
  const [b] = p.blocks;
  assert.equal(b.open, 1, 'the archer is on the left: the free side is the right');
  for (const x of b.pieces) assert.ok(x.arrive <= x.sung + 1e-9 && x.arrive >= x.sung - LATITUDE - 1e-9, `"${x.text}" arrives ${(x.sung - x.arrive).toFixed(2)} s early`);
  const g = b.pieces.find(x => x.giant)!;
  const mid = poseAt(p, b, g, g.arrive + g.enter * 0.3)!;
  assert.ok(mid.dx > 50, 'it comes from the right');
  assert.ok(mid.rot > 1, 'turning');
  assert.equal(poseAt(p, b, g, g.arrive + g.enter + 0.01)!.rot, 0);
  // before the giant word is sung, it is not there
  assert.equal(poseAt(p, b, g, g.arrive - 0.01), null);
  const tower = planOf([l], { subject: ARCHER, enter: 'tower' });
  const tg = tower.blocks[0].pieces.find(x => x.giant)!;
  const early = poseAt(tower, tower.blocks[0], tg, tg.arrive + 0.001)!;
  assert.ok(early.rot < -80 && early.dy > 100, 'it starts turned on its side, below');
});

test('behind-subject: a hard cut to the next block; with nothing after, it holds its reading time and slides off', () => {
  const p = planOf([line('a', 1, 2, 'we run before the thunder'), line('b', 2.1, 3, 'and the night is ours')], { subject: ARCHER });
  const [a, b] = p.blocks;
  assert.equal(a.gone, a.exitFrom, 'a cut');
  assert.equal(a.gone, b.at);
  for (let t = a.gone; t < b.gone; t += 1 / 60) assert.ok(!liveAt(p, t).some(x => x.block === a));
  // b holds at least a second and slides off its free side
  assert.ok(b.exitFrom - b.at >= 1 - 1e-9);
  assert.ok(b.gone > b.exitFrom);
  const g = b.pieces.find(x => x.giant)!;
  assert.ok(poseAt(p, b, g, (b.exitFrom + b.gone) / 2)!.dx > 10);
});

test('behind-subject: it drifts up a little while it holds', () => {
  const p = planOf([line('a', 1, 4, 'we run before the thunder calls')], { subject: ARCHER });
  const [b] = p.blocks;
  const g = b.pieces.find(x => x.giant)!;
  const early = poseAt(p, b, g, restOf(b) + 0.01)!.dy;
  const late = poseAt(p, b, g, b.exitFrom - 0.01)!.dy;
  assert.ok(late < early && early - late <= DEFAULTS.drift * 1080 + 1e-6, `${early} to ${late}`);
  const still = planOf([line('a', 1, 4, 'we run')], { drift: 0, subject: ARCHER });
  assert.ok(Math.abs(poseAt(still, still.blocks[0], still.blocks[0].pieces[0], 3)!.dy) < 1e-9);
});

test('behind-subject: an ordinary verse keeps its lines as blocks (a line break is the preferred boundary)', () => {
  const lines = backToBack(VERSE.slice(0, 6), (_, n) => 0.35 * n + 0.4, 0.3);
  const p = planOf(lines, { subject: ARCHER });
  // no block holds words of two lines, and every line starts a block of its own
  for (const b of p.blocks) assert.equal(new Set(b.pieces.map(x => x.lineId)).size, 1, b.pieces.map(x => x.text).join(' '));
  assert.deepEqual([...new Set(p.blocks.map(b => b.pieces[0].lineId))], lines.map(l => l.id));
  // a line of up to five words is one block
  for (const l of lines.filter(l => l.text.split(' ').length <= 5)) assert.equal(p.blocks.filter(b => b.pieces[0].lineId === l.id).length, 1, l.text);
});

for (const options of [{}, ...VARIANTS])
  for (const [name, lines] of FAST)
    test(`behind-subject ${JSON.stringify(options).slice(0, 60)}: ${name}: every block whole ${WHOLE} s, never more than ${LATITUDE} s late or early, at most about 3 new blocks a second`, () => {
      const p = planOf(lines, { ...options, subject: ARCHER });
      const words = lines.reduce((n, l) => n + l.text.split(' ').length, 0);
      assert.equal(
        p.blocks.reduce((n, b) => n + b.pieces.length, 0),
        words,
        'every sung word is drawn',
      );
      p.blocks.forEach((b, i) => {
        const whole = wholeFor(p, b);
        assert.ok(whole >= WHOLE - 1 / 120, `${b.id} whole ${whole.toFixed(3)} s`);
        const first = firstDrawn(p, b);
        assert.ok(first <= b.sung + LATITUDE + 1e-9, `${b.id} drawn ${(first - b.sung).toFixed(3)} s late`);
        assert.ok(first >= b.sung - LATITUDE - 1e-9, `${b.id} drawn ${(b.sung - first).toFixed(3)} s early`);
        // each word no more than LATITUDE ahead of its singing, nor late past its block's arrival
        for (const x of b.pieces) assert.ok(x.arrive >= x.sung - LATITUDE - 1e-9 && x.arrive <= Math.max(x.sung, b.at) + 1e-9, `"${x.text}" at ${x.arrive.toFixed(3)}, sung ${x.sung.toFixed(3)}`);
        if (i > 0) assert.ok(b.at - p.blocks[i - 1].at >= 0.3 - 1e-6, `${b.id} ${(b.at - p.blocks[i - 1].at).toFixed(3)} s after the one before`);
      });
      // lateness never grows over a run
      const late = p.blocks.map(b => b.at - b.sung);
      if (late.length >= 3) assert.ok(late.at(-1)! <= Math.max(late[2], 0) + LATITUDE + 1e-9);
    });

test('behind-subject: each variant plans differently from the default', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed tonight'), line('b', 3.5, 6, 'makes it hard to breathe')];
  const key = (o: unknown) => JSON.stringify(planOf(lines, { ...(o as object), subject: ARCHER }).blocks) + JSON.stringify(resolve(o));
  const base = key({});
  for (const v of VARIANTS) assert.notEqual(key(v), base, JSON.stringify(v));
});

test('behind-subject: a wrong value falls back to the default look', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed')];
  const base = JSON.stringify(planOf(lines).blocks);
  assert.equal(JSON.stringify(planOf(lines, { place: 'nope', enter: 7, exit: null, cover: 'x', giant: { size: 'big' }, ghost: { size: -3 } }).blocks), base);
  assert.equal(resolve({ cover: 0.9 }).cover, DEFAULTS.cover);
  assert.equal(resolve({ small: { ratio: 0.05 } }).small.ratio, DEFAULTS.small.ratio);
});
