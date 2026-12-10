// node --experimental-strip-types --test scripts/kit-contract.test.ts (npm run test:engine -w studio)
// The kit's contract (src/kit/contract.ts): a layer's props reach its scene through a spread, so React's
// own prop names never arrive.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { droppedPropWarnings, type Layer } from '../src/kit/contract.ts';

const require = createRequire(import.meta.url);
const REACT = path.dirname(require.resolve('react/package.json'));

test("React takes `key` out of spread props, in its development and production builds alike; `ref` stays", () => {
  for (const env of ['development', 'production']) {
    const { jsx } = require(path.join(REACT, 'cjs', `react-jsx-runtime.${env}.js`));
    const silent = console.error;
    console.error = () => {};
    try {
      const props = jsx(() => null, { ...{ key: { gain: 2 }, ref: 'r', luma: { gain: 3 } }, manifest: 1 }).props;
      assert.deepEqual(Object.keys(props).sort(), ['luma', 'manifest', 'ref'], env);
    } finally {
      console.error = silent;
    }
  }
});

test('a layer that passes a `key` prop is named in a warning; other layers are not', () => {
  const Scene = () => null;
  const layers: Layer[] = [
    { scene: Scene, at: 'all', props: { luma: { gain: 2 } } },
    { scene: Scene, at: 'all', props: { key: { gain: 2 } }, name: 'overlay 2' },
    { scene: Scene, at: 'all' },
  ];
  const warnings = droppedPropWarnings(layers);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^layer 2 \(overlay 2\): its `key` prop never reaches the scene/);
  assert.match(warnings[0], /`luma`/);
});

// ---- fonts: a weight a family lacks, or a font that cannot be loaded, is said in the log once and never fails a render
test('loadGoogleFont: a weight the family lacks is said once (family, weight, what is drawn instead); a font that fails to load is said once and is still ready', async () => {
  const { loadGoogleFont } = await import('../src/kit/fonts.ts');
  const { missingWeightNote, pickWeight, settled } = await import('../src/kit/fontNotes.ts');
  const warns: string[] = [];
  const real = console.warn;
  console.warn = (...a: unknown[]) => void warns.push(a.join(' '));
  try {
    // Kaushan Script has one weight, 400
    const a = loadGoogleFont('Kaushan Script', { weight: '900' });
    const again = loadGoogleFont('Kaushan Script', { weight: '900' });
    assert.equal(a, again);
    await a.ready;
    await loadGoogleFont('KaushanScript', { weight: '900' }).ready;
    assert.deepEqual(warns, ['font: "Kaushan Script" has no normal weight 900; its weight 400 is drawn instead']);
    // a weight it has, and a name that is not a Google font (taken to be installed), say nothing
    await loadGoogleFont('Kaushan Script', { weight: '400' }).ready;
    await loadGoogleFont('Not A Google Font At All', { weight: '900' }).ready;
    assert.equal(warns.length, 1);
    // a font whose files cannot be fetched: ready all the same, said once however often it is asked for
    await settled('Abel', '400', Promise.reject(new Error('offline')));
    await settled('Abel', '400', Promise.reject(new Error('offline')));
    await settled('Abel', undefined, Promise.reject('no network'));
    await settled('Abel', '400', Promise.resolve());
    assert.deepEqual(warns.slice(1), [
      'font: "Abel" (weight 400) could not be loaded; the browser\'s fallback face is drawn instead (offline)',
      'font: "Abel" could not be loaded; the browser\'s fallback face is drawn instead (no network)',
    ]);
    assert.equal(pickWeight(['300', '700'], '900'), '300');
    assert.equal(pickWeight(['300', '400', '700'], '900'), '400');
    assert.equal(pickWeight(['300', '400', '700'], '700'), '700');
    assert.match(missingWeightNote('X', '900', 'italic', undefined), /"X" has no italic weight 900; it has no italic style, so the browser's fallback face is drawn instead/);
  } finally {
    console.warn = real;
  }
});
