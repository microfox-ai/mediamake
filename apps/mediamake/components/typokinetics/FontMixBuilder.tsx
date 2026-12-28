'use client';

import { useEffect, useMemo, useState } from 'react';
import { BookmarkIcon, CheckIcon, PlusIcon, XIcon } from 'lucide-react';
import { Chip } from '@/components/app-shell/explore';
import { findGoogleFont, FontPicker, useFontVariants } from '@/components/editor/presets/form/inputs/font-picker';
import { Hint } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { inCart, MOST_ITEMS } from '@/lib/typokinetics/cart';
import { fontLook } from '@/lib/typokinetics/catalog';
import { customMix, FACES, KIND_LABEL, type Face, type FontMixKind } from '@/lib/typokinetics/font-mixes';
import { cn } from '@/lib/utils';
import { FontSpecimen } from './FontSpecimen';
import { MOST_MIXES, useSelector } from './selector-store';
import { ShareMixButton } from './ShareMix';

/*
 * A font mix of the person's own: one font, a hero font with a normal one, or a group that takes
 * turns from shot to shot, each picked from every Google font (shown in its own face), with its
 * weight, italic and capitals. What is being built shows beside it; a Cohort member can save it for
 * everyone; it can be kept among the mixes
 * and added to the cart like any other.
 */

const START: Record<FontMixKind, Face[]> = {
  single: [{ family: 'Bebas Neue', weight: 400, caps: true }],
  pair: [
    { family: 'Bebas Neue', weight: 400, caps: true },
    { family: 'Inter', weight: 500 },
  ],
  group: [
    { family: 'Bebas Neue', weight: 400, caps: true },
    { family: 'Playfair Display', weight: 700, italic: true },
    { family: 'Permanent Marker', weight: 400 },
  ],
};

const KINDS: FontMixKind[] = ['single', 'pair', 'group'];

/** What a face of a mix is for. */
export const faceName = (kind: FontMixKind, i: number): string => (kind === 'single' ? 'Font' : kind === 'pair' ? (i === 0 ? 'Hero' : 'Normal') : `Shot ${i + 1}`);

/** The face a group gets when another is asked for. */
export const ANOTHER_FACE: Face = { family: 'Oswald', weight: 600 };

/** The weight a font has that is nearest the one asked for. */
const nearest = (weights: string[], wanted: number): number => weights.map(Number).reduce((best, weight) => (Math.abs(weight - wanted) < Math.abs(best - wanted) ? weight : best), Number(weights[0] ?? 400));

const toggle = 'h-8 px-2.5 text-xs aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background';

/** One face of a mix: its font (any Google font, shown in its own face), weight, italic and capitals. */
export function FaceRow({ label, face, onChange, onRemove }: { label: string; face: Face; onChange: (face: Face) => void; onRemove?: () => void }) {
  const variants = useFontVariants(findGoogleFont(face.family));
  const style = face.italic ? 'italic' : 'normal';
  const weights = variants?.[style] ?? variants?.normal ?? [];
  const hasItalic = !!variants?.italic?.length;
  // a font just picked may not have the weight or the italic the last one had: the nearest it has
  useEffect(() => {
    if (!variants) return;
    const italic = face.italic && hasItalic;
    const list = variants[italic ? 'italic' : 'normal'] ?? Object.values(variants)[0] ?? [];
    const weight = list.length ? nearest(list, face.weight) : face.weight;
    if (weight !== face.weight || !!italic !== !!face.italic) onChange({ ...face, weight, italic: italic || undefined });
    // only when the font (or what is known of it) changes: a weight the person then picks is theirs
  }, [variants, face.family]);
  return (
    <li className="flex flex-wrap items-center gap-1.5">
      <span className="w-14 shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="min-w-40 flex-1">
        <FontPicker value={face.family} valueFormat="fontFamily" onChange={family => findGoogleFont(family) && onChange({ ...face, family: findGoogleFont(family)!.fontFamily })} className="h-8" />
      </div>
      <Select value={String(face.weight)} onValueChange={weight => onChange({ ...face, weight: Number(weight) })} disabled={weights.length < 2}>
        <SelectTrigger size="sm" className="h-8 w-[5.25rem]" aria-label={`${label}: weight`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(weights.length ? weights : [String(face.weight)]).map(weight => (
            <SelectItem key={weight} value={weight}>
              {weight}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" aria-pressed={!!face.italic} disabled={!hasItalic} title={hasItalic ? undefined : 'This font has no italic'} onClick={() => onChange({ ...face, italic: face.italic ? undefined : true })} className={cn(toggle, 'italic')}>
        Italic
      </Button>
      <Button type="button" variant="outline" aria-pressed={!!face.caps} onClick={() => onChange({ ...face, caps: face.caps ? undefined : true })} className={toggle}>
        CAPS
      </Button>
      {onRemove && (
        <Hint label={`Take ${face.family} out`}>
          <Button type="button" variant="ghost" className="size-8 p-0 text-muted-foreground" onClick={onRemove}>
            <XIcon className="size-3.5" />
          </Button>
        </Hint>
      )}
    </li>
  );
}

export function FontMixBuilder({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<FontMixKind>('pair');
  const [faces, setFaces] = useState<Record<FontMixKind, Face[]>>(START);
  const mix = useMemo(() => customMix(kind, faces[kind]), [kind, faces]);
  const saveMix = useSelector(s => s.saveMix);
  const add = useSelector(s => s.add);
  const saved = useSelector(s => !!mix && s.mixes.some(own => own.id === mix.id));
  const added = useSelector(s => !!mix && inCart(s.cart, `fonts/${mix.id}`));
  const cartFull = useSelector(s => s.cart.items.length >= MOST_ITEMS);
  const mixesFull = useSelector(s => s.mixes.length >= MOST_MIXES);
  const list = faces[kind];
  const setFace = (i: number, face: Face) => setFaces(all => ({ ...all, [kind]: all[kind].map((old, n) => (n === i ? face : old)) }));
  const labelOf = (i: number) => faceName(kind, i);

  return (
    <section aria-label="Build your own font mix" className="grid gap-4 rounded-xl border bg-card p-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Build your own</h3>
            <p className="text-xs text-muted-foreground">Any Google font, each shown in its own face in the list.</p>
          </div>
          <Hint label="Close">
            <Button variant="ghost" className="size-8 p-0 text-muted-foreground" onClick={onClose}>
              <XIcon className="size-4" />
            </Button>
          </Hint>
        </div>
        <div role="group" aria-label="Kind of mix" className="flex flex-wrap gap-1.5">
          {KINDS.map(one => (
            <Chip key={one} small active={kind === one} onClick={() => setKind(one)}>
              {KIND_LABEL[one]}
            </Chip>
          ))}
        </div>
        <ul className="flex flex-col gap-2">
          {list.map((face, i) => (
            <FaceRow
              key={i}
              label={labelOf(i)}
              face={face}
              onChange={next => setFace(i, next)}
              onRemove={kind === 'group' && list.length > FACES.group.least ? () => setFaces(all => ({ ...all, group: all.group.filter((_, n) => n !== i) })) : undefined}
            />
          ))}
        </ul>
        {kind === 'group' && list.length < FACES.group.most && (
          <Button variant="outline" size="sm" className="h-8 self-start" onClick={() => setFaces(all => ({ ...all, group: [...all.group, ANOTHER_FACE] }))}>
            <PlusIcon className="size-3.5" /> Another font
          </Button>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            disabled={!mix || added || cartFull}
            onClick={() => {
              // kept among the person's mixes too, while there is room; the cart carries its own copy either way
              if (mix) add(mixesFull && !saved ? fontLook(mix) : saveMix(mix));
            }}
          >
            {added ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
            {added ? 'In the cart' : 'Add to cart'}
          </Button>
          <Button size="sm" variant="outline" disabled={!mix || saved || mixesFull} title={mixesFull && !saved ? `You have ${MOST_MIXES} mixes of your own: delete one first` : undefined} onClick={() => mix && saveMix(mix)}>
            {saved ? <CheckIcon className="size-3.5" /> : <BookmarkIcon className="size-3.5" />}
            {saved ? 'Kept in My own' : 'Keep it'}
          </Button>
          <ShareMixButton mix={mix} />
        </div>
      </div>
      <div className="relative aspect-video self-start overflow-hidden rounded-lg border">{mix && <FontSpecimen mix={mix} />}</div>
    </section>
  );
}
