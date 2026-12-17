// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getCore } from '@/lib/core/server';
import { previewExtensions } from '@/lib/editor/extensions';
import { compose, loadPreview, type SyncState } from '@/lib/editor/sync';

const core = getCore();
let editor: Editor;
beforeAll(() => { editor = new Editor({ extensions: previewExtensions(), content: '' }); });
afterEach(() => editor.commands.clearContent());

const open = (md: string): SyncState => {
  const r = loadPreview(editor, core, md);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
/** Types text at the start of top-level block `bid`. */
function typeInto(bid: number, text: string) {
  let pos = 0; let found = -1;
  editor.state.doc.forEach((node, offset) => { if (node.attrs.bid === bid) { found = offset; } pos = offset; });
  if (found < 0) throw new Error(`no block ${bid} (${pos})`);
  editor.commands.insertContentAt(found + 1, text);
}

const FRONT = '---\ntitle: "Song"\ntags: [a, b]\n---\n\n# Title\n\nFirst paragraph with *emphasis* and **bold**.\n';
const NESTED = '- one\n  - two\n    - three\n- four\n\n1. a\n2. b\n   - c\n';
const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |\n';
const HTML = '<div class="x">\n  raw html\n</div>\n\nAfter html.\n';
const FENCE = '```js\nconst a = 1;\n\n\nconst b = 2;\n```\n\nText.\n';
const STAR = '* star one\n* star two\n\nHard  \nbreak line\n';
const CORPUS: Record<string, string> = {
  empty: '', whitespace: '\n\n', simple: '# Hi\n\nBody.\n', noTrailingNewline: '# Hi\n\nBody.', extraBlankLines: '# Hi\n\n\n\nBody.\n\n\n',
  front: FRONT, nested: NESTED, table: TABLE, html: HTML, fence: FENCE, star: STAR,
  crlf: '# Title\r\n\r\nA paragraph.\r\n\r\n- a\r\n- b\r\n', quote: '> quoted\n> text\n\nplain\n', rule: 'a\n\n---\n\nb\n',
  linkRef: 'See [a][1].\n\n[1]: http://example.com\n', unicode: '# Café 日本語\n\nÉlan — “quotes” 🎵\n', indented: '    indented code\n\nafter\n',
  setext: 'Title\n=====\n\ntext\n', footnote: 'Text[^1].\n\n[^1]: note\n', headings: '# One\n## Two\n### Three\n',
  tasks: '- [ ] open\n- [x] done\n  - [ ] nested\n\nAfter.\n', callout: '> **Note:** remember the tide\n',
};

describe('opening Preview and saving without edits is byte-identical', () => {
  for (const [name, md] of Object.entries(CORPUS)) {
    it(name, () => {
      const state = open(md);
      expect(compose(editor, state).markdown).toBe(md);
      expect(compose(editor, state).changed).toEqual([]);
    });
  }
  it('a 10,000 line document', () => {
    const md = Array.from({ length: 2500 }, (_, i) => `## Section ${i}\n\nParagraph ${i} with *style*.\n\n- item a\n- item b\n`).join('\n');
    expect(md.split('\n').length).toBeGreaterThan(10_000);
    const t = performance.now();
    const state = open(md);
    expect(compose(editor, state).markdown).toBe(md);
    console.log(`10k-line open+compose: ${(performance.now() - t).toFixed(0)} ms`);
  }, 60_000);
});

describe('unsupported Markdown is kept as editable source, never rewritten', () => {
  it('classifies blocks', () => {
    expect(open(TABLE).kinds).toEqual(['raw']);
    expect(open(HTML).kinds).toEqual(['raw', 'md']);
    expect(open(STAR).kinds).toEqual(['raw', 'md']); // the `*` list is not reproduced exactly, so it is raw; a hard break is
    expect(open(FRONT).kinds).toEqual(['meta', 'md', 'md']);
    expect(open('See [a][1].\n\n[1]: http://x\n').kinds.includes('raw')).toBe(true);
  });
  it('editing a neighbour leaves table, HTML, front matter, fences and CRLF untouched', () => {
    const md = `${FRONT}\n${TABLE}\n${HTML}\n${FENCE}`;
    const state = open(md);
    const para = state.kinds.findIndex((k, i) => k === 'md' && /First paragraph/.test(state.src[i]));
    typeInto(para, 'NEW ');
    const out = compose(editor, state);
    expect(out.changed).toEqual([para]);
    expect(out.markdown).toBe(md.replace('First paragraph', 'NEW First paragraph'));
  });
  it('a raw block can be edited as source', () => {
    const state = open(TABLE);
    editor.commands.insertContentAt(1, '| z |\n');
    const out = compose(editor, state);
    expect(out.markdown.startsWith('| z |\n| a | b |')).toBe(true);
    expect(out.changed).toEqual([0]);
  });
});

describe('editing one block changes only that block', () => {
  it('heading, paragraph and list each change alone', () => {
    const md = '# Title\n\nAlpha paragraph.\n\n- x\n- y\n\nOmega.\n';
    for (const [i, expected] of [[0, '# ZTitle\n\nAlpha paragraph.\n\n- x\n- y\n\nOmega.\n'], [1, '# Title\n\nZAlpha paragraph.\n\n- x\n- y\n\nOmega.\n'], [3, '# Title\n\nAlpha paragraph.\n\n- x\n- y\n\nZOmega.\n']] as const) {
      const state = open(md);
      typeInto(i, 'Z');
      const out = compose(editor, state);
      expect(out.markdown, `block ${i}`).toBe(expected);
      expect(out.changed).toEqual([i]);
      editor.commands.clearContent();
    }
  });
  it('keeps CRLF line endings for edited blocks', () => {
    const state = open('# Title\r\n\r\nBody.\r\n');
    typeInto(1, 'X');
    expect(compose(editor, state).markdown).toBe('# Title\r\n\r\nXBody.\r\n');
  });
  it('keeps odd spacing between blocks and the missing trailing newline', () => {
    const md = '# A\n\n\n\nB.\n\n\n\nC.';
    const state = open(md);
    typeInto(1, 'Z');
    expect(compose(editor, state).markdown).toBe('# A\n\n\n\nZB.\n\n\n\nC.');
  });
  it('new and deleted blocks only affect their own spot', () => {
    const state = open('# A\n\nOne.\n\nTwo.\n');
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'Three.' }] });
    expect(compose(editor, state).markdown).toBe('# A\n\nOne.\n\nTwo.\n\nThree.\n');
    let off = -1; editor.state.doc.forEach((n, o) => { if (n.attrs.bid === 1) off = o; });
    editor.commands.deleteRange({ from: off, to: off + editor.state.doc.child(1).nodeSize });
    expect(compose(editor, state).markdown).toBe('# A\n\nTwo.\n\nThree.\n');
  });
  it('splitting a paragraph with Enter edits that block and adds one, nothing else', () => {
    const state = open('# A\n\nHello world.\n\nEnd.\n');
    let off = -1; editor.state.doc.forEach((n, o) => { if (n.attrs.bid === 1) off = o; });
    editor.commands.setTextSelection(off + 1 + 5);
    editor.commands.splitBlock();
    const out = compose(editor, state);
    expect(out.markdown).toBe('# A\n\nHello\n\n world.\n\nEnd.\n'.replace('\n\n world.', '\n\nworld.').replace('Hello\n\nworld.', 'Hello\n\n world.'));
    expect(out.markdown.endsWith('\n\nEnd.\n')).toBe(true);
  });
});

describe('Preview -> Markdown -> Preview loses nothing', () => {
  it('round trips an edited document repeatedly', () => {
    const base = `${FRONT}\n${NESTED}\n${TABLE}\n${FENCE}`;
    let md = base; let prefix = '';
    for (let round = 0; round < 3; round++) {
      const state = open(md);
      const target = state.kinds.findIndex((k, i) => k === 'md' && /First paragraph/.test(state.src[i]));
      typeInto(target, `r${round} `);
      prefix = `r${round} ${prefix}`;
      const next = compose(editor, state).markdown;
      expect(next).toBe(base.replace('First paragraph', `${prefix}First paragraph`));
      md = next; // "Markdown mode" holds this string; reopening Preview must accept it
      editor.commands.clearContent();
    }
  });
});
