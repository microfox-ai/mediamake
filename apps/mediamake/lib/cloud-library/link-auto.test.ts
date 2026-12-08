import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTO_EVERY, NEW_RELEASE_DAYS, autoAsk, autoDue, autoView, claudeDue, everyOf, isNewRelease, nextRun, onlyNew } from './link-auto';
import type { PlatformTrack } from './link-sync';

const at = (iso: string) => Date.parse(iso);
const NOW = at('2026-12-08T05:07:00Z');
const HOUR = 3_600_000;

test('the setting is off, every day or every week, and nothing else', () => {
  assert.deepEqual(AUTO_EVERY, ['day', 'week']);
  assert.equal(everyOf('day'), 'day');
  assert.equal(everyOf(' Weekly '), 'week');
  assert.equal(everyOf('daily'), 'day');
  assert.equal(everyOf('OFF'), 'off');
  for (const bad of ['hour', '', undefined, 5, 'every minute', null]) assert.equal(everyOf(bad), null);
});

test('a collection is due once a day or once a week, and keeps the hour it runs at', () => {
  // never ran: due
  assert.equal(autoDue({ every: 'day' }, NOW), true);
  // the schedule looks every hour: a run at 05:07 is not due at 04:07 the next day, and is at 05:07
  const last = '2026-12-07T05:07:20Z';
  assert.equal(autoDue({ every: 'day', lastAt: last }, at('2026-12-07T06:07:00Z')), false);
  assert.equal(autoDue({ every: 'day', lastAt: last }, at('2026-12-08T04:07:00Z')), false);
  assert.equal(autoDue({ every: 'day', lastAt: last }, at('2026-12-08T05:07:00Z')), true);
  assert.equal(autoDue({ every: 'week', lastAt: last }, at('2026-12-08T05:07:00Z')), false);
  assert.equal(autoDue({ every: 'week', lastAt: last }, at('2026-12-14T04:07:00Z')), false);
  assert.equal(autoDue({ every: 'week', lastAt: last }, at('2026-12-14T05:07:00Z')), true);
  // a time that cannot be read is no reason to stop
  assert.equal(autoDue({ every: 'day', lastAt: 'soon' }, NOW), true);
  assert.equal(nextRun({ every: 'day', lastAt: '2026-12-07T05:07:00.000Z', since: '2026-12-01T00:00:00.000Z' }), '2026-12-08T04:37:00.000Z');
  assert.equal(nextRun({ every: 'week', since: '2026-12-01T00:00:00.000Z' }), '2026-12-01T00:00:00.000Z');
});

test('Claude is asked once a week at most, however often the collection syncs', () => {
  assert.equal(claudeDue({}, NOW), true);
  assert.equal(claudeDue({ claudeAt: '2026-12-07T05:07:00Z' }, NOW), false);
  assert.equal(claudeDue({ claudeAt: '2026-12-02T05:07:00Z' }, NOW), false);
  assert.equal(claudeDue({ claudeAt: '2026-12-01T05:07:10Z' }, NOW), true);
});

test('a new release is a song out, or added here, in the last 60 days', () => {
  assert.equal(NEW_RELEASE_DAYS, 60);
  assert.equal(isNewRelease({ since: '2026-12-01' }, NOW), true);
  assert.equal(isNewRelease({ since: '2026-10-10' }, NOW), true);
  assert.equal(isNewRelease({ since: '2026-10-08' }, NOW), false);
  assert.equal(isNewRelease({ since: '2025-01-01' }, NOW), false);
  // set to come out next week: new
  assert.equal(isNewRelease({ since: '2026-12-15' }, NOW), true);
  // no day known: not called new
  assert.equal(isNewRelease({}, NOW), false);
  assert.equal(isNewRelease({ since: 'last week' }, NOW), false);
});

test('a run by itself keeps to the new releases: records by their day, found songs by the earliest day a platform gives', () => {
  const only = onlyNew(NOW);
  assert.equal(only.entry({ slug: 'a', title: 'A', links: [], since: '2026-12-01' }), true);
  assert.equal(only.entry({ slug: 'b', title: 'B', links: [], since: '2024-03-01' }), false);
  assert.equal(only.entry({ slug: 'c', title: 'C', links: [] }), false);
  const track = (more: Partial<PlatformTrack>): PlatformTrack => ({ platform: 'deezer', title: 'A', url: 'https://www.deezer.com/track/1', ...more });
  assert.equal(only.found([track({ releaseDate: '2026-12-04' })]), true);
  // an old song put out again somewhere is still an old song
  assert.equal(only.found([track({ releaseDate: '2026-12-04' }), track({ platform: 'spotify', releaseDate: '2023-05-01' })]), false);
  // no platform gives its day: a person looks at it in Sync links
  assert.equal(only.found([track({})]), false);
  // a link-only source's day is not the song's
  assert.equal(only.found([track({ releaseDate: '2026-12-04', linkOnly: true })]), false);
});

test('the sentence a person agrees to, and what the page shows of the setting', () => {
  const where = { collection: 'Songs', space: 'Get into Zone' };
  assert.equal(autoAsk('day', where), 'Sync the store links of the Songs collection of the Get into Zone space (cloud) by itself every day, adding links and new songs without asking each time?');
  assert.match(autoAsk('week', where), /every week/);
  assert.equal(autoAsk('off', where), 'Stop syncing the store links of the Songs collection of the Get into Zone space (cloud) by itself?');
  const view = autoView({ every: 'day', by: 'client-1', since: '2026-12-01T00:00:00.000Z', lastAt: '2026-12-07T05:07:00.000Z', claudeAt: '2026-12-07T05:07:00.000Z', note: 'x' });
  assert.deepEqual(view, { every: 'day', since: '2026-12-01T00:00:00.000Z', lastAt: '2026-12-07T05:07:00.000Z', next: '2026-12-08T04:37:00.000Z', note: 'x' });
  // never who switched it on
  assert.equal(JSON.stringify(view).includes('client-1'), false);
  assert.equal(new Date(view.next).getTime() - at('2026-12-07T05:07:00Z'), 23.5 * HOUR);
});
