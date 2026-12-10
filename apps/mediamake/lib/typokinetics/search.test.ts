import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShelfCard } from './shelf';
import { facetCounts, readFilters, searchStyles, writeFilters, type StyleFilters } from './search';

const card = (id: string, name: string, rest: Partial<ShelfCard> = {}): ShelfCard => ({ id, name, about: '', scripts: ['latin'], ...rest });

const cards: ShelfCard[] = [
  card('chant-stack', 'Chant stack', { about: 'Words stacked like hand lettering on a sign', tags: ['lettering'], traits: { unit: 'word', lead: 'type', enter: ['fade', 'streak'] }, suits: ['chorus'], parts: ['layout'] }),
  card('plain-rise', 'Plain rise', { about: 'A quiet hand drawn rise', traits: { unit: ['line', 'word'], lead: ['footage'], enter: 'fade' }, suits: ['verse'] }),
  card('comet-trail', 'Comet trail', { about: 'Letters fly in', traits: { unit: 'letter', enter: 'streak' }, suits: ['chorus', 'drop'], scripts: ['latin', 'telugu'], options: [{ name: 'heroEffect', type: 'boolean', default: true }] }),
  card('night-sky', 'Night sky', { about: 'Words fall like a comet across the night', traits: { unit: 'line', lead: 'type' }, suits: ['verse'], needs: ['footage'] }),
  card('lettering-pop', 'Lettering pop', { about: 'Pops each letter', tags: ['chant'], traits: { unit: 'letter', enter: 'pop' }, suits: ['bridge'] }),
  card('zero', 'Zero', { about: 'Nothing special' }),
];
const ids = (list: ShelfCard[]) => list.map(c => c.id);

test('every word of the query must be found, in any field', () => {
  assert.deepEqual(ids(searchStyles(cards, { q: 'hand lettering chant' })), ['chant-stack']);
  // only some of the words: chant (name) and hand (about) but no "lettering"
  assert.deepEqual(ids(searchStyles(cards, { q: 'hand lettering' })), ['chant-stack']);
  assert.deepEqual(ids(searchStyles(cards, { q: 'Chant LETTERING' })).sort(), ['chant-stack', 'lettering-pop']);
});

test('a hit in the id or name ranks above an about hit', () => {
  assert.deepEqual(ids(searchStyles(cards, { q: 'comet' })), ['comet-trail', 'night-sky']);
});

test('with no query the order is by name', () => {
  assert.deepEqual(ids(searchStyles(cards, {})), ['chant-stack', 'comet-trail', 'lettering-pop', 'night-sky', 'plain-rise', 'zero']);
});

test('unit, lead and suits match a word or a list containing it', () => {
  assert.deepEqual(ids(searchStyles(cards, { unit: 'word' })), ['chant-stack', 'plain-rise']);
  assert.deepEqual(ids(searchStyles(cards, { suits: 'chorus' })), ['chant-stack', 'comet-trail']);
  assert.deepEqual(ids(searchStyles(cards, { lead: 'footage' })), ['plain-rise']);
  assert.deepEqual(ids(searchStyles(cards, { unit: 'word', suits: 'chorus' })), ['chant-stack']);
});

test('a trait group keeps a card with any of its words; groups all must match', () => {
  assert.deepEqual(ids(searchStyles(cards, { traits: { enter: ['fade', 'streak'] } })), ['chant-stack', 'comet-trail', 'plain-rise']);
  assert.deepEqual(ids(searchStyles(cards, { traits: { enter: ['fade', 'streak'], unit: ['letter'] } })), ['comet-trail']);
});

test('script keeps only cards whose scripts has it', () => {
  assert.deepEqual(ids(searchStyles(cards, { script: 'telugu' })), ['comet-trail']);
});

test('mixes keeps styles that offer a part or a heroEffect option', () => {
  assert.deepEqual(ids(searchStyles(cards, { mixes: true })), ['chant-stack', 'comet-trail']);
});

test('facetCounts counts under the other filters, not the group\'s own', () => {
  const f: StyleFilters = { unit: 'word', suits: 'chorus' };
  assert.deepEqual(facetCounts(cards, f, 'unit'), { word: 1, letter: 1, line: 0 });
  assert.deepEqual(facetCounts(cards, f, 'suits'), { chorus: 1, verse: 1, drop: 0, bridge: 0 });
  assert.deepEqual(facetCounts(cards, { traits: { enter: ['pop'] } }, 'enter'), { fade: 2, streak: 2, pop: 1 });
  assert.deepEqual(facetCounts(cards, { unit: 'letter' }, 'script'), { latin: 2, telugu: 1 });
});

test('readFilters(writeFilters(f)) gives f back', () => {
  const f: StyleFilters = { q: 'hand lettering', unit: 'word', lead: 'type', suits: 'chorus', traits: { enter: ['fade', 'streak'], exit: ['pop'] }, script: 'telugu', mixes: true };
  const params = writeFilters(f);
  assert.equal(params.get('star'), 'type');
  assert.equal(params.get('t.enter'), 'fade,streak');
  assert.equal(params.get('mix'), '1');
  assert.deepEqual(readFilters(params), f);
  assert.equal(writeFilters({ q: '', mixes: false, traits: { enter: [] } }).toString(), '');
  assert.deepEqual(readFilters(new URLSearchParams()), {});
});
