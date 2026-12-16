'use client';
import { ChevronRight, File as FileIcon, FilePlus, Folder, FolderPlus, PenLine, Search, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { Header } from '@/components/Header';
import { NodeMenu } from '@/components/NodeMenu';
import { DeleteDialog, NewNodeDialog, PropsDialog, RenameDialog } from '@/components/node-dialogs';
import { ProjectSettingsDialog } from '@/components/ProjectSettingsDialog';
import { Badge, Button, Input } from '@/components/ui';
import { api, baseName, timeAgo } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { childrenOf, effectiveRole, useTree } from '@/lib/client/use-tree';

type Dlg = { t: 'new'; kind: 'folder' | 'doc' } | { t: 'rename' | 'props' | 'delete'; node: NodeMeta } | { t: 'settings' } | null;
interface Hit { nodeId: string; path: string; kind: 'folder' | 'doc'; nameMatch: boolean; matches: { line: number; text: string }[] }

export default function Repo({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ path?: string }> }) {
  const { projectId } = use(params);
  const dir = (use(searchParams).path ?? '').replace(/^\/+|\/+$/g, '');
  const { project, nodes, error, loading, reload, setProject } = useTree(projectId);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [q, setQ] = useState(''); const [hits, setHits] = useState<Hit[] | null>(null);
  const [readme, setReadme] = useState('');

  useEffect(() => { if (error?.status === 401) window.location.href = '/login'; }, [error]);
  useEffect(() => {
    if (!q.trim()) { setHits(null); return; }
    const t = setTimeout(() => api<{ hits: Hit[] }>('GET', `/api/projects/${projectId}/search?q=${encodeURIComponent(q)}`).then((d) => setHits(d.hits), () => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, projectId]);

  const rows = useMemo(() => childrenOf(nodes, dir), [nodes, dir]);
  const readmeNode = rows.find((n) => n.kind === 'doc' && /^readme\.md$/i.test(baseName(n.path)));
  useEffect(() => {
    setReadme('');
    if (readmeNode) api<{ content: string }>('GET', `/api/projects/${projectId}/nodes/${readmeNode.id}`).then((d) => setReadme(d.content), () => {});
  }, [readmeNode?.id, readmeNode?.version, projectId]);
  const firstDoc = nodes.find((n) => n.kind === 'doc');

  if (error && error.status !== 401) return <><Header /><main className="p-10 text-center text-mute">{error.status === 404 ? 'Project not found.' : error.message} <Link className="text-accent" href="/">Back to projects</Link></main></>;
  if (loading || !project) return <><Header /><main className="p-10 text-sm text-mute">Loading...</main></>;

  const crumbs = dir ? dir.split('/') : [];
  const docs = nodes.filter((n) => n.kind === 'doc').length;
  const roleLabel = (id: string | null) => project.settings.contextRoles.find((r) => r.id === id)?.label;
  const typeLabel = (id: string | null) => project.settings.nodeTypes.find((t) => t.id === id)?.label;
  const href = (n: NodeMeta) => (n.kind === 'folder' ? `/p/${projectId}?path=${encodeURIComponent(n.path)}` : `/w/${projectId}?doc=${n.id}`);

  return (
    <>
      <Header>
        <div className="flex items-center gap-1.5 text-sm"><span className="text-mute">/</span><Link href={`/p/${projectId}`} className="font-semibold text-accent">{project.name}</Link><Badge>Private</Badge></div>
      </Header>
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_280px]">
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <nav aria-label="Path" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
              <Link href={`/p/${projectId}`} className="font-semibold text-accent">{project.name}</Link>
              {crumbs.map((c, i) => (<span key={i} className="flex items-center gap-1"><ChevronRight size={14} className="text-mute" /><Link href={`/p/${projectId}?path=${encodeURIComponent(crumbs.slice(0, i + 1).join('/'))}`} className={i === crumbs.length - 1 ? 'font-semibold' : 'text-accent'}>{c}</Link></span>))}
            </nav>
            <div className="relative ml-auto w-56"><Search size={14} className="absolute left-2.5 top-2.5 text-mute" /><Input aria-label="Search this project" placeholder="Search names and text" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Button onClick={() => setDlg({ t: 'new', kind: 'doc' })}><FilePlus size={14} /> New document</Button>
            <Button onClick={() => setDlg({ t: 'new', kind: 'folder' })}><FolderPlus size={14} /> New folder</Button>
            {firstDoc && <Link href={`/w/${projectId}`}><Button variant="primary"><PenLine size={14} /> Open workspace</Button></Link>}
          </div>

          {hits ? (
            <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
              {hits.length === 0 && <li className="p-6 text-center text-sm text-mute">Nothing matches "{q}".</li>}
              {hits.map((h) => (
                <li key={h.nodeId}><Link href={href({ id: h.nodeId, kind: h.kind, path: h.path } as NodeMeta)} className="block px-4 py-3 hover:bg-panel2">
                  <div className="text-sm font-medium text-accent">{h.path}</div>
                  {h.matches.map((m) => <div key={m.line} className="mt-0.5 truncate text-xs text-mute"><span className="mr-2 text-[#5b6572]">{m.line}</span>{m.text}</div>)}
                </Link></li>
              ))}
            </ul>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line bg-panel">
              {dir && <Link href={`/p/${projectId}?path=${encodeURIComponent(dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '')}`} className="block border-b border-line px-4 py-2 text-sm text-mute hover:bg-panel2">..</Link>}
              {rows.length === 0 && (
                <div className="p-10 text-center"><p className="text-sm text-mute">{dir ? 'This folder is empty.' : 'This project is empty.'}</p>
                  <div className="mt-3 flex justify-center gap-2"><Button onClick={() => setDlg({ t: 'new', kind: 'doc' })}><FilePlus size={14} /> New document</Button><Button onClick={() => setDlg({ t: 'new', kind: 'folder' })}><FolderPlus size={14} /> New folder</Button></div></div>
              )}
              <ul className="divide-y divide-line">
                {rows.map((n) => {
                  const role = effectiveRole(nodes, n.path);
                  return (
                    <li key={n.id} className="group flex items-center gap-3 px-4 py-2 text-sm hover:bg-panel2">
                      {n.kind === 'folder' ? <Folder size={16} className="text-[#54aeff]" /> : <FileIcon size={16} className="text-mute" />}
                      <Link href={href(n)} className="min-w-0 flex-1 truncate hover:text-accent hover:underline">{baseName(n.path)}</Link>
                      {typeLabel(n.type) && <Badge tone="accent">{typeLabel(n.type)}</Badge>}
                      {role && <Badge tone="ok">AI: {roleLabel(role) ?? role}</Badge>}
                      <span className="hidden w-28 shrink-0 text-right text-xs text-mute sm:block">{timeAgo(n.updatedAt)}</span>
                      <NodeMenu node={n} onAction={(t) => t === 'duplicate' ? api('POST', `/api/projects/${projectId}/nodes/${n.id}/duplicate`).then(reload) : t === 'new-doc' || t === 'new-folder' ? window.location.assign(`/p/${projectId}?path=${encodeURIComponent(n.path)}`) : setDlg({ t, node: n })} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {!hits && readmeNode && (
            <div className="mt-5 overflow-hidden rounded-xl border border-line bg-panel">
              <div className="flex items-center justify-between border-b border-line px-4 py-2 text-sm"><span className="font-medium">README.md</span><Link href={`/w/${projectId}?doc=${readmeNode.id}`} className="text-accent text-xs">Edit</Link></div>
              <pre className="whitespace-pre-wrap p-5 font-sans text-sm leading-relaxed text-ink">{readme}</pre>
            </div>
          )}
        </section>

        <aside className="space-y-5 text-sm">
          <div>
            <div className="flex items-center justify-between"><h2 className="font-semibold">About</h2><Button variant="ghost" size="sm" onClick={() => setDlg({ t: 'settings' })}><Settings2 size={14} /> Settings</Button></div>
            <p className="mt-2 text-mute">{project.description || 'No description.'}</p>
            <p className="mt-3 text-xs text-mute">{docs} documents, {nodes.length - docs} folders. Updated {timeAgo(project.updatedAt)}.</p>
          </div>
          <div>
            <h2 className="mb-2 font-semibold">AI context roles</h2>
            {project.settings.contextRoles.length === 0 ? <p className="text-xs text-mute">None yet. Add roles in settings, then mark folders.</p> : (
              <ul className="space-y-1.5">{project.settings.contextRoles.map((r) => { const n = nodes.filter((x) => x.contextRole === r.id).length; return <li key={r.id} className="flex items-center justify-between text-xs"><span>{r.label}{r.always ? <span className="ml-1 text-mute">(always)</span> : null}</span><span className="text-mute">{n} marked</span></li>; })}</ul>
            )}
          </div>
        </aside>
      </main>

      {dlg?.t === 'new' && <NewNodeDialog project={project} dir={dir} kind={dlg.kind} onClose={() => setDlg(null)} onDone={(n) => { reload(); if (n.kind === 'doc') window.location.href = `/w/${projectId}?doc=${n.id}`; }} />}
      {dlg?.t === 'rename' && <RenameDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'props' && <PropsDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'delete' && <DeleteDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'settings' && <ProjectSettingsDialog project={project} onClose={() => setDlg(null)} onDone={(p) => { setProject(p); reload(); }} />}
    </>
  );
}
