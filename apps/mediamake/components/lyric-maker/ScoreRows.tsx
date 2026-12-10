'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, ChevronsUpDownIcon, ClipboardCopyIcon, Loader2Icon, SaveIcon } from 'lucide-react';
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { sectionRows } from '@/lib/lyric-maker/playhead';
import { styleOf } from '@/lib/lyric-maker/score';
import { cardOf } from '@/lib/lyric-maker/shelf';
import { covers, coveringFirst, scriptsOf, type Line } from '@/lib/lyric-maker/transcript';
import { savedAgo } from '@/lib/lyric-maker/type-file';
import { cn } from '@/lib/utils';
import { baseOf, useLyricMaker } from './store';
import { cards, scriptName } from './StylesPanel';
import { claudeText, copyText, saveToProject, type SaveQuestion } from './type-save';

/*
 * The score under the player: a row for the whole song (Default), then one for each part of the song
 * (its section labels, in song order). A row clicked is the one the style cards set; a section's row
 * plays that section, looped. Each row has a menu of every style. Under the rows, the ways out: copy
 * the score for Claude, or save it into the picked project (video/type.json).
 */

/** A section's name as a row shows it. */
export const rowName = (section: string) => (section === 'default' ? 'Default' : section.charAt(0).toUpperCase() + section.slice(1));

const linesText = (n: number) => (n === 1 ? '1 line' : `${n} lines`);

/* ---------- A row's style menu ---------- */

function StyleMenu({ section, scripts }: { section: string; scripts: string[] }) {
  const own = useLyricMaker(s => styleOf(s.score[section])?.id ?? null);
  const fallback = useLyricMaker(s => styleOf(s.score.default)?.id ?? null);
  const pickStyleFor = useLyricMaker(s => s.pickStyleFor);
  const asDefault = useLyricMaker(s => s.asDefault);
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
  const focused = useLyricMaker(s => s.focus === section);
  const focusRow = useLyricMaker(s => s.focusRow);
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
  const project = useLyricMaker(s => (s.picked.kind === 'project' ? s.picked.slug : null));
  const hasStyle = useLyricMaker(s => !!styleOf(s.score.default));
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ text: string; saved: boolean } | null>(null);
  const [question, setQuestion] = useState<{ q: SaveQuestion; answer: (yes: boolean) => void } | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  // what was said about the last save belongs to the project it was said for
  useEffect(() => setSaid(null), [project]);

  const copy = async () => {
    const text = claudeText();
    if (await copyText(text)) {
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } else setByHand(text);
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
        <Button variant={project ? 'outline' : 'default'} size="sm" className="h-9" onClick={() => void copy()} disabled={!hasStyle}>
          {copied ? <CheckIcon className="size-4" /> : <ClipboardCopyIcon className="size-4" />} {copied ? 'Copied' : 'Copy for Claude'}
        </Button>
      </div>
      <p className={cn('text-xs', said && !said.saved ? 'text-foreground' : 'text-muted-foreground')} aria-live="polite">
        {said?.text ??
          (!hasStyle
            ? 'Pick a style to copy the score or save it.'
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

      <CopyByHand text={byHand} onClose={() => setByHand(null)} />
    </div>
  );
}

/** When the browser won't copy: the same text, selected, to copy by hand. */
function CopyByHand({ text, onClose }: { text: string | null; onClose: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const selectAll = () => {
    field.current?.focus();
    field.current?.select();
  };
  return (
    <Dialog open={text !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        onOpenAutoFocus={e => {
          e.preventDefault();
          selectAll();
        }}
      >
        <DialogHeader>
          <DialogTitle>Copy for Claude</DialogTitle>
          <DialogDescription>The browser didn&apos;t let the page copy it. Copy it from here (Ctrl+C, or ⌘C on a Mac).</DialogDescription>
        </DialogHeader>
        <Textarea ref={field} readOnly value={text ?? ''} aria-label="The score for Claude" className="h-64 resize-none font-mono text-xs" />
        <DialogFooter>
          <Button variant="outline" onClick={selectAll}>
            Select all
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- The score ---------- */

/** The project's type.json: its score loaded ("Start fresh" clears it), the page's kept over it on a re-pick ("Load the saved one"), or a file the page couldn't read. */
function TypeNoteLine() {
  const note = useLyricMaker(s => s.typeNote);
  const startFresh = useLyricMaker(s => s.startFresh);
  const loadSaved = useLyricMaker(s => s.loadSaved);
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
  const manifest = useLyricMaker(s => s.manifest);
  const focus = useLyricMaker(s => s.focus);
  const base = useLyricMaker(s => baseOf(s));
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
      <Out />
    </div>
  );
}
