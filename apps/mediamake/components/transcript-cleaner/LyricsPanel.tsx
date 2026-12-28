'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { LoaderIcon, LocateFixedIcon, LocateOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Hint } from '@/components/revisions/keyboard';
import { cn } from '@/lib/utils';
import { alignLines, captionAt, heardByWritten, markUnheard, type CaptionLine, type WrittenLine } from '@/lib/transcript-cleaner/lyrics';
import { captionsFile, DETAILS_FILE, LYRICS_FILE, readSongReferences, trackLyricsFile, type SongReferences } from '@/lib/transcript-cleaner/references';
import { momentAt } from '@/lib/transcript-cleaner/transcript';
import type { TLine } from '@/lib/transcript-cleaner/types';
import { useTranscriptStore } from './store';

/*
 * The song's references beside the revision, to check heard words against while cleaning: its written lyrics (from
 * the song's folder) and, in a second tab, the captions made of it (<stem>.captions.json beside the transcript).
 * Neither is the truth. The written line the transcript's line now playing matches is lit and kept in view (the words
 * of it the transcript's line lacks are dotted); a caption is lit by its time. A click on a line moves the song there.
 * It only reads: the transcript and the revision are untouched.
 */

type Tab = 'lyrics' | 'captions';

/** After the user scrolls the lyrics themselves, following the song waits this long (ms). */
const HANDS_OFF = 4000;
/** Where the lit line sits in the panel when it's brought into view (share of the height from the top). */
const VIEW_AT = 0.3;

/** m:ss, rounded down (a caption at 59.6 s is at 0:59). */
const minutes = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const heardText = (l: TLine) =>
  l.words
    .filter(w => !w.deleted)
    .map(w => w.text)
    .join(' ');

/** The song's references, read again each time the song is opened (or reloaded); null while they're read. */
function useReferences(): SongReferences | null {
  // a new doc each time the song is opened; the song object itself also changes when its waveform arrives
  const doc = useTranscriptStore(s => s.song?.doc ?? null);
  const [read, setRead] = useState<{ doc: object; refs: SongReferences } | null>(null);
  useEffect(() => {
    const song = useTranscriptStore.getState().song;
    if (!song || !doc) return;
    let live = true;
    readSongReferences(song.dir, song.entry)
      .then(refs => live && setRead({ doc, refs }))
      .catch(err => live && setRead({ doc, refs: { lyrics: null, captions: null, problems: [err instanceof Error ? err.message : String(err)] } }));
    return () => {
      live = false;
    };
  }, [doc]);
  return read && read.doc === doc ? read.refs : null;
}

/** The line now playing, as momentAt finds it, coded as `line * 2 + live` so the panel redraws only when it changes (-1: none). */
function useLineNow(): { line: number; live: boolean } {
  const code = useTranscriptStore(s => {
    if (!s.lines.length || !s.song) return -1;
    const m = momentAt(s.words, s.lines, s.time + s.lead);
    return m.line * 2 + (m.mode === 'singing' || m.mode === 'pause' || m.mode === 'coming' ? 1 : 0);
  });
  return code < 0 ? { line: -1, live: false } : { line: code >> 1, live: (code & 1) === 1 };
}

function seekTo(t: number) {
  const s = useTranscriptStore.getState();
  s.selectWord(null);
  s.seek(Math.max(0, t - 0.3));
}

/** Keeps the row `target` in view while `follow` is on, unless the user scrolled the list in the last few seconds. */
function useFollow(target: number, follow: boolean, reset: unknown) {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(0);
  useEffect(() => {
    box.current?.scrollTo({ top: 0 });
  }, [reset]);
  useEffect(() => {
    const el = box.current;
    if (!follow || target < 0 || !el || Date.now() - touched.current < HANDS_OFF) return;
    const row = el.querySelector<HTMLElement>(`[data-row="${target}"]`);
    if (row) el.scrollTo({ top: Math.max(0, row.offsetTop - el.clientHeight * VIEW_AT), behavior: 'smooth' });
  }, [target, follow]);
  const onUserScroll = () => {
    touched.current = Date.now();
  };
  return { box, onUserScroll };
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2 p-4 text-xs leading-relaxed text-muted-foreground">{children}</div>;
}

const rowClass = (now: boolean, live: boolean, reachable: boolean) =>
  cn(
    'block w-full rounded-sm border-l-2 py-0.5 pl-2 pr-1 text-left text-[13px] leading-snug transition-colors',
    now && live && 'border-amber-500 bg-amber-400/15 text-foreground dark:border-amber-400',
    now && !live && 'border-amber-500/40 bg-amber-400/5 text-foreground dark:border-amber-400/40',
    !now && 'border-transparent',
    !now && (reachable ? 'text-foreground/75 hover:bg-muted/60 hover:text-foreground' : 'cursor-default text-muted-foreground/60'),
  );

function WrittenLyricsList({ lines, follow }: { lines: WrittenLine[]; follow: boolean }) {
  const tLines = useTranscriptStore(s => s.lines);
  const now = useLineNow();
  // the alignment changes only when the transcript's words do, not when their times move
  const heardKey = tLines.map(heardText).join('\n');
  const heard = useMemo(() => (heardKey ? heardKey.split('\n') : []), [heardKey]);
  const { byHeard, byWritten } = useMemo(() => {
    const sung = lines.filter(l => !l.label);
    const byHeard = alignLines(
      heard,
      sung.map(l => l.text),
    ).map(ws => ws.map(k => sung[k].n));
    return { byHeard, byWritten: heardByWritten(byHeard, lines.length) };
  }, [heard, lines]);
  const lit = new Set(now.line >= 0 ? (byHeard[now.line] ?? []) : []);
  const target = lit.size ? Math.min(...lit) : -1;
  const { box, onUserScroll } = useFollow(target, follow, lines);
  const stanzas = useMemo(() => {
    const out: WrittenLine[][] = [];
    for (const l of lines) (out[l.stanza] ??= []).push(l);
    return out.filter(Boolean);
  }, [lines]);

  return (
    <div ref={box} onWheel={onUserScroll} onTouchMove={onUserScroll} className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="space-y-3 px-2 py-3">
        {stanzas.map(stanza => (
          <div key={stanza[0].n} className="space-y-px">
            {stanza.map(l => {
              if (l.label)
                return (
                  <div key={l.n} data-row={l.n} className="px-2.5 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
                    {l.text.replace(/^\[|\]$/g, '')}
                  </div>
                );
              const heardHere = byWritten[l.n] ?? [];
              const isNow = lit.has(l.n);
              return (
                <button
                  key={l.n}
                  type="button"
                  data-row={l.n}
                  className={rowClass(isNow, now.live, heardHere.length > 0)}
                  title={heardHere.length ? 'Play from this line' : 'No line of the transcript matches this one'}
                  onClick={() => {
                    const first = useTranscriptStore.getState().lines[heardHere[0]];
                    if (first) seekTo(first.start);
                  }}
                >
                  {isNow
                    ? markUnheard(
                        l.text,
                        heardHere.map(i => heard[i] ?? ''),
                      ).map((p, k) => (
                        <span key={k} className={cn(p.unheard && 'underline decoration-amber-500 decoration-dotted decoration-2 underline-offset-[3px] dark:decoration-amber-400')}>
                          {p.text}
                        </span>
                      ))
                    : l.text}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function CaptionsList({ lines, timed, follow }: { lines: CaptionLine[]; timed: boolean; follow: boolean }) {
  const code = useTranscriptStore(s => {
    if (!timed || !s.song) return -1;
    const at = captionAt(lines, s.time + s.lead);
    return at.n < 0 ? -1 : at.n * 2 + (at.live ? 1 : 0);
  });
  const n = code < 0 ? -1 : code >> 1;
  const live = (code & 1) === 1;
  const { box, onUserScroll } = useFollow(n, follow, lines);
  return (
    <div ref={box} onWheel={onUserScroll} onTouchMove={onUserScroll} className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="space-y-px px-2 py-3">
        {lines.map(c => (
          <button
            key={c.n}
            type="button"
            data-row={c.n}
            className={cn(rowClass(c.n === n, live, timed), 'flex items-baseline gap-2')}
            title={timed ? 'Play from this caption' : undefined}
            onClick={() => timed && seekTo(c.start)}
          >
            {timed && <span className="w-8 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">{minutes(c.start)}</span>}
            <span className="min-w-0 flex-1">{c.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function LyricsPanel() {
  const song = useTranscriptStore(s => s.song);
  const refs = useReferences();
  const [tab, setTab] = useState<Tab>('lyrics');
  const [follow, setFollow] = useState(true);
  if (!song) return null;
  const stem = song.entry.title;
  const folder = song.entry.folder ? `${song.entry.folder}/` : '';
  const lyrics = refs?.lyrics ?? null;
  const captions = refs?.captions ?? null;
  // who wrote the song, from its DistroKid details in the Library: the one to ask when the words are in doubt
  const writers = song.entry.library?.songwriters;
  const source =
    tab === 'lyrics'
      ? lyrics?.source
      : captions && `${captions.edited === true ? 'edited captions' : captions.edited === false ? 'captions, not edited' : captions.source}${captions.timed ? '' : ' · times don’t match this audio'}`;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        <Tabs value={tab} onValueChange={v => setTab(v as Tab)}>
          <TabsList className="h-7 p-0.5">
            <TabsTrigger value="lyrics" className="h-6 px-2.5 text-xs">
              Lyrics
            </TabsTrigger>
            <TabsTrigger value="captions" className="h-6 px-2.5 text-xs">
              Captions
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground" title={source ? `${folder}${tab === 'lyrics' ? lyrics?.source : captions?.source}` : undefined}>
          {source}
        </span>
        <Hint label={follow ? 'Following the song: click to stop' : 'Keep the line being sung in view'}>
          <Button variant="ghost" size="sm" className="h-6 px-1.5" onClick={() => setFollow(f => !f)} aria-pressed={follow}>
            {follow ? <LocateFixedIcon className="size-3.5 text-amber-600 dark:text-amber-400" /> : <LocateOffIcon className="size-3.5 text-muted-foreground" />}
          </Button>
        </Hint>
      </div>

      {!refs ? (
        <Empty>
          <span className="flex items-center gap-2">
            <LoaderIcon className="size-3.5 animate-spin" /> Reading the song’s folder…
          </span>
        </Empty>
      ) : tab === 'lyrics' ? (
        lyrics ? (
          <WrittenLyricsList lines={lyrics.lines} follow={follow} />
        ) : (
          <Empty>
            <p>No written lyrics beside this transcript.</p>
            <p>
              The Cleaner reads <code>{trackLyricsFile(stem)}</code>, else <code>{LYRICS_FILE}</code> (one song in the folder), else the <code>plainLyrics</code> in <code>{DETAILS_FILE}</code>.
            </p>
          </Empty>
        )
      ) : captions ? (
        <CaptionsList lines={captions.lines} timed={captions.timed} follow={follow} />
      ) : (
        <Empty>
          <p>{song.entry.library ? 'This song has no captions in the Library.' : 'No captions beside this transcript.'}</p>
          <p>
            Captions made of the song (a MediaMake transcription’s, as it downloads) show here when they’re{' '}
            {song.entry.library ? (
              'in the song’s Captions slot in the Library.'
            ) : (
              <>
                saved as <code>{captionsFile(stem)}</code>.
              </>
            )}
          </p>
        </Empty>
      )}

      {refs?.problems.length ? <div className="border-t px-3 py-1 text-[10px] text-amber-700 dark:text-amber-300">{refs.problems.join(' · ')}</div> : null}
      <div className="border-t px-3 py-1.5 text-[10px] leading-snug text-muted-foreground">
        {tab === 'lyrics' ? (
          <>
            A reference, not the truth: written lyrics can miss sung words.{' '}
            <span className="underline decoration-amber-500 decoration-dotted decoration-2 underline-offset-[3px] dark:decoration-amber-400">Dotted</span>: not in the transcript’s line.
          </>
        ) : (
          'A reference, not the truth: captions are closer, but not perfect.'
        )}
      </div>
      {writers?.length ? (
        <div className="border-t px-3 py-1.5 text-[10px] leading-snug text-muted-foreground" data-songwriters>
          <span className="font-medium text-foreground">Contact the songwriter</span> for any doubt about a wording: {writers.join(', ')}
        </div>
      ) : null}
    </div>
  );
}
