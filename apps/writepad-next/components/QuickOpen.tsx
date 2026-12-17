'use client';
import { CornerDownLeft, FileText, Search, Terminal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { baseName } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';
import { Dialog, Kbd, cx } from './ui';

export interface Command { id: string; title: string; hint?: string; keys?: string; icon: React.ReactNode; run: () => void; when?: boolean }

/** Whether `text` contains the letters of `q` in order (a forgiving match for command names). */
export const fuzzy = (q: string, text: string) => { let i = 0; const t = text.toLowerCase(); for (const c of q.toLowerCase()) { i = t.indexOf(c, i); if (i < 0) return false; i++; } return true; };

/**
 * One box for two jobs, like an editor's palette: type to find a document, or start with ">" (or open it with Ctrl+Shift+P)
 * to run a command. With nothing typed it lists the documents you opened most recently.
 */
export function QuickOpen({ nodes, recent, commands, startWithCommands, onPick, onClose }: { nodes: NodeMeta[]; recent: string[]; commands: Command[]; startWithCommands: boolean; onPick: (n: NodeMeta) => void; onClose: () => void }) {
  const [q, setQ] = useState(startWithCommands ? '> ' : ''); const [i, setI] = useState(0);
  const cmdMode = q.startsWith('>'); const term = (cmdMode ? q.slice(1) : q).trim();
  const docs = useMemo(() => {
    if (cmdMode) return [];
    if (!term) return recent.map((id) => nodes.find((n) => n.id === id)).filter((n): n is NodeMeta => !!n).slice(0, 8);
    return nodes.filter((n) => n.path.toLowerCase().includes(term.toLowerCase())).slice(0, 12);
  }, [cmdMode, term, nodes, recent]);
  const cmds = useMemo(() => (cmdMode ? commands.filter((c) => c.when !== false && fuzzy(term, c.title)) : []), [cmdMode, term, commands]);
  const count = cmdMode ? cmds.length : docs.length;
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => { listRef.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' }); }, [i, q]);
  const choose = (k: number) => { if (cmdMode) { const c = cmds[k]; if (c) { onClose(); c.run(); } } else if (docs[k]) onPick(docs[k]); };
  return (
    <Dialog title="Go to document" onClose={onClose}>
      <div className="-m-4">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          {cmdMode ? <Terminal size={15} className="shrink-0 text-accent" /> : <Search size={15} className="shrink-0 text-faint" />}
          <input aria-label="Document name" autoFocus placeholder={cmdMode ? 'Run a command...' : 'Go to a document, or type > for commands'} value={q} style={{ outline: 'none', boxShadow: 'none' }} className="w-full bg-transparent text-[14px] placeholder:text-faint" onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, count - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); } else if (e.key === 'Enter' && count) { e.preventDefault(); choose(i); } }} />
        </div>
        {!cmdMode && !term && docs.length > 0 && <div className="wp-eyebrow px-4 pb-0.5 pt-2.5">Recent</div>}
        <ul ref={listRef} className="max-h-72 overflow-auto p-1.5">
          {cmdMode ? cmds.map((c, k) => (
            <li key={c.id}><button data-sel={k === i} data-testid="command" onMouseMove={() => setI(k)} onClick={() => choose(k)} className={cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px]', k === i ? 'bg-soft' : 'hover:bg-hover')}>
              <span className={cx('grid h-5 w-5 shrink-0 place-items-center', k === i ? 'text-accent' : 'text-faint')}>{c.icon}</span><span className="font-medium">{c.title}</span>{c.hint && <span className="min-w-0 truncate text-xs text-mute">{c.hint}</span>}
              {c.keys && <span className="ml-auto flex shrink-0 gap-1">{c.keys.split(' ').map((x) => <Kbd key={x}>{x}</Kbd>)}</span>}
            </button></li>
          )) : docs.map((n, k) => {
            const name = baseName(n.path); const dir = n.path.slice(0, n.path.length - name.length).replace(/\/$/, '');
            return (
              <li key={n.id}><button data-sel={k === i} onMouseMove={() => setI(k)} className={cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px]', k === i ? 'bg-soft' : 'hover:bg-hover')} onClick={() => onPick(n)}>
                <FileText size={14} className={cx('shrink-0', k === i ? 'text-accent' : 'text-faint')} /><span className="shrink-0 font-medium">{name}</span>{dir && <span className="min-w-0 truncate text-xs text-mute">{dir}</span>}{k === i && <span className="ml-auto shrink-0 text-faint"><CornerDownLeft size={12} /></span>}
              </button></li>
            );
          })}
          {count === 0 && <li className="px-3 py-6 text-center text-[13px] text-mute">{cmdMode ? `No command matches "${term}".` : term ? `No document matches "${term}".` : 'Nothing opened yet. Type to search your documents.'}</li>}
        </ul>
        <div className="flex items-center gap-3 border-t border-line bg-bg2 px-4 py-2 text-[11px] text-mute"><span><Kbd>Up</Kbd> <Kbd>Down</Kbd> move</span><span><Kbd>Enter</Kbd> {cmdMode ? 'run' : 'open'}</span><span><Kbd>Esc</Kbd> close</span><span className="ml-auto">{cmdMode ? 'Delete > to find documents' : <>Type <Kbd>&gt;</Kbd> for commands</>}</span></div>
      </div>
    </Dialog>
  );
}
