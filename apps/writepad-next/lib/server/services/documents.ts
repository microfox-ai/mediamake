import type { Ctx } from '../ctx';
import { conflict, invalid, notFound, tooLarge } from '../errors';
import { LIMITS } from '../limits';
import type { Author, NodeRec } from '../types';
import { getNodeMeta } from './nodes';
import { getRevision, recordRevision } from './revisions';

export const authorFor = (ctx: Ctx, agentName?: string): Author =>
  ctx.principal.via === 'token'
    ? { kind: 'agent', name: (agentName ?? 'agent').slice(0, 60) }
    : { kind: 'human', name: ctx.principal.id };

export async function readDocument(ctx: Ctx, projectId: string, nodeId: string): Promise<NodeRec> {
  const n = await getNodeMeta(ctx, projectId, nodeId);
  if (n.kind !== 'doc') throw invalid('not_a_document', 'That is a folder');
  return n;
}

export interface SaveInput {
  content: string;
  /** The version the caller last saw. Required: there is no blind overwrite. */
  baseVersion: number;
  kind?: 'autosave' | 'save';
  note?: string;
  agentName?: string;
}
export type SaveResult = { node: NodeRec; changed: boolean; merged: boolean };

/**
 * Version-checked save. If the document moved on since `baseVersion`, try a
 * three-way merge (Rust) against the snapshot the caller started from; merge only
 * when the changes are clearly independent, otherwise answer 409 with the current
 * server copy. Nothing is ever overwritten silently.
 */
export async function saveDocument(ctx: Ctx, projectId: string, nodeId: string, input: SaveInput): Promise<SaveResult> {
  const owner = ctx.principal.id;
  if (input.content.includes('\u0000')) throw invalid('bad_content', 'Document contains a NUL character');
  if (Buffer.byteLength(input.content) > LIMITS.docBytes) throw tooLarge('Document too large');
  const node = await readDocument(ctx, projectId, nodeId);
  const author = authorFor(ctx, input.agentName);
  const kind = input.kind ?? 'save';
  if (node.version === input.baseVersion && node.content === input.content) return { node, changed: false, merged: false };

  const write = (content: string, version: number) =>
    ctx.storage.saveContent(owner, projectId, nodeId, version, { content, hash: ctx.core.contentHash(content), updatedAt: ctx.now().toISOString() });

  let result = await write(input.content, input.baseVersion);
  let merged = false;
  if (!result.ok && result.reason === 'stale') {
    const current = result.current;
    const base = (await ctx.storage.listRevisions(owner, projectId, nodeId)).find((r) => r.version === input.baseVersion);
    const baseRev = base ? await ctx.storage.getRevision(owner, projectId, base.id) : null;
    const m = baseRev ? ctx.core.merge3(baseRev.content, input.content, current.content) : null;
    if (m?.ok) {
      result = await write(m.merged, current.version);
      merged = result.ok;
    }
    if (!result.ok) {
      throw conflict('version_conflict', 'This document changed since you opened it', { currentVersion: current.version, currentHash: current.hash, currentContent: current.content });
    }
  }
  if (!result.ok) throw notFound('Not found');
  await recordRevision(ctx, result.node, author, kind, input.note ?? '');
  await ctx.storage.updateProject(owner, projectId, { updatedAt: result.node.updatedAt });
  return { node: result.node, changed: true, merged };
}

/** Restoring writes the old text as a NEW version; existing history is untouched. */
export async function restoreRevision(ctx: Ctx, projectId: string, nodeId: string, revisionId: string, baseVersion: number) {
  const rev = await getRevision(ctx, projectId, nodeId, revisionId);
  return saveDocument(ctx, projectId, nodeId, { content: rev.content, baseVersion, kind: 'save', note: `Restored from ${rev.createdAt}` });
}
