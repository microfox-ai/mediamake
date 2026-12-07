import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLATFORMS, artistIdOf, isSongLink, listedPlatforms, platformById, platformKey, platformOfLink, platformOfName, platformOfUrl } from './platforms';

const by = (id: string) => platformById(id)!;

test('every platform has an id of its own, a name and a way it is read', () => {
  assert.equal(new Set(PLATFORMS.map(platform => platform.id)).size, PLATFORMS.length);
  for (const platform of PLATFORMS) {
    assert.match(platform.id, /^[a-z0-9-]+$/);
    assert.ok(platform.name && platform.how, platform.id);
    // a platform the sync reads can tell an artist page and a song page
    if (platform.reads !== 'none') assert.ok(platform.artist && platform.link, platform.id);
  }
  assert.ok(PLATFORMS.filter(platform => platform.reads === 'direct').length >= 9);
});

// The shapes each platform's links take, as its own pages and web search show them.
const SHAPES: Record<string, { songs: string[]; not: string[]; artists: string[] }> = {
  'amazon-music': {
    songs: ['https://music.amazon.com/tracks/B01MT5EV2B', 'https://music.amazon.com/en-cl/tracks/B0DKFYCGZC', 'https://music.amazon.com/albums/B0ABCDEFGH?trackAsin=B01MT5EV2B', 'https://www.amazon.com/dp/B0ABCDEFGH', 'https://www.amazon.com/Fury-Soul-Explicit-into-Zone/dp/B0G4GC2JTG'],
    not: ['https://music.amazon.com/artists/B0FTZJTVCS/get-into-zone', 'https://music.amazon.com/user-playlists/ee3ca2e9ce964377b25b76ba91786e4eengb', 'https://www.amazon.com/gp/help/customer'],
    artists: ['https://music.amazon.com/artists/B0FTZJTVCS/get-into-zone', 'https://music.amazon.co.uk/artists/B0FTZJTVCS'],
  },
  tidal: {
    songs: ['https://tidal.com/track/70891470', 'https://tidal.com/browse/track/78595261', 'https://tidal.com/browse/album/70973001', 'https://tidal.com/album/tour-collection-live/404707151', 'https://listen.tidal.com/album/148589281'],
    not: ['https://tidal.com/artist/3995478', 'https://tidal.com/browse/video/440406365', 'https://embed.tidal.com/playlists/01d2589d-59a9-4abc-a899-cc223dc6d0ce'],
    artists: ['https://tidal.com/artist/3995478', 'https://tidal.com/browse/artist/51451815', 'https://tidal.com/artist/michael-tearson/6574948'],
  },
  pandora: {
    songs: ['https://www.pandora.com/artist/ed-sheeran/deluxe/shape-of-you/TRxcxxhbgh3zXdK', 'https://www.pandora.com/artist/ed-sheeran/shape-of-you-single/AL7KnrvKVrvd95V'],
    not: ['https://www.pandora.com/artist/ed-sheeran/ARmflpJgg9v4vVJ', 'https://www.pandora.com/station/play/3540794413619869125', 'https://community.pandora.com/t5/Community-Chat/x/td-p/102573'],
    artists: ['https://www.pandora.com/artist/ed-sheeran/ARmflpJgg9v4vVJ'],
  },
  napster: {
    songs: ['https://us.napster.com/artist/ed-sheeran/album/shape-of-you-acoustic/track/shape-of-you-acoustic', 'https://gb.napster.com/artist/ed-sheeran/album/how-would-you-feel-paean', 'https://play.napster.com/track/tra.262370664'],
    not: ['https://us.napster.com/artist/Ed-Sheeran', 'https://us.napster.com/playlist/pp.401094843', 'https://gb.napster.com/artist/songs-for-children/albums'],
    artists: ['https://us.napster.com/artist/ed-sheeran', 'https://web.napster.com/artist/art.123'],
  },
  audiomack: {
    songs: ['https://audiomack.com/ed-sheeran/song/shape-of-you-3587400', 'https://audiomack.com/3daudio/album/4289383'],
    not: ['https://audiomack.com/lexnour', 'https://audiomack.com/trending-now/songs', 'https://audiomack.com/top/songs/electronic'],
    artists: ['https://audiomack.com/lexnour'],
  },
  anghami: {
    songs: ['https://play.anghami.com/song/21508959', 'https://mobile.anghami.com/song/21348591', 'https://play.anghami.com/song/23214769?lang=en', 'https://open.anghami.com/album/1009811768'],
    not: ['https://play.anghami.com/artist/93294', 'https://play.anghami.com/playlist/22174181', 'https://play.anghami.com/home'],
    artists: ['https://play.anghami.com/artist/93294'],
  },
  kkbox: {
    songs: ['https://www.kkbox.com/sg/en/song/Gt0DxJP--2a5-4a5C4', 'https://www.kkbox.com/hk/tc/song/GsGSxjVUZ-QUYcWg3S', 'https://www.kkbox.com/hk/en/album/jmDPrH8Cy0Ebp0F1If4X009H-index.html'],
    not: ['https://www.kkbox.com/tw/en/artist/LZA5o1V1w4lbj0Rq2k', 'https://www.kkbox.com/sg/en/playlist/4mMPzTvueA8t0NIlT1', 'https://www.kkbox.com/sg/en/song-list/-q4U1QQDHHJ3M9KYny0lc='],
    artists: ['https://www.kkbox.com/tw/en/artist/LZA5o1V1w4lbj0Rq2k'],
  },
  tencent: {
    songs: ['https://c.y.qq.com/v8/playsong.html?songid=200369396&songtype=0', 'https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4GrtuK&ADTAG=x', 'https://y.qq.com/n/qqmusic/album/002k34hn1Vv9GQ.html', 'https://y.qq.com/n/yqq/album/001uSQEE2WdFLN.html', 'https://y.qq.com/n/ryqq_v2/albumDetail/004UR7fw3r6Ys4', 'https://y.qq.com/n/ryqq/songDetail/0039MnYb0qxYhV'],
    not: ['https://y.qq.com/n/qqmusic/singer/0037pFbe14PYTu.html', 'https://y.qq.com/n/ryqq_v2/mv/s0022lncxca', 'https://i.y.qq.com/n2/m/share/details/taoge.html?id=1177293787'],
    artists: ['https://y.qq.com/n/qqmusic/singer/0037pFbe14PYTu.html', 'https://y.qq.com/n/ryqq/singer/0037pFbe14PYTu'],
  },
  qobuz: {
    songs: ['https://www.qobuz.com/us-en/album/shape-of-you-ed-sheeran/0190295843199', 'https://www.qobuz.com/gb-en/album/100-greatest-summer-songs-various-artists/v2l3zf81wz7qc'],
    not: ['https://www.qobuz.com/us-en/playlists/new-singles/6741132', 'https://www.qobuz.com/us-en/interpreter/ed-sheeran/123'],
    artists: ['https://www.qobuz.com/us-en/interpreter/ed-sheeran/123'],
  },
  joox: {
    songs: ['https://www.joox.com/my-en/single/WcNQySKXxE5S6ZHkwp2QQw==', 'https://joox.com/hk/en/album/fszEKktaEayFqh6fXOYW_A==', 'https://www.joox.com/intl/album/toR0g9o0UFo+o6VyGiPAkQ=='],
    not: ['https://www.joox.com/my-en/artist/WcNQySKXxE5S6ZHkwp2QQw==/songs', 'https://joox.com/hk/en/playlist/fszEKktaEayFqh6fXOYW_A==', 'https://www.joox.com/my-en/article/1481'],
    artists: ['https://www.joox.com/my-en/artist/WcNQySKXxE5S6ZHkwp2QQw==', 'https://joox.com/intl/artist/toR0g9o0UFo+o6VyGiPAkQ=='],
  },
  'claro-musica': {
    songs: ['https://www.claromusica.com/album/95754286/CO', 'https://www.claromusica.com/album/170354/CO'],
    not: ['https://www.claromusica.com/artist/384277', 'https://www.claromusica.com/embed/systemPlaylist/72341738/MX?theme=dark'],
    artists: ['https://www.claromusica.com/artist/384277', 'https://www.claromusica.com/artist/354319/CO'],
  },
  beatport: {
    songs: ['https://www.beatport.com/track/shape-of-you-extended-mix/8925594', 'https://www.beatport.com/release/shape-of-you/1946964'],
    not: ['https://www.beatport.com/artist/arty/100105', 'https://www.beatport.com/genre/house/5/top-100'],
    artists: ['https://www.beatport.com/artist/arty/100105'],
  },
  boomplay: { songs: ['https://www.boomplay.com/songs/123456', 'https://www.boomplay.com/albums/7890'], not: ['https://www.boomplay.com/artists/123', 'https://www.boomplay.com/playlists/9'], artists: ['https://www.boomplay.com/artists/123'] },
  tiktok: { songs: ['https://www.tiktok.com/music/Shape-of-You-6371180586229073665'], not: ['https://www.tiktok.com/discover/a-song', 'https://www.tiktok.com/@someone', 'https://www.tiktok.com/@someone/video/7300000000000000000'], artists: ['https://www.tiktok.com/@someone'] },
};

test('each platform’s song pages, artist pages and other pages are told apart', () => {
  for (const [id, shapes] of Object.entries(SHAPES)) {
    const platform = by(id);
    for (const url of shapes.songs) {
      assert.equal(platformOfUrl(url)?.id, id, url);
      assert.ok(isSongLink(platform, url), `a song page of ${id}: ${url}`);
    }
    for (const url of shapes.not) assert.ok(!isSongLink(platform, url), `not a song page of ${id}: ${url}`);
    for (const url of shapes.artists) {
      assert.equal(platformOfUrl(url)?.id, id, url);
      assert.ok(artistIdOf(platform, url), `an artist page of ${id}: ${url}`);
    }
  }
  // every platform Claude reads is in the list above
  assert.deepEqual(PLATFORMS.filter(platform => platform.reads === 'claude').map(platform => platform.id).filter(id => !SHAPES[id]), []);
  // closed to servers and to Claude's web search: known by their links, never read
  assert.equal(by('boomplay').reads, 'none');
  assert.equal(by('tiktok').reads, 'none');
});

test('a link names its platform', () => {
  assert.equal(platformOfUrl('https://open.spotify.com/album/6attWgLgvy52Yb7vK33atr')?.id, 'spotify');
  assert.equal(platformOfUrl('https://music.apple.com/us/album/a-king/1868675872?uo=4&app=music')?.id, 'apple-music');
  // an Apple link asked to open in iTunes is iTunes'
  assert.equal(platformOfUrl('https://music.apple.com/us/album/a-king/1868675872?uo=4&app=itunes')?.id, 'itunes');
  assert.equal(platformOfUrl('https://music.amazon.com/albums/B0ABCDEFGH')?.id, 'amazon-music');
  // amazon.com is a shop: only its music pages are Amazon Music's
  assert.equal(platformOfUrl('https://www.amazon.com/gp/help/customer'), undefined);
  assert.equal(platformOfUrl('https://www.amazon.com/dp/B0ABCDEFGH')?.id, 'amazon-music');
  assert.equal(platformOfUrl('https://music.163.com/#/song?id=1')?.id, 'netease');
  assert.equal(platformOfUrl('not a link'), undefined);
  assert.equal(platformOfUrl('ftp://open.spotify.com/album/1'), undefined);
});

test('a name names its platform, however it is spelled', () => {
  assert.equal(platformOfName('Amazon')?.id, 'amazon-music');
  assert.equal(platformOfName('amazon music')?.id, 'amazon-music');
  assert.equal(platformOfName('YT Music')?.id, 'youtube-music');
  assert.equal(platformOfName('i-Heart Radio')?.id, 'iheartradio');
  assert.equal(platformOfName('Bandcamp'), undefined);
  // a record's iTunes link is on Apple's host: the name wins
  assert.equal(platformOfLink({ platform: 'iTunes', url: 'https://music.apple.com/us/album/x/1' })?.id, 'itunes');
  // a wrong name loses to the link's own host
  assert.equal(platformOfLink({ platform: 'Spotify', url: 'https://www.deezer.com/album/1' })?.id, 'deezer');
  assert.equal(platformKey({ platform: 'Bandcamp', url: 'https://x.bandcamp.com/track/a' }), 'x:bandcamp');
});

test('the artist id comes from the artist page', () => {
  assert.equal(artistIdOf(by('spotify'), 'https://open.spotify.com/intl-de/artist/0rCArjBKGMTpx9l72NViY9?si=abc'), '0rCArjBKGMTpx9l72NViY9');
  assert.equal(artistIdOf(by('apple-music'), 'https://music.apple.com/us/artist/get-into-zone/1843125227'), '1843125227');
  assert.equal(artistIdOf(by('deezer'), 'https://www.deezer.com/en/artist/344837241'), '344837241');
  assert.equal(artistIdOf(by('iheartradio'), 'https://www.iheart.com/artist/get-into-zone-47967641/'), '47967641');
  assert.equal(artistIdOf(by('iheartradio'), 'https://www.iheart.com/artist/id-47967641/'), '47967641');
  assert.equal(artistIdOf(by('netease'), 'https://music.163.com/#/artist?id=99952679'), '99952679');
  assert.equal(artistIdOf(by('flo'), 'https://www.music-flo.com/detail/artist/412496047/track'), '412496047');
  assert.equal(artistIdOf(by('youtube-music'), 'https://music.youtube.com/channel/UCL1VTgjcASK9QZn3hGtpMBA'), 'UCL1VTgjcASK9QZn3hGtpMBA');
  assert.equal(artistIdOf(by('jiosaavn'), 'https://www.jiosaavn.com/artist/some-artist-songs/LlRWpHzy3Hk_'), 'LlRWpHzy3Hk_');
  assert.equal(artistIdOf(by('amazon-music'), 'https://music.amazon.com/artists/B0FTZJTVCS/get-into-zone'), 'B0FTZJTVCS');
  assert.equal(artistIdOf(by('spotify'), 'https://open.spotify.com/album/6attWgLgvy52Yb7vK33atr'), '');
});

test('only a song’s or a release’s page is a song link', () => {
  assert.ok(isSongLink(by('spotify'), 'https://open.spotify.com/track/1LIYuuqD6lj9aQQqIZgoUm'));
  assert.ok(isSongLink(by('spotify'), 'https://open.spotify.com/intl-fr/album/6attWgLgvy52Yb7vK33atr'));
  assert.ok(!isSongLink(by('spotify'), 'https://open.spotify.com/artist/0rCArjBKGMTpx9l72NViY9'));
  assert.ok(!isSongLink(by('spotify'), 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'));
  assert.ok(!isSongLink(by('spotify'), 'http://open.spotify.com/track/1LIYuuqD6lj9aQQqIZgoUm'));
  assert.ok(!isSongLink(by('spotify'), 'https://evil.test/track/1LIYuuqD6lj9aQQqIZgoUm'));
  assert.ok(isSongLink(by('itunes'), 'https://music.apple.com/us/album/chain-reaction/1843690977?i=1843690978&app=itunes'));
  assert.ok(isSongLink(by('netease'), 'https://music.163.com/#/song?id=2751524610'));
  assert.ok(isSongLink(by('iheartradio'), 'https://www.iheart.com/artist/id-47967641/songs/id-352913492'));
  assert.ok(isSongLink(by('flo'), 'https://www.music-flo.com/detail/track/556967580/details'));
  assert.ok(isSongLink(by('youtube-music'), 'https://music.youtube.com/watch?v=abcdefghijk'));
  assert.ok(isSongLink(by('tidal'), 'https://tidal.com/browse/track/123456'));
  assert.ok(!isSongLink(by('instagram'), 'https://www.instagram.com/reel/abc'));
});

test('the platforms a config lists: one a platform, each with what is wrong with it', () => {
  const listed = listedPlatforms([
    { platform: 'Spotify', url: 'https://open.spotify.com/artist/0rCArjBKGMTpx9l72NViY9' },
    { platform: 'spotify', url: 'https://open.spotify.com/artist/1111111111111111111111' },
    { platform: 'iTunes', url: 'https://music.apple.com/us/artist/get-into-zone/1843125227' },
    { platform: 'Deezer', url: 'https://www.deezer.com/album/1' },
    { platform: 'Instagram', url: 'https://www.instagram.com/getintozone' },
    { platform: 'Bandcamp', url: 'https://getintozone.bandcamp.com/' },
    { platform: 'Tidal', url: '' },
    { platform: '', url: '' },
  ]);
  assert.deepEqual(listed.map(item => item.platform.id), ['spotify', 'itunes', 'deezer', 'instagram', 'x-getintozonebandcampcom', 'tidal']);
  assert.equal(listed[0].artistId, '0rCArjBKGMTpx9l72NViY9');
  assert.equal(listed[0].problem, undefined);
  assert.equal(listed[1].artistId, '1843125227');
  assert.match(listed[2].problem!, /not an artist page on Deezer/);
  assert.match(listed[3].problem!, /no public page for a song/);
  // a site that is no store of DistroKid's is read by Claude, its links kept to that site
  assert.equal(listed[4].platform.reads, 'claude');
  assert.ok(isSongLink(listed[4].platform, 'https://getintozone.bandcamp.com/track/a-song'));
  assert.ok(!isSongLink(listed[4].platform, 'https://other.bandcamp.com/track/a-song'));
  assert.match(listed[5].problem!, /no link/);
  assert.deepEqual(listedPlatforms(undefined), []);
});
