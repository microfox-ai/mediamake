import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileStorage } from '@/lib/server/storage/file';
import { as, rmDir, tmpDir } from './helpers';
import { createProject } from '@/lib/server/services/projects';
import { createNode } from '@/lib/server/services/nodes';
import { readDocument, saveDocument } from '@/lib/server/services/documents';
import { listRevisions } from '@/lib/server/services/revisions';
import { replaceInProject, buildMatcher } from '@/lib/server/services/replace';
import { exportProject, importProject, readZip, writeZip } from '@/lib/server/services/exchange';

let dir: string; let storage: FileStorage;
beforeAll(() => { dir = tmpDir(); storage = new FileStorage(dir); });
afterAll(() => rmDir(dir));

async function setup(user: string, template = 'blank') {
  const ctx = as(storage, user);
  const p = await createProject(ctx, { name: 'P', template });
  const doc = async (path: string, content: string) => createNode(ctx, p.id, { path, kind: 'doc', content });
  return { ctx, p, doc };
}

describe('search and replace', () => {
  it('previews without writing, then applies, with one revision per changed document', async () => {
    const { ctx, p, doc } = await setup('r1');
    const a = await doc('a.md', 'Mara walked.\nMara ran.\n'); await doc('b.md', 'No match here.'); const c = await doc('c.md', 'mara again');
    const pre = await replaceInProject(ctx, p.id, { find: 'Mara', replace: 'Nora', apply: false });
    expect(pre.totalMatches).toBe(3); expect(pre.documents.map((d) => d.path).sort()).toEqual(['a.md', 'c.md']);
    expect(pre.documents[0].status).toBe('preview');
    expect((await readDocument(ctx, p.id, a.id)).content).toBe('Mara walked.\nMara ran.\n'); // untouched
    const done = await replaceInProject(ctx, p.id, { find: 'Mara', replace: 'Nora', apply: true });
    expect(done.documents.every((d) => d.status === 'changed')).toBe(true);
    expect((await readDocument(ctx, p.id, a.id)).content).toBe('Nora walked.\nNora ran.\n');
    expect((await readDocument(ctx, p.id, c.id)).content).toBe('Nora again'); // case-insensitive by default
    expect((await listRevisions(ctx, p.id, a.id)).length).toBeGreaterThanOrEqual(2); // history keeps the text before
  });

  it('honours case, whole word, Unicode and treats the text literally', async () => {
    const { ctx, p, doc } = await setup('r2');
    const d = await doc('x.md', 'Cat cat concat café Café $& (a+b)');
    await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', caseSensitive: true, wholeWord: true, apply: true });
    expect((await readDocument(ctx, p.id, d.id)).content).toBe('Cat dog concat café Café $& (a+b)');
    await replaceInProject(ctx, p.id, { find: 'café', replace: 'tea', wholeWord: true, apply: true });
    await replaceInProject(ctx, p.id, { find: '(a+b)', replace: '$&$&', apply: true });
    expect((await readDocument(ctx, p.id, d.id)).content).toBe('Cat dog concat tea tea $& $&$&');
    expect(buildMatcher('a.b', false, false).test('axb')).toBe(false); // a dot is a dot, not "any character"
  });

  it('can be limited to chosen documents and rejects an empty or oversized find', async () => {
    const { ctx, p, doc } = await setup('r3');
    const a = await doc('a.md', 'x'); const b = await doc('b.md', 'x');
    await replaceInProject(ctx, p.id, { find: 'x', replace: 'y', nodeIds: [a.id], apply: true });
    expect((await readDocument(ctx, p.id, a.id)).content).toBe('y'); expect((await readDocument(ctx, p.id, b.id)).content).toBe('x');
    await expect(replaceInProject(ctx, p.id, { find: '', replace: 'y', apply: true })).rejects.toThrow();
    await expect(replaceInProject(ctx, p.id, { find: 'x'.repeat(201), replace: 'y', apply: false })).rejects.toThrow();
  });

  it("never touches another user's project", async () => {
    const mine = await setup('r4'); await mine.doc('a.md', 'secret');
    const other = as(storage, 'r4-other');
    await expect(replaceInProject(other, mine.p.id, { find: 'secret', replace: 'x', apply: true })).rejects.toThrow();
    expect((await readDocument(mine.ctx, mine.p.id, (await mine.doc('b.md', 'z')).id)).content).toBe('z');
  });

  it('refuses to make a document larger than the limit and reports it instead of failing the rest', async () => {
    const { ctx, p, doc } = await setup('r5');
    const bigText = ('x' + 'y'.repeat(399)).repeat(4900); // 1.96 MB, 4900 matches
    const big = await doc('big.md', bigText); const small = await doc('small.md', 'x');
    const r = await replaceInProject(ctx, p.id, { find: 'x', replace: 'z'.repeat(100), apply: true }); // would grow past 2 MB
    expect(r.documents.find((d) => d.path === 'big.md')!.status).toBe('too_large');
    expect(r.documents.find((d) => d.path === 'small.md')!.status).toBe('changed');
    expect((await readDocument(ctx, p.id, big.id)).content).toBe(bigText); // left exactly as it was
    expect((await readDocument(ctx, p.id, small.id)).content).toBe('z'.repeat(100));
  });
});

describe('export and import', () => {
  it('round-trips a project: documents byte for byte, folders, settings and the final mark', async () => {
    const { ctx, p, doc } = await setup('x1', 'album');
    const v1 = await doc('Albums/Album 1/Songs/Harbor Song/Variation 1.md', 'Verse one\r\nthe sea — wide ünï\r\n');
    await doc('Albums/Album 1/Songs/Harbor Song/Variation 2.md', 'Verse two');
    await createNode(ctx, p.id, { path: 'Empty folder', kind: 'folder' });
    await storage.updateNodeMeta(ctx.principal.id, p.id, v1.id, { final: true });
    const { filename, zip } = await exportProject(ctx, p.id);
    expect(filename).toBe('P.zip');
    const names = readZip(zip).map((e) => e.name);
    expect(names).toContain('.writepad/project.json'); expect(names).toContain('Albums/Album 1/Songs/Harbor Song/Variation 1.md');

    const into = as(storage, 'x1-new');
    const r = await importProject(into, zip, 'Copy');
    expect(r.skipped).toEqual([]); expect(r.project.name).toBe('Copy'); expect(r.project.settings).toEqual(p.settings);
    const tree = await storage.listNodesWithContent('x1-new', r.project.id);
    expect(tree.find((n) => n.path === 'Albums/Album 1/Songs/Harbor Song/Variation 1.md')!.content).toBe('Verse one\r\nthe sea — wide ünï\r\n');
    expect(tree.find((n) => n.path === 'Albums/Album 1/Songs/Harbor Song/Variation 1.md')!.final).toBe(true);
    expect(tree.some((n) => n.path === 'Empty folder' && n.kind === 'folder')).toBe(true);
  });

  it('imports a plain folder of Markdown files (no manifest) and reports what it skipped', async () => {
    const zip = writeZip([{ name: 'notes/one.md', data: Buffer.from('# One') }, { name: 'notes/pic.png', data: Buffer.from([1, 2, 3]) }, { name: 'two.md', data: Buffer.from('\uFEFFTwo') }]);
    const ctx = as(storage, 'x2');
    const r = await importProject(ctx, zip);
    expect(r.documents).toBe(2); expect(r.skipped).toEqual([{ name: 'notes/pic.png', reason: 'not a Markdown file' }]);
    const two = (await storage.listNodesWithContent('x2', r.project.id)).find((n) => n.path === 'two.md')!;
    expect(two.content).toBe('Two'); // BOM dropped
  });

  it('does not trust paths inside a zip: traversal, absolute and reserved names are skipped, never written', async () => {
    const zip = writeZip(['../evil.md', '/abs.md', 'C:\\x.md', 'a/../../b.md', 'con.md', 'ok.md'].map((n) => ({ name: n, data: Buffer.from('x') })));
    const ctx = as(storage, 'x3');
    const r = await importProject(ctx, zip);
    expect(r.documents).toBe(1); expect(r.skipped.length).toBe(5);
    expect((await storage.listNodesWithContent('x3', r.project.id)).map((n) => n.path)).toEqual(['ok.md']);
  });

  it('rejects a damaged, encrypted-looking, oversized or bomb-like zip without creating a project', async () => {
    const ctx = as(storage, 'x4');
    await expect(importProject(ctx, Buffer.from('not a zip'))).rejects.toThrow(/ZIP/i);
    const good = writeZip([{ name: 'a.md', data: Buffer.from('hello hello hello') }]);
    const broken = Buffer.from(good); broken[40] ^= 0xff; // corrupt the data: CRC no longer matches
    await expect(importProject(ctx, broken)).rejects.toThrow();
    // too large when unpacked, announced honestly
    await expect(importProject(ctx, writeZip([{ name: 'a.md', data: Buffer.alloc(3_000_000, 'a') }]))).rejects.toThrow(/too large/i);
    // a bomb: the header lies that the file is tiny, the data inflates to 3 MB
    const lie = writeZip([{ name: 'a.md', data: Buffer.alloc(3_000_000, 'a') }]);
    const cd = lie.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); lie.writeUInt32LE(10, cd + 24);
    await expect(importProject(ctx, lie)).rejects.toThrow(/damaged|too large/i);
    const many = writeZip(Array.from({ length: 1002 }, (_, i) => ({ name: `f${i}.md`, data: Buffer.from('x') })));
    await expect(importProject(ctx, many)).rejects.toThrow(/Too many/);
    expect(await storage.listProjects('x4')).toEqual([]);
  });

  it('cannot export or overwrite another user\'s project', async () => {
    const mine = await setup('x5'); await mine.doc('a.md', 'private');
    await expect(exportProject(as(storage, 'x5-other'), mine.p.id)).rejects.toThrow();
    const before = (await storage.listProjects('x5')).length;
    await importProject(as(storage, 'x5-other'), (await exportProject(mine.ctx, mine.p.id)).zip);
    expect((await storage.listProjects('x5')).length).toBe(before); // an import only ever makes a new project for the importer
  });
});
