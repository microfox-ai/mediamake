import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogOf } from './catalog';
import { changedOf, changedValues, fits, labelOf, nameOf, parseSettings, resetValues, settingLines, settingsOf, setValue, shown, valueOf, type AllValues } from './settings';
import { shelf } from './shelf';

const CATALOG = catalogOf(shelf?.styles ?? []);
const look = (key: string) => Object.values(CATALOG).flat().find(one => one.key === key)!;

const GLOW = look('effect/chant-glow');
const WIPE = look('effect/pixel-wipe');
const BOX = look('layout/four-lines-box');
const BOTTOM = look('layout/two-lines-bottom');
const ANTON = CATALOG.fonts[0];

test('a style has the options its card lists, without its fonts; a plain layout has size, place and capitals; a font mix has none', () => {
  const glow = settingsOf(GLOW);
  assert.ok(glow.length > 10);
  assert.ok(glow.some(setting => setting.name === 'glow.radius'));
  assert.ok(!glow.some(setting => (setting.type as string) === 'font' || setting.name === 'font'));
  assert.deepEqual(settingsOf(BOX).map(setting => setting.name), ['size', 'lift', 'caps']);
  assert.deepEqual(settingsOf(ANTON), []);
  // a layout drawn in capitals has them on as its own
  assert.equal(settingsOf(BOX).find(setting => setting.name === 'caps')!.default, true);
  assert.equal(settingsOf(BOTTOM).find(setting => setting.name === 'caps')!.default, false);
});

test('every style on the shelf gives settings a control can hold: a default that fits, choices for a choice', () => {
  for (const one of [...CATALOG.effect, ...CATALOG.layout]) {
    for (const setting of settingsOf(one)) {
      assert.ok(fits(setting, setting.default), `${one.key} ${setting.name}: its own value ${JSON.stringify(setting.default)} does not fit`);
      if (setting.type === 'choice') assert.ok((setting.choices ?? []).length > 0, `${one.key} ${setting.name} has no choices`);
      assert.ok(labelOf(setting).length > 0);
    }
  }
});

test('an option reads as words', () => {
  assert.equal(nameOf('comet.speed'), 'Comet speed');
  assert.equal(nameOf('heroEffect'), 'Hero effect');
  assert.equal(nameOf('size'), 'Size');
  assert.equal(labelOf(settingsOf(BOX)[0]), 'Text size');
});

test('a setting keeps a value it can hold, and only while it differs from the look’s own', () => {
  let all: AllValues = {};
  all = setValue(all, WIPE, 'size', 200);
  all = setValue(all, WIPE, 'pattern', 'sweep');
  all = setValue(all, WIPE, 'caps', false);
  assert.deepEqual(all, { 'effect/pixel-wipe': { size: 200, pattern: 'sweep', caps: false } });
  // out of range, not a choice, not a setting: nothing kept
  assert.deepEqual(setValue(all, WIPE, 'size', 9000)['effect/pixel-wipe'], { pattern: 'sweep', caps: false });
  assert.deepEqual(setValue(all, WIPE, 'pattern', 'zigzag')['effect/pixel-wipe'], { size: 200, caps: false });
  assert.equal(setValue(all, WIPE, 'font', 'Lobster'), all);
  assert.equal(setValue(all, WIPE, 'nothing', 1), all);
  // back to its own: gone, and the look with it when it was the last
  all = setValue(setValue(setValue(all, WIPE, 'size', 220), WIPE, 'pattern', 'random'), WIPE, 'caps', true);
  assert.deepEqual(all, {});
});

test('the changed settings are read back checked, and reset by name or all at once', () => {
  const all: AllValues = { 'effect/pixel-wipe': { size: 200, pattern: 'zigzag', speed: 1, colours: '#ff0000', gone: 5 } };
  const settings = settingsOf(WIPE);
  assert.equal(valueOf(settings.find(s => s.name === 'size')!, all[WIPE.key]), 200);
  // a stored value the setting can't hold reads as the look's own
  assert.equal(valueOf(settings.find(s => s.name === 'pattern')!, all[WIPE.key]), 'random');
  assert.deepEqual(changedValues(WIPE, all[WIPE.key]), { size: 200, colours: '#ff0000' });
  assert.deepEqual(changedOf(WIPE, undefined), []);
  assert.deepEqual(resetValues(all, WIPE.key, ['size'])[WIPE.key], { pattern: 'zigzag', speed: 1, colours: '#ff0000', gone: 5 });
  assert.deepEqual(resetValues(all, WIPE.key), {});
  assert.equal(resetValues(all, 'effect/other'), all);
});

test('the prompt says each changed setting with its own value beside it; fonts are never among them', () => {
  const lines = settingLines(WIPE, { size: 200, caps: false, colours: '#ff0000', font: 'Lobster' });
  assert.deepEqual(lines, ['- Size (`size`): 200 (its own: 220).', '- Caps (`caps`): off (its own: on).', '- Colours (`colours`): #ff0000 (its own: none).']);
  assert.ok(!lines.join('\n').includes('Lobster'));
  assert.deepEqual(settingLines(BOX, { size: 120, lift: -15, caps: false }), [
    '- Text size: 120% of the size this layout gives its words.',
    "- Place: moved down by 15% of the frame's height from where this layout puts the words.",
    '- Capitals: the words keep their own letters, not all capitals.',
  ]);
  assert.deepEqual(settingLines(BOX, { size: 100, lift: 0 }), []);
  assert.deepEqual(settingLines(GLOW, undefined), []);
  assert.equal(shown(settingsOf(BOX)[0], 120), '120%');
});

test('stored settings are checked: looks by key, a few plain values each', () => {
  const stored = { 'effect/pixel-wipe': { size: 200, caps: false, pattern: 'sweep', deep: { no: 1 }, 'bad name!': 3, long: 'x'.repeat(300) }, 'fonts/anton': { size: 1 }, 'effect/../x': { size: 1 }, 'layout/four-lines-box': 'no', 'effect/empty': {} };
  assert.deepEqual(parseSettings(JSON.stringify(stored)), { 'effect/pixel-wipe': { size: 200, caps: false, pattern: 'sweep' } });
  assert.deepEqual(parseSettings(null), {});
  assert.deepEqual(parseSettings('[1]'), {});
  assert.deepEqual(parseSettings('{no'), {});
});
