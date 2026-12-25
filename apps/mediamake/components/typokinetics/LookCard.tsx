'use client';

import { memo, useRef, useState } from 'react';
import { CheckIcon, PlusIcon, StarIcon } from 'lucide-react';
import { VideoThumb } from '@/components/catalog/video';
import { Hint } from '@/components/revisions/keyboard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inCart, MOST_ITEMS } from '@/lib/typokinetics/cart';
import { takesFont, type Look } from '@/lib/typokinetics/catalog';
import { layoutOf } from '@/lib/typokinetics/layouts';
import { cn } from '@/lib/utils';
import { FontSpecimen } from './FontSpecimen';
import { LayoutStage } from './LayoutStage';
import { hoverCard, leaveCard, useCardFailure, useLiveSlot } from './live-cards';
import { useInView, useLessMotion } from './measure';
import { useSelector, useStarCount } from './selector-store';
import { StylePicture } from './StylePicture';

/*
 * One look: its picture (the style live, the layout drawn, or the font mix set), a star with how many
 * it has, its name (the card opens it in the view), the line about it, and + Add, which puts it in
 * the cart.
 */

/** A look drawn by a style: a still, or the style playing, when the page hands this card a frame. */
function StyleFrame({ look }: { look: Look }) {
  const box = useRef<HTMLDivElement>(null);
  const slot = useLiveSlot(look.style!, box);
  const failure = useCardFailure(look.style!);
  const font = useSelector(s => s.font);
  return (
    <div ref={box} className="absolute inset-0">
      {!failure && <StylePicture look={look} slot={slot} />}
      {failure ? (
        <div className="absolute inset-x-1.5 bottom-1.5 z-20 flex">
          <Hint label={failure}>
            <span tabIndex={0} className="truncate rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              Couldn&apos;t draw this one
            </span>
          </Hint>
        </div>
      ) : (
        font &&
        !takesFont(look) && (
          <Hint label={`It draws its own lettering, so it is not shown in ${font}.`}>
            <Badge variant="secondary" tabIndex={0} className="absolute bottom-1.5 left-1.5 z-20 px-1.5 py-0 text-[10px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              Own lettering
            </Badge>
          </Hint>
        )
      )}
    </div>
  );
}

/** A plain layout: it plays while it is in view (under the pointer only, for someone who asked for less motion). */
function LayoutFrame({ look, hovered }: { look: Look; hovered: boolean }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const less = useLessMotion();
  const layout = layoutOf(look.layout!);
  return (
    <div ref={ref} className="absolute inset-0">
      {layout && inView && <LayoutStage layout={layout} playing={less ? hovered : true} lookKey={look.key} />}
    </div>
  );
}

function FontFrame({ look }: { look: Look }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="absolute inset-0">
      {inView && look.mix && <FontSpecimen mix={look.mix} />}
    </div>
  );
}

export const LookCard = memo(function LookCard({ look }: { look: Look }) {
  const starred = useSelector(s => s.stars.includes(look.key));
  const stars = useStarCount(look.key);
  const added = useSelector(s => inCart(s.cart, look.key));
  const full = useSelector(s => s.cart.items.length >= MOST_ITEMS && !inCart(s.cart, look.key));
  const star = useSelector(s => s.star);
  const add = useSelector(s => s.add);
  const remove = useSelector(s => s.remove);
  const openLook = useSelector(s => s.openLook);
  const [hovered, setHovered] = useState(false);
  return (
    <article
      data-look={look.key}
      className="group relative flex flex-col gap-2.5"
      onPointerEnter={e => {
        if (e.pointerType !== 'mouse') return;
        setHovered(true);
        if (look.style) hoverCard(look.style);
      }}
      onPointerLeave={() => {
        setHovered(false);
        if (look.style) leaveCard(look.style);
      }}
    >
      <div className="relative rounded-xl transition-shadow group-hover:shadow-md">
        <VideoThumb id={look.id} title={look.name} className="rounded-xl border" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl [&_[tabindex]]:pointer-events-auto">
          {look.style ? <StyleFrame look={look} /> : look.layout ? <LayoutFrame look={look} hovered={hovered} /> : <FontFrame look={look} />}
        </div>
        {/* a hairline edge over whatever is drawn, so a dark picture never melts into a dark page */}
        <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-border" aria-hidden />
        <Hint label={starred ? 'Take your star away' : 'Star it'}>
          <button
            type="button"
            aria-pressed={starred}
            aria-label={`${starred ? 'Take your star away' : 'Star it'}${stars > 0 ? `: ${stars} ${stars === 1 ? 'star' : 'stars'}` : ''}`}
            onClick={() => star(look.key)}
            className={cn(
              'absolute right-1.5 top-1.5 z-20 inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1 rounded-full bg-background/90 shadow-sm outline-none transition-opacity hover:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50',
              stars > 0 && 'px-2.5',
              // a look with stars always shows them; one with none shows its star under the pointer
              starred || stars > 0 ? 'text-foreground' : 'text-muted-foreground hover:text-foreground sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100',
            )}
          >
            <StarIcon className={cn('size-4', starred && 'text-amber-500')} fill={starred ? 'currentColor' : 'none'} />
            {stars > 0 && <span className="text-xs font-medium tabular-nums">{stars}</span>}
          </button>
        </Hint>
      </div>
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="truncate text-sm font-semibold leading-snug">
            <button
              type="button"
              onClick={() => openLook(look.key)}
              className="cursor-pointer text-left underline-offset-4 outline-none after:absolute after:inset-0 after:z-10 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
            >
              {look.name}
            </button>
          </h3>
          <p className="line-clamp-2 text-xs text-muted-foreground">{look.about}</p>
        </div>
        {/* above the card's own button, so it adds instead of opening */}
        <Button
          size="sm"
          variant={added ? 'secondary' : 'outline'}
          aria-pressed={added}
          disabled={full}
          title={full ? 'The cart is full' : undefined}
          onClick={() => (added ? remove(look.key) : add(look))}
          className="relative z-20 h-8 shrink-0 gap-1 px-2.5"
        >
          {added ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
          {added ? 'Added' : 'Add'}
        </Button>
      </div>
    </article>
  );
});
