// kinetic's options and their defaults: pure, so the merge can be tested without a page.
import type React from 'react';
import { getInfo as bebasNeue } from '@remotion/google-fonts/BebasNeue';
import { getInfo as cinzel } from '@remotion/google-fonts/Cinzel';
import type { KineticLyricsProps } from '../../mediamake/KineticLyrics';
import type { HeroEffectProps, Region } from '../types.ts';

export type KineticOptions = Partial<KineticLyricsProps> & {
  /** Another style whose hero effect draws the hero words ('' for kinetic's own). */
  heroEffect?: string;
  /** That style's hero effect, filled in by the type score from `heroEffect`. */
  heroEffectPart?: React.ComponentType<HeroEffectProps>;
};

export const KINETIC_DEFAULTS: KineticOptions = {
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

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The defaults with `options` over them. A nested object of the defaults (`size`, `tracking`, `colors`, `fonts`)
 * merges field by field, so a score may give one of its fields; everything else (arrays, `heroEffectPart`) replaces.
 */
export const kineticOptions = (options?: Partial<KineticOptions>): KineticOptions => {
  const given = (options ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...KINETIC_DEFAULTS, ...given };
  for (const [key, value] of Object.entries(KINETIC_DEFAULTS))
    if (isObject(value) && isObject(given[key])) out[key] = { ...value, ...given[key] };
  return out as KineticOptions;
};

/** The margin at each edge of the region the type fades across, px: half the hero's size, at most a quarter of the region. */
export const kineticEdge = (region: Region, o: KineticOptions): number =>
  Math.min(((o.size?.hero ?? KINETIC_DEFAULTS.size!.hero) * (region.height / 1080)) / 2, region.width / 4, region.height / 4);
