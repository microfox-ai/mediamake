'use client';

import { useStore } from 'zustand';
import { libraryApi } from '@/components/cloud-library/api';
import { makeLibrarySong, type LibrarySongState } from './library-song-store';
import { audioLength, setLibrarySongProbe, useLyricMaker } from './store';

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
    land: song => useLyricMaker.getState().pickLibrary(song),
    resound: (at, links) => useLyricMaker.getState().resound(at, links),
    onPage: () => {
      const { picked } = useLyricMaker.getState();
      return picked.kind === 'library' ? { space: picked.space, ref: picked.ref } : null;
    },
    soundLength: audioLength,
    now: () => Date.now(),
    after: (ms, fn) => {
      const timer = setTimeout(fn, ms);
      return () => clearTimeout(timer);
    },
  },
);

/** The dialog's state in a component. */
export const useLibrarySong = <T>(selector: (s: LibrarySongState) => T): T => useStore(librarySong, selector);

// what a check in the browser reads (window.__lyricMaker.librarySong()): no signed link is ever in this state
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
