'use client';

import { CheckIcon, CopyIcon, PlusIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { VideoThumb } from '@/components/catalog/video';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { inCart, MOST_ITEMS, MOST_NOTE } from '@/lib/typokinetics/cart';
import { kindOf, takesFont, type Look } from '@/lib/typokinetics/catalog';
import { faceLabel } from '@/lib/typokinetics/font-mixes';
import { layoutOf } from '@/lib/typokinetics/layouts';
import { CopyByHand, useCopy } from './CopyByHand';
import { FontSpecimen } from './FontSpecimen';
import { LayoutStage } from './LayoutStage';
import { useCardFailure } from './live-cards';
import { useLook, useSelector } from './selector-store';
import { StylePicture } from './StylePicture';

/*
 * One look, opened: its picture playing large, what it is, the prompt that goes into the cart for it,
 * and the same star and + Add as its card, with the note once it is in the cart.
 */

function Picture({ look }: { look: Look }) {
  const failure = useCardFailure(look.style ?? '');
  const layout = look.layout ? layoutOf(look.layout) : undefined;
  return (
    <div className="relative overflow-hidden rounded-lg border">
      <VideoThumb id={look.id} title={look.name} />
      {look.style ? !failure && <StylePicture look={look} slot="player" /> : layout ? <LayoutStage layout={layout} playing /> : look.mix && <FontSpecimen mix={look.mix} />}
      {look.style && failure && <p className="absolute inset-x-2 bottom-2 rounded-md bg-background/90 px-2 py-1 text-xs">Couldn&apos;t draw this one: {failure}</p>}
    </div>
  );
}

function Body({ look }: { look: Look }) {
  const starred = useSelector(s => s.stars.includes(look.key));
  const item = useSelector(s => s.cart.items.find(one => one.key === look.key));
  const full = useSelector(s => s.cart.items.length >= MOST_ITEMS && !inCart(s.cart, look.key));
  const saved = useSelector(s => !!look.mix?.custom && s.mixes.some(mix => mix.id === look.id));
  const font = useSelector(s => s.font);
  const star = useSelector(s => s.star);
  const add = useSelector(s => s.add);
  const remove = useSelector(s => s.remove);
  const note = useSelector(s => s.note);
  const deleteMix = useSelector(s => s.deleteMix);
  const { copied, copy, byHand, closeByHand } = useCopy();
  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <DialogTitle>{look.name}</DialogTitle>
          <Badge variant="secondary">{kindOf(look.kind).label}</Badge>
          <Badge variant="outline">{look.group}</Badge>
        </div>
        <DialogDescription>{look.about}</DialogDescription>
      </DialogHeader>

      <div className="grid min-h-0 gap-4 overflow-y-auto md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-2">
          <Picture look={look} />
          {look.style && font && (
            <p className="text-xs text-muted-foreground">{takesFont(look) ? `Shown in ${font}, the font picked for the page.` : `It draws its own lettering, so it is not shown in ${font}.`}</p>
          )}
          {look.mix && (
            <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
              {look.mix.faces.map((face, i) => (
                <li key={i}>
                  {look.mix!.kind === 'pair' && <span className="text-foreground">{i === 0 ? 'Hero: ' : 'Normal: '}</span>}
                  {faceLabel(face)}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex gap-2">
            <Button className="flex-1" variant={item ? 'secondary' : 'default'} disabled={full} onClick={() => (item ? remove(look.key) : add(look))}>
              {item ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
              {item ? 'In the cart' : full ? 'The cart is full' : 'Add to cart'}
            </Button>
            {/* a mix that only the cart still has can't be starred: stars are for what the tabs show */}
            {(!look.mix?.custom || saved) && (
              <Button variant="outline" aria-pressed={starred} onClick={() => star(look.key)}>
                <StarIcon className={starred ? 'size-4 text-amber-500' : 'size-4'} fill={starred ? 'currentColor' : 'none'} />
                {starred ? 'Starred' : 'Star'}
              </Button>
            )}
          </div>
          {item && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Your note</span>
              <Textarea
                value={item.note}
                onChange={e => note(look.key, e.target.value)}
                maxLength={MOST_NOTE}
                rows={3}
                placeholder="How will you use it? For the chorus only, for the hero words…"
                className="resize-none text-sm"
              />
            </label>
          )}
          <div className="flex min-h-0 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">What the AI is told</span>
              <button
                type="button"
                onClick={() => void copy('look', { title: `Copy the prompt of ${look.name}`, label: 'The prompt', text: look.prompt })}
                className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {copied === 'look' ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
                {copied === 'look' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre tabIndex={0} className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-2.5 font-mono text-[11px] leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:max-h-72">
              {look.prompt}
            </pre>
          </div>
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
      <CopyByHand what={byHand} onClose={closeByHand} />
    </>
  );
}

export function LookDialog() {
  const open = useSelector(s => s.open);
  const openLook = useSelector(s => s.openLook);
  const look = useLook(open);
  return (
    <Dialog open={!!look} onOpenChange={next => !next && openLook(null)}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-4xl">{look && <Body look={look} />}</DialogContent>
    </Dialog>
  );
}
