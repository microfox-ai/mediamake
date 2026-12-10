'use client';

import { create } from 'zustand';
import { hostedSource, loadEngineIndex } from '@/lib/lyric-maker/hosted-source';
import { compilePreview, type Preview } from '@/lib/lyric-maker/preview';
import { linkWith } from '@/lib/lyric-maker/link';
import { NO_STYLE, setStyle, styleOf } from '@/lib/lyric-maker/score';
import { readFilters, type StyleFilters } from '@/lib/lyric-maker/search';
import type { Picked } from '@/lib/lyric-maker/transcript';
import type { PreviewInputJson, TypeScore } from '@/lib/lyric-maker/types';
import { repoSource, type ProjectSource } from '@/lib/remotion-editor/source';
import type { LyricManifest } from '@/lib/remotion-editor/types';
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

type State = {
  /** where the styles' code is read from; null while loading, or when the site has none */
  engine: ProjectSource | null;
  engineFrom: 'repo' | 'site';
  /** a person's own projects: the repo's on `next dev`; on the site only once they open their workspace */
  workspace: ProjectSource | null;
  picked: Picked;
  manifest: LyricManifest | null;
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
};

/** The cards' preview: small, on a plain dark backdrop, silent. Each card gives it its own style. */
const CARDS_INPUT: PreviewInputJson = { id: 'cards', width: 480, height: 270, fps: 30, picture: 'dark', score: { default: 'kinetic' }, audio: false };

/** The cards' preview compiles once a page load, failed or not. */
let cardsLoading = false;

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
    if (fromRepo) {
      // on `next dev` a person's projects are the repo's too
      set({ engine: repoSource, workspace: repoSource, phase: 'ready' });
      void get().loadCards();
      return;
    }
    const index = await loadEngineIndex();
    if (index) {
      set({ engine: hostedSource(index), phase: 'ready' });
      void get().loadCards();
    } else set({ engine: null, phase: 'error', error: NO_ENGINE });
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
}));
