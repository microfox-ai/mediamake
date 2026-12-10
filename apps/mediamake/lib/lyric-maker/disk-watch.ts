/**
 * The Lyric Maker's disk watch on `next dev`: is there a change to the styles' code that the playing
 * preview was not compiled from? One check at a time, none while a compile runs, and a recompile it
 * starts is waited for, so a change already being compiled is never a new change; a file that changes
 * again meanwhile is seen by the first check after the compile lands.
 */
import { changedFiles, type CompiledProject } from '../remotion-editor/compile';

export type DiskWatch = {
  /** the files the playing preview was compiled from, with their modified times; null when none plays */
  compiled: () => Record<string, number> | null;
  /** whether a compile is running (a pick, a picture, a change): what it read is checked once it lands */
  compiling: () => boolean;
  /** the files on disk now; null when they can't be listed */
  list: () => Promise<{ path: string; mtime: number }[] | null>;
  /** compiles again; resolves once that compile has landed (or was overtaken) */
  recompile: () => Promise<void>;
};

/** A check to call on focus and on a timer: resolves to whether it compiled again. */
export const diskWatch = (watch: DiskWatch) => {
  let checking = false;
  return async (): Promise<boolean> => {
    if (checking || watch.compiling()) return false;
    checking = true;
    try {
      const files = watch.compiled();
      if (!files) return false;
      const listed = await watch.list();
      // another compile landed or started meanwhile: the next check compares with it
      if (!listed || watch.compiled() !== files || watch.compiling()) return false;
      const now = new Map(listed.map(f => [f.path, f.mtime]));
      // the preview's own entry lives only in memory: the styles' code is what is watched
      const changed = changedFiles({ files } as CompiledProject, now).filter(file => !file.startsWith('projects/'));
      if (!changed.length) return false;
      await watch.recompile();
      return true;
    } finally {
      checking = false;
    }
  };
};
