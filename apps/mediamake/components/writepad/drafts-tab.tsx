'use client';

import * as React from 'react';
import Link from 'next/link';
import { GitBranchIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { draftName, MAIN, type DraftView } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { EditInWritepad, Empty, Loading, Problem, useLoad, When } from './parts';
import { canWriteIn, type TabProps } from './project-page';

const revisions = (n: number) => (n === 1 ? '1 revision' : `${n} revisions`);

/** How far a draft is from the main one, in words. */
export function distance({ ahead, behind }: Pick<DraftView, 'ahead' | 'behind'>): string {
  if (!ahead && !behind) return 'Same as the main draft';
  const parts = [];
  if (ahead) parts.push(`${revisions(ahead)} of its own`);
  if (behind) parts.push(`missing ${revisions(behind)} from the main draft`);
  return parts.join(', ');
}

/** Every draft (branch): read it, open it in the app, or suggest its changes for the main one. */
export function DraftsTab({ project, href, go, changed }: TabProps) {
  const { data, error, reload } = useLoad(() => writepadApi.drafts(project.id), [project.id]);
  const [suggesting, setSuggesting] = React.useState<DraftView | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">A draft is another version of the whole project, to try things in. Make one in the Writepad app; when it is ready, suggest its changes for the main draft.</p>
      {error && <Problem onRetry={reload}>{error}</Problem>}
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No drafts yet">Press Sync in the Writepad app to send the main draft.</Empty>}
      {!!data?.length && (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {data.map(d => {
            const main = d.name === MAIN;
            const files = href({ draft: main ? undefined : d.name });
            return (
              <li key={d.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 basis-60">
                  <Link href={files} className="break-words font-medium hover:underline">
                    {draftName(d.name)}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {!main && `${distance(d)} · `}
                    {d.head && (
                      <>
                        {d.head.author.name}, <When at={d.head.time} />
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!main && d.suggestion !== undefined && (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={href({ tab: 'suggestions', n: String(d.suggestion) })}>See its suggestion</Link>
                    </Button>
                  )}
                  {!main && d.suggestion === undefined && d.ahead > 0 && canWriteIn(project) && (
                    <Button variant="outline" size="sm" onClick={() => setSuggesting(d)}>
                      Suggest its changes
                    </Button>
                  )}
                  <EditInWritepad project={project.id} draft={d.name} label="Open in Writepad" />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Suggest
        draft={suggesting}
        onClose={() => setSuggesting(null)}
        onSend={async (title, body) => {
          const made = await writepadApi.suggest(project.id, suggesting?.name ?? '', title, body);
          changed();
          go({ tab: 'suggestions', n: String(made.number) });
        }}
      />
    </div>
  );
}

function Suggest({ draft, onClose, onSend }: { draft: DraftView | null; onClose: () => void; onSend: (title: string, body: string) => Promise<void> }) {
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setTitle('');
    setBody('');
  }, [draft]);
  const send = async () => {
    setBusy(true);
    try {
      await onSend(title.trim(), body.trim());
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It was not sent. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!draft} onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suggest the changes of “{draft && draftName(draft.name)}”</DialogTitle>
          <DialogDescription>Everyone on the project can read them and comment. An editor accepts them into the main draft.</DialogDescription>
        </DialogHeader>
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="What it changes" aria-label="What it changes" autoFocus />
        <Textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Why, and what to look at (optional)" aria-label="Why, and what to look at" rows={4} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !title.trim()} onClick={send}>
            Send suggestion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
