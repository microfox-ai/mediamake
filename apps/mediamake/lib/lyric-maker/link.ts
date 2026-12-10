/**
 * The page's link: what the Lyric Maker writes into its address (the filters, the default's style and
 * the picked project), leaving every other key as it was, so a link's look, share score, start time,
 * transcript folder or anything a visitor came with stays.
 */
import { writeFilters, type StyleFilters } from './search';

/** The keys the page writes; `t.<group>` keys are the page's too. */
const OWN_KEYS = new Set(['q', 'unit', 'star', 'suits', 'script', 'mix', 'style', 'project']);

const owned = (key: string) => OWN_KEYS.has(key) || key.startsWith('t.');

/** The query string (no leading `?`; '' when empty) with the page's own keys replaced by these. */
export const linkWith = (search: string, own: { filters: StyleFilters; style: string | null; project: string | null }): string => {
  const params = new URLSearchParams(search);
  for (const key of [...new Set(params.keys())]) if (owned(key)) params.delete(key);
  for (const [key, value] of writeFilters(own.filters)) params.set(key, value);
  if (own.style) params.set('style', own.style);
  if (own.project) params.set('project', own.project);
  return params.toString();
};
