//! Writepad core: the pure, security-critical document logic.
//!
//! Everything here is plain Rust with no file or network access, so the same
//! code runs natively (tests, a future `writepad` CLI) and as WebAssembly (the
//! Next.js server and the browser).
//!
//! - `path`   which project paths are allowed
//! - `hash`   content hashing (SHA-256)
//! - `diff`   line and word diffs
//! - `edit`   checked, hash-guarded edits (human, AI and agent writes)
//! - `merge`  three-way merge for stale saves
//! - `blocks` Markdown block splitting with exact source ranges

pub mod blocks;
pub mod diff;
pub mod edit;
pub mod hash;
pub mod merge;
pub mod path;

#[cfg(target_arch = "wasm32")]
mod wasm;
