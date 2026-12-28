import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caughtUp, cleanMarkOf, isCloudClean, matchSongs, playedOf, sha256Hex, songOfEntry, songwritersOf, syncOf, titleKey, transcriptNameOf, type LibrarySong } from './library';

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

test('a Library song plays its preview when it has one, else its master, and keeps its songwriters', () => {
  const t = file('A Machine.transcript.json', SHA('a'));
  const master = file('A Machine.wav', SHA('c'));
  const preview = file('A Machine.preview.m4a', SHA('d'));
  assert.equal(playedOf({ master }), master);
  assert.equal(playedOf({ master, preview }), preview);
  assert.equal(playedOf({}), undefined);
  const song = songOfEntry({ space: 'sp', collection: 'songs' }, { ...entry({ master, preview, songwriters: ['subhakar t (Music and lyrics)'] }), transcript: t });
  assert.equal(song.audio, 'A Machine.preview.m4a');
  assert.deepEqual([song.library?.master?.sha256, song.library?.preview?.sha256], [SHA('c'), SHA('d')]);
  assert.deepEqual(song.library?.songwriters, ['subhakar t (Music and lyrics)']);
  // a change elsewhere in the entry (the list has no songwriters) leaves what the song opened with
  const next = caughtUp(song, entry({ rev: 4, transcript: t, master, preview }))!;
  assert.deepEqual([next.library?.rev, next.library?.preview?.sha256, next.library?.songwriters], [4, SHA('d'), ['subhakar t (Music and lyrics)']]);
  // songwriters as DistroKid's details keep them: a list, or one line; anything else is none
  assert.deepEqual(songwritersOf({ songwriters: [' A B (Music) ', '', 'C D (Lyrics)', 'A B (Music)'] }), ['A B (Music)', 'C D (Lyrics)']);
  assert.deepEqual(songwritersOf({ songwriters: 'A B (Music and lyrics)' }), ['A B (Music and lyrics)']);
  assert.deepEqual(songwritersOf({ songwriters: [{ name: 'x' }] }), []);
  assert.deepEqual(songwritersOf(undefined), []);
});

test('sha256Hex matches the well-known digest', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('a song catches up with its entry when only something other than the transcript changed', () => {
  const t = file('A Machine.transcript.json', SHA('a'));
  const song = songOfEntry({ space: 'sp', collection: 'songs' }, { ...entry({ master: file('A Machine.wav', SHA('c')) }), transcript: t });
  // someone marked it clean meanwhile: revision 3 → 4, the same transcript
  const mark = { schema: 'mediamake.transcript-clean/v1' as const, sha256: SHA('a'), words: 12, markedAt: '2026-12-28T04:57:25.498Z' };
  const next = caughtUp(song, entry({ rev: 4, title: 'A Machine (2026)', transcript: t, clean: mark }));
  assert.equal(next?.library?.rev, 4);
  assert.equal(next?.clean, true);
  assert.deepEqual(next?.library?.clean, mark);
  assert.equal(next?.library?.title, 'A Machine (2026)');
  // what the screen holds stays: its id, its files' names, its master
  assert.equal(next?.id, song.id);
  assert.equal(next?.transcript, song.transcript);
  assert.deepEqual(next?.library?.master, song.library?.master);
  // the mark was taken off meanwhile
  const marked = caughtUp(song, entry({ rev: 4, transcript: t, clean: mark }))!;
  const off = caughtUp(marked, entry({ rev: 5, transcript: t }));
  assert.equal(off?.clean, false);
  assert.equal(off?.library?.clean, undefined);
  // the transcript itself changed: the song has to be opened again
  assert.equal(caughtUp(song, entry({ rev: 4, transcript: file('A Machine.transcript.json', SHA('b')) })), null);
  assert.equal(caughtUp(song, entry({ rev: 4 })), null);
  // the entry didn't move, or the song isn't the Library's
  assert.equal(caughtUp(song, entry({ rev: 3, transcript: t })), null);
  assert.equal(caughtUp({ ...song, library: undefined }, entry({ rev: 4, transcript: t })), null);
});
