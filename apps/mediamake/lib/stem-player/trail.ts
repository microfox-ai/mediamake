/*
 * The breadcrumbs: where the folder you are in is, from the highest folder the user gave that holds
 * it (the source) down to it. The tree's root is the folder that was asked for, never one above it,
 * so the folders above the root are only in the trail until the user goes up to one.
 */

export interface Crumb {
  name: string;
  /** How many folders above the tree's root it is: 0 for the root and the folders inside it. */
  up: number;
  /** Its path inside the root ('' for the root itself); '' above the root. */
  path: string;
  /** The folder the trail is for (the last crumb). */
  current: boolean;
}

/**
 * The trail to a folder. `trail` is the names from the source down to the tree's root (the root's own
 * last); `folderPath` is the folder's path inside the root ('' for the root).
 */
export function crumbsOf(trail: string[], folderPath: string): Crumb[] {
  const inside = folderPath.split('/').filter(Boolean);
  const above = trail.slice(0, -1).map((name, i) => ({ name, up: trail.length - 1 - i, path: '', current: false }));
  const root = { name: trail[trail.length - 1] ?? '', up: 0, path: '', current: false };
  const below = inside.map((name, i) => ({ name, up: 0, path: inside.slice(0, i + 1).join('/'), current: false }));
  const crumbs = [...above, root, ...below].filter(c => c.name);
  if (crumbs.length) crumbs[crumbs.length - 1].current = true;
  return crumbs;
}

/**
 * Which crumbs to show when the trail is longer than `max`: the source, a gap (the hidden ones, for a
 * menu) and the last ones. `max` counts the gap; where there is room for two or fewer, the gap and the
 * current folder only.
 */
export function foldCrumbs(crumbs: Crumb[], max = 5): { shown: (Crumb | 'gap')[]; hidden: Crumb[] } {
  if (crumbs.length <= Math.max(1, max)) return { shown: crumbs, hidden: [] };
  if (max < 3) return { shown: ['gap', crumbs[crumbs.length - 1]], hidden: crumbs.slice(0, -1) };
  const tail = crumbs.slice(-(max - 2));
  return { shown: [crumbs[0], 'gap', ...tail], hidden: crumbs.slice(1, crumbs.length - tail.length) };
}

/** How many crumbs fit a width (px), the gap counted. */
export const crumbsThatFit = (width: number) => (width >= 560 ? 7 : width >= 440 ? 5 : width >= 330 ? 4 : width >= 230 ? 3 : 2);

type ResolvingHandle = FileSystemDirectoryHandle & { resolve?: (other: FileSystemHandle) => Promise<string[] | null> };

/**
 * The highest of the folders the user gave that holds `dir`: its place in `places` and the names from
 * it down to `dir` (its own name last). Null when none is above it. A browser tells a folder's place
 * only inside another folder it was given, never on the disk.
 */
export async function trailAbove(places: FileSystemDirectoryHandle[], dir: FileSystemDirectoryHandle): Promise<{ index: number; parts: string[] } | null> {
  let best: { index: number; parts: string[] } | null = null;
  for (const [index, place] of places.entries()) {
    const parts = await Promise.resolve((place as ResolvingHandle).resolve?.(dir)).catch(() => null);
    if (parts?.length && (!best || parts.length > best.parts.length)) best = { index, parts };
  }
  return best;
}

/**
 * A folder opened by its path: the folder the trail starts in and the names below it down to the
 * folder. The trail starts under the home folder (Downloads, MediaMake…), else at the path's top.
 */
export function trailOfPath(absPath: string): { base: string; names: string[] } {
  const parts = absPath.split('/').filter(Boolean);
  const home = /^\/(Users|home)\/[^/]+\/./.test(absPath) ? 2 : 0;
  return { base: `/${parts.slice(0, home).join('/')}`.replace(/\/$/, ''), names: parts.slice(home) };
}

/**
 * How a link names the folder `up` levels above a root: the root's own link name without its last
 * folders, or, when that name is shorter than the way up, the trail from the source.
 */
export function jobAbove(job: string, trail: string[], up: number): string {
  const parts = job.split('/').filter(Boolean);
  return (parts.length > up ? parts.slice(0, -up) : trail.slice(0, Math.max(1, trail.length - up))).join('/');
}
