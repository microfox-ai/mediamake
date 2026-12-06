import type React from 'react';
import type { LyricLine, Manifest, SceneProps } from '../kit/index.ts';
import type { FontSet } from '../mediamake/look.ts';
import type { Artwork } from './artwork.ts';

/** The rectangle of the picture a style draws in, in composition pixels. */
export type Region = { x: number; y: number; width: number; height: number };
export type TypeColours = { word: string; hero: string; accent?: string };
export type TypokineticProps<O = Record<string, unknown>> = SceneProps<{
  lines: LyricLine[];
  region: Region;
  fonts?: FontSet;
  colours?: TypeColours;
  options: O;
  /**
   * The picture as the video draws it: `src` the cover's still, `over` the cut-out subject's when the video has one
   * lying frame-aligned over the cover (then `src` is the clean plate, without the subject). Draw it with artworkFill or
   * artworkImage (artwork.ts), which lay both over the frame, never with `src` alone. Missing when the video has no still
   * picture: the style then draws its type alone.
   */
  artwork?: Artwork;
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
export type PictureTone = 'light' | 'dark' | null;
export type PictureGrade = { brightness?: number; contrast?: number; saturate?: number; hue?: number; blur?: number };
/** What a style asks of the picture at a moment, beyond light or dark (README, "What a style may ask of the picture"). */
export type PictureState = {
  tone?: PictureTone;
  /** A grade over the picture under the words. brightness, contrast, saturate: 1 = as it is; hue in degrees; blur in px. */
  grade?: PictureGrade;
  /** A flash of light over the picture, 0 (none) to 1 (white). */
  flash?: number;
  /** A re-crop of the whole picture: scale >= 1 about a focus point, x and y from 0 to 1 of the frame. */
  cut?: { scale: number; x: number; y: number };
};
/** A tone alone, or a whole state. */
export type PictureWant = PictureTone | PictureState;
export type Typokinetic<O = Record<string, unknown>> = {
  Scene: React.ComponentType<TypokineticProps<O>>;
  defaults: O;
  hits?: (lines: LyricLine[], options: O, manifest: Manifest) => Hit[];
  /** What picture the style wants under its words at song time t; the video lightens or darkens its picture to match. */
  picture?: (lines: LyricLine[], options: Partial<O>, manifest: Manifest) => (t: number) => PictureWant;
  parts?: { heroEffect?: React.ComponentType<HeroEffectProps>; layout?: LayoutPart };
  /**
   * The style asks to be drawn behind the picture's cut-out subject (a video with a subject draws it under her; with
   * none, it draws in front as every style does). A function decides from the merged options.
   */
  behind?: boolean | ((options: O) => boolean);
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
