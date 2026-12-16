import type { Core } from '../core/types';

const enc = new TextEncoder();
/** UTF-16 index (what editors use) -> UTF-8 byte offset (what the Rust engine uses). */
export const byteOffset = (s: string, utf16: number) => enc.encode(s.slice(0, utf16)).length;

/**
 * Replaces ONE range of a document and nothing else. The Rust engine checks the range, the character
 * boundaries and that the document is still the version the suggestion was made for (hash guard).
 */
export function replaceRange(core: Core, md: string, from: number, to: number, text: string): { ok: true; markdown: string } | { ok: false; error: string } {
  const splits = (i: number) => i > 0 && i < md.length && /[\uDC00-\uDFFF]/.test(md[i]) && /[\uD800-\uDBFF]/.test(md[i - 1]);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > md.length || splits(from) || splits(to)) return { ok: false, error: 'invalid_range' };
  const r = core.applyEdits(md, core.contentHash(md), [{ start: byteOffset(md, from), end: byteOffset(md, to), text }], 4_000_000);
  return r.ok ? { ok: true, markdown: r.content } : { ok: false, error: r.error };
}
