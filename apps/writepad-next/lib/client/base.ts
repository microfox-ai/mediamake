/**
 * Writepad can live at the root of its own host (standalone) or under a path of another site (inside MediaMake it is
 * served at /writepad through a rewrite). NEXT_PUBLIC_BASE_PATH is that path ('' when standalone). Next prefixes <Link>
 * and assets by itself, but not fetch(), window.location or history calls: those go through withBase().
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const INTEGRATED = BASE_PATH !== '';

/** '/api/x' -> '/writepad/api/x' when integrated. Leaves anything that is not an absolute path alone. */
export const withBase = (p: string) => (p.startsWith('/') && !p.startsWith('//') ? BASE_PATH + p : p);

/**
 * Where a signed-out visitor goes. Integrated: MediaMake's own login, which brings them back to this page.
 * Standalone: our /login. Browser only.
 */
export function loginUrl(): string {
  if (!INTEGRATED) return withBase('/login');
  const here = window.location.pathname + window.location.search;
  return `/login?redirectTo=${encodeURIComponent(here)}`;
}
