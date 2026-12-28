'use client';

import * as React from 'react';
import Link from 'next/link';
import { diffLines, diffWordsWithSpace } from 'diff';
import { ArrowLeftIcon, GitMergeIcon, GitPullRequestIcon, MessageSquareIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { documentName, draftName, type ChangeView, type SuggestionView } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { EditInWritepad, Empty, Loading, Problem, Reply, Said, StateBadge, StatePicker, Talk, useLoad, When } from './parts';
import { canWriteIn, type TabProps } from './project-page';

type Show = 'open' | 'merged' | 'closed';

/** Suggestions (GitHub's pull requests): the changes of one draft, to read, talk about and accept into the main one. */
export function SuggestionsTab(props: TabProps) {
  if (props.place.n) return <Suggestion {...props} number={Number(props.place.n)} />;
  return <SuggestionList {...props} />;
}

function SuggestionList({ project, href }: TabProps) {
  const [state, setState] = React.useState<Show>('open');
  const { data, error, reload } = useLoad(() => writepadApi.suggestions(project.id, state), [project.id, state]);
  return (
    <div className="flex flex-col gap-4">
      <StatePicker value={state} options={[['open', 'Open'], ['merged', 'Accepted'], ['closed', 'Closed']]} onPick={setState} />
      {error && <Problem onRetry={reload}>{error}</Problem>}
      {!data && !error && <Loading />}
      {data?.length === 0 && (
        <Empty title={{ open: 'No open suggestions', merged: 'None accepted yet', closed: 'None closed' }[state]}>
          {state === 'open' && (
            <>
              Write in a draft, then suggest its changes from{' '}
              <Link href={href({ tab: 'drafts' })} className="underline underline-offset-2">
                Drafts
              </Link>{' '}
              or from the Writepad app.
            </>
          )}
        </Empty>
      )}
      {!!data?.length && (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map(s => (
            <li key={s.number}>
              <Link href={href({ tab: 'suggestions', n: String(s.number) })} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/50">
                <GitPullRequestIcon className={cn('mt-0.5 size-4 shrink-0', s.state === 'open' ? 'text-emerald-600' : s.state === 'merged' ? 'text-violet-600' : 'text-muted-foreground')} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{s.title}</span>
                  <span className="text-xs text-muted-foreground">
                    #{s.number} · {s.author.name}, <When at={s.createdAt} /> · from “{draftName(s.head)}”
                  </span>
                </span>
                {s.comments.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={`${s.comments.length} comments`}>
                    <MessageSquareIcon className="size-3.5" />
                    {s.comments.length}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Suggestion({ project, href, changed, number }: TabProps & { number: number }) {
  const { data: s, error, reload, set } = useLoad(() => writepadApi.suggestion(project.id, number), [project.id, number]);
  const changes = useLoad(() => writepadApi.changes(project.id, number), [project.id, number]);
  const [accepting, setAccepting] = React.useState(false);
  const back = (
    <Link href={href({ tab: 'suggestions' })} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon className="size-4" />
      All suggestions
    </Link>
  );
  if (error)
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Problem onRetry={reload}>{error}</Problem>
      </div>
    );
  if (!s) return <Loading />;
  const editor = canWriteIn(project);
  const act = async (action: string, body?: string) => {
    set((await writepadApi.onSuggestion(project.id, number, action, body)) as SuggestionView);
    changed();
  };
  const accept = async () => {
    setAccepting(true);
    try {
      await act('accept');
      toast.success('Accepted: its changes are in the main draft. Press Sync in Writepad to get them.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It was not accepted. Try again.', { duration: 10_000 });
    } finally {
      setAccepting(false);
    }
  };
  return (
    <div className="flex flex-col gap-5">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-lg font-semibold">
              {s.title} <span className="font-normal text-muted-foreground">#{s.number}</span>
            </h3>
            <StateBadge state={s.state} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {s.author.name} suggests adding the changes of “{draftName(s.head)}” to “{draftName(s.base)}”
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <EditInWritepad project={project.id} draft={s.head} label="Open draft in Writepad" />
          {s.state === 'open' && editor && (
            <Button size="sm" disabled={accepting} onClick={accept} className="bg-emerald-600 text-white hover:bg-emerald-600/90">
              <GitMergeIcon />
              Accept
            </Button>
          )}
        </div>
      </div>

      <section aria-label="What it changes" className="flex flex-col gap-3">
        <h4 className="text-sm font-medium">What it changes</h4>
        {changes.error && <Problem onRetry={changes.reload}>{changes.error}</Problem>}
        {!changes.data && !changes.error && <Loading rows={3} />}
        {changes.data?.changes.length === 0 && <Empty title="It changes nothing" />}
        {changes.data?.changes.map(c => (
          <Change key={c.path} change={c} />
        ))}
        {!!changes.data?.more && <p className="text-sm text-muted-foreground">And {changes.data.more} more documents: open the draft in Writepad to see them.</p>}
      </section>

      <section aria-label="Talk" className="flex max-w-3xl flex-col gap-3">
        <h4 className="text-sm font-medium">What people say</h4>
        {s.body && <Said name={s.author.name} at={s.createdAt} body={s.body} />}
        {s.reviews.map(r => (
          <Said key={r.author.id} name={r.author.name} at={r.createdAt} body={r.body} what={r.state === 'approved' ? 'approved it' : 'asked for changes'} />
        ))}
        <Talk comments={s.comments} />
        <Reply
          actions={[
            ...(s.state === 'open' && editor
              ? [
                  { label: 'Close it', run: () => act('close') },
                  { label: 'Ask for changes', run: (text: string) => act('request_changes', text), needsText: true },
                  { label: 'Approve', run: (text: string) => act('approve', text) },
                ]
              : []),
            ...(s.state === 'closed' && editor ? [{ label: 'Open it again', run: () => act('reopen') }] : []),
            { label: 'Comment', run: (text: string) => act('comment', text), needsText: true, look: 'default' as const },
          ]}
        />
      </section>
    </div>
  );
}

const WHAT = { added: 'New', modified: 'Changed', deleted: 'Deleted', renamed: 'Renamed' } as const;

/** One document of a suggestion: what went is struck through, what is new is marked, word by word. */
function Change({ change: c }: { change: ChangeView }) {
  return (
    <details open className="overflow-hidden rounded-xl border bg-card">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 bg-muted/50 px-4 py-2 text-sm">
        <span className="min-w-0 break-words font-medium">{documentName(c.path)}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={c.path}>
          {c.from ? `${c.from} → ${c.path}` : c.path}
        </span>
        <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{WHAT[c.change]}</span>
      </summary>
      {c.hidden ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Too long, or not a text: open the draft in Writepad to see it.</p>
      ) : c.before === c.after ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">Only its name or place changed.</p>
      ) : (
        <Words before={c.before ?? ''} after={c.after ?? ''} />
      )}
    </details>
  );
}

const Gone = ({ children }: { children: React.ReactNode }) => <del className="bg-red-500/15 text-red-700 decoration-red-500/60 dark:text-red-400">{children}</del>;
const New = ({ children }: { children: React.ReactNode }) => <ins className="bg-emerald-500/15 text-emerald-800 no-underline dark:text-emerald-300">{children}</ins>;

/** Lines around a change that stay in view. */
const AROUND = 2;

function Words({ before, after }: { before: string; after: string }) {
  const parts = React.useMemo(() => diffLines(before.replace(/\r\n/g, '\n'), after.replace(/\r\n/g, '\n')), [before, after]);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const next = parts[i + 1];
    if (part.removed && next?.added) {
      // the same passage written anew: word by word
      out.push(
        ...diffWordsWithSpace(part.value, next.value).map((w, j) =>
          w.removed ? <Gone key={`${i}-${j}`}>{w.value}</Gone> : w.added ? <New key={`${i}-${j}`}>{w.value}</New> : <React.Fragment key={`${i}-${j}`}>{w.value}</React.Fragment>,
        ),
      );
      i++;
    } else if (part.removed) out.push(<Gone key={i}>{part.value}</Gone>);
    else if (part.added) out.push(<New key={i}>{part.value}</New>);
    else out.push(<Same key={i} text={part.value} first={i === 0} last={i === parts.length - 1} />);
  }
  return <div className="whitespace-pre-wrap break-words px-5 py-4 text-sm leading-relaxed">{out}</div>;
}

/** Text that did not change: a long stretch is folded, a click opens it. */
function Same({ text, first, last }: { text: string; first: boolean; last: boolean }) {
  const [open, setOpen] = React.useState(false);
  const lines = text.split(/(?<=\n)/);
  const top = first ? 0 : AROUND;
  const bottom = last ? 0 : AROUND;
  const hidden = lines.length - top - bottom;
  if (open || hidden < 3) return <>{text}</>;
  return (
    <>
      {lines.slice(0, top).join('')}
      <button type="button" onClick={() => setOpen(true)} className="my-1 block w-full rounded-md bg-muted px-3 py-1 text-center text-xs text-muted-foreground hover:text-foreground">
        Show {hidden} lines that did not change
      </button>
      {lines.slice(lines.length - bottom).join('')}
    </>
  );
}
