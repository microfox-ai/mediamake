'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, ClipboardCopyIcon, ExternalLinkIcon, FolderOpenIcon, Loader2Icon, RefreshCwIcon, XIcon } from 'lucide-react';
import { Chip, TagRow } from '@/components/app-shell/explore';
import { Button } from '@/components/ui/button';
import { askFor, closestStyles, groupWords, NOTE_FIELDS, refKey, searchReferences, sheetOf, stylesFor, type Note, type Reference } from '@/lib/lyric-maker/references';
import { cardOf, type ShelfCard } from '@/lib/lyric-maker/shelf';
import { cn } from '@/lib/utils';
import { CopyByHand, useCopy } from './CopyByHand';
import { PAGE, references, sheetShown, useReferences, type StudyOpen } from './references-store';
import { useLyricMaker } from './store';
import { cards, useFocusedStyle } from './StylesPanel';

/*
 * References: the study the styles were made from, a row a record, searched with the page's search box,
 * each with the styles made from it (a click shows that style's card). A record no style covers yet shows
 * its closest styles and "Ask for this style". The notes' own words and the contact sheets are in the
 * person's study folder, not in MediaMake: with that folder open, each row shows them too.
 * Also the right pane's "Example references" for the style in focus.
 */

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const ASK_ID = (r: Reference) => `ask:${refKey(r)}`;

/** The notes' motion lines, as a person reads them. */
const MOTION: Record<Exclude<(typeof NOTE_FIELDS)[number], 'what'>, string> = {
  layout: 'Layout',
  enter: 'In',
  sustain: 'Holds',
  exit: 'Out',
  handover: 'Next',
  emphasis: 'Stands out',
};

/** Loads the records the first time something shows them, and the study folder opened before. */
function useLoaded() {
  const status = useReferences(s => s.status);
  useEffect(() => {
    void references.getState().load();
    void references.getState().restore();
  }, []);
  return status;
}

/** The records a style's card lists. */
const listedBy = (records: Reference[], styleId: string | null) => {
  const pins = new Set(styleId ? (cardOf(styleId)?.references?.pins ?? []) : []);
  return records.filter(r => pins.has(r.id));
};

/** While loading, or after it failed: one quiet line, or a sentence and "Try again". */
function NotLoaded({ status }: { status: string }) {
  if (status !== 'failed')
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2Icon className="size-3.5 animate-spin" /> Loading the references…
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" role="status">
      The references couldn&apos;t be loaded.
      <Button variant="outline" size="sm" className="h-8" onClick={() => void references.getState().load()}>
        <RefreshCwIcon /> Try again
      </Button>
    </div>
  );
}

/* ---------- A contact sheet, only while its row is in view ---------- */

function useInView<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(entries => setInView(entries.some(e => e.isIntersecting)), { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, inView];
}

/** The record's sheet as an object URL while wanted; revoked when its row leaves, the folder closes or the tab does. Null when it has none. */
function useSheet(record: Reference, folder: StudyOpen | null, wanted: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const handle = folder?.sheets ? folder.handle : null;
  useEffect(() => {
    if (!handle || !wanted) return;
    let live = true;
    let made: string | null = null;
    let done: (() => void) | null = null;
    void sheetOf(handle, record).then(blob => {
      if (!live || !blob) return;
      made = URL.createObjectURL(blob);
      done = sheetShown();
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      done?.();
      setUrl(null);
    };
  }, [handle, wanted, record]);
  return url;
}

/* ---------- A row ---------- */

/** A labelled line of chips. */
function ChipLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="w-14 shrink-0 pt-1.5 text-xs text-muted-foreground">{label}</span>
      <TagRow>{children}</TagRow>
    </div>
  );
}

function StyleChips({ styles }: { styles: ShelfCard[] }) {
  return styles.map(card => (
    <Chip key={card.id} small active={false} title={`Show ${card.name} in Styles`} onClick={() => references.getState().revealStyle(card.id)}>
      {card.name}
    </Chip>
  ));
}

function ReferenceRow({ record, note, folder, onAsk, asked }: { record: Reference; note?: Note; folder: StudyOpen | null; onAsk: () => void; asked: boolean }) {
  const [box, inView] = useInView<HTMLElement>();
  const sheet = useSheet(record, folder, inView);
  const [open, setOpen] = useState(false);
  const filters = useLyricMaker(s => s.filters);
  const setFilters = useLyricMaker(s => s.setFilters);
  const styles = useMemo(() => stylesFor(record.id, cards), [record.id]);
  const closest = useMemo(() => (styles.length ? [] : closestStyles(record, cards)), [styles, record]);
  const motion = note ? (Object.keys(MOTION) as (keyof typeof MOTION)[]).filter(field => note[field]) : [];
  const words = [record.unit, record.lead, ...record.tags].filter((word): word is string => !!word);
  const search = (word: string) => setFilters({ ...filters, q: filters.q?.trim().toLowerCase() === word ? '' : word });

  return (
    <article ref={box} aria-label={`Reference ${record.id}`} className="flex flex-col gap-2.5 rounded-xl border p-3">
      {sheet && (
        // a contact sheet from the person's own folder, as an object URL
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sheet} alt={`Frames of reference ${record.id}`} className="w-full rounded-lg border bg-muted object-contain" />
      )}
      <div className="flex min-w-0 flex-col gap-1">
        {note?.what ? (
          <p className={cn('text-sm leading-snug', !open && 'line-clamp-2')}>{note.what}</p>
        ) : (
          <h3 className="text-sm font-semibold leading-snug">{sentence(groupWords(record.group))}</h3>
        )}
        <p className="truncate text-xs text-muted-foreground">
          {note?.what ? `${groupWords(record.group)} · ${record.id}` : record.id}
        </p>
        {note?.what && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(current => !current)}
            className="w-fit cursor-pointer rounded-md text-xs font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {open ? 'Less' : motion.length ? 'Read all and its motion' : 'Read all'}
          </button>
        )}
        {open && motion.length > 0 && (
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {motion.map(field => (
              <div key={field} className="contents">
                <dt className="text-muted-foreground">{MOTION[field]}</dt>
                <dd>{note?.[field]}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {words.length > 0 && (
        <ChipLine label="Words">
          {words.map(word => (
            <Chip key={word} small active={filters.q?.trim().toLowerCase() === word} title={`Search for ${word}`} onClick={() => search(word)}>
              {word}
            </Chip>
          ))}
        </ChipLine>
      )}
      {styles.length > 0 ? (
        <ChipLine label={styles.length === 1 ? 'Style' : 'Styles'}>
          <StyleChips styles={styles} />
        </ChipLine>
      ) : (
        <>
          {closest.length > 0 && (
            <ChipLine label="Closest">
              <StyleChips styles={closest} />
            </ChipLine>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">No style is made from this one yet.</span>
            <Button variant="outline" size="sm" className="h-8" onClick={onAsk}>
              {asked ? <CheckIcon /> : <ClipboardCopyIcon />} {asked ? 'Copied' : 'Ask for this style'}
            </Button>
          </div>
        </>
      )}
      {record.pin && (
        <a href={record.pin} target="_blank" rel="noreferrer noopener" className="inline-flex w-fit items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
          Open the pin <ExternalLinkIcon className="size-3.5" />
        </a>
      )}
    </article>
  );
}

/* ---------- The tab ---------- */

/** The study folder: what it holds and the one action, where the browser can open folders. */
function FolderBar() {
  const folder = useReferences(s => s.folder);
  const folderLine = useReferences(s => s.folderLine);
  const opening = useReferences(s => s.opening);
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick('showDirectoryPicker' in window), []);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
      {folder ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            Showing the notes{folder.sheets ? ' and contact sheets' : ''} from <span className="font-medium text-foreground">{folder.name}</span>, on this computer only.
          </p>
          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => void references.getState().forgetFolder()}>
            <XIcon className="size-3.5" /> Forget this folder
          </Button>
        </div>
      ) : (
        <>
          <p>The notes and contact sheets for these references are kept in the study folder, not in MediaMake. Open it to read them here.</p>
          {canPick ? (
            <Button variant="outline" size="sm" className="h-8 w-fit" disabled={opening} onClick={() => void references.getState().openFolder()}>
              {opening ? <Loader2Icon className="animate-spin" /> : <FolderOpenIcon />} Show my reference folder
            </Button>
          ) : (
            <p>Opening a folder needs Chrome or Edge.</p>
          )}
        </>
      )}
      {folderLine && (
        <p className="text-foreground" role="status">
          {folderLine}
        </p>
      )}
    </div>
  );
}

export function ReferencesPanel() {
  const status = useLoaded();
  const records = useReferences(s => s.records);
  const forStyle = useReferences(s => s.forStyle);
  const shown = useReferences(s => s.shown);
  const folder = useReferences(s => s.folder);
  const filters = useLyricMaker(s => s.filters);
  const setFilters = useLyricMaker(s => s.setFilters);
  const { copied, copy, byHand, closeByHand } = useCopy();
  const notes = folder?.notes ?? undefined;
  const matched = useMemo(() => searchReferences(forStyle ? listedBy(records, forStyle) : records, filters.q, notes), [records, forStyle, filters.q, notes]);
  const narrowed = !!(filters.q?.trim() || forStyle);
  const rest = matched.length - shown;

  return (
    <div className="flex flex-col gap-3">
      <FolderBar />
      {status !== 'ready' ? (
        <NotLoaded status={status} />
      ) : (
        <>
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {narrowed ? `${matched.length} of ${records.length}` : records.length} references
            </p>
            {forStyle && (
              <Chip active title="Show every reference" small onClick={() => references.getState().clearFor()}>
                For {cardOf(forStyle)?.name ?? forStyle} <XIcon className="size-3" aria-hidden />
              </Chip>
            )}
          </div>
          {matched.length ? (
            <div className="flex flex-col gap-3">
              {matched.slice(0, shown).map(record => (
                <ReferenceRow
                  key={refKey(record)}
                  record={record}
                  note={notes?.get(refKey(record))}
                  folder={folder}
                  asked={copied === ASK_ID(record)}
                  onAsk={() => void copy(ASK_ID(record), { title: 'Ask for this style', label: 'What to ask Claude', text: askFor(record, notes?.get(refKey(record))) })}
                />
              ))}
              {rest > 0 && (
                <Button variant="outline" size="sm" className="self-center" onClick={() => references.getState().more()}>
                  Show more ({Math.min(PAGE, rest)} of {rest} left)
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No reference matches.
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilters({ ...filters, q: '' });
                  references.getState().clearFor();
                }}
              >
                <XIcon /> Clear the search
              </Button>
            </div>
          )}
        </>
      )}
      <CopyByHand what={byHand} onClose={closeByHand} />
    </div>
  );
}

/* ---------- The right pane's "Example references" ---------- */

const EXAMPLES = 6;

/** For the style in focus: up to six of the records its card lists, then "Show all N". */
export function ExampleReferences() {
  const styleId = useFocusedStyle();
  const card = styleId ? cardOf(styleId) : undefined;
  const listsAny = !!card?.references?.pins?.length;
  if (!card) return <p className="text-xs text-muted-foreground">Pick a style to see the references it was made from.</p>;
  if (!listsAny) return <p className="text-xs text-muted-foreground">{card.name} lists no references.</p>;
  return <Examples card={card} />;
}

function Examples({ card }: { card: ShelfCard }) {
  const status = useLoaded();
  const records = useReferences(s => s.records);
  const notes = useReferences(s => s.folder?.notes ?? null);
  const listed = useMemo(() => listedBy(records, card.id), [records, card.id]);
  if (status !== 'ready') return <NotLoaded status={status} />;
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-xl border">
        {listed.slice(0, EXAMPLES).map(record => {
          const what = notes?.get(refKey(record))?.what;
          const words = [record.unit, record.lead].filter(Boolean).join(' · ');
          return (
            <li key={refKey(record)} className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
              <span className="truncate text-xs" title={what}>
                {what ?? sentence(groupWords(record.group))}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">{what ? [groupWords(record.group), words].filter(Boolean).join(' · ') : words || record.id}</span>
            </li>
          );
        })}
      </ul>
      <Button variant="ghost" size="sm" className="h-8 w-fit px-2 text-xs" onClick={() => references.getState().showFor(card.id)}>
        Show all {listed.length}
      </Button>
    </div>
  );
}
