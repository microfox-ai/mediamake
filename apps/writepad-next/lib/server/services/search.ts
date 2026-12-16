import type { Ctx } from '../ctx';
import { LIMITS } from '../limits';
import { requireProject } from './projects';

export interface SearchHit { nodeId: string; path: string; kind: 'folder' | 'doc'; matches: { line: number; text: string }[]; nameMatch: boolean }

/** Case-insensitive search of names and text. Scans one project's documents (capped by the project size limits). */
export async function searchProject(ctx: Ctx, projectId: string, query: string): Promise<SearchHit[]> {
  await requireProject(ctx, projectId);
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const n of await ctx.storage.listNodesWithContent(ctx.principal.id, projectId)) {
    const nameMatch = n.path.toLowerCase().includes(q);
    const matches: SearchHit['matches'] = [];
    if (n.kind === 'doc') {
      const lines = n.content.split(/\r?\n/);
      for (let i = 0; i < lines.length && matches.length < 5; i++) {
        if (lines[i].toLowerCase().includes(q)) matches.push({ line: i + 1, text: lines[i].trim().slice(0, 200) });
      }
    }
    if (nameMatch || matches.length) hits.push({ nodeId: n.id, path: n.path, kind: n.kind, matches, nameMatch });
    if (hits.length >= LIMITS.searchResults) break;
  }
  return hits;
}
