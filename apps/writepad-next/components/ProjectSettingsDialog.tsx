'use client';
import { Download, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/client/api';
import { withBase } from '@/lib/client/base';
import { downloadProjectZip } from '@/lib/client/exchange';
import type { ContextRole, NodeType, Project } from '@/lib/client/types';
import { Button, Dialog, ErrorText, Input, Textarea } from './ui';

const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Node types and AI context roles are DATA the user edits here: no structure is built into the code. */
export function ProjectSettingsDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: (p: Project) => void }) {
  const [name, setName] = useState(project.name); const [description, setDescription] = useState(project.description);
  const [types, setTypes] = useState<NodeType[]>(project.settings.nodeTypes);
  const [roles, setRoles] = useState<ContextRole[]>(project.settings.contextRoles);
  const [guidance, setGuidance] = useState(project.settings.aiGuidance ?? '');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setErr('');
    const clean = <T extends { id: string; label: string }>(l: T[]) => l.filter((x) => x.label.trim()).map((x) => ({ ...x, id: x.id || slug(x.label), label: x.label.trim() }));
    try { onDone(await api<Project>('PATCH', `/api/projects/${project.id}`, { name, description, settings: { nodeTypes: clean(types), contextRoles: clean(roles), aiGuidance: guidance.trim() } })); onClose(); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title="Project settings" onClose={onClose} wide>
      <div className="space-y-5">
        <div className="grid gap-3"><Input aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} /><Textarea aria-label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" /></div>

        <section>
          <h3 className="text-sm font-semibold">Writing guidance for the AI</h3>
          <p className="mb-2 text-xs text-mute">Tell the AI what kind of writing this is: a novel's voice and tense, or a song's rhyme scheme, meter and syllable count. Autocomplete and alternatives follow it in every document.</p>
          <Textarea aria-label="Writing guidance" rows={5} maxLength={2000} value={guidance} onChange={(e) => setGuidance(e.target.value)} placeholder="e.g. Third person, past tense. Short, plain sentences. Never explain a character's feelings outright." />
        </section>

        <section>
          <h3 className="text-sm font-semibold">Node types</h3>
          <p className="mb-2 text-xs text-mute">Labels you can put on folders and documents (Book, Arc, Chapter, Song, Variation...). Make up any you need.</p>
          <ul className="space-y-1.5">
            {types.map((t, i) => (
              <li key={i} className="flex gap-2"><Input aria-label={`Type ${i + 1}`} value={t.label} onChange={(e) => setTypes(types.map((x, j) => (j === i ? { ...x, label: e.target.value, id: project.settings.nodeTypes.find((o) => o.id === x.id) ? x.id : slug(e.target.value) } : x)))} />
                <Button variant="ghost" aria-label={`Remove type ${t.label}`} onClick={() => setTypes(types.filter((_, j) => j !== i))}><Trash2 size={14} /></Button></li>
            ))}
          </ul>
          <Button size="sm" className="mt-2" onClick={() => setTypes([...types, { id: '', label: '' }])}><Plus size={13} /> Add type</Button>
        </section>

        <section>
          <h3 className="text-sm font-semibold">AI context roles</h3>
          <p className="mb-2 text-xs text-mute">Mark folders with a role (World, Prose style, Rhyme...) and the AI reads them as background. "Always offer" suits style guides.</p>
          <ul className="space-y-1.5">
            {roles.map((r, i) => (
              <li key={i} className="flex items-center gap-2">
                <Input aria-label={`Role ${i + 1}`} value={r.label} onChange={(e) => setRoles(roles.map((x, j) => (j === i ? { ...x, label: e.target.value, id: project.settings.contextRoles.find((o) => o.id === x.id) ? x.id : slug(e.target.value) } : x)))} />
                <label className="flex shrink-0 items-center gap-1 text-xs text-mute"><input type="checkbox" checked={!!r.always} onChange={(e) => setRoles(roles.map((x, j) => (j === i ? { ...x, always: e.target.checked } : x)))} /> Always offer</label>
                <Button variant="ghost" aria-label={`Remove role ${r.label}`} onClick={() => setRoles(roles.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-2" onClick={() => setRoles([...roles, { id: '', label: '' }])}><Plus size={13} /> Add role</Button>
        </section>
        <section>
          <h3 className="text-sm font-semibold">Export</h3>
          <p className="mb-2 text-xs text-mute">A ZIP of plain Markdown files in your folder structure, with the project's settings in <code>.writepad/project.json</code>. Unzip it into a Git repository, or import it back from the project list.</p>
          <Button size="sm" onClick={async () => { setErr(''); try { await downloadProjectZip(project.id); } catch (e) { setErr((e as Error).message); } }} data-testid="export-zip"><Download size={13} /> Download ZIP</Button>
        </section>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-between">
          <DeleteProject project={project} />
          <div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={busy || !name.trim()}>Save changes</Button></div>
        </div>
      </div>
    </Dialog>
  );
}

function DeleteProject({ project }: { project: Project }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <Button variant="danger" onClick={() => setConfirm(true)}>Delete project...</Button>;
  return <Button variant="danger" onClick={async () => { await api('DELETE', `/api/projects/${project.id}`); window.location.href = withBase('/'); }}>Really delete "{project.name}" and all its documents</Button>;
}
