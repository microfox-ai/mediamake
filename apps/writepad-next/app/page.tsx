'use client';
import { Book, Plus, Search, Sparkles, Upload } from 'lucide-react';
import { LogoMark } from '@/components/Logo';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { importProjectZip } from '@/lib/client/exchange';
import { Header } from '@/components/Header';
import { Badge, Button, Dialog, ErrorText, Input, Kbd, Textarea } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/client/api';
import { loginUrl, withBase } from '@/lib/client/base';
import type { Project } from '@/lib/client/types';
import { TEMPLATES } from '@/lib/templates';

export default function Home() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false); const [template, setTemplate] = useState('blank');
  const fileRef = useRef<HTMLInputElement>(null); const [importing, setImporting] = useState(false); const [importMsg, setImportMsg] = useState('');
  async function onPick(f: File | undefined) {
    if (!f) return; setImporting(true); setImportMsg('');
    try {
      const r = await importProjectZip(f);
      if (r.skipped.length) { setImportMsg(`Imported ${r.documents} document${r.documents === 1 ? '' : 's'}. Skipped ${r.skipped.length}: ${r.skipped.slice(0, 3).map((x) => `${x.name} (${x.reason})`).join(', ')}${r.skipped.length > 3 ? '...' : ''}`); setProjects((await api<{ projects: Project[] }>('GET', '/api/projects')).projects); }
      else window.location.href = withBase(`/p/${r.project.id}`);
    } catch (e) { setImportMsg((e as Error).message); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  useEffect(() => {
    api<{ projects: Project[] }>('GET', '/api/projects').then((d) => setProjects(d.projects), (e: ApiError) => { if (e.status === 401) window.location.href = loginUrl(); else setProjects([]); });
  }, []);
  const shown = (projects ?? []).filter((p) => (p.name + p.description).toLowerCase().includes(q.toLowerCase()));
  const SHORTCUTS: [string, string][] = [['Ctrl P', 'Go to a document'], ['Alt M', 'Preview or Markdown'], ['/', 'Insert a block'], ['Tab', 'Accept the AI suggestion'], ['Ctrl Shift F', 'Focus mode']];
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <h1 className="mr-2 font-serif text-[22px] font-semibold tracking-[-.02em]">Projects</h1>
              {projects && projects.length > 0 && <span className="rounded-full bg-hover px-2 py-px text-xs font-medium text-mute">{projects.length}</span>}
              <div className="relative ml-auto w-full max-w-[260px] max-sm:max-w-none"><Search size={14} className="absolute left-2.5 top-[9px] text-faint" /><Input aria-label="Find a project" placeholder="Find a project..." className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <input ref={fileRef} type="file" accept=".zip,application/zip" className="sr-only" aria-label="Import a project from a ZIP file" data-testid="import-input" onChange={(e) => void onPick(e.target.files?.[0])} />
              <Button onClick={() => fileRef.current?.click()} disabled={importing} data-testid="import-button"><Upload size={15} /> {importing ? 'Importing...' : 'Import'}</Button>
              <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} /> New project</Button>
            </div>
            {importMsg && <p role="status" className="mb-3 rounded-md border border-line bg-panel px-3 py-2 text-xs text-mute" data-testid="import-message">{importMsg}</p>}
            {projects === null && (
              <div className="wp-card overflow-hidden" aria-label="Loading projects">{[0, 1, 2].map((i) => <div key={i} className="flex gap-3 border-b border-line px-4 py-3.5 last:border-0"><div className="wp-skel h-4 w-4" /><div className="flex-1 space-y-2"><div className="wp-skel h-4 w-1/3" /><div className="wp-skel h-3 w-2/3" /></div></div>)}</div>
            )}
            {projects?.length === 0 && (
              <div className="wp-card px-6 py-12 text-center">
                <div className="mx-auto mb-4"><LogoMark size={44} /></div>
                <h2 className="font-serif text-xl font-semibold tracking-[-.015em]">Start your first writing project</h2>
                <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-mute">A project is a folder tree of Markdown documents that you own: a novel in books and chapters, an album of songs, or anything else you write. Choose a template, or start empty and shape it yourself.</p>
                <div className="mt-5 flex justify-center gap-2"><Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} /> Create a project</Button></div>
              </div>
            )}
            {shown.length > 0 && (
              <ul className="wp-card wp-fade overflow-hidden">
                {shown.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-0">
                    <Link href={`/p/${p.id}`} className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-hover">
                      <Book size={16} className="mt-[3px] shrink-0 text-faint transition-colors group-hover:text-accent" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="truncate text-[14.5px] font-semibold text-accent group-hover:underline">{p.name}</span><Badge>Private</Badge></div>
                        {p.description && <p className="mt-0.5 line-clamp-1 text-[13px] text-mute">{p.description}</p>}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: TEMPLATE_DOT[p.template] ?? 'var(--faint)' }} />{TEMPLATES.find((t) => t.id === p.template)?.label ?? p.template}</span><span>Updated {timeAgo(p.updatedAt)}</span></p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {projects && projects.length > 0 && shown.length === 0 && <p className="py-6 text-center text-[13px] text-mute">No project matches "{q}".</p>}
          </section>
          <aside className="space-y-6 text-sm">
            <div>
              <h2 className="wp-eyebrow mb-2">Start from a template</h2>
              <ul className="wp-card divide-y divide-line overflow-hidden">
                {TEMPLATES.map((t) => (
                  <li key={t.id}><button onClick={() => { setTemplate(t.id); setCreating(true); }} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-hover">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TEMPLATE_DOT[t.id] ?? 'var(--faint)' }} />
                    <span><span className="block text-[13px] font-medium">{t.label}</span><span className="block text-xs leading-snug text-mute">{t.description}</span></span>
                  </button></li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="wp-eyebrow mb-2">Keyboard</h2>
              <ul className="space-y-1.5 text-[13px]">{SHORTCUTS.map(([k, d]) => <li key={k} className="flex items-center justify-between gap-3 text-mute"><span>{d}</span><span className="flex gap-1">{k.split(' ').map((x) => <Kbd key={x}>{x}</Kbd>)}</span></li>)}</ul>
            </div>
            <div className="wp-card flex items-start gap-3 p-3">
              <Sparkles size={16} className="mt-0.5 shrink-0 text-accent" />
              <p className="text-xs leading-relaxed text-mute"><span className="font-medium text-ink">Writing help, on your terms.</span> Add your own AI provider key in <Link href="/settings" className="text-accent hover:underline">Settings</Link> for suggestions as you type. The AI only reads the folders you mark as context.</p>
            </div>
          </aside>
        </div>
      </main>
      {creating && <NewProject initialTemplate={template} onClose={() => setCreating(false)} />}
    </>
  );
}

const TEMPLATE_DOT: Record<string, string> = { novel: '#b9511a', album: '#2f7d52', blank: '#8a8576' };

function NewProject({ onClose, initialTemplate }: { onClose: () => void; initialTemplate: string }) {
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [template, setTemplate] = useState(initialTemplate);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const p = await api<Project>('POST', '/api/projects', { name, description, template }); window.location.href = withBase(`/p/${p.id}`); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title="Create a new project" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <div><label className="mb-1 block text-xs font-medium text-mute">Project name</label><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="My first novel" /></div>
        <div><label className="mb-1 block text-xs font-medium text-mute">Description (optional)</label><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <fieldset><legend className="mb-1 text-xs text-mute">Template (just a starting structure: you can change everything)</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <label key={t.id} className={`cursor-pointer rounded-lg border p-3 text-sm transition-colors ${template === t.id ? 'border-accent bg-soft ring-1 ring-accent/40' : 'border-line hover:bg-hover'}`}>
                <input type="radio" name="template" className="sr-only" checked={template === t.id} onChange={() => setTemplate(t.id)} />
                <div className="font-medium">{t.label}</div><div className="mt-1 text-xs text-mute">{t.description}</div>
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !name.trim()}>Create project</Button></div>
      </form>
    </Dialog>
  );
}
