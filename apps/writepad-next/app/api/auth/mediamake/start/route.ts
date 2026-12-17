import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { AppError } from '@/lib/server/errors';
import { beginLogin, mediamakeConfig } from '@/lib/server/mediamake-auth';

/** Step 1 of "Sign in with MediaMake": send the browser to MediaMake with PKCE and a one-time state. */
export const GET = defineRoute({
  auth: 'none', rate: 'write',
  query: z.strictObject({ next: z.string().max(300).optional() }),
  output: z.object({ location: z.string(), setCookie: z.string() }),
  handler: async ({ query }) => {
    const cfg = mediamakeConfig();
    if (!cfg) throw new AppError(404, 'not_found', 'Not found');
    return beginLogin(cfg, query.next);
  },
  respond: (_res, d) => new Response(null, { status: 302, headers: { location: d.location, 'set-cookie': d.setCookie, 'cache-control': 'no-store' } }),
});
