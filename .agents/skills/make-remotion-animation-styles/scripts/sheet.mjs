#!/usr/bin/env node
/**
 * sheet.mjs <slug> <style id> <seconds,seconds,…> [--scale=0.6]
 *
 * Stills of one style at the given seconds, joined side by side into one picture to look at:
 * out/<slug>/sheets/<style id>.jpg. A later sheet of the same style is kept beside the earlier ones
 * (<style id>-2.jpg, -3 …), so two rounds can be compared.
 *
 * `mm stills` can't name a look: it draws the style that `show` names in the project's
 * video/index.tsx. So this sets `show` to the style first, and leaves it there: it is the style
 * being worked on. Needs mm and ffmpeg (mm doctor checks both).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};

const words = process.argv.slice(2).filter(a => !a.startsWith('--'));
const [slug, style, at] = words;
const scale = Number(process.argv.find(a => a.startsWith('--scale='))?.split('=')[1] ?? 0.6);
if (!slug || !style || !at || !(scale > 0)) fail('Usage: sheet.mjs <slug> <style id> <seconds,seconds,…> [--scale=0.6]', 2);

const run = (command, args) => spawnSync(command, args, { encoding: 'utf8', shell: process.platform === 'win32' });

const ws = run('mm', ['workspace', '--json']);
if (ws.status !== 0) fail(`mm workspace failed:\n${ws.stderr || ws.stdout || ws.error?.message}`);
const { folders } = JSON.parse(ws.stdout.slice(ws.stdout.indexOf('{')));

const index = path.join(folders.projects, slug, 'video', 'index.tsx');
if (!fs.existsSync(index)) fail(`No project file at ${index}`);
const code = fs.readFileSync(index, 'utf8');
const show = /show:\s*(['"])[^'"]*\1/;
if (!show.test(code)) fail(`${index} names no style to show: add show: '${style}' to styledShot.`);
const next = code.replace(show, `show: '${style}'`);
if (next !== code) fs.writeFileSync(index, next);

const stills = path.join(folders.out, slug, 'stills');
const tail = r => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-20).join('\n');
const shoot = () => {
  const since = Date.now() - 1000;
  const r = run('mm', ['stills', slug, at, '--only']);
  const made = r.status === 0 && fs.existsSync(stills)
    ? fs.readdirSync(stills).filter(f => f.endsWith('.jpg') && fs.statSync(path.join(stills, f)).mtimeMs >= since).sort()
    : [];
  return { r, made };
};

// the first stills after a change to the code sometimes fail once: try again before giving up
let { r, made } = shoot();
if (!made.length) {
  console.error(`The first try made no stills, trying once more:\n${tail(r)}`);
  ({ r, made } = shoot());
}
if (!made.length) fail(`mm stills made no frames for "${style}":\n${tail(r)}`);

const sheets = path.join(folders.out, slug, 'sheets');
fs.mkdirSync(sheets, { recursive: true });
let sheet = path.join(sheets, `${style}.jpg`);
for (let n = 2; fs.existsSync(sheet); n++) sheet = path.join(sheets, `${style}-${n}.jpg`);

const inputs = made.flatMap(f => ['-i', path.join(stills, f)]);
const join = made.length > 1 ? `hstack=inputs=${made.length},` : '';
const ff = spawnSync(
  'ffmpeg',
  ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${join}scale=iw*${scale}:-2`, '-frames:v', '1', '-q:v', '3', sheet],
  { encoding: 'utf8' },
);
if (ff.status !== 0) fail(`ffmpeg could not join the stills:\n${ff.stderr || ff.error?.message}`);
console.log(`${sheet}  (${style}: ${made.length} frame${made.length === 1 ? '' : 's'} at ${at} s)`);
