'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, EyeIcon, EyeOffIcon, PlusIcon, SearchIcon, ShoppingBagIcon, StarIcon, WholeWordIcon, XIcon } from 'lucide-react';
import { Chip } from '@/components/app-shell/explore';
import { Hint, isTextField } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { groupsOf, kindOf, KINDS, type Look, type LookKind } from '@/lib/typokinetics/catalog';
import { shelf } from '@/lib/typokinetics/shelf';
import { cn } from '@/lib/utils';
import { CartPanel } from './CartPanel';
import { FontMixBuilder } from './FontMixBuilder';
import { useLivePane } from './live-cards';
import { LookCard } from './LookCard';
import { LookView, useOpenLook } from './LookView';
import { CATALOG, ownLettering, REPO_AVAILABLE, useSelector, useShownLooks, useTabLooks } from './selector-store';
import { TryFont, TryWords } from './TryIn';

/*
 * /typokinetics, Typokinetics: a place to pick the look of a song's lyrics. Three kinds of look are
 * browsed (word effects, layouts, font mixes), each one playing on its card, the most starred first.
 * A card opens its look in the view, with its settings beside it; a star keeps one, + Add puts it in
 * the cart with a note on how it is meant to be used, and the cart copies as one prompt for an AI.
 * Every look can be tried in any Google font and on the person's own words: neither is copied.
 */

const NARROW = '(max-width: 1023px)';

/** Whether the page is narrower than 1024 px (the cart is then a sheet); null until the browser says. */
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

/* ---------- The header ---------- */

function Search() {
  const kind = useSelector(s => s.kind);
  const q = useSelector(s => s.q);
  const setQ = useSelector(s => s.setQ);
  const input = useRef<HTMLInputElement>(null);
  // "/" jumps to the search, as on Explore
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || isTextField(e.target)) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const label = `Search ${kindOf(kind).label.toLowerCase()}`;
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-md">
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={input}
        type="search"
        value={q}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          if (q) setQ('');
          else e.currentTarget.blur();
        }}
        placeholder={`${label}: a feel, a word, a font…`}
        aria-label={label}
        className="h-9 pl-9 pr-9"
      />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>
    </div>
  );
}

function Header({ onCart }: { onCart?: () => void }) {
  const count = useSelector(s => s.cart.items.length);
  return (
    <header className="flex shrink-0 items-center gap-x-3 border-b px-2 py-2">
      <Hint label="Back to the app" side="bottom">
        <Button asChild variant="ghost" size="sm" className="h-8 px-2" aria-label="Back to the app">
          <Link href="/app">
            <ArrowLeftIcon className="size-4" />
          </Link>
        </Button>
      </Hint>
      <span className="hidden text-sm font-semibold sm:mr-2 sm:inline">Typokinetics</span>
      <Search />
      {onCart && (
        <Button variant={count ? 'default' : 'outline'} size="sm" className="ml-auto h-9 shrink-0 gap-1.5" onClick={onCart}>
          <ShoppingBagIcon className="size-4" />
          Cart
          <span className="tabular-nums" aria-label={`${count} in the cart`}>
            {count}
          </span>
        </Button>
      )}
    </header>
  );
}

/* ---------- The tabs and what they filter by ---------- */

function Toolbar() {
  const kind = useSelector(s => s.kind);
  const setKind = useSelector(s => s.setKind);
  const starredOnly = useSelector(s => s.starredOnly);
  const setStarredOnly = useSelector(s => s.setStarredOnly);
  const stars = useSelector(s => s.stars.length);
  const mixes = useSelector(s => s.mixes.length);
  const font = useSelector(s => s.font);
  const hideOwn = useSelector(s => s.hideOwn);
  const setHideOwn = useSelector(s => s.setHideOwn);
  const byWord = useSelector(s => s.byWord);
  const setByWord = useSelector(s => s.setByWord);
  const looks = useTabLooks(kind);
  const wordByWord = useMemo(() => looks.filter(look => look.wordByWord).length, [looks]);
  // how many looks of this tab can't show the font being tried
  const own = useMemo(() => (font ? looks.filter(ownLettering).length : 0), [font, looks]);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
      <Tabs value={kind} onValueChange={value => setKind(value as LookKind)} className="max-w-full">
        <TabsList className="max-w-full">
          {KINDS.map(k => (
            <TabsTrigger key={k.kind} value={k.kind} className="gap-1.5 px-2.5 sm:px-3">
              {k.label}
              <span className="text-xs tabular-nums opacity-60">{CATALOG[k.kind].length + (k.kind === 'fonts' ? mixes : 0)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <Button variant="outline" size="sm" aria-pressed={starredOnly} onClick={() => setStarredOnly(!starredOnly)} className="h-8 gap-1.5 text-xs font-normal aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background">
        <StarIcon className={cn('size-3.5', !starredOnly && stars > 0 && 'text-amber-500')} fill={stars > 0 ? 'currentColor' : 'none'} />
        Starred
        <span className="tabular-nums opacity-70">{stars}</span>
      </Button>
      {kind === 'effect' && wordByWord > 0 && (
        <Hint label={byWord ? 'Show every word effect again' : 'Only the effects made for one word at a time: a single word a screen'}>
          <Button variant="outline" size="sm" aria-pressed={byWord} onClick={() => setByWord(!byWord)} className="h-8 gap-1.5 text-xs font-normal aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background">
            <WholeWordIcon className="size-3.5" />
            Word by word
            <span className="tabular-nums opacity-70">{wordByWord}</span>
          </Button>
        </Hint>
      )}
      <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
        {own > 0 && (
          <Hint label={hideOwn ? `Show the ${own} that draw their own lettering again` : `Leave out the ${own} that draw their own lettering, so every card shows ${font}`}>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={hideOwn}
              onClick={() => setHideOwn(!hideOwn)}
              className="h-8 gap-1.5 text-xs font-normal aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
            >
              {hideOwn ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
              {hideOwn ? 'Own lettering hidden' : 'Hide own lettering'}
              <span className="tabular-nums opacity-70">{own}</span>
            </Button>
          </Hint>
        )}
        <TryFont off={kind === 'fonts'} className="flex-1 sm:w-52 sm:flex-none" />
        <TryWords />
      </div>
    </div>
  );
}

/** The filter words of the open tab, and how many looks show. */
function Groups({ looks, shown }: { looks: Look[]; shown: number }) {
  const kind = useSelector(s => s.kind);
  const group = useSelector(s => s.group[s.kind]);
  const setGroup = useSelector(s => s.setGroup);
  const q = useSelector(s => s.q);
  const setQ = useSelector(s => s.setQ);
  const starredOnly = useSelector(s => s.starredOnly);
  const setStarredOnly = useSelector(s => s.setStarredOnly);
  const groups = useMemo(() => groupsOf(looks), [looks]);
  const byWord = useSelector(s => s.byWord && s.kind === 'effect');
  const setByWord = useSelector(s => s.setByWord);
  const narrowed = !!(q.trim() || group || starredOnly || byWord);
  // looks with their own lettering may be hidden too: then the count says so without offering to clear a search
  const fewer = narrowed || shown !== looks.length;
  return (
    <div className="flex shrink-0 items-center gap-3 px-4 pt-3">
      <div role="group" aria-label={`Kinds of ${kindOf(kind).label.toLowerCase()}`} className="-ml-4 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1 pl-4 [scrollbar-width:none]">
        <Chip small active={!group} onClick={() => setGroup(undefined)}>
          All
        </Chip>
        {groups.map(g => (
          <Chip key={g.group} small active={group === g.group} onClick={() => setGroup(group === g.group ? undefined : g.group)}>
            <span className="whitespace-nowrap">{g.group}</span>
            <span className="text-[11px] tabular-nums opacity-60">{g.count}</span>
          </Chip>
        ))}
      </div>
      <p className="hidden shrink-0 items-center gap-2 pb-1 text-xs text-muted-foreground sm:flex" aria-live="polite">
        {fewer ? `${shown} of ${looks.length}` : looks.length}
        {narrowed && (
          <button
            type="button"
            onClick={() => {
              setQ('');
              setGroup(undefined);
              setStarredOnly(false);
              setByWord(false);
            }}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <XIcon className="size-3.5" /> Clear
          </button>
        )}
      </p>
    </div>
  );
}

/* ---------- The looks ---------- */

function Empty({ kind, starredOnly }: { kind: LookKind; starredOnly: boolean }) {
  const one = kindOf(kind).one;
  return (
    <div className="flex flex-col items-center gap-1 py-16 text-center">
      <p className="text-sm font-medium">{starredOnly ? `No starred ${one} fits` : `No ${one} fits`}</p>
      <p className="max-w-sm text-xs text-muted-foreground">
        {starredOnly ? 'The star on a card keeps it here. Turn Starred off to see them all.' : 'Try another word, or clear the search.'}
      </p>
    </div>
  );
}

/** `hidden`: a look is open in its place; the list keeps where it was scrolled to for when it comes back. */
function Looks({ hidden }: { hidden: boolean }) {
  const kind = useSelector(s => s.kind);
  const starredOnly = useSelector(s => s.starredOnly);
  const phase = useSelector(s => s.phase);
  const error = useSelector(s => s.error);
  const cardsError = useSelector(s => s.cardsError);
  const { looks, shown } = useShownLooks();
  const [building, setBuilding] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useLivePane(list);
  const pane = useRef<HTMLDivElement>(null);
  const scrolled = useRef(0);
  useLayoutEffect(() => {
    if (!hidden && pane.current) pane.current.scrollTop = scrolled.current;
  }, [hidden]);
  // a style draws live only once the styles' code is there: say so when it isn't
  const trouble = shown.some(look => look.style) ? (phase === 'error' ? error : cardsError ? "The styles can't be played right now: their names stand in for them." : null) : null;

  return (
    <>
      <Groups looks={looks} shown={shown.length} />
      {/* the cards' pane is found from the inner block, which is there whether or not there are cards yet */}
      <div ref={pane} onScroll={e => !hidden && (scrolled.current = e.currentTarget.scrollTop)} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2">
       <div ref={list}>
        <p className="mb-3 max-w-2xl text-xs text-muted-foreground">{kindOf(kind).line}</p>
        {kind !== 'fonts' && !shelf && (
          <p className="mb-3 rounded-md border px-3 py-2 text-xs text-muted-foreground">
            The list of styles is missing{REPO_AVAILABLE ? ': run `node tools/typokinetics.mjs index` and reload.' : '.'}
          </p>
        )}
        {trouble && <p className="mb-3 rounded-md border px-3 py-2 text-xs text-muted-foreground">{trouble}</p>}
        {kind === 'fonts' &&
          (building ? (
            <div className="mb-5">
              <FontMixBuilder onClose={() => setBuilding(false)} />
            </div>
          ) : (
            <Button variant="outline" size="sm" className="mb-4 h-8 gap-1.5" onClick={() => setBuilding(true)}>
              <PlusIcon className="size-3.5" /> Build your own mix
            </Button>
          ))}
        {shown.length === 0 ? (
          <Empty kind={kind} starredOnly={starredOnly} />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-x-4 gap-y-6">
            {shown.map(look => (
              <LookCard key={look.key} look={look} />
            ))}
          </div>
        )}
       </div>
      </div>
    </>
  );
}

/* ---------- The page ---------- */

export function TypokineticsWorkspace() {
  const init = useSelector(s => s.init);
  const narrow = useNarrow();
  const [cartOpen, setCartOpen] = useState(false);
  const open = !!useOpenLook();
  useEffect(() => {
    void init();
  }, [init]);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      <Header onCart={narrow ? () => setCartOpen(true) : undefined} />
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          {/* the list stays as it was under an open look, so going back is where the person left it */}
          <div className={cn('min-h-0 flex-1 flex-col', open ? 'hidden' : 'flex')}>
            <Toolbar />
            <Looks hidden={open} />
          </div>
          <LookView />
        </main>
        {narrow === false && (
          <aside className="w-[22rem] shrink-0 border-l bg-muted/20">
            <CartPanel />
          </aside>
        )}
      </div>
      {narrow && (
        <Sheet open={cartOpen} onOpenChange={setCartOpen}>
          <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
            <SheetTitle className="sr-only">Cart</SheetTitle>
            <SheetDescription className="sr-only">The looks you picked, with your notes.</SheetDescription>
            <CartPanel sheet />
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
