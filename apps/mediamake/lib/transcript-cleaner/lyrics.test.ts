import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignLines, captionAt, captionsOf, detailsLyrics, heardByWritten, markUnheard, parseLyrics, wordsForMatch } from './lyrics';

test('parseLyrics: blank lines part stanzas, bracketed lines are labels', () => {
  const lines = parseLyrics('﻿[Verse]\nWorld is loud\r\nStatic in the cloud\n\n\n[Chorus]\nChain reaction\n');
  assert.deepEqual(
    lines.map(l => [l.n, l.stanza, l.text, l.label]),
    [
      [0, 0, '[Verse]', true],
      [1, 0, 'World is loud', false],
      [2, 0, 'Static in the cloud', false],
      [3, 1, '[Chorus]', true],
      [4, 1, 'Chain reaction', false],
    ],
  );
});

test('detailsLyrics: a single object, or the album entry whose audioFile has the stem', () => {
  assert.equal(detailsLyrics({ title: 'Song', plainLyrics: 'la la' }, 'Song'), 'la la');
  assert.equal(detailsLyrics({ plainLyrics: '' }, 'Song'), null);
  const album = [
    { audioFile: '/x/GIZ/Chain Reaction/01 Chain Reaction.wav', plainLyrics: 'one' },
    { audioFile: '/x/GIZ/Chain Reaction/02 Chain Reaction (Phonk Version).wav', plainLyrics: 'two' },
  ];
  assert.equal(detailsLyrics(album, '01 Chain Reaction'), 'one');
  assert.equal(detailsLyrics(album, '02 chain reaction (phonk version)'), 'two');
  assert.equal(detailsLyrics(album, '03 Chain Reaction (Female Vocals)'), null);
  // an object naming another track's audio is not this song's
  assert.equal(detailsLyrics({ audioFile: '/x/other.wav', plainLyrics: 'no' }, 'Song'), null);
});

test('wordsForMatch: no punctuation or apostrophes, held letters as one, any script', () => {
  assert.deepEqual(wordsForMatch("My thoughts are cleeeear, I'm gonna"), ['my', 'thoughts', 'are', 'clear', 'im', 'gona']);
  assert.deepEqual(wordsForMatch('burn-burn-burn!'), ['burn', 'burn', 'burn']);
  assert.deepEqual(wordsForMatch('శుభోదయం'), ['శుభోదయం']);
});

test('alignLines: in order, repeated choruses find their own lines, ad-libs match none', () => {
  const written = ['World is loud', 'Static in the cloud', 'Chain reaction', 'Pure traction', 'Heartbeat pounds', 'Chain reaction', 'Pure traction'];
  const heard = ['yo yo', 'World is loud', 'Static in a cloud', 'Chain reaction', 'pure traction', 'Heartbeat pound', 'chain reaction', 'Pure traction'];
  assert.deepEqual(alignLines(heard, written), [[], [0], [1], [2], [3], [4], [5], [6]]);
});

test('alignLines: a line sung twice takes the one written line, a heard line can run two written lines together', () => {
  const written = ['One clean thought', "All I've got", 'No return', 'Let it burn'];
  const heard = ['One clean thought', "All I've got", "all I've got", 'no return let it burn'];
  assert.deepEqual(alignLines(heard, written), [[0], [1], [1], [2, 3]]);
  assert.deepEqual(heardByWritten(alignLines(heard, written), written.length), [[0], [1, 2], [3], [3]]);
});

test('alignLines: a hook sung at the start of every line goes with the line it starts', () => {
  const written = ['Break out of the pack, never looking back', 'Break out of the pack, let the system crack', 'Break out of the pack, fade into the black'];
  const heard = ['Break out of the pack', 'never looking back', 'Break out of the pack', 'let the system crack', 'Break out of the pack', 'fade into the black'];
  assert.deepEqual(alignLines(heard, written), [[0], [0], [1], [1], [2], [2]]);
  // half of a long written line still finds it
  assert.deepEqual(alignLines(['But I am the rebel in the dark', "no one's spotting"], ['But I am the rebel in the dark no one is spotting']), [[0], [0]]);
});

test('markUnheard: words of the written line the heard words lack', () => {
  assert.deepEqual(
    markUnheard('I kiiiill the fear!', ['I kill fear']).map(p => [p.text, p.unheard]),
    [
      ['I', false],
      [' ', false],
      ['kiiiill', false],
      [' ', false],
      ['the', true],
      [' ', false],
      ['fear!', false],
    ],
  );
});

test('captionsOf: the offset lines the captions up; null leaves them untimed; a MediaMake download reads as it is', () => {
  const caps = captionsOf({ source: { edited: true }, offset: -2, captions: [{ text: 'b', start: 20, end: 22 }, { text: ' a ', start: 10, end: 12 }, { text: '', start: 1, end: 2 }] }, 's.captions.json');
  assert.ok(caps);
  assert.deepEqual(
    caps.lines.map(l => [l.n, l.text, l.start, l.end]),
    [
      [0, 'a', 8, 10],
      [1, 'b', 18, 20],
    ],
  );
  assert.equal(caps.timed, true);
  assert.equal(caps.edited, true);
  assert.equal(captionsOf({ offset: null, captions: [{ text: 'a', start: 1, end: 2 }] }, 'x')?.timed, false);
  const download = captionsOf({ captions: [{ text: 'a', start: 0, end: 3, absoluteStart: 12, absoluteEnd: 15 }] }, 'x');
  assert.deepEqual(download?.lines.map(l => [l.start, l.end]), [[12, 15]]);
  assert.equal(captionsOf({ nope: [] }, 'x'), null);
});

test('captionAt: the caption sung now, else the last one before', () => {
  const lines = [
    { n: 0, text: 'a', start: 10, end: 12 },
    { n: 1, text: 'b', start: 15, end: 18 },
  ];
  assert.deepEqual(captionAt(lines, 5), { n: -1, live: false });
  assert.deepEqual(captionAt(lines, 11), { n: 0, live: true });
  assert.deepEqual(captionAt(lines, 13), { n: 0, live: false });
  assert.deepEqual(captionAt(lines, 16), { n: 1, live: true });
});
