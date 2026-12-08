import { NextRequest, NextResponse } from 'next/server';
import { SLUG, type CollectionRecord } from '@/lib/cloud-library';
import { canAdminister } from '@/lib/editor/project-access';
import { caller, failed, placeOf, refuse, type Place } from '@/lib/cloud-library/http';
import { autoAsk, autoView, everyOf } from '@/lib/cloud-library/link-auto';
import { ClaudeRefused } from '@/lib/cloud-library/link-claude';
import { http2Pages } from '@/lib/cloud-library/link-http2';
import { HYPERFOLLOW_STORES, allowedLink, applyPlan, buildPlan, readAll, readPlatform, setupOf, syncRecord, type Planned, type PlatformRead, type SyncSetup, type SyncStatus } from '@/lib/cloud-library/link-run';
import { claudeFor, syncContext, syncable } from '@/lib/cloud-library/link-server';
import { cleanPlan, cleanTracks, type PlatformTrack } from '@/lib/cloud-library/link-sync';
import { isSongLink } from '@/lib/cloud-library/platforms';
import { libraryDB } from '@/lib/cloud-library/store';

/**
 * Syncing a songs collection's store links (docs/library.md › Syncing store links): each platform
 * the collection's config lists is read for the artist's songs, a song that is here gets the links
 * it lacks, and a song that is not becomes a new record. Nothing is saved before `apply`.
 *
 * GET  ?space=<id>&collection=<slug>
 *      → { name, artist, songs, platforms: [{ id, name, url, reads, how, problem? }], claude: { on, off?, left }, hyperfollow, last?,
 *          auto?: { every, since, lastAt?, next, note? }, mayAuto, autoReady }
 *
 * POST { space, collection, step: "read", platform: <id>, titles?: [<song titles other platforms list>] }
 *      → { platform, name, by: "code" | "claude" | "none", tracks, note?, error?, left }   one platform's songs
 *      { step: "plan", tracks: [<every read's tracks>], reads?: [{ platform, name, by, error? }] }
 *      → { plan: { changes, songs, counts, notes }, ask: "<the sentence>", nothing, hyperfollow? }
 *      { step: "apply", plan, reads?, agent? }
 *      → { links, songs, isrcs, failed: [] }                                              saves it
 *      { step: "all", yes?: true, agent? }
 *      → { reads, plan, ask, nothing, saved? }   every step in one call, for a script or a scheduled
 *        call: it saves only with `yes: true`, and stops reading after four minutes (the rest is said).
 *      { step: "auto", every: "day" | "week" | "off", yes?: true }
 *      → { ask: "<the sentence>" }, and with `yes: true` { auto?: { … } }   the sync by itself, switched on
 *        or off by the owner of the collection's space or one of its admins (./cron runs it).
 *
 * The platforms without a public door are read by Claude with web search, on the deployment's
 * ANTHROPIC_API_KEY. Each person has a monthly ceiling for it (LIBRARY_SYNC_MONTHLY_USD); past it,
 * and on a deployment without the key, those platforms are skipped and the others still sync. One
 * usage line is kept per Claude call: the tokens and the searches, never a title or a link.
 */
export const maxDuration = 300;

const statusOf = (collection: CollectionRecord, setup: SyncSetup): Omit<SyncStatus, 'songs' | 'claude'> => ({
  collection: collection.slug,
  name: collection.name,
  artist: setup.artist,
  platforms: setup.listed.map(item => ({ id: item.platform.id, name: item.label || item.platform.name, url: item.url, reads: item.problem ? ('none' as const) : item.platform.reads, how: item.problem ?? item.platform.how })),
  hyperfollow: !!setup.distrokidArtist && setup.listed.some(item => !item.problem && HYPERFOLLOW_STORES.includes(item.platform.id)),
  ...(collection.linkSync && { last: collection.linkSync }),
});

/** Who switches a collection's sync by itself on and off: the owner of its space and its admins, there and not from a space it is shared with. */
const mayAuto = (at: Place) => !at.shared && canAdminister(at.space.role);
/** Whether this deployment runs the schedule (./cron needs CRON_SECRET). */
const autoReady = () => !!process.env.CRON_SECRET;

export async function GET(req: NextRequest) {
  const { clientId } = caller(req);
  if (!clientId) return refuse('Sign in first', 401);
  const slug = req.nextUrl.searchParams.get('collection') ?? '';
  if (!SLUG.test(slug)) return refuse('Which collection?');
  try {
    const at = await placeOf(clientId, req.nextUrl.searchParams.get('space'), slug, 'read');
    if ('response' in at) return at.response;
    const collection = await libraryDB.collection(at.space.id, at.collection);
    if (!collection) return refuse('No such collection', 404);
    if (!syncable(collection)) return refuse('Store links are synced for a songs collection: this one keeps none', 400);
    const [songs, claude] = await Promise.all([libraryDB.songsLite(at.space.id, at.collection), claudeFor(clientId)]);
    return NextResponse.json({
      ...statusOf(collection, setupOf(collection)),
      songs: songs.length,
      claude: { on: claude.on, ...(claude.off && { off: claude.off }), left: claude.left },
      ...(collection.autoSync && { auto: autoView(collection.autoSync) }),
      mayAuto: mayAuto(at),
      autoReady: autoReady(),
    });
  } catch (error) {
    return failed('read what a sync would do', error);
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { clientId, usage } = caller(req, body);
  if (!clientId) return refuse('Sign in first', 401);
  if (!SLUG.test(String(body?.collection ?? ''))) return refuse('Which collection?');
  const step = String(body?.step ?? '');
  if (!['read', 'plan', 'apply', 'all', 'auto'].includes(step)) return refuse('step is "read", "plan", "apply", "all" or "auto"');
  const pages = step === 'plan' || step === 'all' ? http2Pages() : null;
  try {
    const at = await placeOf(clientId, body?.space, body?.collection, 'write');
    if ('response' in at) return at.response;
    const collection = await libraryDB.collection(at.space.id, at.collection);
    if (!collection) return refuse('No such collection', 404);
    if (!syncable(collection)) return refuse('Store links are synced for a songs collection: this one keeps none', 400);

    if (step === 'auto') {
      const every = everyOf(body?.every);
      if (!every) return refuse('every is "day", "week" or "off"');
      if (!mayAuto(at)) return refuse("Only the space's owner and its admins set a collection to sync by itself", 403);
      const where = { collection: collection.name, space: at.space.name };
      if (every !== 'off' && !collection.linkSync) return refuse('Sync its links once yourself first (Sync links): after that it can go on by itself', 409);
      if (body?.yes !== true) return NextResponse.json({ ask: autoAsk(every, where) });
      if (every === 'off') await libraryDB.setAuto(at.space.id, at.collection, null);
      else if (collection.autoSync) await libraryDB.setAutoEvery(at.space.id, at.collection, every);
      else await libraryDB.setAuto(at.space.id, at.collection, { every, by: clientId, since: new Date().toISOString() });
      const now = await libraryDB.collection(at.space.id, at.collection);
      return NextResponse.json({ ask: autoAsk(every, where), ...(now?.autoSync && { auto: autoView(now.autoSync) }), autoReady: autoReady() });
    }

    const sync = await syncContext(at, collection, usage, pages?.page);
    const { setup, deps, where, spent, done } = sync;
    if (!setup.listed.length) return refuse('This collection lists no platform yet: add the artist’s page on each store to its config (Artist store links)', 400);
    const left = sync.left;
    const listedTrack = (track: Pick<PlatformTrack, 'platform' | 'url'>) => setup.listed.some(item => item.platform.id === track.platform && isSongLink(item.platform, track.url));

    if (step === 'read') {
      const listed = setup.listed.find(item => item.platform.id === body?.platform);
      if (!listed) return refuse('This collection’s config does not list that platform', 404);
      const titles = Array.isArray(body?.titles) ? (body.titles as unknown[]).filter((title): title is string => typeof title === 'string').slice(0, 600) : [];
      const read = await readPlatform(listed, { artist: setup.artist, entries: await libraryDB.songsLite(at.space.id, at.collection), titles }, deps);
      await spent(read.spend);
      return NextResponse.json({ ...seenRead(read), left: left() });
    }

    if (step === 'plan') {
      const planned = await buildPlan({ setup, entries: await libraryDB.songsLite(at.space.id, at.collection), tracks: cleanTracks(body?.tracks, listedTrack), where }, deps);
      await spent(planned.spend);
      // nothing to save: the sync is done, and the collection says when it was last checked
      if (planned.nothing && Array.isArray(body?.reads)) await done(body.reads, planned.plan.counts, { links: 0, songs: 0 });
      return NextResponse.json({ ...seenPlan(planned), left: left() });
    }

    if (step === 'apply') {
      const plan = cleanPlan(body?.plan, allowedLink(setup));
      if (!plan.changes.length && !plan.songs.length) return refuse('This plan has nothing to save');
      const applied = await applyPlan(plan, { songs: sync.songs, save: sync.save(body?.agent === true) });
      await done(body?.reads, countsOf(body?.plan), applied);
      return NextResponse.json(applied);
    }

    // every step in one call
    const { reads, planned } = await readAll({ setup, entries: await sync.songs(), where, until: Date.now() + 240_000, left, spent }, deps);
    const seenReads = reads.map(read => ({ ...seenRead(read), tracks: read.tracks.length }));
    const seen = seenPlan(planned);
    if (body?.yes !== true || planned.nothing) {
      if (planned.nothing) await done(reads, planned.plan.counts, { links: 0, songs: 0 });
      return NextResponse.json({ reads: seenReads, ...seen, left: left() });
    }
    const applied = await applyPlan(planned.plan, { songs: sync.songs, save: sync.save(body?.agent === true) });
    await done(reads, planned.plan.counts, applied);
    return NextResponse.json({ reads: seenReads, ...seen, saved: applied, left: left() });
  } catch (error) {
    if (error instanceof ClaudeRefused) return refuse('Claude declined to read it', 502);
    return failed('sync the store links', error);
  } finally {
    pages?.close();
  }
}

/** A plan's counts as a caller sent them back: numbers by platform id, nothing else. */
/** What a caller sees of a read and of a plan: never what it spent. */
const seenRead = ({ platform, name, by, tracks, note, error }: PlatformRead) => ({ platform, name, by, tracks, ...(note && { note }), ...(error && { error }) });
const seenPlan = ({ plan, ask, nothing, hyperfollow }: Planned) => ({ plan, ask, nothing, ...(hyperfollow && { hyperfollow }) });

function countsOf(plan: unknown): Parameters<typeof syncRecord>[1] {
  const counts = (plan as { counts?: Record<string, { found?: unknown }> } | null)?.counts;
  const out: Parameters<typeof syncRecord>[1] = {};
  for (const [id, count] of Object.entries(counts && typeof counts === 'object' ? counts : {}).slice(0, 80)) {
    const found = Number(count?.found);
    if (/^[a-z0-9-]{1,80}$/.test(id)) out[id] = { found: Number.isFinite(found) && found >= 0 ? Math.round(found) : 0, links: 0, songs: 0 };
  }
  return out;
}
