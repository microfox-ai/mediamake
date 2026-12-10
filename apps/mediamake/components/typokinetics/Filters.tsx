'use client';

import { useMemo } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { facetCounts, type StyleFilters } from '@/lib/typokinetics/search';
import { shelf } from '@/lib/typokinetics/shelf';
import { scriptsOf } from '@/lib/typokinetics/transcript';
import { cn } from '@/lib/utils';
import { cards, scriptName } from './StylesPanel';
import { useTypokinetics } from './store';

/*
 * The filter menus beside the search: Unit, Star and Suits, More for the other groups of words the
 * styles are described by, Mixes, and Script once the picked song is in a script other than Latin.
 * Each word shows how many styles it would leave.
 */

/** The groups the More menu holds, by their names on the shelf, as a person reads them. */
const GROUP_NAMES: Record<string, string> = {
  build: 'Build',
  layout: 'Layout',
  enter: 'Enters',
  sustain: 'Holds',
  exit: 'Leaves',
  handover: 'Hands over',
  letterforms: 'Letters',
  material: 'Material',
  graphics: 'Graphics',
  frame: 'Frame',
  emphasis: 'Emphasis',
  picture: 'Picture',
  drivenBy: 'Driven by',
};

/** The groups with a menu of their own; the rest of the shelf's groups are under More. */
const OWN_MENU = new Set(['unit', 'lead']);

const groupName = (group: string) => GROUP_NAMES[group] ?? group.charAt(0).toUpperCase() + group.slice(1);

type Single = 'unit' | 'lead' | 'suits' | 'script';

function Count({ n }: { n: number }) {
  return <span className="ml-auto pl-3 text-xs tabular-nums opacity-60">{n}</span>;
}

/** A filter's button: filled, with how many words are picked, once it is set. */
function Trigger({ label, picked }: { label: string; picked: number }) {
  return (
    <DropdownMenuTrigger asChild>
      <Button variant={picked ? 'default' : 'outline'} size="sm" className="h-8 shrink-0 gap-1.5" aria-label={picked ? `${label}, ${picked} picked` : label}>
        {label}
        {picked > 0 && <span className="text-xs tabular-nums opacity-80">{picked}</span>}
        <ChevronDownIcon className="size-3.5 opacity-60" />
      </Button>
    </DropdownMenuTrigger>
  );
}

/** The words of a group, each with how many styles it would leave; only built while the menu is open. */
function Words({
  group,
  checked,
  onPick,
  nameOf = word => word,
}: {
  group: string;
  checked: (word: string) => boolean;
  onPick: (word: string, on: boolean) => void;
  nameOf?: (word: string) => string;
}) {
  const filters = useTypokinetics(s => s.filters);
  const counts = useMemo(() => facetCounts(cards, filters, group), [filters, group]);
  // the shelf's own order of words where it has one, else by name
  const order = shelf?.traits[group];
  const words = Object.keys(counts).sort((a, b) => (order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b)));
  return words.map(word => (
    <DropdownMenuCheckboxItem
      key={word}
      checked={checked(word)}
      disabled={!counts[word] && !checked(word)}
      onCheckedChange={on => onPick(word, !!on)}
      onSelect={e => e.preventDefault()}
    >
      {nameOf(word)}
      <Count n={counts[word]} />
    </DropdownMenuCheckboxItem>
  ));
}

/** A menu for a group that takes one word at a time: picking another replaces it. */
function SingleMenu({ group, label }: { group: Single; label: string }) {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const value = filters[group];
  return (
    <DropdownMenu>
      <Trigger label={label} picked={value ? 1 : 0} />
      <DropdownMenuContent align="start" className="max-h-80 w-56">
        <Words group={group} checked={word => value === word} onPick={(word, on) => setFilters({ ...filters, [group]: on ? word : undefined })} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Every other group of words, a sub-menu each; a style needs any word picked in each group. */
function MoreMenu() {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const groups = Object.keys(shelf?.traits ?? {}).filter(group => !OWN_MENU.has(group));
  const picked = Object.values(filters.traits ?? {}).reduce((n, words) => n + words.length, 0);
  const pick = (f: StyleFilters, group: string, word: string, on: boolean): StyleFilters => {
    const words = (f.traits?.[group] ?? []).filter(w => w !== word);
    const traits = { ...f.traits, [group]: on ? [...words, word] : words };
    if (!traits[group].length) delete traits[group];
    return { ...f, traits: Object.keys(traits).length ? traits : undefined };
  };
  return (
    <DropdownMenu>
      <Trigger label="More" picked={picked} />
      <DropdownMenuContent align="start" className="w-52">
        {groups.map(group => {
          const on = filters.traits?.[group]?.length ?? 0;
          return (
            <DropdownMenuSub key={group}>
              <DropdownMenuSubTrigger className={cn(on > 0 && 'font-medium')}>
                {groupName(group)}
                {on > 0 && <span className="ml-auto text-xs tabular-nums opacity-60">{on}</span>}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-80 w-56 overflow-y-auto">
                <Words
                  group={group}
                  checked={word => !!filters.traits?.[group]?.includes(word)}
                  onPick={(word, checked) => setFilters(pick(useTypokinetics.getState().filters, group, word, checked))}
                />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The filter menus, in one row. */
/** `inert`: kept in place but out of sight and reach (the header keeps its height off the Styles tab). */
export function Filters({ className, inert }: { className?: string; inert?: boolean }) {
  const mixes = useTypokinetics(s => !!s.filters.mixes);
  const setFilters = useTypokinetics(s => s.setFilters);
  const manifest = useTypokinetics(s => s.manifest);
  const otherScript = useMemo(() => !!manifest && scriptsOf(manifest.lyrics).some(script => script !== 'latin'), [manifest]);
  if (!shelf) return null;
  return (
    <div role="group" aria-label="Filters" inert={inert} aria-hidden={inert || undefined} className={cn('flex items-center gap-1.5', className)}>
      <SingleMenu group="unit" label="Unit" />
      <SingleMenu group="lead" label="Star" />
      <SingleMenu group="suits" label="Suits" />
      <MoreMenu />
      {otherScript && <ScriptMenu />}
      <Button
        variant={mixes ? 'default' : 'outline'}
        size="sm"
        className="h-8 shrink-0"
        aria-pressed={mixes}
        title="Only styles that give a part to another style, or take one"
        onClick={() => {
          const { filters } = useTypokinetics.getState();
          setFilters({ ...filters, mixes: mixes ? undefined : true });
        }}
      >
        Mixes
      </Button>
    </div>
  );
}

/** Script: only the styles that write it. */
function ScriptMenu() {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const value = filters.script;
  return (
    <DropdownMenu>
      <Trigger label="Script" picked={value ? 1 : 0} />
      <DropdownMenuContent align="start" className="max-h-80 w-56">
        <Words group="script" nameOf={scriptName} checked={word => value === word} onPick={(word, on) => setFilters({ ...filters, script: on ? word : undefined })} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
