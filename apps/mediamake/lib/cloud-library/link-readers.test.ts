import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGENT, READERS, ReadError, hyperfollowUrl, parseHyperfollow, readHyperfollow, releaseTracks, type ReadIo } from './link-readers';

/** A stand-in for the network: each address answers with what the test gives it. */
function net(pages: Record<string, unknown | ((url: string) => unknown)>, seen: { url: string; agent: string | null }[] = []): ReadIo {
  return {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      seen.push({ url, agent: new Headers(init?.headers).get('user-agent') });
      const key = Object.keys(pages).find(start => url.startsWith(start));
      if (!key) return new Response('not found', { status: 404 });
      const body = typeof pages[key] === 'function' ? (pages[key] as (url: string) => unknown)(url) : pages[key];
      if (typeof body === 'number') return new Response('', { status: body });
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
    }) as typeof fetch,
  };
}
const spotifyPage = (state: unknown) => `<html><script id="initialState" type="text/plain">${Buffer.from(JSON.stringify(state)).toString('base64')}</script></html>`;

test('Deezer: the artist’s releases, then each release’s songs with their ISRC', async () => {
  const seen: { url: string; agent: string | null }[] = [];
  const tracks = await READERS.deezer(
    { id: '7', url: 'https://www.deezer.com/artist/7' },
    net(
      {
        'https://api.deezer.com/artist/7/albums': { data: [{ id: 1, title: 'Hit It', link: 'https://www.deezer.com/album/1', release_date: '2026-02-12' }, { id: 2, title: 'Chain Reaction', link: 'https://www.deezer.com/album/2', release_date: '0000-00-00' }] },
        'https://api.deezer.com/album/1/tracks': { data: [{ id: 11, title: 'Hit It', link: 'https://www.deezer.com/track/11', isrc: 'QZK6K2600001', duration: 201, artist: { id: 7, name: 'Get into Zone' } }] },
        'https://api.deezer.com/album/2/tracks': { data: [{ id: 21, title: 'Chain Reaction', link: 'https://www.deezer.com/track/21', isrc: 'QZK6K2600002', artist: { id: 7 } }, { id: 22, title: 'A Guest’s Song', link: 'https://www.deezer.com/track/22', isrc: 'QZK6K2600003', artist: { id: 99 } }] },
      },
      seen,
    ),
  );
  assert.deepEqual(tracks, [
    { platform: 'deezer', title: 'Hit It', url: 'https://www.deezer.com/track/11', isrc: 'QZK6K2600001', album: 'Hit It', albumUrl: 'https://www.deezer.com/album/1', single: true, releaseDate: '2026-02-12', seconds: 201, artist: 'Get into Zone' },
    { platform: 'deezer', title: 'Chain Reaction', url: 'https://www.deezer.com/track/21', isrc: 'QZK6K2600002', album: 'Chain Reaction', albumUrl: 'https://www.deezer.com/album/2', single: false },
  ]);
  // every platform is told who is asking: never a browser's name
  assert.ok(seen.every(call => call.agent === AGENT));
});

test('Apple Music and iTunes: one lookup, the link without its tracking, iTunes asked to open in iTunes', async () => {
  const rows = { results: [{ wrapperType: 'artist' }, { wrapperType: 'track', kind: 'song', artistId: 5, artistName: 'Get into Zone', trackId: 12, trackName: 'Hit It', collectionName: 'Hit It - Single', trackCount: 1, trackTimeMillis: 200_600, releaseDate: '2026-02-12T08:00:00Z', trackViewUrl: 'https://music.apple.com/us/album/hit-it/11?i=12&uo=4', collectionViewUrl: 'https://music.apple.com/us/album/hit-it/11?uo=4' }] };
  const io = net({ 'https://itunes.apple.com/lookup?id=5&entity=song&limit=200&country=in': rows });
  const artist = { id: '5', url: 'https://music.apple.com/in/artist/get-into-zone/5' };
  assert.deepEqual(await READERS['apple-music'](artist, io), [{ platform: 'apple-music', title: 'Hit It', url: 'https://music.apple.com/us/album/hit-it/11?i=12', album: 'Hit It', albumUrl: 'https://music.apple.com/us/album/hit-it/11', single: true, releaseDate: '2026-02-12', seconds: 201, artist: 'Get into Zone' }]);
  assert.equal((await READERS.itunes(artist, io))[0].url, 'https://music.apple.com/us/album/hit-it/11?i=12&app=itunes');
});

test('Spotify: the releases its artist page carries, each release’s songs from its own page', async () => {
  const artist = `spotify:artist:${'a'.repeat(22)}`;
  const album = 'b'.repeat(22);
  const io = net({
    [`https://open.spotify.com/artist/${'a'.repeat(22)}`]: spotifyPage({ entities: { items: { [artist]: { discography: { latest: { uri: `spotify:album:${album}` }, singles: { items: [{ releases: { items: [{ uri: `spotify:album:${album}` }, { uri: `spotify:album:${'c'.repeat(22)}` }] } }] } } } } } }),
    [`https://open.spotify.com/album/${album}`]: spotifyPage({ entities: { items: { [`spotify:album:${album}`]: { name: 'Hit It', date: { isoString: '2026-02-12T00:00:00Z' }, tracksV2: { totalCount: 1, items: [{ track: { uri: `spotify:track:${'d'.repeat(22)}`, name: 'Hit It', duration: { totalMilliseconds: 200_400 }, artists: { items: [{ uri: artist, profile: { name: 'Get into Zone' } }] } } }] } } } } }),
    // a release whose page fails leaves the others
    [`https://open.spotify.com/album/${'c'.repeat(22)}`]: 500,
  });
  const expected = [{ platform: 'spotify', title: 'Hit It', url: `https://open.spotify.com/track/${'d'.repeat(22)}`, album: 'Hit It', albumUrl: `https://open.spotify.com/album/${album}`, single: true, releaseDate: '2026-02-12', seconds: 200, artist: 'Get into Zone' }];
  assert.deepEqual(await READERS.spotify({ id: 'a'.repeat(22), url: '' }, io), expected);
  // a release found another way (a HyperFollow page) is read the same
  assert.deepEqual(await releaseTracks(`https://open.spotify.com/album/${album}`, io), expected);
  assert.deepEqual(await releaseTracks('https://www.deezer.com/album/1', io), []);
  await assert.rejects(READERS.spotify({ id: 'z'.repeat(22), url: '' }, net({ 'https://open.spotify.com/artist/': '<html></html>' })), /did not carry its releases/);
});

test('iHeartRadio and FLO: their catalogue pages, page by page', async () => {
  const iheart = await READERS.iheartradio(
    { id: '47', url: '' },
    net({
      'https://us.api.iheart.com/api/v3/catalog/artist/47/albums?limit=50&pageKey=next': { data: [{ albumId: 2, title: 'Two Songs', totalSongs: 2, tracks: [{ id: 21, title: 'One' }, { id: 22, title: 'Two' }] }] },
      'https://us.api.iheart.com/api/v3/catalog/artist/47/albums?limit=50': { data: [{ albumId: 1, title: 'Hit It', artistName: 'Get into Zone', releaseDate: Date.UTC(2026, 1, 12), totalSongs: 1, tracks: [{ id: 11, title: 'Hit It' }] }], links: { next: 'next' } },
    }),
  );
  assert.deepEqual(iheart.map(track => [track.title, track.url, track.single]), [['Hit It', 'https://www.iheart.com/artist/id-47/songs/id-11', true], ['One', 'https://www.iheart.com/artist/id-47/songs/id-21', false], ['Two', 'https://www.iheart.com/artist/id-47/songs/id-22', false]]);
  assert.equal(iheart[0].releaseDate, '2026-02-12');
  const flo = await READERS.flo({ id: '4', url: '' }, net({ 'https://www.music-flo.com/api/meta/v1/artist/4/track?page=1': { data: { lastPageYn: 'Y', list: [{ id: 9, name: 'Hit It', playTime: '03:21', album: { id: 3, title: 'Hit It', releaseYmd: '20260212' }, representationArtist: { name: 'Get into Zone' } }] } } }));
  assert.deepEqual(flo, [{ platform: 'flo', title: 'Hit It', url: 'https://www.music-flo.com/detail/track/9/details', album: 'Hit It', albumUrl: 'https://www.music-flo.com/detail/album/3/albumtrack', releaseDate: '2026-02-12', seconds: 201, artist: 'Get into Zone' }]);
});

test('a platform that turns the reader away says so in words', async () => {
  await assert.rejects(READERS.deezer({ id: '7', url: '' }, net({ 'https://api.deezer.com/': 403 })), (error: unknown) => error instanceof ReadError && /api\.deezer\.com answered 403/.test(error.message));
  await assert.rejects(READERS.deezer({ id: '7', url: '' }, net({ 'https://api.deezer.com/': { error: { code: 800, message: 'no data' } } })), /Deezer answered: no data/);
  await assert.rejects(READERS.flo({ id: '4', url: '' }, net({ 'https://www.music-flo.com/': '<html>sign in</html>' })), /did not answer with its catalogue/);
});

const hyperfollow = (title: string, links: [string, string][]) =>
  `<html><head><meta property="og:title" content="${title}"></head><body>${links.map(([store, url]) => `<a onclick="track({store_label:'${store}'});" target="_blank" href="${url}">x</a>`).join('')}</body></html>`;

test('a HyperFollow page: found by the artist’s and the release’s names, taken only when it says it is that release', async () => {
  assert.equal(hyperfollowUrl('Get into Zone', 'Draw, Hold, Aim, Loose!'), 'https://distrokid.com/hyperfollow/getintozone/draw-hold-aim-loose');
  assert.equal(hyperfollowUrl('Beyoncé', 'Déjà Vu'), 'https://distrokid.com/hyperfollow/beyonce/deja-vu');
  assert.equal(hyperfollowUrl('', 'x'), '');
  const html = hyperfollow('Think Like A King by Get into Zone', [['Spotify', 'https:&#47;&#47;open.spotify.com&#47;album&#47;6oCuabhpgN2wgfXBQZawZ2'], ['Apple&#x20;Music', 'https:&#47;&#47;music.apple.com&#47;us&#47;album&#47;x&#47;1?uo&#61;4&amp;app&#61;music'], ['Odd', 'javascript:alert(1)']]);
  assert.deepEqual(parseHyperfollow(html), { title: 'Think Like A King by Get into Zone', links: [{ store: 'Spotify', url: 'https://open.spotify.com/album/6oCuabhpgN2wgfXBQZawZ2' }, { store: 'Apple Music', url: 'https://music.apple.com/us/album/x/1?uo=4&app=music' }] });
  assert.equal(parseHyperfollow('<html></html>'), null);

  const page = (status: number, text = '') => ({ fetch, page: async () => ({ status, text }) });
  assert.equal((await readHyperfollow('Get into Zone', 'Think like a King', page(200, html)))?.links.length, 2);
  // another artist's release of the same name, or another release: not taken
  assert.equal(await readHyperfollow('Someone Else', 'Think Like A King', page(200, html)), null);
  assert.equal(await readHyperfollow('Get into Zone', 'Another Song', page(200, html)), null);
  // no such page: DistroKid sends the visitor elsewhere
  assert.equal(await readHyperfollow('Get into Zone', 'Think Like A King', page(302)), null);
  // asked to slow down: said, so the sync stops asking
  await assert.rejects(readHyperfollow('Get into Zone', 'Think Like A King', page(483)), /distrokid\.com answered 483/);
});
