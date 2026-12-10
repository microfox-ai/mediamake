'use client';

import { create } from 'zustand';
import { isAbortError } from '@/lib/local-media/file-access';
import { hostedSource, loadEngineIndex } from '@/lib/typokinetics/hosted-source';
import { cardDuration } from '@/lib/typokinetics/card-frames';
import { diskWatch } from '@/lib/typokinetics/disk-watch';
import { framesOf, keepFocus, sampleScore, songLabels } from '@/lib/typokinetics/playhead';
import { compilePreview, pictureOf, PREVIEW_SLUG, withEngine, type Preview } from '@/lib/typokinetics/preview';
import { linkedProject, linkedStyle, linkWith } from '@/lib/typokinetics/link';
import { audioPresent, coverThumb, fallbackPicture, imageUrl, latest, parseTranscript, playable, songNameOf } from '@/lib/typokinetics/pick';
import { changeOption, NO_STYLE, setStyle, styleOf, tidy, unsetOption } from '@/lib/typokinetics/score';
import { readFilters, type StyleFilters } from '@/lib/typokinetics/search';
import { bareManifest, lastEnd, linesFromTranscript, type Line, type Picked } from '@/lib/typokinetics/transcript';
import { landingChoice, parseTypeFile, typePath, type PageLook, type TypeFile } from '@/lib/typokinetics/type-file';
import type { PreviewInputJson, Region, TypeScore } from '@/lib/typokinetics/types';
import { compileProject } from '@/lib/remotion-editor/compile';
import { loadFolders, rememberedEngine, rememberFolder } from '@/lib/remotion-editor/folder-history';
import { FolderSource, pickDirectory, studioFolders } from '@/lib/remotion-editor/folder-source';
import { repoSource, type ProjectSource } from '@/lib/remotion-editor/source';
import type { LyricManifest } from '@/lib/remotion-editor/types';
import { getSubdir, pickFolder, readFileIn, requestRead } from '@/lib/revisions/fs';
import { openDevFolder } from '@/lib/stem-player/dev-folder';
import { scanSongs } from '@/lib/transcript-cleaner/transcript';
import type { SongEntry } from '@/lib/transcript-cleaner/types';
import { cardOf, shelf } from '@/lib/typokinetics/shelf';
import { NO_SOUND, type LibrarySong } from './library-song-store';
import { withoutLinks } from '@/lib/typokinetics/media-error';
import { liveCounts, sampleLines } from './live-cards';

/*
 * State of the /typokinetics page: where the styles' code comes from (the repo on `next dev`, else the
 * site's own copy), the song picked, the score (a style for the default and for each section), and
 * the filters over the shelf. The link carries the style, the project and the filters, so a page can
 * be shared as it is: ?project=<slug>&style=<id>&at=<seconds>, ?path=<folder>&song=<name> for a
 * transcript file, ?look=<space>/<entry> and ?s=<score> (saved looks), ?engine=site to try the site's
 * copy on `next dev`.
 */

/** Only `next dev` serves the repo. */
export const REPO_AVAILABLE = process.env.NODE_ENV === 'development';

/** What the line in the player says when the site has no copy of the styles' code. */
export const NO_ENGINE = "The styles can't be played right now.";

export type Song = { title: string; artist?: string; duration: number; audioUrl: string | null; audioNote?: string };
export type Frame = { width: number; height: number; fps: number };
export type PictureMode = 'dark' | 'light';
/** What the big preview's backdrop will be, and the one plain line under the picker saying which and why. */
export type Picture = {
  cover?: Record<string, unknown>;
  subject?: Record<string, unknown>;
  mode: PictureMode;
  note: string;
  /** the pictures a person can switch to: a project's images, or the one they added */
  choices: { path: string; url: string }[];
  /** the picture in use when it is one of the choices; null for the project's own, or none */
  chosen: string | null;
  /** a still of it for the song's card, as a URL; null when there is none (the card shows the song's name) */
  thumb: string | null;
};
/**
 * What the big player plays: the preview compiled for what is picked, with the words, the length and
 * the sound it was compiled for, so a pick that is still compiling never mixes into the one playing.
 */
export type Stage = {
  preview: Preview;
  /** the picked words; null for sample lines (each style brings its own) */
  manifest: LyricManifest | null;
  durationInFrames: number;
  sound: boolean;
  /** the pick it was compiled for (`landed` then) */
  landed: number;
  /** what it was compiled from, so the disk can be watched */
  source: ProjectSource;
  key: string;
};
/** The score the player draws, once its styles are loaded; with sample lines, the sample of the style it plays. */
export type Showing = { score: TypeScore; sample: { manifest: LyricManifest; durationInFrames: number } | null };
/** A style that couldn't be loaded or threw while it drew, and the score "Back to …" puts back. */
export type StyleError = { message: string; back: TypeScore };

/** A project's video/type.json as the page last read or wrote it: its text (null when there is none) and the score in it (null when it can't be read). */
export type TypeSeen = { slug: string; text: string | null; file: TypeFile | null };
/** The quiet line under the score about the project's type.json: its score was loaded, the page's was kept over it, or it couldn't be read. */
export type TypeNote = { kind: 'loaded' | 'kept'; savedAt: string } | { kind: 'unreadable' };

/**
 * What the link brings beyond ?style= (components/typokinetics/use-looks.ts): a score from ?s=, checked; a
 * ?look= being read (`ready` settles when it is laid on the page or refused); whether a link's score is on
 * the page (`held`); and the looks' state for a check in the browser.
 */
export type PageLink = { score?: TypeScore; ready: Promise<void>; wants: boolean; held: () => boolean; probe: () => unknown };

/** A folder of transcripts opened on this computer, each with whether its audio is beside it. */
export type SongFolder = { name: string; handle: FileSystemDirectoryHandle; songs: SongEntry[] };

type State = {
  /** where the styles' code is read from; null while loading, or when the site has none */
  engine: ProjectSource | null;
  engineFrom: 'repo' | 'site';
  /** a person's own projects: the repo's on `next dev`; on the site only once they open their workspace */
  workspace: ProjectSource | null;
  picked: Picked;
  /** the picked words as the player takes them (asset paths as URLs); null for sample lines, each style plays its own */
  manifest: LyricManifest | null;
  song: Song | null;
  frame: Frame;
  picture: Picture;
  /** a pick is loading */
  picking: boolean;
  /** why the last pick didn't land (the earlier one stays) */
  pickError: string | null;
  /** a folder of transcripts the person opened */
  songFolder: SongFolder | null;
  /** the id of the folder's song on screen; null when what plays didn't come from the folder */
  folderSong: string | null;
  /** how many picks have landed: grows by one with each, the same pick again included */
  landed: number;
  /**
   * What the picked project's files are read through: the URLs in `manifest`, `song` and `picture` are
   * its own, and a path the project's code hands staticFile() resolves through its assetUrl. Null when
   * no project is picked.
   */
  pickSource: ProjectSource | null;
  /** where the song is playing, in seconds: the player moves it */
  time: number;
  /** a request to jump there; `n` grows with every request, so the same time can be asked twice */
  seek: { t: number; n: number } | null;
  score: TypeScore;
  /** the section whose style the cards set */
  focus: string;
  /** where the styles draw, in the picture's pixels: only from a project's type.json, kept as it was */
  region: Region | null;
  /** the picked project's video/type.json as the page last read or wrote it; null with no project picked */
  typeFile: TypeSeen | null;
  typeNote: TypeNote | null;
  /** the look the last project landing, load or save left the page with: a re-pick keeps the page only when it changed since */
  typeLeft: PageLook | null;
  /** dark or light as the pick gave it: type.json records the picture only when the person changed it */
  pictureGiven: PictureMode;
  /** the big player's compiled preview (the stage's); `phase` and `error` say how its compile went */
  preview: Preview | null;
  stage: Stage | null;
  showing: Showing | null;
  /** the style whose files are loading, while they load: the player keeps the last frame meanwhile */
  loadingStyle: string | null;
  styleError: StyleError | null;
  /** grows each time a style is picked: the player plays the section in focus from its start */
  cue: number;
  /** the small preview every style card draws with, compiled once; null until then, or when it failed */
  cards: Preview | null;
  /** why the cards' preview didn't compile */
  cardsError: string | null;
  /** the last score that drew without an error */
  played: TypeScore;
  /** the one before it: where "Back to …" goes when `played` throws while it draws */
  lastPlayed: TypeScore;
  phase: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  filters: StyleFilters;
  /** where the link asked to start playing, in seconds */
  linkAt: number | null;
  /** a saved look the link names (<space>/<entry>) */
  linkLook: string | null;
  /** a score packed into the link */
  linkScore: string | null;
  /** the folder of a transcript file the link names (?path=, on `next dev`) */
  linkPath: string | null;

  init: (link?: PageLink) => Promise<void>;
  /** Compiles the cards' preview, once the engine is known; a second call while it runs does nothing. */
  loadCards: () => Promise<void>;
  setFilters: (filters: StyleFilters) => void;
  setFocus: (section: string) => void;
  /** A row of the score clicked: it is in focus, and a section's row plays that section, looped. */
  focusRow: (section: string) => void;
  /** Sets the style of the section in focus. */
  pickStyle: (id: string) => void;
  /** A row's menu: its section in focus, with this style. */
  pickStyleFor: (section: string, id: string) => void;
  /** A section's row back to the default's style. */
  asDefault: (section: string) => void;
  /** One option of the style the row in focus plays (its own, else the default's), by its dotted name; the card's default takes it out. */
  setOption: (path: string, value: unknown) => void;
  /** Options back to the card's defaults: those named, or all. */
  resetOptions: (paths?: string[]) => void;
  /** A look or a link's score laid on the page, with its dark or light: Default in focus, and it plays. */
  layScore: (score: TypeScore, picture?: PictureMode) => void;
  /** "Start fresh": an empty score in place of the one loaded from the project (the file is untouched). */
  startFresh: () => void;
  /** After a save: what is on disk now, and the look it saved. */
  typeSaved: (seen: TypeSeen, left: PageLook) => void;
  /** "Load the saved one": the project's type.json, as last read, in place of the score kept on a re-pick. */
  loadSaved: () => void;
  /** Each style plays its own sample lines, silent, on the plain backdrop. */
  pickSample: () => void;
  /** A project of the workspace: its manifest, its song and its picture. Never writes to it. */
  pickProject: (slug: string) => Promise<void>;
  /** A transcript file and its audio (none: the words play without sound). Not a transcript: says so, the pick stays. */
  pickFile: (transcript: File, audio: File | null) => Promise<void>;
  /** A Cloud Library song, read and checked by the song dialog (library-song-store.ts): its links are held in memory only. */
  pickLibrary: (song: LibrarySong) => Promise<void>;
  /** The Library song on the page with new links to the same files: it plays on from where it was. Null: silent, on the plain backdrop. */
  resound: (at: { space: string; ref: string }, links: { sound: string | null; picture: string | null; length: number | null } | null) => void;
  /** The site's "Open my workspace": the folder opened last (in this page or the Remotion editor), else a new pick. */
  openWorkspace: (another?: boolean) => Promise<void>;
  /** "Open a folder" of transcripts. */
  openSongFolder: () => Promise<void>;
  /** A song of the opened folder. */
  pickSong: (song: SongEntry) => Promise<void>;
  /** One of the picture's choices; null puts back the project's own (or, for a transcript file, no picture). */
  setPicture: (path: string | null) => void;
  setPictureMode: (mode: PictureMode) => void;
  /** A picture for a transcript file, shown only in this page, never written. */
  addPicture: (file: File) => void;
  /** Asks the player to jump to `t` seconds. */
  jumpTo: (t: number) => void;
  /**
   * Brings the big player up to date: compiles its preview again only when what it is compiled from
   * changed (the engine, the pick, the picture, the sound, a file on disk), then loads the score's
   * styles. Only the newest call lands; a failed newest leaves what was playing.
   */
  refreshPlayer: () => Promise<void>;
  /** "Try again" after a compile that failed. */
  recompile: () => void;
  /** A style threw while it drew. */
  styleFailed: (message: string) => void;
  /** "Back to <the last style that played>" (or "Clear this style"). */
  backToPlayed: () => void;
  /** On `next dev`: a changed file of the styles' code compiles the preview again. */
  checkDisk: () => Promise<void>;
};

/** The cards' preview: small, on a plain dark backdrop, silent. Each card gives it its own style. */
const CARDS_INPUT: PreviewInputJson = { id: 'cards', width: 480, height: 270, fps: 30, picture: 'dark', score: { default: 'kinetic' }, audio: false };

/** The cards' preview compiles once a page load, failed or not. */
let cardsLoading = false;

/** Only the newest of the big player's loads (a compile, a score's styles) lands. */
const playerLoads = latest<{ stage: Stage; showing: Showing; score: TypeScore }>();
/** The compile running, by what it compiles: a load started meanwhile for the same thing waits on it. */
let compiling: { key: string; promise: Promise<Stage> } | null = null;
/** Grows when a file on disk changed, or after a failed compile's "Try again": both compile again. */
let filesVersion = 0;
/** How many times the big preview compiled, for a check in the browser. */
let compiles = 0;
/** Loads of the big player running. */
let loadsRunning = 0;
/** What the player tells a check in the browser (window.__typokinetics.player()); set by the player. */
let playerProbe: (() => unknown) | null = null;
export const setPlayerProbe = (probe: (() => unknown) | null) => {
  playerProbe = probe;
};
/** What the song dialog tells a check in the browser (window.__typokinetics.librarySong()); set by use-library-song.ts. */
let librarySongProbe: (() => unknown) | null = null;
export const setLibrarySongProbe = (probe: () => unknown) => {
  librarySongProbe = probe;
};
/** What the References tab tells a check in the browser (window.__typokinetics.references()); set by references-store.ts. */
let referencesProbe: (() => unknown) | null = null;
export const setReferencesProbe = (probe: () => unknown) => {
  referencesProbe = probe;
};

/** A compile that failed (not a style): its message, and "Try again". */
class CompileFailed extends Error {}

/** An object's number, for a key that changes when the object does. */
let nextId = 0;
const numbered = new WeakMap<object, number>();
const numberOf = (o: object | null) => {
  if (!o) return 0;
  if (!numbered.has(o)) numbered.set(o, ++nextId);
  return numbered.get(o)!;
};

/** What the big player would be compiled from now; null when nothing can play (no engine, or no style picked). */
const playerTarget = (s: State) => {
  if (!s.engine || !styleOf(s.score.default)) return null;
  const sample = s.picked.kind === 'sample';
  const sound = !sample && !!s.song?.audioUrl;
  const frame = sample ? PLAIN_FRAME : s.frame;
  const input: PreviewInputJson = {
    id: 'player',
    ...frame,
    ...(!sample && s.picture.cover && { cover: s.picture.cover }),
    ...(!sample && s.picture.subject && { subject: s.picture.subject }),
    picture: s.picture.mode,
    // the score arrives as prop edits; this one only lets the project compile
    score: { default: 'kinetic' },
    ...(!sound && { audio: false as const }),
  };
  // a project picked is compiled over its own files, so its pictures resolve to the URLs its card uses
  const source = !sample && s.pickSource ? withEngine(s.engine, s.pickSource) : s.engine;
  const key = JSON.stringify({ engine: numberOf(s.engine), pick: numberOf(s.pickSource), landed: s.landed, files: filesVersion, input });
  const durationInFrames = sample ? 1 : Math.max(1, framesOf(s.song?.duration ?? 0, frame.fps));
  return { key, input, source, sound, sample, manifest: sample ? null : s.manifest, durationInFrames, landed: s.landed };
};

/** Sample lines and transcript files play in a 1920 × 1080 frame at 30 fps. */
export const PLAIN_FRAME: Frame = { width: 1920, height: 1080, fps: 30 };

export const SAMPLE_NOTE = 'Each style plays its own sample lines, silent, on a plain dark backdrop.';
export const NOT_TRANSCRIPT = "This isn't a transcript file (.transcript.json).";
const plainNote = (mode: PictureMode) => `No picture: a plain ${mode} backdrop.`;
const noAudioNote = 'No audio file: the words play without sound.';
const plainPicture = (mode: PictureMode, note = plainNote(mode)): Picture => ({ mode, note, choices: [], chosen: null, thumb: null });

/** A pick, ready to land: the state it sets. */
type Landing = Pick<State, 'picked' | 'manifest' | 'song' | 'frame' | 'picture' | 'pickSource'> & { folderSong?: string; typeSeen?: TypeSeen };
/** How many picks of any kind have started: a Library pick still loading lets go when one starts after it. */
let started = 0;
export const picksStarted = () => started;

/** Only the newest pick lands: a slow earlier one never overwrites it. */
const picks = latest<Landing>();
/** Blob URLs the page made for the pick on screen (its audio, a picture added to it): revoked when replaced. */
let blobs: string[] = [];
/** The folder view the pick on screen reads its project through: released when another pick lands. */
let landedView: FolderSource | null = null;
/** A project's own picture, put back by setPicture(null). */
let projectOwn: Picture | null = null;
/** A project the link names, opened once the site's workspace is. */
let linkProject: string | null = null;
/** The style the link names with a project: laid as the default over a score loaded from the project, once. */
let linkStyle: { slug: string; id: string } | null = null;
const revoke = (urls: string[]) => urls.forEach(url => URL.revokeObjectURL(url));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A path under the project, as a person reads it: input/cover.png. */
const inProject = (path: string) => path.split('/').slice(1).join('/');

/** An audio file's length, read by an <audio> element, which is let go of once it has answered. */
export const audioLength = async (url: string): Promise<number> => {
  const audio = new Audio();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<number>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timed out')), 15_000);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () =>
        Number.isFinite(audio.duration) && audio.duration > 0 ? resolve(audio.duration) : reject(new Error('no length'));
      audio.onerror = () => reject(new Error("can't be played"));
      audio.src = url;
    });
  } finally {
    clearTimeout(timer);
    audio.onloadedmetadata = null;
    audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
  }
};

/**
 * A project's own view of a folder: FolderSource.prepare() keeps one map of a project's files (blob
 * URLs) and lets the last one go when it maps another, so each project pick maps its files into a view
 * of its own. A pick that fails or is overtaken releases its view; the one on screen keeps its URLs
 * until another pick lands. The repo's source needs no map.
 */
const viewOf = (source: ProjectSource): ProjectSource =>
  source instanceof FolderSource ? new FolderSource(source.root, source.picked, source.engine) : source;

const folderPickerHere = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

const writeLink = (s: Pick<State, 'filters' | 'score' | 'picked'>) => {
  const query = linkWith(window.location.search, {
    filters: s.filters,
    style: styleOf(s.score.default)?.id ?? null,
    project: s.picked.kind === 'project' ? s.picked.slug : null,
  });
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
};

const seconds = (value: string | null): number | null => {
  const n = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export const useTypokinetics = create<State>((set, get) => ({
  engine: null,
  engineFrom: REPO_AVAILABLE ? 'repo' : 'site',
  workspace: null,
  picked: { kind: 'sample', styleId: NO_STYLE },
  manifest: null,
  song: null,
  frame: PLAIN_FRAME,
  picture: plainPicture('dark', SAMPLE_NOTE),
  picking: false,
  pickError: null,
  songFolder: null,
  folderSong: null,
  landed: 0,
  pickSource: null,
  time: 0,
  seek: null,
  score: { default: NO_STYLE },
  focus: 'default',
  region: null,
  typeFile: null,
  typeNote: null,
  typeLeft: null,
  pictureGiven: 'dark',
  preview: null,
  stage: null,
  showing: null,
  loadingStyle: null,
  styleError: null,
  cue: 0,
  cards: null,
  cardsError: null,
  played: { default: NO_STYLE },
  lastPlayed: { default: NO_STYLE },
  phase: 'idle',
  error: null,
  filters: {},
  linkAt: null,
  linkLook: null,
  linkScore: null,
  linkPath: null,

  init: async link => {
    if (get().phase !== 'idle') return;
    if (REPO_AVAILABLE) {
      // lets a check in the browser read and set the page's state
      (window as unknown as { __typokinetics?: object }).__typokinetics = {
        store: useTypokinetics,
        live: liveCounts,
        player: () => ({ frame: 0, playing: false, durationInFrames: 0, style: null, ...(playerProbe?.() as object | undefined), compiled: compiles }),
        // the picked project's type.json as the page last read or wrote it: { slug, text, file }, or null
        typeFile: () => {
          const s = useTypokinetics.getState();
          return s.picked.kind === 'project' && s.typeFile?.slug === s.picked.slug ? s.typeFile : null;
        },
        // the saved looks: what was listed, what is applied, the last error
        looks: () => link?.probe() ?? null,
        // the references: how many are loaded, the filter, whether the study folder is open, the sheets shown
        references: () => referencesProbe?.() ?? null,
        // the Library song dialog: what it listed, what is picked, its problems (never a link)
        librarySong: () => librarySongProbe?.() ?? null,
      };
    }
    const params = new URLSearchParams(window.location.search);
    // someone else's text: a style only when it is a style's id, a project only when it is one plain folder name
    const style = linkedStyle(params.get('style')) ?? NO_STYLE;
    const project = linkedProject(params.get('project'));
    const path = params.get('path');
    const song = params.get('song');
    // a score the link brings (?s=, or ?look= once read) is the page's from the start, over ?style=
    const score = link?.score ?? { default: style };
    const picked: Picked = project
      ? { kind: 'project', slug: project }
      : path && song
        ? { kind: 'file', name: song }
        : { kind: 'sample', styleId: styleOf(score.default)?.id ?? NO_STYLE };
    const fromRepo = REPO_AVAILABLE && params.get('engine') !== 'site';
    linkStyle = project && style ? { slug: project, id: style } : null;
    set({
      phase: 'loading',
      filters: readFilters(params),
      score,
      picked,
      // the link's project, when it lands, keeps the link's score and offers its own saved one (typeLanding's keep path)
      ...(project && link?.wants && { typeFile: { slug: project, text: null, file: null }, typeLeft: lookOf({ default: NO_STYLE }, null, 'dark') }),
      linkAt: seconds(params.get('at')),
      linkLook: params.get('look'),
      linkScore: params.get('s'),
      linkPath: path,
      engineFrom: fromRepo ? 'repo' : 'site',
    });
    // what the link names to play: a project once the workspace is known, a folder by its path on `next dev`
    const pickLinked = () => {
      if (project)
        void (link?.ready ?? Promise.resolve()).then(() => {
          // a look the link named that didn't open: the project lands as on any first visit
          if (link?.wants && !link.held() && get().landed === 0) set({ typeFile: null, typeLeft: null });
          return get().pickProject(project);
        });
      else if (path) void openLinkedFolder(path, song);
    };
    if (fromRepo) {
      // on `next dev` a person's projects are the repo's too
      set({ engine: repoSource, workspace: repoSource, phase: 'ready' });
      void get().loadCards();
      pickLinked();
      return;
    }
    const index = await loadEngineIndex();
    if (index) {
      set({ engine: hostedSource(index), phase: 'ready' });
      void get().loadCards();
    } else set({ engine: null, phase: 'error', error: NO_ENGINE });
    pickLinked();
  },

  loadCards: async () => {
    const { engine } = get();
    if (!engine || cardsLoading || get().cards) return;
    cardsLoading = true;
    try {
      const cards = await compilePreview(engine, CARDS_INPUT);
      set({ cards, cardsError: null });
    } catch (e) {
      set({ cards: null, cardsError: e instanceof Error ? e.message : String(e) });
    }
  },

  setFilters: filters => {
    set({ filters });
    writeLink(get());
  },

  setFocus: section => set({ focus: section }),

  focusRow: section => set(s => ({ focus: section, ...(section !== 'default' && { cue: s.cue + 1 }) })),

  pickStyle: id => {
    const { score, focus, picked } = get();
    let next = setStyle(score, focus, id);
    // the default always has a style once one is picked: a section's alone can't play
    const noDefault = !styleOf(next.default);
    if (noDefault) next = setStyle(next, 'default', id);
    // sample lines are the default style's own; the player plays the section in focus from its start
    set(s => ({
      score: next,
      cue: s.cue + 1,
      ...((focus === 'default' || noDefault) && picked.kind === 'sample' && { picked: { kind: 'sample' as const, styleId: id } }),
    }));
    if (focus === 'default' || noDefault) writeLink(get());
  },

  pickStyleFor: (section, id) => {
    set({ focus: section });
    get().pickStyle(id);
  },

  asDefault: section => {
    if (section === 'default') return;
    set(s => ({ score: setStyle(s.score, section, null), focus: section }));
  },

  setOption: (path, value) => {
    const { score, focus } = get();
    const section = optionsSection(score, focus);
    const card = cardOf(styleOf(score[section])?.id ?? '');
    if (card) set({ score: changeOption(score, section, card, path, value) });
  },

  resetOptions: paths => {
    const { score, focus } = get();
    const section = optionsSection(score, focus);
    const all = paths ?? (cardOf(styleOf(score[section])?.id ?? '')?.options ?? []).map(o => o.name);
    set({ score: all.reduce((next, path) => unsetOption(next, section, path), score) });
  },

  layScore: (score, picture) => {
    set(s => ({
      score,
      focus: 'default',
      cue: s.cue + 1,
      ...(picture && picture !== s.picture.mode && { picture: { ...s.picture, mode: picture } }),
      ...(s.picked.kind === 'sample' && { picked: { kind: 'sample' as const, styleId: styleOf(score.default)?.id ?? NO_STYLE } }),
    }));
    writeLink(get());
  },

  startFresh: () => {
    set({ score: { default: NO_STYLE }, focus: 'default', region: null, typeNote: null });
    writeLink(get());
  },

  typeSaved: (seen, left) => set({ typeFile: seen, typeNote: null, typeLeft: left }),

  loadSaved: () => {
    const { typeFile, picked, picture } = get();
    if (!typeFile?.file || picked.kind !== 'project' || picked.slug !== typeFile.slug) return;
    set(loadedFrom(typeFile.file, picture));
    writeLink(get());
  },

  pickSample: () => {
    void landPick(async () => ({
      picked: { kind: 'sample', styleId: styleOf(get().score.default)?.id ?? NO_STYLE },
      manifest: null,
      song: null,
      frame: PLAIN_FRAME,
      picture: plainPicture('dark', SAMPLE_NOTE),
      pickSource: null,
    }));
  },

  pickProject: async slug => {
    const { workspace, engine } = get();
    if (!workspace) {
      // on the site: opened once the person opens their workspace
      linkProject = slug;
      set({ pickError: `Open your workspace to play ${slug}.` });
      return;
    }
    linkProject = null;
    await landPick(async keep => {
      // the manifest first, read with no file map: a project that can't be picked touches nothing
      const path = `projects/${slug}/manifest.json`;
      // its saved score too, read in the same turn, so it lands with this pick or not at all
      const read = await workspace.readTexts([path, typePath(slug)]);
      const text = read[path];
      const typeText = read[typePath(slug)] ?? null;
      if (text == null) throw new Error(`This project isn't prepared yet. Run mm prepare ${slug} first.`);
      let raw: LyricManifest;
      try {
        raw = JSON.parse(text) as LyricManifest;
      } catch {
        throw new Error(`This project's words can't be read. Run mm prepare ${slug} again.`);
      }
      if (!Array.isArray(raw.lyrics) || !raw.audio) throw new Error(`This project's words can't be read. Run mm prepare ${slug} again.`);

      const view = keep.view(viewOf(workspace));
      await view.prepare?.(slug);
      // the song file may have been moved off this computer: check it is there before playing it
      const media = view.listMedia
        ? await view.listMedia(slug).catch(() => [])
        : (await view.listFiles(slug)).map(f => ({ path: f.path.replace(/^projects\//, ''), kind: null }));
      const paths = media.map(m => m.path);
      const hasAudio = audioPresent(raw, paths);
      const manifest = playable(raw, p => view.assetUrl(p), hasAudio);
      const place = { slug, assets: manifest.assets, assetUrl: (p: string) => view.assetUrl(p) };

      // the project's own picture, from its own video compiled over the page's engine
      let frame = PLAIN_FRAME;
      let own: ReturnType<typeof pictureOf> = {};
      let opened = false;
      try {
        if (!engine) throw new Error('no engine');
        const compiled = await compileProject(withEngine(engine, view), slug);
        frame = { width: compiled.project.width, height: compiled.project.height, fps: compiled.project.fps };
        own = pictureOf(compiled.project);
        opened = true;
      } catch {
        // an old project, or a package this page lacks: its words still play, with a picture of it
      }
      const images = media.filter(m => m.kind === 'image' || /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(m.path));
      const choices = images.map(m => ({ path: m.path, url: view.assetUrl(m.path) }));
      const fallback = fallbackPicture(paths);
      let picture: Picture;
      if (own.cover || own.subject) {
        const note = own.cover && own.subject ? "The project's own picture and cut-out." : own.cover ? "The project's own picture." : "The project's own cut-out, on a plain dark backdrop.";
        const subjectImage = typeof own.subject?.image === 'string' ? own.subject.image : null;
        const thumb = coverThumb(own.cover, place) ?? (subjectImage ? imageUrl(subjectImage, place) : null);
        picture = { ...own, mode: 'dark', note, choices, chosen: null, thumb };
      } else if (fallback) {
        const why = opened ? "The project's video has no picture" : "The project's video didn't open here";
        const url = view.assetUrl(fallback);
        picture = { cover: { image: url }, mode: 'dark', note: `${why}, so this is its cover image (${inProject(fallback)}).`, choices, chosen: fallback, thumb: url };
      } else {
        const note = opened ? 'No picture found: a plain dark backdrop.' : "The project's video didn't open here, and it has no cover image: a plain dark backdrop.";
        picture = { mode: 'dark', note, choices, chosen: null, thumb: null };
      }
      return {
        picked: { kind: 'project', slug },
        manifest,
        song: {
          title: raw.title || slug,
          ...(raw.artist && { artist: raw.artist }),
          duration: raw.audio.duration,
          audioUrl: hasAudio ? manifest.audio.src : null,
          ...(!hasAudio && { audioNote: `The song file isn't on this computer (${inProject(String(raw.audio.src ?? '').replace(/^\/+/, '')) || 'none named'}). The words play without sound.` }),
        },
        frame,
        picture,
        pickSource: view,
        typeSeen: { slug, text: typeText, file: parseTypeFile(typeText) },
      };
    });
  },

  pickFile: async (transcript, audio) => {
    // in line before reading anything: a slow read never lands over a later pick
    await landPick(keep => fileLanding(transcript, audio, keep));
  },

  pickLibrary: async song => {
    await landPick(async () => libraryLanding(song));
  },

  resound: (at, links) => {
    const { picked, manifest, song, picture } = get();
    if (picked.kind !== 'library' || picked.space !== at.space || picked.ref !== at.ref || !manifest || !song) return;
    const sound = links?.sound ?? null;
    const duration = sound && links?.length ? lastEnd(manifest.lyrics, links.length) : song.duration;
    // a compile of its own, so the player takes the new links and is put back where it was (the pick stays the same)
    filesVersion++;
    set({
      manifest: { ...manifest, audio: { src: sound ?? '', duration } },
      song: { title: song.title, duration, audioUrl: sound, ...(!sound && { audioNote: links ? (song.audioNote ?? noAudioNote) : NO_SOUND }) },
      // none: the files couldn't be loaded, so the plain backdrop
      ...(links?.picture ? { picture: { ...picture, cover: { image: links.picture }, thumb: links.picture, note: ARTWORK_NOTE } } : !links && { picture: plainPicture(picture.mode) }),
    });
  },

  openWorkspace: async (another = false) => {
    if (!folderPickerHere()) {
      set({ pickError: 'Opening your workspace needs Chrome or Edge.' });
      return;
    }
    try {
      let handle: FileSystemDirectoryHandle | null = null;
      if (!another) {
        // a folder opened before, here or in the Remotion editor, needs only Chrome's one click
        const [last] = await loadFolders().catch(() => []);
        if (last && (await requestRead(last.handle)) === 'granted') handle = last.handle;
      }
      // read only: write access is asked for with the first "Save to project"
      handle ??= await pickDirectory('read');
      if ((await requestRead(handle)) !== 'granted') {
        set({ pickError: 'The page needs access to the folder to read your projects.' });
        return;
      }
      const found = await studioFolders(handle, await rememberedEngine(handle)).catch(() => null);
      if (!found) {
        set({ pickError: `"${handle.name}" has no projects folder. Pick your workspace (~/MediaMake).` });
        return;
      }
      // the projects are all the page needs: the styles' code is the page's own
      const source = 'workspace' in found ? new FolderSource(found.workspace, handle) : new FolderSource(found.root, handle, found.engine);
      await rememberFolder(handle).catch(() => null);
      // the folder opened before keeps its files: the project playing may still be one of them
      set({ workspace: source, pickError: null });
      if (linkProject) await get().pickProject(linkProject);
    } catch (e) {
      if (!isAbortError(e)) set({ pickError: `Couldn't open the folder: ${message(e)}` });
    }
  },

  openSongFolder: async () => {
    try {
      const handle = await pickFolder(undefined, 'read');
      await openFolderOfSongs(handle, handle.name);
    } catch (e) {
      if (!isAbortError(e)) set({ pickError: `Couldn't open the folder: ${message(e)}` });
    }
  },

  pickSong: async entry => {
    const folder = get().songFolder;
    if (!folder) return;
    await landPick(async keep => {
      const dir = entry.folder ? await getSubdir(folder.handle, entry.folder, false) : folder.handle;
      const transcript = dir && (await readFileIn(dir, entry.transcript));
      if (!dir || !transcript) throw new Error(`${entry.transcript} isn't in the folder any more.`);
      const audio = entry.audio ? await readFileIn(dir, entry.audio) : null;
      return { ...(await fileLanding(transcript, audio, keep)), folderSong: entry.id };
    });
  },

  setPicture: path => {
    const { picked, picture } = get();
    if (path === null) {
      if (picked.kind === 'project' && projectOwn) set({ picture: { ...projectOwn, mode: picture.mode } });
      else if (picked.kind === 'file') {
        revoke(picture.choices.map(c => c.url));
        blobs = blobs.filter(url => !picture.choices.some(c => c.url === url));
        set({ picture: plainPicture(picture.mode) });
      }
      return;
    }
    const choice = picture.choices.find(c => c.path === path);
    if (!choice) return;
    const name = picked.kind === 'project' ? inProject(path) : path;
    // another picture of the project: the cut-out belongs to its own, so it goes
    set({ picture: { ...picture, cover: { image: choice.url }, subject: undefined, chosen: path, note: `Your pick: ${name}.`, thumb: choice.url } });
  },

  setPictureMode: mode => {
    const { picture } = get();
    const plain = !picture.cover && !picture.subject;
    const kind = get().picked.kind;
    set({ picture: { ...picture, mode, ...(plain && (kind === 'file' || kind === 'library') && { note: plainNote(mode) }) } });
  },

  addPicture: file => {
    const { picked, picture } = get();
    if (picked.kind !== 'file') return;
    const url = URL.createObjectURL(file);
    // the picture added before goes
    revoke(picture.choices.map(c => c.url));
    blobs = [...blobs.filter(b => !picture.choices.some(c => c.url === b)), url];
    set({
      picture: { mode: picture.mode, cover: { image: url }, choices: [{ path: file.name, url }], chosen: file.name, note: `Your picture (${file.name}), shown only on this page.`, thumb: url },
    });
  },

  jumpTo: t => set(s => ({ time: t, seek: { t, n: (s.seek?.n ?? 0) + 1 } })),

  refreshPlayer: async () => {
    const s = get();
    const target = playerTarget(s);
    if (!target) {
      // nothing to play: a load still running is overtaken (it lands nothing), and what was compiled is kept for the next pick
      void playerLoads.run(() => Promise.reject(new Error('nothing to play'))).catch(() => undefined);
      set({ showing: null, loadingStyle: null, styleError: null });
      return;
    }
    const score = s.score;
    const toShow = target.sample ? sampleScore(score, s.focus) : score;
    const restaged = s.stage?.key !== target.key;
    // already showing it, with nothing newer loading: nothing to do
    if (!restaged && !loadsRunning && s.showing && JSON.stringify(s.showing.score) === JSON.stringify(toShow)) return;
    const shown = styleOf(toShow[s.focus] ?? toShow.default)?.id ?? null;
    set({ ...(restaged ? { phase: 'loading' as const, error: null } : {}), loadingStyle: restaged ? null : shown });
    loadsRunning++;
    try {
      const out = await playerLoads.run(async () => {
        let stage: Stage;
        try {
          stage = restaged ? await compileStage(target) : s.stage!;
        } catch (e) {
          throw new CompileFailed(message(e));
        }
        let sample: Showing['sample'] = null;
        let lines = (stage.manifest?.lyrics ?? []) as Line[];
        if (target.sample) {
          const id = styleOf(toShow.default)!.id;
          lines = await sampleLines(s.engine!, id);
          const fps = stage.preview.fps;
          const end = Math.max(0, ...lines.map(l => l.end));
          sample = {
            manifest: bareManifest({ slug: `sample-${id}`, title: cardOf(id)?.name ?? id, lines, duration: end, audio: '' }),
            durationInFrames: cardDuration(lines, fps),
          };
        }
        await stage.preview.loadStyles(stage.preview.shelf.styleIds(toShow, lines));
        return { stage, showing: { score: toShow, sample }, score };
      });
      if ('stale' in out) return;
      const { stage, showing } = out.value;
      set(now => {
        const moved = JSON.stringify(now.played) !== JSON.stringify(out.value.score);
        return {
          stage,
          preview: stage.preview,
          phase: 'ready',
          error: null,
          showing,
          loadingStyle: null,
          styleError: null,
          ...(moved && { played: out.value.score, lastPlayed: now.played }),
        };
      });
    } catch (e) {
      if (e instanceof CompileFailed) set({ phase: 'error', error: e.message, loadingStyle: null });
      else set(now => ({ loadingStyle: null, styleError: { message: message(e), back: now.played } }));
    } finally {
      loadsRunning--;
    }
  },

  recompile: () => {
    filesVersion++;
    void get().refreshPlayer();
  },

  styleFailed: msg => {
    if (get().styleError) return;
    // a Library song's links are never shown nor kept
    const shown = get().picked.kind === 'library' ? withoutLinks(msg) : msg;
    set(s => ({ styleError: { message: shown || 'It stopped with an error.', back: s.lastPlayed } }));
  },

  backToPlayed: () => {
    const { styleError, picked } = get();
    if (!styleError) return;
    const back = styleError.back;
    const id = styleOf(back.default)?.id ?? NO_STYLE;
    set({ score: back, played: back, styleError: null, ...(picked.kind === 'sample' && { picked: { kind: 'sample', styleId: id } }) });
    writeLink(get());
  },

  checkDisk: async () => {
    if (get().engineFrom !== 'repo') return;
    await checkStyleCode();
  },
}));

/**
 * The styles' code against what the playing preview was compiled from: one check at a time, none while
 * the player loads, and a recompile it starts is waited for (lib/typokinetics/disk-watch.ts).
 */
const checkStyleCode = diskWatch({
  compiled: () => useTypokinetics.getState().stage?.preview.files ?? null,
  compiling: () => loadsRunning > 0,
  list: async () => {
    const stage = useTypokinetics.getState().stage;
    return stage ? stage.source.listFiles(PREVIEW_SLUG).catch(() => null) : null;
  },
  recompile: () => {
    filesVersion++;
    return useTypokinetics.getState().refreshPlayer();
  },
});

/** Compiles the big player's preview for `target`; a load started meanwhile for the same thing waits on this one. */
function compileStage(target: NonNullable<ReturnType<typeof playerTarget>>): Promise<Stage> {
  if (compiling?.key === target.key) return compiling.promise;
  const promise = compilePreview(target.source, target.input).then(preview => {
    compiles++;
    return {
      preview,
      manifest: target.manifest,
      durationInFrames: target.durationInFrames,
      sound: target.sound,
      landed: target.landed,
      source: target.source,
      key: target.key,
    };
  });
  const mine = { key: target.key, promise };
  compiling = mine;
  // done or failed, the next load for the same thing compiles again only if this one failed
  promise.then(
    () => undefined,
    () => {
      if (compiling === mine) compiling = null;
    },
  );
  return promise;
}

/** What a pick's job makes that must be let go of if the pick doesn't land: blob URLs, a folder view. */
type Keep = { blob: (blob: Blob) => string; view: (source: ProjectSource) => ProjectSource };

/**
 * Runs a pick: only the newest lands. Its place in line is taken before anything is awaited. What the job
 * made (`keep`) is its own: released if it fails or a newer pick overtakes it; what the pick it replaces
 * made is released when it lands.
 */
function landPick(job: (keep: Keep) => Promise<Landing>): Promise<void> {
  const mine: string[] = [];
  let view: FolderSource | null = null;
  const keep: Keep = {
    blob: blob => {
      const url = URL.createObjectURL(blob);
      mine.push(url);
      return url;
    },
    view: source => {
      if (source instanceof FolderSource) view = source;
      return source;
    },
  };
  const release = () => {
    revoke(mine);
    view?.dispose();
  };
  started++;
  useTypokinetics.setState({ picking: true, pickError: null });
  // run() takes the ticket now, synchronously
  const running = picks.run(() => job(keep));
  return running.then(
    out => {
      if ('stale' in out) return release();
      revoke(blobs);
      blobs = mine;
      // the view on screen lets its files go a little later, after the player has moved to the new ones
      const previous = landedView;
      if (previous && previous !== view) setTimeout(() => previous.dispose(), 10_000);
      landedView = view;
      projectOwn = out.value.picked.kind === 'project' ? out.value.picture : null;
      const { typeSeen, ...landing } = out.value;
      const typed = typeLanding(useTypokinetics.getState(), landing, typeSeen);
      useTypokinetics.setState(s => ({
        ...landing,
        ...typed,
        folderSong: out.value.folderSong ?? null,
        landed: s.landed + 1,
        // a section the new song lacks is no longer in focus (its style stays in the score, for going back)
        focus: focusAfter(s, out.value),
        picking: false,
        pickError: null,
        time: 0,
        seek: null,
      }));
      writeLink(useTypokinetics.getState());
    },
    e => {
      release();
      useTypokinetics.setState({ picking: false, pickError: message(e) });
    },
  );
}

/** The section whose style the options change: the row in focus when it has a style of its own, else the default. */
export const optionsSection = (score: TypeScore, focus: string): string => (styleOf(score[focus]) ? focus : 'default');

const cards = () => shelf?.styles ?? [];

/** The page's look as type.json keeps it, its score tidy. */
const lookOf = (score: TypeScore, region: Region | null, picture: PictureMode): PageLook => ({ score: tidy(score, cards()), region, picture });

/** A type.json's score, region and picture laid on the page, with the line that says so; what it leaves is the page's new starting look. */
const loadedFrom = (file: TypeFile, picture: Picture, score: TypeScore = file.score): Partial<State> => {
  const mode = file.picture ?? picture.mode;
  return {
    score,
    region: file.region ?? null,
    ...(mode !== picture.mode && { picture: { ...picture, mode } }),
    typeNote: { kind: 'loaded', savedAt: file.savedAt },
    typeLeft: lookOf(score, file.region ?? null, mode),
  };
};

/**
 * What a landing pick sets of the score (lib/typokinetics/type-file.ts landingChoice). A project that
 * hasn't landed in this visit (the link's, or another one) loads its type.json when it can be read, and
 * the link's style is laid on it as the default, once. A project picked again keeps the page as it is
 * when the person changed it since that landing or the last save (with "Load the saved one"), changes
 * nothing when neither the page nor the file changed, and loads a file changed on disk. Its file is read
 * again either way, so a save compares with it. Any other pick keeps the score and lets go of the last
 * project's region.
 */
function typeLanding(prev: State, landing: Landing, seen: TypeSeen | undefined): Partial<State> {
  const given = landing.picture.mode;
  const fromLink = linkStyle && landing.picked.kind === 'project' && landing.picked.slug === linkStyle.slug ? linkStyle.id : null;
  if (landing.picked.kind === 'project') linkStyle = null;
  if (!seen) return { typeFile: null, typeLeft: null, region: null, pictureGiven: given, typeNote: null };
  // a TypeSeen with no text still means "landed, with no file"
  const landedBefore = prev.typeFile?.slug === seen.slug;
  const choice = landingChoice({
    landedBefore,
    page: { score: prev.score, region: prev.region, picture: prev.picture.mode },
    left: prev.typeLeft,
    tracked: prev.typeFile?.text ?? null,
    text: seen.text,
    file: seen.file,
    cards: cards(),
  });
  if (choice === 'load') {
    const score = !landedBefore && fromLink ? setStyle(seen.file!.score, 'default', fromLink) : seen.file!.score;
    return { typeFile: seen, pictureGiven: given, ...loadedFrom(seen.file!, landing.picture, score) };
  }
  if (!landedBefore) {
    // a first landing with no file (or one that can't be read): the page's score, this project's picture
    return {
      typeFile: seen,
      region: null,
      pictureGiven: given,
      typeNote: choice === 'unreadable' ? { kind: 'unreadable' } : null,
      typeLeft: lookOf(prev.score, null, given),
    };
  }
  // landed before: the page stays as it is
  return {
    typeFile: seen,
    region: prev.region,
    pictureGiven: prev.pictureGiven,
    picture: { ...landing.picture, mode: prev.picture.mode },
    typeLeft: prev.typeLeft,
    typeNote:
      choice === 'keep' ? { kind: 'kept', savedAt: seen.file!.savedAt } : choice === 'stay' ? prev.typeNote : choice === 'unreadable' ? { kind: 'unreadable' } : null,
  };
}

/** The shelf's baseLabel rule in short, for before any preview has compiled. */
const plainBase = (label: string) => label.trim().toLowerCase().replace(/-\d+$/, '');
/** The shelf's baseLabel, from a compiled preview (the same function each time, so a selector can return it). */
export const baseOf = (s: Pick<State, 'cards' | 'preview'>): ((label: string) => string) => s.cards?.shelf.baseLabel ?? s.preview?.shelf.baseLabel ?? plainBase;

/** The focus once a pick lands: sample lines have no sections; a song keeps a section it has. */
function focusAfter(s: State, landing: Landing): string {
  if (landing.picked.kind === 'sample' || !landing.manifest) return 'default';
  return keepFocus(s.focus, songLabels(landing.manifest.sections ?? [], landing.manifest.lyrics as Line[], baseOf(s)));
}

/** A transcript file and its audio, ready to land: not a transcript throws, and the pick on screen stays. */
async function fileLanding(transcript: File, audio: File | null, keep: Keep): Promise<Landing> {
  const doc = parseTranscript(await transcript.text().catch(() => ''));
  if (!doc) throw new Error(NOT_TRANSCRIPT);
  const lines = linesFromTranscript(doc);
  if (!lines.length) throw new Error('This transcript has no words.');
  const title = songNameOf(transcript.name);
  const end = lastEnd(lines);
  let audioUrl: string | null = null;
  let duration = end + 2;
  let audioNote: string | undefined = noAudioNote;
  if (audio) {
    const url = keep.blob(audio);
    try {
      duration = Math.max(await audioLength(url), end);
      audioUrl = url;
      audioNote = undefined;
    } catch {
      audioNote = `${audio.name} can't be played here: the words play without sound.`;
    }
  }
  return {
    picked: { kind: 'file', name: title },
    manifest: bareManifest({ slug: 'transcript', title, lines, duration, audio: audioUrl ?? '' }),
    song: { title, duration, audioUrl, ...(audioNote && { audioNote }) },
    frame: PLAIN_FRAME,
    picture: plainPicture('dark'),
    pickSource: null,
  };
}

const ARTWORK_NOTE = "The song's release artwork, from the Library.";

/** A Library song, ready to land: its words, its sound and its release artwork, all as the dialog checked them. */
function libraryLanding(song: LibrarySong): Landing {
  return {
    picked: { kind: 'library', space: song.space, ref: song.ref },
    manifest: bareManifest({ slug: 'library-song', title: song.title, lines: song.lines, duration: song.duration, audio: song.sound ?? '' }),
    song: { title: song.title, duration: song.duration, audioUrl: song.sound, ...(!song.sound && { audioNote: song.soundNote ?? noAudioNote }) },
    frame: PLAIN_FRAME,
    picture: song.picture
      ? { cover: { image: song.picture }, mode: 'dark', note: ARTWORK_NOTE, choices: [], chosen: null, thumb: song.picture }
      : plainPicture('dark'),
    pickSource: null,
  };
}

/** A folder of transcripts: its songs, each with whether its audio is beside it. */
async function openFolderOfSongs(handle: FileSystemDirectoryHandle, name: string, song?: string | null): Promise<void> {
  const songs = await scanSongs(handle);
  useTypokinetics.setState({ songFolder: { name, handle, songs }, pickError: songs.length ? null : `No transcript files (.transcript.json) in ${name}.` });
  const wanted = song ? songs.find(s => s.title === song) : undefined;
  if (wanted) await useTypokinetics.getState().pickSong(wanted);
}

/** ?path=<folder>&song=<name>: a folder on this computer, by its path, through the dev server. */
async function openLinkedFolder(path: string, song: string | null): Promise<void> {
  const opened = await openDevFolder(path);
  if ('error' in opened) {
    useTypokinetics.setState({
      pickError:
        opened.error === 'no-dev-server'
          ? 'A folder named in the link opens only when MediaMake runs on this computer. Use “Open a folder” instead.'
          : `No folder at ${path}.`,
    });
    return;
  }
  await openFolderOfSongs(opened.handle, opened.path.split('/').pop() ?? opened.path, song).catch(e =>
    useTypokinetics.setState({ pickError: `Couldn't open the folder: ${message(e)}` }),
  );
}
