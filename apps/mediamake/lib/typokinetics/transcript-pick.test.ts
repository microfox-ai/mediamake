import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linesFromText, MOST_LINES, MOST_WORDS } from './lines';
import { linesFromLyrics, linesFromTranscriptText, MAX_TRANSCRIPT_TEXT, MOST_SONG_LINES, NO_WORDS, NOT_A_TRANSCRIPT, TOO_LARGE, windowOf, wordsText } from './transcript-pick';

const word = (text: string, start: number, more: Record<string, unknown> = {}) => ({ text, start, end: start + 0.3, ...more });

test('a transcript with stanza and line marks is read by its own lines, as a list of words or as a whole file', () => {
  const words = [
    word('Hold', 1, { stanza: 1, line: 1 }),
    word('the', 1.4, { stanza: 1, line: 1 }),
    word('line', 1.8, { stanza: 1, line: 1 }),
    word('We', 3, { stanza: 1, line: 2 }),
    word('rise', 3.4, { stanza: 1, line: 2 }),
    word('Louder', 6, { stanza: 2, line: 1 }),
  ];
  const want = { lines: ['Hold the line', 'We rise', 'Louder'] };
  assert.deepEqual(linesFromTranscriptText(JSON.stringify(words)), want);
  assert.deepEqual(linesFromTranscriptText(JSON.stringify({ words, source: { tool: 'x' } })), want);
  // a speech-to-text's own file keeps its words a level down, under `word`
  assert.deepEqual(linesFromTranscriptText(JSON.stringify({ transcripts: [{ words: words.map(({ text, ...rest }) => ({ word: text, ...rest })) }] })), want);
});

test('with no marks a new line starts at a pause of half a second or after eight words; what is not a sung word is left out', () => {
  const run = Array.from({ length: 10 }, (_, i) => word(`w${i}`, 1 + i * 0.35));
  const text = JSON.stringify([
    word('one', 0),
    { text: ' ', type: 'spacing', start: 0.3, end: 0.32 },
    word('two', 0.35),
    { text: '(music)', type: 'audio_event', start: 0.7, end: 0.9 },
    // 1.5 s later: a pause
    word('three', 2.2),
    ...run.map(one => ({ ...one, start: one.start + 10, end: one.end + 10 })),
    { text: '   ', start: 30, end: 30.2 },
  ]);
  assert.deepEqual(linesFromTranscriptText(text), { lines: ['one two', 'three', 'w0 w1 w2 w3 w4 w5 w6 w7', 'w8 w9'] });
  // words with no times at all still come out, eight a line
  const untimed = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ text: `u${i}` })));
  assert.deepEqual(linesFromTranscriptText(untimed), { lines: ['u0 u1 u2 u3 u4 u5 u6 u7', 'u8'] });
});

test('what is not a transcript is one plain sentence, and nothing of it is shown', () => {
  assert.deepEqual(linesFromTranscriptText('Hold the line\nWe rise'), { problem: NOT_A_TRANSCRIPT });
  assert.deepEqual(linesFromTranscriptText('{"title":"A song"}'), { problem: NOT_A_TRANSCRIPT });
  assert.deepEqual(linesFromTranscriptText('[]'), { problem: NO_WORDS });
  assert.deepEqual(linesFromTranscriptText(JSON.stringify([{ text: '', start: 0, end: 1 }, 7, null, { type: 'spacing', text: ' ' }])), { problem: NO_WORDS });
  assert.deepEqual(linesFromTranscriptText('x'.repeat(MAX_TRANSCRIPT_TEXT + 1)), { problem: TOO_LARGE });
  // a very long song is listed up to a limit, never unbounded
  const many = JSON.stringify(Array.from({ length: MOST_SONG_LINES + 50 }, (_, i) => word(`w${i}`, i, { stanza: 1, line: i + 1 })));
  const read = linesFromTranscriptText(many);
  assert.ok('lines' in read && read.lines.length === MOST_SONG_LINES);
});

test('lyrics as written lose their part labels, times and empty rows, and keep every sung row', () => {
  const lyrics = [
    '[Intro]',
    '',
    '[Verse 1]',
    'Hold   the line ',
    'We rise when the morning comes',
    '',
    '(Chorus x2)',
    'Louder now',
    'Chorus:',
    '## Bridge',
    'Verse 2',
    'Outro',
    'Chorus of angels sing tonight',
    'Drop',
    '(oh, oh)',
    '[00:12.34] Every word lands',
    '[00:15.00][00:45.10]right where it belongs',
    '1:02 - one more time',
    '[Instrumental break]',
  ].join('\r\n');
  assert.deepEqual(linesFromLyrics(lyrics), [
    'Hold the line',
    'We rise when the morning comes',
    'Louder now',
    'Chorus of angels sing tonight',
    'Drop',
    '(oh, oh)',
    'Every word lands',
    'right where it belongs',
    'one more time',
  ]);
  assert.deepEqual(linesFromLyrics(''), []);
  assert.deepEqual(linesFromLyrics('[Chorus]\n\n  \n(Verse 2: soft)'), []);
  // other scripts pass through as written
  assert.deepEqual(linesFromLyrics('[పల్లవి]\nమనసు పాడే పాట\n心 の 歌'), ['మనసు పాడే పాట', '心 の 歌']);
});

test('the lines the page plays from a start: at most twelve, each at most twenty words, never more text than the field holds', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  assert.deepEqual(windowOf(lines, 0), { from: 0, to: MOST_LINES, lines: lines.slice(0, MOST_LINES) });
  assert.deepEqual(windowOf(lines, 25), { from: 25, to: 30, lines: lines.slice(25) });
  // a start past either end is the nearest line
  assert.equal(windowOf(lines, 99).from, 29);
  assert.equal(windowOf(lines, -3).from, 0);
  assert.equal(windowOf(lines, Number.NaN).from, 0);
  assert.deepEqual(windowOf([], 3), { from: 0, to: 0, lines: [] });
  // a long line is cut to twenty words
  const long = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
  assert.equal(windowOf([long], 0).lines[0].split(' ').length, MOST_WORDS);
  // the field holds 600 characters: whole lines only, so the last one is never cut in half
  const wide = Array.from({ length: 12 }, (_, i) => `${i} ${'word '.repeat(19).trim()}`);
  const picked = windowOf(wide, 0, 600);
  assert.ok(picked.lines.length < 12 && picked.lines.length > 0);
  assert.ok(wordsText(picked).length <= 600);
  assert.deepEqual(picked.lines, wide.slice(0, picked.lines.length));
  assert.equal(picked.to - picked.from, picked.lines.length);
  // one line longer than the field is cut to it
  assert.equal(windowOf(['x'.repeat(50)], 0, 20).lines[0].length, 20);
});

test('the picked lines go into "Your words" a line a row, and the page reads back the same lines', () => {
  const read = linesFromTranscriptText(JSON.stringify([word('Hold', 1, { stanza: 1, line: 1 }), word('fast', 1.4, { stanza: 1, line: 1 }), word('Louder', 3, { stanza: 1, line: 2 })]));
  assert.ok('lines' in read);
  const text = wordsText(windowOf(read.lines, 0));
  assert.equal(text, 'Hold fast\nLouder');
  assert.deepEqual(linesFromText(text).map(line => line.text), ['Hold fast', 'Louder']);
});
