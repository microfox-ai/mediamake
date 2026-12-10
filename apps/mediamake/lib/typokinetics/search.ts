/**
 * Search and filters over the shelf's cards, for the Typokinetics page. The search is cut into words
 * like Explore's (`explore()` in lib/app-shell/member.ts): every word must be found somewhere in the
 * card, as a part of a word, whatever the case.
 */
import type { ShelfCard } from './shelf';

export type StyleFilters = {
  q?: string;
  unit?: string;
  lead?: string;
  suits?: string;
  /** One list of words a group; a card needs any word of each group given. */
  traits?: Record<string, string[]>;
  script?: string;
  /** Only styles that offer a part or an option named heroEffect. */
  mixes?: boolean;
};

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** The words a card has in a group: `unit`, `lead`, `suits`, `script`, or any trait group. */
const wordsOf = (card: ShelfCard, group: string): string[] =>
  group === 'suits' ? card.suits ?? [] : group === 'script' ? card.scripts : listOf(card.traits?.[group]);

/** Whether a style offers a part to another style or takes one (its heroEffect option). */
export const offersMix = (card: ShelfCard) => !!card.parts?.length || !!card.options?.some(option => option.name === 'heroEffect');

const passes = (card: ShelfCard, f: StyleFilters): boolean => {
  if (f.unit && !wordsOf(card, 'unit').includes(f.unit)) return false;
  if (f.lead && !wordsOf(card, 'lead').includes(f.lead)) return false;
  if (f.suits && !wordsOf(card, 'suits').includes(f.suits)) return false;
  if (f.script && !wordsOf(card, 'script').includes(f.script)) return false;
  for (const [group, words] of Object.entries(f.traits ?? {})) {
    if (words.length && !words.some(word => wordsOf(card, group).includes(word))) return false;
  }
  return !f.mixes || offersMix(card);
};

const lower = (list: string[]) => list.join(' ').toLowerCase();

/** How well one word is found in a card: 3 in the id or name, 2 in tags, traits, suits or needs, 1 in about, 0 not found. */
const rankWord = (card: ShelfCard, word: string): number => {
  if (`${card.id} ${card.name}`.toLowerCase().includes(word)) return 3;
  const traitWords = Object.values(card.traits ?? {}).flatMap(listOf);
  if (lower([...(card.tags ?? []), ...traitWords, ...(card.suits ?? []), ...(card.needs ?? [])]).includes(word)) return 2;
  return card.about.toLowerCase().includes(word) ? 1 : 0;
};

/** The cards the filters leave, best match first; with no query, by name. */
export const searchStyles = (cards: ShelfCard[], f: StyleFilters): ShelfCard[] => {
  const words = (f.q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return cards
    .filter(card => passes(card, f))
    .map(card => {
      const ranks = words.map(word => rankWord(card, word));
      return { card, score: ranks.some(rank => rank === 0) ? 0 : ranks.reduce((sum, rank) => sum + rank, 0) };
    })
    .filter(match => !words.length || match.score > 0)
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name) || a.card.id.localeCompare(b.card.id))
    .map(match => match.card);
};

/** For each word of a group that any card has: how many cards the filters would leave if the group's own choice were that word. */
export const facetCounts = (cards: ShelfCard[], f: StyleFilters, group: string): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const word of new Set(cards.flatMap(card => wordsOf(card, group)))) {
    const withWord: StyleFilters =
      group === 'unit' || group === 'lead' || group === 'suits' || group === 'script'
        ? { ...f, [group]: word }
        : { ...f, traits: { ...f.traits, [group]: [word] } };
    counts[word] = searchStyles(cards, withWord).length;
  }
  return counts;
};

/** The page's filters from its address. `star` is the `lead` filter. */
export const readFilters = (params: URLSearchParams): StyleFilters => {
  const f: StyleFilters = {};
  const q = params.get('q');
  if (q) f.q = q;
  for (const [key, field] of [['unit', 'unit'], ['star', 'lead'], ['suits', 'suits'], ['script', 'script']] as const) {
    const value = params.get(key);
    if (value) f[field] = value;
  }
  const traits: Record<string, string[]> = {};
  for (const [key, value] of params) {
    const words = key.startsWith('t.') ? value.split(',').filter(Boolean) : [];
    if (words.length) traits[key.slice(2)] = words;
  }
  if (Object.keys(traits).length) f.traits = traits;
  if (params.get('mix') === '1') f.mixes = true;
  return f;
};

/** The filters as an address: what is empty or unset is not written. */
export const writeFilters = (f: StyleFilters): URLSearchParams => {
  const params = new URLSearchParams();
  if (f.q) params.set('q', f.q);
  if (f.unit) params.set('unit', f.unit);
  if (f.lead) params.set('star', f.lead);
  if (f.suits) params.set('suits', f.suits);
  for (const [group, words] of Object.entries(f.traits ?? {})) if (words.length) params.set(`t.${group}`, words.join(','));
  if (f.script) params.set('script', f.script);
  if (f.mixes) params.set('mix', '1');
  return params;
};
