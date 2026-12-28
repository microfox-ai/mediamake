'use client';

import { useState } from 'react';
import { CheckIcon, GlobeIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { canDelete, COHORT_SAVES } from '@/lib/typokinetics/cloud-mixes';
import type { FontMix } from '@/lib/typokinetics/font-mixes';
import { useSelector, useSharedMix } from './selector-store';

/*
 * A font mix in the cloud. Unlike an effect or a layout, a font mix can be made by a member: a Cohort
 * member saves one for everyone, and only the member who made it, or an admin, deletes it.
 */

/** Saves a mix the person built for everyone; says who can when they can't, and that it is saved when it is. */
export function ShareMixButton({ mix }: { mix: FontMix | null }) {
  const shared = useSelector(s => !!mix && s.cloud.some(one => one.id === mix.id));
  const can = useSelector(s => s.can.create);
  const why = useSelector(s => s.cantShare);
  const shareMix = useSelector(s => s.shareMix);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!mix) return;
    setBusy(true);
    setError(await shareMix(mix));
    setBusy(false);
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button size="sm" variant="outline" disabled={!mix || shared || busy || !can} title={!can ? (why ?? COHORT_SAVES) : undefined} onClick={() => void save()} className="self-start">
        {shared ? <CheckIcon className="size-3.5" /> : <GlobeIcon className="size-3.5" />}
        {shared ? 'Saved for everyone' : busy ? 'Saving…' : 'Save for everyone'}
      </Button>
      {!can && !shared && <p className="text-[11px] text-muted-foreground">{why ?? COHORT_SAVES}</p>}
      {error && (
        <p role="alert" className="text-[11px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Who saved a shared mix, and for the member who made it or an admin, a way to delete it for everyone (asked twice). */
export function SharedMixInfo({ lookKey }: { lookKey: string }) {
  const mix = useSharedMix(lookKey);
  const can = useSelector(s => s.can);
  const unshareMix = useSelector(s => s.unshareMix);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!mix) return null;
  const remove = async () => {
    setBusy(true);
    setError(await unshareMix(mix.id));
    setBusy(false);
    setAsking(false);
  };
  return (
    <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
      <p>
        Saved for everyone by {mix.mine ? 'you' : mix.by}.{!canDelete(mix, can) && ' Only the member who made it, or an admin, can delete it.'}
      </p>
      {canDelete(mix, can) &&
        (asking ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-foreground">Delete it for everyone? It can&apos;t be brought back.</span>
            <Button size="sm" variant="destructive" className="h-7" disabled={busy} onClick={() => void remove()}>
              {busy ? 'Deleting…' : 'Delete it'}
            </Button>
            <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => setAsking(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="inline-flex cursor-pointer items-center gap-1 self-start rounded-sm underline-offset-4 outline-none hover:text-destructive hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Trash2Icon className="size-3" /> Delete it for everyone
          </button>
        ))}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
