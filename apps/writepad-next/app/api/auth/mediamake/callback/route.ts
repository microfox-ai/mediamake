import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { AppError } from '@/lib/server/errors';
import { STATE_COOKIE, SignInFailed, clearStateCookie, finishLogin, mediamakeConfig, sessionSetCookie } from '@/lib/server/mediamake-auth';
import { cookieHeader } from '@/lib/server/auth';

/**
 * Step 2: MediaMake sends the browser back with a one-time code. The code is exchanged, the person's
 * MediaMake account is read once, and Writepad issues its own session. Every failure is a redirect to
 * /login with a short reason, never a page that shows what the provider said.
 */
export const GET = defineRoute({
  auth: 'none', rate: 'write',
  query: z.strictObject({
    code: z.string().max(512).optional(), state: z.string().min(1).max(200), iss: z.string().max(300).optional(),
    error: z.string().max(100).optional(), error_description: z.string().max(500).optional(),
  }),
  output: z.object({ location: z.string(), setCookie: z.array(z.string()) }),
  handler: async ({ req, query }) => {
    const cfg = mediamakeConfig();
    if (!cfg) throw new AppError(404, 'not_found', 'Not found');
    try {
      const { userId, next } = await finishLogin(cfg, query, cookieHeader(req, STATE_COOKIE));
      return { location: next, setCookie: [sessionSetCookie(userId), clearStateCookie()] };
    } catch (e) {
      const reason = e instanceof SignInFailed ? e.reason : 'failed';
      if (!(e instanceof SignInFailed)) console.error('[writepad] sign-in error:', e instanceof Error ? e.message : 'unknown');
      return { location: `/login?error=${encodeURIComponent(reason)}`, setCookie: [clearStateCookie()] };
    }
  },
  respond: (_res, d) => {
    const h = new Headers({ location: d.location, 'cache-control': 'no-store' });
    for (const c of d.setCookie) h.append('set-cookie', c);
    return new Response(null, { status: 302, headers: h });
  },
});
