/**
 * scripts/which.ts: a program on the PATH as a path Node can start, on macOS, Linux and Windows
 * (PowerShell and cmd, which have no `which`, and Git Bash, whose `which` prints /c/… paths).
 *
 *   mm test:which
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onPath, windowsPath } from './which.ts';

/** A lookup that answers from a table ({ 'where.exe ffmpeg': '…' }); a missing entry is a failed lookup. */
const lookups = (table: Record<string, string>) => (cmd: string, args: string[]) => table[`${cmd} ${args.join(' ')}`];
const on = (...files: string[]) => (file: string) => files.includes(file);

test('Git Bash and Cygwin paths become Windows paths', () => {
  assert.equal(windowsPath('/c/Users/me/AppData/Local/Microsoft/WinGet/Links/ffprobe'), 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffprobe');
  assert.equal(windowsPath('/cygdrive/d/tools/ffmpeg.exe'), 'D:\\tools\\ffmpeg.exe');
  assert.equal(windowsPath('/d'), 'D:\\');
  assert.equal(windowsPath('C:\\already\\windows.exe'), 'C:\\already\\windows.exe');
  assert.equal(windowsPath('/usr/bin/ffmpeg'), '/usr/bin/ffmpeg');
});

test('macOS and Linux: which, checked on disk', () => {
  const run = lookups({ 'which ffmpeg': '/opt/homebrew/bin/ffmpeg\n' });
  assert.equal(onPath('ffmpeg', { platform: 'darwin', run, exists: on('/opt/homebrew/bin/ffmpeg') }), '/opt/homebrew/bin/ffmpeg');
  assert.equal(onPath('ffmpeg', { platform: 'darwin', run, exists: on() }), undefined);
  assert.equal(onPath('ffprobe', { platform: 'linux', run, exists: on('/opt/homebrew/bin/ffmpeg') }), undefined);
});

test('Windows: where.exe, its first .exe that is there', () => {
  const exe = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffprobe.exe';
  const run = lookups({ 'where.exe ffprobe': `C:\\tools\\ffprobe.cmd\r\nC:\\gone\\ffprobe.exe\r\n${exe}\r\n` });
  assert.equal(onPath('ffprobe', { platform: 'win32', run, exists: on('C:\\tools\\ffprobe.cmd', exe) }), exe);
});

test("Windows without where.exe's answer: Git Bash's which, made a Windows .exe path", () => {
  const exe = 'C:\\Users\\me\\scoop\\shims\\ffmpeg.exe';
  const run = lookups({ 'which ffmpeg': '/c/Users/me/scoop/shims/ffmpeg\n' });
  assert.equal(onPath('ffmpeg', { platform: 'win32', run, exists: on(exe) }), exe);
  // the /c/… path itself is never returned: Node can't start it
  assert.equal(onPath('ffmpeg', { platform: 'win32', run, exists: () => true }), exe);
});

test('nowhere: undefined, so the caller uses its fallback', () => {
  assert.equal(onPath('ffmpeg', { platform: 'win32', run: lookups({}), exists: () => true }), undefined);
  assert.equal(onPath('ffmpeg', { platform: 'darwin', run: lookups({}), exists: () => true }), undefined);
});
