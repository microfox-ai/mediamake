import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebaseRevision, sameStamp, stampOf } from './rebase';
import { wordsOf } from './transcript';
import type { TranscriptFile, TranscriptRevision } from './types';

// "masses applauding but I" becomes "masses are plotting but I": one word split in two, every later number moves up one
const doc = (words: [string, number, number][]): TranscriptFile => ({ words: words.map(([text, start, end]) => ({ text, start, end, type: 'word', stanza: 1, line: 1 })) });
const BEFORE = wordsOf(doc([['masses', 0, 1], ['applauding', 1, 2], ['out', 2, 2.5], ['of', 2.5, 2.7], ['pack', 2.7, 3.5], ['the', 4, 4.5], ['long', 4.5, 5], ['war', 5, 5.5]]));
const AFTER = wordsOf(doc([['masses', 0, 1], ['are', 1, 1.5], ['plotting', 1.5, 2], ['out', 2, 2.5], ['of', 2.5, 2.7], ['pack', 2.7, 3.9], ['the', 4, 4.5], ['lone', 4.5, 5], ['wolf', 5, 5.5]]));

const rev = (over: Partial<TranscriptRevision> = {}): TranscriptRevision => ({
  schema: 'mediamake.transcript-revision/v1',
  id: 'rev-001',
  song: 's',
  folder: 's',
  transcript: 's.transcript.json',
  audio: 's.wav',
  status: 'open',
  lead: 0.3,
  createdAt: '',
  updatedAt: '',
  marks: [],
  timings: [],
  deleted: [],
  rewrites: [],
  lineMoves: [],
  lineEdits: [],
  missingRanges: [],
  ...over,
});

test('the stamp tells a changed transcript apart', () => {
  assert.ok(sameStamp(stampOf(BEFORE), stampOf(BEFORE.map(w => ({ ...w })))));
  assert.ok(!sameStamp(stampOf(BEFORE), stampOf(AFTER)));
  assert.ok(!sameStamp(undefined, stampOf(AFTER)));
});

test('an edit on an unchanged word follows it to its new number', () => {
  const r = rev({
    timings: [{ i: 3, text: 'of', from: { start: 2.5, end: 2.7 }, to: { start: 2.55, end: 2.7 } }],
    rewrites: [{ i: 5, from: 'the', to: 'a', start: 4 }],
    deleted: [{ i: 2, text: 'out', start: 2, end: 2.5 }],
  });
  const { revision, dropped } = rebaseRevision(r, AFTER, { before: BEFORE });
  assert.deepEqual(dropped, []);
  assert.equal(revision.timings[0].i, 4);
  assert.equal(revision.rewrites![0].i, 6);
  assert.equal(revision.deleted![0].i, 3);
});

test('edits already written into the transcript are left out, never laid on the word before', () => {
  // rev-001's edits as the screen still holds them after Claude applied them
  const r = rev({
    timings: [{ i: 4, text: 'pack', from: { start: 2.7, end: 3.5 }, to: { start: 2.7, end: 3.9 } }],
    rewrites: [
      { i: 1, from: 'applauding', to: 'are plotting' },
      { i: 6, from: 'long', to: 'lone' },
      { i: 7, from: 'war', to: 'wolf' },
    ],
  });
  // with the done revision on disk: nothing to tell the user, nothing kept
  const applied = rebaseRevision(r, AFTER, { before: BEFORE, applied: r });
  assert.deepEqual(applied.dropped, []);
  assert.equal(applied.revision.timings.length + applied.revision.rewrites!.length, 0);
  // without it (read back from disk by number): each is dropped and named, none lands on "of" or "lone"
  const stale = rebaseRevision(r, AFTER);
  assert.equal(stale.revision.timings.length, 0);
  assert.equal(stale.revision.rewrites!.length, 0);
  assert.equal(stale.dropped.length, 4);
});

test('a new edit made after the apply is kept beside the applied ones', () => {
  const done = rev({ rewrites: [{ i: 6, from: 'long', to: 'lone' }] });
  const held = rev({
    rewrites: [{ i: 6, from: 'long', to: 'lone' }],
    marks: [{ id: 'm1', kind: 'note', at: 0.5, word: { i: 0, text: 'masses', start: 0, end: 1 }, note: 'louder', createdAt: '' }],
    timings: [{ i: 5, text: 'the', from: { start: 4, end: 4.5 }, to: { start: 4.1, end: 4.5 } }],
  });
  const { revision, dropped } = rebaseRevision(held, AFTER, { before: BEFORE, applied: done });
  assert.deepEqual(dropped, []);
  assert.equal(revision.rewrites!.length, 0);
  assert.equal(revision.marks.length, 1);
  assert.deepEqual(revision.timings.map(t => [t.i, t.text]), [[6, 'the']]);
});
