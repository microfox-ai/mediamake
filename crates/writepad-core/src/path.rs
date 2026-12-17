//! Project path policy: the one place that decides which paths are allowed.
//!
//! A project path is relative, uses `/` between segments, and can never leave
//! the project. Known limits of this spike: no Unicode normalisation (NFC/NFD
//! spellings of the same name are different paths) and no case-folding.

use serde::Serialize;

pub const MAX_PATH_BYTES: usize = 1024;
pub const MAX_SEGMENT_BYTES: usize = 255;
pub const MAX_DEPTH: usize = 64;

/// Windows device names. A file called any of these (with any extension, and even with
/// spaces before the dot) cannot be created on Windows, so a project that uses one could not
/// be exported or checked out there.
const RESERVED: [&str; 32] = [
    "CON",
    "PRN",
    "AUX",
    "NUL",
    "CONIN$",
    "CONOUT$",
    "COM0",
    "COM1",
    "COM2",
    "COM3",
    "COM4",
    "COM5",
    "COM6",
    "COM7",
    "COM8",
    "COM9",
    "COM\u{b9}",
    "COM\u{b2}",
    "COM\u{b3}",
    "LPT0",
    "LPT1",
    "LPT2",
    "LPT3",
    "LPT4",
    "LPT5",
    "LPT6",
    "LPT7",
    "LPT8",
    "LPT9",
    "LPT\u{b9}",
    "LPT\u{b2}",
    "LPT\u{b3}",
];

/// Characters that change the visual order of text. In a file name they make
/// `gnp.exe` look like `exe.png`, so they are never allowed.
fn is_bidi_control(c: char) -> bool {
    matches!(c as u32, 0x061c | 0x200e | 0x200f | 0x202a..=0x202e | 0x2066..=0x2069)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PathError {
    Empty,
    ControlChar,
    BidiControl,
    Backslash,
    Absolute,
    DriveLetter,
    PathTooLong,
    TooDeep,
    EmptySegment,
    DotSegment,
    InvalidChar,
    TrailingDotOrSpace,
    ReservedName,
    SegmentTooLong,
}

impl PathError {
    /// Stable machine-readable code (shared with the TypeScript side and the test vectors).
    pub fn code(self) -> &'static str {
        match self {
            PathError::Empty => "empty",
            PathError::ControlChar => "control_char",
            PathError::BidiControl => "bidi_control",
            PathError::Backslash => "backslash",
            PathError::Absolute => "absolute",
            PathError::DriveLetter => "drive_letter",
            PathError::PathTooLong => "path_too_long",
            PathError::TooDeep => "too_deep",
            PathError::EmptySegment => "empty_segment",
            PathError::DotSegment => "dot_segment",
            PathError::InvalidChar => "invalid_char",
            PathError::TrailingDotOrSpace => "trailing_dot_or_space",
            PathError::ReservedName => "reserved_name",
            PathError::SegmentTooLong => "segment_too_long",
        }
    }
}

/// Checks a project path. Returns it unchanged when it is allowed.
pub fn validate_path(input: &str) -> Result<&str, PathError> {
    if input.is_empty() {
        return Err(PathError::Empty);
    }
    if input
        .chars()
        .any(|c| (c as u32) < 0x20 || (0x7f..=0x9f).contains(&(c as u32)))
    {
        return Err(PathError::ControlChar);
    }
    if input.chars().any(is_bidi_control) {
        return Err(PathError::BidiControl);
    }
    if input.contains('\\') {
        return Err(PathError::Backslash);
    }
    if input.starts_with('/') {
        return Err(PathError::Absolute);
    }
    let mut chars = input.chars();
    if let (Some(first), Some(':')) = (chars.next(), chars.next()) {
        if first.is_ascii_alphabetic() {
            return Err(PathError::DriveLetter);
        }
    }
    if input.len() > MAX_PATH_BYTES {
        return Err(PathError::PathTooLong);
    }
    let segments: Vec<&str> = input.split('/').collect();
    if segments.len() > MAX_DEPTH {
        return Err(PathError::TooDeep);
    }
    for segment in segments {
        if segment.is_empty() {
            return Err(PathError::EmptySegment);
        }
        if segment == "." || segment == ".." {
            return Err(PathError::DotSegment);
        }
        if segment
            .chars()
            .any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*'))
        {
            return Err(PathError::InvalidChar);
        }
        if segment.ends_with('.') || segment.ends_with(' ') {
            return Err(PathError::TrailingDotOrSpace);
        }
        // Windows ignores spaces before the dot: "CON .txt" is the device CON.
        let stem = segment
            .split('.')
            .next()
            .unwrap_or("")
            .trim_end_matches(' ');
        if RESERVED.iter().any(|r| r.eq_ignore_ascii_case(stem)) {
            return Err(PathError::ReservedName);
        }
        if segment.len() > MAX_SEGMENT_BYTES {
            return Err(PathError::SegmentTooLong);
        }
    }
    Ok(input)
}

#[derive(Serialize)]
struct PathOk<'a> {
    ok: bool,
    path: &'a str,
}

#[derive(Serialize)]
struct PathErr {
    ok: bool,
    error: &'static str,
}

/// JSON text form used across the WASM boundary and in the shared test vectors.
pub fn validate_json(input: &str) -> String {
    match validate_path(input) {
        Ok(path) => serde_json::to_string(&PathOk { ok: true, path }),
        Err(e) => serde_json::to_string(&PathErr {
            ok: false,
            error: e.code(),
        }),
    }
    .expect("serializing a plain struct cannot fail")
}
