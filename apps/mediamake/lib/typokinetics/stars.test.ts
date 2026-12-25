import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byStars, MOST_KEYS, NOTHING_WAITING, parseStarRequest, parseStarsAnswer, parseWaiting, starScore, waitingAfter } from './stars';

const has = (key: string) => ['effect/chant-glow', 'layout/four-lines-box', 'fonts/anton'].includes(key);

test('a request to star is checked: on or off, and only looks the page has', () => {
  assert.deepEqual(parseStarRequest({ on: true, keys: ['effect/chant-glow', 'effect/chant-glow', 'effect/gone', 'effect/../x', 5] }, has), { on: true, keys: ['effect/chant-glow'] });
  assert.deepEqual(parseStarRequest({ on: false, keys: ['fonts/anton', 'layout/four-lines-box'] }, has), { on: false, keys: ['fonts/anton', 'layout/four-lines-box'] });
  assert.ok('error' in parseStarRequest(null, has));
  assert.ok('error' in parseStarRequest({ on: 'yes', keys: ['effect/chant-glow'] }, has));
  assert.ok('error' in parseStarRequest({ on: true, keys: [] }, has));
  assert.ok('error' in parseStarRequest({ on: true, keys: 'effect/chant-glow' }, has));
  assert.ok('error' in parseStarRequest({ on: true, keys: ['fonts/custom-pair-mine'] }, has));
  assert.ok('error' in parseStarRequest({ on: true, keys: Array.from({ length: MOST_KEYS + 1 }, () => 'effect/chant-glow') }, has));
});

test('an answer is checked: whole counts above zero, and my stars when signed in', () => {
  assert.deepEqual(parseStarsAnswer({ counts: { 'effect/chant-glow': 3, 'effect/zero': 0, 'effect/half': 1.5, 'not a key': 2, 'layout/x': '4' }, mine: ['effect/chant-glow', 7] }), {
    counts: { 'effect/chant-glow': 3 },
    mine: ['effect/chant-glow'],
  });
  assert.deepEqual(parseStarsAnswer({ counts: {}, mine: null }), { counts: {}, mine: null });
  assert.equal(parseStarsAnswer({ error: 'Could not read the stars' }), null);
  assert.equal(parseStarsAnswer(null), null);
});

test('a look shows the count everyone sees, and one more for my own star when it is not counted yet', () => {
  const counts = { 'effect/chant-glow': 4 };
  assert.equal(starScore('effect/chant-glow', counts, [], []), 4);
  // signed out: mine is on top of the count
  assert.equal(starScore('effect/chant-glow', counts, ['effect/chant-glow'], []), 5);
  // signed in and sent: mine is in the count already
  assert.equal(starScore('effect/chant-glow', counts, ['effect/chant-glow'], ['effect/chant-glow']), 4);
  assert.equal(starScore('layout/four-lines-box', counts, ['layout/four-lines-box'], []), 1);
  assert.equal(starScore('layout/four-lines-box', counts, [], []), 0);
});

test('the most starred come first, and looks with as many stars keep their order', () => {
  const looks = ['a', 'b', 'c', 'd', 'e'].map(key => ({ key }));
  const stars: Record<string, number> = { b: 2, d: 7, e: 2 };
  assert.deepEqual(byStars(looks, key => stars[key] ?? 0).map(look => look.key), ['d', 'b', 'e', 'a', 'c']);
  assert.deepEqual(byStars(looks, () => 0), looks);
  assert.deepEqual(byStars([], () => 1), []);
});

test('a star given or taken away while signed out waits, and the last word on a look is the one kept', () => {
  let waiting = waitingAfter(NOTHING_WAITING, 'effect/chant-glow', true);
  assert.deepEqual(waiting, { on: ['effect/chant-glow'], off: [] });
  waiting = waitingAfter(waiting, 'layout/four-lines-box', false);
  assert.deepEqual(waiting, { on: ['effect/chant-glow'], off: ['layout/four-lines-box'] });
  waiting = waitingAfter(waiting, 'effect/chant-glow', false);
  assert.deepEqual(waiting, { on: [], off: ['layout/four-lines-box', 'effect/chant-glow'] });
  waiting = waitingAfter(waiting, 'layout/four-lines-box', true);
  assert.deepEqual(waiting, { on: ['layout/four-lines-box'], off: ['effect/chant-glow'] });
});

test('stored waiting stars are checked; with none stored, every star in the browser waits', () => {
  assert.deepEqual(parseWaiting(null, ['effect/chant-glow', 'fonts/anton']), { on: ['effect/chant-glow', 'fonts/anton'], off: [] });
  assert.deepEqual(parseWaiting(JSON.stringify({ on: ['effect/chant-glow', 'x', 3], off: ['effect/chant-glow', 'fonts/anton'] }), []), { on: ['effect/chant-glow'], off: ['fonts/anton'] });
  assert.deepEqual(parseWaiting('{not json', ['effect/chant-glow']), NOTHING_WAITING);
  assert.deepEqual(parseWaiting('{}', ['effect/chant-glow']), NOTHING_WAITING);
});
