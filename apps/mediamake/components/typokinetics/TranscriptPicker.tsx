'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, LibraryIcon, Loader2Icon, RefreshCwIcon, SearchIcon } from 'lucide-react';
import { libraryApi } from '@/components/cloud-library/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { signedOutLinks } from '@/lib/app-shell/item-shell';
import { NEEDS_COHORT } from '@/lib/cloud-library';
import { listQuery, type EntryRow } from '@/lib/cloud-library/view';
import { MOST_LINES } from '@/lib/typokinetics/lines';
import { linesFromLyrics, linesFromTranscriptText, windowOf, wordsText } from '@/lib/typokinetics/transcript-pick';
import { cn } from '@/lib/utils';
import { MOST_WORDS_TEXT, useSelector } from './selector-store';

/*
 * "Pick a transcription": a song's words from the Cloud Library, put into "Your words". The dialog lists
 * the songs of every Songs collection the account can open, searched as the person types; a pick reads
 * the song's transcript (its heard words), or its lyrics when it has no transcript, and shows its lines
 * so the person chooses where the twelve the page plays start. Only text is taken: the page plays typed
 * lines at a steady pace. Nothing is saved or changed in the Library, and nothing is asked of it before
 * the dialog opens. Every list, search and song opened is one of the Library's counted reads, so they
 * are kept few: the collections are read once an opening, a search waits for a pause in typing, and a
 * search or a song read before in the same opening is not asked again. Every name and line here is the
 * Library's text, shown as text, and none of it is logged.
 */

/** The template the Library's song collections are made from. */
const SONGS = 'songs';
/** A search waits for this pause in typing (ms), and for two letters or none. */
const SEARCH_PAUSE = 300;
/** At most this many songs are listed of a collection: a search narrows the rest. */
const MOST_ROWS = 100;

const COUNTED = "Each list, search and song you open here is one of the Library's counted reads.";
const STEADY = "The page plays the lines at a steady pace, not at the song's own timing.";
const NO_WORDS_AT_ALL = 'This song has no transcript and no lyrics in the Library.';

/** What went wrong, as one sentence; `again`: "Try again" can help (not for signing in, nor the membership). */
type Trouble = { message: string; again: boolean; signIn?: boolean };

const statusOf = (e: unknown) => (typeof e === 'object' && e !== null && typeof (e as { status?: unknown }).status === 'number' ? (e as { status: number }).status : 0);
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A failed call as one sentence: the Library's own for a refusal, else what failed with "Try again". */
const troubleOf = (e: unknown, doing: string): Trouble => {
  const status = statusOf(e);
  if (status === 401) return { message: 'Sign in to pick a transcription from your Library.', again: false, signIn: true };
  if (status === 403) return { message: why(e) || NEEDS_COHORT, again: false };
  return { message: `Couldn't ${doing}: ${why(e)}`, again: true };
};

type Place = { space: string; spaceName: string; collection: string; collectionName: string };
/** A song as the dialog lists it: its name, one line under it (artist, length), and whether it has a transcript. */
type SongRow = { space: string; ref: string; title: string; line: string; transcript: boolean };
type Group = Place & { rows: SongRow[]; more: boolean; problem: string | null };
/** A song opened: its lines, and which of its words they are. */
type Song = { row: SongRow; lines: string[]; from: 'transcript' | 'lyrics' };

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const rowOf = (space: string, entry: EntryRow): SongRow => ({
  space,
  ref: entry.ref,
  title: entry.title,
  line: [text(entry.facts.artist), text(entry.facts.duration)].filter(Boolean).join(' · '),
  transcript: (entry.has.transcript ?? 0) > 0,
});
const keyOf = (row: Pick<SongRow, 'space' | 'ref'>) => `${row.space}/${row.ref}`;
/** A search as it is sent: trimmed; one letter is no search. */
const searchable = (query: string): string | null => {
  const q = query.trim();
  return q.length === 1 ? null : q;
};

/** A song's words from the Library: its transcript when it has one that reads, else its lyrics. Throws the call's own refusal. */
async function readSong(row: SongRow): Promise<Song | { problem: string }> {
  let said: string | null = null;
  if (row.transcript) {
    try {
      // the transcript's words, uncut (a whole read stops at 60,000 characters)
      const read = linesFromTranscriptText((await libraryApi.read(row.space, row.ref, 'transcript', 0)).text);
      if ('lines' in read && read.lines.length) return { row, lines: read.lines, from: 'transcript' };
      said = 'problem' in read ? read.problem : null;
    } catch (e) {
      // no such file, not one that reads, too large: its lyrics are tried; a refusal is the dialog's to say
      if (![404, 413, 415].includes(statusOf(e))) throw e;
    }
  }
  try {
    const lines = linesFromLyrics((await libraryApi.read(row.space, row.ref, 'lyrics')).text);
    if (lines.length) return { row, lines, from: 'lyrics' };
  } catch (e) {
    if (![404, 413, 415].includes(statusOf(e))) throw e;
  }
  return { problem: said ?? NO_WORDS_AT_ALL };
}

function Said({ trouble, onAgain }: { trouble: Trouble; onAgain?: () => void }) {
  const signIn = typeof window === 'undefined' ? '/login' : signedOutLinks(`${window.location.pathname}${window.location.search}`).signIn;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="alert">
      <span className="min-w-0 flex-1">{trouble.message}</span>
      {trouble.again && onAgain && (
        <Button variant="outline" size="sm" className="h-8" onClick={onAgain}>
          <RefreshCwIcon className="size-3.5" /> Try again
        </Button>
      )}
      {trouble.signIn && (
        <Button asChild variant="outline" size="sm" className="h-8">
          <a href={signIn}>Sign in</a>
        </Button>
      )}
    </div>
  );
}

/** A line of small grey text inside a list. */
function Quiet({ children }: { children: React.ReactNode }) {
  return <div className="px-3 py-2.5 text-xs text-muted-foreground">{children}</div>;
}

/** The songs, by collection: a heading a collection when there are several. */
function Songs({ groups, shown, loading, opening, onPick, onAgain }: { groups: Group[] | null; shown: string; loading: boolean; opening: string | null; onPick: (row: SongRow) => void; onAgain: () => void }) {
  if (!groups) {
    return (
      <Quiet>
        <span className="flex items-center gap-2">
          <Loader2Icon className="size-3.5 animate-spin" /> Reading your Library…
        </span>
      </Quiet>
    );
  }
  if (!groups.length) {
    return (
      <div className="flex flex-col items-start gap-2 p-3 text-xs text-muted-foreground">
        <span>Your Library has no Songs collection yet. Add a song with its transcript or lyrics to pick it here.</span>
        <Button asChild variant="outline" size="sm" className="h-8">
          <Link href="/app/library">Open the Library</Link>
        </Button>
      </div>
    );
  }
  const several = groups.length > 1;
  const none = groups.every(g => !g.rows.length && !g.problem);
  return (
    <>
      {loading && (
        <Quiet>
          <span className="flex items-center gap-2">
            <Loader2Icon className="size-3.5 animate-spin" /> Searching…
          </span>
        </Quiet>
      )}
      {none && !loading && <Quiet>{shown ? <>No song matches &ldquo;{shown}&rdquo;.</> : 'These collections have no songs yet.'}</Quiet>}
      {groups.map(g => (
        <div key={`${g.space}/${g.collection}`} role="group" aria-label={`${g.collectionName}, ${g.spaceName}`}>
          {several && (g.rows.length > 0 || g.problem) && (
            <p className="truncate px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {g.collectionName} · {g.spaceName}
            </p>
          )}
          {g.problem && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs">
              <span className="min-w-0 flex-1">{g.problem}</span>
              <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={onAgain}>
                Try again
              </Button>
            </div>
          )}
          <ul>
            {g.rows.map(row => (
              <li key={row.ref}>
                <button
                  type="button"
                  disabled={opening !== null}
                  onClick={() => onPick(row)}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted disabled:cursor-default disabled:opacity-60"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{row.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{[row.line, several ? '' : g.collectionName].filter(Boolean).join(' · ') || 'A song'}</span>
                  </span>
                  {opening === keyOf(row) ? (
                    <Loader2Icon className="size-4 shrink-0 animate-spin" aria-label="Opening" />
                  ) : (
                    <span className="shrink-0 text-[11px] text-muted-foreground">{row.transcript ? 'Transcript' : 'Lyrics, if any'}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {g.more && <Quiet>Only the first {MOST_ROWS} are listed: search for the rest.</Quiet>}
        </div>
      ))}
    </>
  );
}

/** A song's lines: a click on one starts there, and the lines the page would play from it are marked. */
function Lines({ song, start, onStart }: { song: Song; start: number; onStart: (n: number) => void }) {
  const picked = useMemo(() => windowOf(song.lines, start, MOST_WORDS_TEXT), [song.lines, start]);
  return (
    <ol className="max-h-[42dvh] overflow-y-auto rounded-xl border py-1" aria-label={`The lines of ${song.row.title}`}>
      {song.lines.map((line, n) => {
        const inside = n >= picked.from && n < picked.to;
        const first = n === picked.from;
        return (
          <li key={n}>
            <button
              type="button"
              aria-pressed={first}
              aria-label={`${first ? 'Starts here' : 'Start here'}: line ${n + 1}, ${line}`}
              onClick={() => onStart(n)}
              className={cn(
                'group flex w-full cursor-pointer items-baseline gap-2 border-l-2 border-transparent px-3 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted',
                inside ? 'border-foreground bg-muted/60' : 'text-muted-foreground',
              )}
            >
              <span className="w-7 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{n + 1}</span>
              <span className="min-w-0 flex-1 break-words">{line}</span>
              <span className={cn('shrink-0 text-[11px]', first ? 'font-medium text-foreground' : 'text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                {first ? 'Starts here' : 'Start here'}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The dialog's inside, made anew at every opening: what the Library holds may have changed, and a new opening asks again. */
function Picking({ onDone }: { onDone: () => void }) {
  const setWords = useSelector(s => s.setWords);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState('');
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<Trouble | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [pickProblem, setPickProblem] = useState<Trouble | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [start, setStart] = useState(0);
  /** this opening's searches and songs, by what was asked: one asked before is shown again, not asked */
  const found = useRef(new Map<string, Group[]>());
  const read = useRef(new Map<string, Song>());
  /** only the newest opening, search and pick land */
  const tickets = useRef({ opening: 0, search: 0, pick: 0 });
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Each song collection listed for the search; one failing leaves the others. */
  const search = useCallback(async (at: Place[], q: string) => {
    const mine = ++tickets.current.search;
    const cached = found.current.get(q);
    if (cached) {
      setGroups(cached);
      setShown(q);
      setLoading(false);
      return;
    }
    setLoading(true);
    const lists = await Promise.allSettled(at.map(place => libraryApi.list(listQuery({ space: place.space, collection: place.collection, q, limit: MOST_ROWS }))));
    if (mine !== tickets.current.search) return;
    // a refusal of every list is the dialog's one sentence
    const refused = lists.find(r => r.status === 'rejected' && [401, 403].includes(statusOf(r.reason)));
    if (refused && lists.every(r => r.status === 'rejected')) {
      setLoading(false);
      setProblem(troubleOf((refused as PromiseRejectedResult).reason, 'list the songs'));
      return;
    }
    const next = at.map((place, n): Group => {
      const result = lists[n];
      return result.status === 'fulfilled'
        ? { ...place, rows: result.value.results.map(entry => rowOf(place.space, entry)), more: result.value.total > result.value.results.length, problem: null }
        : { ...place, rows: [], more: false, problem: troubleOf(result.reason, `list the songs of ${place.collectionName}`).message };
    });
    // a search that failed anywhere is asked again next time
    if (next.every(g => !g.problem)) found.current.set(q, next);
    setGroups(next);
    setShown(q);
    setLoading(false);
    setProblem(null);
  }, []);

  /** The opening's first read: the spaces, then the songs. */
  const load = useCallback(async () => {
    const mine = tickets.current.opening;
    try {
      const { spaces } = await libraryApi.spaces();
      if (mine !== tickets.current.opening) return;
      const at = spaces.flatMap(o => o.collections.filter(c => c.template === SONGS).map((c): Place => ({ space: o.space.id, spaceName: o.space.name, collection: c.slug, collectionName: c.name })));
      setPlaces(at);
      if (!at.length) {
        setGroups([]);
        setLoading(false);
        return;
      }
      await search(at, '');
    } catch (e) {
      if (mine !== tickets.current.opening) return;
      setLoading(false);
      setProblem(troubleOf(e, 'reach the Library'));
    }
  }, [search]);

  // the opening's read; closing lets go of whatever is still on its way
  useEffect(() => {
    const now = tickets.current;
    void load();
    return () => {
      now.opening++;
      now.search++;
      now.pick++;
      if (wait.current) clearTimeout(wait.current);
      wait.current = null;
    };
  }, [load]);

  const type = (value: string) => {
    setQuery(value);
    if (wait.current) clearTimeout(wait.current);
    wait.current = null;
    const q = searchable(value);
    if (q === null || !places?.length) return;
    if (found.current.has(q)) return void search(places, q);
    wait.current = setTimeout(() => {
      wait.current = null;
      void search(places, q);
    }, SEARCH_PAUSE);
  };

  const retry = () => {
    if (loading) return;
    setLoading(true);
    setProblem(null);
    if (!places) return void load();
    void search(places, searchable(query) ?? '');
  };

  const pick = async (row: SongRow) => {
    const key = keyOf(row);
    const mine = ++tickets.current.pick;
    setPickProblem(null);
    const before = read.current.get(key);
    if (before) {
      setSong(before);
      setStart(0);
      return;
    }
    setOpening(key);
    try {
      const got = await readSong(row);
      if (mine !== tickets.current.pick) return;
      if ('problem' in got) return setPickProblem({ message: got.problem, again: false });
      read.current.set(key, got);
      setSong(got);
      setStart(0);
    } catch (e) {
      if (mine === tickets.current.pick) setPickProblem(troubleOf(e, `open ${row.title}`));
    } finally {
      if (mine === tickets.current.pick) setOpening(null);
    }
  };

  const picked = useMemo(() => (song ? windowOf(song.lines, start, MOST_WORDS_TEXT) : null), [song, start]);
  const use = () => {
    if (!picked?.lines.length) return;
    setWords(wordsText(picked));
    onDone();
  };

  return song && picked ? (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6">{song.row.title}</DialogTitle>
        <DialogDescription>
          {song.from === 'transcript' ? 'Its transcript: the words as they were heard.' : 'Its lyrics as written: it has no transcript the page can read.'} Pick the line to start from: the page plays{' '}
          {MOST_LINES} lines at most.
        </DialogDescription>
      </DialogHeader>
      <Lines song={song} start={start} onStart={setStart} />
      <p className="text-xs text-muted-foreground">{STEADY}</p>
      <DialogFooter className="gap-2 sm:justify-between">
        <Button variant="ghost" className="gap-1.5" onClick={() => setSong(null)}>
          <ArrowLeftIcon className="size-4" /> Songs
        </Button>
        <Button onClick={use} disabled={!picked.lines.length}>
          Use {picked.lines.length === 1 ? 'this line' : `these ${picked.lines.length} lines`}
        </Button>
      </DialogFooter>
    </>
  ) : (
    <>
      <DialogHeader>
        <DialogTitle>Pick a transcription</DialogTitle>
        <DialogDescription>A song from your Cloud Library: its words go into Your words, so every look is shown on them. Nothing in the Library is changed.</DialogDescription>
      </DialogHeader>
      {problem ? (
        <Said trouble={problem} onAgain={retry} />
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <div className="relative border-b">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={e => type(e.target.value)}
              disabled={!places?.length}
              placeholder="Search your songs"
              aria-label="Search your Library's songs"
              className="h-10 rounded-none border-0 pl-9 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="max-h-[46dvh] overflow-y-auto py-1" aria-busy={loading}>
            <Songs groups={groups} shown={shown} loading={loading} opening={opening} onPick={row => void pick(row)} onAgain={retry} />
          </div>
        </div>
      )}
      {pickProblem && <Said trouble={pickProblem} />}
      <p className="text-xs text-muted-foreground">
        {COUNTED} {STEADY}
      </p>
    </>
  );
}

export function TranscriptPicker({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // every opening is a new one (its inside starts over), and it stays as it is while the dialog closes
  const [opening, setOpening] = useState({ open, n: 0 });
  if (opening.open !== open) setOpening({ open, n: opening.n + (open ? 1 : 0) });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-3 overflow-y-auto sm:max-w-lg">
        <Picking key={opening.n} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** The button that opens it, with the dialog: for wherever "Your words" is typed. */
export function PickTranscription({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" className={cn('h-8 gap-1.5 text-xs font-normal', className)} onClick={() => setOpen(true)}>
        <LibraryIcon className="size-3.5" /> Pick a transcription
      </Button>
      <TranscriptPicker open={open} onOpenChange={setOpen} />
    </>
  );
}
