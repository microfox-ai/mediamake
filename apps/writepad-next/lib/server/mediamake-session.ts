import 'server-only';
import { createHash } from 'node:crypto';
import { isProd } from './env';
import { userIdFor } from './mediamake-auth';
import type { AuthProvider } from './auth';

/**
 * Sign-in by MediaMake's own session, for Writepad served inside MediaMake (see docs/INTEGRATION.md).
 *
 * MediaMake keeps a login as an opaque `session_token` cookie whose record lives in MediaMake's store, and its
 * middleware turns it into a trusted client id. Writepad never reads that store and never has its credentials.
 * Instead, because both are served from one host, the browser sends the cookie to us; we pass ONLY that cookie to
 * MediaMake's `GET /api/me`, which answers who it belongs to. Nothing else of the request is forwarded, the address
 * comes from configuration (never from the request), redirects are not followed, and the answer is cached for a
 * few seconds so a page of requests does not become a page of calls.
 *
 * Enabled by WRITEPAD_AUTH=mediamake-session. Cross-user isolation is unchanged: the id we get becomes the owner
 * id every query is scoped by.
 */
const COOKIE = 'session_token';
const OK_TTL_MS = 30_000;
const NO_TTL_MS = 5_000;
const MAX_ENTRIES = 2000;
const cache = new Map<string, { at: number; ttl: number; id: string | null; label?: string }>();

export interface SessionBridgeConfig { origin: string; allowedTiers: string[] | null }

export function sessionBridgeConfig(env: NodeJS.ProcessEnv = process.env): SessionBridgeConfig | null {
  if (env.WRITEPAD_AUTH !== 'mediamake-session') return null;
  const raw = env.MEDIAMAKE_URL?.trim();
  if (!raw) { console.error('[writepad] WRITEPAD_AUTH=mediamake-session needs MEDIAMAKE_URL'); return null; }
  try {
    const u = new URL(raw);
    if (isProd() && u.protocol !== 'https:') { console.error('[writepad] MEDIAMAKE_URL must be https in production'); return null; }
    const tiers = env.WRITEPAD_MEDIAMAKE_ALLOWED_TIERS?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    return { origin: u.origin, allowedTiers: tiers?.length ? tiers : null };
  } catch { console.error('[writepad] MEDIAMAKE_URL is not a valid URL'); return null; }
}

const readCookie = (req: Request, name: string) => {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
};
// A session token is hex today; accept only a plain token-looking value so nothing odd reaches a header.
const TOKEN = /^[A-Za-z0-9._~-]{16,256}$/;

export const mediamakeSessionAuth: AuthProvider = {
  async authenticate(req) {
    const cfg = sessionBridgeConfig();
    if (!cfg) return null;
    const token = readCookie(req, COOKIE);
    if (!token || !TOKEN.test(token)) return null;
    const key = createHash('sha256').update(token).digest('hex');
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && now - hit.at < hit.ttl) return hit.id ? { id: hit.id, via: 'session', label: hit.label } : null;
    let id: string | null = null; let label: string | undefined;
    try {
      const res = await fetch(`${cfg.origin}/api/me`, {
        headers: { cookie: `${COOKIE}=${token}`, accept: 'application/json' },
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const me: any = await res.json();
        const tier = typeof me?.tier === 'string' ? me.tier.toLowerCase() : '';
        if (typeof me?.clientId === 'string' && me.clientId && (!cfg.allowedTiers || cfg.allowedTiers.includes(tier))) {
          id = userIdFor(me.clientId);
  // eslint-disable-next-line no-control-regex -- rejecting control characters in a redirect target is the point of this test
          if (typeof me.name === 'string') label = me.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || undefined;
        }
      }
    } catch { /* MediaMake unreachable: signed out, never an error page that names it */ }
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(key, { at: now, ttl: id ? OK_TTL_MS : NO_TTL_MS, id, label });
    return id ? { id, via: 'session', label } : null;
  },
};

/** For tests. */
export const clearSessionBridgeCache = () => cache.clear();
