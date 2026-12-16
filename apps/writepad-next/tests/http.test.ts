import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, makeSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { POST as createProjectRoute, GET as listProjectsRoute } from '@/app/api/projects/route';
import { GET as treeRoute } from '@/app/api/projects/[projectId]/tree/route';
import { PUT as saveRoute } from '@/app/api/projects/[projectId]/nodes/[nodeId]/content/route';
import { POST as devLoginRoute } from '@/app/api/auth/dev-login/route';
import { GET as meRoute } from '@/app/api/me/route';

const ORIGIN = 'http://localhost:3100';
let dir: string;
beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; process.env.WRITEPAD_DEV_AUTH = '1'; });
afterAll(() => rmDir(dir));
beforeEach(() => resetRateLimits());

const cookie = (u: string) => `${SESSION_COOKIE}=${makeSessionCookieValue(u)}`;
const call = (handler: (r: Request, c: { params: Promise<Record<string, unknown>> }) => Promise<Response>, method: string, url: string, opts: { user?: string; body?: unknown; params?: Record<string, string>; origin?: string | null; headers?: Record<string, string> } = {}) =>
  handler(new Request(`${ORIGIN}${url}`, {
    method,
    headers: { ...(opts.user ? { cookie: cookie(opts.user) } : {}), ...(opts.origin === null ? {} : { origin: opts.origin ?? ORIGIN }), 'content-type': 'application/json', ...opts.headers },
    body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
  }), { params: Promise.resolve(opts.params ?? {}) });
const j = async (r: Response) => r.json() as Promise<{ ok: boolean; data?: any; error?: any }>;

describe('HTTP boundary', () => {
  it('requires authentication', async () => {
    const r = await call(listProjectsRoute, 'GET', '/api/projects');
    expect(r.status).toBe(401);
    expect((await call(listProjectsRoute, 'GET', '/api/projects', { user: 'alice' })).status).toBe(200);
  });

  it('rejects forged or tampered session cookies', async () => {
    const good = makeSessionCookieValue('alice');
    const forged = good.replace('alice', 'mallory');
    for (const c of [forged, good.slice(0, -2) + 'xx', 'alice', '']) {
      const r = await call(meRoute, 'GET', '/api/me', { headers: { cookie: `${SESSION_COOKIE}=${c}` } });
      expect(r.status, c).toBe(401);
    }
  });

  it('never trusts a user id sent by the client', async () => {
    const r = await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body: { name: 'Mine' }, headers: { 'x-user-id': 'bob', 'x-client-id': 'bob' } });
    const p = (await j(r)).data;
    expect((await call(treeRoute, 'GET', '', { user: 'bob', params: { projectId: p.id } })).status).toBe(404);
    expect((await call(treeRoute, 'GET', '', { user: 'alice', params: { projectId: p.id } })).status).toBe(200);
  });

  it('blocks cross-site writes made with a cookie (CSRF)', async () => {
    const body = { name: 'x' };
    expect((await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body, origin: 'https://evil.example' })).status).toBe(403);
    expect((await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body, origin: null })).status).toBe(403);
    expect((await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body })).status).toBe(200);
  });

  it('rejects unknown fields, bad types, bad JSON and oversize bodies', async () => {
    const post = (body: unknown, extra = {}) => call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body, ...extra });
    expect((await post({ name: 'x', isAdmin: true })).status).toBe(422);
    expect((await post({ name: 42 })).status).toBe(422);
    expect((await post({ name: '' })).status).toBe(422);
    expect((await post('{not json')).status).toBe(400);
    expect((await post({ name: 'x'.repeat(4_000_000) })).status).toBe(413);
    const r = await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body: { name: 'x' }, headers: { 'content-length': '99999999' } });
    expect(r.status).toBe(413);
  });

  it('rejects unknown query parameters', async () => {
    expect((await call(listProjectsRoute, 'GET', '/api/projects?admin=1', { user: 'alice' })).status).toBe(422);
  });

  it('answers a stale save with 409 and the current text; hides internals on errors', async () => {
    const p = (await j(await call(createProjectRoute, 'POST', '/api/projects', { user: 'alice', body: { name: 'C', template: 'blank' } }))).data;
    const tree = (await j(await call(treeRoute, 'GET', '', { user: 'alice', params: { projectId: p.id } }))).data;
    const doc = tree.nodes.find((n: any) => n.kind === 'doc');
    const params = { projectId: p.id, nodeId: doc.id };
    const ok = await j(await call(saveRoute, 'PUT', '', { user: 'alice', params, body: { content: 'hello\n', baseVersion: 1 } }));
    expect(ok.data.node.version).toBe(2);
    const stale = await call(saveRoute, 'PUT', '', { user: 'alice', params, body: { content: 'other\n', baseVersion: 1 } });
    expect(stale.status).toBe(409);
    const body = await j(stale);
    expect(body.error.code).toBe('version_conflict');
    expect(JSON.stringify(body)).not.toMatch(/ownerId|stack|node_modules/);
    expect((await call(saveRoute, 'PUT', '', { user: 'alice', params, body: { content: 'x' } })).status).toBe(422); // baseVersion is mandatory
    expect(Object.keys(ok.data.node).sort()).not.toContain('ownerId');
  });

  it('rate limits per principal', async () => {
    let last = 200;
    for (let i = 0; i < 700; i++) { last = (await call(listProjectsRoute, 'GET', '/api/projects', { user: 'carol' })).status; if (last === 429) break; }
    expect(last).toBe(429);
    expect((await call(listProjectsRoute, 'GET', '/api/projects', { user: 'dave' })).status).toBe(200);
  });

  it('dev login works in development and does not exist in production', async () => {
    const r = await call(devLoginRoute, 'POST', '/api/auth/dev-login', { body: { user: 'Eve' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toMatch(/wp_session=.*HttpOnly.*SameSite=Lax/);
    const prev = process.env.NODE_ENV;
    (process.env as Record<string, string>).NODE_ENV = 'production';
    try { expect((await call(devLoginRoute, 'POST', '/api/auth/dev-login', { body: { user: 'eve' } })).status).toBe(404); }
    finally { (process.env as Record<string, string>).NODE_ENV = prev!; }
  });
});
