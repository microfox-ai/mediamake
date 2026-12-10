import { transform } from 'sucrase';
import { engineTarget, isEngineImport, parseEngineNames, type EngineNames } from './engine-names';
import { hostModuleNames, isHostModule, loadHostModules } from './host-modules';
import { splitLazy } from './lazy';
import type { ProjectSource } from './source';
import type { KitApi, ProjectDefinition } from './types';

/*
 * Compiles a lyric project in the browser. Each file goes through sucrase (TypeScript, JSX,
 * imports → CommonJS) on its own and runs with a small `require`: relative imports load other
 * project files, the engine's names (@mediamake/engine/…, the studio's engine.json) load the
 * engine's files, package imports come from the app (host-modules.ts). An `import()` stays lazy:
 * its file is fetched and compiled when the code calls it (lazy.ts). The whole of
 * inexorablemaster2 (~60 files) takes well under a second.
 */

export type CompiledProject = {
  slug: string;
  project: ProjectDefinition;
  kit: KitApi;
  /** every export of the entry file, `default` (the project) included */
  entry: Record<string, unknown>;
  /**
   * every file in the module graph → the modified time it was compiled from. A file reached
   * through `import()` joins it when the code first loads it.
   */
  files: Record<string, number>;
};

export class CompileError extends Error {
  constructor(
    message: string,
    readonly file?: string,
  ) {
    super(message);
    this.name = 'CompileError';
  }
}

const REQUIRE = /\brequire\(\s*(['"])([^'"]+)\1\s*\)/g;
const SUFFIXES = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.ts', '/index.tsx', '/index.js'];
const KIT_FILES = ['src/kit/index.ts', 'src/kit/ProjectVideo.tsx'];

const dirname = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')));

const joinPath = (base: string, spec: string) => {
  const parts = base ? base.split('/') : [];
  for (const seg of spec.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
};

const toCommonJs = (file: string, text: string) => {
  try {
    return transform(text, {
      transforms: ['typescript', 'jsx', 'imports'],
      jsxRuntime: 'automatic',
      production: true,
      disableESTransforms: true,
      filePath: file,
    }).code;
  } catch (e) {
    throw new CompileError(`${file}: ${(e as Error).message}`, file);
  }
};

const readEngineNames = async (source: ProjectSource): Promise<EngineNames | null> =>
  parseEngineNames(
    (await source.readTexts(['engine.json']).catch(() => ({}) as Record<string, string | null>))['engine.json'],
  );

/** What the compiler knows of a project: its files, and the code compiled so far. */
type Graph = {
  source: ProjectSource;
  mtimes: Map<string, number>;
  engine: EngineNames | null;
  /** file → its CommonJS code (a .json file: its text) */
  code: Map<string, string>;
  /** "<file>\0<spec>" → the file it imports */
  resolved: Map<string, string>;
};

/** The studio file `spec` names when `file` imports it, or null for a package the app provides. */
const resolveSpec = (graph: Graph, file: string, spec: string): string | null => {
  if (!graph.engine && isEngineImport(spec)) {
    throw new CompileError(`${file}: '${spec}' needs a newer studio (one with engine.json). Update apps/studio.`, file);
  }
  const named = spec.startsWith('.') ? null : engineTarget(spec, graph.engine);
  if (!spec.startsWith('.') && named === null) return null;
  const base = named ?? joinPath(dirname(file), spec);
  const target = SUFFIXES.map(s => base + s).find(p => graph.mtimes.has(p));
  if (!target) throw new CompileError(`${file}: cannot find '${spec}'`, file);
  graph.resolved.set(`${file}\0${spec}`, target);
  return target;
};

/**
 * Reads and compiles `roots` and every file they require that the graph doesn't hold yet, a level
 * at a time, one request per level. An `import()` is not followed: it loads when it is called.
 * The new code joins the graph only once all of it compiled, so a load running beside this one
 * never sees a file whose imports are still missing. Resolves to the packages the new files import.
 */
async function walk(graph: Graph, roots: string[]): Promise<Set<string>> {
  const fresh = new Map<string, string>();
  const known = (f: string) => graph.code.has(f) || fresh.has(f);
  const packages = new Set<string>();
  let pending = roots.filter(f => !known(f));
  while (pending.length) {
    const texts = await graph.source.readTexts(pending);
    const next = new Set<string>();
    for (const file of pending) {
      const text = texts[file];
      if (text == null) throw new CompileError(`Could not read ${file}`, file);
      if (file.endsWith('.json')) {
        fresh.set(file, text);
        continue;
      }
      const out = splitLazy(toCommonJs(file, text)).code;
      fresh.set(file, out);
      for (const [, , spec] of out.matchAll(REQUIRE)) {
        const target = resolveSpec(graph, file, spec);
        if (target === null) packages.add(spec);
        else if (!known(target) && !pending.includes(target)) next.add(target);
      }
    }
    pending = [...next];
  }
  for (const [file, out] of fresh) if (!graph.code.has(file)) graph.code.set(file, out);
  return packages;
}

export async function compileProject(
  source: ProjectSource,
  slug: string,
): Promise<CompiledProject> {
  const mtimes = new Map((await source.listFiles(slug)).map(f => [f.path, f.mtime]));
  const entry = `projects/${slug}/video/index.tsx`;
  for (const f of [entry, ...KIT_FILES]) {
    if (!mtimes.has(f)) throw new CompileError(`Missing ${f}`, f);
  }

  // the engine's names: a studio from before them has no engine.json
  const graph: Graph = {
    source,
    mtimes,
    engine: await readEngineNames(source),
    code: new Map(),
    resolved: new Map(),
  };

  const host = new Map<string, Record<string, unknown>>();
  const addHost = async (packages: Set<string>) => {
    const missing = [...packages].filter(p => !isHostModule(p));
    if (missing.length) {
      throw new CompileError(
        `The editor can't provide ${missing.join(', ')}. It has: ${hostModuleNames().join(', ')}.`,
      );
    }
    const loaded = await loadHostModules(
      [...packages].filter(p => !host.has(p)),
      p => source.assetUrl(p),
    );
    for (const [spec, mod] of loaded) host.set(spec, mod);
  };

  await addHost(await walk(graph, [entry, ...KIT_FILES]));

  const files: Record<string, number> = {};
  const noteFiles = () => {
    for (const f of graph.code.keys()) if (!(f in files)) files[f] = mtimes.get(f) ?? 0;
  };

  // an import() called by the code: one load per target, however often it is called
  const lazyLoads = new Map<string, Promise<Record<string, unknown>>>();
  const loadLazy = async (target: string | null, spec: string): Promise<Record<string, unknown>> => {
    try {
      if (target === null) {
        await addHost(new Set([spec]));
        return host.get(spec)!;
      }
      await addHost(await walk(graph, [target]));
      // watched before it runs, so a fix on disk recompiles even when its code throws
      noteFiles();
      const exports = load(target);
      return target.endsWith('.json') ? { default: exports } : exports;
    } catch (e) {
      if (e instanceof CompileError) throw e;
      throw new CompileError(`${target ?? spec}: ${(e as Error).message}`, target ?? undefined);
    }
  };
  const lazyFor = (file: string) => (spec: string) => {
    let target: string | null;
    try {
      target = resolveSpec(graph, file, spec);
    } catch (e) {
      return Promise.reject(e);
    }
    const key = target ?? spec;
    let loading = lazyLoads.get(key);
    if (!loading) {
      loading = loadLazy(target, spec);
      // a load that failed is tried again on the next call
      loading.catch(() => lazyLoads.delete(key));
      lazyLoads.set(key, loading);
    }
    return loading;
  };

  const cache = new Map<string, { exports: Record<string, unknown> }>();
  const load = (file: string): Record<string, unknown> => {
    const hit = cache.get(file);
    if (hit) return hit.exports;
    const mod = { exports: {} as Record<string, unknown> };
    cache.set(file, mod);
    const text = graph.code.get(file)!;
    if (file.endsWith('.json')) {
      mod.exports = JSON.parse(text);
      return mod.exports;
    }
    const require = (spec: string) => {
      const target = graph.resolved.get(`${file}\0${spec}`);
      return target ? load(target) : host.get(spec);
    };
    try {
      // the sourceURL names the file in stack traces and the devtools Sources panel
      new Function('require', 'module', 'exports', '__lazy', `${text}\n//# sourceURL=lyrics:///${file}`)(
        require,
        mod,
        mod.exports,
        lazyFor(file),
      );
    } catch (e) {
      cache.delete(file);
      if (e instanceof CompileError) throw e;
      throw new CompileError(`${file}: ${(e as Error).message}`, file);
    }
    return mod.exports;
  };

  const entryExports = load(entry);
  const project = entryExports.default as ProjectDefinition | undefined;
  if (!project?.layers) {
    throw new CompileError(`${entry} must default-export defineProject({ ... })`, entry);
  }
  const kit = Object.assign({}, ...KIT_FILES.map(load)) as KitApi;
  if (typeof kit.makeProjectVideo !== 'function' || typeof kit.layerKeys !== 'function') {
    throw new CompileError(
      'This studio kit has no edit support yet (src/kit/edits.tsx). Update apps/studio.',
    );
  }
  noteFiles();
  return { slug, project, kit, entry: entryExports, files };
}

/** Files of the compiled graph whose modified time on disk (`now`) differs from when it compiled. */
export const changedFiles = (compiled: CompiledProject, now: Map<string, number>): string[] =>
  Object.entries(compiled.files)
    .filter(([file, mtime]) => now.get(file) !== mtime)
    .map(([file]) => file);
