'use client';

import * as React from 'react';
import { CheckIcon, CopyIcon, ExternalLinkIcon, FileTextIcon, Loader2Icon, PlayIcon, SearchIcon, UploadIcon, Volume2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatBytes } from '@/lib/projects/storage';
import { SpaceMediaUpload } from './space-media-upload';

/**
 * The media of a space (Assets › Media on its page): its single pictures, clips, songs and
 * documents as a wall of tiles, each at its own shape, the way the media library drew them
 * (components/editor/media/media-ui MediaGrid). A search box and a kind filter narrow it (the server
 * looks in names, tags and descriptions), a tile opens the file large, and Upload opens a popup to
 * drop files into (./space-media-upload). Files come from /api/project/media, which checks who may
 * read the space.
 */

export interface MediaItem {
  id: string;
  name: string;
  url: string;
  /** image, video, audio, document or unknown. */
  contentType?: string;
  mimeType?: string;
  size?: number;
  tags?: string[];
  /** Where it came from: an upload here, ProjectSync, the web (Browse Hack). */
  source?: string;
  createdAt?: string;
}

interface Page {
  total: number;
  items: MediaItem[];
}

const PAGE = 60;
const FILTERS = [
  { value: '', label: 'All' },
  { value: 'image', label: 'Pictures' },
  { value: 'video', label: 'Videos' },
  { value: 'audio', label: 'Audio' },
  { value: 'document', label: 'Documents' },
] as const;

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

type Kind = 'image' | 'video' | 'audio' | 'document';
/** What a file is drawn as: what was recorded for it, else what its name says. */
export function kindOf(item: Pick<MediaItem, 'contentType' | 'mimeType' | 'name'>): Kind {
  const said = item.contentType;
  if (said === 'image' || said === 'video' || said === 'audio') return said;
  const top = item.mimeType?.split('/')[0];
  if (top === 'image' || top === 'video' || top === 'audio') return top;
  const ext = item.name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp'].includes(ext)) return 'image';
  if (['mp4', 'mov', 'webm', 'mkv', 'm4v'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'].includes(ext)) return 'audio';
  return 'document';
}

/** How many columns of tiles fit: counted from the wall's own width, not the window's. */
function useColumns(ref: React.RefObject<HTMLDivElement | null>) {
  const [columns, setColumns] = React.useState(4);
  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const count = (width: number) => (width >= 1280 ? 6 : width >= 1024 ? 5 : width >= 768 ? 4 : width >= 520 ? 3 : 2);
    const measure = () => setColumns(count(node.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, [ref]);
  return columns;
}

export function SpaceMedia({ projectId, projectName, canUpload = false, onChanged }: { projectId: string; /** For the upload popup's title. */ projectName?: string; canUpload?: boolean; /** After an upload: the space's counts and sizes are stale. */ onChanged?: () => void }) {
  const [typed, setTyped] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<string>('');
  const [page, setPage] = React.useState<Page | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const [open, setOpen] = React.useState<MediaItem | null>(null);
  const [uploading, setUploading] = React.useState(false);
  /** Bumped to read the wall again (after an upload). */
  const [round, setRound] = React.useState(0);

  // the search runs a moment after the typing stops
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const url = React.useCallback(
    (pageNumber: number) => {
      const query = new URLSearchParams({ projectId, limit: String(PAGE), page: String(pageNumber) });
      if (search) query.set('search', search);
      if (filter) query.set('contentType', filter);
      return `/api/project/media?${query}`;
    },
    [projectId, search, filter],
  );

  React.useEffect(() => {
    let stale = false;
    setPage(null);
    setError(null);
    fetch(url(1))
      .then(async res => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? `Could not load the media (${res.status})`);
        if (!stale) setPage({ total: json.total ?? 0, items: json.items ?? [] });
      })
      .catch(e => {
        if (!stale) setError(e.message);
      });
    return () => {
      stale = true;
    };
  }, [url, round]);

  const loadMore = async () => {
    if (!page || more) return;
    setMore(true);
    try {
      const res = await fetch(url(Math.floor(page.items.length / PAGE) + 1));
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Could not load more (${res.status})`);
      const have = new Set(page.items.map(item => item.id));
      setPage({ total: json.total ?? page.total, items: [...page.items, ...((json.items ?? []) as MediaItem[]).filter(item => !have.has(item.id))] });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMore(false);
    }
  };

  const narrowed = Boolean(search || filter);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Search names and tags" aria-label="Search this space's media" className="h-9 pl-8" />
        </div>
        <div className="flex items-center rounded-md border p-0.5" role="group" aria-label="Which kind of media">
          {FILTERS.map(each => (
            <button
              key={each.value}
              type="button"
              aria-pressed={filter === each.value}
              onClick={() => setFilter(each.value)}
              className={`cursor-pointer rounded px-2.5 py-1 text-xs transition-colors ${filter === each.value ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {each.label}
            </button>
          ))}
        </div>
        {page && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {page.total} {narrowed ? 'found' : page.total === 1 ? 'file' : 'files'}
          </span>
        )}
        {canUpload && (
          <Button size="sm" className="ml-auto" onClick={() => setUploading(true)}>
            <UploadIcon className="size-4" aria-hidden /> Upload
          </Button>
        )}
      </div>

      {error && <p className="rounded-xl border border-dashed p-4 text-xs text-destructive">{error}</p>}
      {!page && !error && (
        <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2Icon className="size-3.5 animate-spin" /> Loading
        </p>
      )}
      {page && !page.items.length && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="max-w-sm text-sm text-muted-foreground">
            {narrowed ? 'Nothing here matches. Try another word, or another kind.' : 'No media yet. Pictures, clips and songs saved to this space show here: uploaded on this page, saved from the web with Browse Hack, or sent by Claude.'}
          </p>
          {canUpload && !narrowed && (
            <Button size="sm" onClick={() => setUploading(true)}>
              <UploadIcon className="size-4" aria-hidden /> Upload files
            </Button>
          )}
        </div>
      )}
      {page && page.items.length > 0 && <Wall items={page.items} onOpen={setOpen} />}
      {page && page.total > page.items.length && (
        <div className="flex items-center justify-center gap-3">
          <span className="text-xs tabular-nums text-muted-foreground">
            Showing {page.items.length} of {page.total}
          </span>
          <Button variant="outline" size="sm" onClick={loadMore} disabled={more}>
            {more && <Loader2Icon className="size-3.5 animate-spin" aria-hidden />} Show more
          </Button>
        </div>
      )}

      <Viewer item={open} onClose={() => setOpen(null)} />
      {canUpload && (
        <SpaceMediaUpload
          projectId={projectId}
          projectName={projectName}
          open={uploading}
          onClose={() => setUploading(false)}
          onUploaded={() => {
            setRound(n => n + 1);
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

/** The tiles in columns, each file at its own height, filled left to right so the newest stay on top. */
function Wall({ items, onOpen }: { items: MediaItem[]; onOpen: (item: MediaItem) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const count = useColumns(ref);
  const columns = React.useMemo(() => {
    const out: MediaItem[][] = Array.from({ length: count }, () => []);
    items.forEach((item, index) => out[index % count].push(item));
    return out;
  }, [items, count]);
  return (
    <div ref={ref} className="flex gap-2 md:gap-3">
      {columns.map((column, index) => (
        <ul key={index} className="flex min-w-0 flex-1 flex-col gap-2 md:gap-3">
          {column.map(item => (
            <Tile key={item.id} item={item} onOpen={() => onOpen(item)} />
          ))}
        </ul>
      ))}
    </div>
  );
}

const round = 'inline-flex size-8 items-center justify-center rounded-full bg-white/85 text-neutral-800 transition-colors hover:bg-white';

function CopyLink({ url, className = round }: { url: string; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      title={copied ? 'Copied' : 'Copy its link'}
      aria-label="Copy its link"
      className={className}
      onClick={async e => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // no clipboard here
        }
      }}
    >
      {copied ? <CheckIcon className="size-4 text-emerald-600" aria-hidden /> : <CopyIcon className="size-4" aria-hidden />}
    </button>
  );
}

function Tile({ item, onOpen }: { item: MediaItem; onOpen: () => void }) {
  const kind = kindOf(item);
  const [broken, setBroken] = React.useState(false);
  const plate = 'flex aspect-video w-full flex-col items-center justify-center gap-2 bg-neutral-800 p-3 text-center';
  return (
    <li className="group/media relative min-h-20 overflow-hidden rounded-lg bg-neutral-900">
      {kind === 'image' && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.url} alt={item.name} loading="lazy" onError={() => setBroken(true)} className="block h-auto w-full transition-transform duration-300 group-hover/media:scale-110" />
      ) : kind === 'video' && !broken ? (
        <div className="relative">
          {/* a frame a second in: the first one is often black */}
          <video src={`${item.url}#t=1`} muted playsInline preload="metadata" onError={() => setBroken(true)} className="block h-auto w-full transition-transform duration-300 group-hover/media:scale-110" aria-hidden />
          <span className="pointer-events-none absolute top-2 left-2 inline-flex size-6 items-center justify-center rounded-full bg-black/60 text-white">
            <PlayIcon className="size-3 fill-current" aria-hidden />
          </span>
        </div>
      ) : (
        <div className={plate}>
          {kind === 'audio' ? <Volume2Icon className="size-8 text-neutral-400" aria-hidden /> : <FileTextIcon className="size-8 text-neutral-400" aria-hidden />}
          <p className="line-clamp-2 w-full text-sm font-medium break-words text-white" title={item.name}>
            {item.name}
          </p>
        </div>
      )}

      {/* the whole tile opens the file; the round buttons sit above it */}
      <button type="button" onClick={onOpen} aria-label={`Open ${item.name}`} className="absolute inset-0 cursor-pointer bg-black/0 transition-colors duration-300 group-hover/media:bg-black/30 focus-visible:bg-black/30" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-2 bg-gradient-to-t from-black/75 to-transparent p-2.5 pt-8 opacity-0 transition-opacity duration-300 group-focus-within/media:opacity-100 group-hover/media:opacity-100">
        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-xs font-medium text-white" title={item.name}>
            {item.name}
          </p>
          <p className="truncate text-[11px] tabular-nums text-white/70">
            {formatBytes(item.size ?? 0)} · {day(item.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 origin-bottom-right scale-90 items-center gap-1.5 transition-transform duration-300 group-focus-within/media:pointer-events-auto group-hover/media:pointer-events-auto group-hover/media:scale-100">
          <CopyLink url={item.url} />
          <a href={item.url} target="_blank" rel="noopener noreferrer" title="Open in a new tab" aria-label={`Open ${item.name} in a new tab`} className={round}>
            <ExternalLinkIcon className="size-4" aria-hidden />
          </a>
        </div>
      </div>
    </li>
  );
}

/** A file, large: the picture, the player, or what it is and its link. */
function Viewer({ item, onClose }: { item: MediaItem | null; onClose: () => void }) {
  const kind = item ? kindOf(item) : 'document';
  const plain = 'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs hover:bg-muted';
  return (
    <Dialog open={Boolean(item)} onOpenChange={next => !next && onClose()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-3 sm:max-w-4xl">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-8 text-base">{item.name}</DialogTitle>
              <DialogDescription className="tabular-nums">
                {[item.mimeType ?? item.contentType, formatBytes(item.size ?? 0), day(item.createdAt), item.source && item.source !== 'projectsync' ? `from ${item.source}` : ''].filter(Boolean).join(' · ')}
              </DialogDescription>
            </DialogHeader>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-neutral-900">
              {kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.url} alt={item.name} className="max-h-[68vh] w-auto max-w-full object-contain" />
              ) : kind === 'video' ? (
                <video src={item.url} controls playsInline className="max-h-[68vh] w-full" />
              ) : kind === 'audio' ? (
                <div className="flex w-full flex-col items-center gap-4 p-8">
                  <Volume2Icon className="size-10 text-neutral-400" aria-hidden />
                  <audio src={item.url} controls className="w-full max-w-xl" />
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 p-10 text-neutral-300">
                  <FileTextIcon className="size-10 text-neutral-400" aria-hidden />
                  <p className="text-sm">No preview for this kind of file.</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(item.tags ?? []).map(tag => (
                <span key={tag} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  #{tag}
                </span>
              ))}
              <span className="ml-auto flex items-center gap-2">
                <CopyLink url={item.url} className={`${plain} w-8 justify-center px-0`} />
                <a href={item.url} target="_blank" rel="noopener noreferrer" className={plain}>
                  <ExternalLinkIcon className="size-3.5" aria-hidden /> Open
                </a>
              </span>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
