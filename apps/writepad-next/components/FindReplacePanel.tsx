'use client';
import { useRef, useState } from 'react';
import { CaseSensitive } from 'lucide-react';
import { api, ApiError } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { Button, ErrorText, Input, cx } from './ui';

interface DocHit { nodeId: string; path: string; count: number; status: 'preview' | 'changed' | 'conflict' | 'too_large' | 'failed'; samples: { line: number; before: string; after: string }[] }
interface Result { applied: boolean; totalMatches: number; truncated: boolean; documents: DocHit[] }

/**
 * Find and replace across the whole project. "Find all" only looks; "Replace all" writes every document through the
 * normal save (so each one gets a history entry you can restore) and says which ones it could not change.
 */
export function FindReplacePanel({ projectId, nodes, flush, reload, onOpen, onApplied }: {
  projectId: string; nodes: NodeMeta[]; flush: () => Promise<void>; reload: () => void; onOpen: (n: NodeMeta) => void; onApplied: (changedIds: string[]) => void;
}) {
  const [find, setFind] = useState(''); const [rep, setRep] = useState('');
  const [aa, setAa] = useState(false); const [word, setWord] = useState(false);
  const [res, setRes] = useState<Result | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const seq = useRef(0);

  const run = async (apply: boolean) => {
    if (!find) return;
    const mine = ++seq.current; setBusy(true); setErr(''); setConfirm(false);
    try {
      if (apply) await flush(); // what is on the page is saved first, so it is replaced too
      const r = await api<Result>('POST', `/api/projects/${projectId}/replace`, { find, replace: rep, caseSensitive: aa, wholeWord: word, apply });
      if (mine !== seq.current) return;
      setRes(r);
      if (apply) { reload(); onApplied(r.documents.filter((d) => d.status === 'changed').map((d) => d.nodeId)); }
    } catch (e) { if (mine === seq.current) setErr(e instanceof ApiError ? e.message : 'Something went wrong'); }
    finally { if (mine === seq.current) setBusy(false); }
  };
  const changed = (res?.documents ?? []).filter((d) => d.status === 'changed').length;
  const skipped = (res?.documents ?? []).filter((d) => d.status !== 'changed' && d.status !== 'preview');
  const reason = { conflict: 'changed while replacing', too_large: 'would become too large', failed: 'could not be saved' } as const;
  const toggle = (on: boolean, set: (v: boolean) => void, label: string, icon: React.ReactNode, id: string) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} data-testid={id} onClick={() => { set(!on); setRes(null); setConfirm(false); }}
      className={cx('grid h-7 w-7 place-items-center rounded-md border', on ? 'border-accent bg-soft text-ink' : 'border-transparent text-mute hover:bg-hover hover:text-ink')}>{icon}</button>
  );

  return (
    <div className="space-y-2.5 p-3 text-sm" data-testid="find-panel">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(false); }}>
        <div className="flex items-center gap-1">
          <Input aria-label="Find" placeholder="Find in all documents" value={find} maxLength={200} autoFocus data-testid="find-input" onChange={(e) => { setFind(e.target.value); setRes(null); setConfirm(false); }} />
          {toggle(aa, setAa, 'Match case', <CaseSensitive size={15} />, 'find-case')}
          {toggle(word, setWord, 'Whole word', <span aria-hidden className="text-[11px] font-bold underline decoration-1 underline-offset-2">ab</span>, 'find-word')}
        </div>
        <Input aria-label="Replace with" placeholder="Replace with" value={rep} maxLength={2000} data-testid="replace-input" onChange={(e) => { setRep(e.target.value); setConfirm(false); }} />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={!find || busy} data-testid="find-all">Find all</Button>
          {!confirm
            ? <Button type="button" size="sm" variant="primary" disabled={!find || busy || !res || res.applied || res.totalMatches === 0} onClick={() => setConfirm(true)} data-testid="replace-all">Replace all</Button>
            : <Button type="button" size="sm" variant="danger" disabled={busy} onClick={() => void run(true)} data-testid="replace-confirm">Replace {res?.totalMatches} in {res?.documents.length} document{res?.documents.length === 1 ? '' : 's'}?</Button>}
        </div>
      </form>
      <p className="text-[11px] leading-snug text-faint">Matches the exact text (not a pattern). Every changed document keeps its earlier version in History.</p>
      <ErrorText>{err}</ErrorText>
      {res && (
        <div data-testid="find-results" aria-live="polite">
          <p className="mb-1.5 text-xs font-medium" data-testid="find-summary">
            {res.applied ? `Replaced ${res.totalMatches} in ${changed} document${changed === 1 ? '' : 's'}.` : res.totalMatches === 0 ? 'No matches.' : `${res.totalMatches} match${res.totalMatches === 1 ? '' : 'es'} in ${res.documents.length} document${res.documents.length === 1 ? '' : 's'}${res.truncated ? ' (showing the first ones: narrow the search)' : ''}`}
          </p>
          {skipped.length > 0 && <p className="mb-1.5 text-xs text-bad" role="alert">{skipped.length} not changed: {skipped.map((d) => `${d.path} (${reason[d.status as keyof typeof reason]})`).join(', ')}</p>}
          <ul className="space-y-1.5">
            {res.documents.map((d) => (
              <li key={d.nodeId} className="rounded-md border border-line bg-panel px-2 py-1.5" data-testid="find-hit">
                <button type="button" className="flex w-full items-center justify-between gap-2 text-left text-[13px] font-medium hover:underline"
                  onClick={() => { const n = nodes.find((x) => x.id === d.nodeId); if (n) onOpen(n); }}><span className="truncate">{d.path}</span><span className="shrink-0 text-xs text-mute">{d.count}</span></button>
                {!res.applied && d.samples.map((s) => (
                  <div key={s.line} className="mt-1 text-[11px] leading-snug"><span className="text-faint">{s.line}</span> <span className="break-words text-mute line-through decoration-bad/60">{s.before}</span><br /><span className="break-words text-ink">{s.after}</span></div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
