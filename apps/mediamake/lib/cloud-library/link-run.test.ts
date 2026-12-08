import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUsage, costOf, emptySum, type StoreLink } from './index';
import type { FindAsk } from './link-claude';
import { ReadError, type ReadIo } from './link-readers';
import { CLAUDE_LATER, onlyNew } from './link-auto';
import { HYPERFOLLOW_PAGES, allowedLink, applyPlan, buildPlan, countFound, fillFromHyperfollow, hyperfollowWanted, readAll, readPlatform, setupOf, songLite, syncRecord, titlesLacking, type RunDeps } from './link-run';
import { gather, matchSongs, type PlatformTrack, type SongLite } from './link-sync';

const config = (artistLinks: StoreLink[], more: Record<string, unknown> = {}) => ({ config: { fields: { artistName: 'Get into Zone', artistLinks, ...more }, extra: {}, rev: 1, updatedAt: '', updatedBy: '', history: [] }, learned: { platform: { Spotify: 30, Amazon: 3, 'Apple Music': 30 } } }) as Parameters<typeof setupOf>[0];
const LINKS: StoreLink[] = [
  { platform: 'Spotify', url: `https://open.spotify.com/artist/${'a'.repeat(22)}` },
  { platform: 'Deezer', url: 'https://www.deezer.com/artist/7' },
  { platform: 'Amazon Music', url: 'https://music.amazon.com/artists/B0FTZJTVCS/get-into-zone' },
  { platform: 'Tidal', url: 'https://tidal.com/browse/artist/12345' },
  { platform: 'Instagram', url: 'https://www.instagram.com/getintozone' },
];
const song = (slug: string, title: string, isrc = '', links: StoreLink[] = []): SongLite => ({ slug, title, ...(isrc && { isrc }), links });
const dz = (title: string, id: number, isrc: string, more: Partial<PlatformTrack> = {}): PlatformTrack => ({ platform: 'deezer', title, url: `https://www.deezer.com/track/${id}`, isrc, single: true, ...more });

/** Deezer's API, answering with two singles. */
const deezerNet = (status = 200): ReadIo => ({
  fetch: (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (status !== 200) return new Response('', { status });
    if (url.includes('/artist/7/albums')) return Response.json({ data: [{ id: 1, title: 'Hit It', link: 'https://www.deezer.com/album/1' }, { id: 2, title: 'Brand New', link: 'https://www.deezer.com/album/2' }] });
    if (url.includes('/album/1/tracks')) return Response.json({ data: [{ id: 11, title: 'Hit It', link: 'https://www.deezer.com/track/11', isrc: 'QZK6K2600001', artist: { id: 7 } }] });
    return Response.json({ data: [{ id: 21, title: 'Brand New', link: 'https://www.deezer.com/track/21', isrc: 'QZK6K2600002', artist: { id: 7 } }] });
  }) as typeof fetch,
});
const noNet: ReadIo = { fetch: (async () => new Response('', { status: 500 })) as typeof fetch, page: async () => ({ status: 302, text: '' }) };

test('what a collection lists: its config’s artist links, the artist, and the spellings its songs use', () => {
  const setup = setupOf(config(LINKS, { distrokidArtist: 'GetIntoZone' }));
  assert.deepEqual(setup.listed.map(item => [item.platform.id, !!item.problem]), [['spotify', false], ['deezer', false], ['amazon-music', false], ['tidal', false], ['instagram', true]]);
  assert.equal(setup.artist, 'Get into Zone');
  assert.equal(setup.distrokidArtist, 'GetIntoZone');
  // the songs call it Amazon, so a new link is saved as Amazon
  assert.deepEqual(setup.names, { spotify: 'Spotify', deezer: 'Deezer', 'amazon-music': 'Amazon', tidal: 'Tidal', instagram: 'Instagram' });
  assert.equal(setupOf(config(LINKS)).distrokidArtist, 'Get into Zone');
  assert.deepEqual(setupOf({ learned: {} }).listed, []);
  const allowed = allowedLink(setup);
  assert.ok(allowed({ platform: 'Amazon', url: 'https://music.amazon.com/albums/B0ABCDEFGH' }));
  assert.ok(!allowed({ platform: 'Amazon', url: 'https://evil.test/albums/B0ABCDEFGH' }));
  assert.ok(!allowed({ platform: 'Apple Music', url: 'https://music.apple.com/us/album/x/1' }));
  assert.deepEqual(songLite({ slug: 'a', title: 'A', fields: { isrc: 'qzk6k2600001', storeLinks: [{ platform: 'Spotify', url: 'https://x.test' }, { platform: 5 }] as unknown as string[], titleOriginal: ' ' } }), { slug: 'a', title: 'A', isrc: 'QZK6K2600001', links: [{ platform: 'Spotify', url: 'https://x.test' }] });
});

test('Claude is asked only for the songs that have no link on the platform', () => {
  const entries = [song('a', 'Hit It', '', [{ platform: 'Tidal', url: 'https://tidal.com/browse/track/1' }]), song('b', 'Maps On Fire'), song('c', 'Nakama!')];
  const asIs = <T,>(list: T[]) => list;
  assert.deepEqual(titlesLacking('tidal', entries, ['Brand New', 'hit it', 'maps on fire', 'Brand  New'], asIs), ['Maps On Fire', 'Nakama!', 'Brand New']);
  assert.deepEqual(titlesLacking('tidal', [entries[0]]), []);
  // one read reaches only the first titles, so the order changes from sync to sync: the records still come before the new songs
  const turned = <T,>(list: T[]) => [...list].reverse();
  assert.deepEqual(titlesLacking('tidal', entries, ['Brand New', 'Do Or Die'], turned), ['Nakama!', 'Maps On Fire', 'Do Or Die', 'Brand New']);
  const mixed = titlesLacking('tidal', entries, ['Brand New', 'Do Or Die']);
  assert.deepEqual([...mixed.slice(0, 2)].sort(), ['Maps On Fire', 'Nakama!']);
  assert.deepEqual([...mixed.slice(2)].sort(), ['Brand New', 'Do Or Die']);
});

test('a platform with a public door is read by code, and needs no Claude', async () => {
  const [, deezer] = setupOf(config(LINKS)).listed;
  const read = await readPlatform(deezer, { artist: 'Get into Zone', entries: [] }, { io: deezerNet() });
  assert.equal(read.by, 'code');
  assert.deepEqual(read.tracks.map(track => track.title), ['Hit It', 'Brand New']);
  assert.equal(read.error, undefined);
});

test('a platform without one is read by Claude, when it is set up and a song lacks its link', async () => {
  const setup = setupOf(config(LINKS));
  const tidal = setup.listed[3];
  const entries = [song('hit-it', 'Hit It')];
  const asked: FindAsk[] = [];
  const find: RunDeps['find'] = async ask => (asked.push(ask), { tracks: [{ platform: 'tidal', title: 'Hit It', url: 'https://tidal.com/browse/track/111', linkOnly: true }], dropped: 2, model: 'claude-opus-5-5', spend: { tokensIn: 1000, tokensOut: 100, searches: 3 } });
  const read = await readPlatform(tidal, { artist: setup.artist, entries, titles: ['Brand New'] }, { io: noNet, find });
  assert.equal(read.by, 'claude');
  assert.equal(read.tracks.length, 1);
  assert.deepEqual(read.spend, { tokensIn: 1000, tokensOut: 100, searches: 3 });
  assert.match(read.note!, /2 links Claude gave were left out/);
  assert.deepEqual(asked[0].titles, ['Hit It', 'Brand New']);
  assert.equal(asked[0].url, 'https://tidal.com/browse/artist/12345');
  // not set up: said, and nothing is asked
  const off = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet });
  assert.match(off.error!, /not set up on this deployment \(ANTHROPIC_API_KEY\)/);
  const spent = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet, claudeOff: 'You have used this month’s syncing with Claude.' });
  assert.equal(spent.error, 'You have used this month’s syncing with Claude.');
  // every song has its link there: Claude is not asked, and nothing is spent
  const full = await readPlatform(tidal, { artist: setup.artist, entries: [song('hit-it', 'Hit It', '', [{ platform: 'Tidal', url: 'https://tidal.com/browse/track/1' }])] }, { io: noNet, find: async () => assert.fail('asked') });
  assert.equal(full.note, 'Every song here already has its link');
  // Claude failing is an answer, not a crash
  const down = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet, find: async () => Promise.reject(Object.assign(new Error('rate'), { status: 429 })) });
  assert.match(down.error!, /busy or out of credit/);
  const refused = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet, find: async () => Promise.reject(Object.assign(new Error('no'), { spend: { tokensIn: 5, tokensOut: 1, searches: 0 } })) });
  assert.equal(refused.error, 'Claude declined to read it');
  assert.deepEqual(refused.spend, { tokensIn: 5, tokensOut: 1, searches: 0 });
  // a site closed to Claude's web search is said so, not shown as a broken request
  const shut = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet, find: async () => Promise.reject(Object.assign(new Error('400 The following domains are not accessible to our user agent: [\'tidal.com\']'), { status: 400 })) });
  assert.equal(shut.error, 'Tidal keeps Claude’s web search out: its links are added by hand');
  const bad = await readPlatform(tidal, { artist: setup.artist, entries }, { io: noNet, find: async () => Promise.reject(Object.assign(new Error('400 bad'), { status: 400 })) });
  assert.equal(bad.error, 'Claude could not read it (400)');
});

test('a platform closed to servers and to web search is not read, and Claude is never asked', async () => {
  const setup = setupOf(config([
    { platform: 'Boomplay', url: 'https://www.boomplay.com/artists/123' },
    { platform: 'TikTok', url: 'https://www.tiktok.com/@getintozone' },
  ]));
  for (const listed of setup.listed) {
    const read = await readPlatform(listed, { artist: setup.artist, entries: [song('hit-it', 'Hit It')] }, { io: noNet, find: async () => assert.fail('asked') });
    assert.equal(read.by, 'none');
    assert.match(read.error!, /its links are added by hand/);
  }
  // a link someone adds by hand is still known as that platform's song page
  const allowed = allowedLink(setup);
  assert.ok(allowed({ platform: 'Boomplay', url: 'https://www.boomplay.com/songs/55' }));
  assert.ok(allowed({ platform: 'TikTok', url: 'https://www.tiktok.com/music/Hit-It-7300000000000000000' }));
});

test('a platform that turns the code away falls back to Claude, and one with no song pages is not read', async () => {
  const setup = setupOf(config(LINKS));
  const entries = [song('hit-it', 'Hit It')];
  const fell = await readPlatform(setup.listed[1], { artist: setup.artist, entries }, { io: deezerNet(403), find: async () => ({ tracks: [{ platform: 'deezer', title: 'Hit It', url: 'https://www.deezer.com/track/11', linkOnly: true }], dropped: 0, model: 'm', spend: { tokensIn: 1, tokensOut: 1, searches: 1 } }) });
  assert.equal(fell.by, 'claude');
  assert.match(fell.note!, /api\.deezer\.com answered 403, so Claude read it/);
  const alone = await readPlatform(setup.listed[1], { artist: setup.artist, entries }, { io: deezerNet(403) });
  assert.match(alone.error!, /api\.deezer\.com answered 403\. Claude reads this platform, and it is not set up/);
  const none = await readPlatform(setup.listed[4], { artist: setup.artist, entries }, { io: noNet });
  assert.equal(none.by, 'none');
  assert.match(none.error!, /no public page for a song/);
});

const hyperfollowPage = (title: string, links: [string, string][]) => `<meta property="og:title" content="${title} by Get into Zone">${links.map(([store, url]) => `<a onclick="x({store_label:'${store}'});" href="${url}">x</a>`).join('')}`;

test('HyperFollow fills the gaps of the stores it shows: records first, a song of a longer release by its release', async () => {
  const setup = setupOf(config(LINKS));
  const entries = [song('hit-it', 'Hit It', 'QZK6K2600001', [{ platform: 'Spotify', url: 'https://open.spotify.com/album/1111111111111111111111' }]), song('maps', 'Maps On Fire')];
  const matched = matchSongs(entries, gather([dz('Hit It', 11, 'QZK6K2600001'), dz('Brand New', 21, 'QZK6K2600002'), dz('Album Track', 31, 'QZK6K2600003', { single: false, album: 'The Album' }), dz('The Album', 32, 'QZK6K2600004', { single: false, album: 'The Album' })]));
  const wanted = hyperfollowWanted(setup.listed, entries, matched, list => list);
  // Hit It has its Spotify and Deezer links; the two album tracks are asked for once, as their release
  assert.deepEqual(wanted, [{ title: 'Maps On Fire', lacks: ['spotify', 'deezer'] }, { title: 'The Album', lacks: ['spotify'], album: true }, { title: 'Brand New', lacks: ['spotify'] }]);
  assert.deepEqual(hyperfollowWanted(setupOf(config([LINKS[3]])).listed, entries, matched), []);

  const asked: string[] = [];
  const album = 'b'.repeat(22);
  const state = { entities: { items: { [`spotify:album:${album}`]: { name: 'The Album', tracksV2: { totalCount: 2, items: [{ track: { uri: `spotify:track:${'c'.repeat(22)}`, name: 'Album Track' } }, { track: { uri: `spotify:track:${'d'.repeat(22)}`, name: 'The Album' } }] } } } } };
  const io: ReadIo = {
    fetch: (async () => new Response(`<script id="initialState" type="text/plain">${Buffer.from(JSON.stringify(state)).toString('base64')}</script>`)) as typeof fetch,
    page: async url => {
      asked.push(url.split('/').pop()!);
      if (url.endsWith('/maps-on-fire')) return { status: 200, text: hyperfollowPage('Maps On Fire', [['Spotify', 'https://open.spotify.com/album/2222222222222222222222'], ['Deezer', 'https://www.deezer.com/album/5'], ['Apple Music', 'https://music.apple.com/us/album/x/1'], ['Spotify', 'https://open.spotify.com/artist/2222222222222222222222']]) };
      if (url.endsWith('/the-album')) return { status: 200, text: hyperfollowPage('The Album', [['Spotify', `https://open.spotify.com/album/${album}`]]) };
      return { status: 302, text: '' };
    },
  };
  const filled = await fillFromHyperfollow('Get into Zone', wanted, io, { pool: 1 });
  assert.deepEqual(asked, ['maps-on-fire', 'the-album', 'brand-new']);
  assert.deepEqual({ asked: filled.asked, pages: filled.pages, note: filled.note }, { asked: 3, pages: 2, note: undefined });
  assert.deepEqual(filled.tracks.map(track => [track.platform, track.title, track.url, !!track.linkOnly]), [
    ['spotify', 'Maps On Fire', 'https://open.spotify.com/album/2222222222222222222222', true],
    ['deezer', 'Maps On Fire', 'https://www.deezer.com/album/5', true],
    // the release's own Spotify page gives each of its songs its own page
    ['spotify', 'Album Track', `https://open.spotify.com/track/${'c'.repeat(22)}`, false],
    ['spotify', 'The Album', `https://open.spotify.com/track/${'d'.repeat(22)}`, false],
    ['spotify', 'The Album', `https://open.spotify.com/album/${album}`, true],
  ]);
});

test('HyperFollow is asked no more than DistroKid answers in a row, and stops when told to slow down', async () => {
  const many = Array.from({ length: 60 }, (_, index) => ({ title: `Song ${index}`, lacks: ['spotify'] }));
  let calls = 0;
  const steady = await fillFromHyperfollow('Get into Zone', many, { fetch, page: async () => (calls++, { status: 302, text: '' }) });
  assert.equal(calls, HYPERFOLLOW_PAGES);
  assert.match(steady.note!, /15 more releases are looked up by the next sync/);
  calls = 0;
  const slowed = await fillFromHyperfollow('Get into Zone', many, { fetch, page: async url => (calls++, calls > 4 ? { status: 483, text: '' } : { status: 200, text: hyperfollowPage(`Song ${url.split('-').pop()}`, [['Spotify', 'https://open.spotify.com/album/2222222222222222222222']]) }) }, { pool: 1 });
  assert.equal(calls, 5);
  assert.equal(slowed.pages, 4);
  assert.match(slowed.note!, /gave the links of 4 releases: 56 more releases are looked up by the next sync/);
  const shut = await fillFromHyperfollow('Get into Zone', many, { fetch, page: async () => ({ status: 403, text: '' }) }, { pool: 1 });
  assert.match(shut.note!, /could not be read \(distrokid\.com answered 403\)/);
  assert.deepEqual(await fillFromHyperfollow('', many, { fetch }), { tracks: [], asked: 0, pages: 0 });
});

test('the plan of a whole sync, with Claude pairing a title spelled another way', async () => {
  const setup = setupOf(config([LINKS[1], LINKS[3]]));
  const entries = [song('hit-it', 'Hit It', 'QZK6K2600001'), song('nakama', 'Nakama!')];
  const tracks: PlatformTrack[] = [dz('Hit It', 11, 'QZK6K2600001'), dz('Brand New', 21, 'QZK6K2600002'), { platform: 'deezer', title: 'Nakama (仲間)', url: 'https://www.deezer.com/track/31', single: true }, { platform: 'tidal', title: 'Hit It', url: 'https://tidal.com/browse/track/111', linkOnly: true }];
  assert.deepEqual(countFound(tracks), { deezer: 3, tidal: 1 });
  const planned = await buildPlan({ setup, entries, tracks, where: { collection: 'Songs', space: 'Get into Zone' } }, { io: noNet, match: async ask => (assert.deepEqual(ask, { found: ['Brand New', 'Nakama (仲間)'], records: [{ id: 'nakama', title: 'Nakama!' }] }), { pairs: { 'Nakama (仲間)': 'nakama' }, model: 'm', spend: { tokensIn: 300, tokensOut: 20, searches: 0 } }) });
  assert.equal(planned.ask, 'Add 3 store links to 2 songs and 1 new song to the Songs collection of the Get into Zone space (cloud)?');
  assert.deepEqual(planned.plan.changes.map(change => [change.slug, change.add.map(link => link.platform)]), [['hit-it', ['Deezer', 'Tidal']], ['nakama', ['Deezer']]]);
  assert.deepEqual(planned.plan.songs.map(item => item.title), ['Brand New']);
  assert.deepEqual(planned.plan.counts, { deezer: { found: 3, links: 2, songs: 1 }, tidal: { found: 1, links: 1, songs: 0 } });
  assert.match(planned.plan.notes.join('\n'), /1 song matched a record that spells the title another way/);
  assert.deepEqual(planned.spend, { tokensIn: 300, tokensOut: 20, searches: 0 });
  assert.equal(planned.nothing, false);
  // without Claude the same song shows as a new one; with every ISRC known Claude is not asked
  const plain = await buildPlan({ setup, entries, tracks, where: { collection: 'Songs', space: 'Get into Zone' } }, { io: noNet });
  assert.deepEqual(plain.plan.songs.map(item => item.title), ['Brand New', 'Nakama (仲間)']);
  const sure = await buildPlan({ setup, entries: [entries[0]], tracks: tracks.slice(0, 2), where: { collection: 'Songs', space: 'Get into Zone' } }, { io: noNet, match: async () => assert.fail('asked') });
  assert.equal(sure.spend, undefined);
  const same = await buildPlan({ setup, entries: [song('hit-it', 'Hit It', 'QZK6K2600001', [{ platform: 'Deezer', url: 'https://www.deezer.com/album/1' }])], tracks: [tracks[0]], where: { collection: 'Songs', space: 'Get into Zone' } }, { io: noNet });
  assert.equal(same.nothing, true);
  assert.match(same.ask, /^Nothing new/);
});

test('saving a plan: each record as it stands now, and never a second record of one song', async () => {
  const store: SongLite[] = [song('hit-it', 'Hit It', 'QZK6K2600001', [{ platform: 'Spotify', url: 'https://open.spotify.com/album/1111111111111111111111' }, { platform: 'Deezer', url: 'https://www.deezer.com/album/1' }]), song('arrived', 'Brand New', 'QZK6K2600002'), song('other-take', 'Echo', 'QZK6K2609999'), song('locked', 'Locked')];
  const saves: { slug?: string; fields: Record<string, unknown> }[] = [];
  const deezer = (id: number): StoreLink => ({ platform: 'Deezer', url: `https://www.deezer.com/track/${id}` });
  const tidal = (id: number): StoreLink => ({ platform: 'Tidal', url: `https://tidal.com/browse/track/${id}` });
  const applied = await applyPlan(
    {
      changes: [{ slug: 'hit-it', title: 'Hit It', add: [deezer(11), tidal(1)] }, { slug: 'gone', title: 'Gone', add: [tidal(2)] }, { slug: 'locked', title: 'Locked', add: [tidal(3)] }],
      songs: [
        { title: 'Brand New', links: [deezer(21)], fields: { title: 'Brand New', isrc: 'QZK6K2600002', storeLinks: [deezer(21)] } },
        { title: 'Echo', links: [deezer(41)], fields: { title: 'Echo', isrc: 'QZK6K2600004', storeLinks: [deezer(41)] } },
        { title: 'Really New', links: [deezer(51)], fields: { title: 'Really New', use: 'Released', storeLinks: [deezer(51)] } },
        { title: 'really new!', links: [tidal(5)], fields: { title: 'really new!', storeLinks: [tidal(5)] } },
      ],
    },
    { songs: async () => store, save: async ask => (saves.push(ask), ask.slug === 'locked' ? { error: 'It keeps changing: read it again, then save' } : { slug: ask.slug ?? 'really-new', changed: true }) },
  );
  assert.deepEqual(saves, [
    // Deezer was added since the plan was made: only Tidal is new
    { slug: 'hit-it', fields: { storeLinks: [{ platform: 'Spotify', url: 'https://open.spotify.com/album/1111111111111111111111' }, { platform: 'Deezer', url: 'https://www.deezer.com/album/1' }, tidal(1)] } },
    { slug: 'locked', fields: { storeLinks: [tidal(3)] } },
    // the new song became a record meanwhile: it gets the link, not a twin
    { slug: 'arrived', fields: { storeLinks: [deezer(21)] } },
    { fields: { title: 'Really New', use: 'Released', storeLinks: [deezer(51)] } },
    { slug: 'really-new', fields: { storeLinks: [deezer(51), tidal(5)] } },
  ]);
  assert.deepEqual(applied, { links: 3, songs: 1, isrcs: 0, failed: ['Gone: it is no longer in the collection', 'Locked: It keeps changing: read it again, then save', 'Echo: a song of that name is here under another ISRC'] });
});

test('what the collection keeps of a sync, and what its Claude calls count as', () => {
  const record = syncRecord([{ platform: 'deezer', name: 'Deezer', by: 'code' }, { platform: 'tidal', name: 'Tidal', by: 'claude', error: 'Claude declined to read it' }, { platform: 'bad id!', name: 'x', by: 'code' }], { deezer: { found: 3, links: 2, songs: 1 } }, { links: 2, songs: 1 }, '2026-12-07T10:00:00.000Z');
  assert.deepEqual(record, { at: '2026-12-07T10:00:00.000Z', links: 2, songs: 1, platforms: { deezer: { name: 'Deezer', found: 3, by: 'code' }, tidal: { name: 'Tidal', found: 0, by: 'claude', error: 'Claude declined to read it' } } });
  const sum = addUsage(addUsage(emptySum(), { action: 'sync', tokensIn: 1_000_000, tokensOut: 100_000, webSearches: 10 }), { action: 'fill', tokensIn: 500_000, tokensOut: 0 });
  // counted apart from the fills, so one ceiling never eats the other
  assert.deepEqual({ syncs: sum.syncs, syncTokensIn: sum.syncTokensIn, webSearches: sum.webSearches, fills: sum.fills, tokensIn: sum.tokensIn }, { syncs: 1, syncTokensIn: 1_000_000, webSearches: 10, fills: 1, tokensIn: 500_000 });
  assert.equal(costOf(sum, { storagePerGbMonth: 0, downloadPerGb: 0, searchPer1000: 0, fillPerMillionTokensIn: 4, fillPerMillionTokensOut: 20 }), 8.1);
});

/* ---------- every step in one go, and a sync that runs by itself ---------- */

const NOW = Date.parse('2026-12-08T05:07:00Z');
/** Deezer's API with a day on each release: one out last week, one two years ago. */
const datedNet = (): ReadIo => ({
  fetch: (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/artist/7/albums')) return Response.json({ data: [{ id: 1, title: 'Hit It', link: 'https://www.deezer.com/album/1', release_date: '2024-11-02' }, { id: 2, title: 'Brand New', link: 'https://www.deezer.com/album/2', release_date: '2026-12-01' }, { id: 3, title: 'Old One', link: 'https://www.deezer.com/album/3', release_date: '2023-01-01' }] });
    if (url.includes('/album/1/tracks')) return Response.json({ data: [{ id: 11, title: 'Hit It', link: 'https://www.deezer.com/track/11', isrc: 'QZK6K2600001', artist: { id: 7 } }] });
    if (url.includes('/album/2/tracks')) return Response.json({ data: [{ id: 21, title: 'Brand New', link: 'https://www.deezer.com/track/21', isrc: 'QZK6K2600002', artist: { id: 7 } }] });
    return Response.json({ data: [{ id: 31, title: 'Old One', link: 'https://www.deezer.com/track/31', isrc: 'QZK6K2300003', artist: { id: 7 } }] });
  }) as typeof fetch,
  page: async () => ({ status: 302, text: '' }),
});
const budget = (dollars = 5) => {
  let left = dollars;
  const calls: number[] = [];
  return { left: () => left, calls, spent: async (spend?: { searches: number }) => void (spend && (calls.push(spend.searches), (left -= spend.searches * 0.01))) };
};
const where = { collection: 'Songs', space: 'Get into Zone' };

test('a record’s day is its release day, else the day it was made', () => {
  assert.equal(songLite({ slug: 'a', title: 'A', fields: { releaseDate: '2026-12-01' }, createdAt: '2026-11-01T10:00:00.000Z' }).since, '2026-12-01');
  assert.equal(songLite({ slug: 'a', title: 'A', fields: {}, createdAt: '2026-11-01T10:00:00.000Z' }).since, '2026-11-01');
  assert.equal(songLite({ slug: 'a', title: 'A', fields: { releaseDate: 'soon' } }).since, undefined);
});

test('a sync by itself asks Claude only for the new releases', () => {
  const entries = [{ ...song('hit-it', 'Hit It'), since: '2024-11-02' }, { ...song('brand-new', 'Brand New'), since: '2026-12-01' }];
  const same = <T>(list: T[]) => list;
  assert.deepEqual(titlesLacking('tidal', entries, ['Fresh One'], same), ['Hit It', 'Brand New', 'Fresh One']);
  assert.deepEqual(titlesLacking('tidal', entries, ['Fresh One'], same, onlyNew(NOW).entry), ['Brand New', 'Fresh One']);
  assert.deepEqual(titlesLacking('tidal', entries, [], same, () => false), []);
});

test('every step in one go: code first, then Claude for the songs that lack its link and the ones the others list', async () => {
  const setup = setupOf(config([LINKS[1], LINKS[3], LINKS[4]]));
  const entries = [song('hit-it', 'Hit It', 'QZK6K2600001')];
  const asked: FindAsk[] = [];
  const find: RunDeps['find'] = async ask => (asked.push(ask), { tracks: [{ platform: 'tidal', title: 'Hit It', url: 'https://tidal.com/browse/track/111', linkOnly: true }], dropped: 0, model: 'm', spend: { tokensIn: 10, tokensOut: 1, searches: 2 } });
  const money = budget();
  const { reads, planned } = await readAll({ setup, entries, where, until: Date.now() + 60_000, left: money.left, spent: money.spent }, { io: datedNet(), find, shuffle: list => list });
  assert.deepEqual(reads.map(read => [read.platform, read.by]), [['deezer', 'code'], ['instagram', 'none'], ['tidal', 'claude']]);
  assert.deepEqual(asked[0].titles, ['Hit It', 'Brand New', 'Old One']);
  assert.deepEqual(money.calls, [2]);
  assert.equal(planned.ask, 'Add 2 store links to 1 song and 2 new songs to the Songs collection of the Get into Zone space (cloud)?');
  // out of time, or the month used up: Claude's platforms say so and are not asked
  const late = await readAll({ setup, entries, where, until: Date.now() - 1, left: money.left, spent: money.spent }, { io: datedNet(), find: async () => assert.fail('asked') });
  assert.equal(late.reads.find(read => read.platform === 'tidal')!.error, 'Not reached this time: sync again for it');
  const broke = await readAll({ setup, entries, where, until: Date.now() + 60_000, left: () => 0, spent: money.spent }, { io: datedNet(), find: async () => assert.fail('asked'), match: async () => assert.fail('asked') });
  assert.equal(broke.reads.find(read => read.platform === 'tidal')!.error, 'This month’s syncing with Claude is used up');
});

test('a sync by itself: every missing link the code finds, new releases as new songs, older ones left for a person', async () => {
  const setup = setupOf(config([LINKS[1], LINKS[3]]));
  const entries = [{ ...song('hit-it', 'Hit It', 'QZK6K2600001'), since: '2024-11-02' }];
  const asked: FindAsk[] = [];
  const find: RunDeps['find'] = async ask => (asked.push(ask), { tracks: [{ platform: 'tidal', title: 'Brand New', url: 'https://tidal.com/browse/track/222', linkOnly: true }], dropped: 0, model: 'm', spend: { tokensIn: 10, tokensOut: 1, searches: 1 } });
  const money = budget();
  const { reads, planned } = await readAll({ setup, entries, where, until: Date.now() + 60_000, left: money.left, spent: money.spent, only: onlyNew(NOW) }, { io: datedNet(), find, match: async () => assert.fail('no title to compare'), shuffle: list => list });
  // Claude: not for the old record that lacks Tidal, not for the old song that is not here
  assert.deepEqual(asked.map(ask => ask.titles), [['Brand New']]);
  assert.deepEqual(reads.map(read => read.platform), ['deezer', 'tidal']);
  assert.deepEqual(planned.plan.changes.map(change => [change.slug, change.add.map(link => link.platform)]), [['hit-it', ['Deezer']]]);
  assert.deepEqual(planned.plan.songs.map(item => [item.title, item.fields.releaseDate, item.links.map(link => link.platform)]), [['Brand New', '2026-12-01', ['Deezer', 'Tidal']]]);
  assert.deepEqual(planned.plan.counts, { deezer: { found: 3, links: 1, songs: 1 }, tidal: { found: 1, links: 0, songs: 1 } });
  assert.match(planned.plan.notes.join('\n'), /1 song the platforms list is not here and not a new release: “Sync links” adds it/);
  assert.equal(planned.ask, 'Add 1 store link to 1 song and 1 new song to the Songs collection of the Get into Zone space (cloud)?');

  // on the days between, Claude is left out: its platforms say when, nothing is asked and nothing is spent
  const quiet = budget();
  const between = await readAll({ setup, entries, where, until: Date.now() + 60_000, left: quiet.left, spent: quiet.spent, only: onlyNew(NOW), claudeLater: CLAUDE_LATER }, { io: datedNet(), find: async () => assert.fail('asked'), match: async () => assert.fail('asked') });
  assert.deepEqual(between.reads.map(read => [read.platform, read.by, read.note, read.error]), [['deezer', 'code', undefined, undefined], ['tidal', 'claude', CLAUDE_LATER, undefined]]);
  assert.deepEqual(quiet.calls, []);
  assert.deepEqual(between.planned.plan.songs.map(item => item.links.map(link => link.platform)), [['Deezer']]);

  // nothing new anywhere: nothing to save, and Claude is never asked
  const full = [{ ...song('hit-it', 'Hit It', 'QZK6K2600001', [{ platform: 'Deezer', url: 'https://www.deezer.com/track/11' }]), since: '2024-11-02' }, { ...song('brand-new', 'Brand New', 'QZK6K2600002', [{ platform: 'Deezer', url: 'https://www.deezer.com/track/21' }, { platform: 'Tidal', url: 'https://tidal.com/browse/track/222' }]), since: '2026-12-01' }];
  const idle = await readAll({ setup, entries: full, where, until: Date.now() + 60_000, left: quiet.left, spent: quiet.spent, only: onlyNew(NOW) }, { io: datedNet(), find: async () => assert.fail('asked'), match: async () => assert.fail('asked') });
  assert.equal(idle.planned.nothing, true);
  assert.deepEqual(idle.planned.plan.songs, []);
});

test('a sync by itself asks HyperFollow for the new releases only', () => {
  const listed = setupOf(config(LINKS)).listed;
  const entries = [{ ...song('hit-it', 'Hit It'), since: '2024-11-02' }, { ...song('brand-new', 'Brand New'), since: '2026-12-01' }];
  const tracks: PlatformTrack[] = [dz('Fresh One', 41, 'QZK6K2600004', { releaseDate: '2026-12-05' }), dz('Old One', 31, 'QZK6K2300003', { releaseDate: '2023-01-01' })];
  const matched = matchSongs(entries, gather(tracks));
  const same = <T>(list: T[]) => list;
  assert.deepEqual(hyperfollowWanted(listed, entries, matched, same).map(item => item.title), ['Hit It', 'Brand New', 'Fresh One', 'Old One']);
  assert.deepEqual(hyperfollowWanted(listed, entries, matched, same, onlyNew(NOW)).map(item => item.title), ['Brand New', 'Fresh One']);
});

test('a reader’s own error is a ReadError', () => assert.ok(new ReadError('x') instanceof Error));
