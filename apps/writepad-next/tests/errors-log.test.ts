import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, conflict, forbidden, invalid, notFound, rateLimited, tooLarge, unauthorized } from '@/lib/server/errors';
import { logEvent, requestId, who } from '@/lib/server/log';

describe('error helpers fix the status, code and default message clients rely on', () => {
  it.each([
    [unauthorized(), 401, 'unauthorized', 'Sign in required'],
    [forbidden(), 403, 'forbidden', 'Not allowed'],
    [notFound(), 404, 'not_found', 'Not found'],
    [tooLarge(), 413, 'too_large', 'Too large'],
    [conflict('exists', 'It exists', { a: 1 }), 409, 'exists', 'It exists'],
    [invalid('bad', 'Bad input', [1]), 422, 'bad', 'Bad input'],
    [rateLimited(7), 429, 'rate_limited', 'Too many requests'],
  ])('%#', (e, status, code, message) => {
    expect(e).toBeInstanceOf(AppError);
    expect(e.name).toBe('AppError');
    expect([e.status, e.code, e.message]).toEqual([status, code, message]);
  });
  it('custom messages and details are carried through', () => {
    expect(forbidden('No.').message).toBe('No.');
    expect(notFound('Gone').message).toBe('Gone');
    expect(conflict('x', 'y', { k: 1 }).details).toEqual({ k: 1 });
    expect(rateLimited(7).details).toEqual({ retryAfterSec: 7 });
  });
});

describe('log switch and streams', () => {
  const saved = { log: process.env.WRITEPAD_LOG, env: process.env.NODE_ENV };
  afterEach(() => { vi.restoreAllMocks(); if (saved.log === undefined) delete process.env.WRITEPAD_LOG; else process.env.WRITEPAD_LOG = saved.log; (process.env as Record<string, string | undefined>).NODE_ENV = saved.env; });
  const capture = () => { const o: string[] = [], e: string[] = []; vi.spyOn(process.stdout, 'write').mockImplementation((s) => { o.push(String(s)); return true; }); vi.spyOn(process.stderr, 'write').mockImplementation((s) => { e.push(String(s)); return true; }); return { o, e }; };

  it('is off under test by default, on elsewhere, and WRITEPAD_LOG overrides both ways', () => {
    const env = process.env as Record<string, string | undefined>;
    const c = capture();
    delete env.WRITEPAD_LOG; env.NODE_ENV = 'test'; logEvent('info', 'a', {});
    expect(c.o).toEqual([]);
    env.NODE_ENV = 'production'; logEvent('info', 'b', {});
    expect(c.o).toHaveLength(1);
    env.WRITEPAD_LOG = 'off'; logEvent('info', 'c', {});
    expect(c.o).toHaveLength(1);
    env.NODE_ENV = 'test'; env.WRITEPAD_LOG = 'on'; logEvent('info', 'd', {});
    expect(c.o).toHaveLength(2);
  });
  it('writes info to stdout, warn and error to stderr, one JSON object per line with the fixed fields', () => {
    process.env.WRITEPAD_LOG = 'on'; const c = capture();
    logEvent('info', 'i', { n: 1 }); logEvent('warn', 'w', {}); logEvent('error', 'e', { ok: false });
    expect(c.o).toHaveLength(1); expect(c.e).toHaveLength(2);
    for (const line of [...c.o, ...c.e]) expect(line.endsWith('\n') && !line.slice(0, -1).includes('\n')).toBe(true);
    expect(JSON.parse(c.o[0])).toMatchObject({ level: 'info', event: 'i', n: 1 });
    expect(JSON.parse(c.o[0]).t).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(JSON.parse(c.e[0])).toMatchObject({ level: 'warn', event: 'w' });
    expect(JSON.parse(c.e[1])).toMatchObject({ level: 'error', event: 'e', ok: false });
  });
  it('who() keeps "anonymous" readable and hashes every real id the same way every time', () => {
    expect(who('anonymous')).toBe('anonymous');
    expect(who('u1')).toBe(who('u1')); expect(who('u1')).not.toBe(who('u2'));
    expect(who('u1')).toBe('bb82030dbc'); // sha256("u1"), first 10 hex characters: a support tool can reproduce it
  });
  it('requestId accepts 8 and 64 plain characters and rejects 7 and 65', () => {
    expect(requestId('a'.repeat(8), () => 'M')).toBe('a'.repeat(8));
    expect(requestId('a'.repeat(64), () => 'M')).toBe('a'.repeat(64));
    expect(requestId('a'.repeat(7), () => 'M')).toBe('M');
    expect(requestId('a'.repeat(65), () => 'M')).toBe('M');
    expect(requestId('abc.DEF_123-x', () => 'M')).toBe('abc.DEF_123-x');
  });
});
