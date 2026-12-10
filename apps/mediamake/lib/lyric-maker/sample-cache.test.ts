import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSample, sampleCache } from './sample-cache';

const good = JSON.stringify({
  lines: [{ id: 's-0', text: 'Lanterns climb', start: 0, end: 0.9, words: [{ text: 'Lanterns', start: 0, end: 0.42 }, { text: 'climb', start: 0.48, end: 0.9 }] }],
});

/** A read that answers from a list, one answer an ask, and counts the asks. */
const reader = (answers: (string | undefined | Error)[]) => {
  const asks: string[] = [];
  return {
    asks,
    read: async (id: string) => {
      asks.push(id);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
};

test('sampleCache: asks at the same time share one read', async () => {
  const r = reader([good]);
  const cache = sampleCache(r.read);
  const [a, b] = await Promise.all([cache.lines('kinetic'), cache.lines('kinetic')]);
  assert.equal(a, b);
  assert.deepEqual(r.asks, ['kinetic']);
});

test('sampleCache: a second ask after a good read does not read again', async () => {
  const r = reader([good]);
  const cache = sampleCache(r.read);
  await cache.lines('kinetic');
  const lines = await cache.lines('kinetic');
  assert.equal(lines[0].text, 'Lanterns climb');
  assert.deepEqual(r.asks, ['kinetic']);
});

test('sampleCache: a read that failed is read again on the next ask', async () => {
  const r = reader([new Error('offline'), good]);
  const cache = sampleCache(r.read);
  await assert.rejects(cache.lines('kinetic'), /offline/);
  assert.equal((await cache.lines('kinetic')).length, 1);
  assert.deepEqual(r.asks, ['kinetic', 'kinetic']);
});

test('sampleCache: no text and text that is not JSON both fail, and are not kept', async () => {
  const r = reader([undefined, '{ not json', good]);
  const cache = sampleCache(r.read);
  await assert.rejects(cache.lines('kinetic'), /missing/);
  await assert.rejects(cache.lines('kinetic'), /can't be read/);
  assert.equal((await cache.lines('kinetic')).length, 1);
  assert.equal(r.asks.length, 3);
});

test('parseSample: a line with no words gets none', () => {
  const lines = parseSample(JSON.stringify({ lines: [{ id: 's-0', text: 'hi', start: 0, end: 1 }] }));
  assert.deepEqual(lines[0].words, []);
});

test('parseSample: what is not a sample is refused with a plain message', () => {
  for (const [text, message] of [
    ['[]', /no list of lines/],
    ['null', /no list of lines/],
    ['{"lines": {}}', /no list of lines/],
    ['{"lines": []}', /no lines/],
    ['{"lines": [{"text": "hi", "start": "0", "end": 1}]}', /Line 1 .* text, start and end/],
    ['{"lines": [{"start": 0, "end": 1}]}', /Line 1 .* text, start and end/],
    ['{"lines": [{"text": "hi", "start": 0, "end": 1, "words": "hi"}]}', /aren't a list/],
    ['{"lines": [{"text": "hi", "start": 0, "end": 1, "words": [{"text": "hi"}]}]}', /A word in line 1/],
    ['{"lines": [{"text": "hi", "start": 0, "end": 1, "words": [null]}]}', /A word in line 1/],
  ] as const) {
    assert.throws(() => parseSample(text), message, text);
  }
});
