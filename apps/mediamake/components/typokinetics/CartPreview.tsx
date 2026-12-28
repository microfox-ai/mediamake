'use client';

import { useMemo } from 'react';
import { ArrowLeftIcon, FlaskConicalIcon } from 'lucide-react';
import { VideoThumb } from '@/components/catalog/video';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { facesOf, kindOf, type Faces, type Look } from '@/lib/typokinetics/catalog';
import { layoutOf } from '@/lib/typokinetics/layouts';
import { changedOf } from '@/lib/typokinetics/settings';
import { USE_ON } from '@/lib/typokinetics/cart';
import { FontSpecimen } from './FontSpecimen';
import { LayoutStage } from './LayoutStage';
import { useCardFailure } from './live-cards';
import { lookNow, useSelector } from './selector-store';
import { StylePicture } from './StylePicture';
import { TryWords } from './TryIn';

/*
 * The cart, played (experimental): every effect and layout in the cart plays in the view, in the faces
 * of the cart's font mix, with the settings changed on it, on the person's words. It is the nearest
 * the page can come to the whole setup: each pick still plays on its own, since the page cannot put
 * one style's effect inside another's layout. What an AI is asked to build is the prompt, not this.
 */

/** At most this many looks play at once. */
const MOST = 4;

function Playing({ look, faces }: { look: Look; faces: Faces | null }) {
  const failure = useCardFailure(look.style ?? '');
  const layout = look.layout ? layoutOf(look.layout) : undefined;
  const item = useSelector(s => s.cart.items.find(one => one.key === look.key));
  const changed = useSelector(s => changedOf(look, s.settings[look.key]).length);
  const use = USE_ON.find(one => one.on === item?.on);
  return (
    <article className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <h3 className="text-sm font-semibold">{look.name}</h3>
        <Badge variant="secondary">{kindOf(look.kind).label}</Badge>
        {use && <Badge variant="outline">{use.label}</Badge>}
        {changed > 0 && (
          <Badge variant="outline">
            {changed} {changed === 1 ? 'setting' : 'settings'} changed
          </Badge>
        )}
      </div>
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-[#0b0b0d]">
        {look.style ? (
          <>
            <VideoThumb id={look.id} title={look.name} />
            {!failure && <StylePicture look={look} slot="player" faces={faces ?? undefined} />}
            {failure && <p className="absolute inset-x-2 bottom-2 rounded-md bg-background/90 px-2 py-1 text-xs">Couldn&apos;t draw this one: {failure}</p>}
          </>
        ) : (
          layout && <LayoutStage layout={layout} playing lookKey={look.key} font={faces?.normal} />
        )}
      </div>
      {item?.note.trim() && <p className="text-xs text-muted-foreground">Your note: {item.note.trim()}</p>}
    </article>
  );
}

export function CartPreview() {
  const cart = useSelector(s => s.cart);
  const cloud = useSelector(s => s.cloud);
  const mixes = useSelector(s => s.mixes);
  const setPreviewing = useSelector(s => s.setPreviewing);
  // the looks as the page has them now; a look it no longer has can't be played
  const looks = useMemo(
    () => cart.items.map(item => lookNow(item.key)).filter((look): look is Look => !!look),
    // the shared and own mixes are what a font look is read from
    [cart.items, cloud, mixes],
  );
  const mix = looks.find(look => look.mix)?.mix;
  const faces = mix ? facesOf(mix) : null;
  const drawn = looks.filter(look => look.style || look.layout);
  const playing = drawn.slice(0, MOST);
  return (
    <section aria-label="Preview of the cart" className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2.5">
        <Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2" onClick={() => setPreviewing(false)}>
          <ArrowLeftIcon className="size-4" />
          Back
        </Button>
        <h2 className="text-sm font-semibold">Preview of the cart</h2>
        <Badge variant="outline" className="gap-1 border-amber-500/50 text-amber-700 dark:text-amber-400">
          <FlaskConicalIcon className="size-3" /> Experimental · alpha
        </Badge>
        <div className="ml-auto">
          <TryWords />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="mb-4 max-w-3xl text-xs text-muted-foreground">
          Each effect and layout in the cart plays here on its own, {faces ? `in the cart's font mix (${mix!.name})` : 'in its own fonts (the cart has no font mix)'}, with the settings you changed, on your words. The page can&apos;t yet put one
          look&apos;s effect inside another&apos;s layout, or play an effect on hero words only: the prompt asks for that, and this shows the parts.
        </p>
        {mix && (
          <div className="mb-4 flex items-center gap-3 rounded-xl border bg-card p-3">
            <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg border">
              <FontSpecimen mix={mix} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">{mix.name}</p>
              <p className="text-xs text-muted-foreground">
                Hero words in {faces!.hero}
                {faces!.normal !== faces!.hero ? `, the rest in ${faces!.normal}` : ''}. A style that draws its own lettering keeps it.
              </p>
            </div>
          </div>
        )}
        {playing.length ? (
          <div className={playing.length === 1 ? 'mx-auto max-w-4xl' : 'grid gap-5 xl:grid-cols-2'}>
            {playing.map(look => (
              <Playing key={look.key} look={look} faces={faces} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 py-16 text-center">
            <p className="text-sm font-medium">Nothing to play yet</p>
            <p className="max-w-sm text-xs text-muted-foreground">Add a word effect, a sentence effect or a layout to the cart. A font mix alone sets the faces they play in.</p>
          </div>
        )}
        {drawn.length > MOST && (
          <p className="mt-4 text-xs text-muted-foreground">
            The first {MOST} of {drawn.length} are playing.
          </p>
        )}
      </div>
    </section>
  );
}
