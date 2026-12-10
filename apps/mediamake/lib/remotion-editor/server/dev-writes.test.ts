import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

/*
 * The dev route's writes and reads against a real folder made for the test under the system's temp
 * folder (never the person's workspace): a link on the way out of the workspace is refused, and nothing
 * is written there.
 */

const env = process.env as Record<string, string | undefined>;
let tmp = '';
let ws = '';
let outside = '';
let route: typeof import('../../../app/api/dev-lyrics/raw/[...path]/route');

const typeBody = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ schema: 'mediamake.type-score/v1', score: { default: 'kinetic' }, savedAt: '2026-12-10T12:00:00.000Z', from: 'lyric-maker', engine: '1.6.0', ...extra });
const editsBody = JSON.stringify({ schema: 'lyrics_videos.edits/v1', props: {}, elements: {} });

const put = (rel: string, body: string) =>
  route.PUT(new Request('http://localhost/x', { method: 'PUT', body }), { params: Promise.resolve({ path: rel.split('/') }) });
const get = (rel: string) => route.GET(new Request('http://localhost/x'), { params: Promise.resolve({ path: rel.split('/') }) });

const project = async (slug: string) => fs.mkdir(path.join(ws, 'projects', slug, 'video'), { recursive: true });

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lyric-maker-writes-'));
  ws = path.join(tmp, 'workspace');
  outside = path.join(tmp, 'outside');
  await fs.mkdir(path.join(tmp, 'studio'), { recursive: true });
  await fs.mkdir(path.join(ws, 'projects'), { recursive: true });
  await fs.mkdir(outside, { recursive: true });
  env.STUDIO_DIR = path.join(tmp, 'studio');
  env.MEDIAMAKE_WORKSPACE = ws;
  env.NODE_ENV = 'development';
  // read after the folders are set: the route's module reads STUDIO_DIR when it loads
  route = await import('../../../app/api/dev-lyrics/raw/[...path]/route');
});

after(async () => {
  if (tmp) await fs.rm(tmp, { recursive: true, force: true });
});

test('the ordinary write: type.json is written as read (an extra field is left out), and edits.json still saves', async () => {
  await project('plain');
  const res = await put('projects/plain/video/type.json', typeBody({ secret: 'x'.repeat(100) }));
  assert.equal(res.status, 200);
  const written = JSON.parse(await fs.readFile(path.join(ws, 'projects/plain/video/type.json'), 'utf8'));
  assert.ok(!('secret' in written));
  assert.deepEqual(written.score, { default: 'kinetic' });
  assert.equal((await put('projects/plain/video/edits.json', editsBody)).status, 200);
  assert.equal(JSON.parse(await fs.readFile(path.join(ws, 'projects/plain/video/edits.json'), 'utf8')).schema, 'lyrics_videos.edits/v1');
});

test('a type.json over 256 KB is refused (413) and nothing is written', async () => {
  await project('big');
  const res = await put('projects/big/video/type.json', typeBody({ pad: 'x'.repeat(300 * 1024) }));
  assert.equal(res.status, 413);
  assert.deepEqual(await fs.readdir(path.join(ws, 'projects/big/video')), []);
});

test('a video folder that is a link out of the workspace: refused, the outside folder stays empty', async () => {
  const target = path.join(outside, 'video-out');
  await fs.mkdir(target);
  await fs.mkdir(path.join(ws, 'projects', 'linked-video'));
  await fs.symlink(target, path.join(ws, 'projects', 'linked-video', 'video'));
  for (const file of ['type.json', 'edits.json']) {
    const res = await put(`projects/linked-video/video/${file}`, file === 'type.json' ? typeBody() : editsBody);
    assert.equal(res.status, 403, file);
  }
  assert.deepEqual(await fs.readdir(target), []);
});

test('a project folder that is a link out of the workspace: refused', async () => {
  const target = path.join(outside, 'project-out');
  await fs.mkdir(path.join(target, 'video'), { recursive: true });
  await fs.symlink(target, path.join(ws, 'projects', 'linked-project'));
  assert.equal((await put('projects/linked-project/video/type.json', typeBody())).status, 403);
  assert.equal((await put('projects/linked-project/video/edits.json', editsBody)).status, 403);
  assert.deepEqual(await fs.readdir(path.join(target, 'video')), []);
});

test('a type.json that is itself a link to a file outside: refused, the outside file unchanged', async () => {
  await project('linked-file');
  const target = path.join(outside, 'theirs.json');
  await fs.writeFile(target, 'not yours');
  await fs.symlink(target, path.join(ws, 'projects', 'linked-file', 'video', 'type.json'));
  assert.equal((await put('projects/linked-file/video/type.json', typeBody())).status, 403);
  assert.equal(await fs.readFile(target, 'utf8'), 'not yours');
  assert.ok((await fs.lstat(path.join(ws, 'projects', 'linked-file', 'video', 'type.json'))).isSymbolicLink());
});

test('a video folder linked to another place inside the workspace is refused too: a write lands where its path says', async () => {
  await project('real');
  await fs.mkdir(path.join(ws, 'projects', 'alias'));
  await fs.symlink(path.join(ws, 'projects', 'real', 'video'), path.join(ws, 'projects', 'alias', 'video'));
  assert.equal((await put('projects/alias/video/type.json', typeBody())).status, 403);
  assert.deepEqual(await fs.readdir(path.join(ws, 'projects', 'real', 'video')), []);
});

test('a projects folder that is itself a link out is refused', async () => {
  // a second workspace whose projects/ leads outside
  const ws2 = path.join(tmp, 'workspace2');
  const target = path.join(outside, 'projects-out');
  await fs.mkdir(path.join(target, 'p', 'video'), { recursive: true });
  await fs.mkdir(ws2);
  await fs.symlink(target, path.join(ws2, 'projects'));
  env.MEDIAMAKE_WORKSPACE = ws2;
  try {
    assert.equal((await put('projects/p/video/type.json', typeBody())).status, 403);
    assert.deepEqual(await fs.readdir(path.join(target, 'p', 'video')), []);
  } finally {
    env.MEDIAMAKE_WORKSPACE = ws;
  }
});

test('GET serves a project file, and not one reached through a link out of the workspace', async () => {
  await project('served');
  await fs.writeFile(path.join(ws, 'projects', 'served', 'video', 'notes.json'), '{}');
  assert.equal((await get('projects/served/video/notes.json')).status, 200);
  await fs.writeFile(path.join(outside, 'private.json'), '{"x":1}');
  await fs.symlink(path.join(outside, 'private.json'), path.join(ws, 'projects', 'served', 'video', 'peek.json'));
  assert.equal((await get('projects/served/video/peek.json')).status, 404);
});
