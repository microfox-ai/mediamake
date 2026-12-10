import type { ProjectSource } from '../remotion-editor/source';

/**
 * The engine as the site serves it: the public repo's own studio files (src, catalog, engine.json),
 * copied to public/engine/<id>/ by `node tools/typokinetics.mjs engine` and listed in
 * public/engine/index.json. No folder to pick.
 */
export type EngineIndex = {
  schema: 'mediamake.engine-files/v1';
  id: string;
  version: string;
  /** every file's path in the studio folder, with its size in bytes */
  files: Record<string, number>;
};

const BASE = '/engine';

const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

/** The site's engine list, or null when the site has none (a build that did not write it). */
export const loadEngineIndex = async (
  base: string = BASE,
  fetcher: typeof fetch = fetch,
): Promise<EngineIndex | null> => {
  try {
    const res = await fetcher(`${base}/index.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    const index = (await res.json()) as EngineIndex;
    return index?.schema === 'mediamake.engine-files/v1' ? index : null;
  } catch {
    return null;
  }
};

/** Lists and reads the engine's files. It has no projects and writes nothing. */
export const hostedSource = (
  index: EngineIndex,
  base: string = BASE,
  fetcher: typeof fetch = fetch,
): ProjectSource => ({
  kind: 'repo',
  label: 'The site',
  async listProjects() {
    return [];
  },
  async listFiles() {
    // a deploy's files never change: a modified time of 0 gives the disk watch nothing to find
    return Object.keys(index.files).map(path => ({ path, mtime: 0 }));
  },
  async readTexts(paths) {
    const entries = await Promise.all(
      paths.map(async (path): Promise<[string, string | null]> => {
        if (!(path in index.files)) return [path, null];
        const res = await fetcher(`${base}/${index.id}/${encodePath(path)}`);
        return [path, res.ok ? await res.text() : null];
      }),
    );
    return Object.fromEntries(entries);
  },
  async writeText() {
    throw new Error("The site's engine can't be changed");
  },
  assetUrl(publicPath) {
    if (/^(https?:|data:|blob:)/.test(publicPath)) return publicPath;
    // the engine has no project files: a request that fails with the path in it, as a missing static file would
    return `/__missing__/${encodePath(publicPath.replace(/^\/+/, ''))}`;
  },
});
