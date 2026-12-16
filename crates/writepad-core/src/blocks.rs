//! Splits Markdown into top-level blocks with exact byte ranges.
//!
//! This is the seed of the "Preview never rewrites what you did not touch"
//! design: every block knows its original source text. Text the parser drops
//! (for example link reference definitions) is returned as a `raw` block, so
//! the blocks always cover all non-blank text.

use pulldown_cmark::{Event, Options, Parser, Tag};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Block {
    pub kind: &'static str,
    /// Byte offset of the first byte of the block.
    pub start: usize,
    /// Byte offset just after the last byte of the block (trailing newlines excluded).
    pub end: usize,
}

fn kind_of(tag: &Tag) -> &'static str {
    match tag {
        Tag::Paragraph => "paragraph",
        Tag::Heading { .. } => "heading",
        Tag::BlockQuote(_) => "blockquote",
        Tag::CodeBlock(_) => "code",
        Tag::HtmlBlock => "html",
        Tag::List(_) => "list",
        Tag::Table(_) => "table",
        Tag::FootnoteDefinition(_) => "footnote",
        Tag::MetadataBlock(_) => "metadata",
        _ => "other",
    }
}

fn trimmed_end(md: &str, start: usize, end: usize) -> usize {
    start + md[start..end].trim_end_matches(['\n', '\r']).len()
}

/// The parser reports a block's range after its indentation (for example an
/// indented code block or a heading indented by up to three spaces). The
/// block's original source includes that indentation, so move the start back
/// to the beginning of the line when only spaces or tabs come before it.
fn line_start(md: &str, start: usize) -> usize {
    let before = &md[..start];
    let line_begin = before.rfind('\n').map_or(0, |i| i + 1);
    if before[line_begin..].chars().all(|c| c == ' ' || c == '\t') {
        line_begin
    } else {
        start
    }
}

pub fn split_blocks(md: &str) -> Vec<Block> {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_YAML_STYLE_METADATA_BLOCKS);

    let mut parsed: Vec<Block> = Vec::new();
    let mut depth = 0usize;
    for (event, range) in Parser::new_ext(md, options).into_offset_iter() {
        match event {
            Event::Start(tag) => {
                if depth == 0 {
                    parsed.push(Block {
                        kind: kind_of(&tag),
                        start: line_start(md, range.start),
                        end: trimmed_end(md, range.start, range.end),
                    });
                }
                depth += 1;
            }
            Event::End(_) => depth = depth.saturating_sub(1),
            Event::Rule if depth == 0 => parsed.push(Block {
                kind: "rule",
                start: line_start(md, range.start),
                end: trimmed_end(md, range.start, range.end),
            }),
            _ => {}
        }
    }

    // Anything non-blank that no block covers becomes a raw block.
    let mut out: Vec<Block> = Vec::with_capacity(parsed.len());
    let mut cursor = 0usize;
    let push_gap = |out: &mut Vec<Block>, from: usize, to: usize| {
        if from >= to {
            return;
        }
        let gap = &md[from..to];
        let trimmed = gap.trim();
        if !trimmed.is_empty() {
            let lead = gap.len() - gap.trim_start().len();
            out.push(Block {
                kind: "raw",
                start: from + lead,
                end: from + lead + trimmed.len(),
            });
        }
    };
    for block in parsed {
        push_gap(&mut out, cursor, block.start);
        cursor = cursor.max(block.end);
        out.push(block);
    }
    push_gap(&mut out, cursor, md.len());
    out
}

pub fn split_blocks_json(md: &str) -> String {
    serde_json::to_string(&split_blocks(md)).expect("serializing blocks cannot fail")
}
