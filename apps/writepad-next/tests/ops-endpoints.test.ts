import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { requestId, who } from '@/lib/server/log';
import { GET as healthRoute } from '@/app/api/health/route';
import { GET as readyRoute } from '@/app/api/ready/route';
import { GET as meRoute } from '@/app/api/me/route';
import { getStorage } from '@/lib/server/storage';

let dir: string;
beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; });
afterAll(() => rmDir(dir));
beforeEach(() => resetRateLimits());
const get = (h: (r: Request, c: { params: Promise<Record<string, unknown>> }) => Promise<Response>, headers: Record<string, string> = {}) =>
  h(new Request('http://localhost:3100/x', { headers }), { params: Promise.resolve({}) });

describe('health and readiness', () => {
  it('liveness answers without credentials and never touches storage', async () => {
    const spy = vi.spyOn(getStorage(), 'ping').mockRejectedValue(new Error('db down'));
    const r = await get(healthRoute);
    expect(r.status).toBe(200);
    expect((await r.json()).data.status).toBe('ok');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it('readiness is 200 when storage answers and 503 (not a stack trace) when it does not', async () => {
    expect((await get(readyRoute)).status).toBe(200);
    const spy = vi.spyOn(getStorage(), 'ping').mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:27017'));
    const r = await get(readyRoute);
    expect(r.status).toBe(503);
    const text = await r.text();
    expect(text).toContain('not_ready');
    expect(text).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|27017/); // internals stay out of the response
    spy.mockRestore();
  });
  it('readiness gives up after its deadline instead of hanging a probe', async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(getStorage(), 'ping').mockImplementation(() => new Promise(() => {}));
    const p = get(readyRoute);
    await vi.advanceTimersByTimeAsync(3100);
    expect((await p).status).toBe(503);
    spy.mockRestore(); vi.useRealTimers();
  });
});

describe('request ids and logs', () => {
  it('every response carries x-request-id; a plain caller id is echoed, a hostile one is replaced', async () => {
    const a = await get(healthRoute);
    expect(a.headers.get('x-request-id')).toMatch(/^[0-9a-f]{16}$/);
    expect((await get(healthRoute, { 'x-request-id': 'trace-abc-12345' })).headers.get('x-request-id')).toBe('trace-abc-12345');
    for (const bad of ['short', 'x'.repeat(200), 'has space in it', '<script>alert(1)</script>']) {
      const id = (await get(healthRoute, { 'x-request-id': bad })).headers.get('x-request-id')!;
      expect(id, bad).toMatch(/^[0-9a-f]{16}$/);
    }
    expect((await get(meRoute)).headers.get('x-request-id')).toBeTruthy(); // errors too (401 here)
  });
  it('logs one JSON line per request with no secrets, and a hash, not the user id', async () => {
    process.env.WRITEPAD_LOG = 'on';
    const lines: string[] = [];
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((s) => { lines.push(String(s)); return true; });
    const err = vi.spyOn(process.stderr, 'write').mockImplementation((s) => { lines.push(String(s)); return true; });
    await get(healthRoute, { authorization: 'Bearer wpt_SECRETSECRETSECRET', cookie: 'wp_session=SECRETCOOKIE' });
    await get(meRoute, { authorization: 'Bearer wpt_SECRETSECRETSECRET' });
    out.mockRestore(); err.mockRestore(); delete process.env.WRITEPAD_LOG;
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed.map((p) => p.status).sort()).toEqual([200, 401]);
    for (const p of parsed) expect(p).toMatchObject({ event: 'request', method: 'GET', path: '/x' });
    expect(lines.join('')).not.toMatch(/SECRET/);
    expect(who('alice@example.com')).toMatch(/^[0-9a-f]{10}$/);
    expect(who('alice@example.com')).not.toContain('alice');
  });
  it('requestId keeps only short plain ids', () => {
    expect(requestId('abcd1234', () => 'made')).toBe('abcd1234');
    expect(requestId(null, () => 'made')).toBe('made');
    expect(requestId('bad id!', () => 'made')).toBe('made');
  });
});

describe('database connectivity errors', () => {
  it('become a 503 with Retry-After and no internals, while other errors stay a 500 with a reference', async () => {
    const { defineRoute } = await import('@/lib/server/route');
    const { z } = await import('zod');
    const mk = (err: Error) => defineRoute({ auth: 'none', output: z.object({}), handler: async () => { throw err; } });
    const net = Object.assign(new Error('connect ECONNREFUSED 10.1.2.3:27017 mongodb://user:pw@host'), { name: 'MongoServerSelectionError' });
    const r = await mk(net)(new Request('http://localhost:3100/x'), { params: Promise.resolve({}) });
    expect(r.status).toBe(503);
    expect(r.headers.get('retry-after')).toBe('5');
    expect(await r.text()).not.toMatch(/10\.1\.2\.3|pw|mongodb:\/\//);
    const other = await mk(new Error('boom: secret detail'))(new Request('http://localhost:3100/x'), { params: Promise.resolve({}) });
    expect(other.status).toBe(500);
    expect(await other.text()).not.toContain('secret detail');
  });
});
