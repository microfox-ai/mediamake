'use client';

import Link from 'next/link';
import { CheckIcon, Loader2Icon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { signedOutLinks } from '@/lib/app-shell/item-shell';
import { COUNTED, type SongRow, type Trouble } from './library-song-store';
import { useTypokinetics } from './store';
import { librarySong, useLibrarySong } from './use-library-song';

/*
 * "A Library song": the songs with a transcript in every space the account can open, grouped by space
 * when there are several, searched as the person types. A pick reads the song's transcript and asks for
 * its sound and release artwork, and the dialog closes once it plays. Every name here is the Library's
 * text, shown as text.
 */

function Said({ trouble, onAgain }: { trouble: Trouble; onAgain: () => void }) {
  const signIn = typeof window === 'undefined' ? '/login' : signedOutLinks(`${window.location.pathname}${window.location.search}`).signIn;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="alert">
      <span className="min-w-0 flex-1">{trouble.message}</span>
      {trouble.again && (
        <Button variant="outline" size="sm" className="h-8" onClick={onAgain}>
          <RefreshCwIcon className="size-3.5" /> Try again
        </Button>
      )}
      {trouble.signIn && (
        <Button asChild variant="outline" size="sm" className="h-8">
          <a href={signIn}>Sign in</a>
        </Button>
      )}
    </div>
  );
}

function SongItem({ row }: { row: SongRow }) {
  const key = `${row.space}/${row.ref}`;
  const picking = useLibrarySong(s => s.picking === key);
  const playing = useTypokinetics(s => s.picked.kind === 'library' && s.picked.space === row.space && s.picked.ref === row.ref);
  return (
    <CommandItem value={key} onSelect={() => void librarySong.getState().pick(row)} className="min-h-9 items-start gap-2 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{row.title}</span>
        <span className="truncate text-xs text-muted-foreground">{[row.line, !row.sound && 'no sound'].filter(Boolean).join(' · ') || 'A song'}</span>
      </div>
      {picking ? (
        <Loader2Icon className="mt-0.5 size-4 animate-spin" aria-label="Opening" />
      ) : (
        playing && <CheckIcon className="mt-0.5 size-4" aria-label="Playing" />
      )}
    </CommandItem>
  );
}

/** A line of small grey text inside the list. */
function Quiet({ children }: { children: React.ReactNode }) {
  return <div className="p-3 text-xs text-muted-foreground">{children}</div>;
}

function Songs() {
  const groups = useLibrarySong(s => s.groups);
  const shown = useLibrarySong(s => s.shown);
  const loading = useLibrarySong(s => s.loading);
  const collections = useLibrarySong(s => s.collections);
  const { retry } = librarySong.getState();

  if (!groups) {
    return (
      <Quiet>
        <span className="flex items-center gap-2">
          <Loader2Icon className="size-3.5 animate-spin" /> Reading your Library…
        </span>
      </Quiet>
    );
  }
  if (!collections?.length || (!shown && groups.every(g => !g.rows.length && !g.problem))) {
    return (
      <div className="flex flex-col items-start gap-2 p-3 text-xs text-muted-foreground">
        <span>Your Library has no song with a transcript yet. Add one to a Songs collection to play it here.</span>
        <Button asChild variant="outline" size="sm" className="h-8">
          <Link href="/app/library">Open the Library</Link>
        </Button>
      </div>
    );
  }
  const several = groups.length > 1;
  const none = groups.every(g => !g.rows.length && !g.problem);
  return (
    <>
      {loading && (
        <Quiet>
          <span className="flex items-center gap-2">
            <Loader2Icon className="size-3.5 animate-spin" /> Searching…
          </span>
        </Quiet>
      )}
      {none && !loading && <Quiet>No song with a transcript matches &ldquo;{shown}&rdquo;.</Quiet>}
      {groups.map(g => {
        const items = (
          <>
            {g.problem && (
              <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1">{g.problem}</span>
                <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={retry}>
                  Try again
                </Button>
              </div>
            )}
            {g.rows.map(row => (
              <SongItem key={row.ref} row={row} />
            ))}
          </>
        );
        const key = `${g.space}/${g.collection}`;
        return several ? (
          <CommandGroup key={key} heading={g.spaceName}>
            {items}
          </CommandGroup>
        ) : (
          <div key={key} className="p-1">
            {items}
          </div>
        );
      })}
    </>
  );
}

export function LibrarySongDialog() {
  const open = useLibrarySong(s => s.open);
  const query = useLibrarySong(s => s.query);
  const problem = useLibrarySong(s => s.problem);
  const pickProblem = useLibrarySong(s => s.pickProblem);
  const { setOpen, type, retry } = librarySong.getState();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Pick a Library song</DialogTitle>
          <DialogDescription>The songs in your Library that have a transcript. One plays with its sound and release artwork, on this page only.</DialogDescription>
        </DialogHeader>
        {problem ? (
          <Said trouble={problem} onAgain={retry} />
        ) : (
          <Command shouldFilter={false} className="rounded-xl border" loop>
            <CommandInput value={query} onValueChange={type} placeholder="Search your songs" aria-label="Search your Library's songs" />
            <CommandList className="max-h-72">
              <Songs />
            </CommandList>
          </Command>
        )}
        {/* a pick that failed is tried again by picking the song again */}
        {pickProblem && <Said trouble={{ ...pickProblem, again: false }} onAgain={() => undefined} />}
        <p className="text-xs text-muted-foreground">{COUNTED}</p>
      </DialogContent>
    </Dialog>
  );
}
