import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { userIdFor } from './mediamake-auth';
import type { AuthProvider } from './auth';

/**
 * Trusted calls from MediaMake's own server: the hosted MCP at MediaMake's /mcp/writepad.
 *
 * MediaMake signs the person in (OAuth) and checks their access, then forwards the MCP message here with two headers:
 * a shared secret and the MediaMake account id. We believe the account id ONLY when the secret matches, so this is
 * one trusted server vouching for the people it has already authenticated. Without WRITEPAD_SERVICE_KEY (at least
 * 32 characters) this provider does nothing, so a deployment that does not host the MCP has no such door.
 * The key is never logged and never leaves the two servers.
 */
export const SERVICE_KEY_HEADER = 'x-writepad-service-key';
export const SERVICE_USER_HEADER = 'x-writepad-mediamake-client';
const CLIENT_ID = /^[A-Za-z0-9._:@-]{1,200}$/;

const same = (a: string, b: string) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export const serviceAuth: AuthProvider = {
  async authenticate(req) {
    const key = process.env.WRITEPAD_SERVICE_KEY?.trim();
    if (!key || key.length < 32) return null;
    const sent = req.headers.get(SERVICE_KEY_HEADER);
    if (!sent || !same(sent, key)) return null;
    const client = req.headers.get(SERVICE_USER_HEADER);
    if (!client || !CLIENT_ID.test(client)) return null;
    // 'token': it is an agent call, so it needs no CSRF check and may use MCP; it never carries a browser cookie.
    return { id: userIdFor(client), via: 'token' };
  },
};
