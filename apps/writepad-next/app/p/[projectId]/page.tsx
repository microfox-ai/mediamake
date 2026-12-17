'use client';
import { Book, BookOpen, ChevronRight, Clock, CornerLeftUp, FilePlus, FileText, Folder, FolderPlus, Pencil, PenLine, Search, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { Header } from '@/components/Header';
import { NodeMenu } from '@/components/NodeMenu';
import { DeleteDialog, NewNodeDialog, PropsDialog, RenameDialog } from '@/components/node-dialogs';
import { RepoSidebar } from '@/components/RepoSidebar';
import { ProjectSettingsDialog } from '@/components/ProjectSettingsDialog';
import { MarkdownView } from '@/components/MarkdownView';
import { Badge, Button, Input } from '@/components/ui';
import { api, baseName, timeAgo } from '@/lib/client/api';
import { loginUrl, withBase } from '@/lib/client/base';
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

  useEffect(() => { if (error?.status === 401) window.location.href = loginUrl(); }, [error]);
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

  const recent = [...nodes].filter((n) => n.kind === 'doc').sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt)).slice(0, 6);
  const latestInDir = [...nodes].filter((n) => n.kind === 'doc' && (dir === '' || n.path.startsWith(dir + '/'))).sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt))[0];
  const addReadme = async () => {
    const n = await api<NodeMeta>('POST', `/api/projects/${projectId}/nodes`, { path: dir ? `${dir}/README.md` : 'README.md', kind: 'doc', content: `# ${project.name}\n\n${project.description || 'What this project is, who it is for, and where to start.'}\n` });
    window.location.href = withBase(`/w/${projectId}?doc=${n.id}`);
  };
  const rowLabel = (n: NodeMeta) => (n.kind === 'folder' ? (() => { const c = childrenOf(nodes, n.path).length; return `${c} ${c === 1 ? 'item' : 'items'}`; })() : `v${n.version}`);
  return (
    <>
      <Header>
        <div className="flex items-center gap-1.5 text-sm"><span className="text-faint">/</span><Link href={`/p/${projectId}`} className="font-semibold">{project.name}</Link><Badge>Private</Badge></div>
      </Header>
      <main className="mx-auto max-w-[88rem] px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-start gap-3">
          <Book size={20} className="mt-1.5 text-faint" />
          <div className="min-w-0 flex-1"><h1 className="truncate font-serif text-[24px] font-semibold tracking-[-.02em]">{project.name}</h1>{project.description && <p className="mt-0.5 text-[13px] text-mute">{project.description}</p>}</div>
          {firstDoc && <Link href={`/w/${projectId}`}><Button variant="primary"><PenLine size={14} /> Open workspace</Button></Link>}
        </div>
        <div className="grid gap-8 lg:grid-cols-[210px_minmax(0,1fr)_280px]">
        <RepoSidebar projectId={projectId} nodes={nodes} dir={dir} onNew={(kind) => setDlg({ t: 'new', kind })} />
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <nav aria-label="Path" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
              <Link href={`/p/${projectId}`} className={crumbs.length ? 'font-medium text-accent hover:underline' : 'font-semibold'}>{project.name}</Link>
              {crumbs.map((c, i) => (<span key={i} className="flex items-center gap-1"><ChevronRight size={14} className="text-faint" /><Link href={`/p/${projectId}?path=${encodeURIComponent(crumbs.slice(0, i + 1).join('/'))}`} className={i === crumbs.length - 1 ? 'font-semibold' : 'font-medium text-accent hover:underline'}>{c}</Link></span>))}
            </nav>
            <div className="relative ml-auto w-56 max-sm:w-full"><Search size={14} className="absolute left-2.5 top-[9px] text-faint" /><Input aria-label="Search this project" placeholder="Search names and text" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Button onClick={() => setDlg({ t: 'new', kind: 'doc' })}><FilePlus size={14} /> New document</Button>
            <Button onClick={() => setDlg({ t: 'new', kind: 'folder' })}><FolderPlus size={14} /> New folder</Button>
          </div>

          {hits ? (
            <ul className="wp-fade divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
              {hits.length === 0 && <li className="p-8 text-center text-[13px] text-mute">Nothing matches "{q}".</li>}
              {hits.map((h) => (
                <li key={h.nodeId}><Link href={href({ id: h.nodeId, kind: h.kind, path: h.path } as NodeMeta)} className="block px-4 py-3 hover:bg-hover">
                  <div className="text-sm font-medium text-accent">{h.path}</div>
                  {h.matches.map((m) => <div key={m.line} className="mt-0.5 truncate font-mono text-xs text-mute"><span className="mr-3 inline-block w-6 text-right text-faint">{m.line}</span>{m.text}</div>)}
                </Link></li>
              ))}
            </ul>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line bg-panel">
              <div className="flex items-center gap-2 border-b border-line bg-bg2 px-4 py-2 text-xs text-mute">
                <span className="font-medium text-ink">{crumbs.length ? crumbs[crumbs.length - 1] : project.name}</span>
                {latestInDir ? <Link href={href(latestInDir)} className="flex min-w-0 items-center gap-1.5 hover:text-accent"><span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /><span className="truncate">Last edited <span className="text-ink">{baseName(latestInDir.path)}</span></span></Link> : <span>Nothing written yet</span>}
                <span className="ml-auto shrink-0 max-sm:hidden">{timeAgo((latestInDir ?? project).updatedAt)} · {rows.length} {rows.length === 1 ? 'item' : 'items'}</span>
              </div>
              {dir && <Link href={`/p/${projectId}?path=${encodeURIComponent(dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '')}`} className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm text-mute hover:bg-hover"><CornerLeftUp size={15} /> ..</Link>}
              {rows.length === 0 && (
                <div className="px-6 py-12 text-center"><div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-soft text-accent"><FolderPlus size={20} /></div><p className="text-sm font-medium">{dir ? 'This folder is empty' : 'This project is empty'}</p><p className="mt-1 text-[13px] text-mute">Add a document to start writing, or a folder to organise.</p>
                  <div className="mt-4 flex justify-center gap-2"><Button onClick={() => setDlg({ t: 'new', kind: 'doc' })}><FilePlus size={14} /> New document</Button><Button onClick={() => setDlg({ t: 'new', kind: 'folder' })}><FolderPlus size={14} /> New folder</Button></div></div>
              )}
              <ul>
                {rows.map((n) => {
                  const role = effectiveRole(nodes, n.path);
                  return (
                    <li key={n.id} className="group flex items-center gap-3 border-b border-line px-4 py-2 text-sm transition-colors last:border-0 hover:bg-hover">
                      {n.kind === 'folder' ? <Folder size={17} className="shrink-0 fill-folder/25 text-folder" /> : <FileText size={17} className="shrink-0 text-mute" />}
                      <Link href={href(n)} className="min-w-0 truncate font-medium hover:text-accent hover:underline">{baseName(n.path)}</Link>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        {n.final && <Badge tone="ok">Final</Badge>}
                        {typeLabel(n.type) && <Badge tone="accent">{typeLabel(n.type)}</Badge>}
                        {role && <Badge tone="ok">AI: {roleLabel(role) ?? role}</Badge>}
                      </span>
                      <span className="hidden w-16 shrink-0 text-right text-xs text-faint md:block">{rowLabel(n)}</span>
                      <span className="hidden w-28 shrink-0 text-right text-xs text-mute sm:block">{timeAgo(n.updatedAt)}</span>
                      <span className="opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100"><NodeMenu node={n} onAction={(t) => t === 'duplicate' ? api('POST', `/api/projects/${projectId}/nodes/${n.id}/duplicate`).then(reload) : t === 'new-doc' || t === 'new-folder' ? window.location.assign(withBase(`/p/${projectId}?path=${encodeURIComponent(n.path)}`)) : setDlg({ t, node: n })} /></span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {!hits && !readmeNode && rows.length > 0 && (
            <div className="mt-5 flex items-center gap-3 rounded-lg border border-dashed border-line2 px-4 py-3 text-[13px] text-mute"><BookOpen size={16} className="shrink-0 text-faint" /><span className="min-w-0 flex-1">Add a <span className="font-medium text-ink">README.md</span> to introduce this {dir ? 'folder' : 'project'}: it is shown here, like on a repository page.</span><Button onClick={addReadme}>Add a README</Button></div>
          )}
          {!hits && readmeNode && (
            <div className="mt-5 overflow-hidden rounded-lg border border-line bg-panel">
              <div className="flex items-center gap-2 border-b border-line bg-bg2 px-4 py-2 text-xs"><BookOpen size={14} className="text-mute" /><span className="font-medium">README.md</span><Link href={`/w/${projectId}?doc=${readmeNode.id}`} className="ml-auto flex items-center gap-1 text-mute hover:text-accent"><Pencil size={12} /> Edit</Link></div>
              <MarkdownView source={readme} />
            </div>
          )}
        </section>

        <aside className="space-y-6 text-sm">
          <div>
            <div className="flex items-center justify-between"><h2 className="font-semibold">About</h2><Button variant="ghost" size="sm" onClick={() => setDlg({ t: 'settings' })}><Settings2 size={14} /> Settings</Button></div>
            <p className="mt-2 text-[13px] text-mute">{project.description || 'No description.'}</p>
            <ul className="mt-3 space-y-1.5 text-xs text-mute">
              <li className="flex items-center gap-2"><FileText size={14} /> {docs} documents</li>
              <li className="flex items-center gap-2"><Folder size={14} /> {nodes.length - docs} folders</li>
              <li className="flex items-center gap-2"><Clock size={14} /> Updated {timeAgo(project.updatedAt)}</li>
            </ul>
          </div>
          <div className="border-t border-line pt-5">
            <h2 className="mb-2 font-semibold">Recent activity</h2>
            {recent.length === 0 ? <p className="text-xs text-mute">Documents you edit appear here.</p> : (
              <ul className="space-y-1">{recent.map((n) => <li key={n.id}><Link href={href(n)} className="group -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"><FileText size={13} className="mt-[3px] shrink-0 text-faint" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] group-hover:text-accent">{baseName(n.path)}</span><span className="block truncate text-[11px] text-faint">{n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) + ' · ' : ''}{timeAgo(n.updatedAt)}</span></span></Link></li>)}</ul>
            )}
          </div>
          <div className="border-t border-line pt-5">
            <h2 className="mb-2 font-semibold">AI context roles</h2>
            {project.settings.contextRoles.length === 0 ? <p className="text-xs text-mute">None yet. Add roles in settings, then mark folders.</p> : (
              <ul className="space-y-1.5">{project.settings.contextRoles.map((r) => { const n = nodes.filter((x) => x.contextRole === r.id).length; return <li key={r.id} className="flex items-center justify-between text-xs"><span>{r.label}{r.always ? <span className="ml-1 text-mute">(always)</span> : null}</span><span className="text-mute">{n} marked</span></li>; })}</ul>
            )}
          </div>
        </aside>
        </div>
      </main>

      {dlg?.t === 'new' && <NewNodeDialog project={project} dir={dir} kind={dlg.kind} onClose={() => setDlg(null)} onDone={(n) => { reload(); if (n.kind === 'doc') window.location.href = withBase(`/w/${projectId}?doc=${n.id}`); }} />}
      {dlg?.t === 'rename' && <RenameDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'props' && <PropsDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'delete' && <DeleteDialog project={project} node={dlg.node} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg?.t === 'settings' && <ProjectSettingsDialog project={project} onClose={() => setDlg(null)} onDone={(p) => { setProject(p); reload(); }} />}
    </>
  );
}
