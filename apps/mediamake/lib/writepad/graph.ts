/**
 * A repository's history as a graph, for the pages: what a draft has that another lacks, where two drafts parted, and
 * a three-way merge file by file. Pure: ./browse and ./store load the commits. The rules are Writepad's own
 * (`writepad-history`, ops.rs and merge.rs), so the pages and the app always agree.
 */

export interface Node {
  id: string;
  parents: string[];
  time: number;
}

export type Graph<T extends Node = Node> = Map<string, T>;

/** Every commit reachable from `from`, itself included. */
export function ancestors(graph: Graph, from: string | null | undefined): Set<string> {
  const seen = new Set<string>();
  const stack = from ? [from] : [];
  while (stack.length) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(graph.get(id)?.parents ?? []));
  }
  return seen;
}

/** How many commits `branch` has that `main` lacks, and the other way round. */
export function aheadBehind(graph: Graph, branch: string, main: string | null): { ahead: number; behind: number } {
  const ours = ancestors(graph, branch);
  const theirs = ancestors(graph, main);
  let ahead = 0;
  let behind = 0;
  for (const id of ours) if (!theirs.has(id)) ahead++;
  for (const id of theirs) if (!ours.has(id)) behind++;
  return { ahead, behind };
}

/** The newest commit both histories share, or null when they share none. */
export function mergeBase(graph: Graph, a: string, b: string): string | null {
  const ours = ancestors(graph, a);
  let best: Node | null = null;
  const seen = new Set<string>();
  const stack = [b];
  while (stack.length) {
    const id = stack.pop() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const commit = graph.get(id);
    if (!commit) continue;
    if (ours.has(id)) {
      if (!best || commit.time > best.time) best = commit;
      continue;
    }
    stack.push(...commit.parents);
  }
  return best?.id ?? null;
}

/** The commits from `head` back, newest first, a commit always before its parents. */
export function newestFirst<T extends Node>(graph: Graph<T>, head: string): T[] {
  const all = [...ancestors(graph, head)].flatMap(id => graph.get(id) ?? []);
  // Writepad gives every commit a later time than its parents
  return all.sort((a, b) => b.time - a.time);
}

export interface Entry {
  sha256: string;
  size: number;
}
export type Files = Record<string, Entry>;

/**
 * Combines `theirs` into `ours`, both made from `base`: a file only one side changed is taken from that side. A file
 * both changed differently is a clash, for the writer to settle in the app (it combines line by line and asks about
 * the rest); nothing is guessed here.
 */
export function mergeFiles(base: Files, ours: Files, theirs: Files): { files: Files } | { clashes: string[] } {
  const files: Files = {};
  const clashes: string[] = [];
  for (const path of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
    const [b, o, t] = [base[path], ours[path], theirs[path]];
    const same = (x?: Entry, y?: Entry) => x?.sha256 === y?.sha256;
    let pick: Entry | undefined;
    if (same(o, t) || same(t, b)) pick = o;
    else if (same(o, b)) pick = t;
    else {
      clashes.push(path);
      continue;
    }
    if (pick) files[path] = pick;
  }
  return clashes.length ? { clashes: clashes.sort() } : { files };
}

export interface FileChange {
  path: string;
  change: 'added' | 'modified' | 'deleted' | 'renamed';
  from?: string;
}

/** What differs from `before` to `after`; a file that only moved is a rename. */
export function diffFiles(before: Files, after: Files): FileChange[] {
  const out: FileChange[] = [];
  const gone = Object.keys(before).filter(path => !after[path]);
  for (const [path, entry] of Object.entries(after)) {
    if (before[path]) {
      if (before[path].sha256 !== entry.sha256) out.push({ path, change: 'modified' });
      continue;
    }
    const moved = gone.findIndex(old => before[old].sha256 === entry.sha256);
    if (moved >= 0) out.push({ path, change: 'renamed', from: gone.splice(moved, 1)[0] });
    else out.push({ path, change: 'added' });
  }
  for (const path of gone) out.push({ path, change: 'deleted' });
  return out.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}
