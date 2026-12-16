import init, * as wasm from './wasm-gen/writepad_core.js';
import { makeCore, type Core } from './types';

let loading: Promise<Core> | undefined;

/** The same Rust engine in the browser (WASM). Resolves once the module is loaded. */
export function loadCore(): Promise<Core> {
  loading ??= init().then(() => makeCore(wasm as never));
  return loading;
}
