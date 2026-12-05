// The storyboard's `type` step (T1, T2, …): which type score a waveform lyric video uses.
// Pure, with no JSX: look.ts imports it (and so scripts/wave-lab.ts), and the node tests import it directly.
import type { TypeScore } from './types.ts';

/**
 * The type score of a storyboard: the candidate when it is one of the type step's, else the
 * picked one, else none (undefined). null is a candidate that draws no type.
 */
export const pickType = (
  table: Record<string, TypeScore | null> | undefined,
  picked: string | undefined,
  candidate?: { step: string; id: string },
): TypeScore | null | undefined => {
  const id = candidate?.step === 'type' ? candidate.id : picked;
  if (id === undefined) return undefined;
  if (!table || !(id in table)) throw new Error(`storyboard.ts has no type candidate "${id}"`);
  return table[id];
};
