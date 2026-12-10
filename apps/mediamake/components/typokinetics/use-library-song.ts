'use client';

import { useStore } from 'zustand';
import { libraryApi } from '@/components/cloud-library/api';
import { isMediaFailure } from '@/lib/typokinetics/media-error';
import { makeLibrarySong, type LibrarySongState } from './library-song-store';
import { audioLength, picksStarted, setLibrarySongProbe, useTypokinetics } from './store';

/*
 * The song dialog wired to the real Library (components/cloud-library/api.ts) and to the page's store.
 * Who may use it is the looks' `who` (use-looks.ts): nothing here asks the Library before the dialog opens.
 */

export const librarySong = makeLibrarySong(
  {
    spaces: () => libraryApi.spaces(),
    list: query => libraryApi.list(query),
    read: (space, ref, what, from) => libraryApi.read(space, ref, what, from),
    links: (space, ref, slots) => libraryApi.links(space, ref, slots),
  },
  {
    land: song => useTypokinetics.getState().pickLibrary(song),
    resound: (at, links) => useTypokinetics.getState().resound(at, links),
    onPage: () => {
      const { picked } = useTypokinetics.getState();
      return picked.kind === 'library' ? { space: picked.space, ref: picked.ref } : null;
    },
    picksStarted,
    soundLength: audioLength,
    now: () => Date.now(),
    after: (ms, fn) => {
      const timer = setTimeout(fn, ms);
      return () => clearTimeout(timer);
    },
  },
);

/**
 * A player error while a Library song is on the page: a failure to load its sound or picture asks for the
 * links once more (then it plays silent, with the sentence and "Try again"). True when it was one: the
 * page then shows the plain sentence, never the error's own words, which name the signed link.
 */
export const playerMediaFailed = (message: string): boolean => {
  const s = useTypokinetics.getState();
  if (s.picked.kind !== 'library') return false;
  const picture = typeof s.picture.cover?.image === 'string' ? s.picture.cover.image : null;
  if (!isMediaFailure(message, [s.song?.audioUrl, picture])) return false;
  void librarySong.getState().mediaFailed();
  return true;
};

/** The dialog's state in a component. */
export const useLibrarySong = <T>(selector: (s: LibrarySongState) => T): T => useStore(librarySong, selector);

// what a check in the browser reads (window.__typokinetics.librarySong()): no signed link is ever in this state
setLibrarySongProbe(() => {
  const s = librarySong.getState();
  return {
    open: s.open,
    collections: s.collections,
    query: s.query,
    shown: s.shown,
    groups: s.groups?.map(g => ({ space: g.spaceName, songs: g.rows.map(r => r.title), problem: g.problem })) ?? null,
    loading: s.loading,
    problem: s.problem,
    picking: s.picking,
    pickProblem: s.pickProblem,
    picked: s.picked,
    linksAt: s.linksAt,
    refreshing: s.refreshing,
    soundProblem: s.soundProblem,
  };
});
