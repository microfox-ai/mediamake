'use client';
import { Bot, GitCompareArrows, History, Tag, User } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, timeAgo } from '@/lib/client/api';
import type { NodeFull, Rev } from '@/lib/client/types';
import { Button, ErrorText, Input } from './ui';

interface Cmp { hunks: unknown[]; words: { tag: string; text: string }[]; from: { version: number } }

/** Revisions of the open document: compare with the current text, restore (never destructive), name versions. */
export function HistoryPanel({ projectId, nodeId, version, onRestored, flush }: { projectId: string; nodeId: string; version: number; onRestored: (n: NodeFull) => void; flush: () => Promise<void> }) {
  const [revs, setRevs] = useState<Rev[] | null>(null);
  const [cmp, setCmp] = useState<{ rev: Rev; data: Cmp } | null>(null);
  const [label, setLabel] = useState(''); const [err, setErr] = useState('');
  const base = `/api/projects/${projectId}/nodes/${nodeId}`;
  const load = useCallback(() => api<{ revisions: Rev[] }>('GET', `${base}/revisions`).then((d) => setRevs(d.revisions), (e) => setErr(e.message)), [base]);
  useEffect(() => { load(); }, [load, version]);

  const icon = (r: Rev) => (r.author.kind === 'human' ? <User size={12} /> : <Bot size={12} />);
  async function compare(r: Rev) { setErr(''); try { await flush(); setCmp({ rev: r, data: await api('GET', `${base}/compare?from=${r.id}&to=current`) }); } catch (e) { setErr((e as Error).message); } }
  async function restore(r: Rev) {
    setErr('');
    try { await flush(); const cur = await api<NodeFull>('GET', base); const res = await api<{ node: NodeFull }>('POST', `${base}/revisions/${r.id}/restore`, { baseVersion: cur.version }); onRestored(res.node); setCmp(null); load(); }
    catch (e) { setErr((e as Error).message); }
  }
  async function name() {
    setErr('');
    try { await flush(); await api('POST', `${base}/revisions`, { label: label.trim() }); setLabel(''); load(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <div className="space-y-3 p-3 text-sm" data-testid="history-panel">
      <div className="flex gap-2"><Input aria-label="Name this version" placeholder='Name this version, e.g. "Final"' value={label} onChange={(e) => setLabel(e.target.value)} /><Button onClick={name} disabled={!label.trim()}><Tag size={13} /> Save</Button></div>
      <ErrorText>{err}</ErrorText>
      {revs === null && <p className="text-xs text-mute">Loading...</p>}
      <ul className="space-y-1.5">
        {revs?.map((r) => (
          <li key={r.id} className="rounded-lg border border-line bg-panel2 p-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-mute">{icon(r)}</span><span className="font-medium">{r.author.kind === 'human' ? r.author.name : `${r.author.kind}: ${r.author.name}`}</span>
              <span className="ml-auto text-mute">{timeAgo(r.createdAt)}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-mute">v{r.version}{r.note ? ` - ${r.note}` : ''}{r.auto ? ' - autosave' : ''}</div>
            {r.label && <div className="mt-1 inline-flex rounded-full border border-accent/50 px-2 text-[11px] text-accent">{r.label}</div>}
            <div className="mt-2 flex gap-1.5"><Button size="sm" onClick={() => compare(r)}><GitCompareArrows size={12} /> Compare</Button><Button size="sm" onClick={() => restore(r)}><History size={12} /> Restore</Button></div>
          </li>
        ))}
      </ul>
      {cmp && (
        <div className="rounded-lg border border-line bg-bg2 p-3">
          <div className="mb-2 flex justify-between text-xs text-mute"><span>v{cmp.data.from.version} to now</span><button onClick={() => setCmp(null)} className="hover:text-ink">Close</button></div>
          <div className="max-h-72 overflow-auto whitespace-pre-wrap text-[13px] leading-relaxed" data-testid="diff">
            {cmp.data.words.map((w, i) => w.tag === 'equal' ? <span key={i}>{w.text}</span> : <span key={i} className={w.tag === 'insert' ? 'bg-ok/30 text-ok2' : 'bg-bad/25 text-bad line-through'}>{w.text}</span>)}
          </div>
          <p className="mt-2 text-[11px] text-mute">Green was added since that version, red was removed.</p>
        </div>
      )}
      <p className="text-[11px] text-mute">Restoring saves the old text as a new version. Nothing in the history is ever deleted.</p>
    </div>
  );
}
