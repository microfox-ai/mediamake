'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FilesIcon, GitBranchIcon, GitPullRequestIcon, MessageSquareTextIcon, UserIcon, UsersIcon } from 'lucide-react';
import { AppPage } from '@/components/app-shell/app-page';
import { cn } from '@/lib/utils';
import type { ProjectSummary } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { DraftsTab } from './drafts-tab';
import { FilesTab } from './files-tab';
import { NotesTab } from './notes-tab';
import { EditInWritepad, Loading, Problem, useLoad } from './parts';
import { SuggestionsTab } from './suggestions-tab';

/** Where on the page someone is: kept in the address, so a link opens the same thing. */
export interface Place {
  tab?: Tab;
  draft?: string;
  /** A folder of the Files tab. */
  dir?: string;
  /** A document of the Files tab. */
  path?: string;
  /** A note or a suggestion. */
  n?: string;
}
type Tab = 'files' | 'drafts' | 'notes' | 'suggestions';

export interface TabProps {
  project: ProjectSummary;
  place: Place;
  /** Goes to another place on this page. */
  go: (place: Place) => void;
  href: (place: Place) => string;
  /** Something changed that the tabs count. */
  changed: () => void;
}

/** /app/writepad/[id]: a writing project, laid out like a repository on GitHub, in a writer's words. */
export function WritepadProject({ id }: { id: string }) {
  const { data: project, error, reload } = useLoad(() => writepadApi.project(id), [id]);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const at = (key: string) => params?.get(key) ?? undefined;
  const tab = (['drafts', 'notes', 'suggestions'] as const).find(t => t === at('tab')) ?? 'files';
  const place: Place = { tab, draft: at('draft'), dir: at('dir'), path: at('path'), n: at('n') };

  const href = (to: Place) => {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries(to)) if (value && !(key === 'tab' && value === 'files')) q.set(key, value);
    return q.size ? `${pathname}?${q}` : `${pathname}`;
  };
  const go = (to: Place) => router.push(href(to));

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = project
    ? [
        { key: 'files', label: 'Files', icon: <FilesIcon className="hidden size-4 sm:block" /> },
        { key: 'drafts', label: 'Drafts', icon: <GitBranchIcon className="hidden size-4 sm:block" />, count: project.branches.length },
        { key: 'notes', label: 'Notes', icon: <MessageSquareTextIcon className="hidden size-4 sm:block" />, count: project.openNotes },
        { key: 'suggestions', label: 'Suggestions', icon: <GitPullRequestIcon className="hidden size-4 sm:block" />, count: project.openSuggestions },
      ]
    : [];
  const props = project && { project, place, go, href, changed: reload };

  return (
    <AppPage title="Writepad">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 lg:px-6">
        {error && <Problem onRetry={reload}>{error}</Problem>}
        {!project && !error && <Loading />}
        {props && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex min-w-0 flex-wrap items-center gap-x-2 text-xl">
                  <Link href="/app/writepad" className="text-muted-foreground hover:text-foreground hover:underline">
                    Writepad
                  </Link>
                  <span className="text-muted-foreground">/</span>
                  <Link href={pathname ?? '#'} className="min-w-0 break-words font-semibold hover:underline">
                    {props.project.name}
                  </Link>
                </h2>
                {props.project.description && <p className="mt-1 text-sm text-muted-foreground">{props.project.description}</p>}
                <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                  {props.project.personal ? <UserIcon className="size-3.5" /> : <UsersIcon className="size-3.5" />}
                  {props.project.spaceName}
                </p>
              </div>
              <EditInWritepad project={id} draft={place.draft} path={tab === 'files' ? place.path : undefined} label="Open in Writepad" />
            </div>
            <nav aria-label="Project" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none]">
              {tabs.map(t => (
                <Link
                  key={t.key}
                  // the draft being read stays picked between Files and the others
                  href={href({ tab: t.key, draft: t.key === 'files' ? place.draft : undefined })}
                  aria-current={tab === t.key ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-2.5 py-2 text-sm sm:px-3 font-medium',
                    tab === t.key ? 'border-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.icon}
                  {t.label}
                  {!!t.count && <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{t.count}</span>}
                </Link>
              ))}
            </nav>
            {tab === 'files' && <FilesTab {...props} />}
            {tab === 'drafts' && <DraftsTab {...props} />}
            {tab === 'notes' && <NotesTab {...props} />}
            {tab === 'suggestions' && <SuggestionsTab {...props} />}
          </>
        )}
      </div>
    </AppPage>
  );
}

/** Whether the person writes in the project (its editors do), or only reads and comments. */
export const canWriteIn = (project: ProjectSummary) => project.role !== 'viewer';
