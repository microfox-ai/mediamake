'use client';

import { CloudIcon, ExternalLinkIcon, LoaderIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { entryHref } from './library-client';
import { useTranscriptStore } from './store';

const TITLES = { save: 'Save to the Library', clean: 'Mark it clean in the Library', unclean: 'Take the clean mark off' } as const;
const GO = { save: 'Yes, save it', clean: 'Yes, mark it clean', unclean: 'Yes, take it off' } as const;

/**
 * A change to a song's Library entry, asked before it is made: the Library's own sentence (from a dry run), what the
 * screen writes in words, and what it leaves. Nothing reaches the Library until the person clicks yes.
 */
export function CloudDialog() {
  const ask = useTranscriptStore(s => s.cloud);
  const place = useTranscriptStore(s => s.root?.library ?? null);
  const slug = useTranscriptStore(s => s.song?.entry.library?.slug ?? null);
  const confirm = useTranscriptStore(s => s.confirmCloud);
  const close = useTranscriptStore(s => s.closeCloud);
  const setMarkClean = useTranscriptStore(s => s.setCloudMarkClean);
  const reloadSong = useTranscriptStore(s => s.reloadSong);
  if (!ask) return null;
  const ready = !!ask.body && !ask.busy && !ask.error;
  return (
    <Dialog open onOpenChange={open => !open && close()}>
      <DialogContent className="sm:max-w-lg" showCloseButton={!ask.busy}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CloudIcon className="size-4 text-sky-400" /> {TITLES[ask.kind]}
          </DialogTitle>
          {place && (
            <DialogDescription>
              {place.name} · {place.spaceName} space{place.sharedBy ? ` (shared by ${place.sharedBy})` : ''}
              {slug && (
                <a href={entryHref(place.space, place.collection, slug)} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-sky-400 hover:underline">
                  the entry <ExternalLinkIcon className="size-3" />
                </a>
              )}
            </DialogDescription>
          )}
        </DialogHeader>

        {ask.ask && <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm">{ask.ask}</p>}

        {!!ask.summary?.length && (
          <ul className="list-disc space-y-1 pl-5 text-xs">
            {ask.summary.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {!!ask.notes?.length && (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {ask.notes.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {!!ask.warnings?.length && (
          <ul className="space-y-1 text-xs text-amber-300">
            {ask.warnings.map(line => (
              <li key={line} className="flex gap-1.5">
                <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" /> {line}
              </li>
            ))}
          </ul>
        )}

        {ask.kind === 'save' && (
          <label className="flex items-center gap-2 text-xs">
            <Checkbox checked={ask.markClean} disabled={!!ask.busy} onCheckedChange={v => void setMarkClean(v === true)} />
            Mark the new transcript clean: I went through the whole song and it is right
          </label>
        )}

        {ask.error && (
          <p className="flex gap-1.5 text-xs text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" /> {ask.error}
          </p>
        )}
        {ask.busy && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderIcon className="size-3.5 animate-spin" /> {ask.busy}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={close} disabled={!!ask.busy}>
            {ask.error ? 'Close' : 'Not now'}
          </Button>
          {ask.stale ? (
            <Button
              onClick={() => {
                close();
                void reloadSong();
              }}
            >
              Open it again from the Library
            </Button>
          ) : (
            <Button onClick={() => void confirm()} disabled={!ready}>
              {GO[ask.kind]}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
