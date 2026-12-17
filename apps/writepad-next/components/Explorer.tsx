'use client';
import { ChevronDown, ChevronRight, ChevronsDownUp, FilePlus, FileText, Folder, FolderOpen, FolderPlus } from 'lucide-react';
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
  const toggle = (p: string, force?: boolean) => setOpen((s) => { const n = new Set(s); if (force ?? !n.has(p)) n.add(p); else n.delete(p); try { sessionStorage.setItem(key, JSON.stringify([...n])); } catch { /* ignore */ } return n; });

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
        <div className={cx('group flex items-center gap-1 rounded-md px-1.5 py-[3px] text-[13px] transition-colors', sel ? 'relative bg-hover text-ink before:absolute before:inset-y-1 before:left-0 before:w-[2.5px] before:rounded-full before:bg-accent' : 'text-ink/90 hover:bg-hover')} style={{ paddingLeft: 6 + depth * 14 }}>
          {n.kind === 'folder' ? (
            <button className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={() => toggle(n.path)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown size={13} className="shrink-0 text-faint" /> : <ChevronRight size={13} className="shrink-0 text-faint" />}
              {isOpen ? <FolderOpen size={14} className="shrink-0 text-folder" /> : <Folder size={14} className="shrink-0 fill-folder/25 text-folder" />}
              <span className="truncate">{baseName(n.path)}</span>
              {n.final && <span className="ml-1 shrink-0 rounded bg-ok/20 px-1 text-[10px] text-ok2" title="Final variation">Final</span>}
              {role && <span className="ml-1 shrink-0 rounded bg-ok/20 px-1 text-[10px] text-ok2" title="AI context role">{roleLabel(role) ?? role}</span>}
            </button>
          ) : (
            <button className="flex min-w-0 flex-1 items-center gap-1 pl-[14px] text-left" onClick={() => onOpen(n)}>
              <FileText size={14} className="shrink-0 text-mute" /><span className="truncate">{baseName(n.path)}</span>
              {n.final && <span className="ml-1 shrink-0 rounded bg-ok/20 px-1 text-[10px] text-ok2" title="Final variation">Final</span>}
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
        {n.kind === 'folder' && isOpen && <ul className="wp-tree-children" style={{ ['--guide' as string]: `${12 + depth * 14}px` }}>{byDir(n.path).map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  const top = byDir('');
  return (
    <div className="flex h-full flex-col" data-testid="explorer">
      <div className="flex h-9 items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-wider text-mute">
        <span>{project.name}</span>
        <span className="flex gap-0.5"><button aria-label="New document" data-tip="New document" data-tip-side="left" className="rounded p-1 hover:bg-hover hover:text-ink" onClick={() => setDlg({ t: 'new', kind: 'doc', dir: '' })}><FilePlus size={14} /></button><button aria-label="New folder" data-tip="New folder" data-tip-side="left" className="rounded p-1 hover:bg-hover hover:text-ink" onClick={() => setDlg({ t: 'new', kind: 'folder', dir: '' })}><FolderPlus size={14} /></button><button aria-label="Collapse all folders" data-tip="Collapse all" data-tip-side="left" className="rounded p-1 hover:bg-hover hover:text-ink" onClick={() => { setOpen(new Set()); try { sessionStorage.setItem(key, '[]'); } catch { /* ignore */ } }}><ChevronsDownUp size={14} /></button></span>
      </div>
      <div className="flex-1 overflow-auto px-1.5 pb-4">
        {top.length === 0 ? <p className="px-3 py-4 text-xs text-mute">Empty project. Use the icons above to add a document or folder.</p> : <ul className="wp-tree">{top.map((n) => row(n, 0))}</ul>}
      </div>
      {dlg?.t === 'new' && <NewNodeDialog project={project} dir={dlg.dir} kind={dlg.kind} onClose={() => setDlg(null)} onDone={(n) => { reload(); if (n.kind === 'doc') onOpen(n); }} />}
      {dlg?.t === 'rename' && <RenameDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'props' && <PropsDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'delete' && <DeleteDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={() => { onDeleted(dlg.node); reload(); }} />}
    </div>
  );
}
