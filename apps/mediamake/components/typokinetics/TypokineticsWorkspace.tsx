'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, SearchIcon, XIcon } from 'lucide-react';
import { Hint, isTextField } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { styleOf } from '@/lib/typokinetics/score';
import { searchStyles, type StyleFilters } from '@/lib/typokinetics/search';
import { shelf } from '@/lib/typokinetics/shelf';
import { cn } from '@/lib/utils';
import { Filters } from './Filters';
import { LooksPanel } from './LooksPanel';
import type { LeftTab } from './looks-store';
import { looks, startLink, useLooks } from './use-looks';
import { PlayerPanel } from './PlayerPanel';
import { ReferencesPanel } from './ReferencesPanel';
import { useReferences } from './references-store';
import { ScoreRows } from './ScoreRows';
import { Section, SidePanel } from './SidePanel';
import { useTypokinetics } from './store';
import { cards, StylesPanel } from './StylesPanel';

/*
 * /typokinetics, Typokinetics: browse the shelf of typography styles, play any of them over a song,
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

const filtersOn = (f: StyleFilters) => !!(f.q?.trim() || f.unit || f.lead || f.suits || f.script || f.mixes || Object.values(f.traits ?? {}).some(words => words.length));

/* ---------- The header ---------- */

function Search({ onSearch }: { onSearch: () => void }) {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const tab = useLooks(s => s.tab);
  const onLooks = tab === 'looks';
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
    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto sm:flex-1">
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
          placeholder={onLooks ? 'Search your looks: a name, a style, a feel…' : tab === 'references' ? 'Search references: a word, a move, a feel…' : 'Search styles: a feel, a word, a section…'}
          aria-label={onLooks ? 'Search your looks' : tab === 'references' ? 'Search references' : 'Search styles'}
          className="h-9 pl-9 pr-9"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>
      </div>
      {/* on a phone, a row of their own under the search that scrolls sideways inside itself */}
      {/* they filter the styles only: off the Styles tab they keep their place on a wide screen (no jump) and go on a phone */}
      <Filters
        inert={tab !== 'styles'}
        className={cn(
          'order-last -mx-2 w-[calc(100%+1rem)] overflow-x-auto px-2 sm:order-none sm:mx-0 sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0',
          tab !== 'styles' && 'max-sm:hidden sm:invisible',
        )}
      />
      {shelf && tab === 'styles' && (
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
      <span className="text-sm font-semibold sm:mr-2">Typokinetics</span>
      <Search onSearch={onSearch} />
    </header>
  );
}

/* ---------- The panes ---------- */

/** On a phone the pane's own tabs are a second level under the page's: plain words, the open one underlined. */
const SUB_LIST = 'h-9 w-full justify-start gap-5 rounded-none border-b bg-transparent p-0';
const SUB_TRIGGER =
  'h-9 flex-none rounded-none border-0 border-b-2 border-transparent px-0 text-xs text-muted-foreground shadow-none data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:text-muted-foreground dark:data-[state=active]:border-foreground dark:data-[state=active]:bg-transparent';

/** Styles, My looks and References. */
function LeftPane({ narrow = false }: { narrow?: boolean }) {
  const tab = useLooks(s => s.tab);
  return (
    <Tabs value={tab} onValueChange={value => looks.getState().showTab(value as LeftTab)} className="h-full min-h-0 gap-0">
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
        <StylesPanel />
      </TabsContent>
      <TabsContent value="looks" className="min-h-0 overflow-y-auto px-4 pb-4 pt-1">
        <Section title="My looks" line="Save a look you like (a style for each part of a song, with its settings) and it shows here, ready for another song or to share." />
        <LooksPanel />
      </TabsContent>
      <TabsContent value="references" className="min-h-0 overflow-y-auto px-4 pb-4 pt-1">
        <Section title="References" line="The videos the styles were studied from, each with the styles made from it." className="mb-3" />
        <ReferencesPanel />
      </TabsContent>
    </Tabs>
  );
}

/** The player, and the score under it. */
function PlayerPane() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4">
        <PlayerPanel />
        <Section title="Score" className="gap-3">
          <ScoreRows />
        </Section>
      </div>
    </div>
  );
}

/* ---------- The page ---------- */

export function TypokineticsWorkspace() {
  const init = useTypokinetics(s => s.init);
  const narrow = useNarrow();
  const picked = useTypokinetics(s => styleOf(s.score.default)?.id ?? null);
  const [tab, setTab] = useState(() => (picked ? 'player' : 'styles'));
  const showStyles = useCallback(() => setTab('styles'), []);
  // on a phone, "Show all" under Example references opens the Browse tab's References
  const asked = useReferences(s => s.asked);
  useEffect(() => {
    if (asked) setTab('styles');
  }, [asked]);

  useEffect(() => {
    // the link first: a ?s= score is the page's from the start, a ?look= is read once
    void init(startLink());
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
              <SidePanel />
            </div>
          </TabsContent>
        </Tabs>
      ) : (
        <ResizablePanelGroup
          direction="horizontal"
          /* the panes' sizes are kept under the page's first name (Lyric Maker), so they outlive the rename */
          autoSaveId="lyric-maker"
          className="min-h-0 flex-1"
        >
          <ResizablePanel defaultSize={35} minSize={20} maxSize={45}>
            <LeftPane />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize={40} minSize={30}>
            <PlayerPane />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize={25} minSize={16} maxSize={40}>
            <SidePanel />
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  );
}
