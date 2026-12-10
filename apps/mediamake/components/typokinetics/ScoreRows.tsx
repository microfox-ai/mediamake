'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BookmarkPlusIcon, CheckIcon, ChevronsUpDownIcon, ClipboardCopyIcon, LinkIcon, Loader2Icon, SaveIcon } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { signedOutLinks } from '@/lib/app-shell/item-shell';
import { lookRef, scoreToParam, unsharableSection, unsharableSentence } from '@/lib/typokinetics/looks';
import { sectionRows, songLabels } from '@/lib/typokinetics/playhead';
import { styleOf, tidy } from '@/lib/typokinetics/score';
import { cardOf } from '@/lib/typokinetics/shelf';
import { covers, coveringFirst, scriptsOf, type Line } from '@/lib/typokinetics/transcript';
import { savedAgo } from '@/lib/typokinetics/type-file';
import { cn } from '@/lib/utils';
import { baseOf, useTypokinetics } from './store';
import { cards, scriptName } from './StylesPanel';
import { CopyByHand, useCopy } from './CopyByHand';
import { stillShows } from './looks-store';
import { SaveLookDialog } from './SaveLookDialog';
import { claudeText, saveToProject, type SaveQuestion } from './type-save';
import { retryLink, useLooks } from './use-looks';

/*
 * The score under the player: a row for the whole song (Default), then one for each part of the song
 * (its section labels, in song order). A row clicked is the one the style cards set; a section's row
 * plays that section, looped. Each row has a menu of every style. Under the rows, the ways out: copy
 * the score for Claude, save it into the picked project (video/type.json), save it as a look in the
 * Cloud Library (signed in, the Library open to the account), and copy a link to it (a share link, with
 * the score in it, works for everyone; a saved look's link for those who can open its space).
 */

/** The page's own address for a link: the dev server's on `next dev`, the site's on the site. */
const pageLink = (query: string) => `${window.location.origin}/typokinetics?${query}`;

/** A section's name as a row shows it. */
export const rowName = (section: string) => (section === 'default' ? 'Default' : section.charAt(0).toUpperCase() + section.slice(1));

const linesText = (n: number) => (n === 1 ? '1 line' : `${n} lines`);

/* ---------- A row's style menu ---------- */

function StyleMenu({ section, scripts }: { section: string; scripts: string[] }) {
  const own = useTypokinetics(s => styleOf(s.score[section])?.id ?? null);
  const fallback = useTypokinetics(s => styleOf(s.score.default)?.id ?? null);
  const pickStyleFor = useTypokinetics(s => s.pickStyleFor);
  const asDefault = useTypokinetics(s => s.asDefault);
  const [open, setOpen] = useState(false);
  const listed = useMemo(() => coveringFirst(cards, scripts), [scripts]);
  const isDefault = section === 'default';
  const shown = own ?? fallback;
  const card = shown ? cardOf(shown) : undefined;
  const missing = !!own && !card;
  const name = own ? (card?.name ?? own) : isDefault ? 'No style yet' : `as Default${card ? ` (${card.name})` : ''}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="relative z-10 h-9 max-w-[60%] shrink-0 justify-between gap-1.5 font-normal"
          aria-label={`Style for ${rowName(section)}: ${name}${missing ? ', not on the shelf' : ''}`}
        >
          <span className={cn('truncate', !own && 'text-muted-foreground')}>{name}</span>
          {missing && (
            <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[10px] text-muted-foreground">
              not on the shelf
            </Badge>
          )}
          <ChevronsUpDownIcon className="size-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <Command loop>
          <CommandInput placeholder="Search styles" aria-label={`Search styles for ${rowName(section)}`} />
          <CommandList className="max-h-72">
            <CommandEmpty className="p-3 text-xs text-muted-foreground">No style by that name.</CommandEmpty>
            {!isDefault && (
              <>
                <CommandGroup>
                  <CommandItem
                    value="as Default"
                    onSelect={() => {
                      asDefault(section);
                      setOpen(false);
                    }}
                    className="min-h-9 gap-2"
                  >
                    <span className="min-w-0 flex-1 truncate">as Default{fallback ? ` (${cardOf(fallback)?.name ?? fallback})` : ''}</span>
                    {!own && <CheckIcon className="size-4" aria-label="Chosen" />}
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            )}
            <CommandGroup>
              {listed.map(c => {
                const uncovered = scripts.find(script => !covers(c, [script]));
                return (
                  <CommandItem
                    key={c.id}
                    value={`${c.name} ${c.id}`}
                    onSelect={() => {
                      pickStyleFor(section, c.id);
                      setOpen(false);
                    }}
                    className={cn('min-h-9 gap-2', uncovered && 'opacity-60')}
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{c.name}</span>
                      {uncovered && <span className="truncate text-xs text-muted-foreground">doesn&apos;t cover {scriptName(uncovered)}</span>}
                    </div>
                    {own === c.id && <CheckIcon className="size-4" aria-label="Chosen" />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- A row ---------- */

function Row({ section, detail, scripts }: { section: string; detail: string; scripts: string[] }) {
  const focused = useTypokinetics(s => s.focus === section);
  const focusRow = useTypokinetics(s => s.focusRow);
  return (
    <li
      className={cn(
        'group relative flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 transition-colors hover:bg-accent/50',
        focused && 'border-primary bg-accent/60 ring-1 ring-primary',
      )}
    >
      <button
        type="button"
        aria-pressed={focused}
        onClick={() => focusRow(section)}
        className="flex min-w-0 flex-1 cursor-pointer flex-col text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
      >
        <span className="flex items-center gap-2 truncate text-sm font-medium">
          {focused && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />}
          {rowName(section)}
        </span>
        <span className="truncate text-xs text-muted-foreground">{detail}</span>
      </button>
      <StyleMenu section={section} scripts={scripts} />
    </li>
  );
}

/* ---------- The ways out ---------- */

function Out() {
  // a project is named only once it has landed: a link's ?project= is someone else's text until then
  const project = useTypokinetics(s => (s.picked.kind === 'project' && s.pickSource ? s.picked.slug : null));
  const hasStyle = useTypokinetics(s => !!styleOf(s.score.default));
  // Claude is handed only a Default style that is on the shelf
  const onShelf = useTypokinetics(s => !!cardOf(styleOf(s.score.default)?.id ?? ''));
  const score = useTypokinetics(s => s.score);
  const canSaveLook = useLooks(s => s.who === 'can');
  const applied = useLooks(s => s.applied);
  const { copied, copy, byHand, closeByHand } = useCopy();
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ text: string; saved: boolean } | null>(null);
  const [question, setQuestion] = useState<{ q: SaveQuestion; answer: (yes: boolean) => void } | null>(null);
  const [savingLook, setSavingLook] = useState(false);

  // what was said about the last save belongs to the project it was said for
  useEffect(() => setSaid(null), [project]);

  // a saved look's own link, while the page still shows it
  const savedLook = applied?.space && applied.entry && stillShows(applied, score) ? lookRef(applied.space, applied.entry) : null;

  const copyShare = () => {
    const tidied = tidy(score, cards);
    // a link no one could open is never copied
    const unsharable = unsharableSection(tidied);
    if (unsharable !== null) {
      setSaid({ text: unsharableSentence(unsharable), saved: false });
      return;
    }
    const param = scoreToParam(tidied);
    if (!param) {
      setSaid({ text: 'This score is too long for a link. Save it as a look to share it.', saved: false });
      return;
    }
    void copy('share', { title: 'Copy share link', label: 'The share link', text: pageLink(`s=${param}`) });
  };

  const save = async () => {
    setSaving(true);
    setSaid(null);
    try {
      const out = await saveToProject(q => new Promise<boolean>(answer => setQuestion({ q, answer })));
      if (out) setSaid({ text: out.message, saved: out.saved });
    } finally {
      setSaving(false);
    }
  };

  const answer = (yes: boolean) => {
    question?.answer(yes);
    setQuestion(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {project && (
          <Button size="sm" className="h-9" onClick={() => void save()} disabled={!hasStyle || saving}>
            {saving ? <Loader2Icon className="size-4 animate-spin" /> : <SaveIcon className="size-4" />} Save to project
          </Button>
        )}
        <Button
          variant={project ? 'outline' : 'default'}
          size="sm"
          className="h-9"
          onClick={() => void copy('claude', { title: 'Copy for Claude', label: 'The score for Claude', text: claudeText() })}
          disabled={!onShelf}
        >
          {copied === 'claude' ? <CheckIcon className="size-4" /> : <ClipboardCopyIcon className="size-4" />} {copied === 'claude' ? 'Copied' : 'Copy for Claude'}
        </Button>
        {canSaveLook && (
          <Button variant="outline" size="sm" className="h-9" onClick={() => setSavingLook(true)} disabled={!hasStyle}>
            <BookmarkPlusIcon className="size-4" /> Save as a look
          </Button>
        )}
        <Button variant="outline" size="sm" className="h-9" onClick={copyShare} disabled={!hasStyle}>
          {copied === 'share' ? <CheckIcon className="size-4" /> : <LinkIcon className="size-4" />} {copied === 'share' ? 'Copied' : 'Copy share link'}
        </Button>
        {savedLook && (
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => void copy('look', { title: 'Copy link to this look', label: 'The link to this look', text: pageLink(`look=${savedLook}`) })}
          >
            {copied === 'look' ? <CheckIcon className="size-4" /> : <LinkIcon className="size-4" />} {copied === 'look' ? 'Copied' : 'Copy link to this look'}
          </Button>
        )}
      </div>
      <p className={cn('text-xs', said && !said.saved ? 'text-foreground' : 'text-muted-foreground')} aria-live="polite">
        {said?.text ??
          (!hasStyle
            ? 'Pick a style to copy the score or save it.'
            : !onShelf
              ? "The Default style isn't on the shelf. Pick one from the shelf to copy the score for Claude."
              : project
              ? `Saving writes projects/${project}/video/type.json, for Claude to use in the video.`
              : 'Copy the score and paste it to Claude to use it in a video.')}
      </p>

      <AlertDialog open={!!question} onOpenChange={open => !open && answer(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{question?.q.kind === 'unreadable' ? "This project's type.json can't be read" : 'The score in the project changed'}</AlertDialogTitle>
            <AlertDialogDescription>
              {question?.q.kind === 'changed'
                ? `The score in the project changed (saved ${savedAgo(question.q.savedAt)}). Keep it as an earlier score and save yours?`
                : 'Something else may have written it. Save yours over it? What is in it now will not be kept.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => answer(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => answer(true)}>{question?.q.kind === 'unreadable' ? 'Save over it' : 'Keep it and save mine'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CopyByHand what={byHand} onClose={closeByHand} />
      {canSaveLook && <SaveLookDialog open={savingLook} onOpenChange={setSavingLook} onSaved={text => setSaid({ text, saved: true })} />}
    </div>
  );
}

/* ---------- The look on the page, and a link that couldn't open one ---------- */

const listed = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** "Using the look <name>.", the sections this song lacks, and the styles the shelf lacks; or why a link's look didn't open. */
function LookLine() {
  const applied = useLooks(s => s.applied);
  const fromShare = useLooks(s => s.fromShare);
  const linkProblem = useLooks(s => s.linkProblem);
  const linkBad = useLooks(s => s.linkBad);
  const canSave = useLooks(s => s.who === 'can');
  const score = useTypokinetics(s => s.score);
  const manifest = useTypokinetics(s => s.manifest);
  const base = useTypokinetics(s => baseOf(s));
  const labels = useMemo(() => (manifest ? songLabels(manifest.sections ?? [], manifest.lyrics as Line[], base) : new Set<string>()), [manifest, base]);
  const [retrying, setRetrying] = useState(false);

  const lines: React.ReactNode[] = [];
  if (applied && stillShows(applied, score)) {
    const unused = Object.keys(applied.score).filter(section => section !== 'default' && !labels.has(section));
    lines.push(
      <span key="using">
        Using the look <span className="font-medium text-foreground">{applied.name}</span>.
        {unused.length > 0 && ` ${manifest ? 'This song has no' : 'The sample lines have no'} ${listed(unused.map(rowName))}: kept in the score, and saved with it again.`}
        {applied.missing.length > 0 && ` ${listed(applied.missing)} ${applied.missing.length === 1 ? "isn't" : "aren't"} on the shelf.`}
      </span>,
    );
  } else if (fromShare) lines.push(<span key="share">Playing the score from the link.{canSave && ' Save it as a look to keep it.'}</span>);
  if (linkBad.includes('s')) lines.push(<span key="bad-s">The score in this link can&apos;t be read, so the page starts as usual.</span>);
  if (linkBad.includes('look')) lines.push(<span key="bad-look">The look in this link isn&apos;t one the page can read, so the page starts as usual.</span>);
  if (linkProblem) {
    const signIn = signedOutLinks(`${window.location.pathname}${window.location.search}`).signIn;
    lines.push(
      <span key="link" className="text-foreground">
        {linkProblem.kind === 'signin' ? (
          <>
            This look is in someone&apos;s Library: sign in to open it. If it isn&apos;t yours, they need to give it to you.{' '}
            <Link href={signIn} className="font-medium underline underline-offset-4">
              Sign in
            </Link>
          </>
        ) : linkProblem.kind === 'cohort' ? (
          'Saved looks are open to Cohort members for now, so this look can’t open here. Ask for a share link instead: it works for everyone.'
        ) : linkProblem.kind === 'refused' ? (
          "This look isn't in a Library you can open: whoever sent the link needs to give it to you."
        ) : (
          <>
            Couldn&apos;t reach the Library to open this look.{' '}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              disabled={retrying}
              onClick={async () => {
                setRetrying(true);
                await retryLink();
                setRetrying(false);
              }}
            >
              Try again
            </Button>
          </>
        )}
      </span>,
    );
  }
  if (!lines.length) return null;
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground" aria-live="polite">
      {lines}
    </div>
  );
}

/* ---------- The score ---------- */

/** The project's type.json: its score loaded ("Start fresh" clears it), the page's kept over it on a re-pick ("Load the saved one"), or a file the page couldn't read. */
function TypeNoteLine() {
  const note = useTypokinetics(s => s.typeNote);
  const startFresh = useTypokinetics(s => s.startFresh);
  const loadSaved = useTypokinetics(s => s.loadSaved);
  if (!note) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" aria-live="polite">
      {note.kind === 'kept' ? (
        <>
          <span>Kept the score you have here. The project&apos;s saved score is from {savedAgo(note.savedAt)}.</span>
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={loadSaved}>
            Load the saved one
          </Button>
        </>
      ) : note.kind === 'loaded' ? (
        <>
          <span>Loaded the score saved {savedAgo(note.savedAt)} from this project.</span>
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={startFresh}>
            Start fresh
          </Button>
        </>
      ) : (
        <span>This project&apos;s type.json could not be read, so it was left alone.</span>
      )}
    </div>
  );
}

export function ScoreRows() {
  const manifest = useTypokinetics(s => s.manifest);
  const focus = useTypokinetics(s => s.focus);
  const base = useTypokinetics(s => baseOf(s));
  const lines = useMemo(() => (manifest?.lyrics ?? []) as Line[], [manifest]);
  // a part a song happens to call "default" is the whole song's row already
  const rows = useMemo(() => (manifest ? sectionRows(manifest.sections ?? [], lines, base).filter(r => r.label !== 'default') : []), [manifest, lines, base]);
  const scripts = useMemo(() => scriptsOf(lines), [lines]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        The styles you pick now set{' '}
        <span className="font-medium text-foreground">{focus === 'default' ? 'Default, the whole song' : rowName(focus)}</span>. Click a row to set
        another.
      </p>
      <ul className="flex flex-col gap-2" aria-label="The score: a style for each part of the song">
        <Row section="default" detail={manifest ? `The whole song · ${linesText(lines.length)}` : 'The sample lines'} scripts={scripts} />
        {rows.map(row => (
          <Row key={row.label} section={row.label} detail={linesText(row.lines)} scripts={scripts} />
        ))}
      </ul>
      {!rows.length && (
        <p className="text-xs text-muted-foreground">
          {manifest
            ? 'This song has no parts marked (verse, chorus…), so one style plays all of it.'
            : 'Pick a song to set a style for each part of it (verse, chorus…).'}
        </p>
      )}
      <TypeNoteLine />
      <LookLine />
      <Out />
    </div>
  );
}
