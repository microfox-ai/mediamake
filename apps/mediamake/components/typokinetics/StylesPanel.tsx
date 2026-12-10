'use client';

import { useCallback, useMemo, useRef } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { songLabels } from '@/lib/typokinetics/playhead';
import { styleOf } from '@/lib/typokinetics/score';
import { searchStyles } from '@/lib/typokinetics/search';
import { shelf, type ShelfCard } from '@/lib/typokinetics/shelf';
import { covers, coveringFirst, scriptsOf, type Line } from '@/lib/typokinetics/transcript';
import { useLivePane } from './live-cards';
import { useRevealCard } from './references-store';
import { StyleCard } from './StyleCard';
import { baseOf, useTypokinetics } from './store';

/*
 * The styles the search and the filters leave, a card each, each drawing its own style. A style the
 * picked song's script needs and it can't write stays, dimmed, after the ones that can.
 */

export const cards: ShelfCard[] = shelf?.styles ?? [];

/** A script's name as a person reads it ('telugu' → 'Telugu'). */
export const scriptName = (script: string) => script.charAt(0).toUpperCase() + script.slice(1);

/** The style the section in focus plays (the default's when it has none of its own). */
export function useFocusedStyle(): string | null {
  return useTypokinetics(s => styleOf(s.score[s.focus] ?? s.score.default)?.id ?? null);
}

/**
 * For each style the score uses: the first section that uses it ("whole song" for the default), and "+n"
 * for the rest. Only the sections the picked song has: a style kept for another song's section shows nothing.
 */
function useUsedBy(): Map<string, string> {
  const score = useTypokinetics(s => s.score);
  const manifest = useTypokinetics(s => s.manifest);
  const base = useTypokinetics(s => baseOf(s));
  const labels = useMemo(() => (manifest ? songLabels(manifest.sections ?? [], manifest.lyrics as Line[], base) : new Set<string>()), [manifest, base]);
  return useMemo(() => {
    const by = new Map<string, string[]>();
    for (const [section, ref] of Object.entries(score)) {
      if (section !== 'default' && !labels.has(section)) continue;
      const id = styleOf(ref)?.id;
      if (id) by.set(id, [...(by.get(id) ?? []), section === 'default' ? 'whole song' : section]);
    }
    return new Map([...by].map(([id, names]) => [id, names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]]));
  }, [score, labels]);
}

/** The picked song's scripts. */
function useSongScripts(): string[] {
  const manifest = useTypokinetics(s => s.manifest);
  return useMemo(() => (manifest ? scriptsOf(manifest.lyrics) : []), [manifest]);
}

export function StylesPanel() {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const cardsError = useTypokinetics(s => s.cardsError);
  const chosen = useFocusedStyle();
  const usedBy = useUsedBy();
  const scripts = useSongScripts();
  const shown = useMemo(() => coveringFirst(searchStyles(cards, filters), scripts), [filters, scripts]);
  const list = useRef<HTMLDivElement>(null);
  useLivePane(list);
  // a style chip on the References tab: its card in view
  const shownIds = useMemo(() => shown.map(card => card.id), [shown]);
  useRevealCard(list, shownIds, useCallback(() => setFilters({}), [setFilters]));

  if (!shelf)
    return <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">The list of styles is missing from this copy of the site.</div>;
  return (
    <div ref={list} className="flex flex-col gap-3">
      {cardsError && (
        <p className="text-xs text-muted-foreground" title={cardsError}>
          The styles can&apos;t be drawn right now.
        </p>
      )}
      {shown.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-6">
          {shown.map(card => {
            const missing = scripts.find(script => !covers(card, [script]));
            return (
              <StyleCard
                key={card.id}
                card={card}
                chosen={card.id === chosen}
                used={usedBy.get(card.id)}
                uncovered={missing && scriptName(missing)}
              />
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No style matches.
          <Button variant="outline" size="sm" onClick={() => setFilters({})}>
            <XIcon /> Clear the search
          </Button>
        </div>
      )}
    </div>
  );
}
