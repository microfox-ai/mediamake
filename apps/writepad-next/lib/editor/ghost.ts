import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Autocompleter, shouldSuggest } from '../client/autocomplete';

export interface GhostOptions {
  request: (before: string, after: string, signal: AbortSignal, partial: (text: string) => void) => Promise<string>;
  enabled: () => boolean;
}
type GhostState = { pos: number; text: string } | null;
const key = new PluginKey<GhostState>('wpGhost');

/** Ghost-text autocomplete for the Preview. Tab accepts, Escape dismisses; nothing is ever inserted on its own. */
export const GhostText = Extension.create<GhostOptions>({
  name: 'ghostText',
  addOptions: () => ({ request: async () => '', enabled: () => false }),
  addProseMirrorPlugins() {
    const opts = this.options;
    const auto = new Autocompleter((b, a, s, p) => opts.request(b, a, s, p));
    return [new Plugin<GhostState>({
      key,
      state: {
        init: (): GhostState => null,
        apply(tr, prev) {
          const meta = tr.getMeta(key) as { pos: number; text: string } | null | undefined;
          if (meta !== undefined) return meta;
          return tr.docChanged || tr.selectionSet ? null : prev; // any edit or cursor move dismisses it
        },
      },
      props: {
        decorations(state) {
          const g = key.getState(state);
          if (!g) return null;
          const wrap = document.createElement('span'); wrap.setAttribute('aria-hidden', 'true');
          const el = document.createElement('span'); el.className = 'wp-ghost'; el.textContent = g.text;
          const hint = document.createElement('span'); hint.className = 'wp-ghost-hint'; hint.textContent = 'Tab';
          wrap.append(el, hint);
          return DecorationSet.create(state.doc, [Decoration.widget(g.pos, wrap, { side: 1 })]);
        },
        handleKeyDown(view, e) {
          const g = key.getState(view.state);
          if (g && e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); view.dispatch(view.state.tr.insertText(g.text, g.pos).setMeta(key, null)); return true; }
          if (g && e.key === 'Escape') { view.dispatch(view.state.tr.setMeta(key, null)); auto.cancel(); return true; }
          return false;
        },
      },
      view: () => ({
        update(view, prev) {
          if (prev.doc.eq(view.state.doc) && prev.selection.eq(view.state.selection)) return;
          auto.cancel();
          if (!opts.enabled()) return;
          const { selection, doc } = view.state;
          const { $from, empty } = selection;
          const textblock = $from.parent.isTextblock && !$from.parent.type.spec.code;
          const before = doc.textBetween(Math.max(0, $from.pos - 3000), $from.pos, '\n\n');
          const ok = shouldSuggest({ selectionEmpty: empty, composing: view.composing, before, atLineEnd: $from.parentOffset === $from.parent.content.size, inCode: !textblock });
          if (!ok) return;
          const after = doc.textBetween($from.pos, Math.min(doc.content.size, $from.pos + 1500), '\n\n');
          const at = $from.pos;
          auto.schedule(before, after, (text) => {
            if (view.state.selection.from !== at || !view.state.selection.empty) return; // the cursor moved
            view.dispatch(view.state.tr.setMeta(key, { pos: at, text }));
          });
        },
        destroy: () => auto.cancel(),
      }),
    })];
  },
});

/** Reports the current selection (text and range) to the AI panel. */
export const SelectionReporter = Extension.create<{ onSelect: (s: { from: number; to: number; text: string; before: string; after: string } | null) => void }>({
  name: 'selectionReporter',
  addOptions: () => ({ onSelect: () => {} }),
  onSelectionUpdate() {
    const { state } = this.editor; const { from, to, empty, $from, $to } = state.selection;
    if (empty || !$from.sameParent($to)) return this.options.onSelect(null); // alternatives work inside one block
    this.options.onSelect({ from, to, text: state.doc.textBetween(from, to), before: state.doc.textBetween(Math.max(0, from - 600), from, '\n\n'), after: state.doc.textBetween(to, Math.min(state.doc.content.size, to + 400), '\n\n') });
  },
});
