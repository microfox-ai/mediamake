/**
 * The streaming platforms a songs collection links to (docs/library.md › Syncing store links): every
 * store DistroKid delivers to, with the name its links are saved under, how to tell its links, where
 * the artist's id sits in an artist page's address, and how the sync reads it:
 *
 * - `direct`  it has a public door (a catalogue API or a page that carries its own data), read by
 *             code with no key (./link-readers);
 * - `claude`  its pages need a browser or turn a server away, so Claude reads it with web search
 *             and web fetch, on the deployment's ANTHROPIC_API_KEY (./link-claude);
 * - `none`    it has no public page for a song (a social app's sound library, a jukebox, a
 *             fingerprinting service), so there is no link to keep.
 *
 * Pure: no network.
 */
import { learnKey, type StoreLink } from './index';

export type PlatformReads = 'direct' | 'claude' | 'none';

export interface Platform {
  id: string;
  /** The spelling a store link is saved under, unless the collection already uses another. */
  name: string;
  /** Other names it goes by, in a config or on a DistroKid page. */
  also?: string[];
  /** Its links, by host. */
  hosts: RegExp;
  reads: PlatformReads;
  /** The artist's id in an artist page's path and query (`/artist/123?x=1`). */
  artist?: RegExp;
  /** A song's or a release's page on it: a link the sync saves must be one. */
  link?: RegExp;
  /** One line for a person: where its songs are read from, or why they are not. */
  how: string;
}

const NEEDS_BROWSER = 'Its pages need a browser, so Claude reads it with web search';

/** DistroKid's stores, the ones people list first at the top. */
export const PLATFORMS: Platform[] = [
  { id: 'spotify', name: 'Spotify', hosts: /^open\.spotify\.com$/, reads: 'direct', artist: /^\/(?:intl-[a-z-]+\/)?artist\/([A-Za-z0-9]{22})/, link: /^\/(?:intl-[a-z-]+\/)?(?:track|album)\/[A-Za-z0-9]{22}/, how: 'Its public artist page (the newest releases) and each release’s DistroKid HyperFollow page' },
  { id: 'apple-music', name: 'Apple Music', hosts: /^(?:music|geo\.music)\.apple\.com$/, reads: 'direct', artist: /^\/(?:[a-z]{2}\/)?artist\/(?:[^/]+\/)?(?:id)?(\d+)/, link: /^\/(?:[a-z]{2}\/)?(?:album|song)\/(?:[^/]+\/)?(?:id)?\d+/, how: 'Apple’s public catalogue lookup' },
  { id: 'itunes', name: 'iTunes', also: ['iTunes Store'], hosts: /^itunes\.apple\.com$/, reads: 'direct', artist: /^\/(?:[a-z]{2}\/)?artist\/(?:[^/]+\/)?(?:id)?(\d+)/, link: /^\/(?:[a-z]{2}\/)?(?:album|song)\/(?:[^/]+\/)?(?:id)?\d+/, how: 'Apple’s public catalogue lookup' },
  { id: 'youtube-music', name: 'YouTube Music', also: ['YouTube', 'YT Music'], hosts: /^music\.youtube\.com$/, reads: 'direct', artist: /^\/(?:channel|browse)\/(UC[\w-]{20,24})/, link: /^\/(?:watch\?(?:.*&)?v=[\w-]{11}|playlist\?(?:.*&)?list=[\w-]+|browse\/MPREb_[\w-]+)/, how: 'YouTube Music’s public artist page (its songs and its videos)' },
  { id: 'amazon-music', name: 'Amazon Music', also: ['Amazon', 'Amazon MP3'], hosts: /^(?:music\.amazon\.[a-z.]+|(?:www\.)?amazon\.[a-z.]+)$/, reads: 'claude', artist: /^\/(?:[a-z]{2}-[a-z]{2}\/)?(?:music\/player\/)?artists\/([A-Z0-9]{10})/, link: /^\/(?:[a-z]{2}-[a-z]{2}\/)?(?:music\/player\/)?(?:albums|tracks)\/[A-Z0-9]{10}|^\/(?:[^/]+\/)?dp\/[A-Z0-9]{10}/, how: NEEDS_BROWSER },
  { id: 'deezer', name: 'Deezer', hosts: /^(?:www\.)?deezer\.com$/, reads: 'direct', artist: /^\/(?:[a-z]{2}\/)?artist\/(\d+)/, link: /^\/(?:[a-z]{2}\/)?(?:track|album)\/\d+/, how: 'Deezer’s public catalogue API (it also gives each song’s ISRC)' },
  { id: 'tidal', name: 'Tidal', also: ['TIDAL'], hosts: /^(?:www\.|listen\.)?tidal\.com$/, reads: 'claude', artist: /^\/(?:browse\/)?artist\/(?:[^/]+\/)?(\d+)/, link: /^\/(?:browse\/)?(?:track|album)\/(?:[^/]+\/)?\d+/, how: NEEDS_BROWSER },
  { id: 'pandora', name: 'Pandora', hosts: /^(?:www\.)?pandora\.com$/, reads: 'claude', artist: /^\/artist\/([^/?#]+(?:\/[A-Z0-9]+)?)/, link: /^\/artist\/[^/]+\/[^/]+\/(?:[^/]+\/)?(?:AL|TR)[A-Za-z0-9]+/, how: NEEDS_BROWSER },
  { id: 'iheartradio', name: 'iHeartRadio', also: ['iHeart', 'iHeart Radio'], hosts: /^(?:www\.)?iheart\.com$/, reads: 'direct', artist: /^\/artist\/(?:[^/]*-)?(\d+)/, link: /^\/artist\/[^/]+\/(?:songs|albums)\/[^/]+/, how: 'iHeartRadio’s public catalogue API' },
  { id: 'napster', name: 'Napster', hosts: /^(?:www\.|web\.|app\.|play\.|[a-z]{2}\.)?napster\.com$/, reads: 'claude', artist: /^\/artist\/([^/?#]+)/, link: /^\/(?:artist\/[^/]+\/album\/[^/]+|album\/[^/]+|track\/[^/]+)/, how: NEEDS_BROWSER },
  { id: 'audiomack', name: 'Audiomack', hosts: /^(?:www\.)?audiomack\.com$/, reads: 'claude', artist: /^\/([\w.-]+)\/?$/, link: /^\/[\w.-]+\/(?:song|album)\/[^/]+/, how: NEEDS_BROWSER },
  { id: 'boomplay', name: 'Boomplay', hosts: /^(?:www\.)?boomplay\.com$/, reads: 'none', artist: /^\/artists\/(\d+)/, link: /^\/(?:songs|albums)\/\d+/, how: 'It turns servers away and keeps Claude’s web search out: its links are added by hand' },
  { id: 'anghami', name: 'Anghami', hosts: /^(?:play\.|www\.|mobile\.|open\.)?anghami\.com$/, reads: 'claude', artist: /^\/artist\/(\d+)/, link: /^\/(?:song|album)\/\d+/, how: 'It turns servers away, so Claude reads it with web search' },
  { id: 'jiosaavn', name: 'JioSaavn', also: ['Saavn'], hosts: /^(?:www\.)?(?:jiosaavn|saavn)\.com$/, reads: 'direct', artist: /^\/artist\/[^/]+\/([\w-]+)/, link: /^\/(?:song|album)\/[^/]+\/[\w-]+/, how: 'JioSaavn’s public catalogue API' },
  { id: 'kkbox', name: 'KKBOX', hosts: /^(?:www\.)?kkbox\.com$/, reads: 'claude', artist: /^\/[a-z]{2}\/[a-z]{2}\/artist\/([\w-]+)/, link: /^\/[a-z]{2}\/[a-z]{2}\/(?:song|album)\/[\w-]+/, how: 'It turns servers away, so Claude reads it with web search' },
  { id: 'netease', name: 'NetEase Cloud Music', also: ['NetEase', 'Netease Music', '163 Music'], hosts: /^(?:music|y\.music)\.163\.com$/, reads: 'direct', artist: /artist\?(?:.*&)?id=(\d+)/, link: /(?:song|album)\?(?:.*&)?id=\d+/, how: 'NetEase’s public catalogue API' },
  { id: 'tencent', name: 'QQ Music', also: ['Tencent', 'Tencent Music', 'QQMusic'], hosts: /^(?:y|i\.y|c\.y)\.qq\.com$/, reads: 'claude', artist: /\/singer\/(\w+)/, link: /\/(?:songDetail|albumDetail)\/\w+|\/n\/(?:qqmusic|yqq)\/(?:song|album)\/\w+\.html|\/playsong\.html\?(?:.*&)?song(?:m)?id=\w+/, how: NEEDS_BROWSER },
  { id: 'qobuz', name: 'Qobuz', hosts: /^(?:www\.|open\.|play\.)?qobuz\.com$/, reads: 'claude', artist: /\/(?:interpreter|artist)\/([^/?#]+)/, link: /^\/(?:[a-z]{2}-[a-z]{2}\/album\/[^/]+\/\w+|(?:track|album)\/\w+)/, how: 'It turns servers away, so Claude reads it with web search' },
  { id: 'joox', name: 'JOOX', hosts: /^(?:www\.)?joox\.com$/, reads: 'claude', artist: /^\/[a-z]{2,4}(?:[-/][a-z]{2})?\/artist\/([\w+=-]+)/, link: /^\/[a-z]{2,4}(?:[-/][a-z]{2})?\/(?:single|album)\/[\w+=-]+/, how: NEEDS_BROWSER },
  { id: 'claro-musica', name: 'Claro Música', also: ['Claro Musica', 'ClaroMusica'], hosts: /^(?:www\.)?claromusica\.com$/, reads: 'claude', artist: /^\/artist\/(\d+)/, link: /^\/(?:album|track)\/\d+/, how: NEEDS_BROWSER },
  { id: 'flo', name: 'FLO', hosts: /^(?:www\.)?music-flo\.com$/, reads: 'direct', artist: /^\/detail\/artist\/(\d+)/, link: /^\/detail\/(?:track|album)\/\d+/, how: 'FLO’s public catalogue API' },
  { id: 'tiktok', name: 'TikTok', also: ['TikTok Music', 'CapCut'], hosts: /^(?:www\.)?tiktok\.com$/, reads: 'none', artist: /^\/@([\w.-]+)/, link: /^\/music\/[^/]+-\d+/, how: 'Web search shows its videos, not its sound pages: its links are added by hand' },
  { id: 'beatport', name: 'Beatport', hosts: /^(?:www\.)?beatport\.com$/, reads: 'claude', artist: /^\/artist\/[^/]+\/(\d+)/, link: /^\/(?:track|release)\/[^/]+\/\d+/, how: 'It turns servers away, so Claude reads it with web search' },
  { id: 'instagram', name: 'Instagram', also: ['Facebook', 'Instagram & Facebook', 'Meta'], hosts: /^(?:www\.)?(?:instagram|facebook)\.com$/, reads: 'none', how: 'A sound library inside the app: it has no public page for a song' },
  { id: 'snapchat', name: 'Snapchat', hosts: /^(?:www\.)?snapchat\.com$/, reads: 'none', how: 'A sound library inside the app: it has no public page for a song' },
  { id: 'roblox', name: 'Roblox', hosts: /^(?:www\.)?roblox\.com$/, reads: 'none', how: 'Music for games: it has no public page for a song' },
  { id: 'medianet', name: 'MediaNet', hosts: /^(?:www\.)?mndigital\.com$/, reads: 'none', how: 'A catalogue for other services: it has no public page for a song' },
  { id: 'kuack', name: 'Kuack Media', also: ['Kuack'], hosts: /^(?:www\.)?kuackmedia\.com$/, reads: 'none', how: 'A catalogue for other services: it has no public page for a song' },
  { id: 'adaptr', name: 'Adaptr', hosts: /^(?:www\.)?adaptr\.com$/, reads: 'none', how: 'A catalogue for other services: it has no public page for a song' },
  { id: 'triller', name: 'Triller', hosts: /^(?:www\.)?triller\.co$/, reads: 'none', how: 'A sound library inside the app: it has no public page for a song' },
  { id: 'touchtunes', name: 'TouchTunes', hosts: /^(?:www\.)?touchtunes\.com$/, reads: 'none', how: 'Jukeboxes: it has no public page for a song' },
];

const BY_ID = new Map(PLATFORMS.map(platform => [platform.id, platform]));
export const platformById = (id: string): Platform | undefined => BY_ID.get(id);

function parse(url: unknown): URL | null {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) return null;
  try {
    return new URL(url.trim());
  } catch {
    return null;
  }
}

/** The platform a link is on. An Apple link asked to open in iTunes (`app=itunes`) is iTunes'. */
export function platformOfUrl(url: unknown): Platform | undefined {
  const at = parse(url);
  if (!at) return undefined;
  const host = at.hostname.toLowerCase();
  const hit = PLATFORMS.find(platform => platform.hosts.test(host));
  if (hit?.id === 'apple-music' && at.searchParams.get('app') === 'itunes') return BY_ID.get('itunes');
  // amazon.com is a shop: only its music pages are Amazon Music's
  if (hit?.id === 'amazon-music' && !host.startsWith('music.') && !/^\/(?:music\/|dp\/|[^/]+\/dp\/)/.test(at.pathname)) return undefined;
  return hit;
}

/** The platform a name means: `Amazon`, `amazon music` and `Amazon Music` are one. */
export function platformOfName(name: unknown): Platform | undefined {
  const key = typeof name === 'string' ? learnKey(name) : '';
  if (!key) return undefined;
  return PLATFORMS.find(platform => [platform.name, platform.id, ...(platform.also ?? [])].some(spelling => learnKey(spelling) === key));
}

/**
 * The platform of a link as a record keeps it. The name wins where it is one we know (an iTunes
 * link is on Apple's host), else the link's host says.
 */
export const platformOfLink = (link: Partial<StoreLink>): Platform | undefined => {
  const named = platformOfName(link.platform);
  const hosted = platformOfUrl(link.url);
  if (named && hosted && named.id !== hosted.id && !(named.id === 'itunes' && hosted.id === 'apple-music')) return hosted;
  return named ?? hosted;
};

/** What stands for a platform when comparing links: its id, else the name as a list learns it. */
export const platformKey = (link: Partial<StoreLink>): string => platformOfLink(link)?.id ?? `x:${learnKey(String(link.platform ?? ''))}`;

/** The artist's id in an artist page's address, or ''. */
export function artistIdOf(platform: Platform, url: unknown): string {
  const at = parse(url);
  if (!at || !platform.artist) return '';
  return platform.artist.exec(`${at.pathname}${at.search}${at.hash}`)?.[1] ?? '';
}

/** Whether a link is a song's or a release's page on the platform: the only links the sync saves. */
export function isSongLink(platform: Platform, url: unknown): boolean {
  const at = parse(url);
  if (!at || at.protocol !== 'https:' || !platform.link) return false;
  if (!platform.hosts.test(at.hostname.toLowerCase()) && !(platform.id === 'itunes' && /^music\.apple\.com$/.test(at.hostname))) return false;
  return platform.link.test(`${at.pathname}${at.search}${at.hash}`);
}

/** A platform an artist link names that is not one of DistroKid's stores: read by Claude, its links kept to the same site. */
export function otherPlatform(name: string, url: string): Platform | undefined {
  const at = parse(url);
  if (!at) return undefined;
  const host = at.hostname.toLowerCase().replace(/^www\./, '');
  const site = host.replace(/[.\\]/g, '\\$&');
  return { id: `x-${learnKey(host)}`, name: name.trim() || host, hosts: new RegExp(`^(?:[a-z0-9-]+\\.)*${site}$`), reads: 'claude', link: /^\/.+/, how: 'Not one of DistroKid’s stores: Claude reads it with web search' };
}

export interface ListedPlatform {
  platform: Platform;
  /** The name the config gives it. */
  label: string;
  /** The artist's page, as the config has it. */
  url: string;
  artistId: string;
  /** Why it cannot be read as it stands, in words. */
  problem?: string;
}

/**
 * The platforms a songs collection lists: its config's artist store links, one a platform. A link
 * that is no artist page is kept with what is wrong, so the page can say it.
 */
export function listedPlatforms(artistLinks: unknown): ListedPlatform[] {
  const out: ListedPlatform[] = [];
  for (const row of Array.isArray(artistLinks) ? (artistLinks as Partial<StoreLink>[]) : []) {
    const url = typeof row?.url === 'string' ? row.url.trim() : '';
    const label = typeof row?.platform === 'string' ? row.platform.trim() : '';
    if (!url && !label) continue;
    const platform = platformOfLink({ platform: label, url }) ?? otherPlatform(label, url);
    if (!platform || out.some(item => item.platform.id === platform.id)) continue;
    const artistId = artistIdOf(platform, url);
    const problem = platform.reads === 'none' ? platform.how : !parse(url) ? 'It has no link to the artist’s page' : platform.artist && !artistId ? `This is not an artist page on ${platform.name}` : undefined;
    out.push({ platform, label: label || platform.name, url, artistId, ...(problem && { problem }) });
  }
  return out;
}
