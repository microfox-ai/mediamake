'use client';
import { useState } from 'react';
import { Check, Copy, FileText, GitCompareArrows, Star } from 'lucide-react';
import { api, baseName, dirName, timeAgo, ApiError } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { Button, ErrorText } from './ui';

interface Cmp { a: { id: string; path: string }; b: { id: string; path: string }; words: { tag: string; text: string }[] }

/**
 * Variations: the documents that sit next to the open one in its folder. Pick which one is final, compare any two,
 * or keep a new alternative (a copy). A variation is a separate document; the History tab is the open document's own timeline.
 */
export function VariationsPanel({ projectId, current, nodes, flush, reload, onOpen }: { projectId: string; current: NodeMeta; nodes: NodeMeta[]; flush: () => Promise<void>; reload: () => void; onOpen: (n: NodeMeta) => void }) {
  const [cmp, setCmp] = useState<Cmp | null>(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const dir = dirName(current.path);
  const siblings = nodes.filter((n) => n.kind === 'doc' && dirName(n.path) === dir).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const finalNode = siblings.find((n) => n.final);

  async function run(key: string, f: () => Promise<void>) {
    setBusy(key); setErr('');
    try { await f(); } catch (e) { setErr((e as ApiError).message); } finally { setBusy(''); }
  }
  const compare = (other: NodeMeta) => run('cmp' + other.id, async () => {
    await flush(); // compare what is on screen, saved
    setCmp(await api<Cmp>('GET', `/api/projects/${projectId}/compare?a=${other.id}&b=${current.id}`));
  });
  const mark = (n: NodeMeta, final: boolean) => run('final' + n.id, async () => { await flush(); await api('PATCH', `/api/projects/${projectId}/nodes/${n.id}`, { final }); reload(); });
  const keep = () => run('copy', async () => { await flush(); await api('POST', `/api/projects/${projectId}/nodes/${current.id}/duplicate`); reload(); });

  return (
    <div className="space-y-3 p-3 text-sm" data-testid="variations-panel">
      <div>
        <h3 className="font-semibold">Variations in this folder</h3>
        <p className="mt-1 text-xs text-mute">Documents next to this one: drafts, takes or alternatives. {finalNode ? <>Final: <span className="text-ink">{baseName(finalNode.path)}</span>.</> : 'No final chosen yet.'}</p>
      </div>
      <ul className="space-y-1.5">
        {siblings.map((n) => {
          const isCur = n.id === current.id;
          return (
            <li key={n.id} className={`rounded-lg border p-2 ${isCur ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel2'}`} data-testid="variation" data-final={n.final ? 'true' : 'false'}>
              <div className="flex items-center gap-2">
                <FileText size={13} className="shrink-0 text-mute" />
                <span className="min-w-0 flex-1 truncate" title={n.path}>{baseName(n.path)}</span>
                {n.final && <span className="flex items-center gap-1 rounded bg-ok/20 px-1.5 text-[10px] font-medium text-ok2" data-testid="final-badge"><Check size={10} /> Final</span>}
                {isCur && <span className="text-[10px] text-mute">open</span>}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-mute">
                <span>v{n.version} · {timeAgo(n.updatedAt)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {!isCur && <Button size="sm" onClick={() => onOpen(n)}>Open</Button>}
                {!isCur && <Button size="sm" onClick={() => compare(n)} disabled={busy === 'cmp' + n.id}><GitCompareArrows size={12} /> Compare with open</Button>}
                <Button size="sm" onClick={() => mark(n, !n.final)} disabled={busy === 'final' + n.id} aria-label={n.final ? `Remove final mark from ${baseName(n.path)}` : `Mark ${baseName(n.path)} as final`}><Star size={12} /> {n.final ? 'Unmark final' : 'Mark final'}</Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Button onClick={keep} disabled={busy === 'copy'}><Copy size={13} /> Keep a copy as a new variation</Button>
      {err && <ErrorText>{err}</ErrorText>}
      {cmp && (
        <div className="rounded-lg border border-line bg-bg2 p-3" data-testid="variation-diff">
          <div className="mb-2 flex justify-between gap-2 text-xs text-mute"><span className="truncate">{baseName(cmp.a.path)} to {baseName(cmp.b.path)}</span><button onClick={() => setCmp(null)} className="hover:text-ink">Close</button></div>
          <div className="max-h-72 overflow-auto whitespace-pre-wrap text-[13px] leading-relaxed">
            {cmp.words.map((w, i) => w.tag === 'equal' ? <span key={i}>{w.text}</span> : <span key={i} className={w.tag === 'insert' ? 'bg-ok/30 text-ok2' : 'bg-bad/25 text-bad line-through'}>{w.text}</span>)}
          </div>
          <p className="mt-2 text-[11px] text-mute">Green is only in {baseName(cmp.b.path)}, red is only in {baseName(cmp.a.path)}.</p>
        </div>
      )}
    </div>
  );
}
