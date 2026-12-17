import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isProd, secret } from './env';
import { sha256 } from './crypto';
import { getStorage } from './storage';
import { AppError, unauthorized } from './errors';

export interface Principal {
  id: string;
  /** How they authenticated. Cookie sessions need CSRF checks; bearer tokens do not. */
  via: 'session' | 'token';
  /** A name to show in the header, only when the login provider has one. Never used for authorization. */
  label?: string;
}

/** Everything that can say "who is this request?" sits behind this interface. */
export interface AuthProvider {
  authenticate(req: Request): Promise<Principal | null>;
}

export const SESSION_COOKIE = 'wp_session';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const USER_ID = /^[a-z0-9][a-z0-9_.-]{0,62}$/;

const sign = (payload: string) => createHmac('sha256', secret('WRITEPAD_SESSION_SECRET')).update(payload).digest('base64url');

export function makeSessionCookieValue(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function readSessionCookieValue(value: string | undefined, now = Date.now()): string | null {
  if (!value) return null;
  const i = value.lastIndexOf('.');
  if (i < 0) return null;
  const payload = value.slice(0, i);
  const given = Buffer.from(value.slice(i + 1));
  const want = Buffer.from(sign(payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const j = payload.lastIndexOf('.');
  const userId = payload.slice(0, j);
  if (Number(payload.slice(j + 1)) < now || !USER_ID.test(userId)) return null;
  return userId;
}

export const cookieHeader = (req: Request, name: string): string | undefined => {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
};

/** Personal access tokens, for the CLI, MCP and other agents: `Authorization: Bearer wp_...`. */
export const bearerTokenAuth: AuthProvider = {
  async authenticate(req) {
    const m = /^Bearer (wp_[A-Za-z0-9_-]{20,100})$/.exec(req.headers.get('authorization') ?? '');
    if (!m) return null;
    const storage = getStorage();
    const t = await storage.findTokenByHash(sha256(m[1]));
    if (!t) return null;
    await storage.touchToken(t.id, new Date().toISOString());
    return { id: t.ownerId, via: 'token' };
  },
};

/** The signed session cookie. How it gets issued depends on the sign-in provider (below). */
export const sessionCookieAuth: AuthProvider = {
  async authenticate(req) {
    const id = readSessionCookieValue(cookieHeader(req, SESSION_COOKIE));
    return id ? { id, via: 'session' } : null;
  },
};

/** Development-only sign-in: pick any name on /login. Never available in production. */
export function devAuthEnabled(): boolean {
  return !isProd() && process.env.WRITEPAD_DEV_AUTH === '1';
}
export const normalizeDevUser = (raw: string): string | null => {
  const id = raw.trim().toLowerCase().replace(/\s+/g, '-');
  return USER_ID.test(id) ? id : null;
};

// MediaMake's own session (integrated mode) is checked last and does nothing unless WRITEPAD_AUTH=mediamake-session.
const providers: AuthProvider[] = [{ authenticate: async (req) => (await import('./service-auth')).serviceAuth.authenticate(req) }, bearerTokenAuth, sessionCookieAuth, { authenticate: async (req) => (await import('./mediamake-session')).mediamakeSessionAuth.authenticate(req) }];

export async function authenticate(req: Request): Promise<Principal> {
  for (const p of providers) {
    const principal = await p.authenticate(req);
    if (principal) return principal;
  }
  throw unauthorized();
}

/** CSRF: a cookie-authenticated write must come from our own origin. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  const allowed = new Set((process.env.WRITEPAD_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  allowed.add(new URL(req.url).origin);
  const host = req.headers.get('host');
  if (host) { allowed.add(`http://${host}`); allowed.add(`https://${host}`); }
  if (!origin || !allowed.has(origin)) throw new AppError(403, 'bad_origin', 'Cross-site request blocked');
}
