'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { GithubIcon, MailIcon, SearchIcon, UsersIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { accessLine, accessTone, listed, nextStep, type PeopleView, type PersonRow } from '@/lib/projects/people';
import { cn } from '@/lib/utils';
import { ColumnsKey, ProgressCells, ProgressHeads, TH } from './person-steps';
import { PersonAvatar, RoleBadge } from './project-access';

/**
 * The People view of /app/spaces: everyone on the project spaces the member
 * owns, as one table. A row a person and space, with their role and a column
 * a step (Account, GitHub linked, Invited, Accepted, Set up), each saying
 * Done or who it waits on. A space's name opens its People tab, where people
 * are added, changed and removed.
 */

const peopleTab = (projectId: string) => `/app/spaces/${projectId}?tab=people`;

/** The connect button's round trip comes back here. */
export const PEOPLE_VIEW_HREF = '/app/spaces?view=people';

/** Where a person stands across the spaces: all set, or the first space that waits and on whom. */
function personTone(row: PersonRow) {
  const first = row.access.find(access => nextStep(access.steps));
  return first ? accessTone(first.steps) : 'done';
}

const COUNT_DOT = { done: 'bg-emerald-500', them: 'bg-amber-500', owner: 'bg-sky-500' } as const;

/** The People view itself, from what GET /api/project/people/access answers. */
export function PeopleOverview({ view, onReload, className }: { view: PeopleView; onReload?: () => void; className?: string }) {
  const [query, setQuery] = React.useState('');
  const [inviting, setInviting] = React.useState<string | null>(null);
  const names = new Map(view.projects.map(project => [project.id, project]));
  const q = query.trim().toLowerCase();
  const shown = view.people.filter(row => !q || [row.person.name, row.person.email ?? '', ...row.access.map(access => names.get(access.projectId)?.name ?? '')].some(text => text.toLowerCase().includes(q)));
  const counts = { done: 0, them: 0, owner: 0 };
  for (const row of view.people) {
    const tone = personTone(row);
    counts[tone === 'done' ? 'done' : tone === 'them' ? 'them' : 'owner']++;
  }
  const connectHref = `/api/space/github/start?redirectTo=${encodeURIComponent(PEOPLE_VIEW_HREF)}`;

  const invite = async (row: PersonRow, projectId: string) => {
    const key = `${row.key}:${projectId}`;
    setInviting(key);
    try {
      const res = await fetch('/api/project/people/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, clientId: row.person.clientId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `It failed (${res.status})`);
      const github = json.github as { state: string; reason?: string; owner?: string };
      if (github.state !== 'invited' && github.state !== 'already')
        throw new Error(github.state === 'failed' ? (github.reason ?? 'GitHub said no.') : github.state === 'no-github' ? `${row.person.name} has no GitHub account linked yet.` : github.state === 'other-owner' ? `The repo is under ${github.owner}'s GitHub account: they invite.` : 'Connect GitHub first.');
      toast.success(`Invited ${row.person.name} on GitHub.`);
      onReload?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInviting(null);
    }
  };

  if (!view.projects.length) {
    return (
      <div className={cn('rounded-xl border border-dashed p-10 text-center', className)}>
        <UsersIcon className="mx-auto size-5 text-muted-foreground" />
        <p className="mt-2 text-sm font-medium">You own no project space yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Make one, add people to it, and everyone on your spaces shows here with what they still have to do.</p>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Everyone on your project spaces</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {view.people.length === 0
              ? `Nobody else is on ${listed(view.projects.map(project => project.name))} yet.`
              : `${view.people.length} ${view.people.length === 1 ? 'person' : 'people'} on ${view.projects.length} space${view.projects.length === 1 ? '' : 's'} you own. A space's name opens its People tab, to add, change or remove someone.`}
          </p>
          {view.people.length > 0 && (
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {(
                [
                  ['done', 'all set'],
                  ['them', 'waiting on them'],
                  ['owner', 'waiting on you'],
                ] as const
              ).map(([tone, label]) => (
                <div key={tone} className="flex items-center gap-1.5">
                  <span className={cn('size-2 rounded-full', COUNT_DOT[tone])} aria-hidden />
                  <dt className="font-semibold tabular-nums">{counts[tone]}</dt>
                  <dd className="text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {view.people.length > 0 && (
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by person or space" aria-label="Search people" className="h-8 pl-8 text-sm" />
            {query && (
              <button type="button" className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear the search" onClick={() => setQuery('')}>
                <XIcon className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {view.people.length > 0 &&
        (shown.length ? (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th scope="col" className={cn(TH, 'w-[240px] bg-muted/40 backdrop-blur md:sticky md:left-0 md:z-10')}>
                    Person
                  </th>
                  <th scope="col" className={TH}>
                    Space
                  </th>
                  <th scope="col" className={TH}>
                    Role
                  </th>
                  <ProgressHeads />
                </tr>
              </thead>
              {shown.map(row => {
                const off = view.projects.filter(project => !row.access.some(access => access.projectId === project.id));
                const ctx = { name: row.person.name.split(' ')[0], ownerIsMe: true, ownerName: view.ownerName };
                return (
                  <tbody key={row.key} className="border-b last:border-b-0">
                    {row.access.map((access, index) => {
                      const project = names.get(access.projectId);
                      const key = `${row.key}:${access.projectId}`;
                      return (
                        <tr key={access.projectId} className={cn(index > 0 && 'border-t border-dashed')}>
                          {index === 0 && (
                            <td rowSpan={row.access.length} className="bg-card px-3 py-2.5 align-top md:sticky md:left-0 md:z-10">
                              <div className="flex items-start gap-2.5">
                                {row.pendingSignUp ? (
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed">
                                    <MailIcon className="size-3 text-muted-foreground" />
                                  </span>
                                ) : (
                                  <PersonAvatar person={row.person} className="size-7 text-[10px]" />
                                )}
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{row.pendingSignUp ? row.person.email : row.person.name}</p>
                                  <p className="truncate text-xs text-muted-foreground">{row.pendingSignUp ? 'Invited, no account yet' : row.person.email}</p>
                                  {off.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Not on {listed(off.map(each => each.name), 2)}</p>}
                                  <p className="sr-only">{accessLine(row, view.projects)}</p>
                                </div>
                              </div>
                            </td>
                          )}
                          <td className="px-3 py-2.5 align-top">
                            <Link href={peopleTab(access.projectId)} className="font-medium whitespace-nowrap underline-offset-2 hover:underline">
                              {project?.name ?? 'A project'}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <RoleBadge role={access.role} />
                          </td>
                          <ProgressCells
                            steps={access.steps}
                            ctx={{
                              ...ctx,
                              repo: project?.repo,
                              ...(view.github.connected && !row.pendingSignUp && { onInvite: () => void invite(row, access.projectId), inviting: inviting === key }),
                            }}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nobody on your spaces matches “{query.trim()}”.</p>
        ))}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="flex flex-col rounded-xl border bg-card p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <GithubIcon className="size-4" /> GitHub invitations
          </h2>
          {view.github.connected ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Connected as <span className="font-medium text-foreground">{view.github.login}</span>. Adding someone to a space invites them to its private repo, and the table shows whether they accepted.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-muted-foreground">
                Not connected. Until it is, you invite people from your computer with <code className="font-mono">mm space invite</code>, and this page can&apos;t see who accepted.
              </p>
              {view.github.available && (
                <Button asChild size="sm" className="mt-3 w-fit">
                  <a href={connectHref}>
                    <GithubIcon /> Connect GitHub
                  </a>
                </Button>
              )}
            </>
          )}
        </section>
        {view.people.length > 0 && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">What the columns mean</h2>
            <ColumnsKey />
          </section>
        )}
      </div>
    </div>
  );
}

/** The People view, loaded. */
export function PeopleOverviewPanel({ className }: { className?: string }) {
  const [view, setView] = React.useState<PeopleView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    setError(null);
    fetch('/api/project/people/access')
      .then(async res => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? `Could not load the people (${res.status})`);
        setView(json as PeopleView);
      })
      .catch(e => setError((e as Error).message));
  }, []);
  React.useEffect(load, [load]);

  if (error) {
    return (
      <div className={cn('rounded-xl border border-dashed p-8 text-center', className)}>
        <p className="text-sm font-medium">The people didn&apos;t load</p>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={load}>
          Try again
        </Button>
      </div>
    );
  }
  if (!view) {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        <Skeleton className="h-12 w-80" />
        <div className="rounded-xl border">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="ml-auto h-4 w-96" />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <PeopleOverview view={view} onReload={load} className={className} />;
}
