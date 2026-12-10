'use client';

import { useMemo, useRef } from 'react';
import Link from 'next/link';
import { Loader2Icon, RefreshCwIcon, XIcon } from 'lucide-react';
import { VideoThumb } from '@/components/catalog/video';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { signedOutLinks } from '@/lib/app-shell/item-shell';
import { filterLooks, type LookRow } from '@/lib/typokinetics/looks';
import { cardOf } from '@/lib/typokinetics/shelf';
import { cn } from '@/lib/utils';
import { hoverCard, leaveCard, useCardFailure, useLivePane, useLiveSlot } from './live-cards';
import { stillShows } from './looks-store';
import { useTypokinetics } from './store';
import { LivePicture } from './StyleCard';
import { looks, useLooks } from './use-looks';

/*
 * My looks: every look in every space the account can open, a card each in the shape of a style card.
 * Its picture is the look's Default style drawn live by the same machinery as the style cards (they share
 * its stills and its one player); then its name, its styles and the space it is in. A click lays it on
 * the song that is open and plays it. The search box searches the looks while this tab is open.
 */

const styleName = (id: string) => cardOf(id)?.name ?? id;

/** A look's styles as chips: four at most, then "+N". */
function StyleChips({ styles }: { styles: string[] }) {
  const shown = styles.slice(0, 4);
  return (
    <div role="list" aria-label="Its styles" className="flex h-6 min-w-0 items-center gap-1.5 overflow-hidden">
      {shown.map(id => (
        <span key={id} role="listitem" className="inline-flex h-6 max-w-[8rem] shrink-0 items-center truncate rounded-full border px-2.5 text-xs text-muted-foreground">
          <span className="truncate">{styleName(id)}</span>
        </span>
      ))}
      {styles.length > shown.length && (
        <span role="listitem" className="shrink-0 text-xs text-muted-foreground">
          +{styles.length - shown.length}
        </span>
      )}
    </div>
  );
}

function LookCard({ look }: { look: LookRow }) {
  const box = useRef<HTMLDivElement>(null);
  const key = `look:${look.space}/${look.ref}`;
  const first = look.styles[0];
  const onShelf = !!first && !!cardOf(first);
  const slot = useLiveSlot(key, box);
  const failure = useCardFailure(first ?? key);
  const reading = useLooks(s => s.reading === look.ref);
  const applied = useLooks(s => s.applied);
  const score = useTypokinetics(s => s.score);
  const chosen = !!applied && applied.space === look.space && applied.entry === look.entry && stillShows(applied, score);
  const where = look.sharedBy ? `Shared by ${look.sharedBy}` : look.shared ? `Shared with ${look.spaceName}` : `In ${look.spaceName}`;
  const about = look.suits ?? (look.sections.length ? `Sets ${look.sections.length === 1 ? '1 part' : `${look.sections.length} parts`} and the whole song` : 'One style for the whole song');

  return (
    <article className="group relative flex flex-col gap-2.5" onPointerEnter={e => e.pointerType === 'mouse' && hoverCard(key)} onPointerLeave={() => leaveCard(key)}>
      <div ref={box} className={cn('relative rounded-xl transition-shadow group-hover:shadow-md', chosen && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}>
        <VideoThumb id={look.ref} title={look.name} className="rounded-xl border" />
        {onShelf && !failure && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
            <LivePicture id={first} slot={slot} />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-border" aria-hidden />
        {first && !onShelf && (
          <Badge variant="outline" className="pointer-events-none absolute inset-x-auto bottom-1.5 left-1.5 bg-background/90 px-1.5 py-0 text-[11px] text-foreground">
            {first} is not on the shelf
          </Badge>
        )}
        {reading && (
          <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-sm">
            <Loader2Icon className="size-3 animate-spin" /> Opening
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="truncate text-sm font-semibold leading-snug">
          <button
            type="button"
            aria-pressed={chosen}
            onClick={() => void looks.getState().use(look)}
            className="cursor-pointer text-left underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {look.name}
          </button>
        </h3>
        <p className="line-clamp-2 text-xs text-muted-foreground">{about}</p>
        <StyleChips styles={look.styles} />
        <p className="truncate text-xs text-muted-foreground">{where}</p>
      </div>
    </article>
  );
}

/** The one plain line (and its one action) when there is nothing to list. */
function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function LooksPanel() {
  const who = useLooks(s => s.who);
  const listing = useLooks(s => s.listing);
  const listed = useLooks(s => s.listed);
  const all = useLooks(s => s.looks);
  const listProblem = useLooks(s => s.listProblem);
  const failedSpaces = useLooks(s => s.failedSpaces);
  const lastError = useLooks(s => s.lastError);
  const reading = useLooks(s => s.reading);
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const shown = useMemo(() => filterLooks(all, filters.q, styleName), [all, filters.q]);
  const list = useRef<HTMLDivElement>(null);
  useLivePane(list);

  const refresh = () => void looks.getState().refresh();
  const signIn = typeof window === 'undefined' ? '/login' : signedOutLinks(`${window.location.pathname}${window.location.search}`).signIn;

  let body: React.ReactNode;
  if (who === 'asking') body = <p className="text-xs text-muted-foreground">Checking whether you&apos;re signed in…</p>;
  else if (who === 'out')
    body = (
      <Empty
        action={
          <Button asChild size="sm">
            <Link href={signIn}>Sign in</Link>
          </Button>
        }
      >
        Sign in to save looks you like and use them on any song. A share link, under the score, works without signing in.
      </Empty>
    );
  else if (who === 'below') body = <Empty>Saved looks are open to Cohort members for now. A share link, under the score, works for everyone.</Empty>;
  else if (listProblem)
    body = (
      <Empty
        action={
          listProblem.kind === 'failed' ? (
            <Button variant="outline" size="sm" onClick={refresh}>
              <RefreshCwIcon /> Try again
            </Button>
          ) : listProblem.kind === 'signin' ? (
            <Button asChild size="sm">
              <Link href={signIn}>Sign in</Link>
            </Button>
          ) : undefined
        }
      >
        {listProblem.kind === 'failed'
          ? `Couldn't reach the Library to list your looks (${listProblem.message}).`
          : listProblem.kind === 'cohort'
            ? 'Saved looks are open to Cohort members for now. A share link, under the score, works for everyone.'
            : listProblem.kind === 'signin'
              ? 'Sign in again to see your looks.'
              : `The Library didn't list your looks: ${listProblem.message}`}
      </Empty>
    );
  else if (!listed)
    body = (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2Icon className="size-3.5 animate-spin" /> Listing your looks…
      </p>
    );
  else if (!all.length) body = <Empty>No looks yet. Pick a style for each part of a song, then choose Save as a look under the score.</Empty>;
  else if (!shown.length)
    body = (
      <Empty
        action={
          <Button variant="outline" size="sm" onClick={() => setFilters({ ...filters, q: '' })}>
            <XIcon /> Clear the search
          </Button>
        }
      >
        No look matches.
      </Empty>
    );
  else
    body = (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-6">
        {shown.map(look => (
          <LookCard key={`${look.space}/${look.ref}`} look={look} />
        ))}
      </div>
    );

  return (
    <div ref={list} className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {who === 'can' && listed ? (filters.q?.trim() ? `${shown.length} of ${all.length} looks` : all.length === 1 ? '1 look' : `${all.length} looks`) : 'Looks you saved, ready for another song.'}
        </p>
        {who === 'can' && (listed || listProblem) && (
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={refresh} disabled={listing}>
            {listing ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />} Refresh
          </Button>
        )}
      </div>
      {failedSpaces.length > 0 && (
        <p className="text-xs" role="status">
          Couldn&apos;t list the looks in {failedSpaces.join(', ')}.{' '}
          <button type="button" onClick={refresh} className="cursor-pointer font-medium underline underline-offset-4">
            Try again
          </button>
        </p>
      )}
      {lastError && !reading && listed && !failedSpaces.length && (
        <p className="text-xs" role="status">
          {lastError}
        </p>
      )}
      {body}
    </div>
  );
}
