//! Edit validation and application.
//!
//! An edit replaces the byte range `start..end` of the *base* text with `text`.
//! Every call carries the hash of the base text it was made against, so an edit
//! computed against an old version is rejected instead of silently overwriting
//! newer content. Used for human saves, AI proposals and agent writes alike.

use serde::{Deserialize, Serialize};

use crate::hash::sha256_hex;

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct Edit {
    pub start: usize,
    pub end: usize,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EditError {
    /// The base hash does not match the base text: the edit was made against another version.
    StaleBase,
    /// `start > end` or the range is past the end of the base text.
    InvalidRange,
    /// A range boundary falls inside a multi-byte character.
    NotCharBoundary,
    /// Two edits overlap (or start at the same offset), so their order would be ambiguous.
    Overlap,
    /// The result would be larger than the allowed size.
    TooLarge,
}

impl EditError {
    pub fn code(self) -> &'static str {
        match self {
            EditError::StaleBase => "stale_base",
            EditError::InvalidRange => "invalid_range",
            EditError::NotCharBoundary => "not_char_boundary",
            EditError::Overlap => "overlap",
            EditError::TooLarge => "too_large",
        }
    }
}

/// Applies `edits` to `base` after checking them. Edits may be given in any order.
pub fn apply_edits(
    base: &str,
    base_hash: &str,
    edits: &[Edit],
    max_bytes: usize,
) -> Result<String, EditError> {
    if sha256_hex(base) != base_hash {
        return Err(EditError::StaleBase);
    }
    let mut sorted: Vec<&Edit> = edits.iter().collect();
    sorted.sort_by_key(|e| (e.start, e.end));

    let mut previous: Option<&Edit> = None;
    for edit in &sorted {
        if edit.start > edit.end || edit.end > base.len() {
            return Err(EditError::InvalidRange);
        }
        if !base.is_char_boundary(edit.start) || !base.is_char_boundary(edit.end) {
            return Err(EditError::NotCharBoundary);
        }
        if let Some(p) = previous {
            if edit.start < p.end || edit.start == p.start {
                return Err(EditError::Overlap);
            }
        }
        previous = Some(edit);
    }

    let removed: usize = sorted.iter().map(|e| e.end - e.start).sum();
    let added: usize = sorted.iter().map(|e| e.text.len()).sum();
    let size = (base.len() - removed).saturating_add(added);
    if size > max_bytes {
        return Err(EditError::TooLarge);
    }

    let mut out = String::with_capacity(size);
    let mut cursor = 0;
    for edit in sorted {
        out.push_str(&base[cursor..edit.start]);
        out.push_str(&edit.text);
        cursor = edit.end;
    }
    out.push_str(&base[cursor..]);
    Ok(out)
}

#[derive(Serialize)]
struct EditOk<'a> {
    ok: bool,
    content: &'a str,
    hash: String,
}

#[derive(Serialize)]
struct EditErr {
    ok: bool,
    error: &'static str,
}

/// JSON text form used across the WASM boundary and in the shared test vectors.
pub fn apply_edits_json(base: &str, base_hash: &str, edits_json: &str, max_bytes: usize) -> String {
    let result = match serde_json::from_str::<Vec<Edit>>(edits_json) {
        Err(_) => Err("invalid_json"),
        Ok(edits) => apply_edits(base, base_hash, &edits, max_bytes).map_err(EditError::code),
    };
    match result {
        Ok(content) => serde_json::to_string(&EditOk {
            ok: true,
            hash: sha256_hex(&content),
            content: &content,
        }),
        Err(error) => serde_json::to_string(&EditErr { ok: false, error }),
    }
    .expect("serializing a plain struct cannot fail")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(start: usize, end: usize, text: &str) -> Edit {
        Edit {
            start,
            end,
            text: text.into(),
        }
    }

    #[test]
    fn applies_in_any_order() {
        let base = "hello big world";
        let h = sha256_hex(base);
        let out = apply_edits(base, &h, &[e(10, 15, "there"), e(6, 9, "small")], 100).unwrap();
        assert_eq!(out, "hello small there");
    }

    #[test]
    fn stale_base_is_rejected() {
        assert_eq!(
            apply_edits("new", &sha256_hex("old"), &[], 100),
            Err(EditError::StaleBase)
        );
    }

    #[test]
    fn bad_ranges_are_rejected() {
        let h = sha256_hex("héllo");
        assert_eq!(
            apply_edits("héllo", &h, &[e(3, 2, "")], 100),
            Err(EditError::InvalidRange)
        );
        assert_eq!(
            apply_edits("héllo", &h, &[e(0, 99, "")], 100),
            Err(EditError::InvalidRange)
        );
        // byte 2 is inside the two-byte "é"
        assert_eq!(
            apply_edits("héllo", &h, &[e(2, 3, "")], 100),
            Err(EditError::NotCharBoundary)
        );
    }

    #[test]
    fn overlap_and_size_are_rejected() {
        let h = sha256_hex("abcdef");
        assert_eq!(
            apply_edits("abcdef", &h, &[e(0, 3, "x"), e(2, 4, "y")], 100),
            Err(EditError::Overlap)
        );
        assert_eq!(
            apply_edits("abcdef", &h, &[e(1, 1, "a"), e(1, 1, "b")], 100),
            Err(EditError::Overlap)
        );
        assert_eq!(
            apply_edits("abcdef", &h, &[e(0, 0, "xxxxxxxx")], 10),
            Err(EditError::TooLarge)
        );
    }
}
