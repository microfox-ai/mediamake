import { NextRequest, NextResponse } from 'next/server';
import { getViewerTier, resolveViewer } from '@/lib/access';
import { getUserByClientId } from '@/lib/auth/users';
import { authorName } from '@/lib/catalog/authors';
import { tierOpens, type MemberTier } from '@/lib/memberships/tiers';
import { A_MEMBER, COHORT_SAVES, MOST_MIXES_EACH, parseMixRequest, SIGN_IN_TO_SAVE, type CloudMix, type MixesAnswer } from '@/lib/typokinetics/cloud-mixes';
import { cloudMixesDB } from '@/lib/typokinetics/cloud-mixes-store';

/**
 * Font mixes members saved for everyone on the Typokinetics page (lib/typokinetics/cloud-mixes).
 * Under /api/catalog, so it works signed out like the page itself: the route resolves the viewer
 * itself and never trusts a header.
 *
 * GET                                   the saved mixes, newest first, for everyone, and what the caller
 *                                       may do (`can`), with why not (`why`) when they can't save one.
 * POST { kind, faces, name?, about? }   saves a mix: Cohort members and admins. Answers like GET.
 * DELETE ?id=<id>                       deletes a mix: the member who made it, or an admin. Answers like GET.
 *
 * A mix names its maker by a display name or a GitHub login, never an email, and never an account id.
 */

type Caller = { clientId: string | null; tier: MemberTier };

/** Who is asking, with their tier on the ladder (lib/access: an admin by the account's flag, else the highest live membership). */
const callerOf = async (req: NextRequest): Promise<Caller> => {
  const viewer = await resolveViewer(req);
  return { clientId: viewer.clientId, tier: viewer.clientId ? await getViewerTier(viewer) : 'public' };
};

const canCreate = (caller: Caller) => !!caller.clientId && tierOpens(caller.tier, 'cohort');
const isAdmin = (caller: Caller) => !!caller.clientId && caller.tier === 'admin';

const answer = async (caller: Caller): Promise<MixesAnswer> => {
  const stored = await cloudMixesDB.list();
  const mixes: CloudMix[] = stored.map(({ clientId, ...mix }) => ({ ...mix, mine: !!caller.clientId && clientId === caller.clientId }));
  const create = canCreate(caller);
  return { mixes, can: { create, deleteAny: isAdmin(caller) }, ...(!create && { why: caller.clientId ? COHORT_SAVES : SIGN_IN_TO_SAVE }) };
};

const fresh = { headers: { 'Cache-Control': 'private, no-store' } };
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, ...fresh });
const failed = (what: string, error: unknown) => {
  console.error(`[typokinetics-mixes] Could not ${what}:`, error);
  return refuse(`Could not ${what}`, 503);
};

export async function GET(req: NextRequest) {
  const caller = await callerOf(req);
  try {
    return NextResponse.json(await answer(caller), fresh);
  } catch (error) {
    return failed('read the font mixes', error);
  }
}

export async function POST(req: NextRequest) {
  const caller = await callerOf(req);
  if (!caller.clientId) return refuse('Sign in first', 401);
  if (!canCreate(caller)) return refuse(COHORT_SAVES, 403);
  const parsed = parseMixRequest(await req.json().catch(() => null));
  if ('error' in parsed) return refuse(parsed.error, 400);
  try {
    // the same faces saved before: the list as it is
    if (!(await cloudMixesDB.get(parsed.mix.id))) {
      if ((await cloudMixesDB.countBy(caller.clientId)) >= MOST_MIXES_EACH) return refuse(`You have saved ${MOST_MIXES_EACH} font mixes, the most one member keeps. Delete one first.`, 409);
      const user = await getUserByClientId(caller.clientId).catch(() => null);
      await cloudMixesDB.add(caller.clientId, authorName(user, A_MEMBER), parsed.mix);
    }
    return NextResponse.json(await answer(caller), fresh);
  } catch (error) {
    return failed('save the font mix', error);
  }
}

export async function DELETE(req: NextRequest) {
  const caller = await callerOf(req);
  if (!caller.clientId) return refuse('Sign in first', 401);
  const id = req.nextUrl.searchParams.get('id')?.trim() ?? '';
  if (!id) return refuse('id names the font mix to delete', 400);
  try {
    const mix = await cloudMixesDB.get(id);
    if (!mix) return refuse('No such font mix', 404);
    if (mix.clientId !== caller.clientId && !isAdmin(caller)) return refuse('Only the member who made it, or an admin, can delete it.', 403);
    await cloudMixesDB.remove(id);
    return NextResponse.json(await answer(caller), fresh);
  } catch (error) {
    return failed('delete the font mix', error);
  }
}
