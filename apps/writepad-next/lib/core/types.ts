export type PathCheck = { ok: true; path: string } | { ok: false; error: string };
export type Hunk = { tag: 'equal' | 'delete' | 'insert' | 'replace'; old_start: number; old_len: number; new_start: number; new_len: number };
export type Segment = { tag: 'equal' | 'delete' | 'insert'; text: string };
export type Edit = { start: number; end: number; text: string };
export type EditResult = { ok: true; content: string; hash: string } | { ok: false; error: string };
export type MergeResult = { ok: true; merged: string } | { ok: false; error: 'conflict' };
/** `start`/`end` are UTF-8 byte offsets into the document. */
export type Block = { kind: string; start: number; end: number };

/** The shared document engine. One implementation (Rust/WASM) on server and browser. */
export interface Core {
  validatePath(path: string): PathCheck;
  contentHash(text: string): string;
  lineDiff(a: string, b: string): Hunk[];
  wordDiff(a: string, b: string): Segment[];
  applyEdits(base: string, baseHash: string, edits: Edit[], maxBytes: number): EditResult;
  merge3(base: string, ours: string, theirs: string): MergeResult;
  splitBlocks(markdown: string): Block[];
}

/** The raw functions exported by the wasm-bindgen glue. */
export interface RawWasm {
  validate_path(s: string): string;
  content_hash(s: string): string;
  line_diff(a: string, b: string): string;
  word_diff(a: string, b: string): string;
  apply_edits(base: string, baseHash: string, editsJson: string, maxBytes: number): string;
  merge3(base: string, ours: string, theirs: string): string;
  split_blocks_obj(md: string): unknown;
}

export function makeCore(w: RawWasm): Core {
  return {
    validatePath: (p) => JSON.parse(w.validate_path(p)),
    contentHash: (t) => w.content_hash(t),
    lineDiff: (a, b) => JSON.parse(w.line_diff(a, b)),
    wordDiff: (a, b) => JSON.parse(w.word_diff(a, b)),
    applyEdits: (base, h, edits, max) => JSON.parse(w.apply_edits(base, h, JSON.stringify(edits), max)),
    merge3: (b, o, t) => JSON.parse(w.merge3(b, o, t)),
    splitBlocks: (md) => w.split_blocks_obj(md) as Block[],
  };
}
