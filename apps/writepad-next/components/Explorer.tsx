'use client';
import { ChevronDown, ChevronRight, File as FileIcon, FilePlus, Folder, FolderOpen, FolderPlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, baseName } from '@/lib/client/api';
import type { NodeMeta, Project } from '@/lib/client/types';
import { childrenOf, effectiveRole } from '@/lib/client/use-tree';
import { DeleteDialog, NewNodeDialog, PropsDialog, RenameDialog } from './node-dialogs';
import { NodeMenu } from './NodeMenu';
import { cx } from './ui';

type Dlg = { t: 'new'; kind: 'folder' | 'doc'; dir: string } | { t: 'rename' | 'props' | 'delete'; node: NodeMeta } | null;

export function Explorer({ project, nodes, selectedId, onOpen, reload, onDeleted }: { project: Project; nodes: NodeMeta[]; selectedId: string | null; onOpen: (n: NodeMeta) => void; reload: () => void; onDeleted: (n: NodeMeta) => void }) {
  const key = `wp:open:${project.id}`;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [dlg, setDlg] = useState<Dlg>(null);
  useEffect(() => { try { setOpen(new Set(JSON.parse(sessionStorage.getItem(key) ?? '[]'))); } catch { /* ignore */ } }, [key]);
  const toggle = (p: string, force?: boolean) => setOpen((s) => { const n = new Set(s); (force ?? !n.has(p)) ? n.add(p) : n.delete(p); try { sessionStorage.setItem(key, JSON.stringify([...n])); } catch { /* ignore */ } return n; });

  const selected = nodes.find((n) => n.id === selectedId);
  useEffect(() => { // reveal the open document
    if (!selected) return;
    const parts = selected.path.split('/').slice(0, -1);
    setOpen((s) => { const n = new Set(s); parts.forEach((_, i) => n.add(parts.slice(0, i + 1).join('/'))); return n; });
  }, [selected?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDir = useMemo(() => { const m = new Map<string, NodeMeta[]>(); const get = (d: string) => { if (!m.has(d)) m.set(d, childrenOf(nodes, d)); return m.get(d)!; }; return get; }, [nodes]);
  const roleLabel = (id: string | null) => project.settings.contextRoles.find((r) => r.id === id)?.label;

  const row = (n: NodeMeta, depth: number): React.ReactNode => {
    const isOpen = open.has(n.path); const sel = n.id === selectedId; const role = n.contextRole;
    return (
      <li key={n.id}>
        <div className={cx('group flex items-center gap-1 rounded px-1.5 py-[3px] text-[13px]', sel ? 'bg-accent/20 text-ink' : 'text-[#c9d1d9] hover:bg-panel2')} style={{ paddingLeft: 6 + depth * 14 }}>
          {n.kind === 'folder' ? (
            <button className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={() => toggle(n.path)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown size={13} className="shrink-0 text-mute" /> : <ChevronRight size={13} className="shrink-0 text-mute" />}
              {isOpen ? <FolderOpen size={14} className="shrink-0 text-[#54aeff]" /> : <Folder size={14} className="shrink-0 text-[#54aeff]" />}
              <span className="truncate">{baseName(n.path)}</span>
              {role && <span className="ml-1 shrink-0 rounded bg-ok/20 px-1 text-[10px] text-ok2" title="AI context role">{roleLabel(role) ?? role}</span>}
            </button>
          ) : (
            <button className="flex min-w-0 flex-1 items-center gap-1 pl-[14px] text-left" onClick={() => onOpen(n)}>
              <FileIcon size={14} className="shrink-0 text-mute" /><span className="truncate">{baseName(n.path)}</span>
              {effectiveRole(nodes, n.path) && <span className="ml-1 h-1.5 w-1.5 shrink-0 rounded-full bg-ok2" title="Offered to the AI as context" />}
            </button>
          )}
          <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100"><NodeMenu small node={n} onAction={(a) => {
            if (a === 'duplicate') api('POST', `/api/projects/${project.id}/nodes/${n.id}/duplicate`).then(reload);
            else if (a === 'new-doc') { toggle(n.path, true); setDlg({ t: 'new', kind: 'doc', dir: n.path }); }
            else if (a === 'new-folder') { toggle(n.path, true); setDlg({ t: 'new', kind: 'folder', dir: n.path }); }
            else setDlg({ t: a, node: n });
          }} /></span>
        </div>
        {n.kind === 'folder' && isOpen && <ul>{byDir(n.path).map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  const top = byDir('');
  return (
    <div className="flex h-full flex-col" data-testid="explorer">
      <div className="flex items-center justify-between px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-mute">
        <span>Explorer</span>
        <span className="flex gap-1"><button aria-label="New document" title="New document" className="hover:text-ink" onClick={() => setDlg({ t: 'new', kind: 'doc', dir: '' })}><FilePlus size={14} /></button><button aria-label="New folder" title="New folder" className="hover:text-ink" onClick={() => setDlg({ t: 'new', kind: 'folder', dir: '' })}><FolderPlus size={14} /></button></span>
      </div>
      <div className="flex-1 overflow-auto px-1 pb-4">
        {top.length === 0 ? <p className="px-3 py-4 text-xs text-mute">Empty project. Use the icons above to add a document or folder.</p> : <ul>{top.map((n) => row(n, 0))}</ul>}
      </div>
      {dlg?.t === 'new' && <NewNodeDialog project={project} dir={dlg.dir} kind={dlg.kind} onClose={() => setDlg(null)} onDone={(n) => { reload(); if (n.kind === 'doc') onOpen(n); }} />}
      {dlg?.t === 'rename' && <RenameDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'props' && <PropsDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'delete' && <DeleteDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={() => { onDeleted(dlg.node); reload(); }} />}
    </div>
  );
}
