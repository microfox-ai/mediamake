'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import type { NodeFull } from './types';

export type SaveStatus = 'loading' | 'saved' | 'dirty' | 'saving' | 'conflict' | 'error' | 'offline';
export interface Conflict { currentContent: string; currentVersion: number }
const AUTOSAVE_MS = 1500;
const draftKey = (p: string, n: string) => `wp:draft:${p}:${n}`;

/**
 * One open document. The Markdown string is the single source of truth; editors
 * push changes in with setContent and are re-seeded when `rev` changes (a merge, a
 * restore or a conflict resolution replaced the text from outside).
 * Saves always carry the version this client last saw; the server never overwrites blindly.
 */
export function useDocument(projectId: string, nodeId: string | null) {
  const [node, setNode] = useState<NodeFull | null>(null);
  const [content, setContentState] = useState('');
  const [rev, setRev] = useState(0);
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [notice, setNotice] = useState('');
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const contentRef = useRef(''); const versionRef = useRef(1); const savedRef = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(false); const again = useRef<'autosave' | 'save' | null>(null);
  const alive = useRef(true);

  const seed = useCallback((text: string, version: number) => {
    contentRef.current = text; savedRef.current = text; versionRef.current = version;
    setContentState(text); setRev((r) => r + 1);
  }, []);

  // load
  useEffect(() => {
    alive.current = true;
    if (!nodeId) { setNode(null); setStatus('saved'); return; }
    setStatus('loading'); setConflict(null); setNotice(''); setError('');
    api<NodeFull>('GET', `/api/projects/${projectId}/nodes/${nodeId}`).then((n) => {
      if (!alive.current) return;
      setNode(n); seed(n.content, n.version); setStatus('saved');
      try {
        const raw = localStorage.getItem(draftKey(projectId, nodeId));
        if (raw) {
          const d = JSON.parse(raw) as { content: string; baseVersion: number };
          if (d.content !== n.content && d.baseVersion === n.version) { seed(d.content, n.version); savedRef.current = n.content; setStatus('dirty'); setNotice('Recovered unsaved changes from this browser.'); schedule('autosave'); }
          else localStorage.removeItem(draftKey(projectId, nodeId));
        }
      } catch { /* ignore */ }
    }, (e: ApiError) => { if (alive.current) { setError(e.message); setStatus('error'); } });
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, nodeId]);

  const save = useCallback(async (kind: 'autosave' | 'save' = 'autosave') => {
    if (!nodeId) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (inflight.current) { again.current = kind === 'save' ? 'save' : (again.current ?? 'autosave'); return; }
    const sent = contentRef.current;
    if (sent === savedRef.current && kind === 'autosave') { setStatus((s) => (s === 'dirty' ? 'saved' : s)); return; }
    inflight.current = true; setStatus('saving');
    try {
      const r = await api<{ node: NodeFull; changed: boolean; merged: boolean }>('PUT', `/api/projects/${projectId}/nodes/${nodeId}/content`, { content: sent, baseVersion: versionRef.current, kind });
      if (!alive.current) return;
      versionRef.current = r.node.version; savedRef.current = r.node.content; setNode((n) => (n ? { ...n, version: r.node.version, hash: r.node.hash, updatedAt: r.node.updatedAt } : n));
      setLastSaved(new Date());
      if (r.merged) { seed(r.node.content, r.node.version); setNotice('Your edits were merged with a newer version saved elsewhere.'); }
      if (contentRef.current !== (r.merged ? r.node.content : sent)) setStatus('dirty'); else { setStatus('saved'); try { localStorage.removeItem(draftKey(projectId, nodeId)); } catch { /* ignore */ } }
    } catch (e) {
      if (!alive.current) return;
      const err = e as ApiError;
      if (err.status === 409 && err.code === 'version_conflict') { setConflict({ currentContent: err.details.currentContent, currentVersion: err.details.currentVersion }); setStatus('conflict'); }
      else if (err.code === 'network') setStatus('offline');
      else { setError(err.message); setStatus('error'); }
    } finally {
      inflight.current = false;
      const next = again.current; again.current = null;
      if (next && alive.current && contentRef.current !== savedRef.current) void save(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, nodeId, seed]);

  function schedule(kind: 'autosave' | 'save') {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(kind), AUTOSAVE_MS);
  }

  const setContent = useCallback((text: string) => {
    if (text === contentRef.current) return;
    contentRef.current = text; setContentState(text);
    if (!nodeId) return;
    setStatus((s) => (s === 'conflict' ? s : 'dirty'));
    try { localStorage.setItem(draftKey(projectId, nodeId), JSON.stringify({ content: text, baseVersion: versionRef.current })); } catch { /* storage full or blocked */ }
    if (status !== 'conflict') schedule('autosave');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, nodeId, status]);

  const resolveConflict = useCallback(async (choice: 'server' | 'mine') => {
    if (!conflict) return;
    if (choice === 'server') { seed(conflict.currentContent, conflict.currentVersion); setConflict(null); setStatus('saved'); try { localStorage.removeItem(draftKey(projectId, nodeId!)); } catch { /* ignore */ } }
    else { versionRef.current = conflict.currentVersion; setConflict(null); setStatus('dirty'); await save('save'); }
  }, [conflict, projectId, nodeId, seed, save]);

  /** Replace the text from outside the editors (a restored revision). */
  const replaceFromServer = useCallback((n: NodeFull) => { setNode(n); seed(n.content, n.version); setStatus('saved'); }, [seed]);

  // warn before leaving with unsaved edits; flush on tab hide
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => { if (contentRef.current !== savedRef.current) { e.preventDefault(); e.returnValue = ''; } };
    const hide = () => { if (document.visibilityState === 'hidden' && contentRef.current !== savedRef.current && !inflight.current) void save('autosave'); };
    window.addEventListener('beforeunload', before); document.addEventListener('visibilitychange', hide);
    return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('visibilitychange', hide); };
  }, [save]);

  return { node, content, rev, status, error, conflict, notice, lastSaved, setContent, save, resolveConflict, replaceFromServer, dismissNotice: () => setNotice(''), version: versionRef };
}
