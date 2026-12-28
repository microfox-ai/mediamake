import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A_MEMBER, canDelete, mixOf, MOST_CLOUD_MIXES, MOST_MIXES_EACH, parseMixesAnswer, parseMixRequest, SHARED_TAG } from './cloud-mixes';
import { customMix, FONT_MIXES } from './font-mixes';

const PAIR = { kind: 'pair', faces: [{ family: 'Bungee', weight: 400, caps: true }, { family: 'Work Sans', weight: 500 }] };
const mixIn = (body: unknown) => {
  const parsed = parseMixRequest(body);
  assert.ok('mix' in parsed, `refused: ${'error' in parsed ? parsed.error : ''}`);
  return parsed.mix;
};
const errorOf = (body: unknown) => {
  const parsed = parseMixRequest(body);
  assert.ok('error' in parsed, 'it was taken');
  return parsed.error;
};

test('a request to save a mix is built from its faces: the same faces give the same id, and it is no longer a mix of one browser', () => {
  const mix = mixIn(PAIR);
  assert.equal(mix.id, customMix('pair', PAIR.faces)!.id);
  assert.equal(mix.id, mixIn({ ...PAIR, name: 'Another name' }).id);
  assert.equal(mix.kind, 'pair');
  assert.deepEqual(mix.faces, [{ family: 'Bungee', weight: 400, caps: true }, { family: 'Work Sans', weight: 500 }]);
  assert.equal(mix.name, 'Bungee over Work Sans');
  assert.equal(mix.about, 'A mix a member shared: Bungee 400, in capitals; Work Sans 500.');
  assert.deepEqual(mix.tags, [SHARED_TAG]);
  assert.equal(mix.custom, undefined);
  // a face keeps only what a face has
  assert.deepEqual(mixIn({ kind: 'single', faces: [{ family: ' Bungee ', weight: 400, italic: false, caps: true, colour: 'red' }] }).faces, [{ family: 'Bungee', weight: 400, caps: true }]);
});

test('a name and a line about it are taken when given, trimmed and within their lengths', () => {
  const mix = mixIn({ ...PAIR, name: '  Signs   and letters ', about: '  Loud over calm.  ' });
  assert.equal(mix.name, 'Signs and letters');
  assert.equal(mix.about, 'Loud over calm.');
  assert.equal(mixIn({ ...PAIR, about: '   ' }).about, 'A mix a member shared: Bungee 400, in capitals; Work Sans 500.');
  assert.match(errorOf({ ...PAIR, name: 'x' }), /name must be 2 to 60 characters/);
  assert.match(errorOf({ ...PAIR, name: 'x'.repeat(61) }), /name must be/);
  assert.match(errorOf({ ...PAIR, name: 5 }), /name must be text/);
  assert.match(errorOf({ ...PAIR, about: 'x'.repeat(201) }), /about must be at most 200/);
  assert.match(errorOf({ ...PAIR, about: ['x'] }), /about must be text/);
});

test('the kind, how many faces it takes, and every face are checked', () => {
  assert.match(errorOf(null), /kind must be one of single, pair, group/);
  assert.match(errorOf({ kind: 'trio', faces: [] }), /kind must be/);
  assert.match(errorOf({ kind: 'pair', faces: [PAIR.faces[0]] }), /a pair mix has 2 faces/);
  assert.match(errorOf({ kind: 'single', faces: PAIR.faces }), /a single mix has 1 face/);
  assert.match(errorOf({ kind: 'group', faces: [PAIR.faces[0]] }), /a group mix has 2 to 6 faces/);
  assert.match(errorOf({ kind: 'group', faces: Array.from({ length: 7 }, () => PAIR.faces[0]) }), /2 to 6 faces/);
  assert.match(errorOf({ kind: 'pair', faces: 'Bungee, Work Sans' }), /a pair mix has 2 faces/);
  const single = (face: unknown) => errorOf({ kind: 'single', faces: [face] });
  assert.match(single('Bungee'), /every face is/);
  assert.match(single({ family: '', weight: 400 }), /family is a font's name/);
  assert.match(single({ family: '   ', weight: 400 }), /family is a font's name/);
  assert.match(single({ family: 'x'.repeat(81), weight: 400 }), /at most 80 characters/);
  assert.match(single({ family: 'Bun\u0007gee', weight: 400 }), /family is a font's name/);
  assert.match(single({ family: '***', weight: 400 }), /family is a font's name/);
  assert.match(single({ family: 5, weight: 400 }), /family is a font's name/);
  for (const weight of [450, 0, 1000, '400', undefined]) assert.match(single({ family: 'Bungee', weight }), /weight of Bungee must be one of 100, 200/);
  assert.match(single({ family: 'Bungee', weight: 400, italic: 'yes' }), /italic of Bungee must be true or false/);
  assert.match(single({ family: 'Bungee', weight: 400, caps: 1 }), /caps of Bungee must be true or false/);
  for (const weight of [100, 200, 300, 400, 500, 600, 700, 800, 900]) assert.equal(mixIn({ kind: 'single', faces: [{ family: 'Bungee', weight }] }).faces[0].weight, weight);
});

test('a mix the page already has built in is refused, by its faces', () => {
  for (const builtIn of FONT_MIXES) assert.match(errorOf({ kind: builtIn.kind, faces: builtIn.faces }), new RegExp(`The page already has this mix: ${builtIn.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), builtIn.id);
  // the same font in another weight is another mix
  const anton = FONT_MIXES.find(mix => mix.kind === 'single')!;
  assert.ok(mixIn({ kind: 'single', faces: [{ ...anton.faces[0], weight: anton.faces[0].weight === 900 ? 800 : 900 }] }));
});

const SAVED = { ...mixIn(PAIR), by: 'someone', mine: true, at: '2026-12-28T10:00:00.000Z' };

test('an answer is checked: the mixes that can be drawn, once each, and what the caller may do', () => {
  const answer = parseMixesAnswer({
    mixes: [SAVED, { ...SAVED }, { ...SAVED, id: 'Bad Id' }, { ...SAVED, id: 'other', faces: [] }, { ...SAVED, id: 'no-kind', kind: 'trio' }, 'text', null, { ...SAVED, id: 'second', by: 'me@example.com', mine: 'yes', tags: ['shared', 5], clientId: 'c-1' }],
    can: { create: true, deleteAny: 'yes' },
    why: ' Because. ',
  });
  assert.ok(answer);
  assert.deepEqual(answer.mixes.map(mix => mix.id), [SAVED.id, 'second']);
  assert.deepEqual(answer.mixes[0], SAVED);
  // a name that could be an email is never shown, and nothing but a mix's own fields is kept
  assert.equal(answer.mixes[1].by, A_MEMBER);
  assert.equal(answer.mixes[1].mine, false);
  assert.deepEqual(answer.mixes[1].tags, ['shared']);
  assert.equal('clientId' in answer.mixes[1], false);
  assert.deepEqual(answer.can, { create: true, deleteAny: false });
  assert.equal(answer.why, 'Because.');
  assert.deepEqual(parseMixesAnswer({ mixes: [], can: { create: false, deleteAny: false } }), { mixes: [], can: { create: false, deleteAny: false } });
  for (const bad of [null, 'text', { error: 'Could not read the font mixes' }, { mixes: [] }, { mixes: 'none', can: {} }, { mixes: [], can: [] }]) assert.equal(parseMixesAnswer(bad), null);
  assert.equal(parseMixesAnswer({ mixes: Array.from({ length: MOST_CLOUD_MIXES + 5 }, (_, i) => ({ ...SAVED, id: `m-${i}` })), can: {} })!.mixes.length, MOST_CLOUD_MIXES);
});

test('only the member who made a mix, or an admin, may delete it; a saved mix is one of the page\'s mixes', () => {
  assert.equal(canDelete({ mine: true }, { deleteAny: false }), true);
  assert.equal(canDelete({ mine: false }, { deleteAny: true }), true);
  assert.equal(canDelete({ mine: false }, { deleteAny: false }), false);
  assert.ok(MOST_MIXES_EACH > 0 && MOST_MIXES_EACH < MOST_CLOUD_MIXES);
  const mix = mixOf(SAVED);
  assert.deepEqual(mix, { id: SAVED.id, name: SAVED.name, kind: 'pair', faces: SAVED.faces, about: SAVED.about, tags: [SHARED_TAG] });
  assert.equal(mix.custom, undefined);
});
