'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FolderIcon, SearchIcon, StoreIcon, UserIcon, XIcon } from 'lucide-react';
import { ItemIcon } from '@/components/catalog/item-listing';
import { VideoThumb } from '@/components/catalog/video';
import { detailsKey } from '@/lib/app-shell/details-key';
import { KIND_LABEL, launchedAt, storeList, type AppItem } from '@/lib/app-shell/member';
import type { BrandMarks } from '@/lib/brand-kit';
import { markOf } from '@/lib/projects/picture';
import { headshotOf } from '@/lib/catalog/listing';
import { placeholderBackground } from '@/lib/catalog/video';
import type { SpaceItemView } from '@/lib/space/space';
import { cn } from '@/lib/utils';
import { StoreMeta } from './explore';
import { DetailsButton } from './item-details';

/**
 * Home's search and its lists. Under the "All on Store" heading, a search box with three tabs
 * (Store, My space, Projects), the way a search engine's results page has them, that sticks to
 * the top as the page scrolls. The words and the tab live in the address (`/app?q=…&in=…`),
 * written without a navigation, so New on Store can step aside while a search is on.
 */

const PARAM = 'q';
const TAB_PARAM = 'in';
const SEARCH_CHANGED = 'mm:home-search';
/** How many rows the list starts with, and adds each time its end comes into view. */
const PAGE = 8;

/** A word of the address (`/app?q=…&in=…`), and a way to change it without a navigation. */
function useParam(name: string, initial: string): [string, (value: string) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const read = () => setValue(new URL(window.location.href).searchParams.get(name) ?? '');
    read();
    window.addEventListener(SEARCH_CHANGED, read);
    window.addEventListener('popstate', read);
    return () => {
      window.removeEventListener(SEARCH_CHANGED, read);
      window.removeEventListener('popstate', read);
    };
  }, [name]);
  const write = (next: string) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set(name, next);
    else url.searchParams.delete(name);
    window.history.replaceState(window.history.state, '', url);
    window.dispatchEvent(new Event(SEARCH_CHANGED));
  };
  return [value, write];
}

/** The words searched for, from the address, and a way to change them. */
const useHomeSearch = (initial: string) => useParam(PARAM, initial);

/** Home's parts that step aside while a search is on (New on Store), so its results come first. */
export function HideWhileSearching({ initial = '', children }: { initial?: string; children: React.ReactNode }) {
  const [q] = useHomeSearch(initial);
  return q.trim() ? null : <>{children}</>;
}

const day = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** A project as Home shows it: its mark, its name and its space's items. */
export interface HomeProject {
  /** Its space's page: `/app/spaces/<projectId>`. */
  href: string;
  name: string;
  brand?: BrandMarks;
  /** A word under its name: `Your space`, `4 people`. */
  note: string;
  /** Its space, to open its items by (null until someone shared the first item into it). */
  spaceId?: string;
  items?: SpaceItemView[];
}

/** The member's own space for Home's My space tab: its page and its items. */
export interface HomeMySpace {
  href: string;
  spaceId?: string;
  items: SpaceItemView[];
}

const TABS = [
  { id: 'store', label: 'Store', icon: StoreIcon },
  { id: 'space', label: 'My space', icon: UserIcon },
  { id: 'projects', label: 'Projects', icon: FolderIcon },
] as const;
type Tab = (typeof TABS)[number]['id'];

const HEADING: Record<Tab, string> = { store: 'All on Store', space: 'My space', projects: 'Projects' };
const PLACEHOLDER: Record<Tab, string> = { store: 'Search the store', space: 'Search your space', projects: 'Search your projects' };

/** Every word in the text, whatever the case. */
const matches = (words: string, ...text: (string | undefined)[]) => {
  const hay = text.filter(Boolean).join(' ').toLowerCase();
  return words
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => hay.includes(word));
};
const itemMatches = (words: string, item: SpaceItemView) => matches(words, item.title, item.name, item.summary, KIND_LABEL[item.kind]?.one);

/**
 * Home's list, under its heading: the search box with its tabs, sticking to the top as the page
 * scrolls, then what the tab holds. Store: every item on the store, a row each, more as the end
 * comes into view (`items` is lib/app-shell/member › storeList: no internal skills). My space:
 * the items of the member's own space. Projects: their projects, each with the items its space
 * holds. The two space tabs show only where Spaces open for the member (`projects` not null).
 */
export function HomeFeed({
  items,
  initial = '',
  initialTab = '',
  mySpace,
  projects,
}: {
  items: AppItem[];
  initial?: string;
  initialTab?: string;
  mySpace?: HomeMySpace | null;
  projects?: HomeProject[] | null;
}) {
  const [q, setQ] = useHomeSearch(initial);
  const [tabWord, setTabWord] = useParam(TAB_PARAM, initialTab);
  const spacesOpen = Boolean(projects);
  const tabs = spacesOpen ? TABS : TABS.filter(tab => tab.id === 'store');
  const tab: Tab = tabs.some(t => t.id === tabWord) ? (tabWord as Tab) : 'store';
  const words = q.trim();

  // Where the box sticks: watched to give it a line under it once the page scrolls under it.
  const top = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = top.current;
    if (!el) return;
    const watcher = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  const pick = (next: Tab) => {
    setTabWord(next === 'store' ? '' : next);
    // a new tab starts at its top, under the box, when the page had scrolled past it
    if (stuck) top.current?.scrollIntoView({ block: 'start' });
  };

  const input = useRef<HTMLInputElement>(null);
  // "/" jumps to the search, as on Explore
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== '/' || target?.closest('input, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <section aria-label={HEADING[tab]} className="flex flex-col">
      <h2 className="text-lg font-semibold leading-tight tracking-tight">{HEADING[tab]}</h2>

      <div ref={top} aria-hidden className="h-3" />
      <div className={cn('sticky top-0 z-20 -mx-4 bg-background px-4 pt-3 lg:-mx-2 lg:px-2', stuck && 'border-b shadow-sm')}>
        <div role="search" className="group/search relative flex h-12 items-center rounded-full border bg-card shadow-sm transition-shadow focus-within:shadow-md hover:shadow-md">
          <SearchIcon className="pointer-events-none ml-4 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={input}
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={PLACEHOLDER[tab]}
            aria-label={PLACEHOLDER[tab]}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" onClick={() => (setQ(''), input.current?.focus())} aria-label="Clear the search" className="mr-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <XIcon className="size-5" aria-hidden />
            </button>
          )}
        </div>

        {tabs.length > 1 ? (
          <div role="tablist" aria-label="Search in" className="mt-1 flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => pick(id)}
                className={cn(
                  'inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-[3px] px-3 pb-2 pt-2.5 text-sm transition-colors',
                  tab === id ? 'border-primary font-medium text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="h-3" />
        )}
      </div>

      <div className="pt-4">
        {tab === 'store' && <StoreResults items={items} words={words} />}
        {tab === 'space' && <SpaceResults space={mySpace ?? null} words={words} />}
        {tab === 'projects' && <ProjectResults projects={projects ?? []} words={words} />}
      </div>
    </section>
  );
}

/** How many there are, or what was searched for. */
function Count({ count, words, one }: { count: number; words: string; one: string }) {
  return (
    <p className="mb-4 text-xs text-muted-foreground">
      {count} {count === 1 ? one : `${one}s`}
      {words && <> for “{words}”</>}
    </p>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** The Store tab: every item on the store, a row each, more of them as the end of the list comes into view. */
function StoreResults({ items, words }: { items: AppItem[]; words: string }) {
  const list = useMemo(() => (words ? storeList(items, words) : items), [items, words]);
  const [count, setCount] = useState(PAGE);
  useEffect(() => setCount(PAGE), [words]);
  const end = useRef<HTMLDivElement>(null);
  const more = count < list.length;
  useEffect(() => {
    const el = end.current;
    if (!el || !more) return;
    // a new watcher after each batch: when the end is still in view, the next batch follows
    const watcher = new IntersectionObserver(entries => entries.some(entry => entry.isIntersecting) && setCount(n => n + PAGE), { rootMargin: '600px 0px' });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [more, count]);

  return (
    <>
      <Count count={list.length} words={words} one="item" />
      {list.length ? (
        <ul className="flex flex-col gap-4">
          {list.slice(0, count).map(item => (
            <li key={item.id}>
              <FeedRow item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>
          Nothing matches.{' '}
          <Link href={`/app/explore?q=${encodeURIComponent(words)}`} className="font-medium text-foreground underline underline-offset-4">
            Search in Explore
          </Link>
        </Empty>
      )}
      {more ? <div ref={end} aria-hidden className="h-8" /> : list.length > PAGE ? <p className="py-4 text-center text-xs text-muted-foreground">That is everything on the store.</p> : null}
    </>
  );
}

/** The My space tab: the items in the member's own space, a row each. */
function SpaceResults({ space, words }: { space: HomeMySpace | null; words: string }) {
  const list = useMemo(() => (space?.items ?? []).filter(item => !words || itemMatches(words, item)), [space, words]);
  if (!space?.items.length)
    return (
      <Empty>
        Nothing in your space yet.{' '}
        <Link href={space?.href ?? '/app/spaces'} className="font-medium text-foreground underline underline-offset-4">
          Open Spaces
        </Link>
      </Empty>
    );
  return (
    <>
      <Count count={list.length} words={words} one="item" />
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map(item => (
            <li key={item.key}>
              <SpaceRow item={item} spaceId={space.spaceId} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nothing in your space matches.</Empty>
      )}
    </>
  );
}

/** The Projects tab: each project the member is on, with the items its space holds (those that match, with a search on). */
function ProjectResults({ projects, words }: { projects: HomeProject[]; words: string }) {
  const list = useMemo(
    () =>
      projects
        .map(project => {
          const items = project.items ?? [];
          if (!words) return { project, items };
          if (matches(words, project.name)) return { project, items };
          const hits = items.filter(item => itemMatches(words, item));
          return hits.length ? { project, items: hits } : null;
        })
        .filter((hit): hit is { project: HomeProject; items: SpaceItemView[] } => Boolean(hit)),
    [projects, words],
  );
  if (!projects.length) return <Empty>You are on no project yet.</Empty>;
  return (
    <>
      <Count count={list.length} words={words} one="project" />
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map(({ project, items }) => (
            <li key={project.href}>
              <ProjectRow project={project} items={items} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No project or item in them matches.</Empty>
      )}
    </>
  );
}

/** A project's mark: its picture, else its favicon, else its logo, else its first letter on its own colour. */
export function ProjectMark({ project }: { project: Pick<HomeProject, 'name' | 'brand'> }) {
  const src = markOf(project.brand);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={project.brand?.picture ? 'size-full object-cover' : 'size-full object-contain p-2'} />
  ) : (
    <span aria-hidden className="flex size-full items-center justify-center text-xl font-semibold text-white" style={{ background: placeholderBackground(project.name) }}>
      {project.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** One item of a space: its letter mark, its name, what it is and a line about it. All of it opens the item's page. */
function SpaceRow({ item, spaceId }: { item: SpaceItemView; spaceId?: string }) {
  return (
    <article className="group relative flex items-start gap-3 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md">
      <ItemIcon id={item.key} title={item.title} className="size-11 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h3 className="text-sm font-semibold leading-snug">
          <DetailsButton detailsKey={spaceId ? detailsKey.space(spaceId, item.key) : undefined} cover className="line-clamp-1 hover:no-underline">
            {item.title}
          </DetailsButton>
        </h3>
        <p className="text-xs text-muted-foreground">
          {KIND_LABEL[item.kind]?.one ?? item.kind}
          {item.version && <> · v{item.version}</>}
        </p>
        {item.summary && <p className="line-clamp-2 text-xs text-muted-foreground sm:text-sm">{item.summary}</p>}
      </div>
    </article>
  );
}

/** One project: its mark, its name and who is on it, then its items as chips. The card opens the project's space. */
function ProjectRow({ project, items }: { project: HomeProject; items: SpaceItemView[] }) {
  const shown = items.slice(0, 6);
  return (
    <article className="group relative flex gap-3 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md sm:gap-4">
      <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-background">
        <ProjectMark project={project} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h3 className="text-sm font-semibold leading-snug sm:text-base">
          <Link href={project.href} className="line-clamp-1 outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:underline">
            {project.name}
          </Link>
        </h3>
        <p className="text-xs text-muted-foreground">
          {project.note} · {(project.items ?? []).length} item{(project.items ?? []).length === 1 ? '' : 's'}
        </p>
        {shown.length > 0 && (
          <ul className="relative z-10 flex flex-wrap gap-1.5">
            {shown.map(item => (
              <li key={item.key}>
                <DetailsButton
                  detailsKey={project.spaceId ? detailsKey.space(project.spaceId, item.key) : undefined}
                  className="inline-flex max-w-56 items-center gap-1 truncate rounded-full border bg-background px-2.5 py-0.5 text-xs hover:bg-muted hover:no-underline"
                >
                  {item.title}
                </DetailsButton>
              </li>
            ))}
            {items.length > shown.length && <li className="px-1 py-0.5 text-xs text-muted-foreground">+{items.length - shown.length} more</li>}
          </ul>
        )}
      </div>
    </article>
  );
}

/** One item as a search result: its picture on the left, the rest beside it. All of it opens the item's page. */
function FeedRow({ item }: { item: AppItem }) {
  return (
    <article className="group relative flex gap-3 rounded-xl sm:gap-4">
      <VideoThumb
        id={item.id}
        title={item.video?.title || item.title}
        src={headshotOf(item)}
        size="sm"
        className={cn('w-36 shrink-0 self-start rounded-xl border transition-shadow group-hover:shadow-md sm:w-56 xl:w-64', item.locked && 'opacity-60')}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold leading-snug sm:text-base">
          {item.kind !== 'skill' && <ItemIcon id={item.id} title={item.title} src={item.icon} className="size-6 rounded-md text-xs" />}
          <DetailsButton detailsKey={detailsKey.catalog(item.id)} href={item.page} cover className="line-clamp-2 hover:no-underline">
            {item.title}
          </DetailsButton>
        </h3>
        <StoreMeta item={item} note={day(launchedAt(item))} />
        <p className="line-clamp-2 text-xs text-muted-foreground sm:text-sm">{item.summary}</p>
      </div>
    </article>
  );
}
