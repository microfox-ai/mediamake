import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFound, checkPairs, evidenceOf, findPrompt, sawLink, siteOf, spendOf, syncCost, syncModel, tokenWeight, type FindAsk } from './link-claude';
import { platformById } from './platforms';

const ask: FindAsk = { platform: platformById('tidal')!, url: 'https://tidal.com/browse/artist/12345', artist: 'Get into Zone', titles: ['Hit It', 'Maps On Fire'] };

test('the site Claude is kept to', () => {
  assert.equal(siteOf('https://listen.tidal.com/artist/1'), 'tidal.com');
  assert.equal(siteOf('https://music.amazon.co.uk/artists/B0FTZJTVCS'), 'amazon.co.uk');
  assert.equal(siteOf('https://www.boomplay.com/artists/1'), 'boomplay.com');
});

test('the prompt names the platform, the artist page and the songs that lack a link', () => {
  const prompt = findPrompt(ask);
  assert.match(prompt, /Platform: Tidal \(its site: tidal\.com\)/);
  assert.match(prompt, /Artist's page: https:\/\/tidal\.com\/browse\/artist\/12345/);
  assert.match(prompt, /Songs without a link there \(2\):\n- Hit It\n- Maps On Fire/);
});

const results = [
  { type: 'text', text: 'I will fetch https://tidal.com/browse/track/999' },
  { type: 'server_tool_use', name: 'web_search', input: { query: 'Get into Zone Hit It' } },
  { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://tidal.com/browse/track/111', title: 'Hit It - Get into Zone', encrypted_content: 'https://tidal.com/browse/track/555' }] },
  { type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url: 'https://tidal.com/browse/artist/12345', content: { type: 'document', source: { type: 'text', data: '<a href="/browse/album/222">Maps On Fire</a> <a href="/browse/track/3">Short</a>' } } } },
];

test('what Claude read is what a link is checked against: the tools’ results, never its own words', () => {
  const evidence = evidenceOf(results);
  assert.ok(sawLink(evidence, 'https://tidal.com/browse/track/111'));
  assert.ok(sawLink(evidence, 'https://tidal.com/browse/track/111/'));
  // a path on a page fetched from that site counts
  assert.ok(sawLink(evidence, 'https://tidal.com/browse/album/222'));
  // a link Claude only wrote, one inside sealed content, and a made-up one do not
  assert.ok(!sawLink(evidence, 'https://tidal.com/browse/track/999'));
  assert.ok(!sawLink(evidence, 'https://tidal.com/browse/track/555'));
  assert.ok(!sawLink(evidence, 'https://tidal.com/browse/track/424242'));
  // the start of a longer address is not that address
  assert.ok(!sawLink(evidence, 'https://tidal.com/browse/track/11'));
  assert.ok(!sawLink(evidence, 'https://tidal.com/browse'));
  assert.ok(!sawLink(evidence, 'not a link'));
  // a link that names its song in the query or after #/ needs that part
  const pages = evidenceOf([{ type: 'web_search_tool_result', content: [{ url: 'https://music.apple.com/us/album/x/10?uo=4&i=12' }, { url: 'https://music.163.com/#/song?id=77' }] }]);
  assert.ok(sawLink(pages, 'https://music.apple.com/us/album/x/10?i=12&app=itunes'));
  assert.ok(!sawLink(pages, 'https://music.apple.com/us/album/x/10?i=1'));
  assert.ok(sawLink(pages, 'https://music.163.com/#/song?id=77'));
  assert.ok(!sawLink(pages, 'https://music.163.com/#/song?id=7'));
  assert.ok(!sawLink(pages, 'https://music.163.com/#/album?id=77'));
  // QQ Music names its song in ?songid= or ?songmid=
  const qq = evidenceOf([{ type: 'web_search_tool_result', content: [{ url: 'https://c.y.qq.com/v8/playsong.html?songid=200369396&songtype=0' }, { url: 'https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4GrtuK&ADTAG=x' }] }]);
  assert.ok(sawLink(qq, 'https://c.y.qq.com/v8/playsong.html?songid=200369396'));
  assert.ok(!sawLink(qq, 'https://c.y.qq.com/v8/playsong.html?songid=200369397'));
  assert.ok(sawLink(qq, 'https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4GrtuK'));
  assert.ok(!sawLink(qq, 'https://i.y.qq.com/v8/playsong.html?songmid=0044ilPc4Grtu'));
});

test('what Claude reports is kept only when it is a song page of the platform that it saw', () => {
  const found = checkFound(
    {
      songs: [
        { title: ' Hit  It ', url: 'https://tidal.com/browse/track/111' },
        { title: 'Hit It again', url: 'https://tidal.com/browse/track/111' },
        { title: 'Maps On Fire', url: 'https://tidal.com/browse/album/222' },
        { title: 'Built From A Pattern', url: 'https://tidal.com/browse/track/424242' },
        { title: 'The Artist Page', url: 'https://tidal.com/browse/artist/12345' },
        { title: 'Another Site', url: 'https://open.spotify.com/track/1LIYuuqD6lj9aQQqIZgoUm' },
        { title: '', url: 'https://tidal.com/browse/track/111' },
        { url: 5 },
      ],
    },
    ask,
    evidenceOf(results),
  );
  assert.deepEqual(found.tracks, [
    { platform: 'tidal', title: 'Hit It', url: 'https://tidal.com/browse/track/111', artist: 'Get into Zone', linkOnly: true },
    { platform: 'tidal', title: 'Maps On Fire', url: 'https://tidal.com/browse/album/222', artist: 'Get into Zone', linkOnly: true },
  ]);
  assert.equal(found.dropped, 3);
  assert.deepEqual(checkFound(null, ask, ''), { tracks: [], dropped: 0 });
});

test('Claude’s title pairs: only a title that was asked and a record that was offered, each record once', () => {
  const match = { found: ['Nakama (仲間)', 'Hit It!!', 'Echo'], records: [{ id: 'nakama', title: 'Nakama!' }, { id: 'hit-it', title: 'Hit It' }] };
  assert.deepEqual(checkPairs({ pairs: [{ found: 'Nakama (仲間)', record: 'nakama' }, { found: 'Hit It!!', record: 'nakama' }, { found: 'Echo', record: null }, { found: 'Made Up', record: 'hit-it' }, { found: 'Echo', record: 'not-offered' }] }, match), { 'Nakama (仲間)': 'nakama' });
  assert.deepEqual(checkPairs(null, match), {});
});

test('what a sync’s Claude calls cost: tokens at the fill’s prices, and the web searches', () => {
  assert.equal(syncCost({ tokensIn: 1_000_000, tokensOut: 100_000, searches: 10 }, { fillPerMillionTokensIn: 4, fillPerMillionTokensOut: 20 }), 6.1);
  // cached input is counted at its price: a quarter more to write, a tenth to read
  assert.deepEqual(spendOf({ input_tokens: 1000, cache_creation_input_tokens: 8000, cache_read_input_tokens: 50_000, output_tokens: 700, server_tool_use: { web_search_requests: 3 } }), { tokensIn: 16_000, tokensOut: 700, searches: 3 });
  assert.deepEqual(spendOf({ input_tokens: 12, output_tokens: 5 }), { tokensIn: 12, tokensOut: 5, searches: 0 });
  // Claude Opus 5.5 reads its cache at a twentieth
  assert.deepEqual(spendOf({ input_tokens: 1000, cache_read_input_tokens: 50_000, output_tokens: 700 }, 'claude-opus-5-5'), { tokensIn: 3500, tokensOut: 700, searches: 0 });
  // a cheaper model's tokens count as the share of one they cost: Claude Haiku 5.5's a fortieth, an eighth once a call passes 100,000 tokens
  assert.equal(tokenWeight('claude-haiku-5-5', 40_000), 0.025);
  assert.equal(tokenWeight('claude-haiku-5-5-20261015', 100_001), 0.125);
  assert.equal(tokenWeight('claude-opus-5-5', 40_000), 1);
  assert.equal(tokenWeight('some-other-model', 40_000), 1);
  const small = spendOf({ input_tokens: 10, cache_creation_input_tokens: 21_585, cache_read_input_tokens: 25_504, output_tokens: 1167, server_tool_use: { web_search_requests: 2 } }, 'claude-haiku-5-5');
  assert.deepEqual(small, { tokensIn: 739, tokensOut: 29, searches: 2 });
  // that read: 2 searches at a cent, and a third of a cent of tokens
  assert.equal(Math.round(syncCost(small, { fillPerMillionTokensIn: 4, fillPerMillionTokensOut: 20 }) * 1000), 24);
  assert.deepEqual(spendOf({ input_tokens: 90_000, cache_read_input_tokens: 20_000, output_tokens: 800 }, 'claude-haiku-5-5'), { tokensIn: 11_500, tokensOut: 100, searches: 0 });
});

test('a read is done by the small model and a title comparison by the large one, unless one is set for both', () => {
  const set = process.env.LIBRARY_SYNC_MODEL;
  delete process.env.LIBRARY_SYNC_MODEL;
  assert.equal(syncModel('read'), 'claude-haiku-5-5');
  assert.equal(syncModel('match'), 'claude-opus-5-5');
  process.env.LIBRARY_SYNC_MODEL = ' claude-sonnet-5-5 ';
  assert.equal(syncModel('read'), 'claude-sonnet-5-5');
  assert.equal(syncModel('match'), 'claude-sonnet-5-5');
  if (set === undefined) delete process.env.LIBRARY_SYNC_MODEL;
  else process.env.LIBRARY_SYNC_MODEL = set;
});
