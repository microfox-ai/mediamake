// The engine's KineticLyrics as a shelf style: small tracked caps rising in as sung, the <b> word big
// in a metal gradient, screens alternating between two columns inside the region.
import React from 'react';
import { getInfo as bebasNeue } from '@remotion/google-fonts/BebasNeue';
import { getInfo as cinzel } from '@remotion/google-fonts/Cinzel';
import { KineticLyrics, type KineticLyricsProps } from '../../mediamake/KineticLyrics';
import type { HeroEffectProps, Typokinetic, TypokineticProps } from '../types';

export type KineticOptions = Partial<KineticLyricsProps> & {
  /** Another style whose hero effect draws the hero words ('' for kinetic's own). */
  heroEffect?: string;
  /** That style's hero effect, filled in by the type score from `heroEffect`. */
  heroEffectPart?: React.ComponentType<HeroEffectProps>;
};

/** Share of the region's width left empty between the two columns. */
const GUTTER = 0.04;

const defaults: KineticOptions = {
  fonts: {
    caps: { family: 'Bebas Neue', file: bebasNeue().fonts.normal['400'].latin },
    hero: { family: 'Cinzel Black', file: cinzel().fonts.normal['900'].latin, case: 'upper' },
  },
  size: { caps: 36, hero: 124 },
  tracking: { caps: 0.3, hero: 0.1 },
  wordSpace: 0.4,
  colors: {
    caps: '#f2ede2',
    metal: ['#f8ead0', '#e3c48e', '#c49c60', '#8a6438'],
    ornament: '#dcbc80',
    glint: '#fffaf0',
  },
  pulse: 0.03,
  heroEffect: '',
};

const Scene: React.FC<TypokineticProps<KineticOptions>> = ({ lines, region, colours, options, manifest, section }) => {
  const { heroEffect: _id, heroEffectPart: HeroEffect, ...o } = { ...defaults, ...options };
  const scale = region.height / 1080;
  const gutter = region.width * GUTTER;
  const column = (region.width - gutter) / 2;
  const colors = o.colors!;
  const filled: KineticLyricsProps = {
    ...o,
    fonts: o.fonts!,
    size: { caps: o.size!.caps * scale, hero: o.size!.hero * scale },
    // the columns and their height always come from the region, so the type stays inside it
    columns: {
      left: { x: region.x, width: column },
      right: { x: region.x + column + gutter, width: column },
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
  return <KineticLyrics {...filled} manifest={{ ...manifest, lyrics: lines }} section={section} />;
};

export default { Scene, defaults } satisfies Typokinetic<KineticOptions>;
