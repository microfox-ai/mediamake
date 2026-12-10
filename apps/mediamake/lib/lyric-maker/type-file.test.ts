import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PUT } from '../../app/api/dev-lyrics/raw/[...path]/route';
import { FolderSource } from '../remotion-editor/folder-source';
import { memorySource } from '../remotion-editor/memory-source';
import { TYPE_PATH as SERVER_TYPE_PATH } from '../remotion-editor/server/lyrics-fs';
import type { TypeScore } from './types';
import {
  checkBeforeSave,
  landingChoice,
  nextTypeFile,
  nothingNew,
  parseTypeFile,
  savedAgo,
  TYPE_PATH,
  TYPE_SCHEMA,
  typeFileText,
  typePath,
  writeTypeFile,
  type TypeFile,
} from './type-file';

const A: TypeScore = { default: 'kinetic', chorus: ['balloon-letters', { face: 'Modak' }] };
const B: TypeScore = { default: 'beat-flip' };
const at = (n: number) => new Date(Date.UTC(2026, 11, 10, 12, n)).toISOString();
const now = (score: TypeScore, n = 0, extra: Partial<Parameters<typeof nextTypeFile>[1]> = {}) => ({ score, engine: '1.6.0', savedAt: at(n), ...extra });

/* ---------- nextTypeFile ---------- */

test('nextTypeFile over nothing: the score, no earlier', () => {
  const file = nextTypeFile(null, now(A));
  assert.deepEqual(file, { schema: TYPE_SCHEMA, score: A, savedAt: at(0), from: 'lyric-maker', engine: '1.6.0' });
  assert.ok(!('earlier' in file));
  assert.ok(!('region' in file) && !('picture' in file));
});

test('nextTypeFile keeps region and picture only when given', () => {
  const region = { x: 10, y: 20, width: 300, height: 200 };
  const file = nextTypeFile(null, now(A, 0, { region, picture: 'light' }));
  assert.deepEqual(file.region, region);
  assert.equal(file.picture, 'light');
});

test('nextTypeFile over a file moves its score to earlier[0], newest first', () => {
  const first = nextTypeFile(null, now(A, 1));
  const second = nextTypeFile(first, now(B, 2));
  assert.deepEqual(second.score, B);
  assert.deepEqual(second.earlier, [{ score: A, savedAt: at(1) }]);
  const third = nextTypeFile(second, now(A, 3));
  assert.deepEqual(third.earlier, [
    { score: B, savedAt: at(2) },
    { score: A, savedAt: at(1) },
  ]);
});

test('nextTypeFile keeps at most 10 earlier scores', () => {
  let file: TypeFile | null = null;
  for (let i = 0; i < 14; i++) file = nextTypeFile(file, now({ default: `style-${i}` }, i));
  assert.equal(file!.earlier!.length, 10);
  assert.deepEqual(file!.earlier![0], { score: { default: 'style-12' }, savedAt: at(12) });
  assert.deepEqual(file!.earlier![9], { score: { default: 'style-3' }, savedAt: at(3) });
});

test('saving the same score twice adds nothing to earlier', () => {
  const first = nextTypeFile(null, now(A, 1));
  // the same score with its keys in another order is the same score
  const again = nextTypeFile(first, now({ chorus: ['balloon-letters', { face: 'Modak' }], default: 'kinetic' }, 2));
  assert.ok(!('earlier' in again));
  assert.equal(nothingNew(first, now(A, 2)), true);
  assert.equal(nothingNew(first, now(B, 2)), false);
  assert.equal(nothingNew(first, now(A, 2, { picture: 'light' })), false);
  assert.equal(nothingNew(null, now(A, 2)), false);
});

/* ---------- parseTypeFile ---------- */

test('parseTypeFile reads what nextTypeFile writes', () => {
  const file = nextTypeFile(nextTypeFile(null, now(A, 1)), now(B, 2, { picture: 'dark', region: { x: 0, y: 0, width: 10, height: 10 } }));
  assert.deepEqual(parseTypeFile(typeFileText(file)), file);
  assert.ok(typeFileText(file).endsWith('\n'));
});

test('parseTypeFile is null for nothing, broken JSON, another schema or no score', () => {
  assert.equal(parseTypeFile(null), null);
  assert.equal(parseTypeFile(''), null);
  assert.equal(parseTypeFile('{"schema": "mediamake.type-score/v1", '), null);
  assert.equal(parseTypeFile(JSON.stringify({ ...nextTypeFile(null, now(A)), schema: 'lyrics_videos.edits/v1' })), null);
  assert.equal(parseTypeFile(JSON.stringify({ schema: TYPE_SCHEMA, savedAt: at(0) })), null);
  assert.equal(parseTypeFile(JSON.stringify({ schema: TYPE_SCHEMA, score: { chorus: 'kinetic' } })), null);
  assert.equal(parseTypeFile(JSON.stringify({ schema: TYPE_SCHEMA, score: { default: 7 } })), null);
  assert.equal(parseTypeFile(JSON.stringify({ schema: TYPE_SCHEMA, score: { default: ['kinetic', 'size'] } })), null);
  assert.equal(parseTypeFile('[1, 2]'), null);
});

test('parseTypeFile leaves out a region or picture it cannot use, and earlier entries that are not scores', () => {
  const text = JSON.stringify({
    schema: TYPE_SCHEMA,
    score: B,
    savedAt: at(0),
    from: 'lyric-maker',
    engine: '1.6.0',
    region: { x: 1, y: 'two' },
    picture: 'sepia',
    earlier: [{ score: A, savedAt: at(1) }, { score: 'nope' }, 4],
  });
  const file = parseTypeFile(text)!;
  assert.ok(file);
  assert.ok(!('region' in file) && !('picture' in file));
  assert.deepEqual(file.earlier, [{ score: A, savedAt: at(1) }]);
});

/* ---------- savedAgo ---------- */

test('savedAgo says when, in plain words', () => {
  const t = Date.parse(at(0));
  assert.equal(savedAgo(at(0), t + 20_000), 'just now');
  assert.equal(savedAgo(at(0), t + 60_000), '1 minute ago');
  assert.equal(savedAgo(at(0), t + 5 * 60_000), '5 minutes ago');
  assert.equal(savedAgo(at(0), t + 3 * 3_600_000), '3 hours ago');
  assert.equal(savedAgo(at(0), t + 30 * 3_600_000), 'yesterday');
  assert.equal(savedAgo(at(0), t + 4 * 86_400_000), '4 days ago');
  assert.equal(savedAgo('not a time', t), 'at an unknown time');
});

/* ---------- the reread before a save (Review Focus 5) ---------- */

test('checkBeforeSave sees a file that changed on disk after the page read it', async () => {
  const slug = 'invented-song';
  const path = typePath(slug);
  const source = memorySource({ [path]: typeFileText(nextTypeFile(null, now(A, 1))) });
  const seen = (await source.readTexts([path]))[path];
  // nothing changed: go ahead
  const same = await checkBeforeSave(source, slug, seen);
  assert.equal(same.changed, false);
  assert.deepEqual(same.file?.score, A);

  // Claude (or another tab) saves another score meanwhile
  await source.writeText(path, typeFileText(nextTypeFile(null, now(B, 5))));
  const changed = await checkBeforeSave(source, slug, seen);
  assert.equal(changed.changed, true);
  assert.equal(changed.readable, true);
  assert.deepEqual(changed.file?.score, B);

  // kept as an earlier score when the person says yes
  const written = await writeTypeFile(source, slug, changed.file, now(A, 6));
  const onDisk = parseTypeFile(source.files[path])!;
  assert.deepEqual(onDisk.score, A);
  assert.deepEqual(onDisk.earlier, [{ score: B, savedAt: at(5) }]);
  assert.equal(written.text, source.files[path]);
});

test('checkBeforeSave: a file that was not there and still is not is no change; one that appeared is', async () => {
  const slug = 'invented-song';
  const source = memorySource({});
  assert.equal((await checkBeforeSave(source, slug, null)).changed, false);
  await source.writeText(typePath(slug), typeFileText(nextTypeFile(null, now(B))));
  assert.equal((await checkBeforeSave(source, slug, null)).changed, true);
});

test('checkBeforeSave: a file it cannot read says so, so the save asks before writing over it', async () => {
  const slug = 'invented-song';
  const source = memorySource({ [typePath(slug)]: '{ not json' });
  const check = await checkBeforeSave(source, slug, '{ not json');
  assert.equal(check.readable, false);
  assert.equal(check.file, null);
});

test('writeTypeFile writes only projects/<slug>/video/type.json', async () => {
  const source = memorySource({ 'projects/invented-song/video/index.tsx': 'x' });
  await writeTypeFile(source, 'invented-song', null, now(A));
  assert.deepEqual(Object.keys(source.files).sort(), ['projects/invented-song/video/index.tsx', 'projects/invented-song/video/type.json']);
  assert.equal(source.files['projects/invented-song/video/index.tsx'], 'x');
});

/* ---------- the three path guards ---------- */

const accepted = ['projects/a/video/type.json', 'projects/invented-song-2/video/type.json'];
const refused = [
  'projects/a/video/index.tsx',
  'projects/a/b/video/type.json',
  'projects/../x/video/type.json',
  'projects/./video/type.json',
  'projects/../video/type.json',
  'projects/.hidden/video/type.json',
  'projects/a%2fb/video/type.json',
  'projects/a%2Fb/video/type.json',
  'projects/a\\b/video/type.json',
  'projects/a/video/type.json/',
  '/projects/a/video/type.json',
  '/Users/x/projects/a/video/type.json',
  'projects/a/video/type.json/x',
  'projects//video/type.json',
  'projects/a/video/type.jsonx',
  'projects/a/video/edits.json.type.json',
];

test('the type.json pattern (lib, server) accepts one project slug and nothing else', () => {
  for (const pattern of [TYPE_PATH, SERVER_TYPE_PATH]) {
    for (const path of accepted) assert.ok(pattern.test(path), path);
    for (const path of refused) assert.ok(!pattern.test(path), path);
  }
});

/** A folder held in memory, enough for FolderSource.writeText: folders, files and their writes. */
type FakeDir = { dirs: Map<string, FakeDir>; files: Map<string, string> };
const fakeDir = (): FakeDir => ({ dirs: new Map(), files: new Map() });
const notFound = () => new DOMException('missing', 'NotFoundError');
const handleOf = (dir: FakeDir): FileSystemDirectoryHandle =>
  ({
    kind: 'directory',
    name: 'root',
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      let child = dir.dirs.get(name);
      if (!child && opts?.create) dir.dirs.set(name, (child = fakeDir()));
      if (!child) throw notFound();
      return handleOf(child);
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!dir.files.has(name) && !opts?.create) throw notFound();
      return {
        kind: 'file',
        name,
        async getFile() {
          return new File([dir.files.get(name) ?? ''], name, { lastModified: 7 });
        },
        async createWritable() {
          let text = '';
          return {
            async write(data: string) {
              text += data;
            },
            async close() {
              dir.files.set(name, text);
            },
          };
        },
      };
    },
  }) as unknown as FileSystemDirectoryHandle;

test("the folder source writes type.json into a project's video folder and refuses every other path", async () => {
  const root = fakeDir();
  const project = fakeDir();
  const video = fakeDir();
  root.dirs.set('projects', project);
  project.dirs.set('a', fakeDir());
  project.dirs.get('a')!.dirs.set('video', video);
  const source = new FolderSource(handleOf(root), handleOf(root));

  await source.writeText('projects/a/video/type.json', '{"x":1}\n');
  assert.equal(video.files.get('type.json'), '{"x":1}\n');
  // edits.json is still written as before
  await source.writeText('projects/a/video/edits.json', '{}');
  assert.equal(video.files.get('edits.json'), '{}');

  for (const path of refused) {
    await assert.rejects(source.writeText(path, 'x'), /can be written/, path);
  }
  // a project with no video folder: nothing is made
  project.dirs.set('b', fakeDir());
  await assert.rejects(source.writeText('projects/b/video/type.json', 'x'), /projects\/b\/video is missing/);
  assert.equal(project.dirs.get('b')!.dirs.size, 0);
});

test('the dev route refuses every path but a project’s type.json and edits.json (only refusals are sent: an accepted one would write)', async () => {
  const env = process.env as Record<string, string | undefined>;
  const before = env.NODE_ENV;
  env.NODE_ENV = 'development';
  try {
    const body = typeFileText(nextTypeFile(null, now(A)));
    for (const path of refused) {
      const res = await PUT(new Request('http://localhost/x', { method: 'PUT', body }), { params: Promise.resolve({ path: path.split('/') }) });
      assert.equal(res.status, 403, path);
    }
  } finally {
    env.NODE_ENV = before;
  }
});

/* ---------- a project landing: load its score, keep the page's, or change nothing ---------- */

const shelfCards = [{ id: 'kinetic', name: 'Kinetic', about: '', scripts: ['latin'], options: [{ name: 'size', type: 'number' as const, default: 120 }] }];
const look = (score: TypeScore, extra: { region?: { x: number; y: number; width: number; height: number } | null; picture?: 'dark' | 'light' } = {}) => ({
  score,
  region: extra.region ?? null,
  picture: extra.picture ?? ('dark' as const),
});
const choose = (i: Partial<Parameters<typeof landingChoice>[0]>) =>
  landingChoice({ landedBefore: false, page: look({ default: '' }), left: null, tracked: null, text: null, file: null, cards: shelfCards, ...i });

test('landingChoice, never landed (the first pick, with or without ?style=): the file loads; no file, nothing to load', () => {
  const file = nextTypeFile(null, now(A, 1));
  const text = typeFileText(file);
  // the link's style is already the page's score: still a first landing, so the file loads (the store lays the style on it)
  assert.equal(choose({ page: look({ default: 'beat-flip' }), file, text }), 'load');
  assert.equal(choose({ page: look({ default: '' }), file, text }), 'load');
  assert.equal(choose({ page: look({ default: 'beat-flip' }) }), 'none');
  assert.equal(choose({ text: '{ nope' }), 'unreadable');
});

test('landingChoice, landed before when the project had no file: a style picked since is a change, kept', () => {
  const left = look({ default: '' });
  // the file appeared (Claude saved one) while the person picked a style here
  const file = nextTypeFile(null, now(A, 1));
  assert.equal(choose({ landedBefore: true, page: look(B), left, tracked: null, file, text: typeFileText(file) }), 'keep');
  // nothing picked here since: the new file loads
  assert.equal(choose({ landedBefore: true, page: left, left, tracked: null, file, text: typeFileText(file) }), 'load');
  // still no file: nothing to load, nothing to say
  assert.equal(choose({ landedBefore: true, page: look(B), left, tracked: null }), 'none');
});

test('landingChoice, landed before: unchanged page and file stay as they are; a file changed on disk loads; a changed page is kept', () => {
  const file = nextTypeFile(null, now(A, 1));
  const text = typeFileText(file);
  const left = look(A);
  assert.equal(choose({ landedBefore: true, page: look(A), left, tracked: text, file, text }), 'stay');
  const theirs = nextTypeFile(file, now(B, 2));
  assert.equal(choose({ landedBefore: true, page: look(A), left, tracked: text, file: theirs, text: typeFileText(theirs) }), 'load');
  // the score, the region or the picture changed here: kept, whatever is on disk
  assert.equal(choose({ landedBefore: true, page: look(B), left, tracked: text, file, text }), 'keep');
  assert.equal(choose({ landedBefore: true, page: look(A, { region: { x: 1, y: 2, width: 3, height: 4 } }), left, tracked: text, file: theirs, text: typeFileText(theirs) }), 'keep');
  assert.equal(choose({ landedBefore: true, page: look(A, { picture: 'light' }), left, tracked: text, file, text }), 'keep');
});

test('landingChoice compares tidy scores: options at their defaults or a bare [id, {}] are no change', () => {
  // a hand-written file that repeats a default, loaded as it was: the page holds it raw, the landing left it tidy
  const raw: TypeScore = { default: ['kinetic', { size: 120 }] };
  const file = nextTypeFile(null, now(raw, 1));
  const text = typeFileText(file);
  assert.equal(choose({ landedBefore: true, page: look(raw), left: look({ default: 'kinetic' }), tracked: text, file, text }), 'stay');
  assert.equal(choose({ landedBefore: true, page: look({ default: ['kinetic', {}] }), left: look({ default: 'kinetic' }), tracked: text, file, text }), 'stay');
});
