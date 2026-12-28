'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, CircleCheckIcon, CircleDotIcon, MessageSquareIcon, PlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { NoteView } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { Empty, Loading, Problem, Reply, Said, StateBadge, StatePicker, Talk, useLoad, When } from './parts';
import { canWriteIn, type TabProps } from './project-page';

/** Notes (GitHub's issues): questions, ideas and problems to sort out together. */
export function NotesTab(props: TabProps) {
  const { place } = props;
  if (place.n === 'new') return <NewNote {...props} />;
  if (place.n) return <Note {...props} number={Number(place.n)} />;
  return <NoteList {...props} />;
}

function NoteList({ project, href }: TabProps) {
  const [state, setState] = React.useState<'open' | 'closed'>('open');
  const { data, error, reload } = useLoad(() => writepadApi.notes(project.id, state), [project.id, state]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatePicker value={state} options={[['open', 'Open'], ['closed', 'Closed']]} onPick={setState} />
        <Button size="sm" asChild>
          <Link href={href({ tab: 'notes', n: 'new' })}>
            <PlusIcon />
            New note
          </Link>
        </Button>
      </div>
      {error && <Problem onRetry={reload}>{error}</Problem>}
      {!data && !error && <Loading />}
      {data?.length === 0 &&
        (state === 'open' ? (
          <Empty title="No open notes">Write one for anything to sort out together: a question about a character, a chapter that drags, an idea for the ending.</Empty>
        ) : (
          <Empty title="No closed notes" />
        ))}
      {!!data?.length && (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map(note => (
            <li key={note.number}>
              <Link href={href({ tab: 'notes', n: String(note.number) })} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/50">
                {note.state === 'open' ? <CircleDotIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{note.title}</span>
                  <span className="text-xs text-muted-foreground">
                    #{note.number} · {note.author.name}, <When at={note.createdAt} />
                  </span>
                </span>
                {note.comments.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={`${note.comments.length} comments`}>
                    <MessageSquareIcon className="size-3.5" />
                    {note.comments.length}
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

function Back({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon className="size-4" />
      {children}
    </Link>
  );
}

function NewNote({ project, href, go, changed }: TabProps) {
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const note = await writepadApi.addNote(project.id, title.trim(), body.trim());
      changed();
      go({ tab: 'notes', n: String(note.number) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It was not saved. Try again.');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={add} className="flex max-w-3xl flex-col gap-3">
      <Back href={href({ tab: 'notes' })}>All notes</Back>
      <h3 className="text-lg font-semibold">New note</h3>
      <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="What is it about?" aria-label="Title" autoFocus />
      <Textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Say more (optional)" aria-label="Note" rows={8} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !title.trim()}>
          Add note
        </Button>
      </div>
    </form>
  );
}

function Note({ project, href, changed, number }: TabProps & { number: number }) {
  const { data: note, error, reload, set } = useLoad(() => writepadApi.note(project.id, number), [project.id, number]);
  if (error)
    return (
      <div className="flex flex-col gap-4">
        <Back href={href({ tab: 'notes' })}>All notes</Back>
        <Problem onRetry={reload}>{error}</Problem>
      </div>
    );
  if (!note) return <Loading />;
  const act = async (action: string, body?: string) => {
    set((await writepadApi.onNote(project.id, number, action, body)) as NoteView);
    changed();
  };
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Back href={href({ tab: 'notes' })}>All notes</Back>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words text-lg font-semibold">
          {note.title} <span className="font-normal text-muted-foreground">#{note.number}</span>
        </h3>
        <StateBadge state={note.state} />
      </div>
      <Said name={note.author.name} at={note.createdAt} body={note.body} />
      <Talk comments={note.comments} />
      <Reply
        actions={[
          ...(note.state === 'open'
            ? [
                {
                  label: 'Close note',
                  // what is typed is said first, then the note closes
                  run: async (text: string) => {
                    if (text) await act('comment', text);
                    await act('close');
                  },
                },
              ]
            : [{ label: 'Open it again', run: () => act('reopen') }]
          ).filter(() => canWriteIn(project) || note.mine),
          { label: 'Comment', run: (text: string) => act('comment', text), needsText: true, look: 'default' as const },
        ]}
      />
    </div>
  );
}
