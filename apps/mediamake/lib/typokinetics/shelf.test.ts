import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildShelf } from '../../../../tools/typokinetics.mjs';
import { shelf, cardOf } from './shelf';

const here = path.dirname(fileURLToPath(import.meta.url));
const studioDir = path.resolve(here, '../../../studio');

/** A studio folder with the given cards (folder name, card) and a traits file. */
const makeStudio = (cards: [string, object][]) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-'));
  const root = path.join(dir, 'src', 'typokinetics');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'traits.json'), JSON.stringify({ unit: ['letter', 'word'] }));
  for (const [folder, card] of cards) {
    fs.mkdirSync(path.join(root, folder));
    fs.writeFileSync(path.join(root, folder, 'card.json'), JSON.stringify(card));
  }
  return dir;
};

test('buildShelf: cards sorted by id, a template left out, scripts default to latin', () => {
  const dir = makeStudio([
    ['zeta', { id: 'zeta', name: 'Zeta', about: 'Last.', sample: { file: 'x.mp4' } }],
    ['alpha', { id: 'alpha', name: 'Alpha', about: 'First.', scripts: ['latin', 'telugu'] }],
    ['_template', { id: '_template', name: 'Template', about: 'Not a style.' }],
  ]);
  const built = buildShelf(dir);
  assert.equal(built.schema, 'mediamake.typokinetics/v1');
  assert.deepEqual(built.traits, { unit: ['letter', 'word'] });
  assert.deepEqual(built.styles.map(s => s.id), ['alpha', 'zeta']);
  assert.deepEqual(built.styles[0].scripts, ['latin', 'telugu']);
  assert.deepEqual(built.styles[1].scripts, ['latin']);
  assert.equal('sample' in built.styles[1], false);
});

test('buildShelf: a card whose id is not its folder stops the build and names the folder', () => {
  const dir = makeStudio([['wrong-folder', { id: 'other', name: 'Other', about: 'Mismatch.' }]]);
  assert.throws(() => buildShelf(dir), /wrong-folder/);
});

test('buildShelf: a card with no name or about stops the build and names the folder', () => {
  const dir = makeStudio([['bare', { id: 'bare', name: 'Bare' }]]);
  assert.throws(() => buildShelf(dir), /bare/);
});

test('buildShelf on the real studio: 74 styles or more, each with id, name and about', () => {
  const built = buildShelf(studioDir);
  assert.ok(built.styles.length >= 74);
  for (const s of built.styles) assert.ok(s.id && s.name && s.about, s.id);
});

test('the built file, when it is there, is the same shelf', () => {
  if (!shelf) return;
  assert.ok(shelf.styles.length >= 74);
  assert.equal(cardOf(shelf.styles[0].id)?.id, shelf.styles[0].id);
  assert.equal(cardOf('no-such-style'), undefined);
});
