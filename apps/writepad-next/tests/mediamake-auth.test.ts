import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, readSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { safeNext, userIdFor } from '@/lib/server/mediamake-auth';
import { GET as startRoute } from '@/app/api/auth/mediamake/start/route';
import { GET as callbackRoute } from '@/app/api/auth/mediamake/callback/route';
import { GET as providersRoute } from '@/app/api/auth/providers/route';
import { GET as meRoute } from '@/app/api/me/route';
import { POST as devLoginRoute } from '@/app/api/auth/dev-login/route';

const WP = 'https://writepad.example';
const MM = 'https://mediamake.test';
const CLIENT = 'wpclient_123';
let dir: string;
const saved = { ...process.env };

beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; });
afterAll(() => { process.env = saved; rmDir(dir); });
beforeEach(() => {
  resetRateLimits();
  Object.assign(process.env, { WRITEPAD_AUTH: 'mediamake', MEDIAMAKE_URL: MM, MEDIAMAKE_OAUTH_CLIENT_ID: CLIENT, WRITEPAD_PUBLIC_URL: WP });
  delete process.env.WRITEPAD_MEDIAMAKE_ALLOWED_TIERS;
});
afterEach(() => { vi.unstubAllGlobals(); });

/** A stand-in for MediaMake's OAuth provider that enforces the same rules the real one does (PKCE S256, one-use codes, client id, redirect). */
function fakeMediaMake(account: { clientId: string; tier?: string } | null = { clientId: 'Alice-MM', tier: 'cohort' }) {
  const codes = new Map<string, { challenge: string; redirect: string }>();
  const tokens = new Map<string, string>();
  const calls: { url: string; body?: string; auth?: string | null }[] = [];
  const revoked: string[] = [];
  const grant = (challenge: string) => { const code = `code_${codes.size + 1}`; codes.set(code, { challenge, redirect: `${WP}/api/auth/mediamake/callback` }); return code; };
  const impl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const auth = new Headers(init?.headers).get('authorization');
    calls.push({ url, body, auth });
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (url === `${MM}/oauth/token`) {
      const p = new URLSearchParams(body);
      const g = codes.get(p.get('code') ?? '');
      if (!g || p.get('grant_type') !== 'authorization_code' || p.get('client_id') !== CLIENT || p.get('redirect_uri') !== g.redirect) return json({ error: 'invalid_grant' }, 400);
      codes.delete(p.get('code')!); // one use only
      if (createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url') !== g.challenge) return json({ error: 'invalid_grant', error_description: 'PKCE verification failed' }, 400);
      const access = `at_${tokens.size + 1}_SECRET`; tokens.set(access, account?.clientId ?? '');
      return json({ access_token: access, refresh_token: `rt_${access}`, token_type: 'Bearer', expires_in: 3600 });
    }
    if (url === `${MM}/api/me`) {
      const t = auth?.replace('Bearer ', '') ?? '';
      if (!tokens.has(t) || !account) return json({ error: 'Sign in first' }, 401);
      return json({ clientId: account.clientId, tier: account.tier, name: 'Alice', email: 'alice@example.com', isAdmin: false });
    }
    if (url === `${MM}/oauth/revoke`) { revoked.push(new URLSearchParams(body).get('token') ?? ''); return json({}); }
    return new Response('nope', { status: 404 });
  };
  vi.stubGlobal('fetch', vi.fn(impl));
  return { grant, calls, revoked, tokens };
}

type H = (r: Request, c: { params: Promise<Record<string, unknown>> }) => Promise<Response>;
const get = (h: H, url: string, cookie?: string) => h(new Request(`${WP}${url}`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({}) });
const setCookies = (r: Response) => (r.headers as Headers & { getSetCookie(): string[] }).getSetCookie();
const cookieValue = (r: Response, name: string) => setCookies(r).map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`));

/** Runs "click Sign in" and returns what the browser would hold afterwards. */
async function begin(next?: string) {
  const r = await get(startRoute, `/api/auth/mediamake/start${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  const loc = new URL(r.headers.get('location')!);
  return { r, loc, state: loc.searchParams.get('state')!, challenge: loc.searchParams.get('code_challenge')!, stateCookie: cookieValue(r, 'wp_oauth')! };
}

describe('Sign in with MediaMake', () => {
  it('sends the browser to MediaMake with PKCE S256, a random state and our exact redirect address', async () => {
    const { r, loc, state, challenge } = await begin();
    expect(r.status).toBe(302);
    expect(`${loc.origin}${loc.pathname}`).toBe(`${MM}/oauth/authorize`);
    expect(loc.searchParams.get('response_type')).toBe('code');
    expect(loc.searchParams.get('client_id')).toBe(CLIENT);
    expect(loc.searchParams.get('redirect_uri')).toBe(`${WP}/api/auth/mediamake/callback`);
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(state.length).toBeGreaterThan(20);
    expect((await begin()).state).not.toBe(state); // never reused
    const c = setCookies(r)[0];
    expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/SameSite=Lax/); expect(c).toMatch(/Path=\/api\/auth\/mediamake/);
    expect(JSON.stringify([...loc.searchParams.keys()])).not.toContain('verifier'); // the secret half never leaves the server/cookie
  });

  it('completes the sign-in: code exchange with the verifier, one identity lookup, tokens revoked, own session issued', async () => {
    const mm = fakeMediaMake();
    const { state, challenge, stateCookie } = await begin('/p/abc');
    const r = await get(callbackRoute, `/api/auth/mediamake/callback?code=${mm.grant(challenge)}&state=${state}&iss=${encodeURIComponent(MM)}`, stateCookie);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/p/abc');
    const session = cookieValue(r, SESSION_COOKIE)!;
    const userId = readSessionCookieValue(session.split('=')[1]);
    expect(userId).toBe(userIdFor('Alice-MM'));
    expect(userId).toMatch(/^mm_[0-9a-f]{32}$/);
    expect(setCookies(r).find((c) => c.startsWith(`${SESSION_COOKIE}=`))).toMatch(/HttpOnly.*SameSite=Lax/);
    expect(setCookies(r).find((c) => c.startsWith('wp_oauth='))).toMatch(/Max-Age=0/); // the one-time state is cleared
    // MediaMake was asked exactly: token, me, then revoke both tokens
    expect(mm.calls.map((c) => c.url.replace(MM, ''))).toEqual(['/oauth/token', '/api/me', '/oauth/revoke', '/oauth/revoke']);
    expect(mm.revoked.sort()).toEqual(['at_1_SECRET', 'rt_at_1_SECRET'].sort());
    // no MediaMake token or account detail reaches the browser
    const everything = JSON.stringify([...r.headers.entries()]) + (await r.text());
    expect(everything).not.toMatch(/at_1_SECRET|rt_at_1|alice@example\.com|Alice-MM/);
    // and the new session works for the normal API
    const me = await (await get(meRoute, '/api/me', session)).json();
    expect(me.data).toMatchObject({ id: userId, via: 'session' });
  });

  it('refuses a callback that does not match this browser: no cookie, wrong state, tampered or expired cookie', async () => {
    const mm = fakeMediaMake();
    const { state, challenge, stateCookie } = await begin();
    const code = mm.grant(challenge);
    const fail = async (url: string, cookie?: string) => {
      const r = await get(callbackRoute, url, cookie);
      expect(r.status).toBe(302);
      expect(r.headers.get('location')).toMatch(/^\/login\?error=/);
      expect(cookieValue(r, SESSION_COOKIE)).toBeUndefined();
      return r.headers.get('location')!;
    };
    expect(await fail(`/api/auth/mediamake/callback?code=${code}&state=${state}`)).toContain('missing_or_expired_state');
    expect(await fail(`/api/auth/mediamake/callback?code=${code}&state=${state}x`, stateCookie)).toContain('state_mismatch');
    expect(await fail(`/api/auth/mediamake/callback?code=${code}&state=${state}`, stateCookie.slice(0, -3) + 'abc')).toContain('missing_or_expired_state');
    const other = await begin(); // a state from a different attempt cannot be replayed with this cookie
    expect(await fail(`/api/auth/mediamake/callback?code=${code}&state=${other.state}`, stateCookie)).toContain('state_mismatch');
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 11 * 60_000);
    try { expect(await fail(`/api/auth/mediamake/callback?code=${code}&state=${state}`, stateCookie)).toContain('missing_or_expired_state'); } finally { vi.useRealTimers(); }
    expect(mm.calls.length).toBe(0); // MediaMake was never contacted for any of these
  });

  it('rejects a wrong issuer, a denied sign-in, a stolen code (wrong PKCE verifier) and provider failures, with a generic reason', async () => {
    const mm = fakeMediaMake();
    const a = await begin();
    const wrongIss = await get(callbackRoute, `/api/auth/mediamake/callback?code=${mm.grant(a.challenge)}&state=${a.state}&iss=https://evil.example`, a.stateCookie);
    expect(wrongIss.headers.get('location')).toContain('wrong_issuer');
    const b = await begin();
    const denied = await get(callbackRoute, `/api/auth/mediamake/callback?error=access_denied&error_description=${encodeURIComponent('user said no')}&state=${b.state}`, b.stateCookie);
    expect(denied.headers.get('location')).toBe('/login?error=denied');
    // a code issued for someone else's challenge cannot be redeemed with our verifier
    const c = await begin();
    const stolen = mm.grant('x'.repeat(43));
    const r = await get(callbackRoute, `/api/auth/mediamake/callback?code=${stolen}&state=${c.state}`, c.stateCookie);
    expect(r.headers.get('location')).toBe('/login?error=token_exchange_failed');
    expect(cookieValue(r, SESSION_COOKIE)).toBeUndefined();
    // MediaMake down
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connect ECONNREFUSED secret-host:5432'); }));
    const d = await begin();
    const down = await get(callbackRoute, `/api/auth/mediamake/callback?code=whatever&state=${d.state}`, d.stateCookie);
    expect(down.headers.get('location')).toBe('/login?error=provider_unreachable');
    expect(down.headers.get('location')).not.toMatch(/secret-host|ECONN/);
  });

  it('refuses an identity answer that is missing or invalid, and still revokes the tokens', async () => {
    const mm = fakeMediaMake(null); // /api/me answers 401
    const a = await begin();
    const r = await get(callbackRoute, `/api/auth/mediamake/callback?code=${mm.grant(a.challenge)}&state=${a.state}`, a.stateCookie);
    expect(r.headers.get('location')).toBe('/login?error=identity_failed');
    expect(cookieValue(r, SESSION_COOKIE)).toBeUndefined();
    expect(mm.revoked.length).toBe(2);
  });

  it('a code can be used once; replaying the same callback signs nobody in', async () => {
    const mm = fakeMediaMake();
    const a = await begin();
    const url = `/api/auth/mediamake/callback?code=${mm.grant(a.challenge)}&state=${a.state}`;
    expect(cookieValue(await get(callbackRoute, url, a.stateCookie), SESSION_COOKIE)).toBeDefined();
    const again = await get(callbackRoute, url, a.stateCookie);
    expect(again.headers.get('location')).toBe('/login?error=token_exchange_failed');
  });

  it('can be limited to some MediaMake membership tiers', async () => {
    process.env.WRITEPAD_MEDIAMAKE_ALLOWED_TIERS = 'cohort, admin';
    const run = async (tier?: string) => {
      const mm = fakeMediaMake({ clientId: 'someone', tier });
      const a = await begin();
      return get(callbackRoute, `/api/auth/mediamake/callback?code=${mm.grant(a.challenge)}&state=${a.state}`, a.stateCookie);
    };
    expect((await run('plus')).headers.get('location')).toBe('/login?error=not_allowed');
    expect((await run(undefined)).headers.get('location')).toBe('/login?error=not_allowed');
    expect((await run('Cohort')).headers.get('location')).toBe('/');
  });

  it('gives each MediaMake account its own Writepad user, the same every time, in a space dev names cannot enter', () => {
    expect(userIdFor('a')).toBe(userIdFor('a'));
    expect(userIdFor('a')).not.toBe(userIdFor('A'));
    expect(userIdFor('a')).not.toBe(userIdFor('b'));
    expect(userIdFor('x')).toMatch(/^[a-z0-9][a-z0-9_.-]{0,62}$/);
  });

  it('only ever redirects to a path on this site after sign-in', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', 'p/x', '/a\nb', '/' + 'a'.repeat(400)]) expect(safeNext(bad), bad).toBe('/');
    expect(safeNext('/p/abc?doc=1')).toBe('/p/abc?doc=1');
    expect(safeNext(undefined)).toBe('/');
  });

  it('does not exist when switched off, and answers 503 with no detail when switched on but incomplete', async () => {
    delete process.env.WRITEPAD_AUTH;
    expect((await get(startRoute, '/api/auth/mediamake/start')).status).toBe(404);
    expect((await get(callbackRoute, '/api/auth/mediamake/callback?state=x')).status).toBe(404);
    expect((await (await get(providersRoute, '/api/auth/providers')).json()).data.mediamake).toBe(false);
    process.env.WRITEPAD_AUTH = 'mediamake'; delete process.env.MEDIAMAKE_OAUTH_CLIENT_ID;
    const r = await get(startRoute, '/api/auth/mediamake/start');
    expect(r.status).toBe(503);
    expect(JSON.stringify(await r.json())).not.toMatch(/MEDIAMAKE_OAUTH_CLIENT_ID/);
  });

  it('in production: cookies are Secure, http addresses are refused, and the dev sign-in is gone', async () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV; env.NODE_ENV = 'production';
    env.WRITEPAD_SESSION_SECRET = 'prod-session-secret-at-least-32-chars-long!!'; env.WRITEPAD_ENCRYPTION_SECRET = 'prod-encryption-secret-at-least-32-chars!!';
    try {
      const mm = fakeMediaMake();
      const a = await begin();
      expect(setCookies(a.r)[0]).toMatch(/; Secure/);
      const done = await get(callbackRoute, `/api/auth/mediamake/callback?code=${mm.grant(a.challenge)}&state=${a.state}`, a.stateCookie);
      expect(setCookies(done).find((c) => c.startsWith(`${SESSION_COOKIE}=`))).toMatch(/; Secure/);
      env.WRITEPAD_PUBLIC_URL = 'http://writepad.example';
      expect((await get(startRoute, '/api/auth/mediamake/start')).status).toBe(503);
      env.WRITEPAD_DEV_AUTH = '1';
      const dev = await devLoginRoute(new Request(`${WP}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: WP }, body: JSON.stringify({ user: 'x' }) }), { params: Promise.resolve({}) });
      expect(dev.status).toBe(404);
    } finally { env.NODE_ENV = prev; delete env.WRITEPAD_DEV_AUTH; delete env.WRITEPAD_SESSION_SECRET; delete env.WRITEPAD_ENCRYPTION_SECRET; }
  });
});
