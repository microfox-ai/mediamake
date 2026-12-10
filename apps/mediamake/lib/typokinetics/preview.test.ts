import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { memorySource } from '../remotion-editor/memory-source';
import type { ProjectSource } from '../remotion-editor/source';
import type { ProjectDefinition } from '../remotion-editor/types';
import { compilePreview, overlaySource, pictureOf, PREVIEW_SLUG, previewEntry, scoreEdits, withEngine } from './preview';
import type { PreviewInputJson } from './types';

const here = path.dirname(fileURLToPath(import.meta.url));
const realStudio = path.resolve(here, '../../../studio');

const input: PreviewInputJson = {
  id: 'preview',
  width: 480,
  height: 270,
  fps: 30,
  picture: 'dark',
  score: { default: 'kinetic' },
  audio: false,
};

test('withEngine: projects from the workspace, the rest from the engine, writes through the workspace', async () => {
  const engine = memorySource({ 'src/kit/index.ts': 'kit', 'projects/a/manifest.json': 'not this one' });
  const workspace = memorySource({ 'projects/a/manifest.json': '{"slug":"a"}', 'src/kit/index.ts': 'not this one' });
  const both = withEngine(engine, workspace);
  assert.deepEqual(await both.readTexts(['projects/a/manifest.json', 'src/kit/index.ts', 'src/none.ts']), {
    'projects/a/manifest.json': '{"slug":"a"}',
    'src/kit/index.ts': 'kit',
    'src/none.ts': null,
  });
  assert.deepEqual(engine.reads, ['src/kit/index.ts', 'src/none.ts']);
  assert.deepEqual(workspace.reads, ['projects/a/manifest.json']);
  const listed = (await both.listFiles('a')).map(f => f.path).sort();
  assert.deepEqual(listed, ['projects/a/manifest.json', 'src/kit/index.ts']);
  await both.writeText('projects/a/video/type.json', '{}');
  assert.equal(workspace.files['projects/a/video/type.json'], '{}');
  assert.equal(engine.files['projects/a/video/type.json'], undefined);
  assert.equal(both.kind, workspace.kind);
  assert.equal(both.label, workspace.label);
  assert.equal(both.prepare, undefined, 'a method the workspace lacks stays missing');
});

test('withEngine: the workspace\'s own methods (projects, media, swaps, prepare) are passed on', async () => {
  const calls: string[] = [];
  const workspace: ProjectSource = {
    ...memorySource({}),
    label: 'My folder',
    async listProjects() {
      return [{ slug: 'a', hasManifest: true, hasEdits: false, modified: 1 }];
    },
    assetUrl: p => `blob:${p}`,
    async prepare(slug) {
      calls.push(`prepare ${slug}`);
    },
    dispose() {
      calls.push('dispose');
    },
    async listMedia() {
      return [{ path: 'a/input/cover.jpg', kind: 'image', size: 1 }];
    },
  };
  const both = withEngine(memorySource({}), workspace);
  assert.deepEqual((await both.listProjects()).map(p => p.slug), ['a']);
  assert.equal(both.assetUrl('a/input/cover.jpg'), 'blob:a/input/cover.jpg');
  await both.prepare?.('a');
  both.dispose?.();
  assert.deepEqual(calls, ['prepare a', 'dispose']);
  assert.equal((await both.listMedia!('a')).length, 1);
  assert.equal(both.writeSwap, undefined);
});

test('overlaySource: lists and reads its own files first, passes the others through', async () => {
  const inner = memorySource({ 'src/kit/index.ts': 'kit', 'projects/x/video/index.tsx': 'old' });
  const over = overlaySource(inner, { 'projects/x/video/index.tsx': 'new' }, { 'x/cover.jpg': 'blob:cover' });
  const listed = await over.listFiles('x');
  assert.deepEqual(listed.map(f => f.path).sort(), ['projects/x/video/index.tsx', 'src/kit/index.ts']);
  assert.deepEqual(await over.readTexts(['projects/x/video/index.tsx', 'src/kit/index.ts']), {
    'projects/x/video/index.tsx': 'new',
    'src/kit/index.ts': 'kit',
  });
  assert.deepEqual(inner.reads, ['src/kit/index.ts'], 'its own file is not asked of the inner source');
  assert.equal(over.assetUrl('x/cover.jpg'), 'blob:cover');
  assert.equal(over.assetUrl('x/other.jpg'), 'x/other.jpg');
  await over.writeText('projects/x/video/type.json', '{}');
  assert.equal(inner.files['projects/x/video/type.json'], '{}');
});

test('overlaySource: a changed text has a new modified time, the same text the same one', async () => {
  const inner = memorySource({});
  const mtime = async (text: string) =>
    (await overlaySource(inner, { 'projects/x/video/index.tsx': text }).listFiles('x'))[0].mtime;
  assert.equal(await mtime('a'), await mtime('a'));
  assert.notEqual(await mtime('a'), await mtime('b'));
});

test('previewEntry: imports the shelf\'s preview, and its input round-trips', () => {
  const text = previewEntry({ ...input, region: { x: 1, y: 2, width: 3, height: 4 } });
  assert.match(text, /@mediamake\/engine\/typokinetics\/preview/);
  assert.match(text, /export \{ shelf \}/);
  const json = text.match(/previewProject\((.*)\)/)?.[1];
  assert.ok(json);
  assert.deepEqual(JSON.parse(json), { ...input, region: { x: 1, y: 2, width: 3, height: 4 } });
});

test('scoreEdits: the score on every layer that plays it, the region on the type ones, the cover\'s copy too', () => {
  const score = { default: 'kinetic', chorus: 'slam' };
  const region = { x: 0, y: 0, width: 10, height: 10 };
  const all = {
    layerKeys: { backdrop: 'backdrop', behind: 'type-behind', subject: 'subject', picture: 'type-picture', type: 'type' },
  };
  const edits = scoreEdits(all, score, region);
  assert.deepEqual(edits.props, {
    backdrop: { typeScore: score },
    'type-behind': { score, region, 'cover.typeScore': score },
    subject: { 'cover.typeScore': score },
    'type-picture': { score },
    type: { score, region, 'cover.typeScore': score },
  });
  assert.deepEqual(edits.elements, {});

  const plain = { layerKeys: { backdrop: 'backdrop', behind: undefined, subject: undefined, picture: 'type-picture', type: 'type' } };
  assert.deepEqual(scoreEdits(plain, score).props, {
    backdrop: { typeScore: score },
    'type-picture': { score },
    type: { score, 'cover.typeScore': score },
  });
});

const Scene = () => null;
const projectWith = (layers: { name?: string; props?: Record<string, unknown> }[]): ProjectDefinition => ({
  id: 'p',
  fps: 30,
  width: 1920,
  height: 1080,
  layers: layers.map(l => ({ scene: Scene, at: 'all', ...l })),
});

test('pictureOf: the cover and the subject by their layers\' names', () => {
  const cover = { src: 'p/input/cover.jpg', zoom: 1.1 };
  const project = projectWith([
    { name: 'cover', props: cover },
    { name: 'subject glow', props: { strength: 2 } },
    { name: 'subject (shakes in the chants)', props: { image: 'p/input/subject.png', shake: 3, cover } },
    { name: 'subject late', props: { image: 'p/input/other.png' } },
  ]);
  assert.deepEqual(pictureOf(project), { cover, subject: { image: 'p/input/subject.png', shake: 3 } });
});

test('pictureOf: a project with neither, or with nameless layers, gives {}', () => {
  assert.deepEqual(pictureOf(projectWith([{ name: 'lyrics', props: { a: 1 } }])), {});
  assert.deepEqual(pictureOf(projectWith([{ props: { image: 'x.png' } }, {}])), {});
  assert.deepEqual(pictureOf(projectWith([])), {});
  assert.deepEqual(pictureOf({ layers: undefined } as unknown as ProjectDefinition), {});
});

// the real studio's files from disk, as the site serves them
const listAll = (dir: string, prefix: string): string[] =>
  fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap(entry => {
    const rel = `${prefix}/${entry.name}`;
    return entry.isDirectory() ? listAll(dir, rel) : [rel];
  });
const studioSource = (): ProjectSource => ({
  ...memorySource({}),
  async listFiles() {
    return [...listAll(realStudio, 'src'), ...listAll(realStudio, 'catalog'), 'engine.json'].map(p => ({ path: p, mtime: 0 }));
  },
  async readTexts(paths) {
    return Object.fromEntries(
      paths.map(p => [p, fs.existsSync(path.join(realStudio, p)) ? fs.readFileSync(path.join(realStudio, p), 'utf8') : null]),
    );
  },
});

test('compilePreview: the real studio\'s preview compiles, its styles stay lazy', async () => {
  const preview = await compilePreview(studioSource(), input);
  assert.equal(preview.layerKeys.backdrop, 'backdrop');
  assert.equal(preview.layerKeys.picture, 'type-picture');
  assert.equal(preview.layerKeys.type, 'type');
  assert.equal(preview.layerKeys.subject, undefined);
  assert.equal(preview.layerKeys.behind, undefined);
  assert.ok(preview.shelf.TYPOKINETIC_IDS.length >= 74, `${preview.shelf.TYPOKINETIC_IDS.length} styles`);
  assert.equal(typeof preview.shelf.splitByScore, 'function');
  assert.equal(typeof preview.Video, 'function');
  assert.deepEqual([preview.width, preview.height, preview.fps], [480, 270, 30]);
  assert.ok(`projects/${PREVIEW_SLUG}/video/index.tsx` in preview.files);
  const styleFiles = Object.keys(preview.files).filter(f => f.startsWith('src/typokinetics/'));
  assert.ok(styleFiles.length < 30, `${styleFiles.length} files of the shelf compiled`);
});

test('compilePreview: loadStyles fetches the styles a score names, from the same code the video runs; an unknown id rejects', async () => {
  const preview = await compilePreview(studioSource(), input);
  const before = Object.keys(preview.files).filter(f => f.startsWith('src/typokinetics/soft-fade/')).length;
  assert.equal(before, 0, 'not fetched before it is asked for');
  const styles = await preview.loadStyles(['soft-fade']);
  assert.deepEqual(Object.keys(styles), ['soft-fade']);
  assert.ok(Object.keys(preview.files).some(f => f.startsWith('src/typokinetics/soft-fade/')), 'its files are watched once fetched');
  await assert.rejects(preview.loadStyles(['no-such-style']), /No typokinetic "no-such-style"/);
});
