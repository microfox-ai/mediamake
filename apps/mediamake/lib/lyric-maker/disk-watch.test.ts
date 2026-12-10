import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diskWatch } from './disk-watch';

/**
 * A pretend page: the files on disk, the files the playing preview was compiled from, and a compile that
 * reads the disk when it starts and lands only when the test lets it.
 */
const page = () => {
  const disk: Record<string, number> = { 'src/a.ts': 1, 'src/b.ts': 1 };
  let compiled: Record<string, number> = { ...disk, 'projects/_lyric-maker/video/index.tsx': 7 };
  let land: ((failed?: boolean) => void) | null = null;
  let compiling = false;
  const state = { recompiles: 0 };
  const check = diskWatch({
    compiled: () => compiled,
    compiling: () => compiling,
    list: async () => Object.entries(disk).map(([path, mtime]) => ({ path, mtime })),
    recompile: () => {
      state.recompiles++;
      compiling = true;
      const read = { ...disk, 'projects/_lyric-maker/video/index.tsx': 7 };
      return new Promise<void>(resolve => {
        land = (failed = false) => {
          // a compile that fails leaves the playing preview (and the files it was compiled from) as it was
          if (!failed) compiled = read;
          compiling = false;
          resolve();
        };
      });
    },
  });
  return { disk, check, state, land: (failed = false) => land?.(failed), setCompiling: (on: boolean) => (compiling = on) };
};

const tick = () => new Promise(resolve => setImmediate(resolve));

test('diskWatch: nothing changed, nothing compiles (the preview\'s own entry, held only in memory, is not a change)', async () => {
  const p = page();
  await p.check();
  await p.check();
  assert.equal(p.state.recompiles, 0);
});

test('diskWatch: a change compiles once, however many checks arrive while it compiles', async () => {
  const p = page();
  p.disk['src/a.ts'] = 2;
  const first = p.check();
  await tick();
  for (let i = 0; i < 5; i++) await p.check();
  assert.equal(p.state.recompiles, 1);
  p.land();
  await first;
  await p.check();
  assert.equal(p.state.recompiles, 1, 'once landed, the change is what plays');
});

test('diskWatch: a file that changes again while it compiles compiles exactly once more, afterwards', async () => {
  const p = page();
  p.disk['src/a.ts'] = 2;
  const first = p.check();
  await tick();
  p.disk['src/b.ts'] = 2;
  await p.check();
  assert.equal(p.state.recompiles, 1);
  p.land();
  await first;
  const second = p.check();
  await tick();
  await p.check();
  assert.equal(p.state.recompiles, 2);
  p.land();
  await second;
  await p.check();
  assert.equal(p.state.recompiles, 2);
});

test('diskWatch: while another compile runs (a pick, a picture), the disk is not checked', async () => {
  const p = page();
  p.disk['src/a.ts'] = 2;
  p.setCompiling(true);
  await p.check();
  assert.equal(p.state.recompiles, 0);
  p.setCompiling(false);
  const after = p.check();
  await tick();
  assert.equal(p.state.recompiles, 1);
  p.land();
  await after;
});

test('diskWatch: a change whose compile failed is not tried again until a file changes again', async () => {
  const p = page();
  p.disk['src/a.ts'] = 2;
  const first = p.check();
  await tick();
  p.land(true);
  await first;
  for (let i = 0; i < 10; i++) {
    // were it tried again, that compile would fail too: each poll lets it end
    const poll = p.check();
    await tick();
    p.land(true);
    await poll;
  }
  assert.equal(p.state.recompiles, 1, 'the same broken file is not compiled again on every check');
  p.disk['src/a.ts'] = 3;
  const second = p.check();
  await tick();
  assert.equal(p.state.recompiles, 2, 'it changed again: one more try');
  p.land();
  await second;
  await p.check();
  assert.equal(p.state.recompiles, 2);
});
