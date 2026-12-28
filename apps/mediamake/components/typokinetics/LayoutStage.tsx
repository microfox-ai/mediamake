'use client';

import { useMemo } from 'react';
import { cssFontStack, findGoogleFont, useFontFace } from '@/components/editor/presets/form/inputs/font-picker';
import { shotAt, tuneShots, type Frame, type Layout, type Measure } from '@/lib/typokinetics/layouts';
import { linesFromText, SAMPLE_LINES, type Line } from '@/lib/typokinetics/lines';
import { layoutSettings, valueOf } from '@/lib/typokinetics/settings';
import { textWidth, usePlayhead } from './measure';
import { useSelector, type FrameShape } from './selector-store';

/*
 * A plain layout, drawn: the words of each shot where the layout puts them, in one face, with no
 * effect, on a dark frame. Words come on as they are sung (a dim word is on screen but not sung yet),
 * so the cut into shots shows too. It plays in a loop, or rests on its first shot. The size, place and
 * capitals a person set on the layout are drawn; the font is the one the page is tried in.
 */

export const FRAMES: Record<FrameShape, Frame> = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
};
/** The face a layout is drawn in when none is picked for the page. */
const OWN_FACE = 'Inter';
const WEIGHT = 700;
/** A beat of empty frame before the loop starts again (seconds). */
const TAIL = 0.6;
const INK = '#f4f1ea';

const upper = (lines: Line[]): Line[] =>
  lines.map(line => ({ ...line, text: line.text.toUpperCase(), words: line.words.map(word => ({ ...word, text: word.text.toUpperCase() })) }));

/** The lines every plain preview shows: the typed words when there are some, else the page's sample verse. */
export function usePreviewLines(): Line[] {
  const words = useSelector(s => s.words);
  return useMemo(() => {
    const typed = linesFromText(words);
    return typed.length ? typed : SAMPLE_LINES;
  }, [words]);
}

/** `lookKey`: the look whose settings are drawn. `shape`: the frame it is drawn in (a card is always wide). `font`: a face to draw it in, before the one the page is tried in. */
export function LayoutStage({ layout, playing, lookKey, shape = 'wide', font }: { layout: Layout; playing: boolean; lookKey: string; shape?: FrameShape; font?: string }) {
  const tried = useSelector(s => s.font);
  const picked = font ?? tried;
  const values = useSelector(s => s.settings[lookKey]);
  const lines = usePreviewLines();
  const loaded = useFontFace(findGoogleFont(picked ?? OWN_FACE), { weight: String(WEIGHT) });
  // until the face is there the words are placed for the system's own sans, and placed again when it lands
  const stack = cssFontStack(loaded) ?? 'sans-serif';
  const frame = FRAMES[shape];
  const shots = useMemo(() => {
    const [size, lift, caps] = layoutSettings(layout).map(setting => valueOf(setting, values)) as [number, number, boolean];
    const measure: Measure = (text, at) => textWidth(text, at, { stack, weight: WEIGHT });
    return tuneShots(layout.plan(caps ? upper(lines) : lines, frame, measure), frame, measure, { size: size / 100, lift: lift / 100 });
  }, [layout, lines, stack, frame, values]);
  const duration = (shots[shots.length - 1]?.to ?? 0) + TAIL;
  // at rest: the first shot with every word sung
  const rest = shots[0] ? shots[0].to - 0.01 : 0;
  const t = usePlayhead(duration, playing, rest);
  const shot = shotAt(shots, t);
  return (
    <svg viewBox={`0 0 ${frame.width} ${frame.height}`} className="absolute inset-0 size-full bg-[#0b0b0d]" role="img" aria-label={`${layout.name}, drawn on a few words`}>
      {shot?.items.map(
        (item, i) =>
          t >= item.show && (
            <text
              key={i}
              x={item.x}
              // a row's box is as tall as its size: the baseline sits four fifths down it
              y={item.y + item.size * 0.8}
              fontSize={item.size}
              fontFamily={stack}
              fontWeight={WEIGHT}
              fill={INK}
              opacity={t >= item.at ? 1 : 0.35}
            >
              {item.text}
            </text>
          ),
      )}
    </svg>
  );
}
