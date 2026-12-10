import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRevision, transcriptText, writableCount } from './apply';
import { wordsOf } from './transcript';
import type { TranscriptFile, TranscriptRevision } from './types';

// "step by step I walk" on line 1.1, "the miles" on 1.2, with spacing entries between the words as the GIZ files have them
const DOC = (): TranscriptFile & { text: string; language_code: string } => {
  const words: [string, number, number, number][] = [
    ['step', 10, 10.5, 1],
    ['by', 10.5, 10.7, 1],
    ['step', 10.7, 11.1, 1],
    ['I', 11.3, 11.4, 1],
    ['walk', 11.4, 12, 1],
    ['the', 13, 13.2, 2],
    ['miles', 13.2, 14, 2],
  ];
  const out: TranscriptFile['words'] = [];
  words.forEach(([text, start, end, line], n) => {
    if (n) out.push({ text: ' ', start: words[n - 1][2], end: start, type: 'spacing' });
    out.push({ text, start, end, type: 'word', stanza: 1, line, ...(n === 0 ? { timing: 'aligned' } : {}) } as TranscriptFile['words'][number]);
  });
  return { language_code: 'en', text: out.map(w => w.text).join(''), words: out, check: [{ stanza: 1, line: 2, at: 13, text: 'the miles', why: ['unsure'] }], source: { words: 'lyrics' } };
};

const rev = (over: Partial<TranscriptRevision> = {}): TranscriptRevision => ({
  schema: 'mediamake.transcript-revision/v1',
  id: 'rev-001',
  song: 's',
  folder: '',
  transcript: 's.transcript.json',
  audio: null,
  status: 'open',
  lead: 0.3,
  createdAt: '',
  updatedAt: '',
  marks: [],
  timings: [],
  ...over,
});

test('times, rewrites and deletions are written, with the spacing around them', () => {
  const { doc, counts, skipped } = applyRevision(
    DOC(),
    rev({
      timings: [{ i: 0, text: 'step', from: { start: 10, end: 10.5 }, to: { start: 10.1, end: 10.45 } }],
      rewrites: [{ i: 4, from: 'walk', to: 'walk on' }],
      deleted: [{ i: 3, text: 'I', start: 11.3, end: 11.4 }],
    }),
    new Date('2026-12-10T10:00:00Z'),
  );
  assert.deepEqual(skipped, []);
  assert.deepEqual(counts, { timings: 1, rewrites: 1, lineMoves: 0, deleted: 1, checks: 0 });
  const words = wordsOf(doc);
  assert.deepEqual(
    words.map(w => [w.text, w.start, w.end]),
    [
      ['step', 10.1, 10.45],
      ['by', 10.5, 10.7],
      ['step', 10.7, 11.1],
      ['walk', 11.4, 11.7],
      ['on', 11.7, 12],
      ['the', 13, 13.2],
      ['miles', 13.2, 14],
    ],
  );
  // the moved word's provenance says so; the others keep theirs
  assert.equal((doc.words[0] as Record<string, unknown>).timing, 'set by hand in the Transcript Cleaner (2026-12-10)');
  // every word is followed by one spacing entry, which runs from it to the next word
  const types = doc.words.map(w => w.type);
  assert.deepEqual(types, ['word', 'spacing', 'word', 'spacing', 'word', 'spacing', 'word', 'spacing', 'word', 'spacing', 'word', 'spacing', 'word']);
  assert.deepEqual([doc.words[1].start, doc.words[1].end], [10.45, 10.5]);
  assert.deepEqual([doc.words[5].start, doc.words[5].end], [11.1, 11.4]);
  assert.equal(doc.text, 'step by step walk on the miles');
  // the rest of the file is kept as it was
  assert.equal(doc.language_code, 'en');
  assert.deepEqual(doc.source, { words: 'lyrics' });
});

test('line moves set stanza and line, and a check stays with its words', () => {
  const { doc, counts } = applyRevision(
    DOC(),
    rev({
      lineMoves: [
        { i: 5, text: 'the', from: { stanza: 1, line: 2 }, to: { stanza: 1, line: 3 }, toLine: 'the miles', by: 'renumber' },
        { i: 6, text: 'miles', from: { stanza: 1, line: 2 }, to: { stanza: 1, line: 3 }, toLine: 'the miles', by: 'renumber' },
        { i: 3, text: 'I', from: { stanza: 1, line: 1 }, to: { stanza: 1, line: 2 }, toLine: 'I walk', by: 'split' },
        { i: 4, text: 'walk', from: { stanza: 1, line: 1 }, to: { stanza: 1, line: 2 }, toLine: 'I walk', by: 'split' },
      ],
    }),
  );
  assert.equal(counts.lineMoves, 4);
  assert.deepEqual(
    wordsOf(doc).map(w => `${w.text}@${w.stanza}.${w.line}`),
    ['step@1.1', 'by@1.1', 'step@1.1', 'I@1.2', 'walk@1.2', 'the@1.3', 'miles@1.3'],
  );
  assert.equal(counts.checks, 1);
  assert.deepEqual(doc.check?.[0], { stanza: 1, line: 3, at: 13, text: 'the miles', why: ['unsure'] });
});

test('an edit whose word reads otherwise is left out and named', () => {
  const { doc, skipped, counts } = applyRevision(DOC(), rev({ rewrites: [{ i: 1, from: 'bye', to: 'by' }], deleted: [{ i: 99, text: 'x', start: 0, end: 1 }] }));
  assert.equal(counts.rewrites + counts.deleted, 0);
  assert.deepEqual(skipped, ['rewriting #1 "bye"', 'deleting #99 "x"']);
  assert.deepEqual(doc.words, DOC().words);
});

test('the last word deleted takes the spacing before it', () => {
  const { doc } = applyRevision(DOC(), rev({ deleted: [{ i: 6, text: 'miles', start: 13.2, end: 14 }] }));
  assert.equal(doc.words.at(-1)?.text, 'the');
  assert.equal(doc.text, 'step by step I walk the');
});

test('marks and missing stretches are left for the next revision, and not counted as writable', () => {
  const r = rev({
    marks: [{ id: 'a', kind: 'note', at: 1, note: 'listen again', createdAt: '' }],
    missingRanges: [{ id: 'b', start: 2, end: 3, note: '', createdAt: '' }],
    timings: [{ i: 1, text: 'by', from: { start: 10.5, end: 10.7 }, to: { start: 10.55, end: 10.7 } }],
  });
  const { left } = applyRevision(DOC(), r);
  assert.equal(left.marks.length, 1);
  assert.equal(left.missingRanges.length, 1);
  assert.equal(writableCount(r), 1);
});

test('the text keeps the layout of the file it came from', () => {
  const doc = { a: [1, 2] };
  assert.equal(transcriptText(doc, '{\n "x": 1\n}'), '{\n "a": [\n  1,\n  2\n ]\n}');
  assert.equal(transcriptText(doc, '{"x":1}\n'), '{"a":[1,2]}\n');
  assert.equal(transcriptText(doc), '{\n  "a": [\n    1,\n    2\n  ]\n}\n');
});
