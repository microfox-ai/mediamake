import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeFields, cleanPlan, cleanTracks, gather, isrcOf, linkKey, matchSongs, pairUp, planSync, syncAsk, titleKey, videoKey, wantedTitles, type PlatformTrack, type SongLite } from './link-sync';

const dz = (title: string, id: number, isrc: string, more: Partial<PlatformTrack> = {}): PlatformTrack => ({ platform: 'deezer', title, url: `https://www.deezer.com/track/${id}`, isrc, single: true, releaseDate: '2026-02-12', artist: 'Get into Zone', ...more });
const am = (title: string, id: number, more: Partial<PlatformTrack> = {}): PlatformTrack => ({ platform: 'apple-music', title, url: `https://music.apple.com/us/album/x/${id}?i=${id + 1}`, albumUrl: `https://music.apple.com/us/album/x/${id}`, single: true, ...more });
const song = (slug: string, title: string, isrc: string, links: SongLite['links'] = []): SongLite => ({ slug, title, ...(isrc && { isrc }), links });

test('titles, ISRCs and links are compared by what they share', () => {
  assert.equal(titleKey('Hit It (feat. Someone) - Single'), 'hit it');
  assert.equal(titleKey('Let’s go to WAR!'), titleKey("Lets Go To War"));
  assert.equal(titleKey('Rock & Roll'), titleKey('Rock and Roll'));
  // a version is another song
  assert.notEqual(titleKey('Chain Reaction (Phonk Version)'), titleKey('Chain Reaction'));
  assert.equal(videoKey('Do Or Die - by Get into Zone ( Official Lyric Video )', 'Get into Zone'), 'do or die');
  assert.equal(videoKey('Get into Zone - Nakama! | AMV', 'Get into Zone'), 'nakama');
  assert.equal(isrcOf('qz-k6k-26-70398'), 'QZK6K2670398');
  assert.equal(isrcOf('nope'), '');
  assert.equal(linkKey('https://music.apple.com/us/album/a-king/1868675872?uo=4&app=music&at=1001'), linkKey('https://geo.music.apple.com/us/album/a-king/1868675872'));
  assert.notEqual(linkKey('https://music.apple.com/us/album/x/1?i=2'), linkKey('https://music.apple.com/us/album/x/1?i=3'));
  assert.equal(linkKey('https://open.spotify.com/intl-de/track/abc/'), 'open.spotify.com/track/abc');
  assert.notEqual(linkKey('https://music.163.com/#/song?id=1'), linkKey('https://music.163.com/#/song?id=2'));
  assert.notEqual(linkKey('https://c.y.qq.com/v8/playsong.html?songid=1'), linkKey('https://c.y.qq.com/v8/playsong.html?songid=2'));
  assert.equal(linkKey('https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4GrtuK&ADTAG=x'), linkKey('https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4GrtuK'));
});

test('tracks become songs: one an ISRC, a track without one joins the song of its title', () => {
  const found = gather([dz('Hit It', 1, 'QZK6K2600001'), am('Hit It', 10), am('Only On Apple', 20), dz('Hit It', 2, 'QZK6K2600002', { title: 'Hit It (Remix)' }), { platform: 'youtube-music', title: 'Hit It (Official Video)', url: 'https://music.youtube.com/watch?v=abcdefghijk', linkOnly: true, video: true }]);
  assert.deepEqual(found.songs.map(item => [item.title, item.isrc, item.tracks.map(track => track.platform)]), [['Hit It', 'QZK6K2600001', ['deezer', 'apple-music']], ['Hit It (Remix)', 'QZK6K2600002', ['deezer']], ['Only On Apple', undefined, ['apple-music']]]);
  assert.equal(found.loose.length, 1);
  // two songs of one name: a track without an ISRC goes to the one of its length
  const twins = gather([dz('Echo', 1, 'QZK6K2600001', { seconds: 180 }), dz('Echo', 2, 'QZK6K2600002', { seconds: 240 }), am('Echo', 10, { seconds: 241 })]);
  assert.deepEqual(twins.songs.map(item => item.tracks.length), [1, 2]);
});

test('a song finds its record by ISRC, by a link the record holds, then by title', () => {
  const entries = [
    song('hit-it', 'Hit It!', 'QZK6K2600001'),
    song('by-link', 'Renamed Here', '', [{ platform: 'Apple Music', url: 'https://music.apple.com/us/album/x/30?uo=4&app=music' }]),
    song('by-title', 'Maps On Fire', ''),
    song('other-take', 'Echo', 'QZK6K2609999'),
  ];
  const matched = matchSongs(entries, gather([dz('Hit It', 1, 'QZK6K2600001'), am('Another Name', 30), dz('Maps on Fire', 3, 'QZK6K2600003'), dz('Echo', 4, 'QZK6K2600004'), dz('Brand New', 5, 'QZK6K2600005'), { platform: 'spotify', title: 'Maps On Fire', url: 'https://open.spotify.com/album/1111111111111111111111', linkOnly: true }]));
  assert.deepEqual(matched.known.map(item => [item.song.slug, item.tracks.map(track => track.platform)]), [['hit-it', ['deezer']], ['by-title', ['deezer', 'spotify']], ['by-link', ['apple-music']]]);
  // the record's title under another ISRC is another recording: left alone, and said
  assert.deepEqual(matched.fresh.map(item => item.title), ['Brand New']);
  assert.match(matched.notes[0], /"Echo" is on Deezer under another ISRC/);
});

test('the plan: links a record lacks, new songs, and nothing a record already has', () => {
  const entries = [song('hit-it', 'Hit It', 'QZK6K2600001', [{ platform: 'Deezer', url: 'https://www.deezer.com/album/9' }, { platform: 'Amazon', url: 'https://music.amazon.com/albums/B0ABCDEFGH' }]), song('no-code', 'No Code', '')];
  const tracks = [dz('Hit It', 1, 'QZK6K2600001'), am('Hit It', 10), { platform: 'amazon-music', title: 'Hit It', url: 'https://music.amazon.com/tracks/B0ZZZZZZZZ', linkOnly: true }, dz('No Code', 2, 'QZK6K2600002'), dz('Brand New', 5, 'QZK6K2600005', { releaseDate: '2026-03-01' }), am('Brand New', 50, { releaseDate: '2026-02-27' })] as PlatformTrack[];
  const plan = planSync(matchSongs(entries, gather(tracks)), { names: { 'apple-music': 'Apple Music', 'amazon-music': 'Amazon' }, artist: 'Get into Zone', listed: ['deezer', 'apple-music', 'amazon-music'], counted: { deezer: 3, 'apple-music': 2 } });
  assert.deepEqual(plan.changes, [
    { slug: 'hit-it', title: 'Hit It', add: [{ platform: 'Apple Music', url: 'https://music.apple.com/us/album/x/10?i=11' }] },
    { slug: 'no-code', title: 'No Code', add: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/2' }], isrc: 'QZK6K2600002' },
  ]);
  assert.deepEqual(plan.songs, [
    { title: 'Brand New', links: [{ platform: 'Apple Music', url: 'https://music.apple.com/us/album/x/50?i=51' }, { platform: 'Deezer', url: 'https://www.deezer.com/track/5' }], fields: { title: 'Brand New', artist: 'Get into Zone', use: 'Released', isrc: 'QZK6K2600005', releaseDate: '2026-02-27', storeLinks: [{ platform: 'Apple Music', url: 'https://music.apple.com/us/album/x/50?i=51' }, { platform: 'Deezer', url: 'https://www.deezer.com/track/5' }] } },
  ]);
  assert.deepEqual(plan.counts, { deezer: { found: 3, links: 1, songs: 1 }, 'apple-music': { found: 2, links: 1, songs: 1 }, 'amazon-music': { found: 0, links: 0, songs: 0 } });
  assert.equal(syncAsk(plan, { collection: 'Songs', space: 'Get into Zone' }), 'Add 2 store links to 2 songs and 1 new song to the Songs collection of the Get into Zone space (cloud)?');
  assert.match(syncAsk({ changes: [], songs: [] }, { collection: 'Songs', space: 'Get into Zone' }), /^Nothing new for the Songs collection/);
});

test('a link-only track never starts a record', () => {
  const plan = planSync(matchSongs([], gather([{ platform: 'tidal', title: 'Found By Claude', url: 'https://tidal.com/browse/track/1', linkOnly: true }])), { listed: ['tidal'] });
  assert.deepEqual(plan.songs, []);
  assert.deepEqual(plan.changes, []);
});

test('a change is laid over the record as it stands', () => {
  const current = song('hit-it', 'Hit It', '', [{ platform: 'Spotify', url: 'https://open.spotify.com/album/1111111111111111111111' }]);
  const change = { add: [{ platform: 'Spotify', url: 'https://open.spotify.com/track/2222222222222222222222' }, { platform: 'Deezer', url: 'https://www.deezer.com/track/1' }], isrc: 'QZK6K2600001' };
  assert.deepEqual(changeFields(current, change), { storeLinks: [{ platform: 'Spotify', url: 'https://open.spotify.com/album/1111111111111111111111' }, { platform: 'Deezer', url: 'https://www.deezer.com/track/1' }], isrc: 'QZK6K2600001' });
  assert.deepEqual(changeFields({ ...current, isrc: 'QZK6K2609999', links: [...current.links, { platform: 'deezer', url: 'https://www.deezer.com/album/9' }] }, change), {});
});

test('Claude’s pairs join a new song to its record, unless their ISRCs differ', () => {
  const entries = [song('nakama', 'Nakama!', ''), song('echo', 'Echo', 'QZK6K2609999')];
  const matched = matchSongs(entries, gather([am('Nakama (仲間)', 10), dz('Echo Echo', 4, 'QZK6K2600004')]));
  assert.equal(matched.fresh.length, 2);
  const paired = pairUp(matched, { 'Nakama (仲間)': 'nakama', 'Echo Echo': 'echo', 'Not Asked': 'nakama' }, entries);
  assert.deepEqual(paired.known.map(item => item.song.slug), ['nakama']);
  assert.deepEqual(paired.fresh.map(item => item.title), ['Echo Echo']);
});

test('what a caller sends back is checked before it is used', () => {
  const allowed = (track: { platform: string; url: string }) => track.platform === 'deezer' && track.url.startsWith('https://www.deezer.com/');
  const tracks = cleanTracks([dz('Hit It', 1, 'QZK6K2600001', { seconds: 200.4 }), { platform: 'deezer', title: 'Elsewhere', url: 'https://evil.test/track/1' }, { platform: 'spotify', title: 'Not Listed', url: 'https://open.spotify.com/track/1' }, { platform: 'deezer', url: 'https://www.deezer.com/track/2' }, 'nonsense', { platform: 'deezer', title: 'Odd', url: 'https://www.deezer.com/track/3', isrc: 'bad', releaseDate: 'soon', seconds: -4, single: 'yes', linkOnly: 1 }], allowed);
  assert.deepEqual(tracks, [{ platform: 'deezer', url: 'https://www.deezer.com/track/1', title: 'Hit It', isrc: 'QZK6K2600001', single: true, releaseDate: '2026-02-12', seconds: 200, artist: 'Get into Zone' }, { platform: 'deezer', url: 'https://www.deezer.com/track/3', title: 'Odd' }]);
  assert.deepEqual(cleanTracks('nope', allowed), []);

  const link = (item: { url: string }) => item.url.startsWith('https://www.deezer.com/');
  const plan = cleanPlan({ changes: [{ slug: 'Hit-It', title: 'Hit It', add: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/1' }, { platform: 'Deezer', url: 'https://evil.test/x' }] }, { slug: '../etc', add: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/1' }] }, { slug: 'empty', add: [] }], songs: [{ title: 'Brand New', links: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/5' }], fields: { title: 'Something Else', lyrics: 'never taken', isrc: 'QZK6K2600005', releaseDate: '2026-03-01', artist: 'Get into Zone' } }, { title: 'No Links', links: [] }] }, link);
  assert.deepEqual(plan.changes, [{ slug: 'hit-it', title: 'Hit It', add: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/1' }] }]);
  assert.deepEqual(plan.songs, [{ title: 'Brand New', links: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/5' }], fields: { title: 'Brand New', artist: 'Get into Zone', use: 'Released', isrc: 'QZK6K2600005', releaseDate: '2026-03-01', storeLinks: [{ platform: 'Deezer', url: 'https://www.deezer.com/track/5' }] } }]);
});

test('the titles a link-only source is asked for, each once', () => {
  assert.deepEqual(wantedTitles([song('a', 'Hit It', ''), song('b', 'hit it!', '')], [{ title: 'Brand New', tracks: [] }, { title: 'Hit It', tracks: [] }]), ['Hit It', 'Brand New']);
});
