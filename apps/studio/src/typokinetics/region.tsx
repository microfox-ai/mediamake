// What a style draws stays inside its region, fading out across the region's edge margin (where no word sits)
// instead of stopping at a straight edge.
import React from 'react';
import { useVideoConfig } from 'remotion';
import type { Region } from './types';

/** Clips `children` to the region, fading across `edge` px at each side. The children are drawn in frame pixels. */
export const RegionClip: React.FC<{ region: Region; edge: number; children: React.ReactNode }> = ({ region, edge, children }) => {
  const { width, height } = useVideoConfig();
  const fade = (to: string) => `linear-gradient(${to}, transparent 0, #000 ${edge}px, #000 calc(100% - ${edge}px), transparent 100%)`;
  const mask = `${fade('to right')}, ${fade('to bottom')}`;
  return (
    <div
      style={{
        position: 'absolute',
        left: region.x,
        top: region.y,
        width: region.width,
        height: region.height,
        overflow: 'hidden',
        WebkitMaskImage: mask,
        WebkitMaskComposite: 'source-in',
        maskImage: mask,
        maskComposite: 'intersect',
      }}
    >
      {/* drawn in frame coordinates */}
      <div style={{ position: 'absolute', left: -region.x, top: -region.y, width, height }}>{children}</div>
    </div>
  );
};
