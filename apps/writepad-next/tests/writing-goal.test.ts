import { describe, expect, it } from 'vitest';
import { fuzzy } from '@/components/QuickOpen';
import { DEFAULT_GOAL, MAX_GOAL, addWritten, dayKey, readGoal, readWritten, writeGoal } from '@/lib/client/writing-goal';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('daily writing goal', () => {
  it('defaults, validates and clamps the goal', () => {
    const s = store();
    expect(readGoal(s)).toBe(DEFAULT_GOAL);
    expect(writeGoal(s, 1200)).toBe(1200); expect(readGoal(s)).toBe(1200);
    expect(writeGoal(s, -5)).toBe(1); expect(writeGoal(s, 10 ** 9)).toBe(MAX_GOAL); expect(writeGoal(s, Number.NaN)).toBe(DEFAULT_GOAL);
    s.setItem('wp:goal', 'junk'); expect(readGoal(s)).toBe(DEFAULT_GOAL);
  });
  it('adds only positive words, and starts again on a new day', () => {
    const s = store();
    expect(addWritten(s, 40, '2026-12-16')).toBe(40);
    expect(addWritten(s, -10, '2026-12-16')).toBe(40); expect(addWritten(s, 0, '2026-12-16')).toBe(40);
    expect(addWritten(s, 2.9, '2026-12-16')).toBe(42);
    expect(readWritten(s, '2026-12-16')).toBe(42);
    expect(readWritten(s, '2026-12-17')).toBe(0);
    expect(addWritten(s, 5, '2026-12-17')).toBe(5);
  });
  it('survives corrupt storage', () => { const s = store(); s.setItem('wp:written', '{nope'); expect(readWritten(s)).toBe(0); });
  it('formats the local day', () => { expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'); });
});

describe('command matching', () => {
  it('matches letters in order, ignoring case', () => {
    expect(fuzzy('tdk', 'Theme: Dark')).toBe(true); expect(fuzzy('focus', 'Toggle focus mode')).toBe(true);
    expect(fuzzy('xyz', 'Theme: Dark')).toBe(false); expect(fuzzy('', 'anything')).toBe(true);
  });
});
