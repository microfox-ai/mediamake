import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManifestSchema } from '../../../studio/src/kit/manifest';
import type { ShelfCard } from './shelf';
import { bareManifest, covers, lastEnd, coveringFirst, linesFromLibraryText, linesFromTranscript, MAX_TRANSCRIPT_TEXT, scriptsOf, sectionStarts, type Line } from './transcript';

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

/* ---------- Scribe's own shape (a Cloud Library song's transcript) ---------- */

/** Scribe's words: a spacing entry between each two words, an audio event now and then, no marks. Invented lines. */
const scribe = (...items: [string, number, number, ('word' | 'spacing' | 'audio_event')?][]) =>
  items.map(([text, start, end, type = 'word']) => ({ text, start, end, type, speaker_id: 'speaker_0', logprob: -0.1 }));

test("Scribe's shape: spacing and audio events are not words, and a line ends at a pause of 0.5 s", () => {
  const words = scribe(
    ['(music)', 0, 2, 'audio_event'],
    ['under', 2, 2.3],
    [' ', 2.3, 2.4, 'spacing'],
    ['the', 2.4, 2.6],
    [' ', 2.6, 2.7, 'spacing'],
    ['blue', 2.7, 3],
    [' ', 3, 4, 'spacing'],
    ['sky', 4, 4.5],
    [' ', 4.5, 4.6, 'spacing'],
    ['again', 4.6, 5],
  );
  const lines = linesFromTranscript({ words });
  assert.deepEqual(lines.map(l => l.text), ['under the blue', 'sky again']);
  assert.deepEqual(lines.map(l => [l.start, l.end]), [[2, 3], [4, 5]]);
});

test("Scribe's shape: spacing entries never count towards the 8 words of a line", () => {
  const items: [string, number, number, ('word' | 'spacing')?][] = [];
  for (let n = 0; n < 10; n++) {
    items.push([`w${n}`, n * 0.3, n * 0.3 + 0.2]);
    items.push([' ', n * 0.3 + 0.2, n * 0.3 + 0.3, 'spacing']);
  }
  const lines = linesFromTranscript({ words: scribe(...items) });
  assert.deepEqual(lines.map(l => l.words.length), [8, 2]);
});

test('a Library transcript read: a words list (the read cut by time), or a file with words, gives lines', () => {
  const words = scribe(['hello', 0, 0.4], [' ', 0.4, 0.5, 'spacing'], ['there', 0.5, 1]);
  const fromList = linesFromLibraryText(JSON.stringify(words));
  assert.ok('lines' in fromList);
  assert.deepEqual(fromList.lines.map(l => l.text), ['hello there']);
  const fromFile = linesFromLibraryText(JSON.stringify({ language_code: 'eng', text: 'hello there', words }));
  assert.ok('lines' in fromFile);
  assert.deepEqual(fromFile.lines.map(l => l.text), ['hello there']);
});

test("a Library transcript that isn't one, has no words or is too large: one plain sentence, no lines", () => {
  const problem = (text: string) => {
    const out = linesFromLibraryText(text);
    assert.ok('problem' in out, text.slice(0, 40));
    return out.problem;
  };
  assert.match(problem('{"words": [{"text": "a", "start": 0'), /isn.t one the page can read/);
  assert.match(problem('not json at all'), /isn.t one the page can read/);
  assert.match(problem('{"segments": []}'), /isn.t one the page can read/);
  assert.match(problem(JSON.stringify({ words: [{ text: 'a', start: '0', end: 1 }] })), /isn.t one the page can read/);
  assert.match(problem(JSON.stringify({ words: [] })), /has no words/);
  assert.match(problem(JSON.stringify(scribe([' ', 0, 1, 'spacing'], ['(music)', 1, 2, 'audio_event']))), /has no words/);
  assert.match(problem(' '.repeat(MAX_TRANSCRIPT_TEXT + 1)), /too large/);
  // never a prototype key from another person's file on the page
  const sneaky = linesFromLibraryText('{"__proto__": {"polluted": true}, "words": [{"text": "hi", "start": 0, "end": 1}]}');
  assert.ok('lines' in sneaky);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('lastEnd: where the last line ends, at least `from`, and a very long transcript does not overflow the stack', () => {
  assert.equal(lastEnd([{ end: 3 }, { end: 9 }, { end: 5 }]), 9);
  assert.equal(lastEnd([{ end: 3 }], 12), 12);
  assert.equal(lastEnd([]), 0);
  const many = Array.from({ length: 300_000 }, (_, i) => ({ end: i / 10 }));
  assert.equal(lastEnd(many), 29_999.9);
});
