'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, SearchIcon, XIcon } from 'lucide-react';
import { Chip } from '@/components/app-shell/explore';
import { VideoThumb } from '@/components/catalog/video';
import { Hint, isTextField } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { styleOf } from '@/lib/lyric-maker/score';
import { searchStyles, type StyleFilters } from '@/lib/lyric-maker/search';
import { cardOf, shelf, type ShelfCard } from '@/lib/lyric-maker/shelf';
import { cn } from '@/lib/utils';
import { NO_ENGINE, useLyricMaker } from './store';

/*
 * /lyric-maker, the Lyric Maker: browse the shelf of typography styles, play any of them over a song,
 * set a style for each section of it (the score) and save the result. The styles on the left, the
 * player with the score under it in the middle, the song and the chosen style's options on the right;
 * under 900 px wide the three are tabs.
 */

const NARROW = '(max-width: 899px)';

/** Whether the page is narrower than 900 px; null until the browser says. */
function useNarrow(): boolean | null {
  const [narrow, setNarrow] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return narrow;
}

const cards: ShelfCard[] = shelf?.styles ?? [];

const filtersOn = (f: StyleFilters) => !!(f.q?.trim() || f.unit || f.lead || f.suits || f.script || f.mixes || Object.values(f.traits ?? {}).some(words => words.length));

/** The style the section in focus plays (the default's when it has none of its own). */
function useFocusedStyle(): string | null {
  return useLyricMaker(s => styleOf(s.score[s.focus] ?? s.score.default)?.id ?? null);
}

/* ---------- The header ---------- */

function Search({ onSearch }: { onSearch: () => void }) {
  const filters = useLyricMaker(s => s.filters);
  const setFilters = useLyricMaker(s => s.setFilters);
  const shown = useMemo(() => searchStyles(cards, filters).length, [filters]);
  const input = useRef<HTMLInputElement>(null);

  // "/" jumps to the search, as on Explore
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || isTextField(e.target)) return;
      e.preventDefault();
      onSearch();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSearch]);

  return (
    <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
      <div className="relative min-w-0 flex-1 sm:max-w-md">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          value={filters.q ?? ''}
          onChange={e => {
            onSearch();
            setFilters({ ...filters, q: e.target.value });
          }}
          onKeyDown={e => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (filters.q) setFilters({ ...filters, q: '' });
            else e.currentTarget.blur();
          }}
          placeholder="Search styles: a feel, a word, a section…"
          aria-label="Search styles"
          className="h-9 pl-9 pr-9"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>
      </div>
      {/* Task 8's filter menus go here */}
      <div role="group" aria-label="Filters" className="flex items-center gap-1.5 empty:hidden" />
      {shelf && (
        <p className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground" aria-live="polite">
          <span>
            {filtersOn(filters) ? `${shown} of ${cards.length}` : cards.length} styles
          </span>
          {filtersOn(filters) && (
            <button type="button" onClick={() => setFilters({})} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <XIcon className="size-3.5" /> Clear
            </button>
          )}
        </p>
      )}
    </div>
  );
}

function Header({ onSearch }: { onSearch: () => void }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-2 py-2">
      <Hint label="Back to the app" side="bottom">
        <Button asChild variant="ghost" size="sm" className="h-8 px-2" aria-label="Back to the app">
          <Link href="/app">
            <ArrowLeftIcon className="size-4" />
          </Link>
        </Button>
      </Hint>
      <span className="text-sm font-semibold sm:mr-2">Lyric Maker</span>
      <Search onSearch={onSearch} />
    </header>
  );
}

/* ---------- The panes ---------- */

/** A pane's part: its heading and one plain line, then what it holds. */
function Section({ title, line, children, className }: { title: string; line?: string; children?: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-1', className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {line && <p className="text-xs text-muted-foreground">{line}</p>}
      {children}
    </section>
  );
}

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/**
 * Chips on one line: those that don't fit are hidden (and out of the tab order), never wrapped to a
 * second line or scrolled; measured again whenever the card's width changes.
 */
function OneLine({ children }: { children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const chips = [...el.children] as HTMLElement[];
      for (const chip of chips) chip.style.visibility = '';
      const top = chips[0]?.offsetTop ?? 0;
      for (const chip of chips) if (chip.offsetTop > top) chip.style.visibility = 'hidden';
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children]);
  return (
    <div ref={row} role="group" aria-label="Tags" className="flex h-6 min-w-0 flex-wrap items-center gap-1.5 overflow-hidden">
      {children}
    </div>
  );
}

/** One style: its picture (for now its name on its own colour), what it is, and chips that filter by its words. Clicking it sets the style of the section in focus. */
function StyleCard({ card, chosen }: { card: ShelfCard; chosen: boolean }) {
  const filters = useLyricMaker(s => s.filters);
  const setFilters = useLyricMaker(s => s.setFilters);
  const pickStyle = useLyricMaker(s => s.pickStyle);
  const chips: { group: 'unit' | 'lead' | 'suits'; label: string; word: string }[] = [
    ...listOf(card.traits?.unit).map(word => ({ group: 'unit' as const, label: 'Unit', word })),
    ...listOf(card.traits?.lead).map(word => ({ group: 'lead' as const, label: 'Star', word })),
    ...(card.suits ?? []).slice(0, 3).map(word => ({ group: 'suits' as const, label: 'Suits', word })),
  ];
  return (
    <article className="group relative flex flex-col gap-2.5">
      <VideoThumb
        id={card.id}
        title={card.name}
        className={cn('rounded-xl border transition-shadow group-hover:shadow-md', chosen && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
      />
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="truncate text-sm font-semibold leading-snug">
          <button
            type="button"
            aria-pressed={chosen}
            onClick={() => pickStyle(card.id)}
            className="cursor-pointer text-left underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {card.name}
          </button>
        </h3>
        <p className="line-clamp-2 text-xs text-muted-foreground">{card.about}</p>
        {/* above the card's own button, so a chip filters instead of picking */}
        <div className="relative z-10">
          <OneLine>
            {chips.map(({ group, label, word }) => (
              <Chip
                key={`${group}:${word}`}
                small
                active={filters[group] === word}
                title={`${label}: ${word}. Click to show only these`}
                onClick={() => setFilters({ ...filters, [group]: filters[group] === word ? undefined : word })}
              >
                {word}
              </Chip>
            ))}
          </OneLine>
        </div>
      </div>
    </article>
  );
}

function StylesList() {
  const filters = useLyricMaker(s => s.filters);
  const setFilters = useLyricMaker(s => s.setFilters);
  const chosen = useFocusedStyle();
  const shown = useMemo(() => searchStyles(cards, filters), [filters]);
  if (!shelf)
    return <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">The list of styles is missing from this copy of the site.</div>;
  if (!shown.length)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        No style matches.
        <Button variant="outline" size="sm" onClick={() => setFilters({})}>
          <XIcon /> Clear the search
        </Button>
      </div>
    );
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-6">
      {shown.map(card => (
        <StyleCard key={card.id} card={card} chosen={card.id === chosen} />
      ))}
    </div>
  );
}

/** On a phone the pane's own tabs are a second level under the page's: plain words, the open one underlined. */
const SUB_LIST = 'h-9 w-full justify-start gap-5 rounded-none border-b bg-transparent p-0';
const SUB_TRIGGER =
  'h-9 flex-none rounded-none border-0 border-b-2 border-transparent px-0 text-xs text-muted-foreground shadow-none data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:text-muted-foreground dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent';

/** Styles, My looks and References. */
function LeftPane({ narrow = false }: { narrow?: boolean }) {
  return (
    <Tabs defaultValue="styles" className="h-full min-h-0 gap-0">
      <div className={cn('shrink-0', narrow ? 'px-4 pb-1 pt-1' : 'p-4 pb-3')}>
        <TabsList className={cn('w-full', narrow && SUB_LIST)}>
          {[
            ['styles', 'Styles'],
            ['looks', 'My looks'],
            ['references', 'References'],
          ].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className={cn(narrow && SUB_TRIGGER)}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="styles" className="min-h-0 overflow-y-auto px-4 pb-4 pt-1">
        <StylesList />
      </TabsContent>
      <TabsContent value="looks" className="min-h-0 overflow-y-auto px-4 pb-4 pt-1">
        <Section title="My looks" line="Save a look you like (a style for each part of a song, with its settings) and it shows here, ready for another song or to share." />
      </TabsContent>
      <TabsContent value="references" className="min-h-0 overflow-y-auto px-4 pb-4 pt-1">
        <Section title="References" line="The videos the styles were studied from show here, searched with the same box, each with the styles made from it." />
      </TabsContent>
    </Tabs>
  );
}

/** The player's place, and the score under it. */
function PlayerPane() {
  const id = useFocusedStyle();
  const card = id ? cardOf(id) : undefined;
  const noEngine = useLyricMaker(s => s.phase === 'error' && !s.engine);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4">
        {card && !noEngine ? (
          <VideoThumb id={card.id} title={card.name} className="rounded-xl border" />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center rounded-xl border bg-muted p-6 text-center text-sm text-muted-foreground">
            {noEngine ? NO_ENGINE : 'Pick a style to play it.'}
          </div>
        )}
        <Section title="Score" line="The style for the whole song, and one for each part of it (verse, chorus…) once you pick a song." />
      </div>
    </div>
  );
}

/** The song, the chosen style's options and its example references. */
function DetailsPane() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-6 p-4">
        <Section title="Transcript" line="Each style plays its own sample lines until you pick a song: a project or a transcript file." />
        <Section title="Options" line="Pick a style to change its size, colours, font and timing here." />
        <Section title="Example references" line="Pick a style to see the videos it was made from." />
      </div>
    </div>
  );
}

/* ---------- The page ---------- */

export function LyricMakerWorkspace() {
  const init = useLyricMaker(s => s.init);
  const narrow = useNarrow();
  const picked = useLyricMaker(s => styleOf(s.score.default)?.id ?? null);
  const [tab, setTab] = useState(() => (picked ? 'player' : 'styles'));
  const showStyles = useCallback(() => setTab('styles'), []);

  useEffect(() => {
    void init();
  }, [init]);

  // on a phone, a style once picked is seen on the player
  const lastPicked = useRef(picked);
  useEffect(() => {
    if (picked && picked !== lastPicked.current) setTab('player');
    lastPicked.current = picked;
  }, [picked]);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      <Header onSearch={showStyles} />
      {narrow === null ? null : narrow ? (
        <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
          <div className="shrink-0 px-4 py-2">
            <TabsList className="w-full">
              <TabsTrigger value="styles">Browse</TabsTrigger>
              <TabsTrigger value="player">Player</TabsTrigger>
              <TabsTrigger value="details">Details</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="styles" className="relative min-h-0">
            <div className="absolute inset-0">
              <LeftPane narrow />
            </div>
          </TabsContent>
          <TabsContent value="player" className="relative min-h-0">
            <div className="absolute inset-0">
              <PlayerPane />
            </div>
          </TabsContent>
          <TabsContent value="details" className="relative min-h-0">
            <div className="absolute inset-0">
              <DetailsPane />
            </div>
          </TabsContent>
        </Tabs>
      ) : (
        <ResizablePanelGroup direction="horizontal" autoSaveId="lyric-maker" className="min-h-0 flex-1">
          <ResizablePanel defaultSize={35} minSize={20} maxSize={45}>
            <LeftPane />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize={40} minSize={30}>
            <PlayerPane />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize={25} minSize={16} maxSize={40}>
            <DetailsPane />
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  );
}
