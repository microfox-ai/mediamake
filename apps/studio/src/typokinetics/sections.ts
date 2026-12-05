// Which style draws which lyric line: a type score names a style per section label.
import type { LyricLine, Section } from '../kit/manifest.ts';
import type { StyleRef, TypeScore } from './types.ts';

/** 'chorus-2' → 'chorus', 'Verse' → 'verse'. */
export const baseLabel = (label: string): string => label.trim().toLowerCase().replace(/-\d+$/, '');

/** The line's own section word, else the manifest section it starts in, else null. */
export const sectionOf = (line: LyricLine, sections: Section[]): string | null => {
  const own = line.metadata?.section;
  if (typeof own === 'string' && own.trim() !== '') return baseLabel(own);
  const found = sections.find(s => s.from <= line.start && line.start < s.to);
  return found ? baseLabel(found.label) : null;
};

export type ScorePart = { key: string; id: string; options: Record<string, unknown>; lines: LyricLine[] };

/** JSON with object keys sorted, so the same options in any order give the same text. */
const stableJson = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v);

const refParts = (ref: StyleRef): { id: string; options: Record<string, unknown> } =>
  typeof ref === 'string' ? { id: ref, options: {} } : { id: ref[0], options: ref[1] ?? {} };

/** Splits the lines into one part per style (and options), parts ordered by their first line. */
export const splitByScore = (lines: LyricLine[], sections: Section[], score: TypeScore, ids: readonly string[]): ScorePart[] => {
  if (!score.default) throw new Error('A type score needs a default style');
  const check = (id: string) => {
    if (!ids.includes(id)) throw new Error(`No typokinetic "${id}" on the shelf. There are: ${ids.join(', ')}`);
  };
  for (const ref of Object.values(score)) if (ref) check(refParts(ref).id);

  const parts = new Map<string, ScorePart>();
  for (const line of lines) {
    const type = line.metadata?.type;
    let chosen: { id: string; options: Record<string, unknown> };
    if (typeof type === 'string' && ids.includes(type)) chosen = { id: type, options: {} };
    else {
      const section = sectionOf(line, sections);
      chosen = refParts((section !== null ? score[section] : undefined) ?? score.default);
    }
    check(chosen.id);
    const key = Object.keys(chosen.options).length === 0 ? chosen.id : `${chosen.id}:${stableJson(chosen.options)}`;
    const part = parts.get(key) ?? { key, id: chosen.id, options: chosen.options, lines: [] };
    part.lines.push(line);
    parts.set(key, part);
  }
  return [...parts.values()];
};
