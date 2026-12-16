//! Line diff. A hunk covers whole lines (a line includes its line ending).
//! `*_start` and `*_len` count lines, not bytes.

use serde::Serialize;
use similar::{ChangeTag, DiffTag, TextDiff};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Hunk {
    pub tag: &'static str,
    pub old_start: usize,
    pub old_len: usize,
    pub new_start: usize,
    pub new_len: usize,
}

pub fn line_diff(old: &str, new: &str) -> Vec<Hunk> {
    let diff = TextDiff::from_lines(old, new);
    diff.ops()
        .iter()
        .map(|op| {
            let (tag, old_range, new_range) = op.as_tag_tuple();
            Hunk {
                tag: match tag {
                    DiffTag::Equal => "equal",
                    DiffTag::Delete => "delete",
                    DiffTag::Insert => "insert",
                    DiffTag::Replace => "replace",
                },
                old_start: old_range.start,
                old_len: old_range.len(),
                new_start: new_range.start,
                new_len: new_range.len(),
            }
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Segment {
    pub tag: &'static str,
    pub text: String,
}

/// Word-level diff (whitespace counts as its own token), grouped into runs of
/// the same kind. Joining the `equal` and `delete` texts gives `old`; joining
/// the `equal` and `insert` texts gives `new`.
pub fn word_diff(old: &str, new: &str) -> Vec<Segment> {
    let diff = TextDiff::from_words(old, new);
    let mut out: Vec<Segment> = Vec::new();
    for change in diff.iter_all_changes() {
        let tag = match change.tag() {
            ChangeTag::Equal => "equal",
            ChangeTag::Delete => "delete",
            ChangeTag::Insert => "insert",
        };
        match out.last_mut() {
            Some(last) if last.tag == tag => last.text.push_str(change.value()),
            _ => out.push(Segment {
                tag,
                text: change.value().to_string(),
            }),
        }
    }
    out
}

pub fn word_diff_json(old: &str, new: &str) -> String {
    serde_json::to_string(&word_diff(old, new)).expect("serializing segments cannot fail")
}

pub fn line_diff_json(old: &str, new: &str) -> String {
    serde_json::to_string(&line_diff(old, new)).expect("serializing hunks cannot fail")
}

#[cfg(test)]
mod word_tests {
    use super::*;

    #[test]
    fn word_diff_rebuilds_both_sides() {
        let (old, new) = ("the quick brown fox", "the slow brown cat");
        let segs = word_diff(old, new);
        let rebuild = |keep: &str| -> String {
            segs.iter()
                .filter(|s| s.tag == "equal" || s.tag == keep)
                .map(|s| s.text.as_str())
                .collect()
        };
        assert_eq!(rebuild("delete"), old);
        assert_eq!(rebuild("insert"), new);
    }
}
