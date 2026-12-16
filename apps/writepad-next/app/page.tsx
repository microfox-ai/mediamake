'use client';
import { BookText, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Header } from '@/components/Header';
import { Badge, Button, Dialog, ErrorText, Input, Textarea } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/client/api';
import type { Project } from '@/lib/client/types';
import { TEMPLATES } from '@/lib/templates';

export default function Home() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    api<{ projects: Project[] }>('GET', '/api/projects').then((d) => setProjects(d.projects), (e: ApiError) => { if (e.status === 401) window.location.href = '/login'; else setProjects([]); });
  }, []);
  const shown = (projects ?? []).filter((p) => (p.name + p.description).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">Your projects</h1>
          <div className="relative ml-auto w-full max-w-xs"><Search size={14} className="absolute left-2.5 top-2.5 text-mute" /><Input aria-label="Find a project" placeholder="Find a project..." className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} /> New project</Button>
        </div>
        {projects === null && <p className="text-sm text-mute">Loading...</p>}
        {projects?.length === 0 && (
          <div className="rounded-xl border border-dashed border-line p-12 text-center">
            <BookText className="mx-auto mb-3 text-mute" size={32} />
            <h2 className="text-lg font-semibold">Start your first writing project</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-mute">A project is a folder tree of Markdown documents. Pick a template for a novel or an album, or start blank and build any structure you like.</p>
            <Button variant="primary" className="mt-4" onClick={() => setCreating(true)}><Plus size={15} /> Create a project</Button>
          </div>
        )}
        {shown.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {shown.map((p) => (
              <li key={p.id}>
                <Link href={`/p/${p.id}`} className="flex items-start gap-3 px-4 py-4 hover:bg-panel2">
                  <BookText size={18} className="mt-0.5 text-mute" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate font-semibold text-accent">{p.name}</span><Badge>Private</Badge><Badge tone="accent">{TEMPLATES.find((t) => t.id === p.template)?.label ?? p.template}</Badge></div>
                    {p.description && <p className="mt-1 line-clamp-2 text-sm text-mute">{p.description}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-mute">Updated {timeAgo(p.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {projects && projects.length > 0 && shown.length === 0 && <p className="text-sm text-mute">No project matches "{q}".</p>}
      </main>
      {creating && <NewProject onClose={() => setCreating(false)} />}
    </>
  );
}

function NewProject({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [template, setTemplate] = useState('blank');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const p = await api<Project>('POST', '/api/projects', { name, description, template }); window.location.href = `/p/${p.id}`; }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title="Create a new project" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <div><label className="mb-1 block text-xs text-mute">Project name</label><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="My first novel" /></div>
        <div><label className="mb-1 block text-xs text-mute">Description (optional)</label><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <fieldset><legend className="mb-1 text-xs text-mute">Template (just a starting structure: you can change everything)</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <label key={t.id} className={`cursor-pointer rounded-lg border p-3 text-sm ${template === t.id ? 'border-accent bg-accent/10' : 'border-line hover:bg-panel2'}`}>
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
