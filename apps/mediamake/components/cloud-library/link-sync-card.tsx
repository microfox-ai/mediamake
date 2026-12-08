'use client';

import * as React from 'react';
import { Loader2Icon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AUTO_EVERY, AUTO_LABEL, NEW_RELEASE_DAYS, autoAsk, type AutoEvery } from '@/lib/cloud-library/link-auto';
import type { SyncStatus } from '@/lib/cloud-library/link-run';
import { dayText, type CollectionView, type SpaceView } from '@/lib/cloud-library/view';
import { libraryApi } from './api';

/**
 * The Store links card of a songs collection's Config tab: when its links were last synced, the
 * Sync links button, and whether the sync goes on by itself (off, every day or every week). The
 * owner of the space and its admins change that, after a first sync a person looked at; switching
 * it on shows the one sentence they agree to. lib/cloud-library/link-auto has the rules.
 */

const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/** A time in the reader's own zone, written as the page writes its days: `9 Dec, 10:37`. */
const whenText = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function LinkSyncCard({ space, collection, maySync, refresh, onSync }: { space: SpaceView; collection: CollectionView; maySync: boolean; refresh: number; onSync: () => void }) {
  const [status, setStatus] = React.useState<SyncStatus | null>(null);
  const [failed, setFailed] = React.useState('');
  const [asking, setAsking] = React.useState<AutoEvery | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    libraryApi
      .syncStatus(space.id, collection.slug)
      .then(next => live && (setStatus(next), setFailed('')))
      .catch(error => live && setFailed(error instanceof Error ? error.message : 'Could not read it'));
    return () => {
      live = false;
    };
  }, [space.id, collection.slug, refresh]);

  const set = async (every: AutoEvery | 'off') => {
    setBusy(true);
    try {
      const done = await libraryApi.syncAuto(space.id, collection.slug, every);
      setStatus(now => (now ? { ...now, auto: done.auto, autoReady: done.autoReady } : now));
      toast.success(every === 'off' ? 'It no longer syncs by itself' : `It syncs by itself every ${every}`);
      setAsking(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change it');
    } finally {
      setBusy(false);
    }
  };

  const last = status?.last;
  const auto = status?.auto;
  const every = auto?.every ?? 'off';
  const due = auto ? new Date(auto.next).getTime() <= Date.now() : false;
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-sm font-semibold">Store links</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {failed || (!status ? 'Reading…' : last ? `Last synced ${dayText(last.at)}${last.auto ? ', by itself' : ''}: ${many(last.links, 'link')} and ${many(last.songs, 'new song')}.` : 'Not synced yet.')}
          </p>
        </div>
        {maySync && (
          <Button size="sm" variant="outline" onClick={onSync}>
            <RefreshCwIcon /> Sync links
          </Button>
        )}
      </div>

      {status && (
        <div className="mt-3 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-start sm:gap-4">
          <span className="w-44 shrink-0 pt-1.5 text-sm text-muted-foreground" id="sync-by-itself">
            Sync by itself
          </span>
          <div className="min-w-0 flex-1">
            {status.mayAuto ? (
              <Select value={every} disabled={busy || (!last && !auto)} onValueChange={value => (value === 'off' ? void set('off') : value !== every && setAsking(value as AutoEvery))}>
                <SelectTrigger className="h-8 w-40" aria-labelledby="sync-by-itself">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="off">{AUTO_LABEL.off}</SelectItem>
                  {AUTO_EVERY.map(item => (
                    <SelectItem key={item} value={item}>
                      {AUTO_LABEL[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="pt-1.5 text-sm">{AUTO_LABEL[every]}</p>
            )}
            <p className="mt-1.5 text-xs text-muted-foreground">
              {!status.mayAuto
                ? collection.shared
                  ? `${collection.shared.by} sets this.`
                  : 'The owner and admins of this space set this.'
                : !last && !auto
                  ? 'Sync links once yourself first. After that it can go on by itself.'
                  : auto
                    ? `New releases get the links they lack, and a new release that is not here is added as a song. ${auto.lastAt ? `Last ran ${whenText(auto.lastAt)}. ` : ''}${!status.autoReady ? '' : due ? 'Next run within the hour.' : `Next run about ${whenText(auto.next)}.`}`
                    : 'Off: links are synced only when someone presses Sync links.'}
            </p>
            {auto && !status.autoReady && <p className="mt-1 text-xs text-amber-700 dark:text-amber-500">The schedule is not set up on this deployment yet (CRON_SECRET): it starts running once that is added.</p>}
            {auto?.note && <p className="mt-1 text-xs text-amber-700 dark:text-amber-500">{auto.note}</p>}
          </div>
        </div>
      )}

      <Dialog open={!!asking} onOpenChange={next => !next && !busy && setAsking(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sync by itself</DialogTitle>
            <DialogDescription>{asking ? autoAsk(asking, { collection: collection.name, space: space.name }) : ''}</DialogDescription>
          </DialogHeader>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>Every {asking ?? 'day'}, the platforms in Artist store links are read for new releases (out in the last {NEW_RELEASE_DAYS} days).</li>
            <li>A song gets only the links it lacks. Nothing it holds is replaced.</li>
            <li>The platforms Claude reads are asked once a week, within your monthly amount for syncing.</li>
            <li>Older songs are left alone: Sync links still checks every song when you press it.</li>
          </ul>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => asking && void set(asking)}>
              {busy && <Loader2Icon className="animate-spin" />} Switch on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
