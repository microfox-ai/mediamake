import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileStorage } from '@/lib/server/storage/file';
import { as, rmDir, tmpDir } from './helpers';
import { createProject } from '@/lib/server/services/projects';
import { createNode } from '@/lib/server/services/nodes';
import { readDocument } from '@/lib/server/services/documents';
import { listRevisions } from '@/lib/server/services/revisions';
import { replaceInProject, buildMatcher, REPLACE_LIMITS } from '@/lib/server/services/replace';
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

describe('search and replace: limits, samples and statuses (pinned by mutation testing)', () => {
  const codeOf = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e as { code: string }).code);

  it('accepts inputs exactly at each limit and rejects one past it, with the right error', async () => {
    const { ctx, p, doc } = await setup('lim1'); await doc('a.md', 'x');
    const run = (find: string, replace: string) => codeOf(replaceInProject(ctx, p.id, { find, replace, apply: false }));
    expect(await run('', 'y')).toBe('empty_find');
    expect(await run('x'.repeat(REPLACE_LIMITS.findChars), 'y')).toBe('ok');
    expect(await run('x'.repeat(REPLACE_LIMITS.findChars + 1), 'y')).toBe('find_too_long');
    expect(await run('x', 'y'.repeat(REPLACE_LIMITS.replaceChars))).toBe('ok');
    expect(await run('x', 'y'.repeat(REPLACE_LIMITS.replaceChars + 1))).toBe('replace_too_long');
    expect(await run('x', 'a\u0000b')).toBe('bad_content');
    await expect(replaceInProject(ctx, p.id, { find: '', replace: 'y', apply: false })).rejects.toThrow('Enter the text to find');
    await expect(replaceInProject(ctx, p.id, { find: 'x'.repeat(201), replace: 'y', apply: false })).rejects.toThrow('too long');
  });

  it('shows up to 3 changed lines per document, with 1-based line numbers, trimmed and cut at 200 characters', async () => {
    const { ctx, p, doc } = await setup('smp');
    await doc('s.md', ['  alpha cat  ', 'plain', 'cat two', 'cat three', 'cat four ' + 'z'.repeat(300)].join('\n'));
    const r = await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', apply: false });
    const d = r.documents[0];
    expect(d.count).toBe(4);
    expect(d.samples).toHaveLength(3);
    expect(d.samples.map((x) => x.line)).toEqual([1, 3, 4]);
    expect(d.samples[0]).toEqual({ line: 1, before: 'alpha cat', after: 'alpha dog' });
    const long = (await replaceInProject(ctx, p.id, { find: 'four', replace: 'FOUR', apply: false })).documents[0].samples[0];
    expect(long.line).toBe(5); expect(long.before.length).toBe(200); expect(long.after.length).toBe(200);
  });

  it('counts CRLF and LF files by line, and gives no line samples when the replacement adds line breaks', async () => {
    const { ctx, p, doc } = await setup('crlf');
    await doc('w.md', 'one cat\r\ntwo\r\nthree cat');
    const same = (await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', apply: false })).documents[0];
    expect(same.samples.map((x) => x.line)).toEqual([1, 3]);
    const split = (await replaceInProject(ctx, p.id, { find: 'cat', replace: 'a\nb', apply: false })).documents[0];
    expect(split.count).toBe(2); expect(split.samples).toEqual([]);
  });

  it('limits to the chosen documents only', async () => {
    const { ctx, p, doc } = await setup('only');
    const a = await doc('a.md', 'cat'); await doc('b.md', 'cat');
    const r = await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', apply: false, nodeIds: [a.id] });
    expect(r.documents.map((d) => d.path)).toEqual(['a.md']);
    expect(r.totalMatches).toBe(1);
  });

  it('stops at the match cap: exactly the cap is fine, one more is reported as truncated, and nothing partial is applied', async () => {
    const { ctx, p, doc } = await setup('cap');
    const d1 = await doc('cap.md', 'qzx '.repeat(REPLACE_LIMITS.matches)); // a token the seeded README cannot contain
    const ok = await replaceInProject(ctx, p.id, { find: 'qzx', replace: 'b', apply: false });
    expect(ok.truncated).toBe(false); expect(ok.totalMatches).toBe(REPLACE_LIMITS.matches);
    await doc('one-more.md', 'qzx');
    const over = await replaceInProject(ctx, p.id, { find: 'qzx', replace: 'b', apply: true });
    expect(over.truncated).toBe(true);
    expect(over.totalMatches).toBe(REPLACE_LIMITS.matches); // the second file would have crossed the cap, so it is left out
    expect((await readDocument(ctx, p.id, d1.id)).content).toBe('b '.repeat(REPLACE_LIMITS.matches));
  });

  it('stops at the document cap', async () => {
    const { ctx, p } = await setup('docs');
    const now = new Date().toISOString();
    const rows = Array.from({ length: REPLACE_LIMITS.documents + 1 }, (_, i) => ({ id: `doc_cap${i}`, projectId: p.id, ownerId: 'docs', path: `f${i}.md`, pathKey: `f${i}.md`, kind: 'doc' as const, type: null, contextRole: null, content: 'cat', hash: 'h', version: 1, createdAt: now, updatedAt: now }));
    const real = storage.listNodesWithContent.bind(storage);
    storage.listNodesWithContent = async () => rows; // 501 matching documents without writing 501 files
    try {
      const r = await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', apply: false });
      expect(r.documents).toHaveLength(REPLACE_LIMITS.documents);
      expect(r.truncated).toBe(true);
    } finally { storage.listNodesWithContent = real; }
  });

  it('reports a document that changed after it was read as a conflict and leaves the newer text alone', async () => {
    const { ctx, p, doc } = await setup('race');
    const a = await doc('a.md', 'cat one');
    const real = storage.listNodesWithContent.bind(storage);
    storage.listNodesWithContent = async (...args: Parameters<typeof real>) => {
      const rows = await real(...args); // the replace has now "read" version 1 ...
      await storage.saveContent('race', p.id, a.id, 1, { content: 'cat one, edited by someone else', hash: 'h2', updatedAt: new Date().toISOString() }); // ... and a writer gets in first
      return rows;
    };
    try {
      const r = await replaceInProject(ctx, p.id, { find: 'cat', replace: 'dog', apply: true });
      expect(r.documents[0].status).toBe('conflict');
    } finally { storage.listNodesWithContent = real; }
    expect((await readDocument(ctx, p.id, a.id)).content).toBe('cat one, edited by someone else');
  });

  it('matches case-insensitively by default and as a whole word on request', () => {
    expect('Cat cat CAT'.match(buildMatcher('cat', false, false))).toHaveLength(3);
    expect('Cat cat CAT'.match(buildMatcher('cat', true, false))).toHaveLength(1);
    expect('cat concat cat-s'.match(buildMatcher('cat', false, true))).toHaveLength(2);
  });
});
