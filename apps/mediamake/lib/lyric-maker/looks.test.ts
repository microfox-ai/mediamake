import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LYRIC_LOOKS, TEMPLATES } from '../cloud-library/templates';
import {
  applyLook,
  dropLinkKeys,
  filterLooks,
  freeName,
  isSafeScore,
  lookFields,
  lookFileText,
  lookRef,
  LOOKS,
  readLink,
  readLookRef,
  saveSentence,
  scoreFromParam,
  scoreToParam,
  unsharableSection,
  unsharableSentence,
  type LookRow,
} from './looks';
import { parseTypeFile, TYPE_SCHEMA, type TypeFile } from './type-file';
import type { TypeScore } from './types';

const SPACE = '0123456789abcdef01234567';

const file = (score: TypeScore): TypeFile => ({ schema: TYPE_SCHEMA, score, savedAt: '2026-12-10T10:00:00.000Z', from: 'lyric-maker', engine: '1.6.0' });

/* ---------- The template ---------- */

test('the Lyric looks template: nothing required, one look slot of json holding one file, named by its name', () => {
  assert.equal(TEMPLATES[LOOKS], LYRIC_LOOKS);
  assert.equal(LYRIC_LOOKS.id, 'lyric-looks');
  assert.equal(LYRIC_LOOKS.name, 'Lyric looks');
  assert.equal(LYRIC_LOOKS.noun, 'look');
  assert.equal(LYRIC_LOOKS.titleField, 'name');
  assert.deepEqual(
    LYRIC_LOOKS.fields.map(f => [f.key, f.kind]),
    [
      ['name', 'text'],
      ['styles', 'tags'],
      ['sections', 'tags'],
      ['suits', 'text'],
      ['notes', 'longtext'],
      ['madeOn', 'text'],
      ['engine', 'text'],
    ],
  );
  assert.ok(LYRIC_LOOKS.fields.every(f => !('required' in f)));
  assert.deepEqual(LYRIC_LOOKS.slots, [{ key: 'look', label: 'Look', accepts: ['json'], many: false, hint: LYRIC_LOOKS.slots[0].hint }]);
  assert.ok(LYRIC_LOOKS.guide.includes('Add the new look "'));
  assert.match(LYRIC_LOOKS.guide, /never written by hand/);
});

/* ---------- Fields ---------- */

test('lookFields: the distinct styles (a pair counts once, the default first) and the section keys without default', () => {
  const score: TypeScore = { default: ['kinetic', { size: 90 }], chorus: 'balloon-letters', chant: ['kinetic', { size: 60 }], bridge: 'balloon-letters' };
  const fields = lookFields(score, { name: 'Neon chant', suits: 'a slow chant', engine: '1.6.0' });
  assert.deepEqual(fields.styles, ['kinetic', 'balloon-letters']);
  assert.deepEqual(fields.sections, ['chorus', 'chant', 'bridge']);
  assert.equal(fields.name, 'Neon chant');
  assert.equal(fields.suits, 'a slow chant');
  assert.equal(fields.engine, '1.6.0');
  assert.ok(!('notes' in fields) && !('madeOn' in fields));
});

test('lookFileText: type.json\'s shape without earlier', () => {
  const text = lookFileText({ score: { default: 'kinetic' }, picture: 'light', engine: '1.6.0', savedAt: '2026-12-10T10:00:00.000Z' });
  const read = parseTypeFile(text);
  assert.ok(read);
  assert.deepEqual(read.score, { default: 'kinetic' });
  assert.equal(read.picture, 'light');
  assert.ok(!('earlier' in JSON.parse(text)));
});

/* ---------- Laying a look on a song ---------- */

test('applyLook reports a style the shelf lacks and a section the song lacks, and leaves the score as saved', () => {
  const score: TypeScore = { default: ['kinetic', { size: 90 }], chorus: 'gone-style', chant: 'kinetic' };
  const out = applyLook(file(score), ['kinetic', 'balloon-letters'], ['verse', 'chorus']);
  assert.deepEqual(out.score, score);
  assert.deepEqual(out.missing, ['gone-style']);
  assert.deepEqual(out.unused, ['chant']);
  // sample lines have no sections: every section is unused, kept in the score
  assert.deepEqual(applyLook(file(score), ['kinetic', 'gone-style'], []).unused, ['chorus', 'chant']);
});

/* ---------- ?look= ---------- */

test('lookRef and readLookRef give both back; anything else is null', () => {
  assert.deepEqual(readLookRef(lookRef(SPACE, 'neon-chant')), { space: SPACE, entry: 'neon-chant' });
  assert.equal(readLookRef('x'), null);
  assert.equal(readLookRef(null), null);
  assert.equal(readLookRef(`${SPACE}/neon-chant/x`), null);
  assert.equal(readLookRef(`${SPACE}/../x`), null);
  assert.equal(readLookRef(`${SPACE}/Neon Chant`), null);
  assert.equal(readLookRef('not-an-id/neon-chant'), null);
  assert.equal(readLookRef(`${SPACE}x/neon-chant`), null);
  assert.equal(readLookRef(`${SPACE}/neon-chant?x=1`), null);
});

/* ---------- ?s= ---------- */

test('scoreFromParam(scoreToParam(score)) is the score; a score over the cap gives null', () => {
  const score: TypeScore = { default: ['kinetic', { size: 90, comet: { speed: 9000 } }], chorus: 'balloon-letters', 'verse 2': ['kinetic', { face: 'Modak', on: true }] };
  const param = scoreToParam(score);
  assert.ok(param);
  assert.match(param, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(scoreFromParam(param), score);
  // a line in another script survives the trip
  const telugu: TypeScore = { default: ['kinetic', { words: 'నీలి ఆకాశం కింద పాట' }] };
  assert.deepEqual(scoreFromParam(scoreToParam(telugu)), telugu);
  const big: TypeScore = { default: ['kinetic', { words: 'x'.repeat(5000) }] };
  assert.equal(scoreToParam(big), null);
});

const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('scoreFromParam: anything that is not a score is null (a link is someone else\'s text)', () => {
  assert.equal(scoreFromParam(null), null);
  assert.equal(scoreFromParam(''), null);
  assert.equal(scoreFromParam('%%'), null);
  assert.equal(scoreFromParam(pack({ hello: 'there' })), null);
  assert.equal(scoreFromParam(pack([1, 2])), null);
  assert.equal(scoreFromParam(pack('kinetic')), null);
  // a style id holding a slash or a dot
  assert.equal(scoreFromParam(pack({ default: '../kinetic' })), null);
  assert.equal(scoreFromParam(pack({ default: 'kinetic/x' })), null);
  assert.equal(scoreFromParam(pack({ default: 'kinetic.tsx' })), null);
  assert.equal(scoreFromParam(pack({ default: ['a.b', {}] })), null);
  // a section label of unsafe characters
  assert.equal(scoreFromParam(pack({ default: 'kinetic', 'chorus/../x': 'kinetic' })), null);
  assert.equal(scoreFromParam(pack({ default: 'kinetic', '<b>': 'kinetic' })), null);
  // prototype keys, as a section or as an option
  assert.equal(scoreFromParam(Buffer.from('{"default":"kinetic","__proto__":"kinetic"}').toString('base64url')), null);
  assert.equal(scoreFromParam(pack({ default: 'kinetic', constructor: 'kinetic' })), null);
  assert.equal(scoreFromParam(pack({ default: 'kinetic', prototype: 'kinetic' })), null);
  assert.equal(scoreFromParam(Buffer.from('{"default":["kinetic",{"__proto__":{"x":1}}]}').toString('base64url')), null);
  assert.equal(scoreFromParam(pack({ default: ['kinetic', { constructor: 1 }] })), null);
  // options that are not plain JSON scalars (or groups of them, as dotted option names make)
  assert.equal(scoreFromParam(pack({ default: ['kinetic', { size: [1, 2] }] })), null);
  assert.equal(scoreFromParam(pack({ default: ['kinetic', { a: { b: { c: { d: 1 } } } }] })), null);
  assert.equal(scoreFromParam(pack({ default: ['kinetic', { size: null }] })), null);
  assert.equal(scoreFromParam(pack({ default: ['kinetic', ['x']] })), null);
  assert.equal(scoreFromParam(pack({ default: ['kinetic', {}, 'extra'] })), null);
  // no default
  assert.equal(scoreFromParam(pack({ chorus: 'kinetic' })), null);
  // over the cap before it is even read
  assert.equal(scoreFromParam('a'.repeat(4001)), null);
});

test('readLink: ?s= over ?look= over ?style=, and a bad one is said and makes no call', () => {
  const s = scoreToParam({ default: 'kinetic' })!;
  const both = readLink(new URLSearchParams({ s, look: lookRef(SPACE, 'neon-chant'), style: 'balloon-letters' }));
  assert.deepEqual(both, { score: { default: 'kinetic' }, bad: [] });
  assert.deepEqual(readLink(new URLSearchParams({ look: lookRef(SPACE, 'neon-chant'), style: 'balloon-letters' })), { look: { space: SPACE, entry: 'neon-chant' }, bad: [] });
  assert.deepEqual(readLink(new URLSearchParams({ style: 'balloon-letters' })), { bad: [] });
  // a bad ?s= falls through to the look, and is said
  assert.deepEqual(readLink(new URLSearchParams({ s: '%%', look: lookRef(SPACE, 'neon-chant') })), { look: { space: SPACE, entry: 'neon-chant' }, bad: ['s'] });
  assert.deepEqual(readLink(new URLSearchParams({ look: 'nope' })), { bad: ['look'] });
});

test('dropLinkKeys takes ?s= and ?look= out of the address and leaves the rest', () => {
  assert.equal(dropLinkKeys('s=abc&style=kinetic&look=x%2Fy&q=neon'), 'style=kinetic&q=neon');
  assert.equal(dropLinkKeys('s=abc'), '');
});

/* ---------- Saving ---------- */

test('the sentence the Library asks before a save, with the collection made when the space has none', () => {
  assert.equal(saveSentence({ name: 'Neon chant', space: 'Personal', made: false }), 'Add the new look "Neon chant" to the Lyric looks collection of the Personal space (cloud)?');
  assert.equal(
    saveSentence({ name: 'Neon chant', space: 'Personal', made: true }),
    'Add the new look "Neon chant" to the Lyric looks collection of the Personal space (cloud) and make the Lyric looks collection there?',
  );
  assert.equal(
    saveSentence({ name: 'Neon chant', space: 'Blue Sky Band', made: false, replace: true }),
    'Replace the look "Neon chant" in the Lyric looks collection of the Blue Sky Band space (cloud)? What it holds now stays in its history.',
  );
});

test('freeName: "<name> 2", then 3, never one that is taken (any case, same id)', () => {
  assert.equal(freeName('Neon chant', ['Neon chant']), 'Neon chant 2');
  assert.equal(freeName('Neon chant', ['neon chant', 'Neon chant 2', 'NEON-CHANT 3']), 'Neon chant 4');
  assert.equal(freeName('Neon chant', []), 'Neon chant');
});

/* ---------- Searching My looks ---------- */

const row = (name: string, more: Partial<LookRow> = {}): LookRow => ({ ref: `lyric-looks/${name.toLowerCase().replace(/ /g, '-')}`, space: SPACE, spaceName: 'Personal', entry: name.toLowerCase().replace(/ /g, '-'), name, styles: [], sections: [], card: '', ...more });

test('filterLooks searches name, styles (by id and by name), suits and notes', () => {
  const looks = [
    row('Neon chant', { styles: ['kinetic'], suits: 'a slow chant' }),
    row('Paper rain', { styles: ['balloon-letters'], notes: 'for the rainy song' }),
  ];
  const names = (q: string) => filterLooks(looks, q, id => (id === 'balloon-letters' ? 'Balloon letters' : id)).map(l => l.name);
  assert.deepEqual(names(''), ['Neon chant', 'Paper rain']);
  assert.deepEqual(names('neon'), ['Neon chant']);
  assert.deepEqual(names('balloon'), ['Paper rain']);
  assert.deepEqual(names('slow'), ['Neon chant']);
  assert.deepEqual(names('rainy song'), ['Paper rain']);
  assert.deepEqual(names('kinetic rain'), []);
});

test('isSafeScore: a string option is at most 500 characters', () => {
  assert.equal(isSafeScore({ default: ['kinetic', { words: 'a'.repeat(500) }] }), true);
  assert.equal(isSafeScore({ default: ['kinetic', { words: 'a'.repeat(501) }] }), false);
  assert.equal(isSafeScore({ default: ['kinetic', { group: { words: 'a'.repeat(501) } }] }), false);
});

test('a section a link or a look can\'t carry is named before anything is written', () => {
  assert.equal(unsharableSection({ default: 'kinetic', chorus: 'kinetic', 'pre chorus_2': 'kinetic', 'నీలి-ఆకాశం': 'kinetic' }), null);
  for (const bad of ['chorus!', 'verse (2)', '-lead', 'a'.repeat(41)]) {
    const score: TypeScore = { default: 'kinetic', verse: 'kinetic', [bad]: 'kinetic' };
    assert.equal(unsharableSection(score), bad);
    // the same score is what a link or a look would refuse on the way in
    assert.equal(isSafeScore(score), false);
    assert.equal(scoreFromParam(scoreToParam(score)), null);
  }
  assert.equal(unsharableSentence('chorus!'), 'The section "chorus!" can\'t be shared: a section\'s name can hold only letters, digits, spaces, - and _, up to 40 characters.');
});
