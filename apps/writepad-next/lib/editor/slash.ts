import { Extension, type Editor, type Range } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { filterSlash, openSlashMenu, type MenuHandle, type SlashAi, type SlashItem } from './slash-items';

export { filterSlash } from './slash-items';

/** Streams the AI's continuation into the document at `range`, growing as it arrives. Stops if the writer types or moves away. */
async function continueWriting(editor: Editor, range: Range, ai: SlashAi) {
  editor.chain().focus().deleteRange(range).run();
  const at = editor.state.selection.from; const doc = editor.state.doc;
  const before = doc.textBetween(Math.max(0, at - 3000), at, '\n'); const after = doc.textBetween(at, Math.min(doc.content.size, at + 1500), '\n');
  const ctl = new AbortController(); let written = 0;
  const stop = () => ctl.abort();
  editor.view.dom.addEventListener('keydown', stop, { once: true });
  try {
    const write = (text: string) => {
      if (ctl.signal.aborted || !text) return;
      editor.view.dispatch(editor.state.tr.insertText(text.slice(written), at + written)); written = text.length;
    };
    const final = await ai.request(before, after, ctl.signal, write);
    write(final);
  } catch { /* aborted by typing */ } finally { editor.view.dom.removeEventListener('keydown', stop); }
}

/** Notion-style "/" menu for Preview. Arrow keys + Enter, Esc to close. */
export const SlashCommand = Extension.create<{ ai: SlashAi | null }>({
  name: 'slashCommand',
  addOptions: () => ({ ai: null }),
  addProseMirrorPlugins() {
    const ai = this.options.ai;
    return [Suggestion<SlashItem, SlashItem>({
      editor: this.editor, char: '/', startOfLine: false,
      items: ({ query }) => filterSlash(query, ai),
      command: ({ editor, range, props }) => {
        if (props.preview === 'ai') { if (ai) void continueWriting(editor, range, ai); return; }
        props.preview(editor, range);
      },
      render: () => {
        let menu: MenuHandle | null = null; let pick: (i: SlashItem) => void = () => {};
        return {
          onStart: (p) => { pick = (i) => p.command(i); menu = openSlashMenu(p.items, p.clientRect?.(), (i) => pick(i)); },
          onUpdate: (p) => { pick = (i) => p.command(i); menu?.update(p.items, p.clientRect?.()); },
          onKeyDown: ({ event }) => {
            if (!menu?.current()) return false;
            if (event.key === 'ArrowDown') { menu.move(1); return true; }
            if (event.key === 'ArrowUp') { menu.move(-1); return true; }
            if (event.key === 'Enter' || event.key === 'Tab') { const it = menu.current(); if (it) pick(it); return true; }
            return false;
          },
          onExit: () => { menu?.close(); menu = null; },
        };
      },
    })];
  },
});
