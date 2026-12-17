import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_KEY_HEADER, SERVICE_USER_HEADER, serviceAuth } from '@/lib/server/service-auth';
import { userIdFor } from '@/lib/server/mediamake-auth';

const KEY = 'k'.repeat(40);
const req = (h: Record<string, string>) => new Request('http://localhost:3100/writepad/api/mcp', { method: 'POST', headers: h });
afterEach(() => vi.unstubAllEnvs());

describe('service auth (MediaMake vouching for an account it signed in)', () => {
  it('does nothing without a configured key of at least 32 characters, even if the headers are sent', async () => {
    expect(await serviceAuth.authenticate(req({ [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: 'c1' }))).toBeNull();
    vi.stubEnv('WRITEPAD_SERVICE_KEY', 'short'); expect(await serviceAuth.authenticate(req({ [SERVICE_KEY_HEADER]: 'short', [SERVICE_USER_HEADER]: 'c1' }))).toBeNull();
  });
  it('accepts the right key and maps the MediaMake account to its private Writepad user, as an agent call', async () => {
    vi.stubEnv('WRITEPAD_SERVICE_KEY', KEY);
    expect(await serviceAuth.authenticate(req({ [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: 'client-123' }))).toEqual({ id: userIdFor('client-123'), via: 'token' });
  });
  it('refuses a wrong, missing or differently-sized key, and a missing or odd account id', async () => {
    vi.stubEnv('WRITEPAD_SERVICE_KEY', KEY);
    const bad: Record<string, string>[] = [{ [SERVICE_USER_HEADER]: 'c1' }, { [SERVICE_KEY_HEADER]: 'x'.repeat(40), [SERVICE_USER_HEADER]: 'c1' }, { [SERVICE_KEY_HEADER]: KEY + 'x', [SERVICE_USER_HEADER]: 'c1' }, { [SERVICE_KEY_HEADER]: KEY }, { [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: 'a b<script>' }, { [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: "x".repeat(201) }];
    for (const h of bad)
      expect(await serviceAuth.authenticate(req(h))).toBeNull();
  });
  it('two MediaMake accounts become two different Writepad users', async () => {
    vi.stubEnv('WRITEPAD_SERVICE_KEY', KEY);
    const a = await serviceAuth.authenticate(req({ [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: 'alice' })); const b = await serviceAuth.authenticate(req({ [SERVICE_KEY_HEADER]: KEY, [SERVICE_USER_HEADER]: 'bob' }));
    expect(a!.id).not.toBe(b!.id);
  });
});
