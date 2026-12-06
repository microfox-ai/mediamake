import { NextRequest, NextResponse } from 'next/server';
import { librarySpaces } from '@/lib/cloud-library/access';
import { answer, caller, failed, mayUseLibrary, placeOf, refuse, spaceOf } from '@/lib/cloud-library/http';
import { canAdminister } from '@/lib/editor/project-access';
import { meaningReady } from '@/lib/cloud-library/meaning-store';
import { libraryDB } from '@/lib/cloud-library/store';
import { templateList } from '@/lib/cloud-library/templates';
import { getDatabase } from '@/lib/mongodb';
import { ensurePersonalProject } from '@/lib/projects/personal';

/**
 * The Cloud Library (lib/cloud-library, docs/library.md). Behind the middleware, so x-client-id is
 * the signed-in account. Open to the cohort for now.
 *
 * GET   no space        the spaces whose Library the account can open (its personal one first), each
 *                       with its collections, and the templates a new collection starts from.
 *       ?space=<id>     that space's collections in full: fields, slots, what the lists have learned,
 *                       the template's guide, the owner's preferences and the config. Read this before filling one.
 *       ?space=<id>&config=<collection>   one collection's config (a shared one's too), with its fields
 *                       and its last changes.
 * POST  { action: "new-collection", space, template, name? }   a collection from a template.
 *       { action: "rename", space, collection, name }          its name, by the space's owner. Its id stays.
 *       { action: "delete-collection", space, collection, confirm }  deletes it with its entries, by the
 *                                                              space's owner; `confirm` is its name, typed.
 *       { action: "prefs", space, collection, prefs }          the owner's preferences (Markdown, whole).
 *       { action: "config", space, collection, fields, rev?, dry? }  the collection's config (lib/cloud-library/config),
 *                                                              by the space's owner or an admin: only the keys sent
 *                                                              change, null clears one. `dry` gives the question to ask.
 *       { action: "headshot", space, collection, sha256? | url? } the collection's picture: an image the space
 *                                                              stores, or an https link. Neither takes it off.
 */
export async function GET(req: NextRequest) {
  const { clientId } = caller(req);
  if (!clientId) return refuse('Sign in first', 401);
  try {
    const spaceId = req.nextUrl.searchParams.get('space');
    const configOf = req.nextUrl.searchParams.get('config');
    if (spaceId && configOf) {
      const place = await placeOf(clientId, spaceId, configOf, 'read');
      if ('response' in place) return place.response;
      const result = await libraryDB.config(place.space.id, place.collection, true);
      return answer('error' in result ? result : { ...result, collection: place.shared?.as ?? result.collection, canChange: !place.shared && canAdminister(place.space.role), ...(place.shared && { shared: { by: place.shared.by } }) });
    }
    if (spaceId) {
      const at = await spaceOf(clientId, spaceId, 'read');
      return 'response' in at ? at.response : NextResponse.json({ ...(await libraryDB.overview(at.space, true)), byMeaning: meaningReady() });
    }
    const locked = await mayUseLibrary(clientId);
    if (locked) return locked;
    const db = await getDatabase();
    // the personal space is made the first time it is asked for, as the Spaces page does
    await ensurePersonalProject(db, clientId).catch(error => console.error('[library] Could not make the personal space:', error));
    const spaces = await librarySpaces(db, clientId);
    return NextResponse.json({ spaces: await Promise.all(spaces.map(space => libraryDB.overview(space))), templates: templateList() });
  } catch (error) {
    return failed('read the Library', error);
  }
}

export async function POST(req: NextRequest) {
  const { clientId } = caller(req);
  if (!clientId) return refuse('Sign in first', 401);
  const body = await req.json().catch(() => null);
  try {
    const at = await spaceOf(clientId, body?.space, 'write');
    if ('response' in at) return at.response;
    if (body?.action === 'new-collection') return answer(await libraryDB.createCollection(at.space, String(body.template ?? ''), clientId, typeof body.name === 'string' ? body.name : undefined));
    if (body?.action === 'prefs') {
      if (at.space.role !== 'owner') return refuse("Only the space's owner writes a collection's preferences", 403);
      return answer(await libraryDB.setPrefs(at.space, String(body.collection ?? ''), String(body.prefs ?? '')));
    }
    if (body?.action === 'rename' || body?.action === 'delete-collection') {
      if (at.space.role !== 'owner') return refuse(`Only the space's owner ${body.action === 'rename' ? 'renames' : 'deletes'} a collection`, 403);
      // a collection another space shares is under its own id here and is not this space's: neither finds it
      if (body.action === 'rename') return answer(await libraryDB.renameCollection(at.space, String(body.collection ?? ''), body.name));
      return answer(await libraryDB.deleteCollection(at.space, String(body.collection ?? ''), body.confirm, clientId));
    }
    if (body?.action === 'config') {
      if (!canAdminister(at.space.role)) return refuse("Only the space's owner and its admins change a collection's config: editors change its entries", 403);
      const rev = body.rev === undefined || body.rev === null ? undefined : Number(body.rev);
      return answer(await libraryDB.setConfig(at.space, String(body.collection ?? ''), { fields: body.fields, rev: Number.isFinite(rev) ? rev : undefined, dry: body.dry === true }, clientId));
    }
    if (body?.action === 'headshot') return answer(await libraryDB.setHeadshot(at.space, String(body.collection ?? ''), { sha256: body.sha256, url: body.url }));
    // the grid's columns are the space's: whoever can change the collection sets them for everyone in it
    if (body?.action === 'columns') return answer(await libraryDB.setColumns(at.space, String(body.collection ?? ''), body.columns));
    return refuse('action is "new-collection", "rename", "delete-collection", "prefs", "config", "headshot" or "columns"');
  } catch (error) {
    return failed('change the Library', error);
  }
}
