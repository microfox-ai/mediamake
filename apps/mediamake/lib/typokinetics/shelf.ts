/**
 * The typography shelf, typokinetics.json (mediamake.typokinetics/v1): every style's card, for the
 * Typokinetics page. It is built, never committed: this app's `dev`, `build`, `type-check` and `test`
 * scripts write it first (`node tools/typokinetics.mjs index`, from apps/studio/src/typokinetics), and
 * turbo.json runs its `typokinetics-index` task before every build, as it does for skills.json.
 */
import shelfJson from '../../../../typokinetics.json';

export type CardOption = {
  name: string;
  type: 'number' | 'colour' | 'font' | 'choice' | 'boolean' | 'text';
  default: number | string | boolean;
  min?: number;
  max?: number;
  choices?: string[];
  about?: string;
};

export type ShelfCard = {
  id: string;
  name: string;
  about: string;
  from?: string;
  skill?: string;
  traits?: Record<string, string | string[]>;
  tags?: string[];
  suits?: string[];
  needs?: string[];
  scripts: string[];
  options?: CardOption[];
  parts?: ('heroEffect' | 'layout')[];
  references?: { pins?: string[]; made?: { title: string; url?: string }[] };
}; // a card's `sample` is left out: the page has no sample videos

export type Shelf = { schema: 'mediamake.typokinetics/v1'; traits: Record<string, string[]>; styles: ShelfCard[] };

/** typokinetics.json at the repo root, or null when it isn't a shelf this code understands. */
export const shelf: Shelf | null =
  (shelfJson as { schema?: string }).schema === 'mediamake.typokinetics/v1' ? (shelfJson as unknown as Shelf) : null;

/** One style's card by its id. */
export const cardOf = (id: string): ShelfCard | undefined => shelf?.styles.find(card => card.id === id);
