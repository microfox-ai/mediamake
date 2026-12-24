'use client';

import { useMemo } from 'react';
import { cssFontStack, findGoogleFont, useFontFace } from '@/components/editor/presets/form/inputs/font-picker';
import { specimen, type Face, type FontMix, type SpecimenRow } from '@/lib/typokinetics/font-mixes';
import { usePreviewLines } from './LayoutStage';
import { textWidth } from './measure';

/*
 * A font mix, shown: a few words set in its faces on a dark frame. One font is a big row and a small
 * one, a pair is a line with its hero word big, a group is a short phrase in each of its faces.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
/** A row is never wider than this part of the frame. */
const MOST = 0.86;
/** Row pitch, as a multiple of the row's size. */
const LEAD = 1.25;
const INK = '#f4f1ea';

/** One row, in its face once that has loaded (faint in the system's font until then), made smaller when it would be too wide. */
function Row({ row, face, y }: { row: SpecimenRow; face: Face; y: number }) {
  const loaded = useFontFace(findGoogleFont(face.family), { weight: String(face.weight), style: face.italic ? 'italic' : 'normal' });
  const stack = cssFontStack(loaded) ?? 'sans-serif';
  const text = face.caps ? row.text.toUpperCase() : row.text;
  const wanted = row.size * HEIGHT;
  const wide = textWidth(text, wanted, { stack, weight: face.weight, italic: face.italic });
  const size = wide > WIDTH * MOST ? (wanted * WIDTH * MOST) / wide : wanted;
  return (
    <text
      x={WIDTH / 2}
      // in the middle of the row's slot, whatever size it ended at
      y={y + wanted / 2 + size * 0.35}
      textAnchor="middle"
      fontSize={size}
      fontFamily={stack}
      fontWeight={face.weight}
      fontStyle={face.italic ? 'italic' : 'normal'}
      letterSpacing={face.caps && row.size < 0.1 ? size * 0.12 : 0}
      fill={INK}
      opacity={loaded ? 1 : 0.25}
    >
      {text}
    </text>
  );
}

export function FontSpecimen({ mix }: { mix: FontMix }) {
  const lines = usePreviewLines();
  const rows = useMemo(() => specimen(mix, lines), [mix, lines]);
  const tall = rows.reduce((sum, row) => sum + row.size * HEIGHT * LEAD, 0);
  let y = (HEIGHT - tall) / 2;
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="absolute inset-0 size-full bg-[#0b0b0d]" role="img" aria-label={`${mix.name}: ${mix.faces.map(face => face.family).join(', ')}`}>
      {rows.map((row, i) => {
        const at = y + (row.size * HEIGHT * (LEAD - 1)) / 2;
        y += row.size * HEIGHT * LEAD;
        return <Row key={`${i}:${mix.faces[row.face].family}`} row={row} face={mix.faces[row.face]} y={at} />;
      })}
    </svg>
  );
}
