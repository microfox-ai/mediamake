'use client';

import { useMemo, useState } from 'react';
import { LibraryIcon, TypeIcon, XIcon } from 'lucide-react';
import { Chip } from '@/components/app-shell/explore';
import { findGoogleFont, FontPicker } from '@/components/editor/presets/form/inputs/font-picker';
import { Hint } from '@/components/revisions/keyboard';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { linesFromText, MOST_LINES, SAMPLE_TEXT } from '@/lib/typokinetics/lines';
import { cn } from '@/lib/utils';
import { MOST_WORDS_TEXT, useSelector, type FrameShape } from './selector-store';
import { TranscriptPicker } from './TranscriptPicker';

/*
 * What every look is tried in: a font (any Google font, each shown in its own face), the person's own
 * words, and for a plain layout the shape of the frame. These are for trying only: none of them is
 * written into the cart's prompt. The fonts of a video are picked as a font mix.
 */

/** What is said wherever the font is picked. */
export const FONT_IS_FOR_TRYING = 'For trying only: it is never copied into the prompt. Pick the fonts of your video in Font mixes.';

/** The font every look that can take one is tried in. `off`: this place shows font mixes, which are always in their own fonts. */
export function TryFont({ off = false, className }: { off?: boolean; className?: string }) {
  const font = useSelector(s => s.font);
  const setFont = useSelector(s => s.setFont);
  return (
    <div className={cn('flex min-w-0 items-center gap-1', off && 'opacity-50', className)} title={off ? 'A font mix is always shown in its own fonts' : FONT_IS_FOR_TRYING}>
      <div className={cn('min-w-0 flex-1', off && 'pointer-events-none')} aria-disabled={off}>
        <FontPicker value={font ?? undefined} valueFormat="fontFamily" placeholder="Try a font…" onChange={value => setFont(findGoogleFont(value)?.fontFamily ?? null)} className="h-8 text-xs" />
      </div>
      {font && !off && (
        <Hint label="Back to each look's own font">
          <Button variant="ghost" className="size-8 shrink-0 p-0 text-muted-foreground" onClick={() => setFont(null)}>
            <XIcon className="size-3.5" />
          </Button>
        </Hint>
      )}
    </div>
  );
}

/** The words every look is shown on, typed in place: the person's own lines, or each look's sample. */
export function TryWordsField({ rows = 3 }: { rows?: number }) {
  const words = useSelector(s => s.words);
  const setWords = useSelector(s => s.setWords);
  return (
    <div className="flex flex-col gap-1.5">
      <Textarea value={words} onChange={e => setWords(e.target.value)} maxLength={MOST_WORDS_TEXT} rows={rows} placeholder={SAMPLE_TEXT} aria-label="Your words" className="resize-none text-sm md:text-[13px]" />
      {words && (
        <Button variant="ghost" size="sm" className="h-6 self-start px-1.5 text-[11px] text-muted-foreground" onClick={() => setWords('')}>
          Back to the samples
        </Button>
      )}
    </div>
  );
}

/** The same, behind a button: for the list's toolbar. */
export function TryWords() {
  const words = useSelector(s => s.words);
  const lines = useMemo(() => linesFromText(words).length, [words]);
  const [shown, setShown] = useState(false);
  // the song picker is mounted beside the popup, not in it: it stays while the popup closes under it
  const [picking, setPicking] = useState(false);
  return (
    <>
      <Popover open={shown} onOpenChange={setShown}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className={cn('h-8 shrink-0 gap-1.5 text-xs font-normal', lines > 0 && 'border-foreground')}>
            <TypeIcon className="size-3.5" />
            {lines > 0 ? `Your words · ${lines} ${lines === 1 ? 'line' : 'lines'}` : 'Your words'}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-80 flex-col gap-2">
          <div>
            <p className="text-sm font-medium">See the looks on your own words</p>
            <p className="text-xs text-muted-foreground">A line a row, up to {MOST_LINES} lines. Empty: each look shows its sample.</p>
          </div>
          <TryWordsField rows={5} />
          {/* a song's words from the Cloud Library, in place of typing them */}
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 self-start text-xs font-normal"
            onClick={() => {
              setShown(false);
              setPicking(true);
            }}
          >
            <LibraryIcon className="size-3.5" /> Pick a transcription
          </Button>
        </PopoverContent>
      </Popover>
      <TranscriptPicker open={picking} onOpenChange={setPicking} />
    </>
  );
}

const SHAPES: { shape: FrameShape; label: string }[] = [
  { shape: 'wide', label: 'Wide 16:9' },
  { shape: 'tall', label: 'Tall 9:16' },
  { shape: 'square', label: 'Square' },
];

/** The frame a plain layout is tried in. */
export function TryFrame() {
  const frame = useSelector(s => s.frame);
  const setFrame = useSelector(s => s.setFrame);
  return (
    <div role="group" aria-label="Frame" className="flex flex-wrap gap-1.5">
      {SHAPES.map(one => (
        <Chip key={one.shape} small active={frame === one.shape} onClick={() => setFrame(one.shape)}>
          {one.label}
        </Chip>
      ))}
    </div>
  );
}
