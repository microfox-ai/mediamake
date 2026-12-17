/**
 * A daily writing goal, kept on this device. "Written today" counts words typed in the editor (not words that arrive when a
 * document opens, merges or is restored) and starts again at midnight, local time.
 */
export const GOAL_KEY = 'wp:goal';
export const WRITTEN_KEY = 'wp:written';
export const DEFAULT_GOAL = 500;
export const MAX_GOAL = 100_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function readGoal(store: Store): number {
  try { const n = Math.round(Number(store.getItem(GOAL_KEY))); return Number.isFinite(n) && n >= 1 && n <= MAX_GOAL ? n : DEFAULT_GOAL; } catch { return DEFAULT_GOAL; }
}
export function writeGoal(store: Store, goal: number): number {
  const g = Math.min(MAX_GOAL, Math.max(1, Math.round(goal) || DEFAULT_GOAL));
  try { store.setItem(GOAL_KEY, String(g)); } catch { /* private mode */ }
  return g;
}
export function readWritten(store: Store, day: string = dayKey()): number {
  try { const v = JSON.parse(store.getItem(WRITTEN_KEY) ?? 'null'); return v && v.day === day && Number.isFinite(v.words) && v.words > 0 ? Math.floor(v.words) : 0; } catch { return 0; }
}
/** Adds `delta` words (ignored when not positive) to today's count and returns the new total. */
export function addWritten(store: Store, delta: number, day: string = dayKey()): number {
  const total = readWritten(store, day) + (delta > 0 ? Math.floor(delta) : 0);
  try { store.setItem(WRITTEN_KEY, JSON.stringify({ day, words: total })); } catch { /* private mode */ }
  return total;
}
