import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';

/** Liveness: the process is up and serving. Touches nothing else, so a database outage never gets the process restarted. */
export const GET = defineRoute({
  auth: 'none',
  output: z.object({ status: z.literal('ok'), uptimeSec: z.number() }),
  handler: async () => ({ status: 'ok' as const, uptimeSec: Math.round(process.uptime()) }),
});
