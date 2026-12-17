import type { Editor } from '@tiptap/core';
import type { EditorView } from '@codemirror/view';

/** One formatting action, done the right way in each editor. The document stays plain Markdown either way. */
export type FormatId = 'bold' | 'italic' | 'strike' | 'code' | 'h1' | 'h2' | 'h3' | 'bullet' | 'number' | 'todo' | 'quote' | 'codeblock' | 'link' | 'rule' | 'undo' | 'redo';

export function isActive(id: FormatId, e: Editor | null): boolean {
  if (!e) return false;
  switch (id) {
    case 'bold': return e.isActive('bold'); case 'italic': return e.isActive('italic'); case 'strike': return e.isActive('strike'); case 'code': return e.isActive('code');
    case 'h1': return e.isActive('heading', { level: 1 }); case 'h2': return e.isActive('heading', { level: 2 }); case 'h3': return e.isActive('heading', { level: 3 });
    case 'bullet': return e.isActive('bulletList'); case 'number': return e.isActive('orderedList'); case 'todo': return e.isActive('taskList');
    case 'quote': return e.isActive('blockquote'); case 'codeblock': return e.isActive('codeBlock'); case 'link': return e.isActive('link');
    default: return false;
  }
}

export function runPreview(id: FormatId, e: Editor) {
  const c = e.chain().focus();
  switch (id) {
    case 'bold': return c.toggleBold().run(); case 'italic': return c.toggleItalic().run(); case 'strike': return c.toggleStrike().run(); case 'code': return c.toggleCode().run();
    case 'h1': return c.toggleHeading({ level: 1 }).run(); case 'h2': return c.toggleHeading({ level: 2 }).run(); case 'h3': return c.toggleHeading({ level: 3 }).run();
    case 'bullet': return c.toggleBulletList().run(); case 'number': return c.toggleOrderedList().run(); case 'todo': return c.toggleTaskList().run();
    case 'quote': return c.toggleBlockquote().run(); case 'codeblock': return c.toggleCodeBlock().run(); case 'rule': return c.setHorizontalRule().run();
    case 'undo': return c.undo().run(); case 'redo': return c.redo().run();
    case 'link': {
      const href = window.prompt('Link address', e.getAttributes('link').href ?? 'https://');
      if (href === null) return; if (href.trim() === '') return c.unsetLink().run();
      return c.extendMarkRange('link').setLink({ href: href.trim() }).run();
    }
  }
}

const WRAP: Partial<Record<FormatId, string>> = { bold: '**', italic: '*', strike: '~~', code: '`' };
const PREFIX: Partial<Record<FormatId, string>> = { h1: '# ', h2: '## ', h3: '### ', bullet: '- ', number: '1. ', todo: '- [ ] ', quote: '> ' };

/** Markdown mode: wrap the selection (or put a marker at the start of each selected line); doing it twice takes it off again. */
export function runMarkdown(id: FormatId, view: EditorView) {
  const { state } = view; const sel = state.selection.main;
  const wrap = WRAP[id];
  if (wrap) {
    const before = state.doc.sliceString(Math.max(0, sel.from - wrap.length), sel.from); const after = state.doc.sliceString(sel.to, sel.to + wrap.length);
    if (before === wrap && after === wrap) view.dispatch({ changes: [{ from: sel.from - wrap.length, to: sel.from }, { from: sel.to, to: sel.to + wrap.length }], selection: { anchor: sel.from - wrap.length, head: sel.to - wrap.length } });
    else view.dispatch({ changes: [{ from: sel.from, insert: wrap }, { from: sel.to, insert: wrap }], selection: { anchor: sel.from + wrap.length, head: sel.to + wrap.length } });
  } else if (PREFIX[id]) {
    const marker = PREFIX[id]!; const first = state.doc.lineAt(sel.from); const last = state.doc.lineAt(sel.to);
    const lines: { from: number; text: string }[] = []; for (let n = first.number; n <= last.number; n++) { const l = state.doc.line(n); lines.push({ from: l.from, text: l.text }); }
    const strip = /^(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+\. |> )/;
    const allHave = lines.every((l) => l.text.startsWith(marker) || (id === 'number' && /^\d+\. /.test(l.text)));
    const changes = lines.map((l, i) => {
      const m = l.text.match(strip);
      if (allHave) return { from: l.from, to: l.from + (m ? m[0].length : 0), insert: '' };
      return { from: l.from, to: l.from + (m ? m[0].length : 0), insert: id === 'number' ? `${i + 1}. ` : marker };
    });
    view.dispatch({ changes });
  } else if (id === 'codeblock') {
    const text = state.doc.sliceString(sel.from, sel.to);
    view.dispatch({ changes: { from: sel.from, to: sel.to, insert: '```\n' + text + '\n```' }, selection: { anchor: sel.from + 4, head: sel.from + 4 + text.length } });
  } else if (id === 'rule') {
    const line = state.doc.lineAt(sel.to); view.dispatch({ changes: { from: line.to, insert: '\n\n---\n' }, selection: { anchor: line.to + 6 } });
  } else if (id === 'link') {
    const text = state.doc.sliceString(sel.from, sel.to) || 'link text';
    view.dispatch({ changes: { from: sel.from, to: sel.to, insert: `[${text}](https://)` }, selection: { anchor: sel.from + text.length + 3, head: sel.from + text.length + 11 } });
  }
  view.focus();
}
