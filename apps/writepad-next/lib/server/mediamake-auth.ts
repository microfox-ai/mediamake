import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SESSION_COOKIE, makeSessionCookieValue } from './auth';
import { deriveKey, isProd } from './env';
import { AppError } from './errors';

/**
 * Sign in with MediaMake (production sign-in).
 *
 * What MediaMake offers (read from apps/mediamake, not assumed): a standard OAuth 2.1 provider with
 * authorization-code + PKCE (S256 only), dynamic client registration (/oauth/register), token
 * revocation (/oauth/revoke) and GET /api/me, which answers who an access token belongs to.
 * It has no OpenID id_token and no narrower scope: an access token stands for one of the user's
 * API keys, so it is as powerful as their account. Writepad only needs to know WHO the person is,
 * so this module:
 *   - uses the token for exactly one call (/api/me), then revokes the access and refresh tokens,
 *   - never stores, logs or returns any MediaMake token,
 *   - then issues Writepad's own signed session cookie. After that, MediaMake is not involved.
 *
 * Enabled with WRITEPAD_AUTH=mediamake. See docs/AUTH.md for setup (client registration is a
 * one-time step that is run on purpose, never automatically).
 */

export const STATE_COOKIE = 'wp_oauth';
const STATE_TTL_MS = 10 * 60 * 1000;
const b64 = (b: Buffer) => b.toString('base64url');
const sha256 = (s: string) => createHash('sha256').update(s).digest();

export interface MediaMakeConfig { origin: string; clientId: string; redirectUri: string; allowedTiers: string[] | null }

/** null when this sign-in is not enabled. Throws a generic 503 (details in the log) when enabled but incomplete. */
export function mediamakeConfig(env: NodeJS.ProcessEnv = process.env): MediaMakeConfig | null {
  if (env.WRITEPAD_AUTH !== 'mediamake') return null;
  const bad = (why: string) => { console.error(`[writepad] MediaMake sign-in is misconfigured: ${why}`); return new AppError(503, 'auth_misconfigured', 'Sign-in is not available right now'); };
  const clientId = env.MEDIAMAKE_OAUTH_CLIENT_ID?.trim();
  const pub = env.WRITEPAD_PUBLIC_URL?.trim().replace(/\/+$/, '');
  if (!clientId) throw bad('MEDIAMAKE_OAUTH_CLIENT_ID is not set');
  if (!pub) throw bad('WRITEPAD_PUBLIC_URL is not set');
  let origin: string;
  try {
    const m = new URL(env.MEDIAMAKE_URL?.trim() || 'https://mediamake.microfox.app');
    const p = new URL(pub);
    if (isProd() && (m.protocol !== 'https:' || p.protocol !== 'https:')) throw bad('both URLs must be https in production');
    origin = m.origin;
  } catch (e) { throw e instanceof AppError ? e : bad('a URL is invalid'); }
  const tiers = env.WRITEPAD_MEDIAMAKE_ALLOWED_TIERS?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return { origin, clientId, redirectUri: `${pub}/api/auth/mediamake/callback`, allowedTiers: tiers?.length ? tiers : null };
}

// ---- the one-time state cookie: signed, short-lived, bound to this browser ----
interface StatePayload { s: string; v: string; n: string; exp: number }
const mac = (payload: string) => createHmac('sha256', deriveKey('WRITEPAD_SESSION_SECRET', 'mediamake-oauth-state')).update(payload).digest('base64url');
const seal = (p: StatePayload) => { const body = Buffer.from(JSON.stringify(p)).toString('base64url'); return `${body}.${mac(body)}`; };
function unseal(value: string | undefined, now: number): StatePayload | null {
  if (!value) return null;
  const [body, sig, extra] = value.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body)); const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as StatePayload;
    return typeof p.s === 'string' && typeof p.v === 'string' && typeof p.n === 'string' && typeof p.exp === 'number' && p.exp > now ? p : null;
  } catch { return null; }
}
const cookie = (value: string, maxAge: number) => `${STATE_COOKIE}=${value}; Path=/api/auth/mediamake; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isProd() ? '; Secure' : ''}`;
export const clearStateCookie = () => cookie('', 0);

/** Only same-site relative paths: never an absolute URL, a protocol-relative one or a backslash trick. */
export function safeNext(next: string | undefined): string {
  // eslint-disable-next-line no-control-regex -- rejecting control characters in a redirect target is the point of this test
  if (!next || next.length > 300 || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\u0000-\u001f]/.test(next)) return '/';
  return next;
}

/** The Writepad user id for a MediaMake account: stable, private to Writepad, cannot be typed by hand. */
export const userIdFor = (mediamakeClientId: string) => `mm_${createHash('sha256').update(`mediamake:${mediamakeClientId}`).digest('hex').slice(0, 32)}`;

export function beginLogin(cfg: MediaMakeConfig, nextPath: string | undefined, now = Date.now()) {
  const state = b64(randomBytes(24)); const verifier = b64(randomBytes(48));
  const url = new URL('/oauth/authorize', cfg.origin);
  url.search = new URLSearchParams({
    response_type: 'code', client_id: cfg.clientId, redirect_uri: cfg.redirectUri, state,
    code_challenge: b64(sha256(verifier)), code_challenge_method: 'S256',
  }).toString();
  return { location: url.toString(), setCookie: cookie(seal({ s: state, v: verifier, n: safeNext(nextPath), exp: now + STATE_TTL_MS }), STATE_TTL_MS / 1000) };
}

export class SignInFailed extends Error { constructor(public reason: string) { super(reason); } }

type Fetch = typeof fetch;
const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(o).toString(), signal: AbortSignal.timeout(10_000), redirect: 'error' as const });

export async function finishLogin(
  cfg: MediaMakeConfig,
  q: { code?: string; state: string; iss?: string; error?: string },
  stateCookie: string | undefined,
  fetchImpl: Fetch = fetch,
  now = Date.now(),
): Promise<{ userId: string; next: string }> {
  const saved = unseal(stateCookie, now);
  if (!saved) throw new SignInFailed('missing_or_expired_state');
  const a = Buffer.from(saved.s); const b = Buffer.from(q.state);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new SignInFailed('state_mismatch');
  if (q.iss !== undefined && q.iss !== cfg.origin) throw new SignInFailed('wrong_issuer'); // RFC 9207
  if (q.error) throw new SignInFailed(q.error === 'access_denied' ? 'denied' : 'provider_error');
  if (!q.code) throw new SignInFailed('no_code');

  let access = ''; let refresh = '';
  try {
    const tokRes = await fetchImpl(`${cfg.origin}/oauth/token`, form({ grant_type: 'authorization_code', code: q.code, redirect_uri: cfg.redirectUri, client_id: cfg.clientId, code_verifier: saved.v }));
    if (!tokRes.ok) throw new SignInFailed('token_exchange_failed');
    const tok = (await tokRes.json()) as { access_token?: unknown; refresh_token?: unknown };
    if (typeof tok.access_token !== 'string' || !tok.access_token || tok.access_token.length > 4096) throw new SignInFailed('token_exchange_failed');
    access = tok.access_token;
    refresh = typeof tok.refresh_token === 'string' && tok.refresh_token.length <= 4096 ? tok.refresh_token : '';

    const meRes = await fetchImpl(`${cfg.origin}/api/me`, { headers: { authorization: `Bearer ${access}`, accept: 'application/json' }, signal: AbortSignal.timeout(10_000), redirect: 'error' });
    if (!meRes.ok) throw new SignInFailed('identity_failed');
    const me = (await meRes.json()) as { clientId?: unknown; tier?: unknown };
    if (typeof me.clientId !== 'string' || !me.clientId || me.clientId.length > 200) throw new SignInFailed('identity_failed');
    if (cfg.allowedTiers && !(typeof me.tier === 'string' && cfg.allowedTiers.includes(me.tier.toLowerCase()))) throw new SignInFailed('not_allowed');
    return { userId: userIdFor(me.clientId), next: saved.n };
  } catch (e) {
    if (e instanceof SignInFailed) throw e;
    throw new SignInFailed('provider_unreachable'); // never echo what the provider sent
  } finally {
    // Writepad only needed to learn who this is. Do not leave a credential as powerful as the account behind.
    for (const t of [access, refresh]) if (t) await fetchImpl(`${cfg.origin}/oauth/revoke`, form({ token: t, client_id: cfg.clientId })).catch(() => undefined);
  }
}

export const sessionSetCookie = (userId: string) =>
  `${SESSION_COOKIE}=${makeSessionCookieValue(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}${isProd() ? '; Secure' : ''}`;
