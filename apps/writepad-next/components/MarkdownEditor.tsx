'use client';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView } from '@codemirror/view';
import { writepadSyntax } from '@/lib/editor/cm-theme';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';

export interface MarkdownHandle { view(): EditorView | null; jumpToLine(line: number): void }

/** Mode B: the Markdown source, edited directly. Value in, value out: no conversion. */
export const MarkdownEditor = forwardRef<MarkdownHandle, { value: string; onChange: (v: string) => void; extraExtensions?: import('@codemirror/state').Extension[] }>(function MarkdownEditor({ value, onChange, extraExtensions = [] }, ref) {
  const cm = useRef<ReactCodeMirrorRef>(null);
  useImperativeHandle(ref, () => ({
    view: () => cm.current?.view ?? null,
    jumpToLine(line) {
      const v = cm.current?.view; if (!v) return;
      const l = v.state.doc.line(Math.min(Math.max(line, 1), v.state.doc.lines));
      v.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 40 }) }); v.focus();
    },
  }));
  const extensions = useMemo(() => [markdown({ base: markdownLanguage, codeLanguages: languages }), writepadSyntax, EditorView.lineWrapping, ...extraExtensions], [extraExtensions]);
  return (
    <div className="wp-page h-full overflow-auto" data-testid="markdown-editor">
      <CodeMirror ref={cm} value={value} onChange={onChange} theme="none" extensions={extensions} height="100%" style={{ height: '100%' }} basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, searchKeymap: true }} />
    </div>
  );
});
