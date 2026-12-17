/**
 * TypeScript pre-check of project paths. The Rust engine is the authority; this
 * copy exists so every API route rejects bad paths before anything else runs
 * (first gate), and it is tested against the SAME vectors as Rust
 * (crates/writepad-core/vectors/paths.json), so the two cannot drift silently.
 */
const MAX_PATH_BYTES = 1024;
const MAX_SEGMENT_BYTES = 255;
const MAX_DEPTH = 64;
const RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL', 'CONIN$', 'CONOUT$',
  ...Array.from({ length: 10 }, (_, i) => `COM${i}`), ...Array.from({ length: 10 }, (_, i) => `LPT${i}`),
  'COM\u00b9', 'COM\u00b2', 'COM\u00b3', 'LPT\u00b9', 'LPT\u00b2', 'LPT\u00b3',
]);
/** Characters that reorder text: they make `gnp.exe` look like `exe.png`. */
const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const utf8 = (s: string) => new TextEncoder().encode(s).length;

export type PathError =
  | 'empty' | 'control_char' | 'bidi_control' | 'backslash' | 'absolute' | 'drive_letter' | 'path_too_long' | 'too_deep'
  | 'empty_segment' | 'dot_segment' | 'invalid_char' | 'trailing_dot_or_space' | 'reserved_name' | 'segment_too_long';

export function checkPath(p: string): { ok: true; path: string } | { ok: false; error: PathError } {
  const fail = (error: PathError) => ({ ok: false as const, error });
  if (p.length === 0) return fail('empty');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(p)) return fail('control_char');
  if (BIDI.test(p)) return fail('bidi_control');
  if (p.includes('\\')) return fail('backslash');
  if (p.startsWith('/')) return fail('absolute');
  if (/^[A-Za-z]:/.test(p)) return fail('drive_letter');
  if (utf8(p) > MAX_PATH_BYTES) return fail('path_too_long');
  const segments = p.split('/');
  if (segments.length > MAX_DEPTH) return fail('too_deep');
  for (const seg of segments) {
    if (seg === '') return fail('empty_segment');
    if (seg === '.' || seg === '..') return fail('dot_segment');
    if (/[<>:"|?*]/.test(seg)) return fail('invalid_char');
    if (seg.endsWith('.') || seg.endsWith(' ')) return fail('trailing_dot_or_space');
    if (RESERVED.has(seg.split(".")[0].replace(/ +$/, "").replace(/[a-z]/g, (c) => c.toUpperCase()))) return fail('reserved_name');
    if (utf8(seg) > MAX_SEGMENT_BYTES) return fail('segment_too_long');
  }
  return { ok: true, path: p };
}
