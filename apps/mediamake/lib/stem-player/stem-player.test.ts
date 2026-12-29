import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterSwitch, fitLoop, frameAfter, playFrom, positionAt, snap, wrap } from './clock';
import { selectionText, stamp } from './copy';
import { revisionToMarkdown } from '../file-revisions/revision-file';
import { findFolder, findNearest, readFolder, reviewIndex } from './folders';
import { EMPTY, click, move, prune, selectAll, type Selection } from './selection';
import { crumbsOf, foldCrumbs, jobAbove, trailAbove, trailOfPath } from './trail';
import { choiceFor, isVersionsFolder, labelsOf, linkTries, skipFolder, tracksOf } from './tracks';

// ── tracks ────────────────────────────────────────────────────────────────────

const SUNO = ['Vocals', 'Bass', 'Drums', 'Backing Vocals'].flatMap(s => ['wav', 'mp3', 'mid'].map(ext => `sukuna - base - FINAL (${s}).${ext}`));

test('a stem that comes as WAV, MP3 and MIDI is one track, and the WAV plays', () => {
  const tracks = tracksOf(SUNO);
  assert.equal(tracks.length, 4);
  assert.deepEqual(tracks.map(t => t.format), ['wav', 'wav', 'wav', 'wav']);
  assert.deepEqual(tracks[0].also, ['mp3']);
  assert.ok(tracks.every(t => !t.file.endsWith('.mid')));
});

test('labels are what differs, without the brackets every stem shares', () => {
  assert.deepEqual(tracksOf(SUNO).map(t => t.label), ['Backing Vocals', 'Bass', 'Drums', 'Vocals']);
  assert.deepEqual(labelsOf(['song - A lift', 'song - B air']), ['A lift', 'B air']);
  assert.deepEqual(labelsOf(['only one']), ['only one']);
  // brackets stay when only some have them
  assert.deepEqual(labelsOf(['song (Vocals)', 'song mix']), ['(Vocals)', 'mix']);
});

test('the ID is the file name without its extension, as revision files name it', () => {
  assert.equal(tracksOf(SUNO)[1].id, 'sukuna - base - FINAL (Bass)');
});

test('keys: a version letter when the label starts with one, else its number; L, M and N are the screen\'s', () => {
  // by name: 00 original, A lift, C air, M mid (M is the screen's key, so it gets its number)
  assert.deepEqual(tracksOf(['s - 00 original.wav', 's - A lift.wav', 's - M mid.wav', 's - C air.wav']).map(t => t.key), ['1', 'A', 'C', '4']);
  assert.deepEqual(tracksOf(SUNO).map(t => t.key), ['1', '2', '3', '4']);
  assert.equal(tracksOf(Array.from({ length: 11 }, (_, i) => `take ${String(i + 1).padStart(2, '0')}.wav`))[10].key, '');
});

test('remaster.json names the file that plays and gives its label, key and levels', () => {
  const tracks = tracksOf(['x - a.wav', 'x - a.mp3', 'x - b.wav'], { remaster: { versions: [{ file: 'x - a.mp3', label: 'lift', key: 'Q', lufs: -12 }] } });
  assert.equal(tracks[0].file, 'x - a.mp3');
  assert.equal(tracks[0].label, 'lift');
  assert.equal(tracks[0].key, 'Q');
  assert.equal(tracks[0].info?.lufs, -12);
  assert.equal(tracks[1].info, undefined);
});

test('an index.json order comes first, the rest follow by name', () => {
  assert.deepEqual(tracksOf(['a.wav', 'b.wav', 'c.wav'], { order: ['c.wav', 'a'] }).map(t => t.id), ['c', 'a', 'b']);
});

test('versions folders and skipped folders', () => {
  assert.ok(isVersionsFolder('v1', 'remaster', ['a.wav']));
  assert.ok(isVersionsFolder('anything', 'song', ['a.wav', 'remaster.json']));
  assert.ok(!isVersionsFolder('v1', 'song', ['a.wav']));
  assert.ok(!isVersionsFolder('stems', undefined, ['a.wav']));
  assert.ok(['.git', 'x.revisions', '_LIBRARY', '_INBOX', 'node_modules'].every(skipFolder));
  assert.ok(!skipFolder('remaster'));
});

test('a link is tried whole, after the root\'s own name, then by its tails', () => {
  assert.deepEqual(linkTries('AMZ/song/remaster/v1', 'Downloads'), [['AMZ', 'song', 'remaster', 'v1'], ['song', 'remaster', 'v1'], ['remaster', 'v1'], ['v1']]);
  assert.deepEqual(linkTries('AMZ/song/remaster/v1', 'song')[1], ['remaster', 'v1']);
  // the root is the folder itself
  assert.ok(linkTries('AMZ/song/remaster/v1', 'v1').some(t => t.length === 0));
  assert.deepEqual(linkTries('../etc', 'x'), []);
});

// ── selection ─────────────────────────────────────────────────────────────────

const ORDER = ['a', 'b', 'c', 'd', 'e'];
const one = (id: string): Selection => ({ selected: [id], focus: id, anchor: id });

test('a click selects one; ⌘-click adds and removes; the last one stays', () => {
  assert.deepEqual(click(EMPTY, ORDER, 'b'), one('b'));
  const two = click(one('b'), ORDER, 'd', { toggle: true });
  assert.deepEqual(two, { selected: ['b', 'd'], focus: 'd', anchor: 'd' });
  // added out of order: kept in the sidebar's order
  assert.deepEqual(click(two, ORDER, 'a', { toggle: true }).selected, ['a', 'b', 'd']);
  assert.deepEqual(click(two, ORDER, 'd', { toggle: true }), { selected: ['b'], focus: 'b', anchor: 'b' });
  assert.deepEqual(click(one('b'), ORDER, 'b', { toggle: true }), one('b'));
});

test('Shift-click selects the range from where it started, either way', () => {
  assert.deepEqual(click(one('b'), ORDER, 'd', { range: true }), { selected: ['b', 'c', 'd'], focus: 'd', anchor: 'b' });
  assert.deepEqual(click(one('d'), ORDER, 'a', { range: true }).selected, ['a', 'b', 'c', 'd']);
});

test('arrows move one track and stop at the ends', () => {
  assert.deepEqual(move(one('b'), ORDER, 1), one('c'));
  assert.deepEqual(move(one('a'), ORDER, -1), one('a'));
  assert.deepEqual(move(one('e'), ORDER, 1), one('e'));
  assert.deepEqual(move(EMPTY, ORDER, 1), one('a'));
  assert.deepEqual(move(EMPTY, ORDER, -1), one('e'));
  // from a multi-selection: the next one alone
  assert.deepEqual(move({ selected: ['b', 'c'], focus: 'c', anchor: 'b' }, ORDER, 1), one('d'));
});

test('Shift-arrows grow the range, then shrink it back', () => {
  const grown = move(move(one('b'), ORDER, 1, true), ORDER, 1, true);
  assert.deepEqual(grown, { selected: ['b', 'c', 'd'], focus: 'd', anchor: 'b' });
  assert.deepEqual(move(grown, ORDER, -1, true), { selected: ['b', 'c'], focus: 'c', anchor: 'b' });
  // through the start and out the other side
  assert.deepEqual(move(move(move(one('b'), ORDER, 1, true), ORDER, -1, true), ORDER, -1, true).selected, ['a', 'b']);
});

test('a focus the sidebar no longer shows: arrows start from the top or the bottom', () => {
  assert.deepEqual(move(one('zz'), ORDER, 1), one('a'));
  assert.deepEqual(move(one('zz'), ORDER, -1), one('e'));
});

test('select all in a folder, and a closed root drops its tracks', () => {
  assert.deepEqual(selectAll(one('c'), ['b', 'c', 'd']), { selected: ['b', 'c', 'd'], focus: 'c', anchor: 'b' });
  assert.deepEqual(prune({ selected: ['a', 'x'], focus: 'x', anchor: 'x' }, id => id !== 'x'), one('a'));
  assert.deepEqual(prune(one('x'), () => false), EMPTY);
});

// ── the playhead ──────────────────────────────────────────────────────────────

const RATE = 48000;

test('the position follows the audio clock while playing and stands still while paused', () => {
  assert.equal(positionAt({ playing: false, offset: 12, startedAt: 0, loop: null }, 99, 200), 12);
  assert.equal(positionAt({ playing: true, offset: 12, startedAt: 100, loop: null }, 103.5, 200), 15.5);
  // before the tracks start (they start a hair in the future) it has not moved
  assert.equal(positionAt({ playing: true, offset: 12, startedAt: 100, loop: null }, 99.99, 200), 12);
  assert.equal(positionAt({ playing: true, offset: 198, startedAt: 0, loop: null }, 10, 200), 200);
  // nothing loaded yet: no end to stop at
  assert.equal(positionAt({ playing: true, offset: 198, startedAt: 0, loop: null }, 10, 0), 208);
});

test('a loop wraps the position', () => {
  const loop = { start: 10, end: 14 };
  assert.equal(wrap(13, loop), 13);
  assert.equal(wrap(15, loop), 11);
  assert.equal(positionAt({ playing: true, offset: 10, startedAt: 0, loop }, 9, 200), 11);
});

test('a new selection never moves the playhead, except a shorter one, which stops at its own end', () => {
  assert.deepEqual(afterSwitch(83.4, 200.8, null), { at: 83.4, stop: false });
  assert.deepEqual(afterSwitch(195, 192.16, null), { at: 192.16, stop: true });
  assert.deepEqual(afterSwitch(192.16, 192.16, null), { at: 192.16, stop: true });
  // the selected track is still loading: nothing to compare with
  assert.deepEqual(afterSwitch(195, 0, null), { at: 195, stop: false });
});

test('Space at the end starts from the beginning; anywhere else it carries on', () => {
  assert.equal(playFrom(200.8, 200.8, null), 0);
  assert.equal(playFrom(83.4, 200.8, null), 83.4);
  assert.equal(playFrom(0, 0, null), 0);
  assert.equal(playFrom(50, 200, { start: 10, end: 14 }), 10);
  assert.equal(playFrom(12, 200, { start: 10, end: 14 }), 12);
});

test('starts land on whole frames, so tracks started apart read the same sample', () => {
  assert.equal(frameAfter(1, RATE), RATE);
  assert.equal(frameAfter(1.00001, RATE), RATE + 1);
  assert.equal(snap(1.2345678, RATE) * RATE, Math.round(1.2345678 * RATE));
  // a track started at frame f0 from o0 and one started d frames later from where the song is then
  const f0 = frameAfter(3.1234, RATE);
  const o0 = snap(41.98765, RATE);
  const f1 = frameAfter(7.4321, RATE);
  const pos = snap(positionAt({ playing: true, offset: o0, startedAt: f0 / RATE, loop: null }, f1 / RATE, 300), RATE);
  assert.equal(Math.round(pos * RATE), Math.round(o0 * RATE) + (f1 - f0));
});

test('a loop range is kept inside the song and dropped when too short', () => {
  assert.deepEqual(fitLoop({ start: -1, end: 500 }, 200, RATE), { start: 0, end: 200 });
  assert.equal(fitLoop({ start: 5, end: 5.01 }, 200, RATE), null);
  assert.equal(fitLoop(null, 200, RATE), null);
});

// ── folders (read through a stand-in for the browser's folder handles) ─────────

type Tree = { [name: string]: Tree | string };

/** A folder handle over a plain object: a string is a file's text, an object a folder. */
function fakeDir(name: string, tree: Tree): FileSystemDirectoryHandle {
  const handle = {
    kind: 'directory',
    name,
    tree,
    async isSameEntry(other: { tree?: Tree }) {
      return other.tree === tree;
    },
    async resolve(other: { tree?: Tree }) {
      const find = (t: Tree): string[] | null => {
        if (t === other.tree) return [];
        for (const [n, v] of Object.entries(t)) {
          const below = typeof v === 'string' ? null : find(v);
          if (below) return [n, ...below];
        }
        return null;
      };
      return find(tree);
    },
    async *values() {
      for (const [n, v] of Object.entries(tree)) yield typeof v === 'string' ? { kind: 'file', name: n } : fakeDir(n, v);
    },
    async getDirectoryHandle(n: string) {
      const v = tree[n];
      if (v === undefined || typeof v === 'string') throw new DOMException(`${n} not found`, 'NotFoundError');
      return fakeDir(n, v);
    },
    async getFileHandle(n: string) {
      const v = tree[n];
      if (typeof v !== 'string') throw new DOMException(`${n} not found`, 'NotFoundError');
      return { kind: 'file', name: n, getFile: async () => new File([v], n, { lastModified: 1 }) };
    },
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

const DOWNLOADS: Tree = {
  AMZ: {
    song: {
      'song.wav': '',
      'cover.jpg': '',
      remaster: {
        v1: { 'song - 00 original.wav': '', 'song - A lift.wav': '', 'remaster.json': JSON.stringify({ title: 'Song', versions: [{ file: 'song - A lift.wav', lufs: -10.5 }] }) },
        v2: { 'notes.txt': '' },
      },
      'song.transcript.revisions': { 'rev-001.json': '{}' },
      '.hidden': { 'x.wav': '' },
    },
  },
  _LIBRARY: { 'x.wav': '' },
};

test('a folder is read one level deep: its tracks and its folders, without the ones the tree never shows', async () => {
  const song = await readFolder(await (await fakeDir('Downloads', DOWNLOADS).getDirectoryHandle('AMZ')).getDirectoryHandle('song'), 'AMZ');
  assert.deepEqual(song.tracks.map(t => t.id), ['song']);
  assert.deepEqual(song.folders.map(f => f.name), ['remaster']);
  assert.equal(song.versions, false);
  const top = await readFolder(fakeDir('Downloads', DOWNLOADS));
  assert.deepEqual([top.tracks.length, top.folders.map(f => f.name)], [0, ['AMZ']]);
});

test('a remaster ladder is a versions folder and carries what remaster.json knows', async () => {
  const remaster = await (await (await fakeDir('Downloads', DOWNLOADS).getDirectoryHandle('AMZ')).getDirectoryHandle('song')).getDirectoryHandle('remaster');
  const v1 = await readFolder(await remaster.getDirectoryHandle('v1'), 'remaster');
  assert.equal(v1.versions, true);
  assert.equal(v1.remaster?.title, 'Song');
  assert.deepEqual(v1.tracks.map(t => [t.label, t.key, t.info?.lufs]), [['00 original', '1', undefined], ['A lift', 'A', -10.5]]);
  // a folder with no audio is nothing to review
  assert.equal((await readFolder(await remaster.getDirectoryHandle('v2'), 'remaster')).versions, false);
});

test('a link is found under a root: from Downloads, from inside its path, and when the root is the folder itself', async () => {
  const downloads = fakeDir('Downloads', DOWNLOADS);
  assert.deepEqual((await findFolder(downloads, 'AMZ/song/remaster/v1'))?.parts, ['AMZ', 'song', 'remaster', 'v1']);
  const song = await (await downloads.getDirectoryHandle('AMZ')).getDirectoryHandle('song');
  assert.deepEqual((await findFolder(song, 'AMZ/song/remaster/v1'))?.parts, ['remaster', 'v1']);
  const v1 = await (await song.getDirectoryHandle('remaster')).getDirectoryHandle('v1');
  assert.deepEqual((await findFolder(v1, 'AMZ/song/remaster/v1'))?.parts, []);
  // a folder without audio, or one that isn't there, is not a hit
  assert.equal(await findFolder(downloads, 'AMZ/song/remaster/v2'), null);
  assert.equal(await findFolder(downloads, 'AMZ/other/remaster/v9'), null);
});

test('the set a review writes about: the ladder\'s title, path and versions by ID', async () => {
  const v1 = await readFolder(await (await (await (await fakeDir('Downloads', DOWNLOADS).getDirectoryHandle('AMZ')).getDirectoryHandle('song')).getDirectoryHandle('remaster')).getDirectoryHandle('v1'), 'remaster');
  const index = reviewIndex('v1', v1, { ladder: true, path: '/Users/me/Downloads/AMZ/song/remaster/v1' });
  assert.equal(index.kind, 'remaster');
  assert.equal(index.title, 'Song');
  assert.equal(index.workflow, 'make-music-remaster-loudness');
  assert.equal(index.path, '/Users/me/Downloads/AMZ/song/remaster/v1');
  assert.deepEqual(index.styles[0].variants.map(v => v.id), ['song - 00 original', 'song - A lift']);
  // a folder the user only chose to compare was not made by the remaster skill
  assert.equal(reviewIndex('takes', { tracks: v1.tracks, remaster: null, index: null }, { ladder: false }).workflow, undefined);
});

// ── copying the selection for Claude ──────────────────────────────────────────

test('times read as minutes, seconds and tenths, and never as 60 seconds', () => {
  assert.equal(stamp(0), '0:00.0');
  assert.equal(stamp(83.44), '1:23.4');
  assert.equal(stamp(59.96), '1:00.0');
  assert.equal(stamp(200.8), '3:20.8');
});

test('the copied text names every loaded track, its file and folder, the playhead and the loop', () => {
  const folder = '/Users/me/Downloads/song/stems';
  const text = selectionText({
    tracks: [
      { label: 'Vocals', file: 'song (Vocals).wav', folder, fullPath: true, length: 200.8 },
      { label: 'Bass', file: 'song (Bass).wav', folder, fullPath: true, length: 200.8 },
      { label: 'Keyboard', file: 'other (Keyboard).wav', folder: '/Users/me/Downloads/other/stems/', fullPath: true },
    ],
    position: 83.44,
    duration: 200.8,
    loop: { start: 62, end: 91 },
  });
  assert.equal(
    text,
    [
      'Stem Player: 3 tracks playing together',
      'Playhead 1:23.4 of 3:20.8 · loop 1:02.0–1:31.0',
      '',
      '/Users/me/Downloads/song/stems/',
      '- Vocals: song (Vocals).wav (3:20.8)',
      '- Bass: song (Bass).wav (3:20.8)',
      '',
      '/Users/me/Downloads/other/stems/',
      '- Keyboard: other (Keyboard).wav',
    ].join('\n'),
  );
});

test('one track, a folder the browser gave no path for, nothing loaded yet', () => {
  const text = selectionText({ tracks: [{ label: 'take 3', file: 'take 3.wav', folder: 'Downloads/takes', fullPath: false }], position: 0, duration: 0 });
  assert.equal(text, ['Stem Player: 1 track', 'Playhead 0:00.0', '', 'Downloads/takes/', '- take 3.wav', '', '(Folders are named as they were opened in the browser, which does not give their full path.)'].join('\n'));
});

test('the notes of the folder go with the copied tracks, by time', () => {
  const text = selectionText({
    tracks: [{ label: 'Vocals', file: 'song (Vocals).wav', folder: '/songs/stems', fullPath: true }],
    position: 0,
    duration: 0,
    notes: [
      { tracks: ['Vocals'], text: 'too bright' },
      { tracks: ['Vocals', 'Bass'], t: 97.62, text: 'bring the keyboard in here\n louder than before' },
      { tracks: [], t: 12, text: 'start later' },
    ],
  });
  assert.deepEqual(text.split('\n').slice(6), ['Notes (3):', '- 0:12.0: start later', '- 1:37.6 · Vocals + Bass: bring the keyboard in here / louder than before', '- Vocals: too bright']);
});

// ── opening exactly the folder a link names ───────────────────────────────────

test('a link opens from the nearest folder the user gave: the song\'s own before one above it', async () => {
  const downloads = fakeDir('Downloads', DOWNLOADS);
  const song = await (await downloads.getDirectoryHandle('AMZ')).getDirectoryHandle('song');
  const v1 = await (await song.getDirectoryHandle('remaster')).getDirectoryHandle('v1');
  // whatever the order they were given in
  for (const places of [[downloads, song, v1], [v1, song, downloads]]) {
    const hit = await findNearest(places, 'AMZ/song/remaster/v1');
    assert.deepEqual([hit?.parts, hit && places[hit.index].name], [[], 'v1']);
  }
  assert.deepEqual((await findNearest([downloads, song], 'AMZ/song/remaster/v1'))?.parts, ['remaster', 'v1']);
  assert.deepEqual((await findNearest([downloads], 'AMZ/song/remaster/v1'))?.parts, ['AMZ', 'song', 'remaster', 'v1']);
  assert.equal(await findNearest([downloads], 'AMZ/other/remaster/v1'), null);
  assert.equal(await findNearest([], 'AMZ/song/remaster/v1'), null);
});

// ── a link never opens another song's folder ──────────────────────────────────

const pathFile = (path: string) => JSON.stringify({ path, versions: [] });

/** Three songs with a ladder each: one made before remaster.json, two that say where they are. */
const SONGS: Tree = {
  GIZ: {
    'Wild Stray': {
      'Wild Stray.wav': '',
      remaster: { v1: { 'Wild Stray - original -9 LUFS.wav': '', 'remaster.json': pathFile('/Users/me/Downloads/GIZ/Wild Stray/remaster/v1') } },
      stems: { 'Wild Stray (Vocals).wav': '' },
    },
    'WAKE UP': { remaster: { v1: { 'WAKE UP - original -9 LUFS.wav': '' } } },
    'Do Or Die': { remaster: { v1: { 'Do Or Die - original -9 LUFS.wav': '', 'remaster.json': pathFile('/Users/me/Downloads/GIZ/Do Or Die/remaster/v1') } } },
  },
};
const LINK = 'GIZ/Wild Stray/remaster/v1';

async function songs() {
  const giz = await fakeDir('Downloads', SONGS).getDirectoryHandle('GIZ');
  const at = async (song: string, ...parts: string[]) => {
    let dir = await giz.getDirectoryHandle(song);
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return dir;
  };
  return { giz, at };
}

test('a link is not opened from another song\'s remaster or v1 folder', async () => {
  const { at } = await songs();
  const wild = await at('Wild Stray');
  const others = [await at('WAKE UP', 'remaster'), await at('WAKE UP', 'remaster', 'v1'), await at('Do Or Die', 'remaster')];
  // the song's own folder is used, though the other songs' folders are fewer steps from a "v1"
  const hit = await findNearest([...others, wild], LINK);
  assert.deepEqual([hit?.parts, hit && hit.index], [['remaster', 'v1'], 3]);
  // with only other songs' folders given, nothing opens: the page asks instead
  assert.equal(await findNearest(others, LINK), null);
});

test('a folder that holds the link but for its first folder opens; less of it needs the folder\'s own file to agree', async () => {
  const { at } = await songs();
  // a stems folder has no file that says where it is: the song's folder above it is enough
  assert.deepEqual((await findNearest([await at('Wild Stray')], 'GIZ/Wild Stray/stems'))?.parts, ['stems']);
  // the ladder's own folder, given alone: its remaster.json names the link's path
  assert.deepEqual((await findNearest([await at('Wild Stray', 'remaster', 'v1')], LINK))?.parts, []);
  assert.deepEqual((await findNearest([await at('Wild Stray', 'remaster')], LINK))?.parts, ['v1']);
  // the same folder kept under another name
  const kept = fakeDir('backup', { v1: { 'a.wav': '', 'remaster.json': pathFile('/Users/me/Downloads/GIZ/Wild Stray/remaster/v1') } });
  assert.deepEqual((await findNearest([kept], LINK))?.parts, ['v1']);
});

test('a folder picked for a waiting link: taken on its name, never against its own file', async () => {
  const { at } = await songs();
  // "remaster" is in the link: the user says it is this one
  assert.deepEqual((await findNearest([await at('WAKE UP', 'remaster')], LINK, { picked: true }))?.parts, ['v1']);
  // another song's folder that merely has a remaster/v1 too
  assert.equal(await findNearest([await at('WAKE UP')], LINK, { picked: true }), null);
  // its remaster.json says it is another song's ladder
  assert.equal(await findNearest([await at('Do Or Die', 'remaster')], LINK, { picked: true }), null);
});

test('two folders that fit a link equally well: none opens by itself', async () => {
  const { giz, at } = await songs();
  assert.equal(await findNearest([await at('WAKE UP', 'remaster'), await at('Do Or Die', 'remaster')], 'remaster/v1'), null);
  assert.deepEqual((await findNearest([await at('WAKE UP', 'remaster')], 'remaster/v1'))?.parts, ['v1']);
  // the same folder reached from two places is one folder: the nearer place wins
  const hit = await findNearest([giz, await at('Wild Stray')], LINK);
  assert.deepEqual([hit?.parts, hit && hit.index], [['remaster', 'v1'], 1]);
});

test('a folder chosen for a link is asked for once: the link, or the start of its path, finds it again', () => {
  const choices = { 'GIZ/WAKE UP/remaster/v1': 'k1', remaster: 'k2' };
  assert.equal(choiceFor(choices, 'GIZ/WAKE UP/remaster/v1'), 'k1');
  // a folder opened by hand is linked to under its own name
  assert.equal(choiceFor(choices, 'remaster/v1'), 'k2');
  // another song's link that only ends the same way has no choice made for it
  assert.equal(choiceFor(choices, 'GIZ/Wild Stray/remaster/v1'), null);
  assert.equal(choiceFor(choices, '../remaster'), null);
});

// ── breadcrumbs: from the source folder down to the folder you are in ─────────

test('the trail runs from the source to the current folder: above the root, the root, and inside it', () => {
  const crumbs = crumbsOf(['GIZ', 'Wild Stray', 'remaster', 'v1'], '');
  assert.deepEqual(crumbs.map(c => [c.name, c.up, c.path, c.current]), [['GIZ', 3, '', false], ['Wild Stray', 2, '', false], ['remaster', 1, '', false], ['v1', 0, '', true]]);
  // after going up to the song's folder, the same folder is inside the root
  assert.deepEqual(crumbsOf(['GIZ', 'Wild Stray'], 'remaster/v1').map(c => [c.name, c.up, c.path, c.current]), [['GIZ', 1, '', false], ['Wild Stray', 0, '', false], ['remaster', 0, 'remaster', false], ['v1', 0, 'remaster/v1', true]]);
  // a folder nothing above is known of is its own trail
  assert.deepEqual(crumbsOf(['v1'], '').map(c => [c.name, c.current]), [['v1', true]]);
});

test('a long trail keeps the source and the last folders, the rest behind a gap', () => {
  const crumbs = crumbsOf(['Downloads', 'AMZ', 'sukuna', 'sukuna-dark-ambient', 'remaster', 'v1'], 'takes');
  const { shown, hidden } = foldCrumbs(crumbs, 5);
  assert.deepEqual(shown.map(c => (c === 'gap' ? '…' : c.name)), ['Downloads', '…', 'remaster', 'v1', 'takes']);
  assert.deepEqual(hidden.map(c => c.name), ['AMZ', 'sukuna', 'sukuna-dark-ambient']);
  assert.equal(foldCrumbs(crumbs.slice(0, 5), 5).hidden.length, 0);
  // hardly any room: the folder you are in, the rest in the menu
  const tight = foldCrumbs(crumbs, 2);
  assert.deepEqual(tight.shown.map(c => (c === 'gap' ? '…' : c.name)), ['…', 'takes']);
  assert.equal(tight.hidden.length, 6);
  assert.deepEqual(foldCrumbs(crumbs.slice(-1), 2).shown.map(c => (c === 'gap' ? '…' : c.name)), ['takes']);
});

test('the trail starts at the highest folder the user gave that holds the folder', async () => {
  const downloads = fakeDir('Downloads', SONGS);
  const { giz, at } = await songs();
  const gizOfDownloads = await downloads.getDirectoryHandle('GIZ');
  const wild = await (await gizOfDownloads.getDirectoryHandle('Wild Stray')).getDirectoryHandle('remaster');
  const v1 = await wild.getDirectoryHandle('v1');
  // the song's folder and Downloads both hold it: Downloads is higher
  const song = await gizOfDownloads.getDirectoryHandle('Wild Stray');
  assert.deepEqual(await trailAbove([song, downloads, await at('WAKE UP')], v1), { index: 1, parts: ['GIZ', 'Wild Stray', 'remaster', 'v1'] });
  assert.deepEqual(await trailAbove([song], v1), { index: 0, parts: ['remaster', 'v1'] });
  // the folder itself, or one that does not hold it, is not above it
  assert.equal(await trailAbove([v1, await at('WAKE UP')], v1), null);
  assert.ok(giz);
});

test('a folder opened by its path: the trail starts under the home folder', () => {
  assert.deepEqual(trailOfPath('/Users/me/Downloads/GIZ/Wild Stray/remaster/v1'), { base: '/Users/me', names: ['Downloads', 'GIZ', 'Wild Stray', 'remaster', 'v1'] });
  assert.deepEqual(trailOfPath('/Volumes/Disk/songs/v1'), { base: '', names: ['Volumes', 'Disk', 'songs', 'v1'] });
});

test('going up keeps the link name: the folder above is the link without its last folders', () => {
  const trail = ['GIZ', 'Wild Stray', 'remaster', 'v1'];
  assert.equal(jobAbove('GIZ/Wild Stray/remaster/v1', trail, 2), 'GIZ/Wild Stray');
  // a folder opened by hand is named by its own name: above it, the trail from the source names the folder
  assert.equal(jobAbove('v1', trail, 1), 'GIZ/Wild Stray/remaster');
  assert.equal(jobAbove('v1', trail, 3), 'GIZ');
});

// ── notes on tracks that are not versions ─────────────────────────────────────

test('notes in a plain folder are written as notes on tracks, with the moment and every track they are about', async () => {
  const v1 = await readFolder(await (await (await (await fakeDir('Downloads', DOWNLOADS).getDirectoryHandle('AMZ')).getDirectoryHandle('song')).getDirectoryHandle('remaster')).getDirectoryHandle('v1'), 'remaster');
  const plain = reviewIndex('stems', { tracks: v1.tracks, remaster: null, index: null }, { ladder: false, versions: false, path: '/songs/stems' });
  assert.deepEqual([plain.kind, plain.pick, plain.styles[0].name], ['audio', undefined, 'Tracks']);
  assert.equal(reviewIndex('takes', { tracks: v1.tracks, remaster: null, index: null }, { ladder: false, versions: true }).kind, 'remaster');
  const md = revisionToMarkdown(
    {
      schema: 'mediamake.image-revision/v1',
      id: 'rev-001',
      title: 'Revision 1',
      status: 'ready',
      job: 'stems',
      createdAt: '',
      updatedAt: '',
      final: [],
      keep: [],
      drop: [],
      renders: {},
      comments: [{ id: 'c01', images: ['song - 00 original', 'song - A lift'], text: 'bring the keyboard in here', createdAt: '', status: 'open', pin: { image: 'song - A lift', x: 0, y: 0, t: 97.62 } }],
    },
    plain,
    { revisionsDir: 'stems.revisions' },
  );
  assert.match(md, /^# Revision 1 · tracks for song/);
  assert.match(md, /notes on audio tracks, written while listening in the Stem Player/);
  assert.match(md, /- About: \*\*song - 00 original\*\* .*; \*\*song - A lift\*\*/);
  assert.match(md, /- At 1:37\.6 into the audio \(97\.62 s\)/);
  assert.doesNotMatch(md, /final master/);
});
