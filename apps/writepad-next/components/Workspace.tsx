'use client';
import { FormatBar } from './FormatBar';
import { FindReplacePanel } from './FindReplacePanel';
import { downloadProjectZip } from '@/lib/client/exchange';
import { AlertTriangle, ArrowLeft, ChevronRight, Code2, Copy, Download, Eye, Monitor, Moon, Sun, Target, Files, FileText, GitBranch, History, Info, LayoutGrid, ListTree, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Replace, Search, Settings, Sparkles, WifiOff, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, baseName, timeAgo } from '@/lib/client/api';
import { loginUrl, withBase } from '@/lib/client/base';
import type { NodeFull, NodeMeta } from '@/lib/client/types';
import { countWords, outline, readingMinutes } from '@/lib/client/text-stats';
import { useDocument, type SaveStatus } from '@/lib/client/use-document';
import { useTree } from '@/lib/client/use-tree';
import { AiPanel } from './AiPanel';
import { Explorer } from './Explorer';
import { HistoryPanel } from './HistoryPanel';
import { VariationsPanel } from './VariationsPanel';
import { MarkdownEditor, type MarkdownHandle } from './MarkdownEditor';
import { PreviewEditor, type PreviewHandle } from './PreviewEditor';
import { Resizer, usePanelWidth } from './Resizer';
import { ThemeToggle } from './ThemeToggle';
import { QuickOpen, type Command } from './QuickOpen';
import { useTheme } from '@/lib/client/theme';
import { addWritten, dayKey, readGoal, readWritten, writeGoal } from '@/lib/client/writing-goal';
import { Badge, Button, Dialog, Input, Kbd, cx } from './ui';
import { useAiEditing } from '@/lib/client/use-ai-editing';

type Mode = 'preview' | 'markdown';
type Panel = 'outline' | 'info' | 'history' | 'ai' | 'variations' | 'find';
const LARGE_DOC_CHARS = 300_000;
const LEFT = { min: 180, max: 480, init: 264 }; const RIGHT = { min: 260, max: 600, init: 340 };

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
  // Below 1024px the explorer and the side panel are drawers laid over the editor, closed until asked for.
  const [explorerOpen, setExplorerOpen] = useState(true);
  useEffect(() => { if (window.matchMedia('(max-width: 1023px)').matches) { setPanel(null); if (initialDoc) setExplorerOpen(false); } }, [initialDoc]);
  // Open documents, as tabs. Kept for this browser tab only; a tab whose document was deleted disappears by itself.
  const tabKey = `wp:tabs:${projectId}`;
  const [openIds, setOpenIds] = useState<string[]>(initialDoc ? [initialDoc] : []);
  useEffect(() => { try { const t: string[] = JSON.parse(sessionStorage.getItem(tabKey) ?? '[]'); if (Array.isArray(t) && t.length) setOpenIds((cur) => [...new Set([...t.filter((x) => typeof x === 'string'), ...cur])].slice(0, 12)); } catch { /* ignore */ } }, [tabKey]);
  useEffect(() => { try { sessionStorage.setItem(tabKey, JSON.stringify(openIds)); } catch { /* ignore */ } }, [openIds, tabKey]);
  useEffect(() => { if (docId) setOpenIds((ids) => (ids.includes(docId) ? ids : [...ids, docId].slice(-12))); }, [docId]);
  useEffect(() => { if (nodes.length) setOpenIds((ids) => { const live = ids.filter((id) => nodes.some((n) => n.id === id)); return live.length === ids.length ? ids : live; }); }, [nodes]);
  const [leftW, setLeftW] = usePanelWidth('wp:w:left', LEFT.init, LEFT.min, LEFT.max);
  const [rightW, setRightW] = usePanelWidth('wp:w:right', RIGHT.init, RIGHT.min, RIGHT.max);
  const [quick, setQuick] = useState<false | 'docs' | 'commands'>(false);
  const { setPref: setThemePref } = useTheme();
  // most recently opened documents, newest first (this device)
  const recentKey = `wp:recent:${projectId}`;
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { try { const r = JSON.parse(localStorage.getItem(recentKey) ?? '[]'); if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === 'string').slice(0, 10)); } catch { /* ignore */ } }, [recentKey]);
  useEffect(() => { if (!docId) return; setRecent((r) => { const n = [docId, ...r.filter((x) => x !== docId)].slice(0, 10); try { localStorage.setItem(recentKey, JSON.stringify(n)); } catch { /* ignore */ } return n; }); }, [docId, recentKey]);
  // daily writing goal
  const [goal, setGoal] = useState(500); const [written, setWritten] = useState(0); const [goalOpen, setGoalOpen] = useState(false);
  useEffect(() => { setGoal(readGoal(localStorage)); setWritten(readWritten(localStorage)); }, []);
  const [modeNote, setModeNote] = useState('');
  const previewRef = useRef<PreviewHandle>(null); const mdRef = useRef<MarkdownHandle>(null);
  const ai = useAiEditing({ projectId, nodeId: docId, mode, previewRef, mdRef, content: doc.content, onChange: doc.setContent });

  useEffect(() => { if (error?.status === 401) window.location.href = loginUrl(); }, [error]);
  useEffect(() => { try { const m = localStorage.getItem('wp:mode'); if (m === 'markdown' || m === 'preview') setModeState(m); } catch { /* ignore */ } }, []);
  // open the first document when none is chosen
  useEffect(() => { if (!docId && nodes.length) { const first = nodes.find((n) => n.kind === 'doc'); if (first) openDoc(first); } }, [nodes]); // eslint-disable-line react-hooks/exhaustive-deps
  // large documents open in Markdown mode (Preview builds every block up front)
  useEffect(() => { if (doc.node && doc.content.length > LARGE_DOC_CHARS && mode === 'preview') { setModeState('markdown'); setModeNote('This document is large, so it opened in Markdown mode for speed. You can still switch to Preview.'); } }, [doc.node?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Switching Preview <-> Markdown keeps your place: the scroll position (as a fraction of the page) is carried to the other view.
  const setMode = useCallback((m: Mode) => {
    previewRef.current?.flush();
    const box = document.querySelector<HTMLElement>('[data-testid=preview-editor], [data-testid=markdown-editor]');
    const sc = (box?.querySelector<HTMLElement>('.cm-scroller') && box.querySelector<HTMLElement>('.cm-scroller')!.scrollHeight > box.querySelector<HTMLElement>('.cm-scroller')!.clientHeight + 4 ? box.querySelector<HTMLElement>('.cm-scroller') : box) ?? null;
    const ratio = sc && sc.scrollHeight > sc.clientHeight ? sc.scrollTop / (sc.scrollHeight - sc.clientHeight) : 0;
    setModeNote(''); setModeState(m); try { localStorage.setItem('wp:mode', m); } catch { /* ignore */ }
    if (ratio > 0.01) {
      let tries = 0;
      const restore = () => {
        const nb = document.querySelector<HTMLElement>('[data-testid=preview-editor], [data-testid=markdown-editor]');
        const cm = nb?.querySelector<HTMLElement>('.cm-scroller'); const t = cm && cm.scrollHeight > cm.clientHeight + 4 ? cm : nb;
        if (t && t.scrollHeight > t.clientHeight + 4 && nb?.dataset.testid === (m === 'preview' ? 'preview-editor' : 'markdown-editor')) t.scrollTop = ratio * (t.scrollHeight - t.clientHeight);
        else if (tries++ < 12) setTimeout(restore, 60);
      };
      setTimeout(restore, 40);
    }
  }, []);
  const openDoc = useCallback((n: NodeMeta) => {
    if (n.kind !== 'doc' || n.id === docId) return;
    previewRef.current?.flush(); void doc.save('autosave');
    setDocId(n.id); window.history.replaceState(null, '', withBase(`/w/${projectId}?doc=${n.id}`));
  }, [docId, doc, projectId]);

  const closeTab = useCallback((id: string) => {
    const idx = openIds.indexOf(id); const rest = openIds.filter((x) => x !== id); setOpenIds(rest);
    if (id !== docId) return;
    const next = nodes.find((n) => n.id === (rest[idx] ?? rest[idx - 1]));
    if (next) openDoc(next);
    else { previewRef.current?.flush(); void doc.save('autosave'); setDocId(null); window.history.replaceState(null, '', withBase(`/w/${projectId}`)); }
  }, [openIds, docId, nodes, openDoc, doc, projectId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); previewRef.current?.flush(); void doc.save('save'); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); setQuick('commands'); }
      else if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); setQuick('docs'); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setFocus((f) => !f); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); setFocus(false); setPanel('find'); }
      else if (e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); setMode(mode === 'preview' ? 'markdown' : 'preview'); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [doc, mode, setMode]);
  useEffect(() => { const on = () => void doc.save('autosave'); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, [doc]);

  const words = useMemo(() => countWords(doc.content), [doc.content]);
  const heads = useMemo(() => outline(doc.content), [doc.content]);
  // words typed today: counted only while typing (the baseline resets when a document opens, merges or is restored)
  const base = useRef<{ key: string; words: number } | null>(null);
  useEffect(() => {
    if (!doc.node || doc.status === 'loading') { base.current = null; return; }
    const key = `${doc.node.id}:${doc.rev}`;
    if (!base.current || base.current.key !== key) { base.current = { key, words }; return; }
    const delta = words - base.current.words; base.current.words = words;
    if (delta > 0 && delta <= 300) setWritten(addWritten(localStorage, delta, dayKey()));
  }, [words, doc.node, doc.rev, doc.status]);
  const flushNow = useCallback(async () => { previewRef.current?.flush(); await doc.save('autosave'); }, [doc]);

  if (error && error.status !== 401) return <div className="p-10 text-center text-mute">{error.status === 404 ? 'Project not found.' : error.message} <Link className="text-accent" href="/">Back</Link></div>;
  if (loading || !project) return <div className="flex h-screen" aria-label="Loading workspace"><div className="w-10 border-r border-line bg-chrome" /><div className="w-64 space-y-2 border-r border-line bg-bg2 p-3">{[70, 55, 80, 60, 45].map((w, i) => <div key={i} className="wp-skel h-4" style={{ width: `${w}%` }} />)}</div><div className="flex-1 bg-bg" /></div>;

  const st = STATUS[doc.status];
  const roleLabel = project.settings.contextRoles.find((r) => r.id === doc.node?.contextRole)?.label;
  const typeLabel = project.settings.nodeTypes.find((t) => t.id === doc.node?.type)?.label;
  const isSmall = () => window.matchMedia('(max-width: 1023px)').matches;
  const openPanel = (p: Panel) => setPanel(panel === p ? null : p);
  // After "Replace all": the open document may have changed on the server, so load it again instead of overwriting it with the old text.
  const onReplaced = (changedIds: string[]) => { if (docId && changedIds.includes(docId)) void api<NodeFull>('GET', `/api/projects/${projectId}/nodes/${docId}`).then((n) => doc.replaceFromServer(n)).catch(() => {}); };
  const tab = (p: Panel, icon: React.ReactNode, label: string) => (
    <button key={p} onClick={() => openPanel(p)} aria-pressed={panel === p} aria-label={label} title={label}
      className={cx('flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors', panel === p ? 'bg-panel text-ink shadow-sm ring-1 ring-line' : 'text-mute hover:bg-hover hover:text-ink')}>{icon}{panel === p && <span>{label}</span>}</button>
  );
  const act = (on: boolean, label: string, icon: React.ReactNode, onClick: () => void, key?: string) => (
    <button onClick={onClick} aria-label={label} data-tip={label} data-tip-side="right" aria-pressed={key ? on : undefined} data-testid={key}
      className={cx('relative grid h-10 w-10 place-items-center transition-colors', on ? 'text-ink' : 'text-mute hover:text-ink')}>
      {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-accent" />}{icon}
    </button>
  );
  const crumbs = doc.node ? doc.node.path.split('/') : [];
  const getMarkdown = () => { previewRef.current?.flush(); return doc.content; };
  const commands: Command[] = [
    { id: 'mode', title: mode === 'preview' ? 'Switch to Markdown mode' : 'Switch to Preview mode', keys: 'Alt M', icon: mode === 'preview' ? <Code2 size={15} /> : <Eye size={15} />, run: () => setMode(mode === 'preview' ? 'markdown' : 'preview') },
    { id: 'focus', title: 'Toggle focus mode', keys: 'Ctrl Shift F', icon: <Maximize2 size={15} />, run: () => setFocus((f) => !f) },
    { id: 'explorer', title: 'Toggle file explorer', icon: <Files size={15} />, run: () => setExplorerOpen((o) => !o) },
    { id: 'panel', title: 'Toggle side panel', icon: <PanelRightOpen size={15} />, run: () => setPanel(panel ? null : 'outline') },
    { id: 'outline', title: 'Show outline', icon: <ListTree size={15} />, run: () => setPanel('outline') },
    { id: 'ai', title: 'Open AI assistant', icon: <Sparkles size={15} />, run: () => setPanel('ai') },
    { id: 'history', title: 'Show document history', icon: <History size={15} />, run: () => setPanel('history'), when: !!docId },
    { id: 'variations', title: 'Show variations', icon: <GitBranch size={15} />, run: () => setPanel('variations'), when: !!docId },
    { id: 'autocomplete', title: ai.autocomplete ? 'Turn AI autocomplete off' : 'Turn AI autocomplete on', icon: <Sparkles size={15} />, run: () => ai.setAutocomplete(!ai.autocomplete) },
    { id: 'copy', title: 'Copy document as Markdown', icon: <Copy size={15} />, when: !!docId, run: () => { void navigator.clipboard?.writeText(getMarkdown()).catch(() => {}); } },
    { id: 'download', title: 'Download document as .md', icon: <Download size={15} />, when: !!docId && !!doc.node, run: () => {
      const url = URL.createObjectURL(new Blob([getMarkdown()], { type: 'text/markdown;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = baseName(doc.node!.path); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } },
    { id: 'find', title: 'Find and replace in project', hint: 'Ctrl+Shift+H', icon: <Replace size={15} />, run: () => setPanel('find') },
    { id: 'export', title: 'Export project as ZIP (plain Markdown files)', icon: <Download size={15} />, run: () => { void downloadProjectZip(projectId).catch(() => {}); } },
    { id: 'goal', title: 'Set daily writing goal', hint: `${goal.toLocaleString()} words`, icon: <Target size={15} />, run: () => setGoalOpen(true) },
    { id: 'light', title: 'Theme: Light', icon: <Sun size={15} />, run: () => setThemePref('light') },
    { id: 'dark', title: 'Theme: Dark', icon: <Moon size={15} />, run: () => setThemePref('dark') },
    { id: 'system', title: 'Theme: Match my device', icon: <Monitor size={15} />, run: () => setThemePref('system') },
    { id: 'repo', title: 'Back to the project page', icon: <ArrowLeft size={15} />, run: () => { window.location.href = withBase(`/p/${projectId}`); } },
  ];
  const goalPct = Math.min(100, Math.round((written / Math.max(1, goal)) * 100));

  return (
    <div className="flex h-screen flex-col bg-bg" data-testid="workspace">
      {!focus && (
        <header className="relative flex h-10 shrink-0 items-center gap-2 border-b border-line bg-chrome px-2 text-sm">
          <Link href={`/p/${projectId}`} className="flex min-w-0 shrink items-center gap-1.5 rounded-md px-2 py-1 text-mute hover:bg-hover hover:text-ink" aria-label="Back to repository"><ArrowLeft size={15} /><span className="max-w-[10rem] truncate font-semibold text-ink max-sm:max-w-[5rem]">{project.name}</span></Link>
          <button onClick={() => setQuick('docs')} aria-label="Search documents" className="mx-auto flex h-7 w-full max-w-md items-center gap-2 rounded-md border border-line bg-bg px-2.5 text-xs text-mute transition-colors hover:border-line2 hover:text-ink max-sm:hidden">
            <Search size={13} /><span className="truncate">{doc.node ? crumbs[crumbs.length - 1] : project.name}</span><span className="ml-auto flex gap-1"><Kbd>Ctrl</Kbd><Kbd>P</Kbd></span>
          </button>
          <div className="ml-auto flex items-center gap-1 max-sm:gap-0.5">
            <ThemeToggle />
            <Button size="sm" variant="ghost" className="max-sm:hidden" onClick={() => setFocus(true)} data-tip="Focus mode  Ctrl+Shift+F" aria-label="Focus mode"><Maximize2 size={14} /></Button>
            <Button size="sm" variant="ghost" onClick={() => setPanel(panel ? null : 'outline')} aria-label="Toggle side panel" data-tip="Side panel" data-tip-side="left">{panel ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}</Button>
          </div>
        </header>
      )}

      <div className="relative flex min-h-0 flex-1">
        {!focus && (
          <nav aria-label="Activity" className="z-40 flex w-10 shrink-0 flex-col items-center border-r border-line bg-chrome py-1">
            {act(explorerOpen, 'Toggle file explorer', <Files size={19} strokeWidth={1.7} />, () => setExplorerOpen((o) => !o), 'act-files')}
            {act(false, 'Go to document (Ctrl+P)', <Search size={19} strokeWidth={1.7} />, () => setQuick('docs'))}
            {act(panel === 'find', 'Find and replace (Ctrl+Shift+H)', <Replace size={19} strokeWidth={1.7} />, () => openPanel('find'), 'act-find')}
            {act(panel === 'ai', 'Open AI assistant', <Sparkles size={19} strokeWidth={1.7} />, () => openPanel('ai'), 'act-ai')}
            {act(panel === 'variations', 'Open variations', <GitBranch size={19} strokeWidth={1.7} />, () => openPanel('variations'), 'act-variations')}
            <span className="mt-auto" />
            <Link href="/" aria-label="All projects" data-tip="All projects" data-tip-side="right" className="grid h-10 w-10 place-items-center text-mute hover:text-ink"><LayoutGrid size={18} strokeWidth={1.7} /></Link>
            <Link href="/settings" aria-label="Account settings" data-tip="Account settings" data-tip-side="right" className="grid h-10 w-10 place-items-center text-mute hover:text-ink"><Settings size={18} strokeWidth={1.7} /></Link>
          </nav>
        )}

        {!focus && explorerOpen && (
          <>
            <aside style={{ ['--w' as string]: `${leftW}px` }} className="w-64 shrink-0 bg-bg2 max-lg:absolute max-lg:inset-y-0 max-lg:left-10 max-lg:z-30 max-lg:border-r max-lg:border-line max-lg:shadow-2xl lg:w-[var(--w)]">
              <Explorer project={project} nodes={nodes} selectedId={docId} onOpen={(n) => { openDoc(n); if (isSmall()) setExplorerOpen(false); }} reload={reload} onDeleted={(n) => { if (n.id === docId || (n.kind === 'folder' && doc.node?.path.startsWith(n.path + '/'))) { setDocId(null); window.history.replaceState(null, '', withBase(`/w/${projectId}`)); } }} />
            </aside>
            <Resizer side="left" width={leftW} set={setLeftW} min={LEFT.min} max={LEFT.max} initial={LEFT.init} label="Resize file explorer" />
          </>
        )}

        <main className="relative flex min-w-0 flex-1 flex-col overflow-x-clip">
          {focus && <button onClick={() => setFocus(false)} className="absolute right-3 top-3 z-10 rounded-md border border-line bg-panel/80 p-1.5 text-mute hover:text-ink" aria-label="Exit focus mode" title="Exit focus mode (Ctrl+Shift+F)"><Minimize2 size={14} /></button>}
          {!focus && (
            <div className="flex h-9 shrink-0 items-stretch border-b border-line bg-chrome">
              <div role="tablist" aria-label="Open documents" className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
                {openIds.map((id) => nodes.find((n) => n.id === id)).filter((n): n is NodeMeta => !!n).map((n) => {
                  const active = n.id === docId; const name = baseName(n.path);
                  return (
                    <div key={n.id} role="tab" aria-selected={active} data-testid={active ? 'doc-tab' : undefined} className="wp-tab shrink-0" onAuxClick={(e) => { if (e.button === 1) closeTab(n.id); }}>
                      <button type="button" className="flex min-w-0 items-center gap-2 py-2 text-left" onClick={() => openDoc(n)} title={n.path}>
                        <FileText size={13} className={cx('shrink-0', active ? 'text-accent' : 'text-faint')} /><span className={cx('truncate', active && 'font-medium')}>{name}</span>
                        {n.final && <span className="rounded bg-ok/15 px-1 text-[10px] font-medium text-ok2">Final</span>}
                      </button>
                      {active && (doc.status === 'dirty' || doc.status === 'saving') && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />}
                      <button type="button" aria-label={`Close ${name}`} className="wp-tab-x" onClick={() => closeTab(n.id)}><X size={12} /></button>
                    </div>
                  );
                })}
                {openIds.length === 0 && <div className="flex items-center px-3 text-xs text-mute">No document open</div>}
              </div>
              <div className="flex shrink-0 items-center gap-2.5 px-2.5">
                <span className={cx('flex min-w-[8.5rem] items-center justify-end gap-1.5 text-xs max-sm:min-w-0 max-sm:max-w-[4.5rem] max-sm:truncate', st.tone)} role="status" aria-live="polite" data-testid="save-status">{doc.status === 'offline' && <WifiOff size={12} />}{st.text}</span>
                <div role="group" aria-label="Editor mode" className="flex rounded-md border border-line bg-bg p-0.5">
                  <button aria-pressed={mode === 'preview'} onClick={() => setMode('preview')} data-tip="Preview  Alt+M" className={cx('flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors', mode === 'preview' ? 'bg-panel2 text-ink shadow-sm ring-1 ring-line' : 'text-mute hover:text-ink')}><Eye size={13} /><span className="max-sm:sr-only">Preview</span></button>
                  <button aria-pressed={mode === 'markdown'} onClick={() => setMode('markdown')} data-tip="Markdown  Alt+M" className={cx('flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium transition-colors', mode === 'markdown' ? 'bg-panel2 text-ink shadow-sm ring-1 ring-line' : 'text-mute hover:text-ink')}><Code2 size={13} /><span className="max-sm:sr-only">Markdown</span></button>
                </div>
              </div>
            </div>
          )}
          {!focus && doc.node && crumbs.length > 1 && (
            <nav aria-label="Document path" className="flex h-7 shrink-0 items-center gap-1 overflow-hidden border-b border-line/60 px-4 text-xs text-mute">
              {crumbs.map((c, i) => <span key={i} className="flex min-w-0 items-center gap-1">{i > 0 && <ChevronRight size={11} className="shrink-0 text-faint" />}<span className={cx('truncate', i === crumbs.length - 1 && 'text-ink')}>{c}</span></span>)}
            </nav>
          )}
          {doc.conflict && (
            <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-bad/40 bg-bad/10 px-4 py-2 text-sm">
              <AlertTriangle size={15} className="text-bad" /><span>This document was changed somewhere else (another tab, an agent, or the AI) in a way that overlaps your edits. Nothing was overwritten.</span>
              <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => doc.resolveConflict('server')}>Use the saved version</Button><Button size="sm" variant="danger" onClick={() => doc.resolveConflict('mine')}>Keep mine (overwrite)</Button></span>
            </div>
          )}
          {(doc.notice || modeNote) && <div className="flex items-center gap-3 border-b border-line bg-soft px-4 py-1.5 text-xs"><span>{doc.notice || modeNote}</span><button className="ml-auto text-mute hover:text-ink" onClick={() => { doc.dismissNotice(); setModeNote(''); }}>Dismiss</button></div>}

          {!focus && docId && doc.node && <FormatBar mode={mode} getPreview={() => previewRef.current?.editor() ?? null} getMarkdown={() => mdRef.current?.view() ?? null} />}
          <div key={`${docId}-${mode}`} className="wp-mode-swap min-h-0 flex-1">
            {!docId && <EmptyState hasDocs={nodes.some((n) => n.kind === 'doc')} />}
            {docId && doc.status === 'loading' && <div className="mx-auto max-w-[44rem] space-y-3 px-9 pt-14" aria-label="Loading document"><div className="wp-skel h-9 w-2/5" /><div className="wp-skel h-4 w-full" /><div className="wp-skel h-4 w-11/12" /><div className="wp-skel h-4 w-2/3" /></div>}
            {docId && doc.status === 'error' && !doc.node && <div className="p-10 text-sm text-bad">{doc.error}</div>}
            {docId && doc.node && mode === 'preview' && <PreviewEditor ref={previewRef} value={doc.content} rev={doc.rev} onChange={doc.setContent} extra={ai.previewExtensions} onUnsupported={(reason) => { setModeState('markdown'); setModeNote(reason); }} />}
            {docId && doc.node && mode === 'markdown' && <MarkdownEditor ref={mdRef} value={doc.content} onChange={doc.setContent} extraExtensions={ai.cmExtensions} />}
          </div>

          <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-line bg-chrome px-3 text-[11px] text-mute" data-testid="status-bar">
            <span className="flex items-center gap-1.5 font-medium text-ink/80">{mode === 'preview' ? <Eye size={11} /> : <Code2 size={11} />}{mode === 'preview' ? 'Preview' : 'Markdown'}</span>
            <span aria-hidden className="h-3 w-px bg-line" />
            <span data-testid="word-count">{words.toLocaleString()} words</span><span className="max-sm:hidden">{doc.content.length.toLocaleString()} characters</span><span className="max-sm:hidden">~{readingMinutes(words)} min read</span>
            <button onClick={() => setGoalOpen(true)} data-testid="goal-chip" data-tip={`Words written today. Goal ${goal.toLocaleString()}`} data-tip-side="top" className="flex items-center gap-1.5 rounded px-1.5 hover:bg-hover hover:text-ink max-sm:hidden"><span aria-hidden className="relative h-1.5 w-10 overflow-hidden rounded-full bg-line"><span className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-500', goalPct >= 100 ? 'bg-ok2' : 'bg-accent')} style={{ width: `${goalPct}%` }} /></span>{written.toLocaleString()} / {goal.toLocaleString()} today</button>
            <span className="ml-auto flex items-center gap-1.5"><span aria-hidden className={cx('h-1.5 w-1.5 rounded-full', doc.status === 'saved' ? 'bg-ok2' : doc.status === 'conflict' || doc.status === 'error' ? 'bg-bad' : 'bg-warn')} />{doc.node ? `v${doc.node.version}` : ''}{doc.lastSaved ? ` - saved ${doc.lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
          </footer>
        </main>

        {!focus && panel && (
          <>
            <Resizer side="right" width={rightW} set={setRightW} min={RIGHT.min} max={RIGHT.max} initial={RIGHT.init} label="Resize side panel" />
            <aside style={{ ['--w' as string]: `${rightW}px` }} className="flex w-80 shrink-0 flex-col bg-bg2 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[min(20rem,92vw)] max-lg:border-l max-lg:border-line max-lg:shadow-2xl lg:w-[var(--w)]" data-testid="side-panel">
              <div className="flex gap-0.5 border-b border-line px-2 py-1.5">{tab('outline', <ListTree size={14} />, 'Outline')}{tab('ai', <Sparkles size={14} />, 'AI')}{tab('history', <History size={14} />, 'History')}{tab('variations', <GitBranch size={14} />, 'Variations')}{tab('find', <Replace size={14} />, 'Find')}{tab('info', <Info size={14} />, 'Info')}</div>
              <div className="min-h-0 flex-1 overflow-auto">
                {panel === 'outline' && (
                  <div className="p-3 text-sm" data-testid="outline">
                    {heads.length === 0 ? <p className="text-xs leading-relaxed text-mute">No headings yet. Type <Kbd>/</Kbd> in Preview and choose a heading, or start a line with #.</p> : (
                      <ul>{heads.map((h) => <li key={h.index}><button className="block w-full truncate rounded px-2 py-1 text-left text-[13px] text-ink/90 hover:bg-hover" style={{ paddingLeft: 8 + (h.level - 1) * 12 }} onClick={() => (mode === 'preview' ? previewRef.current?.jumpToHeading(h.index) : mdRef.current?.jumpToLine(h.line))}>{h.text}</button></li>)}</ul>
                    )}
                  </div>
                )}
                {panel === 'find' && <FindReplacePanel projectId={projectId} nodes={nodes} flush={flushNow} reload={reload} onOpen={openDoc} onApplied={onReplaced} />}
                {panel === 'ai' && <AiPanel ai={ai} mode={mode} />}
                {panel === 'history' && docId && doc.node && <HistoryPanel projectId={projectId} nodeId={docId} version={doc.node.version} flush={flushNow} onRestored={(n) => doc.replaceFromServer(n)} />}
                {panel === 'variations' && doc.node && <VariationsPanel projectId={projectId} current={doc.node} nodes={nodes} flush={flushNow} reload={reload} onOpen={openDoc} />}
                {panel === 'variations' && !doc.node && <p className="p-3 text-xs text-mute">Open a document to see its variations.</p>}
                {panel === 'history' && !docId && <p className="p-3 text-xs text-mute">Open a document to see its history.</p>}
                {panel === 'info' && doc.node && (
                  <dl className="space-y-2.5 p-3 text-xs" data-testid="info">
                    <Row k="Path" v={doc.node.path} /><Row k="Type" v={typeLabel ?? 'None'} /><Row k="AI role" v={roleLabel ?? 'None'} />
                    <Row k="Words" v={words.toLocaleString()} /><Row k="Version" v={String(doc.node.version)} /><Row k="Hash" v={doc.node.hash.slice(0, 12)} />
                    <Row k="Updated" v={timeAgo(doc.node.updatedAt)} /><Row k="Created" v={new Date(doc.node.createdAt).toLocaleString()} />
                  </dl>
                )}
                {panel === 'info' && !doc.node && <p className="p-3 text-xs text-mute">Open a document to see its details.</p>}
              </div>
            </aside>
          </>
        )}
      </div>
      {quick && <QuickOpen nodes={nodes.filter((n) => n.kind === 'doc')} recent={recent} commands={commands} startWithCommands={quick === 'commands'} onClose={() => setQuick(false)} onPick={(n) => { setQuick(false); openDoc(n); }} />}
      {goalOpen && <GoalDialog goal={goal} written={written} onClose={() => setGoalOpen(false)} onSave={(g) => { setGoal(writeGoal(localStorage, g)); setGoalOpen(false); }} />}
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-mute">{k}</dt><dd className="truncate text-right text-ink" title={v}>{v}</dd></div>;

function EmptyState({ hasDocs }: { hasDocs: boolean }) {
  return <div className="grid h-full place-items-center p-8 text-center"><div className="wp-fade"><div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-soft text-accent"><FileText size={24} /></div><h2 className="text-base font-semibold tracking-tight">{hasDocs ? 'Open a document' : 'No documents yet'}</h2><p className="mx-auto mt-1.5 max-w-xs text-[13px] leading-relaxed text-mute">{hasDocs ? <>Choose one in the explorer, or press <Kbd>Ctrl</Kbd> <Kbd>P</Kbd> to find it by name.</> : 'Create a document with the new-file icon in the explorer.'}</p></div></div>;
}

function GoalDialog({ goal, written, onSave, onClose }: { goal: number; written: number; onSave: (g: number) => void; onClose: () => void }) {
  const [v, setV] = useState(String(goal));
  return (
    <Dialog title="Daily writing goal" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(Number(v)); }}>
        <p className="text-sm text-mute">You have written <span className="font-medium text-ink">{written.toLocaleString()}</span> words today. The count starts again at midnight and stays on this device.</p>
        <div><label className="mb-1 block text-xs font-medium text-mute" htmlFor="goal-words">Words per day</label><Input id="goal-words" type="number" min={1} max={100000} value={v} onChange={(e) => setV(e.target.value)} autoFocus /></div>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save goal</Button></div>
      </form>
    </Dialog>
  );
}
export { baseName, Badge };
