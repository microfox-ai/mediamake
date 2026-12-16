import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getCore } from '@/lib/core/server';
import { checkPath } from '@/lib/core/path';
import * as wasm from '@/lib/core/wasm-gen/writepad_core.js';

const vec = (name: string) => JSON.parse(readFileSync(path.join(__dirname, '../../../crates/writepad-core/vectors', name), 'utf8'));
const core = getCore();
const golden: Record<string, string> = vec('native-results.json');

describe('native Rust vs WASM: identical outputs for every shared vector', () => {
  for (const v of vec('paths.json')) {
    it(`paths:${v.id}`, () => expect(wasm.validate_path(v.input)).toBe(golden[`paths:${v.id}`]));
  }
  for (const v of vec('hash.json')) {
    it(`hash:${v.id}`, () => {
      expect(wasm.content_hash(v.input)).toBe(golden[`hash:${v.id}`]);
      expect(core.contentHash(v.input)).toBe(v.sha256);
    });
  }
  for (const v of vec('diff.json')) {
    it(`diff:${v.id}`, () => {
      expect(wasm.line_diff(v.a, v.b)).toBe(golden[`diff:${v.id}`]);
      expect(core.lineDiff(v.a, v.b)).toEqual(v.hunks);
    });
  }
  for (const v of vec('blocks.json')) {
    it(`blocks:${v.id}`, () => expect(JSON.stringify(wasm.split_blocks_obj(v.md))).toBe(golden[`blocks:${v.id}`]));
  }
});

describe('TypeScript path pre-check agrees with Rust on every path vector', () => {
  for (const v of vec('paths.json')) {
    it(`paths:${v.id} ${JSON.stringify(v.input).slice(0, 40)}`, () => {
      const rust = core.validatePath(v.input);
      const ts = checkPath(v.input);
      expect(ts).toEqual(rust);
      expect(ts.ok).toBe(v.ok);
    });
  }
});

describe('edits, merge and word diff through WASM', () => {
  it('applies hash-guarded edits and rejects stale ones', () => {
    const base = 'one two three';
    const h = core.contentHash(base);
    expect(core.applyEdits(base, h, [{ start: 4, end: 7, text: '2' }], 100)).toMatchObject({ ok: true, content: 'one 2 three' });
    expect(core.applyEdits(base, core.contentHash('other'), [], 100)).toEqual({ ok: false, error: 'stale_base' });
    expect(core.applyEdits(base, h, [{ start: 5, end: 99, text: '' }], 100)).toEqual({ ok: false, error: 'invalid_range' });
  });
  it('merges independent line changes and reports conflicts', () => {
    expect(core.merge3('a\nb\nc\nd\ne\n', 'A\nb\nc\nd\ne\n', 'a\nb\nc\nd\nE\n')).toEqual({ ok: true, merged: 'A\nb\nc\nd\nE\n' });
    expect(core.merge3('a\n', 'x\n', 'y\n')).toEqual({ ok: false, error: 'conflict' });
  });
  it('word diff rebuilds both sides', () => {
    const segs = core.wordDiff('the quick fox', 'the slow fox');
    expect(segs.filter((s) => s.tag !== 'insert').map((s) => s.text).join('')).toBe('the quick fox');
    expect(segs.filter((s) => s.tag !== 'delete').map((s) => s.text).join('')).toBe('the slow fox');
  });
});
