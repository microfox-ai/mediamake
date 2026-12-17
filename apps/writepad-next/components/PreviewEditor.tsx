'use client';
import type { Editor, Extensions } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { loadCore } from '@/lib/core/browser';
import type { Core } from '@/lib/core/types';
import { previewExtensions } from '@/lib/editor/extensions';
import { SelectionToolbar } from '@/lib/editor/bubble';
import { SlashCommand } from '@/lib/editor/slash';
import { compose, loadPreview, type SyncState } from '@/lib/editor/sync';

export interface PreviewHandle {
  editor(): Editor | null;
  /** Writes any pending edit into the Markdown string right now (call before switching mode). */
  flush(): void;
  jumpToHeading(index: number): void;
}

/**
 * Mode A: a Notion-like block editor over the SAME Markdown string.
 * Untouched blocks are written back from their original text (see lib/editor/sync.ts).
 */
export const PreviewEditor = forwardRef<PreviewHandle, { value: string; rev: number; onChange: (md: string) => void; onUnsupported: (reason: string) => void; extra?: Extensions }>(function PreviewEditor({ value, rev, onChange, onUnsupported, extra = [] }, ref) {
  const [core, setCore] = useState<Core | null>(null);
  const stateRef = useRef<SyncState | null>(null);
  const valueRef = useRef(value); valueRef.current = value;
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loading = useRef(false);
  const lastEmitted = useRef<string | null>(null);
  const cb = useRef({ onChange, onUnsupported }); cb.current = { onChange, onUnsupported };

  useEffect(() => { loadCore().then(setCore); }, []);

  const emit = (editor: Editor) => {
    pending.current = null;
    const st = stateRef.current; if (!st) return;
    const md = compose(editor, st).markdown;
    if (md !== valueRef.current) { lastEmitted.current = md; cb.current.onChange(md); }
  };

  const extensions = useMemo(() => [...previewExtensions(), ...(extra.some((e) => e.name === 'slashCommand') ? [] : [SlashCommand]), SelectionToolbar, ...extra], [extra]);
  const editor = useEditor({
    extensions, immediatelyRender: false,
    editorProps: { attributes: { class: 'wp-prose', 'aria-label': 'Document, Preview mode', spellcheck: 'true' } },
    onUpdate: ({ editor }) => {
      if (loading.current) return;
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => emit(editor), 250);
    },
  });

  // (re)load whenever the text is replaced from outside (first open, merge, restore, conflict choice)
  useEffect(() => {
    if (!editor || !core) return;
    if (lastEmitted.current === valueRef.current && stateRef.current) return; // our own change coming back
    loading.current = true;
    const r = loadPreview(editor, core, valueRef.current);
    loading.current = false;
    if (r.ok) { stateRef.current = r.state; lastEmitted.current = null; }
    else { stateRef.current = null; cb.current.onUnsupported(r.reason); }
  }, [editor, core, rev]);

  useImperativeHandle(ref, () => ({
    editor: () => editor ?? null,
    flush() { if (pending.current && editor) { clearTimeout(pending.current); emit(editor); } },
    jumpToHeading(index) {
      const el = editor?.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')[index] as HTMLElement | undefined;
      el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  }), [editor]);

  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);

  if (!core || !editor) return <div className="mx-auto max-w-[44rem] space-y-3 px-9 pt-14" aria-label="Loading editor"><div className="wp-skel h-9 w-2/5" /><div className="wp-skel h-4 w-full" /><div className="wp-skel h-4 w-11/12" /><div className="wp-skel h-4 w-3/5" /></div>;
  return <div className="wp-page h-full overflow-auto" data-testid="preview-editor"><EditorContent editor={editor} /></div>;
});
