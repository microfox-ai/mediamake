/**
 * One sync of a songs collection's store links, step by step (docs/library.md › Syncing store links):
 *
 * - `setupOf`      what the collection lists: its config's artist store links, one a platform;
 * - `readPlatform` one platform's songs, by code where it has a public door, else by Claude;
 * - `buildPlan`    everything read, laid over the songs: DistroKid's HyperFollow pages fill the gaps
 *                  of the stores they show, Claude pairs a song with a record that spells it another
 *                  way, and what would be saved comes out with the sentence to ask;
 * - `applyPlan`    saves it, each record as it stands at that moment;
 * - `readAll`      every read and the plan in one go, for a script and for a sync that runs by
 *                  itself (./link-auto), which looks for the new releases only (`OnlyNew`).
 *
 * Nothing here knows the database or the API key: the route (app/api/library/sync) passes in how to
 * read a page, how to ask Claude and how to save, and the tests pass stand-ins.
 */
import { learnKey, type CollectionRecord, type EntryRecord, type FieldValue, type LinkSyncRecord, type StoreLink } from './index';
import type { AutoView } from './link-auto';
import type { ClaudeSpend, FindAsk, Found, MatchAsk } from './link-claude';
import { READERS, readHyperfollow, releaseTracks, type ReadIo } from './link-readers';
import { changeFields, gather, isrcOf, matchSongs, pairUp, planSync, syncAsk, titleKey, type LinkChange, type Matched, type NewSong, type PlatformTrack, type SongLite, type SyncPlan } from './link-sync';
import { isSongLink, listedPlatforms, platformOfLink, platformOfName, type ListedPlatform } from './platforms';

/** The most titles one Claude call is asked for. */
const MAX_TITLES = 120;

export interface SyncSetup {
  listed: ListedPlatform[];
  /** The artist, as the stores show the name. */
  artist: string;
  /** The artist as DistroKid writes the name: what a HyperFollow page is found by. */
  distrokidArtist: string;
  /** The spelling the collection's songs use for a platform, by its id. */
  names: Record<string, string>;
}

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What a collection lists for a sync, from its config and the spellings its songs already use. */
export function setupOf(collection: Pick<CollectionRecord, 'config' | 'learned'>): SyncSetup {
  const fields = collection.config?.fields ?? {};
  const listed = listedPlatforms(fields.artistLinks);
  const names: Record<string, string> = {};
  const learned = Object.entries(collection.learned?.platform ?? {}).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  for (const item of listed) {
    const { platform } = item;
    // the spelling the songs use most, when it is this platform's; a site that is no store of DistroKid's goes by the name the config gives it
    const used = learned.find(([name]) => platformOfName(name)?.id === platform.id || learnKey(name) === learnKey(item.label))?.[0];
    names[platform.id] = used ?? (platform.id.startsWith('x-') ? item.label : platform.name);
  }
  const artist = textOf(fields.artistName);
  return { listed, artist, distrokidArtist: textOf(fields.distrokidArtist) || artist, names };
}

/** A record as the sync reads it. */
export function songLite(entry: Pick<EntryRecord, 'slug' | 'title' | 'fields'> & { createdAt?: string }): SongLite {
  const links = Array.isArray(entry.fields?.storeLinks) ? (entry.fields.storeLinks as Partial<StoreLink>[]).filter(link => typeof link?.url === 'string' && typeof link?.platform === 'string').map(link => ({ platform: String(link.platform), url: String(link.url) })) : [];
  const original = textOf(entry.fields?.titleOriginal);
  const isrc = isrcOf(entry.fields?.isrc);
  const since = [entry.fields?.releaseDate, entry.createdAt].map(day => (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : '')).find(Boolean);
  return { slug: entry.slug, title: entry.title, ...(original && { titleOriginal: original }), ...(isrc && { isrc }), links, ...(since && { since }) };
}

const has = (links: StoreLink[], platform: string) => links.some(link => platformOfLink(link)?.id === platform);

/**
 * The titles a platform read by Claude is asked for: the records that have no link there, then
 * the songs other platforms list that no record holds yet (`more`). One read reaches only the
 * first titles of the list, so each half comes in an order that changes from sync to sync
 * (`shuffle`): a song the platform does not have never keeps the others waiting. `only` keeps the
 * records to some of them (an automatic sync asks for the new releases).
 */
export function titlesLacking(platform: string, entries: SongLite[], more: string[] = [], shuffle: <T>(list: T[]) => T[] = shuffled, only?: (entry: SongLite) => boolean): string[] {
  const held = new Set(entries.filter(entry => has(entry.links, platform)).flatMap(entry => [titleKey(entry.title), titleKey(entry.titleOriginal)]));
  const known = new Set(entries.flatMap(entry => [titleKey(entry.title), titleKey(entry.titleOriginal)]));
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (title: string) => {
    const key = titleKey(title);
    if (!key || seen.has(key) || held.has(key) || out.length >= MAX_TITLES) return;
    seen.add(key);
    out.push(title.replace(/\s+/g, ' ').trim());
  };
  for (const entry of shuffle(entries)) if (!has(entry.links, platform) && (!only || only(entry))) add(entry.title);
  for (const title of shuffle(more)) if (typeof title === 'string' && !known.has(titleKey(title))) add(title);
  return out;
}

/** What a sync of a collection would read, for its dialog and for `mm library sync-links`. */
export interface SyncStatus {
  collection: string;
  name: string;
  artist: string;
  /** The songs the collection holds. */
  songs: number;
  /** The platforms its config lists. `reads`: by code (`direct`), by Claude (`claude`), or not at all (`none`, with why in `how`). */
  platforms: { id: string; name: string; url: string; reads: 'direct' | 'claude' | 'none'; how: string }[];
  /** Whether DistroKid's HyperFollow pages are read too (a store they show is listed, and the artist's name is set). */
  hyperfollow: boolean;
  /** Claude on this deployment: whether it is set up, and the US dollars this person has left this month. */
  claude: { on: boolean; off?: string; left: number };
  last?: LinkSyncRecord;
  /** Syncing by itself (./link-auto): the setting when it is on, whether this person may change it, and whether the deployment runs the schedule. */
  auto?: AutoView;
  mayAuto?: boolean;
  autoReady?: boolean;
}

export interface RunDeps {
  io: ReadIo;
  /** Claude's reader and matcher (./link-claude). Left out when the deployment has no key or the person's month is spent: `claudeOff` says which. */
  find?: (ask: FindAsk) => Promise<Found>;
  match?: (ask: MatchAsk) => Promise<{ pairs: Record<string, string>; model: string; spend: ClaudeSpend }>;
  claudeOff?: string;
  /** The order Claude is asked for titles in: random unless a test fixes it. */
  shuffle?: <T>(list: T[]) => T[];
}

/**
 * What a sync that runs by itself keeps to (./link-auto): the records that are new releases, and
 * the songs no record holds yet that the platforms date as one. The platforms read by code still
 * give every song's missing link: that costs nothing.
 */
export interface OnlyNew {
  entry: (entry: SongLite) => boolean;
  found: (tracks: PlatformTrack[]) => boolean;
}

export interface PlatformRead {
  platform: string;
  name: string;
  /** How it was read: by code, by Claude, or not at all. */
  by: 'code' | 'claude' | 'none';
  tracks: PlatformTrack[];
  /** Something to tell the person. */
  note?: string;
  /** Why it could not be read. */
  error?: string;
  spend?: ClaudeSpend;
  model?: string;
}

const CLAUDE_OFF = 'Claude reads this platform, and it is not set up on this deployment (ANTHROPIC_API_KEY)';
const said = (error: unknown) => (error instanceof Error && error.message ? error.message : 'it failed');
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/**
 * One platform's songs. A platform with a public door is read by code; when that fails, and for
 * the platforms without one, Claude looks for the songs that have no link there yet. It never
 * throws: what went wrong is the answer's `error`.
 */
export async function readPlatform(listed: ListedPlatform, ask: { artist: string; entries: SongLite[]; titles?: string[]; only?: (entry: SongLite) => boolean }, deps: RunDeps): Promise<PlatformRead> {
  const { platform } = listed;
  const base = { platform: platform.id, name: listed.label || platform.name, tracks: [] as PlatformTrack[] };
  if (listed.problem) return { ...base, by: 'none', error: listed.problem };
  let failed = '';
  const reader = platform.reads === 'direct' ? READERS[platform.id] : undefined;
  if (reader) {
    try {
      const tracks = await reader({ id: listed.artistId, url: listed.url }, deps.io);
      return { ...base, by: 'code', tracks, ...(!tracks.length && { note: `${platform.name} lists no songs on this artist page` }) };
    } catch (error) {
      failed = said(error);
    }
  }
  if (!platform.link) return { ...base, by: 'none', error: failed || platform.how };
  const titles = titlesLacking(platform.id, ask.entries, ask.titles, deps.shuffle, ask.only);
  if (!titles.length) return failed ? { ...base, by: 'code', error: failed } : { ...base, by: 'claude', note: 'Every song here already has its link' };
  if (!deps.find) return { ...base, by: reader ? 'code' : 'claude', error: failed ? `${failed}. ${deps.claudeOff ?? CLAUDE_OFF}` : (deps.claudeOff ?? CLAUDE_OFF) };
  try {
    const found = await deps.find({ platform, url: listed.url, artist: ask.artist, titles });
    const notes = [failed && `${failed}, so Claude read it`, found.note, found.dropped ? `${many(found.dropped, 'link')} Claude gave ${found.dropped === 1 ? 'was' : 'were'} left out: not a song's page it saw on the site` : ''].filter(Boolean);
    return { ...base, by: 'claude', tracks: found.tracks, spend: found.spend, model: found.model, ...(notes.length && { note: notes.join('. ') }) };
  } catch (error) {
    const spend = (error as { spend?: ClaudeSpend }).spend;
    const status = (error as { status?: number }).status;
    const shut = status === 400 && /not accessible to our user agent/i.test(String((error as { message?: unknown }).message ?? ''));
    const why = spend ? 'Claude declined to read it' : shut ? `${platform.name} keeps Claude’s web search out: its links are added by hand` : status === 401 || status === 403 ? 'Claude’s key was not accepted (ANTHROPIC_API_KEY)' : status === 429 ? 'Claude is busy or out of credit: try again later' : `Claude could not read it (${status ?? said(error)})`;
    return { ...base, by: 'claude', error: failed ? `${failed}. ${why}` : why, ...(spend && { spend }) };
  }
}

/* ---------- DistroKid's HyperFollow pages ---------- */

/** The stores a HyperFollow page shows. */
export const HYPERFOLLOW_STORES = ['spotify', 'apple-music', 'itunes', 'deezer', 'iheartradio'];
/** DistroKid answers 50 pages in a row and then asks to slow down: a sync stays under that, and the next one goes on. */
export const HYPERFOLLOW_PAGES = 45;

/** A release whose HyperFollow page is asked for. `album`: it holds several songs, read from its Spotify page. */
export interface HyperfollowRelease {
  title: string;
  /** The listed stores (by id) whose link the song still lacks. */
  lacks: string[];
  album?: boolean;
}

export interface HyperfollowFill {
  tracks: PlatformTrack[];
  /** Releases asked for, and pages found. */
  asked: number;
  pages: number;
  note?: string;
}

/**
 * The releases whose HyperFollow page could fill a gap: a song (a record, or a new one) that lacks
 * the link of a listed store the page shows. A song that is known only as a track of a longer
 * release is left out: that release's page is not the song's: that release is asked for instead, and its Spotify page gives
 * each of its songs. The records come first; the new songs follow in an order that changes from
 * sync to sync (`shuffle`), so a song whose page is missing never keeps the others waiting. `only`
 * keeps it to the new releases.
 */
export function hyperfollowWanted(listed: ListedPlatform[], entries: SongLite[], matched: Matched, shuffle: <T>(list: T[]) => T[] = shuffled, only?: OnlyNew): HyperfollowRelease[] {
  const stores = listed.filter(item => !item.problem && HYPERFOLLOW_STORES.includes(item.platform.id)).map(item => item.platform.id);
  if (!stores.length) return [];
  const seen = new Set<string>();
  const albums = new Map<string, HyperfollowRelease>();
  const want = (out: HyperfollowRelease[], title: string, links: StoreLink[], tracks: PlatformTrack[]) => {
    const key = titleKey(title);
    const lacks = stores.filter(id => !has(links, id) && !tracks.some(track => track.platform === id));
    if (!key || !lacks.length) return;
    const sure = tracks.filter(track => !track.linkOnly);
    if (sure.length && sure.every(track => track.single === false)) {
      // a track of a longer release: that release's Spotify page lists its songs, each with its own page
      const album = sure.find(track => track.album?.trim())?.album?.trim();
      if (album && lacks.includes('spotify') && !albums.has(titleKey(album))) albums.set(titleKey(album), { title: album, lacks: ['spotify'], album: true });
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ title, lacks });
  };
  const known = new Map(matched.known.map(item => [item.song.slug, item.tracks]));
  const records: HyperfollowRelease[] = [];
  const fresh: HyperfollowRelease[] = [];
  for (const entry of entries) if (!only || only.entry(entry)) want(records, entry.title, entry.links, known.get(entry.slug) ?? []);
  for (const song of matched.fresh) if (!only || only.found(song.tracks)) want(fresh, song.title, [], song.tracks);
  // a release named like one of its songs is asked for once, and its songs are read too
  const rest = shuffle(fresh);
  for (const [key, album] of albums) {
    const same = [...records, ...rest].find(item => titleKey(item.title) === key);
    if (same) same.album = true;
    else rest.unshift(album);
  }
  // the records first, then the releases of several songs (one page, several links), then the new songs
  return [...records, ...rest.filter(item => item.album), ...rest.filter(item => !item.album)];
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Reads the HyperFollow page of each wanted release, two at a time and no more than DistroKid
 * answers in a row, and gives the links it shows for the stores that release lacks. Each is
 * link-only: it joins the song of its title. When DistroKid asks to slow down, or turns the first
 * pages away, the rest is left for the next sync.
 */
export async function fillFromHyperfollow(artist: string, wanted: HyperfollowRelease[], io: ReadIo, limits: { pages?: number; pool?: number; ms?: number } = {}): Promise<HyperfollowFill> {
  const list = wanted.slice(0, limits.pages ?? HYPERFOLLOW_PAGES);
  const out: HyperfollowFill = { tracks: [], asked: 0, pages: 0 };
  if (!artist.trim() || !list.length) return out;
  const until = Date.now() + (limits.ms ?? 70_000);
  let next = 0;
  let stopped = '';
  let failures = 0;
  const work = async () => {
    while (next < list.length && !stopped && Date.now() < until) {
      const release = list[next++];
      try {
        const page = await readHyperfollow(artist, release.title, io);
        out.asked += 1;
        if (!page) continue;
        out.pages += 1;
        for (const link of page.links) {
          const platform = platformOfLink({ platform: link.store, url: link.url });
          if (!platform || !release.lacks.includes(platform.id) || !isSongLink(platform, link.url)) continue;
          if (release.album && platform.id === 'spotify') {
            // the release's own page lists its songs: each gets its own page, as the Spotify reader gives them
            out.tracks.push(...(await releaseTracks(link.url, io).catch(() => [])));
          }
          if (out.tracks.some(track => track.platform === platform.id && track.linkOnly && titleKey(track.title) === titleKey(release.title))) continue;
          out.tracks.push({ platform: platform.id, title: release.title, url: link.url, single: !release.album, linkOnly: true });
        }
      } catch (error) {
        failures += 1;
        // asked to slow down (429, DistroKid's 483), or the first pages all failed: enough for this sync
        if (/\b(?:429|483)\b/.test(said(error))) stopped = 'DistroKid asked to slow down';
        else if (failures >= 3 && !out.pages) stopped = said(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limits.pool ?? 2, list.length) }, work));
  const left = wanted.length - out.asked - (stopped ? 0 : failures);
  if (stopped && !out.pages) out.note = `DistroKid’s HyperFollow pages could not be read (${stopped})`;
  else if (left > 0) out.note = `DistroKid’s HyperFollow pages gave the links of ${many(out.pages, 'release')}: ${many(left, 'more release')} ${left === 1 ? 'is' : 'are'} looked up by the next sync`;
  return out;
}

/* ---------- the plan ---------- */

export interface Planned {
  plan: SyncPlan;
  /** The one sentence to ask before saving. */
  ask: string;
  /** Whether there is anything to save. */
  nothing: boolean;
  hyperfollow?: { asked: number; pages: number; links: number };
  spend?: ClaudeSpend;
}

/** What a platform listed: its songs (for YouTube Music, its videos too), each page once. A HyperFollow page is not counted. */
export function countFound(tracks: PlatformTrack[]): Record<string, number> {
  const seen: Record<string, Set<string>> = {};
  for (const track of tracks) (seen[track.platform] ??= new Set()).add(track.url);
  return Object.fromEntries(Object.entries(seen).map(([id, urls]) => [id, urls.size]));
}

/**
 * What a sync would save, from everything the platforms gave. `where`: the collection's and the
 * space's names, for the sentence. `only` (a sync that runs by itself): a song no record holds is
 * added when it is a new release, and the others are counted in a note.
 */
export async function buildPlan(ask: { setup: SyncSetup; entries: SongLite[]; tracks: PlatformTrack[]; where: { collection: string; space: string }; hyperfollow?: boolean; only?: OnlyNew }, deps: RunDeps): Promise<Planned> {
  const { setup, entries } = ask;
  const counted = countFound(ask.tracks);
  const only = ask.only;
  let tracks = ask.tracks;
  let matched = matchSongs(entries, gather(tracks));
  const notes: string[] = [];
  let hyperfollow: Planned['hyperfollow'];
  if (ask.hyperfollow !== false && setup.distrokidArtist) {
    const wanted = hyperfollowWanted(setup.listed, entries, matched, deps.shuffle, only);
    if (wanted.length) {
      const filled = await fillFromHyperfollow(setup.distrokidArtist, wanted, deps.io);
      hyperfollow = { asked: filled.asked, pages: filled.pages, links: filled.tracks.length };
      if (filled.note) notes.push(filled.note);
      if (filled.tracks.length) {
        tracks = [...tracks, ...filled.tracks];
        matched = matchSongs(entries, gather(tracks));
      }
    }
  }
  const found = gather(tracks);
  notes.push(...found.notes);
  // a song the platforms list under another spelling than its record: Claude says which is which
  let spend: ClaudeSpend | undefined;
  const taken = new Set(matched.known.map(item => item.song.slug));
  const idle = entries.filter(entry => !taken.has(entry.slug));
  const loose = matched.fresh.filter(song => (!only || only.found(song.tracks)) && (!song.isrc || idle.some(entry => !isrcOf(entry.isrc))));
  const open = idle.filter(entry => !isrcOf(entry.isrc) || loose.some(song => !song.isrc));
  if (deps.match && loose.length && open.length) {
    try {
      const paired = await deps.match({ found: loose.slice(0, 150).map(song => song.title), records: open.slice(0, 150).map(entry => ({ id: entry.slug, title: entry.title, ...(entry.titleOriginal && { titleOriginal: entry.titleOriginal }) })) });
      spend = paired.spend;
      const before = matched.fresh.length;
      matched = pairUp(matched, paired.pairs, entries);
      if (before > matched.fresh.length) notes.push(`${many(before - matched.fresh.length, 'song')} matched a record that spells the title another way (Claude compared the titles)`);
    } catch (error) {
      spend = (error as { spend?: ClaudeSpend }).spend;
      notes.push('Claude could not compare the titles: a song spelled another way than its record shows as a new song');
    }
  }
  if (only) {
    const older = matched.fresh.filter(song => !only.found(song.tracks)).length;
    if (older) {
      matched = { ...matched, fresh: matched.fresh.filter(song => only.found(song.tracks)) };
      notes.push(`${many(older, 'song')} the platforms list ${older === 1 ? 'is' : 'are'} not here and not a new release: “Sync links” adds ${older === 1 ? 'it' : 'them'}`);
    }
  }
  const plan = planSync(matched, { names: setup.names, artist: setup.artist, listed: setup.listed.map(item => item.platform.id), counted });
  plan.notes = [...new Set([...notes, ...plan.notes])];
  return { plan, ask: syncAsk(plan, ask.where), nothing: !plan.changes.length && !plan.songs.length, ...(hyperfollow && { hyperfollow }), ...(spend && { spend }) };
}

/* ---------- every step in one go ---------- */

export interface AllAsk {
  setup: SyncSetup;
  entries: SongLite[];
  where: { collection: string; space: string };
  /** When to stop reading, as a clock time in milliseconds: a platform not reached by then says so. */
  until: number;
  /** What is left of the person's month with Claude, in US dollars, now. */
  left: () => number;
  /** Counts what one Claude call spent. */
  spent: (spend?: ClaudeSpend) => Promise<void>;
  /** A sync that runs by itself: Claude and the HyperFollow pages are asked for the new releases only. */
  only?: OnlyNew;
  /** Why the platforms Claude reads are left out of this run, when they are (a sync that runs by itself asks them once a week). */
  claudeLater?: string;
  now?: () => number;
}

/**
 * Every listed platform read, and the plan: the ones read by code together, then the ones Claude
 * reads four at a time, asked also for the songs the others list that no record holds yet. It
 * saves nothing.
 */
export async function readAll(ask: AllAsk, deps: RunDeps): Promise<{ reads: PlatformRead[]; planned: Planned }> {
  const { setup, entries, only } = ask;
  const now = ask.now ?? Date.now;
  const off = ask.claudeLater;
  // a run that leaves Claude out asks it for nothing: not for a platform whose own door failed, not for the titles
  const own: RunDeps = off ? { io: deps.io, claudeOff: off, shuffle: deps.shuffle } : deps;
  const byCode = setup.listed.filter(item => item.platform.reads === 'direct' || item.problem);
  const byClaude = setup.listed.filter(item => !byCode.includes(item));
  const reads: PlatformRead[] = await Promise.all(byCode.map(listed => readPlatform(listed, { artist: setup.artist, entries, only: only?.entry }, own)));
  for (const read of reads) await ask.spent(read.spend);
  // the songs the others list: a sync by itself asks Claude for the new releases among them
  const sure = reads.flatMap(read => read.tracks.filter(track => !track.linkOnly));
  const titles = [...new Set(only ? gather(sure).songs.filter(song => only.found(song.tracks)).map(song => song.title) : sure.map(track => track.title))];
  let next = 0;
  const work = async () => {
    while (next < byClaude.length) {
      const listed = byClaude[next++];
      const base = { platform: listed.platform.id, name: listed.label || listed.platform.name, tracks: [] as PlatformTrack[] };
      const spentUp = ask.left() <= 0;
      if (off && listed.platform.reads === 'claude') reads.push({ ...base, by: 'claude', note: off });
      else if (listed.platform.reads === 'claude' && (now() > ask.until || spentUp)) reads.push({ ...base, by: 'claude', error: spentUp ? (deps.claudeOff ?? 'This month’s syncing with Claude is used up') : 'Not reached this time: sync again for it' });
      else {
        const read = await readPlatform(listed, { artist: setup.artist, entries, titles, only: only?.entry }, spentUp ? { io: own.io, claudeOff: own.claudeOff, shuffle: own.shuffle } : own);
        await ask.spent(read.spend);
        reads.push(read);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, byClaude.length) }, work));
  const planned = await buildPlan({ setup, entries, tracks: reads.flatMap(read => read.tracks), where: ask.where, hyperfollow: now() < ask.until, only }, ask.left() > 0 ? own : { io: own.io, claudeOff: own.claudeOff, shuffle: own.shuffle });
  await ask.spent(planned.spend);
  return { reads, planned };
}

/* ---------- saving ---------- */

/** Whether a link may be saved by a sync of this collection: a song's or a release's page on a platform it lists. */
export const allowedLink =
  (setup: SyncSetup) =>
  (link: StoreLink): boolean =>
    setup.listed.some(item => (platformOfLink(link)?.id === item.platform.id || learnKey(link.platform) === learnKey(setup.names[item.platform.id] ?? '')) && isSongLink(item.platform, link.url));

export interface Applied {
  /** Store links added to songs that were there, and new songs made. */
  links: number;
  songs: number;
  isrcs: number;
  /** What could not be saved, a line each. */
  failed: string[];
}

/** How a plan is saved: the route's doors to the database. */
export interface SaveDoors {
  /** Every song of the collection, as it stands now. */
  songs: () => Promise<SongLite[]>;
  save: (ask: { slug?: string; fields: Record<string, FieldValue> }) => Promise<{ slug: string; changed: boolean } | { error: string }>;
}

/**
 * Saves a plan. Each change is laid over the record as it stands now, so a link added since the
 * plan was made is kept and nothing a record holds is replaced. A new song that a record has
 * become meanwhile (the same ISRC, or the same title) gets its links instead of a second record.
 */
export async function applyPlan(plan: { changes: LinkChange[]; songs: NewSong[] }, doors: SaveDoors): Promise<Applied> {
  const out: Applied = { links: 0, songs: 0, isrcs: 0, failed: [] };
  const now = await doors.songs();
  const bySlug = new Map(now.map(song => [song.slug, song]));
  const byIsrc = new Map(now.filter(song => song.isrc).map(song => [song.isrc!, song]));
  const byTitle = new Map(now.flatMap(song => [[titleKey(song.title), song] as const, ...(song.titleOriginal ? [[titleKey(song.titleOriginal), song] as const] : [])]));
  const change = async (current: SongLite, add: StoreLink[], isrc?: string) => {
    const fields = changeFields(current, { add, isrc });
    if (!Object.keys(fields).length) return;
    const saved = await doors.save({ slug: current.slug, fields });
    if ('error' in saved) {
      out.failed.push(`${current.title}: ${saved.error}`);
      return;
    }
    const links = Array.isArray(fields.storeLinks) ? (fields.storeLinks as StoreLink[]) : null;
    if (links) {
      out.links += links.length - current.links.length;
      current.links = links;
    }
    if (fields.isrc) {
      out.isrcs += 1;
      current.isrc = String(fields.isrc);
    }
  };
  for (const item of plan.changes) {
    const current = bySlug.get(item.slug);
    if (!current) out.failed.push(`${item.title}: it is no longer in the collection`);
    else await change(current, item.add, item.isrc);
  }
  for (const song of plan.songs) {
    const isrc = isrcOf(song.fields.isrc);
    const there = (isrc && byIsrc.get(isrc)) || byTitle.get(titleKey(song.title));
    if (there) {
      // another recording of the same name is not this song: left alone, and said
      if (isrc && there.isrc && there.isrc !== isrc) out.failed.push(`${song.title}: a song of that name is here under another ISRC`);
      else await change(there, song.links, isrc || undefined);
      continue;
    }
    const saved = await doors.save({ fields: song.fields });
    if ('error' in saved) {
      out.failed.push(`${song.title}: ${saved.error}`);
      continue;
    }
    out.songs += 1;
    const made: SongLite = { slug: saved.slug, title: song.title, ...(isrc && { isrc }), links: song.links };
    bySlug.set(made.slug, made);
    if (isrc) byIsrc.set(isrc, made);
    byTitle.set(titleKey(song.title), made);
  }
  return out;
}

/** What a sync did, as the collection keeps it. */
export function syncRecord(reads: Pick<PlatformRead, 'platform' | 'name' | 'by' | 'error'>[], counts: SyncPlan['counts'], applied: Pick<Applied, 'links' | 'songs'>, at: string): LinkSyncRecord {
  const platforms: LinkSyncRecord['platforms'] = {};
  for (const read of reads.slice(0, 60)) {
    if (!/^[a-z0-9-]{1,80}$/.test(read.platform)) continue;
    platforms[read.platform] = { name: String(read.name).slice(0, 60), found: counts[read.platform]?.found ?? 0, by: read.by === 'claude' ? 'claude' : read.by === 'code' ? 'code' : 'none', ...(read.error && { error: String(read.error).slice(0, 300) }) };
  }
  return { at, links: applied.links, songs: applied.songs, platforms };
}
