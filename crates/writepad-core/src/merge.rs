//! Three-way line merge: the answer to "someone saved while I was typing".
//!
//! Given the common `base`, my version (`ours`) and the saved version
//! (`theirs`), the changes are merged only when they are clearly independent.
//! Changes that overlap or touch (even on neighbouring lines) are reported as a
//! conflict, never guessed at: for a writer, a wrong silent merge is worse than
//! an explicit conflict.

use serde::Serialize;
use similar::{DiffTag, TextDiff};

#[derive(Debug, Clone, PartialEq, Eq)]
struct Region {
    /// Base lines `start..end` are replaced by `lines`.
    start: usize,
    end: usize,
    lines: Vec<String>,
}

fn regions(base: &str, other: &str) -> Vec<Region> {
    let diff = TextDiff::from_lines(base, other);
    let new_lines: Vec<&str> = other.split_inclusive('\n').collect();
    diff.ops()
        .iter()
        .filter_map(|op| {
            let (tag, old, new) = op.as_tag_tuple();
            if tag == DiffTag::Equal {
                return None;
            }
            Some(Region {
                start: old.start,
                end: old.end,
                lines: new_lines[new.start..new.end]
                    .iter()
                    .map(|l| l.to_string())
                    .collect(),
            })
        })
        .collect()
}

/// The two sets of changes overlap or touch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Conflict;

/// `Err(Conflict)` means the changes cannot be merged safely.
pub fn merge3(base: &str, ours: &str, theirs: &str) -> Result<String, Conflict> {
    if ours == theirs || theirs == base {
        return Ok(ours.to_string());
    }
    if ours == base {
        return Ok(theirs.to_string());
    }

    let mine = regions(base, ours);
    let others = regions(base, theirs);

    let mut chosen: Vec<Region> = mine.clone();
    for other in &others {
        if mine.contains(other) {
            continue; // both sides made exactly the same change
        }
        if mine
            .iter()
            .any(|m| m.start <= other.end && other.start <= m.end)
        {
            return Err(Conflict);
        }
        chosen.push(other.clone());
    }
    chosen.sort_by_key(|r| (r.start, r.end));

    let base_lines: Vec<&str> = base.split_inclusive('\n').collect();
    let mut out = String::with_capacity(base.len().max(ours.len()).max(theirs.len()));
    let mut cursor = 0;
    for region in chosen {
        for line in &base_lines[cursor..region.start] {
            out.push_str(line);
        }
        for line in &region.lines {
            out.push_str(line);
        }
        cursor = region.end;
    }
    for line in &base_lines[cursor..] {
        out.push_str(line);
    }
    Ok(out)
}

#[derive(Serialize)]
struct MergeOk<'a> {
    ok: bool,
    merged: &'a str,
}

#[derive(Serialize)]
struct MergeErr {
    ok: bool,
    error: &'static str,
}

pub fn merge3_json(base: &str, ours: &str, theirs: &str) -> String {
    match merge3(base, ours, theirs) {
        Ok(merged) => serde_json::to_string(&MergeOk {
            ok: true,
            merged: &merged,
        }),
        Err(Conflict) => serde_json::to_string(&MergeErr {
            ok: false,
            error: "conflict",
        }),
    }
    .expect("serializing a plain struct cannot fail")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn independent_changes_merge() {
        let base = "a\nb\nc\nd\ne\n";
        assert_eq!(
            merge3(base, "A\nb\nc\nd\ne\n", "a\nb\nc\nd\nE\n").unwrap(),
            "A\nb\nc\nd\nE\n"
        );
    }

    #[test]
    fn same_line_conflicts() {
        assert!(merge3("a\nb\n", "X\nb\n", "Y\nb\n").is_err());
    }

    #[test]
    fn identical_change_is_fine() {
        assert_eq!(merge3("a\nb\n", "X\nb\n", "X\nb\n").unwrap(), "X\nb\n");
    }

    #[test]
    fn adjacent_changes_conflict() {
        assert!(merge3("a\nb\nc\n", "A\nb\nc\n", "a\nB\nc\n").is_err());
    }

    #[test]
    fn one_side_unchanged_takes_other() {
        assert_eq!(merge3("a\n", "a\n", "z\n").unwrap(), "z\n");
        assert_eq!(merge3("a\n", "z\n", "a\n").unwrap(), "z\n");
    }
}
