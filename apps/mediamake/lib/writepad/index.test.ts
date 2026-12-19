import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allows,
  branchNameProblem,
  canonical,
  cleanRepoName,
  commitId,
  higherRole,
  parseCommit,
  planPush,
  pullActionProblem,
  type Commit,
} from './index';

const sha = (c: string) => c.repeat(64);

/** The commit Writepad's own test (crates/history/src/commit.rs, `shared_example`) builds: same id on both sides. */
const shared: Omit<Commit, 'id'> = {
  parents: [sha('1'), sha('2')],
  author: { name: 'Ana Ferreira', id: 'acct-42' },
  time: 1_766_000_000_123,
  message: 'Merge the harbour scene\n\nBoth endings kept.',
  files: {
    'chapters/Chapter 1.md': { sha256: sha('a'), size: 120 },
    'Zebra.md': { sha256: sha('b'), size: 0 },
    'café/été.md': { sha256: sha('c'), size: 7 },
    'README.md': { sha256: sha('d'), size: 31 },
  },
};
const SHARED_ID = '36364de23adfdb2e58f4cdced42af97a7589f8c026d1f157a70bc16eb42d0bab';

const commit = (parents: string[], message: string): Commit => {
  const c = { parents, author: { name: 'Ana' }, time: 1, message, files: {} };
  return { ...c, id: commitId(c) };
};

describe('writepad commits', () => {
  it('get the same id as Writepad gives them', () => {
    assert.equal(commitId(shared), SHARED_ID);
    // paths in byte order (capitals first, then lower case, then accented letters' bytes), as Rust sorts them
    const files = canonical(shared).split('\n').filter(l => l.startsWith('file ')).map(l => l.split(' ').slice(3).join(' '));
    assert.deepEqual(files, ['README.md', 'Zebra.md', 'café/été.md', 'chapters/Chapter 1.md']);
  });

  it('are accepted only when their content matches their id', () => {
    const ok = parseCommit({ ...shared, id: SHARED_ID });
    assert.ok('commit' in ok);
    const changed = parseCommit({ ...shared, id: SHARED_ID, message: 'Something else' });
    assert.ok('error' in changed && /doesn't match/.test(changed.error));
    assert.ok('error' in parseCommit({ ...shared, id: 'nope' }));
    assert.ok('error' in parseCommit({ ...shared, id: SHARED_ID, files: { 'a.md': { sha256: 'x', size: 1 } } }));
  });

  it('come in parent-first order, or the push is refused', () => {
    const a = commit([], 'a');
    const b = commit([a.id], 'b');
    const c = commit([b.id], 'c');
    const has = new Set([a.id]);
    const plan = planPush([a, b, c], id => has.has(id));
    assert.ok('add' in plan);
    assert.deepEqual(plan.add.map(x => x.id), [b.id, c.id], 'what the repository has is skipped');
    const wrong = planPush([c, b], id => has.has(id));
    assert.ok('missingParent' in wrong && wrong.missingParent.parent === b.id);
  });
});

describe('writepad names and roles', () => {
  it('check branch names as Writepad does', () => {
    for (const ok of ['main', 'draft/chapter-2', 'v1.0', 'a_b']) assert.equal(branchNameProblem(ok), null, ok);
    for (const bad of ['', '-x', '.x', '/x', 'x/', 'x.', 'a..b', 'a//b', 'with space', 'é', 'x'.repeat(101)]) {
      assert.notEqual(branchNameProblem(bad), null, bad);
    }
    assert.equal(cleanRepoName('  The Ember Throne  '), 'The Ember Throne');
    assert.equal(cleanRepoName('   '), null);
  });

  it('give each person the higher of their space role and their share', () => {
    assert.equal(higherRole('viewer', 'editor'), 'editor');
    assert.equal(higherRole('owner', 'viewer'), 'owner');
    assert.equal(higherRole(null, 'admin'), 'admin');
    assert.equal(higherRole(null, undefined), null);
    assert.ok(allows('editor', 'write') && !allows('editor', 'admin'));
    assert.ok(allows('viewer', 'read') && !allows('viewer', 'write'));
    assert.ok(!allows(null, 'read'));
  });

  it('let the right people act on pull requests', () => {
    assert.equal(pullActionProblem('comment', 'merged', 'viewer', false), null, 'anyone who sees it comments');
    assert.notEqual(pullActionProblem('approve', 'open', 'viewer', false), null);
    assert.equal(pullActionProblem('close', 'open', 'viewer', true), null, 'its author closes it');
    assert.notEqual(pullActionProblem('merged', 'closed', 'owner', false), null);
    assert.notEqual(pullActionProblem('reopen', 'open', 'editor', false), null);
  });
});
