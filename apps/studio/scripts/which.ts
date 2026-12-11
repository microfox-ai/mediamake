/**
 * which: where a program on this computer's PATH is, as a path Node can start (spawnSync,
 * execFileSync), or undefined when it isn't there.
 *
 * macOS and Linux ask `which`. Windows asks `where.exe` and takes the first .exe: PowerShell and cmd
 * have no `which`, and Git Bash's prints a POSIX path (/c/Users/…/ffprobe) that Node can't start.
 * Without where.exe it falls back to `which` and turns a /c/… path into C:\…. Every answer is
 * checked on disk, so a caller's fallback (an npm build, a folder of its own) is used only when the
 * program really isn't there.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

type Deps = {
  platform?: NodeJS.Platform;
  /** runs a lookup command and returns its stdout, or undefined when it failed */
  run?: (cmd: string, args: string[]) => string | undefined;
  exists?: (file: string) => boolean;
};

const runLookup = (cmd: string, args: string[]): string | undefined => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  return r.status === 0 ? r.stdout : undefined;
};

const lines = (out: string | undefined) => (out ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

/** A Git Bash / MSYS / Cygwin path (/c/Users/x, /cygdrive/c/Users/x) as Windows writes it (C:\Users\x). */
export const windowsPath = (p: string): string => {
  const m = p.match(/^\/(?:cygdrive\/)?([a-zA-Z])(?:\/(.*))?$/);
  return m ? `${m[1].toUpperCase()}:\\${(m[2] ?? '').replace(/\//g, '\\')}` : p;
};

export function onPath(bin: string, { platform = process.platform, run = runLookup, exists = fs.existsSync }: Deps = {}): string | undefined {
  if (platform !== 'win32') {
    const found = lines(run('which', [bin]))[0];
    return found && exists(found) ? found : undefined;
  }
  const exe = lines(run('where.exe', [bin])).find(p => /\.(exe|com)$/i.test(p) && exists(p));
  if (exe) return exe;
  // no where.exe (or it found only a .cmd): Git Bash's which, its /c/…/ffprobe made C:\…\ffprobe.exe
  for (const p of lines(run('which', [bin])).map(windowsPath)) {
    const file = /\.(exe|com)$/i.test(p) ? p : `${p}.exe`;
    if (exists(file)) return file;
  }
  return undefined;
}
