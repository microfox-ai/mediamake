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
