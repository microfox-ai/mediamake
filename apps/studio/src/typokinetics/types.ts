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

/** A text's width in px at a font size in px. A style's plan gets one: the page's real measure, or a stand-in in node tests. */
export type Measure = (text: string, size: number) => number;
/** What a style's plan is worked out from (plan.ts). `options` are already merged over the style's defaults. */
export type PlanInput<O> = { lines: LyricLine[]; region: Region; options: O; manifest: Manifest; fps: number; measure: Measure };
/**
 * A piece of text a style draws at a moment (a style's `boxesAt`), in frame pixels: the upright box around that text
 * as it is laid out at that time, its move, turn and scale of that moment applied, before any blur or glow around it.
 */
export type TextBox = { x: number; y: number; w: number; h: number; text: string };
