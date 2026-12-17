'use client';
import { Copy, FilePlus, FolderPlus, MoreHorizontal, Pencil, Tag, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { baseName } from '@/lib/client/api';
import type { NodeMeta } from '@/lib/client/types';

export type NodeAction = 'rename' | 'props' | 'delete' | 'duplicate' | 'new-doc' | 'new-folder';

export function NodeMenu({ node, onAction, small }: { node: NodeMeta; onAction: (a: NodeAction) => void; small?: boolean }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const item = 'flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] rounded-md hover:bg-hover';
  const ic = 'shrink-0 text-mute';
  return (
    <div className="relative" ref={ref}>
      <button aria-label={`Actions for ${baseName(node.path)}`} aria-haspopup="menu" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="rounded-md p-1 text-mute hover:bg-hover hover:text-ink"><MoreHorizontal size={small ? 14 : 16} /></button>
      {open && (
        <div role="menu" className="wp-fade absolute right-0 z-30 mt-1 w-56 rounded-lg border border-line bg-panel p-1 [box-shadow:var(--shadow-pop)]" onClick={() => setOpen(false)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
          {node.kind === 'folder' && <><button className={item} onClick={() => onAction('new-doc')}><FilePlus size={14} className={ic} />New document here...</button><button className={item} onClick={() => onAction('new-folder')}><FolderPlus size={14} className={ic} />New folder here...</button><div className="my-1 h-px bg-line" /></>}
          <button className={item} onClick={() => onAction('rename')}><Pencil size={14} className={ic} />Rename or move...</button>
          <button className={item} onClick={() => onAction('props')}><Tag size={14} className={ic} />Type and AI role...</button>
          {node.kind === 'doc' && <button className={item} onClick={() => onAction('duplicate')}><Copy size={14} className={ic} />Duplicate</button>}
          <div className="my-1 h-px bg-line" />
          <button className={`${item} text-bad hover:bg-bad/10`} onClick={() => onAction('delete')}><Trash2 size={14} />Delete...</button>
        </div>
      )}
    </div>
  );
}
