import type { Ctx } from '../ctx';
import { LIMITS } from '../limits';
import type { NodeRec } from '../types';
import { requireProject } from './projects';

export interface ContextItem { path: string; role: string; roleLabel: string; reason: 'always' | 'relevant'; text: string }
export interface ContextResult { items: ContextItem[]; usedChars: number; budgetChars: number }

const tokenize = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const enc = new TextEncoder(); const dec = new TextDecoder();

/** Chunks of a document: Markdown blocks (cut by the Rust engine) merged up to ~700 characters. */
function chunks(ctx: Ctx, text: string): string[] {
  const bytes = enc.encode(text);
  const out: string[] = []; let cur = '';
  for (const b of ctx.core.splitBlocks(text)) {
    const piece = dec.decode(bytes.subarray(b.start, b.end)).trim();
    if (!piece) continue;
    if (cur && cur.length + piece.length > 700) { out.push(cur); cur = ''; }
    cur = cur ? `${cur}\n\n${piece}` : piece;
  }
  if (cur) out.push(cur);
  return out.length ? out : text.trim() ? [text.trim()] : [];
}

/** The role that applies to a path: its own, else the nearest ancestor folder's. */
export function roleOf(all: { path: string; contextRole: string | null }[], path: string): string | null {
  const byPath = new Map(all.map((n) => [n.path, n.contextRole]));
  const parts = path.split('/');
  for (let i = parts.length; i > 0; i--) { const r = byPath.get(parts.slice(0, i).join('/')); if (r) return r; }
  return null;
}

/**
 * Chooses background for the AI from documents carrying a user-defined role.
 * Roles marked "always" come first (e.g. a style guide); the rest compete by BM25
 * relevance to what is being written. No folder name is special: only roles.
 * Independent of any AI provider, so MCP and the CLI can use it directly.
 */
export async function selectContext(ctx: Ctx, projectId: string, input: { query: string; excludeNodeId?: string; budgetChars?: number }): Promise<ContextResult> {
  const project = await requireProject(ctx, projectId);
  const budget = Math.min(input.budgetChars ?? LIMITS.contextBudgetChars, 40_000);
  const nodes = await ctx.storage.listNodesWithContent(ctx.principal.id, projectId);
  const roles = new Map(project.settings.contextRoles.map((r) => [r.id, r]));
  const docs = nodes.filter((n): n is NodeRec => n.kind === 'doc' && n.id !== input.excludeNodeId && n.content.trim().length > 0)
    .map((n) => ({ n, role: roleOf(nodes, n.path) })).filter((x): x is { n: NodeRec; role: string } => !!x.role && roles.has(x.role));

  const items: ContextItem[] = []; let used = 0;
  const add = (path: string, role: string, reason: ContextItem['reason'], text: string) => {
    const room = budget - used; if (room < 80) return false;
    const t = text.length > room ? `${text.slice(0, room - 1)}…` : text;
    items.push({ path, role, roleLabel: roles.get(role)!.label, reason, text: t }); used += t.length; return true;
  };

  for (const { n, role } of docs.filter((d) => roles.get(d.role)!.always).sort((a, b) => a.n.path.localeCompare(b.n.path))) add(n.path, role, 'always', n.content.trim().slice(0, 2500));

  const pool: { path: string; role: string; text: string; terms: string[] }[] = docs.filter((d) => !roles.get(d.role)!.always).flatMap(({ n, role }) => chunks(ctx, n.content).map((text) => ({ path: n.path, role, text, terms: tokenize(`${n.path} ${text}`) })));
  const q = [...new Set(tokenize(input.query))];
  if (q.length && pool.length) {
    const N = pool.length; const avg = pool.reduce((s, c) => s + c.terms.length, 0) / N || 1;
    const df = new Map<string, number>(); for (const t of q) df.set(t, pool.filter((c) => c.terms.includes(t)).length);
    const scored = pool.map((c) => {
      const tf = new Map<string, number>(); for (const t of c.terms) tf.set(t, (tf.get(t) ?? 0) + 1);
      let score = 0;
      for (const t of q) { const f = tf.get(t) ?? 0; if (!f) continue; const idf = Math.log(1 + (N - df.get(t)! + 0.5) / (df.get(t)! + 0.5)); score += idf * ((f * 2.5) / (f + 1.5 * (0.25 + 0.75 * (c.terms.length / avg)))); }
      return { c, score };
    }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
    for (const { c } of scored) { if (!add(c.path, c.role, 'relevant', c.text)) break; }
  }
  return { items, usedChars: used, budgetChars: budget };
}

export const formatContext = (r: ContextResult) =>
  r.items.map((i) => `<reference path="${i.path.replace(/"/g, '')}" role="${i.roleLabel.replace(/"/g, '')}">\n${i.text}\n</reference>`).join('\n');
