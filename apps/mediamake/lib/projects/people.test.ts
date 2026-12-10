import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accessLine, accessTone, listed, peopleAcross, personSteps, progressCells, repoStanding, standing, whoLabel, type PeopleProject, type PersonStep } from './people';

const states = (steps: PersonStep[]) => Object.fromEntries(steps.map(step => [step.id, step.state]));
const cells = (steps: PersonStep[]) => progressCells(steps).map(cell => `${cell.column}:${cell.state}${cell.note ? `(${cell.note})` : ''}`);

describe('a person\'s steps on a project', () => {
  it('waits on them to link GitHub first, with the invite and its acceptance after it', () => {
    const steps = personSteps({ github: false, repo: 'unknown', joined: false });
    assert.deepEqual(states(steps), { 'link-github': 'waiting', invite: 'blocked', accept: 'blocked', join: 'waiting' });
    assert.equal(standing(steps, { name: 'Srilekha', ownerIsMe: true }).text, 'Waiting on Srilekha: link GitHub');
    assert.equal(accessTone(steps), 'them');
  });

  it('waits on the owner to invite once GitHub is linked, or says it is not known without the owner\'s GitHub connection', () => {
    assert.deepEqual(states(personSteps({ github: true, repo: 'not-invited', joined: false })), { 'link-github': 'done', invite: 'waiting', accept: 'blocked', join: 'waiting' });
    assert.equal(accessTone(personSteps({ github: true, repo: 'not-invited', joined: false })), 'owner');
    assert.deepEqual(states(personSteps({ github: true, repo: 'no-repo', joined: false })), { 'link-github': 'done', invite: 'waiting', accept: 'blocked', join: 'waiting' });
    const unknown = personSteps({ github: true, repo: 'unknown', joined: false });
    assert.deepEqual(states(unknown), { 'link-github': 'done', invite: 'unknown', accept: 'unknown', join: 'waiting' });
    // what they can do themselves comes first: mm space join accepts an invitation that is there
    assert.equal(standing(unknown, { name: 'Bob' }).text, 'Waiting on Bob: set it up');
    assert.deepEqual(cells(unknown).slice(2, 4), ['invite:unknown', 'accept:unknown']);
  });

  it('waits on them to accept an invitation, then to set it up', () => {
    assert.deepEqual(states(personSteps({ github: true, repo: 'invited', joined: false })), { 'link-github': 'done', invite: 'done', accept: 'waiting', join: 'waiting' });
    const on = personSteps({ github: true, repo: 'on', joined: false });
    assert.deepEqual(states(on), { 'link-github': 'done', invite: 'done', accept: 'done', join: 'waiting' });
    assert.equal(standing(on, { name: 'Bob', you: true }).text, 'Waiting on you: set it up');
  });

  it('counts a computer that reported the space as every GitHub step done, without claiming a link that isn\'t there', () => {
    const steps = personSteps({ github: false, repo: 'unknown', joined: true });
    assert.equal(steps.some(step => step.id === 'link-github'), false);
    assert.deepEqual(cells(steps), ['account:done', 'github:done(not-linked)', 'invite:done', 'accept:done', 'join:done']);
    assert.equal(standing(steps, { name: 'Srilekha' }).text, 'All set');
    assert.equal(accessTone(steps), 'done');
  });

  it('puts an email invite\'s sign-up first and everything else after it', () => {
    const steps = personSteps({ pendingSignUp: true, github: false, repo: 'unknown', joined: false });
    assert.deepEqual(cells(steps), ['account:waiting', 'github:blocked', 'invite:blocked', 'accept:blocked', 'join:blocked']);
    assert.equal(standing(steps, { name: 'cy@example.com' }).text, 'Waiting on cy@example.com: sign up');
  });

  it('asks an admin for Plus when the membership doesn\'t open project spaces', () => {
    const steps = personSteps({ canOpen: false, github: true, repo: 'on', joined: true });
    assert.deepEqual(cells(steps)[0], 'account:waiting(needs-plus)');
    assert.equal(progressCells(steps)[0].who, 'admin');
    assert.equal(standing(steps, { name: 'Bob' }).text, 'Waiting on an admin: a Plus membership');
  });
});

describe('who a step waits on', () => {
  it('names the person, the owner, or you', () => {
    assert.equal(whoLabel('them', { name: 'Srilekha' }), 'Srilekha');
    assert.equal(whoLabel('them', { name: 'Srilekha', you: true }), 'You');
    assert.equal(whoLabel('owner', { name: 'Srilekha', ownerIsMe: true }), 'You');
    assert.equal(whoLabel('owner', { name: 'Srilekha', ownerName: 'Subhakar' }), 'Subhakar');
    assert.equal(whoLabel('admin', { name: 'Srilekha' }), 'An admin');
  });
});

describe('the repo on GitHub', () => {
  const repo = { on: ['Ann', 'bob'], invited: ['Cy'] };
  it('reads a login as on it, invited or neither, whatever its case', () => {
    assert.equal(repoStanding('BOB', repo), 'on');
    assert.equal(repoStanding('cy', repo), 'invited');
    assert.equal(repoStanding('dan', repo), 'not-invited');
    assert.equal(repoStanding(undefined, repo), 'not-invited');
  });
  it('says when there is no repo, or GitHub can\'t be asked', () => {
    assert.equal(repoStanding('bob', 'no-repo'), 'no-repo');
    assert.equal(repoStanding('bob', null), 'unknown');
  });
});

describe('people across the owner\'s projects', () => {
  const projects: PeopleProject[] = [
    { id: 'az', name: 'AnimeZone' },
    { id: 'sub', name: 'subhodayam' },
    { id: 'doom', name: 'Doomcat' },
  ];
  const srilekha = { clientId: 's1', name: 'Srilekha', email: 's@example.com' };
  const done = personSteps({ github: false, repo: 'unknown', joined: true });
  const waiting = personSteps({ github: false, repo: 'unknown', joined: false });

  it('folds each project\'s people into one row a person, invites last', () => {
    const rows = peopleAcross([
      { project: projects[0], person: srilekha, access: { role: 'editor', steps: waiting } },
      { project: projects[0], person: { clientId: 'cy@example.com', name: 'cy@example.com', email: 'Cy@example.com' }, pendingSignUp: true, access: { role: 'viewer', steps: [] } },
      { project: projects[1], person: srilekha, access: { role: 'editor', steps: done } },
      { project: projects[1], person: { clientId: 'a1', name: 'Anil' }, access: { role: 'viewer', steps: done } },
    ]);
    assert.deepEqual(
      rows.map(row => [row.key, row.access.map(access => access.projectId)]),
      [
        ['a1', ['sub']],
        ['s1', ['az', 'sub']],
        ['email:cy@example.com', ['az']],
      ],
    );
    assert.equal(rows[2].pendingSignUp, true);
  });

  it('says where someone is and is not, in one line', () => {
    const row = { access: [{ projectId: 'az', role: 'editor' as const, steps: waiting }, { projectId: 'sub', role: 'editor' as const, steps: done }] };
    assert.equal(accessLine(row, projects), 'Editor on AnimeZone and subhodayam, not on Doomcat');
    assert.equal(accessLine({ access: [{ projectId: 'doom', role: 'viewer', steps: done }] }, projects.slice(2)), 'Viewer on Doomcat');
  });

  it('lists names the short way', () => {
    assert.equal(listed([]), '');
    assert.equal(listed(['A']), 'A');
    assert.equal(listed(['A', 'B', 'C']), 'A, B and C');
    assert.equal(listed(['A', 'B', 'C', 'D', 'E']), 'A, B, C and 2 more');
  });
});
