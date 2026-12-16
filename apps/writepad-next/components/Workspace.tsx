'use client';
import { AlertTriangle, ArrowLeft, Eye, FileText, History, Info, ListTree, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Sparkles, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, baseName, timeAgo } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { countWords, outline, readingMinutes } from '@/lib/client/text-stats';
import { useDocument, type SaveStatus } from '@/lib/client/use-document';
import { useTree } from '@/lib/client/use-tree';
import { AiPanel } from './AiPanel';
import { Explorer } from './Explorer';
import { HistoryPanel } from './HistoryPanel';
import { MarkdownEditor, type MarkdownHandle } from './MarkdownEditor';
import { PreviewEditor, type PreviewHandle } from './PreviewEditor';
import { Badge, Button, Dialog, Input, cx } from './ui';
import { useAiEditing } from '@/lib/client/use-ai-editing';

type Mode = 'preview' | 'markdown';
type Panel = 'outline' | 'info' | 'history' | 'ai';
const LARGE_DOC_CHARS = 300_000;

const STATUS: Record<SaveStatus, { text: string; tone: string }> = {
  loading: { text: 'Loading...', tone: 'text-mute' }, saved: { text: 'Saved', tone: 'text-ok2' }, dirty: { text: 'Unsaved changes', tone: 'text-warn' },
  saving: { text: 'Saving...', tone: 'text-mute' }, conflict: { text: 'Conflict: choose a version', tone: 'text-bad' }, error: { text: 'Could not save', tone: 'text-bad' }, offline: { text: 'Offline, will retry', tone: 'text-warn' },
};

export function Workspace({ projectId, initialDoc }: { projectId: string; initialDoc: string | null }) {
  const { project, nodes, error, loading, reload } = useTree(projectId);
  const [docId, setDocId] = useState<string | null>(initialDoc);
  const doc = useDocument(projectId, docId);
  const [mode, setModeState] = useState<Mode>('preview');
  const [panel, setPanel] = useState<Panel | null>('outline');
  const [focus, setFocus] = useState(false);
  const [quick, setQuick] = useState(false);
  const [modeNote, setModeNote] = useState('');
  const previewRef = useRef<PreviewHandle>(null); const mdRef = useRef<MarkdownHandle>(null);
  const ai = useAiEditing({ projectId, nodeId: docId, mode, previewRef, mdRef, content: doc.content, onChange: doc.setContent });

  useEffect(() => { if (error?.status === 401) window.location.href = '/login'; }, [error]);
  useEffect(() => { try { const m = localStorage.getItem('wp:mode'); if (m === 'markdown' || m === 'preview') setModeState(m); } catch { /* ignore */ } }, []);
  // open the first document when none is chosen
  useEffect(() => { if (!docId && nodes.length) { const first = nodes.find((n) => n.kind === 'doc'); if (first) openDoc(first); } }, [nodes]); // eslint-disable-line react-hooks/exhaustive-deps
  // large documents open in Markdown mode (Preview builds every block up front)
  useEffect(() => { if (doc.node && doc.content.length > LARGE_DOC_CHARS && mode === 'preview') { setModeState('markdown'); setModeNote('This document is large, so it opened in Markdown mode for speed. You can still switch to Preview.'); } }, [doc.node?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setMode = useCallback((m: Mode) => { previewRef.current?.flush(); setModeNote(''); setModeState(m); try { localStorage.setItem('wp:mode', m); } catch { /* ignore */ } }, []);
  const openDoc = useCallback((n: NodeMeta) => {
    if (n.kind !== 'doc' || n.id === docId) return;
    previewRef.current?.flush(); void doc.save('autosave');
    setDocId(n.id); window.history.replaceState(null, '', `/w/${projectId}?doc=${n.id}`);
  }, [docId, doc, projectId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); previewRef.current?.flush(); void doc.save('save'); }
      else if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); setQuick(true); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setFocus((f) => !f); }
      else if (e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); setMode(mode === 'preview' ? 'markdown' : 'preview'); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [doc, mode, setMode]);
  useEffect(() => { const on = () => void doc.save('autosave'); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, [doc]);

  const words = useMemo(() => countWords(doc.content), [doc.content]);
  const heads = useMemo(() => outline(doc.content), [doc.content]);
  const flushNow = useCallback(async () => { previewRef.current?.flush(); await doc.save('autosave'); }, [doc]);

  if (error && error.status !== 401) return <div className="p-10 text-center text-mute">{error.status === 404 ? 'Project not found.' : error.message} <Link className="text-accent" href="/">Back</Link></div>;
  if (loading || !project) return <div className="p-10 text-sm text-mute">Loading...</div>;

  const st = STATUS[doc.status];
  const roleLabel = project.settings.contextRoles.find((r) => r.id === doc.node?.contextRole)?.label;
  const typeLabel = project.settings.nodeTypes.find((t) => t.id === doc.node?.type)?.label;
  const tab = (p: Panel, icon: React.ReactNode, label: string) => (
    <button key={p} onClick={() => setPanel(panel === p ? null : p)} aria-pressed={panel === p} title={label} className={cx('flex items-center gap-1 rounded-md px-2 py-1 text-xs', panel === p ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink')}>{icon}{label}</button>
  );

  return (
    <div className="flex h-screen flex-col bg-bg" data-testid="workspace">
      {!focus && (
        <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 text-sm">
          <Link href={`/p/${projectId}`} className="flex items-center gap-1.5 text-mute hover:text-ink" aria-label="Back to repository"><ArrowLeft size={15} /><span className="font-semibold text-ink">{project.name}</span></Link>
          {doc.node && <span className="truncate text-mute">/ {doc.node.path.split('/').join(' / ')}</span>}
          <div className="ml-auto flex items-center gap-2">
            <div role="group" aria-label="Editor mode" className="flex rounded-md border border-line p-0.5">
              <button aria-pressed={mode === 'preview'} onClick={() => setMode('preview')} className={cx('flex items-center gap-1 rounded px-2 py-0.5 text-xs', mode === 'preview' ? 'bg-accent/25 text-ink' : 'text-mute hover:text-ink')}><Eye size={13} /> Preview</button>
              <button aria-pressed={mode === 'markdown'} onClick={() => setMode('markdown')} className={cx('flex items-center gap-1 rounded px-2 py-0.5 text-xs', mode === 'markdown' ? 'bg-accent/25 text-ink' : 'text-mute hover:text-ink')}><FileText size={13} /> Markdown</button>
            </div>
            <span className={cx('min-w-[8.5rem] text-right text-xs', st.tone)} role="status" aria-live="polite" data-testid="save-status">{doc.status === 'offline' && <WifiOff size={12} className="mr-1 inline" />}{st.text}</span>
            <Button size="sm" variant="ghost" onClick={() => setFocus(true)} title="Focus mode (Ctrl+Shift+F)" aria-label="Focus mode"><Maximize2 size={14} /></Button>
            <Button size="sm" variant="ghost" onClick={() => setPanel(panel ? null : 'outline')} aria-label="Toggle side panel">{panel ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}</Button>
          </div>
        </header>
      )}

      <div className="flex min-h-0 flex-1">
        {!focus && <aside className="w-64 shrink-0 border-r border-line bg-bg2"><Explorer project={project} nodes={nodes} selectedId={docId} onOpen={openDoc} reload={reload} onDeleted={(n) => { if (n.id === docId || (n.kind === 'folder' && doc.node?.path.startsWith(n.path + '/'))) { setDocId(null); window.history.replaceState(null, '', `/w/${projectId}`); } }} /></aside>}

        <main className="relative flex min-w-0 flex-1 flex-col">
          {focus && <button onClick={() => setFocus(false)} className="absolute right-3 top-3 z-10 rounded-md border border-line bg-panel/80 p-1.5 text-mute hover:text-ink" aria-label="Exit focus mode" title="Exit focus mode (Ctrl+Shift+F)"><Minimize2 size={14} /></button>}
          {doc.conflict && (
            <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-bad/40 bg-bad/10 px-4 py-2 text-sm">
              <AlertTriangle size={15} className="text-bad" /><span>This document was changed somewhere else (another tab, an agent, or the AI) in a way that overlaps your edits. Nothing was overwritten.</span>
              <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => doc.resolveConflict('server')}>Use the saved version</Button><Button size="sm" variant="danger" onClick={() => doc.resolveConflict('mine')}>Keep mine (overwrite)</Button></span>
            </div>
          )}
          {(doc.notice || modeNote) && <div className="flex items-center gap-3 border-b border-line bg-accent/10 px-4 py-1.5 text-xs"><span>{doc.notice || modeNote}</span><button className="ml-auto text-mute hover:text-ink" onClick={() => { doc.dismissNotice(); setModeNote(''); }}>Dismiss</button></div>}

          <div className="min-h-0 flex-1">
            {!docId && <EmptyState hasDocs={nodes.some((n) => n.kind === 'doc')} />}
            {docId && doc.status === 'loading' && <div className="p-10 text-sm text-mute">Loading document...</div>}
            {docId && doc.status === 'error' && !doc.node && <div className="p-10 text-sm text-bad">{doc.error}</div>}
            {docId && doc.node && mode === 'preview' && <PreviewEditor ref={previewRef} value={doc.content} rev={doc.rev} onChange={doc.setContent} extra={ai.previewExtensions} onUnsupported={(reason) => { setModeState('markdown'); setModeNote(reason); }} />}
            {docId && doc.node && mode === 'markdown' && <MarkdownEditor ref={mdRef} value={doc.content} onChange={doc.setContent} extraExtensions={ai.cmExtensions} />}
          </div>

          <footer className="flex h-6 shrink-0 items-center gap-4 border-t border-line bg-[#1f6feb]/15 px-3 text-[11px] text-mute" data-testid="status-bar">
            <span>{mode === 'preview' ? 'Preview' : 'Markdown'}</span>
            <span data-testid="word-count">{words.toLocaleString()} words</span><span>{doc.content.length.toLocaleString()} characters</span><span>~{readingMinutes(words)} min read</span>
            <span className="ml-auto">{doc.node ? `v${doc.node.version}` : ''}{doc.lastSaved ? ` - saved ${doc.lastSaved.toLocaleTimeString()}` : ''}</span>
          </footer>
        </main>

        {!focus && panel && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-line bg-bg2">
            <div className="flex gap-1 border-b border-line px-2 py-1.5">{tab('outline', <ListTree size={13} />, 'Outline')}{tab('ai', <Sparkles size={13} />, 'AI')}{tab('history', <History size={13} />, 'History')}{tab('info', <Info size={13} />, 'Info')}</div>
            <div className="min-h-0 flex-1 overflow-auto">
              {panel === 'outline' && (
                <div className="p-3 text-sm" data-testid="outline">
                  {heads.length === 0 ? <p className="text-xs text-mute">No headings yet. Type <code className="text-ink">/</code> in Preview and choose Heading, or start a line with #.</p> : (
                    <ul>{heads.map((h) => <li key={h.index}><button className="block w-full truncate rounded px-2 py-1 text-left text-[13px] hover:bg-panel2" style={{ paddingLeft: 8 + (h.level - 1) * 12 }} onClick={() => (mode === 'preview' ? previewRef.current?.jumpToHeading(h.index) : mdRef.current?.jumpToLine(h.line))}>{h.text}</button></li>)}</ul>
                  )}
                </div>
              )}
              {panel === 'ai' && <AiPanel ai={ai} mode={mode} />}
              {panel === 'history' && docId && doc.node && <HistoryPanel projectId={projectId} nodeId={docId} version={doc.node.version} flush={flushNow} onRestored={(n) => doc.replaceFromServer(n)} />}
              {panel === 'history' && !docId && <p className="p-3 text-xs text-mute">Open a document to see its history.</p>}
              {panel === 'info' && doc.node && (
                <dl className="space-y-2 p-3 text-xs" data-testid="info">
                  <Row k="Path" v={doc.node.path} /><Row k="Type" v={typeLabel ?? 'None'} /><Row k="AI role" v={roleLabel ?? 'None'} />
                  <Row k="Words" v={words.toLocaleString()} /><Row k="Version" v={String(doc.node.version)} /><Row k="Hash" v={doc.node.hash.slice(0, 12)} />
                  <Row k="Updated" v={timeAgo(doc.node.updatedAt)} /><Row k="Created" v={new Date(doc.node.createdAt).toLocaleString()} />
                </dl>
              )}
            </div>
          </aside>
        )}
      </div>
      {quick && <QuickOpen nodes={nodes.filter((n) => n.kind === 'doc')} onClose={() => setQuick(false)} onPick={(n) => { setQuick(false); openDoc(n); }} />}
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-mute">{k}</dt><dd className="truncate text-right text-ink" title={v}>{v}</dd></div>;

function EmptyState({ hasDocs }: { hasDocs: boolean }) {
  return <div className="grid h-full place-items-center p-8 text-center"><div><FileText className="mx-auto mb-3 text-mute" size={30} /><h2 className="font-semibold">{hasDocs ? 'Open a document' : 'No documents yet'}</h2><p className="mt-1 max-w-xs text-sm text-mute">{hasDocs ? 'Choose one in the explorer, or press Ctrl+P to find it by name.' : 'Create a document with the new-file icon in the explorer.'}</p></div></div>;
}

function QuickOpen({ nodes, onPick, onClose }: { nodes: NodeMeta[]; onPick: (n: NodeMeta) => void; onClose: () => void }) {
  const [q, setQ] = useState(''); const [i, setI] = useState(0);
  const list = nodes.filter((n) => n.path.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  return (
    <Dialog title="Go to document" onClose={onClose}>
      <Input aria-label="Document name" autoFocus placeholder="Type a name..." value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); } else if (e.key === 'Enter' && list[i]) onPick(list[i]); }} />
      <ul className="mt-2 max-h-72 overflow-auto">{list.map((n, k) => <li key={n.id}><button className={cx('w-full truncate rounded px-2 py-1.5 text-left text-sm', k === i ? 'bg-accent/20' : 'hover:bg-panel2')} onClick={() => onPick(n)}>{n.path}</button></li>)}{list.length === 0 && <li className="p-2 text-xs text-mute">No document matches.</li>}</ul>
    </Dialog>
  );
}
export { baseName, Badge };
