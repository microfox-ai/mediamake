// The picture contract of the shelf: the state a style publishes (tone, grade, flash, cut), the artwork it gets, and
// the behind layer. Proven with small test-only styles here, not with a style on the shelf.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { LyricLine, Manifest } from '../../src/kit/manifest.ts';
import { artworkFill, artworkImage, artworkLayers } from '../../src/typokinetics/artwork.ts';
import { cutMotion, INVERT, pictureFilter, typeCuts } from '../../src/typokinetics/picture.ts';
import { isPictureWant, layerParts, pictureState, scorePicture, scoreWantsBehind, type StyleTable } from '../../src/typokinetics/score.ts';
import { splitByScore } from '../../src/typokinetics/sections.ts';
import type { PictureState, PictureWant } from '../../src/typokinetics/types.ts';
import { RUMBLE_DEFAULTS, rumblePicture } from '../../src/typokinetics/rumble/build.ts';
import { pictureOf as newLookPicture } from '../../src/typokinetics/new-look-per-line/plan.ts';
import { DEFAULTS as TEMPLATE_DEFAULTS, optionsOf as templateOptionsOf } from '../../src/typokinetics/_template/options.ts';
import { boxesAt as templateBoxesAt, plan as templatePlan } from '../../src/typokinetics/_template/plan.ts';
import { conform, pictureProblems } from './conformance.ts';
import { NO_BEHIND_NOTE, NO_COVER_NOTE, NO_SUBJECT_NOTE, behindTakenNote, parsesAsTsx, repointDemo } from '../typo-demo.ts';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const line = (id: string, start: number, end: number, section?: string): LyricLine => ({
  id,
  text: id,
  start,
  end,
  words: [],
  ...(section && { metadata: { section } }),
});
const MANIFEST = {
  slug: 't',
  lyrics: [],
  sections: [{ label: 'verse-1', from: 0, to: 4 }, { label: 'chorus-1', from: 4, to: 8 }],
  beats: { bpm: null, list: [] },
  audio: { src: '', duration: 10 },
} as unknown as Manifest;

test('pictureState: a tone becomes { tone }, null becomes {}, a state stays as it is', () => {
  assert.deepEqual(pictureState('light'), { tone: 'light' });
  assert.deepEqual(pictureState('dark'), { tone: 'dark' });
  assert.deepEqual(pictureState(null), {});
  const s: PictureState = { tone: 'dark', flash: 0.5, cut: { scale: 1.3, x: 0.2, y: 0.8 } };
  assert.equal(pictureState(s), s);
});

test('isPictureWant: tones and well-formed states pass; the rest is refused', () => {
  for (const ok of ['light', 'dark', null, {}, { tone: null }, { grade: { brightness: 0, contrast: 2, saturate: 0, hue: -90, blur: 0 } }, { flash: 0 }, { flash: 1 }, { cut: { scale: 1, x: 0, y: 1 } }])
    assert.equal(isPictureWant(ok), true, JSON.stringify(ok));
  for (const bad of [
    'grey',
    undefined,
    3,
    [],
    { tone: 'grey' },
    { flash: 1.2 },
    { flash: -0.1 },
    { flash: NaN },
    { cut: { scale: 0.9, x: 0.5, y: 0.5 } },
    { cut: { scale: 1.2, x: 1.1, y: 0.5 } },
    { cut: { scale: 1.2, x: 0.5 } },
    { cut: { scale: Infinity, x: 0.5, y: 0.5 } },
    { grade: { brightness: -1 } },
    { grade: { blur: -2 } },
    { grade: { hue: Infinity } },
    { grade: { glow: 1 } },
    { zoom: 2 },
  ])
    assert.equal(isPictureWant(bad), false, JSON.stringify(bad));
});

// a test-only style that publishes states: a cut on the first half of each of its lines, a short flash at its start
const statePicture = (lines: LyricLine[]) => (t: number): PictureWant => {
  const l = lines.find(x => x.start <= t && t < x.end);
  if (!l) return null;
  const k = t - l.start;
  return { tone: 'light', grade: { saturate: 0 }, ...(k < 0.1 && { flash: 1 - k / 0.1 }), ...(k < (l.end - l.start) / 2 && { cut: { scale: 1.5, x: 0.25, y: 0.75 } }) };
};
const STYLES: StyleTable = {
  plain: { defaults: {} },
  states: { defaults: {}, picture: statePicture },
  toned: { defaults: {}, picture: () => () => 'dark' },
  under: { defaults: { under: true }, behind: (o: { under: boolean }) => o.under },
  back: { defaults: {}, behind: true },
};

test('scorePicture passes a state through, split by section as it does for tones', () => {
  const lines = [line('v', 1, 3), line('c', 5, 7)];
  const want = scorePicture(lines, { default: 'states', chorus: 'toned' }, MANIFEST, STYLES);
  assert.deepEqual(want(1.05), statePicture([lines[0]])(1.05));
  assert.deepEqual(Object.keys(want(1.05) as object).sort(), ['cut', 'flash', 'grade', 'tone']);
  assert.deepEqual(want(2.5), { tone: 'light', grade: { saturate: 0 } });
  assert.equal(want(5.5), 'dark');
  for (const t of [0.5, 3.5, 8]) assert.equal(want(t), null, String(t));
  // its own stretch only: the chorus line is not the state style's
  assert.equal(scorePicture(lines, { default: 'plain', verse: 'states' }, MANIFEST, STYLES)(5.5), null);
});

test("pictureFilter: the tone as before, then the grade in its fixed order; values that change nothing are left out", () => {
  assert.equal(pictureFilter({}, 'dark'), '');
  assert.equal(pictureFilter(pictureState('light'), 'dark'), INVERT);
  assert.equal(pictureFilter(pictureState('dark'), 'dark'), '');
  assert.equal(pictureFilter(pictureState('dark'), 'light'), 'invert(1) hue-rotate(180deg)');
  assert.equal(
    pictureFilter({ tone: 'light', grade: { blur: 2, saturate: 0.5, contrast: 1.2, brightness: 0.8, hue: 30 } }, 'dark'),
    'invert(1) hue-rotate(180deg) hue-rotate(30deg) brightness(0.8) contrast(1.2) saturate(0.5) blur(2px)',
  );
  assert.equal(pictureFilter({ grade: { brightness: 1, contrast: 1, saturate: 1, hue: 0, blur: 0 } }, 'dark'), '');
  assert.equal(pictureFilter({ grade: { saturate: 0 }, flash: 1 }, 'dark'), 'saturate(0)');
});

test('cutMotion: no cut is the same motion; a cut scales what the camera shows about its focus point', () => {
  const size = { width: 1920, height: 1080 };
  const m = { scale: 1.1, dx: 12, dy: -7, ox: 825.6, oy: 302.4 };
  assert.equal(cutMotion(m, undefined, size), m);
  assert.equal(cutMotion(m, { scale: 1, x: 0.3, y: 0.3 }, size), m);
  const at = (mm: typeof m, [x, y]: [number, number]) => [mm.ox + mm.scale * (x + mm.dx - mm.ox), mm.oy + mm.scale * (y + mm.dy - mm.oy)];
  const cut = { scale: 1.4, x: 0.25, y: 0.75 };
  const c = cutMotion(m, cut, size);
  assert.equal(c.ox, m.ox);
  assert.equal(c.oy, m.oy);
  for (const p of [[0, 0], [960, 540], [1920, 1080], [300, 900]] as [number, number][]) {
    const [x0, y0] = at(m, p);
    const [x1, y1] = at(c, p);
    assert.ok(Math.abs(x1 - (480 + 1.4 * (x0 - 480))) < 1e-6 && Math.abs(y1 - (810 + 1.4 * (y0 - 810))) < 1e-6, JSON.stringify(p));
  }
});

test('artworkFill: a frame-sized cover of the artwork, placed from the frame origin, not the shape', () => {
  const frame = { width: 1920, height: 1080 };
  const s = artworkFill({ src: 'http://x/a b.png' }, frame, { x: 300, y: 120 });
  assert.equal(s.position, 'absolute');
  assert.equal(s.left, -300);
  assert.equal(s.top, -120);
  assert.equal(s.width, 1920);
  assert.equal(s.height, 1080);
  assert.equal(s.backgroundImage, 'url("http://x/a b.png")');
  assert.equal(s.backgroundSize, 'cover');
  assert.equal(s.backgroundPosition, 'center');
  const whole = artworkFill({ src: 'a.png' }, frame, { x: 0, y: 0 });
  assert.equal(whole.left, 0);
  assert.equal(whole.top, 0);
});

test('artworkImage: the cover still alone, or the cut-out subject over it, as one CSS background-image value', () => {
  assert.equal(artworkImage({ src: 'http://x/a b.png' }), 'url("http://x/a b.png")');
  assert.equal(artworkImage({ src: 'http://x/plate.png', over: 'http://x/cut "1".png' }), 'url("http://x/cut \\"1\\".png"), url("http://x/plate.png")');
});

test('artworkLayers: the pictures bottom to top, none with no artwork; artworkImage is them top first as url() values', () => {
  assert.deepEqual(artworkLayers(undefined), []);
  assert.deepEqual(artworkLayers({ src: 'p.png' }), ['p.png']);
  assert.deepEqual(artworkLayers({ src: 'p.png', over: 's.png' }), ['p.png', 's.png']);
  for (const a of [{ src: 'p.png' }, { src: 'http://x/p "1".png', over: 'http://x/s b.png' }]) {
    const layers = artworkLayers(a);
    assert.equal(artworkImage(a), [...layers].reverse().map(h => `url(${JSON.stringify(h)})`).join(', '));
    // the artwork's own list is not turned round by artworkImage
    assert.deepEqual(artworkLayers(a), layers);
  }
});

test('artworkFill: with an `over`, the same layer with both pictures, one size and position for both', () => {
  const frame = { width: 1920, height: 1080 };
  const plate = artworkFill({ src: 'p.png' }, frame, { x: 300, y: 120 });
  const both = artworkFill({ src: 'p.png', over: 's.png' }, frame, { x: 300, y: 120 });
  assert.deepEqual({ ...both, backgroundImage: plate.backgroundImage }, plate);
  assert.equal(both.backgroundImage, 'url("s.png"), url("p.png")');
  // one value for size and position: CSS repeats it for every image
  assert.equal(both.backgroundSize, 'cover');
  assert.equal(both.backgroundPosition, 'center');
  assert.equal(both.backgroundRepeat, 'no-repeat');
});

test("layerParts: 'behind' keeps the parts whose style asks for it (a flag, or a function of the merged options), 'front' the others, none all", () => {
  const lines = [line('a', 1, 2), line('b', 5, 6), line('c', 9, 9.5)];
  const sections = [...MANIFEST.sections, { label: 'bridge-1', from: 8, to: 10 }];
  const score = { default: 'plain', chorus: 'under', bridge: ['under', { under: false }] } as never;
  const parts = splitByScore(lines, sections, score, Object.keys(STYLES));
  assert.equal(parts.length, 3);
  assert.deepEqual(layerParts(parts, STYLES, 'behind').map(p => p.lines[0].id), ['b']);
  assert.deepEqual(layerParts(parts, STYLES, 'front').map(p => p.lines[0].id), ['a', 'c']);
  assert.equal(layerParts(parts, STYLES), parts);
});

test('scoreWantsBehind: a style the score names (with its options) or a line names asks to be behind', () => {
  const lines = [line('a', 1, 2)];
  assert.equal(scoreWantsBehind({ default: 'plain' }, lines, STYLES), false);
  assert.equal(scoreWantsBehind({ default: 'plain', chorus: 'back' }, lines, STYLES), true);
  assert.equal(scoreWantsBehind({ default: 'plain', chorus: 'under' }, lines, STYLES), true);
  assert.equal(scoreWantsBehind({ default: 'plain', chorus: ['under', { under: false }] } as never, lines, STYLES), false);
  assert.equal(scoreWantsBehind({ default: 'plain' }, [{ ...line('a', 1, 2), metadata: { type: 'back' } }], STYLES), true);
});

test('pictureProblems: a want that is not one, more than 3 changes a second, a flash lit past 0.2 s', () => {
  assert.deepEqual(pictureProblems(() => 'dark', 0, 5), []);
  assert.deepEqual(pictureProblems(statePicture([line('a', 1, 2), line('b', 3, 4)]), -0.5, 5), []);
  assert.match(pictureProblems(() => 'grey', 0, 1).join('\n'), /not a tone or a picture state/);
  // a tone flipping every 0.2 s: 5 changes in a second
  assert.match(pictureProblems(t => (Math.floor(t / 0.2) % 2 ? 'light' : 'dark'), 0, 2).join('\n'), /picture changes in the second/);
  // exactly 3 a second passes
  assert.deepEqual(pictureProblems(t => (Math.floor(t / 0.34) % 2 ? 'light' : 'dark'), 0, 3), []);
  // a flash held for 0.3 s
  assert.match(pictureProblems(t => ({ flash: t >= 1 && t < 1.3 ? 0.5 : 0 }), 0, 2).join('\n'), /flash has been lit/);
  // a cut and a flash at the same moment are one change
  assert.deepEqual(pictureProblems(t => (t >= 1 ? { cut: { scale: 1.2, x: 0.5, y: 0.5 }, flash: t < 1.1 ? 1 : 0 } : {}), 0, 2), []);
});

// conform's picture check, on the template's plan with a test-only picture (its tests run again under the template's
// name, this time with the picture checks); a style over the cap fails through pictureProblems, tested above
conform('_template', { plan: templatePlan, boxesAt: templateBoxesAt, optionsOf: templateOptionsOf, DEFAULTS: TEMPLATE_DEFAULTS, picture: statePicture }, { variants: [{ font: 'Inter' }] });

// the styles on the shelf that publish a picture, against the cap (the conformance check, run here on their pictures)
const SONG = [line('a', 0.6, 3.2), line('b', 3.6, 5.0), line('c', 5.4, 8.2), line('d', 8.6, 11.4)].map(l => ({
  ...l,
  text: 'we run before the thunder calls',
  words: 'we run before the thunder calls'.split(' ').map((w, i) => ({ text: w, start: l.start + (i * (l.end - l.start)) / 6, end: l.start + ((i + 0.9) * (l.end - l.start)) / 6 })),
}));
const BARE = { ...MANIFEST, sections: [], audio: { src: '', duration: 12.5 } } as unknown as Manifest;

test('the shelf: glow-on, colour-cycle and smear-in (always dark) and new-look-per-line pass the picture cap', () => {
  assert.deepEqual(pictureProblems(() => 'dark', -0.5, 12.5), []);
  assert.deepEqual(pictureProblems(newLookPicture(SONG, {}, BARE), -0.5, 12.5), []);
  assert.deepEqual(pictureProblems(newLookPicture(SONG, { flip: true } as never, BARE), -0.5, 12.5), []);
});

// rumble is exempt from the cap (README, "The cap"): rebuilt from an approved video, its tone flips up to 5 times in
// one second on fast stretches (measured on the Aim song: 13 one-second windows over 3, 258 flips in 202 s)
test("the shelf: rumble's picture is a tone at every moment (exempt from the cap)", () => {
  const want = rumblePicture(SONG, RUMBLE_DEFAULTS, BARE);
  for (let t = -0.5; t < 12.5; t += 1 / 30) assert.equal(isPictureWant(want(t)), true);
});

// lookLayers and coverMotionAt, built from the real lookVideo.tsx and CoverBackdrop.tsx (esbuild, into a temp folder)
type Built = {
  lookLayers: (look: unknown) => { scene: { name: string }; name?: string; props?: Record<string, unknown> }[];
  coverMotionAt: (cover: unknown, frame: unknown, cutAt?: (t: number) => unknown) => { motion: Record<string, number>; blur: [number, number]; defocus: number };
  typeArtwork: (cover: unknown, subject: unknown, manifest: Manifest) => { src: string; over?: string } | undefined;
};
let built: Promise<Built> | undefined;
const engine = () =>
  (built ??= (async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'picture-test-'));
    const out = path.join(tmp, 'engine.mjs');
    const at = (f: string) => JSON.stringify(path.join(STUDIO, 'src', 'mediamake', f));
    await build({
      stdin: {
        contents: `export { lookLayers } from ${at('lookVideo.tsx')};\nexport { coverMotionAt } from ${at('CoverBackdrop.tsx')};\nexport { typeArtwork } from ${JSON.stringify(path.join(STUDIO, 'src', 'typokinetics', 'TypeScore.tsx'))};\n`,
        resolveDir: STUDIO,
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      jsx: 'automatic',
      outfile: out,
      logLevel: 'error',
      loader: { '.png': 'empty', '.css': 'empty' },
    });
    const mod = await import(pathToFileURL(out).href);
    fs.rmSync(tmp, { recursive: true, force: true });
    return mod as Built;
  })());
const lookLayersOf = async () => (await engine()).lookLayers;
const plainLayers = (layers: { scene: { name: string }; name?: string; props?: Record<string, unknown> }[]) =>
  layers.map(l => ({ scene: l.scene.name, name: l.name, props: l.props }));

test('lookLayers: one type layer without a subject, two with one (behind directly under the subject, front on top)', async () => {
  const lookLayers = await lookLayersOf();
  const fonts = { highlight: { font: 'A' }, sub: { font: 'B' } };
  const type = { default: 'kinetic' };
  const cover = { image: 'art.png', motion: 'still' };
  const wave = { kind: 'bars' };
  const overlay = { src: 'o.mp4' };

  const bare = { fonts, cover, wave, overlays: [overlay] };
  const typed = { ...bare, type };
  const before = plainLayers(lookLayers(bare));
  const after = plainLayers(lookLayers(typed));
  // a look with no type: the layers as they were (no type layers, no score on the picture's cover)
  assert.deepEqual(before.map(l => l.scene), ['CoverBackdrop', 'OverlayVideo', 'WaveformLayer']);
  assert.deepEqual(before[0].props, cover);
  assert.deepEqual(before[1].props, { ...overlay, cover });
  // with a type and no subject: the same layers, the picture's cover carrying the score for its cuts, then the
  // picture layer and one lyrics layer with every part (no `layer`) and the cover for the artwork
  assert.deepEqual(after.map(l => l.scene), ['CoverBackdrop', 'OverlayVideo', 'WaveformLayer', 'TypePicture', 'TypeScore']);
  assert.deepEqual(after[0].props, { ...cover, typeScore: type });
  assert.deepEqual(after[1].props, { ...overlay, cover: { ...cover, typeScore: type } });
  assert.deepEqual(after[2].props, before[2].props);
  const lyrics = after[4];
  assert.equal(lyrics.props?.layer, undefined);
  assert.equal(lyrics.props?.cover, cover);
  assert.deepEqual(Object.keys(lyrics.props ?? {}).sort(), ['colours', 'cover', 'fonts', 'region', 'score']);

  // a type with no cover: the picture's layers get just the score; a visualizer that had no cover still has none
  const viz = plainLayers(lookLayers({ fonts, type, wave: { kind: 'halo' } }));
  assert.deepEqual(viz[0].props, { typeScore: type });
  assert.equal(viz.find(l => l.scene === 'WaveformLayer')?.props?.cover, undefined);
  assert.ok(Object.hasOwn(viz.find(l => l.scene === 'TypeScore')!.props!, 'cover'));

  // with a subject: a behind layer directly under the subject, the top one in front
  const subject = { image: 'cut.png' };
  const withSubject = plainLayers(lookLayers({ ...typed, subject }));
  const names = withSubject.map(l => l.scene);
  assert.deepEqual(names, ['CoverBackdrop', 'OverlayVideo', 'TypeScore', 'Subject', 'WaveformLayer', 'TypePicture', 'TypeScore']);
  const [behind, front] = withSubject.filter(l => l.scene === 'TypeScore');
  assert.equal(behind.props?.layer, 'behind');
  assert.equal(front.props?.layer, 'front');
  assert.deepEqual({ ...behind.props, layer: 'front' }, front.props);
  assert.deepEqual(withSubject[3].props, { ...subject, cover: { ...cover, typeScore: type } });
  // without a type, a subject gets no type layers
  assert.deepEqual(plainLayers(lookLayers({ ...bare, subject })).map(l => l.scene), ['CoverBackdrop', 'OverlayVideo', 'Subject', 'WaveformLayer']);
});

// mm typo demo: a demo of an artwork style or a behind style works without hand edits
const DEMO = `import { TypeScore } from '@mediamake/engine/typokinetics';
const SLUG = 'typo-base';
const COVER: CoverBackdropProps = { image: 'cutout/plate.png' };
const SCORE: TypeScore = { default: 'comet-streak' };
const TypeScoreFor: SceneComponent = props => <TypeScore {...props} score={SCORE} region={REGION} />;
export default defineProject({
  id: SLUG,
  layers: [
    layer({ scene: Cover, at: 'all', props: COVER }),
    layer({
      scene: withCamera(ShakeSubject, CAMERA),
      at: 'all',
      name: 'subject (shakes in the chants)',
      props: { image: 'cutout/subject.png', cover: COVER },
    }),
    layer({
      scene: withCameraType(TypeScoreFor, CAMERA),
      at: 'all',
      props: {},
    }),
  ],
});
`;

test('repointDemo: the lyrics get the base COVER, and a base with a subject layer gets a lyrics layer behind it', () => {
  const out = repointDemo({ index: DEMO, manifest: '{}' }, { base: 'typo-base', slug: 'typo-x', id: 'x', picture: 'dark' });
  assert.match(out.index, /const TypeScoreFor: SceneComponent = props => <TypeScore \{\.\.\.props\} score=\{SCORE\} region=\{REGION\} cover=\{COVER\} subject=\{SUBJECT\} layer="front" \/>;/);
  assert.match(out.index, /const TypeScoreForBehind: SceneComponent = props => <TypeScore \{\.\.\.props\} score=\{SCORE\} region=\{REGION\} cover=\{COVER\} subject=\{SUBJECT\} layer="behind" \/>;/);
  const behind = out.index.indexOf('scene: withCameraType(TypeScoreForBehind');
  const subject = out.index.indexOf('scene: withCamera(ShakeSubject');
  assert.ok(behind > out.index.indexOf('scene: Cover') && behind < subject, 'the behind layer sits directly under the subject');
  assert.equal(out.index.slice(behind, subject).match(/layer\(\{/g)?.length ?? 0, 1);
  // the behind layer is in the lyrics layer's wrapper (the camera), the name swapped
  assert.match(out.index, /layer\(\{ scene: withCameraType\(TypeScoreForBehind, CAMERA\), at: 'all'/);
  // every layer that takes COVER gets it with the score, so a cut moves the picture
  assert.match(out.index, /layer\(\{ scene: Cover, at: 'all', props: \{ \.\.\.COVER, typeScore: SCORE \} \}\)/);
  // the subject's props, the score in its cover, become a const the subject layer and the lyrics share
  assert.match(out.index, /^const SUBJECT = \{ image: 'cutout\/subject.png', cover: \{ \.\.\.COVER, typeScore: SCORE \} \};\nexport default defineProject/m);
  assert.match(out.index, /name: 'subject \(shakes in the chants\)',\n      props: SUBJECT,\n/);
  assert.ok(parsesAsTsx(out.index));
  assert.equal(out.notes, undefined);
  assert.match(out.index, /^const COVER: CoverBackdropProps = \{ image: 'cutout\/plate.png' \};$/m);
  // a demo made this way is a base too: nothing is added twice
  const again = repointDemo({ index: out.index, manifest: '{}' }, { base: 'typo-x', slug: 'typo-y', id: 'y', picture: 'dark' });
  assert.equal(again.index.match(/scene: withCameraType\(TypeScoreForBehind/g)?.length, 1);
  assert.equal(again.index.match(/cover=\{COVER\}/g)?.length, 2);
  assert.equal(again.index.match(/subject=\{SUBJECT\}/g)?.length, 2);
  assert.equal(again.index.match(/const SUBJECT\b/g)?.length, 1);
  assert.equal(again.notes, undefined);
  assert.equal(again.index.match(/const TypeScoreForBehind/g)?.length, 1);
  assert.equal(again.index.match(/typeScore: SCORE/g)?.length, 2);
  // no COVER and no subject: the lyrics are left as they were
  const plain = repointDemo(
    { index: DEMO.replace(/const COVER[^\n]*\n/, '').replace(/props: COVER/, 'props: {}').replace(/name: 'subject[^']*'/, "name: 'cutout'"), manifest: '{}' },
    { base: 'typo-base', slug: 'typo-x', id: 'x', picture: 'dark' },
  );
  assert.match(plain.index, /score=\{SCORE\} region=\{REGION\} \/>;/);
  assert.doesNotMatch(plain.index, /Behind/);
});

test('lookLayers: a look with no type gives exactly the layers it gave before', async () => {
  const lookLayers = await lookLayersOf();
  const fonts = { highlight: { font: 'A' }, sub: { font: 'B' } };
  const cover = { image: 'art.png', motion: 'zoom-loop', jolt: { amount: 4 } };
  const halo = { kind: 'halo' };
  const bars = { kind: 'bars' };
  const back = { src: 'back.mp4' };
  const front = { src: 'front.mp4', front: true };
  const subject = { image: 'cut.png' };
  const title = { title: 'T', seconds: 4 };
  const texts = [{ from: 1, to: 2, text: 'hi' }];
  const look = { fonts, cover, wave: [halo, bars], overlays: [back, front], subject, title, texts };
  // the layers as lookLayers gave them before the picture contract, written out
  assert.deepEqual(plainLayers(lookLayers(look)), [
    { scene: 'CoverBackdrop', name: 'cover', props: cover },
    { scene: 'OverlayVideo', name: 'overlay 1', props: { ...back, cover } },
    { scene: 'WaveformLayer', name: 'wave', props: { ...halo, cover } },
    { scene: 'Subject', name: 'subject', props: { ...subject, cover } },
    { scene: 'OverlayVideo', name: 'overlay 2', props: { ...front, cover } },
    { scene: 'WaveformLayer', name: 'wave 2', props: bars },
    { scene: 'TrackTitle', name: 'title', props: { font: 'A', subFont: 'B', ...title } },
    { scene: 'OverlayText', name: 'text: hi', props: { text: 'hi' } },
  ]);
  // with no cover and no subject: the cover layer's props are {} and a visualizer has no cover
  assert.deepEqual(plainLayers(lookLayers({ fonts, wave: halo })), [
    { scene: 'CoverBackdrop', name: 'cover', props: {} },
    { scene: 'WaveformLayer', name: 'wave', props: { ...halo, cover: undefined } },
  ]);
});

// the artwork a style gets: the cover's still, and the cut-out subject's when it lies frame-aligned over it
const ART = {
  ...MANIFEST,
  assets: {
    'cutout/plate.png': 'https://h/plate.png',
    'cutout/subject.png': 'https://h/subject.png',
    'stage-1.png': 'https://h/stage-1.png',
    'stage-2.png': 'https://h/stage-2.png',
    'cut-1.png': 'https://h/cut-1.png',
    'cut-2.png': 'https://h/cut-2.png',
    'poster.mp4': 'https://h/poster.mp4',
  },
} as unknown as Manifest;

test('typeArtwork: no subject is { src } as before; a subject adds `over`; a subject that cannot lie frame-aligned gives none', async () => {
  const { typeArtwork } = await engine();
  const plate = { image: 'cutout/plate.png' };
  const subject = { image: 'cutout/subject.png' };
  // no subject: exactly what TypeScore gave before
  assert.deepEqual(typeArtwork(plate, undefined, ART), { src: 'https://h/plate.png' });
  assert.deepEqual(typeArtwork(undefined, undefined, ART), { src: 'https://h/plate.png' });
  assert.equal(typeArtwork({ image: 'poster.mp4' }, undefined, ART), undefined);
  // a subject: its cut-out over the cover's still (a URL kept as it is, an asset name resolved as the Subject does)
  assert.deepEqual(typeArtwork(plate, subject, ART), { src: 'https://h/plate.png', over: 'https://h/subject.png' });
  assert.deepEqual(typeArtwork(plate, { image: 'https://elsewhere/cut.png', depth: 0.3, tremor: { keys: [[0, 4]] } }, ART), {
    src: 'https://h/plate.png',
    over: 'https://elsewhere/cut.png',
  });
  // stages: the cover's first stage and the subject's first cut-out; a subject without stages keeps its one image
  const staged = { stages: { images: ['stage-1.png', 'stage-2.png'] } };
  assert.deepEqual(typeArtwork(staged, { image: 'cutout/subject.png', stages: ['cut-1.png', 'cut-2.png'] }, ART), {
    src: 'https://h/stage-1.png',
    over: 'https://h/cut-1.png',
  });
  assert.deepEqual(typeArtwork(staged, subject, ART), { src: 'https://h/stage-1.png', over: 'https://h/subject.png' });
  // a subject with stages over a cover without: the Subject draws its image, so the still is its image
  assert.deepEqual(typeArtwork(plate, { image: 'cutout/subject.png', stages: ['cut-1.png'] }, ART), {
    src: 'https://h/plate.png',
    over: 'https://h/subject.png',
  });
  // cannot be frame-aligned: a cover drawn 'contain' (letterboxed, while the cut-out fills the frame), a cut-out that
  // is a clip, no cut-out at all; and no cover still means no artwork at all
  assert.deepEqual(typeArtwork({ ...plate, fit: 'contain' }, subject, ART), { src: 'https://h/plate.png' });
  assert.deepEqual(typeArtwork(plate, { image: 'poster.mp4' }, ART), { src: 'https://h/plate.png' });
  assert.deepEqual(typeArtwork(plate, { image: '' }, ART), { src: 'https://h/plate.png' });
  assert.equal(typeArtwork({ image: 'poster.mp4' }, subject, ART), undefined);
});

test('lookLayers: the subject goes to the front and the behind lyrics layers, and nothing else changes', async () => {
  const lookLayers = await lookLayersOf();
  const fonts = { highlight: { font: 'A' }, sub: { font: 'B' } };
  const type = { default: 'kinetic' };
  const cover = { image: 'art.png', motion: 'still' };
  const subject = { image: 'cut.png', depth: 0.2 };
  const look = { fonts, cover, wave: { kind: 'bars' }, type, subject };
  const layers = plainLayers(lookLayers(look));
  const lyrics = layers.filter(l => l.scene === 'TypeScore');
  assert.equal(lyrics.length, 2);
  for (const l of lyrics) assert.equal(l.props?.subject, subject);
  // the rest of each lyrics layer's props, and every other layer, as before (written out)
  const rest = { score: type, region: undefined, fonts, colours: undefined, cover };
  assert.deepEqual(lyrics.map(({ props }) => ({ ...props, subject: undefined })), [
    { ...rest, layer: 'behind', subject: undefined },
    { ...rest, layer: 'front', subject: undefined },
  ]);
  assert.deepEqual(
    layers.filter(l => l.scene !== 'TypeScore'),
    [
      { scene: 'CoverBackdrop', name: 'cover', props: { ...cover, typeScore: type } },
      { scene: 'Subject', name: 'subject', props: { ...subject, cover: { ...cover, typeScore: type } } },
      { scene: 'WaveformLayer', name: 'wave', props: { kind: 'bars' } },
      { scene: 'TypePicture', name: 'picture turns with the lyrics', props: { score: type, picture: undefined } },
    ],
  );
  // with a type and no subject: one lyrics layer, with no `subject` key at all
  const one = plainLayers(lookLayers({ fonts, cover, type })).filter(l => l.scene === 'TypeScore');
  assert.equal(one.length, 1);
  assert.equal(Object.hasOwn(one[0].props!, 'subject'), false);
  // with a subject and no type: no lyrics layers
  assert.equal(plainLayers(lookLayers({ fonts, cover, subject })).filter(l => l.scene === 'TypeScore').length, 0);
});

test('coverMotionAt (what useCoverMotion runs each frame): no score is the camera as it is; a score with no cut changes nothing; a cut is taken in', async () => {
  const { coverMotionAt } = await engine();
  const manifest = { ...MANIFEST, lyrics: [line('v', 1, 3), line('c', 5, 7)], onsets: { kick: [[1.0, 1], [2.2, 0.9], [5.1, 1]] } } as unknown as Manifest;
  const frame = (t: number) => ({ width: 1920, height: 1080, fps: 30, t, pulse: 0.5, energy: 0.3, manifest });
  for (const cover of [{}, { motion: 'pan-loop', origin: '30% 60%', shake: 'auto', handheld: { amount: 6 } }, { jolt: { amount: 8, zoom: 0.05 } }]) {
    const noScore = typeCuts(undefined, manifest, STYLES);
    assert.equal(noScore, undefined);
    // the score's styles not loaded yet: no cut either
    assert.equal(typeCuts({ default: 'toned' }, manifest, null), undefined);
    const noCut = typeCuts({ default: 'toned', chorus: 'plain' }, manifest, STYLES);
    const cutting = typeCuts({ default: 'states' }, manifest, STYLES)!;
    for (let i = 0; i < 8 * 30; i++) {
      const t = i / 30;
      const bare = coverMotionAt(cover, frame(t));
      assert.deepEqual(coverMotionAt(cover, frame(t), noScore), bare, `no score, ${t}`);
      assert.deepEqual(coverMotionAt(cover, frame(t), noCut), bare, `a score with no cut, ${t}`);
      const cut = cutting(t);
      const withCut = coverMotionAt(cover, frame(t), cutting);
      if (!cut) assert.deepEqual(withCut, bare, `outside the cut, ${t}`);
      else {
        // the cut is the last lens: the camera's motion (its jolt included) scaled about the focus point
        assert.deepEqual(withCut.motion, cutMotion(bare.motion as never, cut, { width: 1920, height: 1080 }), `the cut, ${t}`);
        assert.deepEqual(withCut.blur, bare.blur);
      }
    }
    assert.ok(cutting(1.2) && !cutting(2.5), 'the test style cuts in the first half of its line only');
  }
});

// the lyrics layer's scene, read to the first comma at bracket depth 0, whatever shape the layer has; every result is
// checked by parsing it as TSX (esbuild), the same check repointDemo makes
const baseWith = (lyricsLayer: string) => `import { TypeScore } from '@mediamake/engine/typokinetics';
const SLUG = 'typo-base';
const COVER: CoverBackdropProps = { image: 'cutout/plate.png' };
const SCORE: TypeScore = { default: 'comet-streak' };
const TS: SceneComponent = props => <TypeScore {...props} score={SCORE} region={REGION} />;
export default defineProject({
  id: SLUG,
  layers: [
    layer({ scene: Cover, at: 'all', props: COVER }),
    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { image: 'cut.png', cover: COVER } }),
    ${lyricsLayer}
  ],
});
`;
const demoOf = (index: string) => repointDemo({ index, manifest: '{}' }, { base: 'typo-base', slug: 'typo-x', id: 'x', picture: 'dark' });
const BEHIND = (scene: string) => `layer({ scene: ${scene}, at: 'all', name: 'lyrics: the styles behind the cut-out (mm typo demo)', props: {} }),\n    layer({ scene: ShakeSubject`;

test('repointDemo: the behind layer takes the lyrics scene whole, on one line or several, nested commas and all', () => {
  const shapes: [string, string][] = [
    ["layer({\n      scene: withCameraType(TS, CAMERA, CHANTS, SHAKE),\n      at: 'all',\n      props: {},\n    }),", 'withCameraType(TSBehind, CAMERA, CHANTS, SHAKE)'],
    ["layer({ scene: TS, at: 'all', props: {} }),", 'TSBehind'],
    ["layer({ scene: withCameraType(TS, CAMERA, CHANTS, SHAKE), at: 'all', props: {} }),", 'withCameraType(TSBehind, CAMERA, CHANTS, SHAKE)'],
    [
      "layer({ scene: wrap(TS, { a: 1, b: [2, 3] }, (p, q) => ({ ...p, q }), 'x, y'), at: 'all', props: {} }),",
      "wrap(TSBehind, { a: 1, b: [2, 3] }, (p, q) => ({ ...p, q }), 'x, y')",
    ],
  ];
  for (const [layer, scene] of shapes) {
    const base = baseWith(layer);
    assert.ok(parsesAsTsx(base));
    const out = demoOf(base);
    assert.ok(out.index.includes(BEHIND(scene)), `${layer}\n---\n${out.index}`);
    assert.equal(out.index.match(/lyrics: the styles behind the cut-out/g)?.length, 1);
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.match(out.index, /const TSBehind: SceneComponent = props => <TypeScore \{\.\.\.props\} score=\{SCORE\} region=\{REGION\} cover=\{COVER\} subject=\{SUBJECT\} layer="behind" \/>;/);
    assert.equal(out.notes, undefined);
  }
});

test('repointDemo: a lyrics layer whose scene does not name the lyrics scene is left alone, with a note; no COVER, a note on cuts', () => {
  // the lyrics scene reaches its layer through the props, not the scene: nothing to copy behind
  const base = baseWith("layer({ scene: Wrapper, at: 'all', props: { inner: TS } }),");
  const unread = demoOf(base);
  assert.ok(parsesAsTsx(unread.index));
  assert.doesNotMatch(unread.index, /Behind/);
  assert.doesNotMatch(unread.index, /layer="front"/);
  assert.deepEqual(unread.notes, [NO_BEHIND_NOTE]);
  const noCover = demoOf(baseWith("layer({ scene: TS, at: 'all', props: {} }),").replace(/COVER/g, 'PLATE'));
  // no cover for the lyrics: no subject either (the cut-out lines up with the cover only)
  assert.deepEqual(noCover.notes, [NO_COVER_NOTE, NO_SUBJECT_NOTE]);
  assert.doesNotMatch(noCover.index, /subject=/);
  assert.doesNotMatch(noCover.index, /typeScore/);
  assert.ok(noCover.index.includes(BEHIND('TSBehind')));
  assert.ok(parsesAsTsx(noCover.index));
});

test('repointDemo: the scene read whole through comments, JSX text, generics and regular expressions; a name already taken is left out', () => {
  const shapes: [string, string][] = [
    ["layer({ scene: TS // a, b\n      , at: 'all', props: {} }),", 'TSBehind'],
    ["layer({ scene: p => <div><TS {...p} />a, b</div>, at: 'all', props: {} }),", 'p => <div><TSBehind {...p} />a, b</div>'],
    ["layer({ scene: wrap<TS, X>(TS), at: 'all', props: {} }),", 'wrap<TSBehind, X>(TSBehind)'],
    ["layer({ scene: pick(/\\)/, TS), at: 'all', props: {} }),", 'pick(/\\)/, TSBehind)'],
    ["layer({ scene: TS, // don't\n      at: 'all', props: {} }),", 'TSBehind'],
  ];
  for (const [layer, scene] of shapes) {
    const base = baseWith(layer);
    assert.ok(parsesAsTsx(base), layer);
    const out = demoOf(base);
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.ok(out.index.includes(BEHIND(scene)), `${layer}\n---\n${out.index}`);
    assert.equal(out.notes, undefined);
    // the lyrics layer itself is as it was
    assert.ok(out.index.includes(layer), layer);
  }
  // a const of the behind scene's name already there: no behind layer, a note, the cover step still done
  const taken = demoOf(baseWith("layer({ scene: TS, at: 'all', props: {} }),").replace('export default', 'const TSBehind = 1;\nexport default'));
  assert.ok(parsesAsTsx(taken.index));
  assert.doesNotMatch(taken.index, /layer\(\{ scene: TSBehind/);
  assert.doesNotMatch(taken.index, /layer="front"/);
  assert.deepEqual(taken.notes, [behindTakenNote('TS')]);
  assert.deepEqual(taken.notes, ['this base already has a TSBehind: no behind layer was added']);
  assert.match(taken.index, /props: \{ \.\.\.COVER, typeScore: SCORE \}/);
  // a base that does not parse as it comes: left as the command left it before, with no note
  const broken = baseWith("layer({ scene: withCameraType(TS, CAMERA, at: 'all', props: {} }),");
  assert.equal(parsesAsTsx(broken), false);
  const out = demoOf(broken);
  assert.doesNotMatch(out.index, /Behind|typeScore|layer="front"|cover=\{COVER\}/);
  assert.equal(out.notes, undefined);
});

test('repointDemo: only names looked up are renamed (keys, members and attributes named like the scene are kept); only a layer\'s own scene is read', () => {
  const shapes: [string, string][] = [
    ["layer({ scene: mk('TS', TS, TSX, obj.TS, {TS: 1}), at: 'all', props: {} }),", "mk('TS', TSBehind, TSX, obj.TS, {TS: 1})"],
    ["layer({ scene: mk({ TS }), at: 'all', props: {} }),", 'mk({ TS: TSBehind })'],
    ["layer({ scene: p => <TS {...p} TS={1} />, at: 'all', props: {} }),", 'p => <TSBehind {...p} TS={1} />'],
    // a layer before the lyrics layer whose props hold a `scene:` is not the lyrics layer
    [
      "layer({ scene: Holder, at: 'all', props: { scene: TS } }),\n    layer({ scene: withCameraType(TS, CAMERA), at: 'all', props: {} }),",
      'withCameraType(TSBehind, CAMERA)',
    ],
    // layers written as plain objects
    ["{ scene: Holder, at: 'all', props: { scene: TS } },\n    { scene: withCameraType(TS, CAMERA), at: 'all', props: {} },", 'withCameraType(TSBehind, CAMERA)'],
  ];
  for (const [layer, scene] of shapes) {
    const base = baseWith(layer);
    assert.ok(parsesAsTsx(base), layer);
    const out = demoOf(base);
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.ok(out.index.includes(BEHIND(scene)), `${layer}\n---\n${out.index}`);
    assert.equal(out.index.match(/lyrics: the styles behind the cut-out/g)?.length, 1);
    assert.equal(out.notes, undefined);
    assert.ok(out.index.includes(layer), layer);
  }
});

test('repointDemo: a scene that declares its own binding named like the lyrics scene is left alone, with the note', () => {
  for (const layer of [
    "layer({ scene: (TS) => <TS />, at: 'all', props: {} }),",
    "layer({ scene: wrap((TS: number) => TS), at: 'all', props: {} }),",
    "layer({ scene: wrap(({ TS }) => <TS />), at: 'all', props: {} }),",
  ]) {
    const base = baseWith(layer);
    assert.ok(parsesAsTsx(base), layer);
    const out = demoOf(base);
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.doesNotMatch(out.index, /Behind/);
    assert.doesNotMatch(out.index, /layer="front"/);
    assert.deepEqual(out.notes, [NO_BEHIND_NOTE]);
    assert.ok(out.index.includes(layer), layer);
  }
});

// the base's subject handed to the lyrics, so the styles' artwork has the cut-out over the plate
const withSubjectLayer = (subjectLayer: string) =>
  baseWith("layer({ scene: TS, at: 'all', props: {} }),").replace(
    "    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { image: 'cut.png', cover: COVER } }),",
    subjectLayer,
  );
const SCENE = (attrs: string, behind = false) =>
  `const TS${behind ? 'Behind' : ''}: SceneComponent = props => <TypeScore {...props} score={SCORE} region={REGION} ${attrs} layer="${behind ? 'behind' : 'front'}" />;`;

test('repointDemo: a subject layer with its cut-out in its props: the props become SUBJECT, shared by the layer and both lyrics scenes', () => {
  const layer = `    layer({
      scene: ShakeSubject,
      at: 'all',
      name: 'subject',
      props: {
        image: 'cut.png',
        cover: COVER,
        shake: { amplitude: 12 },
      },
    }),`;
  const out = demoOf(withSubjectLayer(layer));
  assert.ok(parsesAsTsx(out.index), out.index);
  assert.equal(out.notes, undefined);
  // hoisted as written (its indentation taken back to the top level), the score in its cover, before the project
  assert.ok(
    out.index.includes(`const SUBJECT = {
  image: 'cut.png',
  cover: { ...COVER, typeScore: SCORE },
  shake: { amplitude: 12 },
};
export default defineProject({`),
    out.index,
  );
  assert.ok(out.index.includes("      name: 'subject',\n      props: SUBJECT,\n    }),"), out.index);
  assert.ok(out.index.includes(SCENE('cover={COVER} subject={SUBJECT}')), out.index);
  assert.ok(out.index.includes(SCENE('cover={COVER} subject={SUBJECT}', true)), out.index);
  // a demo of a demo: nothing added twice
  const again = repointDemo({ index: out.index, manifest: '{}' }, { base: 'typo-x', slug: 'typo-y', id: 'y', picture: 'dark' });
  assert.equal(again.index.match(/const SUBJECT\b/g)?.length, 1);
  assert.equal(again.index.match(/subject=\{SUBJECT\}/g)?.length, 2);
  assert.equal(again.notes, undefined);
});

test('repointDemo: a subject layer whose props are a name gives that name; stages count as a cut-out', () => {
  const named = demoOf(
    withSubjectLayer("    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: CUT }),").replace('export default', "const CUT = { image: 'cut.png', cover: COVER };\nexport default"),
  );
  assert.ok(parsesAsTsx(named.index));
  assert.equal(named.notes, undefined);
  assert.doesNotMatch(named.index, /SUBJECT/);
  assert.ok(named.index.includes(SCENE('cover={COVER} subject={CUT}')), named.index);
  assert.ok(named.index.includes(SCENE('cover={COVER} subject={CUT}', true)), named.index);
  const staged = demoOf(withSubjectLayer("    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { stages: ['a.png', 'b.png'], cover: COVER } }),"));
  assert.ok(parsesAsTsx(staged.index));
  assert.equal(staged.notes, undefined);
  assert.match(staged.index, /^const SUBJECT = \{ stages: \['a.png', 'b.png'\], cover: \{ \.\.\.COVER, typeScore: SCORE \} \};$/m);
});

test('repointDemo: no subject layer, no subject and no note; one it cannot read, the note that the styles get the plate only', () => {
  const none = demoOf(withSubjectLayer("    layer({ scene: Glow, at: 'all', name: 'glow', props: { cover: COVER } }),"));
  assert.ok(parsesAsTsx(none.index));
  assert.equal(none.notes, undefined);
  assert.doesNotMatch(none.index, /subject=|SUBJECT|Behind/);
  assert.match(NO_SUBJECT_NOTE, /plate only/);
  for (const layer of [
    // props that do not name the cut-out
    "    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { cover: COVER } }),",
    // props built by a call
    "    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: make(COVER) }),",
    // no props at all
    "    layer({ scene: ShakeSubject, at: 'all', name: 'subject' }),",
  ]) {
    const out = demoOf(withSubjectLayer(layer));
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.deepEqual(out.notes, [NO_SUBJECT_NOTE], layer);
    assert.doesNotMatch(out.index, /subject=|SUBJECT/, layer);
    // the behind layer is still made
    assert.ok(out.index.includes(SCENE('cover={COVER}', true)), out.index);
  }
  // SUBJECT already taken by something else: left alone, with the note
  const taken = demoOf(withSubjectLayer(`    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { image: 'cut.png' } }),`).replace('export default', 'const SUBJECT = 1;\nexport default'));
  assert.ok(parsesAsTsx(taken.index));
  assert.deepEqual(taken.notes, [NO_SUBJECT_NOTE]);
  assert.doesNotMatch(taken.index, /subject=/);
});

test('repointDemo: a demo made before the subject step (front and behind lyrics already there) gets the subject on both', () => {
  const old = withSubjectLayer(
    "    layer({ scene: TSBehind, at: 'all', name: 'lyrics: the styles behind the cut-out (mm typo demo)', props: {} }),\n    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { image: 'cut.png', cover: { ...COVER, typeScore: SCORE } } }),",
  )
    .replace('region={REGION} />;', 'region={REGION} cover={COVER} layer="front" />;\n' + SCENE('cover={COVER}', true))
    .replace("props: COVER })", 'props: { ...COVER, typeScore: SCORE } })');
  assert.ok(parsesAsTsx(old), old);
  const out = demoOf(old);
  assert.ok(parsesAsTsx(out.index), out.index);
  assert.equal(out.notes, undefined);
  assert.ok(out.index.includes(SCENE('cover={COVER} subject={SUBJECT}')), out.index);
  assert.ok(out.index.includes(SCENE('cover={COVER} subject={SUBJECT}', true)), out.index);
  assert.equal(out.index.match(/typeScore: SCORE/g)?.length, 2);
});

test('repointDemo: a layer that looks like a subject layer but cannot be read (a name that is not a string, layers from a helper) gets the note', () => {
  for (const layer of [
    // the name is not a plain string
    "    layer({ scene: ShakeSubject, at: 'all', name: SUBJECT_NAME, props: { image: 'cut.png' } }),",
    "    layer({ scene: ShakeSubject, at: 'all', name: `subject ${1}`, props: { image: 'cut.png' } }),",
    // layers spread from a helper
    '    ...subjectLayers(PLATE),',
  ]) {
    const base = withSubjectLayer(layer);
    assert.ok(parsesAsTsx(base), layer);
    const out = demoOf(base);
    assert.ok(parsesAsTsx(out.index), out.index);
    assert.deepEqual(out.notes, [NO_SUBJECT_NOTE], layer);
    // the file as the command leaves it with no subject step: the layer as it was, no SUBJECT, no subject=, no behind
    assert.ok(out.index.includes(layer), out.index);
    assert.doesNotMatch(out.index, /SUBJECT\b(?!_NAME)|subject=|Behind/);
    assert.ok(out.index.includes('const TS: SceneComponent = props => <TypeScore {...props} score={SCORE} region={REGION} cover={COVER} />;'), out.index);
  }
});

test('repointDemo: a layers list inside a function is not hoisted from (her props could use its locals): the note, the file unchanged', () => {
  const local = withSubjectLayer("    layer({ scene: ShakeSubject, at: 'all', name: 'subject', props: { image: cut, cover: COVER } }),").replace(
    /export default defineProject\(\{([\s\S]*)\}\);\n$/,
    (_, body) => `const make = (cut: string) => defineProject({${body}});\nexport default make('cut.png');\n`,
  );
  assert.ok(parsesAsTsx(local), local);
  assert.match(local, /const make = \(cut: string\) => defineProject/);
  const out = demoOf(local);
  assert.ok(parsesAsTsx(out.index), out.index);
  assert.ok(out.notes?.includes(NO_SUBJECT_NOTE), JSON.stringify(out.notes));
  assert.doesNotMatch(out.index, /SUBJECT|subject=/);
  assert.ok(out.index.includes("props: { image: cut, cover: { ...COVER, typeScore: SCORE } }"), out.index);
});
