import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManifestSchema } from '../../../studio/src/kit/manifest';
import type { ShelfCard } from './shelf';
import { bareManifest, covers, coveringFirst, linesFromTranscript, scriptsOf, sectionStarts, type Line } from './transcript';

const w = (text: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ text, start, end, ...extra });
const line = (text: string): Line => ({ id: 'x', text, start: 0, end: 1, words: [] });

test('marks give one line per stanza.line, with ids in time order', () => {
  const lines = linesFromTranscript({
    words: [w('a', 0, 1, { stanza: 0, line: 0 }), w('b', 1, 2, { stanza: 0, line: 0 }), w('c', 2.1, 3, { stanza: 0, line: 1 }), w('d', 5, 6, { stanza: 1, line: 0 })],
  });
  assert.deepEqual(lines.map(l => [l.id, l.text, l.start, l.end]), [['t-0', 'a b', 0, 2], ['t-1', 'c', 2.1, 3], ['t-2', 'd', 5, 6]]);
  assert.equal(lines[0].words.length, 2);
});

test('no marks: a line ends at a pause of 0.5 s', () => {
  const lines = linesFromTranscript({ words: [w('a', 0, 1), w('b', 1.2, 2), w('c', 2.5, 3), w('d', 3.4, 4)] });
  assert.deepEqual(lines.map(l => l.text), ['a b', 'c d']);
});

test('no marks: a line ends after 8 words', () => {
  const words = Array.from({ length: 10 }, (_, n) => w(`w${n}`, n * 0.3, n * 0.3 + 0.2));
  const lines = linesFromTranscript({ words });
  assert.deepEqual(lines.map(l => l.words.length), [8, 2]);
});

test('an empty file gives no lines', () => {
  assert.deepEqual(linesFromTranscript({ words: [] }), []);
});

test('a bare manifest passes the studio schema, with no beats and no sections', () => {
  const lines = linesFromTranscript({ words: [w('hello', 0, 1), w('there', 1.1, 2)] });
  const m = bareManifest({ slug: 's', title: 'S', lines, duration: 10, audio: 's/input/song.mp3' });
  const parsed = ManifestSchema.parse(m);
  assert.equal(parsed.beats.list.length, 0);
  assert.equal(parsed.sections.length, 0);
});

test('scriptsOf reads Telugu, mixed lines, and ignores digits and punctuation', () => {
  assert.deepEqual(scriptsOf([line('నీలి ఆకాశం')]), ['telugu']);
  assert.deepEqual(scriptsOf([line('hello నీలి ఆకాశం'), line('Привет')]), ['latin', 'telugu', 'cyrillic']);
  assert.deepEqual(scriptsOf([line('123 !?')]), []);
  assert.deepEqual(scriptsOf([line('こんにちは 漢字'), line('안녕 नमस्ते')]), ['devanagari', 'japanese', 'korean']);
});

test('covers needs every script on the card', () => {
  const card = { scripts: ['latin'] } as ShelfCard;
  assert.equal(covers(card, ['latin', 'telugu']), false);
  assert.equal(covers(card, ['latin']), true);
  assert.equal(covers(card, []), true);
});

test('sectionStarts gives the manifest sections in song order', () => {
  const base = bareManifest({ slug: 's', title: 'S', lines: [], duration: 10, audio: 'a' });
  assert.deepEqual(sectionStarts(base), []);
  const m = { ...base, sections: [{ label: 'chorus', from: 5, to: 9 }, { label: 'verse', from: 1, to: 5 }] };
  assert.deepEqual(sectionStarts(m), [{ label: 'verse', from: 1 }, { label: 'chorus', from: 5 }]);
});

test('coveringFirst: the styles that cover the scripts first, then the others, each in its own order', () => {
  const card = (id: string, scripts: string[]) => ({ id, scripts }) as ShelfCard;
  const list = [card('a', ['latin']), card('b', ['latin', 'telugu']), card('c', ['latin']), card('d', ['latin', 'telugu'])];
  assert.deepEqual(coveringFirst(list, ['telugu']).map(c => c.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(coveringFirst(list, ['latin']).map(c => c.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(coveringFirst(list, []).map(c => c.id), ['a', 'b', 'c', 'd']);
});
