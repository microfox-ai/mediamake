import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { SESSION_COOKIE } from '@/lib/server/auth';

export const POST = defineRoute({
  output: z.object({ ok: z.boolean() }),
  handler: async () => ({ ok: true }),
  respond: (res) => {
    res.headers.append('set-cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res;
  },
});
