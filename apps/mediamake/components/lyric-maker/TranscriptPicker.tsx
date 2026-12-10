'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckIcon, ChevronDownIcon, FileTextIcon, FolderOpenIcon, ImageIcon, Loader2Icon, MusicIcon, VolumeXIcon } from 'lucide-react';
import { Chip } from '@/components/app-shell/explore';
import { VideoThumb } from '@/components/catalog/video';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { clockOf, coverThumb, lineAt, sortDropped } from '@/lib/lyric-maker/pick';
import type { ProjectEntry } from '@/lib/remotion-editor/types';
import { cn } from '@/lib/utils';
import { SAMPLE_NOTE, useLyricMaker } from './store';

/*
 * Whose words play: the style's own sample lines, one of the person's projects, or a transcript file
 * with its audio. Under it the song, its picture and the line under it saying which picture and why,
 * then the song's sections (a click jumps there), the time and the line being sung. Two files dropped
 * anywhere on the picker open them.
 */

type Kind = 'sample' | 'project' | 'file';

const KINDS: [Kind, string][] = [
  ['sample', 'Sample lines'],
  ['project', 'A project'],
  ['file', 'A transcript file'],
];

/** Whether this browser can open a folder (Chrome, Edge); null until the browser says. */
function useFolderPicker(): boolean | null {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => setCan('showDirectoryPicker' in window), []);
  return can;
}

/** A line of small grey text. */
function Line({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn('text-xs text-muted-foreground', className)}>{children}</p>;
}

/* ---------- A project ---------- */

function Projects() {
  const workspace = useLyricMaker(s => s.workspace);
  const picked = useLyricMaker(s => (s.picked.kind === 'project' ? s.picked.slug : null));
  const pickProject = useLyricMaker(s => s.pickProject);
  const openWorkspace = useLyricMaker(s => s.openWorkspace);
  const folderPicker = useFolderPicker();
  const [projects, setProjects] = useState<ProjectEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace) return;
    let live = true;
    setProjects(null);
    setError(null);
    workspace
      .listProjects()
      .then(list => live && setProjects(list))
      .catch(e => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [workspace]);

  if (!workspace) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-dashed p-4">
        <Line>Your projects are on your computer. Open your workspace folder (~/MediaMake) once to pick one.</Line>
        {folderPicker === false ? (
          <Line>Opening your workspace needs Chrome or Edge. A transcript file works in any browser.</Line>
        ) : (
          <Button size="sm" className="h-9 self-start" onClick={() => void openWorkspace()} disabled={folderPicker === null}>
            <FolderOpenIcon className="size-4" /> Open my workspace
          </Button>
        )}
        <Line>No workspace on this computer? Play a transcript file, or the sample lines.</Line>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {workspace.kind === 'folder' && (
        <div className="flex items-center gap-2">
          <Line className="min-w-0 flex-1 truncate">
            From <span className="text-foreground">{workspace.label}</span>
          </Line>
          <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs" onClick={() => void openWorkspace(true)}>
            Another folder
          </Button>
        </div>
      )}
      <Command className="rounded-xl border" loop>
        <CommandInput placeholder="Search your projects" aria-label="Search your projects" />
        <CommandList className="max-h-64">
          {error ? (
            <div className="p-3 text-xs text-destructive">{error}</div>
          ) : !projects ? (
            <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
              <Loader2Icon className="size-3.5 animate-spin" /> Reading your projects…
            </div>
          ) : (
            <>
              <CommandEmpty className="p-3 text-xs text-muted-foreground">No project by that name.</CommandEmpty>
              {projects.map(p => (
                <CommandItem
                  key={p.slug}
                  value={`${p.slug} ${p.title ?? ''} ${p.artist ?? ''}`}
                  disabled={!p.hasManifest}
                  onSelect={() => void pickProject(p.slug)}
                  className="min-h-9 items-start gap-2 py-2"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{p.title || p.slug}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {p.hasManifest ? (p.artist ?? p.slug) : `Run mm prepare ${p.slug} first.`}
                    </span>
                  </div>
                  {p.hasManifest ? (
                    picked === p.slug && <CheckIcon className="mt-0.5 size-4" aria-label="Playing" />
                  ) : (
                    <Badge variant="outline" className="mt-0.5 text-muted-foreground">
                      not prepared
                    </Badge>
                  )}
                </CommandItem>
              ))}
            </>
          )}
        </CommandList>
      </Command>
    </div>
  );
}

/* ---------- A transcript file ---------- */

function Files({ onFiles }: { onFiles: (files: File[]) => void }) {
  const songFolder = useLyricMaker(s => s.songFolder);
  const picked = useLyricMaker(s => (s.picked.kind === 'file' ? s.picked.name : null));
  const openSongFolder = useLyricMaker(s => s.openSongFolder);
  const pickSong = useLyricMaker(s => s.pickSong);
  const folderPicker = useFolderPicker();
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-4 text-center">
        <Line>Drop a .transcript.json and its audio here, or choose them. They stay on this computer.</Line>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" size="sm" className="h-9" onClick={() => input.current?.click()}>
            <FileTextIcon className="size-4" /> Choose files
          </Button>
          {folderPicker && (
            <Button variant="outline" size="sm" className="h-9" onClick={() => void openSongFolder()}>
              <FolderOpenIcon className="size-4" /> Open a folder
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          multiple
          accept=".json,audio/*"
          className="hidden"
          aria-label="Choose a transcript file and its audio"
          onChange={e => {
            onFiles([...(e.currentTarget.files ?? [])]);
            e.currentTarget.value = '';
          }}
        />
      </div>
      {songFolder && (
        <Command className="rounded-xl border" loop>
          <CommandInput placeholder={`Search ${songFolder.name}`} aria-label={`Search the songs of ${songFolder.name}`} />
          <CommandList className="max-h-64">
            <CommandEmpty className="p-3 text-xs text-muted-foreground">No song by that name.</CommandEmpty>
            {songFolder.songs.map(song => (
              <CommandItem key={song.id} value={song.id} onSelect={() => void pickSong(song)} className="min-h-9 gap-2 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{song.title}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {[song.folder, song.audio ? song.audio : 'no audio beside it'].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {picked === song.title && <CheckIcon className="size-4" aria-label="Playing" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      )}
    </div>
  );
}

/* ---------- The song ---------- */

function PictureControls() {
  const kind = useLyricMaker(s => s.picked.kind);
  const picture = useLyricMaker(s => s.picture);
  const setPicture = useLyricMaker(s => s.setPicture);
  const setPictureMode = useLyricMaker(s => s.setPictureMode);
  const addPicture = useLyricMaker(s => s.addPicture);
  const input = useRef<HTMLInputElement>(null);

  if (kind === 'project') {
    if (!picture.choices.length) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1.5">
            <ImageIcon className="size-3.5" /> Change picture
            <ChevronDownIcon className="size-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
          <DropdownMenuRadioGroup value={picture.chosen ?? ''} onValueChange={value => setPicture(value || null)}>
            <DropdownMenuRadioItem value="">The project&apos;s own</DropdownMenuRadioItem>
            {picture.choices.map(c => (
              <DropdownMenuRadioItem key={c.path} value={c.path} className="gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.url} alt="" loading="lazy" className="aspect-video w-10 shrink-0 rounded-sm border object-cover" />
                <span className="truncate">{c.path.split('/').slice(1).join('/')}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (kind !== 'file') return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button variant="outline" size="sm" className="h-8" onClick={() => input.current?.click()}>
        <ImageIcon className="size-3.5" /> {picture.chosen ? 'Another picture' : 'Add a picture'}
      </Button>
      {picture.chosen && (
        <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => setPicture(null)}>
          Remove
        </Button>
      )}
      <label className="flex h-8 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
        <Switch checked={picture.mode === 'light'} onCheckedChange={on => setPictureMode(on ? 'light' : 'dark')} aria-label="A light picture" />
        Light
      </label>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Choose a picture"
        onChange={e => {
          const file = e.currentTarget.files?.[0];
          if (file) addPicture(file);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}

function SongCard() {
  const song = useLyricMaker(s => s.song);
  const picture = useLyricMaker(s => s.picture);
  const assets = useLyricMaker(s => s.manifest?.assets);
  const workspace = useLyricMaker(s => s.workspace);
  const thumb = useMemo(() => {
    const url = coverThumb(picture.cover, assets ?? {}, path => workspace?.assetUrl(path) ?? path);
    if (url) return url;
    const subject = picture.subject?.image;
    return typeof subject === 'string' && /^(https?:|data:|blob:)/.test(subject) ? subject : undefined;
  }, [picture, assets, workspace]);
  if (!song) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <div className="flex gap-3">
        <VideoThumb id={song.title} title={song.title} src={thumb} size="sm" className="w-28 shrink-0 rounded-md border" />
        <div className="flex min-w-0 flex-col justify-center gap-0.5">
          <span className="truncate text-sm font-medium" title={song.title}>
            {song.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {[song.artist, clockOf(song.duration)].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
      <PictureControls />
      <Line>{picture.note}</Line>
      {song.audioNote && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <VolumeXIcon className="mt-px size-3.5 shrink-0" /> {song.audioNote}
        </p>
      )}
    </div>
  );
}

/** The song's sections (a click jumps there), the time and the line being sung. */
function Moment() {
  const manifest = useLyricMaker(s => s.manifest);
  const duration = useLyricMaker(s => s.song?.duration ?? 0);
  const time = useLyricMaker(s => s.time);
  const jumpTo = useLyricMaker(s => s.jumpTo);
  const sections = useMemo(() => [...(manifest?.sections ?? [])].sort((a, b) => a.from - b.from), [manifest]);
  if (!manifest) return null;
  const line = lineAt(manifest.lyrics, time);
  return (
    <div className="flex flex-col gap-2">
      {sections.length > 0 && (
        <div role="group" aria-label="Jump to a section" className="flex flex-wrap gap-1.5">
          {sections.map((s, n) => (
            <Chip key={`${s.label}-${n}`} small active={time >= s.from && time < s.to} onClick={() => jumpTo(s.from)} title={`${s.label} at ${clockOf(s.from)}`}>
              {s.label}
            </Chip>
          ))}
        </div>
      )}
      <div className="flex items-baseline gap-3">
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {clockOf(time)} / {clockOf(duration)}
        </span>
        <span className={cn('min-w-0 flex-1 truncate text-sm', !line && 'text-muted-foreground')} aria-live="polite" title={line?.text}>
          {line?.text ?? '…'}
        </span>
      </div>
    </div>
  );
}

/* ---------- The picker ---------- */

export function TranscriptPicker() {
  const pickedKind = useLyricMaker(s => s.picked.kind);
  const picking = useLyricMaker(s => s.picking);
  const pickError = useLyricMaker(s => s.pickError);
  const pickSample = useLyricMaker(s => s.pickSample);
  const pickFile = useLyricMaker(s => s.pickFile);
  const addPicture = useLyricMaker(s => s.addPicture);
  const [kind, setKind] = useState<Kind>(pickedKind === 'library' ? 'file' : pickedKind);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  // a pick made elsewhere (the link, a dropped file) shows its own choice
  useEffect(() => {
    if (pickedKind !== 'library') setKind(pickedKind);
  }, [pickedKind]);

  const onFiles = (files: File[]) => {
    const { transcript, audio, image } = sortDropped(files);
    if (transcript) {
      setKind('file');
      void pickFile(transcript, audio);
    } else if (image && useLyricMaker.getState().picked.kind === 'file') addPicture(image);
    else if (files.length) toast.error('Drop a .transcript.json and its audio (or a picture, once a transcript plays).');
  };

  return (
    <div
      className={cn('relative -m-2 flex flex-col gap-4 rounded-xl p-2 transition-shadow', dragging && 'ring-2 ring-ring/60')}
      onDragEnter={e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        depth.current++;
        setDragging(true);
      }}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      }}
      onDrop={e => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        onFiles([...e.dataTransfer.files]);
      }}
    >
      <Tabs
        value={kind}
        onValueChange={value => {
          const next = value as Kind;
          setKind(next);
          if (next === 'sample' && pickedKind !== 'sample') pickSample();
        }}
        className="gap-3"
      >
        <TabsList className="w-full">
          {KINDS.map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="px-1.5 text-xs">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="sample">
          <Line>{SAMPLE_NOTE}</Line>
        </TabsContent>
        <TabsContent value="project">
          <Projects />
        </TabsContent>
        <TabsContent value="file">
          <Files onFiles={onFiles} />
        </TabsContent>
      </Tabs>

      {picking && (
        <Line className="flex items-center gap-2">
          <Loader2Icon className="size-3.5 animate-spin" /> Opening the song…
        </Line>
      )}
      {pickError && (
        <p role="alert" className="text-xs text-destructive">
          {pickError}
        </p>
      )}

      {pickedKind !== 'sample' && <SongCard />}
      <Moment />
      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-background/80 text-sm font-medium">
          <MusicIcon className="mr-2 size-4" /> Drop the transcript and its audio
        </div>
      )}
    </div>
  );
}
