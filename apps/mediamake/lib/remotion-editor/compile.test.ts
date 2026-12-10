import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transform } from 'sucrase';
import { CompileError, compileProject } from './compile';
import { splitLazy } from './lazy';
import { memorySource } from './memory-source';

// a project whose shelf names its styles with import(), as apps/studio/src/typokinetics/registry.ts does
const project = () =>
  memorySource({
    'projects/demo/video/index.tsx': `
      import { shelf } from '../../../src/shelf/registry';
      export const extra = 42;
      export default { layers: [], shelf };`,
    'src/kit/index.ts': `
      export const makeProjectVideo = () => null;
      export const layerKeys = () => [];`,
    'src/kit/ProjectVideo.tsx': `export const ProjectVideo = () => null;`,
    'src/shelf/registry.ts': `
      export const shelf = {
        a: () => import('./a/index.tsx'),
        missing: () => import('./missing/index.tsx'),
        broken: () => import("./broken"),
        throws: () => import('./throws'),
        glyphs: () => import('./glyphs.json'),
      };`,
    'src/shelf/a/index.tsx': `
      import { helper } from './helper';
      export const name = 'a';
      export default function A() { return helper; }`,
    'src/shelf/a/helper.ts': `export const helper = 'from a helper';`,
    'src/shelf/broken.ts': `export const = ;`,
    'src/shelf/throws.ts': `
      import { helper } from './a/helper';
      throw new Error('style failed ' + helper);`,
    'src/shelf/glyphs.json': `{ "A": [1, 2] }`,
  });

type Shelf = Record<string, () => Promise<Record<string, unknown>>>;
const shelfOf = (compiled: Awaited<ReturnType<typeof compileProject>>) =>
  (compiled.project as unknown as { shelf: Shelf }).shelf;

test('splitLazy: sucrase output for import() becomes __lazy, plain requires stay', () => {
  const { code } = transform(
    `import b from './b';
     export const one = () => import('./one/index.tsx');
     export const two = () => import("./two.json");
     export default b;`,
    { transforms: ['typescript', 'jsx', 'imports'], production: true, disableESTransforms: true, filePath: 'x.tsx' },
  );
  const out = splitLazy(code);
  assert.deepEqual(out.lazy, ['./one/index.tsx', './two.json']);
  assert.match(out.code, /__lazy\("\.\/one\/index\.tsx"\)/);
  assert.match(out.code, /__lazy\("\.\/two\.json"\)/);
  assert.match(out.code, /require\('\.\/b'\)/);
  assert.doesNotMatch(out.code, /require\(['"]\.\/(one|two)/);
});

test('compileProject: a file reached only through import() is not read at compile time', async () => {
  const src = project();
  await compileProject(src, 'demo');
  assert.ok(src.reads.includes('src/shelf/registry.ts'));
  assert.ok(!src.reads.includes('src/shelf/a/index.tsx'));
  assert.ok(!src.reads.includes('src/shelf/a/helper.ts'));
  assert.ok(!src.reads.includes('src/shelf/glyphs.json'));
});

test('compileProject: calling the import reads and runs that file once, and adds it to compiled.files', async () => {
  const src = project();
  const compiled = await compileProject(src, 'demo');
  assert.equal(compiled.files['src/shelf/a/index.tsx'], undefined);
  const [first, second] = await Promise.all([shelfOf(compiled).a(), shelfOf(compiled).a()]);
  assert.equal(first, second);
  assert.equal((first.default as () => string)(), 'from a helper');
  assert.equal(first.name, 'a');
  assert.equal(await shelfOf(compiled).a(), first);
  assert.equal(src.reads.filter(p => p === 'src/shelf/a/index.tsx').length, 1);
  // its own imports came with it, when it was called
  assert.equal(src.reads.filter(p => p === 'src/shelf/a/helper.ts').length, 1);
  assert.equal(compiled.files['src/shelf/a/index.tsx'], 1);
  assert.equal(compiled.files['src/shelf/a/helper.ts'], 1);
});

test('compileProject: a lazy file that is missing rejects with a CompileError naming it; the project still compiled', async () => {
  const compiled = await compileProject(project(), 'demo');
  assert.ok(compiled.project.layers);
  await assert.rejects(shelfOf(compiled).missing(), (e: unknown) => {
    assert.ok(e instanceof CompileError);
    assert.match(e.message, /missing\/index\.tsx/);
    return true;
  });
  await assert.rejects(shelfOf(compiled).broken(), (e: unknown) => {
    assert.ok(e instanceof CompileError);
    assert.equal(e.file, 'src/shelf/broken.ts');
    return true;
  });
  // the others still load
  assert.equal((await shelfOf(compiled).a()).name, 'a');
});

test("compileProject: entry holds the entry file's other exports", async () => {
  const compiled = await compileProject(project(), 'demo');
  assert.equal(compiled.entry.extra, 42);
  assert.equal(compiled.entry.default, compiled.project);
});

test('compileProject: a lazy .json file resolves to { default: <the parsed JSON> }', async () => {
  const compiled = await compileProject(project(), 'demo');
  assert.deepEqual(await shelfOf(compiled).glyphs(), { default: { A: [1, 2] } });
});

test('compileProject: a lazy file whose code throws rejects, and it and its helper are still watched', async () => {
  const compiled = await compileProject(project(), 'demo');
  await assert.rejects(shelfOf(compiled).throws(), (e: unknown) => {
    assert.ok(e instanceof CompileError);
    assert.equal(e.file, 'src/shelf/throws.ts');
    assert.match(e.message, /style failed from a helper/);
    return true;
  });
  assert.equal(compiled.files['src/shelf/throws.ts'], 1);
  assert.equal(compiled.files['src/shelf/a/helper.ts'], 1);
});
