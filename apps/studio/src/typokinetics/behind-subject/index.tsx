// behind-subject: each phrase a block, its key word giant and crossing the picture's cut-out subject (the video draws her
// over this style when it asks to be behind), the small words placed round her. Everything about what is where and when
// is in plan.ts; this file draws that for the current frame.
import React, { useMemo } from 'react';
import { useVideoConfig } from 'remotion';
import { loadGoogleFont } from '../../kit/fonts';
import { useSongTime } from '../../kit/hooks';
import { measure, useFontsReady } from '../../kit/measure';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { DEFAULTS, type Options } from './options';
import { edgeOf, giantColourOf, isBehind, liveAt, plan, resolve, type Piece, type Pose } from './plan';

const Scene: React.FC<TypokineticProps<Options>> = ({ lines, region, colours, options, manifest }) => {
  const optionsKey = JSON.stringify(options);
  // as plan.ts takes them: a value of the wrong kind or an unknown choice gives the default
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(() => resolve(options), [optionsKey]);
  // both fonts load once per page; the render waits for them before anything is measured
  const giantFont = loadGoogleFont(o.giant.font, { weight: String(o.giant.weight) });
  const smallFont = loadGoogleFont(o.small.font, { weight: String(o.small.weight) });
  const both = useMemo(() => Promise.all([giantFont.ready, smallFont.ready]), [giantFont.ready, smallFont.ready]);
  const ready = useFontsReady(both);
  const { fps, width, height } = useVideoConfig();
  const t = useSongTime();
  const p = useMemo(
    () =>
      ready
        ? plan({
            lines,
            region,
            options: o,
            manifest,
            fps,
            frame: { width, height },
            measure: (text, size) => measure(text, smallFont.family, size, 0, false, o.small.weight),
            measureGiant: (text, size) => measure(text, giantFont.family, size, 0, false, o.giant.weight),
          })
        : null,
    [ready, lines, region.x, region.y, region.width, region.height, o, manifest, fps, width, height, giantFont.family, smallFont.family],
  );
  if (!p) return null;
  const live = liveAt(p, t);
  if (!live.length) return null;
  const word = colours?.word ?? '#ffffff';
  const giantColour = giantColourOf(o, colours);
  const face = (piece: Piece) => (piece.giant ? { family: giantFont.family, weight: o.giant.weight } : { family: smallFont.family, weight: o.small.weight });
  const text = (piece: Piece, pose: Pose, key: string, alpha = 1, size = piece.size) => {
    const f = face(piece);
    const blur = piece.giant && pose.stretch > 1.02 ? Math.min(14, (pose.stretch - 1) * 10) : 0;
    return (
      <div
        key={key}
        style={{
          position: 'absolute',
          // centred on the word's rest centre, moved, then scaled, stretched and turned about its centre
          left: piece.x + piece.w / 2 + pose.dx,
          top: piece.y + piece.size / 2 + pose.dy,
          transform: `translate(-50%, -50%) rotate(${pose.rot.toFixed(3)}deg) scale(${(pose.scale * pose.stretch).toFixed(4)}, ${pose.scale.toFixed(4)})`,
          // a script the font lacks falls back to the system's font, never to boxes
          fontFamily: `"${f.family}", sans-serif`,
          fontWeight: f.weight,
          fontSize: size,
          lineHeight: 1,
          whiteSpace: 'pre',
          color: piece.giant ? giantColour : word,
          opacity: pose.opacity * alpha,
          filter: blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : undefined,
          textShadow: piece.giant ? undefined : '0 0.04em 0.16em rgba(0,0,0,0.5)',
        }}
      >
        {piece.text}
      </div>
    );
  };
  return (
    <RegionClip region={region} edge={edgeOf(region)}>
      {/* the ghost word: a faint, even larger copy of each block's key word, behind everything */}
      {o.ghost.show &&
        live
          .filter(x => x.piece.giant)
          .map(({ block, piece, pose }) => text(piece, { ...pose, rot: 0, stretch: 1, scale: 1, dx: pose.dx * 0.5 }, `${block.id}-ghost`, o.ghost.strength, piece.size * o.ghost.size))}
      {live.map(({ block, piece, pose }, i) => text(piece, pose, `${block.id}-${i}`))}
    </RegionClip>
  );
};

// With `behind`, a video with a cut-out subject draws this style under her (and under the picture's grade); with no
// subject there is one lyrics layer and it draws in front, as every style does. Behind is decided by the options alone,
// so the style cannot move itself to the front layer: when the subject's box covers most of the region, every block is
// laid clear of her box where any room is left, and where none is left the words are drawn behind her, covered. The card
// tells the caller to set depth 'in front' (or a region beside her) for such a box.
export default { Scene, defaults: DEFAULTS, behind: (o: Options) => isBehind(o) } satisfies Typokinetic<Options>;
