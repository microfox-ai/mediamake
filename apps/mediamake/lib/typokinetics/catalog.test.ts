import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A_WORD_A_SCREEN, BOTH_TABS, catalogOf, effectLooks, findLooks, groupsOf, layoutLooks, STYLED, styleRef, takesFont } from './catalog';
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

test('a style whose star is its layout is a layout; every other style is a word effect', () => {
  assert.deepEqual(effectLooks(CARDS).map(look => look.key), ['effect/chant-glow', 'effect/rumble']);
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
  const [glow, rumble] = effectLooks(CARDS);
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
  const looks = effectLooks(CARDS);
  assert.deepEqual(findLooks(looks, { q: 'glow chant' }).map(look => look.id), ['chant-glow']);
  assert.deepEqual(findLooks(looks, { q: 'GLOW  ' }).map(look => look.id), ['chant-glow']);
  assert.deepEqual(findLooks(looks, { q: 'glow rumble' }), []);
  assert.deepEqual(findLooks(looks, { group: 'Lettering' }).map(look => look.id), ['rumble']);
  assert.deepEqual(findLooks(looks, { starred: new Set(['effect/rumble']) }).map(look => look.id), ['rumble']);
  assert.equal(findLooks(looks, {}).length, 2);
  // a font's name finds its mixes
  assert.ok(findLooks(catalogOf(CARDS).fonts, { q: 'anton' }).length >= 2);
});

test('the filter words come in a fixed order, with how many looks each has', () => {
  assert.deepEqual(groupsOf(effectLooks(CARDS)), [
    { group: 'On screen', count: 1 },
    { group: 'Lettering', count: 1 },
  ]);
  const layouts = groupsOf(layoutLooks(CARDS)).map(g => g.group);
  assert.deepEqual(layouts, ['One word', 'A few words', 'A line', 'A block', STYLED]);
});

test('the real shelf: every look has a key of its own and a prompt, and nothing is lost', () => {
  assert.ok(shelf, 'typokinetics.json is missing: run `node tools/typokinetics.mjs index`');
  const catalog = catalogOf(shelf.styles);
  const all = [...catalog.effect, ...catalog.layout, ...catalog.fonts];
  assert.equal(new Set(all.map(look => look.key)).size, all.length);
  // a style is one look, but for the ones that are a word effect and a layout both
  assert.equal(catalog.effect.length + catalog.layout.length, shelf.styles.length + LAYOUTS.length + BOTH_TABS.length);
  for (const id of BOTH_TABS) {
    const [effect, layout] = [catalog.effect.find(look => look.id === id), catalog.layout.find(look => look.id === id)];
    assert.ok(effect && layout, `${id} is in both tabs`);
    assert.ok(effect.aWordAScreen && !layout.aWordAScreen, `${id}: a word a screen as a word effect, its own lines as a layout`);
  }
  // styles that set lines but are shown and picked a word a screen: word effects, marked so, each with how its words are given
  for (const [id, how] of Object.entries(A_WORD_A_SCREEN)) {
    const effect = catalog.effect.find(look => look.id === id);
    assert.ok(effect, `${id} is a word effect`);
    assert.equal(effect.aWordAScreen, how);
    assert.ok(effect.wordByWord && effect.prompt.includes('Use it one word at a time'));
  }
  assert.equal(A_WORD_A_SCREEN['comet-streak'], 'hero');
  // made for one word at a time: the ones that show a single word in the middle, findable by a filter and by a search
  const byWord = findLooks(catalog.effect, { wordByWord: true }).map(look => look.id);
  for (const id of ['balloon-letters', 'font-flicker', 'beat-flip', 'boiling-block', 'blob-morph', 'pixel-wipe', 'comet-streak', 'letter-scatter']) assert.ok(byWord.includes(id), `${id} is word by word`);
  for (const id of ['chant-glow', 'racing-metal', 'neon-sign', 'typewriter']) assert.ok(!byWord.includes(id), `${id} is not word by word`);
  assert.deepEqual(findLooks(catalog.effect, { q: 'word by word' }).map(look => look.id).filter(id => byWord.includes(id)).sort(), [...byWord].sort());
  assert.ok(findLooks(catalog.layout, { wordByWord: true }).length === 0, 'only word effects are word by word');
  // the looks made from the rap lyric video: its layout, its word effect, its two faces
  const strike = catalog.layout.find(look => look.key === 'layout/strike-impact');
  assert.ok(strike && strike.style === 'strike-impact', 'Strike Impact is a layout, drawn by its style');
  for (const part of ['Shots:', 'Rows of a shot:', 'Size:', 'Timing:', 'Never:']) assert.ok(strike.prompt.includes(part), `its prompt says "${part}"`);
  assert.ok(!catalog.effect.some(look => look.id === 'strike-impact'));
  assert.ok(catalog.effect.some(look => look.key === 'effect/racing-metal'), 'Racing Metal is its word effect');
  assert.ok(catalog.fonts.some(look => look.key === 'fonts/racing-metal'));
  assert.equal(catalog.fonts.length, FONT_MIXES.length);
  for (const look of all) {
    assert.match(look.key, /^(effect|layout|fonts)\/[a-z][a-z0-9-]*$/);
    assert.ok(look.prompt.length > 80, look.key);
    assert.ok(look.group, look.key);
  }
  assert.ok(catalog.effect.some(look => look.id === 'chant-glow'));
  assert.ok(!catalog.effect.some(look => look.group === 'Other'), 'a style leads with a word the page has no name for');
});
