'use client';
import { SlashCommand } from '@/lib/editor/slash';
import { cmSlash } from '@/lib/editor/cm-slash';
import type { Extensions } from '@tiptap/core';
import type { Extension } from '@codemirror/state';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MarkdownHandle } from '@/components/MarkdownEditor';
import type { PreviewHandle } from '@/components/PreviewEditor';
import { cmGhost, cmSelectionReporter } from '../editor/cm-ghost';
import { GhostText, SelectionReporter } from '../editor/ghost';
import { api, apiStream, ApiError } from './api';

export interface Sel { from: number; to: number; text: string; before: string; after: string }
export type ContextUsed = { path: string; role: string; roleLabel: string; reason: 'always' | 'relevant' }[];
type Alt = { status: 'idle' } | { status: 'loading'; items: string[] } | { status: 'done'; items: string[] } | { status: 'error'; code: string; message: string };

/** Everything AI in the editors: ghost-text autocomplete (both modes), word/phrase alternatives, connection state. */
export function useAiEditing(o: { projectId: string; nodeId: string | null; mode: 'preview' | 'markdown'; previewRef: RefObject<PreviewHandle | null>; mdRef: RefObject<MarkdownHandle | null>; content: string; onChange: (md: string) => void }) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [autocomplete, setAutocompleteState] = useState(true);
  const [selection, setSelection] = useState<Sel | null>(null);
  const [alt, setAlt] = useState<Alt>({ status: 'idle' });
  const [autoError, setAutoError] = useState('');
  const [context, setContext] = useState<{ for: 'autocomplete' | 'alternatives'; items: ContextUsed } | null>(null);
  const live = useRef(o); live.current = o;
  const flags = useRef({ connected, autocomplete }); flags.current = { connected, autocomplete };
  const altCtl = useRef<AbortController | null>(null);

  useEffect(() => { try { setAutocompleteState(localStorage.getItem('wp:autocomplete') !== 'off'); } catch { /* ignore */ } }, []);
  useEffect(() => { api<{ keys: Record<string, { set: boolean }> }>('GET', '/api/settings/ai').then((s) => setConnected(Object.values(s.keys).some((k) => k.set)), () => setConnected(false)); }, []);
  useEffect(() => { setSelection(null); setAlt({ status: 'idle' }); }, [o.nodeId, o.mode]);

  const request = useCallback(async (before: string, after: string, signal: AbortSignal, partial: (text: string) => void) => {
    const { projectId, nodeId } = live.current;
    if (!nodeId) return '';
    try {
      let raw = ''; let final = '';
      await apiStream<{ type: 'context'; items: ContextUsed } | { type: 'delta'; text: string } | { type: 'done'; suggestion: string; context: ContextUsed }>(
        `/api/projects/${projectId}/ai/complete/stream`, { nodeId, before, after }, (ev) => {
          if (ev.type === 'context') setContext({ for: 'autocomplete', items: ev.items });
          else if (ev.type === 'delta') { raw += ev.text; partial(raw); }
          else final = ev.suggestion;
        }, { signal });
      setAutoError(''); return final;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      const err = e as ApiError;
      if (err.code === 'ai_not_configured') setConnected(false); else setAutoError(err.message);
      return '';
    }
  }, []);
  const enabled = useCallback(() => flags.current.connected === true && flags.current.autocomplete, []);
  const onSelect = useCallback((s: Sel | null) => setSelection(s), []);

  // Stable extension arrays: the editors must not be rebuilt when React state changes.
  const slashAi = useMemo(() => ({ request, enabled }), [request, enabled]);
  const previewExtensions = useMemo<Extensions>(() => [GhostText.configure({ request, enabled }), SelectionReporter.configure({ onSelect }), SlashCommand.configure({ ai: slashAi })], [request, enabled, onSelect, slashAi]);
  const cmExtensions = useMemo<Extension[]>(() => [...cmGhost({ request, enabled }), cmSelectionReporter(onSelect), cmSlash(slashAi)], [request, enabled, onSelect, slashAi]);

  const setAutocomplete = (v: boolean) => { setAutocompleteState(v); try { localStorage.setItem('wp:autocomplete', v ? 'on' : 'off'); } catch { /* ignore */ } };

  const requestAlternatives = useCallback(async () => {
    const s = selection; const { projectId, nodeId } = live.current;
    if (!s || !nodeId) return;
    altCtl.current?.abort(); const ctl = (altCtl.current = new AbortController());
    setAlt({ status: 'loading', items: [] });
    try {
      let final: string[] = [];
      await apiStream<{ type: 'context'; items: ContextUsed } | { type: 'alt'; text: string } | { type: 'done'; alternatives: string[] }>(
        `/api/projects/${projectId}/ai/alternatives/stream`, { nodeId, selection: s.text, before: s.before, after: s.after }, (ev) => {
          if (ev.type === 'context') setContext({ for: 'alternatives', items: ev.items });
          else if (ev.type === 'alt') setAlt((a) => (a.status === 'loading' ? { status: 'loading', items: [...a.items, ev.text] } : a));
          else final = ev.alternatives;
        }, { signal: ctl.signal });
      setAlt({ status: 'done', items: final });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      const err = e as ApiError;
      if (err.code === 'ai_not_configured') setConnected(false);
      setAlt({ status: 'error', code: err.code, message: err.message });
    }
  }, [selection]);

  /** Replaces ONLY the selected range. Refuses if the text under the selection changed since the request. */
  const applyAlternative = useCallback((text: string) => {
    const s = selection; const cur = live.current;
    if (!s) return;
    if (cur.mode === 'preview') {
      const ed = cur.previewRef.current?.editor(); if (!ed) return;
      if (ed.state.doc.textBetween(s.from, s.to) !== s.text) { setAlt({ status: 'error', code: 'stale', message: 'The text changed since the suggestions were made. Select it again.' }); return; }
      ed.view.dispatch(ed.state.tr.insertText(text, s.from, s.to)); ed.view.focus();
    } else {
      const v = cur.mdRef.current?.view(); if (!v) return;
      if (v.state.sliceDoc(s.from, s.to) !== s.text) { setAlt({ status: 'error', code: 'stale', message: 'The text changed since the suggestions were made. Select it again.' }); return; }
      v.dispatch({ changes: { from: s.from, to: s.to, insert: text }, selection: { anchor: s.from + text.length } }); v.focus();
    }
    setAlt({ status: 'idle' }); setSelection(null);
  }, [selection]);

  return { connected, autocomplete, setAutocomplete, autoError, context, selection, alt, requestAlternatives, applyAlternative, previewExtensions, cmExtensions };
}
export type AiEditing = ReturnType<typeof useAiEditing>;
