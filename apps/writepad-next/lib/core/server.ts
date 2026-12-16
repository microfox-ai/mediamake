import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as wasm from './wasm-gen/writepad_core.js';
import { makeCore, type Core } from './types';

let core: Core | undefined;

/** The Rust engine for server code. Loads the .wasm bytes from disk once. */
export function getCore(): Core {
  if (!core) {
    const file = path.join(process.cwd(), 'lib', 'core', 'wasm-gen', 'writepad_core_bg.wasm');
    wasm.initSync({ module: readFileSync(file) });
    core = makeCore(wasm as never);
  }
  return core;
}
