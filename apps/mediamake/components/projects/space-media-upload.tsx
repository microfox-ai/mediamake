'use client';

import * as React from 'react';
import { AlertCircleIcon, CheckIcon, FileAudioIcon, FileIcon, FileVideoIcon, ImageIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Dropzone } from '@/components/ui/dropzone';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { MAX_FILE_BYTES, MB } from '@/lib/projectsync';
import { formatBytes } from '@/lib/projects/storage';

/**
 * The popup that adds files to a space's media (Assets › Media › Upload): drop files in, or pick or
 * paste them, see each one go up, done. It is the media library's upload dialog
 * (components/ui/upload-dialog) made for a space: the files go to /api/project/media/upload and
 * /api/project/media, so they count against the space's storage, only its owner and editors can
 * add them, a file the space already has is not sent again, and nothing is analysed.
 */

/** What /api/project/media/upload and /api/project/media take in one request. */
const BATCH = 50;
/** A file's SHA-256 is how the space knows it already has it; past this size the browser would hold too much to work it out. */
const HASH_UP_TO = 300 * MB;

type Status = 'waiting' | 'uploading' | 'done' | 'have' | 'error';
interface Row {
  key: string;
  file: File;
  status: Status;
  progress: number;
  note?: string;
}

const keyOf = (file: File) => `${file.name}|${file.size}|${file.lastModified}`;

function KindIcon({ type }: { type: string }) {
  const Icon = type.startsWith('image/') ? ImageIcon : type.startsWith('video/') ? FileVideoIcon : type.startsWith('audio/') ? FileAudioIcon : FileIcon;
  return <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
}

async function sha256(file: File): Promise<string | undefined> {
  if (file.size > HASH_UP_TO || !crypto?.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** PUT with progress: fetch can't say how far an upload is. */
function put(url: string, headers: Record<string, string>, file: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = e => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Storage answered ${xhr.status}`)));
    xhr.onerror = () => reject(new Error('The upload did not get through'));
    xhr.send(file);
  });
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

export function SpaceMediaUpload({ projectId, projectName, open, onClose, onUploaded }: { projectId: string; projectName?: string; open: boolean; onClose: () => void; /** At least one file was added. */ onUploaded: () => void }) {
  const [rows, setRows] = React.useState<Row[]>([]);
  const [tags, setTags] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  // a fresh list each time it opens
  React.useEffect(() => {
    if (open) {
      setRows([]);
      setProblem(null);
    }
  }, [open]);

  const add = React.useCallback((files: File[]) => {
    setRows(current => {
      const have = new Set(current.map(row => row.key));
      const fresh = files
        .filter(file => !have.has(keyOf(file)))
        .map<Row>(file => (file.size > MAX_FILE_BYTES ? { key: keyOf(file), file, status: 'error', progress: 0, note: `Larger than ${MAX_FILE_BYTES / MB} MB` } : { key: keyOf(file), file, status: 'waiting', progress: 0 }));
      return [...current, ...fresh];
    });
  }, []);

  const paste = React.useCallback(
    (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      // a pasted screenshot is always "image.png": give each its own name
      add(files.map((file, index) => (file.name === 'image.png' ? new File([file], `pasted-${Date.now()}-${index + 1}.png`, { type: file.type }) : file)));
    },
    [add],
  );

  const patch = (key: string, change: Partial<Row>) => setRows(current => current.map(row => (row.key === key ? { ...row, ...change } : row)));

  const waiting = rows.filter(row => row.status === 'waiting');
  const finished = rows.length > 0 && !busy && rows.every(row => row.status !== 'waiting' && row.status !== 'uploading');
  const added = rows.filter(row => row.status === 'done').length;

  const upload = async () => {
    if (!waiting.length || busy) return;
    setBusy(true);
    setProblem(null);
    const tagList = Array.from(new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean)));
    let any = false;
    try {
      for (let start = 0; start < waiting.length; start += BATCH) {
        const batch = waiting.slice(start, start + BATCH);
        // one after another: each file is read whole to work out its SHA-256
        const described: { row: Row; sha256?: string; contentType?: string }[] = [];
        for (const row of batch) described.push({ row, sha256: await sha256(row.file).catch(() => undefined), contentType: row.file.type || undefined });
        const asked = await postJson('/api/project/media/upload', { projectId, files: described.map(({ row, sha256: hash, contentType }) => ({ name: row.file.name, size: row.file.size, contentType, sha256: hash })) });
        if (!asked.ok) {
          // no room, or no right to add: the same for every file left
          setProblem(asked.json.error ?? `Could not start the upload (${asked.status})`);
          break;
        }
        const links = asked.json.uploads as { name: string; error?: string; alreadyHave?: { id: string }; uploadUrl?: string; headers?: Record<string, string>; url?: string }[];
        const sent: { row: Row; url: string; sha256?: string; contentType?: string }[] = [];
        // three at a time: enough to be quick, few enough that each bar moves
        const queue = described.map((each, index) => ({ ...each, link: links[index] }));
        const work = async () => {
          for (let next = queue.shift(); next; next = queue.shift()) {
            const { row, link } = next;
            if (!link || link.error) patch(row.key, { status: 'error', note: link?.error ?? 'No upload link came back' });
            else if (link.alreadyHave) patch(row.key, { status: 'have', progress: 100, note: 'Already in this space' });
            else {
              patch(row.key, { status: 'uploading', progress: 0 });
              try {
                await put(link.uploadUrl!, link.headers ?? {}, row.file, progress => patch(row.key, { progress }));
                sent.push({ row, url: link.url!, sha256: next.sha256, contentType: next.contentType });
              } catch (e) {
                patch(row.key, { status: 'error', note: e instanceof Error ? e.message : String(e) });
              }
            }
          }
        };
        await Promise.all([work(), work(), work()]);
        if (!sent.length) continue;
        const recorded = await postJson('/api/project/media', { projectId, items: sent.map(each => ({ name: each.row.file.name, url: each.url, size: each.row.file.size, contentType: each.contentType, sha256: each.sha256, tags: tagList })) });
        const missing = new Map<string, string>(((recorded.json.missing ?? []) as { name: string; reason: string }[]).map(each => [each.name, each.reason]));
        for (const each of sent) {
          const reason = !recorded.json.saved && !recorded.json.missing ? (recorded.json.error ?? `Could not be recorded (${recorded.status})`) : missing.get(each.row.file.name);
          if (reason) patch(each.row.key, { status: 'error', note: reason });
          else {
            patch(each.row.key, { status: 'done', progress: 100 });
            any = true;
          }
        }
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (any) onUploaded();
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && !busy && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload media{projectName ? ` to ${projectName}` : ''}</DialogTitle>
          <DialogDescription>Pictures, clips, songs and documents. They are kept as they are: nothing is analysed.</DialogDescription>
        </DialogHeader>

        {/* the padding keeps the drop area's focus ring inside the scrolling box */}
        <div className="-m-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-1">
          <Dropzone onDrop={add} onPaste={paste} accept={{}} maxFiles={0} disabled={busy} description="Drag and drop files here or" uploadLinkText="click to select" hint={`Or paste a picture. Up to ${MAX_FILE_BYTES / MB / 1000} GB a file.`} showPasteButton={false} className="min-h-[170px]" />

          {rows.length > 0 && (
            <ul className="flex flex-col divide-y rounded-lg border">
              {rows.map(row => (
                <li key={row.key} className="flex flex-col gap-1.5 px-3 py-2">
                  <div className="flex items-center gap-2 text-sm">
                    <KindIcon type={row.file.type} />
                    <span className="min-w-0 flex-1 truncate" title={row.file.name}>
                      {row.file.name}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatBytes(row.file.size)}</span>
                    {row.status === 'done' && <CheckIcon className="size-4 shrink-0 text-emerald-600" aria-label="Uploaded" />}
                    {row.status === 'have' && <CheckIcon className="size-4 shrink-0 text-muted-foreground" aria-label="Already in this space" />}
                    {row.status === 'error' && <AlertCircleIcon className="size-4 shrink-0 text-destructive" aria-label="Not uploaded" />}
                    {(row.status === 'waiting' || row.status === 'error') && !busy && (
                      <button type="button" onClick={() => setRows(current => current.filter(each => each.key !== row.key))} aria-label={`Remove ${row.file.name}`} className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                        <XIcon className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                  {row.status === 'uploading' && <Progress value={row.progress} className="h-1.5" aria-label={`Uploading ${row.file.name}: ${row.progress}%`} />}
                  {row.note && <p className={`text-xs ${row.status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{row.note}</p>}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="space-media-tags" className="text-xs text-muted-foreground">
              Tags, to find them by later (optional)
            </Label>
            <Input id="space-media-tags" value={tags} onChange={e => setTags(e.target.value)} placeholder="e.g. cover art, references" disabled={busy} className="h-9" />
          </div>

          {problem && <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{problem}</p>}
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">{finished ? `${added} of ${rows.length} added` : rows.length ? `${rows.length} file${rows.length === 1 ? '' : 's'}` : ''}</span>
          {finished ? (
            <Button onClick={onClose} className="min-w-28">
              Done
            </Button>
          ) : (
            <span className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={upload} disabled={busy || !waiting.length} className="min-w-28">
                {busy ? 'Uploading…' : waiting.length ? `Upload ${waiting.length} file${waiting.length === 1 ? '' : 's'}` : 'Upload'}
              </Button>
            </span>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
