import type { ProjectSource } from './source';

/**
 * A project source held in memory, for tests: `files` maps a path in the studio folder to its
 * text, `reads` lists every path asked of readTexts, in order. Change a file with writeText (its
 * modified time moves on), or edit `files` directly.
 */
export function memorySource(
  files: Record<string, string>,
): ProjectSource & { reads: string[]; files: Record<string, string> } {
  const mtimes = new Map(Object.keys(files).map(p => [p, 1]));
  const reads: string[] = [];
  return {
    kind: 'repo',
    label: 'Memory',
    files,
    reads,
    async listProjects() {
      return [];
    },
    async listFiles() {
      return Object.keys(files).map(path => ({ path, mtime: mtimes.get(path) ?? 1 }));
    },
    async readTexts(paths) {
      reads.push(...paths);
      return Object.fromEntries(paths.map(p => [p, files[p] ?? null]));
    },
    async writeText(path, text) {
      files[path] = text;
      const mtime = (mtimes.get(path) ?? 0) + 1;
      mtimes.set(path, mtime);
      return mtime;
    },
    assetUrl: path => path,
  };
}
