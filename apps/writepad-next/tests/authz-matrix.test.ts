/// <reference types="vite/client" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, makeSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';

/**
 * Every route x every method, found by scanning the app/api folder (so a NEW route is covered without anyone remembering):
 *  - public routes must be on an explicit allow-list; everything else answers 401 to a caller with no credentials, before
 *    reading the body or touching storage;
 *  - a forged cookie and a forged bearer token get 401 too;
 *  - a cookie-authenticated write from a foreign Origin is refused (CSRF) and one with no Origin is refused too.
 */
const modules = import.meta.glob('../app/api/**/route.ts', { eager: true }) as Record<string, Record<string, (r: Request, c: { params: Promise<Record<string, unknown>> }) => Promise<Response>>>;
const PUBLIC = new Set(['../app/api/health/route.ts', '../app/api/ready/route.ts']);
// login endpoints are public by design (they ARE the credential exchange); each has its own checks in other tests
const LOGIN = /\/auth\//;
const ORIGIN = 'http://localhost:3100';
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

let dir: string;
beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; process.env.WRITEPAD_DEV_AUTH = '1'; });
afterAll(() => rmDir(dir));
beforeEach(() => resetRateLimits());

const params = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? 'abc123' : undefined), has: () => true, ownKeys: () => [], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
const ctx = { params: Promise.resolve(params as Record<string, unknown>) };
const call = (h: (r: Request, c: typeof ctx) => Promise<Response>, method: string, headers: Record<string, string> = {}) =>
  h(new Request(`${ORIGIN}/api/x`, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : '{}' }), ctx);

const entries = Object.entries(modules).flatMap(([file, mod]) => METHODS.filter((m) => typeof mod[m] === 'function').map((m) => ({ file, method: m, handler: mod[m] })));

describe('authorization matrix', () => {
  it('found a realistic number of routes', () => { expect(Object.keys(modules).length).toBeGreaterThan(30); expect(entries.length).toBeGreaterThan(35); });

  for (const { file, method, handler } of entries) {
    const name = `${method} ${file.replace('../app', '').replace('/route.ts', '')}`;
    if (PUBLIC.has(file)) {
      it(`${name} is public on purpose and answers with no credentials`, async () => { expect([200, 503]).toContain((await call(handler, method)).status); });
      continue;
    }
    if (LOGIN.test(file)) continue;
    it(`${name}: no credentials -> 401`, async () => { expect((await call(handler, method)).status).toBe(401); });
    it(`${name}: forged cookie and forged token -> 401`, async () => {
      expect((await call(handler, method, { cookie: `${SESSION_COOKIE}=${makeSessionCookieValue('mallory').replace('mallory', 'alice')}` })).status).toBe(401);
      expect((await call(handler, method, { authorization: 'Bearer wpt_' + 'a'.repeat(40) })).status).toBe(401);
    });
    if (method !== 'GET') {
      it(`${name}: cookie write from another origin, or with none -> refused`, async () => {
        const cookie = `${SESSION_COOKIE}=${makeSessionCookieValue('alice')}`;
        for (const h of [{ cookie, origin: 'https://evil.example' }, { cookie }] as Record<string, string>[]) {
          const s = (await call(handler, method, h)).status;
          expect(s, JSON.stringify(Object.keys(h))).toBeGreaterThanOrEqual(400);
          expect([403, 401]).toContain(s);
        }
      });
    }
  }
});
