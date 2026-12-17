import { beforeEach, describe, expect, it } from 'vitest';
import { enforceRate, resetRateLimits } from '@/lib/server/rate-limit';

const hitsMap = () => (globalThis as unknown as { __wpHits: Map<string, number[]> }).__wpHits;

describe('rate limiter', () => {
  beforeEach(() => resetRateLimits());

  it('blocks a principal over its limit and reports when to retry', () => {
    for (let i = 0; i < 40; i++) enforceRate('u1', 'ai', 1000);
    expect(() => enforceRate('u1', 'ai', 1001)).toThrow();
    expect(() => enforceRate('u2', 'ai', 1001)).not.toThrow(); // another user is unaffected
  });

  it('allows requests again after the window passes', () => {
    for (let i = 0; i < 40; i++) enforceRate('u1', 'ai', 1000);
    expect(() => enforceRate('u1', 'ai', 1000 + 61_000)).not.toThrow();
  });

  it('forgets idle users, so memory does not grow with every user ever seen', () => {
    for (let i = 0; i < 10_050; i++) enforceRate(`idle${i}`, 'read', 1000);
    expect(hitsMap().size).toBeGreaterThan(10_000);
    enforceRate('active', 'read', 1000 + 120_000); // a later request triggers the sweep
    expect(hitsMap().size).toBeLessThan(10);
    expect(hitsMap().has('read:active')).toBe(true);
  });
});
