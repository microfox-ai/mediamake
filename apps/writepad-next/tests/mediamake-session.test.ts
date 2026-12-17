import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSessionBridgeCache, mediamakeSessionAuth, sessionBridgeConfig } from '@/lib/server/mediamake-session';
import { userIdFor } from '@/lib/server/mediamake-auth';

const TOKEN = 'a'.repeat(64);
const req = (cookie?: string, extra: Record<string, string> = {}) => new Request('http://localhost:3100/writepad/api/projects', { headers: { ...(cookie ? { cookie } : {}), ...extra } });

/** A stand-in for MediaMake's GET /api/me: answers for exactly one valid session token, and records what it was sent. */
function fakeMediaMake(valid: Record<string, { clientId: string; tier?: string; name?: string }>) {
  const calls: { url: string; headers: Record<string, string>; init: any }[] = [];
  const impl = vi.fn(async (url: string, init: any) => {
    const headers = Object.fromEntries(Object.entries(init?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    calls.push({ url, headers, init });
    const m = /session_token=([^;]+)/.exec(headers.cookie ?? '');
    const me = m && valid[m[1]];
    return me ? new Response(JSON.stringify({ ...me, isAdmin: false }), { status: 200 }) : new Response(JSON.stringify({ error: 'Sign in first' }), { status: 401 });
  });
  vi.stubGlobal('fetch', impl);
  return { calls, impl };
}

beforeEach(() => { clearSessionBridgeCache(); vi.stubEnv('WRITEPAD_AUTH', 'mediamake-session'); vi.stubEnv('MEDIAMAKE_URL', 'http://localhost:3000'); vi.stubEnv('NODE_ENV', 'test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('MediaMake session bridge', () => {
  it('shows MediaMake\'s display name (cleaned, never used for authorization)', async () => {
    fakeMediaMake({ [TOKEN]: { clientId: 'c1', name: '  Ada <b>Lovelace\n' } });
    const p = await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`));
    expect(p?.label).toBe('Ada bLovelace');
    expect(p?.id).toBe(userIdFor('c1'));
  });

  it('is off unless WRITEPAD_AUTH=mediamake-session, and never calls MediaMake then', async () => {
    vi.stubEnv('WRITEPAD_AUTH', '');
    const { impl } = fakeMediaMake({ [TOKEN]: { clientId: 'c1' } });
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`))).toBeNull();
    expect(impl).not.toHaveBeenCalled();
  });

  it('turns a valid MediaMake session into the same stable owner id the OAuth bridge uses', async () => {
    fakeMediaMake({ [TOKEN]: { clientId: 'client-42' } });
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`))).toEqual({ id: userIdFor('client-42'), via: 'session' });
  });

  it('keeps users apart: two sessions give two ids, an unknown or missing session gives none', async () => {
    const other = 'b'.repeat(64);
    fakeMediaMake({ [TOKEN]: { clientId: 'A' }, [other]: { clientId: 'B' } });
    const a = await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`));
    const b = await mediamakeSessionAuth.authenticate(req(`session_token=${other}`));
    expect(a!.id).not.toBe(b!.id);
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${'c'.repeat(64)}`))).toBeNull();
    expect(await mediamakeSessionAuth.authenticate(req())).toBeNull();
  });

  it('sends MediaMake only the session cookie, to the configured address, without following redirects', async () => {
    const { calls } = fakeMediaMake({ [TOKEN]: { clientId: 'A' } });
    await mediamakeSessionAuth.authenticate(req(`theme=dark; session_token=${TOKEN}; wp_session=secret`, { host: 'evil.example', origin: 'http://evil.example', authorization: 'Bearer x' }));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://localhost:3000/api/me');
    expect(calls[0].headers.cookie).toBe(`session_token=${TOKEN}`);
    expect(calls[0].headers.authorization).toBeUndefined();
    expect(calls[0].init.redirect).toBe('error');
  });

  it('ignores a cookie value that does not look like a token, without calling MediaMake', async () => {
    const { impl } = fakeMediaMake({});
    for (const v of ['short', 'x'.repeat(300), 'a b c d e f g h i j k l m n o p', 'a%0d%0aInjected:1aaaaaaaaaaaaaaa']) {
      expect(await mediamakeSessionAuth.authenticate(req(`session_token=${v}`))).toBeNull();
    }
    expect(impl).not.toHaveBeenCalled();
  });

  it('caches an answer briefly so a page of requests is one call, and a signed-out answer too', async () => {
    const { impl } = fakeMediaMake({ [TOKEN]: { clientId: 'A' } });
    for (let i = 0; i < 5; i++) await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`));
    expect(impl).toHaveBeenCalledTimes(1);
    const bad = `session_token=${'d'.repeat(64)}`;
    for (let i = 0; i < 3; i++) await mediamakeSessionAuth.authenticate(req(bad));
    expect(impl).toHaveBeenCalledTimes(2);
  });

  it('treats MediaMake being down as signed out, not as an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connect ECONNREFUSED'); }));
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`))).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>oops</html>', { status: 200 })));
    clearSessionBridgeCache();
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`))).toBeNull();
  });

  it('can limit sign-in to some MediaMake membership tiers', async () => {
    vi.stubEnv('WRITEPAD_MEDIAMAKE_ALLOWED_TIERS', 'cohort,admin');
    fakeMediaMake({ [TOKEN]: { clientId: 'A', tier: 'plus' }, ['e'.repeat(64)]: { clientId: 'B', tier: 'Cohort' } });
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${TOKEN}`))).toBeNull();
    expect(await mediamakeSessionAuth.authenticate(req(`session_token=${'e'.repeat(64)}`))).not.toBeNull();
  });

  it('refuses a misconfigured address, and plain http in production', () => {
    vi.stubEnv('MEDIAMAKE_URL', 'not a url');
    expect(sessionBridgeConfig()).toBeNull();
    vi.stubEnv('MEDIAMAKE_URL', 'http://mediamake.example');
    vi.stubEnv('NODE_ENV', 'production');
    expect(sessionBridgeConfig()).toBeNull();
    vi.stubEnv('MEDIAMAKE_URL', 'https://mediamake.example');
    expect(sessionBridgeConfig()?.origin).toBe('https://mediamake.example');
  });
});
