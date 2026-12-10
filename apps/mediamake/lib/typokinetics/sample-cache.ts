/**
 * Each style's sample lines (src/typokinetics/<id>/sample.json), read once a page load: cards that
 * ask together share one read, a read that fails is read again on the next ask, and what was read is
 * checked before a card draws with it.
 */
import type { Line } from './transcript';

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A sample file's lines, checked: every line has its text, start and end; its words (none when absent) each have theirs. */
export const parseSample = (text: string | undefined): Line[] => {
  if (!text) throw new Error('Its sample lines are missing.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Its sample lines can't be read.");
  }
  const lines = (parsed as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) throw new Error('Its sample has no list of lines.');
  if (!lines.length) throw new Error('Its sample has no lines.');
  return lines.map((raw, n): Line => {
    const line = raw as Partial<Line> | null;
    if (!line || typeof line.text !== 'string' || !isNumber(line.start) || !isNumber(line.end))
      throw new Error(`Line ${n + 1} of its sample needs its text, start and end.`);
    const words = line.words ?? [];
    if (!Array.isArray(words)) throw new Error(`Line ${n + 1} of its sample has words that aren't a list.`);
    for (const word of words) {
      if (!word || typeof word.text !== 'string' || !isNumber(word.start) || !isNumber(word.end))
        throw new Error(`A word in line ${n + 1} of its sample needs its text, start and end.`);
    }
    return { ...line, id: typeof line.id === 'string' ? line.id : `s-${n}`, words } as Line;
  });
};

/** A cache over `read` (a style's id → its sample file's text, or undefined when there is none). */
export const sampleCache = (read: (id: string) => Promise<string | undefined>) => {
  const cache = new Map<string, Promise<Line[]>>();
  return {
    lines(id: string): Promise<Line[]> {
      let lines = cache.get(id);
      if (!lines) {
        const asked = read(id).then(parseSample);
        cache.set(id, asked);
        // a failed read is not kept: the next ask reads again
        asked.catch(() => cache.get(id) === asked && cache.delete(id));
        lines = asked;
      }
      return lines;
    },
  };
};
