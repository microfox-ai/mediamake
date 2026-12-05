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
import type { Measure, PlanInput, Region, TextBox } from '../../src/typokinetics/types.ts';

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
 * - `optionsOf(options)`: the defaults with a score's options over them, one level deep (mergeOptions).
 * - `DEFAULTS`: the style's default options; every option its card names is a dotted path into them.
 */
export type ConformStyle<O, P> = {
  plan: (input: PlanInput<O>) => P;
  boxesAt: (plan: P, t: number) => TextBox[];
  optionsOf: (options: unknown) => O;
  DEFAULTS: O;
};

/**
 * The one way out of a test: `bleeds: true` for a style whose look crops its type at the region's edge on purpose
 * (giant cropped letters). It skips only the checks that every box is inside the region; RegionClip still cuts
 * what it draws at the region's edge.
 */
export type ConformOptions = { bleeds?: boolean };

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

/** Registers the conformance tests for the style `id` (its folder's name; the card's id, without a leading _). */
export const conform = <O, P>(id: string, style: ConformStyle<O, P>, conformOptions: ConformOptions = {}): void => {
  const { plan, boxesAt, optionsOf, DEFAULTS } = style;
  const options = optionsOf({});
  const planOf = (lines: LyricLine[], region: Region = REGIONS['the right half'], duration = SONG_END) =>
    plan({ lines, region, options, manifest: bareManifest(duration), fps: FPS, measure: STAND_IN_MEASURE });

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
    const dir = path.join(STUDIO, 'src', 'typokinetics', id);
    const traits: Traits = JSON.parse(fs.readFileSync(path.join(STUDIO, 'src', 'typokinetics', 'traits.json'), 'utf8'));
    const card = parseCard(JSON.parse(fs.readFileSync(path.join(dir, 'card.json'), 'utf8')), traits);
    assert.equal(card.id, id.replace(/^_/, ''), "the card's id is the folder's name");
    for (const o of card.options ?? []) {
      const keys = o.name.split('.');
      let at: unknown = DEFAULTS;
      for (const k of keys) {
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

  for (const [name, region] of Object.entries(REGIONS))
    test(`${id}: every box is inside the region (${name}) at 40 times`, () => {
      const p = planOf(SONG, region);
      for (const t of times(0, SONG_END, 40)) for (const b of boxes(p, t)) assertInside(b, region, `${t.toFixed(2)} s`);
    });

  test(`${id}: a bare manifest (no beats, sections or onsets) and lines with no section: it plans, it draws, the same every time`, () => {
    const p = planOf(SONG);
    const drawn = times(0, SONG_END, 40).map(t => boxes(p, t));
    assert.ok(drawn.some(b => b.length), 'nothing is drawn at any of 40 times');
    assert.deepEqual(times(0, SONG_END, 40).map(t => boxes(planOf(SONG), t)), drawn, 'the same lines give other boxes');
  });

  test(`${id}: a song with no word times shows every line for its whole time`, () => {
    const lines = SONG.filter(l => l.text).map(l => ({ ...l, words: [] }));
    const p = planOf(lines);
    for (const l of lines) {
      // from a quarter of a second in (its entrance) to its end
      const from = l.start + Math.min(0.25, (l.end - l.start) / 4);
      for (const t of times(from, l.end, 8)) {
        const shown = boxes(p, t).map(b => bare(b.text));
        assert.ok(
          shown.some(s => s && bare(l.text).includes(s)),
          `nothing of "${l.text}" shows at ${t.toFixed(2)} s (it is sung ${l.start}-${l.end} s); shown: ${JSON.stringify(boxes(p, t).map(b => b.text))}`,
        );
      }
    }
  });

  test(`${id}: a 20-word line in a 300 × 200 region stays inside it, and its words do not pile up`, () => {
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

  test(`${id}: two lines whose times overlap, then 20 seconds with no line: no crash, no word left over in the gap`, () => {
    const lines = [line('a', 1, 4, 'the first of two lines'), line('b', 3, 6, 'the second one comes early'), line('c', 26, 29, 'after the long gap')];
    const p = planOf(lines, REGIONS['the right half'], 31);
    for (const t of times(0, 31, 80)) boxes(p, t);
    for (const t of times(8, 24.5, 20)) assert.deepEqual(boxes(p, t), [], `words left over at ${t.toFixed(2)} s, in the gap from 6 s to 26 s`);
    assert.ok(times(26.3, 29, 5).some(t => boxes(p, t).length), 'the line after the gap never shows');
  });

  test(`${id}: a word in a script the font may lack (Telugu, Japanese) is drawn as it is written`, () => {
    const lines = [line('te', 1, 4, 'మనసు 心 love'), line('te2', 4.5, 7, 'పాట', false)];
    const p = planOf(lines);
    const drawn = times(0, 8, 80)
      .flatMap(t => boxes(p, t))
      .map(b => b.text.normalize('NFC'))
      .join('');
    for (const word of ['మనసు', '心', 'పాట']) for (const ch of word.normalize('NFC')) assert.ok(drawn.includes(ch), `"${ch}" of "${word}" is never drawn`);
  });

  test(`${id}: nothing half-arrived at the song's first frame, nothing left on its last frame`, () => {
    const end = 12;
    const lines = [line('first', 0, 2.5, 'right from the start'), line('last', 9, end - 0.1, 'to the very end')];
    const p = planOf(lines, REGIONS['the right half'], end);
    // a word that shows before 0 s has begun its entrance before the video starts
    for (const t of [-0.5, -0.25, -0.05]) assert.deepEqual(boxes(p, t), [], `the first line shows at ${t} s, before the song starts`);
    assert.deepEqual(boxes(p, end - 1 / FPS), [], 'words are left on the last frame of the song');
  });
};
