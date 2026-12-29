'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { rememberTab } from '@/components/app-shell/item-details';
import {
  ArrowLeftIcon,
  Loader2Icon,
  LockIcon,
} from 'lucide-react';
import {
  ProjectAccessPanel,
  RoleBadge,
} from '@/components/projects/project-access';
import { CopyLine } from './copy-line';
import { AssetsTab, isAssetKind, type Bundle, type Listing, type MediaItem } from './space-assets';
import { BrandTab } from './space-tabs';
import { CodeTab } from './space-code';
import { CloudSetupCard } from './space-cloud';
import { PlacesTab } from './space-places';
import { RunsTab } from './space-runs';
import { SettingsTab } from './space-settings';
import { SpaceMark } from './space-picture';
import type { RunsView } from '@/lib/space/runs';
import type { TodosView } from '@/lib/space/todos';
import { boardCards, boardCounts } from '@/lib/space/board';
import { ItemCards } from '@/components/app-shell/item-cards';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProjectRole } from '@/lib/editor/project-access';
import type { LinkedItemView } from '@/lib/space/links';
import type { SpaceCodeView, SpaceView } from '@/lib/space/space';
import { formatBytes } from '@/lib/projects/storage';
import type { SpaceStorage } from '@/lib/projects/storage-store';

interface Project {
  id: string;
  displayName: string;
  tags?: string[];
  /** The member's personal space: only theirs. */
  personal?: boolean;
  isOwned?: boolean;
  sharedRole?: ProjectRole;
  sharedWith?: unknown[];
  brandKit?: { assetCount: number; logo?: string };
  /** The picture its owner chose for it (lib/projects/picture). */
  picture?: string;
}

/** How often the Runs tab is read again while the page is looked at. */
const BOARD_REFRESH_MS = 30_000;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Could not load (${res.status})`);
  return json as T;
}

/** The one line that sets this project up on a member's computer, with a button to copy it. */
function SetUp({ projectId, personal = false }: { projectId: string; personal?: boolean }) {
  if (personal) {
    return (
      <section className="rounded-xl border bg-muted/30 p-4">
        <h2 className="text-sm font-semibold">Get your personal space on a computer</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Paste this line in a terminal, or give it to Claude. It brings in your skills, MCPs and apps, links them into Claude and shows what would go out and which files are waiting.
        </p>
        <div className="mt-3">
          <CopyLine line="mm space sync" label="the sync line" />
        </div>
      </section>
    );
  }
  return (
    <section className="rounded-xl border bg-muted/30 p-4">
      <h2 className="text-sm font-semibold">Set this space up on your computer</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Paste this line in a terminal, or give it to Claude. It signs you in, gets the project&apos;s skills, MCPs and apps, links them into Claude and shows its shared media.
      </p>
      <div className="mt-3">
        <CopyLine line={`mm space join ${projectId}`} label="the setup line" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Needs MediaMake on the computer (
        <a href="https://github.com/microfox-ai/mediamake/blob/main/install.md" target="_blank" rel="noreferrer" className="underline underline-offset-2">
          how to install
        </a>
        ) and the GitHub CLI signed in. Run it again any time to catch up.
      </p>
    </section>
  );
}

/**
 * One space in the app, one tab each: its code (its repo as GitHub shows
 * it: files, README, commits, who has it and where each computer stands),
 * its skills, MCPs and apps, its brand kit, its assets (what it keeps on MediaMake:
 * its productions, its releases and its media, with the space each uses), who can open it, which its owner
 * changes here, its runs and to-dos on one board (a production going through its skill's steps, and
 * the steps a session could not do where it ran, waiting for a place that can), where its steps can run (its cloud environments and the
 * computers open to it), and how to set it up: the line for a computer, and for a Claude cloud
 * environment the repos to add and the keys to set, and for its owner its
 * settings: its name, and deleting it. A personal space is
 * only its owner's, so it has no access panel. The files are reading only:
 * they are added and changed from Claude with the MediaMake Spaces MCP, or
 * `mm media sync`.
 */
export function ProjectDetail({
  projectId,
  me,
  oldEditor,
  space = null,
  linked = [],
  linkTargets = [],
  code = null,
  readmeHtml,
  about,
  storageHost,
  tab,
}: {
  /** The tab to open first (`?tab=`): code, skills, brand… */ tab?: string;
  /** The host of MediaMake's file storage, for a cloud environment with limited network access. */ storageHost?: string;
  /** The Code tab (lib/space/space spaceCodeView), with its README as HTML and its opening paragraph. */ code?: SpaceCodeView | null;
  readmeHtml?: string;
  about?: string;
  /** The items linked to this project from members' spaces; on the personal space, the member's own linked items. */ linked?: LinkedItemView[];
  /** The projects the viewer owns or edits: where they may link their own items. */ linkTargets?: { id: string; name: string }[];
  /** What was made for this project (its space), as its people's computers reported it. */ space?: SpaceView | null;
  projectId: string;
  /** The signed-in account. */ me?: string;
  /** Admins still reach the deprecated timeline editor. */ oldEditor?: boolean;
}) {
  const router = useRouter();
  const [project, setProject] = React.useState<Project | null>(null);
  const [productions, setProductions] = React.useState<Listing<Bundle> | null>(
    null,
  );
  const [releases, setReleases] = React.useState<Listing<Bundle> | null>(null);
  const [media, setMedia] = React.useState<Listing<MediaItem> | null>(null);
  const [storage, setStorage] = React.useState<SpaceStorage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [todos, setTodos] = React.useState<TodosView | null>(null);
  const [todosError, setTodosError] = React.useState<string | null>(null);
  const loadTodos = React.useCallback(
    () =>
      getJson<TodosView>(`/api/space/todos?project=${encodeURIComponent(projectId)}`)
        .then(view => {
          setTodos(view);
          setTodosError(null);
        })
        .catch(e => setTodosError(e.message)),
    [projectId],
  );
  const [runs, setRuns] = React.useState<RunsView | null>(null);
  const [runsError, setRunsError] = React.useState<string | null>(null);
  const loadRuns = React.useCallback(
    () =>
      getJson<RunsView>(`/api/space/runs?project=${encodeURIComponent(projectId)}`)
        .then(view => {
          setRuns(view);
          setRunsError(null);
        })
        .catch(e => setRunsError(e.message)),
    [projectId],
  );
  // the Runs tab's board: read at once, then every 30 seconds while the page is looked at, and
  // whenever its window is looked at again
  const [boardAt, setBoardAt] = React.useState<number | undefined>(undefined);
  const [boardBusy, setBoardBusy] = React.useState(false);
  const reading = React.useRef<Promise<void> | null>(null);
  const loadBoard = React.useCallback(() => {
    if (reading.current) return reading.current;
    setBoardBusy(true);
    reading.current = Promise.all([loadRuns(), loadTodos()]).then(() => {
      reading.current = null;
      setBoardAt(Date.now());
      setBoardBusy(false);
    });
    return reading.current;
  }, [loadRuns, loadTodos]);
  React.useEffect(() => {
    void loadBoard();
    let last = Date.now();
    const refresh = (least: number) => {
      if (document.visibilityState !== 'visible' || Date.now() - last < least) return;
      last = Date.now();
      void loadBoard();
    };
    const timer = window.setInterval(() => refresh(0), BOARD_REFRESH_MS);
    // focus and visibilitychange often come together: one read for the two
    const looked = () => refresh(2000);
    window.addEventListener('focus', looked);
    document.addEventListener('visibilitychange', looked);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', looked);
      document.removeEventListener('visibilitychange', looked);
    };
  }, [loadBoard]);

  React.useEffect(() => {
    const id = encodeURIComponent(projectId);
    getJson<Project>(`/api/project?id=${id}`)
      .then(setProject)
      .catch(e => setError(e.message));
    getJson<Listing<Bundle>>(
      `/api/project/productions?projectId=${id}&limit=100`,
    )
      .then(setProductions)
      .catch(() => setProductions({ total: 0, items: [] }));
    getJson<Listing<Bundle>>(`/api/project/releases?projectId=${id}&limit=100`)
      .then(setReleases)
      .catch(() => setReleases({ total: 0, items: [] }));
  }, [projectId]);

  // the media count and what the space stores, by kind: read again after an upload on the Assets tab
  const loadMediaCount = React.useCallback(() => {
    const id = encodeURIComponent(projectId);
    // only its total is shown here: the Assets tab's wall reads its own pages
    getJson<Listing<MediaItem>>(`/api/project/media?projectId=${id}&limit=1`)
      .then(setMedia)
      .catch(() => setMedia({ total: 0, items: [] }));
    // left out when it can't be counted
    getJson<SpaceStorage>(`/api/project/storage?projectId=${id}`)
      .then(setStorage)
      .catch(() => setStorage(null));
  }, [projectId]);
  React.useEffect(loadMediaCount, [loadMediaCount]);

  const back = (
    <Link
      href="/app/spaces"
      className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-3.5" /> All spaces
    </Link>
  );

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 lg:px-6">
        {back}
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          {error}
        </p>
      </div>
    );
  }

  const personal = project?.personal === true;
  const role: ProjectRole | undefined = project
    ? project.isOwned === false
      ? (project.sharedRole ?? 'viewer')
      : 'owner'
    : undefined;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 lg:px-6">
      {back}
      <div className="flex flex-wrap items-center gap-3">
        {project && (project.picture || project.brandKit?.logo) && (
          <SpaceMark picture={project.picture} logo={project.brandKit?.logo} name={project.displayName} personal={personal} />
        )}
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <span className="truncate">
              {project ? (
                personal ? (
                  'Your personal space'
                ) : (
                  project.displayName
                )
              ) : (
                <span className="text-muted-foreground">Loading…</span>
              )}
            </span>
            {role && !personal && <RoleBadge role={role} className="shrink-0" />}
            {personal && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <LockIcon className="size-3" aria-hidden /> Only you
              </span>
            )}
          </h1>
          {project && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {project.brandKit
                ? `Brand kit with ${project.brandKit.assetCount} file${project.brandKit.assetCount === 1 ? '' : 's'}`
                : 'No brand kit yet'}
              {storage && ` · ${formatBytes(storage.total)} stored`}
              {(project.tags ?? []).length > 0 &&
                ` · ${project.tags!.join(', ')}`}
            </p>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {oldEditor && (
            <Link
              href={`/core/editor?id=${encodeURIComponent(projectId)}`}
              className="text-xs text-muted-foreground underline underline-offset-4"
              title="Admins only: the deprecated Core editor"
            >
              Timelines in the old editor
            </Link>
          )}
        </div>
      </div>

      <Tabs defaultValue={isAssetKind(tab) ? 'assets' : tab === 'todos' ? 'runs' : (tab ?? 'code')} onValueChange={value => rememberTab(value)} className="gap-4">
        <div className="-mx-4 overflow-x-auto px-4">
          <TabsList>
            <Tab value="code" label="Code" />
            <Tab value="skills" label="Skills" count={(space?.items.length ?? 0) + linked.length} />
            <Tab value="brand" label="Brand" count={project?.brandKit?.assetCount} />
            <Tab value="assets" label="Assets" count={productions && releases && media ? productions.total + releases.total + media.total : undefined} />
            {!personal && <Tab value="people" label="People" count={project?.sharedWith ? project.sharedWith.length + 1 : undefined} />}
            <Tab value="runs" label="Runs" count={(runs && todos && boardCounts(boardCards(runs.runs, todos.todos)).open) || undefined} />
            {!personal && <Tab value="places" label="Where it runs" />}
            <Tab value="setup" label="Set up" />
            {(personal || role === 'owner') && <Tab value="settings" label="Settings" />}
          </TabsList>
        </div>

        <TabsContent value="code">
          <CodeTab code={code} readmeHtml={readmeHtml} about={about} space={space} projectId={projectId} personal={personal} projectName={project?.displayName} />
        </TabsContent>

        <TabsContent value="skills" className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            The skills, MCPs and apps {personal ? 'of your space, on every computer of yours' : `of this space: everyone on ${project?.displayName ?? 'the project'} gets them with mm space sync`}. Their code is in the Code tab.
          </p>
          <ItemCards
            space={space}
            audience={personal ? 'Only you' : `Everyone on ${project?.displayName ?? 'the project'}`}
            linked={linked}
            projects={linkTargets}
            unlinkFrom={!personal && project?.isOwned ? { id: projectId, name: project.displayName } : undefined}
            empty={
              personal
                ? 'Nothing yet. Ask Claude to make a skill for you.'
                : `Nothing made for this project yet. Ask Claude to "share <skill> with the ${project?.displayName ?? 'project'} project" and everyone on it gets it.`
            }
          />
          {!personal && (
            <p className="mt-1 text-xs text-muted-foreground">
              To add one of your own skills here and keep it yours, ask Claude to &quot;link &lt;skill&gt; to the {project?.displayName ?? 'project'} project&quot;.
            </p>
          )}
        </TabsContent>

        <TabsContent value="brand">
          {project ? (
            <BrandTab projectId={projectId} projectName={personal ? 'Your brand' : project.displayName} canEdit={role === 'owner' || role === 'admin' || role === 'editor'} me={me} used={storage?.brand} />
          ) : (
            <Loading />
          )}
        </TabsContent>

        <TabsContent value="assets">
          <AssetsTab projectId={projectId} projectName={personal ? 'my personal space' : project?.displayName} productions={productions} releases={releases} media={media} storage={storage} first={isAssetKind(tab) ? tab : undefined} canUpload={role === 'owner' || role === 'admin' || role === 'editor'} onMediaChanged={loadMediaCount} />
        </TabsContent>

        {!personal && (
          <TabsContent value="people">
            <ProjectAccessPanel projectId={projectId} me={me} layout="page" onLeft={() => router.push('/app/spaces')} />
          </TabsContent>
        )}

        <TabsContent value="runs">
          <RunsTab runs={runs} todos={todos} error={runsError ?? todosError} first={tab === 'todos' ? 'waiting' : undefined} updatedAt={boardAt} refreshing={boardBusy} onChanged={loadBoard} />
        </TabsContent>

        {!personal && (
          <TabsContent value="places">
            <PlacesTab projectId={projectId} />
          </TabsContent>
        )}

        <TabsContent value="setup" className="flex flex-col gap-3">
          <SetUp projectId={projectId} personal={personal} />
          <CloudSetupCard space={space} linked={linked} personal={personal} storage={storageHost} name={project?.displayName} />
          <p className="text-xs text-muted-foreground">
            Productions, releases and media are added from Claude: ask it to share or sync them (the MediaMake Spaces MCP, or{' '}
            <span className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">mm media sync</span>). Media can also be uploaded on the Assets tab, or saved from the web with Browse Hack.
          </p>
        </TabsContent>

        {project && (personal || role === 'owner') && (
          <TabsContent value="settings">
            <SettingsTab
              projectId={projectId}
              name={project.displayName}
              personal={personal}
              repo={space?.repo}
              people={(project.sharedWith?.length ?? 0) + 1}
              picture={project.picture}
              logo={project.brandKit?.logo}
              onRenamed={displayName => setProject(current => (current ? { ...current, displayName } : current))}
              onPicture={picture => setProject(current => (current ? { ...current, picture } : current))}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function Tab({ value, label, count }: { value: string; label: string; count?: number }) {
  return (
    <TabsTrigger value={value} className="flex-none px-3">
      {label}
      {count !== undefined && <span className="text-xs font-normal tabular-nums text-muted-foreground">{count}</span>}
    </TabsTrigger>
  );
}

const Loading = () => (
  <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
    <Loader2Icon className="size-3.5 animate-spin" /> Loading
  </p>
);
