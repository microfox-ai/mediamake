// The engine's KineticLyrics as a shelf style: small tracked caps rising in as sung, the <b> word big
// in a metal gradient, screens alternating between two columns inside the region.
import React from 'react';
import { KineticLyrics, type KineticLyricsProps } from '../../mediamake/KineticLyrics';
import { RegionClip } from '../region';
import type { Typokinetic, TypokineticProps } from '../types';
import { KINETIC_DEFAULTS, kineticEdge, kineticOptions, type KineticOptions } from './options';

export type { KineticOptions } from './options';

/** Share of the region's width left empty between the two columns. */
const GUTTER = 0.04;

const Scene: React.FC<TypokineticProps<KineticOptions>> = ({ lines, region, colours, options, manifest, section }) => {
  const { heroEffect: _id, heroEffectPart: HeroEffect, ...o } = kineticOptions(options);
  const scale = region.height / 1080;
  // the words sit inside the region less its edge margin; across the margin, what moves past it fades out
  const edge = kineticEdge(region, o);
  const inner = region.width - 2 * edge;
  const gutter = inner * GUTTER;
  const column = (inner - gutter) / 2;
  const colors = o.colors!;
  const filled: KineticLyricsProps = {
    ...o,
    fonts: o.fonts!,
    size: { caps: o.size!.caps * scale, hero: o.size!.hero * scale },
    // the columns and their height always come from the region, so the type stays inside it
    columns: {
      left: { x: region.x + edge, width: column },
      right: { x: region.x + edge + column + gutter, width: column },
    },
    y: region.y + region.height / 2,
    // the shelf's colours, when given, take the caps, the hero and the ornament
    colors: colours
      ? { ...colors, caps: colours.word, metal: [colours.hero], ornament: colours.accent ?? colors.ornament }
      : colors,
    heroRender: HeroEffect
      ? (hero, t) => (
          <HeroEffect {...hero} t={t} colours={colours ?? { word: colors.caps, hero: colors.metal[0], accent: colors.ornament }} />
        )
      : undefined,
  };
  // the type, its sideways drift and a borrowed hero effect's light (a comet's approach and tail) stay inside the region
  return (
    <RegionClip region={region} edge={edge}>
      <KineticLyrics {...filled} manifest={{ ...manifest, lyrics: lines }} section={section} />
    </RegionClip>
  );
};

export default { Scene, defaults: KINETIC_DEFAULTS } satisfies Typokinetic<KineticOptions>;
