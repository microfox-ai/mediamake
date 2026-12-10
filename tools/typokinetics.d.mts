/** Types for what the app imports from typokinetics.mjs (lib/typokinetics/shelf.test.ts, references.test.ts). */
export const SCHEMA: 'mediamake.typokinetics/v1';
export function buildShelf(studioDir: string): {
  schema: 'mediamake.typokinetics/v1';
  traits: Record<string, string[]>;
  styles: { id: string; name: string; about: string; scripts: string[]; [field: string]: unknown }[];
};
export const ENGINE_SCHEMA: 'mediamake.engine-files/v1';
export function missingGenerated(file: string): string;
export function buildEngine(studioDir: string, outDir: string, opts?: { needs?: string[] }): { id: string; files: number; bytes: number };
export type ReferenceRecord = { id: string; group: string; unit?: string; lead?: string; tags: string[]; pin?: string };
type ShelfLike = { traits: Record<string, string[]>; styles: { tags?: string[]; traits?: Record<string, string | string[]>; [field: string]: unknown }[] };
export const REFERENCES_SCHEMA: 'mediamake.typokinetics-references/v1';
export const REFERENCE_KEYS: string[];
export const REFERENCE_UNSAFE: RegExp;
export function referenceVocabulary(shelf: ShelfLike): Set<string>;
export function pageOfSource(source: unknown): string | undefined;
export function checkReference(record: Record<string, unknown>, shelf: ShelfLike, vocabulary?: Set<string>): ReferenceRecord;
export function buildReferences(studyDir: string, shelf: ShelfLike, sourcesDir?: string): { schema: 'mediamake.typokinetics-references/v1'; records: ReferenceRecord[] };
export function referencesText(built: { schema: string; records: ReferenceRecord[] }): string;
