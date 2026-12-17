import { Extension, mergeAttributes, Node } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import StarterKit from '@tiptap/starter-kit';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { buildTable, parseTable } from './table-view';

/** Top-level node types that can carry a block id. */
export const BLOCK_TYPES = ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock', 'horizontalRule', 'rawBlock', 'frontMatter'] as const;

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
  /**
   * A raw block that holds a Markdown table is DRAWN as a table. Only the display changes: the node still holds the
   * source text and is saved from it, so the table stays byte for byte as written. Click the table (or move the
   * cursor into it) to edit its source; the table redraws as you type.
   */
  addNodeView() {
    return ({ node: first, editor, getPos }) => {
      let node = first;
      const dom = document.createElement('div'); dom.className = 'wp-raw-wrap';
      const view = document.createElement('div'); view.className = 'wp-table-view'; view.contentEditable = 'false';
      view.title = 'Click to edit this table\'s Markdown';
      const pre = document.createElement('pre'); pre.setAttribute('data-raw-block', ''); pre.className = 'wp-raw-block'; pre.title = 'Markdown shown as source so nothing is changed';
      const code = document.createElement('code'); pre.append(code); dom.append(view, pre);
      const paint = () => {
        const t = parseTable(node.textContent);
        if (t) { dom.dataset.table = '1'; view.replaceChildren(buildTable(t)); } else { delete dom.dataset.table; view.replaceChildren(); }
      };
      paint();
      view.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const pos = getPos(); if (typeof pos === 'number') editor.chain().focus().setTextSelection(pos + 1).run();
      });
      return {
        dom, contentDOM: code,
        update(n) { if (n.type !== node.type) return false; node = n; paint(); return true; },
        ignoreMutation: (m) => view.contains(m.target as Element),
        stopEvent: (e) => view.contains(e.target as Element) && e.type === 'mousedown',
      };
    };
  },
  addProseMirrorPlugins() {
    // Marks the raw block the cursor is in, so a drawn table shows its source for editing.
    return [new Plugin({
      key: new PluginKey('rawBlockEditing'),
      props: {
        decorations: (state) => {
          const { $from } = state.selection;
          for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'rawBlock') return DecorationSet.create(state.doc, [Decoration.node($from.before(d), $from.after(d), { class: 'wp-editing' })]);
          return DecorationSet.empty;
        },
      },
    })];
  },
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
  TaskList,
  TaskItem.configure({ nested: true }),
  Markdown,
  RawBlock,
  FrontMatter,
  BlockId,
];
