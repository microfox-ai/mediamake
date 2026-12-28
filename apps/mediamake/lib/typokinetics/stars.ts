/**
 * Stars on the Typokinetics page's looks, counted. Anyone stars a look; a signed-in member's star is
 * kept on their account and counts for everyone, a signed-out visitor's stays in their browser until
 * they sign in. Everyone sees how many stars a look has and the page lists the most starred first;
 * nobody sees who gave one. This file is the record and the rules, with no database.
 */

/** One member's star on one look. */
export interface LookStar {
  /** `<kind>/<id>`, a look the page has. */
  key: string;
  clientId: string;
  at: string;
}

/** What the page is told: every look's count, and the caller's own stars (null signed out). */
export type StarsAnswer = { counts: Record<string, number>; mine: string[] | null };

/** A request names at most this many looks. */
export const MOST_KEYS = 100;

const KEY = /^(effect|sentence|layout|fonts)\/[a-z][a-z0-9-]{0,79}$/;

/** A request to star or un-star looks, checked: the keys that are looks the page has. */
export function parseStarRequest(body: unknown, has: (key: string) => boolean): { on: boolean; keys: string[] } | { error: string } {
  const { on, keys } = (body ?? {}) as Record<string, unknown>;
  if (typeof on !== 'boolean') return { error: 'on must be true (star) or false (take the star away)' };
  if (!Array.isArray(keys) || !keys.length || keys.length > MOST_KEYS) return { error: `keys must name 1 to ${MOST_KEYS} looks` };
  const known = [...new Set(keys.filter((key): key is string => typeof key === 'string' && KEY.test(key) && has(key)))];
  if (!known.length) return { error: 'keys names no look the page has, such as effect/chant-glow' };
  return { on, keys: known };
}

/** An answer from the server, checked; null when it isn't one. */
export function parseStarsAnswer(raw: unknown): StarsAnswer | null {
  const { counts, mine } = (raw ?? {}) as Record<string, unknown>;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
  const kept = Object.entries(counts as Record<string, unknown>).filter((entry): entry is [string, number] => KEY.test(entry[0]) && typeof entry[1] === 'number' && Number.isInteger(entry[1]) && entry[1] > 0);
  return {
    counts: Object.fromEntries(kept),
    mine: Array.isArray(mine) ? mine.filter((key): key is string => typeof key === 'string' && KEY.test(key)) : null,
  };
}

/**
 * How many stars a look shows: the count everyone sees, and one more for the person's own star when it
 * is not in that count yet (they are signed out, or it has not been sent).
 */
export const starScore = (key: string, counts: Record<string, number>, stars: readonly string[], counted: readonly string[]): number =>
  (counts[key] ?? 0) + (stars.includes(key) && !counted.includes(key) ? 1 : 0);

/** The looks with the most starred first; looks with as many stars keep the order they came in. */
export const byStars = <T extends { key: string }>(looks: T[], score: (key: string) => number): T[] =>
  looks
    .map((look, place) => ({ look, place, stars: score(look.key) }))
    .sort((a, b) => b.stars - a.stars || a.place - b.place)
    .map(one => one.look);

/* ---------- Stars not sent yet ---------- */

export const STARS_WAITING_KEY = 'mediamake:typokinetics-stars-waiting';

/** Stars given (`on`) and taken away (`off`) while signed out: sent to the account at the next signed-in visit. */
export type Waiting = { on: string[]; off: string[] };

export const NOTHING_WAITING: Waiting = { on: [], off: [] };

/** What waits after a star is toggled: the last word on a look is the one that is sent. */
export const waitingAfter = (waiting: Waiting, key: string, on: boolean): Waiting => ({
  on: on ? [...waiting.on.filter(one => one !== key), key].slice(-MOST_KEYS) : waiting.on.filter(one => one !== key),
  off: on ? waiting.off.filter(one => one !== key) : [...waiting.off.filter(one => one !== key), key].slice(-MOST_KEYS),
});

/** Stored waiting stars, checked. With none stored, every star the browser has waits (they were never sent). */
export const parseWaiting = (text: string | null, stars: readonly string[]): Waiting => {
  if (!text) return { on: stars.filter(key => KEY.test(key)).slice(-MOST_KEYS), off: [] };
  try {
    const raw = JSON.parse(text) as { on?: unknown; off?: unknown } | null;
    const list = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((key): key is string => typeof key === 'string' && KEY.test(key)))].slice(-MOST_KEYS) : []);
    const on = list(raw?.on);
    return { on, off: list(raw?.off).filter(key => !on.includes(key)) };
  } catch {
    return NOTHING_WAITING;
  }
};
