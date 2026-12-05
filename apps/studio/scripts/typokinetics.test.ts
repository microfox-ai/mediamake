// node --experimental-strip-types --test scripts/typokinetics.test.ts (npm run test:engine -w studio)
// The typokinetics shelf (src/typokinetics): its card format and its vocabulary of traits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCard, type Traits } from '../src/typokinetics/card.ts';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRAITS: Traits = JSON.parse(fs.readFileSync(path.join(STUDIO, 'src/typokinetics/traits.json'), 'utf8'));

test('parseCard: a minimal card passes and gets scripts ["latin"]', () => {
  const c = parseCard({ id: 'x', name: 'X', about: 'a' }, TRAITS);
  assert.deepEqual(c.scripts, ['latin']);
});

test('parseCard: a trait word outside the vocabulary is refused, naming it', () => {
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', traits: { unit: 'paragraph' } }, TRAITS), /unit.*paragraph/);
});

test('parseCard: an unknown key, a bad id and an http sample link are refused', () => {
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', colour: 'red' }, TRAITS));
  assert.throws(() => parseCard({ id: 'Bad Id', name: 'X', about: 'a' }, TRAITS), /id/);
  assert.throws(() => parseCard({ id: 'x', name: 'X', about: 'a', sample: { video: 'http://a/b.mp4' } }, TRAITS), /sample/);
});

test('traits.json has the fifteen groups and the fixed lists', () => {
  assert.deepEqual(Object.keys(TRAITS).sort(), ['build', 'drivenBy', 'emphasis', 'enter', 'exit', 'frame', 'graphics', 'handover', 'layout', 'lead', 'letterforms', 'material', 'picture', 'sustain', 'unit']);
  assert.deepEqual(TRAITS.build, ['replace', 'accumulate', 'world']);
});
