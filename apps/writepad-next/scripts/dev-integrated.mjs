#!/usr/bin/env node
/**
 * One terminal, the integrated experience: Writepad served under /writepad of a site on http://localhost:3000.
 *
 *   npm run dev:integrated            starts BOTH the MediaMake stand-in (3000) and Writepad (3100)
 *   npm run dev:integrated -- --real  starts ONLY Writepad (3100), for use behind a real MediaMake running on 3000
 *                                     (MediaMake needs WRITEPAD_ORIGIN=http://localhost:3100 and NEXT_PUBLIC_WRITEPAD=1)
 *
 * Writepad runs with the settings that make it a MediaMake feature: base path /writepad and the MediaMake session as its
 * only login. Your documents go to .data/ (git-ignored) and survive restarts. AI is the offline MOCK model unless you
 * pass --live-ai, in which case you add your own provider key on the Settings page.
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const real = process.argv.includes('--real');
const liveAi = process.argv.includes('--live-ai');
const MM = process.env.MEDIAMAKE_URL || 'http://localhost:3000';

spawnSync(process.execPath, ['scripts/build-wasm.mjs', '--if-missing'], { cwd: app, stdio: 'inherit' });

const env = {
  ...process.env, NODE_ENV: 'development',
  NEXT_PUBLIC_BASE_PATH: '/writepad',
  WRITEPAD_AUTH: 'mediamake-session', MEDIAMAKE_URL: MM,
  WRITEPAD_ALLOWED_ORIGINS: new URL(MM).origin,
  WRITEPAD_STORAGE: process.env.WRITEPAD_STORAGE || 'file',
  ...(liveAi ? {} : { WRITEPAD_AI_MOCK: '1' }),
};
delete env.WRITEPAD_DEV_AUTH; // the MediaMake login is the only way in
const kids = [];
const run = (cmd, args, e) => { const c = spawn(process.execPath, [cmd, ...args], { cwd: app, env: e, stdio: 'inherit' }); kids.push(c); return c; };
run('node_modules/next/dist/bin/next', ['dev', '-p', '3100'], env);
if (!real) run('scripts/dev-mediamake-shell.mjs', ['--port', new URL(MM).port || '3000', '--writepad', 'http://localhost:3100'], process.env);
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log(`\n  Open ${MM}${real ? '' : '  (sign in with any name, then click Writepad)'}   ${liveAi ? 'AI: live (add your key in Settings)' : 'AI: offline mock model'}\n`);
