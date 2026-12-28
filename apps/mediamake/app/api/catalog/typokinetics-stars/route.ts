import { NextRequest, NextResponse } from 'next/server';
import { resolveViewer } from '@/lib/access';
import { catalogOf, keysBefore, keysNow } from '@/lib/typokinetics/catalog';
import { shelf } from '@/lib/typokinetics/shelf';
import { parseStarRequest, type StarsAnswer } from '@/lib/typokinetics/stars';
import { lookStarsDB } from '@/lib/typokinetics/stars-store';

/**
 * Stars on the looks of the Typokinetics page (lib/typokinetics/stars). Under /api/catalog, so it
 * works signed out like the page itself: the route resolves the viewer itself.
 *
 * GET                             every look's star count, for everyone; `mine` is the caller's own
 *                                 stars when they are signed in, else null.
 * POST { on, keys: [look keys] }  star the looks (on: true) or take the stars away (on: false), for a
 *                                 signed-in member. Answers like GET.
 *
 * Nobody sees who starred what. A look a member built themselves (their own font mix) is not on the
 * shelf, so it is never counted.
 */

/** Every look the page has, by key. */
const CATALOG = catalogOf(shelf?.styles ?? []);
const LOOKS = new Set(Object.values(CATALOG).flatMap(looks => looks.map(look => look.key)));
/** A look that was renamed, or moved to another tab, keeps the stars given under its old key. */
const now = keysNow(CATALOG);
const before = keysBefore(CATALOG);

const answer = async (clientId: string | null): Promise<StarsAnswer> => {
  const [stored, mine] = await Promise.all([lookStarsDB.counts(), clientId ? lookStarsDB.mine(clientId) : null]);
  const counts: Record<string, number> = {};
  for (const [key, count] of Object.entries(stored)) counts[now(key)] = (counts[now(key)] ?? 0) + count;
  return { counts, mine: mine && [...new Set(mine.map(now))] };
};

const fresh = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET(req: NextRequest) {
  const { clientId } = await resolveViewer(req);
  try {
    return NextResponse.json(await answer(clientId), fresh);
  } catch (error) {
    console.error('[typokinetics-stars] Could not read the stars:', error);
    return NextResponse.json({ error: 'Could not read the stars' }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const { clientId } = await resolveViewer(req);
  if (!clientId) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const parsed = parseStarRequest(await req.json().catch(() => null), key => LOOKS.has(key));
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    if (parsed.on) await lookStarsDB.add(clientId, parsed.keys);
    // a star taken away goes under the look's old keys too
    else await lookStarsDB.remove(clientId, [...new Set(parsed.keys.flatMap(key => [key, ...before(key)]))]);
    return NextResponse.json(await answer(clientId), fresh);
  } catch (error) {
    console.error('[typokinetics-stars] Could not save a star:', error);
    return NextResponse.json({ error: 'Could not save the star' }, { status: 503 });
  }
}
