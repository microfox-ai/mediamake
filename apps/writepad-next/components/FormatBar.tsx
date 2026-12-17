'use client';
import type { Editor } from '@tiptap/core';
import { Bold, CheckSquare, Code, Code2, Heading1, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Strikethrough, Undo2 } from 'lucide-react';
import { useEffect, useReducer } from 'react';
import { isActive, runMarkdown, runPreview, type FormatId } from '@/lib/editor/format';
import type { EditorView } from '@codemirror/view';
import { AppearanceBar } from './AppearanceBar';
import { cx } from './ui';

const ICONS: { id: FormatId; label: string; icon: typeof Bold; keys?: string; gap?: boolean }[] = [
  { id: 'undo', label: 'Undo', icon: Undo2, keys: 'Ctrl Z' }, { id: 'redo', label: 'Redo', icon: Redo2, keys: 'Ctrl Y', gap: true },
  { id: 'h1', label: 'Heading 1', icon: Heading1 }, { id: 'h2', label: 'Heading 2', icon: Heading2 }, { id: 'h3', label: 'Heading 3', icon: Heading3, gap: true },
  { id: 'bold', label: 'Bold', icon: Bold, keys: 'Ctrl B' }, { id: 'italic', label: 'Italic', icon: Italic, keys: 'Ctrl I' }, { id: 'strike', label: 'Strikethrough', icon: Strikethrough }, { id: 'code', label: 'Inline code', icon: Code, keys: 'Ctrl E', gap: true },
  { id: 'bullet', label: 'Bulleted list', icon: List }, { id: 'number', label: 'Numbered list', icon: ListOrdered }, { id: 'todo', label: 'To-do list', icon: CheckSquare }, { id: 'quote', label: 'Quote', icon: Quote, gap: true },
  { id: 'link', label: 'Link', icon: Link2 }, { id: 'codeblock', label: 'Code block', icon: Code2 }, { id: 'rule', label: 'Divider', icon: Minus },
];

/** Formatting buttons above the page. They act on whichever editor is showing, and mark what is active at the cursor (Preview). */
export function FormatBar({ mode, getPreview, getMarkdown }: { mode: 'preview' | 'markdown'; getPreview: () => Editor | null; getMarkdown: () => EditorView | null }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const pe = mode === 'preview' ? getPreview() : null;
  useEffect(() => { bump(); }, [mode]); // the editor's ref is filled after the first paint
  useEffect(() => {
    if (!pe) return;
    pe.on('selectionUpdate', bump); pe.on('transaction', bump);
    return () => { pe.off('selectionUpdate', bump); pe.off('transaction', bump); };
  }, [pe]);
  const run = (id: FormatId) => { if (mode === 'preview') { const e = getPreview(); if (e) runPreview(id, e); } else { const v = getMarkdown(); if (v) { if (id === 'undo' || id === 'redo') return void import('@codemirror/commands').then((m) => { (id === 'undo' ? m.undo : m.redo)(v); v.focus(); }); runMarkdown(id, v); } } };
  return (
    <div role="toolbar" aria-label="Formatting" data-testid="format-bar" className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line/60 bg-bg px-3 [scrollbar-width:none]">
      <AppearanceBar />
      {ICONS.map(({ id, label, icon: Icon, keys, gap }) => (
        <span key={id} className="flex items-center">
          <button type="button" aria-label={label} aria-pressed={mode === 'preview' ? isActive(id, pe) : undefined} data-fmt={id} data-tip={keys ? `${label}  ${keys}` : label}
            onMouseDown={(e) => e.preventDefault()} onClick={() => run(id)}
            className={cx('grid h-7 w-7 place-items-center rounded-md text-mute transition-colors hover:bg-hover hover:text-ink', mode === 'preview' && isActive(id, pe) && 'bg-soft text-accent')}><Icon size={15} strokeWidth={1.9} /></button>
          {gap && <span aria-hidden className="mx-1.5 h-4 w-px bg-line" />}
        </span>
      ))}
    </div>
  );
}
