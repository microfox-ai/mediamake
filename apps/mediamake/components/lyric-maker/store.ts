'use client';

import { create } from 'zustand';
import { isAbortError } from '@/lib/local-media/file-access';
import { hostedSource, loadEngineIndex } from '@/lib/lyric-maker/hosted-source';
import { compilePreview, pictureOf, withEngine, type Preview } from '@/lib/lyric-maker/preview';
import { linkWith } from '@/lib/lyric-maker/link';
import { audioPresent, coverThumb, fallbackPicture, imageUrl, latest, parseTranscript, playable, songNameOf } from '@/lib/lyric-maker/pick';
import { NO_STYLE, setStyle, styleOf } from '@/lib/lyric-maker/score';
import { readFilters, type StyleFilters } from '@/lib/lyric-maker/search';
import { bareManifest, linesFromTranscript, type Picked } from '@/lib/lyric-maker/transcript';
import type { PreviewInputJson, TypeScore } from '@/lib/lyric-maker/types';
import { compileProject } from '@/lib/remotion-editor/compile';
import { loadFolders, rememberedEngine, rememberFolder } from '@/lib/remotion-editor/folder-history';
import { FolderSource, pickDirectory, studioFolders } from '@/lib/remotion-editor/folder-source';
import { repoSource, type ProjectSource } from '@/lib/remotion-editor/source';
import type { LyricManifest } from '@/lib/remotion-editor/types';
import { getSubdir, pickFolder, readFileIn, requestReadWrite } from '@/lib/revisions/fs';
import { openDevFolder } from '@/lib/stem-player/dev-folder';
import { scanSongs } from '@/lib/transcript-cleaner/transcript';
import type { SongEntry } from '@/lib/transcript-cleaner/types';
import { liveCounts } from './live-cards';

/*
 * State of the /lyric-maker page: where the styles' code comes from (the repo on `next dev`, else the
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
  preview: Preview | null;
  /** the small preview every style card draws with, compiled once; null until then, or when it failed */
  cards: Preview | null;
  /** why the cards' preview didn't compile */
  cardsError: string | null;
  /** the last score that drew without an error */
  played: TypeScore;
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

  init: () => Promise<void>;
  /** Compiles the cards' preview, once the engine is known; a second call while it runs does nothing. */
  loadCards: () => Promise<void>;
  setFilters: (filters: StyleFilters) => void;
  setFocus: (section: string) => void;
  /** Sets the style of the section in focus. */
  pickStyle: (id: string) => void;
  /** Each style plays its own sample lines, silent, on the plain backdrop. */
  pickSample: () => void;
  /** A project of the workspace: its manifest, its song and its picture. Never writes to it. */
  pickProject: (slug: string) => Promise<void>;
  /** A transcript file and its audio (none: the words play without sound). Not a transcript: says so, the pick stays. */
  pickFile: (transcript: File, audio: File | null) => Promise<void>;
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
};

/** The cards' preview: small, on a plain dark backdrop, silent. Each card gives it its own style. */
const CARDS_INPUT: PreviewInputJson = { id: 'cards', width: 480, height: 270, fps: 30, picture: 'dark', score: { default: 'kinetic' }, audio: false };

/** The cards' preview compiles once a page load, failed or not. */
let cardsLoading = false;

/** Sample lines and transcript files play in a 1920 × 1080 frame at 30 fps. */
export const PLAIN_FRAME: Frame = { width: 1920, height: 1080, fps: 30 };

export const SAMPLE_NOTE = 'Each style plays its own sample lines, silent, on a plain dark backdrop.';
export const NOT_TRANSCRIPT = "This isn't a transcript file (.transcript.json).";
const plainNote = (mode: PictureMode) => `No picture: a plain ${mode} backdrop.`;
const noAudioNote = 'No audio file: the words play without sound.';
const plainPicture = (mode: PictureMode, note = plainNote(mode)): Picture => ({ mode, note, choices: [], chosen: null, thumb: null });

/** A pick, ready to land: the state it sets. */
type Landing = Pick<State, 'picked' | 'manifest' | 'song' | 'frame' | 'picture' | 'pickSource'> & { folderSong?: string };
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
const revoke = (urls: string[]) => urls.forEach(url => URL.revokeObjectURL(url));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A path under the project, as a person reads it: input/cover.png. */
const inProject = (path: string) => path.split('/').slice(1).join('/');

/** An audio file's length, read by an <audio> element, which is let go of once it has answered. */
const audioLength = async (url: string): Promise<number> => {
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

export const useLyricMaker = create<State>((set, get) => ({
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
  preview: null,
  cards: null,
  cardsError: null,
  played: { default: NO_STYLE },
  phase: 'idle',
  error: null,
  filters: {},
  linkAt: null,
  linkLook: null,
  linkScore: null,
  linkPath: null,

  init: async () => {
    if (get().phase !== 'idle') return;
    if (REPO_AVAILABLE) {
      // lets a check in the browser read and set the page's state
      (window as unknown as { __lyricMaker?: object }).__lyricMaker = { store: useLyricMaker, live: liveCounts };
    }
    const params = new URLSearchParams(window.location.search);
    const style = params.get('style') || NO_STYLE;
    const project = params.get('project');
    const path = params.get('path');
    const song = params.get('song');
    const picked: Picked = project
      ? { kind: 'project', slug: project }
      : path && song
        ? { kind: 'file', name: song }
        : { kind: 'sample', styleId: style };
    const fromRepo = REPO_AVAILABLE && params.get('engine') !== 'site';
    set({
      phase: 'loading',
      filters: readFilters(params),
      score: { default: style },
      picked,
      linkAt: seconds(params.get('at')),
      linkLook: params.get('look'),
      linkScore: params.get('s'),
      linkPath: path,
      engineFrom: fromRepo ? 'repo' : 'site',
    });
    // what the link names to play: a project once the workspace is known, a folder by its path on `next dev`
    const pickLinked = () => {
      if (project) void get().pickProject(project);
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

  pickStyle: id => {
    const { score, focus, picked } = get();
    const next = setStyle(score, focus, id);
    // sample lines are the default style's own
    set({ score: next, ...(focus === 'default' && picked.kind === 'sample' && { picked: { kind: 'sample', styleId: id } }) });
    if (focus === 'default') writeLink(get());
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
      const text = (await workspace.readTexts([path]))[path];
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
      };
    });
  },

  pickFile: async (transcript, audio) => {
    // in line before reading anything: a slow read never lands over a later pick
    await landPick(keep => fileLanding(transcript, audio, keep));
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
        if (last && (await requestReadWrite(last.handle)) === 'granted') handle = last.handle;
      }
      handle ??= await pickDirectory();
      if ((await requestReadWrite(handle)) !== 'granted') {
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
      const handle = await pickFolder();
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
    set({ picture: { ...picture, mode, ...(plain && get().picked.kind === 'file' && { note: plainNote(mode) }) } });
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
}));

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
  useLyricMaker.setState({ picking: true, pickError: null });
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
      useLyricMaker.setState(s => ({ ...out.value, folderSong: out.value.folderSong ?? null, landed: s.landed + 1, picking: false, pickError: null, time: 0, seek: null }));
      writeLink(useLyricMaker.getState());
    },
    e => {
      release();
      useLyricMaker.setState({ picking: false, pickError: message(e) });
    },
  );
}

/** A transcript file and its audio, ready to land: not a transcript throws, and the pick on screen stays. */
async function fileLanding(transcript: File, audio: File | null, keep: Keep): Promise<Landing> {
  const doc = parseTranscript(await transcript.text().catch(() => ''));
  if (!doc) throw new Error(NOT_TRANSCRIPT);
  const lines = linesFromTranscript(doc);
  if (!lines.length) throw new Error('This transcript has no words.');
  const title = songNameOf(transcript.name);
  const end = Math.max(...lines.map(l => l.end));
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

/** A folder of transcripts: its songs, each with whether its audio is beside it. */
async function openFolderOfSongs(handle: FileSystemDirectoryHandle, name: string, song?: string | null): Promise<void> {
  const songs = await scanSongs(handle);
  useLyricMaker.setState({ songFolder: { name, handle, songs }, pickError: songs.length ? null : `No transcript files (.transcript.json) in ${name}.` });
  const wanted = song ? songs.find(s => s.title === song) : undefined;
  if (wanted) await useLyricMaker.getState().pickSong(wanted);
}

/** ?path=<folder>&song=<name>: a folder on this computer, by its path, through the dev server. */
async function openLinkedFolder(path: string, song: string | null): Promise<void> {
  const opened = await openDevFolder(path);
  if ('error' in opened) {
    useLyricMaker.setState({
      pickError:
        opened.error === 'no-dev-server'
          ? 'A folder named in the link opens only when MediaMake runs on this computer. Use “Open a folder” instead.'
          : `No folder at ${path}.`,
    });
    return;
  }
  await openFolderOfSongs(opened.handle, opened.path.split('/').pop() ?? opened.path, song).catch(e =>
    useLyricMaker.setState({ pickError: `Couldn't open the folder: ${message(e)}` }),
  );
}
