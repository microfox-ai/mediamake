'use client';

import * as React from 'react';
import { PenLineIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ago } from '@/lib/projects/access';
import { cn } from '@/lib/utils';
import { editLink, type CommentView } from '@/lib/writepad/view';

/** Where Writepad is, for someone who doesn't have it yet. */
const GET_WRITEPAD = 'https://github.com/microfox-ai/rust-apps/tree/main/apps/writepad';

/** A time as the pages say it, the exact one on hover. */
export function When({ at }: { at: string | number }) {
  const date = new Date(at);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString()} className="whitespace-nowrap">
      {ago(date.toISOString())}
    </time>
  );
}

/** Loads something for a page and says what went wrong. `reload` asks again, keeping what is on screen meanwhile. */
export function useLoad<T>(load: () => Promise<T>, deps: React.DependencyList) {
  const [state, setState] = React.useState<{ data?: T; error?: string }>({});
  const latest = React.useRef(0);
  const run = React.useCallback(async () => {
    const turn = ++latest.current;
    try {
      const data = await load();
      if (turn === latest.current) setState({ data });
    } catch (e) {
      if (turn === latest.current) setState({ error: e instanceof Error ? e.message : 'Something went wrong. Try again.' });
    }
    // the caller names what the load depends on
  }, deps);
  React.useEffect(() => {
    setState({});
    void run();
  }, [run]);
  return { ...state, reload: run, set: (data: T) => setState({ data }) };
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function Problem({ children, onRetry }: { children: React.ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
      <span className="min-w-0 flex-1">{children}</span>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

const TONES = {
  open: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  merged: 'border-violet-600/30 bg-violet-600/10 text-violet-700 dark:text-violet-400',
  closed: 'text-muted-foreground',
} as const;

/** Open, Accepted or Closed. */
export function StateBadge({ state }: { state: keyof typeof TONES }) {
  const label = { open: 'Open', merged: 'Accepted', closed: 'Closed' }[state];
  return <span className={cn('inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium', TONES[state])}>{label}</span>;
}

/** Tabs that pick a state: Open, Accepted, Closed. */
export function StatePicker<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (value: T) => void }) {
  return (
    <div role="group" aria-label="Show" className="inline-flex items-center gap-1 rounded-lg bg-muted p-1">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onPick(key)}
          className={cn('rounded-md px-3 py-1 text-sm font-medium', value === key ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * "Edit in Writepad": files are read here and written in the app, so this opens the same document of the same draft
 * on this computer. A browser can't say whether an app took a link, so the way out is shown at once.
 */
export function EditInWritepad({ project, draft, path, label }: { project: string; draft?: string; path?: string; /** Set where it is one button among others, not the page's own. */ label?: string }) {
  const open = () => {
    window.location.assign(editLink(project, draft, path));
    toast('Opening Writepad on this computer', {
      id: 'open-writepad',
      duration: 10_000,
      description: 'Nothing happened? Open the Writepad app once, then click again.',
      action: { label: 'Get Writepad', onClick: () => window.open(GET_WRITEPAD, '_blank', 'noopener') },
    });
  };
  return (
    <Button size="sm" variant={label ? 'outline' : 'default'} onClick={open}>
      <PenLineIcon />
      {label ?? 'Edit in Writepad'}
    </Button>
  );
}

/** What people wrote, first words first; line breaks kept. */
export function Talk({ comments }: { comments: CommentView[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {comments.map(c => (
        <li key={c.id}>
          <Said name={c.author.name} at={c.createdAt} body={c.body} />
        </li>
      ))}
    </ul>
  );
}

export function Said({ name, at, body, what = 'wrote' }: { name: string; at: string; body: string; what?: string }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <p className="border-b bg-muted/50 px-4 py-2 text-sm">
        <span className="font-medium">{name}</span>{' '}
        <span className="text-muted-foreground">
          {what} <When at={at} />
        </span>
      </p>
      {body && <p className="whitespace-pre-wrap break-words px-4 py-3 text-sm">{body}</p>}
    </div>
  );
}

/** A box to answer in, with the buttons a page gives it. `send` runs one of them; the box empties when it worked. */
export function Reply({ actions }: { actions: { label: string; run: (text: string) => Promise<unknown>; needsText?: boolean; look?: 'default' | 'outline' }[] }) {
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const send = async (run: (text: string) => Promise<unknown>) => {
    setBusy(true);
    try {
      await run(text.trim());
      setText('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'It was not sent. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <Textarea value={text} onChange={e => setText(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" rows={3} />
      <div className="flex flex-wrap justify-end gap-2">
        {actions.map(a => (
          <Button key={a.label} size="sm" variant={a.look ?? 'outline'} disabled={busy || (a.needsText && !text.trim())} onClick={() => send(a.run)}>
            {a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
