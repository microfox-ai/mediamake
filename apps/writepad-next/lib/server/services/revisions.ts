import type { Ctx } from '../ctx';
import { newId } from '../ctx';
import { notFound } from '../errors';
import { LIMITS } from '../limits';
import type { Author, NodeRec, RevisionRec } from '../types';
import { getNodeMeta } from './nodes';

const AUTOSAVE_WINDOW_MS = 5 * 60_000;

/**
 * History rule: a revision is a snapshot of a document right after a save.
 * Autosaves by the same author within 5 minutes of the first one update that one
 * snapshot in place (so typing does not create thousands of rows). Everything
 * else (manual saves, named versions, other authors, a new burst) gets its own
 * snapshot. The state before a burst always lives in an older, untouched snapshot,
 * so no save ever destroys the previous version.
 */
export async function recordRevision(ctx: Ctx, node: NodeRec, author: Author, kind: 'autosave' | 'save', note = '') {
  const owner = ctx.principal.id;
  const latest = await ctx.storage.latestRevision(owner, node.projectId, node.id);
  const now = ctx.now();
  if (kind === 'autosave' && latest?.auto && latest.author.kind === author.kind && latest.author.name === author.name && now.getTime() - Date.parse(latest.createdAt) < AUTOSAVE_WINDOW_MS) {
    await ctx.storage.replaceRevision(owner, node.projectId, latest.id, { version: node.version, content: node.content, hash: node.hash, author });
    return latest.id;
  }
  if (latest && latest.hash === node.hash && kind === 'save') return latest.id;
  const rev: RevisionRec = {
    id: newId('rev'), projectId: node.projectId, ownerId: owner, nodeId: node.id, path: node.path, version: node.version,
    content: node.content, hash: node.hash, author, note, label: null, auto: kind === 'autosave', createdAt: now.toISOString(),
  };
  await ctx.storage.insertRevision(rev);
  return rev.id;
}

export async function listRevisions(ctx: Ctx, projectId: string, nodeId: string) {
  await getNodeMeta(ctx, projectId, nodeId);
  return (await ctx.storage.listRevisions(ctx.principal.id, projectId, nodeId)).slice(0, LIMITS.revisionsReturned);
}

export async function getRevision(ctx: Ctx, projectId: string, nodeId: string, revisionId: string) {
  await getNodeMeta(ctx, projectId, nodeId);
  const r = await ctx.storage.getRevision(ctx.principal.id, projectId, revisionId);
  if (!r || r.nodeId !== nodeId) throw notFound('Revision not found');
  return r;
}

/** A manual, named snapshot of the document as it is now (e.g. "Final"). */
export async function createRevision(ctx: Ctx, projectId: string, nodeId: string, input: { label?: string | null; note?: string }, author: Author) {
  const node = await getNodeMeta(ctx, projectId, nodeId);
  const latest = await ctx.storage.latestRevision(ctx.principal.id, projectId, nodeId);
  if (latest && latest.hash === node.hash) {
    // The current content is already snapshotted: just name it.
    await ctx.storage.setRevisionLabel(ctx.principal.id, projectId, latest.id, input.label ?? latest.label);
    return (await ctx.storage.getRevision(ctx.principal.id, projectId, latest.id))!;
  }
  const id = await recordRevision(ctx, node, author, 'save', input.note ?? '');
  if (input.label) await ctx.storage.setRevisionLabel(ctx.principal.id, projectId, id, input.label);
  return (await ctx.storage.getRevision(ctx.principal.id, projectId, id))!;
}

export async function labelRevision(ctx: Ctx, projectId: string, nodeId: string, revisionId: string, label: string | null) {
  await getRevision(ctx, projectId, nodeId, revisionId);
  await ctx.storage.setRevisionLabel(ctx.principal.id, projectId, revisionId, label);
}

/** Line and word level comparison of two snapshots (or a snapshot and the current text). */
export async function compareRevisions(ctx: Ctx, projectId: string, nodeId: string, fromId: string, toId: string | 'current') {
  const from = await getRevision(ctx, projectId, nodeId, fromId);
  const to = toId === 'current' ? await getNodeMeta(ctx, projectId, nodeId) : await getRevision(ctx, projectId, nodeId, toId);
  return { from: { id: from.id, version: from.version }, to: { id: toId === 'current' ? 'current' : to.id, version: to.version }, hunks: ctx.core.lineDiff(from.content, to.content), words: ctx.core.wordDiff(from.content, to.content) };
}
