'use client';

import { useMemo, useRef, useState } from 'react';
import { clockOf } from '@/lib/typokinetics/pick';
import { bandColour, colourSlots, positionOf, timeAt, type Band, type Span } from '@/lib/typokinetics/playhead';
import { cardOf } from '@/lib/typokinetics/shelf';
import { cn } from '@/lib/utils';

/*
 * The whole song as a bar under the player: its sections named on it (the one in focus marked), and
 * above it one coloured band a style, showing when that style draws (the same windows the video
 * draws by), each style a chart colour of the theme in the order the styles first draw. Click or drag to move the playhead; for the keyboard it is a slider. Sample lines are
 * one plain bar.
 */

const pct = (x: number) => `${(x * 100).toFixed(3)}%`;
const nameOf = (id: string) => cardOf(id)?.name ?? id;

export function PartStrip({
  duration,
  time,
  spans,
  bands,
  focus,
  plain = false,
  onScrub,
}: {
  /** the song's length, in seconds */
  duration: number;
  /** where the playhead is, in seconds */
  time: number;
  spans: Span[];
  bands: Band[];
  /** the section in focus ('default' for the whole song) */
  focus: string;
  /** sample lines: one plain bar */
  plain?: boolean;
  onScrub: (t: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  // while a drag is on, the strip shows where the pointer is, not the player's (slower) clock
  const [dragAt, setDragAt] = useState<number | null>(null);
  const shown = dragAt ?? time;
  const slots = useMemo(() => colourSlots(bands), [bands]);
  const colourOf = (id: string) => bandColour(slots.get(id) ?? 0);
  const at = positionOf(shown, duration);

  const timeOf = (clientX: number) => {
    const box = bar.current?.getBoundingClientRect();
    return box && box.width > 0 ? timeAt((clientX - box.left) / box.width, duration) : 0;
  };
  const scrub = (t: number) => {
    setDragAt(t);
    onScrub(t);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const to =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? shown - step
        : e.key === 'ArrowRight' || e.key === 'ArrowUp'
          ? shown + step
          : e.key === 'PageDown'
            ? shown - 10
            : e.key === 'PageUp'
              ? shown + 10
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? duration
                  : null;
    if (to === null) return;
    e.preventDefault();
    onScrub(Math.min(duration, Math.max(0, to)));
  };

  const legend = !plain && bands.length > 1;
  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={bar}
        role="slider"
        tabIndex={0}
        aria-label="Where the song is"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(shown)}
        aria-valuetext={`${clockOf(shown)} of ${clockOf(duration)}`}
        onKeyDown={onKeyDown}
        onPointerDown={e => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(timeOf(e.clientX));
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(timeOf(e.clientX));
        }}
        onPointerUp={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          setDragAt(null);
        }}
        onPointerCancel={() => setDragAt(null)}
        className="relative flex cursor-pointer touch-none select-none flex-col gap-1 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {/* one lane of bands above the bar: each style's windows on its own colour */}
        {!plain && (
          <div className="relative h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {bands.flatMap(band =>
              band.windows.map(w => (
                <span
                  key={`${band.id}:${w.from}`}
                  className="absolute inset-y-0"
                  style={{ left: pct(positionOf(w.from, duration)), width: pct(positionOf(w.to, duration) - positionOf(w.from, duration)), background: colourOf(band.id) }}
                  title={nameOf(band.id)}
                />
              )),
            )}
          </div>
        )}
        <div className="relative h-9 overflow-hidden rounded-md border bg-muted/60">
          {!plain &&
            spans.map(span => {
              const left = positionOf(span.from, duration);
              const width = positionOf(span.to, duration) - left;
              const inFocus = span.base === focus;
              return (
                <span
                  key={`${span.label}:${span.from}`}
                  title={`${span.label} at ${clockOf(span.from)}`}
                  className={cn(
                    'absolute inset-y-0 flex items-center overflow-hidden border-l px-1.5 text-[11px] first:border-l-0',
                    inFocus ? 'bg-primary/15 font-medium text-foreground' : 'text-muted-foreground',
                  )}
                  style={{ left: pct(left), width: pct(width) }}
                >
                  <span className="truncate">{span.label}</span>
                </span>
              );
            })}
          {/* the played part, behind the names */}
          <span className="pointer-events-none absolute inset-y-0 left-0 bg-foreground/5" style={{ width: pct(at) }} aria-hidden />
        </div>
        {/* the playhead, across the bands and the bar */}
        <span
          className={cn('pointer-events-none absolute -bottom-0.5 -top-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground', dragAt === null && 'transition-[left] duration-150 ease-linear')}
          style={{ left: pct(at) }}
          aria-hidden
        />
      </div>
      {legend && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Styles in the score">
          {[...bands].sort((a, b) => (slots.get(a.id) ?? 0) - (slots.get(b.id) ?? 0)).map(band => (
            <li key={band.id} className="flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full" style={{ background: colourOf(band.id) }} aria-hidden />
              <span className="truncate">{nameOf(band.id)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
