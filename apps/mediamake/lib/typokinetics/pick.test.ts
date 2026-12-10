import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioPresent, clockOf, openTab, tabAfter, type TabMemory, coverThumb, imageUrl, fallbackPicture, latest, lineAt, parseTranscript, playable, sortDropped, songNameOf } from './pick';

/* Invented lines only: no real project's words. */
const lines = [
  { text: 'paper boats at noon', start: 1, end: 3 },
  { text: 'the river keeps them', start: 4, end: 6.5 },
];

test('fallbackPicture: cover, then picture, poster, artwork, in input/ only, any image, any case', () => {
  assert.equal(fallbackPicture(['a/input/artwork.jpg', 'a/input/poster.webp', 'a/input/Cover.PNG']), 'a/input/Cover.PNG');
  assert.equal(fallbackPicture(['a/input/artwork.jpg', 'a/input/poster.webp']), 'a/input/poster.webp');
  assert.equal(fallbackPicture(['a/input/song.wav', 'a/input/PICTURE.jpeg', 'a/input/artwork.avif']), 'a/input/PICTURE.jpeg');
  assert.equal(fallbackPicture(['a/input/artwork.gif']), 'a/input/artwork.gif');
});

test('fallbackPicture: null when none, a clip or a sound of that name, or one in another folder', () => {
  assert.equal(fallbackPicture([]), null);
  assert.equal(fallbackPicture(['a/input/cover.mp4', 'a/input/cover.wav', 'a/input/swaps/cover.png', 'a/video/cover.png', 'a/input/cover-2.png']), null);
});

const manifest = (src: string) => ({ audio: { src, duration: 10 } });

test('audioPresent: the song file is among the media, by its path as staticFile takes it', () => {
  assert.equal(audioPresent(manifest('a/input/song.wav'), ['a/input/cover.png', 'a/input/song.wav']), true);
  assert.equal(audioPresent(manifest('/a/input/song.wav'), ['a/input/song.wav']), true);
  assert.equal(audioPresent(manifest('a/input/song.wav'), ['a/input/song.mp3']), false);
  assert.equal(audioPresent(manifest(''), ['a/input/song.wav']), false);
});

test('audioPresent: a URL is taken as there', () => {
  assert.equal(audioPresent(manifest('https://example.com/a.mp3'), []), true);
  assert.equal(audioPresent(manifest('blob:http://localhost/x'), []), true);
});

test('lineAt: the line being sung, null between lines and outside them', () => {
  assert.equal(lineAt(lines, 0.5), null);
  assert.equal(lineAt(lines, 1)?.text, 'paper boats at noon');
  assert.equal(lineAt(lines, 2.9)?.text, 'paper boats at noon');
  assert.equal(lineAt(lines, 3.5), null);
  assert.equal(lineAt(lines, 5)?.text, 'the river keeps them');
  assert.equal(lineAt(lines, 9), null);
  assert.equal(lineAt([], 1), null);
});

test('clockOf: m:ss', () => {
  assert.equal(clockOf(0), '0:00');
  assert.equal(clockOf(9.7), '0:09');
  assert.equal(clockOf(75), '1:15');
  assert.equal(clockOf(-3), '0:00');
  assert.equal(clockOf(NaN), '0:00');
});

/** A job that settles when told to. */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};

test('latest: only the newest of several overlapping runs lands', async () => {
  const guard = latest<string>();
  const a = deferred<string>();
  const b = deferred<string>();
  const c = deferred<string>();
  const ra = guard.run(() => a.promise);
  const rb = guard.run(() => b.promise);
  const rc = guard.run(() => c.promise);
  c.resolve('c');
  b.resolve('b');
  a.resolve('a');
  assert.deepEqual(await rc, { value: 'c' });
  assert.deepEqual(await rb, { stale: true });
  assert.deepEqual(await ra, { stale: true });
  assert.equal(guard.current(), 'c');
});

test('latest: a slow earlier run never overwrites a newer one that landed', async () => {
  const guard = latest<string>();
  const slow = deferred<string>();
  const rs = guard.run(() => slow.promise);
  assert.deepEqual(await guard.run(async () => 'quick'), { value: 'quick' });
  slow.resolve('slow');
  assert.deepEqual(await rs, { stale: true });
  assert.equal(guard.current(), 'quick');
});

test('latest: a failed newest throws and keeps the earlier value untouched', async () => {
  const guard = latest<string>();
  assert.deepEqual(await guard.run(async () => 'first'), { value: 'first' });
  await assert.rejects(guard.run(async () => Promise.reject(new Error('no'))), /no/);
  assert.equal(guard.current(), 'first');
});

test('latest: a failed run that was overtaken is only stale', async () => {
  const guard = latest<string>();
  const a = deferred<string>();
  const ra = guard.run(() => a.promise);
  const rb = guard.run(async () => 'b');
  a.reject(new Error('late'));
  assert.deepEqual(await ra, { stale: true });
  assert.deepEqual(await rb, { value: 'b' });
});

test('parseTranscript: words with their times; anything else is null', () => {
  const doc = { words: [{ text: 'paper', start: 1, end: 1.4 }] };
  assert.deepEqual(parseTranscript(JSON.stringify(doc)), doc);
  assert.equal(parseTranscript('not json'), null);
  assert.equal(parseTranscript(JSON.stringify({ lines: [] })), null);
  assert.equal(parseTranscript(JSON.stringify({ words: [] })), null);
  assert.equal(parseTranscript(JSON.stringify({ words: [{ text: 'a', start: '1', end: 2 }] })), null);
  assert.equal(parseTranscript(JSON.stringify([1, 2])), null);
});

test('songNameOf: a transcript file name without .transcript.json', () => {
  assert.equal(songNameOf('paper boats.transcript.json'), 'paper boats');
  assert.equal(songNameOf('words.json'), 'words');
});

test('sortDropped: the transcript, the audio and a picture, by name and type', () => {
  const t = { name: 'boats.transcript.json', type: 'application/json' };
  const a = { name: 'boats.wav', type: 'audio/wav' };
  const p = { name: 'boats.png', type: 'image/png' };
  const m = { name: 'boats.m4a', type: '' };
  assert.deepEqual(sortDropped([a, t]), { transcript: t, audio: a, image: null });
  assert.deepEqual(sortDropped([p]), { transcript: null, audio: null, image: p });
  assert.deepEqual(sortDropped([m, t]), { transcript: t, audio: m, image: null });
  assert.deepEqual(sortDropped([{ name: 'notes.txt', type: 'text/plain' }]), { transcript: null, audio: null, image: null });
});

test('sortDropped: a plain .json is taken as the transcript when no .transcript.json came', () => {
  const j = { name: 'boats.json', type: 'application/json' };
  assert.equal(sortDropped([j]).transcript, j);
});

const url = (p: string) => `http://h/raw/${p}`;
const at = { slug: 'a', assets: { 'cover.png': 'http://h/raw/a/input/cover.png', 'cutout/plate.png': 'http://h/raw/a/input/cutout/plate.png' }, assetUrl: url };

test('imageUrl: an image named as the kit names it, as a URL the page can load', () => {
  // a manifest asset name (relative to input/): the manifest's assets are URLs already
  assert.equal(imageUrl('cutout/plate.png', at), 'http://h/raw/a/input/cutout/plate.png');
  // a URL, as staticFile() gave it when the project's code ran
  assert.equal(imageUrl('blob:http://localhost/9', at), 'blob:http://localhost/9');
  assert.equal(imageUrl('http://localhost:3014/api/dev-lyrics/raw/projects/a/input/x.png', at), 'http://localhost:3014/api/dev-lyrics/raw/projects/a/input/x.png');
  // a path as staticFile() takes it
  assert.equal(imageUrl('a/input/poster.jpg', at), 'http://h/raw/a/input/poster.jpg');
  assert.equal(imageUrl('/a/input/poster.jpg', at), 'http://h/raw/a/input/poster.jpg');
  assert.equal(imageUrl('projects/a/input/poster.jpg', at), 'http://h/raw/a/input/poster.jpg');
  // a path relative to the project's input/ the manifest doesn't list
  assert.equal(imageUrl('art/new.png', at), 'http://h/raw/a/input/art/new.png');
  assert.equal(imageUrl('input/art/new.png', at), 'http://h/raw/a/input/art/new.png');
});

test('coverThumb: the cover still (its first stage, its image, else the first picture asset); null for a clip or none', () => {
  assert.equal(coverThumb({ image: 'cover.png' }, at), 'http://h/raw/a/input/cover.png');
  assert.equal(coverThumb({ image: 'cutout/plate.png' }, at), 'http://h/raw/a/input/cutout/plate.png');
  assert.equal(coverThumb({ stages: { images: ['a/input/stage1.png', 'a/input/stage2.png'] } }, at), 'http://h/raw/a/input/stage1.png');
  assert.equal(coverThumb({}, at), 'http://h/raw/a/input/cover.png');
  assert.equal(coverThumb({ image: 'a/input/loop.mp4' }, at), null);
  assert.equal(coverThumb(undefined, at), null);
  assert.equal(coverThumb({}, { ...at, assets: {} }), null);
});

test('playable: asset paths become URLs; a song not on this computer leaves no path to load', () => {
  const m = { slug: 'a', title: 'Paper boats', audio: { src: 'a/input/song.wav', duration: 30 }, assets: { 'cover.png': 'a/input/cover.png' }, sections: [], lyrics: [] };
  const url = (p: string) => `/raw/${p}`;
  const there = playable(m, url, true);
  assert.equal(there.audio.src, '/raw/a/input/song.wav');
  assert.equal(there.audio.duration, 30);
  assert.deepEqual(there.assets, { 'cover.png': '/raw/a/input/cover.png' });
  const gone = playable(m, url, false);
  assert.equal(gone.audio.src, '');
  assert.equal(gone.audio.duration, 30);
  assert.equal(m.audio.src, 'a/input/song.wav');
});

/** The tab open after these steps, from a fresh page. */
const tabs = (folder: boolean, steps: Parameters<typeof tabAfter>[1][], picked: Parameters<typeof openTab>[1]) =>
  openTab(steps.reduce<TabMemory>(tabAfter, { chosen: null }), picked, folder);

test('openTab: a folder open with nothing picked shows the transcript files', () => {
  assert.equal(tabs(true, [], 'sample'), 'file');
  assert.equal(tabs(true, [{ folder: true }], 'sample'), 'file');
  assert.equal(tabs(false, [], 'sample'), 'sample');
});

test('openTab: Sample lines chosen by hand stays, the folder open, before and after pickSample lands', () => {
  // from a project pick
  assert.equal(tabs(true, [{ landed: 'project' }, { chose: 'sample' }], 'project'), 'sample');
  assert.equal(tabs(true, [{ landed: 'project' }, { chose: 'sample' }, { landed: 'sample' }], 'sample'), 'sample');
  // from a file pick
  assert.equal(tabs(true, [{ landed: 'file' }, { chose: 'sample' }, { landed: 'sample' }], 'sample'), 'sample');
  // with nothing picked
  assert.equal(tabs(true, [{ chose: 'sample' }], 'sample'), 'sample');
  assert.equal(tabs(true, [{ chose: 'sample' }, { landed: 'sample' }], 'sample'), 'sample');
});

test('openTab: a tab chosen by hand stays until a pick of another kind lands', () => {
  assert.equal(tabs(false, [{ landed: 'file' }, { chose: 'project' }], 'file'), 'project');
  assert.equal(tabs(false, [{ landed: 'file' }, { chose: 'project' }, { landed: 'project' }], 'project'), 'project');
  assert.equal(tabs(false, [{ landed: 'file' }, { chose: 'project' }, { landed: 'file' }], 'file'), 'file');
});

test('openTab: a project landing from the link shows the project; a new folder takes the tab back', () => {
  assert.equal(tabs(false, [{ landed: 'project' }], 'project'), 'project');
  assert.equal(tabs(true, [{ landed: 'project' }], 'project'), 'project');
  assert.equal(tabs(true, [{ chose: 'sample' }, { folder: true }], 'sample'), 'file');
});

test('openTab: a Library song landing shows its tab; chosen by hand it stays until a pick of another kind lands', () => {
  assert.equal(tabs(false, [{ landed: 'library' }], 'library'), 'library');
  assert.equal(tabs(true, [{ landed: 'library' }], 'library'), 'library');
  assert.equal(tabs(false, [{ landed: 'file' }, { chose: 'library' }], 'file'), 'library');
  assert.equal(tabs(false, [{ chose: 'library' }, { landed: 'project' }], 'project'), 'project');
});
