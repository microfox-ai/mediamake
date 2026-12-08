'use client';

import * as React from 'react';
import { ImageUpIcon, Loader2Icon, PencilIcon, PlusIcon, XIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { FieldValue, MediaValue } from '@/lib/cloud-library';
import { canChange, canConfigure, changedFields, dayText, spaceFor, type CollectionView, type FieldView, type SpaceView } from '@/lib/cloud-library/view';
import { libraryApi, uploadFiles } from './api';
import { FieldInput } from './field-input';
import { MediaValueView, Value } from './entry-view';
import { LinkSyncCard } from './link-sync-card';
import { LinkSyncDialog } from './link-sync-dialog';

/**
 * The Config tab of a collection: what belongs to the whole collection rather than one entry (a
 * songs collection's artist, the artist's photo and store pages), one card a group of fields.
 * Everyone who can open the collection reads it; the space's owner and its admins change it, in a
 * dialog. A songs collection's first card is its store links: the last sync, Sync links and whether
 * it syncs by itself (./link-sync-card). lib/cloud-library/config has the rules.
 */

const card = 'rounded-xl border bg-card p-4';

/** The groups of the config's fields, in the order the template gives them. */
function groupsOf(fields: FieldView[]): [string, FieldView[]][] {
  const groups = new Map<string, FieldView[]>();
  for (const field of fields) groups.set(field.group, [...(groups.get(field.group) ?? []), field]);
  return [...groups];
}

export function CollectionConfig({ space, collection, onSaved }: { space: SpaceView; collection: CollectionView; onSaved: () => void }) {
  const [editing, setEditing] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);
  const [synced, setSynced] = React.useState(0);
  const fields = collection.configFields ?? [];
  const config = collection.config ?? { fields: {}, extra: {}, rev: 0 };
  const extra = Object.entries(config.extra ?? {});
  const may = canConfigure(space, collection);
  // a collection that keeps each song's store links and the artist's page on each store can sync them: whoever may change its songs
  const syncs = fields.some(field => field.key === 'artistLinks') && collection.fields.some(field => field.key === 'storeLinks');
  const maySync = syncs && canChange(spaceFor(space, collection));
  const set = fields.filter(field => config.fields[field.key] !== undefined).length + extra.length;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-sm text-muted-foreground">
            What is true of every {collection.noun} in {collection.name}, kept once here. Claude reads it before it fills a {collection.noun}.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {set ? `${set} of ${fields.length + extra.length} set` : 'Nothing set yet'}
            {config.updatedAt ? ` · changed ${dayText(config.updatedAt)}` : ''}
            {!may && (collection.shared ? ` · ${collection.shared.by} keeps it` : ' · the owner and admins of this space change it')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {may && (
            <Button size="sm" onClick={() => setEditing(true)}>
              <PencilIcon /> Edit config
            </Button>
          )}
        </div>
      </div>

      {syncs && <LinkSyncCard space={space} collection={collection} maySync={maySync} refresh={synced} onSync={() => setSyncing(true)} />}

      {groupsOf(fields).map(([group, list]) => (
        <section key={group} className={card}>
          <h2 className="text-sm font-semibold">{group}</h2>
          <dl className="mt-3 flex flex-col gap-3">
            {list.map(field => (
              <div key={field.key} className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-44 shrink-0 text-sm text-muted-foreground">{field.label}</dt>
                <dd className="min-w-0 flex-1">
                  <Value field={field} value={config.fields[field.key]} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      {extra.length > 0 && (
        <section className={card}>
          <h2 className="text-sm font-semibold">Other details</h2>
          <dl className="mt-3 flex flex-col gap-2 text-sm">
            {extra.map(([key, value]) => (
              <div key={key} className="flex gap-4">
                <dt className="w-44 shrink-0 text-muted-foreground">{key}</dt>
                <dd className="min-w-0 flex-1 break-words">{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {may && <ConfigDialog open={editing} onClose={() => setEditing(false)} space={space} collection={collection} onSaved={onSaved} />}
      {maySync && <LinkSyncDialog open={syncing} onClose={() => (setSyncing(false), setSynced(count => count + 1))} space={space} collection={collection} onSaved={onSaved} onEditConfig={may ? () => (setSyncing(false), setEditing(true)) : undefined} />}
    </div>
  );
}

/** A media field in the form: the file now, a button to pick another (uploaded to the space's storage at once), and one to take it off. */
function MediaInput({ spaceId, value, onChange, onBusy }: { spaceId: string; value: MediaValue | undefined; onChange: (value: MediaValue | '') => void; onBusy: (text: string) => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const [sha256] = await uploadFiles(spaceId, [file], onBusy);
      onChange({ sha256, name: file.name, contentType: file.type, url: URL.createObjectURL(file) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      onBusy('');
    }
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      {value && <MediaValueView value={value} />}
      <div className="flex gap-2">
        <input ref={input} type="file" className="hidden" onChange={event => void pick(event.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <ImageUpIcon /> {value ? 'Replace' : 'Upload'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>
            <XIcon /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}

type Extra = { key: string; value: string };

function ConfigDialog({ open, onClose, space, collection, onSaved }: { open: boolean; onClose: () => void; space: SpaceView; collection: CollectionView; onSaved: () => void }) {
  const fields = React.useMemo(() => collection.configFields ?? [], [collection.configFields]);
  const config = collection.config ?? { fields: {}, extra: {}, rev: 0 };
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const [extras, setExtras] = React.useState<Extra[]>([]);
  const [busy, setBusy] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setValues({ ...config.fields });
    setExtras(Object.entries(config.extra ?? {}).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) })));
    // read again each time it opens
  }, [open]);

  const save = async () => {
    // a media value is sent as the stored file (its sha256 and name), never the link the page was given
    const after = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value && typeof value === 'object' && 'sha256' in (value as MediaValue) ? { sha256: (value as MediaValue).sha256, name: (value as MediaValue).name } : value]));
    const before = Object.fromEntries(Object.entries(config.fields).map(([key, value]) => [key, value && typeof value === 'object' && 'sha256' in (value as MediaValue) ? { sha256: (value as MediaValue).sha256, name: (value as MediaValue).name } : value])) as Record<string, FieldValue>;
    const sent: Record<string, unknown> = changedFields(fields, before, after);
    const kept = new Map(extras.filter(row => row.key.trim()).map(row => [row.key.trim(), row.value.trim()]));
    for (const [key, value] of Object.entries(config.extra ?? {})) {
      const now = kept.get(key);
      if (now === undefined || now === '') sent[key] = null;
      else if (now !== (typeof value === 'string' ? value : JSON.stringify(value))) sent[key] = now;
    }
    for (const [key, value] of kept) if (!(key in (config.extra ?? {})) && value) sent[key] = value;
    if (!Object.keys(sent).length) return onClose();
    setBusy('Saving');
    try {
      const result = await libraryApi.setConfig(space.id, collection.slug, sent, config.rev);
      result.warnings.forEach(warning => toast.warning(warning));
      toast.success(result.changes.length === 1 ? 'Saved 1 change to the config.' : `Saved ${result.changes.length} changes to the config.`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{collection.name} config</DialogTitle>
          <DialogDescription>True of every {collection.noun}. Leave anything you don&apos;t have empty.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-6">
          {groupsOf(fields).map(([group, list]) => (
            <fieldset key={group} className="flex flex-col gap-4">
              <legend className="mb-2 text-sm font-semibold">{group}</legend>
              {list.map(field => (
                <div key={field.key} className="flex flex-col gap-1.5">
                  <Label>{field.label}</Label>
                  {field.kind === 'media' ? (
                    <MediaInput spaceId={space.id} value={(values[field.key] || undefined) as MediaValue | undefined} onChange={value => setValues(current => ({ ...current, [field.key]: value }))} onBusy={setBusy} />
                  ) : (
                    <FieldInput field={field} value={values[field.key]} onChange={value => setValues(current => ({ ...current, [field.key]: value }))} learned={collection.learned} />
                  )}
                  {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
                </div>
              ))}
            </fieldset>
          ))}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">Other details</legend>
            {extras.map((row, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input aria-label="Name" placeholder="Name" className="w-44" value={row.key} onChange={event => setExtras(list => list.map((item, i) => (i === index ? { ...item, key: event.target.value } : item)))} />
                <Input aria-label="Value" placeholder="Value" className="min-w-0 flex-1" value={row.value} onChange={event => setExtras(list => list.map((item, i) => (i === index ? { ...item, value: event.target.value } : item)))} />
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remove" onClick={() => setExtras(list => list.filter((_, i) => i !== index))}>
                  <XIcon />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setExtras(list => [...list, { key: '', value: '' }])}>
              <PlusIcon /> Add a detail
            </Button>
          </fieldset>
        </div>
        <DialogFooter>
          {busy && <span className="mr-auto self-center text-xs text-muted-foreground">{busy}</span>}
          <Button variant="outline" onClick={onClose} disabled={!!busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!!busy}>
            {busy && <Loader2Icon className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
