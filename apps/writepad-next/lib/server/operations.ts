import 'server-only';
import { z, type ZodType } from 'zod';
import type { Ctx } from './ctx';
import { AppError, invalid, notFound } from './errors';
import { LIMITS } from './limits';
import { idSchema, nodeMetaOut, nodeOut, pathSchema, projectOut, revisionMetaOut, revisionOut } from './schemas';
import { createProject, getTree, listProjects, requireProject } from './services/projects';
import { createNode, duplicateNode, moveNode, pathKey, toMeta } from './services/nodes';
import { authorFor, readDocument, restoreRevision, saveDocument } from './services/documents';
import { compareRevisions, createRevision, getRevision, listRevisions } from './services/revisions';
import { searchProject } from './services/search';
import { replaceInProject } from './services/replace';
import { selectContext } from './services/context';
import { compareDocuments, setFinal } from './services/variations';

/**
 * The ONE list of things an outside caller can do. The MCP endpoint (/api/mcp), the generic HTTP
 * endpoint (/api/ops/*) and the CLI all run these, so business rules live in the services and
 * are never copied per interface. Every operation has a strict input schema, an output schema
 * that shapes what leaves the server, and goes through the same owner-scoped services as the UI.
 *
 * Not offered here on purpose: deleting, token management, AI keys and AI calls.
 */

/** Who is calling, for authorship of writes (an agent's name shows in the history). */
export interface CallerMeta { agent: string }

export interface Operation<I extends ZodType = ZodType, O extends ZodType = ZodType> {
  name: string;
  description: string;
  /** Changes data (as opposed to only reading it). */
  write: boolean;
  input: I;
  output: O;
  run: (ctx: Ctx, input: z.infer<I>, meta: CallerMeta) => Promise<z.input<O>>;
}

const op = <I extends ZodType, O extends ZodType>(o: Operation<I, O>) => o as unknown as Operation;

const projectId = idSchema.describe('Project id (from list_projects)');
const nodeRef = {
  projectId,
  nodeId: idSchema.optional().describe('Document or folder id. Give either nodeId or path.'),
  path: pathSchema.optional().describe('Path inside the project, e.g. "Books/Book 1/Chapter 1.md". Give either nodeId or path.'),
};
const needOne = (v: { nodeId?: string; path?: string }) => (v.nodeId === undefined) !== (v.path === undefined);
const oneRef = { message: 'Give exactly one of nodeId or path' };

/** Finds a node by id or by path, always inside the caller's own project. */
async function resolveNode(ctx: Ctx, projectId: string, ref: { nodeId?: string; path?: string }) {
  await requireProject(ctx, projectId);
  const owner = ctx.principal.id;
  if (ref.nodeId) {
    const n = await ctx.storage.getNode(owner, projectId, ref.nodeId);
    if (!n) throw notFound('Not found');
    return n;
  }
  const key = pathKey(ref.path ?? '');
  const meta = (await ctx.storage.listNodes(owner, projectId)).find((x) => x.pathKey === key);
  const n = meta && (await ctx.storage.getNode(owner, projectId, meta.id));
  if (!n) throw notFound('Not found');
  return n;
}
async function resolveDoc(ctx: Ctx, projectId: string, ref: { nodeId?: string; path?: string }) {
  const n = await resolveNode(ctx, projectId, ref);
  return readDocument(ctx, projectId, n.id);
}

const docWrite = z.strictObject({
  id: idSchema, path: z.string(), version: z.number(), hash: z.string(), changed: z.boolean(), merged: z.boolean(),
  content: z.string().optional().describe('Only present when your change was merged with a newer saved version'),
});
const hit = z.object({ nodeId: z.string(), path: z.string(), kind: z.enum(['folder', 'doc']), nameMatch: z.boolean(), matches: z.array(z.object({ line: z.number(), text: z.string() })) });

export const OPERATIONS: Operation[] = [
  op({
    name: 'list_projects', write: false,
    description: 'List the writing projects you own.',
    input: z.strictObject({}),
    output: z.object({ projects: z.array(projectOut) }),
    run: async (ctx) => ({ projects: await listProjects(ctx) }),
  }),
  op({
    name: 'create_project', write: true,
    description: 'Create a project. template is "blank", "novel" or "album" (data only; the structure is yours to change).',
    input: z.strictObject({ name: z.string().trim().min(1).max(LIMITS.nameChars), description: z.string().max(LIMITS.descriptionChars).optional(), template: z.string().max(40).optional() }),
    output: projectOut,
    run: (ctx, i) => createProject(ctx, i),
  }),
  op({
    name: 'get_tree', write: false,
    description: 'The whole tree of a project (folders and documents with ids, paths, types, context roles and versions), plus its settings. No document text.',
    input: z.strictObject({ projectId }),
    output: z.object({ project: projectOut, nodes: z.array(nodeMetaOut) }),
    run: (ctx, i) => getTree(ctx, i.projectId),
  }),
  op({
    name: 'list_nodes', write: false,
    description: 'List the folders and documents directly inside a folder (folder "" is the project root). Set recursive to include everything below it.',
    input: z.strictObject({ projectId, folder: z.string().max(1024).default(''), recursive: z.boolean().default(false) }),
    output: z.object({ nodes: z.array(nodeMetaOut) }),
    run: async (ctx, i) => {
      const { nodes } = await getTree(ctx, i.projectId);
      const base = pathKey(i.folder).replace(/\/+$/, '');
      if (base && !nodes.some((n) => n.kind === 'folder' && pathKey(n.path) === base)) throw notFound('Folder not found');
      const prefix = base ? `${base}/` : '';
      return { nodes: nodes.filter((n) => { const k = pathKey(n.path); return k.startsWith(prefix) && k !== base && (i.recursive || !k.slice(prefix.length).includes('/')); }) };
    },
  }),
  op({
    name: 'create_folder', write: true,
    description: 'Create a folder (parents are created too). type and contextRole are optional labels defined in the project settings.',
    input: z.strictObject({ projectId, path: pathSchema, type: z.string().max(40).nullable().optional(), contextRole: z.string().max(40).nullable().optional() }),
    output: nodeMetaOut,
    run: async (ctx, i) => toMeta(await createNode(ctx, i.projectId, { path: i.path, kind: 'folder', type: i.type, contextRole: i.contextRole })),
  }),
  op({
    name: 'create_document', write: true,
    description: 'Create a Markdown document at a path (parent folders are created). content is optional.',
    input: z.strictObject({ projectId, path: pathSchema, content: z.string().max(LIMITS.docBytes).default(''), type: z.string().max(40).nullable().optional(), contextRole: z.string().max(40).nullable().optional() }),
    output: nodeMetaOut,
    run: async (ctx, i) => toMeta(await createNode(ctx, i.projectId, { path: i.path, kind: 'doc', content: i.content, type: i.type, contextRole: i.contextRole })),
  }),
  op({
    name: 'read_document', write: false,
    description: 'Read a document: its Markdown text and its current version. Keep the version: update_document needs it.',
    input: z.strictObject(nodeRef).refine(needOne, oneRef),
    output: nodeOut,
    run: async (ctx, i) => resolveDoc(ctx, i.projectId, i),
  }),
  op({
    name: 'update_document', write: true,
    description: 'Replace a document\'s text. baseVersion must be the version you read: if the document changed since, independent changes are merged, otherwise you get a version_conflict error with the current text and nothing is overwritten. Your write appears in the history as written by an agent.',
    input: z.strictObject({ ...nodeRef, content: z.string().max(LIMITS.docBytes), baseVersion: z.number().int().min(1), note: z.string().max(200).optional(), agentName: z.string().max(60).optional() }).refine(needOne, oneRef),
    output: docWrite,
    run: async (ctx, i, meta) => {
      const doc = await resolveDoc(ctx, i.projectId, i);
      const r = await saveDocument(ctx, i.projectId, doc.id, { content: i.content, baseVersion: i.baseVersion, kind: 'save', note: i.note, agentName: i.agentName ?? meta.agent });
      return { id: r.node.id, path: r.node.path, version: r.node.version, hash: r.node.hash, changed: r.changed, merged: r.merged, content: r.merged ? r.node.content : undefined };
    },
  }),
  op({
    name: 'move_node', write: true,
    description: 'Rename or move a document or folder (and everything inside a folder) to a new path.',
    input: z.strictObject({ projectId, from: pathSchema, to: pathSchema }),
    output: nodeMetaOut,
    run: (ctx, i) => moveNode(ctx, i.projectId, i.from, i.to), // the output schema drops internal fields
  }),
  op({
    name: 'create_variation', write: true,
    description: 'Keep an alternative version of a document side by side: copies it to a new sibling document ("… (copy).md") that you can edit freely. (A variation is a separate document; revisions are the history of one document.)',
    input: z.strictObject(nodeRef).refine(needOne, oneRef),
    output: nodeMetaOut,
    run: async (ctx, i) => { const d = await resolveDoc(ctx, i.projectId, i); return toMeta(await duplicateNode(ctx, i.projectId, d.id)); },
  }),
  op({
    name: 'mark_final', write: true,
    description: 'Choose which variation is final: marks the document as the final one in its folder (the mark moves off its siblings) and snapshots it as a revision named "Final". Pass final:false to remove the mark.',
    input: z.strictObject({ ...nodeRef, final: z.boolean().default(true), agentName: z.string().max(60).optional() }).refine(needOne, oneRef),
    output: nodeMetaOut,
    run: async (ctx, i, meta) => { const n = await resolveNode(ctx, i.projectId, i); return toMeta(await setFinal(ctx, i.projectId, n.id, i.final, authorFor(ctx, i.agentName ?? meta.agent)) as never); },
  }),
  op({
    name: 'compare_documents', write: false,
    description: 'Compare the current text of two documents of a project (for example two variations): line hunks and word-level changes from a to b.',
    input: z.strictObject({ projectId, a: z.strictObject({ nodeId: idSchema.optional(), path: pathSchema.optional() }).refine(needOne, oneRef), b: z.strictObject({ nodeId: idSchema.optional(), path: pathSchema.optional() }).refine(needOne, oneRef) }),
    output: z.object({
      a: z.object({ id: z.string(), path: z.string(), version: z.number() }), b: z.object({ id: z.string(), path: z.string(), version: z.number() }),
      hunks: z.array(z.object({ tag: z.string(), old_start: z.number(), old_len: z.number(), new_start: z.number(), new_len: z.number() })), words: z.array(z.object({ tag: z.string(), text: z.string() })),
    }),
    run: async (ctx, i) => { const a = await resolveNode(ctx, i.projectId, i.a); const b = await resolveNode(ctx, i.projectId, i.b); return compareDocuments(ctx, i.projectId, a.id, b.id); },
  }),
  op({
    name: 'search', write: false,
    description: 'Search names and text in a project (case-insensitive). Returns matching paths and lines.',
    input: z.strictObject({ projectId, query: z.string().min(1).max(200) }),
    output: z.object({ hits: z.array(hit) }),
    run: async (ctx, i) => ({ hits: await searchProject(ctx, i.projectId, i.query) }),
  }),
  op({
    name: 'replace_text', write: true,
    description: 'Find and replace text across a project (literal match, not a regular expression). With apply=false it only lists what would change; with apply=true it writes, one revision per changed document. A document that changed since it was read is reported as a conflict and left alone.',
    input: z.strictObject({ projectId, find: z.string().min(1).max(200), replace: z.string().max(2000), caseSensitive: z.boolean().optional(), wholeWord: z.boolean().optional(), nodeIds: z.array(idSchema).max(500).optional(), apply: z.boolean() }),
    output: z.object({ applied: z.boolean(), totalMatches: z.number(), truncated: z.boolean(), documents: z.array(z.object({ nodeId: z.string(), path: z.string(), count: z.number(), status: z.string(), samples: z.array(z.object({ line: z.number(), before: z.string(), after: z.string() })) })) }),
    run: async (ctx, i, caller) => replaceInProject(ctx, i.projectId, { ...i, agentName: caller.agent }),
  }),
  op({
    name: 'get_context', write: false,
    description: 'The background material the project would give an AI writing near this text: documents in "always" context roles first, then the most relevant ones, within a size budget. No AI provider is called.',
    input: z.strictObject({ projectId, query: z.string().max(4000), excludeNodeId: idSchema.optional(), budgetChars: z.number().int().min(500).max(40_000).optional() }),
    output: z.object({ items: z.array(z.object({ path: z.string(), role: z.string(), roleLabel: z.string(), reason: z.enum(['always', 'relevant']), text: z.string() })), usedChars: z.number(), budgetChars: z.number() }),
    run: (ctx, i) => selectContext(ctx, i.projectId, i),
  }),
  op({
    name: 'list_revisions', write: false,
    description: 'The history of one document, newest first: version, author (human or agent), note, label. No text; use read_revision.',
    input: z.strictObject(nodeRef).refine(needOne, oneRef),
    output: z.object({ revisions: z.array(revisionMetaOut) }),
    run: async (ctx, i) => ({ revisions: await listRevisions(ctx, i.projectId, (await resolveDoc(ctx, i.projectId, i)).id) }),
  }),
  op({
    name: 'read_revision', write: false,
    description: 'The full text of one saved revision.',
    input: z.strictObject({ ...nodeRef, revisionId: idSchema }).refine(needOne, oneRef),
    output: revisionOut,
    run: async (ctx, i) => getRevision(ctx, i.projectId, (await resolveDoc(ctx, i.projectId, i)).id, i.revisionId),
  }),
  op({
    name: 'create_revision', write: true,
    description: 'Snapshot the document as it is now, optionally with a label such as "Final draft".',
    input: z.strictObject({ ...nodeRef, label: z.string().trim().min(1).max(80).nullable().optional(), note: z.string().max(200).optional(), agentName: z.string().max(60).optional() }).refine(needOne, oneRef),
    output: revisionMetaOut,
    run: async (ctx, i, meta) => {
      const d = await resolveDoc(ctx, i.projectId, i);
      const { content: _c, ...rev } = await createRevision(ctx, i.projectId, d.id, { label: i.label, note: i.note }, authorFor(ctx, i.agentName ?? meta.agent));
      return rev;
    },
  }),
  op({
    name: 'compare_revisions', write: false,
    description: 'Line and word differences between a revision and another revision, or the current text (to = "current").',
    input: z.strictObject({ ...nodeRef, from: idSchema, to: z.union([idSchema, z.literal('current')]).default('current') }).refine(needOne, oneRef),
    output: z.object({ from: z.object({ id: z.string(), version: z.number() }), to: z.object({ id: z.string(), version: z.number() }), hunks: z.array(z.unknown()), words: z.array(z.unknown()) }),
    run: async (ctx, i) => compareRevisions(ctx, i.projectId, (await resolveDoc(ctx, i.projectId, i)).id, i.from, i.to) as never,
  }),
  op({
    name: 'restore_revision', write: true,
    description: 'Make an old revision the current text. This is saved as a NEW version; nothing in the history is removed. baseVersion is the version you last read.',
    input: z.strictObject({ ...nodeRef, revisionId: idSchema, baseVersion: z.number().int().min(1) }).refine(needOne, oneRef),
    output: docWrite,
    run: async (ctx, i) => {
      const d = await resolveDoc(ctx, i.projectId, i);
      const r = await restoreRevision(ctx, i.projectId, d.id, i.revisionId, i.baseVersion);
      return { id: r.node.id, path: r.node.path, version: r.node.version, hash: r.node.hash, changed: r.changed, merged: r.merged };
    },
  }),
];

const byName = new Map(OPERATIONS.map((o) => [o.name, o]));
export const findOperation = (name: string) => byName.get(name);

/** Name, description and JSON Schema of every operation: what MCP `tools/list` and `GET /api/ops` return. */
export function describeOperations() {
  return OPERATIONS.map((o) => ({
    name: o.name, description: o.description, write: o.write,
    inputSchema: z.toJSONSchema(o.input, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>,
  }));
}

/**
 * The single entry point every interface uses: validate the input strictly, run it with the
 * caller's own context (so ownership is enforced by the services), shape the output.
 */
export async function runOperation(ctx: Ctx, name: string, rawInput: unknown, meta: CallerMeta) {
  const o = byName.get(name);
  if (!o) throw new AppError(404, 'unknown_operation', `Unknown operation: ${name}`);
  const parsed = o.input.safeParse(rawInput ?? {});
  if (!parsed.success) throw invalid('invalid_input', 'Invalid input', parsed.error.issues.map((x) => ({ path: x.path.join('.'), message: x.message })));
  return o.output.parse(await o.run(ctx, parsed.data, meta));
}
