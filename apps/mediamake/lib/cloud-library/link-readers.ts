/**
 * The platforms the sync reads by itself (docs/library.md › Syncing store links): each has a public
 * door that needs no key and no sign-in, a catalogue API or a page that carries its own data. One
 * reader a platform: the artist's id in, the artist's songs out, each with its page.
 *
 * A reader takes what the platform says and nothing else: a link is one the platform gave, or its
 * documented form around an id the platform gave. `fetch` is passed in, so the tests answer for
 * the platforms.
 */
import { isrcOf, titleKey, type PlatformTrack } from './link-sync';

export interface ReadIo {
  fetch: typeof fetch;
  /**
   * A page over HTTP/2, for a site that turns HTTP/1.1 clients away (DistroKid's HyperFollow). A
   * redirect is answered as it is, not followed. Left out: `fetch` is used.
   */
  page?: (url: string) => Promise<{ status: number; text: string }>;
}
export interface ArtistRef {
  /** The artist's id on the platform, from the artist page's address. */
  id: string;
  /** The artist page, as the config has it. */
  url: string;
}
export type Reader = (artist: ArtistRef, io: ReadIo) => Promise<PlatformTrack[]>;

/** A platform that could not be read, in words a person can act on. */
export class ReadError extends Error {}

/** Who is asking, said plainly: no platform is told a browser is. */
export const AGENT = 'MediaMake/1.0 (+https://mediamake.microfox.app)';
const TIMEOUT = 20_000;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function ask(io: ReadIo, url: string, init: RequestInit = {}): Promise<Response> {
  const host = new URL(url).hostname.replace(/^www\./, '');
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await io.fetch(url, { ...init, headers: { 'user-agent': AGENT, accept: '*/*', 'accept-language': 'en', ...(init.headers as Record<string, string> | undefined) }, signal: AbortSignal.timeout(TIMEOUT) });
    } catch (error) {
      if (attempt < 1) continue;
      throw new ReadError(`${host} did not answer (${error instanceof Error && error.name === 'TimeoutError' ? 'it took too long' : 'the connection failed'})`);
    }
    if (res.ok || (init.redirect === 'manual' && res.status >= 300 && res.status < 400)) return res;
    // a busy moment: once more, a little later
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await wait(900 * (attempt + 1));
      continue;
    }
    throw new ReadError(`${host} answered ${res.status}`);
  }
}
const text = async (io: ReadIo, url: string) => (await ask(io, url)).text();
async function json<T>(io: ReadIo, url: string, init?: RequestInit): Promise<T> {
  const res = await ask(io, url, init);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ReadError(`${new URL(url).hostname.replace(/^www\./, '')} did not answer with its catalogue`);
  }
}

/** `fn` over `items`, a few at a time, in order. */
async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await fn(items[index]);
      }
    }),
  );
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (value: unknown): string | undefined => (typeof value === 'string' && DAY.test(value.slice(0, 10)) && !value.startsWith('0000') ? value.slice(0, 10) : undefined);
/** A day from a time in milliseconds, in the platform's own time zone (hours ahead of UTC). */
const dayAt = (ms: unknown, hoursAhead = 0): string | undefined => (typeof ms === 'number' && ms > 0 ? new Date(ms + hoursAhead * 3_600_000).toISOString().slice(0, 10) : undefined);
const entities = (value: string) =>
  value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const clock = (value: unknown): number | undefined => {
  const parts = typeof value === 'string' && /^\d+(?::\d{1,2}){1,2}$/.test(value.trim()) ? value.trim().split(':').map(Number) : null;
  return parts ? parts.reduce((sum, part) => sum * 60 + part, 0) : undefined;
};
/** A track without the keys it has no value for. */
const track = (item: PlatformTrack): PlatformTrack => Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined && value !== '')) as unknown as PlatformTrack;

/* ---------- Deezer: api.deezer.com ---------- */

interface DeezerPage<T> {
  data?: T[];
  next?: string;
  error?: { code?: number; message?: string };
}
async function deezerPage<T>(io: ReadIo, url: string): Promise<DeezerPage<T>> {
  for (let attempt = 0; ; attempt++) {
    const page = await json<DeezerPage<T>>(io, url);
    // code 4: more than 50 requests in 5 seconds
    if (page.error?.code === 4 && attempt < 4) {
      await wait(1500);
      continue;
    }
    if (page.error) throw new ReadError(`Deezer answered: ${page.error.message ?? 'an error'}`);
    return page;
  }
}
const deezer: Reader = async ({ id }, io) => {
  type Album = { id: number; title: string; link: string; release_date?: string };
  type Track = { id: number; title: string; link: string; isrc?: string; duration?: number; artist?: { id?: number; name?: string } };
  const albums: Album[] = [];
  for (let url: string | undefined = `https://api.deezer.com/artist/${id}/albums?limit=100`; url && albums.length < 3000; ) {
    const page: DeezerPage<Album> = await deezerPage<Album>(io, url);
    albums.push(...(page.data ?? []));
    url = page.next;
  }
  const lists = await pool(albums, 5, async album => {
    const all: Track[] = [];
    for (let url: string | undefined = `https://api.deezer.com/album/${album.id}/tracks?limit=200`; url && all.length < 1000; ) {
      const page: DeezerPage<Track> = await deezerPage<Track>(io, url);
      all.push(...(page.data ?? []));
      url = page.next;
    }
    // a release with guests lists their songs too: the artist's own, unless none is credited that way
    const own = all.filter(item => String(item.artist?.id ?? '') === id);
    return (own.length ? own : all).map(item =>
      track({ platform: 'deezer', title: item.title, url: item.link, isrc: isrcOf(item.isrc), album: album.title, albumUrl: album.link, single: all.length === 1, releaseDate: dayOf(album.release_date), seconds: item.duration, artist: item.artist?.name }),
    );
  });
  return lists.flat();
};

/* ---------- Apple Music and iTunes: itunes.apple.com/lookup ---------- */

interface AppleRow {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  artistName?: string;
  collectionId?: number;
  collectionName?: string;
  collectionViewUrl?: string;
  trackId?: number;
  trackName?: string;
  trackViewUrl?: string;
  trackCount?: number;
  trackTimeMillis?: number;
  releaseDate?: string;
}
/** Apple's link without its tracking, and asked to open in the iTunes Store for iTunes. */
function appleLink(raw: string | undefined, itunes: boolean, song = true): string {
  if (!raw) return '';
  const url = new URL(raw);
  const keep = song ? url.searchParams.get('i') : null;
  url.search = '';
  if (keep) url.searchParams.set('i', keep);
  if (itunes) url.searchParams.set('app', 'itunes');
  return url.toString();
}
const apple =
  (itunes: boolean): Reader =>
  async ({ id, url }, io) => {
    const country = /^\/([a-z]{2})\//.exec(new URL(url).pathname)?.[1] ?? 'us';
    const lookup = async (query: string) => (await json<{ results?: AppleRow[] }>(io, `https://itunes.apple.com/lookup?${query}&country=${country}`)).results ?? [];
    const songsOf = (rows: AppleRow[]) => rows.filter(row => row.wrapperType === 'track' && row.kind === 'song' && row.trackId && row.trackName);
    let songs = songsOf(await lookup(`id=${id}&entity=song&limit=200`));
    // the lookup gives at most 200 songs: past that, release by release
    if (songs.length >= 200) {
      const albums = (await lookup(`id=${id}&entity=album&limit=200`)).filter(row => row.wrapperType === 'collection' && row.collectionId);
      const more = await pool(albums, 4, async album => songsOf(await lookup(`id=${album.collectionId}&entity=song&limit=200`)));
      songs = [...new Map([...songs, ...more.flat()].map(row => [row.trackId, row])).values()];
    }
    const own = songs.filter(row => String(row.artistId ?? '') === id);
    return (own.length ? own : songs).map(row =>
      track({
        platform: itunes ? 'itunes' : 'apple-music',
        title: row.trackName!,
        url: appleLink(row.trackViewUrl, itunes),
        album: row.collectionName?.replace(/\s[-–]\s(?:Single|EP)$/i, ''),
        albumUrl: appleLink(row.collectionViewUrl, itunes, false),
        single: row.trackCount === 1,
        releaseDate: dayOf(row.releaseDate),
        seconds: row.trackTimeMillis ? Math.round(row.trackTimeMillis / 1000) : undefined,
        artist: row.artistName,
      }),
    );
  };

/* ---------- Spotify: the public artist and release pages ---------- */

/** The data a Spotify page carries for its own first paint. */
function spotifyState(html: string): { entities?: { items?: Record<string, Record<string, unknown>> } } | null {
  const found = /<script id="initialState" type="text\/plain">([^<]+)<\/script>/.exec(html);
  if (!found) return null;
  try {
    return JSON.parse(Buffer.from(found[1], 'base64').toString('utf8'));
  } catch {
    return null;
  }
}
type SpotifyRelease = { uri?: string; name?: string; releases?: { items?: SpotifyRelease[] } };
type SpotifyTrack = { id?: string; uri?: string; name?: string; duration?: { totalMilliseconds?: number }; artists?: { items?: { uri?: string; profile?: { name?: string } }[] } };
type SpotifyAlbum = { name?: string; date?: { year?: number; month?: number; day?: number; isoString?: string }; tracksV2?: { totalCount?: number; items?: { track?: SpotifyTrack }[] } };
const two = (value: number) => String(value).padStart(2, '0');
/**
 * Spotify's artist page carries the latest release, the newest singles and albums and the most
 * played ones, not the whole catalogue: enough for what is new. Older songs get their link from
 * the release's HyperFollow page (below).
 */
const spotify: Reader = async ({ id }, io) => {
  const page = spotifyState(await text(io, `https://open.spotify.com/artist/${id}`));
  const artist = page?.entities?.items?.[`spotify:artist:${id}`] as { discography?: Record<string, { items?: (SpotifyRelease & { track?: { albumOfTrack?: SpotifyRelease } })[] } & SpotifyRelease> } | undefined;
  if (!artist?.discography) throw new ReadError('Spotify’s artist page did not carry its releases');
  const releases = new Set<string>();
  const take = (release: SpotifyRelease | undefined) => {
    const albumId = /^spotify:album:([A-Za-z0-9]{22})$/.exec(release?.uri ?? '')?.[1];
    if (albumId) releases.add(albumId);
  };
  const shelves = artist.discography;
  take(shelves.latest);
  for (const shelf of ['singles', 'albums', 'compilations', 'popularReleasesAlbums']) for (const item of shelves[shelf]?.items ?? []) for (const release of item.releases?.items ?? [item]) take(release);
  for (const item of shelves.topTracks?.items ?? []) take(item.track?.albumOfTrack);
  // one release's page failing leaves the others
  const lists = await pool([...releases], 4, albumId => spotifyAlbum(albumId, io, id).catch(() => []));
  return lists.flat();
};

/** The songs of one Spotify release, from its public page: the artist's own when `artistId` is given and the release has some. */
async function spotifyAlbum(albumId: string, io: ReadIo, artistId?: string): Promise<PlatformTrack[]> {
  const state = spotifyState(await text(io, `https://open.spotify.com/album/${albumId}`));
  const album = state?.entities?.items?.[`spotify:album:${albumId}`] as SpotifyAlbum | undefined;
  const items = (album?.tracksV2?.items ?? []).map(item => item.track).filter((item): item is SpotifyTrack => !!item?.name);
  const own = artistId ? items.filter(item => (item.artists?.items ?? []).some(by => by.uri === `spotify:artist:${artistId}`)) : [];
  const date = album?.date;
  return (own.length ? own : items).flatMap(item => {
    const trackId = item.id ?? /^spotify:track:([A-Za-z0-9]{22})$/.exec(item.uri ?? '')?.[1];
    if (!trackId) return [];
    return track({
      platform: 'spotify',
      title: item.name!,
      url: `https://open.spotify.com/track/${trackId}`,
      album: album?.name,
      albumUrl: `https://open.spotify.com/album/${albumId}`,
      single: (album?.tracksV2?.totalCount ?? items.length) === 1,
      releaseDate: dayOf(date?.isoString) ?? (date?.year && date.month && date.day ? `${date.year}-${two(date.month)}-${two(date.day)}` : undefined),
      seconds: item.duration?.totalMilliseconds ? Math.round(item.duration.totalMilliseconds / 1000) : undefined,
      artist: item.artists?.items?.[0]?.profile?.name,
    });
  });
}

/**
 * The songs of a release from its page on a platform, for a release found another way (a
 * HyperFollow page gives a release's page, and the release may hold several songs). Only Spotify's
 * release pages carry their songs; any other link gives none.
 */
export async function releaseTracks(url: string, io: ReadIo): Promise<PlatformTrack[]> {
  const albumId = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?album\/([A-Za-z0-9]{22})/.exec(url)?.[1];
  return albumId ? spotifyAlbum(albumId, io) : [];
}

/* ---------- iHeartRadio: us.api.iheart.com ---------- */

const iheart: Reader = async ({ id }, io) => {
  type Album = { albumId: number; title: string; artistName?: string; releaseDate?: number; totalSongs?: number; tracks?: { id: number; title: string }[] };
  const out: PlatformTrack[] = [];
  let key = '';
  for (let pages = 0; pages < 60; pages++) {
    const page = await json<{ data?: Album[]; links?: { next?: string } }>(io, `https://us.api.iheart.com/api/v3/catalog/artist/${id}/albums?limit=50${key ? `&pageKey=${encodeURIComponent(key)}` : ''}`);
    for (const album of page.data ?? [])
      for (const item of album.tracks ?? [])
        out.push(
          track({
            platform: 'iheartradio',
            title: item.title,
            url: `https://www.iheart.com/artist/id-${id}/songs/id-${item.id}`,
            album: album.title,
            albumUrl: `https://www.iheart.com/artist/id-${id}/albums/id-${album.albumId}`,
            single: (album.totalSongs ?? album.tracks?.length) === 1,
            releaseDate: dayAt(album.releaseDate),
            artist: album.artistName,
          }),
        );
    key = page.links?.next ?? '';
    if (!key) break;
  }
  return out;
};

/* ---------- NetEase Cloud Music: music.163.com/api ---------- */

const netease: Reader = async ({ id }, io) => {
  type Album = { id: number; name: string; size?: number; publishTime?: number };
  type Song = { id: number; name: string; dt?: number; ar?: { id?: number; name?: string }[] };
  const albums: Album[] = [];
  for (let offset = 0; offset < 3000; offset += 200) {
    const page = await json<{ code?: number; hotAlbums?: Album[]; more?: boolean }>(io, `https://music.163.com/api/artist/albums/${id}?limit=200&offset=${offset}`);
    if (page.code !== 200) throw new ReadError(`NetEase answered ${page.code ?? 'without its catalogue'}`);
    albums.push(...(page.hotAlbums ?? []));
    if (!page.more) break;
  }
  const lists = await pool(albums, 4, async album => {
    const page = await json<{ songs?: Song[] }>(io, `https://music.163.com/api/v1/album/${album.id}`);
    const songs = page.songs ?? [];
    const own = songs.filter(song => (song.ar ?? []).some(by => String(by.id ?? '') === id));
    return (own.length ? own : songs).map(song =>
      track({
        platform: 'netease',
        title: song.name,
        url: `https://music.163.com/#/song?id=${song.id}`,
        album: album.name,
        albumUrl: `https://music.163.com/#/album?id=${album.id}`,
        single: songs.length === 1,
        // its days are China's
        releaseDate: dayAt(album.publishTime, 8),
        seconds: song.dt ? Math.round(song.dt / 1000) : undefined,
        artist: song.ar?.[0]?.name,
      }),
    );
  });
  return lists.flat();
};

/* ---------- FLO: music-flo.com/api ---------- */

const flo: Reader = async ({ id }, io) => {
  type Row = { id: number; name: string; playTime?: string; album?: { id?: number; title?: string; releaseYmd?: string }; representationArtist?: { name?: string } };
  const out: PlatformTrack[] = [];
  for (let page = 1; page <= 60; page++) {
    const answer = await json<{ data?: { list?: Row[]; lastPageYn?: string } }>(io, `https://www.music-flo.com/api/meta/v1/artist/${id}/track?page=${page}&size=100&sortType=RECENT`);
    for (const row of answer.data?.list ?? []) {
      const ymd = row.album?.releaseYmd ?? '';
      out.push(
        track({
          platform: 'flo',
          title: row.name,
          url: `https://www.music-flo.com/detail/track/${row.id}/details`,
          album: row.album?.title,
          albumUrl: row.album?.id ? `https://www.music-flo.com/detail/album/${row.album.id}/albumtrack` : undefined,
          releaseDate: /^\d{8}$/.test(ymd) ? `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}` : undefined,
          seconds: clock(row.playTime),
          artist: row.representationArtist?.name,
        }),
      );
    }
    if (answer.data?.lastPageYn !== 'N' || !(answer.data.list ?? []).length) break;
  }
  return out;
};

/* ---------- JioSaavn: jiosaavn.com/api.php ---------- */

const jiosaavn: Reader = async ({ id }, io) => {
  type Song = { title?: string; perma_url?: string; more_info?: { album?: string; album_url?: string; duration?: string; release_date?: string | null; artistMap?: { primary_artists?: { name?: string }[] } } };
  const out: PlatformTrack[] = [];
  for (let page = 0; page < 40; page++) {
    const answer = await json<{ topSongs?: Song[] }>(io, `https://www.jiosaavn.com/api.php?__call=webapi.get&token=${encodeURIComponent(id)}&type=artist&p=${page}&n_song=50&n_album=1&sub_type=&category=&sort_order=&includeMetaTags=0&ctx=web6dot0&api_version=4&_format=json&_marker=0`);
    const songs = answer.topSongs ?? [];
    for (const song of songs) {
      if (!song.title || !song.perma_url) continue;
      out.push(
        track({
          platform: 'jiosaavn',
          title: entities(song.title),
          url: song.perma_url,
          album: song.more_info?.album ? entities(song.more_info.album) : undefined,
          albumUrl: song.more_info?.album_url,
          releaseDate: dayOf(song.more_info?.release_date),
          seconds: Number(song.more_info?.duration) || undefined,
          artist: song.more_info?.artistMap?.primary_artists?.[0]?.name,
        }),
      );
    }
    if (songs.length < 50) break;
  }
  return [...new Map(out.map(item => [item.url, item])).values()];
};

/* ---------- YouTube Music: the public web client's own API ---------- */

type Json = Record<string, unknown>;
function each(node: unknown, key: string, out: Json[] = []): Json[] {
  if (!node || typeof node !== 'object') return out;
  for (const [name, value] of Object.entries(node as Json)) {
    if (name === key && value && typeof value === 'object') out.push(value as Json);
    each(value, key, out);
  }
  return out;
}
type Run = { text?: string; navigationEndpoint?: { watchEndpoint?: { videoId?: string; watchEndpointMusicSupportedConfigs?: { watchEndpointMusicConfig?: { musicVideoType?: string } } } } };
/**
 * An artist's page lists a few songs and videos, with a link to each whole list. A song is an
 * audio track (`ATV`); anything else is a video, whose title is the uploader's: it links a song
 * that is known and never starts a record.
 */
const youtubeMusic: Reader = async ({ id }, io) => {
  const browse = (body: Json) =>
    json<Json>(io, 'https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241202.01.00', hl: 'en', gl: 'US' } }, ...body }),
    });
  const home = await browse({ browseId: id });
  const artist = (each(home, 'musicImmersiveHeaderRenderer')[0] ?? each(home, 'musicVisualHeaderRenderer')[0]) as { title?: { runs?: Run[] } } | undefined;
  const name = artist?.title?.runs?.[0]?.text;
  // the whole lists the page links to (its songs, its videos): playlists
  const lists = new Map<string, Json>();
  for (const endpoint of each(home, 'browseEndpoint') as { browseId?: string; params?: string; browseEndpointContextSupportedConfigs?: { browseEndpointContextMusicConfig?: { pageType?: string } } }[]) {
    if (endpoint.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_PLAYLIST' && endpoint.browseId?.startsWith('VLOLAK5uy_')) lists.set(endpoint.browseId, { browseId: endpoint.browseId, ...(endpoint.params && { params: endpoint.params }) });
  }
  const pages = [home, ...(await pool([...lists.values()].slice(0, 6), 3, body => browse(body)))];
  const out = new Map<string, PlatformTrack>();
  for (const page of pages) {
    for (const row of each(page, 'musicResponsiveListItemRenderer') as { flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Run[] } } }[]; fixedColumns?: unknown }[]) {
      const run = row.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0];
      const watch = run?.navigationEndpoint?.watchEndpoint;
      if (!run?.text || !watch?.videoId || out.has(watch.videoId)) continue;
      const video = watch.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV';
      const length = (each(row.fixedColumns, 'text')[0] as { runs?: Run[] } | undefined)?.runs?.[0]?.text;
      out.set(watch.videoId, track({ platform: 'youtube-music', title: run.text, url: `https://music.youtube.com/watch?v=${watch.videoId}`, seconds: clock(length), artist: name, ...(video && { video: true, linkOnly: true }) }));
    }
  }
  return [...out.values()];
};

export const READERS: Record<string, Reader> = {
  spotify,
  'apple-music': apple(false),
  itunes: apple(true),
  'youtube-music': youtubeMusic,
  deezer,
  iheartradio: iheart,
  netease,
  flo,
  jiosaavn,
};

/* ---------- DistroKid's HyperFollow pages ---------- */

export interface HyperFollow {
  /** The release's title, as its page has it. */
  title: string;
  links: { store: string; url: string }[];
}
/** How DistroKid writes a name in a HyperFollow address: an artist run together, a release with hyphens. */
export const hyperfollowUrl = (artist: string, release: string): string => {
  const plain = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const who = plain(artist).replace(/[^a-z0-9]+/g, '');
  const what = plain(release).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return who && what ? `https://distrokid.com/hyperfollow/${who}/${what}` : '';
};
/** The stores a HyperFollow page links to, from its HTML. */
export function parseHyperfollow(html: string): HyperFollow | null {
  const heading = /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1];
  if (!heading) return null;
  const links: HyperFollow['links'] = [];
  for (const found of html.matchAll(/store_label:'([^']*)'\}\);"[^>]*\shref="([^"]+)"/g)) {
    const url = entities(found[2]).trim();
    if (/^https:\/\//.test(url)) links.push({ store: entities(found[1]).trim(), url });
  }
  return { title: entities(heading), links };
}
/**
 * The public page DistroKid makes for every release (distrokid.com/hyperfollow/<artist>/<release>),
 * with the release's page on the stores DistroKid shows there. It is found from the artist's and
 * the release's names, and taken only when the page says it is that release by that artist: the
 * links are the page's, never built.
 */
export async function readHyperfollow(artist: string, release: string, io: ReadIo): Promise<HyperFollow | null> {
  const url = hyperfollowUrl(artist, release);
  if (!url) return null;
  let html = '';
  if (io.page) {
    const answer = await io.page(url).catch(() => null);
    if (!answer) throw new ReadError('distrokid.com did not answer');
    if (answer.status >= 400 && answer.status !== 404) throw new ReadError(`distrokid.com answered ${answer.status}`);
    html = answer.status === 200 ? answer.text : '';
  } else {
    const res = await ask(io, url, { redirect: 'manual' });
    html = res.status === 200 ? await res.text() : '';
  }
  const page = html ? parseHyperfollow(html) : null;
  if (!page) return null;
  const by = page.title.toLowerCase().lastIndexOf(' by ');
  if (by < 0 || titleKey(page.title.slice(0, by)) !== titleKey(release) || titleKey(page.title.slice(by + 4)) !== titleKey(artist)) return null;
  return { title: page.title.slice(0, by).trim(), links: page.links };
}
