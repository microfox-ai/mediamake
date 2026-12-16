import { Extension, mergeAttributes, Node } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';

/** Top-level node types that can carry a block id. */
export const BLOCK_TYPES = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'codeBlock', 'horizontalRule', 'rawBlock', 'frontMatter'] as const;

/**
 * Markdown the Preview cannot edit faithfully (tables, HTML, footnotes, `*` lists...).
 * It is shown as editable SOURCE and written back exactly as typed.
 */
export const RawBlock = Node.create({
  name: 'rawBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  parseHTML: () => [{ tag: 'pre[data-raw-block]', preserveWhitespace: 'full' }],
  renderHTML: ({ HTMLAttributes }) => ['pre', mergeAttributes(HTMLAttributes, { 'data-raw-block': '', class: 'wp-raw-block', title: 'Markdown shown as source so nothing is changed' }), ['code', 0]],
});

/** The `---` front matter block: kept verbatim, not editable in Preview (edit it in Markdown mode). */
export const FrontMatter = Node.create({
  name: 'frontMatter',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => ({ src: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-front-matter]' }],
  renderHTML: ({ node }) => ['div', { 'data-front-matter': '', class: 'wp-frontmatter', title: 'Edit front matter in Markdown mode' }, `Front matter (${String(node.attrs.src).split('\n').length - 2} lines) - edit in Markdown mode`],
});

/** `bid` = which original block a node came from. Not copied when a block is split. */
export const BlockId = Extension.create({
  name: 'blockId',
  addGlobalAttributes: () => [{ types: [...BLOCK_TYPES], attributes: { bid: { default: null, keepOnSplit: false, rendered: false } } }],
});

/** Everything the Preview editor needs (also used by the tests, so they exercise the real schema). */
export const previewExtensions = () => [
  StarterKit.configure({ link: { openOnClick: false } }),
  Markdown,
  RawBlock,
  FrontMatter,
  BlockId,
];
