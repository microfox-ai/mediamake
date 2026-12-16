'use client';
import { useState } from 'react';
import { api } from '@/lib/client/api';
import { baseName, dirName } from '@/lib/client/api';
import type { NodeMeta, Project } from '@/lib/client/types';
import { Button, Dialog, ErrorText, Input } from './ui';

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

export function NewNodeDialog({ project, dir, kind, onClose, onDone }: { project: Project; dir: string; kind: 'folder' | 'doc'; onClose: () => void; onDone: (node: NodeMeta & { id: string }) => void }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    let n = name.trim().replace(/^\/+|\/+$/g, '');
    if (kind === 'doc' && !/\.md$/i.test(n)) n += '.md';
    try { onDone(await api('POST', `/api/projects/${project.id}/nodes`, { path: join(dir, n), kind, type: type || null })); onClose(); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title={kind === 'doc' ? 'New document' : 'New folder'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-mute">In <code className="text-ink">{dir || project.name}</code>. Use / to create nested folders at once.</p>
        <Input aria-label="Name" autoFocus placeholder={kind === 'doc' ? 'Chapter 3' : 'Arc 2'} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="block text-xs text-mute">Type (optional, you define the types in project settings)
          <select value={type} onChange={(e) => setType(e.target.value)} className="mt-1 w-full rounded-md border border-line bg-bg2 px-2 py-1.5 text-sm text-ink">
            <option value="">None</option>
            {project.settings.nodeTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !name.trim()}>Create</Button></div>
      </form>
    </Dialog>
  );
}

export function RenameDialog({ project, node, onClose, onDone }: { project: Project; node: NodeMeta; onClose: () => void; onDone: () => void }) {
  const [path, setPath] = useState(node.path);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('PATCH', `/api/projects/${project.id}/nodes/${node.id}`, { path: path.trim() }); onDone(); onClose(); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title={`Rename or move ${baseName(node.path)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-mute">Edit the full path to rename it or move it into another folder (missing folders are created).</p>
        <Input aria-label="Path" autoFocus value={path} onChange={(e) => setPath(e.target.value)} />
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !path.trim() || path === node.path}>Save</Button></div>
      </form>
    </Dialog>
  );
}

export function PropsDialog({ project, node, onClose, onDone }: { project: Project; node: NodeMeta; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState(node.type ?? ''); const [role, setRole] = useState(node.contextRole ?? '');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('PATCH', `/api/projects/${project.id}/nodes/${node.id}`, { type: type || null, contextRole: role || null }); onDone(); onClose(); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  const sel = 'mt-1 w-full rounded-md border border-line bg-bg2 px-2 py-1.5 text-sm text-ink';
  return (
    <Dialog title={`Properties: ${baseName(node.path)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-xs text-mute">Type
          <select value={type} onChange={(e) => setType(e.target.value)} className={sel}><option value="">None</option>{project.settings.nodeTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        </label>
        <label className="block text-xs text-mute">AI context role (applies to everything inside a folder)
          <select value={role} onChange={(e) => setRole(e.target.value)} className={sel}><option value="">None (not offered to the AI as background)</option>{project.settings.contextRoles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
        </label>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy}>Save</Button></div>
      </form>
    </Dialog>
  );
}

export function DeleteDialog({ project, node, onClose, onDone }: { project: Project; node: NodeMeta; onClose: () => void; onDone: () => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await api('DELETE', `/api/projects/${project.id}/nodes/${node.id}`); onDone(); onClose(); } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <Dialog title={`Delete ${baseName(node.path)}?`} onClose={onClose}>
      <p className="text-sm text-mute">{node.kind === 'folder' ? 'This deletes the folder and everything inside it.' : 'This deletes the document.'} Its saved revisions are kept on the server.</p>
      <ErrorText>{err}</ErrorText>
      <div className="mt-4 flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="danger" onClick={go} disabled={busy}>Delete</Button></div>
    </Dialog>
  );
}

export { dirName };
