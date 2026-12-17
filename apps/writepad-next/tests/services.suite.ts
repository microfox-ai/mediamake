import { describe, expect, it } from 'vitest';
import type { Storage } from '@/lib/server/storage/types';
import { createProject, deleteProject, getTree, listProjects } from '@/lib/server/services/projects';
import { createNode, deleteNode, duplicateNode, moveNode } from '@/lib/server/services/nodes';
import { readDocument, restoreRevision, saveDocument } from '@/lib/server/services/documents';
import { compareRevisions, createRevision, listRevisions } from '@/lib/server/services/revisions';
import { searchProject } from '@/lib/server/services/search';
import { AppError } from '@/lib/server/errors';
import { as } from './helpers';

const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof AppError ? e.code : `other:${(e as Error).message}`));

export function servicesSuite(name: string, getStorage: () => Storage) {
  describe(`services on ${name}`, () => {
    const alice = () => as(getStorage(), 'alice');
    const bob = () => as(getStorage(), 'bob');

    it('answers a ping (the readiness probe)', async () => { await expect(getStorage().ping()).resolves.toBeUndefined(); });

    it('countNodes and getNodesByPathKeys read only what they are asked for, per owner', async () => {
      const p = await createProject(alice(), { name: 'Scoped reads', template: 'blank' });
      await createNode(alice(), p.id, { path: 'A/B/c.md', kind: 'doc' });
      const st = getStorage();
      const total = (await getTree(alice(), p.id)).nodes.length;
      expect(await st.countNodes('alice', p.id)).toBe(total);
      expect(await st.countNodes('bob', p.id)).toBe(0); // another owner sees nothing
      const hit = await st.getNodesByPathKeys('alice', p.id, ['a', 'a/b', 'nope']);
      expect(hit.map((n) => n.path).sort()).toEqual(['A', 'A/B']);
      expect(hit.every((n) => !('content' in n))).toBe(true);
      expect(await st.getNodesByPathKeys('bob', p.id, ['a'])).toEqual([]);
      expect(await st.getNodesByPathKeys('alice', p.id, [])).toEqual([]);
    });

    it('creating a node does not list the whole project (cost follows depth, not project size)', async () => {
      const p = await createProject(alice(), { name: 'Big', template: 'blank' });
      for (let i = 0; i < 30; i++) await createNode(alice(), p.id, { path: `Many/f${i}.md`, kind: 'doc' });
      const st = getStorage();
      const orig = st.listNodes.bind(st); let listed = 0; st.listNodes = (...a: Parameters<typeof orig>) => { listed++; return orig(...a); };
      try {
        await createNode(alice(), p.id, { path: 'Many/Deep/er/x.md', kind: 'doc' });
        expect(listed).toBe(0);
        expect(await code(createNode(alice(), p.id, { path: 'Many/f1.md/inside.md', kind: 'doc' }))).toBe('parent_is_document'); // still enforced
      } finally { st.listNodes = orig; }
    });

    it('creates projects from templates and lists them per owner', async () => {
      const p = await createProject(alice(), { name: 'My Novel', template: 'novel' });
      const tree = await getTree(alice(), p.id);
      const paths = tree.nodes.map((n) => n.path);
      expect(paths).toContain('Books/Book 1/Arcs/Arc 1/Chapter 1.md');
      expect(paths).toContain('Prose/Style.md');
      expect(tree.nodes.find((n) => n.path === 'World')?.contextRole).toBe('world');
      const album = await createProject(alice(), { name: 'Album', template: 'album' });
      expect((await getTree(alice(), album.id)).nodes.map((n) => n.path)).toContain('Albums/Album 1/Songs/Song 1/Variation 2.md');
      expect((await listProjects(alice())).map((x) => x.id)).toEqual(expect.arrayContaining([p.id, album.id]));
      expect(await listProjects(bob())).toEqual([]);
    });

    it('supports arbitrary nesting (30 levels) with no structural rules', async () => {
      const p = await createProject(alice(), { name: 'Deep' });
      const deep = Array.from({ length: 30 }, (_, i) => `level ${i + 1}`).join('/') + '/leaf.md';
      await createNode(alice(), p.id, { path: deep, kind: 'doc', content: 'x' });
      const nodes = (await getTree(alice(), p.id)).nodes;
      expect(nodes.filter((n) => n.kind === 'folder')).toHaveLength(30);
      expect(await code(createNode(alice(), p.id, { path: Array(70).fill('a').join('/') + '/x.md', kind: 'doc' }))).toBe('bad_path');
    });

    it('rejects traversal and other bad paths, and non-.md documents', async () => {
      const p = await createProject(alice(), { name: 'Paths' });
      for (const bad of ['../x.md', '/abs.md', 'a/../../b.md', 'C:/x.md', 'a\\b.md', 'CON.md', 'a//b.md', 'x/ .md ']) {
        expect(await code(createNode(alice(), p.id, { path: bad, kind: 'doc' })), bad).toBe('bad_path');
      }
      expect(await code(createNode(alice(), p.id, { path: 'notes.txt', kind: 'doc' }))).toBe('bad_path');
    });

    it('treats names case-insensitively and rejects duplicates', async () => {
      const p = await createProject(alice(), { name: 'Dupes' });
      await createNode(alice(), p.id, { path: 'Chapter 1.md', kind: 'doc' });
      expect(await code(createNode(alice(), p.id, { path: 'chapter 1.MD', kind: 'doc' }))).toBe('exists');
      expect(await code(createNode(alice(), p.id, { path: 'Chapter 1.md/inner.md', kind: 'doc' }))).toBe('parent_is_document');
    });

    it('validates node types and roles against the project settings (data, not code)', async () => {
      const p = await createProject(alice(), { name: 'Types', template: 'novel' });
      expect(await code(createNode(alice(), p.id, { path: 'x', kind: 'folder', type: 'spaceship' }))).toBe('unknown_type');
      expect(await code(createNode(alice(), p.id, { path: 'x', kind: 'folder', contextRole: 'nope' }))).toBe('unknown_role');
      expect(await code(createNode(alice(), p.id, { path: 'x', kind: 'folder', type: 'arc', contextRole: 'world' }))).toBe('ok');
    });

    it('moves and renames folders with everything inside, refusing collisions', async () => {
      const p = await createProject(alice(), { name: 'Move', template: 'novel' });
      await moveNode(alice(), p.id, 'Books/Book 1', 'Books/Volume One');
      const paths = (await getTree(alice(), p.id)).nodes.map((n) => n.path);
      expect(paths).toContain('Books/Volume One/Arcs/Arc 1/Chapter 2.md');
      expect(paths.some((x) => x.startsWith('Books/Book 1'))).toBe(false);
      expect(await code(moveNode(alice(), p.id, 'Books', 'Books/Volume One/inside'))).toBe('bad_move');
      expect(await code(moveNode(alice(), p.id, 'Prose/Tone.md', 'Prose/Style.md'))).toBe('exists');
      expect(await code(moveNode(alice(), p.id, 'Prose/Tone.md', 'Prose/Tone.txt'))).toBe('bad_path');
      await moveNode(alice(), p.id, 'Prose/Tone.md', 'Elsewhere/New/Tone.md'); // creates missing parents
      expect((await getTree(alice(), p.id)).nodes.map((n) => n.path)).toContain('Elsewhere/New');
    });

    it('deletes a subtree, duplicates documents, and finds text', async () => {
      const p = await createProject(alice(), { name: 'Del', template: 'novel' });
      const tree = await getTree(alice(), p.id);
      const ch = tree.nodes.find((n) => n.path.endsWith('Chapter 1.md'))!;
      const doc = await readDocument(alice(), p.id, ch.id);
      await saveDocument(alice(), p.id, ch.id, { content: '# Chapter 1\n\nThe lighthouse keeper woke early.\n', baseVersion: doc.version });
      expect((await searchProject(alice(), p.id, 'LIGHTHOUSE')).map((h) => h.path)).toEqual([ch.path]);
      const copy = await duplicateNode(alice(), p.id, ch.id);
      expect(copy.path).toBe('Books/Book 1/Arcs/Arc 1/Chapter 1 (copy).md');
      expect(copy.content).toContain('lighthouse');
      expect((await deleteNode(alice(), p.id, 'Books')).deleted).toBeGreaterThan(3);
      expect((await getTree(alice(), p.id)).nodes.some((n) => n.path.startsWith('Books'))).toBe(false);
    });

    it('blocks every cross-user action: another owner\'s ids act like missing ones', async () => {
      const p = await createProject(alice(), { name: 'Private', template: 'novel' });
      const node = (await getTree(alice(), p.id)).nodes.find((n) => n.kind === 'doc')!;
      const v = (await readDocument(alice(), p.id, node.id)).version;
      expect(await code(getTree(bob(), p.id))).toBe('not_found');
      expect(await code(readDocument(bob(), p.id, node.id))).toBe('not_found');
      expect(await code(saveDocument(bob(), p.id, node.id, { content: 'pwned', baseVersion: v }))).toBe('not_found');
      expect(await code(createNode(bob(), p.id, { path: 'evil.md', kind: 'doc' }))).toBe('not_found');
      expect(await code(deleteNode(bob(), p.id, node.path))).toBe('not_found');
      expect(await code(moveNode(bob(), p.id, node.path, 'stolen.md'))).toBe('not_found');
      expect(await code(searchProject(bob(), p.id, 'a'))).toBe('not_found');
      expect(await code(listRevisions(bob(), p.id, node.id))).toBe('not_found');
      expect(await code(deleteProject(bob(), p.id))).toBe('not_found');
      // bob's own project must not let him reach alice's node id either
      const bp = await createProject(bob(), { name: 'Bob' });
      expect(await code(readDocument(bob(), bp.id, node.id))).toBe('not_found');
      expect((await readDocument(alice(), p.id, node.id)).content).not.toContain('pwned');
    });

    it('refuses stale writes, merges independent edits, and reports real conflicts', async () => {
      const p = await createProject(alice(), { name: 'Concurrency' });
      const n = await createNode(alice(), p.id, { path: 'story.md', kind: 'doc', content: 'one\ntwo\nthree\nfour\nfive\n' });
      // two editors both start from version 1
      const first = await saveDocument(alice(), p.id, n.id, { content: 'ONE\ntwo\nthree\nfour\nfive\n', baseVersion: 1 });
      expect(first.node.version).toBe(2);
      const second = await saveDocument(alice(), p.id, n.id, { content: 'one\ntwo\nthree\nfour\nFIVE\n', baseVersion: 1 });
      expect(second.merged).toBe(true);
      expect(second.node.content).toBe('ONE\ntwo\nthree\nfour\nFIVE\n');
      // now a real conflict on the same line
      const err = await saveDocument(alice(), p.id, n.id, { content: 'ONE\ntwo\nthree\nfour\nfive!\n', baseVersion: 2 }).catch((e) => e as AppError);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('version_conflict');
      expect(((err as AppError).details as { currentContent: string }).currentContent).toBe('ONE\ntwo\nthree\nfour\nFIVE\n');
      expect((await readDocument(alice(), p.id, n.id)).content).toBe('ONE\ntwo\nthree\nfour\nFIVE\n'); // untouched
    });

    it('is safe under concurrent saves: exactly one wins per version', async () => {
      const p = await createProject(alice(), { name: 'Race' });
      const n = await createNode(alice(), p.id, { path: 'r.md', kind: 'doc', content: 'a\n' });
      const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => saveDocument(alice(), p.id, n.id, { content: `writer ${i}\n`, baseVersion: 1 })));
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const final = await readDocument(alice(), p.id, n.id);
      expect(ok).toBe(1);
      expect(final.version).toBe(2);
      expect(final.content).toMatch(/^writer \d\n$/);
    });

    it('keeps history on every save, collapses autosaves, and restore never destroys history', async () => {
      const p = await createProject(alice(), { name: 'History' });
      const n = await createNode(alice(), p.id, { path: 'h.md', kind: 'doc', content: 'v1\n' });
      let v = 1;
      for (const text of ['v2 a\n', 'v2 ab\n', 'v2 abc\n']) v = (await saveDocument(alice(), p.id, n.id, { content: text, baseVersion: v, kind: 'autosave' })).node.version;
      let revs = await listRevisions(alice(), p.id, n.id);
      expect(revs).toHaveLength(2); // "Created" + one collapsed autosave burst
      v = (await saveDocument(alice(), p.id, n.id, { content: 'v3 manual\n', baseVersion: v, kind: 'save' })).node.version;
      revs = await listRevisions(alice(), p.id, n.id);
      expect(revs).toHaveLength(3);
      const created = revs[revs.length - 1];
      const restored = await restoreRevision(alice(), p.id, n.id, created.id, v);
      expect(restored.node.content).toBe('v1\n');
      expect(restored.node.version).toBe(v + 1);
      const after = await listRevisions(alice(), p.id, n.id);
      expect(after.length).toBeGreaterThan(revs.length);
      expect(after.some((r) => r.id === created.id)).toBe(true); // history intact
      const named = await createRevision(alice(), p.id, n.id, { label: 'Final' }, { kind: 'human', name: 'alice' });
      expect(named.label).toBe('Final');
      const cmp = await compareRevisions(alice(), p.id, n.id, revs[0].id, 'current');
      expect(cmp.hunks.length).toBeGreaterThan(0);
    });

    it('records who wrote each revision (human vs agent) and rejects oversize or NUL content', async () => {
      const p = await createProject(alice(), { name: 'Authors' });
      const n = await createNode(alice(), p.id, { path: 'a.md', kind: 'doc', content: 'x\n' });
      const agent = as(getStorage(), 'alice', 'token');
      await saveDocument(agent, p.id, n.id, { content: 'by agent\n', baseVersion: 1, agentName: 'claude-mcp' });
      const revs = await listRevisions(alice(), p.id, n.id);
      expect(revs[0].author).toEqual({ kind: 'agent', name: 'claude-mcp' });
      expect(await code(saveDocument(alice(), p.id, n.id, { content: 'a\u0000b', baseVersion: 2 }))).toBe('bad_content');
      expect(await code(saveDocument(alice(), p.id, n.id, { content: 'x'.repeat(2_000_001), baseVersion: 2 }))).toBe('too_large');
    });
  });
}
