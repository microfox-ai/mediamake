// @vitest-environment jsdom
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { cmSlash, slashAt } from '@/lib/editor/cm-slash';
import { SLASH_ITEMS, filterSlash } from '@/lib/editor/slash-items';

const at = (doc: string, head = doc.length) => EditorState.create({ doc, selection: { anchor: head }, extensions: [cmSlash(null)] });

describe('the shared slash items', () => {
  it('every item has a Markdown insert and a Preview command, so both modes offer the same menu', () => {
    for (const i of SLASH_ITEMS) { expect(i.md, i.id).toBeTruthy(); expect(i.preview, i.id).toBeTruthy(); }
    expect(new Set(SLASH_ITEMS.map((i) => i.id)).size).toBe(SLASH_ITEMS.length);
  });
  it('filters by title and keyword, and hides Continue writing without an AI connection', () => {
    expect(filterSlash('tab').map((i) => i.id)).toEqual(['table']);
    expect(filterSlash('checkbox').map((i) => i.id)).toEqual(['todo']);
    expect(filterSlash('').some((i) => i.id === 'continue')).toBe(false);
    const ai = { enabled: () => true, request: async () => '' };
    expect(filterSlash('', ai).some((i) => i.id === 'continue')).toBe(true);
    expect(filterSlash('zzzz')).toEqual([]);
  });
});

describe('the Markdown slash trigger', () => {
  it('opens for a "/" at the start of a line or after a space, with the word typed so far', () => {
    expect(slashAt(at('/'))).toMatchObject({ from: 0, to: 1, query: '' });
    expect(slashAt(at('Some text\n/head'))).toMatchObject({ from: 10, query: 'head' });
    expect(slashAt(at('word /ta'))).toMatchObject({ query: 'ta' });
  });
  it('does not open inside a word, a URL, after a space in the query, with a selection, or inside a code fence', () => {
    expect(slashAt(at('and/or'))).toBeNull();
    expect(slashAt(at('https://example.com'))).toBeNull();
    expect(slashAt(at('/head ing'))).toBeNull();
    expect(slashAt(EditorState.create({ doc: '/ab', selection: { anchor: 0, head: 3 }, extensions: [cmSlash(null)] }))).toBeNull();
    expect(slashAt(at('```\n/tab'))).toBeNull();
    expect(slashAt(at('```\ncode\n```\n/tab'))).toMatchObject({ query: 'tab' });
  });
});
