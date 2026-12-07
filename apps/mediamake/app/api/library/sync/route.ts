import { NextRequest, NextResponse } from 'next/server';
import { SLUG, syncCostOf, type CollectionRecord } from '@/lib/cloud-library';
import { caller, failed, placeOf, refuse, through, type Place } from '@/lib/cloud-library/http';
import { ClaudeRefused, claudeConfigured, findOnPlatform, matchTitles, syncCeiling, syncCost, type ClaudeSpend } from '@/lib/cloud-library/link-claude';
import { http2Pages } from '@/lib/cloud-library/link-http2';
import { HYPERFOLLOW_STORES, allowedLink, applyPlan, buildPlan, readPlatform, setupOf, syncRecord, type Planned, type PlatformRead, type RunDeps, type SyncSetup, type SyncStatus } from '@/lib/cloud-library/link-run';
import { cleanPlan, cleanTracks, type PlatformTrack } from '@/lib/cloud-library/link-sync';
import { isSongLink } from '@/lib/cloud-library/platforms';
import { libraryDB, logUsage } from '@/lib/cloud-library/store';

/**
 * Syncing a songs collection's store links (docs/library.md › Syncing store links): each platform
 * the collection's config lists is read for the artist's songs, a song that is here gets the links
 * it lacks, and a song that is not becomes a new record. Nothing is saved before `apply`.
 *
 * GET  ?space=<id>&collection=<slug>
 *      → { name, artist, songs, platforms: [{ id, name, url, reads, how, problem? }], claude: { on, off?, left }, hyperfollow, last? }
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
 *
 * The platforms without a public door are read by Claude with web search, on the deployment's
 * ANTHROPIC_API_KEY. Each person has a monthly ceiling for it (LIBRARY_SYNC_MONTHLY_USD); past it,
 * and on a deployment without the key, those platforms are skipped and the others still sync. One
 * usage line is kept per Claude call: the tokens and the searches, never a title or a link.
 */
export const maxDuration = 300;

/** A collection that can be synced: its template keeps store links a song and artist store links in its config. */
const syncable = (collection: CollectionRecord) => collection.template.fields.some(field => field.key === 'storeLinks' && field.kind === 'links') && (collection.template.config ?? []).some(field => field.key === 'artistLinks');

async function claudeFor(clientId: string): Promise<{ on: boolean; off?: string; left: number; costOf: (spend: ClaudeSpend) => number }> {
  const prices = await libraryDB.prices();
  const costOf = (spend: ClaudeSpend) => syncCost(spend, prices);
  if (!claudeConfigured()) return { on: false, off: 'Claude reads this platform, and it is not set up on this deployment (ANTHROPIC_API_KEY)', left: 0, costOf };
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const spent = syncCostOf((await libraryDB.usageOf(clientId, month)).total, prices);
  const left = Math.max(0, syncCeiling() - spent);
  return left > 0 ? { on: true, left, costOf } : { on: false, off: 'You have used this month’s syncing with Claude. It starts again next month.', left: 0, costOf };
}

const statusOf = (collection: CollectionRecord, setup: SyncSetup): Omit<SyncStatus, 'songs' | 'claude'> => ({
  collection: collection.slug,
  name: collection.name,
  artist: setup.artist,
  platforms: setup.listed.map(item => ({ id: item.platform.id, name: item.label || item.platform.name, url: item.url, reads: item.problem ? ('none' as const) : item.platform.reads, how: item.problem ?? item.platform.how })),
  hyperfollow: !!setup.distrokidArtist && setup.listed.some(item => !item.problem && HYPERFOLLOW_STORES.includes(item.platform.id)),
  ...(collection.linkSync && { last: collection.linkSync }),
});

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
    return NextResponse.json({ ...statusOf(collection, setupOf(collection)), songs: songs.length, claude: { on: claude.on, ...(claude.off && { off: claude.off }), left: claude.left } });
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
  if (!['read', 'plan', 'apply', 'all'].includes(step)) return refuse('step is "read", "plan", "apply" or "all"');
  const pages = step === 'plan' || step === 'all' ? http2Pages() : null;
  try {
    const at = await placeOf(clientId, body?.space, body?.collection, 'write');
    if ('response' in at) return at.response;
    const collection = await libraryDB.collection(at.space.id, at.collection);
    if (!collection) return refuse('No such collection', 404);
    if (!syncable(collection)) return refuse('Store links are synced for a songs collection: this one keeps none', 400);
    const setup = setupOf(collection);
    if (!setup.listed.length) return refuse('This collection lists no platform yet: add the artist’s page on each store to its config (Artist store links)', 400);

    const claude = await claudeFor(clientId);
    let left = claude.left;
    const line = { ...through(usage, at), space: at.space.id, collection: collection.slug };
    const spent = async (spend?: ClaudeSpend) => {
      if (!spend || (!spend.tokensIn && !spend.tokensOut && !spend.searches)) return;
      left = Math.max(0, left - claude.costOf(spend));
      await logUsage({ ...line, action: 'sync', tokensIn: spend.tokensIn, tokensOut: spend.tokensOut, webSearches: spend.searches });
    };
    const deps: RunDeps = { io: { fetch, ...(pages && { page: pages.page }) }, ...(claude.on ? { find: findOnPlatform, match: matchTitles } : { claudeOff: claude.off }) };
    const where = { collection: collection.name, space: at.shared ? `${at.space.name} (shared with ${at.shared.to.name})` : at.space.name };
    const listedTrack = (track: Pick<PlatformTrack, 'platform' | 'url'>) => setup.listed.some(item => item.platform.id === track.platform && isSongLink(item.platform, track.url));
    const save = (agent: boolean) => saver(at, clientId, line, agent);
    const done = (reads: unknown, counts: Parameters<typeof syncRecord>[1], applied: { links: number; songs: number }) =>
      libraryDB.syncDone(at.space.id, at.collection, syncRecord(Array.isArray(reads) ? (reads as PlatformRead[]).filter(read => read && typeof read.platform === 'string') : [], counts, applied, new Date().toISOString()));

    if (step === 'read') {
      const listed = setup.listed.find(item => item.platform.id === body?.platform);
      if (!listed) return refuse('This collection’s config does not list that platform', 404);
      const titles = Array.isArray(body?.titles) ? (body.titles as unknown[]).filter((title): title is string => typeof title === 'string').slice(0, 600) : [];
      const read = await readPlatform(listed, { artist: setup.artist, entries: await libraryDB.songsLite(at.space.id, at.collection), titles }, deps);
      await spent(read.spend);
      return NextResponse.json({ ...seenRead(read), left });
    }

    if (step === 'plan') {
      const planned = await buildPlan({ setup, entries: await libraryDB.songsLite(at.space.id, at.collection), tracks: cleanTracks(body?.tracks, listedTrack), where }, deps);
      await spent(planned.spend);
      // nothing to save: the sync is done, and the collection says when it was last checked
      if (planned.nothing && Array.isArray(body?.reads)) await done(body.reads, planned.plan.counts, { links: 0, songs: 0 });
      return NextResponse.json({ ...seenPlan(planned), left });
    }

    if (step === 'apply') {
      const plan = cleanPlan(body?.plan, allowedLink(setup));
      if (!plan.changes.length && !plan.songs.length) return refuse('This plan has nothing to save');
      const applied = await applyPlan(plan, { songs: () => libraryDB.songsLite(at.space.id, at.collection), save: save(body?.agent === true) });
      await done(body?.reads, countsOf(body?.plan), applied);
      return NextResponse.json(applied);
    }

    // every step in one call
    const until = Date.now() + 240_000;
    const entries = await libraryDB.songsLite(at.space.id, at.collection);
    const reads: PlatformRead[] = [];
    const byCode = setup.listed.filter(item => item.platform.reads === 'direct' || item.problem);
    const byClaude = setup.listed.filter(item => !byCode.includes(item));
    reads.push(...(await Promise.all(byCode.map(listed => readPlatform(listed, { artist: setup.artist, entries }, deps)))));
    for (const read of reads) await spent(read.spend);
    const titles = [...new Set(reads.flatMap(read => read.tracks.filter(track => !track.linkOnly).map(track => track.title)))];
    let next = 0;
    const work = async () => {
      while (next < byClaude.length) {
        const listed = byClaude[next++];
        if (Date.now() > until || left <= 0) {
          reads.push({ platform: listed.platform.id, name: listed.label || listed.platform.name, by: 'claude', tracks: [], error: left <= 0 ? (claude.off ?? 'This month’s syncing with Claude is used up') : 'Not reached this time: sync again for it' });
          continue;
        }
        const read = await readPlatform(listed, { artist: setup.artist, entries, titles }, left > 0 ? deps : { io: deps.io, claudeOff: claude.off });
        await spent(read.spend);
        reads.push(read);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, byClaude.length) }, work));
    const planned = await buildPlan({ setup, entries, tracks: reads.flatMap(read => read.tracks), where, hyperfollow: Date.now() < until }, deps);
    await spent(planned.spend);
    const seenReads = reads.map(read => ({ ...seenRead(read), tracks: read.tracks.length }));
    const seen = seenPlan(planned);
    if (body?.yes !== true || planned.nothing) {
      if (planned.nothing) await done(reads, planned.plan.counts, { links: 0, songs: 0 });
      return NextResponse.json({ reads: seenReads, ...seen, left });
    }
    const applied = await applyPlan(planned.plan, { songs: () => libraryDB.songsLite(at.space.id, at.collection), save: save(body?.agent === true) });
    await done(reads, planned.plan.counts, applied);
    return NextResponse.json({ reads: seenReads, ...seen, saved: applied, left });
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

/** Saves one record of a plan, and counts it. */
function saver(at: Place, clientId: string, line: { clientId: string; space: string; collection: string }, agent: boolean) {
  return async (ask: { slug?: string; fields: Record<string, unknown> }) => {
    const saved = await libraryDB.save(at.space, at.collection, { ...ask, agent }, clientId);
    if ('error' in saved) return { error: String(saved.error) };
    if (saved.changed) await logUsage({ ...line, action: 'save' });
    return { slug: saved.entry.slug, changed: saved.changed };
  };
}


