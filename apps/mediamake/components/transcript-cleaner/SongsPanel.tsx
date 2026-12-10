'use client';

import { CircleCheckIcon, CloudCheckIcon, CloudDownloadIcon, CloudIcon, CloudOffIcon, CloudUploadIcon, FolderOpenIcon, LoaderIcon, MusicIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Hint } from '@/components/revisions/keyboard';
import { cn } from '@/lib/utils';
import { songName, SYNC_LABELS, type SyncInfo, type SyncState } from '@/lib/transcript-cleaner/library';
import type { SongEntry } from '@/lib/transcript-cleaner/types';
import { LibraryPicker } from './LibraryPicker';
import { useTranscriptStore } from './store';

const SYNC_ICONS: Record<SyncState, { icon: typeof CloudIcon; className: string }> = {
  same: { icon: CloudCheckIcon, className: 'text-sky-400' },
  changed: { icon: CloudUploadIcon, className: 'text-amber-300' },
  'library-newer': { icon: CloudDownloadIcon, className: 'text-violet-300' },
  'no-transcript': { icon: CloudIcon, className: 'text-muted-foreground' },
  'not-in-library': { icon: CloudOffIcon, className: 'text-muted-foreground/60' },
};

/** A folder song's transcript against its Songs entry, as an icon with its meaning on hover. */
function SyncMark({ info }: { info: SyncInfo }) {
  const { icon: Icon, className } = SYNC_ICONS[info.state];
  const label = [SYNC_LABELS[info.state], info.entry && `(${info.entry.title})`, info.cloudClean && '· marked clean there'].filter(Boolean).join(' ');
  return (
    <span title={label} className="mt-0.5 shrink-0">
      <Icon className={cn('size-3.5', className)} aria-label={label} />
    </span>
  );
}

/** The folder's songs against a Songs collection: which one, how many are in sync, and changing or refreshing it. */
function SyncStrip() {
  const sync = useTranscriptStore(s => s.sync);
  const compareWith = useTranscriptStore(s => s.compareWith);
  const refresh = useTranscriptStore(s => s.refreshSync);
  if (!sync) return null;
  const counts: Partial<Record<SyncState, number>> = {};
  for (const info of Object.values(sync.bySong)) counts[info.state] = (counts[info.state] ?? 0) + 1;
  const parts = (['same', 'changed', 'library-newer', 'no-transcript', 'not-in-library'] as SyncState[])
    .filter(state => counts[state])
    .map(state => {
      const { icon: Icon, className } = SYNC_ICONS[state];
      return (
        <span key={state} title={SYNC_LABELS[state]} className="inline-flex items-center gap-0.5">
          <Icon className={cn('size-3', className)} />
          {counts[state]}
        </span>
      );
    });
  return (
    <div className="flex items-center gap-1 border-b px-2 py-1">
      <LibraryPicker
        title="Compare this folder with"
        current={sync.with}
        onPick={c => void compareWith(c)}
        extra={close =>
          sync.with && (
            <button
              className="w-full rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted/60"
              onClick={() => {
                close();
                void compareWith(null);
              }}
            >
              Don’t compare this folder
            </button>
          )
        }
      >
        <button className="min-w-0 flex-1 text-left" title="Compare the transcripts here with a Songs collection in the Library (by their SHA-256)">
          <div className="flex items-center gap-1 truncate text-[10px] text-muted-foreground">
            <CloudIcon className="size-3 shrink-0" />
            {sync.with ? <span className="truncate">Library: {sync.with.name} · {sync.with.spaceName}</span> : sync.checking ? 'Finding its Songs collection…' : 'Compare with the Library'}
          </div>
          {sync.with && <div className="flex flex-wrap gap-x-2 text-[10px] text-muted-foreground">{sync.error ? <span className="text-destructive">{sync.error}</span> : parts}</div>}
          {!sync.with && sync.error && <div className="text-[10px] text-destructive">{sync.error}</div>}
        </button>
      </LibraryPicker>
      {sync.with && (
        <Hint label="Compare again" side="bottom">
          <Button variant="ghost" size="sm" className="h-6 px-1.5" onClick={() => void refresh()} disabled={sync.checking}>
            {sync.checking ? <LoaderIcon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}
          </Button>
        </Hint>
      )}
    </div>
  );
}

function SongRow({ s, current, sync, onOpen }: { s: SongEntry; current: boolean; sync?: SyncInfo; onOpen: () => void }) {
  const name = songName(s);
  const sub = s.library ? (s.title !== name ? s.transcript : null) : s.folder && s.folder !== s.title ? s.title : null;
  return (
    <button onClick={onOpen} className={cn('flex w-full items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-muted/50', current && 'bg-secondary')}>
      <MusicIcon className={cn('mt-0.5 size-3.5 shrink-0', s.audio ? 'text-muted-foreground' : 'text-destructive')} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs">{name}</span>
        {sub && <span className="block truncate text-[10px] text-muted-foreground">{sub}</span>}
        {!s.audio && <span className="block text-[10px] text-destructive">{s.library ? 'no master in the Library' : 'no audio beside it'}</span>}
      </span>
      {sync && <SyncMark info={sync} />}
      {s.clean && (
        <span title={s.library ? 'Marked clean in the Library' : 'Marked clean'} className="mt-0.5 shrink-0">
          <CircleCheckIcon className="size-3.5 text-emerald-400" aria-label="Marked clean" />
        </span>
      )}
    </button>
  );
}

/**
 * The songs open on the left: a folder's (each one transcript and its audio), or a Songs collection's from the Cloud
 * Library (Open library). Filtered by name; a green check marks a clean one, and for a folder a cloud says whether its
 * transcript is the one in the Library.
 */
export function SongsPanel() {
  const root = useTranscriptStore(s => s.root);
  const songs = useTranscriptStore(s => s.songs);
  const scanning = useTranscriptStore(s => s.scanning);
  const filter = useTranscriptStore(s => s.filter);
  const setFilter = useTranscriptStore(s => s.setFilter);
  const current = useTranscriptStore(s => s.song?.entry.id ?? null);
  const openSong = useTranscriptStore(s => s.openSong);
  const pickRoot = useTranscriptStore(s => s.pickRoot);
  const openLibrary = useTranscriptStore(s => s.openLibrary);
  const member = useTranscriptStore(s => !!s.me?.library);
  const sync = useTranscriptStore(s => s.sync);
  const clean = songs.filter(s => s.clean).length;
  const f = filter.trim().toLowerCase();
  const list = f ? songs.filter(s => songName(s).toLowerCase().includes(f) || s.title.toLowerCase().includes(f) || s.folder.toLowerCase().includes(f)) : songs;
  const place = root?.library;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b px-2 py-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 truncate text-xs font-semibold" title={place ? `${place.name} in the ${place.spaceName} space (Cloud Library)` : (root?.path ?? root?.name)}>
            {place && <CloudIcon className="size-3.5 shrink-0 text-sky-400" />}
            <span className="truncate">{root?.name ?? 'No folder'}</span>
          </div>
          <div className="truncate text-[10px] text-muted-foreground">
            {scanning
              ? `Looking… ${scanning.done}/${scanning.total || '?'}`
              : `${place ? `${place.spaceName} · ` : ''}${songs.length} songs${clean ? ` · ${clean} clean` : ''}${place && !place.mayWrite ? ' · read only' : ''}`}
          </div>
        </div>
        <Hint label="Open a folder" side="bottom">
          <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => void pickRoot()}>
            <FolderOpenIcon className="size-4" />
          </Button>
        </Hint>
        {member && (
          <LibraryPicker title="Open a Songs collection" current={place} onPick={c => void openLibrary(c)}>
            <Button variant="ghost" size="sm" className="h-7 px-2" title="Open library: clean a Songs collection’s transcripts from the Cloud Library">
              <CloudIcon className="size-4" />
            </Button>
          </LibraryPicker>
        )}
      </div>
      {!place && member && <SyncStrip />}
      <div className="border-b p-2">
        <Input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find a song" className="h-7 text-xs md:text-xs" />
      </div>
      {/* the viewport's content is a block, not Radix's table, so long names truncate and the marks stay in view */}
      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="p-1">
          {scanning && !songs.length && (
            <div className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
              <LoaderIcon className="size-3.5 animate-spin" /> Reading the folders
            </div>
          )}
          {list.map(s => (
            <SongRow key={s.id} s={s} current={s.id === current} sync={place ? undefined : sync?.bySong[s.id]} onOpen={() => void openSong(s)} />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
