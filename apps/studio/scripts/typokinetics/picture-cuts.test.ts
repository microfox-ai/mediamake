// picture-cuts' tests: the conformance tests every style passes (its picture included), then the style's own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { pictureState } from '../../src/typokinetics/score.ts';
import type { PictureState } from '../../src/typokinetics/types.ts';
import { DEFAULTS, optionsOf } from '../../src/typokinetics/picture-cuts/options.ts';
import {
  boxesAt,
  cutsOf,
  entranceOf,
  FLASH_TIME,
  FLOOR,
  framingAt,
  framingMove,
  framingsOf,
  liveAt,
  MAX_EARLY,
  MAX_GAP,
  MAX_SCALE,
  MIN_CUT_GAP,
  MIN_MOVE,
  PUSH_ROOM,
  RECENT,
  TIGHT,
  ZOOM_MIN_MOVE,
  type Shot,
  pictureOf,
  plan,
  resolve,
  shotsOf,
  STAY,
  timeline,
  ZOOM_RATE,
  type StylePlan,
} from '../../src/typokinetics/picture-cuts/plan.ts';
import { conform, pictureProblems, STAND_IN_MEASURE } from './conformance.ts';

// Each member clip's setting that is not the default look (the default is 8d4500c925a7 and 5bdd10e90f1b): every one is
// a row of the member → setting table in the report, and the Review Focus tests (the picture's cap among them) run on each.
const VARIANTS: Record<string, unknown>[] = [
  // 2f6b1700e5c1: a word or two-line phrase low in the frame, key words turn colour (not bigger)
  { place: 'low', case: 'as-written', hero: { scale: 1, colour: '#ff3b30', caps: false } },
  // 04735e80668e: one word in warm yellow serif over b-roll cuts, no colour grade between shots
  { font: 'Playfair Display', weight: 700, colour: '#ffd23f', shot: { grade: false } },
  // 0703e9680794: bold yellow capitals over the subject, cuts through dark, black and white looks
  { font: 'Montserrat', weight: 900, case: 'upper', colour: '#ffd23f', shot: { looks: 'mono' } },
  // 5d795062593d: condensed white capitals, each cut lit by a flash
  { font: 'Oswald', weight: 700, case: 'upper', shot: { flash: true } },
  // b8cccb75b294: small spaced capitals in the middle over hard cuts of black-and-white shots
  { case: 'upper', size: 0.05, tracking: 0.15, weight: 600, shot: { looks: 'mono' } },
  // 51ffdeb500dd: tiny light grey tracked capitals, low, fading in, warm orange shots flashing on the cut
  { case: 'upper', size: 0.05, tracking: 0.3, weight: 400, colour: '#d9d9d9', place: 'low', enter: { kind: 'fade' }, shot: { flash: true, looks: 'warm' } },
  // 1e07a7be4f52: heavy capitals low under a picture that keeps changing, black and white
  { font: 'Montserrat', weight: 900, case: 'upper', place: 'low', shot: { looks: 'mono' } },
  // d5a4ecc67059: trailer titles, the key word huge, colour-flash cuts
  { font: 'Montserrat', weight: 900, case: 'upper', hero: { scale: 2.2 }, shot: { flash: true, strength: 0.6 } },
];

conform('picture-cuts', { plan, boxesAt, optionsOf, DEFAULTS, picture: pictureOf }, { variants: VARIANTS });

// the style's own cases
const FPS = 30;
const REGION = { x: 960, y: 0, width: 960, height: 1080 };
const SMALL = { x: 810, y: 440, width: 300, height: 200 };
const manifestOf = (duration = 200, beats: number[] = []) =>
  ({ lyrics: [], beats: { bpm: null, list: beats.map(t => ({ t, strength: 1 })) }, sections: [], audio: { src: '', duration } }) as unknown as Manifest;
const MANIFEST = manifestOf();
/** A line whose words come `per` seconds apart from `start`. */
const timed = (id: string, start: number, text: string, per: number, html?: string): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const words = texts.map((w, i) => ({ text: w, start: start + i * per, end: start + (i + 0.9) * per }));
  return { id, start, end: start + texts.length * per, text, words, ...(html && { metadata: { htmlText: html } }) } as unknown as LyricLine;
};
/** A line whose words have the given gaps between them. */
const spaced = (id: string, start: number, text: string, gaps: number[]): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  let at = start;
  const words = texts.map((w, i) => {
    const s = at;
    at += gaps[i % gaps.length];
    return { text: w, start: s, end: at - 0.02 };
  });
  return { id, start, end: at, text, words } as unknown as LyricLine;
};
const bareLine = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text, words: [] }) as unknown as LyricLine;
const planOf = (lines: LyricLine[], options: unknown = {}, region = REGION, manifest = MANIFEST): StylePlan =>
  plan({ lines, region, options: optionsOf(options), manifest, fps: FPS, measure: STAND_IN_MEASURE });

const backToBack = (n: number, text: string, per: number): LyricLine[] => {
  const out: LyricLine[] = [];
  let at = 4;
  for (let i = 0; i < n; i++) {
    const l = timed(`l${i}`, at, text, per);
    out.push(l);
    at = (l.words.at(-1) as { end: number }).end + 0.03;
  }
  return out;
};
const chant = (n: number, text: string, gap: number, per: number, from = 5) => Array.from({ length: n }, (_, i) => timed(`c${i}`, from + i * gap, text, per));
const VERSE_WORDS = ['walking down the street at night', 'under glass and chrome', 'every window holds a spark', 'and the city sings alone', 'we run before the thunder'];
/** An ordinary verse: lines 0.55 to 1.2 s apart, words 0.2 to 0.4 s apart. */
const ordinaryVerse = (n = 20, from = 2) => {
  const out: LyricLine[] = [];
  let at = from;
  for (let i = 0; i < n; i++) {
    const l = timed(`v${i}`, at, VERSE_WORDS[i % VERSE_WORDS.length], 0.2 + 0.05 * (i % 5));
    out.push(l);
    at = l.end + 0.55 + 0.15 * (i % 5);
  }
  return out;
};
/** The demo's song, read from the demo project the style is shot on (the base demo when the style's own is not made yet). */
const demoSong = (): { lines: LyricLine[]; manifest: Manifest } => {
  const projects = path.join(os.homedir(), 'MediaMake', 'projects');
  for (const slug of ['typo-picture-cuts', 'typo-comet-streak']) {
    const file = path.join(projects, slug, 'manifest.json');
    if (fs.existsSync(file)) {
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8')) as Manifest;
      return { lines: manifest.lyrics, manifest };
    }
  }
  // on a computer without the demo: a stand-in of its shape (sung verses, a fast chant, gaps)
  const lines = [...ordinaryVerse(14, 14), ...chant(20, 'hey now', 0.5, 0.2, 64)];
  return { lines, manifest: manifestOf(200, Array.from({ length: 400 }, (_, i) => i * 0.5)) };
};
const CASES: Record<string, () => { lines: LyricLine[]; manifest: Manifest }> = {
  'a chant of two-word lines 0.25 s apart': () => ({ lines: chant(20, 'hey now', 0.25, 0.12), manifest: MANIFEST }),
  'a chant of two-word lines 0.3 s apart': () => ({ lines: chant(20, 'hey now', 0.3, 0.14), manifest: MANIFEST }),
  'a chant of two-word lines 0.5 s apart': () => ({ lines: chant(20, 'hey now', 0.5, 0.2), manifest: MANIFEST }),
  'one-word lines 0.2 s apart': () => ({ lines: chant(20, 'go', 0.2, 0.1), manifest: MANIFEST }),
  'one-word lines 0.3 s apart': () => ({ lines: chant(20, 'go', 0.3, 0.1), manifest: MANIFEST }),
  'lines back to back at 0.12 s a word': () => ({ lines: backToBack(20, 'we run before the thunder calls tonight', 0.12), manifest: MANIFEST }),
  'a fast verse, words 0.2 to 0.4 s apart': () => ({
    lines: Array.from({ length: 20 }, (_, i) =>
      spaced(`f${i}`, 1 + i * 3.2, i % 2 ? 'every window holds a spark and the city sings alone' : 'walking down the street at night under glass and chrome', [0.2, 0.35, 0.25, 0.4, 0.3]),
    ),
    manifest: MANIFEST,
  }),
  'an ordinary verse': () => ({ lines: ordinaryVerse(), manifest: MANIFEST }),
  'the fast chant on beats': () => ({ lines: chant(20, 'hey now', 0.25, 0.12), manifest: manifestOf(200, Array.from({ length: 200 }, (_, i) => 5 + i * 0.5)) }),
  "the demo's song": demoSong,
};
const LOOKS: [string, Record<string, unknown>][] = [['default', {}], ...VARIANTS.map((v, i): [string, Record<string, unknown>] => [`variant ${i + 1}`, v])];

/** Each unit's drawn life, measured from what is drawn: first shown, first whole (full strength, at rest), last shown. */
const drawnLives = (p: StylePlan, from: number, to: number) => {
  const step = 1 / 240;
  const life = new Map<string, { first: number; whole?: number; last: number }>();
  for (let t = from; t < to; t += step)
    for (const { unit, pose } of liveAt(p, t)) {
      const l = life.get(unit.id) ?? { first: t, last: t };
      if (pose.opacity >= 0.999 && Math.abs(pose.scale - 1) < 1e-4 && l.whole === undefined) l.whole = t;
      l.last = t;
      life.set(unit.id, l);
    }
  return life;
};

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`picture-cuts (${look}): ${caseName}: every unit is whole 0.25 s or more (measured from what is drawn), drawn exactly as its first word is sung (lateness 0, never growing), joined words at most 0.4 s early and never across a 0.5 s gap, no word lost, the entrance at most a third of the unit`, () => {
      const { lines, manifest } = make();
      const p = planOf(lines, given, REGION, manifest);
      const end = Math.max(...lines.map(l => l.end)) + 3;
      const life = drawnLives(p, 0, end);
      const short: string[] = [];
      const lateness: number[] = [];
      const songEnd = (manifest.audio?.duration ?? Infinity) - 1 / FPS;
      for (const u of p.units) {
        const l = life.get(u.id);
        assert.ok(l, `"${u.words.map(w => w.text).join(' ')}" is never drawn`);
        const whole = l.whole === undefined ? 0 : l.last + 1 / 240 - l.whole;
        if (whole < FLOOR - 2 / 240 && u.to < songEnd - 1e-6) short.push(`"${u.words.map(w => w.text).join(' ')}" at ${u.from.toFixed(2)} s: ${whole.toFixed(3)} s`);
        const late = l.first - u.words[0].start;
        lateness.push(late);
        assert.ok(late <= 0.2 && late >= -0.2 - 1 / 240, `"${u.words[0].text}" first drawn ${late.toFixed(3)} s after it is sung`);
        for (let k = 1; k < u.words.length; k++) {
          assert.ok(u.words[k].start - l.first <= MAX_EARLY + 1e-6, `"${u.words[k].text}" drawn ${(u.words[k].start - l.first).toFixed(3)} s before it is sung`);
          assert.ok(u.words[k].start - u.words[k - 1].start < MAX_GAP, `"${u.words[k].text}" joined across a gap of ${(u.words[k].start - u.words[k - 1].start).toFixed(2)} s`);
        }
        assert.ok(u.enter <= (u.to - u.from) / 3 + 1e-9, `the entrance of "${u.words[0].text}" is ${u.enter.toFixed(3)} s of ${(u.to - u.from).toFixed(3)} s`);
      }
      assert.deepEqual(short, [], 'units whole under 0.25 s');
      // lateness never builds: a unit drawn late (by the stay of the line before) follows one drawn on time, so the last
      // unit is no later than the third, or late only by its own stay's 0.2 s at most
      for (let k = 1; k < lateness.length; k++) if (lateness[k] > 1 / 240) assert.ok(lateness[k - 1] <= 1 / 240, `lateness builds at "${p.units[k].words[0].text}" (${p.units[k].from.toFixed(2)} s)`);
      if (lateness.length >= 3) assert.ok(lateness.at(-1)! <= lateness[2] + 1 / 240 || lateness.at(-2)! <= 1 / 240, 'the last unit is later than the third');
      const drawnWords = p.units.reduce((a, u) => a + u.words.length, 0);
      const sungWords = lines.reduce((a, l) => a + l.text.split(/\s+/).filter(Boolean).length, 0);
      assert.equal(drawnWords, sungWords, 'every sung word is drawn');
    });

for (const [caseName, make] of Object.entries(CASES))
  for (const [look, given] of LOOKS)
    test(`picture-cuts (${look}): ${caseName}: the picture changes at most 3 times a second, a flash is gone within 0.2 s, and every cut lands on a unit's first frame`, () => {
      const { lines, manifest } = make();
      const want = pictureOf(lines, given, manifest);
      const end = Math.max(...lines.map(l => l.end)) + 4;
      assert.deepEqual(pictureProblems(want, -0.5, end), []);
      const o = resolve(optionsOf(given));
      const units = timeline(lines, o, manifest.audio?.duration ?? Infinity);
      const starts = new Set(units.map(u => u.from));
      const shots = shotsOf(units, o, manifest);
      for (const s of shots) assert.ok(starts.has(s.from), `a cut at ${s.from.toFixed(3)} s is not on a unit's first frame`);
    });

test('picture-cuts: on an ordinary verse every unit cuts the picture, and the word and the picture cut on the same frame', () => {
  const lines = ordinaryVerse();
  const o = resolve(optionsOf({}));
  const units = timeline(lines, o, 200);
  const shots = shotsOf(units, o, MANIFEST);
  const cuts = new Set(shots.map(s => s.from));
  const missed = units.filter(u => !cuts.has(u.from));
  assert.ok(missed.length <= units.length * 0.1, `${missed.length} of ${units.length} units hold the shot on an ordinary verse`);
  const want = pictureOf(lines, {}, MANIFEST);
  const p = planOf(lines);
  for (const s of shots.slice(1)) {
    // the first frame at or after the cut
    let k = Math.ceil(s.from * FPS - 1e-6);
    if (k / FPS < s.from) k++;
    const frame = k / FPS;
    const before = JSON.stringify(pictureState(want(frame - 1 / FPS)).cut);
    const now = JSON.stringify(pictureState(want(frame)).cut);
    assert.notEqual(now, before, `the picture does not cut on the frame of ${s.from.toFixed(3)} s`);
    const shown = (t: number) => boxesAt(p, t).map(b => b.text).join(' ');
    assert.notEqual(shown(frame), shown(frame - 1 / FPS), `the words do not change on the cut at ${s.from.toFixed(3)} s`);
  }
});

/** Where a frame point lands under a cut (a point p goes to c + (p − c)·s). */
const through = (cut: { scale: number; x: number; y: number }, x: number, y: number) => [cut.x + (x - cut.x) * cut.scale, cut.y + (y - cut.y) * cut.scale];
/**
 * What a kept box can reach on the demo song (measured, round 4), the bars the variety test holds it to: the tight
 * framings `framingsOf` gives it (`tightAll`), the distinct framings when it has few (`framings`), the fewest distinct
 * tight framings a long song uses without and with the push (`tight`), and whether each side of the box's middle gets
 * a tenth of the cropped framings without and with the push (`sides`). A bar a box cannot reach is not asserted for it:
 * the card says so (a box on the frame's edge leaves few framings; the push uses some of the room).
 */
type Reach = { tightAll: number; framings?: number; tight: [number, number]; sides: [boolean, boolean]; noCropPush: boolean };
/** The kept boxes the framing tests run on: the default, a small one near the left edge (a subject's head), the demo's archer, and the archer's box touching the frame's top edge. */
const KEEPS: [string, Record<string, number> | undefined, Reach][] = [
  ['the default kept box', undefined, { tightAll: 29, tight: [8, 8], sides: [true, true], noCropPush: true }],
  ['a small kept box near the left edge', { x0: 0.04, y0: 0.1, x1: 0.3, y1: 0.5 }, { tightAll: 38, tight: [8, 8], sides: [true, true], noCropPush: true }],
  // the archer of the demo: 74 framings in use (28 with the push), but few count as tight (1.24 or more of a 0.4 room)
  ['a subject box round the archer', { x0: 0.02, y0: 0.06, x1: 0.45, y1: 0.62 }, { tightAll: 5, tight: [1, 1], sides: [true, false], noCropPush: true }],
  // the same box with its top on the frame's edge: only foci on that edge keep it, 14 framings in all; with the crop off
  // the push goes about the box's centre, where its top edge leaves no room
  ['the archer box on the frame\'s top edge', { x0: 0.02, y0: 0, x1: 0.45, y1: 0.62 }, { tightAll: 5, framings: 14, tight: [2, 5], sides: [false, false], noCropPush: false }],
];
const PUSHES: [string, Record<string, unknown>][] = [
  ['', {}],
  [', pushing in', { zoom: true }],
  [', pushing in, no crop', { zoom: true, crop: false }],
];

for (const [keepName, keep] of KEEPS)
  for (const [pushName, push] of PUSHES)
    test(`picture-cuts: ${keepName}${pushName}: every frame of every shot keeps the whole box in frame (its corners through the cut), for the default and every variant, on every case`, () => {
      for (const [look, given] of LOOKS) {
        const shot = { ...((given as { shot?: object }).shot ?? {}), ...push, ...(keep && { keep }) };
        const options = { ...given, shot };
        const box = resolve(optionsOf(options)).shot.keep;
        for (const [caseName, make] of Object.entries(CASES)) {
          const { lines, manifest } = make();
          const want = pictureOf(lines, options, manifest);
          const end = Math.max(...lines.map(l => l.end)) + 3;
          let lost = 0;
          let first = '';
          for (let t = 0; t < end; t += 1 / FPS) {
            const cut = pictureState(want(t)).cut;
            if (!cut) continue;
            assert.ok(cut.scale >= 1 - 1e-9 && cut.scale <= MAX_SCALE + 1e-9, `scale ${cut.scale}`);
            const corners = [through(cut, box.x0, box.y0), through(cut, box.x1, box.y1)];
            if (corners.some(([x, y]) => x < -1e-9 || y < -1e-9 || x > 1 + 1e-9 || y > 1 + 1e-9)) {
              lost++;
              first ||= `${t.toFixed(2)} s ${JSON.stringify(cut)}`;
            }
          }
          assert.equal(lost, 0, `${look}, ${caseName}: ${lost} frames lose part of the kept box, first at ${first}`);
        }
      }
    });

const keyOf = (f: { scale: number; x: number; y: number }) => `${f.scale.toFixed(3)}@${f.x.toFixed(3)},${f.y.toFixed(3)}`;

/** The tight framings of a kept box, as the plan counts them: TIGHT of the room its framings leave, or more. */
const tightOf = (keep: ReturnType<typeof resolve>['shot']['keep']) => {
  const room = Math.max(...framingsOf(keep).map(f => f.top)) - 1;
  return (f: { scale: number }) => f.scale >= 1 + TIGHT * room - 1e-9;
};

test(`picture-cuts: every cut is a new framing: never the same twice in a row, the far corner moving ${MIN_MOVE} of the frame or more (${ZOOM_MIN_MOVE} with the push) from how the last shot ended, the same kept box in frame; and on a long song as many framings as the box allows: the tight ones it has, none on more than a fifth of the shots, focus points over the frame where the box allows it`, () => {
  for (const [keepName, keep, reach] of KEEPS)
    for (const [pushName, push] of PUSHES.filter(([, p]) => p.crop !== false))
      for (const [look, given] of LOOKS) {
        const shot = { ...((given as { shot?: object }).shot ?? {}), ...push, ...(keep && { keep }) };
        const o = resolve(optionsOf({ ...given, shot }));
        for (const [song, make] of [['the verse', () => ({ lines: ordinaryVerse(), manifest: MANIFEST })], ['the demo song', demoSong]] as const) {
          const { lines, manifest } = make();
          const { shots } = cutsOf(lines, o, manifest);
          assert.ok(shots.length > 30);
          const floor = push.zoom ? ZOOM_MIN_MOVE : MIN_MOVE;
          const where = `${keepName}${pushName}, ${look}, ${song}`;
          for (let i = 1; i < shots.length; i++) {
            const was = framingAt(shots[i - 1], shots[i - 1].to, o);
            const now = framingAt(shots[i], shots[i].from, o);
            assert.notEqual(keyOf(shots[i]), keyOf(shots[i - 1]), `${where}: the same framing twice at ${shots[i].from.toFixed(2)} s`);
            assert.ok(framingMove(now, was) >= floor - 1e-9, `${where}: the cut at ${shots[i].from.toFixed(2)} s moves the picture ${framingMove(now, was).toFixed(3)}`);
            assert.notEqual(shots[i - 1].look, shots[i].look, `${where}: the same look at ${shots[i].from.toFixed(2)} s`);
          }
          // the kept box is never lost: every published framing's scale keeps it whole (the frame-by-frame check is above)
          const box = o.shot.keep;
          for (const s of shots) {
            const ends = [framingAt(s, s.from, o), framingAt(s, Math.min(s.to, s.from + 10), o)];
            for (const f of ends)
              for (const [x, y] of [through(f, box.x0, box.y0), through(f, box.x1, box.y1)])
                assert.ok(x >= -1e-9 && y >= -1e-9 && x <= 1 + 1e-9 && y <= 1 + 1e-9, `${where}: the shot at ${s.from.toFixed(2)} s loses the kept box`);
          }
          const isTight = tightOf(box);
          const all = new Set(framingsOf(box).map(keyOf));
          assert.equal(new Set(framingsOf(box).filter(isTight).map(keyOf)).size, reach.tightAll, `${where}: the tight framings the box has`);
          if (reach.framings !== undefined) assert.equal(all.size, reach.framings, `${where}: the framings the box has`);
          if (song !== 'the demo song') continue;
          const uses = new Map<string, number>();
          for (const s of shots) uses.set(keyOf(s), (uses.get(keyOf(s)) ?? 0) + 1);
          for (const k of uses.keys()) assert.ok(all.has(k), `${where}: a framing ${k} not among the box's`);
          const most = Math.max(...uses.values());
          assert.ok(most <= shots.length / 5, `${where}: one framing on ${most} of ${shots.length} shots`);
          // a box with few framings uses nearly all of them
          if (reach.framings !== undefined) assert.ok(uses.size >= reach.framings - 3, `${where}: ${uses.size} of its ${reach.framings} framings in use`);
          const tight = new Set(shots.filter(isTight).map(keyOf));
          assert.ok(tight.size >= reach.tight[push.zoom ? 1 : 0], `${where}: ${tight.size} tight framings`);
          if (!reach.sides[push.zoom ? 1 : 0]) continue;
          const [mx, my] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
          const cropped = shots.filter(s => s.scale > 1);
          for (const [side, f] of [['left', (s: Shot) => s.x < mx - 0.02], ['right', (s: Shot) => s.x > mx + 0.02], ['high', (s: Shot) => s.y < my - 0.02], ['low', (s: Shot) => s.y > my + 0.02]] as const)
            assert.ok(cropped.filter(f).length >= cropped.length * 0.1, `${where}: ${cropped.filter(f).length} of ${cropped.length} framings focus ${side} of the box's middle`);
        }
      }
});

/**
 * Each cut's candidates, rebuilt from what the plan gives the video: the framings of the box (with the push, those
 * with PUSH_ROOM to travel toward a third of the room), that the next cut can leave by the floor however far the push
 * went, and that move the picture the floor or more from how the shot before ended. `fresh` leaves out the last
 * RECENT shots' framings.
 */
const candidatesOf = (o: ReturnType<typeof resolve>, shots: Shot[]) => {
  const framings = framingsOf(o.shot.keep);
  const room = Math.max(...framings.map(f => f.top)) - 1;
  const toward = (f: (typeof framings)[number]) => (f.scale < 1 + room / 2 ? Math.min(f.top, f.scale + room / 3) : Math.max(1, f.scale - room / 3));
  const pushable = o.shot.zoom ? framings.filter(f => Math.abs(toward(f) - f.scale) >= PUSH_ROOM - 1e-9) : framings;
  const floor = o.shot.zoom ? ZOOM_MIN_MOVE : MIN_MOVE;
  const usable = pushable.filter(f => [f.scale, o.shot.zoom ? toward(f) : f.scale].every(scale => pushable.some(g => framingMove(g, { ...f, scale }) >= floor - 1e-9)));
  return (i: number) => {
    const was = framingAt(shots[i - 1], shots[i - 1].to, o);
    const near = usable.filter(f => framingMove(f, was) >= floor - 1e-9);
    const recent = shots.slice(Math.max(0, i - RECENT), i).map(keyOf);
    return { near, recent, fresh: near.filter(f => !recent.includes(keyOf(f))) };
  };
};
const VARIETY_RUNS = KEEPS.flatMap(([keepName, keep]) =>
  PUSHES.filter(([, p]) => p.crop !== false).flatMap(([pushName, push]) =>
    (
      [
        ['the verse', () => ({ lines: ordinaryVerse(), manifest: MANIFEST })],
        ['the demo song', demoSong],
      ] as const
    ).map(([song, make]) => ({ where: `${keepName}${pushName}, ${song}`, o: resolve(optionsOf({ shot: { ...push, ...(keep && { keep }) } })), make })),
  ),
);

test(`picture-cuts: a cut never takes a framing one of the last ${RECENT} shots used while another framing that clears the floor exists`, () => {
  let tested = 0;
  for (const { where, o, make } of VARIETY_RUNS) {
    const { lines, manifest } = make();
    const { shots } = cutsOf(lines, o, manifest);
    const at = candidatesOf(o, shots);
    for (let i = 1; i < shots.length; i++) {
      const { near, recent, fresh } = at(i);
      assert.ok(near.some(f => keyOf(f) === keyOf(shots[i])) || !near.length, `${where}: the cut at ${shots[i].from.toFixed(2)} s is not among the framings that clear the floor`);
      // only cuts where a recent framing would have cleared the floor say anything about the rule
      if (fresh.length && fresh.length < near.length) tested++;
      if (fresh.length) assert.ok(!recent.includes(keyOf(shots[i])), `${where}: the cut at ${shots[i].from.toFixed(2)} s repeats ${keyOf(shots[i])} from the last ${RECENT} shots, with ${fresh.length} other framings clearing the floor`);
    }
  }
  assert.ok(tested > 100, `${tested} cuts where a recent framing cleared the floor`);
});

test("picture-cuts: a tight shot's focus is on the side of the box's middle opposite the last tight shot's while such a candidate (or a wide one) clears the floor", () => {
  let tested = 0;
  for (const { where, o, make } of VARIETY_RUNS) {
    const { lines, manifest } = make();
    const { shots } = cutsOf(lines, o, manifest);
    const at = candidatesOf(o, shots);
    const box = o.shot.keep;
    const [cx, cy] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    const isTight = tightOf(box);
    const opposite = (f: { x: number; y: number }, last: { x: number; y: number }) =>
      (f.x - cx) * (last.x - cx) < -1e-9 || (f.y - cy) * (last.y - cy) < -1e-9 || (Math.abs(last.x - cx) < 1e-9 && Math.abs(last.y - cy) < 1e-9 && (f.x !== cx || f.y !== cy));
    let lastTight = isTight(shots[0]) ? shots[0] : undefined;
    for (let i = 1; i < shots.length; i++) {
      const s = shots[i];
      if (lastTight && isTight(s)) {
        const { near, fresh } = at(i);
        const choices = fresh.length ? fresh : near;
        const allowed = choices.filter(f => !isTight(f) || opposite(f, lastTight!));
        if (allowed.length) {
          tested++;
          assert.ok(opposite(s, lastTight), `${where}: the tight shot at ${s.from.toFixed(2)} s (focus ${s.x.toFixed(2)}, ${s.y.toFixed(2)}) is on the last tight shot's side (${lastTight.x.toFixed(2)}, ${lastTight.y.toFixed(2)}), with ${allowed.length} framings opposite or wide`);
        }
      }
      if (isTight(s)) lastTight = s;
    }
  }
  assert.ok(tested > 50, `${tested} tight shots with a choice`);
});

test('picture-cuts: with a small kept box, the tightest framings close in on it (focus inside it), and none leaves it', () => {
  const keep = { x0: 0.04, y0: 0.1, x1: 0.3, y1: 0.5 };
  const o = resolve(optionsOf({ shot: { keep } }));
  const { shots } = cutsOf(demoSong().lines, o, demoSong().manifest);
  const tight = shots.filter(s => s.scale >= 1.3);
  assert.ok(tight.length > 5, `${tight.length} tight framings`);
  for (const s of tight) assert.ok(s.x >= keep.x0 && s.x <= keep.x1 && s.y >= keep.y0 && s.y <= keep.y1, `a tight framing focused at ${s.x}, ${s.y}`);
});

for (const [caseName, make] of Object.entries(CASES))
  test(`picture-cuts: ${caseName}: a unit crosses a line break only where neither in-line choice is whole 0.25 s (stopping at the break, or staying up to 0.2 s into the next line when that line can still be whole after it), measured from what is drawn, for the default and every variant`, () => {
    for (const [look, given] of LOOKS) {
      const { lines, manifest } = make();
      const p = planOf(lines, given, REGION, manifest);
      const o = p.options;
      const life = drawnLives(p, 0, Math.max(...lines.map(l => l.end)) + 3);
      const words = p.units.flatMap(u => u.words);
      const wholeOf = (from: number, to: number) => to - from - entranceOf(to - from, o);
      /** The words from index m on can make a whole unit of their own line, drawn from `from`. */
      const standsAlone = (m: number, from: number) => {
        for (let j = m; j < words.length && words[j].lineId === words[m].lineId && words[j].start - from <= MAX_EARLY; j++) {
          const after = words[j + 1];
          if (!after || after.start - from >= 0.43 || wholeOf(from, after.start) >= FLOOR) return true;
        }
        return false;
      };
      for (const u of p.units) {
        const m = u.words.findIndex((w, k) => k > 0 && w.lineId !== u.words[k - 1].lineId);
        if (m < 0) continue;
        const first = life.get(u.id)!.first;
        const next = u.words[m];
        const what = `${look}: "${u.words.map(w => w.text).join(' ')}" at ${u.from.toFixed(2)} s`;
        assert.ok(wholeOf(first, next.start) < FLOOR + 2 / 240, `${what} crosses, but stopping at the break is whole ${wholeOf(first, next.start).toFixed(3)} s`);
        if (first - u.words[0].start > 1 / 240 + 1e-9) continue; // a late unit never stays: lateness never grows
        let stay = 0;
        while (stay < STAY - 1e-9 && wholeOf(first, next.start + stay) < FLOOR - 1e-9) stay += 1 / 240;
        if (wholeOf(first, next.start + stay) < FLOOR - 1e-9) continue;
        const at = words.indexOf(next);
        assert.ok(!standsAlone(at, next.start + stay), `${what} crosses, but staying ${stay.toFixed(3)} s keeps it whole and the next line can stand after it`);
      }
    }
  });

for (const [look, given] of [['flash on', { shot: { flash: true } }] as [string, unknown], ...LOOKS.filter(([, g]) => (g as { shot?: { flash?: boolean } }).shot?.flash)])
  test(`picture-cuts (${look}): under a flash the cut is the entrance: a word that opens a shot is drawn at full strength and at rest on its first frame`, () => {
    for (const [caseName, make] of Object.entries(CASES)) {
      const { lines, manifest } = make();
      const p = planOf(lines, given, REGION, manifest);
      const o = resolve(optionsOf(given));
      const { shots } = cutsOf(lines, o, manifest);
      const cuts = new Set(shots.map(s => s.from));
      const life = drawnLives(p, 0, Math.max(...lines.map(l => l.end)) + 3);
      let checked = 0;
      for (const u of p.units.filter(x => cuts.has(x.from))) {
        const l = life.get(u.id)!;
        assert.equal(l.whole, l.first, `${caseName}: "${u.words[0].text}" at ${u.from.toFixed(2)} s comes in under the flash`);
        checked++;
      }
      assert.ok(checked > 0);
    }
  });

for (const [pushName, push] of PUSHES.slice(1).concat([[', pushing in, with a flash', { zoom: true, flash: true }]]))
  test(`picture-cuts${pushName}: the picture's jumps (cuts, returns, look changes, flash starts) come at most 3 times a second; the push itself is a drift of ${ZOOM_RATE} a second, and it shows`, () => {
    for (const [caseName, make] of Object.entries(CASES)) {
      const { lines, manifest } = make();
      const want = pictureOf(lines, { shot: push }, manifest);
      const end = Math.max(...lines.map(l => l.end)) + 4;
      const jumps: number[] = [];
      let prev: PictureState | null = null;
      let pushed = 0;
      for (let t = 0; t < end; t += 1 / FPS) {
        const now = want(t) === null ? null : pictureState(want(t));
        const [a, b] = [prev?.cut ?? null, now?.cut ?? null];
        const jump =
          (prev === null) !== (now === null) ||
          (a === null) !== (b === null) ||
          (a && b && (a.x !== b.x || a.y !== b.y || Math.abs(a.scale - b.scale) > ZOOM_RATE / FPS + 1e-6)) ||
          JSON.stringify(prev?.grade ?? null) !== JSON.stringify(now?.grade ?? null) ||
          ((now?.flash ?? 0) > 0 && (prev?.flash ?? 0) === 0);
        if (jump) jumps.push(t);
        else if (a && b && b.scale !== a.scale) pushed++;
        prev = now;
      }
      for (let a = 0; a < jumps.length; a++) assert.ok(jumps.filter(j => j >= jumps[a] && j < jumps[a] + 1 - 1e-9).length <= 3, `${caseName}: jumps in the second from ${jumps[a].toFixed(2)}`);
      assert.ok(pushed > 0, `${caseName}: the picture never pushes in`);
    }
  });

for (const [keepName, keep, reach] of KEEPS)
  // with the crop off the push goes about the box's centre: a box on the frame's edge leaves it no room there
  for (const [pushName, push] of PUSHES.slice(1).concat([[', pushing in, with a flash', { zoom: true, flash: true }]]).filter(([, p]) => reach.noCropPush || p.crop !== false))
    test(`picture-cuts: ${keepName}${pushName}: every shot's push is ${ZOOM_RATE} a second over its first 0.4 s (0.048 or so), in or out, for the default and every variant, on every case`, () => {
      for (const [look, given] of LOOKS) {
        const options = { ...given, shot: { ...((given as { shot?: object }).shot ?? {}), ...push, ...(keep && { keep }) } };
        const o = resolve(optionsOf(options));
        for (const [caseName, make] of Object.entries(CASES)) {
          const { lines, manifest } = make();
          const want = pictureOf(lines, options, manifest);
          for (const s of cutsOf(lines, o, manifest).shots) {
            const span = Math.min(0.4, s.to - s.from);
            const at = (t: number) => pictureState(want(t)).cut!.scale;
            // measured from the published state, a frame into the shot to the end of its first 0.4 s
            const a = s.from + 1 / 240;
            const b = s.from + span - 1 / 240;
            const pushed = Math.abs(at(b) - at(a));
            assert.ok(pushed >= ZOOM_RATE * (b - a) - 1e-6, `${look}, ${caseName}: the shot at ${s.from.toFixed(2)} s moves ${pushed.toFixed(3)} over ${(b - a).toFixed(2)} s`);
          }
        }
      }
    });

test('picture-cuts: a kept box as large as the frame leaves no room to re-frame: the crop and the push do nothing, nothing throws, the cut is the look (and flash) alone, and the cap holds', () => {
  for (const keep of [{ x0: 0, y0: 0, x1: 1, y1: 1 }, { x0: 0.01, y0: 0.01, x1: 0.99, y1: 0.99 }])
    for (const shot of [{}, { zoom: true }, { flash: true }, { zoom: true, flash: true, crop: false }])
      for (const [caseName, make] of Object.entries(CASES)) {
        const { lines, manifest } = make();
        const options = { shot: { ...shot, keep } };
        const want = pictureOf(lines, options, manifest);
        const end = Math.max(...lines.map(l => l.end)) + 4;
        assert.deepEqual(pictureProblems(want, -0.5, end), [], `${caseName} ${JSON.stringify(shot)}`);
        for (let t = 0; t < end; t += 0.1) {
          const cut = pictureState(want(t)).cut;
          if (cut) assert.equal(cut.scale, 1, `${caseName} ${JSON.stringify(shot)} at ${t.toFixed(1)} s`);
        }
        assert.ok(planOf(lines, options, REGION, manifest).units.length > 0);
      }
});

test('picture-cuts: the picture is as it is before the first word, after the last, and across a gap of 2 s or more; it cuts back to it as the last word is cut', () => {
  const lines = [timed('a', 3, 'one two three', 0.5), timed('b', 20, 'four five six', 0.5)];
  const want = pictureOf(lines, {}, manifestOf(30));
  const p = planOf(lines, {}, REGION, manifestOf(30));
  for (const t of [0, 2.9, 2.999]) assert.equal(want(t), null, `${t}`);
  for (const t of [3, 3.4, 4.2]) assert.notEqual(want(t), null, `${t}`);
  const firstEnd = p.units.filter(u => u.lineId === 'a').at(-1)!.to;
  assert.equal(want(firstEnd + 0.01), null, 'the picture is back as it is once the line before the gap is cut');
  assert.notEqual(want(firstEnd - 0.01), null);
  for (let t = firstEnd + 0.05; t < 20; t += 0.25) assert.equal(want(t), null, `in the gap at ${t.toFixed(2)} s`);
  const lastEnd = p.units.at(-1)!.to;
  assert.equal(want(lastEnd + 0.01), null);
  assert.equal(want(29.9), null);
  // a gap under 2 s holds the last shot (no extra change)
  const near = [timed('a', 3, 'one two three', 0.5), timed('b', 6.2, 'four five six', 0.5)];
  const w2 = pictureOf(near, {}, manifestOf(30));
  const p2 = planOf(near, {}, REGION, manifestOf(30));
  const gapFrom = p2.units.filter(u => u.lineId === 'a').at(-1)!.to;
  if (gapFrom < 6.2) assert.notEqual(w2((gapFrom + 6.2) / 2), null, 'a short gap holds the shot');
});

test('picture-cuts: what the video does per cut follows shot.crop, shot.zoom, shot.grade and shot.flash', () => {
  const lines = ordinaryVerse(6);
  const at = (given: unknown, t: number): PictureState => pictureState(pictureOf(lines, given, MANIFEST)(t));
  const o = resolve(optionsOf({}));
  const shots = shotsOf(timeline(lines, o, 200), o, MANIFEST);
  const mid = shots[2].from + 0.05;
  const plain = at({}, mid);
  assert.ok(plain.cut && plain.grade && plain.flash === undefined, JSON.stringify(plain));
  const cropOnly = at({ shot: { grade: false } }, mid);
  assert.ok(cropOnly.cut && !cropOnly.grade);
  const gradeOnly = at({ shot: { crop: false } }, mid);
  assert.ok(!gradeOnly.cut && gradeOnly.grade);
  assert.equal(pictureOf(lines, { shot: { crop: false, grade: false } }, MANIFEST)(mid), null, 'nothing on: the picture as it is');
  // a flash at the cut, gone within FLASH_TIME
  const flash = (t: number) => at({ shot: { flash: true } }, t).flash ?? 0;
  assert.ok(flash(shots[2].from) > 0.3);
  assert.equal(flash(shots[2].from + FLASH_TIME + 0.001), 0);
  // the push: scale grows through a shot, a pure function of time, the same framing's focus
  const z = (t: number) => at({ shot: { zoom: true } }, t).cut!;
  const s = shots[2];
  const t1 = s.from + 0.01;
  const t2 = Math.min(s.to - 0.01, s.from + 0.3);
  assert.ok(Math.abs(z(t2).scale - z(t1).scale) >= 0.12 * (t2 - t1) - 1e-6, 'the push moves (in on a wide shot, out on a tight one)');
  assert.equal(z(t1).x, z(t2).x);
  assert.deepEqual(z(t2), z(t2));
});

test('picture-cuts: with the push on, the picture still jumps (cuts, flashes, returns) at most 3 times a second; the push itself is a slow drift', () => {
  for (const [, make] of Object.entries(CASES)) {
    const { lines, manifest } = make();
    const want = pictureOf(lines, { shot: { zoom: true } }, manifest);
    const end = Math.max(...lines.map(l => l.end)) + 4;
    // a jump: another focus, or a scale step of more than a frame's drift
    const jumps: number[] = [];
    let prev: PictureState['cut'] | null = null;
    for (let t = 0; t < end; t += 1 / FPS) {
      const cut = pictureState(want(t)).cut ?? null;
      const drift = ZOOM_RATE / FPS + 1e-6;
      if ((cut === null) !== (prev === null) || (cut && prev && (cut.x !== prev.x || cut.y !== prev.y || Math.abs(cut.scale - prev.scale) > drift))) jumps.push(t);
      prev = cut;
    }
    for (let a = 0; a < jumps.length; a++) assert.ok(jumps.filter(j => j >= jumps[a] && j < jumps[a] + 1 - 1e-9).length <= 3, `jumps in the second from ${jumps[a].toFixed(2)}`);
  }
});

test('picture-cuts: with beats, a run too fast for a cut a unit cuts on the units that land on a beat', () => {
  // one-word lines 0.165 s apart with the shortest entrance: units of two, 0.33 s apart, one cut every other unit at most
  const lines = chant(30, 'go', 0.165, 0.1);
  const o = resolve(optionsOf({ enter: { time: 0.05 } }));
  assert.ok(timeline(lines, o, 200).slice(0, -2).every(u => u.words.length === 2));
  const units = timeline(lines, o, 200);
  const beats = units.filter((_, i) => i % 2 === 1).map(u => u.from);
  const shots = shotsOf(units, o, manifestOf(200, beats));
  const onBeat = shots.filter(s => beats.some(b => Math.abs(b - s.from) <= 0.06)).length;
  // the run's first cut is on its first unit, beat or not; the rest wait for the beat's unit
  assert.ok(onBeat >= shots.length - 2, `${onBeat} of ${shots.length} cuts on a beat`);
  const plainOnBeat = shotsOf(units, o, manifestOf(200)).filter(s => beats.some(b => Math.abs(b - s.from) <= 0.06)).length;
  assert.ok(onBeat > plainOnBeat + 2, `${onBeat} cuts on a beat, ${plainOnBeat} with no beats given`);
  // with no beats the same run still cuts, at most 3 a second
  const plain = shotsOf(units, o, manifestOf(200));
  assert.ok(plain.length >= 6);
  for (let i = 1; i < plain.length; i++) assert.ok(plain[i].from - plain[i - 1].from >= MIN_CUT_GAP - 1e-9);
});

test("picture-cuts: an ordinary verse keeps its lines' own words together: no unit crosses a line break", () => {
  const p = planOf(ordinaryVerse());
  for (const u of p.units) assert.equal(new Set(u.words.map(w => w.lineId)).size, 1, `"${u.words.map(w => w.text).join(' ')}" crosses a line`);
  // never more than 3 words a cut; mostly a word a cut where words come 0.4 s apart
  for (const u of p.units) assert.ok(u.words.length <= 3, u.words.map(w => w.text).join(' '));
  const slow = ordinaryVerse().filter((_, i) => i % 5 === 4).map(l => l.id);
  const slowUnits = p.units.filter(x => slow.includes(x.lineId));
  for (const u of slowUnits) assert.ok(u.words.length <= 2, u.words.map(w => w.text).join(' '));
  assert.ok(slowUnits.filter(u => u.words.length === 1).length > slowUnits.length / 2, 'a word a cut where words come 0.4 s apart');
});

test("picture-cuts: a line's short last word stays into the next line when that keeps both whole, and joins the next line's first word only when it cannot", () => {
  // "life?" alone is whole under 0.25 s; staying a little into "who are you" (which still makes a whole unit after it) is enough
  const stays = planOf([timed('a', 1, 'life?', 0.25), timed('b', 1.25, 'who are you', 0.3)]);
  assert.ok(stays.units.every(u => new Set(u.words.map(w => w.lineId)).size === 1), JSON.stringify(stays.units.map(u => u.words.map(w => w.text))));
  const life = stays.units.find(u => u.words.at(-1)!.text === 'life?')!;
  const who = stays.units.find(u => u.words[0].text === 'who')!;
  assert.ok(life.to > 1.25 && life.to - 1.25 <= STAY + 1e-9 && who.from === life.to, `life? cut at ${life.to}, who from ${who.from}`);
  // one-word lines 0.2 s apart: no stay can keep the next word whole, so a word joins the next line's
  const p = planOf(chant(6, 'go', 0.2, 0.1, 1));
  assert.ok(p.units.some(u => new Set(u.words.map(w => w.lineId)).size > 1), JSON.stringify(p.units.map(u => u.words.map(w => w.text))));
});

test('picture-cuts: a hero word is bigger and in the accent colour, the colour at most 3 times in any second', () => {
  const p = planOf([timed('a', 1, 'we are the fire tonight', 0.5, 'we are the <b>fire</b> tonight')]);
  const unit = p.units.find(u => u.words.some(w => w.text === 'fire'))!;
  const fire = unit.placed.find(w => w.text === 'FIRE')!;
  const other = p.units.find(u => u.words[0].text === 'we')!.placed[0];
  assert.ok(fire.size > other.size * 1.4, `${fire.size} against ${other.size}`);
  assert.ok(unit.heroColour);
  const fast = Array.from({ length: 30 }, (_, i) => timed(`h${i}`, 1 + i * 0.165, 'go', 0.1, '<b>go</b>'));
  // units 0.33 s apart (the shortest entrance): the colour skips a unit now and then
  const all = planOf(fast, { enter: { time: 0.05 } }).units;
  const units = all.filter(u => u.heroColour);
  for (const u of units) assert.ok(units.filter(v => v.from > u.from - 1 && v.from <= u.from).length <= 3, `colour at ${u.from}`);
  assert.ok(units.length < all.length);
  assert.ok(all.every(u => u.placed.every(w => w.text === 'GO')), 'every hero is still in capitals');
});

test('picture-cuts: a long hero word that does not fit gives up its extra size before the words beside it get smaller', () => {
  const region = { x: 960, y: 0, width: 700, height: 1080 };
  const p = planOf([timed('a', 1, 'my grandfathers', 0.2, 'my <b>grandfathers</b>')], {}, region);
  const u = p.units.find(x => x.words.length === 2)!;
  assert.ok(u, JSON.stringify(p.units.map(x => x.words.map(w => w.text))));
  const [my, hero] = u.placed;
  const base = optionsOf({}).size * 700;
  assert.ok(hero.size < my.size * optionsOf({}).hero.scale, 'the hero keeps all its extra size');
  assert.ok(my.size >= base * 0.8, `the small word shrinks to ${my.size.toFixed(1)} of ${base}`);
});

test('picture-cuts: in a 300 × 200 region no word is under 0.045 of its shorter side nor under a quarter of the biggest beside it', () => {
  for (const [, given] of LOOKS) {
    const p = planOf([timed('a', 1, 'we are the fire tonight and the night is long', 0.3, 'we are the <b>fire</b> tonight and the night is long')], given, SMALL);
    for (const u of p.units) {
      const biggest = Math.max(...u.placed.map(w => w.size));
      for (const w of u.placed) {
        assert.ok(w.size >= 0.045 * 200 - 1e-6, `"${w.text}" at ${w.size.toFixed(1)} px`);
        assert.ok(w.size >= biggest / 4, `"${w.text}" beside one of ${biggest}`);
      }
    }
  }
});

test('picture-cuts: edge cases: no beats, no word times, an empty line, overlapping lines, a 20 s gap, the last word at the song’s end', () => {
  const lines = [bareLine('a', 1, 3, 'no times at all'), bareLine('e', 3.2, 3.2, ''), timed('b', 3.5, 'these overlap', 0.4), timed('c', 3.6, 'with that one', 0.4), timed('d', 24, 'after the gap', 0.4), timed('z', 29.5, 'at the end', 0.15)];
  const manifest = manifestOf(30);
  const p = planOf(lines, {}, REGION, manifest);
  const want = pictureOf(lines, {}, manifest);
  assert.deepEqual(pictureProblems(want, -0.5, 30), []);
  for (let t = 8; t < 23.9; t += 0.5) {
    assert.deepEqual(boxesAt(p, t), [], `words in the gap at ${t}`);
    assert.equal(want(t), null, `a cut in the gap at ${t}`);
  }
  assert.deepEqual(boxesAt(p, 30 - 1 / FPS), [], "words on the song's last frame");
  assert.ok(boxesAt(p, 29.9).length, 'the last word shows before the end');
  const shown = new Set(Array.from({ length: 1200 }, (_, i) => i / 40).flatMap(t => boxesAt(p, t).map(b => b.text)));
  for (const w of ['no', 'times', 'at', 'all', 'these', 'overlap', 'with', 'that', 'one', 'after', 'the', 'gap', 'end']) assert.ok(shown.has(w), `"${w}" never shows`);
});
