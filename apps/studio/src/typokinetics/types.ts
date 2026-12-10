import type React from 'react';
import type { LyricLine, Manifest, SceneProps } from '../kit/index.ts';
import type { FontSet } from '../mediamake/look.ts';

/** The rectangle of the picture a style draws in, in composition pixels. */
export type Region = { x: number; y: number; width: number; height: number };
export type TypeColours = { word: string; hero: string; accent?: string };
export type TypokineticProps<O = Record<string, unknown>> = SceneProps<{
  lines: LyricLine[];
  region: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  options: O;
}>;
/** A moment the type can react to: t in song seconds, strength 0..1. */
export type Hit = { t: number; strength: number; lineId: string };
export type HeroEffectProps = {
  text: string;
  x: number;
  baseline: number;
  size: number;
  family: string;
  start: number;
  end: number;
  t: number;
  colours: TypeColours;
  options?: Record<string, unknown>;
};
/** The other part kind the spec names. Defined here so styles can offer it; no style does yet. */
export type PlacedUnit = {
  lineId: string;
  text: string;
  hero: boolean;
  x: number;
  baseline: number;
  size: number;
  start: number;
  end: number;
};
export type LayoutPart = (lines: LyricLine[], region: Region, measure: (text: string, size: number) => number) => PlacedUnit[];
/** The picture a style wants under its words at a moment: light, dark, or null for the picture as it is. */
export type PictureWant = 'light' | 'dark' | null;
export type Typokinetic<O = Record<string, unknown>> = {
  Scene: React.ComponentType<TypokineticProps<O>>;
  defaults: O;
  hits?: (lines: LyricLine[], options: O, manifest: Manifest) => Hit[];
  /** What picture the style wants under its words at song time t; the video lightens or darkens its picture to match. */
  picture?: (lines: LyricLine[], options: Partial<O>, manifest: Manifest) => (t: number) => PictureWant;
  parts?: { heroEffect?: React.ComponentType<HeroEffectProps>; layout?: LayoutPart };
};
/** A style's id, or its id with options that override its defaults. */
export type StyleRef = string | [id: string, options: Record<string, unknown>];
/** Which style plays where: a default, and one per section label. */
export type TypeScore = { default: StyleRef } & { [section: string]: StyleRef | undefined };
