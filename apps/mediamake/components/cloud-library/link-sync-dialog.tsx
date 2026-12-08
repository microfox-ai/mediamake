'use client';

import * as React from 'react';
import { CheckIcon, CircleAlertIcon, Loader2Icon, MinusIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Applied, Planned, SyncStatus } from '@/lib/cloud-library/link-run';
import { syncAsk, type PlatformTrack } from '@/lib/cloud-library/link-sync';
import { dayText, dollars, type CollectionView, type SpaceView } from '@/lib/cloud-library/view';
import { libraryApi, type SyncRead } from './api';

/**
 * Sync links, on a songs collection's Config tab: each platform the config lists is read for the
 * artist's songs (a card a platform), then the dialog shows what would be saved (the links songs
 * gain, the songs that are not here yet) and saves on the person's word. Nothing is saved before.
 * lib/cloud-library/link-run has the steps.
 */

type Platform = SyncStatus['platforms'][number];
type Step = 'ready' | 'reading' | 'planned' | 'saved';
/** A tab's list scrolls inside the dialog, so the question and Save stay in view. */
const PANE = 'mt-3 max-h-[50vh] overflow-y-auto pr-1';
const READS: Record<Platform['reads'], string> = { direct: 'Read by code', claude: 'Read by Claude', none: 'No song pages' };

/** Runs `work` over `list`, a few at a time. */
async function pool<T>(list: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => {
    while (next < list.length) await work(list[next++]);
  }));
}

function PlatformCard({ platform, read, reading }: { platform: Platform; read?: SyncRead; reading: boolean }) {
  const found = read?.tracks.length ?? 0;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{platform.name}</span>
        {reading && !read && platform.reads !== 'none' && <Loader2Icon className="size-4 animate-spin text-muted-foreground" aria-label="Reading" />}
        {read && !read.error && <CheckIcon className="size-4 text-emerald-600" aria-hidden />}
        {read?.error && platform.reads !== 'none' && <CircleAlertIcon className="size-4 text-amber-600" aria-hidden />}
        {platform.reads === 'none' && <MinusIcon className="size-4 text-muted-foreground" aria-hidden />}
      </div>
      <Badge variant={platform.reads === 'claude' ? 'secondary' : 'outline'} className="font-normal">
        {read && read.by !== 'none' && platform.reads !== 'none' ? (read.by === 'claude' ? READS.claude : READS.direct) : READS[platform.reads]}
      </Badge>
      <p className="text-xs text-muted-foreground">
        {read ? (read.error ?? (found ? `${found} ${found === 1 ? 'song page' : 'song pages'} found` : (read.note ?? 'Nothing found'))) : platform.how}
      </p>
      {read && !read.error && found > 0 && read.note && <p className="text-xs text-muted-foreground">{read.note}</p>}
    </div>
  );
}

export function LinkSyncDialog({ open, onClose, space, collection, onSaved, onEditConfig }: { open: boolean; onClose: () => void; space: SpaceView; collection: CollectionView; onSaved: () => void; onEditConfig?: () => void }) {
  const [status, setStatus] = React.useState<SyncStatus | null>(null);
  const [problem, setProblem] = React.useState('');
  const [step, setStep] = React.useState<Step>('ready');
  const [reads, setReads] = React.useState<Record<string, SyncRead>>({});
  const [planned, setPlanned] = React.useState<Omit<Planned, 'spend'> | null>(null);
  const [withSongs, setWithSongs] = React.useState(true);
  const [busy, setBusy] = React.useState('');
  const [saved, setSaved] = React.useState<Applied | null>(null);
  const run = React.useRef(0);

  React.useEffect(() => {
    if (!open) return;
    run.current += 1;
    setStatus(null);
    setProblem('');
    setStep('ready');
    setReads({});
    setPlanned(null);
    setSaved(null);
    setWithSongs(true);
    setBusy('');
    const mine = run.current;
    libraryApi
      .syncStatus(space.id, collection.slug)
      .then(answer => mine === run.current && setStatus(answer))
      .catch(error => mine === run.current && setProblem(error instanceof Error ? error.message : String(error)));
    // read again each time it opens
  }, [open, space.id, collection.slug]);

  const platforms = status?.platforms ?? [];
  const readable = platforms.filter(platform => platform.reads !== 'none');
  const byClaude = readable.filter(platform => platform.reads === 'claude').length;

  const sync = async () => {
    if (!status) return;
    const mine = run.current;
    setStep('reading');
    setReads({});
    const got: Record<string, SyncRead> = {};
    const read = async (platform: Platform, titles: string[]) => {
      let answer: SyncRead;
      try {
        answer = await libraryApi.syncRead(space.id, collection.slug, platform.id, titles);
      } catch (error) {
        answer = { platform: platform.id, name: platform.name, by: 'none', tracks: [], error: error instanceof Error ? error.message : String(error) };
      }
      if (mine !== run.current) return;
      got[platform.id] = answer;
      setReads({ ...got });
    };
    try {
      for (const platform of platforms.filter(item => item.reads === 'none')) got[platform.id] = { platform: platform.id, name: platform.name, by: 'none', tracks: [], error: platform.how };
      setReads({ ...got });
      // the platforms code reads come first: the songs they list are what Claude is asked to find on the others
      await pool(readable.filter(platform => platform.reads === 'direct'), 4, platform => read(platform, []));
      const titles = [...new Set(Object.values(got).flatMap(answer => answer.tracks.filter(track => !track.linkOnly).map(track => track.title)))];
      await pool(readable.filter(platform => platform.reads === 'claude'), 3, platform => read(platform, titles));
      if (mine !== run.current) return;
      setBusy('Working out what is new');
      const tracks: PlatformTrack[] = Object.values(got).flatMap(answer => answer.tracks);
      const plan = await libraryApi.syncPlan(space.id, collection.slug, tracks, lines(got));
      if (mine !== run.current) return;
      setPlanned(plan);
      setStep('planned');
      if (plan.nothing) onSaved();
    } catch (error) {
      if (mine !== run.current) return;
      toast.error(error instanceof Error ? error.message : String(error));
      setStep('ready');
    } finally {
      if (mine === run.current) setBusy('');
    }
  };

  const plan = planned ? { ...planned.plan, songs: withSongs ? planned.plan.songs : [] } : null;
  const nothing = !plan || (!plan.changes.length && !plan.songs.length);
  const ask = plan && status ? syncAsk(plan, { collection: collection.name, space: space.name }) : '';

  const save = async () => {
    if (!plan || nothing) return;
    setBusy('Saving');
    try {
      const done = await libraryApi.syncApply(space.id, collection.slug, plan, lines(reads));
      setSaved(done);
      setStep('saved');
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy('');
    }
  };

  const working = step === 'reading' || !!busy;
  const done = Object.keys(reads).length;

  return (
    <Dialog open={open} onOpenChange={next => !next && !working && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-3xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Sync store links</DialogTitle>
          <DialogDescription>
            {status?.artist ? `Reads each platform for ${status.artist}’s songs.` : 'Reads each platform for the artist’s songs.'} A song here gets the links it lacks, and a song that is not here yet is added. Nothing is saved until you say so.
          </DialogDescription>
        </DialogHeader>

        {problem && <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{problem}</p>}
        {!status && !problem && <p className="py-6 text-center text-sm text-muted-foreground">Opening it</p>}

        {status && !platforms.length && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground">This collection lists no platform yet. Add the artist’s page on each store to its config, under Artist store links.</p>
            {onEditConfig && (
              <Button size="sm" onClick={onEditConfig}>
                Edit config
              </Button>
            )}
          </div>
        )}

        {status && platforms.length > 0 && step !== 'planned' && step !== 'saved' && (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {platforms.map(platform => (
                <PlatformCard key={platform.id} platform={platform} read={reads[platform.id]} reading={step === 'reading'} />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {step === 'reading'
                ? (busy || `Reading the platforms: ${done} of ${platforms.length}`)
                : [
                    status.last ? `Last synced ${dayText(status.last.at)}: ${status.last.links} links and ${status.last.songs} new songs.` : 'Not synced yet.',
                    byClaude ? (status.claude.on ? `Claude reads ${byClaude} of these with web search: ${dollars(status.claude.left)} of this month is left.` : (status.claude.off ?? '')) : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
            </p>
          </div>
        )}

        {step === 'planned' && planned && plan && (
          <Tabs defaultValue={planned.plan.changes.length ? 'links' : planned.plan.songs.length ? 'songs' : 'platforms'}>
            <TabsList className="max-w-full justify-start overflow-x-auto [&>*]:flex-none">
              <TabsTrigger value="links">New links ({planned.plan.changes.reduce((sum, change) => sum + change.add.length, 0)})</TabsTrigger>
              <TabsTrigger value="songs">New songs ({planned.plan.songs.length})</TabsTrigger>
              <TabsTrigger value="platforms">Platforms ({platforms.length})</TabsTrigger>
              {planned.plan.notes.length > 0 && <TabsTrigger value="notes">Notes ({planned.plan.notes.length})</TabsTrigger>}
            </TabsList>
            <TabsContent value="links" className={PANE}>
              {planned.plan.changes.length ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {planned.plan.changes.map(change => (
                    <div key={change.slug} className="min-w-0 rounded-xl border bg-card p-3">
                      <p className="truncate text-sm font-medium">{change.title}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {change.add.map(link => (
                          <Badge key={link.platform} variant="outline" className="font-normal" asChild>
                            <a href={link.url} target="_blank" rel="noreferrer">
                              {link.platform}
                            </a>
                          </Badge>
                        ))}
                        {change.isrc && (
                          <Badge variant="secondary" className="font-normal">
                            ISRC {change.isrc}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Every song here has the links the platforms list.</p>
              )}
            </TabsContent>
            <TabsContent value="songs" className={`${PANE} flex flex-col gap-3`}>
              {planned.plan.songs.length ? (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={withSongs} onCheckedChange={setWithSongs} disabled={!!busy} />
                    Add these {planned.plan.songs.length === 1 ? 'song' : `${planned.plan.songs.length} songs`} to {collection.name}
                  </label>
                  <div className={`grid gap-2 sm:grid-cols-2 ${withSongs ? '' : 'opacity-50'}`}>
                    {planned.plan.songs.map(song => (
                      <div key={`${song.title}-${String(song.fields.isrc ?? '')}`} className="min-w-0 rounded-xl border bg-card p-3">
                        <p className="truncate text-sm font-medium">{song.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{[song.fields.releaseDate && `Released ${String(song.fields.releaseDate)}`, song.fields.isrc && `ISRC ${String(song.fields.isrc)}`].filter(Boolean).join(' · ') || 'No release date or ISRC given'}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {song.links.map(link => (
                            <Badge key={link.platform} variant="outline" className="font-normal" asChild>
                              <a href={link.url} target="_blank" rel="noreferrer">
                                {link.platform}
                              </a>
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">The platforms list no song that is not here.</p>
              )}
            </TabsContent>
            <TabsContent value="platforms" className={PANE}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {platforms.map(platform => (
                  <PlatformCard key={platform.id} platform={platform} read={reads[platform.id]} reading={false} />
                ))}
              </div>
            </TabsContent>
            {planned.plan.notes.length > 0 && (
              <TabsContent value="notes" className={PANE}>
                <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                  {planned.plan.notes.map(note => (
                    <li key={note} className="rounded-xl border bg-card p-3">
                      {note}
                    </li>
                  ))}
                </ul>
              </TabsContent>
            )}
          </Tabs>
        )}

        {step === 'saved' && saved && (
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CheckIcon className="size-4 text-emerald-600" aria-hidden />
              Added {saved.links} {saved.links === 1 ? 'store link' : 'store links'} and {saved.songs} new {saved.songs === 1 ? 'song' : 'songs'}.
            </p>
            {saved.failed.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {saved.failed.map(line => (
                  <li key={line}>Not saved: {line}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {step === 'planned' && (busy || ask) && <p className="text-sm text-muted-foreground">{busy || ask}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={working}>
            {step === 'saved' || (step === 'planned' && nothing) ? 'Close' : 'Cancel'}
          </Button>
          {status && platforms.length > 0 && (step === 'ready' || step === 'reading') && (
            <Button onClick={() => void sync()} disabled={working || !readable.length}>
              {working ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />} Sync now
            </Button>
          )}
          {step === 'planned' && !nothing && (
            <Button onClick={() => void save()} disabled={!!busy}>
              {busy && <Loader2Icon className="animate-spin" />} Save
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the collection keeps of each read: how it was read and why not, never its songs. */
const lines = (reads: Record<string, SyncRead>) => Object.values(reads).map(({ platform, name, by, error }) => ({ platform, name, by, ...(error && { error }) }));
