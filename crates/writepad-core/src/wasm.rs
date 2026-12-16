//! The JavaScript-facing surface. Compiled only for the wasm32 target.
//! Three functions return JSON text (so results compare byte-for-byte with the
//! native ones); `split_blocks_obj` returns a real JS array, to exercise the
//! serde-wasm-bindgen path as well.

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn validate_path(input: &str) -> String {
    crate::path::validate_json(input)
}

#[wasm_bindgen]
pub fn content_hash(input: &str) -> String {
    crate::hash::sha256_hex(input)
}

#[wasm_bindgen]
pub fn line_diff(old: &str, new: &str) -> String {
    crate::diff::line_diff_json(old, new)
}

#[wasm_bindgen]
pub fn word_diff(old: &str, new: &str) -> String {
    crate::diff::word_diff_json(old, new)
}

/// `edits_json` is `[{"start":0,"end":3,"text":"x"}]` (byte offsets into `base`).
#[wasm_bindgen]
pub fn apply_edits(base: &str, base_hash: &str, edits_json: &str, max_bytes: u32) -> String {
    crate::edit::apply_edits_json(base, base_hash, edits_json, max_bytes as usize)
}

#[wasm_bindgen]
pub fn merge3(base: &str, ours: &str, theirs: &str) -> String {
    crate::merge::merge3_json(base, ours, theirs)
}

#[wasm_bindgen]
pub fn split_blocks_obj(md: &str) -> Result<JsValue, JsValue> {
    serde_wasm_bindgen::to_value(&crate::blocks::split_blocks(md))
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
