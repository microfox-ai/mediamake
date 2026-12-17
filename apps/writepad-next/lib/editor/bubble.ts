import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

interface Btn { label: string; title: string; mark?: string; run: (e: Editor) => void; style?: string }
const BUTTONS: Btn[] = [
  { label: 'B', title: 'Bold (Ctrl+B)', mark: 'bold', run: (e) => e.chain().focus().toggleBold().run(), style: 'font-weight:700' },
  { label: 'I', title: 'Italic (Ctrl+I)', mark: 'italic', run: (e) => e.chain().focus().toggleItalic().run(), style: 'font-style:italic' },
  { label: 'S', title: 'Strikethrough', mark: 'strike', run: (e) => e.chain().focus().toggleStrike().run(), style: 'text-decoration:line-through' },
  { label: '</>', title: 'Inline code', mark: 'code', run: (e) => e.chain().focus().toggleCode().run(), style: 'font-family:var(--font-mono);font-size:11px' },
];

/**
 * A small toolbar that floats over selected text (like Notion's). Plain DOM, like the slash menu.
 * It only calls the editor's own commands, so saving and the Markdown round trip are unchanged.
 */
export const SelectionToolbar = Extension.create({
  name: 'selectionToolbar',
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      key: new PluginKey('selectionToolbar'),
      view: (pmView) => {
        let el: HTMLDivElement | null = null;
        const hide = () => { el?.remove(); el = null; };
        const update = () => {
          const view = pmView; const state = view.state;
          const { from, to, empty } = state.selection;
          // only for a real text selection inside ordinary text, while the editor has focus; never over raw Markdown source or code
          const inText = !empty && state.doc.textBetween(from, to).trim().length > 0 && !state.selection.$from.parent.type.spec.code && state.selection.$from.sameParent(state.selection.$to);
          if (!inText || !view.hasFocus()) return hide();
          const a = view.coordsAtPos(from); const b = view.coordsAtPos(to);
          if (!el) {
            el = document.createElement('div'); el.className = 'wp-bubble'; el.setAttribute('role', 'toolbar'); el.setAttribute('aria-label', 'Format selected text'); el.dataset.testid = 'selection-toolbar';
            // mousedown must not take focus away from the editor, or the selection would be lost
            el.addEventListener('mousedown', (e) => e.preventDefault());
            BUTTONS.forEach((bt) => {
              const x = document.createElement('button'); x.type = 'button'; x.textContent = bt.label; x.title = bt.title; x.setAttribute('aria-label', bt.title); if (bt.style) x.setAttribute('style', bt.style);
              x.dataset.mark = bt.mark; x.onclick = () => { bt.run(editor); update(); };
              el!.appendChild(x);
            });
            document.body.appendChild(el);
          }
          el.querySelectorAll('button').forEach((x) => { (x as HTMLElement).dataset.on = String(editor.isActive((x as HTMLElement).dataset.mark!)); });
          const w = el.offsetWidth || 130;
          const left = Math.max(8, Math.min((a.left + b.right) / 2 - w / 2, window.innerWidth - w - 8));
          const top = a.top - 42 < 8 ? b.bottom + 8 : a.top - 42;
          el.style.left = `${left}px`; el.style.top = `${top}px`;
        };
        const onBlur = () => setTimeout(() => { if (!pmView.hasFocus()) hide(); }, 120);
        pmView.dom.addEventListener('blur', onBlur);
        const onScroll = () => hide();
        window.addEventListener('scroll', onScroll, true);
        return { update, destroy: () => { hide(); pmView.dom.removeEventListener('blur', onBlur); window.removeEventListener('scroll', onScroll, true); } };
      },
    })];
  },
});
