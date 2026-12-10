import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyConfig, cleanConfig, configAsk, configFieldsOf, configMedia, configText, CONFIG_FIELDS } from './config';
import { TEMPLATES, upgradeTemplate } from './templates';
import { canAdminister, canWrite } from '@/lib/editor/project-access';
import type { Template } from './index';

const SONGS = TEMPLATES.songs;
const SHA = 'a'.repeat(64);

test('every template has config fields: Songs its own, the others the common ones', () => {
  assert.deepEqual(
    configFieldsOf(SONGS).map(f => f.key),
    ['artistName', 'artistDescription', 'artistPhoto', 'distrokidArtist', 'artistLinks', 'socialLinks', 'label', 'language', 'genres'],
  );
  assert.equal(configFieldsOf(TEMPLATES['anime-art']), CONFIG_FIELDS);
});

test('an older songs collection gets the config fields when it is read', () => {
  const stored: Template = { ...SONGS, version: 4, config: undefined };
  assert.equal(upgradeTemplate(stored).config?.length, SONGS.config!.length);
});

test('a config save is cleaned like an entry: links, media, extra keys and cleared ones', () => {
  const cleaned = cleanConfig(SONGS, {
    artistName: ' Get Into Zone ',
    artistLinks: { Spotify: 'https://open.spotify.com/artist/1', 'Apple Music': 'https://music.apple.com/artist/2' },
    artistPhoto: { sha256: SHA.toUpperCase(), name: 'artist.jpg' },
    pressKit: 'https://example.com/kit',
    language: null,
  });
  assert.equal(cleaned.fields.artistName, 'Get Into Zone');
  assert.deepEqual(cleaned.fields.artistLinks, [
    { platform: 'Spotify', url: 'https://open.spotify.com/artist/1' },
    { platform: 'Apple Music', url: 'https://music.apple.com/artist/2' },
  ]);
  assert.deepEqual(cleaned.fields.artistPhoto, { sha256: SHA, name: 'artist.jpg' });
  assert.deepEqual(cleaned.extra, { pressKit: 'https://example.com/kit' });
  assert.deepEqual(cleaned.cleared, ['language']);
  assert.deepEqual(configMedia(SONGS, cleaned.fields), [['artistPhoto', { sha256: SHA, name: 'artist.jpg' }]]);
});

test('a media value is a stored file or an https link, nothing else', () => {
  assert.deepEqual(cleanConfig(SONGS, { artistPhoto: 'https://cdn.example.com/a/photo.png?x=1' }).fields.artistPhoto, { url: 'https://cdn.example.com/a/photo.png?x=1', name: 'photo.png' });
  const bad = cleanConfig(SONGS, { artistPhoto: 'http://insecure.example.com/p.png' });
  assert.equal(bad.fields.artistPhoto, undefined);
  assert.match(bad.warnings[0], /https/);
});

test('applying a config keeps what was not sent, records the change and refuses a stale rev', () => {
  const first = applyConfig(undefined, cleanConfig(SONGS, { artistName: 'Zone', label: 'Zone Records' }), 'ana', '2026-12-06T00:00:00Z');
  assert.ok(!('error' in first));
  assert.equal(first.config.rev, 1);
  const second = applyConfig(first.config, cleanConfig(SONGS, { label: null, artistName: 'Zone' }), 'ana', '2026-12-06T01:00:00Z', 1);
  assert.ok(!('error' in second));
  assert.deepEqual(second.config.fields, { artistName: 'Zone' });
  assert.deepEqual(second.changes, [{ what: 'label', from: 'Zone Records' }]);
  assert.equal(second.config.history.length, 2);
  const stale = applyConfig(second.config, cleanConfig(SONGS, { artistName: 'Other' }), 'ben', '2026-12-06T02:00:00Z', 1);
  assert.ok('error' in stale && stale.status === 409);
  const nothing = applyConfig(second.config, cleanConfig(SONGS, { artistName: 'Zone' }), 'ana', '2026-12-06T03:00:00Z');
  assert.ok(!('error' in nothing) && nothing.changes.length === 0 && nothing.config.rev === 2);
});

test('the question before a save names the collection, the space and each change', () => {
  const result = applyConfig(undefined, cleanConfig(SONGS, { artistName: 'Zone', artistLinks: [{ platform: 'Spotify', url: 'https://open.spotify.com/artist/1' }] }), 'ana', '2026-12-06T00:00:00Z');
  assert.ok(!('error' in result));
  assert.equal(
    configAsk({ collection: 'Songs', space: 'Get Into Zone', template: SONGS, changes: result.changes }),
    'Change the config of the Songs collection of the Get Into Zone space (cloud)?\nArtist name: (empty) → Zone\nArtist store links: (empty) → Spotify https://open.spotify.com/artist/1',
  );
});

test('the guide carries the config for whoever fills an entry', () => {
  assert.equal(configText(SONGS, undefined), '');
  const result = applyConfig(undefined, cleanConfig(SONGS, { artistName: 'Zone', genres: ['Pop', 'Anime'] }), 'ana', '2026-12-06T00:00:00Z');
  assert.ok(!('error' in result));
  const text = configText(SONGS, result.config);
  assert.match(text, /## This collection’s config/);
  assert.match(text, /- Artist name \(`artistName`\): Zone/);
  assert.match(text, /- Genres \(`genres`\): Pop, Anime/);
});

test('admins change the config, editors only entries', () => {
  assert.equal(canAdminister('owner'), true);
  assert.equal(canAdminister('admin'), true);
  assert.equal(canAdminister('editor'), false);
  assert.equal(canAdminister('viewer'), false);
  assert.equal(canWrite('admin'), true);
});
