import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A_WORD_A_SCREEN, BOTH_TABS, catalogOf, facesOf, keysBefore, keysNow, sentenceLooks, effectLooks, findLooks, groupsOf, layoutLooks, STYLED, styleRef, takesFont } from './catalog';
import { FONT_MIXES } from './font-mixes';
import { LAYOUTS } from './layouts';
import { shelf, type ShelfCard } from './shelf';

const card = (over: Partial<ShelfCard> & { id: string }): ShelfCard => ({ name: over.id, about: `About ${over.id}.`, scripts: ['latin'], ...over });

const GLOW = card({
  id: 'chant-glow',
  name: 'Chant Glow',
  about: 'A warm glow swells on each word as it is sung.',
  traits: { unit: 'sentence', lead: 'sustain', enter: ['fade'], sustain: ['glow', 'hold'], material: ['glow', 'particles'], emphasis: ['none'] },
  tags: ['chant', 'dust'],
  suits: ['chant'],
  options: [
    { name: 'size', type: 'number', default: 92 },
    { name: 'font', type: 'font', default: 'Mukta' },
  ],
});
const RUMBLE = card({ id: 'rumble', name: 'Rumble', traits: { lead: 'letterforms' } });
const POSTER = card({
  id: 'still-poster',
  name: 'Still Poster',
  traits: { unit: 'block', lead: 'layout', layout: ['stacked rows', 'grid'] },
  options: [
    { name: 'fonts.hero', type: 'font', default: 'Anton' },
    { name: 'fonts.rest', type: 'font', default: 'Inter' },
  ],
});
const CARDS = [GLOW, RUMBLE, POSTER];

test('a style whose star is its layout is a layout; another is a sentence effect, a word effect, or both', () => {
  // Chant Glow sets a line, and is shown a word a screen too; Rumble only sets lines
  assert.deepEqual(effectLooks(CARDS).map(look => look.key), ['effect/chant-glow']);
  assert.deepEqual(sentenceLooks(CARDS).map(look => look.key), ['sentence/chant-glow', 'sentence/rumble']);
  const layouts = layoutLooks(CARDS);
  assert.equal(layouts.length, LAYOUTS.length + 1);
  assert.equal(layouts[layouts.length - 1].key, 'layout/still-poster');
  assert.equal(layouts[layouts.length - 1].group, STYLED);
  assert.equal(layouts[0].layout, LAYOUTS[0].id);
});

test("an effect's prompt names the style, says what it does and what to take from it", () => {
  const [glow] = effectLooks(CARDS);
  assert.equal(glow.group, 'On screen');
  assert.ok(glow.prompt.includes('`chant-glow`'));
  assert.ok(glow.prompt.includes('A warm glow swells on each word as it is sung.'));
  assert.ok(glow.prompt.includes('While on screen: glow, hold.'));
  assert.ok(glow.prompt.includes('Made of: glow, particles.'));
  // "none" is not a way to stand out
  assert.ok(!glow.prompt.includes('Hero words stand out by'));
  assert.ok(glow.prompt.includes('Take the word effect from this style'));
  assert.ok(layoutLooks(CARDS).at(-1)!.prompt.includes('Arrangement: stacked rows, grid.'));
});

test('a style with a font option can be drawn in another font; one with its own lettering cannot', () => {
  const [glow, rumble] = sentenceLooks(CARDS);
  assert.equal(takesFont(glow), true);
  assert.equal(takesFont(rumble), false);
  assert.equal(styleRef(glow, null), 'chant-glow');
  assert.deepEqual(styleRef(glow, 'Bebas Neue'), ['chant-glow', { font: 'Bebas Neue' }]);
  assert.equal(styleRef(rumble, 'Bebas Neue'), 'rumble');
  // the settings a person changed go with it, a dotted name as a path
  assert.deepEqual(styleRef(rumble, 'Bebas Neue', { size: 1.4, 'comet.speed': 2 }), ['rumble', { size: 1.4, comet: { speed: 2 } }]);
  assert.deepEqual(styleRef(glow, 'Bebas Neue', { glow: 0.5 }), ['chant-glow', { glow: 0.5, font: 'Bebas Neue' }]);
  // every font option of the style, a dotted one inside its object
  assert.deepEqual(styleRef(layoutLooks(CARDS).at(-1)!, 'Lobster'), ['still-poster', { fonts: { hero: 'Lobster', rest: 'Lobster' } }]);
  assert.throws(() => styleRef(layoutLooks(CARDS)[0], 'Lobster'));
});

test('the search wants every word, anywhere in a look; the filter and the stars narrow it', () => {
  const looks = sentenceLooks(CARDS);
  assert.deepEqual(findLooks(looks, { q: 'glow chant' }).map(look => look.id), ['chant-glow']);
  assert.deepEqual(findLooks(looks, { q: 'GLOW  ' }).map(look => look.id), ['chant-glow']);
  assert.deepEqual(findLooks(looks, { q: 'glow rumble' }), []);
  assert.deepEqual(findLooks(looks, { group: 'Lettering' }).map(look => look.id), ['rumble']);
  assert.deepEqual(findLooks(looks, { starred: new Set(['sentence/rumble']) }).map(look => look.id), ['rumble']);
  assert.equal(findLooks(looks, {}).length, 2);
  // a font's name finds its mixes
  assert.ok(findLooks(catalogOf(CARDS).fonts, { q: 'anton' }).length >= 2);
});

test('the filter words come in a fixed order, with how many looks each has', () => {
  assert.deepEqual(groupsOf(sentenceLooks(CARDS)), [
    { group: 'On screen', count: 1 },
    { group: 'Lettering', count: 1 },
  ]);
  const layouts = groupsOf(layoutLooks(CARDS)).map(g => g.group);
  assert.deepEqual(layouts, ['One word', 'A few words', 'A line', 'A block', STYLED]);
});

test('the real shelf: every look has a key of its own and a prompt, and nothing is lost', () => {
  assert.ok(shelf, 'typokinetics.json is missing: run `node tools/typokinetics.mjs index`');
  const catalog = catalogOf(shelf.styles);
  const all = [...catalog.effect, ...catalog.sentence, ...catalog.layout, ...catalog.fonts];
  assert.equal(new Set(all.map(look => look.key)).size, all.length);
  // every style is a look somewhere, and no look is of a style the shelf lacks
  for (const style of shelf.styles) assert.ok(all.some(look => look.style === style.id), `${style.id} is nowhere on the page`);
  for (const id of BOTH_TABS) {
    const [effect, layout] = [catalog.effect.find(look => look.id === id), catalog.layout.find(look => look.id === id)];
    assert.ok(effect && layout, `${id} is in both tabs`);
    assert.ok(effect.aWordAScreen && !layout.aWordAScreen, `${id}: a word a screen as a word effect, its own lines as a layout`);
  }
  // styles that set lines but are shown and picked a word a screen: word effects, each with how its words are given
  for (const [id, how] of Object.entries(A_WORD_A_SCREEN)) {
    const effect = catalog.effect.find(look => look.id === id);
    assert.ok(effect, `${id} is a word effect`);
    assert.equal(effect.aWordAScreen, how);
    assert.ok(effect.prompt.startsWith('Word effect:') && effect.prompt.includes('Use it one word at a time'));
  }
  assert.equal(A_WORD_A_SCREEN['comet-streak'], 'hero');
  assert.equal(A_WORD_A_SCREEN['strike-impact'], 'hero');
  // the word effects are the styles made for one word at a time and the ones shown that way; the rest are sentence effects
  const words = catalog.effect.map(look => look.id);
  const sentences = catalog.sentence.map(look => look.id);
  for (const id of ['balloon-letters', 'font-flicker', 'beat-flip', 'boiling-block', 'blob-morph', 'pixel-wipe', 'comet-streak', 'letter-scatter', 'chant-glow', 'decode', 'glyph-morph', 'neon-sign', 'strike-impact'])
    assert.ok(words.includes(id), `${id} is a word effect`);
  for (const id of ['chant-glow', 'neon-sign', 'decode', 'glyph-morph', 'comet-streak', 'letter-scatter', 'typewriter', 'kinetic']) assert.ok(sentences.includes(id), `${id} is a sentence effect`);
  for (const id of ['balloon-letters', 'beat-flip', 'pixel-wipe', 'boiling-block', 'strike-impact']) assert.ok(!sentences.includes(id), `${id} is a word effect only`);
  for (const id of ['typewriter', 'kinetic', 'bottom-impact']) assert.ok(!words.includes(id), `${id} is not a word effect`);
  for (const look of catalog.sentence) assert.ok(look.prompt.startsWith('Sentence effect:') && !look.aWordAScreen, look.key);
  // the looks made from the rap lyric video: its layout, its word effect, its two faces
  const bottom = catalog.layout.find(look => look.key === 'layout/bottom-impact');
  assert.ok(bottom && bottom.style === 'bottom-impact' && bottom.name === 'Bottom Impact', 'Bottom Impact is a layout, drawn by its style');
  for (const part of ['Shots:', 'Rows of a shot:', 'Size:', 'Timing:', 'Never:']) assert.ok(bottom.prompt.includes(part), `its prompt says "${part}"`);
  const strike = catalog.effect.find(look => look.key === 'effect/strike-impact');
  assert.ok(strike && strike.name === 'Strike Impact', 'Strike Impact is the hero word effect');
  assert.ok(catalog.fonts.some(look => look.key === 'fonts/racing-metal'));
  assert.equal(catalog.fonts.length, FONT_MIXES.length);
  for (const look of all) {
    assert.match(look.key, /^(effect|sentence|layout|fonts)\/[a-z][a-z0-9-]*$/);
    assert.ok(look.prompt.length > 80, look.key);
    assert.ok(look.group, look.key);
  }
  assert.ok(catalog.effect.some(look => look.id === 'chant-glow'));
  assert.ok(!catalog.effect.some(look => look.group === 'Other'), 'a style leads with a word the page has no name for');
});

test('a stored key is read as the page has the looks now: a renamed look, and an effect that became a sentence effect', () => {
  assert.ok(shelf);
  const catalog = catalogOf(shelf.styles);
  const now = keysNow(catalog);
  const before = keysBefore(catalog);
  assert.equal(now('layout/strike-impact'), 'layout/bottom-impact');
  assert.equal(now('effect/racing-metal'), 'effect/strike-impact');
  // a style that is only a sentence effect now
  assert.equal(now('effect/typewriter'), 'sentence/typewriter');
  // one that is both keeps its word effect; one the page has is kept as it is; one it never had is left alone
  assert.equal(now('effect/chant-glow'), 'effect/chant-glow');
  assert.equal(now('layout/four-lines-box'), 'layout/four-lines-box');
  assert.equal(now('effect/no-such-style'), 'effect/no-such-style');
  assert.equal(now('fonts/anton'), 'fonts/anton');
  assert.deepEqual(before('layout/bottom-impact'), ['layout/strike-impact']);
  assert.deepEqual(before('sentence/typewriter'), ['effect/typewriter']);
  assert.deepEqual(before('sentence/chant-glow'), []);
  assert.deepEqual(before('effect/strike-impact'), ['effect/racing-metal']);
});

test('a font mix gives a style two faces: its hero option the hero face, the others the normal one', () => {
  const pair = FONT_MIXES.find(mix => mix.id === 'racing-metal')!;
  assert.deepEqual(facesOf(pair), { hero: 'Metal Mania', normal: 'Racing Sans One' });
  assert.deepEqual(facesOf(FONT_MIXES.find(mix => mix.kind === 'single')!), { hero: FONT_MIXES.find(mix => mix.kind === 'single')!.faces[0].family, normal: FONT_MIXES.find(mix => mix.kind === 'single')!.faces[0].family });
  const [poster] = layoutLooks(CARDS).slice(-1);
  assert.deepEqual(styleRef(poster, facesOf(pair)), ['still-poster', { fonts: { hero: 'Metal Mania', rest: 'Racing Sans One' } }]);
  // a word effect with one font option draws its word in the hero face
  const glow = effectLooks([{ ...GLOW, traits: { ...GLOW.traits, layout: ['one word centred'], unit: 'word' } }])[0];
  assert.deepEqual(styleRef(glow, facesOf(pair)), ['chant-glow', { font: 'Metal Mania' }]);
});
