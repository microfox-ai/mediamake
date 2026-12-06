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
import type { Measure, PictureWant, PlanInput, Region, TextBox } from '../../src/typokinetics/types.ts';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A stand-in for the page's measure: every character is 0.55 × the size wide. Deterministic; not a real font. */
export const STAND_IN_MEASURE: Measure = (text, size) => [...text].length * size * 0.55;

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
 * - `bleeds: true`, the one way out of a test, for a style whose look crops its type at the region's edge on purpose
 *   (giant cropped letters). It skips only the checks that every box is inside the region; RegionClip still cuts
 *   what it draws at the region's edge.
 * - `variants`: the score options that reach each of the style's looks other than the default (one a member clip
 *   it covers, as the builder's member → setting table says). The Review Focus tests run again on each, named with
 *   its number and its options.
 */
export type ConformOptions = { bleeds?: boolean; variants?: Record<string, unknown>[] };

const FPS = 30;
const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
const REGIONS: Record<string, Region> = {
  'the full frame': FRAME,
  'the right half': { x: 960, y: 0, width: 960, height: 1080 },
  '300 × 200': { x: 810, y: 440, width: 300, height: 200 },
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
const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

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

    test(name("nothing half-arrived at the song's first frame, nothing left on its last frame"), () => {
      const end = 12;
      const lines = [line('first', 0, 2.5, 'right from the start'), line('last', 9, end - 0.1, 'to the very end')];
      const p = planOf(lines, REGIONS['the right half'], end);
      // a word that shows before 0 s has begun its entrance before the video starts
      for (const t of [-0.5, -0.25, -0.05]) assert.deepEqual(boxes(p, t), [], `the first line shows at ${t} s, before the song starts`);
      assert.deepEqual(boxes(p, end - 1 / FPS), [], 'words are left on the last frame of the song');
    });
  };

  reviewFocus('', {});
  (conformOptions.variants ?? []).forEach((variant, i) => reviewFocus(` (variant ${i + 1} ${shortJson(variant)})`, variant));
};
