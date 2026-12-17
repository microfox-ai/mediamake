import type { Ctx } from '../ctx';
import { invalid } from '../errors';
import { requireProject } from './projects';
import { saveDocument } from './documents';

export interface ReplaceInput {
  find: string;
  replace: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  /** Limit to these documents (ids). Omitted = every document in the project. */
  nodeIds?: string[];
  /** false = preview only, nothing is written. */
  apply: boolean;
  /** Who is writing, for the revision history (e.g. an agent's name). */
  agentName?: string;
}

export interface ReplaceDocResult {
  nodeId: string;
  path: string;
  count: number;
  /** A few lines before the change (first 3 matches). */
  samples: { line: number; before: string; after: string }[];
  /** For apply: 'changed', or why it was not ('conflict', 'too_large'). Preview: 'preview'. */
  status: 'preview' | 'changed' | 'conflict' | 'too_large' | 'failed';
}

export interface ReplaceResult { applied: boolean; totalMatches: number; documents: ReplaceDocResult[]; truncated: boolean }

export const REPLACE_LIMITS = { findChars: 200, replaceChars: 2000, documents: 500, matches: 100_000 } as const;

const WORD = String.raw`[\p{L}\p{N}_]`;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Literal (never a regular expression from the user, so no ReDoS), Unicode-aware, optional whole word. */
export function buildMatcher(find: string, caseSensitive: boolean, wholeWord: boolean): RegExp {
  const core = escape(find);
  const src = wholeWord ? `(?<!${WORD})${core}(?!${WORD})` : core;
  return new RegExp(src, caseSensitive ? 'gu' : 'giu');
}

/**
 * Find and replace across a project. A preview lists what would change. Applying writes each document through the
 * normal save path (version-checked, one revision per document, merged with a concurrent edit when it can be), so a
 * document that changed since it was read is reported as a conflict and left alone, never overwritten.
 */
export async function replaceInProject(ctx: Ctx, projectId: string, input: ReplaceInput): Promise<ReplaceResult> {
  await requireProject(ctx, projectId);
  if (!input.find) throw invalid('empty_find', 'Enter the text to find');
  if (input.find.length > REPLACE_LIMITS.findChars) throw invalid('find_too_long', 'The text to find is too long');
  if (input.replace.length > REPLACE_LIMITS.replaceChars) throw invalid('replace_too_long', 'The replacement is too long');
  if (input.replace.includes('\u0000')) throw invalid('bad_content', 'The replacement contains a NUL character');
  const re = buildMatcher(input.find, !!input.caseSensitive, !!input.wholeWord);
  const only = input.nodeIds ? new Set(input.nodeIds) : null;

  const documents: ReplaceDocResult[] = [];
  let total = 0;
  let truncated = false;
  for (const n of await ctx.storage.listNodesWithContent(ctx.principal.id, projectId)) {
    if (n.kind !== 'doc' || (only && !only.has(n.id))) continue;
    re.lastIndex = 0;
    const found = n.content.match(re);
    if (!found) continue;
    if (documents.length >= REPLACE_LIMITS.documents || total + found.length > REPLACE_LIMITS.matches) { truncated = true; break; }
    total += found.length;

    const next = n.content.replace(re, () => input.replace); // a function: `$&` and friends in the text are literal
    const before = n.content.split(/\r?\n/);
    const after = next.split(/\r?\n/);
    const samples: ReplaceDocResult['samples'] = [];
    // Replacement text may itself contain line breaks, so line numbers are only reliable for the same line count.
    if (before.length === after.length) {
      for (let i = 0; i < before.length && samples.length < 3; i++) {
        if (before[i] !== after[i]) samples.push({ line: i + 1, before: before[i].trim().slice(0, 200), after: after[i].trim().slice(0, 200) });
      }
    }
    const doc: ReplaceDocResult = { nodeId: n.id, path: n.path, count: found.length, samples, status: 'preview' };
    if (input.apply) {
      try {
        await saveDocument(ctx, projectId, n.id, { content: next, baseVersion: n.version, kind: 'save', agentName: input.agentName });
        doc.status = 'changed';
      } catch (e) {
        const code = (e as { code?: string }).code;
        doc.status = code === 'version_conflict' ? 'conflict' : code === 'too_large' ? 'too_large' : 'failed';
      }
    }
    documents.push(doc);
  }
  return { applied: input.apply, totalMatches: total, documents, truncated };
}
