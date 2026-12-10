import { TYPE_PATH } from '@/lib/typokinetics/type-file';
import { getSubdir, readFileIn, writeFileIn } from '@/lib/revisions/fs';
import { swapPathFor, type ProjectSource } from './source';
import { mediaKindOf, type CodeFile, type MediaFile, type ProjectEntry } from './types';

/*
 * Lyric projects from a folder the user picks (File System Access API, Chromium only), the way
 * /revisions opens folders. Works on the deployed site: files are read in the browser and nothing
 * is uploaded. The only writes are a project's video/edits.json, its video/type.json (the Lyric
 * Maker's score) and files the user swaps in (input/swaps/).
 *
 * The projects and the engine they import (src/, catalog/) are side by side in apps/studio. Once
 * `mm migrate` has moved the projects to the workspace (~/MediaMake), they are in two folders: the
 * user picks the workspace, then the studio once for its engine (remembered with the workspace).
 */

type IterableDir = FileSystemDirectoryHandle & {
  values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
};

const CODE = /\.(tsx?|jsx?|mjs|cjs|json)$/;
/** Folders of a project that hold media or notes, never code. */
const NOT_CODE = new Set(['input', 'analysis', 'archive', 'handoff', 'tools', 'out']);
/** Folders no scene reads from: left out of the asset map. */
const NOT_ASSETS = new Set(['analysis', 'archive', 'handoff', 'tools', 'out']);
const EDITS_PATH = /^projects\/[^/]+\/video\/edits\.json$/;

const isHidden = (name: string) => name.startsWith('.') || name === 'node_modules';

async function dirAt(
  root: FileSystemDirectoryHandle,
  parts: string[],
): Promise<FileSystemDirectoryHandle | null> {
  let dir: FileSystemDirectoryHandle | null = root;
  for (const part of parts) {
    if (!dir) return null;
    dir = await getSubdir(dir, part, false);
  }
  return dir;
}

const splitPath = (path: string) => {
  const parts = path.split('/');
  return { dirs: parts.slice(0, -1), name: parts[parts.length - 1] };
};

async function fileAt(root: FileSystemDirectoryHandle, path: string): Promise<File | null> {
  const { dirs, name } = splitPath(path);
  const dir = await dirAt(root, dirs);
  return dir ? readFileIn(dir, name) : null;
}

/** Visits every file under `dir` (paths relative to it), skipping folders named in `skip`. */
async function walk(
  dir: FileSystemDirectoryHandle,
  skip: Set<string>,
  visit: (path: string, handle: FileSystemFileHandle) => Promise<void>,
  prefix = '',
): Promise<void> {
  const tasks: Promise<void>[] = [];
  for await (const entry of (dir as IterableDir).values()) {
    if (isHidden(entry.name)) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      if (!skip.has(entry.name)) tasks.push(walk(entry, skip, visit, path));
    } else {
      tasks.push(visit(path, entry));
    }
  }
  await Promise.all(tasks);
}

type PickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
};

/**
 * Throws AbortError if the user closes the picker. Chrome reopens the last folder picked with this id.
 * A page that only reads opens it with `read`, and asks for write access when it first writes.
 */
export const pickDirectory = (mode: 'read' | 'readwrite' = 'readwrite') =>
  (window as PickerWindow).showDirectoryPicker!({
    id: 'mediamake-remotion-editor',
    mode,
  });

/**
 * The studio folder inside what the user picked: the folder itself, its studio
 * child, or apps/studio when they picked the repo. Null when none of those has
 * projects/ and src/kit/.
 */
export async function findLyricsRoot(
  picked: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle | null> {
  // lyrics_videos: the folder's name before it became studio (2026-11), in checkouts not yet updated
  for (const parts of [[], ['studio'], ['apps', 'studio'], ['lyrics_videos'], ['apps', 'lyrics_videos']]) {
    const dir = await dirAt(picked, parts);
    if (dir && (await dirAt(dir, ['projects'])) && (await fileAt(dir, 'src/kit/index.ts'))) {
      return dir;
    }
  }
  return null;
}

/** A workspace in what the user picked (the folder itself, or its MediaMake child): projects/ with no engine beside it. */
export async function findWorkspaceRoot(
  picked: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle | null> {
  for (const parts of [[], ['MediaMake']]) {
    const dir = await dirAt(picked, parts);
    if (dir && (await dirAt(dir, ['projects'])) && !(await fileAt(dir, 'src/kit/index.ts'))) return dir;
  }
  return null;
}

/** The studio's engine in what the user picked: apps/studio, the repo, or the folder holding studio/. */
export async function findEngineRoot(
  picked: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle | null> {
  for (const parts of [[], ['studio'], ['apps', 'studio'], ['lyrics_videos'], ['apps', 'lyrics_videos']]) {
    const dir = await dirAt(picked, parts);
    if (dir && (await fileAt(dir, 'src/kit/index.ts'))) return dir;
  }
  return null;
}

type ReadableHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'read' }) => Promise<PermissionState>;
};

/** Read access to a remembered folder (a prompt needs the click that opened the workspace). */
async function canRead(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as ReadableHandle;
  try {
    if (!h.queryPermission || (await h.queryPermission({ mode: 'read' })) === 'granted') return true;
    return (await h.requestPermission?.({ mode: 'read' })) === 'granted';
  } catch {
    return false;
  }
}

/**
 * What a pick stands for: { root, engine } to open (the same folder for apps/studio or the repo;
 * a workspace and the studio picked for its engine, `engine`), { workspace } when a workspace still
 * needs its studio picked, null when it is neither.
 */
export async function studioFolders(
  picked: FileSystemDirectoryHandle,
  engine?: FileSystemDirectoryHandle,
): Promise<
  | { root: FileSystemDirectoryHandle; engine: FileSystemDirectoryHandle }
  | { workspace: FileSystemDirectoryHandle }
  | null
> {
  const studio = await findLyricsRoot(picked);
  if (studio) return { root: studio, engine: studio };
  const workspace = await findWorkspaceRoot(picked);
  if (!workspace) return null;
  const engineRoot = engine && (await canRead(engine)) ? await findEngineRoot(engine).catch(() => null) : null;
  return engineRoot ? { root: workspace, engine: engineRoot } : { workspace };
}

/** The picker for the studio a workspace takes its engine from (needs a click). */
export const pickEngineDirectory = () =>
  (window as PickerWindow).showDirectoryPicker!({
    id: 'mediamake-studio-engine',
    mode: 'read',
  });

export class FolderSource implements ProjectSource {
  readonly kind = 'folder' as const;
  readonly label: string;
  /** projects/-relative path → blob URL, for the open project */
  private assets = new Map<string, string>();
  /** the images, clips and sounds among them */
  private media: MediaFile[] = [];
  private warned = new Set<string>();

  constructor(
    /** where projects/ (and out/) are: apps/studio, or the workspace */
    readonly root: FileSystemDirectoryHandle,
    /** what the user picked (root may be inside it) */
    readonly picked: FileSystemDirectoryHandle,
    /** where the engine is (src/, catalog/): root itself, or the studio picked for a workspace */
    readonly engine: FileSystemDirectoryHandle = root,
  ) {
    this.label = picked === root ? root.name : `${picked.name} › ${root.name}`;
  }

  async listProjects(): Promise<ProjectEntry[]> {
    const projects = await dirAt(this.root, ['projects']);
    if (!projects) return [];
    const out: ProjectEntry[] = [];
    for await (const entry of (projects as IterableDir).values()) {
      if (entry.kind !== 'directory' || entry.name.startsWith('_') || isHidden(entry.name)) continue;
      const video = await getSubdir(entry, 'video', false);
      const index = video ? await readFileIn(video, 'index.tsx') : null;
      if (!video || !index) continue;
      const manifest = await readFileIn(entry, 'manifest.json')
        .then(async f =>
          f ? (JSON.parse(await f.text()) as { title?: string; artist?: string }) : null,
        )
        .catch(() => null);
      let modified = index.lastModified;
      let hasEdits = false;
      await walk(video, new Set(), async (path, handle) => {
        if (!CODE.test(path)) return;
        modified = Math.max(modified, (await handle.getFile()).lastModified);
        if (path === 'edits.json') hasEdits = true;
      });
      out.push({
        slug: entry.name,
        title: manifest?.title,
        artist: manifest?.artist,
        hasManifest: !!manifest,
        hasEdits,
        modified,
      });
    }
    return out.sort((a, b) => b.modified - a.modified);
  }

  async listFiles(slug: string): Promise<CodeFile[]> {
    const out: CodeFile[] = [];
    const collect = (prefix: string) => async (path: string, handle: FileSystemFileHandle) => {
      if (CODE.test(path)) {
        out.push({ path: `${prefix}/${path}`, mtime: (await handle.getFile()).lastModified });
      }
    };
    const src = await dirAt(this.engine, ['src']);
    if (src) await walk(src, new Set(), collect('src'));
    // the waveform catalog (waves, font sets, caption setups): src/mediamake/look.ts imports it
    const catalog = await dirAt(this.engine, ['catalog']);
    if (catalog) await walk(catalog, new Set(), collect('catalog'));
    const project = await dirAt(this.root, ['projects', slug]);
    if (project) await walk(project, NOT_CODE, collect(`projects/${slug}`));
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  async readTexts(paths: string[]): Promise<Record<string, string | null>> {
    const out: Record<string, string | null> = {};
    await Promise.all(
      paths.map(async path => {
        out[path] = CODE.test(path)
          ? await fileAt(path.startsWith('projects/') ? this.root : this.engine, path)
              .then(f => f?.text() ?? null)
              .catch(() => null)
          : null;
      }),
    );
    return out;
  }

  async writeText(path: string, text: string): Promise<number> {
    if (!EDITS_PATH.test(path) && !TYPE_PATH.test(path)) throw new Error('Only video/edits.json and video/type.json can be written');
    const { dirs, name } = splitPath(path);
    // the project's video folder must be there already: nothing is made
    const dir = await dirAt(this.root, dirs);
    if (!dir) throw new Error(`${dirs.join('/')} is missing`);
    return writeFileIn(dir, name, text);
  }

  assetUrl(publicPath: string): string {
    if (/^(https?:|data:|blob:)/.test(publicPath)) return publicPath;
    const key = publicPath.replace(/^\/+/, '');
    const url = this.assets.get(key);
    if (url) return url;
    if (!this.warned.has(key)) {
      this.warned.add(key);
      console.warn(`[remotion-editor] ${key} is not in the opened project's folder`);
    }
    // a request that fails with the missing path in it, as a missing static file would
    return `${window.location.origin}/__missing__/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  /**
   * staticFile() has to answer synchronously, so every file of the project gets a blob URL up
   * front. Files on disk stay on disk: a blob URL of a picked file reads it only when used.
   * The previous map is released a little later, after the Player has moved to the new one.
   */
  async prepare(slug: string, onProgress?: (message: string) => void): Promise<void> {
    const next = new Map<string, string>();
    const media: MediaFile[] = [];
    const project = await dirAt(this.root, ['projects', slug]);
    if (project) {
      await walk(project, NOT_ASSETS, async (path, handle) => {
        const file = await handle.getFile();
        const key = `${slug}/${path}`;
        next.set(key, URL.createObjectURL(file));
        const kind = mediaKindOf(path);
        if (kind) media.push({ path: key, kind, size: file.size });
        if (next.size % 100 === 0) onProgress?.(`Reading files… ${next.size}`);
      });
    }
    const previous = this.assets;
    this.assets = next;
    this.media = media.sort((a, b) => a.path.localeCompare(b.path));
    this.warned.clear();
    setTimeout(() => previous.forEach(url => URL.revokeObjectURL(url)), 10_000);
  }

  async listMedia(slug: string): Promise<MediaFile[]> {
    return this.media.filter(m => m.path.startsWith(`${slug}/`));
  }

  async writeSwap(slug: string, file: File): Promise<string> {
    let path = swapPathFor(slug, file.name);
    const { dirs, name } = splitPath(`projects/${path}`);
    let dir: FileSystemDirectoryHandle | null = this.root;
    for (const part of dirs) dir = dir && (await getSubdir(dir, part, true));
    if (!dir) throw new Error(`Could not create ${dirs.join('/')}`);
    // never over another file: a second swap in the same second gets -2, -3…
    let finalName = name;
    for (let n = 2; await readFileIn(dir, finalName); n++) {
      finalName = name.replace(/(\.[^.]*)?$/, `-${n}$1`);
    }
    path = `${path.slice(0, path.length - name.length)}${finalName}`;
    await writeFileIn(dir, finalName, file);
    this.assets.set(path, URL.createObjectURL(file));
    const kind = mediaKindOf(path);
    if (kind) this.media = [...this.media, { path, kind, size: file.size }];
    return path;
  }

  dispose(): void {
    this.assets.forEach(url => URL.revokeObjectURL(url));
    this.assets.clear();
  }
}
