'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckIcon, ClockIcon, HelpCircleIcon, Loader2Icon, MinusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PROGRESS_COLUMNS, inSentence, progressCells, whoLabel, type PersonStep, type ProgressCell, type StepState } from '@/lib/projects/people';
import { cn } from '@/lib/utils';

/**
 * The progress columns of the People tables (lib/projects/people): one cell a
 * step, saying Done or who it waits on. A space's People tab and the People
 * view of /app/spaces both use them.
 */

/** The account page where a GitHub account is linked. */
export const ACCOUNT_HREF = '/app/api-keys';

export interface CellContext {
  /** The person's first name, as the owner sees it. */
  name: string;
  /** The person is the one looking. */
  you?: boolean;
  ownerName?: string;
  /** The owner is the one looking. */
  ownerIsMe?: boolean;
  /** The project's space repo, for the link to its invitation. */
  repo?: string;
  /** Sends the GitHub invitation now, with the owner's connection; offered only when it can. */
  onInvite?: () => void;
  inviting?: boolean;
}

const TONE: Record<StepState, string> = {
  done: 'text-emerald-700 dark:text-emerald-400',
  waiting: 'text-amber-700 dark:text-amber-300',
  blocked: 'text-muted-foreground/50',
  unknown: 'text-muted-foreground',
};

const ICON: Record<StepState, React.ComponentType<{ className?: string }>> = {
  done: CheckIcon,
  waiting: ClockIcon,
  blocked: MinusIcon,
  unknown: HelpCircleIcon,
};

/** What a cell says, and its longer explanation on hover. */
function cellText(cell: ProgressCell, ctx: CellContext): { text: string; title: string } {
  const column = PROGRESS_COLUMNS.find(each => each.id === cell.column)!;
  if (cell.note === 'not-linked') return { text: 'Not linked', title: 'No GitHub account is linked, and none is needed now: the space is already set up on their computer.' };
  if (cell.note === 'needs-plus') return { text: 'Needs Plus', title: 'Their membership does not open project spaces. An admin gives Plus, or they earn it by contributing an item.' };
  switch (cell.state) {
    case 'done':
      return { text: 'Done', title: `${column.label}: done.` };
    case 'waiting': {
      const who = whoLabel(cell.who, ctx);
      return { text: who, title: `${column.label}: waiting on ${inSentence(who)}. ${column.what}.` };
    }
    case 'blocked':
      return { text: '', title: `${column.label}: comes after the step before it.` };
    case 'unknown':
      return { text: 'Not known', title: 'GitHub is not connected, so this page cannot see the repo. Connect GitHub, or run mm space invite on your computer to be sure.' };
  }
}

/** One progress cell: an icon and a word, and the one thing to click when the step is the viewer's. */
export function ProgressCellView({ cell, ctx }: { cell: ProgressCell; ctx: CellContext }) {
  const Icon = ICON[cell.state];
  const { text, title } = cellText(cell, ctx);
  const mine = cell.state === 'waiting' && whoLabel(cell.who, ctx) === 'You';
  const invite = mine && cell.column === 'invite' && ctx.onInvite;
  const link = mine && cell.column === 'github' ? { href: ACCOUNT_HREF, label: 'Link it', external: false } : mine && cell.column === 'accept' && ctx.repo ? { href: `https://github.com/${ctx.repo}/invitations`, label: 'Open it', external: true } : null;
  return (
    <span className="flex flex-col items-start gap-1">
      <span className={cn('inline-flex items-center gap-1.5 text-xs whitespace-nowrap', cell.note === 'not-linked' ? 'text-muted-foreground' : TONE[cell.state], cell.state === 'waiting' && 'font-medium')} title={title}>
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {text}
        <span className="sr-only">{text ? '' : title}</span>
      </span>
      {invite && (
        <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={ctx.onInvite} disabled={ctx.inviting}>
          {ctx.inviting && <Loader2Icon className="animate-spin" />} Invite now
        </Button>
      )}
      {link &&
        (link.external ? (
          <a href={link.href} target="_blank" rel="noreferrer" className="text-[11px] font-medium underline underline-offset-2">
            {link.label}
          </a>
        ) : (
          <Link href={link.href} className="text-[11px] font-medium underline underline-offset-2">
            {link.label}
          </Link>
        ))}
    </span>
  );
}

const CELL = 'px-3 py-2.5 align-top';

/** A person's progress, as the table's cells. */
export function ProgressCells({ steps, ctx }: { steps: PersonStep[]; ctx: CellContext }) {
  return (
    <>
      {progressCells(steps).map(cell => (
        <td key={cell.column} className={CELL}>
          <ProgressCellView cell={cell} ctx={ctx} />
        </td>
      ))}
    </>
  );
}

/** One cell across the progress columns, for a row with no steps (the owner). */
export function NoProgress({ children }: { children?: React.ReactNode }) {
  return (
    <td colSpan={PROGRESS_COLUMNS.length} className={cn(CELL, 'text-xs text-muted-foreground')}>
      {children}
    </td>
  );
}

/** The progress columns' headers. */
export function ProgressHeads() {
  return (
    <>
      {PROGRESS_COLUMNS.map(column => (
        <th key={column.id} scope="col" className={TH} title={column.what}>
          {column.label}
        </th>
      ))}
    </>
  );
}

/** A header cell of the People tables. */
export const TH = 'px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground';

const DOT: Record<StepState, string> = {
  done: 'bg-emerald-500',
  waiting: 'bg-amber-500',
  blocked: 'bg-muted-foreground/25',
  unknown: 'bg-muted-foreground/50',
};

/** For a narrow place (the sheet): the five steps as bars, and who the next one waits on. */
export function ProgressDots({ steps, ctx }: { steps: PersonStep[]; ctx: CellContext }) {
  const cells = progressCells(steps);
  const waiting = cells.find(cell => cell.state === 'waiting');
  const unknown = cells.some(cell => cell.state === 'unknown');
  const said = cells.every(cell => cell.state === 'done') ? 'All set' : waiting ? `Waiting on ${inSentence(whoLabel(waiting.who, ctx))}` : unknown ? 'Not known' : '';
  return (
    <span className="inline-flex flex-col items-start gap-1" title={cells.map(cell => `${PROGRESS_COLUMNS.find(each => each.id === cell.column)!.label}: ${cellText(cell, ctx).text || 'later'}`).join('\n')}>
      <span className="flex gap-0.5" aria-hidden>
        {cells.map(cell => (
          <span key={cell.column} className={cn('h-1.5 w-2.5 rounded-full', DOT[cell.state])} />
        ))}
      </span>
      <span className="text-[11px] whitespace-nowrap text-muted-foreground">{said}</span>
    </span>
  );
}

/** What the columns and the marks mean, as a small labelled list under a table. */
export function ColumnsKey({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 text-xs text-muted-foreground', className)}>
      <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[auto_minmax(0,1fr)]">
        {PROGRESS_COLUMNS.map(column => (
          <React.Fragment key={column.id}>
            <dt className="font-medium text-foreground">{column.label}</dt>
            <dd className="mb-1 sm:mb-0">{column.what}.</dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className={cn('inline-flex items-center gap-1', TONE.done)}>
          <CheckIcon className="size-3.5" /> Done
        </span>
        <span className={cn('inline-flex items-center gap-1', TONE.waiting)}>
          <ClockIcon className="size-3.5" /> Waiting on the person named
        </span>
        <span className="inline-flex items-center gap-1">
          <MinusIcon className="size-3.5 opacity-50" /> After the step before it
        </span>
        <span className="inline-flex items-center gap-1">
          <HelpCircleIcon className="size-3.5" /> Not known: GitHub isn&apos;t connected
        </span>
      </p>
    </div>
  );
}
