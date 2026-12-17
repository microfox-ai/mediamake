import { EditorSelection, Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, keymap, type ViewUpdate } from '@codemirror/view';
import { filterSlash, openSlashMenu, type MenuHandle, type SlashAi, type SlashItem } from './slash-items';

/** Where a "/" menu may open: a "/" at the start of a line or after a space, followed by a word, with no space yet. */
const TRIGGER = /(^|\s)\/([\w-]*)$/;
const inFence = (text: string) => (text.match(/^\s{0,3}(```|~~~)/gm)?.length ?? 0) % 2 === 1;

interface Open { from: number; to: number; query: string }
const dismissed = StateEffect.define<number>(); // a "/" position the writer closed with Esc
const dismissedAt = StateField.define<number>({ create: () => -1, update: (v, tr) => { for (const e of tr.effects) if (e.is(dismissed)) return e.value; return v >= 0 ? tr.changes.mapPos(v) : v; } });

/** The slash trigger under the cursor, or null. Not inside a code fence, never with a selection. */
export function slashAt(state: import('@codemirror/state').EditorState): Open | null {
  const sel = state.selection.main; if (!sel.empty) return null;
  const line = state.doc.lineAt(sel.head); const upto = state.sliceDoc(line.from, sel.head);
  const m = TRIGGER.exec(upto); if (!m) return null;
  const from = sel.head - m[2].length - 1;
  if (inFence(state.sliceDoc(0, line.from))) return null;
  if (state.field(dismissedAt) === from) return null;
  return { from, to: sel.head, query: m[2] };
}

/** Applies a Markdown snippet in place of the typed "/word", leaving the cursor where the snippet says. */
export function applyItem(view: EditorView, it: SlashItem, open: Open, ai: SlashAi | null) {
  if (it.md === 'ai') { if (ai) void continueWritingMd(view, open, ai); return; }
  const { text, cursor } = it.md;
  // block snippets belong at the start of their own line
  const line = view.state.doc.lineAt(open.from); const lead = view.state.sliceDoc(line.from, open.from);
  const startsBlock = /^(#|- |1\. |>|```|\||---)/.test(text);
  const from = startsBlock && /^\s*$/.test(lead) ? line.from : open.from;
  const prefix = startsBlock && !/^\s*$/.test(lead) ? '\n' : '';
  view.dispatch({ changes: { from, to: open.to, insert: prefix + text }, selection: EditorSelection.cursor(from + prefix.length + (cursor ?? text.length)), userEvent: 'input.slash' });
  view.focus();
}

async function continueWritingMd(view: EditorView, open: Open, ai: SlashAi) {
  view.dispatch({ changes: { from: open.from, to: open.to, insert: '' } });
  const at = open.from; const before = view.state.sliceDoc(Math.max(0, at - 3000), at); const after = view.state.sliceDoc(at, Math.min(view.state.doc.length, at + 1500));
  const ctl = new AbortController(); let written = 0;
  const stop = () => ctl.abort(); view.contentDOM.addEventListener('keydown', stop, { once: true });
  const write = (text: string) => { if (ctl.signal.aborted || !text) return; view.dispatch({ changes: { from: at + written, insert: text.slice(written) } }); written = text.length; };
  try { write(await ai.request(before, after, ctl.signal, write)); } catch { /* aborted */ } finally { view.contentDOM.removeEventListener('keydown', stop); }
}

/** The "/" menu for Markdown mode: the same items as Preview, inserting Markdown text. */
export function cmSlash(ai: SlashAi | null): Extension {
  let menu: MenuHandle | null = null; let items: SlashItem[] = []; let open: Open | null = null; let current: EditorView | null = null;
  const close = () => { menu?.close(); menu = null; open = null; };
  const rectOf = (v: EditorView, pos: number) => { const r = v.coordsAtPos(pos); return r ? new DOMRect(r.left, r.top, 0, r.bottom - r.top) : null; };
  const sync = (v: EditorView) => {
    const o = v.hasFocus ? slashAt(v.state) : null;
    if (!o) return close();
    const list = filterSlash(o.query, ai); open = o; items = list;
    // the cursor's screen position can only be measured outside an update
    v.requestMeasure({
      key: 'wp-slash',
      read: (view) => (open ? rectOf(view, open.to) : null),
      write: (rect) => {
        if (!open) return;
        if (!menu) menu = openSlashMenu(items, rect, (i) => { if (current && open) { const o2 = open; close(); applyItem(current, i, o2, ai); } });
        else menu.update(items, rect);
      },
    });
  };
  const plugin = ViewPlugin.fromClass(class {
    constructor(v: EditorView) { current = v; }
    update(u: ViewUpdate) { current = u.view; if (u.docChanged || u.selectionSet || u.focusChanged) sync(u.view); }
    destroy() { close(); }
  });
  const keys = Prec.highest(keymap.of([
    { key: 'ArrowDown', run: () => { if (!menu || !items.length) return false; menu.move(1); return true; } },
    { key: 'ArrowUp', run: () => { if (!menu || !items.length) return false; menu.move(-1); return true; } },
    { key: 'Enter', run: (v) => { const it = menu?.current(); if (!menu || !open || !it) return false; const o = open; close(); applyItem(v, it, o, ai); return true; } },
    { key: 'Tab', run: (v) => { const it = menu?.current(); if (!menu || !open || !it) return false; const o = open; close(); applyItem(v, it, o, ai); return true; } },
    { key: 'Escape', run: (v) => { if (!menu || !open) return false; const from = open.from; close(); v.dispatch({ effects: dismissed.of(from) }); return true; } },
  ]));
  return [dismissedAt, plugin, keys];
}
