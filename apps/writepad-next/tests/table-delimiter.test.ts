import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { isDelimiterRow } from '@/lib/editor/table-view';

// The regex this replaced, kept here only as the reference for "same language".
const OLD = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

describe('table delimiter row', () => {
  it('accepts and rejects the usual cases', () => {
    for (const ok of ['---', '|---|', '| --- | :-: | --: |', ':---', '|-|-|', '  | --- |  ']) expect(isDelimiterRow(ok), ok).toBe(true);
    for (const bad of ['', '|', '||', '| a |', '--- x', '| --- | x |', ':::', '- - -', '|---||---|']) expect(isDelimiterRow(bad), bad).toBe(false);
  });
  it('agrees with the old regex on random short lines (same language, only faster)', () => {
    fc.assert(fc.property(fc.string({ unit: fc.constantFrom('-', ':', '|', ' ', '\t', 'a'), maxLength: 24 }), (s) => { expect(isDelimiterRow(s)).toBe(OLD.test(s)); }), { numRuns: 20000 });
  });
  it('is linear: hostile lines of 200,000 characters finish instantly', () => {
    const t = Date.now();
    for (const s of [' '.repeat(200_000) + 'x', '|' + ' |'.repeat(100_000) + 'x', '-'.repeat(200_000) + 'x', '| --- '.repeat(30_000) + 'x']) isDelimiterRow(s);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
