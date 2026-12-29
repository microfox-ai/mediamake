import { REMASTER_WORKFLOW } from '@/lib/file-revisions/revision-file';
import { normalizeIndex } from '@/lib/file-revisions/sets';
import type { ImageSetIndex } from '@/lib/file-revisions/types';
import { readJsonIn } from '@/lib/revisions/fs';
import { commonPrefix, isAudio, isVersionsFolder, linkTries, normalizeRemaster, pathParts, skipFolder, tracksOf, type TrackFile } from './tracks';
import type { RemasterIndex } from './types';

/*
 * Reading one folder for the sidebar's tree: its tracks and its subfolders, nothing below. A folder
 * is read when it is expanded, so a channel folder with a hundred songs opens as fast as a stems
 * folder. Also: walking a review link's path under a root, and the set a versions folder's
 * revision files describe.
 */

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
};

export interface FolderListing {
  tracks: TrackFile[];
  folders: { name: string; handle: FileSystemDirectoryHandle }[];
  /** The folder holds the versions of one song (see isVersionsFolder). */
  versions: boolean;
  remaster: RemasterIndex | null;
  /** The folder's own index.json, when it has one (the file revisions' contract). */
  index: ImageSetIndex | null;
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export async function readFolder(dir: FileSystemDirectoryHandle, parentName?: string): Promise<FolderListing> {
  const files: string[] = [];
  const folders: FolderListing['folders'] = [];
  for await (const entry of (dir as IterableDirectoryHandle).values()) {
    if (entry.kind === 'file') files.push(entry.name);
    else if (!skipFolder(entry.name)) folders.push({ name: entry.name, handle: entry as FileSystemDirectoryHandle });
  }
  folders.sort((a, b) => byName(a.name, b.name));
  const audio = files.some(isAudio);
  const json = async <T>(name: string, read: (raw: unknown) => T | null): Promise<T | null> => {
    if (!audio || !files.includes(name)) return null;
    try {
      const res = await readJsonIn(dir, name);
      return res ? read(res.data) : null;
    } catch {
      return null;
    }
  };
  const remaster = await json('remaster.json', normalizeRemaster);
  const index = await json('index.json', raw => normalizeIndex(raw, dir.name));
  const order = index?.styles.flatMap(s => s.variants.flatMap(v => [v.file, v.id]));
  return { tracks: tracksOf(files, { remaster, order }), folders, versions: audio && isVersionsFolder(dir.name, parentName, files), remaster, index };
}

async function hasAudio(dir: FileSystemDirectoryHandle): Promise<boolean> {
  for await (const entry of (dir as IterableDirectoryHandle).values()) if (entry.kind === 'file' && isAudio(entry.name)) return true;
  return false;
}

/** A folder under a place the user gave that a link may name. */
export interface LinkHit {
  /** The folders from the place down to it ([] when it is the place itself). */
  parts: string[];
  dir: FileSystemDirectoryHandle;
  /** How many of the link's folders, counted from its end, the names agree on (the place's own name counts). */
  named: number;
  /** The place's own name is in the link, just above `parts` (or the whole link is under the place). */
  anchored: boolean;
  /** Nothing about it is left to doubt, so it opens with no one asked (see findFolder). */
  sure: boolean;
}

/** The path a folder's own remaster.json or index.json gives it (the skill that prints the link writes it), when it has one. */
async function ownPath(dir: FileSystemDirectoryHandle): Promise<string | null> {
  for (const name of ['remaster.json', 'index.json']) {
    const res = await readJsonIn<{ path?: unknown }>(dir, name).catch(() => null);
    const path = res?.data?.path;
    if (typeof path === 'string' && path.trim()) return path;
  }
  return null;
}

/** Whether an absolute path ends with the link's folders. */
function endsWith(absPath: string, parts: string[]): boolean {
  const own = absPath.split(/[\\/]/).filter(Boolean).slice(-parts.length);
  return own.length === parts.length && own.every((p, i) => p.normalize('NFC') === parts[i].normalize('NFC'));
}

/** The better of two hits: a sure one, then the one more of the link's names agree on, then the nearer. */
const better = (a: LinkHit, b: LinkHit) => Number(b.sure) - Number(a.sure) || b.named - a.named || a.parts.length - b.parts.length;

/**
 * The folder a review link names (`?job=AMZ/fma-edwardeleric/remaster/v1`), looked for under a place the
 * user gave: null when the place doesn't hold it. Only a folder with audio counts.
 *
 * A browser never says where a folder is, only its name, and every song has a `remaster/v1`. So a hit is
 * only `sure` when what is known agrees with the link: every folder of the link by name, or all but its
 * first (the song's folder given alone, or kept somewhere else), or the path the folder's own
 * remaster.json / index.json gives. A hit on fewer names whose own file names another path is no hit.
 */
export async function findFolder(root: FileSystemDirectoryHandle, linkPath: string): Promise<LinkHit | null> {
  const link = pathParts(linkPath) ?? [];
  let best: LinkHit | null = null;
  for (const attempt of linkTries(linkPath, root.name)) {
    try {
      let dir = root;
      for (const part of attempt) dir = await dir.getDirectoryHandle(part);
      if (!(await hasAudio(dir))) continue;
      // every try is the end of the link: the folder above it in the link is the place itself, or is not
      const whole = attempt.length === link.length;
      const anchored = whole || link[link.length - attempt.length - 1] === root.name;
      const named = whole ? link.length : attempt.length + (anchored ? 1 : 0);
      let sure = named === link.length;
      if (!sure) {
        const own = await ownPath(dir);
        if (own && !endsWith(own, link)) continue;
        sure = !!own || named === link.length - 1;
      }
      const hit: LinkHit = { parts: attempt, dir, named, anchored, sure };
      if (!best || better(hit, best) < 0) best = hit;
    } catch {
      // not under this root this way
    }
  }
  return best;
}

const sameEntry = async (a: FileSystemDirectoryHandle, b: FileSystemDirectoryHandle) => a === b || (await a.isSameEntry(b).catch(() => false));

/**
 * Where a link's folder is, among several folders the user gave. `index` is the place in `places`; null when
 * none of them holds it for sure.
 *
 * By itself (a link opened, a page reloaded) only a sure hit opens, and only when no other folder fits the
 * link as well: two songs' `remaster` folders both fit `remaster/v1`, and the page asks instead of guessing.
 * The same folder reached from two places is one folder: the nearer place is used, so a song's own folder
 * comes before a folder of every song that also holds it. `picked` is for a folder the user just chose for a
 * waiting link: its own name being in the link is their word that it is the one.
 */
export async function findNearest(
  places: FileSystemDirectoryHandle[],
  linkPath: string,
  opts: { picked?: boolean } = {},
): Promise<(LinkHit & { handle: FileSystemDirectoryHandle; index: number }) | null> {
  const hits: (LinkHit & { handle: FileSystemDirectoryHandle; index: number })[] = [];
  for (const [index, handle] of places.entries()) {
    const hit = await findFolder(handle, linkPath).catch(() => null);
    if (hit) hits.push({ ...hit, handle, index });
  }
  hits.sort(better);
  const [best, ...rest] = hits;
  if (!best) return null;
  if (!best.sure && !(opts.picked && best.anchored)) return null;
  let nearest = best;
  for (const other of rest) {
    const same = await sameEntry(other.dir, best.dir);
    if (!same && !opts.picked && other.sure && other.named === best.named) return null;
    if (same && other.parts.length < nearest.parts.length) nearest = other;
  }
  return nearest;
}

/**
 * A folder's tracks as the revision files describe a set (lib/file-revisions): what the Markdown
 * for Claude is written from. `path` is the folder's absolute path when the screen knows it.
 */
export function reviewIndex(name: string, listing: Pick<FolderListing, 'tracks' | 'remaster' | 'index'>, opts: { ladder: boolean; versions?: boolean; path?: string }): ImageSetIndex {
  // versions of one song to choose between (a final, drops), or just tracks someone left notes on
  const versions = opts.versions ?? opts.ladder;
  const { tracks, remaster, index } = listing;
  const fromNames = commonPrefix(tracks.map(t => t.id)).replace(/[\s\-_]+$/, '');
  const title = remaster?.title ?? (index?.title && index.title !== name ? index.title : undefined) ?? (fromNames || name);
  const path = index?.path ?? remaster?.path ?? opts.path;
  return {
    ...(index ?? { job: name }),
    kind: versions ? 'remaster' : 'audio',
    title,
    workflow: index?.workflow ?? remaster?.workflow ?? (opts.ladder ? REMASTER_WORKFLOW : undefined),
    path,
    // the folder may be just "v1": the Markdown names the full path so Claude finds the right song
    location: index?.location ?? path,
    ...(versions ? { pick: index?.pick ?? { max: 1, label: 'Final' } } : {}),
    styles: [{ id: versions ? 'ladder' : 'tracks', name: versions ? 'Versions' : 'Tracks', variants: tracks.map(t => ({ id: t.id, file: t.file, note: t.info?.note ?? t.info?.label })) }],
  };
}
