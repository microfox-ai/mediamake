// The chooser: which lockup a line gets, by its shape (how many words, where its key word is) and a number from its
// text (the plan hashes it), never the same as the line before when another one fits.
import type { LayoutName } from '../options.ts';
import { beside } from './beside.ts';
import type { Lockup, LockupInput, Piece } from './common.ts';
import { stack } from './stack.ts';
import { title } from './title.ts';
import { tower } from './tower.ts';

export const LOCKUPS: Record<LayoutName, Lockup> = { stack, tower, beside, title };

/** The lockups that suit a line of this shape, in the order they are tried. */
export const fitting = (input: LockupInput): { name: LayoutName; pieces: Piece[] }[] => {
  const n = input.words.length;
  const names: LayoutName[] = [];
  if (n <= 4) names.push('tower');
  if (n <= 8) names.push('beside');
  names.push('title', 'stack');
  return names.flatMap(name => {
    const pieces = LOCKUPS[name](input);
    return pieces && pieces.length ? [{ name, pieces }] : [];
  });
};

/**
 * The lockup for a line: the one asked for when it suits the line, else one of those that do. `bigness` says how big
 * a lockup's key word would be once it is scaled to the region; only lockups that make it at least `FAIR` of the
 * biggest are in the running (a wide lockup in a tall region comes out small). Of those, `pick` (any whole number at
 * or above 0, the same for the same line) picks one, not `previous` when another one is in the running. The stack
 * suits every line, so there is always one.
 */
export const choose = (
  input: LockupInput,
  asked: 'auto' | LayoutName,
  pick: number,
  previous?: LayoutName,
  bigness: (pieces: Piece[]) => number = () => 1,
): { name: LayoutName; pieces: Piece[] } => {
  if (asked !== 'auto') {
    const pieces = LOCKUPS[asked](input);
    if (pieces && pieces.length) return { name: asked, pieces };
  }
  const all = fitting(input).map(o => ({ ...o, big: bigness(o.pieces) }));
  const most = Math.max(...all.map(o => o.big));
  const fair = all.filter(o => o.big >= FAIR * most);
  const fresh = fair.length > 1 ? fair.filter(o => o.name !== previous) : fair;
  const { name, pieces } = fresh[Math.abs(Math.floor(pick)) % fresh.length];
  return { name, pieces };
};

/** A lockup is in the running when its key word comes out at least this share of the biggest any lockup gives. */
export const FAIR = 0.72;
