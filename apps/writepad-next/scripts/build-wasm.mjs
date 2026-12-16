// Builds crates/writepad-core to WebAssembly into lib/core/wasm-gen.
// Needs Rust (rustup, target wasm32-unknown-unknown) and wasm-bindgen-cli 0.2.130.
// `--if-missing` skips the build when the output already exists.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const crates = path.resolve(app, '../../crates');
const out = path.join(app, 'lib/core/wasm-gen');
const wasm = path.join(out, 'writepad_core_bg.wasm');

if (process.argv.includes('--if-missing') && existsSync(wasm)) process.exit(0);

const sep = process.platform === 'win32' ? ';' : ':';
const env = { ...process.env, PATH: `${path.join(homedir(), '.cargo', 'bin')}${sep}${process.env.PATH}` };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: crates, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error(`\n"${cmd} ${args.join(' ')}" failed. See apps/writepad-next/README.md (Rust setup).`);
    process.exit(r.status ?? 1);
  }
};

run('cargo', ['build', '-p', 'writepad-core', '--target', 'wasm32-unknown-unknown', '--release']);
run('wasm-bindgen', ['--target', 'web', '--out-dir', out, '--out-name', 'writepad_core',
  'target/wasm32-unknown-unknown/release/writepad_core.wasm']);
console.log(`wasm built: ${(statSync(wasm).size / 1024).toFixed(0)} KiB (${path.relative(app, wasm)})`);
