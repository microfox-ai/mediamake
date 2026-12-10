// hero-lockup's tests: the conformance tests every style passes, then the style's own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/hero-lockup/options.ts';
import { boxesAt, heroColourOf, heroIn, LATITUDE, liveAt, marksOf, MIN_UP, phrasesOf, plan, readOf, resolve, shapesAt, DEFAULT_HERO, type Lockup, type StylePlan } from '../../src/typokinetics/hero-lockup/plan.ts';
import { conform, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (25f8a6f4033e is the default): one a row of the member →
// setting table in the report; the Review Focus tests run on each.
const VARIANTS: Record<string, unknown>[] = [
  // e2726e18535f: the key word alone, the small words on cards of their own, quieter, condensed italic
  { split: 'apart', hero: { font: 'Barlow Condensed', weight: 800, italic: true }, filler: { font: 'Barlow Condensed', weight: 600, italic: true, opacity: 0.7 } },
  // ace7771a91d9: a word a card, the key word huge and glowing, cut to the next, a stronger creeping zoom
  { split: 'word', handover: 'cut', push: 0.1, hero: { font: 'Montserrat', weight: 900, colour: '#ffd21f', glow: true }, filler: { font: 'Montserrat', weight: 700 } },
  // b3de9e5906f2: a small line on top of one big word, centred, a colour shape wipes to the next
  { place: 'stack', handover: 'wipe', hero: { font: 'Anton', weight: 400 }, filler: { font: 'Archivo Black', weight: 400, ratio: 0.3 } },
  // 25f8a6f4033e's other moments: small words beside the key word (HARD TO beside its word)
  { place: 'beside' },
];

// a lockup arrives within 0.2 s of its first word (tested below), then its pass in uncovers its pieces one after
// another, so a lockup pushed to the cap has its last piece boxed a few frames past it
const LATE = { why: 'a lockup arrives within 0.2 s of its first word, then its pass in (2 frames at least) uncovers its pieces one after another', by: 0.1 };
conform('hero-lockup', { plan, boxesAt, optionsOf, DEFAULTS }, { variants: VARIANTS, allows: { late: LATE } });

// the style's own cases
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const MANIFEST = { lyrics: [], beats: { bpm: null, list: [] }, sections: [], audio: { src: '', duration: 40 } } as unknown as Manifest;
const FPS = 30;
/** A line, its words timed evenly over its time (or not timed at all). */
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const ws = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, ws.length);
  return { id, start, end, text, words: timed ? ws.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [], ...(metadata && { metadata }) } as unknown as LyricLine;
};
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION) =>
  plan({ lines, region, options: optionsOf(options), manifest: MANIFEST, fps: FPS, measure: STAND_IN_MEASURE });
const steps = (from: number, to: number) => Array.from({ length: Math.max(0, Math.round((to - from) * FPS)) }, (_, i) => from + i / FPS);
const heroBox = (p: StylePlan, t: number) => {
  const live = liveAt(p, t);
  return live.flatMap(({ lockup }) => lockup.pieces.filter(x => x.hero).map(x => x.text));
};

test('hero-lockup: the hero is the marked word, else the longest word that is not a small one (a later one on a tie)', () => {
  const words = 'I get so overwhelmed by it'.split(' ');
  assert.equal(heroIn(words, words.map(() => false), 0, words.length, 'marks'), 3);
  const marked = marksOf(line('a', 0, 2, words.join(' '), true, { htmlText: 'I <b>get</b> so overwhelmed by it' }), words);
  assert.equal(heroIn(words, marked, 0, words.length, 'marks'), 1);
  assert.equal(heroIn(words, marked, 0, words.length, 'longest'), 3);
  // a line whose words are all marked counts as having none
  const all = marksOf(line('b', 0, 2, 'go now', true, { htmlText: '<b>go now</b>' }), ['go', 'now']);
  assert.deepEqual(all, [false, false]);
  // a tie: the later word
  assert.equal(heroIn(['make', 'take'], [false, false], 0, 2, 'marks'), 1);
  // only small words: the longest of them
  assert.equal(heroIn(['in', 'the'], [false, false], 0, 2, 'marks'), 1);
});

test('hero-lockup: a line of up to five words is one lockup; a longer one is cut into phrases of 1 to 5', () => {
  assert.deepEqual(phrasesOf('makes it hard to breathe'.split(' '), [false, false, false, false, false]), [[0, 5]]);
  const long = 'and I keep on running through the burning night until the morning finds me here'.split(' ');
  const cut = phrasesOf(long, long.map(() => false));
  assert.ok(cut.length >= 3, `${cut.length} phrases`);
  for (const [a, b] of cut) assert.ok(b - a >= 1 && b - a <= 5, `a phrase of ${b - a}`);
  assert.equal(cut[0][0], 0);
  assert.equal(cut.at(-1)![1], long.length);
  // a comma is a place to cut, not to cross
  const comma = 'hold me close, never let me go tonight'.split(' ');
  assert.ok(phrasesOf(comma, comma.map(() => false)).some(([, b]) => b === 3), JSON.stringify(phrasesOf(comma, comma.map(() => false))));
});

test('hero-lockup: the hero is huge and the small words tiny, never under the floor, in reading order round it', () => {
  const p = planOf([line('a', 1, 3, 'I get overwhelmed')]);
  const [l] = p.lockups;
  const hero = l.pieces.find(x => x.hero)!;
  const small = l.pieces.filter(x => !x.hero);
  assert.equal(hero.text, 'OVERWHELMED');
  assert.equal(small.map(x => x.text).join(' '), 'I GET');
  for (const s of small) {
    assert.ok(s.size >= 0.045 * Math.min(REGION.width, REGION.height) - 1e-6, `small words ${s.size} px`);
    assert.ok(s.size >= 0.22 * hero.size - 1e-6);
    assert.ok(s.size <= 0.5 * hero.size, 'the small words are plainly small');
    // before the hero: above it, starting at its left edge
    assert.ok(s.y + s.size <= hero.y + 0.5 * hero.size);
    assert.ok(Math.abs(s.x - hero.x) < 1);
  }
  // after the hero: below it, ending at its right edge
  const q = planOf([line('b', 1, 3, 'breathe with me')]).lockups[0];
  const h2 = q.pieces.find(x => x.hero)!;
  assert.equal(h2.text, 'BREATHE');
  const after = q.pieces.find(x => !x.hero)!;
  assert.ok(after.y >= h2.y + 0.5 * h2.size);
  assert.ok(Math.abs(after.x + after.w - (h2.x + h2.w)) < 1);
  // a long hero gets smaller to fit the width, and the small words keep their floor
  const longHero = planOf([line('c', 1, 3, 'so incomprehensibilities')]).lockups[0].pieces;
  const lh = longHero.find(x => x.hero)!;
  assert.ok(lh.x >= REGION.x && lh.x + lh.w <= REGION.x + REGION.width);
  assert.ok(longHero.find(x => !x.hero)!.size >= 0.045 * 960 - 1e-6);
});

test('hero-lockup: beside and stack place the small words to the sides, or centred above and below', () => {
  const beside = planOf([line('a', 1, 3, 'hard to breathe again')], { place: 'beside' }).lockups[0].pieces;
  const h = beside.find(x => x.hero)!;
  assert.equal(h.text, 'BREATHE');
  assert.ok(beside.filter(x => !x.hero && x.text === 'HARD TO').every(x => x.x + x.w <= h.x));
  assert.ok(beside.filter(x => !x.hero && x.text === 'AGAIN').every(x => x.x >= h.x + h.w));
  const stack = planOf([line('b', 1, 3, 'show up for yourself')], { place: 'stack' }).lockups[0].pieces;
  const sh = stack.find(x => x.hero)!;
  const row = stack.find(x => !x.hero)!;
  assert.equal(row.text, 'SHOW UP FOR');
  assert.ok(Math.abs(row.x + row.w / 2 - (sh.x + sh.w / 2)) < 1, 'centred above');
  assert.ok(row.y < sh.y);
});

test('hero-lockup: each lockup appears whole as its first word is sung and holds until the next arrives', () => {
  const l = line('a', 2, 6, 'and I keep on running through the burning night until the morning finds me');
  const p = planOf([l]);
  assert.ok(p.lockups.length >= 3);
  for (let i = 0; i < p.lockups.length; i++) {
    const k = p.lockups[i];
    // whole (every piece) once its pass in is over, until the next one's pass begins
    const settled = k.inPass ? k.inPass.to : k.at;
    for (const t of steps(settled + 1e-6, k.exitFrom)) {
      const texts = boxesAt(p, t).map(b => b.text);
      assert.deepEqual(texts.sort(), k.pieces.map(x => x.text).sort(), `lockup ${i} at ${t.toFixed(2)} s`);
    }
    if (i + 1 < p.lockups.length) assert.equal(k.exitFrom, p.lockups[i + 1].at, 'it holds until the next arrives');
    assert.ok(k.to - k.at >= MIN_UP - 1e-9, `lockup ${i} is up ${(k.to - k.at).toFixed(2)} s`);
  }
});

test('hero-lockup: a short phrase with no lockup after it holds for its reading time (about a second)', () => {
  const p = planOf([line('a', 2, 2.4, 'light it')]);
  const [k] = p.lockups;
  assert.ok(k.exitFrom - k.at >= 1 - 1e-9, `held ${(k.exitFrom - k.at).toFixed(2)} s`);
  assert.ok(boxesAt(p, 2.9).length);
  assert.deepEqual(boxesAt(p, 4.2), []);
});

test('hero-lockup: pieces too quick to be read on their own are joined', () => {
  // six words in 0.9 s: two phrases would be up under MIN_UP each... joined into one
  const p = planOf([line('a', 1, 1.4, 'we run before the thunder calls')]);
  assert.equal(p.lockups.length, 1);
  const w = planOf([line('b', 1, 1.6, 'we run before the thunder calls')], { split: 'word' });
  for (let i = 0; i + 1 < w.lockups.length; i++) assert.ok(w.lockups[i + 1].at - w.lockups[i].at >= MIN_UP - 1e-9);
});

test('hero-lockup: the handover is one pass of a few frames; nothing of the old lockup is left after it', () => {
  for (const handover of ['whip', 'wipe', 'cut'] as const) {
    const p = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')], { handover });
    const [a, b] = p.lockups;
    if (handover === 'cut') {
      assert.equal(a.to, b.at);
      assert.equal(b.inPass, null);
    } else {
      assert.ok(a.outPass && b.inPass === a.outPass, 'one pass takes the old off and brings the new in');
      const len = a.outPass!.to - a.outPass!.from;
      assert.ok(len >= 2 / FPS - 1e-9 && len <= 5 / FPS + 1e-9, `${handover}: a pass of ${(len * FPS).toFixed(1)} frames`);
    }
    for (const t of steps(a.to, b.to)) assert.ok(!boxesAt(p, t).some(x => /OVERWHELMED|GET/.test(x.text)), `${handover}: the old lockup at ${t.toFixed(3)} s`);
  }
});

test('hero-lockup: the whip moves sideways with a blur and the wipe shape shows only in its pass', () => {
  const p = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')]);
  const pass = p.lockups[0].outPass!;
  const mid = (pass.from + pass.to) / 2;
  const live = liveAt(p, mid);
  assert.equal(live.length, 2, 'both mid-pass');
  for (const { pose } of live) {
    assert.ok(Math.abs(pose.dx) > 10, 'moved sideways');
    assert.ok(Math.abs(pose.smear) > 5, 'with a blur');
  }
  const w = planOf([line('a', 1, 2, 'I get overwhelmed'), line('b', 2.1, 3, 'my anxiety')], { handover: 'wipe' });
  const wp = w.lockups[0].outPass!;
  assert.ok(shapesAt(w, (wp.from + wp.to) / 2).length, 'the shape in the pass');
  assert.deepEqual(shapesAt(w, 1.5), [], 'no shape while it holds');
  assert.deepEqual(shapesAt(planOf([line('a', 1, 2, 'x y')]), 1.01), [], 'the whip draws no shape');
});

test('hero-lockup: it grows slowly while it holds, a few percent', () => {
  const p = planOf([line('a', 1, 4, 'makes it hard')]);
  const [k] = p.lockups;
  const early = liveAt(p, k.inPass!.to + 0.01)[0].pose.scale;
  const late = liveAt(p, k.exitFrom - 0.01)[0].pose.scale;
  assert.ok(late > early && late - early <= 0.05 + 1e-9, `${early} to ${late}`);
  const still = planOf([line('a', 1, 4, 'makes it hard')], { push: 0 });
  assert.equal(liveAt(still, 3)[0].pose.scale, 1);
});

test('hero-lockup: each variant plans differently from the default', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed tonight'), line('b', 3.5, 6, 'makes it hard to breathe')];
  const base = JSON.stringify(planOf(lines).lockups.map(k => k.pieces));
  for (const v of VARIANTS) {
    const p = planOf(lines, v);
    assert.notEqual(JSON.stringify(p.lockups.map(k => k.pieces)) + JSON.stringify(resolve(v)), base + JSON.stringify(resolve({})), JSON.stringify(v));
  }
  // word: one card a word; apart: the hero alone
  assert.equal(planOf([line('a', 1, 3, 'I get overwhelmed')], { split: 'word' }).lockups.length, 3);
  const apart = planOf([line('a', 1, 5, 'I get overwhelmed tonight')], { split: 'apart' });
  assert.deepEqual(
    apart.lockups.map(k => k.pieces.map(x => x.text).join('|')),
    ['I GET', 'OVERWHELMED', 'TONIGHT'],
  );
  assert.equal(heroBox(apart, apart.lockups[1].at + 0.3)[0], 'OVERWHELMED');
});

test("hero-lockup: the hero has a colour of the style's own when the video passes none", () => {
  const o = resolve({});
  assert.equal(heroColourOf(o), DEFAULT_HERO);
  assert.notEqual(DEFAULT_HERO.toLowerCase(), '#ffffff');
  assert.equal(heroColourOf(o, { hero: '#00ff88' }), '#00ff88');
  assert.equal(heroColourOf(resolve({ hero: { colour: '#123456' } }), { hero: '#00ff88' }), '#123456');
});

test('hero-lockup: a wrong value falls back to the default look', () => {
  const lines = [line('a', 1, 3, 'I get overwhelmed')];
  const base = JSON.stringify(planOf(lines).lockups);
  assert.equal(JSON.stringify(planOf(lines, { split: 'nope', place: 7, handover: null, filler: { ratio: 'x' } }).lockups), base);
  // a ratio below the floor is held at it
  assert.equal(resolve({ filler: { ratio: 0.05 } }).filler.ratio, 0.25);
});

/**
 * How long a lockup is whole, read from what is drawn: its pose at rest (no move, no wipe cut, fully shown, no arrival
 * scale) and every one of its pieces among the boxes, sampled every 1/240 s.
 */
const wholeFor = (p: StylePlan, k: Lockup): number => {
  const dt = 1 / 240;
  let n = 0;
  for (let t = k.at; t < k.to; t += dt) {
    const live = liveAt(p, t).find(x => x.lockup === k);
    if (!live) continue;
    const { pose } = live;
    // a cut's quick settle counts as whole; a whip's arrival scale does not
    if (pose.dx !== 0 || pose.opacity !== 1 || pose.keep || (p.o.handover !== 'cut' && pose.scale > 1 + p.o.push + 1e-9)) continue;
    const texts = boxesAt(p, t).map(b => b.text);
    if (k.pieces.every(x => texts.includes(x.text))) n++;
  }
  return n * dt;
};
/** Lines one after another, each evenly timed over its own `dur(i, words)`, the next 0.03 s after the last word ends. */
const backToBack = (texts: string[], dur: (i: number, words: number) => number, from = 1) => {
  const out: LyricLine[] = [];
  let t = from;
  texts.forEach((text, i) => {
    const l = line(`v${i}`, t, t + dur(i, text.split(' ').length), text);
    out.push(l);
    t = l.words.at(-1)!.end + 0.03;
  });
  return out;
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
/** Even: every line 0.9 s. Mixed: lines by turns a little short of their reading time and with room to spare. */
const EVEN = (_: number) => 0.9;
const MIXED = (i: number, words: number) => readOf(words) + DEFAULTS.pass + (i % 2 ? 0.3 : -0.12);

for (const [pace, dur] of [['even', EVEN], ['mixed', MIXED]] as const)
  for (const handover of ['whip', 'wipe', 'cut'] as const)
    test(`hero-lockup (${handover}, ${pace} verse): back to back, each lockup is whole its reading time where the song and the latitude allow, at least ${MIN_UP} s always`, () => {
      const lines = backToBack(VERSE, dur);
      const p = planOf(lines, { handover });
      const pass = handover === 'cut' ? 0 : p.o.pass;
      const ownOf = (i: number) => {
        const k = p.lockups[i];
        const next = p.lockups[i + 1];
        return (next ? next.sung : lines.find(l => l.id === k.lineId)!.end) - k.sung;
      };
      const wordsOf = (i: number) => p.lockups[i].pieces.flatMap(x => x.text.split(' ')).length;
      // the time a lockup's neighbour can spare it: its own time past its pass and reading time, at most the latitude
      const spare = (i: number) => (i < 0 || i >= p.lockups.length ? LATITUDE : Math.max(0, Math.min(LATITUDE, ownOf(i) - pass - readOf(wordsOf(i)))));
      p.lockups.forEach((k, i) => {
        const whole = wholeFor(p, k);
        const read = readOf(wordsOf(i));
        assert.ok(whole >= MIN_UP - 1 / 120, `${k.id} whole ${whole.toFixed(3)} s`);
        if (ownOf(i) - pass + spare(i - 1) + spare(i + 1) >= read)
          assert.ok(whole >= read - 1 / 60, `${k.id} whole ${whole.toFixed(3)} s, reads in ${read.toFixed(2)} s (its own time ${ownOf(i).toFixed(2)} s)`);
      });
      if (pace === 'mixed') assert.ok(p.lockups.every((k, i) => wholeFor(p, k) >= readOf(wordsOf(i)) - 1 / 60), 'on the mixed verse every lockup gets its reading time');
    });

test('hero-lockup: no lockup starts more than 0.2 s before its first word or stays more than 0.2 s into the next one\'s time', () => {
  for (const options of [{}, ...VARIANTS]) {
    const p = planOf(backToBack(VERSE, EVEN), options);
    p.lockups.forEach((k, i) => {
      assert.ok(k.at >= k.sung - LATITUDE - 1e-9, `${k.id} arrives ${(k.sung - k.at).toFixed(3)} s early`);
      const next = p.lockups[i + 1];
      if (next) assert.ok(k.exitFrom <= next.sung + LATITUDE + 1e-9, `${k.id} stays ${(k.exitFrom - next.sung).toFixed(3)} s into the next`);
    });
  }
});

test('hero-lockup: a long line whose phrases would each be under their reading time stays one lockup', () => {
  const p = planOf([line('a', 1, 2, 'in the middle of the rain tonight')]);
  assert.equal(p.lockups.length, 1);
  // with room, the same line is cut
  assert.ok(planOf([line('a', 1, 5, 'in the middle of the rain tonight')]).lockups.length > 1);
});

test('hero-lockup: a chant of two-word lines 0.5 s apart: every lockup whole at least 0.3 s', () => {
  const lines = Array.from({ length: 10 }, (_, i) => line(`c${i}`, 1 + 0.5 * i, 1.4 + 0.5 * i, i % 2 ? 'hold it!' : 'draw it!'));
  for (const options of [{}, ...VARIANTS]) {
    const p = planOf(lines, options);
    for (const k of p.lockups) assert.ok(wholeFor(p, k) >= 0.3 - 1 / 120, `${JSON.stringify(options)}: ${k.id} whole ${wholeFor(p, k).toFixed(3)} s`);
  }
});

test('hero-lockup: apart, a two-word line 0.7 s long with a 2 s gap after it gives the key word its own card, each whole its reading time', () => {
  // sung as a chant is: the key word held, the small word short at the end
  const chant = (id: string, start: number, text: string): LyricLine => {
    const [w1, w2] = text.split(' ');
    return { id, start, end: start + 0.7, text, words: [{ text: w1, start, end: start + 0.6 }, { text: w2, start: start + 0.6, end: start + 0.7 }] } as unknown as LyricLine;
  };
  const lines = [chant('a', 1, 'draw it!'), chant('b', 3.7, 'hold it!')];
  const p = planOf(lines, { split: 'apart' });
  const own = p.lockups.filter(k => k.lineId === 'a');
  assert.deepEqual(
    own.map(k => k.pieces.map(x => x.text).join('|')),
    ['DRAW', 'IT!'],
  );
  assert.ok(own[0].pieces[0].hero, 'the key word alone on its card');
  for (const k of own) assert.ok(wholeFor(p, k) >= readOf(1) - 1 / 60, `${k.id} whole ${wholeFor(p, k).toFixed(3)} s`);
  // the same line with the next one 0.03 s after its last word joins into one lockup
  const tight = [chant('a', 1, 'draw it!'), chant('b', 1.73, 'hold it!')];
  assert.equal(planOf(tight, { split: 'apart' }).lockups.filter(k => k.lineId === 'a').length, 1);
});

test('hero-lockup: a long line followed by a pause keeps its last phrase as its own lockup when every piece has its reading time', () => {
  // the first phrase sung slowly, the last one quickly at the very end of the line, then a 1.5 s pause
  const ws = 'and I keep running through the burning night'.split(' ');
  const times = [1, 1.4, 1.8, 2.2, 2.6, 2.7, 2.8, 2.9];
  const l = { id: 'a', start: 1, end: 3, text: ws.join(' '), words: ws.map((text, i) => ({ text, start: times[i], end: times[i] + 0.09 })) } as unknown as LyricLine;
  const p = planOf([l, line('b', 4.5, 5.5, 'until the morning')]);
  const own = p.lockups.filter(k => k.lineId === 'a');
  assert.equal(own.length, 2, own.map(k => k.pieces.map(x => x.text).join('|')).join(' / '));
  own.forEach(k => {
    const words = k.pieces.flatMap(x => x.text.split(' ')).length;
    assert.ok(wholeFor(p, k) >= readOf(words) - 1 / 60, `${k.id} whole ${wholeFor(p, k).toFixed(3)} s against ${readOf(words).toFixed(2)} s`);
  });
  // the last phrase is judged on the pause after it, not on the line's end: it holds past the line
  assert.ok(own[1].exitFrom > l.end, 'it holds past the line into the pause');
  // with the next line close behind, the same line is one lockup
  assert.equal(planOf([l, line('b', 3.03, 4, 'until the morning')]).lockups.filter(k => k.lineId === 'a').length, 1);
});
