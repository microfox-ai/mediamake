import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanMarkOf, isCloudClean, matchSongs, sha256Hex, songOfEntry, syncOf, titleKey, transcriptNameOf, type LibrarySong } from './library';

const SHA = (c: string) => c.repeat(64);
const entry = (over: Partial<LibrarySong> = {}): LibrarySong => ({ slug: 'a-machine', title: 'A Machine', rev: 3, updatedAt: '2026-11-26T06:43:30.000Z', ...over });
const file = (name: string, sha: string, addedAt = '2026-11-26T06:43:30.000Z') => ({ name, sha256: sha, size: 10, addedAt });

test('a folder song finds its entry by the transcript, then the master, then the title', () => {
  const entries = [
    entry({ slug: 'by-file', title: 'Something Else', transcript: file('A Machine.transcript.json', SHA('a')) }),
    entry({ slug: 'by-master', title: 'Other', master: file('Break Out.wav', SHA('b')) }),
    entry({ slug: 'by-title', title: 'Absolute Strength!' }),
  ];
  const local = [
    { id: '1', title: 'A Machine', folder: 'A Machine', transcript: 'A Machine.transcript.json', audio: 'A Machine.wav' },
    { id: '2', title: 'Break Out', folder: 'Break Out Of The Pack', transcript: 'Break Out.transcript.json', audio: 'Break Out.wav' },
    { id: '3', title: 'abs', folder: 'absolute strength', transcript: 'abs.transcript.json', audio: null },
    { id: '4', title: 'Nope', folder: 'Nope', transcript: 'Nope.transcript.json', audio: null },
  ];
  const m = matchSongs(local, entries);
  assert.equal(m.get('1')?.slug, 'by-file');
  assert.equal(m.get('2')?.slug, 'by-master');
  assert.equal(m.get('3')?.slug, 'by-title');
  assert.equal(m.has('4'), false);
  assert.equal(titleKey('Break Out Of The Pack!'), titleKey('break out of the pack'));
});

test('sync state by SHA-256, and by time when they differ', () => {
  const e = entry({ transcript: file('x.transcript.json', SHA('a'), '2026-11-26T06:43:30.000Z') });
  const at = Date.parse('2026-11-26T06:43:30.000Z');
  assert.equal(syncOf({ sha256: SHA('a'), modified: at + 1e9 }, e).state, 'same');
  assert.equal(syncOf({ sha256: SHA('b'), modified: at + 1000 }, e).state, 'changed');
  assert.equal(syncOf({ sha256: SHA('b'), modified: at - 1000 }, e).state, 'library-newer');
  assert.equal(syncOf({ sha256: SHA('b'), modified: at }, entry()).state, 'no-transcript');
  assert.equal(syncOf({ sha256: SHA('b'), modified: at }, undefined).state, 'not-in-library');
});

test('the clean mark holds for the transcript it was given to only', () => {
  const mark = cleanMarkOf({ sha256: SHA('a'), words: 498, markedAt: 'now', extra: 'dropped' });
  assert.deepEqual(mark, { schema: 'mediamake.transcript-clean/v1', sha256: SHA('a'), words: 498, markedAt: 'now' });
  assert.equal(cleanMarkOf({ sha256: 'short' }), null);
  assert.equal(isCloudClean({ clean: mark!, transcript: file('t', SHA('a')) }), true);
  assert.equal(isCloudClean({ clean: mark!, transcript: file('t', SHA('b')) }), false);
});

test('a Library song is kept under its transcript’s own name, or its title’s', () => {
  assert.equal(transcriptNameOf({ slug: 's', title: 'T', transcript: { name: 'A Machine.transcript.json' } }), 'A Machine.transcript.json');
  assert.equal(transcriptNameOf({ slug: 's', title: 'AC/DC: Live', transcript: { name: 'words.json' } }), 'AC DC Live.transcript.json');
  const song = songOfEntry({ space: 'sp', collection: 'songs' }, { ...entry({ master: file('A Machine.wav', SHA('c')) }), transcript: file('A Machine.transcript.json', SHA('a')) });
  assert.equal(song.id, 'library:sp/songs/a-machine');
  assert.equal(song.title, 'A Machine');
  assert.equal(song.folder, 'a-machine');
  assert.equal(song.audio, 'A Machine.wav');
  assert.equal(song.library?.rev, 3);
});

test('sha256Hex matches the well-known digest', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
