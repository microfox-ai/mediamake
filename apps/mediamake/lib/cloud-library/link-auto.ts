import type { AutoSyncRecord } from './index';
import type { OnlyNew } from './link-run';
import type { PlatformTrack, SongLite } from './link-sync';

/**
 * Store links that sync by themselves (docs/library.md › Syncing store links › By itself). The
 * owner or an admin of a songs collection's space switches it on, once a first sync was looked
 * at by a person: from then on a run needs no yes. Once a day (or once a week) it reads the
 * platforms the config lists, gives the songs the links they lack and adds a new release as a
 * new record.
 *
 * The platforms read by code are read on every run: that costs nothing. The ones Claude reads
 * are asked once a week at most, and only for the new releases (out in the last 60 days, or not
 * in the collection yet): an older song whose page web search has not found by then is not
 * looked for again by itself, and "Sync links" by hand still asks for every song.
 *
 * Nothing here reads a clock or a database: the scheduled route (app/api/library/sync/cron)
 * passes the time and keeps what a run did.
 */

export type AutoEvery = AutoSyncRecord['every'];
export const AUTO_EVERY: AutoEvery[] = ['day', 'week'];
export const AUTO_LABEL: Record<AutoEvery | 'off', string> = { off: 'Off', day: 'Every day', week: 'Every week' };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/**
 * A run is due half an hour before the full day or week is over: the schedule looks every hour, so
 * a collection keeps the hour it runs at (a full day would slip an hour later each time).
 */
const GAP: Record<AutoEvery, number> = { day: DAY - HOUR / 2, week: 7 * DAY - HOUR / 2 };
/** Claude is asked once a week at most, however often the collection syncs. */
const CLAUDE_GAP = 7 * DAY - HOUR / 2;
/** How long a song counts as a new release. */
export const NEW_RELEASE_DAYS = 60;

/** What a caller asked the setting to be: `off`, or how often. */
export function everyOf(value: unknown): AutoEvery | 'off' | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'off' || text === 'day' || text === 'week') return text;
  return text === 'daily' ? 'day' : text === 'weekly' ? 'week' : null;
}

const timeOf = (at: string | undefined) => (at ? Date.parse(at) : NaN);

/** Whether a collection's next automatic run is due. One that never ran is. */
export function autoDue(auto: Pick<AutoSyncRecord, 'every' | 'lastAt'>, now: number): boolean {
  const last = timeOf(auto.lastAt);
  return !Number.isFinite(last) || now - last >= (GAP[auto.every] ?? GAP.day);
}

/** Whether this run asks Claude too. */
export function claudeDue(auto: Pick<AutoSyncRecord, 'claudeAt'>, now: number): boolean {
  const last = timeOf(auto.claudeAt);
  return !Number.isFinite(last) || now - last >= CLAUDE_GAP;
}

/** Whether a song is a new release: out, or added here, in the last 60 days. A song with no day is not. */
export function isNewRelease(song: Pick<SongLite, 'since'>, now: number): boolean {
  const since = timeOf(song.since);
  return Number.isFinite(since) && now - since <= NEW_RELEASE_DAYS * DAY;
}

/** The day the platforms give a song: the earliest, as a new record takes it. */
const dayOf = (tracks: PlatformTrack[]) => tracks.filter(track => !track.linkOnly && /^\d{4}-\d{2}-\d{2}$/.test(track.releaseDate ?? '')).map(track => track.releaseDate!).sort()[0];

/**
 * What a run by itself keeps to: the records that are new releases, and the songs no record holds
 * that a platform dates in the last 60 days. A song the platforms give no day for is not added by
 * itself: "Sync links" shows it to a person.
 */
export const onlyNew = (now: number): OnlyNew => ({ entry: entry => isNewRelease(entry, now), found: tracks => isNewRelease({ since: dayOf(tracks) }, now) });

/** Why a run by itself leaves the platforms Claude reads for another day. */
export const CLAUDE_LATER = 'Claude reads it once a week when the sync runs by itself';

/** When the next run is due, for the page: an ISO time. */
export function nextRun(auto: Pick<AutoSyncRecord, 'every' | 'lastAt' | 'since'>): string {
  const last = timeOf(auto.lastAt);
  return new Date(Number.isFinite(last) ? last + (GAP[auto.every] ?? GAP.day) : timeOf(auto.since) || 0).toISOString();
}

/** The sentence a person agrees to when the setting is changed for them. */
export function autoAsk(every: AutoEvery | 'off', where: { collection: string; space: string }): string {
  return every === 'off'
    ? `Stop syncing the store links of the ${where.collection} collection of the ${where.space} space (cloud) by itself?`
    : `Sync the store links of the ${where.collection} collection of the ${where.space} space (cloud) by itself every ${every}, adding links and new songs without asking each time?`;
}

/** What the page and the command show of the setting: never who by id. */
export interface AutoView {
  every: AutoEvery;
  since: string;
  lastAt?: string;
  next: string;
  note?: string;
}
export const autoView = (auto: AutoSyncRecord): AutoView => ({ every: auto.every, since: auto.since, ...(auto.lastAt && { lastAt: auto.lastAt }), next: nextRun(auto), ...(auto.note && { note: auto.note }) });
