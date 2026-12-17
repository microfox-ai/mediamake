import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { devAuthEnabled } from '@/lib/server/auth';

export const GET = defineRoute({
  output: z.object({ id: z.string(), via: z.enum(['session', 'token']), label: z.string().optional(), devAuth: z.boolean() }),
  handler: async ({ principal }) => ({ id: principal.id, via: principal.via, label: principal.label, devAuth: devAuthEnabled() }),
});
