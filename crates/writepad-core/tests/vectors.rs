//! Native tests. They check the Rust functions against the shared vectors
//! (expected values written independently in scripts/gen-vectors.mjs), check a
//! few properties, and compare every function's output with the committed
//! golden file `vectors/native-results.json`. The TypeScript tests run the same
//! vectors through the WASM build and compare with the same golden file, so
//! native Rust and WASM cannot silently drift apart.
//!
//! Regenerate the golden file (after a deliberate behaviour change) with
//! `UPDATE_GOLDEN=1 cargo test`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;
use writepad_core::{blocks, diff, hash, path};

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).to_path_buf()
}

fn load(name: &str) -> Vec<Value> {
    let file = root().join("vectors").join(format!("{name}.json"));
    let text = fs::read_to_string(&file).unwrap_or_else(|e| panic!("read {file:?}: {e}"));
    serde_json::from_str::<Value>(&text)
        .expect("valid json")
        .as_array()
        .expect("array")
        .clone()
}

fn s<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key]
        .as_str()
        .unwrap_or_else(|| panic!("missing string {key} in {v}"))
}

/// Lines as `similar` counts them: each keeps its line ending.
fn lines(text: &str) -> Vec<&str> {
    text.split_inclusive('\n').collect()
}

/// Rebuilds `new` from `old` and the hunks. If this matches, the hunks are a faithful diff.
fn apply_hunks(old: &str, new: &str, hunks: &[diff::Hunk]) -> String {
    let (o, n) = (lines(old), lines(new));
    let mut out = String::new();
    for h in hunks {
        match h.tag {
            "equal" => o[h.old_start..h.old_start + h.old_len]
                .iter()
                .for_each(|l| out.push_str(l)),
            "delete" => {}
            _ => n[h.new_start..h.new_start + h.new_len]
                .iter()
                .for_each(|l| out.push_str(l)),
        }
    }
    out
}

fn assert_block_invariants(id: &str, md: &str, found: &[blocks::Block]) {
    let mut cursor = 0usize;
    for b in found {
        assert!(
            b.start >= cursor,
            "{id}: blocks overlap or are out of order"
        );
        assert!(
            b.start < b.end && b.end <= md.len(),
            "{id}: bad range {b:?}"
        );
        assert!(
            md.is_char_boundary(b.start) && md.is_char_boundary(b.end),
            "{id}: range splits a character"
        );
        assert!(
            md[cursor..b.start].trim().is_empty(),
            "{id}: text between blocks was dropped: {:?}",
            &md[cursor..b.start]
        );
        cursor = b.end;
    }
    assert!(
        md[cursor..].trim().is_empty(),
        "{id}: trailing text was dropped"
    );
}

#[test]
fn shared_vectors_match_and_write_results() {
    let mut results: BTreeMap<String, String> = BTreeMap::new();
    let mut failures: Vec<String> = Vec::new();

    for v in load("paths") {
        let id = s(&v, "id");
        let input = s(&v, "input");
        let output = path::validate_json(input);
        let got: Value = serde_json::from_str(&output).unwrap();
        let want_ok = v["ok"].as_bool().unwrap();
        let matches = got["ok"].as_bool() == Some(want_ok)
            && if want_ok {
                got["path"].as_str() == Some(input)
            } else {
                got["error"].as_str() == v["error"].as_str()
            };
        if !matches {
            failures.push(format!(
                "paths:{id}: input {input:?} gave {output}, wanted {v}"
            ));
        }
        results.insert(format!("paths:{id}"), output);
    }

    for v in load("hash") {
        let id = s(&v, "id");
        let output = hash::sha256_hex(s(&v, "input"));
        if output != s(&v, "sha256") {
            failures.push(format!(
                "hash:{id}: got {output}, wanted {}",
                s(&v, "sha256")
            ));
        }
        results.insert(format!("hash:{id}"), output);
    }

    for v in load("diff") {
        let id = s(&v, "id");
        let (a, b) = (s(&v, "a"), s(&v, "b"));
        let hunks = diff::line_diff(a, b);
        let output = diff::line_diff_json(a, b);
        let got: Value = serde_json::from_str(&output).unwrap();
        if got != v["hunks"] {
            failures.push(format!("diff:{id}: got {output}, wanted {}", v["hunks"]));
        }
        if apply_hunks(a, b, &hunks) != b {
            failures.push(format!("diff:{id}: hunks do not rebuild the new text"));
        }
        results.insert(format!("diff:{id}"), output);
    }

    for v in load("blocks") {
        let id = s(&v, "id");
        let md = s(&v, "md");
        let found = blocks::split_blocks(md);
        assert_block_invariants(id, md, &found);
        let got: Vec<(String, String)> = found
            .iter()
            .map(|b| (b.kind.to_string(), md[b.start..b.end].to_string()))
            .collect();
        let want: Vec<(String, String)> = v["blocks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|b| (s(b, "kind").to_string(), s(b, "text").to_string()))
            .collect();
        if got != want {
            failures.push(format!("blocks:{id}: got {got:?}, wanted {want:?}"));
        }
        results.insert(format!("blocks:{id}"), blocks::split_blocks_json(md));
    }

    let golden = root().join("vectors/native-results.json");
    let fresh = serde_json::to_string_pretty(&results).unwrap() + "\n";
    if std::env::var_os("UPDATE_GOLDEN").is_some() {
        fs::write(&golden, &fresh).unwrap();
        println!("golden file rewritten: {golden:?}");
    } else {
        let committed = fs::read_to_string(&golden).unwrap_or_else(|_| {
            panic!("missing {golden:?}; run `UPDATE_GOLDEN=1 cargo test` once")
        });
        if committed.replace("\r\n", "\n") != fresh {
            failures.push(format!(
                "outputs differ from the committed golden file {golden:?} (run `UPDATE_GOLDEN=1 cargo test` if the change is intended)"
            ));
        }
    }
    println!("{} vectors checked", results.len());

    assert!(
        failures.is_empty(),
        "{} vector(s) failed:\n{}",
        failures.len(),
        failures.join("\n")
    );
}

/// Tiny deterministic pseudo-random generator, so the test needs no extra crate.
struct Lcg(u64);
impl Lcg {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        self.0 >> 33
    }
}

#[test]
fn accepted_paths_never_escape_the_project() {
    let alphabet: Vec<char> = "ab./\\: _-CONuxé日\u{0}\n*".chars().collect();
    let mut rng = Lcg(42);
    for _ in 0..20_000 {
        let len = (rng.next() % 14) as usize;
        let candidate: String = (0..len)
            .map(|_| alphabet[(rng.next() as usize) % alphabet.len()])
            .collect();
        if let Ok(p) = path::validate_path(&candidate) {
            assert!(!p.starts_with('/'), "absolute path accepted: {p:?}");
            assert!(!p.contains('\\'), "backslash accepted: {p:?}");
            assert!(!p.contains('\0'), "NUL accepted: {p:?}");
            assert!(
                p.split('/')
                    .all(|seg| !seg.is_empty() && seg != "." && seg != ".."),
                "bad segment accepted: {p:?}"
            );
        }
    }
}

#[test]
fn random_line_diffs_rebuild_the_new_text() {
    let mut rng = Lcg(7);
    let vocabulary = ["a\n", "b\n", "c\n", "d\n", "e", "\n", "x y\n", "é\n"];
    for _ in 0..500 {
        let make = |rng: &mut Lcg| -> String {
            (0..(rng.next() % 12))
                .map(|_| vocabulary[(rng.next() as usize) % vocabulary.len()])
                .collect()
        };
        let (a, b) = (make(&mut rng), make(&mut rng));
        let hunks = diff::line_diff(&a, &b);
        assert_eq!(apply_hunks(&a, &b, &hunks), b, "old={a:?} new={b:?}");
    }
}

#[test]
fn large_documents_split_and_diff() {
    let mut md = String::new();
    for i in 0..5_000 {
        md.push_str(&format!(
            "# Heading {i}\n\nParagraph {i} with *emphasis* and a [link](http://x.test).\n\n"
        ));
    }
    let found = blocks::split_blocks(&md);
    assert_eq!(found.len(), 10_000);
    assert_block_invariants("large", &md, &found);

    let a: String = (0..20_000).map(|i| format!("line {i}\n")).collect();
    let b: String = (0..20_000)
        .filter(|i| i % 1013 != 7)
        .map(|i| {
            if i % 97 == 3 {
                format!("changed {i}\n")
            } else {
                format!("line {i}\n")
            }
        })
        .collect();
    let hunks = diff::line_diff(&a, &b);
    assert!(hunks.len() > 10);
    assert_eq!(apply_hunks(&a, &b, &hunks), b);
}
