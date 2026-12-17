import type { Ctx } from '../ctx';
import { invalid } from '../errors';
import type { Author } from '../types';
import { getNodeMeta } from './nodes';
import { createRevision } from './revisions';

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/**
 * Variations are the documents that sit side by side in one folder (Variation 1.md, Variation 2.md, Final.md...).
 * Marking one as final clears the mark on its siblings, so a folder has at most one, and snapshots it as a revision
 * named "Final" so that exact text can always be found again. Unmarking only removes the mark; history is untouched.
 */
export async function setFinal(ctx: Ctx, projectId: string, nodeId: string, final: boolean, author: Author) {
  const node = await getNodeMeta(ctx, projectId, nodeId);
  if (node.kind !== 'doc') throw invalid('not_document', 'Only a document can be marked final');
  const owner = ctx.principal.id;
  const dir = dirOf(node.path);
  if (final) {
    for (const s of await ctx.storage.listNodes(owner, projectId)) {
      if (s.kind === 'doc' && s.id !== node.id && s.final && dirOf(s.path) === dir) await ctx.storage.updateNodeMeta(owner, projectId, s.id, { final: false });
    }
  }
  const updated = await ctx.storage.updateNodeMeta(owner, projectId, node.id, { final });
  if (final) await createRevision(ctx, projectId, node.id, { label: 'Final', note: 'Marked as the final variation' }, author);
  return updated!;
}

/** Compares the current text of two documents of the same project (for two variations side by side). */
export async function compareDocuments(ctx: Ctx, projectId: string, aId: string, bId: string) {
  const a = await getNodeMeta(ctx, projectId, aId);
  const b = await getNodeMeta(ctx, projectId, bId);
  if (a.kind !== 'doc' || b.kind !== 'doc') throw invalid('not_document', 'Only documents can be compared');
  return {
    a: { id: a.id, path: a.path, version: a.version }, b: { id: b.id, path: b.path, version: b.version },
    hunks: ctx.core.lineDiff(a.content, b.content), words: ctx.core.wordDiff(a.content, b.content),
  };
}
