import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { clearSessionBridgeCache } from '@/lib/server/mediamake-session';
import { POST as createProject, GET as listProjects } from '@/app/api/projects/route';
import { GET as tree } from '@/app/api/projects/[projectId]/tree/route';
import { POST as devLogin } from '@/app/api/auth/dev-login/route';

/** Writepad inside MediaMake: the browser's MediaMake session_token cookie is the only credential. */
const ORIGIN = 'http://localhost:3000'; // the browser's origin is MediaMake's; Writepad itself runs on another port
const SESSIONS: Record<string, string> = { ['a'.repeat(64)]: 'mm-client-ALICE', ['b'.repeat(64)]: 'mm-client-BOB' };
let dir: string;
beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; });
afterAll(() => rmDir(dir));
beforeEach(() => {
  resetRateLimits(); clearSessionBridgeCache();
  vi.stubEnv('WRITEPAD_AUTH', 'mediamake-session'); vi.stubEnv('MEDIAMAKE_URL', 'http://localhost:3000'); vi.stubEnv('WRITEPAD_ALLOWED_ORIGINS', ORIGIN); vi.stubEnv('NODE_ENV', 'test');
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => {
    const m = /session_token=([^;]+)/.exec(init?.headers?.cookie ?? '');
    const clientId = m && SESSIONS[m[1]];
    return clientId ? new Response(JSON.stringify({ clientId, tier: 'plus', isAdmin: false })) : new Response('{"error":"Sign in first"}', { status: 401 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const as = (who: 'a' | 'b' | 'none' | 'forged'): Record<string, string> => who === 'none' ? {} : { cookie: `session_token=${who === 'forged' ? 'f'.repeat(64) : who.repeat(64)}` };
const call = (h: any, method: string, url: string, who: 'a' | 'b' | 'none' | 'forged', body?: unknown, params: Record<string, string> = {}, origin: string | null = ORIGIN) =>
  h(new Request(`http://localhost:3100${url}`, { method, headers: { ...as(who), ...(origin ? { origin } : {}), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve(params) });

describe('Writepad inside MediaMake (session bridge)', () => {
  it('signs nobody in without a valid MediaMake session', async () => {
    expect((await call(listProjects, 'GET', '/api/projects', 'none')).status).toBe(401);
    expect((await call(listProjects, 'GET', '/api/projects', 'forged')).status).toBe(401);
  });

  it('keeps each MediaMake user\'s projects private (cross-user isolation holds)', async () => {
    const made = await call(createProject, 'POST', '/api/projects', 'a', { name: 'Alice novel', template: 'novel' });
    expect(made.status).toBe(200);
    const id = (await made.json()).data.id;
    expect(((await (await call(listProjects, 'GET', '/api/projects', 'a')).json()).data.projects as any[]).map((p) => p.id)).toContain(id);
    expect(((await (await call(listProjects, 'GET', '/api/projects', 'b')).json()).data.projects as any[])).toHaveLength(0);
    expect((await call(tree, 'GET', `/api/projects/${id}/tree`, 'b', undefined, { projectId: id })).status).toBe(404);
    expect((await call(tree, 'GET', `/api/projects/${id}/tree`, 'a', undefined, { projectId: id })).status).toBe(200);
  });

  it('still blocks cross-site writes made with the session cookie', async () => {
    expect((await call(createProject, 'POST', '/api/projects', 'a', { name: 'x', template: 'blank' }, {}, 'http://evil.example')).status).toBe(403);
    expect((await call(createProject, 'POST', '/api/projects', 'a', { name: 'x', template: 'blank' }, {}, null)).status).toBe(403);
  });

  it('has no development login in this mode in production', async () => {
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('WRITEPAD_DEV_AUTH', '1');
    expect((await call(devLogin, 'POST', '/api/auth/dev-login', 'none', { user: 'x' })).status).toBe(404);
  });
});
