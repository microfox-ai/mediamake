import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShelfCard } from './shelf';
import type { TypeScore } from './types';
import { changeOption, NO_STYLE, optionValue, scoreText, setOption, setStyle, styleOf, tidy, unknownStyles, unsetOption } from './score';

const card = (id: string, options: ShelfCard['options'] = []): ShelfCard => ({ id, name: id, about: '', scripts: ['latin'], options });

const cards: ShelfCard[] = [
  card('kinetic', [
    { name: 'size', type: 'number', default: 120 },
    { name: 'comet.speed', type: 'number', default: 4000 },
  ]),
  card('balloon-letters', [{ name: 'face', type: 'choice', default: 'Fredoka', choices: ['Fredoka', 'Modak'] }]),
];

test('styleOf reads a bare id, an id with options, and nothing', () => {
  assert.deepEqual(styleOf('kinetic'), { id: 'kinetic', options: {} });
  assert.deepEqual(styleOf(['kinetic', { size: 90 }]), { id: 'kinetic', options: { size: 90 } });
  assert.equal(styleOf(undefined), null);
});

test('setOption with a dotted name nests one level, and turns a bare id into [id, options]', () => {
  const score: TypeScore = { default: 'kinetic' };
  assert.deepEqual(setOption(score, 'default', 'comet.speed', 9000), { default: ['kinetic', { comet: { speed: 9000 } }] });
  // the other options of the same group are kept
  const twice = setOption(setOption(score, 'default', 'comet.speed', 9000), 'default', 'comet.size', 2);
  assert.deepEqual(twice, { default: ['kinetic', { comet: { speed: 9000, size: 2 } }] });
  // the score it was given is left as it was
  assert.deepEqual(score, { default: 'kinetic' });
});

test('setOption on a section with no style of its own starts from the default style', () => {
  assert.deepEqual(setOption({ default: ['kinetic', { size: 90 }] }, 'chorus', 'size', 60), {
    default: ['kinetic', { size: 90 }],
    chorus: ['kinetic', { size: 60 }],
  });
});

test('setStyle sets a section, and null drops it', () => {
  const score = setStyle({ default: 'kinetic' }, 'chorus', 'balloon-letters');
  assert.deepEqual(score, { default: 'kinetic', chorus: 'balloon-letters' });
  const back = setStyle(score, 'chorus', null);
  assert.deepEqual(back, { default: 'kinetic' });
  assert.ok(!('chorus' in back));
  // the default always has a style
  assert.deepEqual(setStyle(score, 'default', null), score);
  // picking the style a section already has keeps its options
  assert.deepEqual(setStyle({ default: ['kinetic', { size: 90 }] }, 'default', 'kinetic'), { default: ['kinetic', { size: 90 }] });
});

test('tidy drops options equal to the defaults, turns [id, {}] into id and drops sections equal to the default', () => {
  assert.deepEqual(tidy({ default: ['kinetic', {}] }, cards), { default: 'kinetic' });
  assert.deepEqual(tidy({ default: ['kinetic', { size: 120, comet: { speed: 4000 } }] }, cards), { default: 'kinetic' });
  assert.deepEqual(tidy({ default: ['kinetic', { size: 90, comet: { speed: 4000 } }] }, cards), { default: ['kinetic', { size: 90 }] });
  assert.deepEqual(tidy({ default: 'kinetic', chorus: ['kinetic', { size: 120 }], verse: 'balloon-letters' }, cards), {
    default: 'kinetic',
    verse: 'balloon-letters',
  });
  // a style the shelf lacks keeps its options
  assert.deepEqual(tidy({ default: ['gone', { size: 1 }] }, cards), { default: ['gone', { size: 1 }] });
});

test('unknownStyles names the styles the shelf lacks', () => {
  assert.deepEqual(unknownStyles({ default: 'gone', chorus: 'kinetic' }, ['kinetic', 'balloon-letters']), ['gone']);
  assert.deepEqual(unknownStyles({ default: 'kinetic', chorus: ['gone', {}], verse: 'gone' }, ['kinetic']), ['gone']);
});

test('scoreText holds the score as valid JSON between its fences, then one line for Claude', () => {
  const score: TypeScore = { default: 'kinetic', chorus: ['balloon-letters', { face: 'Modak' }] };
  const text = scoreText(score, 'ishida-aim');
  const block = /^```json\n([\s\S]*?)\n```\n/.exec(text);
  assert.ok(block, text);
  assert.deepEqual(JSON.parse(block[1]), { type: score });
  assert.match(text, /Use this type score for ishida-aim: add it as a `type` candidate in video\/storyboard\.ts and pick it/);
  assert.match(scoreText(score), /Use this type score for your project:/);
});

test('the empty id is no style', () => {
  assert.equal(NO_STYLE, '');
  assert.equal(styleOf(NO_STYLE), null);
  assert.equal(styleOf([NO_STYLE, { size: 1 }]), null);
  // an option on a section whose style is not picked changes nothing
  const empty: TypeScore = { default: NO_STYLE };
  assert.equal(setOption(empty, 'default', 'size', 90), empty);
  assert.equal(setOption(empty, 'chorus', 'size', 90), empty);
  // tidy leaves an empty default as it is
  assert.deepEqual(tidy(empty, cards), { default: NO_STYLE });
  assert.deepEqual(tidy({ default: NO_STYLE, chorus: ['kinetic', { size: 120 }] }, cards), { default: NO_STYLE, chorus: 'kinetic' });
});

test('optionValue reads an option by its dotted name, else the card default', () => {
  const ref: TypeScore['default'] = ['kinetic', { size: 90, comet: { speed: 9000 } }];
  assert.equal(optionValue(ref, 'size', 120), 90);
  assert.equal(optionValue(ref, 'comet.speed', 4000), 9000);
  assert.equal(optionValue(ref, 'comet.size', 2), 2);
  assert.equal(optionValue('kinetic', 'size', 120), 120);
});

test('unsetOption takes an option out, drops a group left empty, and a style left with none is a bare id', () => {
  const score: TypeScore = { default: ['kinetic', { size: 90, comet: { speed: 9000 } }], chorus: ['kinetic', { size: 60 }] };
  assert.deepEqual(unsetOption(score, 'default', 'comet.speed'), { default: ['kinetic', { size: 90 }], chorus: ['kinetic', { size: 60 }] });
  assert.deepEqual(unsetOption(score, 'chorus', 'size'), { default: score.default, chorus: 'kinetic' });
  // an option it doesn't have: the same score back
  assert.equal(unsetOption(score, 'chorus', 'comet.speed'), score);
  // a section with no style of its own is left alone
  assert.equal(unsetOption(score, 'verse', 'size'), score);
});

test('changeOption stores only options the card lists, and none equal to its default', () => {
  const kinetic = cards[0];
  const score: TypeScore = { default: 'kinetic' };
  assert.deepEqual(changeOption(score, 'default', kinetic, 'size', 90), { default: ['kinetic', { size: 90 }] });
  // back to the default: taken out, not stored
  assert.deepEqual(changeOption({ default: ['kinetic', { size: 90 }] }, 'default', kinetic, 'size', 120), { default: 'kinetic' });
  // an option the card does not list is never written
  assert.equal(changeOption(score, 'default', kinetic, 'colour', '#ff0000'), score);
  // the card must be the section's own style's
  assert.equal(changeOption(score, 'default', cards[1], 'face', 'Modak'), score);
});
