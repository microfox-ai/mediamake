'use client';
import { ChevronRight, FilePlus, Folder, FolderOpen, FolderPlus, Home, PenLine, Search, Settings, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { baseName, timeAgo } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { cx } from './ui';

/**
 * The left column of a project page: where you are in the folder tree, what to do next, and the way back into your writing.
 * Folders only (documents are in the list beside it); the open folder and its parents are highlighted.
 */
export function RepoSidebar({ projectId, nodes, dir, onNew }: { projectId: string; nodes: NodeMeta[]; dir: string; onNew: (kind: 'doc' | 'folder') => void }) {
  const folders = useMemo(() => nodes.filter((n) => n.kind === 'folder').sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })), [nodes]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of nodes) if (n.kind === 'doc') { let p = n.path; while (p.includes('/')) { p = p.slice(0, p.lastIndexOf('/')); m.set(p, (m.get(p) ?? 0) + 1); } }
    return m;
  }, [nodes]);
  // a folder shows when all its parents are open (the path to the current folder is always open; top level always shows)
  const open = (p: string) => { const parent = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''; return !parent || dir === parent || dir.startsWith(parent + '/'); };
  const visible = folders.filter((f) => open(f.path));
  const docs = nodes.filter((n) => n.kind === 'doc');
  const recent = [...docs].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 3);
  const link = 'flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-mute transition-colors hover:bg-hover hover:text-ink';
  return (
    <nav aria-label="Project sidebar" className="hidden space-y-6 text-sm lg:block">
      <div className="space-y-0.5">
        <Link href={`/p/${projectId}`} className={cx(link, !dir && 'bg-hover font-medium text-ink')}><Home size={14} className="shrink-0" />Project home</Link>
        {docs.length > 0 && <Link href={`/w/${projectId}`} className={link}><PenLine size={14} className="shrink-0" />Open workspace</Link>}
      </div>

      <div>
        <h2 className="wp-eyebrow mb-1.5 px-2">Folders</h2>
        {visible.length === 0 ? <p className="px-2 text-xs leading-relaxed text-faint">No folders yet. Add one to organise chapters, songs or notes.</p> : (
          <ul className="max-h-[22rem] overflow-auto pr-1">
            {visible.map((f) => {
              const depth = f.path.split('/').length - 1; const active = f.path === dir; const inside = dir.startsWith(f.path + '/');
              return (
                <li key={f.id}>
                  <Link href={`/p/${projectId}?path=${encodeURIComponent(f.path)}`} title={f.path} style={{ paddingLeft: 8 + depth * 12 }}
                    className={cx('group flex items-center gap-1.5 rounded-md py-1 pr-2 text-[13px] transition-colors', active ? 'bg-hover font-medium text-ink' : 'text-mute hover:bg-hover hover:text-ink')}>
                    <ChevronRight size={11} className={cx('shrink-0 text-faint transition-transform', (active || inside) && 'rotate-90')} />
                    {active || inside ? <FolderOpen size={14} className="shrink-0 text-folder" /> : <Folder size={14} className="shrink-0 text-folder" />}
                    <span className="min-w-0 flex-1 truncate">{baseName(f.path)}</span>
                    {counts.get(f.path) ? <span className="text-[11px] text-faint">{counts.get(f.path)}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-0.5">
        <h2 className="wp-eyebrow mb-1.5 px-2">Create</h2>
        <button onClick={() => onNew('doc')} className={cx(link, 'w-full text-left')}><FilePlus size={14} className="shrink-0" />New document{dir && <span className="ml-auto truncate text-[11px] text-faint">here</span>}</button>
        <button onClick={() => onNew('folder')} className={cx(link, 'w-full text-left')}><FolderPlus size={14} className="shrink-0" />New folder</button>
      </div>

      {recent.length > 0 && (
        <div>
          <h2 className="wp-eyebrow mb-1.5 px-2">Jump back in</h2>
          <ul className="space-y-0.5">
            {recent.map((n) => (
              <li key={n.id}><Link href={`/w/${projectId}?doc=${n.id}`} className="group block rounded-md px-2 py-1.5 transition-colors hover:bg-hover">
                <span className="block truncate text-[13px] group-hover:text-accent">{baseName(n.path)}</span>
                <span className="block text-[11px] text-faint">{timeAgo(n.updatedAt)}</span>
              </Link></li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-0.5 border-t border-line pt-4">
        <Link href="/settings" className={link}><Settings size={14} className="shrink-0" />Settings</Link>
        <Link href="/settings#ai-h" className={link}><Sparkles size={14} className="shrink-0" />AI providers</Link>
        <p className="flex items-center gap-2 px-2 pt-2 text-[11px] text-faint"><Search size={12} />In the workspace press <kbd className="rounded border border-line bg-panel px-1 font-mono text-[10px]">Ctrl P</kbd></p>
      </div>
    </nav>
  );
}
