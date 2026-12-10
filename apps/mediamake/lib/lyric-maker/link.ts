/**
 * The page's link: what the Lyric Maker writes into its address (the filters, the default's style and
 * the picked project), leaving every other key as it was, so a link's look, share score, start time,
 * transcript folder or anything a visitor came with stays.
 */
import { STYLE_ID } from './looks';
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

/** One plain folder name: letters (any script, with their marks), digits, `.`, `_` and `-`, no leading dot, at most 80 characters. */
const PROJECT = /^(?!\.)[\p{L}\p{M}\p{N}._-]{1,80}$/u;

/**
 * The project a link names (?project=), kept only when it is one plain folder name: the page shows it
 * and copies it, so a link's text never becomes a sentence or a command of someone else's. Null otherwise.
 */
export const linkedProject = (value: string | null): string | null => (value && PROJECT.test(value) && !value.includes('..') ? value : null);

/** The style a link names (?style=), kept only when it is a style's id as the shelf writes them; null otherwise. */
export const linkedStyle = (value: string | null): string | null => (value && STYLE_ID.test(value) ? value : null);
