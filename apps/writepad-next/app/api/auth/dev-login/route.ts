import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { SESSION_COOKIE, assertSameOrigin, devAuthEnabled, makeSessionCookieValue, normalizeDevUser } from '@/lib/server/auth';
import { AppError } from '@/lib/server/errors';

/** DEVELOPMENT ONLY. Answers 404 whenever dev auth is off, and always in production. */
export const POST = defineRoute({
  auth: 'none',
  body: z.strictObject({ user: z.string().min(1).max(63) }),
  output: z.object({ id: z.string() }),
  handler: async ({ req, body }) => {
    if (!devAuthEnabled()) throw new AppError(404, 'not_found', 'Not found');
    assertSameOrigin(req);
    const id = normalizeDevUser(body.user);
    if (!id) throw new AppError(422, 'invalid_input', 'Use letters, numbers, dashes or dots');
    return { id };
  },
  respond: (res, data) => {
    res.headers.append('set-cookie', `${SESSION_COOKIE}=${makeSessionCookieValue(data.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}`);
    return res;
  },
});
