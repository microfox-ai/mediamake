import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEngine, missingGenerated } from '../../../../tools/typokinetics.mjs';
import { compileProject } from '../remotion-editor/compile';
import { memorySource } from '../remotion-editor/memory-source';
import type { ProjectSource } from '../remotion-editor/source';
import { hostedSource, loadEngineIndex, type EngineIndex } from './hosted-source';

const here = path.dirname(fileURLToPath(import.meta.url));
const realStudio = path.resolve(here, '../../../studio');

const tempDir = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
const put = (dir: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
};
const listAll = (dir: string, prefix = ''): string[] =>
  fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listAll(dir, rel) : [rel];
  });

const makeStudio = () => {
  const dir = tempDir('studio');
  put(dir, {
    'engine.json': JSON.stringify({ name: '@mediamake/engine', version: '1.2.3' }),
    'src/a.ts': 'export const a = 1;',
    'src/a.test.ts': 'throw new Error("a test");',
    'src/notes.md': '# notes',
    'src/deep/b.tsx': 'export const b = 2;',
    'catalog/c.json': '{"c":3}',
    'src/gen/.inputs.json': '{"a":"hash"}',
    'src/.hidden/d.ts': 'export const d = 4;',
    'projects/x/video/index.tsx': 'export default {};',
  });
  return dir;
};

test('buildEngine: copies src, catalog and engine.json, leaves out tests, notes, dot-files, dot-folders and projects', () => {
  const studio = makeStudio();
  const out = tempDir('engine-out');
  const built = buildEngine(studio, out);
  const files = listAll(path.join(out, built.id)).sort();
  assert.deepEqual(files, ['catalog/c.json', 'engine.json', 'src/a.ts', 'src/deep/b.tsx']);
  const index = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
  assert.equal(index.schema, 'mediamake.engine-files/v1');
  assert.equal(index.id, built.id);
  assert.equal(index.version, '1.2.3');
  assert.deepEqual(Object.keys(index.files).sort(), files);
  assert.equal(index.files['src/a.ts'], 'export const a = 1;'.length);
  assert.equal(built.files, 4);
  assert.equal(built.bytes, Object.values<number>(index.files).reduce((a, b) => a + b, 0));
  fs.rmSync(studio, { recursive: true });
  fs.rmSync(out, { recursive: true });
});

test('buildEngine: the same files give the same id, a changed file a new one, old folders are removed', () => {
  const studio = makeStudio();
  const out = tempDir('engine-out');
  const first = buildEngine(studio, out);
  assert.equal(buildEngine(studio, out).id, first.id);
  fs.writeFileSync(path.join(studio, 'src/a.ts'), 'export const a = 2;');
  const second = buildEngine(studio, out);
  assert.notEqual(second.id, first.id);
  assert.deepEqual(fs.readdirSync(out).sort(), ['index.json', second.id].sort());
  fs.rmSync(studio, { recursive: true });
  fs.rmSync(out, { recursive: true });
});

test('buildEngine: a link in src is not followed', t => {
  const studio = makeStudio();
  const outside = tempDir('outside');
  put(outside, { 'secret.ts': 'export const secret = 1;' });
  try {
    fs.symlinkSync(path.join(outside, 'secret.ts'), path.join(studio, 'src/link.ts'));
  } catch {
    fs.rmSync(studio, { recursive: true });
    fs.rmSync(outside, { recursive: true });
    t.skip('this platform cannot make a symlink');
    return;
  }
  const out = tempDir('engine-out');
  const built = buildEngine(studio, out);
  assert.ok(!fs.existsSync(path.join(out, built.id, 'src/link.ts')));
  const index = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
  assert.ok(!('src/link.ts' in index.files));
  for (const dir of [studio, outside, out]) fs.rmSync(dir, { recursive: true });
});

test('buildEngine: a generated file it needs that is missing stops it, naming the file, and nothing is written', () => {
  const studio = makeStudio();
  const out = tempDir('engine-out');
  put(studio, { 'src/mediamake/presets.json': '{}' });
  const needs = ['src/mediamake/presets.json', 'src/mediamake/html-text.ts'];
  assert.throws(() => buildEngine(studio, out, { needs }), { message: missingGenerated('src/mediamake/html-text.ts') });
  assert.match(missingGenerated('src/mediamake/html-text.ts'), /^src\/mediamake\/html-text\.ts is missing/);
  assert.deepEqual(fs.readdirSync(out), []);
  put(studio, { 'src/mediamake/html-text.ts': 'export const h = 1;' });
  assert.ok(buildEngine(studio, out, { needs }).files > 0);
  fs.rmSync(studio, { recursive: true });
  fs.rmSync(out, { recursive: true });
});

test('buildEngine: a studio with no engine files stops', () => {
  const studio = tempDir('studio');
  const out = tempDir('engine-out');
  assert.throws(() => buildEngine(studio, out), /no engine files/i);
  fs.rmSync(studio, { recursive: true });
  fs.rmSync(out, { recursive: true });
});

test('buildEngine: the real studio gives the shelf, the kit and engine.json, and nothing outside src, catalog or engine.json', () => {
  const out = tempDir('engine-real');
  try {
    const built = buildEngine(realStudio, out);
    const files = listAll(path.join(out, built.id));
    for (const needed of ['src/typokinetics/registry.ts', 'src/kit/index.ts', 'engine.json']) {
      assert.ok(files.includes(needed), `${needed} is written`);
    }
    for (const file of files) {
      assert.ok(/^(src\/|catalog\/|engine\.json$)/.test(file), `${file} is outside src, catalog and engine.json`);
      assert.ok(!file.endsWith('.test.ts'), `${file} is a test`);
    }
    assert.ok(built.files > 100);
  } finally {
    fs.rmSync(out, { recursive: true });
  }
});

const index: EngineIndex = {
  schema: 'mediamake.engine-files/v1',
  id: 'abc123def456',
  version: '1.0.0',
  files: {
    'src/kit/index.ts': 10,
    'src/kit/ProjectVideo.tsx': 10,
    'src/my file.ts': 5,
  },
};

const fakeSite = (texts: Record<string, string>) => {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(String(url));
    const text = texts[String(url)];
    return text === undefined ? new Response('', { status: 404 }) : new Response(text);
  }) as unknown as typeof fetch;
  return { urls, fetcher };
};

test('hostedSource: lists the index, reads files with one request each under <base>/<id>/', async () => {
  const site = fakeSite({
    'https://x.test/engine/abc123def456/src/kit/index.ts': 'one',
    'https://x.test/engine/abc123def456/src/my%20file.ts': 'two',
  });
  const source = hostedSource(index, 'https://x.test/engine', site.fetcher);
  assert.deepEqual(await source.listProjects(), []);
  const listed = await source.listFiles('any');
  assert.deepEqual(listed.map(f => f.path).sort(), Object.keys(index.files).sort());
  assert.ok(listed.every(f => f.mtime === 0));
  const read = await source.readTexts(['src/kit/index.ts', 'src/my file.ts', 'src/nope.ts']);
  assert.deepEqual(read, { 'src/kit/index.ts': 'one', 'src/my file.ts': 'two', 'src/nope.ts': null });
  assert.equal(site.urls.length, 2, 'a path the index lacks is not asked for');
  assert.ok(site.urls.every(u => u.startsWith('https://x.test/engine/abc123def456/')));
  await assert.rejects(source.writeText('src/a.ts', 'x'), /can't be changed/);
  assert.equal(source.assetUrl('https://a.test/x.png'), 'https://a.test/x.png');
  assert.equal(source.assetUrl('blob:abc'), 'blob:abc');
  assert.equal(source.assetUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA');
});

test('loadEngineIndex: the index, or null when the site has none', async () => {
  const site = fakeSite({ 'https://x.test/engine/index.json': JSON.stringify(index) });
  assert.deepEqual(await loadEngineIndex('https://x.test/engine', site.fetcher), index);
  assert.equal(await loadEngineIndex('https://y.test/engine', fakeSite({}).fetcher), null);
});

test('compileProject: the site\'s engine and an in-memory project compile together', async () => {
  const engineFiles = {
    'src/kit/index.ts': `export const makeProjectVideo = () => null; export const layerKeys = () => [];`,
    'src/kit/ProjectVideo.tsx': `export const ProjectVideo = () => null;`,
  };
  const base = 'https://x.test/engine';
  const site = fakeSite(
    Object.fromEntries(Object.entries(engineFiles).map(([p, t]) => [`${base}/abc123def456/${p}`, t])),
  );
  const hosted = hostedSource(
    { ...index, files: Object.fromEntries(Object.entries(engineFiles).map(([p, t]) => [p, t.length])) },
    base,
    site.fetcher,
  );
  const project = memorySource({ 'projects/demo/video/index.tsx': `export default { layers: [] };` });
  const isProject = (p: string) => p.startsWith('projects/');
  const combined: ProjectSource = {
    ...hosted,
    listProjects: project.listProjects,
    async listFiles(slug) {
      return [...(await project.listFiles(slug)), ...(await hosted.listFiles(slug))];
    },
    async readTexts(paths) {
      return {
        ...(await project.readTexts(paths.filter(isProject))),
        ...(await hosted.readTexts(paths.filter(p => !isProject(p)))),
      };
    },
  };
  const compiled = await compileProject(combined, 'demo');
  assert.deepEqual((compiled.project as unknown as { layers: unknown[] }).layers, []);
  assert.ok(site.urls.length >= 2);
});
