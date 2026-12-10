import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectSource } from '@/lib/remotion-editor/source';
import { useTypokinetics } from './store';
import { saveToProject } from './type-save';

/*
 * "Save to project" with a fake folder: what the page records after a write. Invented names only.
 */

const fakeSource = (onWrite: () => void): ProjectSource =>
  ({
    readTexts: async (paths: string[]) => Object.fromEntries(paths.map(p => [p, undefined])),
    writeText: async () => {
      onWrite();
      return Date.now();
    },
  }) as unknown as ProjectSource;

test('a song picked while the file is written: the file is saved, the page now on screen is not told it was', async () => {
  const other = fakeSource(() => undefined);
  const source = fakeSource(() => useTypokinetics.setState({ picked: { kind: 'project', slug: 'blue-sky' }, pickSource: other, typeFile: null }));
  useTypokinetics.setState({ picked: { kind: 'project', slug: 'paper-rain' }, pickSource: source, score: { default: 'kinetic' }, typeFile: null, engine: null });
  const out = await saveToProject(async () => true);
  assert.equal(out?.saved, true);
  assert.equal(useTypokinetics.getState().typeFile, null);
});

test('the same project still picked: the page records what it wrote', async () => {
  const source = fakeSource(() => undefined);
  useTypokinetics.setState({ picked: { kind: 'project', slug: 'paper-rain' }, pickSource: source, score: { default: 'kinetic' }, typeFile: null, engine: null });
  const out = await saveToProject(async () => true);
  assert.equal(out?.saved, true);
  assert.equal(useTypokinetics.getState().typeFile?.slug, 'paper-rain');
});
