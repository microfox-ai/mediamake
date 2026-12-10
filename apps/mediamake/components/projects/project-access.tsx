'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { GithubIcon, Loader2Icon, LogOutIcon, MailIcon, SearchIcon, UserPlusIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { MEMBER_ROLES, ROLE_INFO, initials, isEmail, type MemberPerson, type MemberRole, type Person, type ProjectInvite } from '@/lib/projects/access';
import type { PeopleView, PersonRow } from '@/lib/projects/people';
import type { ProjectRole } from '@/lib/editor/project-access';
import { cn } from '@/lib/utils';
import { CopyLine } from './copy-line';
import { ColumnsKey, NoProgress, ProgressCells, ProgressDots, ProgressHeads, TH, type CellContext } from './person-steps';

/** What GET /api/project/share answers (lib/projects/access-store's ProjectAccessView). */
interface AccessView {
  projectId: string;
  displayName: string;
  myRole: ProjectRole;
  isOwner: boolean;
  owner: Person;
  members: MemberPerson[];
  invites: ProjectInvite[];
}

interface Lookup {
  people: Person[];
  /** The account a typed email belongs to. */
  match?: Person;
  /** A typed email with no account yet: it would be invited. */
  invite?: string;
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `It failed (${res.status})`);
  return json as T;
}

// One quiet tint per person, so a row of avatars reads as different people.
const TINTS = [
  'bg-amber-500/15 text-amber-800 dark:text-amber-200',
  'bg-sky-500/15 text-sky-800 dark:text-sky-200',
  'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
  'bg-rose-500/15 text-rose-800 dark:text-rose-200',
  'bg-violet-500/15 text-violet-800 dark:text-violet-200',
];
const tintOf = (id: string) => TINTS[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TINTS.length];

export function PersonAvatar({ person, className }: { person: Pick<Person, 'clientId' | 'name' | 'avatarUrl'>; className?: string }) {
  return (
    <span className={cn('flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-semibold', tintOf(person.clientId), className)} title={person.name}>
      {person.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.avatarUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        initials(person.name)
      )}
    </span>
  );
}

/** The first few faces on a project, then "+3". */
export function AvatarStack({ people, max = 4, className }: { people: Pick<Person, 'clientId' | 'name' | 'avatarUrl'>[]; max?: number; className?: string }) {
  const shown = people.slice(0, people.length > max ? max - 1 : max);
  const more = people.length - shown.length;
  return (
    <span className={cn('flex items-center', className)}>
      {shown.map(person => (
        <PersonAvatar key={person.clientId} person={person} className="-ml-1 size-6 text-[9px] ring-2 ring-card first:ml-0" />
      ))}
      {more > 0 && <span className="-ml-1.5 flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium ring-2 ring-card">+{more}</span>}
    </span>
  );
}

const ROLE_TONE: Record<ProjectRole, string> = {
  owner: 'border-foreground/20 bg-foreground text-background',
  admin: 'border-sky-600/30 bg-sky-500/10 text-sky-800 dark:text-sky-200',
  editor: 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200',
  viewer: 'border-border bg-muted text-muted-foreground',
};

export function RoleBadge({ role, className }: { role: ProjectRole; className?: string }) {
  return <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none', ROLE_TONE[role], className)}>{ROLE_INFO[role].label}</span>;
}

function RoleSelect({ value, onChange, disabled, label }: { value: MemberRole; onChange: (role: MemberRole) => void; disabled?: boolean; label: string }) {
  return (
    <Select value={value} onValueChange={next => onChange(next as MemberRole)} disabled={disabled}>
      <SelectTrigger size="sm" className="h-8 w-[92px] px-2.5 text-xs" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {MEMBER_ROLES.map(role => (
          <SelectItem key={role} value={role} className="text-xs">
            {ROLE_INFO[role].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** "an editor", "a viewer". */
const aRole = (role: MemberRole) => (role === 'admin' ? 'an admin' : role === 'editor' ? 'an editor' : 'a viewer');
/** What a role may do on the project's repo. */
const onGithub = (role: MemberRole) => (role === 'viewer' ? 'pull from' : 'push to');

/** What adding someone did on GitHub (lib/space/github's GithubShare). */
type GithubShare =
  | {
      state: 'invited' | 'already';
      repo: string;
      login: string;
      madeRepo?: boolean;
    }
  | { state: 'not-connected' }
  | { state: 'no-github'; repo?: string }
  | { state: 'other-owner'; repo: string; owner: string }
  | { state: 'failed'; repo?: string; reason: string };

/** After an add: whether they were invited on GitHub, what is left, and the line to send them. */
function AfterAdd({
  projectId,
  name,
  github,
  connect,
  onHide,
}: {
  projectId: string;
  name: string;
  github?: GithubShare;
  /** Where Connect GitHub starts, when this site has its GitHub App. */ connect?: string;
  onHide: () => void;
}) {
  const done = github?.state === 'invited' || github?.state === 'already';
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground" role="status">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm font-medium text-foreground">{done ? `${name} is invited to the project's repo on GitHub` : `${name} is added. One more step gives them the project's skills`}</p>
        <button type="button" onClick={onHide} className="cursor-pointer underline underline-offset-2">
          Hide
        </button>
      </div>
      {done && (
        <p className="mt-1">
          {github.madeRepo ? `Made the private repo ${github.repo} and invited` : `Invited`} {github.login} ({github.repo}).
        </p>
      )}
      {github?.state === 'no-github' && (
        <p className="mt-1">{name} has no GitHub account linked to MediaMake yet, so there is nobody to invite. Their row in the table shows what is left: once they link it under Account, invite them from there.</p>
      )}
      {github?.state === 'other-owner' && (
        <p className="mt-1">
          The project&apos;s repo is {github.repo}, under {github.owner}&apos;s GitHub account, so only {github.owner} can invite: they run the line below on their computer.
        </p>
      )}
      {github?.state === 'failed' && <p className="mt-1">{github.reason} The line below does it from your computer.</p>}
      {!github && <p className="mt-1">{name} has no MediaMake account yet: we mailed them the link to sign up. Their membership starts the first time they sign in with that address.</p>}
      {github?.state === 'not-connected' &&
        (connect ? (
          <p className="mt-1">
            <a href={connect} className="font-medium text-foreground underline underline-offset-2">
              Connect GitHub
            </a>{' '}
            once and MediaMake sends this invitation by itself from now on. Or run the line below on your computer.
          </p>
        ) : (
          <p className="mt-1">Run the line below on your computer to invite them to the project&apos;s private repo on GitHub.</p>
        ))}
      {github && !done && github.state !== 'no-github' && (
        <div className="mt-2">
          <CopyLine line={`mm space invite ${projectId}`} label="the invite line" />
        </div>
      )}
      {github && (
        <>
          <p className="mt-3">Send {name} this line, to set the project up on their computer:</p>
          <div className="mt-1">
            <CopyLine line={`mm space join ${projectId}`} label="their setup line" />
          </div>
        </>
      )}
    </div>
  );
}

/** A change waiting for the owner's yes. */
interface Asking {
  title: string;
  body: React.ReactNode;
  action: string;
  destructive?: boolean;
  run: () => void;
}

/** "Also on AnimeZone, subhodayam · not on 21 more": a person's place on the owner's other spaces, under their name. */
function Elsewhere({ row, view, projectId }: { row: PersonRow; view: PeopleView; projectId: string }) {
  const name = new Map(view.projects.map(project => [project.id, project.name]));
  const others = row.access.filter(access => access.projectId !== projectId);
  const off = view.projects.filter(project => project.id !== projectId && !row.access.some(access => access.projectId === project.id));
  if (!others.length && !off.length) return null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {others.length ? (
        <>
          Also on{' '}
          {others.map((access, index) => (
            <React.Fragment key={access.projectId}>
              {index > 0 && ', '}
              <Link href={`/app/spaces/${access.projectId}?tab=people`} className="text-foreground underline-offset-2 hover:underline">
                {name.get(access.projectId)}
              </Link>
            </React.Fragment>
          ))}
          {off.length > 0 && ` · not on ${off.length === 1 ? off[0].name : `${off.length} more`}`}
        </>
      ) : (
        `Not on your other spaces`
      )}
    </p>
  );
}

/**
 * Who can open a project, what each person still has to do, and for its
 * owner the one place that changes it: add someone by name or email, change a
 * role, remove, cancel an invite, each with a yes first. Members see the same
 * list without the controls, their own steps, and can leave. On the project's
 * page (`layout="page"`, the People tab: the list beside the add and GitHub
 * cards) and in the sheet a project card opens (`layout="sheet"`, stacked).
 */
export function ProjectAccessPanel({
  projectId,
  me,
  onChanged,
  onLeft,
  layout = 'sheet',
  className,
}: {
  projectId: string;
  me?: string;
  /** After any change, so a list behind can refresh. */ onChanged?: () => void;
  onLeft?: () => void;
  layout?: 'page' | 'sheet';
  className?: string;
}) {
  const [view, setView] = React.useState<AccessView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  /** Each person's steps and their other projects (lib/projects/people). Loads after the list: GitHub is asked. */
  const [people, setPeople] = React.useState<PeopleView | null | undefined>(undefined);

  const [text, setText] = React.useState('');
  const [role, setRole] = React.useState<MemberRole>('editor');
  const [lookup, setLookup] = React.useState<Lookup | null>(null);
  const [open, setOpen] = React.useState(false);
  /** Who was just added, so the owner gets the lines that finish the job. */
  const [added, setAdded] = React.useState<{
    name: string;
    github?: GithubShare;
  } | null>(null);
  /** Whether the owner let MediaMake invite on GitHub, and as whom. */
  const [github, setGithub] = React.useState<{
    available: boolean;
    connected: boolean;
    login?: string;
  } | null>(null);
  const [asking, setAsking] = React.useState<Asking | null>(null);

  const loadPeople = React.useCallback(
    () =>
      call<PeopleView>('GET', `/api/project/people/access?projectId=${encodeURIComponent(projectId)}`)
        .then(setPeople)
        .catch(() => setPeople(null)),
    [projectId],
  );

  React.useEffect(() => {
    setView(null);
    setError(null);
    setPeople(undefined);
    call<AccessView>('GET', `/api/project/share?projectId=${encodeURIComponent(projectId)}`)
      .then(setView)
      .catch(e => setError(e.message));
    void loadPeople();
  }, [projectId, loadPeople]);

  React.useEffect(() => {
    if (!view?.isOwner) return;
    call<{ available: boolean; connected: boolean; login?: string }>('GET', '/api/space/github')
      .then(setGithub)
      .catch(() => setGithub(null));
    const said = new URLSearchParams(window.location.search).get('github');
    if (said) {
      if (said === 'connected') toast.success("GitHub is connected. Adding someone now also invites them to the project's repo.");
      else toast.error(said);
      const url = new URL(window.location.href);
      url.searchParams.delete('github');
      window.history.replaceState(null, '', url);
    }
  }, [view?.isOwner]);

  // Suggestions while typing: people you already work with, or the account behind a full email.
  React.useEffect(() => {
    if (!view?.isOwner || !open) return;
    let stale = false;
    const timer = setTimeout(() => {
      call<Lookup>('GET', `/api/project/people?projectId=${encodeURIComponent(projectId)}&q=${encodeURIComponent(text.trim())}`)
        .then(found => !stale && setLookup(found))
        .catch(() => !stale && setLookup({ people: [] }));
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, open, projectId, view?.isOwner, view?.members.length]);

  const change = async (
    key: string,
    done: string,
    request: () => Promise<
      Partial<AccessView> & {
        mailed?: boolean;
        invite?: ProjectInvite;
        left?: boolean;
        github?: GithubShare;
      }
    >,
  ) => {
    setBusy(key);
    try {
      const next = await request();
      if (next.left) {
        toast.success(done);
        onLeft?.();
        return true;
      }
      if (next.members) setView(next as AccessView);
      toast.success(next.invite ? `${done}${next.mailed ? ' We mailed them the link.' : ' Send them the link to sign up: no mail went out.'}` : done);
      onChanged?.();
      void loadPeople();
      return next.github ?? true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = (who: { email: string } | { clientId: string }, name: string) => {
    setOpen(false);
    setText('');
    setLookup(null);
    return change('add', 'email' in who && !lookup?.match ? `Invited ${name} as ${role === 'admin' ? 'an admin' : role}.` : `Added ${name} as ${role === 'admin' ? 'an admin' : role}.`, () =>
      call('POST', '/api/project/share', { projectId, role, ...who }),
    ).then(ok => {
      if (ok) setAdded({ name, ...(typeof ok === 'object' && { github: ok }) });
    });
  };

  /** Asks before an add: who, as what, and what goes out (a mail, a GitHub invitation). */
  const askAdd = (who: { email: string } | { clientId: string }, name: string, hasAccount: boolean) => {
    setOpen(false);
    setAsking({
      title: `Add ${name} to ${view?.displayName ?? 'this project'}?`,
      body: (
        <>
          They join as {aRole(role)}: {ROLE_INFO[role].can.charAt(0).toLowerCase() + ROLE_INFO[role].can.slice(1)}.{' '}
          {hasAccount
            ? github?.connected
              ? `We mail them, and invite them to the project's repo on GitHub, where they can ${onGithub(role)} it.`
              : "We mail them. Their invitation to the project's repo on GitHub is the next step: their row shows it."
            : 'They have no MediaMake account yet: we mail them the link to sign up, and they join the first time they sign in with that address.'}
        </>
      ),
      action: hasAccount ? 'Add' : 'Invite',
      run: () => void add(who, name),
    });
  };

  const inviteOnGithub = (member: MemberPerson) =>
    void change(`gh:${member.clientId}`, `Invited ${member.name} on GitHub.`, async () => {
      const result = await call<{ github: GithubShare }>('POST', '/api/project/people/access', { projectId, clientId: member.clientId });
      if (result.github.state !== 'invited' && result.github.state !== 'already')
        throw new Error(
          result.github.state === 'failed'
            ? result.github.reason
            : result.github.state === 'no-github'
              ? `${member.name} has no GitHub account linked yet.`
              : result.github.state === 'other-owner'
                ? `The repo is under ${result.github.owner}'s GitHub account: they invite.`
                : 'Connect GitHub first.',
        );
      return { github: result.github };
    });

  if (error) return <p className={cn('rounded-lg border border-dashed p-4 text-sm text-muted-foreground', className)}>{error}</p>;
  if (!view) {
    return (
      <div className={cn('space-y-3', className)}>
        <Skeleton className="h-9 w-full" />
        {[0, 1, 2].map(i => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
    );
  }

  const typed = text.trim();
  const options: { key: string; person?: Person; invite?: string }[] = [
    ...(lookup?.match ? [{ key: lookup.match.clientId, person: lookup.match }] : []),
    ...(lookup?.people ?? []).map(person => ({ key: person.clientId, person })),
    ...(lookup?.invite ? [{ key: lookup.invite, invite: lookup.invite }] : []),
  ];
  const count = 1 + view.members.length;
  const page = layout === 'page';
  const connectHref = `/api/space/github/start?redirectTo=${encodeURIComponent(`/app/spaces/${projectId}?tab=people`)}`;
  const rowOf = (key: string) => people?.people.find(row => row.key === key);
  const repo = people?.projects.find(project => project.id === projectId)?.repo;
  const cellCtx = (name: string, you: boolean): CellContext => ({
    name: name.split(' ')[0],
    you,
    ownerName: view.owner.name.split(' ')[0],
    ownerIsMe: view.isOwner,
    repo,
  });

  const addForm = view.isOwner && (
    <form
      className="relative flex flex-wrap items-start gap-2"
      onSubmit={e => {
        e.preventDefault();
        const first = options[0];
        if (first?.person) askAdd({ clientId: first.person.clientId }, first.person.name, true);
        else if (isEmail(typed)) askAdd({ email: typed }, typed, !!lookup?.match);
        else toast.error('Pick someone from the list, or type their full email address.');
      }}
    >
      <div className="relative min-w-0 flex-1 basis-52">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={text}
          onChange={e => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Name or email"
          aria-label="Add someone by name or email"
          autoComplete="off"
          className="h-8 pl-8 text-sm"
        />
        {open && (options.length > 0 || typed.length > 0) && (
          <ul className="absolute inset-x-0 top-9 z-20 max-h-64 overflow-auto rounded-lg border bg-popover p-1 shadow-md" role="listbox">
            {options.map(option =>
              option.person ? (
                <li key={option.key}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => askAdd({ clientId: option.person!.clientId }, option.person!.name, true)}
                  >
                    <PersonAvatar person={option.person} className="size-6 text-[10px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.person.name}</span>
                      {option.person.email && <span className="block truncate text-xs text-muted-foreground">{option.person.email}</span>}
                    </span>
                  </button>
                </li>
              ) : (
                <li key={option.key}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => askAdd({ email: option.invite! }, option.invite!, false)}
                  >
                    <span className="flex size-6 items-center justify-center rounded-full bg-muted">
                      <MailIcon className="size-3" />
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      Invite <span className="font-medium">{option.invite}</span>
                    </span>
                    <span className="hidden text-xs text-muted-foreground sm:block">No account yet</span>
                  </button>
                </li>
              ),
            )}
            {options.length === 0 && <li className="px-2 py-1.5 text-xs text-muted-foreground">{lookup ? 'Nobody you work with matches. Type their full email to add or invite them.' : 'Looking…'}</li>}
          </ul>
        )}
      </div>
      <RoleSelect value={role} onChange={setRole} label="Role for the person you add" />
      <Button type="submit" size="sm" className="h-8" disabled={busy === 'add' || !typed}>
        {busy === 'add' ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />} Add
      </Button>
    </form>
  );

  const githubCard = view.isOwner && github && (github.available || page) && (
    <div className={cn('text-xs text-muted-foreground', page && 'rounded-xl border bg-card p-4')}>
      {page && (
        <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <GithubIcon className="size-4" /> GitHub invitations
        </h3>
      )}
      {github.connected ? (
        <p>
          Connected as <span className="font-medium text-foreground">{github.login}</span>: adding someone also invites them to the project&apos;s private repo, and the table shows whether they accepted.{' '}
          <button
            type="button"
            className="cursor-pointer underline underline-offset-2"
            onClick={() =>
              setAsking({
                title: 'Disconnect GitHub?',
                body: "MediaMake stops inviting people to your projects' repos, and the table can't show who accepted. You invite with mm space invite from your computer instead. The repos and who is on them stay as they are.",
                action: 'Disconnect',
                destructive: true,
                run: () =>
                  call('DELETE', '/api/space/github')
                    .then(() => {
                      setGithub({
                        ...github,
                        connected: false,
                        login: undefined,
                      });
                      toast.success('GitHub is disconnected.');
                      void loadPeople();
                    })
                    .catch(e => toast.error((e as Error).message)),
              })
            }
          >
            Disconnect
          </button>
        </p>
      ) : page ? (
        <>
          {github.available ? (
            <>
              <p>
                Not connected. Connect it once and adding someone also invites them to the project&apos;s private repo, and the table shows whether they accepted. It installs the MediaMake app on your GitHub account,
                which can make repos and manage who is on them, and cannot read your files.
              </p>
              <Button asChild size="sm" className="mt-3">
                <a href={connectHref}>
                  <GithubIcon /> Connect GitHub
                </a>
              </Button>
            </>
          ) : (
            <p>You invite people to the project&apos;s private repo from your computer. Run it after adding someone, and again once they link their GitHub account.</p>
          )}
          <p className="mt-3">{github.available ? 'Without it, run this on your computer after adding someone:' : 'The line:'}</p>
          <div className="mt-1">
            <CopyLine line={`mm space invite ${projectId}`} label="the invite line" />
          </div>
        </>
      ) : (
        <p>
          <a href={connectHref} className="font-medium text-foreground underline underline-offset-2">
            Connect GitHub
          </a>{' '}
          so that adding someone also invites them to the project&apos;s private repo. It installs the MediaMake app on your GitHub account, which can make repos and manage who is on them, and cannot read your files.
        </p>
      )}
    </div>
  );

  const roles = (
    <dl className={cn('grid gap-1.5 text-xs text-muted-foreground', page && 'rounded-xl border bg-card p-4')}>
      {page && <p className="mb-1 text-sm font-semibold text-foreground">What each role can do</p>}
      {(['owner', 'admin', 'editor', 'viewer'] as ProjectRole[]).map(each => (
        <div key={each} className="flex gap-2">
          <dt className="w-12 shrink-0 font-medium text-foreground">{ROLE_INFO[each].label}</dt>
          <dd>{ROLE_INFO[each].can}</dd>
        </div>
      ))}
    </dl>
  );

  /** The progress cells of one row: its steps, a placeholder while they load, or why there are none. */
  const progress = (row: PersonRow | undefined, ctx: CellContext, shown: boolean, fallback?: React.ReactNode) => {
    const access = row?.access.find(each => each.projectId === projectId);
    if (page) {
      if (shown && access) return <ProgressCells steps={access.steps} ctx={ctx} />;
      if (shown && people === undefined)
        return (
          <NoProgress>
            <Skeleton className="h-4 w-full max-w-md" />
          </NoProgress>
        );
      return <NoProgress>{fallback}</NoProgress>;
    }
    return <td className="px-2 py-2.5 align-top">{shown && access ? <ProgressDots steps={access.steps} ctx={ctx} /> : shown && people === undefined ? <Skeleton className="h-3 w-20" /> : <span className="text-xs text-muted-foreground">{fallback}</span>}</td>;
  };

  const cell = page ? 'px-3 py-2.5 align-top' : 'px-2 py-2.5 align-top';
  // the sheet is narrow: the person's cell takes what is left and truncates
  const personCell = cn(cell, page ? 'bg-card md:sticky md:left-0 md:z-10' : 'w-full max-w-0');

  const list = (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className={cn('w-full border-collapse text-sm', page && 'min-w-[880px]')}>
        <thead className="border-b bg-muted/40">
          <tr>
            <th scope="col" className={cn(TH, page ? 'w-[260px] bg-muted/40 backdrop-blur md:sticky md:left-0 md:z-10' : 'px-2')}>
              Person
            </th>
            <th scope="col" className={cn(TH, !page && 'px-2')}>
              Role
            </th>
            {page ? (
              <ProgressHeads />
            ) : (
              <th scope="col" className={cn(TH, 'px-2')}>
                Progress
              </th>
            )}
            {view.isOwner && (
              <th scope="col" className={cn(TH, 'w-10', !page && 'px-1')}>
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          <tr>
            <td className={personCell}>
              <div className="flex items-center gap-2.5">
                <PersonAvatar person={view.owner} className="size-7 text-[10px]" />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {view.owner.name}
                    {view.owner.clientId === me && <span className="font-normal text-muted-foreground"> (you)</span>}
                  </p>
                  {view.owner.email && <p className="truncate text-xs text-muted-foreground">{view.owner.email}</p>}
                </div>
              </div>
            </td>
            <td className={cell}>
              <RoleBadge role="owner" />
            </td>
            {page ? <NoProgress>Owns the space: nothing to do.</NoProgress> : <td className={cn(cell, 'text-xs text-muted-foreground')}>Owner</td>}
            {view.isOwner && <td />}
          </tr>

          {view.members.map(member => {
            const you = member.clientId === me;
            const row = rowOf(member.clientId);
            const ctx: CellContext = {
              ...cellCtx(member.name, you),
              ...(github?.connected && { onInvite: () => inviteOnGithub(member), inviting: busy === `gh:${member.clientId}` }),
            };
            const shown = view.isOwner || you;
            return (
              <tr key={member.clientId}>
                <td className={personCell}>
                  <div className="flex items-start gap-2.5">
                    <PersonAvatar person={member} className="size-7 text-[10px]" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {member.name}
                        {you && <span className="font-normal text-muted-foreground"> (you)</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{member.email ?? (member.name === member.clientId ? '' : member.clientId)}</p>
                      {page && view.isOwner && row && people && <Elsewhere row={row} view={people} projectId={projectId} />}
                    </div>
                  </div>
                </td>
                <td className={cell}>
                  {view.isOwner ? (
                    <RoleSelect
                      value={member.role}
                      disabled={busy === member.clientId}
                      label={`Role of ${member.name}`}
                      onChange={next =>
                        next !== member.role &&
                        setAsking({
                          title: `Make ${member.name} ${aRole(next)}?`,
                          body: `${ROLE_INFO[next].label}s: ${ROLE_INFO[next].can.charAt(0).toLowerCase() + ROLE_INFO[next].can.slice(1)}. On the project's repo on GitHub they can ${onGithub(next)} it${github?.connected ? ', changed now' : ' once you next run mm space sync'}.`,
                          action: `Make ${ROLE_INFO[next].label.toLowerCase()}`,
                          run: () =>
                            void change(member.clientId, `${member.name} is now ${aRole(next)}.`, () =>
                              call('PATCH', '/api/project/share', {
                                projectId,
                                clientId: member.clientId,
                                role: next,
                              }),
                            ),
                        })
                      }
                    />
                  ) : (
                    <RoleBadge role={member.role} />
                  )}
                </td>
                {progress(row, ctx, shown, shown ? (member.canOpen === false ? 'Needs Plus to open it' : "Couldn't load their steps") : '')}
                {view.isOwner && (
                  <td className={cn(cell, 'px-1')}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      aria-label={`Remove ${member.name}`}
                      title="Remove"
                      disabled={busy === member.clientId}
                      onClick={() =>
                        setAsking({
                          title: `Remove ${member.name} from ${view.displayName}?`,
                          body: `They can no longer open its files, brand kit or runs${github?.connected ? ", and they are taken off the project's repo on GitHub" : ''}. What is already on their computer stays there. You can add them again.`,
                          action: 'Remove',
                          destructive: true,
                          run: () =>
                            void change(member.clientId, `Removed ${member.name}.`, () =>
                              call('DELETE', '/api/project/share', {
                                projectId,
                                clientId: member.clientId,
                              }),
                            ),
                        })
                      }
                    >
                      <XIcon />
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}

          {view.invites.map(invite => {
            const row = rowOf(`email:${invite.email}`);
            const ctx = cellCtx(invite.email, false);
            return (
              <tr key={invite.email} className="bg-muted/20">
                <td className={cn(personCell, page && 'bg-muted/20')}>
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed bg-card">
                      <MailIcon className="size-3 text-muted-foreground" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate">{invite.email}</p>
                      <p className="text-xs text-muted-foreground">Invited, no account yet</p>
                    </div>
                  </div>
                </td>
                <td className={cell}>
                  {view.isOwner ? (
                    <RoleSelect
                      value={invite.role}
                      disabled={busy === invite.email}
                      label={`Role of ${invite.email}`}
                      onChange={next =>
                        next !== invite.role &&
                        setAsking({
                          title: `Make ${invite.email} ${aRole(next)}?`,
                          body: `They join as ${aRole(next)} when they first sign in.`,
                          action: `Make ${ROLE_INFO[next].label.toLowerCase()}`,
                          run: () =>
                            void change(invite.email, `${invite.email} will join as ${aRole(next)}.`, () =>
                              call('PATCH', '/api/project/share', {
                                projectId,
                                email: invite.email,
                                role: next,
                              }),
                            ),
                        })
                      }
                    />
                  ) : (
                    <RoleBadge role={invite.role} />
                  )}
                </td>
                {progress(row, ctx, view.isOwner, view.isOwner ? 'Waiting for them to sign up' : '')}
                {view.isOwner && (
                  <td className={cn(cell, 'px-1')}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      aria-label={`Cancel the invite of ${invite.email}`}
                      title="Cancel invite"
                      disabled={busy === invite.email}
                      onClick={() =>
                        setAsking({
                          title: `Cancel the invite of ${invite.email}?`,
                          body: `Signing in with that address no longer adds them to ${view.displayName}. The mail they got stays in their inbox, and its link no longer opens the project.`,
                          action: 'Cancel invite',
                          destructive: true,
                          run: () =>
                            void change(invite.email, `Cancelled the invite of ${invite.email}.`, () =>
                              call('DELETE', '/api/project/share', {
                                projectId,
                                email: invite.email,
                              }),
                            ),
                        })
                      }
                    >
                      <XIcon />
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  /** Under the table: the line new people run, and for the owner without GitHub the line that invites them. */
  const lines = (view.isOwner || view.members.some(member => member.clientId === me)) && (
    <div className="flex flex-col gap-2 text-xs text-muted-foreground">
      <div className="flex flex-col gap-1">
        <p>{view.isOwner ? 'Send new people this line: it sets the space up on their computer (Set up), and accepts the GitHub invitation for them.' : 'Run this on your computer to set the space up:'}</p>
        <CopyLine line={`mm space join ${projectId}`} label={view.isOwner ? 'their setup line' : 'your setup line'} />
      </div>
      {page && (
        <details className="group">
          <summary className="w-fit cursor-pointer font-medium text-foreground select-none">What the columns mean</summary>
          <ColumnsKey className="mt-2" />
        </details>
      )}
    </div>
  );

  const summary = (
    <p className="text-sm text-muted-foreground">
      {count === 1 ? 'Only the owner can open this project.' : `${count} people can open ${view.displayName}.`}
      {view.invites.length > 0 && ` ${view.invites.length} invited, no account yet.`}
      {view.isOwner && people && count > 1 && (
        <>
          {' '}
          <Link href="/app/spaces?view=people" className="underline underline-offset-2 hover:text-foreground">
            Everyone on your spaces
          </Link>
        </>
      )}
    </p>
  );

  const leave = !view.isOwner && me && (
    <Button
      variant="outline"
      size="sm"
      className="w-fit"
      disabled={busy === 'leave'}
      onClick={() =>
        setAsking({
          title: `Leave ${view.displayName}?`,
          body: 'You can no longer open its files, brand kit or runs. Its owner can add you again.',
          action: 'Leave',
          destructive: true,
          run: () => void change('leave', `You left ${view.displayName}.`, () => call('DELETE', '/api/project/share', { projectId, clientId: me })),
        })
      }
    >
      <LogOutIcon /> Leave this project
    </Button>
  );

  const confirm = (
    <AlertDialog open={!!asking} onOpenChange={next => !next && setAsking(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{asking?.title}</AlertDialogTitle>
          <AlertDialogDescription>{asking?.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Back</AlertDialogCancel>
          <AlertDialogAction
            className={cn(asking?.destructive && 'bg-destructive text-white hover:bg-destructive/90')}
            onClick={() => {
              asking?.run();
              setAsking(null);
            }}
          >
            {asking?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const afterAdd = added && view.isOwner && <AfterAdd projectId={projectId} name={added.name} github={added.github} connect={github?.available ? connectHref : undefined} onHide={() => setAdded(null)} />;

  if (page) {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        {view.isOwner && (
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-start md:justify-between md:gap-6">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Add someone</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Someone you work with, or anyone by their email. You choose what they can do, and can change it any time.</p>
            </div>
            <div className="w-full md:max-w-lg">{addForm}</div>
          </section>
        )}
        {afterAdd}
        <div className="flex min-w-0 flex-col gap-3">
          {summary}
          {list}
          {lines}
          {leave}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {githubCard}
          {roles}
        </div>
        {confirm}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {summary}
      {addForm}
      {afterAdd}
      {!added && githubCard}
      {list}
      {lines}
      {roles}
      {leave}
      {confirm}
    </div>
  );
}

/** The access panel in a sheet, opened from a project's card. */
export function ProjectAccessSheet({ project, me, onClose, onChanged }: { project: { id: string; displayName: string; role: ProjectRole } | null; me?: string; onClose: () => void; onChanged?: () => void }) {
  return (
    <Sheet open={!!project} onOpenChange={open => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {project?.role === 'owner' ? 'Share' : 'Who has access to'} {project?.displayName}
          </SheetTitle>
          <SheetDescription>{project?.role === 'owner' ? 'Add people, choose what they can do, and take access back.' : 'Its owner decides who can open it.'}</SheetDescription>
        </SheetHeader>
        {project && (
          <ProjectAccessPanel
            projectId={project.id}
            me={me}
            onChanged={onChanged}
            onLeft={() => {
              onChanged?.();
              onClose();
            }}
            className="px-4 pb-6"
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
