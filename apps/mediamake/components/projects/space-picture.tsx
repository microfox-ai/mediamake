'use client';

import * as React from 'react';
import { CheckIcon, ImageIcon, Loader2Icon, LockIcon, SearchIcon, UploadIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isImage, type BrandKit } from '@/lib/brand-kit';
import { PICTURE_ACCEPT, pictureFileProblem } from '@/lib/projects/picture';
import { cn } from '@/lib/utils';

/**
 * A space's picture (lib/projects/picture): the square it is shown with, and the card of its
 * Settings tab where its owner picks one in a dialog, from the space's brand kit, from its media, or
 * by uploading a new one.
 */

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `It failed (${res.status})`);
  return json as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** The square a space is shown with: its picture, else its brand kit's logo, else its first letter (a lock for a personal space). */
export function SpaceMark({ picture, logo, name, personal = false, className }: { picture?: string; logo?: string; name: string; personal?: boolean; className?: string }) {
  return (
    <span className={cn('flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/50 text-base font-semibold text-muted-foreground', className)} aria-hidden>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="size-full object-cover" />
      ) : logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="size-full object-contain p-1.5" />
      ) : personal ? (
        <LockIcon className="size-4" />
      ) : (
        name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}

/** The Settings tab's Picture card. */
export function PictureCard({
  projectId,
  name,
  personal = false,
  picture,
  logo,
  onChanged,
  className,
}: {
  projectId: string;
  name: string;
  personal?: boolean;
  /** The picture chosen for the space, when there is one. */ picture?: string;
  /** Its brand kit's logo, shown while it has no picture. */ logo?: string;
  onChanged: (picture: string | undefined) => void;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  const remove = async () => {
    setRemoving(true);
    try {
      await call('/api/project/picture', json('PUT', { projectId, picture: null }));
      onChanged(undefined);
      toast.success('Picture removed.');
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className={className}>
      <h2 className="text-sm font-semibold">Picture</h2>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <SpaceMark picture={picture} logo={logo} name={name} personal={personal} className="size-20 rounded-2xl text-2xl" />
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-xs text-muted-foreground">{picture ? 'Shown wherever this space is.' : logo ? 'No picture yet, so the brand kit’s logo is shown.' : 'No picture yet.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              <ImageIcon /> {picture ? 'Change picture' : 'Choose a picture'}
            </Button>
            {picture && (
              <Button variant="ghost" size="sm" onClick={remove} disabled={removing}>
                {removing && <Loader2Icon className="animate-spin" />} Remove
              </Button>
            )}
          </div>
        </div>
      </div>
      <PictureDialog open={open} onClose={() => setOpen(false)} projectId={projectId} current={picture} onSaved={onChanged} />
    </section>
  );
}

interface Choice {
  url: string;
  name: string;
}

type Source = 'brand' | 'media' | 'upload';

function PictureDialog({ open, onClose, projectId, current, onSaved }: { open: boolean; onClose: () => void; projectId: string; current?: string; onSaved: (picture: string) => void }) {
  const [source, setSource] = React.useState<Source>('brand');
  const [picked, setPicked] = React.useState<string | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setSource('brand');
    setPicked(null);
    setFile(null);
    setError(null);
  }, [open]);

  const chosen = source === 'upload' ? !!file : !!picked && picked !== current;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let url = picked;
      if (source === 'upload' && file) {
        const target = await call<{ uploadUrl: string; headers: Record<string, string>; url: string }>('/api/project/picture/upload', json('POST', { projectId, contentType: file.type, size: file.size }));
        const put = await fetch(target.uploadUrl, { method: 'PUT', headers: target.headers, body: file });
        if (!put.ok) throw new Error(`The upload failed (${put.status})`);
        url = target.url;
      }
      const saved = await call<{ picture: string }>('/api/project/picture', json('PUT', { projectId, picture: url }));
      onSaved(saved.picture);
      toast.success('Picture saved.');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Choose a picture</DialogTitle>
          <DialogDescription>Pick one from this space, or upload a new one.</DialogDescription>
        </DialogHeader>

        <Tabs
          value={source}
          onValueChange={value => {
            setSource(value as Source);
            setError(null);
          }}
        >
          <TabsList>
            <TabsTrigger value="brand">Brand</TabsTrigger>
            <TabsTrigger value="media">Media</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
          </TabsList>
          <TabsContent value="brand">
            <BrandImages projectId={projectId} open={open} picked={picked ?? current} onPick={setPicked} />
          </TabsContent>
          <TabsContent value="media">
            <MediaImages projectId={projectId} open={open} picked={picked ?? current} onPick={setPicked} />
          </TabsContent>
          <TabsContent value="upload">
            <UploadBox file={file} onFile={setFile} onProblem={setError} />
          </TabsContent>
        </Tabs>

        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={busy || !chosen}>
            {busy && <Loader2Icon className="animate-spin" />} Use this picture
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const gridBox = 'h-72 overflow-y-auto rounded-lg border bg-muted/20 p-2';

function Grid({ choices, picked, onPick, empty }: { choices: Choice[] | null; picked?: string | null; onPick: (url: string) => void; empty: string }) {
  if (!choices) {
    return (
      <div className={cn(gridBox, 'flex items-center justify-center text-muted-foreground')}>
        <Loader2Icon className="size-4 animate-spin" aria-label="Loading" />
      </div>
    );
  }
  if (!choices.length) return <div className={cn(gridBox, 'flex items-center justify-center px-6 text-center text-sm text-muted-foreground')}>{empty}</div>;
  return (
    <div className={gridBox}>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {choices.map(choice => {
          const on = choice.url === picked;
          return (
            <li key={choice.url}>
              <button
                type="button"
                onClick={() => onPick(choice.url)}
                aria-pressed={on}
                title={choice.name}
                className={cn('relative block aspect-square w-full overflow-hidden rounded-lg border bg-background outline-none transition focus-visible:ring-2 focus-visible:ring-ring', on ? 'ring-2 ring-primary' : 'hover:border-foreground/40')}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={choice.url} alt={choice.name} loading="lazy" className="size-full object-cover" />
                {on && (
                  <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <CheckIcon className="size-3" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The images of the space's brand kit. */
function BrandImages({ projectId, open, picked, onPick }: { projectId: string; open: boolean; picked?: string | null; onPick: (url: string) => void }) {
  const [choices, setChoices] = React.useState<Choice[] | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setChoices(null);
    call<{ brandKit: BrandKit | null }>(`/api/project/brand-kit?projectId=${encodeURIComponent(projectId)}`)
      .then(data => setChoices((data.brandKit?.assets ?? []).filter(asset => isImage(asset.path)).map(asset => ({ url: asset.url, name: asset.label ?? asset.path }))))
      .catch(() => setChoices([]));
  }, [open, projectId]);
  return <Grid choices={choices} picked={picked} onPick={onPick} empty="This space’s brand kit has no images yet." />;
}

/** The images among the space's media, newest first, with a search by name. */
function MediaImages({ projectId, open, picked, onPick }: { projectId: string; open: boolean; picked?: string | null; onPick: (url: string) => void }) {
  const [choices, setChoices] = React.useState<Choice[] | null>(null);
  const [search, setSearch] = React.useState('');
  React.useEffect(() => {
    if (open) setSearch('');
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = window.setTimeout(
      () => {
        const query = new URLSearchParams({ projectId, contentType: 'image', limit: '100', ...(search.trim() && { search: search.trim() }) });
        call<{ items: { url: string; name: string }[] }>(`/api/project/media?${query}`)
          .then(data => !stale && setChoices(data.items.map(item => ({ url: item.url, name: item.name }))))
          .catch(() => !stale && setChoices([]));
      },
      search ? 250 : 0,
    );
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [open, projectId, search]);
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search images" aria-label="Search images" className="h-8 pl-8" />
      </div>
      <Grid choices={choices} picked={picked} onPick={onPick} empty={search.trim() ? 'No image matches.' : 'This space’s media has no images yet.'} />
    </div>
  );
}

/** A picture from the computer: dropped or picked, shown before it is uploaded. */
function UploadBox({ file, onFile, onProblem }: { file: File | null; onFile: (file: File | null) => void; onProblem: (problem: string | null) => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const preview = React.useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const take = (next: File | undefined) => {
    if (!next) return;
    const problem = pictureFileProblem(next);
    onProblem(problem);
    onFile(problem ? null : next);
  };

  return (
    <div
      onDragOver={e => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
      className={cn(gridBox, 'flex flex-col items-center justify-center gap-3 border-dashed text-center', over && 'border-primary bg-primary/5')}
    >
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="The picture you picked" className="size-32 rounded-2xl border object-cover" />
      ) : (
        <UploadIcon className="size-6 text-muted-foreground" aria-hidden />
      )}
      <p className="text-sm text-muted-foreground">{file ? file.name : 'Drop a picture here. PNG, JPG, WebP or GIF, up to 5 MB.'}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
        {file ? 'Pick another' : 'Pick a file'}
      </Button>
      <input
        ref={input}
        type="file"
        accept={PICTURE_ACCEPT}
        className="hidden"
        onChange={e => {
          take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
