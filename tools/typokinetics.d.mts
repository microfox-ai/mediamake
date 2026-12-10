/** Types for what the app imports from typokinetics.mjs (lib/lyric-maker/shelf.test.ts). */
export const SCHEMA: 'mediamake.typokinetics/v1';
export function buildShelf(studioDir: string): {
  schema: 'mediamake.typokinetics/v1';
  traits: Record<string, string[]>;
  styles: { id: string; name: string; about: string; scripts: string[]; [field: string]: unknown }[];
};
