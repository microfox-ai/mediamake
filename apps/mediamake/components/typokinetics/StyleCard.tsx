'use client';

import { Component, memo, useEffect, useMemo, useRef } from 'react';
import { Player, Thumbnail, type ErrorFallback } from '@remotion/player';
import { Chip } from '@/components/app-shell/explore';
import { VideoThumb } from '@/components/catalog/video';
import { Hint } from '@/components/revisions/keyboard';
import { Badge } from '@/components/ui/badge';
import { cardDuration, stillFrame } from '@/lib/typokinetics/card-frames';
import { scoreEdits, type Preview } from '@/lib/typokinetics/preview';
import { offersMix } from '@/lib/typokinetics/search';
import type { ShelfCard } from '@/lib/typokinetics/shelf';
import { bareManifest, type Line } from '@/lib/typokinetics/transcript';
import { emptyEdits } from '@/lib/remotion-editor/types';
import { cn } from '@/lib/utils';
import { failCard, hoverCard, leaveCard, useCardFailure, useCountAlive, useLiveSlot, useSampleLines, type Slot } from './live-cards';
import { useTypokinetics } from './store';

/*
 * One style's card: its picture is the style itself, drawn live over its own sample lines (a still
 * of the first line, or, for the card under the pointer, the lines playing), then what it is, and
 * chips that filter by its words. Clicking it sets the style of the section in focus.
 */

const listOf = (value: string | string[] | undefined): string[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** Catches a style that throws while it draws, so only its own card shows it. */
class CardBoundary extends Component<{ id: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    failCard(this.props.id, error.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** What the player shows for an error: nothing; the card says it. */
function Failed({ id, error }: { id: string; error: Error }) {
  useEffect(() => failCard(id, error.message), [id, error]);
  return null;
}

/** One still of the style: its first sample line, landed. */
function LiveStill(props: LiveProps) {
  useCountAlive('stills');
  const { component, inputProps, durationInFrames, fps, width, height, errorFallback, still } = props;
  return (
    <Thumbnail
      component={component}
      inputProps={inputProps}
      frameToDisplay={still}
      durationInFrames={durationInFrames}
      fps={fps}
      compositionWidth={width}
      compositionHeight={height}
      errorFallback={errorFallback}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

/** The style playing its sample lines, silent and looped. */
function LivePlayer(props: LiveProps) {
  useCountAlive('players');
  const { component, inputProps, durationInFrames, fps, width, height, errorFallback } = props;
  return (
    <Player
      component={component}
      inputProps={inputProps}
      durationInFrames={durationInFrames}
      fps={fps}
      compositionWidth={width}
      compositionHeight={height}
      errorFallback={errorFallback}
      style={{ width: '100%', height: '100%' }}
      acknowledgeRemotionLicense
      autoPlay
      loop
      initiallyMuted
      controls={false}
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
    />
  );
}

type LiveProps = {
  component: React.ComponentType<Record<string, unknown>>;
  inputProps: Record<string, unknown>;
  durationInFrames: number;
  still: number;
  fps: number;
  width: number;
  height: number;
  errorFallback: ErrorFallback;
};

/** The live picture over the placeholder, for a card that has a frame; nothing until the cards' preview and the lines are ready. */
export const LivePicture = memo(function LivePicture({ id, slot }: { id: string; slot: Slot }) {
  const preview = useTypokinetics(s => s.cards);
  const engine = useTypokinetics(s => s.engine);
  const lines = useSampleLines(engine, id, slot !== 'none' && !!preview);
  if (!preview || !lines || slot === 'none') return null;
  // everything made from the style's own data is made inside its boundary, so a bad sample hurts only this card
  return (
    <div className="absolute inset-0">
      <CardBoundary id={id}>
        <LiveFrame id={id} slot={slot} preview={preview} lines={lines} />
      </CardBoundary>
    </div>
  );
});

/** A still or the player, from the cards' preview and the style's sample lines; a style still loading draws nothing, so its placeholder shows through. */
function LiveFrame({ id, slot, preview, lines }: { id: string; slot: Slot; preview: Preview; lines: Line[] }) {
  const live = useMemo(
    () =>
      ({
        component: preview.Video,
        inputProps: {
          manifest: bareManifest({ slug: `card-${id}`, title: id, lines, duration: Math.max(...lines.map(l => l.end)), audio: '' }),
          edits: { ...emptyEdits(), props: scoreEdits(preview, { default: id }).props },
        },
        durationInFrames: cardDuration(lines, preview.fps),
        still: stillFrame(lines, preview.fps),
        fps: preview.fps,
        width: preview.width,
        height: preview.height,
        errorFallback: (({ error }) => <Failed id={id} error={error} />) as ErrorFallback,
      }) satisfies LiveProps,
    [preview, lines, id],
  );
  return slot === 'player' ? <LivePlayer {...live} /> : <LiveStill {...live} />;
}

/** The picture: the style's name on its colour, the live style over it when the card has a frame, and the card's marks. */
function CardPicture({ card, chosen, used, uncovered }: { card: ShelfCard; chosen: boolean; used?: string; uncovered?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const slot = useLiveSlot(card.id, box);
  const failure = useCardFailure(card.id);
  return (
    <div
      ref={box}
      className={cn('relative rounded-xl transition-shadow group-hover:shadow-md', chosen && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
    >
      <VideoThumb id={card.id} title={card.name} className="rounded-xl border" />
      {!failure && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
          <LivePicture id={card.id} slot={slot} />
        </div>
      )}
      {/* a hairline edge over whatever is drawn, so a dark picture never melts into a dark page */}
      <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-border" aria-hidden />
      {used && (
        <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex max-w-[70%] items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-sm">
          <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
          <span className="truncate">{used}</span>
        </span>
      )}
      {offersMix(card) && (
        <Badge variant="secondary" className="pointer-events-none absolute right-1.5 top-1.5 px-1.5 py-0 text-[10px]">
          Mixes
        </Badge>
      )}
      {(failure || uncovered) && (
        <div className="absolute inset-x-1.5 bottom-1.5 z-10 flex">
          {failure ? (
            <Hint label={failure}>
              <span tabIndex={0} className="truncate rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                Couldn&apos;t draw this one
              </span>
            </Hint>
          ) : (
            <span className="pointer-events-none truncate rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
              doesn&apos;t cover {uncovered}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One style. `used` names the sections whose style it is ("whole song" for the default); `uncovered`
 * names the picked song's script it can't write, and dims it.
 */
export function StyleCard({ card, chosen, used, uncovered }: { card: ShelfCard; chosen: boolean; used?: string; uncovered?: string }) {
  const filters = useTypokinetics(s => s.filters);
  const setFilters = useTypokinetics(s => s.setFilters);
  const pickStyle = useTypokinetics(s => s.pickStyle);
  const chips: { group: 'unit' | 'lead' | 'suits'; label: string; word: string }[] = [
    ...listOf(card.traits?.unit).map(word => ({ group: 'unit' as const, label: 'Unit', word })),
    ...listOf(card.traits?.lead).map(word => ({ group: 'lead' as const, label: 'Star', word })),
    ...(card.suits ?? []).slice(0, 3).map(word => ({ group: 'suits' as const, label: 'Suits', word })),
  ];
  return (
    <article
      data-style={card.id}
      className={cn('group relative flex flex-col gap-2.5', uncovered && 'opacity-50')}
      onPointerEnter={e => e.pointerType === 'mouse' && hoverCard(card.id)}
      onPointerLeave={() => leaveCard(card.id)}
    >
      <CardPicture card={card} chosen={chosen} used={used} uncovered={uncovered} />
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="truncate text-sm font-semibold leading-snug">
          <button
            type="button"
            aria-pressed={chosen}
            onClick={() => pickStyle(card.id)}
            className="cursor-pointer text-left underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {card.name}
          </button>
        </h3>
        <p className="line-clamp-2 text-xs text-muted-foreground">{card.about}</p>
        {/* above the card's own button, so a chip filters instead of picking */}
        <div className="relative z-10">
          <OneLine>
            {chips.map(({ group, label, word }) => (
              <Chip
                key={`${group}:${word}`}
                small
                active={filters[group] === word}
                title={`${label}: ${word}. Click to show only these`}
                onClick={() => setFilters({ ...filters, [group]: filters[group] === word ? undefined : word })}
              >
                {word}
              </Chip>
            ))}
          </OneLine>
        </div>
      </div>
    </article>
  );
}

/**
 * Chips on one line: those that don't fit are hidden (and out of the tab order), never wrapped to a
 * second line or scrolled; measured again whenever the card's width changes.
 */
function OneLine({ children }: { children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const chips = [...el.children] as HTMLElement[];
      for (const chip of chips) chip.style.visibility = '';
      const top = chips[0]?.offsetTop ?? 0;
      for (const chip of chips) if (chip.offsetTop > top) chip.style.visibility = 'hidden';
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children]);
  return (
    <div ref={row} role="group" aria-label="Tags" className="flex h-6 min-w-0 flex-wrap items-center gap-1.5 overflow-hidden">
      {children}
    </div>
  );
}
