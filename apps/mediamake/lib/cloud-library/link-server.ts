import { canAdminister } from '@/lib/editor/project-access';
import { syncCostOf, type CollectionRecord } from './index';
import { placeOf, through, type Place } from './http';
import { CLAUDE_LATER, autoDue, claudeDue, onlyNew } from './link-auto';
import { claudeConfigured, findOnPlatform, matchTitles, syncCeiling, syncCost, type ClaudeSpend } from './link-claude';
import { http2Pages } from './link-http2';
import type { ReadIo } from './link-readers';
import { applyPlan, readAll, setupOf, syncRecord, type PlatformRead, type RunDeps } from './link-run';
import { libraryDB, logUsage } from './store';

/**
 * What the sync's two routes share (app/api/library/sync and its `cron`): the database's and the
 * API key's side of a sync. A person's sync and one that runs by itself go through the same doors,
 * so both count on the same monthly ceiling and save the same way.
 */

/** A collection that can be synced: its template keeps store links a song and artist store links in its config. */
export const syncable = (collection: CollectionRecord) => collection.template.fields.some(field => field.key === 'storeLinks' && field.kind === 'links') && (collection.template.config ?? []).some(field => field.key === 'artistLinks');

/** Claude for this person: whether it is set up, and what is left of their month. */
export async function claudeFor(clientId: string): Promise<{ on: boolean; off?: string; left: number; costOf: (spend: ClaudeSpend) => number }> {
  const prices = await libraryDB.prices();
  const costOf = (spend: ClaudeSpend) => syncCost(spend, prices);
  if (!claudeConfigured()) return { on: false, off: 'Claude reads this platform, and it is not set up on this deployment (ANTHROPIC_API_KEY)', left: 0, costOf };
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const spent = syncCostOf((await libraryDB.usageOf(clientId, month)).total, prices);
  const left = Math.max(0, syncCeiling() - spent);
  return left > 0 ? { on: true, left, costOf } : { on: false, off: 'You have used this month’s syncing with Claude. It starts again next month.', left: 0, costOf };
}

/** Everything one sync of a collection needs, for the person it runs for. */
export async function syncContext(at: Place, collection: CollectionRecord, who: { clientId: string; device?: string }, page?: ReadIo['page']) {
  const setup = setupOf(collection);
  const claude = await claudeFor(who.clientId);
  let left = claude.left;
  const line = { ...through(who, at), space: at.space.id, collection: collection.slug };
  /** Counts what one Claude call spent: a usage line (tokens and searches, never a title or a link), and the month. */
  const spent = async (spend?: ClaudeSpend) => {
    if (!spend || (!spend.tokensIn && !spend.tokensOut && !spend.searches)) return;
    left = Math.max(0, left - claude.costOf(spend));
    await logUsage({ ...line, action: 'sync', tokensIn: spend.tokensIn, tokensOut: spend.tokensOut, webSearches: spend.searches });
  };
  const deps: RunDeps = { io: { fetch, ...(page && { page }) }, ...(claude.on ? { find: findOnPlatform, match: matchTitles } : { claudeOff: claude.off }) };
  const where = { collection: collection.name, space: at.shared ? `${at.space.name} (shared with ${at.shared.to.name})` : at.space.name };
  const songs = () => libraryDB.songsLite(at.space.id, at.collection);
  /** Saves one record of a plan, and counts it. */
  const save = (agent: boolean) => async (ask: { slug?: string; fields: Record<string, unknown> }) => {
    const saved = await libraryDB.save(at.space, at.collection, { ...ask, agent }, who.clientId);
    if ('error' in saved) return { error: String(saved.error) };
    if (saved.changed) await logUsage({ ...line, action: 'save' });
    return { slug: saved.entry.slug, changed: saved.changed };
  };
  /** Keeps what the sync did on the collection. `auto`: it ran by itself, and a platform it left for another day keeps what the last sync said. */
  const done = (reads: unknown, counts: Parameters<typeof syncRecord>[1], applied: { links: number; songs: number }, auto = false) => {
    const record = syncRecord(Array.isArray(reads) ? (reads as PlatformRead[]).filter(read => read && typeof read.platform === 'string') : [], counts, applied, new Date().toISOString());
    if (auto) for (const read of reads as PlatformRead[]) if (read.note === CLAUDE_LATER && collection.linkSync?.platforms[read.platform]) record.platforms[read.platform] = collection.linkSync.platforms[read.platform];
    return libraryDB.syncDone(at.space.id, at.collection, { ...record, ...(auto && { auto: true }) });
  };
  return { setup, claude, left: () => left, spent, deps, where, songs, save, done };
}

export interface AutoRan {
  space: string;
  collection: string;
  /** Whether it synced. When not, `note` says why. */
  ran: boolean;
  links?: number;
  songs?: number;
  note?: string;
}

/**
 * One collection's sync by itself, when it is due (./link-auto). It runs for the person who
 * switched it on, checked again each time: they must still be the owner or an admin of the space,
 * and their membership must still open the Library. What it finds is saved without asking: that
 * is what they agreed to when they switched it on. It never throws.
 */
export async function autoSync(space: string, slug: string, until: number): Promise<AutoRan> {
  const out = { space, collection: slug };
  const started = Date.now();
  const at = new Date(started).toISOString();
  const pages = http2Pages();
  try {
    const first = await libraryDB.collection(space, slug);
    const auto = first?.autoSync;
    if (!first || !auto || !autoDue(auto, started)) return { ...out, ran: false };
    // one run a time: only the call that moves the time on from the one it read goes on
    if (!(await libraryDB.autoClaim(space, slug, auto.lastAt, at))) return { ...out, ran: false };
    const stop = async (note: string): Promise<AutoRan> => {
      await libraryDB.autoDone(space, slug, { note });
      return { ...out, ran: false, note };
    };
    const place = await placeOf(auto.by, space, slug, 'write');
    if ('response' in place || place.shared || !canAdminister(place.space.role)) return stop('The person who switched this on can no longer change this collection’s config: its owner or an admin switches it on again');
    if (!syncable(first)) return stop('This collection keeps no store links');
    const sync = await syncContext(place, first, { clientId: auto.by, device: 'automatic sync' }, pages.page);
    if (!sync.setup.listed.length) return stop('The config lists no platform: add the artist’s page on each store (Artist store links)');
    const claudeNow = sync.claude.on && claudeDue(auto, started);
    const { reads, planned } = await readAll({ setup: sync.setup, entries: await sync.songs(), where: sync.where, until, left: sync.left, spent: sync.spent, only: onlyNew(started), ...(!claudeNow && sync.claude.on && { claudeLater: CLAUDE_LATER }) }, sync.deps);
    const applied = planned.nothing ? { links: 0, songs: 0, isrcs: 0, failed: [] as string[] } : await applyPlan(planned.plan, { songs: sync.songs, save: sync.save(true) });
    await sync.done(reads, planned.plan.counts, applied, true);
    const note = applied.failed.length ? `${applied.failed.length} could not be saved: ${applied.failed[0]}`.slice(0, 300) : '';
    await libraryDB.autoDone(space, slug, { note, ...(claudeNow && { claudeAt: at }) });
    return { ...out, ran: true, links: applied.links, songs: applied.songs, ...(note && { note }) };
  } catch (error) {
    console.error('[library] An automatic sync failed:', error instanceof Error ? error.message : error);
    await libraryDB.autoDone(space, slug, { note: 'The last run failed: the next one tries again' }).catch(() => undefined);
    return { ...out, ran: false, note: 'failed' };
  } finally {
    pages.close();
  }
}
