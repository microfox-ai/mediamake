'use client';

import * as React from 'react';
import Link from 'next/link';
import { GitBranchIcon, NotebookPenIcon, SearchIcon, UserIcon, UsersIcon } from 'lucide-react';
import { AppPage } from '@/components/app-shell/app-page';
import { Input } from '@/components/ui/input';
import type { ProjectView } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { Empty, Loading, Problem, useLoad, When } from './parts';

/** /app/writepad: every Writepad project on MediaMake the person can open, the last changed first. */
export function WritepadProjects() {
  const { data, error, reload } = useLoad(writepadApi.projects, []);
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  const shown = data?.filter(p => !q || `${p.name} ${p.spaceName} ${p.description}`.toLowerCase().includes(q));

  return (
    <AppPage title="Writepad">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Writing projects</h2>
            <p className="text-sm text-muted-foreground">Read them here, talk about them, and accept each other&apos;s changes. Writing is done in the Writepad app.</p>
          </div>
          {!!data?.length && (
            <div className="relative w-full sm:w-72">
              <SearchIcon className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a project" aria-label="Find a project" className="pl-8" />
            </div>
          )}
        </div>
        {error && <Problem onRetry={reload}>{error}</Problem>}
        {!data && !error && <Loading />}
        {data?.length === 0 && (
          <Empty title="No writing projects here yet">Open a project in the Writepad app and press &ldquo;Connect to MediaMake&rdquo;. It shows up here, and in the space you choose.</Empty>
        )}
        {!!data?.length && !shown?.length && <Empty title={`No project matches “${query.trim()}”`} />}
        {!!shown?.length && (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {shown.map(p => (
              <ProjectRow key={p.id} project={p} />
            ))}
          </ul>
        )}
      </div>
    </AppPage>
  );
}

function ProjectRow({ project: p }: { project: ProjectView }) {
  return (
    <li>
      <Link href={`/app/writepad/${p.id}`} className="flex items-start gap-3 px-4 py-4 hover:bg-muted/50">
        <NotebookPenIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-medium">{p.name}</span>
          {p.description && <span className="line-clamp-2 text-sm text-muted-foreground">{p.description}</span>}
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              {p.personal ? <UserIcon className="size-3.5" /> : <UsersIcon className="size-3.5" />}
              {p.spaceName}
            </span>
            <span className="inline-flex items-center gap-1">
              <GitBranchIcon className="size-3.5" />
              {p.branches.length === 1 ? '1 draft' : `${p.branches.length} drafts`}
            </span>
            <span>
              Updated <When at={p.pushedAt ?? p.updatedAt} />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
