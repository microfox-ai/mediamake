import { EditorSelection, Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { Autocompleter, shouldSuggest } from '../client/autocomplete';

class Ghost extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(o: Ghost) { return o.text === this.text; }
  toDOM() { const s = document.createElement('span'); s.className = 'cm-ghost'; s.textContent = this.text; s.setAttribute('aria-hidden', 'true'); return s; }
}
const setGhost = StateEffect.define<{ pos: number; text: string } | null>();
const ghostField = StateField.define<{ pos: number; text: string } | null>({
  create: () => null,
  update(v, tr) { for (const e of tr.effects) if (e.is(setGhost)) return e.value; return tr.docChanged || tr.selection ? null : v; },
  provide: (f) => EditorView.decorations.from(f, (g): DecorationSet => (g ? Decoration.set([Decoration.widget({ widget: new Ghost(g.text), side: 1 }).range(g.pos)]) : Decoration.none)),
});

/** Ghost-text autocomplete for Markdown mode: same rules as Preview (debounce, abort, Tab accepts, Esc dismisses). */
export function cmGhost(opts: { request: (b: string, a: string, s: AbortSignal, p: (text: string) => void) => Promise<string>; enabled: () => boolean }) {
  const auto = new Autocompleter((b, a, s, p) => opts.request(b, a, s, p));
  const plugin = ViewPlugin.fromClass(class {
    update(u: ViewUpdate) {
      if (!u.docChanged && !u.selectionSet) return;
      auto.cancel();
      if (!opts.enabled()) return;
      const sel = u.state.selection.main; const line = u.state.doc.lineAt(sel.head);
      const before = u.state.sliceDoc(Math.max(0, sel.head - 3000), sel.head);
      const inFence = (u.state.sliceDoc(0, sel.head).match(/^\s{0,3}(```|~~~)/gm)?.length ?? 0) % 2 === 1;
      if (!shouldSuggest({ selectionEmpty: sel.empty, composing: u.view.composing, before, atLineEnd: sel.head === line.to, inCode: inFence || /^\s{4,}\S/.test(line.text) })) return;
      const after = u.state.sliceDoc(sel.head, Math.min(u.state.doc.length, sel.head + 1500)); const at = sel.head; const view = u.view;
      auto.schedule(before, after, (text) => { if (view.state.selection.main.head !== at || !view.state.selection.main.empty) return; view.dispatch({ effects: setGhost.of({ pos: at, text }) }); });
    }
    destroy() { auto.cancel(); }
  });
  const keys = Prec.highest(keymap.of([
    { key: 'Tab', run: (v) => { const g = v.state.field(ghostField); if (!g) return false; v.dispatch({ changes: { from: g.pos, insert: g.text }, selection: EditorSelection.cursor(g.pos + g.text.length), effects: setGhost.of(null) }); return true; } },
    { key: 'Escape', run: (v) => { if (!v.state.field(ghostField)) return false; v.dispatch({ effects: setGhost.of(null) }); auto.cancel(); return true; } },
  ]));
  return [ghostField, plugin, keys];
}

export const cmSelectionReporter = (onSelect: (s: { from: number; to: number; text: string; before: string; after: string } | null) => void) =>
  EditorView.updateListener.of((u) => {
    if (!u.selectionSet && !u.docChanged) return;
    const s = u.state.selection.main;
    if (s.empty || u.state.doc.lineAt(s.from).number !== u.state.doc.lineAt(s.to).number) return onSelect(null);
    onSelect({ from: s.from, to: s.to, text: u.state.sliceDoc(s.from, s.to), before: u.state.sliceDoc(Math.max(0, s.from - 600), s.from), after: u.state.sliceDoc(s.to, Math.min(u.state.doc.length, s.to + 400)) });
  });
