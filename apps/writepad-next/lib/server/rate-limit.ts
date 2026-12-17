import { rateLimited } from './errors';

export type Bucket = 'read' | 'write' | 'ai';
const LIMITS: Record<Bucket, { max: number; windowMs: number }> = {
  read: { max: 600, windowMs: 60_000 },
  write: { max: 240, windowMs: 60_000 },
  ai: { max: 40, windowMs: 60_000 },
};

const g = globalThis as unknown as { __wpHits?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__wpHits ??= new Map());

/**
 * Sliding-window limiter keyed by principal. In memory: correct for one server
 * process. A multi-instance deployment needs a shared store (e.g. Redis); this is
 * listed in the docs as a production requirement.
 */
const MAX_KEYS = 10_000;
const LONGEST_WINDOW_MS = Math.max(...Object.values(LIMITS).map((l) => l.windowMs));
/** Drops principals with no request inside the longest window, so idle users do not accumulate in memory forever. */
function sweep(now: number) {
  for (const [k, ts] of hits) if (!ts.length || now - ts[ts.length - 1] >= LONGEST_WINDOW_MS) hits.delete(k);
}

export function enforceRate(principalId: string, bucket: Bucket, now = Date.now()) {
  const { max, windowMs } = LIMITS[bucket];
  const key = `${bucket}:${principalId}`;
  if (hits.size > MAX_KEYS) sweep(now);
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    throw rateLimited(Math.ceil((windowMs - (now - recent[0])) / 1000));
  }
  recent.push(now);
  hits.set(key, recent);
}

export function resetRateLimits() { hits.clear(); }
