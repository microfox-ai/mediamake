import type { MemberRole, Person } from './access';
import { ROLE_INFO } from './access';

/**
 * Who can open which of an owner's projects, and what each person still has
 * to do before the project's space works on their computer: the People tab
 * of a space and the People view of /app/spaces. Pure: ./people-store reads
 * the facts (the project documents, the accounts, the space's computers and,
 * with the owner's GitHub connection, the repo's people).
 *
 * The steps, in order, each with who does it:
 *   sign-up      them    an email invite becomes a member the first time that address signs in
 *   membership   admin   Plus opens project spaces (only shown when theirs doesn't)
 *   link-github  them    a GitHub account linked under Account: without it nobody can invite them
 *   invite       owner   to the project's private repo on GitHub: MediaMake does it once the owner
 *                        connected GitHub, else `mm space invite <project id>` on the owner's computer
 *   accept       them    the invitation on GitHub (`mm space join` accepts it too)
 *   join         them    `mm space join <project id>` on their computer: done once it reported the space
 */

export type StepId = 'sign-up' | 'membership' | 'link-github' | 'invite' | 'accept' | 'join';
/** done; waiting for who it names; blocked by an earlier step; unknown (GitHub can't be asked). */
export type StepState = 'done' | 'waiting' | 'blocked' | 'unknown';
export type StepWho = 'them' | 'owner' | 'admin';

export interface PersonStep {
  id: StepId;
  who: StepWho;
  state: StepState;
}

/** Where the person stands on the project's repo on GitHub. */
export type RepoStanding =
  /** A collaborator: the invitation was accepted. */
  | 'on'
  /** Invited, not accepted yet. */
  | 'invited'
  | 'not-invited'
  /** The space has no repo yet (nobody shared a skill into it, and GitHub isn't connected). */
  | 'no-repo'
  /** GitHub can't be asked: the owner hasn't connected it, or the repo is under another account. */
  | 'unknown';

export interface StepFacts {
  /** An invite by email: no account yet. */
  pendingSignUp?: boolean;
  /** False when their membership doesn't open project spaces. */
  canOpen?: boolean;
  /** A GitHub account is linked to their MediaMake account. */
  github: boolean;
  repo: RepoStanding;
  /** One of their computers reported the project's space (`mm space join`, then every `mm space sync`). */
  joined: boolean;
}

/** The steps for one person on one project. */
export function personSteps(facts: StepFacts): PersonStep[] {
  const steps: PersonStep[] = [];
  if (facts.pendingSignUp) {
    steps.push({ id: 'sign-up', who: 'them', state: 'waiting' });
    for (const [id, who] of [
      ['link-github', 'them'],
      ['invite', 'owner'],
      ['accept', 'them'],
      ['join', 'them'],
    ] as const)
      steps.push({ id, who, state: 'blocked' });
    return steps;
  }
  if (facts.canOpen === false) steps.push({ id: 'membership', who: 'admin', state: 'waiting' });

  const { joined, repo } = facts;
  // a computer that has the space went through every GitHub step; linking GitHub is then only listed when it is done
  const github: StepState = facts.github ? 'done' : joined ? 'done' : 'waiting';
  const invite: StepState = joined || repo === 'on' || repo === 'invited' ? 'done' : github !== 'done' ? 'blocked' : repo === 'unknown' ? 'unknown' : 'waiting';
  const accept: StepState = joined || repo === 'on' ? 'done' : invite !== 'done' ? (invite === 'unknown' ? 'unknown' : 'blocked') : 'waiting';
  if (facts.github || !joined) steps.push({ id: 'link-github', who: 'them', state: github });
  steps.push(
    { id: 'invite', who: 'owner', state: invite },
    { id: 'accept', who: 'them', state: accept },
    { id: 'join', who: 'them', state: joined ? 'done' : 'waiting' },
  );
  return steps;
}

export const stepsLeft = (steps: PersonStep[]) => steps.filter(step => step.state !== 'done');

/** The step to do next: the first that waits, else the first not known. None when all are done. */
export const nextStep = (steps: PersonStep[]): PersonStep | undefined => steps.find(step => step.state === 'waiting') ?? steps.find(step => step.state === 'unknown');

/** The progress columns of the People tables, left to right. */
export type ColumnId = 'account' | 'github' | 'invite' | 'accept' | 'join';
export const PROGRESS_COLUMNS: { id: ColumnId; label: string; what: string }[] = [
  { id: 'account', label: 'Account', what: 'A MediaMake account (an email invite waits for its sign-up) whose membership opens project spaces (Plus and above)' },
  { id: 'github', label: 'GitHub linked', what: 'Their GitHub account linked on Account, under Sign-in methods: without it nobody can invite them to the repo' },
  { id: 'invite', label: 'Invited', what: "The owner invited them to the space's private repo on GitHub: by itself once GitHub is connected, else with mm space invite" },
  { id: 'accept', label: 'Accepted', what: 'They accepted the invitation on GitHub (mm space join accepts it too)' },
  { id: 'join', label: 'Set up', what: 'They ran mm space join on their computer, which reported the space' },
];

/** One cell of a progress table: the state of that column's step, and who does it. `note` replaces Done or Waiting when it says more. */
export interface ProgressCell {
  column: ColumnId;
  state: StepState;
  who: StepWho;
  note?: 'needs-plus' | 'not-linked';
}

/** A person's steps as the table's columns. */
export function progressCells(steps: PersonStep[]): ProgressCell[] {
  const of = (id: StepId) => steps.find(step => step.id === id);
  const signUp = of('sign-up');
  const plus = of('membership');
  const link = of('link-github');
  const account: ProgressCell = signUp ? { column: 'account', state: signUp.state, who: 'them' } : plus ? { column: 'account', state: 'waiting', who: 'admin', note: 'needs-plus' } : { column: 'account', state: 'done', who: 'them' };
  // a space set up without a linked GitHub account: nothing waits on it there
  const github: ProgressCell = link ? { column: 'github', state: link.state, who: 'them' } : { column: 'github', state: 'done', who: 'them', note: 'not-linked' };
  const cell = (column: ColumnId, id: StepId): ProgressCell => ({ column, state: of(id)?.state ?? 'blocked', who: of(id)?.who ?? 'them' });
  return [account, github, cell('invite', 'invite'), cell('accept', 'accept'), cell('join', 'join')];
}

/** Who does a step, as the page names them: "Srilekha", "You", "An admin". */
export function whoLabel(who: StepWho, { name, you = false, ownerName, ownerIsMe = false }: { name: string; you?: boolean; ownerName?: string; ownerIsMe?: boolean }): string {
  if (who === 'admin') return 'An admin';
  if (who === 'owner') return ownerIsMe ? 'You' : (ownerName ?? 'The owner');
  return you ? 'You' : name;
}

/** whoLabel's words inside a sentence: "you", "an admin", a name as it is. */
export const inSentence = (who: string) => (who === 'You' || who === 'An admin' ? who.charAt(0).toLowerCase() + who.slice(1) : who);

/** "All set", "Waiting on Srilekha: link a GitHub account", "Waiting on you: invite them on GitHub". */
export function standing(
  steps: PersonStep[],
  names: {
    name: string;
    you?: boolean;
    ownerName?: string;
    ownerIsMe?: boolean;
  },
): { done: boolean; text: string; on?: StepWho } {
  const next = nextStep(steps);
  if (!next) return { done: true, text: 'All set' };
  const left = stepsLeft(steps).length;
  const what: Record<StepId, string> = {
    'sign-up': 'sign up',
    membership: 'a Plus membership',
    'link-github': 'link GitHub',
    invite: 'invite on GitHub',
    accept: 'accept the invitation',
    join: 'set it up',
  };
  if (next.state === 'unknown')
    return {
      done: false,
      text: `${left} step${left === 1 ? '' : 's'} left · GitHub not connected`,
      on: 'owner',
    };
  return {
    done: false,
    text: `Waiting on ${inSentence(whoLabel(next.who, names))}: ${what[next.id]}`,
    on: next.who,
  };
}

/* ---------- across the owner's projects ---------- */

/** One of the owner's projects, as the People view lists it. */
export interface PeopleProject {
  id: string;
  name: string;
  logo?: string;
  /** The project's space repo on GitHub, when it has one. */
  repo?: string;
}

/** One person's place on one project. */
export interface PersonAccess {
  projectId: string;
  role: MemberRole;
  addedAt?: string;
  steps: PersonStep[];
}

/** One row of the People view: an account, or an email invited with no account yet. */
export interface PersonRow {
  /** The account's id, or `email:<address>` for an invite. */
  key: string;
  person: Person;
  /** No account yet: invited by this email. */
  pendingSignUp?: boolean;
  /** A GitHub account is linked: shown as a fact, never the login of someone else's account to a non-owner. */
  github?: boolean;
  access: PersonAccess[];
}

/** What GET /api/project/people/access answers. */
export interface PeopleView {
  /** Who asks. */
  me: string;
  /** Whether it is the owner's view (everyone on their projects), or a member's own steps. */
  owner: boolean;
  ownerName?: string;
  /** The owner's projects (a member's: the one asked about), by name. */
  projects: PeopleProject[];
  /** Everyone on them but the owner, by name. */
  people: PersonRow[];
  /** MediaMake's GitHub App: whether this site has it, and whether the owner connected it, as whom. */
  github: { available: boolean; connected: boolean; login?: string };
}

/** Folds each project's people into one row a person, by name, invites last. */
export function peopleAcross(
  entries: {
    project: PeopleProject;
    person: Person;
    pendingSignUp?: boolean;
    github?: boolean;
    access: Omit<PersonAccess, 'projectId'>;
  }[],
): PersonRow[] {
  const rows = new Map<string, PersonRow>();
  for (const entry of entries) {
    const key = entry.pendingSignUp ? `email:${(entry.person.email ?? entry.person.clientId).toLowerCase()}` : entry.person.clientId;
    const row = rows.get(key) ?? {
      key,
      person: entry.person,
      ...(entry.pendingSignUp && { pendingSignUp: true }),
      ...(entry.github !== undefined && { github: entry.github }),
      access: [],
    };
    if (!row.access.some(access => access.projectId === entry.project.id)) row.access.push({ projectId: entry.project.id, ...entry.access });
    rows.set(key, row);
  }
  const order = (row: PersonRow) => (row.pendingSignUp ? 1 : 0);
  return [...rows.values()].sort((a, b) => order(a) - order(b) || a.person.name.localeCompare(b.person.name));
}

/** "A and B", "A, B and C", "A, B, C and 2 more". */
export function listed(names: string[], most = 3): string {
  if (names.length <= 1) return names.join('');
  if (names.length <= most) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, most).join(', ')} and ${names.length - most} more`;
}

/** "Editor on AnimeZone and subhodayam, not on Doomcat": a person's place across the owner's projects, in one line. */
export function accessLine(row: Pick<PersonRow, 'access'>, projects: PeopleProject[]): string {
  const name = new Map(projects.map(project => [project.id, project.name]));
  const byRole = new Map<MemberRole, string[]>();
  for (const access of row.access) {
    const list = byRole.get(access.role) ?? [];
    list.push(name.get(access.projectId) ?? 'a project');
    byRole.set(access.role, list);
  }
  const on = (['admin', 'editor', 'viewer'] as MemberRole[]).filter(role => byRole.has(role)).map(role => `${ROLE_INFO[role].label} on ${listed(byRole.get(role)!)}`);
  const sentence = on.map((part, index) => (index === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1))).join('; ');
  const off = projects.filter(project => !row.access.some(access => access.projectId === project.id)).map(project => project.name);
  return off.length ? `${sentence}, not on ${listed(off)}` : sentence;
}

/** The colour a person's place on one project shows: set up, waiting on them, waiting on the owner, or not known. */
export function accessTone(steps: PersonStep[]): 'done' | 'them' | 'owner' | 'unknown' {
  const next = nextStep(steps);
  if (!next) return 'done';
  if (next.state === 'unknown') return 'unknown';
  return next.who === 'owner' ? 'owner' : next.who === 'admin' ? 'unknown' : 'them';
}

/** Who a person's GitHub logins on a repo make them: on it, invited, or neither. */
export function repoStanding(login: string | undefined, repo: { on: string[]; invited: string[] } | 'no-repo' | null): RepoStanding {
  if (repo === 'no-repo') return 'no-repo';
  if (!repo) return 'unknown';
  if (!login) return 'not-invited';
  const lower = login.toLowerCase();
  if (repo.on.some(each => each.toLowerCase() === lower)) return 'on';
  if (repo.invited.some(each => each.toLowerCase() === lower)) return 'invited';
  return 'not-invited';
}
