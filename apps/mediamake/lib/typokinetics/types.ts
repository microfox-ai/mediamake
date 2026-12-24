// Plain copies of the studio's shelf types: the page compiles the studio's code in the browser, so the app imports none of it.
import type { Line } from './lines';

/** What a score was made over, as a saved type file's "Copy for Claude" named it. */
export type Picked =
  | { kind: 'sample'; styleId: string }
  | { kind: 'project'; slug: string }
  | { kind: 'file'; name: string }
  | { kind: 'library'; space: string; ref: string };

/** A style's id, or its id with options that override its defaults. */
export type StyleRef = string | [string, Record<string, unknown>];
/** Which style plays where: a default, and one per section label. */
export type TypeScore = { default: StyleRef } & Record<string, StyleRef | undefined>;
/** The rectangle of the picture a style draws in, in composition pixels. */
export type Region = { x: number; y: number; width: number; height: number };

/** What the shelf's preview project is built from (the studio's `PreviewInput`, as plain JSON). */
export type PreviewInputJson = {
  id: string;
  width: number;
  height: number;
  fps: number;
  cover?: Record<string, unknown>;
  subject?: Record<string, unknown>;
  picture: 'dark' | 'light';
  region?: Region;
  score: TypeScore;
  audio?: false;
};

/** What the page uses of the studio's `shelf` export, typed loosely: the real functions run in the compiled code. */
export type ShelfApi = {
  styleIds: (score: TypeScore, lines?: Line[], shelf?: readonly string[]) => string[];
  splitByScore: (lines: Line[], sections: { label: string; from: number; to: number }[], score: TypeScore, ids: readonly string[]) => { key: string; id: string; options: Record<string, unknown>; lines: Line[] }[];
  partWindows: (parts: { lines: Line[] }[], lyrics: Line[], fps: number) => { from: number; to: number }[][];
  baseLabel: (label: string) => string;
  sectionOf: (line: Line, sections: { label: string; from: number; to: number }[]) => string | null;
  TYPOKINETIC_IDS: readonly string[];
};
