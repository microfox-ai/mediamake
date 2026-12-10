import {
  detectLocalContentType,
  isNotFoundError,
} from '@/lib/local-media/file-access';

/*
 * Folder access for the revisions screen. Unlike the media library (read-only
 * file handles), revisions are written next to the video, so this asks for a
 * read-write directory handle. Chromium only.
 */

type PermissionMode = { mode: 'read' | 'readwrite' };
type PermissionedHandle = FileSystemHandle & {
  queryPermission?: (d: PermissionMode) => Promise<PermissionState>;
  requestPermission?: (d: PermissionMode) => Promise<PermissionState>;
};
type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
};
type PickerWindow = Window & {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    id?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: FileSystemHandle;
  }) => Promise<FileSystemDirectoryHandle>;
};

/** Chrome reopens the last folder used with this id. */
const PICKER_ID = 'mediamake-revisions';

export const REVISIONS_DIR_SUFFIX = '.revisions';

export type FolderSupport =
  | { supported: true }
  | { supported: false; reason: 'insecure' | 'browser' };

export function getFolderSupport(): FolderSupport {
  if (!window.isSecureContext) return { supported: false, reason: 'insecure' };
  const w = window as PickerWindow;
  if (
    typeof w.showDirectoryPicker !== 'function' ||
    typeof w.showOpenFilePicker !== 'function'
  ) {
    return { supported: false, reason: 'browser' };
  }
  return { supported: true };
}

/** Throws AbortError if the user closes the picker. A page that only reads opens it with `read`. */
export function pickFolder(
  startIn?: FileSystemHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<FileSystemDirectoryHandle> {
  const w = window as PickerWindow;
  return w.showDirectoryPicker!({
    id: PICKER_ID,
    mode,
    ...(startIn ? { startIn } : {}),
  });
}

export async function pickVideoFile(): Promise<FileSystemFileHandle> {
  const w = window as PickerWindow;
  const [handle] = await w.showOpenFilePicker!({
    multiple: false,
    id: PICKER_ID,
    types: [
      {
        description: 'Videos',
        accept: { 'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv'] },
      },
    ],
  });
  return handle;
}

export async function queryReadWrite(
  handle: FileSystemHandle,
): Promise<PermissionState> {
  const h = handle as PermissionedHandle;
  if (typeof h.queryPermission !== 'function') return 'granted';
  try {
    return await h.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

/** Needs a user gesture unless already granted. */
export async function requestReadWrite(
  handle: FileSystemHandle,
): Promise<PermissionState> {
  const h = handle as PermissionedHandle;
  if ((await queryReadWrite(handle)) === 'granted') return 'granted';
  if (typeof h.requestPermission !== 'function') return 'granted';
  try {
    return await h.requestPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

/** Read access only (a remembered folder a page reads from). Needs a user gesture unless already granted. */
export async function requestRead(
  handle: FileSystemHandle,
): Promise<PermissionState> {
  const h = handle as PermissionedHandle;
  if (typeof h.queryPermission !== 'function') return 'granted';
  try {
    if ((await h.queryPermission({ mode: 'read' })) === 'granted') return 'granted';
    if (typeof h.requestPermission !== 'function') return 'granted';
    return await h.requestPermission({ mode: 'read' });
  } catch {
    return 'prompt';
  }
}

/** Whether `file` lives directly in `dir` (not a subfolder). */
export async function isDirectChild(
  dir: FileSystemDirectoryHandle,
  file: FileSystemFileHandle,
): Promise<boolean> {
  try {
    const path = await dir.resolve(file);
    return Array.isArray(path) && path.length === 1;
  } catch {
    return false;
  }
}

export interface FolderVideo {
  name: string;
  handle: FileSystemFileHandle;
  size: number;
  lastModified: number;
}

export interface FolderListing {
  videos: FolderVideo[];
  /** Every .json file name, to find maps. */
  jsonFiles: string[];
  /** `<video>.revisions` folders. */
  revisionDirs: string[];
}

export async function listFolder(
  dir: FileSystemDirectoryHandle,
): Promise<FolderListing> {
  const videos: FolderVideo[] = [];
  const jsonFiles: string[] = [];
  const revisionDirs: string[] = [];
  for await (const entry of (dir as IterableDirectoryHandle).values()) {
    if (entry.name.startsWith('.')) continue;
    if (entry.kind === 'directory') {
      if (entry.name.endsWith(REVISIONS_DIR_SUFFIX))
        revisionDirs.push(entry.name);
      continue;
    }
    if (entry.name.toLowerCase().endsWith('.json')) {
      jsonFiles.push(entry.name);
      continue;
    }
    if (detectLocalContentType(entry.name) !== 'video') continue;
    try {
      const file = await (entry as FileSystemFileHandle).getFile();
      videos.push({
        name: entry.name,
        handle: entry as FileSystemFileHandle,
        size: file.size,
        lastModified: file.lastModified,
      });
    } catch {
      // Locked or vanished mid-scan — skip it.
    }
  }
  const byName = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true });
  videos.sort((a, b) => byName(a.name, b.name));
  jsonFiles.sort(byName);
  revisionDirs.sort(byName);
  return { videos, jsonFiles, revisionDirs };
}

export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** Map files to try for a video, best first. */
export function mapCandidates(videoName: string): string[] {
  const base = baseName(videoName);
  return [`${base}.map.json`, `${videoName}.map.json`, 'map.json'];
}

export function revisionsDirName(videoName: string): string {
  return `${baseName(videoName)}${REVISIONS_DIR_SUFFIX}`;
}

export async function getSubdir(
  dir: FileSystemDirectoryHandle,
  name: string,
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await dir.getDirectoryHandle(name, { create });
  } catch (err) {
    if (
      isNotFoundError(err) ||
      (err instanceof DOMException && err.name === 'TypeMismatchError')
    )
      return null;
    throw err;
  }
}

export async function readFileIn(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<File | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile();
  } catch (err) {
    if (
      isNotFoundError(err) ||
      (err instanceof DOMException && err.name === 'TypeMismatchError')
    )
      return null;
    throw err;
  }
}

export async function readJsonIn<T = unknown>(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<{ data: T; lastModified: number } | null> {
  const file = await readFileIn(dir, name);
  if (!file) return null;
  return {
    data: JSON.parse(await file.text()) as T,
    lastModified: file.lastModified,
  };
}

/**
 * Writes a file, creating it if needed. createWritable writes to a swap file
 * and swaps it in on close, so readers never see half a file.
 */
export async function writeFileIn(
  dir: FileSystemDirectoryHandle,
  name: string,
  data: Blob | string,
): Promise<number> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(data);
  } finally {
    await writable.close();
  }
  return (await handle.getFile()).lastModified;
}

export async function removeFileIn(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<void> {
  try {
    await dir.removeEntry(name);
  } catch (err) {
    if (!isNotFoundError(err)) throw err;
  }
}

export async function listFileNames(
  dir: FileSystemDirectoryHandle,
): Promise<string[]> {
  const names: string[] = [];
  for await (const entry of (dir as IterableDirectoryHandle).values()) {
    if (entry.kind === 'file' && !entry.name.startsWith('.'))
      names.push(entry.name);
  }
  return names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export interface SourceFolder {
  /** Path inside the source, e.g. "my-song/v5" ("" for the source itself). */
  path: string;
  handle: FileSystemDirectoryHandle;
  videos: Omit<FolderVideo, 'handle'>[];
}

const SKIP_DIRS = new Set(['node_modules']);

/**
 * Every folder under `root` (a few levels deep) that holds videos. Revision
 * folders, hidden folders and node_modules are skipped.
 */
export async function scanSource(
  root: FileSystemDirectoryHandle,
  { maxDepth = 3, limit = 500 }: { maxDepth?: number; limit?: number } = {},
): Promise<SourceFolder[]> {
  const found: SourceFolder[] = [];
  let videoCount = 0;
  const walk = async (
    dir: FileSystemDirectoryHandle,
    path: string,
    depth: number,
  ) => {
    const videos: SourceFolder['videos'] = [];
    const subdirs: FileSystemDirectoryHandle[] = [];
    for await (const entry of (dir as IterableDirectoryHandle).values()) {
      if (entry.name.startsWith('.') || videoCount >= limit) continue;
      if (entry.kind === 'directory') {
        if (
          !entry.name.endsWith(REVISIONS_DIR_SUFFIX) &&
          !SKIP_DIRS.has(entry.name)
        ) {
          subdirs.push(entry as FileSystemDirectoryHandle);
        }
        continue;
      }
      if (detectLocalContentType(entry.name) !== 'video') continue;
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        videos.push({
          name: entry.name,
          size: file.size,
          lastModified: file.lastModified,
        });
        videoCount++;
      } catch {
        // Locked or vanished mid-scan — skip it.
      }
    }
    if (videos.length) {
      videos.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
      found.push({ path, handle: dir, videos });
    }
    if (depth >= maxDepth) return;
    for (const sub of subdirs)
      await walk(sub, path ? `${path}/${sub.name}` : sub.name, depth + 1);
  };
  await walk(root, '', 0);
  return found.sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true }),
  );
}

/** The folders a source path walks through, or null when a part can't be a folder name. */
const pathParts = (path: string): string[] | null => {
  const parts = path.split('/').filter(p => p && p !== '.');
  return parts.some(p => p === '..' || p.includes('\\')) ? null : parts;
};

/**
 * The folder a review link names, found by walking its path under a source folder, without a
 * scan. Links name the folder by its path under studio/out
 * ("quicksilverxkingpin/shorts/s01"), so the source can be out itself, a folder above it
 * (studio, the repo) or a folder inside it. `path` is the folder's path in the source, as
 * scanSource writes it. Null when the folder isn't there, or doesn't hold `video`.
 */
export async function findLinkedFolder(
  root: FileSystemDirectoryHandle,
  linkPath: string,
  video?: string,
): Promise<{ path: string; handle: FileSystemDirectoryHandle } | null> {
  const parts = pathParts(linkPath);
  if (!parts) return null;
  const tries = [
    parts,
    ['out', ...parts],
    ['studio', 'out', ...parts],
    ['apps', 'studio', 'out', ...parts],
    // the folder's name before it became studio (2026-11)
    ['lyrics_videos', 'out', ...parts],
    ['apps', 'lyrics_videos', 'out', ...parts],
  ];
  // A source inside out/ (the channel's folder): the rest of the path after its name.
  parts.forEach((part, i) => {
    if (part === root.name) tries.push(parts.slice(i + 1));
  });
  const seen = new Set<string>();
  for (const attempt of tries) {
    const path = attempt.join('/');
    if (seen.has(path)) continue;
    seen.add(path);
    try {
      let dir = root;
      for (const part of attempt) dir = await dir.getDirectoryHandle(part);
      if (video) await dir.getFileHandle(video);
      return { path, handle: dir };
    } catch {
      // Not under this source this way.
    }
  }
  return null;
}
