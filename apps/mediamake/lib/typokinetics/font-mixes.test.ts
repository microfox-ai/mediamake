import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAvailableFonts } from '@remotion/google-fonts';
import { customMix, FACES, FONT_MIXES, fontMixPrompt, parseMix } from './font-mixes';

const google = new Map(getAvailableFonts().map(font => [font.fontFamily, font]));

test('every mix has an id of its own and the number of faces its kind takes', () => {
  const ids = FONT_MIXES.map(mix => mix.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const mix of FONT_MIXES) {
    assert.match(mix.id, /^[a-z][a-z0-9-]*$/);
    const { least, most } = FACES[mix.kind];
    assert.ok(mix.faces.length >= least && mix.faces.length <= most, `${mix.id}: ${mix.faces.length} faces`);
    assert.ok(mix.about.length > 20, mix.id);
  }
});

test('every face is a Google font that has the weight and the style named', async () => {
  for (const mix of FONT_MIXES)
    for (const face of mix.faces) {
      const font = google.get(face.family);
      assert.ok(font, `${mix.id}: "${face.family}" is not a Google font`);
      const info = (await font.load()).getInfo() as { fonts: Record<string, Record<string, unknown>> };
      const style = face.italic ? 'italic' : 'normal';
      assert.ok(info.fonts[style]?.[String(face.weight)], `${mix.id}: ${face.family} has no ${style} ${face.weight}`);
    }
});

test('a prompt names every face and says how the faces are used', () => {
  for (const mix of FONT_MIXES) {
    const prompt = fontMixPrompt(mix);
    for (const face of mix.faces) assert.ok(prompt.includes(`${face.family} ${face.weight}`), `${mix.id}: ${face.family}`);
    assert.ok(prompt.includes('Rules:') && prompt.includes('Feel:'), mix.id);
  }
  assert.match(fontMixPrompt(FONT_MIXES.find(mix => mix.kind === 'pair')!), /Hero words: .*Every other word: /);
  assert.match(fontMixPrompt(FONT_MIXES.find(mix => mix.kind === 'group')!), /a different face for each shot/);
});

test('a mix of my own is named from its faces, and needs enough of them', () => {
  const mine = customMix('pair', [
    { family: 'Lobster', weight: 400 },
    { family: 'Inter', weight: 500, caps: true },
  ]);
  assert.equal(mine?.name, 'Lobster over Inter');
  assert.equal(mine?.id, 'custom-pair-lobster-400-inter-500-caps');
  assert.equal(mine?.custom, true);
  assert.equal(customMix('pair', [{ family: 'Lobster', weight: 400 }]), null);
  assert.equal(customMix('group', [{ family: '', weight: 400 }, { family: 'Inter', weight: 400 }]), null);
  // more faces than a kind takes: the first ones
  assert.equal(customMix('single', [{ family: 'Lobster', weight: 400 }, { family: 'Inter', weight: 400 }])?.faces.length, 1);
});

test('a stored mix is checked before it is used', () => {
  const mine = customMix('group', [{ family: 'Lobster', weight: 400 }, { family: 'Inter', weight: 700, italic: true }])!;
  assert.deepEqual(parseMix(JSON.parse(JSON.stringify(mine))), mine);
  assert.equal(parseMix(null), null);
  assert.equal(parseMix({ kind: 'trio', faces: [] }), null);
  assert.equal(parseMix({ kind: 'single', faces: [{ family: 'Inter"; }', weight: 400 }] }), null);
  assert.equal(parseMix({ kind: 'single', faces: [{ family: 'Inter', weight: 5000 }] }), null);
});

test('a specimen shows one font big and small, a pair around its hero word, a group a phrase a face', async () => {
  const { specimen, fontMixOf } = await import('./font-mixes');
  const lines = [{ text: 'Hold the line' }, { text: 'We rise when the morning comes' }];
  assert.deepEqual(specimen(fontMixOf('anton')!, lines), [
    { text: 'Hold the line', face: 0, size: 0.2 },
    { text: 'We rise when the morning comes', face: 0, size: 0.085 },
  ]);
  assert.deepEqual(specimen(fontMixOf('anton-inter')!, lines), [
    { text: 'Hold the', face: 1, size: 0.075 },
    { text: 'line', face: 0, size: 0.3 },
  ]);
  assert.deepEqual(specimen(fontMixOf('anton-inter')!, [{ text: 'We rise when the morning comes' }]).map(row => row.text), ['We rise when the', 'morning', 'comes']);
  const group = specimen(fontMixOf('hand-drawn')!, lines);
  assert.deepEqual(group.map(row => row.face), [0, 1, 2, 3, 4]);
  assert.deepEqual(group.map(row => row.text), ['Hold the line', 'We rise when', 'the morning comes', 'Hold the line', 'We rise when']);
  assert.ok(group.reduce((sum, row) => sum + row.size * 1.25, 0) <= 0.84 + 1e-9);
  assert.deepEqual(specimen(fontMixOf('anton')!, [{ text: '  ' }]), []);
});
