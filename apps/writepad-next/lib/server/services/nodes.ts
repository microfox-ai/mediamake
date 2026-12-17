import type { Ctx } from '../ctx';
import { newId } from '../ctx';
import { conflict, invalid, notFound } from '../errors';
import { LIMITS } from '../limits';
import { StorageConflict } from '../storage/types';
import type { NodeKind, NodeMeta, NodeRec, Project } from '../types';
import { checkPath } from '../../core/path';
import { requireProject } from './projects';
import { recordRevision } from './revisions';

export const pathKey = (p: string) => p.normalize('NFC').toLowerCase();
const under = (p: string, root: string) => p === root || p.startsWith(root + '/');
const parentsOf = (p: string) => { const parts = p.split('/'); return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('/')); };

/** Two gates, both must pass: the TypeScript pre-check, then the Rust engine (the authority). */
export function assertPath(ctx: Ctx, path: string, kind?: NodeKind): string {
  const ts = checkPath(path);
  const rust = ctx.core.validatePath(path);
  if (!ts.ok || !rust.ok) throw invalid('bad_path', `Invalid path: ${(!ts.ok ? ts.error : (rust as { error: string }).error).replaceAll('_', ' ')}`);
  if (ts.ok !== rust.ok) throw invalid('bad_path', 'Invalid path');
  if (kind === 'doc' && !path.toLowerCase().endsWith('.md')) throw invalid('bad_path', 'Documents must end in .md');
  return path;
}

function checkRefs(project: Project, type: string | null | undefined, role: string | null | undefined) {
  if (type && !project.settings.nodeTypes.some((t) => t.id === type)) throw invalid('unknown_type', `Unknown node type "${type}"`);
  if (role && !project.settings.contextRoles.some((r) => r.id === role)) throw invalid('unknown_role', `Unknown context role "${role}"`);
}

export interface NewNode { path: string; kind: NodeKind; type?: string | null; contextRole?: string | null; content?: string }

/** Creates the node and any missing parent folders. Used by the API, templates, import and agents. */
export async function createNodeInternal(ctx: Ctx, project: Project, input: NewNode): Promise<NodeRec> {
  const owner = ctx.principal.id;
  assertPath(ctx, input.path, input.kind);
  checkRefs(project, input.type, input.contextRole);
  const content = input.kind === 'doc' ? (input.content ?? '') : '';
  if (input.kind === 'doc' && Buffer.byteLength(content) > LIMITS.docBytes) throw invalid('too_large', 'Document too large');
  if (content.includes('\u0000')) throw invalid('bad_content', 'Document contains a NUL character');
  // O(depth), not O(project size): count the nodes, and read only the ancestors of the new path.
  if ((await ctx.storage.countNodes(owner, project.id)) >= LIMITS.nodesPerProject) throw conflict('node_limit', 'This project has reached its item limit');
  const ancestors = parentsOf(input.path);
  const byKey = new Map((await ctx.storage.getNodesByPathKeys(owner, project.id, ancestors.map(pathKey))).map((n) => [n.pathKey, n]));
  for (const parent of ancestors) {
    const hit = byKey.get(pathKey(parent));
    if (hit && hit.kind === 'doc') throw conflict('parent_is_document', `"${parent}" is a document, not a folder`);
  }
  const now = ctx.now().toISOString();
  const make = (path: string, kind: NodeKind, extra: Partial<NodeRec> = {}): NodeRec => ({
    id: newId(kind === 'doc' ? 'doc' : 'dir'), projectId: project.id, ownerId: owner, path, pathKey: pathKey(path), kind,
    type: null, contextRole: null, content: '', hash: ctx.core.contentHash(''), version: 1, createdAt: now, updatedAt: now, ...extra,
  });
  for (const parent of parentsOf(input.path)) {
    if (!byKey.has(pathKey(parent))) { try { await ctx.storage.insertNode(make(parent, 'folder')); } catch (e) { if (!(e instanceof StorageConflict)) throw e; } }
  }
  const node = make(input.path, input.kind, { type: input.type ?? null, contextRole: input.contextRole ?? null, content, hash: ctx.core.contentHash(content) });
  try { await ctx.storage.insertNode(node); } catch (e) { if (e instanceof StorageConflict) throw conflict('exists', 'Something with that name already exists'); throw e; }
  if (node.kind === 'doc') await recordRevision(ctx, node, ctx.principal.via === 'token' ? { kind: 'agent', name: 'agent' } : { kind: 'human', name: owner }, 'save', 'Created');
  await ctx.storage.updateProject(owner, project.id, { updatedAt: now });
  return node;
}

export async function createNode(ctx: Ctx, projectId: string, input: NewNode) {
  return createNodeInternal(ctx, await requireProject(ctx, projectId), input);
}

export async function getNodeMeta(ctx: Ctx, projectId: string, nodeId: string): Promise<NodeRec> {
  await requireProject(ctx, projectId);
  const n = await ctx.storage.getNode(ctx.principal.id, projectId, nodeId);
  if (!n) throw notFound('Not found');
  return n;
}

export async function setNodeMeta(ctx: Ctx, projectId: string, nodeId: string, patch: { type?: string | null; contextRole?: string | null }) {
  const project = await requireProject(ctx, projectId);
  checkRefs(project, patch.type, patch.contextRole);
  const next: Partial<NodeRec> = { updatedAt: ctx.now().toISOString() };
  if (patch.type !== undefined) next.type = patch.type;
  if (patch.contextRole !== undefined) next.contextRole = patch.contextRole;
  const n = await ctx.storage.updateNodeMeta(ctx.principal.id, projectId, nodeId, next);
  if (!n) throw notFound('Not found');
  return n;
}

/** Rename or move a file or folder (with everything inside it). */
export async function moveNode(ctx: Ctx, projectId: string, from: string, to: string) {
  const owner = ctx.principal.id;
  const project = await requireProject(ctx, projectId);
  assertPath(ctx, from);
  const all = await ctx.storage.listNodes(owner, projectId);
  const source = all.find((n) => n.path === from);
  if (!source) throw notFound('Not found');
  assertPath(ctx, to, source.kind);
  if (from === to) return source;
  if (under(to, from)) throw invalid('bad_move', 'A folder cannot be moved into itself');
  const moving = all.filter((n) => under(n.path, from));
  const staying = new Set(all.filter((n) => !under(n.path, from)).map((n) => n.pathKey));
  for (const n of moving) if (staying.has(pathKey(to + n.path.slice(from.length)))) throw conflict('exists', 'Something with that name already exists');
  for (const parent of parentsOf(to)) {
    const hit = all.find((n) => n.pathKey === pathKey(parent));
    if (hit?.kind === 'doc') throw conflict('parent_is_document', `"${parent}" is a document, not a folder`);
  }
  const now = ctx.now().toISOString();
  for (const parent of parentsOf(to)) {
    if (!all.some((n) => n.pathKey === pathKey(parent)) && !moving.some((n) => pathKey(to + n.path.slice(from.length)) === pathKey(parent))) {
      await createNodeInternal(ctx, project, { path: parent, kind: 'folder' });
    }
  }
  await ctx.storage.moveSubtree(owner, projectId, from, to, now);
  await ctx.storage.updateProject(owner, projectId, { updatedAt: now });
  return (await ctx.storage.getNodeByPath(owner, projectId, to))!;
}

/** Deletes a node and everything below it. Document history is kept (see docs/DATA.md). */
export async function deleteNode(ctx: Ctx, projectId: string, path: string) {
  await requireProject(ctx, projectId);
  assertPath(ctx, path);
  const gone = await ctx.storage.deleteSubtree(ctx.principal.id, projectId, path);
  if (!gone.length) throw notFound('Not found');
  await ctx.storage.updateProject(ctx.principal.id, projectId, { updatedAt: ctx.now().toISOString() });
  return { deleted: gone.length };
}

export async function duplicateNode(ctx: Ctx, projectId: string, nodeId: string) {
  const project = await requireProject(ctx, projectId);
  const n = await ctx.storage.getNode(ctx.principal.id, projectId, nodeId);
  if (!n || n.kind !== 'doc') throw notFound('Not found');
  const existing = new Set((await ctx.storage.listNodes(ctx.principal.id, projectId)).map((x) => x.pathKey));
  const base = n.path.replace(/\.md$/i, '');
  let i = 1; let candidate = `${base} (copy).md`;
  while (existing.has(pathKey(candidate))) candidate = `${base} (copy ${++i}).md`;
  return createNodeInternal(ctx, project, { path: candidate, kind: 'doc', type: n.type, contextRole: n.contextRole, content: n.content });
}

export const toMeta = ({ content: _c, ...rest }: NodeRec): NodeMeta => rest;
