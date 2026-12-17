import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { devAuthEnabled } from '@/lib/server/auth';

/** Which sign-in methods this server offers (so /login shows the right one). Public. */
export const GET = defineRoute({
  auth: 'none',
  output: z.object({ dev: z.boolean(), mediamake: z.boolean(), session: z.boolean() }),
  handler: async () => ({ dev: devAuthEnabled(), mediamake: process.env.WRITEPAD_AUTH === 'mediamake', session: process.env.WRITEPAD_AUTH === 'mediamake-session' }),
});
