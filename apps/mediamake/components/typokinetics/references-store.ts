'use client';

import { useLayoutEffect } from 'react';
import { openDB } from 'idb';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { shelf } from '@/lib/typokinetics/shelf';
import { parseReferences, readStudyFolder, type Notes, type Reference } from '@/lib/typokinetics/references';
import { pickFolder, requestRead } from '@/lib/revisions/fs';
import { openDevFolder } from '@/lib/stem-player/dev-folder';
import { REPO_AVAILABLE, setReferencesProbe, useTypokinetics } from './store';
import { looks } from './use-looks';

/*
 * The References tab's state, apart from the page's store: the study's records (references.json, loaded
 * the first time the tab or the right pane needs them, never in the page's first load), the "For <style>"
 * filter, how many rows are drawn, and the person's own study folder when they open it.
 *
 * The folder is read only. Its notes stay in memory: only the folder's handle is remembered (IndexedDB),
 * never what it holds, and nothing of it is sent anywhere.
 */

/** Rows drawn at first, and added by each "Show more". */
export const PAGE = 48;

export type StudyOpen = { name: string; handle: FileSystemDirectoryHandle; notes: Notes | null; sheets: boolean };

type ReferencesState = {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  records: Reference[];
  /** only the records this style's card lists ("For <style>") */
  forStyle: string | null;
  /** rows drawn */
  shown: number;
  /** times "Show all" asked for a style's references (a phone shows the Browse tab each time) */
  asked: number;
  /** a style chip was clicked: the Styles tab scrolls that card into view and focuses it */
  reveal: { id: string; n: number } | null;
  folder: StudyOpen | null;
  /** a plain sentence about the folder: what it lacks, or why it couldn't be opened */
  folderLine: string | null;
  /** a folder opened on an earlier visit, not open now: the button reuses it */
  remembered: boolean;
  opening: boolean;

  load: () => Promise<void>;
  /** the References tab, filtered to one style's records */
  showFor: (styleId: string) => void;
  clearFor: () => void;
  more: () => void;
  /** the Styles tab, with that style's card in view */
  revealStyle: (styleId: string) => void;
  /** opens the remembered folder when the browser still allows it without asking, and a ?refs= folder on the dev server */
  restore: () => Promise<void>;
  openFolder: () => Promise<void>;
  forgetFolder: () => Promise<void>;
};

/* ---------- The remembered folder: its handle only ---------- */

const db = () =>
  // the browser's store keeps the page's first name (Lyric Maker), so what it holds outlives the rename
  openDB('mediamake-lyric-maker', 1, {
    upgrade(base) {
      base.createObjectStore('folders');
    },
  });
const KEY = 'references';
const recall = async () => ((await (await db()).get('folders', KEY)) as FileSystemDirectoryHandle | undefined) ?? null;
const keep = async (handle: FileSystemDirectoryHandle) => (await db()).put('folders', handle, KEY);
const drop = async () => (await db()).delete('folders', KEY);

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
let loading: Promise<void> | null = null;
let restored = false;

export const references = createStore<ReferencesState>()((set, get) => {
  /** Takes a folder when it is a study folder; `remember`: keep its handle for the next visit. */
  const accept = async (handle: FileSystemDirectoryHandle, remember: boolean): Promise<boolean> => {
    const read = await readStudyFolder(handle);
    if (!read.ok) {
      set({ folderLine: read.line });
      return false;
    }
    set({ folder: { name: handle.name, handle, notes: read.notes, sheets: read.sheets }, folderLine: read.line, remembered: false });
    if (remember) await keep(handle).catch(() => null);
    return true;
  };

  return {
    status: 'idle',
    records: [],
    forStyle: null,
    shown: PAGE,
    asked: 0,
    reveal: null,
    folder: null,
    folderLine: null,
    remembered: false,
    opening: false,

    load: () => {
      if (get().status === 'ready') return Promise.resolve();
      loading ??= (async () => {
        set({ status: 'loading' });
        try {
          // its own chunk: fetched the first time it is needed, not with the page
          const file = await import('@/lib/typokinetics/references.json');
          set({ status: 'ready', records: parseReferences(file.default) });
        } catch {
          set({ status: 'failed' });
        } finally {
          loading = null;
        }
      })();
      return loading;
    },

    showFor: styleId => {
      // "Show all N" lands on exactly the N it counted: the search text is cleared, the other filters are the styles' own
      const page = useTypokinetics.getState();
      if (page.filters.q) page.setFilters({ ...page.filters, q: '' });
      set({ forStyle: styleId, shown: PAGE, asked: get().asked + 1 });
      looks.getState().showTab('references');
    },
    clearFor: () => set({ forStyle: null, shown: PAGE }),
    more: () => set({ shown: get().shown + PAGE }),
    revealStyle: styleId => {
      set({ reveal: { id: styleId, n: (get().reveal?.n ?? 0) + 1 } });
      looks.getState().showTab('styles');
    },

    restore: async () => {
      if (restored) return;
      restored = true;
      const asked = REPO_AVAILABLE ? new URLSearchParams(window.location.search).get('refs') : null;
      if (asked) {
        // the controller's check on the dev server: a folder named by its path (never on the site)
        const opened = await openDevFolder(asked);
        if ('error' in opened) set({ folderLine: `No folder at ${asked}.` });
        else await accept(opened.handle, false);
        return;
      }
      const handle = await recall().catch(() => null);
      if (!handle) return;
      const allowed = await (handle as FileSystemDirectoryHandle & { queryPermission?: (o: object) => Promise<PermissionState> })
        .queryPermission?.({ mode: 'read' })
        .catch(() => 'prompt' as const);
      if (allowed === 'granted') await accept(handle, false).catch(() => set({ remembered: true }));
      else set({ remembered: true });
    },

    openFolder: async () => {
      if (get().opening) return;
      set({ opening: true });
      try {
        // the folder opened before needs only the browser's one click
        const last = get().remembered ? await recall().catch(() => null) : null;
        const handle = last && (await requestRead(last)) === 'granted' ? last : await pickFolder(undefined, 'read');
        if ((await requestRead(handle)) !== 'granted') set({ folderLine: 'The page needs access to the folder to read it.' });
        else await accept(handle, true);
      } catch (e) {
        if (!isAbort(e)) set({ folderLine: `Couldn't open the folder: ${message(e)}` });
      } finally {
        set({ opening: false });
      }
    },

    forgetFolder: async () => {
      set({ folder: null, folderLine: null, remembered: false });
      await drop().catch(() => null);
    },
  };
});

/** The references' state in a component. */
export const useReferences = <T>(selector: (s: ReferencesState) => T): T => useStore(references, selector);


/** For StylesPanel: after a style chip was clicked, its card in view and focused (the filters cleared when they hide it). */
export function useRevealCard(list: React.RefObject<HTMLElement | null>, shownIds: string[], clear: () => void) {
  const reveal = useReferences(s => s.reveal);
  useLayoutEffect(() => {
    if (!reveal) return;
    if (!shownIds.includes(reveal.id)) {
      if (shelf?.styles.some(c => c.id === reveal.id)) clear();
      else references.setState({ reveal: null });
      return;
    }
    const article = list.current?.querySelector<HTMLElement>(`[data-style="${CSS.escape(reveal.id)}"]`);
    article?.scrollIntoView({ block: 'center' });
    article?.querySelector<HTMLButtonElement>('h3 button')?.focus({ preventScroll: true });
    references.setState({ reveal: null });
  }, [reveal, shownIds, list, clear]);
}

/** Contact sheets on screen now (their object URLs alive). */
let sheetsAlive = 0;
export const sheetShown = () => {
  sheetsAlive++;
  return () => {
    sheetsAlive--;
  };
};

setReferencesProbe(() => {
  const s = references.getState();
  return { status: s.status, loaded: s.records.length, forStyle: s.forStyle, shown: s.shown, folder: s.folder?.name ?? null, notes: s.folder?.notes?.size ?? 0, sheets: !!s.folder?.sheets, sheetsAlive };
});
