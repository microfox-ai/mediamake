import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { issueActionProblem } from './index';
import { aheadBehind, diffFiles, mergeBase, mergeFiles, newestFirst, type Files, type Graph } from './graph';
import { draftName, editLink, folderRows, type FileView } from './view';

/** main: a - b - e; ending: a - b - c - d */
const graph: Graph = new Map(
  (
    [
      ['a', [], 1],
      ['b', ['a'], 2],
      ['c', ['b'], 3],
      ['d', ['c'], 5],
      ['e', ['b'], 4],
    ] as [string, string[], number][]
  ).map(([id, parents, time]) => [id, { id, parents, time }]),
);
const files = (map: Record<string, string>): Files => Object.fromEntries(Object.entries(map).map(([path, sha256]) => [path, { sha256, size: 1 }]));

describe('drafts', () => {
  it('count what each has that the main one lacks', () => {
    assert.deepEqual(aheadBehind(graph, 'd', 'e'), { ahead: 2, behind: 1 });
    assert.deepEqual(aheadBehind(graph, 'e', 'e'), { ahead: 0, behind: 0 });
    assert.deepEqual(aheadBehind(graph, 'b', null), { ahead: 2, behind: 0 });
  });

  it('part where the newest shared revision is', () => {
    assert.equal(mergeBase(graph, 'd', 'e'), 'b');
    assert.equal(mergeBase(graph, 'e', 'c'), 'b');
    assert.equal(mergeBase(graph, 'b', 'd'), 'b');
    assert.equal(mergeBase(new Map([...graph, ['x', { id: 'x', parents: [], time: 9 }]]), 'x', 'd'), null);
    assert.deepEqual(newestFirst(graph, 'd').map(c => c.id), ['d', 'c', 'b', 'a']);
  });
});

describe('accepting a suggestion on the page', () => {
  const base = files({ one: '1', two: '2', gone: '3', moved: '4' });

  it('takes each file from the side that changed it', () => {
    const ours = files({ one: '1x', two: '2', gone: '3', moved: '4', mine: '7' });
    const theirs = files({ one: '1', two: '2y', newplace: '4', theirs: '8' });
    assert.deepEqual(mergeFiles(base, ours, theirs), { files: files({ one: '1x', two: '2y', newplace: '4', mine: '7', theirs: '8' }) });
  });

  it('leaves what both sides changed to the writer, in the app', () => {
    assert.deepEqual(mergeFiles(base, files({ ...{ one: '1x', two: '2' }, moved: '4', gone: '3' }), files({ one: '1y', two: '2', moved: '4' })), { clashes: ['one'] });
    // one side deleted it, the other wrote in it
    assert.deepEqual(mergeFiles(base, files({ one: '1', two: '2', moved: '4' }), files({ one: '1', two: '2', moved: '4', gone: '3y' })), { clashes: ['gone'] });
    // the same change on both sides is no clash
    assert.deepEqual(mergeFiles(files({ one: '1' }), files({ one: '2' }), files({ one: '2' })), { files: files({ one: '2' }) });
  });

  it('says what changed, a move as a rename', () => {
    assert.deepEqual(diffFiles(base, files({ one: '1x', two: '2', newplace: '4', fresh: '9' })), [
      { path: 'fresh', change: 'added' },
      { path: 'gone', change: 'deleted' },
      { path: 'newplace', change: 'renamed', from: 'moved' },
      { path: 'one', change: 'modified' },
    ]);
  });
});

describe('the pages', () => {
  it('list a folder: folders first, chapters in counting order, each with its newest change', () => {
    const at = (time: number) => ({ id: String(time), message: '', author: { name: 'Ana' }, time });
    const all: FileView[] = [
      { path: 'README.md', size: 1, changed: at(1) },
      { path: 'chapters/Chapter 10.md', size: 1, changed: at(2) },
      { path: 'chapters/Chapter 2.md', size: 1, changed: at(9) },
      { path: 'chapters/Book 2/Chapter 1.md', size: 1, changed: at(3) },
    ];
    assert.deepEqual(folderRows(all, '').map(r => [r.path, r.folder, r.changed?.time]), [
      ['chapters', true, 9],
      ['README.md', false, 1],
    ]);
    assert.deepEqual(folderRows(all, 'chapters').map(r => r.name), ['Book 2', 'Chapter 2.md', 'Chapter 10.md']);
    assert.deepEqual(folderRows(all, 'chap'), []);
  });

  it('link to the same document of the same draft in the app', () => {
    assert.equal(editLink('66b1', 'ending/b', 'chapters/Book 1/Café & co.md'), 'writepad://open?project=66b1&draft=ending%2Fb&path=chapters%2FBook%201%2FCaf%C3%A9%20%26%20co.md');
    assert.equal(editLink('66b1'), 'writepad://open?project=66b1');
    assert.equal(draftName('main'), 'Main draft');
  });

  it('let anyone who reads write notes, and only editors or the author close them', () => {
    assert.equal(issueActionProblem('comment', 'open', 'viewer', false), null);
    assert.ok(issueActionProblem('close', 'open', 'viewer', false));
    assert.equal(issueActionProblem('close', 'open', 'viewer', true), null);
    assert.equal(issueActionProblem('reopen', 'closed', 'editor', false), null);
    assert.ok(issueActionProblem('reopen', 'open', 'editor', false));
    assert.ok(issueActionProblem('comment', 'open', null, true));
  });
});
