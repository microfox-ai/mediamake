/**
 * Syncing store links (docs/library.md › Syncing store links): what the platforms list for the
 * artist is laid over the collection's songs. A song that is there gets the links it lacks, and a
 * song no record holds becomes a new record. Nothing a record already holds is changed: a link it
 * has stays, whatever a platform says.
 *
 * Three steps, all here and all pure (./link-readers and ./link-claude bring the tracks, ./store saves):
 * - `gather`    the tracks of every platform become songs: one song is one ISRC, else one title;
 * - `matchSongs` each song finds its record: by ISRC, by a link the record already holds, by title;
 * - `planSync`  what would be saved, and the one sentence to ask before it is.
 */
import { learnKey, type FieldValue, type StoreLink } from './index';
import { PLATFORMS, platformById, platformKey, platformOfLink } from './platforms';

/** One song (or one of its videos) as a platform lists it. */
export interface PlatformTrack {
  /** A platform's id (./platforms). */
  platform: string;
  title: string;
  /** The song's page, or its release's when the platform has none for a song. */
  url: string;
  isrc?: string;
  /** Its release, and the release's page. */
  album?: string;
  albumUrl?: string;
  /** Whether its release holds this one song (a single): then the release's page is the song's too. */
  single?: boolean;
  /** `2026-01-02` */
  releaseDate?: string;
  seconds?: number;
  artist?: string;
  /**
   * It links a song that is known and never starts a record: a music video (its title is the
   * uploader's), a release's page from HyperFollow, or a link Claude found.
   */
  linkOnly?: boolean;
  /** A video's title: matched by what it starts with. */
  video?: boolean;
}

/** A record, as far as the sync reads it. */
export interface SongLite {
  slug: string;
  title: string;
  titleOriginal?: string;
  isrc?: string;
  links: StoreLink[];
  /** The day it came out, else the day its record was made (`2026-01-02`): what an automatic sync calls a new release by. */
  since?: string;
}

/** One song across the platforms. */
export interface FoundSong {
  title: string;
  isrc?: string;
  tracks: PlatformTrack[];
}

const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;
export const isrcOf = (value: unknown): string => {
  const code = typeof value === 'string' ? value.toUpperCase().replace(/[-\s]/g, '') : '';
  return ISRC.test(code) ? code : '';
};

/**
 * What two spellings of one title share. A guest (`feat. X`) and a release's kind (`- Single`) are
 * dropped; a version (`Phonk Version`, `Remaster`) stays, since it is another song.
 */
export function titleKey(title: unknown): string {
  if (typeof title !== 'string') return '';
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[([{]\s*(?:feat\.?|ft\.?|featuring|with)\s[^)\]}]*[)\]}]/g, ' ')
    .replace(/\s[-–—]\s*(?:feat\.?|ft\.?|featuring)\s.*$/, ' ')
    .replace(/\s[-–—]\s*(?:single|ep)\s*$/, ' ')
    .replace(/['’‘`´]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** A video's title without what an uploader adds: `Do Or Die - by Artist ( Official Lyric Video )` → `do or die`. */
export function videoKey(title: unknown, artist = ''): string {
  if (typeof title !== 'string') return '';
  let text = title.normalize('NFKC');
  text = text.replace(/[([{][^)\]}]*\b(?:video|lyrics?|audio|visuali[sz]er|official|4k|hd|amv)\b[^)\]}]*[)\]}]/gi, ' ');
  text = text.replace(/\s[|｜].*$/, ' ').replace(/\s[-–—]\s*by\s.*$/i, ' ');
  if (artist.trim()) {
    const name = artist.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`^\\s*${name}\\s*[-–—:]\\s*`, 'i'), ' ').replace(new RegExp(`\\s[-–—]\\s*${name}\\s*$`, 'i'), ' ');
  }
  return titleKey(text.replace(/\b(?:official\s+)?(?:music|lyric|lyrics)\s+video\b/gi, ' '));
}

/** A link without what changes between two copies of it: its host and path, and the song an Apple link names. */
export function linkKey(url: unknown): string {
  if (typeof url !== 'string') return '';
  try {
    const at = new URL(url.trim());
    // NetEase keeps its page in the hash: /#/song?id=1
    const inHash = at.hash.startsWith('#/');
    const query = inHash ? new URLSearchParams(at.hash.split('?')[1] ?? '') : at.searchParams;
    const song = query.get('i') ?? query.get('id') ?? query.get('v') ?? query.get('albumuuid') ?? query.get('songmid') ?? query.get('songid');
    const path = `${at.pathname.replace(/^\/intl-[a-z-]+\//, '/').replace(/\/+$/, '')}${inHash ? at.hash.slice(1).split('?')[0] : ''}`;
    return `${at.hostname.toLowerCase().replace(/^(?:www|geo)\./, '')}${path.toLowerCase()}${song ? `?${song}` : ''}`;
  } catch {
    return '';
  }
}

const order = new Map(PLATFORMS.map((platform, index) => [platform.id, index]));
const rank = (track: PlatformTrack) => order.get(track.platform) ?? 999;
const near = (a?: number, b?: number) => a !== undefined && b !== undefined && Math.abs(a - b) <= 3;

/**
 * The tracks as songs. Tracks that carry an ISRC are one song a code. A track without one joins
 * the song of its title (the one of its length, when two songs share a title), else it is a song
 * of its own. Link-only tracks (videos, HyperFollow pages, what Claude found) are left for
 * `matchSongs`: they never make a song.
 */
export function gather(tracks: PlatformTrack[]): { songs: FoundSong[]; loose: PlatformTrack[]; notes: string[] } {
  const songs: FoundSong[] = [];
  const notes: string[] = [];
  const byIsrc = new Map<string, FoundSong>();
  const byTitle = new Map<string, FoundSong[]>();
  const sure = tracks.filter(track => !track.linkOnly && track.title.trim() && track.url).sort((a, b) => rank(a) - rank(b));
  const add = (song: FoundSong, track: PlatformTrack) => {
    song.tracks.push(track);
    const key = titleKey(track.title);
    const list = byTitle.get(key) ?? [];
    if (!list.includes(song)) byTitle.set(key, [...list, song]);
  };
  for (const track of sure) {
    const isrc = isrcOf(track.isrc);
    if (!isrc) continue;
    let song = byIsrc.get(isrc);
    if (!song) {
      song = { title: track.title.trim(), isrc, tracks: [] };
      byIsrc.set(isrc, song);
      songs.push(song);
    }
    add(song, track);
  }
  for (const track of sure) {
    if (isrcOf(track.isrc)) continue;
    const key = titleKey(track.title);
    const same = byTitle.get(key) ?? [];
    let song = same.length === 1 ? same[0] : same.find(item => item.tracks.some(other => near(other.seconds, track.seconds)));
    if (!song && same.length > 1) {
      song = same[0];
      notes.push(`${platformById(track.platform)?.name ?? track.platform} lists "${track.title}" once and another platform lists two songs of that name: its link went to the first`);
    }
    if (!song) {
      song = { title: track.title.trim(), tracks: [] };
      songs.push(song);
    }
    add(song, track);
  }
  return { songs, loose: tracks.filter(track => track.linkOnly && track.title.trim() && track.url), notes };
}

export interface Matched {
  /** A song a record holds, with the record. */
  known: { song: SongLite; tracks: PlatformTrack[]; isrc?: string }[];
  /** A song no record holds. */
  fresh: FoundSong[];
  notes: string[];
}

/**
 * Each song with its record: by ISRC, else by a link the record already holds (a song's page, or
 * a single's), else by title. A song whose title a record has under another ISRC is another
 * recording: it is left alone and said. Link-only tracks then join the record, or the new song, of
 * their title.
 */
export function matchSongs(entries: SongLite[], found: { songs: FoundSong[]; loose: PlatformTrack[] }): Matched {
  const notes: string[] = [];
  const byIsrc = new Map<string, SongLite>();
  const byLink = new Map<string, SongLite>();
  const byTitle = new Map<string, SongLite[]>();
  for (const entry of entries) {
    const isrc = isrcOf(entry.isrc);
    if (isrc && !byIsrc.has(isrc)) byIsrc.set(isrc, entry);
    for (const link of entry.links) {
      const key = linkKey(link.url);
      if (key) byLink.set(key, entry);
    }
    for (const key of new Set([titleKey(entry.title), titleKey(entry.titleOriginal)])) if (key) byTitle.set(key, [...(byTitle.get(key) ?? []), entry]);
  }
  const known = new Map<string, Matched['known'][number]>();
  const fresh: FoundSong[] = [];
  const give = (entry: SongLite, tracks: PlatformTrack[], isrc?: string) => {
    const at = known.get(entry.slug) ?? { song: entry, tracks: [] };
    at.tracks.push(...tracks);
    if (isrc && !at.isrc) at.isrc = isrc;
    known.set(entry.slug, at);
  };
  for (const song of found.songs) {
    let entry = song.isrc ? byIsrc.get(song.isrc) : undefined;
    if (!entry) {
      const linked = song.tracks.flatMap(track => [byLink.get(linkKey(track.url)), track.single ? byLink.get(linkKey(track.albumUrl)) : undefined]).filter((item): item is SongLite => !!item);
      if (linked.length && linked.every(item => item.slug === linked[0].slug)) entry = linked[0];
    }
    if (!entry) {
      const titled = [...new Set(song.tracks.map(track => titleKey(track.title)))].flatMap(key => byTitle.get(key) ?? []);
      const same = [...new Map(titled.map(item => [item.slug, item])).values()];
      const fits = same.filter(item => !song.isrc || !isrcOf(item.isrc) || isrcOf(item.isrc) === song.isrc);
      if (fits.length === 1) entry = fits[0];
      else if (fits.length > 1) {
        notes.push(`${fits.length} songs here are called "${song.title}": its links were left out`);
        continue;
      } else if (same.length) {
        notes.push(`"${song.title}" is on ${platformNames(song.tracks)} under another ISRC (${song.isrc}) than the song here: left alone`);
        continue;
      }
    }
    if (entry) give(entry, song.tracks, song.isrc);
    else fresh.push({ ...song, tracks: [...song.tracks] });
  }
  // link-only tracks: the record or the new song of their title. A video is matched by how its title starts.
  const freshByTitle = new Map<string, FoundSong[]>();
  for (const song of fresh) for (const key of new Set(song.tracks.map(track => titleKey(track.title)))) freshByTitle.set(key, [...(freshByTitle.get(key) ?? []), song]);
  const titles = [...new Set([...byTitle.keys(), ...freshByTitle.keys()])].sort((a, b) => b.length - a.length);
  for (const track of found.loose) {
    const exact = track.video ? videoKey(track.title, track.artist) : titleKey(track.title);
    const key = byTitle.has(exact) || freshByTitle.has(exact) ? exact : track.video ? titles.find(title => title.split(' ').length >= 2 && ` ${titleKey(track.title)} `.startsWith(` ${title} `)) : undefined;
    if (!key) continue;
    const records = byTitle.get(key) ?? [];
    const news = freshByTitle.get(key) ?? [];
    if (records.length === 1) give(records[0], [track]);
    else if (!records.length && news.length === 1) news[0].tracks.push(track);
  }
  return { known: [...known.values()], fresh, notes };
}

/**
 * A new song that is a record under another spelling (Claude's pairs, ./link-claude: the song's
 * title → the record's id) joins that record. A pair of two different ISRCs is two recordings and
 * is left as it was.
 */
export function pairUp(matched: Matched, pairs: Record<string, string>, entries: SongLite[]): Matched {
  const bySlug = new Map(entries.map(entry => [entry.slug, entry]));
  const known = matched.known.map(item => ({ ...item, tracks: [...item.tracks] }));
  const fresh: FoundSong[] = [];
  for (const song of matched.fresh) {
    const entry = bySlug.get(pairs[song.title] ?? '');
    if (!entry || (song.isrc && isrcOf(entry.isrc) && isrcOf(entry.isrc) !== song.isrc)) {
      fresh.push(song);
      continue;
    }
    const at = known.find(item => item.song.slug === entry.slug);
    if (at) {
      at.tracks.push(...song.tracks);
      if (song.isrc && !at.isrc) at.isrc = song.isrc;
    } else known.push({ song: entry, tracks: [...song.tracks], ...(song.isrc && { isrc: song.isrc }) });
  }
  return { known, fresh, notes: matched.notes };
}

const platformNames = (tracks: PlatformTrack[]) => [...new Set(tracks.map(track => platformById(track.platform)?.name ?? track.platform))].join(', ');

export interface LinkChange {
  slug: string;
  title: string;
  /** The links it gains. */
  add: StoreLink[];
  /** Its ISRC, when the record has none and a platform gave one. */
  isrc?: string;
}
export interface NewSong {
  title: string;
  links: StoreLink[];
  fields: Record<string, FieldValue>;
}
export interface PlatformCount {
  /** Songs the platform listed. */
  found: number;
  /** Links it adds to songs that are here. */
  links: number;
  /** New songs it is on. */
  songs: number;
}
export interface SyncPlan {
  changes: LinkChange[];
  songs: NewSong[];
  /** By platform id. */
  counts: Record<string, PlatformCount>;
  notes: string[];
}

/** The best page a platform has for a song: the song's own, its single's first. */
function linksOf(tracks: PlatformTrack[], names: Record<string, string>, have: StoreLink[] = []): StoreLink[] {
  const held = new Set(have.flatMap(link => [platformKey(link), `n:${learnKey(link.platform)}`]));
  const out: StoreLink[] = [];
  const sorted = [...tracks].sort((a, b) => Number(!!a.linkOnly) - Number(!!b.linkOnly) || Number(!!b.single) - Number(!!a.single) || rank(a) - rank(b));
  for (const track of sorted) {
    const platform = names[track.platform] ?? platformById(track.platform)?.name ?? track.platform;
    if (held.has(track.platform) || held.has(`n:${learnKey(platform)}`)) continue;
    held.add(track.platform);
    out.push({ platform, url: track.url });
  }
  return out.sort((a, b) => (order.get(platformOfLink(a)?.id ?? '') ?? 999) - (order.get(platformOfLink(b)?.id ?? '') ?? 999));
}

const idOf = (link: StoreLink) => platformOfLink(link)?.id ?? '';

/**
 * What a sync would save. `names`: the spelling the collection uses for a platform, by its id.
 * `artist`: the collection's artist, for a new song. A new song takes its title, artist, ISRC and
 * release date as the platforms give them, and nothing else: its length is measured from a master.
 */
export function planSync(matched: Matched, ask: { names?: Record<string, string>; artist?: string; listed: string[]; counted?: Record<string, number> }): SyncPlan {
  const names = ask.names ?? {};
  const counts: Record<string, PlatformCount> = Object.fromEntries(ask.listed.map(id => [id, { found: ask.counted?.[id] ?? 0, links: 0, songs: 0 }]));
  const count = (id: string, what: 'links' | 'songs') => {
    if (counts[id]) counts[id][what] += 1;
  };
  const changes: LinkChange[] = [];
  for (const { song, tracks, isrc } of matched.known) {
    const add = linksOf(tracks, names, song.links);
    const gains = isrc && !isrcOf(song.isrc) ? isrc : undefined;
    if (!add.length && !gains) continue;
    for (const link of add) count(idOf(link), 'links');
    changes.push({ slug: song.slug, title: song.title, add, ...(gains && { isrc: gains }) });
  }
  const songs: NewSong[] = [];
  for (const song of matched.fresh) {
    const links = linksOf(song.tracks, names);
    if (!links.length) continue;
    for (const link of links) count(idOf(link), 'songs');
    const own = song.tracks.filter(track => !track.linkOnly);
    const artist = ask.artist?.trim() || own.find(track => track.artist)?.artist;
    const day = own.map(track => track.releaseDate ?? '').filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort()[0];
    songs.push({ title: song.title, links, fields: { title: song.title, ...(artist && { artist }), use: 'Released', ...(song.isrc && { isrc: song.isrc }), ...(day && { releaseDate: day }), storeLinks: links } });
  }
  changes.sort((a, b) => a.title.localeCompare(b.title));
  songs.sort((a, b) => a.title.localeCompare(b.title));
  return { changes, songs, counts, notes: matched.notes };
}

const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/**
 * The one sentence to ask before a sync is saved:
 * `Add 12 store links to 9 songs and 3 new songs to the Songs collection of the Get into Zone space (cloud)?`
 */
export function syncAsk(plan: Pick<SyncPlan, 'changes' | 'songs'>, where: { collection: string; space: string }): string {
  const links = plan.changes.reduce((sum, change) => sum + change.add.length, 0);
  const codes = plan.changes.filter(change => !change.add.length && change.isrc).length;
  const parts = [links && `${many(links, 'store link')} to ${many(plan.changes.filter(change => change.add.length).length, 'song')}`, codes && `the ISRC of ${many(codes, 'song')}`, plan.songs.length && many(plan.songs.length, 'new song')].filter(Boolean);
  if (!parts.length) return `Nothing new for the ${where.collection} collection of the ${where.space} space: every song has the links the platforms list.`;
  return `Add ${parts.join(' and ')} to the ${where.collection} collection of the ${where.space} space (cloud)?`;
}

/**
 * What a change saves in a record as it stands now: the links it still lacks after the ones it
 * holds (so a link someone added meanwhile is kept), and the ISRC when it has none. Empty: the
 * record has them all.
 */
export function changeFields(current: SongLite, change: Pick<LinkChange, 'add' | 'isrc'>): Record<string, FieldValue> {
  const held = new Set(current.links.flatMap(link => [platformKey(link), `n:${learnKey(link.platform)}`]));
  const add = change.add.filter(link => !held.has(platformKey(link)) && !held.has(`n:${learnKey(link.platform)}`));
  const isrc = change.isrc && !isrcOf(current.isrc) ? change.isrc : '';
  return { ...(add.length && { storeLinks: [...current.links, ...add] }), ...(isrc && { isrc }) };
}

/** The song titles a link-only source (HyperFollow, Claude) is asked for: the records' and the new songs', each once. */
export function wantedTitles(entries: SongLite[], songs: FoundSong[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const title of [...entries.map(entry => entry.title), ...songs.map(song => song.title)]) {
    const key = titleKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(title.trim());
  }
  return out;
}

/** A plan as a caller sent it back, made safe to save: only links to a song's page on a platform we know (or the listed site), only the fields a sync writes. */
export function cleanPlan(raw: unknown, allowed: (link: StoreLink) => boolean): Pick<SyncPlan, 'changes' | 'songs'> {
  const body = (raw ?? {}) as { changes?: unknown; songs?: unknown };
  const link = (row: unknown): StoreLink | null => {
    const item = (row ?? {}) as Partial<StoreLink>;
    const out = { platform: String(item.platform ?? '').trim().slice(0, 60), url: String(item.url ?? '').trim().slice(0, 2000) };
    return out.platform && allowed(out) ? out : null;
  };
  const links = (list: unknown) => (Array.isArray(list) ? list.map(link).filter((item): item is StoreLink => !!item) : []);
  const changes: LinkChange[] = [];
  for (const row of Array.isArray(body.changes) ? (body.changes as Partial<LinkChange>[]).slice(0, 2000) : []) {
    const slug = String(row?.slug ?? '').toLowerCase();
    const add = links(row?.add);
    const isrc = isrcOf(row?.isrc);
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) || (!add.length && !isrc)) continue;
    changes.push({ slug, title: String(row?.title ?? slug).slice(0, 300), add, ...(isrc && { isrc }) });
  }
  const songs: NewSong[] = [];
  for (const row of Array.isArray(body.songs) ? (body.songs as Partial<NewSong>[]).slice(0, 2000) : []) {
    const title = String(row?.title ?? '').trim().slice(0, 300);
    const kept = links(row?.links);
    if (!title || !kept.length) continue;
    const from = (row?.fields ?? {}) as Record<string, unknown>;
    const isrc = isrcOf(from.isrc);
    const artist = typeof from.artist === 'string' ? from.artist.trim().slice(0, 200) : '';
    const day = typeof from.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from.releaseDate) ? from.releaseDate : '';
    songs.push({ title, links: kept, fields: { title, ...(artist && { artist }), use: 'Released', ...(isrc && { isrc }), ...(day && { releaseDate: day }), storeLinks: kept } });
  }
  return { changes, songs };
}

/**
 * Tracks as a caller sent them back for the plan, made safe: a platform the collection lists, a
 * link that is a song's or a release's page on it, short texts. Anything else is dropped.
 */
export function cleanTracks(raw: unknown, allowed: (track: Pick<PlatformTrack, 'platform' | 'url'>) => boolean): PlatformTrack[] {
  const out: PlatformTrack[] = [];
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  for (const row of Array.isArray(raw) ? (raw as Partial<PlatformTrack>[]).slice(0, 20_000) : []) {
    const track = { platform: text(row?.platform, 80), url: text(row?.url, 2000) };
    const title = text(row?.title, 300);
    if (!track.platform || !title || !allowed(track)) continue;
    const isrc = isrcOf(row?.isrc);
    const album = text(row?.album, 300);
    const albumUrl = text(row?.albumUrl, 2000);
    const artist = text(row?.artist, 200);
    const day = text(row?.releaseDate, 10);
    const seconds = Number(row?.seconds);
    out.push({
      ...track,
      title,
      ...(isrc && { isrc }),
      ...(album && { album }),
      ...(albumUrl && allowed({ platform: track.platform, url: albumUrl }) && { albumUrl }),
      ...(typeof row?.single === 'boolean' && { single: row.single }),
      ...(/^\d{4}-\d{2}-\d{2}$/.test(day) && { releaseDate: day }),
      ...(Number.isFinite(seconds) && seconds > 0 && seconds < 86_400 && { seconds: Math.round(seconds) }),
      ...(artist && { artist }),
      ...(row?.linkOnly === true && { linkOnly: true }),
      ...(row?.video === true && { video: true }),
    });
  }
  return out;
}
