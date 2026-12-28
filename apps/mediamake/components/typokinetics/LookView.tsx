'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, PlusIcon, RotateCcwIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { VideoThumb } from '@/components/catalog/video';
import { Hint } from '@/components/revisions/keyboard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MOST_ITEMS, MOST_NOTE } from '@/lib/typokinetics/cart';
import { fontLook, kindOf, takesFont, type Look } from '@/lib/typokinetics/catalog';
import { customMix, FACES, type Face, type FontMix } from '@/lib/typokinetics/font-mixes';
import { layoutOf } from '@/lib/typokinetics/layouts';
import { settingLines } from '@/lib/typokinetics/settings';
import { cn } from '@/lib/utils';
import { CopyByHand, useCopy } from './CopyByHand';
import { ANOTHER_FACE, faceName, FaceRow } from './FontMixBuilder';
import { FontSpecimen } from './FontSpecimen';
import { FRAMES, LayoutStage } from './LayoutStage';
import { useCardFailure } from './live-cards';
import { MOST_MIXES, useLook, useSelector, useShownLooks, useStarCount } from './selector-store';
import { SettingControls } from './SettingControls';
import { SharedMixInfo, ShareMixButton } from './ShareMix';
import { StylePicture } from './StylePicture';
import { TryFont, TryFrame, TryWordsField } from './TryIn';

/*
 * One look, open in the page's view (in place of the list): what it is tried in and its settings on
 * the left, its picture playing large beside them, and + Add to cart at the top, always in sight. The
 * font, the words and the frame it is tried in are never copied into the prompt; a setting changed on
 * it is.
 */

const sameFaces = (a: Face[], b: Face[]) =>
  a.length === b.length && a.every((face, i) => face.family === b[i].family && face.weight === b[i].weight && !!face.italic === !!b[i].italic && !!face.caps === !!b[i].caps);

/** The picture never grows taller than this much of the window, so the settings and the picture are seen together. */
const MOST_TALL = '66dvh';

function Picture({ look }: { look: Look }) {
  const failure = useCardFailure(look.style ?? '');
  const shape = useSelector(s => s.frame);
  const layout = look.layout ? layoutOf(look.layout) : undefined;
  const frame = layout ? FRAMES[shape] : FRAMES.wide;
  const ratio = frame.width / frame.height;
  return (
    <div className="relative mx-auto w-full overflow-hidden rounded-xl border bg-[#0b0b0d]" style={{ aspectRatio: `${frame.width} / ${frame.height}`, maxWidth: `calc(${MOST_TALL} * ${ratio})` }}>
      {look.style ? (
        <>
          <VideoThumb id={look.id} title={look.name} />
          {!failure && <StylePicture look={look} slot="player" />}
          {failure && <p className="absolute inset-x-2 bottom-2 rounded-md bg-background/90 px-2 py-1 text-xs">Couldn&apos;t draw this one: {failure}</p>}
        </>
      ) : layout ? (
        <LayoutStage layout={layout} playing lookKey={look.key} shape={shape} />
      ) : (
        look.mix && <FontSpecimen mix={look.mix} />
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium">{label}</span>
      {children}
    </div>
  );
}

const heading = 'text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

/** The faces of a font mix, each one changeable: a changed mix is a mix of the person's own. */
function Faces({ mix, faces, onChange, onReset }: { mix: FontMix; faces: Face[]; onChange: (faces: Face[]) => void; onReset?: () => void }) {
  const { least, most } = FACES[mix.kind];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-muted-foreground">
        {onReset ? 'Changed: it is now a mix of your own. Adding it to the cart keeps it under My own.' : 'Change a font, its weight or its capitals to make a mix of your own from this one.'}
      </p>
      <ul className="flex flex-col gap-3">
        {faces.map((face, i) => (
          <FaceRow
            key={i}
            label={faceName(mix.kind, i)}
            face={face}
            onChange={next => onChange(faces.map((old, n) => (n === i ? next : old)))}
            onRemove={mix.kind === 'group' && faces.length > least ? () => onChange(faces.filter((_, n) => n !== i)) : undefined}
          />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {mix.kind === 'group' && faces.length < most && (
          <Button variant="outline" size="sm" className="h-8" onClick={() => onChange([...faces, ANOTHER_FACE])}>
            <PlusIcon className="size-3.5" /> Another font
          </Button>
        )}
        {onReset && (
          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs" onClick={onReset}>
            <RotateCcwIcon className="size-3" /> Back to {mix.name}
          </Button>
        )}
      </div>
    </div>
  );
}

/** What goes into the cart's prompt for the look as it is set now. */
function Prompt({ look }: { look: Look }) {
  const values = useSelector(s => s.settings[look.key]);
  const text = useMemo(() => {
    const lines = settingLines(look, values);
    return lines.length ? `${look.prompt}\n\nSettings I changed on it (build it with these):\n${lines.join('\n')}` : look.prompt;
  }, [look, values]);
  const { copied, copy, byHand, closeByHand } = useCopy();
  return (
    <section aria-label="What the AI is told" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className={heading}>What the AI is told</h3>
        <button
          type="button"
          onClick={() => void copy('look', { title: `Copy the prompt of ${look.name}`, label: 'The prompt', text })}
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {copied === 'look' ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
          {copied === 'look' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre tabIndex={0} className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-2.5 font-mono text-[11px] leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {text}
      </pre>
      <CopyByHand what={byHand} onClose={closeByHand} />
    </section>
  );
}

function View({ opened }: { opened: Look }) {
  // a font mix whose faces were changed here is a mix of the person's own; null while it is as it came
  const [faces, setFaces] = useState<Face[] | null>(null);
  const look = useMemo(() => {
    if (!opened.mix || !faces || sameFaces(faces, opened.mix.faces)) return opened;
    const mix = customMix(opened.mix.kind, faces);
    return mix ? fontLook(mix) : opened;
  }, [opened, faces]);
  const edited = look !== opened;

  const starred = useSelector(s => s.stars.includes(look.key));
  const stars = useStarCount(look.key);
  const signedIn = useSelector(s => s.signedIn);
  const item = useSelector(s => s.cart.items.find(one => one.key === look.key));
  const full = useSelector(s => s.cart.items.length >= MOST_ITEMS && !s.cart.items.some(one => one.key === look.key));
  const saved = useSelector(s => !!look.mix?.custom && s.mixes.some(mix => mix.id === look.id));
  const mixesFull = useSelector(s => s.mixes.length >= MOST_MIXES);
  const font = useSelector(s => s.font);
  const star = useSelector(s => s.star);
  const add = useSelector(s => s.add);
  const remove = useSelector(s => s.remove);
  const note = useSelector(s => s.note);
  const saveMix = useSelector(s => s.saveMix);
  const deleteMix = useSelector(s => s.deleteMix);
  const openLook = useSelector(s => s.openLook);
  const resetLook = useSelector(s => s.resetLook);
  const frame = useSelector(s => s.frame);
  const changed = useSelector(s => Object.keys(s.settings[opened.key] ?? {}).length > 0);
  // anything in the sidebar that is not as the look came: its settings or faces, the font and the frame it is tried in
  const canReset = changed || edited || (!opened.mix && !!font) || (!!opened.layout && frame !== 'wide');
  const reset = () => {
    resetLook(opened.key);
    setFaces(null);
  };
  const { shown } = useShownLooks();
  const at = shown.findIndex(one => one.key === opened.key);
  const kind = kindOf(look.kind);

  const toggleCart = () => {
    if (item) return remove(look.key);
    // a mix of the person's own is kept among their mixes too, while there is room; the cart carries its own copy either way
    add(look.mix?.custom && !(mixesFull && !saved) ? saveMix(look.mix) : look);
  };

  return (
    <section aria-label={look.name} className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-2.5">
        <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2" onClick={() => openLook(null)}>
          <ArrowLeftIcon className="size-4" />
          {kind.label}
        </Button>
        {at >= 0 && shown.length > 1 && (
          <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
            <Hint label={`The ${kind.one} before`} side="bottom">
              <Button variant="ghost" className="size-8 p-0" disabled={at === 0} aria-label={`The ${kind.one} before`} onClick={() => openLook(shown[at - 1].key)}>
                <ChevronLeftIcon className="size-4" />
              </Button>
            </Hint>
            <span className="tabular-nums">
              {at + 1} of {shown.length}
            </span>
            <Hint label={`The next ${kind.one}`} side="bottom">
              <Button variant="ghost" className="size-8 p-0" disabled={at === shown.length - 1} aria-label={`The next ${kind.one}`} onClick={() => openLook(shown[at + 1].key)}>
                <ChevronRightIcon className="size-4" />
              </Button>
            </Hint>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2 max-sm:w-full">
          {/* a mix that is not kept can't be starred: stars are for what the tabs show */}
          {(!look.mix?.custom || saved) && (
            <Hint label={starred ? 'Take your star away' : signedIn === false ? 'Star it: kept in this browser, and counted for everyone once you sign in' : 'Star it'} side="bottom">
              <Button variant="outline" className="h-10 gap-1.5 px-3" aria-pressed={starred} onClick={() => star(look.key)}>
                <StarIcon className={cn('size-4', starred && 'text-amber-500')} fill={starred ? 'currentColor' : 'none'} />
                {starred ? 'Starred' : 'Star'}
                {stars > 0 && <span className="tabular-nums text-muted-foreground">{stars}</span>}
              </Button>
            </Hint>
          )}
          <Button
            size="lg"
            variant={item ? 'secondary' : 'default'}
            disabled={full}
            aria-pressed={!!item}
            title={item ? 'Take it out of the cart' : undefined}
            onClick={toggleCart}
            className="h-10 gap-2 px-6 text-sm font-semibold shadow-sm max-sm:flex-1"
          >
            {item ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
            {item ? 'In the cart' : full ? 'The cart is full' : 'Add to cart'}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <aside aria-label="Try it and set it" className="order-2 flex shrink-0 flex-col gap-6 border-t p-4 md:order-1 md:w-64 md:overflow-y-auto md:border-r md:border-t-0 xl:w-80">
          <Button variant="outline" size="sm" className="h-9 w-full gap-1.5" disabled={!canReset} onClick={reset} title="Its own settings again, and no font or frame of yours. Your words stay.">
            <RotateCcwIcon className="size-3.5" /> Reset everything here
          </Button>
          <section className="flex flex-col gap-3">
            <div>
              <h3 className={heading}>Try it in</h3>
              <p className="mt-0.5 text-[11px] text-muted-foreground">For trying only: none of this is copied into the prompt.</p>
            </div>
            {!look.mix && (
              <Field label="Font">
                <TryFont />
                {look.style && font && !takesFont(look) && <p className="text-[11px] text-muted-foreground">It draws its own lettering, so it is not shown in {font}.</p>}
              </Field>
            )}
            {look.layout && (
              <Field label="Frame">
                <TryFrame />
              </Field>
            )}
            <Field label="Your words">
              <TryWordsField />
            </Field>
          </section>
          <section className="flex flex-col gap-3">
            <h3 className={heading}>{look.mix ? 'Its fonts' : 'Settings'}</h3>
            {opened.mix ? <Faces mix={opened.mix} faces={faces ?? opened.mix.faces} onChange={setFaces} onReset={edited ? () => setFaces(null) : undefined} /> : <SettingControls look={look} />}
          </section>
        </aside>

        {/* on a phone its two parts stand in the page's own column, the picture above the settings and the words below them */}
        <div className="contents md:order-2 md:flex md:min-w-0 md:flex-1 md:flex-col md:gap-4 md:overflow-y-auto md:p-4 md:[&>*]:shrink-0">
          <div className="order-1 flex shrink-0 flex-col gap-4 p-4 md:p-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold leading-tight">{look.name}</h2>
              <Badge variant="secondary">{kind.label}</Badge>
              <Badge variant="outline">{edited ? 'Your change' : look.group}</Badge>
            </div>
            <Picture look={look} />
            {item ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">Your note</span>
                <Textarea value={item.note} onChange={e => note(look.key, e.target.value)} maxLength={MOST_NOTE} rows={2} placeholder="How will you use it? For the chorus only, for the hero words…" className="resize-none text-sm" />
              </label>
            ) : (
              <p className="text-xs text-muted-foreground">Add it to the cart to write beside it how you will use it.</p>
            )}
          </div>
          <div className="order-3 flex shrink-0 flex-col gap-4 border-t p-4 md:border-t-0 md:p-0">
            <p className="max-w-3xl text-sm text-muted-foreground">{look.about}</p>
            <Prompt look={look} />
            {/* a font mix can live in the cloud: a mix of the person's own can be saved for everyone, a saved one says who made it */}
            {look.mix?.custom && <ShareMixButton mix={look.mix} />}
            {look.mix && <SharedMixInfo lookKey={look.key} />}
            {saved && (
              <button
                type="button"
                onClick={() => deleteMix(look.id)}
                className="inline-flex cursor-pointer items-center gap-1 self-start rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-destructive hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <Trash2Icon className="size-3" /> Delete this mix of mine
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The open look's key, when the page has that look. */
export function useOpenLook(): Look | undefined {
  const open = useSelector(s => s.open);
  return useLook(open);
}

export function LookView() {
  const look = useOpenLook();
  // a new look starts fresh: its own faces, its own scroll
  return look ? <View key={look.key} opened={look} /> : null;
}
