// The tests every style on the typokinetics shelf passes. A style's own test file (scripts/typokinetics/<id>.test.ts)
// calls conform('<id>', { plan, boxesAt, optionsOf, DEFAULTS }) once; this registers the tests with node:test.
//
// They read what a style DRAWS through its boxesAt (see `ConformStyle`). Pure node: no browser, no fonts. Text is
// measured by STAND_IN_MEASURE, a stand-in that gives the same width for the same text on every machine, so the
// tests say whether the plan keeps its words where it should, not how a real font looks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { parseCard, type Traits } from '../../src/typokinetics/card.ts';
import { isPictureWant, pictureState } from '../../src/typokinetics/score.ts';
import { inWindows, partWindows, splitByScore, type PartWindow } from '../../src/typokinetics/sections.ts';
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../../src/typokinetics/types.ts';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A stand-in for the page's measure: every character is 0.55 × the size wide. Deterministic; not a real font. */
export const STAND_IN_MEASURE: Measure = (text, size) => [...text].length * size * 0.55;

function bareText(s: string): string {
  return String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

/**
 * The pure half of a style (its plan.ts and options.ts):
 * - `plan(input)`: everything about what is where and when, worked out once from the lines. `input.options` are
 *   already merged (`optionsOf`); `input.measure` gives a text's width at a size; `input.fps` is the video's.
 * - `boxesAt(plan, t)`: what the style draws at song time t, in frame pixels. One box a piece of text that shows
 *   (a row, a word, a letter: the style chooses): the upright box around that text as it is laid out at that moment,
 *   its move, turn and scale applied, before any blur or glow around it. A piece of text that does not show (not arrived yet,
 *   gone, fully faded) has no box: [] when nothing shows.
 * - `optionsOf(options)`: the defaults with a score's options over them, one level deep (mergeOptions). It merges
 *   only: it keeps a value of the wrong kind, an unknown choice or one out of the card's range as given. `plan` is
 *   where such a value is handled: it falls back to the default's behaviour and never throws.
 * - `DEFAULTS`: the style's default options; every option its card names is a dotted path into them.
 */
export type ConformStyle<O, P> = {
  plan: (input: PlanInput<O>) => P;
  boxesAt: (plan: P, t: number) => TextBox[];
  optionsOf: (options: unknown) => O;
  DEFAULTS: O;
  /**
   * The style's `picture`, when it has one: called as the video calls it, with a score's options as given. Every answer
   * must be a picture want, and the picture may change at most 3 times a second (`pictureProblems`).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  picture?: (lines: LyricLine[], options: any, manifest: Manifest) => (t: number) => PictureWant;
};

/** How often a style may change the picture (tone, a flash starting, a cut), and how soon a flash is gone. */
export const PICTURE_CAP = { changesPerSecond: 3, flashSeconds: 0.2 };

/**
 * What is wrong with a style's picture over song times `from` to `to`, sampled at `fps`: an answer that is not a picture
 * want, more than 3 changes in any one second (a change of tone, a flash starting from none, another cut; changes at the
 * same moment count once), a flash still lit 0.2 s after it started. [] when nothing is.
 */
export const pictureProblems = (want: (t: number) => unknown, from: number, to: number, fps = FPS): string[] => {
  const problems: string[] = [];
  const changes: number[] = [];
  let prev: { tone: string | null; flash: number; cut: string } | undefined;
  let lit = 0;
  for (let i = 0; from + i / fps <= to; i++) {
    const t = from + i / fps;
    const w = want(t);
    if (!isPictureWant(w)) {
      problems.push(`at ${t.toFixed(2)} s the picture want is ${JSON.stringify(w)}: not a tone or a picture state`);
      continue;
    }
    const s = pictureState(w);
    const now = { tone: s.tone ?? null, flash: s.flash ?? 0, cut: JSON.stringify(s.cut ?? null) };
    if (prev && (now.tone !== prev.tone || (now.flash > 0 && prev.flash === 0) || now.cut !== prev.cut)) changes.push(t);
    lit = now.flash > 0 ? lit + 1 : 0;
    if (lit > Math.round(PICTURE_CAP.flashSeconds * fps)) problems.push(`at ${t.toFixed(2)} s a flash has been lit for over ${PICTURE_CAP.flashSeconds} s`);
    prev = now;
  }
  for (let a = 0, b = 0; a < changes.length; a++) {
    while (b < changes.length && changes[b] < changes[a] + 1 - 1e-9) b++;
    if (b - a > PICTURE_CAP.changesPerSecond) {
      problems.push(`${b - a} picture changes in the second from ${changes[a].toFixed(2)} s (at most ${PICTURE_CAP.changesPerSecond})`);
      break;
    }
  }
  return problems;
};

/**
 * - `bleeds: true`, the way out of the region tests, for a style whose look crops its type at the region's edge on purpose
 *   (giant cropped letters). It skips only the checks that every box is inside the region; RegionClip still cuts
 *   what it draws at the region's edge.
 * - `variants`: the score options that reach each of the style's looks other than the default (one a member clip
 *   it covers, as the builder's member → setting table says). The Review Focus tests run again on each, named with
 *   its number and its options.
 * - `allows`: the style's named exceptions to the timing checks, each with its reason (`Allows`).
 */
export type ConformOptions = { bleeds?: boolean; variants?: Record<string, unknown>[]; allows?: Allows };

/**
 * The named exceptions to the timing checks: each is written in the style's test file with its reason (`why`), so an
 * exception is seen where the style is tested. A check with an exception still runs, with the room the exception
 * gives; `skip: true` leaves the check out for that style.
 * - `late`: a word may be boxed whole up to `by` seconds past the lateness cap (a style that boxes a word's letters or
 *   pieces one by one, so the check reads a word as arrived only with its last piece).
 */
export type Allows = { late?: { why: string; by?: number; skip?: boolean } };

const FPS = 30;
const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
const REGIONS: Record<string, Region> = {
  'the full frame': FRAME,
  'the right half': { x: 960, y: 0, width: 960, height: 1080 },
  '300 × 200': { x: 810, y: 440, width: 300, height: 200 },
};

/** How late a word may first be drawn after it is sung, on any song: the lateness cap. A check adds one frame to it. */
export const LATE_CAP = 0.2;

// words of the made-up songs: each once, none inside another, so a box's text names its word
const SUNG = (
  'amber birch cedar delta ember fjord grove haven inlet jade kelp lumen marsh north opal pine quartz reef stone tidal umber vale willow xenon yarrow zephyr ' +
  'anchor bramble cinder dune eagle flint glade harbor island juniper kestrel lagoon meadow nettle orchard prairie quill ridge summit thicket upland valley wharf yonder zenith ' +
  'alder brook copse dell estuary gorge heath knoll loch moor nook oasis pond quarry rill shoal tarn bluff crag drift eddy fell gully holm isle jetty'
).split(' ');

/**
 * A made-up stretch of song: `count` lines `gap` seconds apart (start to start), each of `words` words `step` apart
 * and `sung` long, from `from` seconds; the lines' sections follow `pattern` (a letter a line, repeated), and the words
 * are taken from `at` on in the list of made-up words.
 */
const stretch = (name: string, from: number, count: number, gap: number, words: number, step: number, sung: number, at: number, pattern = 'a'): LyricLine[] =>
  Array.from({ length: count }, (_, i) => {
    const start = +(from + i * gap).toFixed(3);
    const ws = Array.from({ length: words }, (_, k) => ({ text: SUNG[(at + i * words + k) % SUNG.length], start: +(start + k * step).toFixed(3), end: +(start + k * step + sung).toFixed(3) }));
    return { id: `${name}-${i}`, text: ws.map(w => w.text).join(' '), start, end: ws.at(-1)!.end, words: ws, metadata: { section: pattern[i % pattern.length] } } as LyricLine;
  });

/**
 * The made-up songs of the timing checks, each with `manifest.lyrics` filled (`timingManifest`): a tight verse (the
 * next line 0.15 s after the last word), a fast verse (five words a second), a chant (two-word lines 0.5 s apart), and
 * the two runs lateness must not grow on: 20 one-word lines 0.2 s apart and 20 two-word lines 0.3 s apart. `pattern`
 * gives the lines' sections ('ab': every other line is section b; 'aabb': every two).
 */
export const timingSongs = (pattern = 'a'): Record<string, LyricLine[]> => ({
  'a tight verse': stretch('tight', 2, 8, 1.85, 4, 0.45, 0.35, 0, pattern),
  'a fast verse': stretch('fast', 2, 8, 1.26, 6, 0.2, 0.16, 20, pattern),
  'a chant': stretch('chant', 2, 12, 0.5, 2, 0.22, 0.18, 8, pattern),
  '20 one-word lines 0.2 s apart': stretch('ones', 2, 20, 0.2, 1, 0.2, 0.15, 30, pattern),
  '20 two-word lines 0.3 s apart': stretch('twos', 2, 20, 0.3, 2, 0.14, 0.11, 12, pattern),
});
/** The two runs of `timingSongs`, by name. */
export const RUNS = ['20 one-word lines 0.2 s apart', '20 two-word lines 0.3 s apart'] as const;

/** A manifest for made-up lines with `lyrics` filled, as a video's is: every line of the song, whatever part draws it. */
export const timingManifest = (lyrics: LyricLine[], tail = 6): Manifest => ({ ...bareManifest(Math.max(0, ...lyrics.map(l => l.end)) + tail), lyrics }) as Manifest;

/** A style's plan and what it draws, as the timing checks need them (a `ConformStyle` has them). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Drawn = { plan: (input: PlanInput<any>) => any; boxesAt: (plan: any, t: number) => TextBox[]; optionsOf: (options: unknown) => any };

const TIMING_REGION = { x: 960, y: 0, width: 960, height: 1080 };
/** The texts boxed (with some area) at each frame, read once a frame. */
const framesOf = (style: Drawn, p: unknown, fps: number) => {
  const seen = new Map<number, string[]>();
  return (frame: number): string[] => {
    let texts = seen.get(frame);
    if (!texts) {
      texts = style.boxesAt(p, frame / fps).filter(b => b.w > 0 && b.h > 0).map(b => bareText(b.text));
      seen.set(frame, texts);
    }
    return texts;
  };
};
/** Whether the word is boxed: a box's text holds it, or the boxes' texts in order spell it (a style that boxes letters). */
const boxed = (texts: string[], word: string) => texts.some(x => x.includes(word)) || (texts.length > 1 && texts.join('').includes(word));

/**
 * Lateness, read from what a style draws on one made-up song: for every sung word, the frame it is first boxed at
 * (looked for from 0.6 s before its line to the song's end, 6 s after the last line), less the word's start. `late` is the worst, `last`
 * the last word's (Infinity when it is never boxed), and `tail()` how long after the singing ends a box still shows. A
 * word never boxed is left out of `words` (`never` counts them): that is another check's.
 */
export const latenessOf = (style: Drawn, given: unknown, lines: LyricLine[], fps = FPS) => {
  const manifest = timingManifest(lines);
  const p = style.plan({ lines, region: TIMING_REGION, options: style.optionsOf(given), manifest, fps, measure: STAND_IN_MEASURE });
  const at = framesOf(style, p, fps);
  const words: { text: string; line: string; start: number; late: number }[] = [];
  let never = 0;
  for (const l of lines)
    for (const w of l.words) {
      const word = bareText(w.text);
      let first: number | undefined;
      for (let f = Math.max(0, Math.floor((l.start - 0.6) * fps)); f / fps < manifest.audio.duration && first === undefined; f++) if (boxed(at(f), word)) first = f / fps;
      if (first === undefined) never++;
      else words.push({ text: w.text, line: l.id, start: w.start, late: first - w.start });
    }
  const end = Math.max(...lines.map(l => l.end));
  const tail = () => {
    let last = 0;
    for (let f = Math.ceil(end * fps); f / fps < manifest.audio.duration - 1 / fps; f++) if (at(f).length) last = f / fps - end;
    return last;
  };
  const lastWord = lines.at(-1)?.words.at(-1);
  const lastSeen = words.at(-1);
  // Infinity when the song's last word is never boxed
  const last = lastWord && lastSeen && lastSeen.text === lastWord.text && lastSeen.line === lines.at(-1)!.id ? lastSeen.late : Infinity;
  return { words, never, late: Math.max(-Infinity, ...words.map(w => w.late)), last, tail };
};

/**
 * What breaks the lateness cap on the made-up songs, the two 20-line runs among them: every word that is first boxed
 * later than its start + 0.2 s + one frame (+ `room` seconds, for a named exception). [] when none is.
 */
export const latenessProblems = (style: Drawn, given: unknown = {}, room = 0, fps = FPS): string[] => {
  const out: string[] = [];
  for (const [name, lines] of Object.entries(timingSongs())) {
    const { words } = latenessOf(style, given, lines, fps);
    const cap = LATE_CAP + 1 / fps + room + 1e-6;
    const late = words.filter(w => w.late > cap);
    if (late.length) {
      const worst = late.reduce((a, b) => (b.late > a.late ? b : a));
      out.push(`${name}: ${late.length} of ${words.length} words are first drawn over ${(cap - 1e-6).toFixed(3)} s after they are sung; the worst, "${worst.text}" of ${worst.line}, ${worst.late.toFixed(3)} s`);
    }
  }
  return out;
};

/**
 * What breaks "lateness never grows" on the two runs (20 one-word lines 0.2 s apart, 20 two-word lines 0.3 s apart):
 * the run's last word first boxed later than its start + 0.2 s + one frame, or the run still boxed longer after its
 * singing ends than its last line is when sung alone (+ 0.2 s and a frame): lines that queue up behind one another
 * show both. [] when neither does. A style's own test runs this at 24, 30 and 60 fps.
 */
export const runProblems = (style: Drawn, given: unknown = {}, fps = FPS): string[] => {
  const out: string[] = [];
  const cap = LATE_CAP + 1 / fps + 1e-6;
  for (const name of RUNS) {
    const lines = timingSongs()[name];
    const run = latenessOf(style, given, lines, fps);
    const alone = latenessOf(style, given, [lines.at(-1)!], fps);
    if (run.last === Infinity) out.push(`${name}, ${fps} fps: the last word is never drawn`);
    else if (run.last > cap) out.push(`${name}, ${fps} fps: the last word is first drawn ${run.last.toFixed(3)} s after it is sung (the cap is 0.2 s and a frame)`);
    if (run.tail() > alone.tail() + cap) out.push(`${name}, ${fps} fps: still drawn ${run.tail().toFixed(2)} s after the singing ends (its last line alone: ${alone.tail().toFixed(2)} s)`);
  }
  return out;
};

/**
 * The style with every line held back until `least` seconds after the line before it started (its words with it):
 * the rule lateness grows under. For a check of the lateness checks.
 */
export const held = <S extends Drawn>(style: S, least: number): S => ({
  ...style,
  plan: (input: PlanInput<unknown>) => {
    let before = -Infinity;
    const lines = [...input.lines].sort((a, b) => a.start - b.start).map(l => {
      const by = Math.max(0, before + least - l.start);
      before = l.start + by;
      return { ...l, start: l.start + by, end: l.end + by, words: l.words.map(w => ({ ...w, start: w.start + by, end: w.end + by })) };
    });
    return style.plan({ ...input, lines });
  },
});

/** What is wrong with a style's named exceptions: one without its reason. [] when each says why. */
export const allowsProblems = (id: string, allows: Allows | undefined): string[] =>
  allows?.late && !(typeof allows.late.why === 'string' && allows.late.why.trim().length > 10) ? [`${id}: the lateness exception needs its reason (allows.late.why)`] : [];

/**
 * What a style, as one part of a two-part score, draws at song time t once the shelf's windows are applied
 * (`partWindows`: TypeScore draws a part only inside them): its boxes inside its windows, nothing outside.
 */
export const drawnInWindows = (style: Drawn, p: unknown, windows: PartWindow[], t: number): TextBox[] => (inWindows(windows, t) ? style.boxesAt(p, t) : []);

/**
 * The part bound, through the shelf: the made-up songs are split in two parts with `splitByScore` (every line, then
 * every two lines), the style plans its own part with every line of the song in `manifest.lyrics`, and at every frame
 * inside the other part's windows nothing of it may be boxed. `draws` is what the part shows at a time: by default
 * `drawnInWindows`, the shelf's windows applied; a check of the check passes the plan's own boxes (`ungated`).
 * Each problem names the song, the split and the worst stretch; `over` is the longest time, in seconds, a part is
 * boxed past the bound (the next line of the other part less 0.2 s and a frame).
 */
export const partBound = (style: Drawn, given: unknown = {}, ungated = false, fps = FPS): { problems: string[]; over: number } => {
  const problems: string[] = [];
  let over = 0;
  for (const pattern of ['ab', 'aabb'])
    for (const [name, lines] of Object.entries(timingSongs(pattern))) {
      const manifest = timingManifest(lines);
      const parts = splitByScore(lines, [], { default: 'own', b: 'other' }, ['own', 'other']);
      const windows = partWindows(parts, lines, fps);
      const own = parts.findIndex(part => part.id === 'own');
      const p = style.plan({ lines: parts[own].lines, region: TIMING_REGION, options: style.optionsOf(given), manifest, fps, measure: STAND_IN_MEASURE });
      let frames = 0;
      let worst = 0;
      let example = '';
      for (const w of windows[1 - own] ?? []) {
        const from = Math.max(0, Math.ceil(w.from * fps - 1e-6));
        for (let f = from; inWindows([w], f / fps) && f / fps < manifest.audio.duration; f++) {
          const t = f / fps;
          const shown = (ungated ? style.boxesAt(p, t) : drawnInWindows(style, p, windows[own], t)).filter(b => b.w > 0 && b.h > 0);
          if (!shown.length) continue;
          frames++;
          if (t - w.from + 1 / fps > worst) {
            worst = t - w.from + 1 / fps;
            example = `"${shown[0].text}" at ${t.toFixed(2)} s, ${worst.toFixed(2)} s into the other part's window`;
          }
        }
      }
      over = Math.max(over, worst);
      if (frames) problems.push(`${name}, ${pattern === 'ab' ? 'every line' : 'every two lines'}: boxed on ${frames} frames of the other part's windows (${example})`);
    }
  return { problems, over };
};

/** A manifest with only what every manifest has: no beats, no sections, no onsets, no envelopes. */
const bareManifest = (duration: number): Manifest =>
  ({ version: 1, slug: 'conform', title: 'conform', preparedAt: '', audio: { src: '', duration }, lyrics: [], sections: [], beats: { bpm: null, list: [] }, energy: { rate: FPS, values: [] } }) as unknown as Manifest;

/** A line with its words timed evenly over its time, or with no word times. */
const line = (id: string, start: number, end: number, text: string, timed = true, metadata?: Record<string, unknown>): LyricLine => {
  const texts = text.split(/\s+/).filter(Boolean);
  const step = (end - start) / Math.max(1, texts.length);
  const words = timed ? texts.map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 0.9) * step })) : [];
  return { id, text, start, end, words, ...(metadata && { metadata }) };
};

/** A short song: word times, a hero mark, a line with no word times, an empty line; no sections. */
const SONG = [
  line('c1', 0.6, 3.2, 'Lanterns climb the harbour wall', true, { htmlText: 'Lanterns climb the <b>harbour</b> wall' }),
  line('c2', 3.6, 5.0, 'Light it!'),
  line('c3', 5.4, 8.2, 'every window holds a spark', false),
  line('c4', 8.4, 8.4, ''),
  line('c5', 8.6, 11.4, 'we run before the thunder calls'),
];
const SONG_END = 12.5;

const TWENTY = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';

/** Letters and digits only, lower case: how a box's text is found in its line whatever case or marks the style shows. */
const bare = (s: string) => bareText(s);

const area = (b: TextBox) => Math.max(0, b.w) * Math.max(0, b.h);
const overlap = (a: TextBox, b: TextBox) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** A short name for a variant's options in a test name: its JSON, cut to 60 characters. */
const shortJson = (o: unknown) => {
  const json = JSON.stringify(o) ?? String(o);
  return json.length > 60 ? `${json.slice(0, 57)}...` : json;
};

/** An options object with `value` at the dotted path `name` ('fade.in' gives { fade: { in: value } }). */
const atPath = (name: string, value: unknown): Record<string, unknown> =>
  name
    .split('.')
    .reverse()
    .reduce<unknown>((inner, key) => ({ [key]: inner }), value) as Record<string, unknown>;

/** A value of the wrong kind for a card option, or a choice it does not have. */
const nonsense = (type: string): unknown => (type === 'choice' ? 'no-such-choice' : type === 'number' || type === 'boolean' ? 'nonsense' : 12345);

/**
 * Registers the conformance tests for the style `id` (its folder's name; the card's id, without a leading _). The
 * Review Focus tests run on the defaults, then again on each of `conformOptions.variants`.
 */
export const conform = <O, P>(id: string, style: ConformStyle<O, P>, conformOptions: ConformOptions = {}): void => {
  const { plan, boxesAt, optionsOf, DEFAULTS, picture } = style;
  const cardOf = () => {
    const traits: Traits = JSON.parse(fs.readFileSync(path.join(STUDIO, 'src', 'typokinetics', 'traits.json'), 'utf8'));
    return parseCard(JSON.parse(fs.readFileSync(path.join(STUDIO, 'src', 'typokinetics', id, 'card.json'), 'utf8')), traits);
  };

  /** The boxes at t, each checked to be a real box. */
  const boxes = (p: P, t: number): TextBox[] => {
    const out = boxesAt(p, t);
    assert.ok(Array.isArray(out), `boxesAt(${t}) gives a list`);
    for (const b of out) {
      assert.equal(typeof b.text, 'string', `a box at ${t} s has text`);
      for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Number.isFinite(b[k]), `box "${b.text}" at ${t} s: ${k} is ${b[k]}`);
      assert.ok(b.w >= 0 && b.h >= 0, `box "${b.text}" at ${t} s has a size below 0`);
    }
    return out;
  };
  const assertInside = (b: TextBox, r: Region, where: string) => {
    if (conformOptions.bleeds) return;
    const e = 0.5;
    assert.ok(
      b.x >= r.x - e && b.y >= r.y - e && b.x + b.w <= r.x + r.width + e && b.y + b.h <= r.y + r.height + e,
      `"${b.text}" at ${where} is drawn at x ${b.x.toFixed(1)}, y ${b.y.toFixed(1)}, ${b.w.toFixed(1)} × ${b.h.toFixed(1)}, outside the region ${JSON.stringify(r)}`,
    );
  };
  const times = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((i + 0.5) * (to - from)) / n);

  test(`${id}: the card parses, its id is its folder's, and every option is a real path into DEFAULTS with that default`, () => {
    const card = cardOf();
    assert.equal(card.id, id.replace(/^_/, ''), "the card's id is the folder's name");
    for (const o of card.options ?? []) {
      let at: unknown = DEFAULTS;
      for (const k of o.name.split('.')) {
        assert.ok(at && typeof at === 'object' && Object.hasOwn(at, k), `option ${o.name}: DEFAULTS has no ${k} there`);
        at = (at as Record<string, unknown>)[k];
      }
      assert.deepEqual(at, o.default, `option ${o.name}: the card's default is not the one in DEFAULTS`);
    }
  });

  test(`${id}: optionsOf merges a score's options over DEFAULTS one level deep`, () => {
    const before = JSON.stringify(DEFAULTS);
    assert.deepEqual(optionsOf({}), DEFAULTS);
    assert.deepEqual(optionsOf(undefined), DEFAULTS);
    const other = (v: unknown): unknown =>
      typeof v === 'number' ? v + 1 : typeof v === 'string' ? `${v}x` : typeof v === 'boolean' ? !v : Array.isArray(v) ? [] : v === null ? 1 : { other: true };
    for (const [key, value] of Object.entries(DEFAULTS as Record<string, unknown>)) {
      const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
      if (isObject && Object.keys(value).length) {
        // one field of a nested object given: it replaces that field and keeps the others
        const [sub, subValue] = Object.entries(value)[0];
        const merged = (optionsOf({ [key]: { [sub]: other(subValue) } }) as Record<string, unknown>)[key];
        assert.deepEqual(merged, { ...value, [sub]: other(subValue) }, `${key}.${sub} given alone`);
      } else {
        assert.deepEqual((optionsOf({ [key]: other(value) }) as Record<string, unknown>)[key], other(value), `${key} given`);
      }
    }
    assert.equal(JSON.stringify(DEFAULTS), before, 'optionsOf changed DEFAULTS');
  });

  test(`${id}: every choice of every card option plans and draws, and a value of the wrong kind falls back without a throw`, () => {
    const card = cardOf();
    const tries: Record<string, unknown>[] = [];
    for (const o of card.options ?? []) {
      for (const choice of o.choices ?? []) tries.push(atPath(o.name, choice));
      tries.push(atPath(o.name, nonsense(o.type)));
    }
    for (const given of tries) {
      const p = plan({ lines: SONG, region: REGIONS['the right half'], options: optionsOf(given), manifest: bareManifest(SONG_END), fps: FPS, measure: STAND_IN_MEASURE });
      for (const t of times(0, SONG_END, 20)) boxes(p, t);
    }
  });

  /** The Review Focus tests, for the options a score gives (`given`) under the label `label`. */
  const reviewFocus = (label: string, given: unknown) => {
    const name = (what: string) => `${id}${label}: ${what}`;
    const planOf = (lines: LyricLine[], region: Region = REGIONS['the right half'], duration = SONG_END) =>
      plan({ lines, region, options: optionsOf(given), manifest: bareManifest(duration), fps: FPS, measure: STAND_IN_MEASURE });

    for (const [regionName, region] of Object.entries(REGIONS))
      test(name(`every box is inside the region (${regionName}) at 40 times`), () => {
        const p = planOf(SONG, region);
        for (const t of times(0, SONG_END, 40)) for (const b of boxes(p, t)) assertInside(b, region, `${t.toFixed(2)} s`);
      });

    test(name('a bare manifest (no beats, sections or onsets) and lines with no section: it plans, it draws, the same every time'), () => {
      const p = planOf(SONG);
      const drawn = times(0, SONG_END, 40).map(t => boxes(p, t));
      assert.ok(drawn.some(b => b.length), 'nothing is drawn at any of 40 times');
      assert.deepEqual(times(0, SONG_END, 40).map(t => boxes(planOf(SONG), t)), drawn, 'the same lines give other boxes');
    });

    test(name('a song with no word times shows every line for its whole time, all of its letters'), () => {
      const lines = SONG.filter(l => l.text).map(l => ({ ...l, words: [] }));
      const p = planOf(lines);
      for (const l of lines) {
        const own = bare(l.text);
        // from a quarter of a second in (its entrance) to its end: something of it shows at every moment, and over
        // its time every letter of it shows (a row, its words or its letters, whichever the style draws)
        const from = l.start + Math.min(0.25, (l.end - l.start) / 4);
        const seen = new Set<string>();
        for (const t of times(from, l.end, 16)) {
          const shown = boxes(p, t)
            .map(b => bare(b.text))
            .filter(s => s && own.includes(s));
          assert.ok(shown.length, `nothing of "${l.text}" shows at ${t.toFixed(2)} s (it is sung ${l.start}-${l.end} s); shown: ${JSON.stringify(boxes(p, t).map(b => b.text))}`);
          for (const s of shown) for (const ch of s) seen.add(ch);
        }
        const missing = [...new Set(own)].filter(ch => !seen.has(ch));
        assert.deepEqual(missing, [], `"${l.text}": these letters never show while it is sung`);
      }
    });

    test(name('a 20-word line in a 300 × 200 region stays inside it, and its words do not pile up'), () => {
      const region = REGIONS['300 × 200'];
      const long = line('long', 1, 9, TWENTY);
      const p = planOf([long], region);
      for (const t of times(0.5, 10, 40)) for (const b of boxes(p, t)) assertInside(b, region, `${t.toFixed(2)} s`);
      // once the last word is sung: no two boxes share more than half of the smaller one
      const t = Math.min(long.words.at(-1)!.start + 0.3, long.end - 0.05);
      const shown = boxes(p, t).filter(b => area(b) > 0);
      assert.ok(shown.length, `nothing shows at ${t.toFixed(2)} s, while the line is sung`);
      for (let i = 0; i < shown.length; i++)
        for (let j = i + 1; j < shown.length; j++) {
          const [a, b] = [shown[i], shown[j]];
          assert.ok(overlap(a, b) <= 0.5 * Math.min(area(a), area(b)), `"${a.text}" and "${b.text}" lie on top of each other at ${t.toFixed(2)} s`);
        }
    });

    test(name('two lines whose times overlap, then 20 seconds with no line: no crash, no word left over in the gap'), () => {
      const lines = [line('a', 1, 4, 'the first of two lines'), line('b', 3, 6, 'the second one comes early'), line('c', 26, 29, 'after the long gap')];
      const p = planOf(lines, REGIONS['the right half'], 31);
      for (const t of times(0, 31, 80)) boxes(p, t);
      for (const t of times(8, 24.5, 20)) assert.deepEqual(boxes(p, t), [], `words left over at ${t.toFixed(2)} s, in the gap from 6 s to 26 s`);
      assert.ok(times(26.3, 29, 5).some(t => boxes(p, t).length), 'the line after the gap never shows');
    });

    test(name('a word in a script the font may lack (Telugu, Japanese) is drawn as it is written'), () => {
      const lines = [line('te', 1, 4, 'మనసు 心 love'), line('te2', 4.5, 7, 'పాట', false)];
      const p = planOf(lines);
      const drawn = times(0, 8, 80)
        .flatMap(t => boxes(p, t))
        .map(b => b.text.normalize('NFC'))
        .join('');
      for (const word of ['మనసు', '心', 'పాట']) for (const ch of word.normalize('NFC')) assert.ok(drawn.includes(ch), `"${ch}" of "${word}" is never drawn`);
    });

    if (picture)
      test(name('its picture: every answer is a picture want, at most 3 changes a second, a flash gone within 0.2 s'), () => {
        const songs: [LyricLine[], number][] = [
          [SONG, SONG_END],
          [[line('a', 1, 4, 'the first of two lines'), line('b', 3, 6, 'the second one comes early'), line('c', 26, 29, 'after the long gap')], 31],
          [SONG.filter(l => l.text).map(l => ({ ...l, words: [] })), SONG_END],
        ];
        for (const [lines, end] of songs) {
          const want = picture(lines, given ?? {}, bareManifest(end));
          assert.deepEqual(pictureProblems(want, -0.5, end), [], `lines ${lines.map(l => l.id).join(', ')}`);
        }
      });

    const late = conformOptions.allows?.late;
    if (!late?.skip)
      test(name(`lateness never grows: every word is first drawn by its start + 0.2 s and a frame${late?.by ? ` (+ ${late.by} s: ${late.why})` : ''}, on a verse, a fast verse, a chant and two runs of 20 lines`), () => {
        assert.deepEqual(latenessProblems(style, given, late?.by ?? 0), []);
      });

    test(name("the part bound, through the shelf: as one part of a score of two, nothing of it is drawn inside the other part's windows"), () => {
      assert.deepEqual(partBound(style, given).problems, []);
    });

    test(name("nothing half-arrived at the song's first frame, nothing left on its last frame"), () => {
      const end = 12;
      const lines = [line('first', 0, 2.5, 'right from the start'), line('last', 9, end - 0.1, 'to the very end')];
      const p = planOf(lines, REGIONS['the right half'], end);
      // a word that shows before 0 s has begun its entrance before the video starts
      for (const t of [-0.5, -0.25, -0.05]) assert.deepEqual(boxes(p, t), [], `the first line shows at ${t} s, before the song starts`);
      assert.deepEqual(boxes(p, end - 1 / FPS), [], 'words are left on the last frame of the song');
    });
  };

  if (conformOptions.allows)
    test(`${id}: each named exception says why`, () => {
      assert.deepEqual(allowsProblems(id, conformOptions.allows), []);
    });

  reviewFocus('', {});
  (conformOptions.variants ?? []).forEach((variant, i) => reviewFocus(` (variant ${i + 1} ${shortJson(variant)})`, variant));
};
