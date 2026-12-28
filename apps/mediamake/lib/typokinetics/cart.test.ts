import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToCart, cartPrompt, EMPTY_CART, inCart, MOST_ITEMS, MOST_NOTE, parseCart, parseStars, removeFromCart, setCartNote, setItemNote, setItemOn, toggleStar, useOnOf } from './cart';
import { fontLook, type Look } from './catalog';
import { customMix } from './font-mixes';

const look = (kind: Look['kind'], id: string, over: Partial<Look> = {}): Look => ({
  key: `${kind}/${id}`,
  kind,
  id,
  name: id,
  about: `About ${id}.`,
  group: 'Group',
  tags: [],
  prompt: `The ${id} prompt.`,
  ...over,
});

const GLOW = look('effect', 'chant-glow', { name: 'Chant Glow' });
const POP = look('effect', 'word-pop', { name: 'Word Pop' });
const BOX = look('layout', 'four-lines-box', { name: 'Four lines in a box' });
const MINE = fontLook(customMix('pair', [{ family: 'Lobster', weight: 400 }, { family: 'Inter', weight: 500 }])!);

test('a look is added once, and taken away by its key', () => {
  let cart = addToCart(EMPTY_CART, GLOW);
  assert.deepEqual(cart.items, [{ key: 'effect/chant-glow', kind: 'effect', id: 'chant-glow', name: 'Chant Glow', note: '', prompt: 'The chant-glow prompt.', on: 'all' }]);
  assert.equal(addToCart(cart, GLOW), cart);
  cart = addToCart(cart, BOX);
  assert.ok(inCart(cart, 'layout/four-lines-box'));
  cart = removeFromCart(cart, 'effect/chant-glow');
  assert.deepEqual(cart.items.map(item => item.key), ['layout/four-lines-box']);
  assert.equal(EMPTY_CART.items.length, 0);
});

test('a font mix I built carries its faces', () => {
  const cart = addToCart(EMPTY_CART, MINE);
  assert.equal(cart.items[0].mix?.faces[0].family, 'Lobster');
});

test('a cart holds a set number of looks, and a note a set number of letters', () => {
  let cart = EMPTY_CART;
  for (let n = 0; n < MOST_ITEMS + 5; n++) cart = addToCart(cart, look('effect', `style-${n}`));
  assert.equal(cart.items.length, MOST_ITEMS);
  cart = setItemNote(cart, 'effect/style-0', 'x'.repeat(MOST_NOTE + 10));
  assert.equal(cart.items[0].note.length, MOST_NOTE);
  assert.equal(setCartNote(cart, 'y'.repeat(MOST_NOTE + 10)).note.length, MOST_NOTE);
});

test('the prompt groups the picks by kind, puts my note first and ends with the note on all of it', () => {
  let cart = addToCart(addToCart(addToCart(EMPTY_CART, BOX), GLOW), POP);
  cart = setItemNote(cart, 'effect/chant-glow', '  for the chorus  ');
  cart = setCartNote(cart, 'Keep it calm.');
  const prompt = cartPrompt(cart, key => [GLOW, POP, BOX].find(l => l.key === key));
  assert.ok(prompt.startsWith('# Lyric typography: the look I want\n'));
  // effects before layouts, whatever order they were added in
  assert.ok(prompt.indexOf('## Word effects (2)') < prompt.indexOf('## Layouts (1)'));
  assert.ok(prompt.includes('### 1. Chant Glow\nMy note: for the chorus\n\nThe chant-glow prompt.'));
  assert.ok(prompt.includes('Fonts: I picked no font mix.'));
  assert.ok(prompt.includes('### 2. Word Pop\n\nThe word-pop prompt.'));
  assert.ok(prompt.includes('More than one word effect is picked'));
  assert.ok(!prompt.includes('More than one layout is picked'));
  assert.ok(!prompt.includes('## Font mixes'));
  assert.ok(prompt.endsWith('## My note on all of it\n\nKeep it calm.\n'));
});

test('the prompt reads a look as the shelf has it now, and as it was added when the shelf lost it', () => {
  const cart = addToCart(EMPTY_CART, GLOW);
  assert.ok(cartPrompt(cart, () => ({ ...GLOW, prompt: 'A newer prompt.' })).includes('A newer prompt.'));
  assert.ok(cartPrompt(cart, () => undefined).includes('The chant-glow prompt.'));
  assert.equal(cartPrompt(EMPTY_CART, () => undefined), '');
});

test('a stored cart is checked: what is not a cart item is left out', () => {
  const cart = setCartNote(setItemNote(addToCart(addToCart(EMPTY_CART, GLOW), MINE), 'effect/chant-glow', 'chorus'), 'all');
  assert.deepEqual(parseCart(JSON.stringify(cart)), cart);
  assert.deepEqual(parseCart(null), EMPTY_CART);
  assert.deepEqual(parseCart('{not json'), EMPTY_CART);
  assert.deepEqual(parseCart('{"items":"no"}'), EMPTY_CART);
  const odd = { items: [{ key: 'effect/../x', name: 'x', prompt: 'p' }, { key: 'effect/ok', name: 'Ok', prompt: 'p', note: 5 }, { key: 'effect/ok', name: 'Twice', prompt: 'p' }, null], note: 7 };
  assert.deepEqual(parseCart(JSON.stringify(odd)), { items: [{ key: 'effect/ok', kind: 'effect', id: 'ok', name: 'Ok', note: '', prompt: 'p', on: 'all' }], note: '' });
});

test('a word effect says which words it is used on; a look of another kind does not', () => {
  const HERO = look('effect', 'strike-impact', { name: 'Strike Impact', aWordAScreen: 'hero' });
  const LINE = look('sentence', 'typewriter', { name: 'Typewriter' });
  assert.equal(useOnOf(GLOW), 'all');
  assert.equal(useOnOf(HERO), 'hero');
  assert.equal(useOnOf(LINE), undefined);
  assert.equal(useOnOf(BOX), undefined);
  let cart = addToCart(addToCart(addToCart(addToCart(EMPTY_CART, GLOW), HERO), LINE), BOX);
  assert.deepEqual(cart.items.map(item => item.on), ['all', 'hero', undefined, undefined]);
  // every word is not said (it is what a word effect does); another choice is
  const find = (key: string) => [GLOW, HERO, LINE, BOX].find(l => l.key === key);
  let prompt = cartPrompt(cart, find);
  assert.ok(!prompt.includes('### 1. Chant Glow\nUse it on'));
  assert.ok(prompt.includes('### 2. Strike Impact\nUse it on: the hero words only'));
  assert.ok(prompt.includes('## Sentence effects (1)') && prompt.indexOf('## Word effects (2)') < prompt.indexOf('## Sentence effects (1)') && prompt.indexOf('## Sentence effects (1)') < prompt.indexOf('## Layouts (1)'));
  cart = setItemOn(cart, 'effect/chant-glow', 'normal');
  cart = setItemNote(cart, 'effect/chant-glow', 'verses');
  prompt = cartPrompt(cart, find);
  assert.ok(prompt.includes('### 1. Chant Glow\nMy note: verses\nUse it on: the normal words only'));
  // a sentence effect or a layout has no such choice
  assert.equal(setItemOn(cart, 'sentence/typewriter', 'hero').items[2].on, undefined);
  assert.equal(setItemOn(cart, 'layout/four-lines-box', 'hero').items[3].on, undefined);
  // and it is kept when the cart is read back, a wrong value read as every word
  assert.deepEqual(parseCart(JSON.stringify(cart)), cart);
  const odd = JSON.parse(JSON.stringify(cart)) as { items: { on?: unknown }[] };
  odd.items[1].on = 'everything';
  assert.equal(parseCart(JSON.stringify(odd)).items[1].on, 'all');
});

test('a stored key is read as the page has the look now', () => {
  const now = (key: string) => (key === 'effect/typewriter' ? 'sentence/typewriter' : key === 'layout/strike-impact' ? 'layout/bottom-impact' : key);
  const stored = { items: [{ key: 'effect/typewriter', name: 'Typewriter', prompt: 'p', on: 'hero' }, { key: 'layout/strike-impact', name: 'Strike Impact', prompt: 'p' }, { key: 'sentence/typewriter', name: 'Twice', prompt: 'p' }], note: '' };
  assert.deepEqual(parseCart(JSON.stringify(stored), now).items.map(item => [item.key, item.kind, item.on]), [
    ['sentence/typewriter', 'sentence', undefined],
    ['layout/bottom-impact', 'layout', undefined],
  ]);
  assert.deepEqual(parseStars(JSON.stringify(['effect/typewriter', 'sentence/typewriter', 'layout/strike-impact']), now), ['sentence/typewriter', 'layout/bottom-impact']);
});

test('stars: added, taken away, and checked when read back', () => {
  let stars = toggleStar([], 'effect/chant-glow');
  stars = toggleStar(stars, 'layout/one-word');
  assert.deepEqual(stars, ['effect/chant-glow', 'layout/one-word']);
  assert.deepEqual(toggleStar(stars, 'effect/chant-glow'), ['layout/one-word']);
  assert.deepEqual(parseStars(JSON.stringify([...stars, 'effect/chant-glow', 5, 'nonsense'])), stars);
  assert.deepEqual(parseStars('{'), []);
  assert.deepEqual(parseStars(null), []);
});

test('the font a look was tried in is never in the cart or its prompt; fonts come from the font mixes', () => {
  // a cart stored by the page as it was, with the font a look was seen in
  const old = { items: [{ key: 'effect/chant-glow', name: 'Chant Glow', prompt: 'The chant-glow prompt.', note: '', font: 'Lobster' }], note: '' };
  const cart = parseCart(JSON.stringify(old));
  assert.equal('font' in cart.items[0], false);
  assert.ok(!cartPrompt(cart, () => GLOW).includes('Lobster'));
  const withMix = cartPrompt(addToCart(cart, MINE), key => [GLOW, MINE].find(l => l.key === key));
  assert.ok(withMix.includes('Fonts: use only the font mixes below.'));
  assert.ok(withMix.includes('## Font mixes (1)'));
});

test('the settings I changed on a look follow its description; a look as it comes has none', () => {
  const cart = addToCart(addToCart(EMPTY_CART, GLOW), BOX);
  const prompt = cartPrompt(cart, key => [GLOW, BOX].find(l => l.key === key), look => (look.key === BOX.key ? ['- Text size: 120% of the size this layout gives its words.'] : []));
  assert.ok(prompt.includes('The four-lines-box prompt.\n\nSettings I changed on it (build it with these):\n- Text size: 120% of the size this layout gives its words.'));
  assert.equal(prompt.split('Settings I changed on it').length, 2);
});
