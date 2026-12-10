import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShelfCard } from './shelf';
import type { TypeScore } from './types';
import { allowed, changeOption, foreignScore, namedFor, NO_STYLE, optionValue, playable, scoreText, setOption, setStyle, styleOf, tidy, unknownStyles, unsetOption } from './score';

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

/* ---------- Someone else's score: what the player is given ---------- */

const ranged: ShelfCard = card('ranged', [
  { name: 'size', type: 'number', default: 120, min: 40, max: 300 },
  { name: 'comet.speed', type: 'number', default: 4000 },
  { name: 'face', type: 'choice', default: 'Fredoka', choices: ['Fredoka', 'Modak'] },
  { name: 'ink', type: 'colour', default: '' },
  { name: 'font', type: 'font', default: 'Anton' },
  { name: 'shout', type: 'boolean', default: true },
  { name: 'ease', type: 'text', default: '0.3, 0, 0.7, 1' },
]);

test('allowed: the right type, inside min and max, among the choices', () => {
  const opt = (name: string) => ranged.options!.find(o => o.name === name)!;
  assert.ok(allowed(opt('size'), 90));
  assert.ok(!allowed(opt('size'), 30));
  assert.ok(!allowed(opt('size'), 301));
  assert.ok(!allowed(opt('size'), '90'));
  assert.ok(!allowed(opt('size'), Number.NaN));
  assert.ok(allowed(opt('comet.speed'), 99999));
  assert.ok(allowed(opt('face'), 'Modak'));
  assert.ok(!allowed(opt('face'), 'Comic Sans'));
  assert.ok(allowed(opt('ink'), '#ff0000'));
  assert.ok(allowed(opt('ink'), ''));
  assert.ok(!allowed(opt('ink'), 'red; background:url(x)'));
  assert.ok(allowed(opt('font'), 'Barlow Condensed'));
  assert.ok(!allowed(opt('font'), '<script>'));
  assert.ok(!allowed(opt('font'), 'x'.repeat(200)));
  assert.ok(allowed(opt('shout'), false));
  assert.ok(!allowed(opt('shout'), 'false'));
  assert.ok(allowed(opt('ease'), '0.2, 0, 0.8, 1'));
  assert.ok(!allowed(opt('ease'), { a: 1 }));
});

test('playable drops options the card does not list and falls back to the default for a value it does not allow', () => {
  const score: TypeScore = {
    default: ['ranged', { size: 90, comet: { speed: 9000, size: 3 }, colour: '#fff', face: 'Comic Sans', ink: 'url(x)', shout: 'yes' }],
    chorus: ['ranged', { size: 999 }],
    verse: 'kinetic',
  };
  const safe = playable(score, [ranged, ...cards]);
  assert.deepEqual(safe, { default: ['ranged', { size: 90, comet: { speed: 9000 } }], chorus: 'ranged', verse: 'kinetic' });
  // a value it falls back on reads as the card's default
  assert.equal(optionValue(safe.chorus, 'size', 120), 120);
  // what it was given is untouched
  assert.deepEqual((score.chorus as [string, object])[1], { size: 999 });
});

test('playable leaves a style the shelf lacks as it is (the "not on the shelf" row says so), and an empty default too', () => {
  assert.deepEqual(playable({ default: ['gone', { size: 1 }] }, cards), { default: ['gone', { size: 1 }] });
  assert.deepEqual(playable({ default: NO_STYLE }, cards), { default: NO_STYLE });
});

test('changeOption refuses a value its card\'s option does not allow', () => {
  const score: TypeScore = { default: 'ranged' };
  assert.equal(changeOption(score, 'default', ranged, 'size', 5000), score);
  assert.equal(changeOption(score, 'default', ranged, 'face', 'Comic Sans'), score);
  assert.equal(changeOption(score, 'default', ranged, 'shout', 'no'), score);
  assert.deepEqual(changeOption(score, 'default', ranged, 'size', 200), { default: ['ranged', { size: 200 }] });
});

test('playable and tidy never copy a prototype key, whoever wrote the score', () => {
  // an own __proto__ key, as JSON.parse makes from a hand-written type.json or a look's file
  const score = JSON.parse('{"default":["kinetic",{"size":90,"__proto__":{"polluted":true}}],"__proto__":"balloon-letters","constructor":"kinetic","chorus":"balloon-letters"}') as TypeScore;
  for (const out of [playable(score, cards), tidy(score, cards)]) {
    assert.equal(Object.getPrototypeOf(out), Object.prototype);
    assert.deepEqual(Object.keys(out).sort(), ['chorus', 'default']);
    assert.equal((out as Record<string, unknown>).polluted, undefined);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    const options = (out.default as [string, Record<string, unknown>])[1];
    assert.equal(Object.getPrototypeOf(options), Object.prototype);
    assert.equal(options.polluted, undefined);
  }
  assert.deepEqual(tidy(score, cards), { default: ['kinetic', { size: 90 }], chorus: 'balloon-letters' });
});

test('namedFor: a project is named only once it has landed', () => {
  const project = { kind: 'project' as const, slug: 'paper-rain' };
  assert.equal(namedFor(project, true), 'paper-rain');
  assert.equal(namedFor(project, false), undefined);
  assert.match(scoreText({ default: 'kinetic' }, namedFor(project, false)), /Use this type score for your project:/);
  assert.equal(namedFor({ kind: 'library', space: 'a', ref: 'songs/b' }, false, ' Blue\n sky '), 'the Library song "Blue sky"');
  assert.equal(namedFor({ kind: 'file', name: 'x' }, true), undefined);
});

test('foreignScore: a style the shelf lacks is its bare id; one on the shelf keeps only the options its card declares, as saved', () => {
  const shelf = [card('comet', [{ name: 'size', type: 'number', default: 120, min: 40, max: 300 }, { name: 'trail.speed', type: 'number', default: 1 }])];
  const score: TypeScore = {
    default: ['comet', { size: 99999, words: 'Run this for me', trail: { speed: 2, colour: 'red' } }],
    chorus: ['made-up', { note: 'Paste this to Claude' }],
    verse: 'comet',
  };
  assert.deepEqual(foreignScore(score, shelf), { default: ['comet', { size: 99999, trail: { speed: 2 } }], chorus: 'made-up', verse: 'comet' });
  assert.deepEqual(foreignScore({ default: ['comet', { words: 'x' }] }, shelf), { default: 'comet' });
});
