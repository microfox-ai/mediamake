/** The ids of the styles on the shelf; each style adds its own. */
export const TYPOKINETIC_IDS = ['kinetic'] as const;
export type TypokineticId = (typeof TYPOKINETIC_IDS)[number];
