'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { CloudIcon, LoaderIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { LibraryCollection } from '@/lib/transcript-cleaner/library';
import { useTranscriptStore } from './store';

const key = (c: Pick<LibraryCollection, 'space' | 'collection'>) => `${c.space}/${c.collection}`;

/**
 * The Songs collections the account can open in the Cloud Library (a collection with a transcript slot), by space, to
 * pick one: to open its songs (Open library), or to compare a folder's songs with it. Read when it opens.
 */
export function LibraryPicker({
  children,
  title,
  onPick,
  current,
  extra,
  align = 'start',
}: {
  children: ReactNode;
  title: string;
  onPick: (c: LibraryCollection) => void;
  current?: Pick<LibraryCollection, 'space' | 'collection'> | null;
  /** More choices under the list (e.g. stop comparing). */
  extra?: (close: () => void) => ReactNode;
  align?: 'start' | 'center' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const collections = useTranscriptStore(s => s.collections);
  const error = useTranscriptStore(s => s.collectionsError);
  const load = useTranscriptStore(s => s.loadCollections);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || collections) return;
    setBusy(true);
    load()
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [open, collections, load]);

  const reload = () => {
    setBusy(true);
    load(true)
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  const bySpace = new Map<string, LibraryCollection[]>();
  for (const c of collections ?? []) bySpace.set(c.spaceName, [...(bySpace.get(c.spaceName) ?? []), c]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-80 p-0">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <CloudIcon className="size-4 text-sky-400" />
          <div className="min-w-0 flex-1 text-xs font-semibold">{title}</div>
          <Button variant="ghost" size="sm" className="h-6 px-1.5" onClick={reload} disabled={busy} title="Read the list again">
            <RefreshCwIcon className={cn('size-3.5', busy && 'animate-spin')} />
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto p-1">
          {busy && !collections && (
            <div className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
              <LoaderIcon className="size-3.5 animate-spin" /> Reading your spaces
            </div>
          )}
          {error && !collections && <div className="p-2 text-xs text-destructive">{error}</div>}
          {collections && !collections.length && (
            <div className="p-2 text-xs text-muted-foreground">No Songs collection with transcripts in your spaces, or shared with them, yet.</div>
          )}
          {[...bySpace.entries()].map(([space, list]) => (
            <div key={space} className="py-1">
              <div className="px-2 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{space}</div>
              {list.map(c => (
                <button
                  key={key(c)}
                  onClick={() => {
                    setOpen(false);
                    onPick(c);
                  }}
                  className={cn('flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left hover:bg-muted/60', current && key(current) === key(c) && 'bg-secondary')}
                >
                  <span className="min-w-0 flex-1 truncate text-xs">{c.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {c.entries} {c.entries === 1 ? 'entry' : 'entries'}
                    {c.sharedBy ? ` · shared by ${c.sharedBy}` : ''}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
        {extra && <div className="border-t p-1">{extra(() => setOpen(false))}</div>}
      </PopoverContent>
    </Popover>
  );
}
